import { html, fmt, table, teamCell, seasonSelect, empty } from '../ui.js';
import { seasonStandings, seasonFinish } from '../stats.js';

export function standingsView(ctx, [yearParam]) {
  const { model } = ctx;
  const season = yearParam ? model.season(yearParam) : model.current;
  if (!season) return empty(`No ${yearParam} season in this league's history.`);
  const rows = seasonStandings(season);
  const hasDiv = season.divisions > 1;
  const showFinish = season.regularDone && season.winners.length > 0;
  const through = rows.weeksPlayed;

  const cols = [
    { label: '#', value: (r) => r.seed, cls: 'num' },
    { label: 'Team', value: (r) => r.team.name, render: (r) => teamCell(model, season, r.rid), cls: 'team-col' },
    hasDiv && { label: 'Div', value: (r) => r.div, render: (r) => season.divisionName(r.div) },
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

  return {
    title: `${season.year} Standings`,
    html: html`
      <div class="page-head">
        <div>
          <h1>${season.year} Standings</h1>
          <div class="sub">${through ? `Regular season through Week ${through}` : 'No games played yet'} · Top ${season.playoffTeams} make the playoffs${season.median ? ' · Record includes weekly median games' : ''}</div>
        </div>
        <div class="controls">${seasonSelect(model, season.year, '#/standings/{v}')}</div>
      </div>
      ${through
        ? html`${table(cols, rows, { rowCls: (r) => (r.seed === season.playoffTeams ? 'cutline' : '') })}
          <p class="note"><strong>All-play</strong> is each team's record if it had played every other team every week. <strong>Luck</strong> is actual wins minus the wins that all-play record predicts — positive means the schedule helped. Tap a column header to sort.</p>`
        : empty('Standings appear once Week 1 is final.')}`,
  };
}
