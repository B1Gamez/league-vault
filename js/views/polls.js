// Polls: the commissioner posts questions, each team votes once (with its PIN)
// and can change its vote until the poll closes.
import { html, raw, avatar, teamCell, empty } from '../ui.js';
import {
  pollsEnabled, listPolls, checkVoter, castVote, checkAdmin, createPoll, closePoll, deletePoll, teamPins,
  voter, setVoter, adminKey, setAdminKey,
} from '../polls.js';

const st = { polls: [], mine: {}, admin: false, pins: null, flash: null, error: null, busy: false };

const teams = (model) => [...model.current.rosters.values()].sort((a, b) => a.name.localeCompare(b.name));
const teamOf = (model, owner) => [...model.current.rosters.values()].find((t) => t.owner === owner);

function when(ts) {
  return new Date(ts).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function miniAv(model, owner) {
  const t = teamOf(model, owner);
  return html`<span title="${t?.name ?? ''}">${avatar(t?.avatar, t?.name, 'sm')}</span>`;
}

function pollCard(model, p) {
  const total = p.counts.reduce((a, b) => a + b, 0);
  const nTeams = model.current.rosters.size;
  const me = voter();
  const myChoice = me ? st.mine[p.id] ?? (p.votes ? p.votes[me.owner] : undefined) : undefined;
  const top = Math.max(...p.counts);
  const waiting = teams(model).filter((t) => !p.voters.includes(t.owner));
  return html`<article class="card poll ${p.closed ? 'closed' : ''}">
    <div class="poll-head">
      <h3 class="poll-q">${p.question}</h3>
      <div class="poll-badges">
        ${p.closed ? html`<span class="badge">Closed</span>` : html`<span class="badge good-badge">Open</span>`}
        <span class="badge" title="${p.anonymous ? 'Only totals are shown' : 'Everyone can see who picked what'}">${p.anonymous ? '🔒 Anonymous' : '👀 Public'}</span>
      </div>
    </div>
    <div class="poll-meta">${p.closed ? (p.closesAt ? `Closed ${when(Math.min(p.closesAt, Date.now()))}` : 'Closed') : p.closesAt ? `Closes ${when(p.closesAt)}` : 'Open until the commissioner closes it'} · ${total} of ${nTeams} teams voted</div>
    <div class="poll-opts" role="group" aria-label="${p.question}">
      ${p.options.map((o, i) => {
        const n = p.counts[i];
        const pct = total ? Math.round((n / total) * 100) : 0;
        const won = p.closed && total && n === top;
        const voters = p.votes ? Object.entries(p.votes).filter(([, c]) => c === i).map(([ow]) => ow) : [];
        return html`<button type="button" class="poll-opt ${myChoice === i ? 'mine' : ''} ${won ? 'won' : ''}" data-poll="${p.id}" data-choice="${i}" ${p.closed ? raw('disabled') : ''} aria-pressed="${myChoice === i ? 'true' : 'false'}">
          <span class="poll-fill" style="width:${pct}%"></span>
          <span class="poll-label">${myChoice === i ? '✓ ' : ''}${won ? '🏆 ' : ''}${o}</span>
          <span class="poll-voters">${voters.map((ow) => miniAv(model, ow))}</span>
          <span class="poll-count">${n} · ${pct}%</span>
        </button>`;
      })}
    </div>
    ${!p.closed && waiting.length
      ? html`<div class="poll-waiting"><span>Waiting on</span>${waiting.map((t) => miniAv(model, t.owner))}</div>`
      : ''}
    ${st.admin
      ? html`<div class="poll-admin">
          ${p.closed
            ? (!p.closesAt || p.closesAt > Date.now()) ? html`<button type="button" class="btn secondary" data-admin="reopen" data-poll="${p.id}">Reopen</button>` : ''
            : html`<button type="button" class="btn secondary" data-admin="close" data-poll="${p.id}">Close now</button>`}
          <button type="button" class="btn secondary danger" data-admin="delete" data-poll="${p.id}">Delete</button>
        </div>`
      : ''}
  </article>`;
}

function voterBox(model) {
  const me = voter();
  const t = me && teamOf(model, me.owner);
  if (t) {
    return html`<div class="card poll-voter">
      <span class="muted">Voting as</span> ${teamCell(model, model.current, t.rid, { sub: false })}
      <button type="button" class="btn secondary" data-act="signout">Switch team</button>
    </div>`;
  }
  return html`<form class="card poll-voter poll-signin" data-form="signin">
    <div class="poll-signin-title">Sign in to vote</div>
    <select class="select" name="owner" aria-label="Your team" required>
      <option value="">Pick your team…</option>
      ${teams(model).map((t) => html`<option value="${t.owner}">${t.name}</option>`)}
    </select>
    <input class="input" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="4-digit PIN" aria-label="Team PIN" required>
    <button class="btn" type="submit">Sign in</button>
    <p class="note">Your commissioner has your team's PIN. This device remembers it.</p>
  </form>`;
}

function adminBox(model) {
  if (!st.admin) {
    return html`<details class="card poll-commish" ${adminKey() ? raw('open') : ''}>
      <summary>Commissioner tools</summary>
      <form class="poll-signin" data-form="admin">
        <input class="input" type="password" name="key" autocomplete="current-password" placeholder="Commissioner passcode" aria-label="Commissioner passcode" required>
        <button class="btn" type="submit">Unlock</button>
      </form>
    </details>`;
  }
  return html`<details class="card poll-commish" open>
    <summary>Commissioner tools</summary>
    <form class="poll-new" data-form="new">
      <label class="lbl" for="pq">Question</label>
      <input class="input" id="pq" name="question" maxlength="300" placeholder="Should we add a second flex spot next season?" required>
      <label class="lbl" for="po">Options <span class="muted">(one per line, 2–12)</span></label>
      <textarea class="input" id="po" name="options" rows="4" placeholder="Yes&#10;No" required></textarea>
      <div class="poll-new-row">
        <label class="poll-field"><span class="lbl">Closes <span class="muted">(optional)</span></span><input class="input" type="datetime-local" name="closesAt"></label>
        <label class="poll-check"><input type="checkbox" name="anonymous"> Anonymous (hide who picked what)</label>
      </div>
      <button class="btn" type="submit">Post poll</button>
    </form>
    <div class="poll-pins">
      ${st.pins
        ? html`<div class="table-wrap"><table><thead><tr><th>Team</th><th class="num">PIN</th></tr></thead><tbody>${teams(model).map(
            (t) => html`<tr><td class="team-col">${teamCell(model, model.current, t.rid)}</td><td class="num"><code class="pin">${st.pins[t.owner] ?? '—'}</code></td></tr>`
          )}</tbody></table></div>
          <p class="note">Send each manager their own PIN privately. PINs never change unless you change PIN_SECRET on the server.</p>
          <button type="button" class="btn secondary" data-act="hidepins">Hide PINs</button>`
        : html`<button type="button" class="btn secondary" data-act="pins">Show team PINs</button>`}
      <button type="button" class="btn secondary" data-act="lock">Lock commissioner tools</button>
    </div>
  </details>`;
}

function page(model) {
  const open = st.polls.filter((p) => !p.closed);
  const closed = st.polls.filter((p) => p.closed);
  return html`
    <div class="page-head"><div><h1>🗳️ Polls</h1><div class="sub">The commissioner asks, the league decides · one vote per team</div></div></div>
    ${st.flash ? html`<div class="poll-flash ${st.flash.kind}" role="status">${st.flash.text}</div>` : ''}
    ${st.error ? html`<div class="card error-box">${st.error}</div>` : ''}
    ${voterBox(model)}
    <section class="section">
      <div class="section-head"><h2>Open polls</h2></div>
      ${open.length ? html`<div class="poll-list">${open.map((p) => pollCard(model, p))}</div>` : empty('No open polls right now.')}
    </section>
    ${closed.length
      ? html`<section class="section"><div class="section-head"><h2>Results</h2></div><div class="poll-list">${closed.map((p) => pollCard(model, p))}</div></section>`
      : ''}
    <section class="section">${adminBox(model)}</section>`;
}

async function load() {
  try {
    st.polls = (await listPolls()).polls;
    st.error = null;
  } catch (e) {
    st.error = e.message;
  }
  const me = voter();
  if (me) {
    try {
      st.mine = (await checkVoter(me.owner, me.pin)).votes;
    } catch (e) {
      if (e.status === 403) setVoter(null);
      st.mine = {};
    }
  } else st.mine = {};
}

function paint(model) {
  const root = document.getElementById('polls-root');
  if (root) root.innerHTML = String(page(model));
}

const flash = (kind, text) => { st.flash = { kind, text }; };

async function run(model, fn) {
  if (st.busy) return;
  st.busy = true;
  document.getElementById('polls-root')?.classList.add('busy');
  try {
    await fn();
  } catch (e) {
    flash('bad', e.message);
    if (e.status === 401) { st.admin = false; setAdminKey(null); }
  } finally {
    st.busy = false;
    paint(model);
    document.getElementById('polls-root')?.classList.remove('busy');
  }
}

function mount(model, tries = 0) {
  const root = document.getElementById('polls-root');
  if (!root) {
    if (tries < 40) requestAnimationFrame(() => mount(model, tries + 1));
    return;
  }
  if (root.dataset.mounted) return;
  root.dataset.mounted = '1';

  root.addEventListener('click', (e) => {
    const opt = e.target.closest('button.poll-opt');
    if (opt && !opt.disabled) {
      if (!voter()) {
        flash('bad', 'Sign in with your team and PIN first.');
        paint(model);
        root.querySelector('[data-form="signin"] select')?.focus();
        return;
      }
      const id = opt.dataset.poll;
      const choice = Number(opt.dataset.choice);
      run(model, async () => {
        await castVote(id, choice);
        await load();
        flash('good', 'Vote saved. You can change it until the poll closes.');
      });
      return;
    }
    const b = e.target.closest('button[data-act], button[data-admin]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'signout') { setVoter(null); st.mine = {}; st.flash = null; paint(model); return; }
    if (act === 'hidepins') { st.pins = null; paint(model); return; }
    if (act === 'lock') { setAdminKey(null); st.admin = false; st.pins = null; paint(model); return; }
    if (act === 'pins') {
      run(model, async () => {
        st.pins = (await teamPins(teams(model).map((t) => t.owner))).pins;
        st.flash = null;
      });
      return;
    }
    const id = b.dataset.poll;
    if (b.dataset.admin === 'delete' && !confirm('Delete this poll and all of its votes? This cannot be undone.')) return;
    run(model, async () => {
      if (b.dataset.admin === 'delete') await deletePoll(id);
      else await closePoll(id, b.dataset.admin === 'reopen');
      await load();
      flash('good', b.dataset.admin === 'delete' ? 'Poll deleted.' : b.dataset.admin === 'close' ? 'Poll closed.' : 'Poll reopened.');
    });
  });

  root.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const fd = new FormData(f);
    if (f.dataset.form === 'signin') {
      const owner = String(fd.get('owner') || '');
      const pin = String(fd.get('pin') || '').trim();
      run(model, async () => {
        st.mine = (await checkVoter(owner, pin)).votes;
        setVoter({ owner, pin });
        flash('good', `Signed in as ${teamOf(model, owner)?.name ?? 'your team'}.`);
      });
    } else if (f.dataset.form === 'admin') {
      const key = String(fd.get('key') || '');
      run(model, async () => {
        setAdminKey(key);
        await checkAdmin();
        st.admin = true;
        flash('good', 'Commissioner tools unlocked on this device.');
      });
    } else if (f.dataset.form === 'new') {
      const closes = String(fd.get('closesAt') || '');
      const payload = {
        question: String(fd.get('question') || ''),
        options: String(fd.get('options') || '').split('\n').map((s) => s.trim()).filter(Boolean),
        anonymous: !!fd.get('anonymous'),
        closesAt: closes ? new Date(closes).getTime() : null,
      };
      run(model, async () => {
        await createPoll(payload);
        await load();
        flash('good', 'Poll posted.');
      });
    }
  });
}

