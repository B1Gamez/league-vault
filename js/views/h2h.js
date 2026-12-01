import { html, raw, fmt, avatar, segmented, recordHeat, table, ownerCell, empty, tile } from '../ui.js';
import { memo, h2hTable, wpct, sideOf } from '../stats.js';
import { seriesText } from './home.js';

const TYPES = {
  all: { label: 'All games', types: ['regular', 'playoff'] },
  regular: { label: 'Regular season', types: ['regular'] },
  playoff: { label: 'Playoffs', types: ['playoff'] },
};

const typeOf = (q) => (TYPES[q.type] ? q.type : 'all');
const tableFor = (model, key) => memo(model, `h2h:${key}`, () => h2hTable(model, TYPES[key].types));

function activeOwners(model, M) {
  return [...model.owners.values()]
    .filter((o) => M.has(o.id))
    .sort((a, b) => b.years.at(-1) - a.years.at(-1) || a.name.localeCompare(b.name));
}

export function h2hView(ctx, _params, query) {
  const { model } = ctx;
  const key = typeOf(query);
  const M = tableFor(model, key);
  const owners = activeOwners(model, M);
  const seg = segmented(Object.entries(TYPES).map(([k, v]) => ({ label: v.label, href: `#/h2h?type=${k}`, active: k === key })));

  // Rivalry leaderboards
  const pairs = [];
  for (const [a, m] of M) for (const [b, r] of m) if (a < b) pairs.push({ a, b, r, n: r.w + r.l + r.t });
  const mostPlayed = [...pairs].sort((x, y) => y.n - x.n).slice(0, 8);
  const lopsided = pairs
    .filter((p) => p.n >= 4)
    .map((p) => ({ ...p, dom: Math.abs(wpct(p.r.w, p.r.l, p.r.t) - 0.5) }))
    .sort((x, y) => y.dom - x.dom || y.n - x.n)
    .slice(0, 8);

  const rivalryRow = (p) => {
    const lead = p.r.w >= p.r.l ? p.a : p.b;
    const rec = p.r.w >= p.r.l ? p.r : { w: p.r.l, l: p.r.w, t: p.r.t };
    const other = lead === p.a ? p.b : p.a;
    return html`<li><span class="rk"></span><div class="rl-main"><a class="who-name" href="#/h2h/${encodeURIComponent(lead)}/${encodeURIComponent(other)}">${model.owners.get(lead)?.name} vs ${model.owners.get(other)?.name}</a><div class="rl-when">${p.n} games · avg margin ${fmt.pts1(Math.abs(p.r.pf - p.r.pa) / p.n)}</div></div><div class="rl-val">${fmt.rec(rec.w, rec.l, rec.t)}</div></li>`;
  };

  return {
    title: 'Head-to-Head',
    html: html`
      <div class="page-head">
        <div><h1>Head-to-Head</h1><div class="sub">Every manager vs every manager, all-time. Read across a row: that manager's record against each column. Tap a cell for the full series.</div></div>
        <div class="controls">${seg}</div>
      </div>
      ${owners.length < 2
        ? empty('No completed games yet.')
        : html`<div class="table-wrap"><table class="matrix">
            <thead><tr><th class="sticky-col">Manager</th>${owners.map(
              (o) => html`<th class="rot" title="${o.name}"><div class="col-head">${avatar(o.avatar, o.name, 'sm')}<span>${o.name}</span></div></th>`
            )}<th class="num">Total</th></tr></thead>
            <tbody>${owners.map((a) => {
              let tw = 0, tl = 0, tt = 0;
              const cells = owners.map((b) => {
                if (a.id === b.id) return html`<td class="cell self"></td>`;
                const r = M.get(a.id)?.get(b.id);
                if (!r) return html`<td class="cell muted">–</td>`;
                tw += r.w; tl += r.l; tt += r.t;
                return html`<td class="cell" style="${recordHeat(wpct(r.w, r.l, r.t))}"><a href="#/h2h/${encodeURIComponent(a.id)}/${encodeURIComponent(b.id)}" title="${a.name} vs ${b.name}">${fmt.rec(r.w, r.l, r.t)}</a></td>`;
              });
              return html`<tr><td class="sticky-col">${ownerCell(model, a.id, { size: 'sm' })}</td>${cells}<td class="num"><strong>${fmt.rec(tw, tl, tt)}</strong></td></tr>`;
            })}</tbody></table></div>

          <div class="grid grid-2 section">
            <section class="card"><h3>Most-played rivalries</h3><ol class="rank-list">${mostPlayed.map(rivalryRow)}</ol></section>
            <section class="card"><h3>Most lopsided (4+ games)</h3>${lopsided.length ? html`<ol class="rank-list">${lopsided.map(rivalryRow)}</ol>` : html`<p class="muted">Not enough games yet.</p>`}</section>
          </div>`}`,
  };
}

