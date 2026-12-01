import { html, fmt, tile, teamCell, avatar, empty } from '../ui.js';
import { pairUp } from '../league.js';
import { memo, seasonStandings, careerStats, h2hTable, ownerOf, regularSeasonDone } from '../stats.js';
import { weekAlerts, latestFinalWeek, matchupTags } from '../alerts.js';
import { alertList } from './weekly.js';
import { clinchMap, withClinch, isEliminated, clinchLegend } from '../clinch.js';
import { inPlayoffs, playoffsSection, spotlightSection } from './spotlight.js';
import { loadPlayers } from '../extras.js';
import { loadConfig } from '../content.js';

export function seriesText(model, a, b, rec) {
  if (!rec || rec.w + rec.l + rec.t === 0) return 'First meeting';
  const na = model.owners.get(a)?.name;
  const nb = model.owners.get(b)?.name;
  const r = fmt.rec(Math.max(rec.w, rec.l), Math.min(rec.w, rec.l), rec.t);
  if (rec.w === rec.l) return `Series tied ${r}`;
  return `${rec.w > rec.l ? na : nb} leads series ${r}`;
}

function matchupCard(model, season, week, [x, y], h2h) {
  const ta = season.rosters.get(x.r);
  const tb = season.rosters.get(y.r);
  if (!ta || !tb) return '';
  const rec = h2h.get(ta.owner)?.get(tb.owner);
  const last = rec?.games.at(-1);
  const live = x.p > 0 || y.p > 0;
  const tags = matchupTags(model, season, x.r, y.r, week);
  return html`<div class="matchup">
    ${tags.length ? html`<div class="mu-tags">${tags.map((t) => html`<span class="tag"><span aria-hidden="true">${t.icon}</span> ${t.label}</span>`)}</div>` : ''}
    <div class="mu-team ${live && x.p > y.p ? 'lead' : ''}">${teamCell(model, season, x.r)}<span class="mu-pts">${live ? fmt.pts(x.p) : ''}</span></div>
    <div class="mu-team ${live && y.p > x.p ? 'lead' : ''}">${teamCell(model, season, y.r)}<span class="mu-pts">${live ? fmt.pts(y.p) : ''}</span></div>
    <div class="mu-foot mu-links"><a href="#/h2h/${encodeURIComponent(ta.owner)}/${encodeURIComponent(tb.owner)}">${seriesText(model, ta.owner, tb.owner, rec)}${last ? ` · Last met ${last.year} Wk ${last.week}` : ''}</a><a href="#/matchup/${season.year}/${week}/${x.r}" class="nowrap">Lineups →</a></div>
  </div>`;
}

