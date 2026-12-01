// Home-page sections for the end of the season:
//  - during the playoffs: the playoff bracket and the toilet bowl
//  - once a champion is crowned: a spotlight on the champion and the last-place finisher
import { html, fmt, avatar } from '../ui.js';
import { weeksForRound } from '../league.js';
import { memo, seasonStandings, careerStats, lastPlaceOf, roundName } from '../stats.js';
import { actualBracket, renderBracket, roundScore } from '../bracket.js';
import { seasonEfficiency, finalWeeks } from '../weekly.js';
import { playerName } from '../extras.js';

const f2 = (n) => n.toFixed(2);
const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
const recText = (r) => (r.recT ? `${r.recW}-${r.recL}-${r.recT}` : `${r.recW}-${r.recL}`);

/** Has the season reached the playoffs (brackets set) but not finished? */
export function inPlayoffs(season) {
  const hasTeams = season.winners.some((e) => typeof e.t1 === 'number' && typeof e.t2 === 'number');
  return season.regularDone && hasTeams && season.championRid == null;
}

export function playoffsSection(model, season) {
  const winners = actualBracket(season, 'winners');
  const losers = actualBracket(season, 'losers');
  return html`<section class="section po-home">
    <div class="section-head"><h2>🏆 ${season.year} Playoffs</h2><a href="#/playoffs/${season.year}">Full bracket →</a></div>
    ${renderBracket(model, season, { rounds: winners.rounds, placements: [] })}
    ${losers.rounds.length
      ? html`<div class="section-head" style="margin-top:22px"><h2>${losers.toilet ? '🚽 Toilet Bowl' : 'Consolation bracket'}</h2>${losers.toilet ? html`<span class="note">Lower score advances · loser of the final finishes last</span>` : ''}</div>
        ${renderBracket(model, season, { rounds: losers.rounds, placements: [], toilet: losers.toilet })}`
      : ''}
  </section>`;
}

/** Starter points per player for one roster across the season's final weeks. */
function rosterMvp(season, rid, players) {
  if (!players) return null;
  const tot = new Map();
  for (const w of finalWeeks(season)) {
    const e = (season.weeks[w] || []).find((x) => x.r === rid && x.m != null);
    if (!e) continue;
    for (const pid of e.st || []) {
      if (!pid) continue;
      const i = e.pl.indexOf(pid);
      tot.set(pid, (tot.get(pid) ?? 0) + (i >= 0 ? e.pp[i] ?? 0 : 0));
    }
  }
  const best = [...tot].sort((a, b) => b[1] - a[1])[0];
  return best ? { name: playerName(players, best[0]), pts: best[1] } : null;
}

function championFacts(model, season, rid, players) {
  const facts = [];
  const st = seasonStandings(season);
  const row = st.find((r) => r.rid === rid);
  const team = season.rosters.get(rid);
  if (row) facts.push(`Went ${recText(row)} in the regular season as the #${row.seed} seed, scoring ${fmt.pts1(row.pf)} points (${ordinal(1 + st.filter((r) => r.pf > row.pf).length)} in the league).`);
  if (row && row.seed === season.playoffTeams) facts.unshift(`Cinderella run! The #${row.seed} seed, the last team into the playoffs, went all the way.`);
  else if (row && row.seed > season.playoffTeams / 2) facts.unshift(`An underdog title from the #${row.seed} seed.`);
  else if (row && row.seed === 1) facts.unshift('The #1 seed held serve and finished the job.');
  const path = season.winners
    .filter((e) => season.mainIds.has(e.m) && (e.t1 === rid || e.t2 === rid))
    .sort((a, b) => a.r - b.r);
  const firstRound = Math.min(...season.winners.filter((e) => season.mainIds.has(e.m)).map((e) => e.r));
  if (path.length && path[0].r > firstRound) facts.push('Earned a first-round bye.');
  for (const e of path) {
    const opp = e.t1 === rid ? e.t2 : e.t1;
    const weeks = weeksForRound(season, e.r, season.R);
    const me = roundScore(season, rid, weeks) ?? 0;
    const them = roundScore(season, opp, weeks) ?? 0;
    const label = roundName(e.r, season.R);
    facts.push(`${label}: beat ${season.rosters.get(opp)?.name} ${f2(me)}–${f2(them)}${weeks.length > 1 ? ` over ${weeks.length} weeks` : ''}.`);
  }
  const mvp = rosterMvp(season, rid, players);
  if (mvp) facts.push(`Season MVP: ${mvp.name}, ${fmt.pts1(mvp.pts)} points in the starting lineup.`);
  const career = memo(model, 'career', () => careerStats(model)).find((c) => c.owner === team.owner);
  if (career) {
    facts.push(career.titles > 1 ? `Title #${career.titles} (${career.titleYears.join(', ')}). Dynasty talk is officially allowed.` : 'First championship in league history for this manager!');
  }
  return facts;
}