export function h2hDetailView(ctx, [a, b], query) {
  const { model } = ctx;
  const key = typeOf(query);
  const oa = model.owners.get(a);
  const ob = model.owners.get(b);
  if (!oa || !ob) return empty('Manager not found.');
  const reg = tableFor(model, 'regular').get(a)?.get(b);
  const po = tableFor(model, 'playoff').get(a)?.get(b);
  const rec = tableFor(model, key).get(a)?.get(b) ?? { w: 0, l: 0, t: 0, pf: 0, pa: 0, games: [] };
  const games = rec.games;
  const n = games.length;

  const sides = games.map((g) => ({ g, ...sideOf(g, a) }));
  const bigA = [...sides].filter((s) => s.pts > s.opp).sort((x, y) => y.pts - y.opp - (x.pts - x.opp))[0];
  const bigB = [...sides].filter((s) => s.pts < s.opp).sort((x, y) => y.opp - y.pts - (x.opp - x.pts))[0];
  let streak = { value: '—', sub: '' };
  if (n) {
    const res = (s) => (s.pts > s.opp ? a : s.pts < s.opp ? b : 'T');
    const lastRes = res(sides[n - 1]);
    let k = 0;
    for (let i = n - 1; i >= 0 && res(sides[i]) === lastRes; i--) k++;
    streak = lastRes === 'T'
      ? { value: `T${k}`, sub: 'Last meeting was a tie' }
      : { value: model.owners.get(lastRes).name, sub: `Won the last ${k} meeting${k === 1 ? '' : 's'}` };
  }

  const ownerOptions = (sel) =>
    [...model.owners.values()]
      .sort((x, y) => x.name.localeCompare(y.name))
      .map((o) => html`<option value="${o.id}" ${o.id === sel ? raw('selected') : ''}>${o.name}</option>`);

  const seg = segmented(Object.entries(TYPES).map(([k, v]) => ({ label: v.label, href: `#/h2h/${a}/${b}?type=${k}`, active: k === key })));

  const cols = [
    { label: 'Season', value: (s) => s.g.year * 100 + s.g.week, render: (s) => html`<a href="#/matchup/${s.g.year}/${s.g.week}/${s.rid}">${s.g.year} · Wk ${s.g.week}</a>` },
    { label: 'Type', value: (s) => s.g.type, render: (s) => (s.g.type === 'playoff' ? html`<span class="badge playoff">Playoffs</span>` : 'Regular') },
    { label: oa.name, value: (s) => s.pts, render: (s) => html`<span class="${s.pts > s.opp ? 'good' : ''}">${fmt.pts(s.pts)}</span>`, cls: 'num' },
    { label: ob.name, value: (s) => s.opp, render: (s) => html`<span class="${s.opp > s.pts ? 'good' : ''}">${fmt.pts(s.opp)}</span>`, cls: 'num' },
    { label: 'Margin', value: (s) => s.pts - s.opp, render: (s) => fmt.signed(s.pts - s.opp, 2), cls: 'num' },
  ];

  return {
    title: `${oa.name} vs ${ob.name}`,
    html: html`
      <div class="page-head">
        <div class="controls">
          <select class="select" id="h2h-a" aria-label="Manager A">${ownerOptions(a)}</select>
          <span class="muted">vs</span>
          <select class="select" id="h2h-b" aria-label="Manager B">${ownerOptions(b)}</select>
        </div>
        <div class="controls">${seg}</div>
      </div>
      <div class="vs-head card">
        <a class="vs-side" href="#/manager/${encodeURIComponent(a)}">${avatar(oa.avatar, oa.name, 'xl')}<span class="name">${oa.name}</span></a>
        <div class="vs-score">${rec.w} – ${rec.l}${rec.t ? ` – ${rec.t}` : ''}<small>${n ? seriesText(model, a, b, rec) : 'Never played'}</small></div>
        <a class="vs-side" href="#/manager/${encodeURIComponent(b)}">${avatar(ob.avatar, ob.name, 'xl')}<span class="name">${ob.name}</span></a>
      </div>
      ${n
        ? html`<div class="grid grid-tiles section" style="margin-top:12px">
            ${tile('Regular season', reg ? fmt.rec(reg.w, reg.l, reg.t) : '0-0', `${oa.name}'s record`)}
            ${tile('Playoffs', po ? fmt.rec(po.w, po.l, po.t) : '0-0', po ? `${po.w + po.l + po.t} playoff meetings` : 'Never met in playoffs')}
            ${tile('Avg score', `${fmt.pts1(rec.pf / n)} – ${fmt.pts1(rec.pa / n)}`, `Total ${fmt.pts1(rec.pf)} – ${fmt.pts1(rec.pa)}`)}
            ${tile('Current streak', streak.value, streak.sub)}
            ${bigA ? tile(`${oa.name}'s biggest win`, `+${fmt.pts(bigA.pts - bigA.opp)}`, `${fmt.pts(bigA.pts)}–${fmt.pts(bigA.opp)} · ${bigA.g.year} Wk ${bigA.g.week}`) : ''}
            ${bigB ? tile(`${ob.name}'s biggest win`, `+${fmt.pts(bigB.opp - bigB.pts)}`, `${fmt.pts(bigB.opp)}–${fmt.pts(bigB.pts)} · ${bigB.g.year} Wk ${bigB.g.week}`) : ''}
          </div>
          <section class="section"><h2>Game log</h2>${table(cols, [...sides].reverse())}</section>`
        : empty(`${oa.name} and ${ob.name} have not played${key === 'playoff' ? ' in the playoffs' : ''}.`)}`,
    mount(el) {
      const go = () => {
        const x = el.querySelector('#h2h-a').value;
        const y = el.querySelector('#h2h-b').value;
        if (x !== y) location.hash = `#/h2h/${encodeURIComponent(x)}/${encodeURIComponent(y)}?type=${key}`;
      };
      el.querySelector('#h2h-a').addEventListener('change', go);
      el.querySelector('#h2h-b').addEventListener('change', go);
    },
  };
}