export async function pollsView(ctx) {
  const { model } = ctx;
  if (!(await pollsEnabled())) {
    return { title: 'Polls', html: html`<div class="page-head"><h1>🗳️ Polls</h1></div>${empty('Polls are not set up for this league yet.')}` };
  }
  st.flash = null;
  await load();
  if (adminKey()) {
    try { await checkAdmin(); st.admin = true; } catch { st.admin = false; }
  } else st.admin = false;
  setTimeout(() => mount(model), 0);
  return { title: 'Polls', html: html`<div id="polls-root">${page(model)}</div>` };
}

/** Home card: open polls, filled in after the page paints. */
export function pollsHomeSection(model) {
  setTimeout(async () => {
    const el = document.getElementById('home-polls');
    if (!el || !(await pollsEnabled())) return;
    let polls;
    try { polls = (await listPolls()).polls.filter((p) => !p.closed); } catch { return; }
    if (!polls.length || !document.body.contains(el)) return;
    const me = voter();
    const n = model.current.rosters.size;
    el.innerHTML = String(html`<a class="section card poll-teaser" href="#/polls">
      <div class="nl-teaser-kicker">🗳️ ${polls.length === 1 ? 'Open poll' : `${polls.length} open polls`}</div>
      ${polls.slice(0, 3).map((p) => {
        const voted = me && p.voters.includes(me.owner);
        return html`<div class="poll-teaser-row"><span class="poll-teaser-q">${p.question}</span><span class="poll-teaser-n">${p.voters.length}/${n} voted${me ? (voted ? ' · ✓ you voted' : html` · <b>you haven't voted</b>`) : ''}</span></div>`;
      })}
      <span class="nl-teaser-cta">Vote now →</span>
    </a>`);
  }, 0);
  return html`<div id="home-polls"></div>`;
}
