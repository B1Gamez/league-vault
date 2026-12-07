// Home "Top scorers" card: the league's best fantasy players this week and this
// season, and whose roster they're on. While a week is live it re-fetches that
// week's matchups straight from Sleeper every minute (bypassing the app cache)
// and repaints only this card.
import { html, fmt, teamCell } from '../ui.js';
import { loadPlayers, playerName, playerPos, playerTeam } from '../extras.js';

const API = 'https://api.sleeper.app/v1';
const POLL_MS = 60_000;
const POSITIONS = ['All', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF'];

// Survives re-renders of Home so the chosen tab and filter stick.
const ui = { view: 'week', pos: 'All', more: false };
let live = null; // { key, entries, at }
let timer = null;
let players = null;
let lastModel = null;

const toEntries = (ms) =>
  (ms || []).map((m) => {
    const pl = (m.players || []).filter(Boolean);
    return { r: m.roster_id, st: (m.starters || []).filter((x) => x && x !== '0'), pl, pp: pl.map((id) => Number(m.players_points?.[id] ?? 0)) };
  });

function weekEntries(model) {
  const cur = model.current;
  const wk = model.liveWeek;
  if (wk && live?.key === `${cur.id}:${wk}`) return live.entries;
  return wk ? cur.weeks[wk] || [] : [];
}

/** Every player on a roster this week, with points and whether he started. */
function weekRows(model) {
  const rows = [];
  for (const e of weekEntries(model)) {
    const started = new Set(e.st);
    e.pl.forEach((pid, i) => rows.push({ pid, rid: e.r, pts: e.pp[i] ?? 0, bench: !started.has(pid) }));
  }
  return rows;
}

/** Season totals (points scored while on a league roster), credited to the current roster. */
function seasonRows(model) {
  const cur = model.current;
  const wk = model.liveWeek;
  const last = Math.max(wk ?? 0, Math.min(cur.completedThrough ?? 0, cur.weeks.length - 1));
  const tot = new Map();
  for (let w = 1; w <= last; w++) {
    const entries = w === wk ? weekEntries(model) : cur.weeks[w] || [];
    const seen = new Set();
    for (const e of entries) {
      e.pl?.forEach((pid, i) => {
        if (seen.has(pid)) return;
        seen.add(pid);
        const t = tot.get(pid) ?? { pts: 0, games: 0 };
        const p = e.pp[i] ?? 0;
        t.pts += p;
        if (p !== 0) t.games++;
        tot.set(pid, t);
      });
    }
  }
  // Current owner: whoever rosters him in the newest week we have.
  const owner = new Map();
  for (let w = last; w >= 1 && !owner.size; w--) {
    for (const e of w === wk ? weekEntries(model) : cur.weeks[w] || []) e.pl?.forEach((pid) => owner.set(pid, e.r));
  }
  return [...tot].map(([pid, t]) => ({ pid, rid: owner.get(pid) ?? null, pts: t.pts, games: t.games }));
}

const posOf = (pid) => playerPos(players, pid)[0] || '';

function body(model) {
  const cur = model.current;
  const wk = model.liveWeek;
  if (!players) return html`<div class="ts-loading muted">Loading top scorers…</div>`;
  const view = wk ? ui.view : 'season';
  let rows = view === 'week' ? weekRows(model) : seasonRows(model);
  if (ui.pos !== 'All') rows = rows.filter((r) => posOf(r.pid) === ui.pos);
  rows.sort((a, b) => b.pts - a.pts);
  const n = ui.more ? 25 : 10;
  const shown = rows.slice(0, n).filter((r) => r.pts !== 0 || view === 'season');
  const btn = (attr, val, label, on) => html`<button type="button" class="${on ? 'active' : ''}" data-${attr}="${val}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  const status = live?.at
    ? `Live · updated ${new Date(live.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · refreshes every minute`
    : wk ? 'Refreshes every minute' : '';

  return html`
    <div class="section-head ts-head">
      <h2>⭐ Top scorers</h2>
      ${wk ? html`<div class="seg ts-seg">${btn('ts-view', 'week', `Week ${wk}`, view === 'week')}${btn('ts-view', 'season', `${cur.year} season`, view === 'season')}</div>` : ''}
    </div>
    <div class="ts-pos">${POSITIONS.map((p) => html`<button type="button" class="chip ${ui.pos === p ? 'on' : ''}" data-ts-pos="${p}" aria-pressed="${ui.pos === p ? 'true' : 'false'}">${p}</button>`)}</div>
    ${shown.length
      ? html`<ol class="ts-list">${shown.map(
          (r, i) => html`<li class="ts-row">
            <span class="rk">${i + 1}</span>
            <span class="ts-player">
              <span class="ts-name">${playerName(players, r.pid)}</span>
              <span class="ts-meta"><span class="pos pos-${posOf(r.pid)}">${posOf(r.pid)}</span>${playerTeam(players, r.pid) ? ` · ${playerTeam(players, r.pid)}` : ''}${view === 'season' && r.games ? ` · ${fmt.pts1(r.pts / r.games)}/wk` : ''}${r.bench ? html` <span class="badge">Bench</span>` : ''}</span>
            </span>
            <span class="ts-owner">${r.rid != null ? teamCell(model, cur, r.rid, { sub: false, size: 'sm' }) : html`<span class="muted">Free agent</span>`}</span>
            <span class="ts-pts">${fmt.pts(r.pts)}</span>
          </li>`
        )}</ol>`
      : html`<p class="note">No points scored${ui.pos !== 'All' ? ` by a ${ui.pos}` : ''} yet${view === 'week' ? ` in Week ${wk}` : ''}.</p>`}
    <div class="ts-foot">
      <span class="note">${status}${view === 'season' ? `${status ? ' · ' : ''}Points scored on a league roster` : ''}</span>
      ${rows.length > 10 ? html`<button type="button" class="ts-more" data-ts-more>${ui.more ? 'Show top 10' : 'Show top 25'}</button>` : ''}
    </div>`;
}

function paint(model) {
  const el = document.getElementById('top-scorers');
  if (el) el.innerHTML = String(body(model));
  return el;
}

async function poll(model) {
  const cur = model.current;
  const wk = model.liveWeek;
  if (!wk) return;
  try {
    const res = await fetch(`${API}/league/${cur.id}/matchups/${wk}`, { cache: 'no-store' });
    if (!res.ok) return;
    live = { key: `${cur.id}:${wk}`, entries: toEntries(await res.json()), at: Date.now() };
    paint(model);
  } catch {
    /* offline: keep what we have */
  }
}

function mount(model, tries = 0) {
  const el = document.getElementById('top-scorers');
  if (!el) {
    if (tries < 40) requestAnimationFrame(() => mount(model, tries + 1));
    return;
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tsView) ui.view = b.dataset.tsView;
    else if (b.dataset.tsPos) ui.pos = b.dataset.tsPos;
    else if ('tsMore' in b.dataset) ui.more = !ui.more;
    else return;
    paint(model);
  });
  loadPlayers(model)
    .then((p) => { players = p; paint(model); })
    .catch(() => { el.innerHTML = String(html`<p class="note">Couldn't load player names.</p>`); });

  clearInterval(timer);
  timer = null;
  if (!model.liveWeek) return;
  poll(model);
  timer = setInterval(() => {
    if (!document.getElementById('top-scorers')) { clearInterval(timer); timer = null; return; }
    if (!document.hidden) poll(model);
  }, POLL_MS);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && timer && lastModel) poll(lastModel);
});

export function topScorersSection(model) {
  if (!model.current?.started) return '';
  lastModel = model;
  setTimeout(() => mount(model), 0);
  return html`<section class="section card ts" id="top-scorers">${body(model)}</section>`;
}
