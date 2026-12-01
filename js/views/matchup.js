import { html, fmt, avatar, empty } from '../ui.js';
import { pairUp } from '../league.js';
import { memo, h2hTable, seasonStandings } from '../stats.js';
import { loadPlayers, playerName, playerPos, playerTeam } from '../extras.js';
import { optimalLineup } from '../weekly.js';
import { pregameWinProb } from '../sim.js';
import { matchupTags } from '../alerts.js';
import { seriesText } from './home.js';

const SLOT_LABEL = { SUPER_FLEX: 'SF', WRRB_FLEX: 'W/R', REC_FLEX: 'W/T', IDP_FLEX: 'IDP', FLEX: 'FLX' };

/** Link to a matchup page for one roster in one week. */
export const matchupHref = (year, week, rid) => `#/matchup/${year}/${week}/${rid}`;

function playerLine(players, pid, pts, side, best) {
  if (!pid) return html`<div class="lu-player ${side} empty"><span class="muted">Empty</span><span class="lu-pts">0.00</span></div>`;
  const pos = playerPos(players, pid)[0] || '';
  const team = playerTeam(players, pid);
  return html`<div class="lu-player ${side} ${best ? 'best' : ''}">
    <span class="lu-name"><span class="lu-n">${playerName(players, pid)}</span><span class="lu-meta"><span class="pos pos-${pos}">${pos}</span>${team ? ` · ${team}` : ''}</span></span>
    <span class="lu-pts">${fmt.pts(pts)}</span>
  </div>`;
}