export async function homeView(ctx, _params, query = {}) {
  const { model } = ctx;
  const cur = model.current;
  // End-of-season sections. `#/?preview=2025` (and `&stage=playoffs`) shows them for a past season.
  const preview = query.preview ? model.season(query.preview) : null;
  const focus = preview ?? cur;
  let banner = '';
  if (preview && query.stage === 'playoffs') banner = playoffsSection(model, preview);
  else if (focus.championRid != null) {
    const [players, config] = await Promise.all([loadPlayers(model).catch(() => null), loadConfig()]);
    banner = spotlightSection(model, focus, players, config);
  } else if (inPlayoffs(cur)) banner = playoffsSection(model, cur);
  const h2h = memo(model, 'h2h:rp', () => h2hTable(model, ['regular', 'playoff']));
  const career = memo(model, 'career', () => careerStats(model));
  const champSeason = [...model.seasons].reverse().find((s) => s.championRid != null);
  const standings = cur.started ? seasonStandings(cur) : [];
  const cm = clinchMap(model, cur);
  const curSides = cur.games.filter((g) => g.final).flatMap((g) => [{ g, rid: g.a, pts: g.pa }, { g, rid: g.b, pts: g.pb }]);
  const seasonHigh = curSides.sort((a, b) => b.pts - a.pts)[0];
  const winsLeader = [...career].sort((a, b) => b.w - a.w || b.pct - a.pct)[0];
  const byTitles = [...career].sort((a, b) => b.titles - a.titles || b.pct - a.pct);
  // Only crown a "most titles" leader when it isn't a tie.
  const titlesLeader = byTitles[0]?.titles > (byTitles[1]?.titles ?? 0) ? byTitles[0] : null;

  const wk = model.liveWeek;
  const pairs = wk ? pairUp(cur.weeks[wk]) : [];
  const isPlayoffWeek = wk && wk >= cur.playoffStart;
  const firstSeason = model.seasons[0]?.year;
  const lastWk = latestFinalWeek(model);
  const alerts = lastWk ? memo(model, `alerts:${lastWk.year}:${lastWk.week}`, () => weekAlerts(model, lastWk.year, lastWk.week)) : [];

  const tiles = [
    champSeason
      ? tile('Reigning champion', html`${model.owners.get(ownerOf(champSeason, champSeason.championRid))?.name}`, `${champSeason.year} · ${champSeason.rosters.get(champSeason.championRid)?.name}`)
      : tile('Reigning champion', '—', 'No champion crowned yet'),
    standings.length && standings[0].games
      ? tile(`${cur.year} leader`, standings[0].team.name, `${fmt.rec(standings[0].recW, standings[0].recL, standings[0].recT)} · ${fmt.pts(standings[0].pf)} PF`)
      : '',
    seasonHigh ? tile(`${cur.year} high score`, fmt.pts(seasonHigh.pts), `${cur.rosters.get(seasonHigh.rid)?.name} · Wk ${seasonHigh.g.week}`) : '',
    winsLeader ? tile('All-time wins leader', model.owners.get(winsLeader.owner)?.name, `${fmt.rec(winsLeader.w, winsLeader.l, winsLeader.t)} (${fmt.wpct(winsLeader.pct)})`) : '',
    titlesLeader?.titles ? tile('Most titles', model.owners.get(titlesLeader.owner)?.name, `${titlesLeader.titles}× champion · ${titlesLeader.titleYears.join(', ')}`) : '',
  ];

  return {
    title: 'Home',
    html: html`
      <div class="page-head">
        <div style="display:flex;gap:12px;align-items:center;min-width:0">
          ${avatar(cur.avatar, cur.name, 'lg')}
          <div style="min-width:0">
            <h1>${cur.name}</h1>
            <div class="sub">${model.seasons.length} season${model.seasons.length === 1 ? '' : 's'} of history${firstSeason ? ` · since ${firstSeason}` : ''} · ${cur.rosters.size} teams</div>
          </div>
        </div>
      </div>

      ${banner}

      <div class="grid grid-tiles ${banner ? 'section' : ''}">${tiles}</div>

      ${lastWk
        ? html`<section class="section card">
            <div class="section-head" style="margin-bottom:6px"><h3 style="margin:0">📰 Record book · ${lastWk.year} Week ${lastWk.week}</h3><a href="#/weekly/${lastWk.year}/${lastWk.week}">Weekly awards →</a></div>
            ${alertList(alerts, { limit: 6 })}
          </section>`
        : ''}

      ${pairs.length
        ? html`<section class="section">
            <div class="section-head"><h2>Week ${wk} matchups ${isPlayoffWeek ? html`<span class="badge playoff">Playoffs</span>` : ''}</h2><span class="note">Scores update when you refresh</span></div>
            <div class="grid grid-2">${pairs.map((p) => matchupCard(model, cur, wk, p, h2h))}</div>
          </section>`
        : ''}

      <section class="section">
        <div class="section-head"><h2>${cur.year} standings</h2><a href="#/standings">Full standings →</a></div>
        ${standings.length && standings.weeksPlayed
          ? html`<div class="table-wrap"><table><thead><tr><th class="num">#</th><th>Team</th><th class="num">Record</th><th class="num">PF</th></tr></thead><tbody>${standings.map(
              (r) => html`<tr class="${r.seed === cur.playoffTeams ? 'cutline' : ''} ${isEliminated(cm, r.rid) ? 'out' : ''}"><td class="num">${r.seed}</td><td class="team-col">${withClinch(cm, r.rid, teamCell(model, cur, r.rid))}</td><td class="num">${fmt.rec(r.recW, r.recL, r.recT)}</td><td class="num">${fmt.pts(r.pf)}</td></tr>`
            )}</tbody></table></div>
            ${!regularSeasonDone(cur) ? html`${clinchLegend(cm)}<p class="note">Dashed line = playoff cut. <a href="#/playoffs">See playoff odds →</a></p>` : ''}`
          : empty(`The ${cur.year} season hasn't started yet.`)}
      </section>`,
  };
}


