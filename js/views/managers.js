import { html, fmt, avatar, table, tile, ownerCell, teamCell, rankList, recordHeat, empty } from '../ui.js';
import { memo, careerStats, h2hTable, seasonStandings, seasonFinish, wpct, sideOf } from '../stats.js';

export function managersView(ctx) {
  const { model } = ctx;
  const career = memo(model, 'career', () => careerStats(model));
  const rows = [...career].sort((a, b) => b.titles - a.titles || (b.pct ?? 0) - (a.pct ?? 0));
  return {
    title: 'Managers',
    html: html`
      <div class="page-head"><div><h1>Managers</h1><div class="sub">Career profiles for everyone who has played in the league.</div></div></div>
      <div class="grid grid-3">${rows.map((r) => {
        const o = model.owners.get(r.owner);
        return html`<a class="card" href="#/manager/${encodeURIComponent(r.owner)}" style="color:var(--text);text-decoration:none;display:flex;gap:12px;align-items:center">
          ${avatar(o.avatar, o.name, 'lg')}
          <div style="min-width:0">
            <div class="who-name" style="font-size:1.05rem">${o.name} ${r.titles ? html`<span class="trophies">${'🏆'.repeat(r.titles)}</span>` : ''}</div>
            <div class="muted" style="font-size:.85rem">${fmt.rec(r.w, r.l, r.t)} · ${fmt.wpct(r.pct)} · ${r.apps} playoff${r.apps === 1 ? '' : 's'}</div>
            <div class="muted" style="font-size:.8rem">${r.seasons} season${r.seasons === 1 ? '' : 's'} · ${o.years[0]}–${o.years.at(-1)}</div>
          </div></a>`;
      })}</div>`,
  };
}