function loserFacts(model, season, rid, players, punishment) {
  const facts = [];
  const name = (r) => season.rosters.get(r)?.name;
  const st = seasonStandings(season);
  const row = st.find((r) => r.rid === rid);
  // Toilet bowl final
  const final = season.losers.find((e) => e.p === 1 && (e.t1 === rid || e.t2 === rid));
  if (final) {
    const R = Math.max(...season.losers.map((e) => e.r));
    const weeks = weeksForRound(season, final.r, R);
    const opp = final.t1 === rid ? final.t2 : final.t1;
    const me = roundScore(season, rid, weeks) ?? 0;
    const them = roundScore(season, opp, weeks) ?? 0;
    facts.push(`Lost the toilet bowl to ${name(opp)}, ${f2(me)}–${f2(them)}. Couldn't even win the loser's bracket.`);
  }
  if (row) {
    const lg = st.reduce((a, r) => a + r.ppg, 0) / st.length;
    facts.push(`Finished ${recText(row)} while averaging ${fmt.pts1(row.ppg)} a week, ${fmt.pts1(Math.max(0, lg - row.ppg))} below the league average.`);
    // Lowest score of the week, how many times
    const last = Math.min(season.completedThrough, season.playoffStart - 1);
    let lows = 0;
    let worst = null;
    for (let w = 1; w <= last; w++) {
      const es = (season.weeks[w] || []).filter((e) => e.m != null && e.p > 0);
      if (!es.length) continue;
      const min = es.reduce((a, b) => (b.p < a.p ? b : a));
      if (min.r === rid) lows++;
      const mine = es.find((e) => e.r === rid);
      if (mine && (!worst || mine.p < worst.p)) worst = { p: mine.p, w };
    }
    if (lows >= 2) facts.push(`Posted the league's lowest score ${lows} times. Consistency is a skill too.`);
    if (worst) facts.push(`Bottomed out at ${f2(worst.p)} in Week ${worst.w}.`);
    // Longest losing streak this season
    let run = 0;
    let best = 0;
    for (const r of row.results) {
      run = r === 'L' ? run + 1 : 0;
      best = Math.max(best, run);
    }
    if (best >= 3) facts.push(`Lost ${best} straight at one point. A true commitment to the bit.`);
  }
  if (players) {
    const eff = seasonEfficiency(season, players).find((x) => x.rid === rid);
    if (eff && eff.left > 50) facts.push(`Left ${fmt.pts1(eff.left)} points rotting on the bench.`);
  }
  if (punishment) facts.push(`Punishment: ${punishment}`);
  return facts;
}

function confetti() {
  const colors = ['#e3b341', '#5b93ff', '#3fb950', '#f85149', '#e87ba4', '#ffffff'];
  return html`<div class="confetti" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = ((i * 0.37) % 3).toFixed(2);
    const dur = (3 + ((i * 0.53) % 2.5)).toFixed(2);
    return html`<i style="left:${left}%;background:${colors[i % colors.length]};animation-delay:-${delay}s;animation-duration:${dur}s"></i>`;
  })}</div>`;
}

export function spotlightSection(model, season, players, config) {
  const champ = season.championRid;
  const lp = lastPlaceOf(season);
  const ct = season.rosters.get(champ);
  const co = model.owners.get(ct.owner);
  const lt = lp ? season.rosters.get(lp.rid) : null;
  const lo = lt ? model.owners.get(lt.owner) : null;
  const seed = season.year;
  const champHead = pick([`${ct.name} are your ${season.year} champions!`, `All hail ${ct.name}, ${season.year} champions.`, `${ct.name} ran the table and took the crown.`], seed);
  const shame = (config?.hallOfShame || []).find((x) => Number(x.season) === season.year);
  const punishment = shame?.punishment && !/^Describe/.test(shame.punishment) ? shame.punishment : config?.punishment?.current && !/^Write this/.test(config.punishment.current) ? config.punishment.current : '';
  const loserHead = lt
    ? pick([`The toilet bowl has claimed its king: ${lt.name}.`, `Someone had to finish last. It was ${lt.name}.`, `Congratulations to ${lt.name} on absolutely nothing.`, `${lt.name}: dead last, but first in our hearts. Just kidding.`], seed)
    : '';

  return html`<section class="spotlight">
    <article class="spot champ">
      ${confetti()}
      <div class="spot-tag">🏆 ${season.year} Champion</div>
      <div class="spot-who">
        <div class="spot-av">${avatar(ct.avatar || co?.avatar, ct.name, 'xl')}<span class="spot-badge" aria-hidden="true">👑</span></div>
        <div><a class="spot-name" href="#/manager/${encodeURIComponent(ct.owner)}">${ct.name}</a><div class="spot-owner">${co?.name}</div></div>
      </div>
      <p class="spot-head">${champHead}</p>
      <ul class="spot-facts">${championFacts(model, season, champ, players).map((f) => html`<li>${f}</li>`)}</ul>
      <a class="spot-link" href="#/playoffs/${season.year}">See the final bracket →</a>
    </article>
    ${lt
      ? html`<article class="spot loser">
          <div class="flies" aria-hidden="true"><span>🪰</span><span>🪰</span></div>
          <div class="spot-tag">🚽 ${season.year} Last Place</div>
          <div class="spot-who">
            <div class="spot-av">${avatar(lt.avatar || lo?.avatar, lt.name, 'xl')}<span class="spot-badge" aria-hidden="true">💩</span></div>
            <div><a class="spot-name" href="#/manager/${encodeURIComponent(lt.owner)}">${lt.name}</a><div class="spot-owner">${lo?.name}</div></div>
          </div>
          <p class="spot-head">${loserHead}</p>
          <ul class="spot-facts">${loserFacts(model, season, lp.rid, players, punishment).map((f) => html`<li>${f}</li>`)}</ul>
          <a class="spot-link" href="#/league">Hall of Shame →</a>
        </article>`
      : ''}
  </section>`;
}
