// League Vault polls API — a Cloudflare Worker backed by a D1 database.
//
// Bindings / settings (Cloudflare dashboard → Worker → Settings):
//   DB          D1 database binding (run worker/schema.sql in it once)
//   ADMIN_KEY   secret: the commissioner passcode
//   PIN_SECRET  secret: any long random string; each manager's 4-digit PIN is derived from it
//
// Voters are identified by their Sleeper user id ("owner"). A PIN is
// HMAC(PIN_SECRET, owner) reduced to 4 digits, so nothing about PINs is stored;
// the commissioner reads them from GET /pins. Wrong PINs are rate limited.
//
// Routes
//   GET    /polls                     all polls with tallies
//   POST   /me          {owner,pin}   check a PIN, returns your votes
//   POST   /polls/:id/vote {owner,pin,choice}
//   admin (header X-Admin-Key):
//   GET    /admin                     check the passcode
//   POST   /pins        {owners:[]}   PIN for each owner
//   POST   /polls       {question, options[], anonymous, closesAt}
//   POST   /polls/:id/close | /polls/:id/reopen
//   DELETE /polls/:id

const MAX_FAILS = 8;
const FAIL_WINDOW = 60 * 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
  'Access-Control-Max-Age': '86400',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
const fail = (status, error) => json({ error }, status);

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

/** D1-backed storage. */
export class D1Store {
  constructor(db) { this.db = db; }
  async listPolls() { return (await this.db.prepare('SELECT * FROM polls ORDER BY created_at DESC').all()).results; }
  async listVotes() { return (await this.db.prepare('SELECT poll_id, owner, choice FROM votes').all()).results; }
  getPoll(id) { return this.db.prepare('SELECT * FROM polls WHERE id = ?').bind(id).first(); }
  insertPoll(p) {
    return this.db.prepare('INSERT INTO polls (id, question, options, anonymous, closes_at, closed, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)')
      .bind(p.id, p.question, p.options, p.anonymous, p.closes_at, p.created_at).run();
  }
  setClosed(id, closed) { return this.db.prepare('UPDATE polls SET closed = ? WHERE id = ?').bind(closed, id).run(); }
  async deletePoll(id) {
    await this.db.batch([this.db.prepare('DELETE FROM votes WHERE poll_id = ?').bind(id), this.db.prepare('DELETE FROM polls WHERE id = ?').bind(id)]);
  }
  upsertVote(pollId, owner, choice, at) {
    return this.db.prepare('INSERT INTO votes (poll_id, owner, choice, at) VALUES (?, ?, ?, ?) ON CONFLICT(poll_id, owner) DO UPDATE SET choice = excluded.choice, at = excluded.at')
      .bind(pollId, owner, choice, at).run();
  }
  async countFails(owner, since) {
    const r = await this.db.prepare('SELECT COUNT(*) AS n FROM pin_fails WHERE owner = ? AND at > ?').bind(owner, since).first();
    return r?.n ?? 0;
  }
  addFail(owner, at) { return this.db.prepare('INSERT INTO pin_fails (owner, at) VALUES (?, ?)').bind(owner, at).run(); }
  clearFails(owner) { return this.db.prepare('DELETE FROM pin_fails WHERE owner = ?').bind(owner).run(); }
}

const enc = new TextEncoder();

export async function pinFor(secret, owner) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new DataView(await crypto.subtle.sign('HMAC', key, enc.encode(`pin:${owner}`)));
  return String(sig.getUint32(0) % 10000).padStart(4, '0');
}