export async function matchupView(ctx, [yearP, weekP, ridP]) {
  const { model } = ctx;
  const season = model.season(yearP);
  const week = Number(weekP);
  const rid = Number(ridP);
  if (!season) return empty('Season not found.');
  const pair = pairUp(season.weeks[week]).find(([x, y]) => x.r === rid || y.r === rid);
  if (!pair) return empty(`No matchup found for that team in ${season.year} Week ${week}.`);
  const [A, B] = pair[0].r === rid ? pair : [pair[1], pair[0]];
  const players = await loadPlayers(model).catch(() => null);
  const ta = season.rosters.get(A.r);
  const tb = season.rosters.get(B.r);
  const final = week <= season.completedThrough;
  const live = !final && (A.p > 0 || B.p > 0);
  const game = season.games.find((g) => g.week === week && ((g.a === A.r && g.b === B.r) || (g.a === B.r && g.b === A.r)));
  const type = game?.type ?? (week >= season.playoffStart ? 'playoff' : 'regular');

  const wp = pregameWinProb(season, A.r, B.r, week);
  const pctA = Math.round(wp.pA * 100);

  // Starters by slot, then bench sorted by points.
  const ptsOf = (e, pid) => {
    const i = e.pl.indexOf(pid);
    return i >= 0 ? e.pp[i] ?? 0 : 0;
  };
  const slots = season.slots;
  const rows = slots.map((slot, i) => ({ slot, a: A.st?.[i] || '', b: B.st?.[i] || '' }));
  const bench = (e) => {
    const st = new Set(e.st);
    return e.pl.filter((p) => !st.has(p)).map((p) => ({ pid: p, pts: ptsOf(e, p) })).sort((x, y) => y.pts - x.pts);
  };
  const benchA = bench(A);
  const benchB = bench(B);
  const benchRows = Array.from({ length: Math.max(benchA.length, benchB.length) }, (_, i) => ({ a: benchA[i], b: benchB[i] }));
  const optA = players ? Math.max(optimalLineup(A, slots, players).total, A.p) : null;
  const optB = players ? Math.max(optimalLineup(B, slots, players).total, B.p) : null;
  const topA = Math.max(0, ...(A.st || []).filter(Boolean).map((p) => ptsOf(A, p)));
  const topB = Math.max(0, ...(B.st || []).filter(Boolean).map((p) => ptsOf(B, p)));

  const h2h = memo(model, 'h2h:rp', () => h2hTable(model, ['regular', 'playoff']));
  const rec = h2h.get(ta.owner)?.get(tb.owner);
  const tags = matchupTags(model, season, A.r, B.r, week);
  const others = pairUp(season.weeks[week]).filter(([x, y]) => x.r !== A.r && y.r !== A.r);
  const st = seasonStandings(season, week - 1);
  const recOf = (r) => {
    const x = st.find((s) => s.rid === r);
    return x && st.weeksPlayed ? fmt.rec(x.recW, x.recL, x.recT) : '';
  };

  const status = final ? 'Final' : live ? 'In progress' : 'Upcoming';
  const winA = final && A.p > B.p;
  const winB = final && B.p > A.p;

  return {
    title: `${ta.name} vs ${tb.name}`,
    html: html`
      <div class="page-head">
        <div><h1>${season.year} · Week ${week}</h1><div class="sub">${type === 'playoff' ? 'Playoffs' : type === 'consolation' ? 'Consolation' : 'Regular season'} · <span class="${live ? 'bad' : ''}">${status}</span></div></div>
        <div class="controls"><a class="btn secondary" href="#/weekly/${season.year}/${week}">Week ${week} awards</a></div>
      </div>

      <section class="card mu-head">
        <a class="mu-side" href="#/manager/${encodeURIComponent(ta.owner)}">${avatar(ta.avatar, ta.name, 'lg')}<span class="mu-team-name">${ta.name}</span><span class="muted">${model.owners.get(ta.owner)?.name} ${recOf(A.r) ? `· ${recOf(A.r)}` : ''}</span></a>
        <div class="mu-score"><span class="${winA ? 'good' : ''}">${fmt.pts(A.p)}</span><span class="muted">–</span><span class="${winB ? 'good' : ''}">${fmt.pts(B.p)}</span></div>
        <a class="mu-side" href="#/manager/${encodeURIComponent(tb.owner)}">${avatar(tb.avatar, tb.name, 'lg')}<span class="mu-team-name">${tb.name}</span><span class="muted">${model.owners.get(tb.owner)?.name} ${recOf(B.r) ? `· ${recOf(B.r)}` : ''}</span></a>
      </section>

      <section class="card" style="margin-top:12px">
        <div class="wp-label"><span>${pctA}%</span><span class="muted">Pre-game win probability</span><span>${100 - pctA}%</span></div>
        <div class="wp-bar" role="img" aria-label="${ta.name} ${pctA}%, ${tb.name} ${100 - pctA}%"><span style="width:${pctA}%"></span></div>
        <p class="note">Based on each team's ${season.year} scoring before this week: ${fmt.pts1(wp.muA)} vs ${fmt.pts1(wp.muB)} expected.${rec ? ` ${seriesText(model, ta.owner, tb.owner, rec)}.` : ' First meeting.'}</p>
        ${tags.length ? html`<div class="mu-tags" style="padding:0">${tags.map((t) => html`<span class="tag">${t.icon} ${t.label}</span>`)}</div>` : ''}
      </section>

      ${players
        ? html`<section class="section"><h2 style="margin-bottom:10px">Starting lineups</h2>
          <div class="lineups card">
            ${rows.map(
              (r) => html`<div class="lu-row">${playerLine(players, r.a, ptsOf(A, r.a), 'left', r.a && ptsOf(A, r.a) === topA && topA > 0)}<span class="lu-slot">${SLOT_LABEL[r.slot] || r.slot}</span>${playerLine(players, r.b, ptsOf(B, r.b), 'right', r.b && ptsOf(B, r.b) === topB && topB > 0)}</div>`
            )}
            <div class="lu-row lu-total"><div class="lu-player left"><span>Total</span><span class="lu-pts">${fmt.pts(A.p)}</span></div><span class="lu-slot"></span><div class="lu-player right"><span>Total</span><span class="lu-pts">${fmt.pts(B.p)}</span></div></div>
            ${optA != null && (final || live)
              ? html`<div class="lu-row lu-opt"><div class="lu-player left"><span class="muted">Best possible</span><span class="lu-pts muted">${fmt.pts(optA)}</span></div><span class="lu-slot"></span><div class="lu-player right"><span class="muted">Best possible</span><span class="lu-pts muted">${fmt.pts(optB)}</span></div></div>`
              : ''}
          </div></section>
          <section class="section"><h2 style="margin-bottom:10px">Bench</h2>
          <div class="lineups card">${benchRows.map(
            (r) => html`<div class="lu-row">${r.a ? playerLine(players, r.a.pid, r.a.pts, 'left') : html`<div class="lu-player left"></div>`}<span class="lu-slot">BN</span>${r.b ? playerLine(players, r.b.pid, r.b.pts, 'right') : html`<div class="lu-player right"></div>`}</div>`
          )}</div></section>`
        : html`<p class="note">Player data couldn't be loaded, so lineups are hidden.</p>`}

      ${others.length
        ? html`<section class="section"><h2 style="margin-bottom:10px">Other Week ${week} games</h2><div class="grid grid-3">${others.map(
            ([x, y]) => html`<a class="card mini-game" href="${matchupHref(season.year, week, x.r)}">
              <div class="mini-row ${x.p > y.p ? 'lead' : ''}"><span>${season.rosters.get(x.r)?.name}</span><strong>${fmt.pts(x.p)}</strong></div>
              <div class="mini-row ${y.p > x.p ? 'lead' : ''}"><span>${season.rosters.get(y.r)?.name}</span><strong>${fmt.pts(y.p)}</strong></div></a>`
          )}</div></section>`
        : ''}`,
  };
}