export function managerView(ctx, [id]) {
  const { model } = ctx;
  const o = model.owners.get(id);
  if (!o) return empty('Manager not found.');
  const c = memo(model, 'career', () => careerStats(model)).find((r) => r.owner === id);
  const h2h = memo(model, 'h2h:all', () => h2hTable(model, ['regular', 'playoff'])).get(id) ?? new Map();

  const seasons = model.seasons
    .map((s) => {
      const team = [...s.rosters.values()].find((t) => t.owner === id);
      if (!team || !s.started) return null;
      const st = seasonStandings(s).find((r) => r.rid === team.rid);
      return { s, team, st, finish: seasonFinish(s, team.rid) };
    })
    .filter(Boolean)
    .reverse();

  const seasonCols = [
    { label: 'Season', value: (x) => x.s.year, render: (x) => html`<a href="#/standings/${x.s.year}">${x.s.year}</a>` },
    { label: 'Team', value: (x) => x.team.name, render: (x) => teamCell(model, x.s, x.team.rid, { sub: false }), cls: 'team-col' },
    { label: 'Record', value: (x) => x.st.wins, render: (x) => fmt.rec(x.st.recW, x.st.recL, x.st.recT), cls: 'num' },
    { label: 'Seed', value: (x) => x.st.seed, render: (x) => `${x.st.seed} / ${x.s.rosters.size}`, cls: 'num' },
    { label: 'PF', value: (x) => x.st.pf.toFixed(2), render: (x) => fmt.pts1(x.st.pf), cls: 'num' },
    { label: 'Luck', value: (x) => x.st.luck.toFixed(2), render: (x) => fmt.signed(x.st.luck), cls: 'num' },
    { label: 'Finish', value: (x) => x.finish?.rank ?? 99, render: (x) => (x.finish ? html`<span class="badge ${x.finish.cls}">${x.finish.label}</span>` : html`<span class="badge live">In progress</span>`) },
  ];

  const rivals = [...h2h.entries()].map(([opp, r]) => ({ opp, ...r, n: r.w + r.l + r.t, pct: wpct(r.w, r.l, r.t) }));
  const rivalCols = [
    { label: 'Opponent', value: (r) => model.owners.get(r.opp)?.name, render: (r) => ownerCell(model, r.opp, { size: 'sm' }), cls: 'team-col' },
    { label: 'Record', value: (r) => r.pct, render: (r) => fmt.rec(r.w, r.l, r.t), cls: 'num', style: (r) => recordHeat(r.pct) },
    { label: 'Games', value: (r) => r.n, cls: 'num' },
    { label: 'Avg for', value: (r) => (r.pf / r.n).toFixed(2), render: (r) => fmt.pts1(r.pf / r.n), cls: 'num' },
    { label: 'Avg against', value: (r) => (r.pa / r.n).toFixed(2), render: (r) => fmt.pts1(r.pa / r.n), cls: 'num' },
    { label: '', sort: false, render: (r) => html`<a href="#/h2h/${encodeURIComponent(id)}/${encodeURIComponent(r.opp)}">Series →</a>` },
  ];
  const qualified = rivals.filter((r) => r.n >= 3);
  const nemesis = [...qualified].sort((a, b) => a.pct - b.pct || b.n - a.n)[0];
  const victim = [...qualified].sort((a, b) => b.pct - a.pct || b.n - a.n)[0];

  const sides = model.games
    .filter((g) => g.final && g.type !== 'consolation' && (g.oa === id || g.ob === id) && g.oa !== g.ob)
    .map((g) => ({ g, ...sideOf(g, id), owner: id }));
  const best = [...sides].sort((a, b) => b.pts - a.pts).slice(0, 5);
  const worst = [...sides].filter((s) => s.pts > 0).sort((a, b) => a.pts - b.pts).slice(0, 5);
  const gameItem = (s) => html`<div class="rl-main"><div class="who-name">vs ${model.owners.get(s.oppOwner)?.name}</div><div class="rl-when">${fmt.when(s.g)} · ${s.pts > s.opp ? 'W' : s.pts < s.opp ? 'L' : 'T'} ${fmt.pts(s.pts)}–${fmt.pts(s.opp)}</div></div><div class="rl-val">${fmt.pts(s.pts)}</div>`;

  return {
    title: o.name,
    html: html`
      <div class="profile-head">
        ${avatar(o.avatar, o.name, 'xl')}
        <div><h1>${o.name} ${c?.titles ? html`<span class="trophies">${'🏆'.repeat(c.titles)}</span>` : ''}</h1>
        <div class="sub muted">${c?.seasons ?? 0} season${c?.seasons === 1 ? '' : 's'} · ${o.years[0]}–${o.years.at(-1)}${c?.titleYears.length ? ` · Champion ${c.titleYears.join(', ')}` : ''}</div></div>
      </div>
      ${c
        ? html`<div class="grid grid-tiles">
            ${tile('Regular season', fmt.rec(c.w, c.l, c.t), `${fmt.wpct(c.pct)} win %`)}
            ${tile('Playoffs', fmt.rec(c.pw, c.pl, c.pt), `${c.apps} appearance${c.apps === 1 ? '' : 's'}`)}
            ${tile('Titles', `${c.titles}`, c.runnerUps ? `${c.runnerUps} runner-up finish${c.runnerUps === 1 ? '' : 'es'}` : '')}
            ${tile('Points per game', fmt.pts(c.ppg), `${fmt.pts1(c.pf)} total`)}
            ${nemesis ? tile('Nemesis', model.owners.get(nemesis.opp)?.name, `${fmt.rec(nemesis.w, nemesis.l, nemesis.t)} against them`) : ''}
            ${victim ? tile('Favorite victim', model.owners.get(victim.opp)?.name, `${fmt.rec(victim.w, victim.l, victim.t)} against them`) : ''}
          </div>`
        : ''}
      <section class="section"><h2>Season by season</h2>${seasons.length ? table(seasonCols, seasons) : empty('No completed games yet.')}</section>
      <section class="section"><h2>Head-to-head</h2>${rivals.length ? table(rivalCols, rivals.sort((a, b) => b.n - a.n)) : empty('No games yet.')}</section>
      <section class="section"><div class="grid grid-2">
        ${rankList('Best games', best, gameItem)}
        ${rankList('Worst games', worst, gameItem)}
      </div></section>`,
  };
}