/** Constant-time string compare. */
function same(a, b) {
  a = String(a ?? ''); b = String(b ?? '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

function requireAdmin(req, env) {
  if (!env.ADMIN_KEY) throw new HttpError(500, 'ADMIN_KEY is not set on the worker.');
  if (!same(req.headers.get('X-Admin-Key'), env.ADMIN_KEY)) throw new HttpError(401, 'Wrong commissioner passcode.');
}

async function checkPin(store, env, owner, pin) {
  if (!env.PIN_SECRET) throw new HttpError(500, 'PIN_SECRET is not set on the worker.');
  if (!owner || typeof owner !== 'string') throw new HttpError(400, 'Pick your team.');
  const now = Date.now();
  if ((await store.countFails(owner, now - FAIL_WINDOW)) >= MAX_FAILS) throw new HttpError(429, 'Too many wrong PINs. Try again in an hour.');
  if (!same(String(pin ?? '').trim(), await pinFor(env.PIN_SECRET, owner))) {
    await store.addFail(owner, now);
    throw new HttpError(403, 'That PIN is not right for this team.');
  }
  await store.clearFails(owner);
}

const isClosed = (p, now = Date.now()) => !!p.closed || (p.closes_at != null && now >= p.closes_at);

function shape(p, votes) {
  const options = JSON.parse(p.options);
  const mine = votes.filter((v) => v.poll_id === p.id);
  const counts = options.map((_, i) => mine.filter((v) => v.choice === i).length);
  return {
    id: p.id,
    question: p.question,
    options,
    anonymous: !!p.anonymous,
    closesAt: p.closes_at,
    closed: isClosed(p),
    createdAt: p.created_at,
    counts,
    voters: mine.map((v) => v.owner),
    ...(p.anonymous ? {} : { votes: Object.fromEntries(mine.map((v) => [v.owner, v.choice])) }),
  };
}

async function body(req) {
  try { return await req.json(); } catch { throw new HttpError(400, 'Expected a JSON body.'); }
}

export async function handle(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const store = env.STORE ?? new D1Store(env.DB);
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const [a, id, action] = parts;
  const m = req.method;

  try {
    if (m === 'GET' && a === 'polls' && !id) {
      const [polls, votes] = await Promise.all([store.listPolls(), store.listVotes()]);
      return json({ polls: polls.map((p) => shape(p, votes)), now: Date.now() });
    }

    if (m === 'POST' && a === 'me') {
      const { owner, pin } = await body(req);
      await checkPin(store, env, owner, pin);
      const votes = (await store.listVotes()).filter((v) => v.owner === owner);
      return json({ ok: true, votes: Object.fromEntries(votes.map((v) => [v.poll_id, v.choice])) });
    }

    if (m === 'POST' && a === 'polls' && id && action === 'vote') {
      const { owner, pin, choice } = await body(req);
      await checkPin(store, env, owner, pin);
      const p = await store.getPoll(id);
      if (!p) throw new HttpError(404, 'That poll no longer exists.');
      if (isClosed(p)) throw new HttpError(409, 'This poll is closed.');
      const n = JSON.parse(p.options).length;
      if (!Number.isInteger(choice) || choice < 0 || choice >= n) throw new HttpError(400, 'Pick one of the options.');
      await store.upsertVote(id, owner, choice, Date.now());
      return json({ ok: true });
    }

    // ---- commissioner ----
    if (m === 'GET' && a === 'admin') {
      requireAdmin(req, env);
      return json({ ok: true });
    }

    if (m === 'POST' && a === 'pins') {
      requireAdmin(req, env);
      if (!env.PIN_SECRET) throw new HttpError(500, 'PIN_SECRET is not set on the worker.');
      const { owners } = await body(req);
      if (!Array.isArray(owners) || owners.length > 100) throw new HttpError(400, 'Expected a list of owners.');
      const pins = {};
      for (const o of owners) pins[o] = await pinFor(env.PIN_SECRET, String(o));
      return json({ pins });
    }

    if (m === 'POST' && a === 'polls' && !id) {
      requireAdmin(req, env);
      const b = await body(req);
      const question = String(b.question ?? '').trim().slice(0, 300);
      const options = (Array.isArray(b.options) ? b.options : []).map((o) => String(o ?? '').trim().slice(0, 120)).filter(Boolean);
      if (!question) throw new HttpError(400, 'Write a question.');
      if (options.length < 2 || options.length > 12) throw new HttpError(400, 'Give between 2 and 12 options.');
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw new HttpError(400, 'Options must be different.');
      const closesAt = b.closesAt == null || b.closesAt === '' ? null : Number(b.closesAt);
      if (closesAt != null && (!Number.isFinite(closesAt) || closesAt <= Date.now())) throw new HttpError(400, 'The closing time must be in the future.');
      const p = { id: crypto.randomUUID().slice(0, 8), question, options: JSON.stringify(options), anonymous: b.anonymous ? 1 : 0, closes_at: closesAt, created_at: Date.now() };
      await store.insertPoll(p);
      return json({ ok: true, id: p.id }, 201);
    }

    if (m === 'POST' && a === 'polls' && id && (action === 'close' || action === 'reopen')) {
      requireAdmin(req, env);
      const p = await store.getPoll(id);
      if (!p) throw new HttpError(404, 'That poll no longer exists.');
      if (action === 'reopen' && p.closes_at != null && Date.now() >= p.closes_at) throw new HttpError(409, 'Its closing time has passed, so it cannot reopen.');
      await store.setClosed(id, action === 'close' ? 1 : 0);
      return json({ ok: true });
    }

    if (m === 'DELETE' && a === 'polls' && id && !action) {
      requireAdmin(req, env);
      await store.deletePoll(id);
      return json({ ok: true });
    }

    return fail(404, 'Not found');
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.message);
    console.error(err);
    return fail(500, 'Something went wrong on the polls server.');
  }
}

export default { fetch: handle };
