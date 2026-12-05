import { html, fmt, table, teamCell, seasonSelect, heat, empty } from '../ui.js';
import { memo, seasonStandings, regularSeasonDone } from '../stats.js';
import { simulateSeason } from '../sim.js';
import { lineChart } from '../charts.js';
import { pairUp } from '../league.js';
import { clinchMap, withClinch, isEliminated, clinchLegend, oddsPct, oddsCertainty } from '../clinch.js';
import { actualBracket, projectedBracket, renderBracket } from '../bracket.js';
import { huntSection } from './hunt.js';

const SIMS = 10000;

function oddsSection(model, season, sim) {
  const cm = clinchMap(model, season);
  const pctCol = (label, key, title, color = 'accent') => ({
    label, title, cls: 'num pct',
    value: (t) => t[key],
    style: (t) => heat(t[key], color),
    render: (t) => oddsPct(t[key], oddsCertainty(cm, t.rid)[key]),
  });
  const cols = [
    { label: 'Team', value: (t) => t.row.team.name, render: (t) => withClinch(cm, t.rid, teamCell(model, season, t.rid)), cls: 'team-col' },
    { label: 'Record', value: (t) => t.row.wins, render: (t) => fmt.rec(t.row.recW, t.row.recL, t.row.recT), cls: 'num' },
    { label: 'PF', value: (t) => t.row.pf.toFixed(2), render: (t) => fmt.pts1(t.row.pf), cls: 'num' },
    pctCol('Playoffs', 'playoffs', `Chance to finish in the top ${sim.P}`),
    sim.byes > 0 && pctCol('Bye', 'bye', `Chance to earn a first-round bye (top ${sim.byes})`),
    pctCol('#1 seed', 'top'),
    sim.hasDivs && pctCol('Win div', 'div', 'Chance to win the division'),
    pctCol('Final', 'final', 'Chance to reach the championship game'),
    pctCol('Title', 'title', 'Chance to win the championship', 'gold'),
    pctCol(sim.toilet ? 'Last 🚽' : 'Last', 'last', sim.toilet ? 'Chance to lose the toilet bowl and finish last' : 'Chance to finish last in the regular season', 'bad'),
    { label: 'Avg seed', value: (t) => t.avgSeed.toFixed(2), render: (t) => t.avgSeed.toFixed(1), cls: 'num' },
    sim.nextWeek && {
      label: `Wk ${sim.nextWeek}: win / loss`, cls: 'num', title: `Playoff odds if the team wins vs. loses its Week ${sim.nextWeek} game`,
      value: (t) => (t.ifW ?? 0) - (t.ifL ?? 0),
      render: (t) => (t.ifW == null && t.ifL == null ? '—' : html`<span class="good">${oddsPct(t.ifW ?? t.playoffs)}</span> / <span class="bad">${oddsPct(t.ifL ?? t.playoffs)}</span>`),
    },
  ].filter(Boolean);

  const N = sim.N;
  const seedCols = [
    { label: 'Team', value: (t) => t.row.team.name, render: (t) => teamCell(model, season, t.rid, { sub: false, size: 'sm' }), cls: 'team-col sticky-col' },
    ...Array.from({ length: N }, (_, k) => ({
      label: `${k + 1}`, cls: `num heat ${k === sim.P - 1 ? 'cut' : ''}`,
      value: (t) => t.dist[k],
      style: (t) => heat(t.dist[k]),
      render: (t) => (t.dist[k] >= 0.005 ? `${Math.round(t.dist[k] * 100)}` : ''),
    })),
  ];

  const weeksLeft = sim.remaining;
  return html`
    <section class="section">
      <div class="section-head"><h2>Playoff odds</h2><span class="note">${SIMS.toLocaleString()} simulations · ${weeksLeft} regular-season week${weeksLeft === 1 ? '' : 's'} left (through Week ${sim.regEnd})</span></div>
      ${table(cols, sim.teams, { cls: 'odds', rowCls: (t) => [t === sim.teams[sim.P - 1] ? 'cutline' : '', isEliminated(cm, t.rid) ? 'out' : ''].join(' ') })}
      ${clinchLegend(cm)}
      <p class="note">Each remaining game is simulated from both teams' ${season.year} scoring (average and volatility, regressed toward the league average), then the playoff bracket is played out. Tiebreaker: points for${season.divisions > 1 ? '; division winners take the top seeds' : ''}.${sim.toilet ? ' Last place is decided by simulating the toilet bowl: the non-playoff teams play, and the lower score advances.' : ''}${sim.unknownWeeks ? ` Sleeper hasn't published matchups for ${sim.unknownWeeks} remaining week(s), so those use random pairings.` : ''} Run again by refreshing.</p>
    </section>
    <section class="section">
      <h2>Seed probabilities</h2>
      <p class="note" style="margin:-4px 0 10px">Chance (%) of finishing in each seed. Dashed line = playoff cut.</p>
      ${table(seedCols, sim.teams, { cls: 'seedmap', sortable: false })}
    </section>`;
}

/** Playoff odds as of the end of each regular-season week (2,000 sims per week). */
function oddsHistory(model, season) {
  return memo(model, `oddsHistory:${season.year}:${season.completedThrough}`, () => {
    const last = Math.min(season.completedThrough, season.playoffStart - 1);
    const weeks = [];
    for (let w = 1; w <= last; w++) if (pairUp(season.weeks[w]).some(([a, b]) => a.p || b.p)) weeks.push(w);
    const byRid = new Map([...season.rosters.keys()].map((rid) => [rid, []]));
    for (const w of weeks) {
      const sim = simulateSeason({ ...season, completedThrough: w, regularDone: w >= season.playoffStart - 1 }, 2000);
      for (const t of sim.teams) byRid.get(t.rid)?.push(Math.round(t.playoffs * 1000) / 10);
    }
    return { weeks, byRid };
  });
}

function oddsChart(model, season) {
  const h = oddsHistory(model, season);
  if (h.weeks.length < 2) return null;
  const seeds = seasonStandings(season);
  return lineChart({
    title: 'Playoff odds by week',
    desc: 'Each team’s chance of making the playoffs after every week. Tap teams to highlight them.',
    xs: h.weeks,
    series: seeds.map((r) => ({ key: r.rid, name: r.team.name, values: h.byRid.get(r.rid) })),
    y: { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], format: (v) => `${Math.round(v)}%` },
    picked: seeds.slice(0, 4).map((r) => r.rid),
  });
}

export function playoffsView(ctx, [yearParam]) {
  const { model } = ctx;
  const season = yearParam ? model.season(yearParam) : model.current;
  if (!season) return empty(`No ${yearParam} season in this league's history.`);
  const bracketReady = season.winners.some((e) => typeof e.t1 === 'number' || typeof e.t2 === 'number');
  const regDone = regularSeasonDone(season);
  const head = html`<div class="page-head">
      <div><h1>${season.year} Playoffs</h1><div class="sub">${season.playoffTeams}-team playoff starting Week ${season.playoffStart}${season.roundType === 2 ? ' · two-week rounds' : season.roundType === 1 ? ' · two-week championship' : ''}</div></div>
      <div class="controls">${seasonSelect(model, season.year, '#/playoffs/{v}')}</div>
    </div>`;

  const parts = [head];
  if (bracketReady && regDone) {
    const champ = season.championRid != null ? season.rosters.get(season.championRid) : null;
    parts.push(html`<section class="section" style="margin-top:0">
      <div class="section-head"><h2>${champ ? 'Final bracket' : 'Playoff bracket'}</h2>${champ ? html`<span class="badge gold">🏆 ${champ.name}</span>` : html`<span class="badge live">Live</span>`}</div>
      ${renderBracket(model, season, actualBracket(season, 'winners'))}
    </section>`);
    const losers = actualBracket(season, 'losers');
    if (losers.rounds.length) {
      parts.push(html`<section class="section"><details><summary class="muted" style="cursor:pointer;font-weight:600">${losers.toilet ? '🚽 Toilet bowl' : 'Consolation bracket'}</summary><div style="margin-top:12px">${renderBracket(model, season, losers)}</div></details></section>`);
    }
  } else if (!season.started) {
    parts.push(empty(`Playoff odds appear once Week 1 of ${season.year} is final.`));
  } else if (!regDone) {
    const key = `sim:${season.year}:${season.completedThrough}`;
    const sim = memo(model, key, () => simulateSeason(season, SIMS));
    parts.push(huntSection(model, season, sim));
    parts.push(oddsSection(model, season, sim));
    // Prefer Sleeper's own provisional bracket (it applies the league's exact
    // tiebreakers); fall back to building one from our standings.
    const seeds = seasonStandings(season).slice(0, season.playoffTeams).map((r) => r.rid);
    const bracket = bracketReady ? actualBracket(season, 'winners') : projectedBracket(season, seeds);
    parts.push(html`<section class="section">
      <div class="section-head"><h2>If the season ended today</h2><span class="note">Projected bracket from current standings</span></div>
      ${renderBracket(model, season, { rounds: bracket.rounds, placements: [] })}
    </section>`);
  } else {
    parts.push(empty('The regular season is over — Sleeper will publish the bracket shortly. Check back soon.'));
  }
  const chart = season.started ? oddsChart(model, season) : null;
  if (chart) parts.push(html`<div class="section">${chart.html}</div>`);
  return { title: `${season.year} Playoffs`, html: html`${parts}`, mount: (el) => chart?.mount(el) };
}
