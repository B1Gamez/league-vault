import { html, fmt, table, teamCell, seasonSelect, empty } from '../ui.js';
import { seasonStandings, seasonFinish } from '../stats.js';
import { clinchMap, withClinch, isEliminated, clinchLegend } from '../clinch.js';

const gbText = (gb) => (gb === 0 ? '—' : Number.isInteger(gb) ? String(gb) : gb.toFixed(1));

function divisionTables(model, season, rows, cm) {
  const divs = [...new Set(rows.map((r) => r.div))].filter(Boolean).sort((a, b) => a - b);
  const cols = [
    { label: '#', value: (r) => r.divRank, cls: 'num' },
    { label: 'Team', value: (r) => r.team.name, render: (r) => withClinch(cm, r.rid, teamCell(model, season, r.rid)), cls: 'team-col' },
    { label: 'Record', value: (r) => r.wins, render: (r) => fmt.rec(r.recW, r.recL, r.recT), cls: 'num' },
    { label: 'Div', value: (r) => r.dw - r.dl, render: (r) => fmt.rec(r.dw, r.dl, r.dt), cls: 'num', title: 'Record against division opponents' },
    { label: 'GB', value: (r) => r.gb, render: (r) => gbText(r.gb), cls: 'num', title: 'Games behind the division leader' },
    { label: 'PF', value: (r) => r.pf.toFixed(2), render: (r) => fmt.pts1(r.pf), cls: 'num' },
    { label: 'Seed', value: (r) => r.seed, render: (r) => html`<span class="${r.seed <= season.playoffTeams ? 'good' : 'muted'}">${r.seed}</span>`, cls: 'num' },
  ];
  return html`<div class="grid grid-2">${divs.map((d) => {
    const list = rows.filter((r) => r.div === d).sort((a, b) => a.divRank - b.divRank);
    return html`<section><h2 style="margin-bottom:10px">${season.divisionName(d)}</h2>${table(cols, list, { rowCls: (r) => [r.divRank === 1 ? 'div-leader' : '', isEliminated(cm, r.rid) ? 'out' : ''].join(' ') })}</section>`;
  })}</div>`;
}

export function standingsView(ctx, [yearParam]) {
  const { model } = ctx;
  const season = yearParam ? model.season(yearParam) : model.current;
  if (!season) return empty(`No ${yearParam} season in this league's history.`);
  const rows = seasonStandings(season);
  const hasDiv = season.divisions > 1;
  const showFinish = season.regularDone && season.winners.length > 0;
  const through = rows.weeksPlayed;
  const cm = clinchMap(model, season);

  const cols = [
    { label: 'Seed', value: (r) => r.seed, cls: 'num' },
    { label: 'Team', value: (r) => r.team.name, render: (r) => withClinch(cm, r.rid, teamCell(model, season, r.rid)), cls: 'team-col' },
    hasDiv && {
      label: 'Division', value: (r) => r.div,
      render: (r) => html`${season.divisionName(r.div)}${r.divRank === 1 ? html` <span class="badge playoff" title="Division leader">Leader</span>` : ''}`,
    },
    { label: 'Record', value: (r) => r.wins, render: (r) => fmt.rec(r.recW, r.recL, r.recT), cls: 'num' },
    { label: 'PF', value: (r) => r.pf.toFixed(2), render: (r) => fmt.pts(r.pf), cls: 'num' },
    { label: 'PA', value: (r) => r.pa.toFixed(2), render: (r) => fmt.pts(r.pa), cls: 'num' },
    { label: 'PPG', value: (r) => r.ppg.toFixed(2), render: (r) => fmt.pts(r.ppg), cls: 'num' },
    {
      label: 'All-play', value: (r) => r.apPct ?? 0, cls: 'num',
      title: 'Record if you played every team every week',
      render: (r) => html`${fmt.rec(r.apW, r.apL, r.apT)} <span class="muted">${fmt.wpct(r.apPct)}</span>`,
    },
    {
      label: 'Luck', value: (r) => r.luck.toFixed(2), cls: 'num',
      title: 'Actual wins minus expected wins (from all-play win %)',
      render: (r) => html`<span class="${r.luck > 0.25 ? 'good' : r.luck < -0.25 ? 'bad' : ''}">${fmt.signed(r.luck)}</span>`,
    },
    { label: 'Strk', value: (r) => r.streakN, render: (r) => r.streak, cls: 'num' },
    showFinish && {
      label: 'Finish', value: (r) => seasonFinish(season, r.rid)?.rank ?? 99,
      render: (r) => {
        const f = seasonFinish(season, r.rid);
        return f ? html`<span class="badge ${f.cls}">${f.label}</span>` : '';
      },
    },
  ].filter(Boolean);

  const nDiv = hasDiv ? new Set(rows.map((r) => r.div).filter(Boolean)).size : 0;
  const sub = [
    through ? `Regular season through Week ${through}` : 'No games played yet',
    `Top ${season.playoffTeams} make the playoffs`,
    hasDiv ? `${nDiv} division winners get the top ${nDiv} seeds` : '',
    season.median ? 'Record includes weekly median games' : '',
  ].filter(Boolean).join(' · ');

  return {
    title: `${season.year} Standings`,
    html: html`
      <div class="page-head">
        <div>
          <h1>${season.year} Standings</h1>
          <div class="sub">${sub}</div>
        </div>
        <div class="controls">${seasonSelect(model, season.year, '#/standings/{v}')}</div>
      </div>
      ${!through
        ? empty('Standings appear once Week 1 is final.')
        : html`
          ${hasDiv ? html`${divisionTables(model, season, rows, cm)}<h2 class="section" style="margin-bottom:10px">Playoff seeding</h2>` : ''}
          ${table(cols, rows, { rowCls: (r) => [r.seed === season.playoffTeams ? 'cutline' : '', isEliminated(cm, r.rid) ? 'out' : ''].join(' ') })}
          ${clinchLegend(cm)}
          <p class="note">${hasDiv ? html`Seeding: division leaders first (by record, then points for), then everyone else by record, then points for. ` : ''}<strong>All-play</strong> is each team's record if it had played every other team every week. <strong>Luck</strong> is actual wins minus the wins that all-play record predicts — positive means the schedule helped. Tap a column header to sort.</p>`}`,
  };
}
