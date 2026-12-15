import { html, fmt, tile, teamCell, avatar, empty } from '../ui.js';
import { pairUp } from '../league.js';
import { memo, seasonStandings, careerStats, h2hTable, ownerOf, regularSeasonDone } from '../stats.js';
import { weekAlerts, latestFinalWeek, matchupTags } from '../alerts.js';
import { alertList } from './weekly.js';
import { clinchMap, withClinch, isEliminated, clinchLegend } from '../clinch.js';
import { inPlayoffs, playoffsSection, spotlightSection } from './spotlight.js';
import { loadPlayers } from '../extras.js';
import { loadConfig } from '../content.js';
import { gameOfTheWeek, newsletter } from '../newsletter.js';
import { currentSim } from './newsletter.js';
import { pregameWinProb } from '../sim.js';
import { topScorersSection } from './topScorers.js';
import { pollsHomeSection } from './polls.js';

function gotwCard(model, season, week, g) {
  const name = (r) => season.rosters.get(r)?.name ?? '?';
  const st = seasonStandings(season);
  const row = (r) => st.find((x) => x.rid === r);
  const live = g.x.p > 0 || g.y.p > 0;
  const pA = pregameWinProb(season, g.a, g.b, week).pA;
  const side = (r, e, p) => {
    const t = season.rosters.get(r);
    const rr = row(r);
    return html`<a class="gotw-team" href="#/manager/${encodeURIComponent(t?.owner)}">
      ${avatar(t?.avatar || model.owners.get(t?.owner)?.avatar, t?.name, 'lg')}
      <span class="gotw-name">${name(r)}</span>
      <span class="gotw-meta">${week < season.playoffStart && rr ? `${fmt.rec(rr.recW, rr.recL, rr.recT)} · #${rr.seed}` : ''}</span>
      ${live ? html`<span class="gotw-pts">${fmt.pts(e.p)}</span>` : html`<span class="gotw-pct">${Math.round(p * 100)}%</span>`}
    </a>`;
  };
  const ta = season.rosters.get(g.a);
  const tb = season.rosters.get(g.b);
  return html`<section class="section gotw card">
    <div class="gotw-kicker">🔥 Game of the Week · Week ${week}${g.kind.label ? ` · ${g.kind.label}` : ''}${live ? html` <span class="badge live">Live</span>` : ''}</div>
    <div class="gotw-teams">${side(g.a, g.x, pA)}<span class="gotw-vs">vs</span>${side(g.b, g.y, 1 - pA)}</div>
    <div class="gotw-bar" role="img" aria-label="Pregame win probability: ${name(g.a)} ${Math.round(pA * 100)}%, ${name(g.b)} ${Math.round((1 - pA) * 100)}%"><span style="width:${(pA * 100).toFixed(1)}%"></span><span></span></div>
    <div class="gotw-barlabel"><span>${Math.round(pA * 100)}%</span><span>${live ? 'Pregame win probability' : 'Win probability'}</span><span>${Math.round((1 - pA) * 100)}%</span></div>
    <p class="gotw-why">${g.why.join(' ')}</p>
    <div class="gotw-links"><a href="#/h2h/${encodeURIComponent(ta?.owner)}/${encodeURIComponent(tb?.owner)}">Head-to-head history →</a><a href="#/matchup/${season.year}/${week}/${g.a}">Lineups →</a></div>
  </section>`;
}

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
  // Playoff teams with no game this week (first-round byes).
  const byes = isPlayoffWeek ? [...cur.playoffRids].filter((r) => !pairs.some(([x, y]) => x.r === r || y.r === r)).sort((a, b) => (standings.find((s) => s.rid === a)?.seed ?? 99) - (standings.find((s) => s.rid === b)?.seed ?? 99)) : [];
  const firstSeason = model.seasons[0]?.year;
  const lastWk = latestFinalWeek(model);
  const alerts = lastWk ? memo(model, `alerts:${lastWk.year}:${lastWk.week}`, () => weekAlerts(model, lastWk.year, lastWk.week)) : [];
  const gotw = wk && pairs.length ? memo(model, `gotw:${cur.year}:${wk}:${cur.completedThrough}`, () => gameOfTheWeek(model, cur, wk, currentSim(model, cur))) : null;
  const nlSeason = lastWk ? model.season(lastWk.year) : null;
  const nl = nlSeason ? memo(model, `nl-teaser:${lastWk.year}:${lastWk.week}:${nlSeason.completedThrough}`, () => newsletter(model, nlSeason, lastWk.week, null)) : null;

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

      ${preview ? '' : pollsHomeSection(model)}

      ${gotw ? gotwCard(model, cur, wk, gotw) : ''}

      ${preview ? '' : topScorersSection(model)}

      ${nl
        ? html`<a class="section card nl-teaser" href="#/newsletter/${lastWk.year}/${lastWk.week}">
            <div class="nl-teaser-kicker">📰 The Week ${lastWk.week} Newsletter</div>
            <div class="nl-teaser-head">${nl.headline}</div>
            ${nl.lede[0] ? html`<p>${nl.lede[0]}</p>` : ''}
            <span class="nl-teaser-cta">Read every game recap and the Week ${lastWk.week + 1} preview →</span>
          </a>`
        : ''}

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
            ${byes.length ? html`<p class="note" style="margin-top:10px">On a bye: ${byes.map((r) => cur.rosters.get(r)?.name).join(', ')}</p>` : ''}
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


