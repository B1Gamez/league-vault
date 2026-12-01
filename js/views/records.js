import { html, fmt, table, ownerCell, segmented, rankList, empty } from '../ui.js';
import { memo, careerStats, leagueRecords, seasonRecords, streaks } from '../stats.js';

const TYPES = {
  all: { label: 'All games', types: ['regular', 'playoff'] },
  regular: { label: 'Regular season', types: ['regular'] },
  playoff: { label: 'Playoffs', types: ['playoff'] },
};

export function recordsView(ctx, _p, query) {
  const { model } = ctx;
  const key = TYPES[query.type] ? query.type : 'all';
  const career = memo(model, 'career', () => careerStats(model));
  const rec = memo(model, `records:${key}`, () => leagueRecords(model, TYPES[key].types));
  const seasonal = memo(model, 'seasonRecords', () => seasonRecords(model));
  const st = memo(model, 'streaks', () => streaks(model));
  const name = (id) => model.owners.get(id)?.name ?? 'Unknown';
  const team = (g, rid) => model.season(g.year)?.rosters.get(rid)?.name;

  const sideItem = (s) => html`<div class="rl-main">${ownerCell(model, s.owner, { sub: `${fmt.when(s.g)} · vs ${name(s.oppOwner)}`, size: 'sm' })}</div><div class="rl-val">${fmt.pts(s.pts)}<small>${fmt.pts(s.opp)} opp</small></div>`;
  const gameItem = (valueFn, label) => (g) => {
    const aWon = g.pa >= g.pb;
    const [w, l, wp, lp] = aWon ? [g.oa, g.ob, g.pa, g.pb] : [g.ob, g.oa, g.pb, g.pa];
    return html`<div class="rl-main"><div class="who-name">${name(w)} def. ${name(l)}</div><div class="rl-when">${fmt.pts(wp)}–${fmt.pts(lp)} · ${fmt.when(g)}</div></div><div class="rl-val">${valueFn(g)}<small>${label}</small></div>`;
  };
  const seasonItem = (valueFn, sub) => (r) =>
    html`<div class="rl-main">${ownerCell(model, r.owner, { sub: `${r.season.year} · ${r.team.name}`, size: 'sm' })}</div><div class="rl-val">${valueFn(r)}${sub ? html`<small>${sub(r)}</small>` : ''}</div>`;
  const streakItem = (s) =>
    html`<div class="rl-main">${ownerCell(model, s.owner, { sub: `${s.from.year} Wk ${s.from.week} → ${s.to.year} Wk ${s.to.week}`, size: 'sm' })}</div><div class="rl-val">${s.len}${s.active ? html`<small class="good">active</small>` : html`<small>games</small>`}</div>`;

  const careerCols = [
    { label: 'Manager', value: (r) => name(r.owner), render: (r) => ownerCell(model, r.owner, { sub: `${r.seasons} season${r.seasons === 1 ? '' : 's'}` }), cls: 'team-col' },
    { label: 'Record', value: (r) => r.w, render: (r) => fmt.rec(r.w, r.l, r.t), cls: 'num' },
    { label: 'Win %', value: (r) => r.pct ?? 0, render: (r) => fmt.wpct(r.pct), cls: 'num' },
    { label: 'PF', value: (r) => r.pf.toFixed(2), render: (r) => fmt.pts1(r.pf), cls: 'num' },
    { label: 'PA', value: (r) => r.pa.toFixed(2), render: (r) => fmt.pts1(r.pa), cls: 'num' },
    { label: 'PPG', value: (r) => r.ppg.toFixed(2), render: (r) => fmt.pts(r.ppg), cls: 'num' },
    { label: 'Playoffs', value: (r) => r.apps, render: (r) => `${r.apps}`, cls: 'num', title: 'Playoff appearances' },
    { label: 'PO record', value: (r) => r.ppct ?? -1, render: (r) => fmt.rec(r.pw, r.pl, r.pt), cls: 'num' },
    { label: 'Titles', value: (r) => r.titles * 10 + r.runnerUps, render: (r) => html`${r.titles ? html`<span class="trophies">${'🏆'.repeat(r.titles)}</span>` : '0'}${r.runnerUps ? html` <span class="muted">· ${r.runnerUps} RU</span>` : ''}`, cls: 'num' },
  ];
  const careerRows = [...career].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));

  const seg = segmented(Object.entries(TYPES).map(([k, v]) => ({ label: v.label, href: `#/records?type=${k}`, active: k === key })));
  const pct = (r) => fmt.wpct((r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t));

  return {
    title: 'Records',
    html: html`
      <div class="page-head">
        <div><h1>League Records</h1><div class="sub">All-time bests and worsts across ${model.seasons.length} season${model.seasons.length === 1 ? '' : 's'}.</div></div>
      </div>

      <section class="section" style="margin-top:0">
        <h2>All-time standings</h2>
        ${careerRows.length ? table(careerCols, careerRows) : empty('No games yet.')}
        <p class="note">Record, win %, PF and PA are regular season only. Consolation games are excluded everywhere.</p>
      </section>

      <section class="section">
        <div class="section-head"><h2>Single-game records</h2>${seg}</div>
        <div class="grid grid-2">
          ${rankList('Highest scores', rec.high, sideItem)}
          ${rankList('Lowest scores', rec.low, sideItem)}
          ${rankList('Biggest blowouts', rec.blowouts, gameItem((g) => fmt.pts(Math.abs(g.pa - g.pb)), 'margin'))}
          ${rankList('Closest games', rec.closest, gameItem((g) => fmt.pts(Math.abs(g.pa - g.pb)), 'margin'))}
          ${rankList('Highest-scoring games', rec.shootouts, gameItem((g) => fmt.pts(g.pa + g.pb), 'combined'))}
          ${rankList('Most points in a loss', rec.bestLoss, sideItem)}
          ${rankList('Fewest points in a win', rec.worstWin, sideItem)}
        </div>
      </section>

      <section class="section">
        <h2>Season records</h2>
        <p class="note" style="margin:-4px 0 10px">Completed regular seasons only.</p>
        <div class="grid grid-2">
          ${rankList('Most points in a season', seasonal.mostPF, seasonItem((r) => fmt.pts1(r.pf), (r) => `${fmt.pts(r.ppg)} ppg`))}
          ${rankList('Fewest points in a season', seasonal.fewestPF, seasonItem((r) => fmt.pts1(r.pf), (r) => `${fmt.pts(r.ppg)} ppg`))}
          ${rankList('Best regular-season record', seasonal.bestRecord, seasonItem((r) => fmt.rec(r.w, r.l, r.t), pct))}
          ${rankList('Worst regular-season record', seasonal.worstRecord, seasonItem((r) => fmt.rec(r.w, r.l, r.t), pct))}
          ${rankList('Luckiest seasons', seasonal.luckiest, seasonItem((r) => fmt.signed(r.luck), (r) => `${fmt.rec(r.w, r.l, r.t)} vs ${r.xW.toFixed(1)} exp. wins`))}
          ${rankList('Unluckiest seasons', seasonal.unluckiest, seasonItem((r) => fmt.signed(r.luck), (r) => `${fmt.rec(r.w, r.l, r.t)} vs ${r.xW.toFixed(1)} exp. wins`))}
        </div>
      </section>

      <section class="section">
        <h2>Streaks</h2>
        <div class="grid grid-2">
          ${rankList('Longest winning streaks', st.wins, streakItem)}
          ${rankList('Longest losing streaks', st.losses, streakItem)}
        </div>
      </section>`,
  };
}
