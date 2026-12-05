// Game of the Week pick and the generated weekly newsletter.
// Everything is assembled from league data with templated (but deterministic)
// wording, so the same week always reads the same way.
import { pairUp } from './league.js';
import { seasonStandings, memo, h2hTable, roundName } from './stats.js';
import { weekAwards, lineupReport } from './weekly.js';
import { weekAlerts, matchupTags } from './alerts.js';
import { clinchStatus, oddsPct } from './clinch.js';
import { pregameWinProb } from './sim.js';
import { playerName } from './extras.js';

const f2 = (n) => n.toFixed(2);
const f1 = (n) => n.toFixed(1);
const hash = (...xs) => xs.join('|').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
const rec = (r) => (r ? (r.recT ? `${r.recW}-${r.recL}-${r.recT}` : `${r.recW}-${r.recL}`) : '');
const pct = (p) => `${Math.round(p * 100)}%`;
const same = (e, a, b) => (e.t1 === a && e.t2 === b) || (e.t1 === b && e.t2 === a);

/** What kind of game two rosters are playing in a given week. */
function gameKind(season, a, b, week) {
  if (week < season.playoffStart) return { kind: 'regular' };
  const w = season.winners.find((e) => same(e, a, b));
  if (w && season.mainIds.has(w.m)) {
    if (w.p === 1) return { kind: 'title', label: 'Championship' };
    return { kind: w.r === season.R - 1 ? 'semi' : 'playoff', label: roundName(w.r, season.R) };
  }
  if (w?.p === 3) return { kind: 'place', label: 'Third-place game' };
  const l = season.losers.find((e) => same(e, a, b));
  if (l && season.toiletBowl) return { kind: 'toilet', label: l.p === 1 ? 'Toilet Bowl final' : 'Toilet Bowl' };
  return { kind: 'place', label: 'Consolation' };
}

function streak(results) {
  if (!results?.length) return { r: null, n: 0 };
  const r = results.at(-1);
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === r; i--) n++;
  return { r, n };
}

function seriesLine(model, season, a, b, beforeWeek) {
  const oa = season.rosters.get(a)?.owner;
  const ob = season.rosters.get(b)?.owner;
  const h2h = memo(model, 'h2h:rp', () => h2hTable(model, ['regular', 'playoff']));
  const games = (h2h.get(oa)?.get(ob)?.games || []).filter((g) => g.year < season.year || g.week < beforeWeek);
  if (!games.length) return { text: 'This is the first time these two have met.', n: 0 };
  let w = 0;
  let l = 0;
  for (const g of games) {
    const mine = g.oa === oa ? g.pa : g.pb;
    const theirs = g.oa === oa ? g.pb : g.pa;
    if (mine > theirs) w++;
    else if (mine < theirs) l++;
  }
  const na = season.rosters.get(a)?.name;
  const nb = season.rosters.get(b)?.name;
  const t = games.length - w - l;
  const r = `${Math.max(w, l)}-${Math.min(w, l)}${t ? `-${t}` : ''}`;
  return { text: w === l ? `The all-time series is tied ${r}.` : `${w > l ? na : nb} leads the all-time series ${r}.`, n: games.length, w, l };
}

/**
 * Pick the most compelling matchup of a week and say why.
 * `sim` (optional) is a season simulation whose nextWeek is this week; it adds playoff stakes.
 */
export function gameOfTheWeek(model, season, week, sim = null) {
  const pairs = pairUp(season.weeks[week]);
  if (!pairs.length) return null;
  const name = (r) => season.rosters.get(r)?.name ?? '?';
  const st = seasonStandings(season, Math.min(season.completedThrough, season.playoffStart - 1));
  const row = (r) => st.find((x) => x.rid === r);
  const pfRank = (r) => 1 + st.filter((x) => x.pf > (row(r)?.pf ?? 0)).length;
  const N = st.length || season.rosters.size;
  const odds = sim && sim.nextWeek === week ? new Map(sim.teams.map((t) => [t.rid, t])) : null;

  const scored = pairs.map(([x, y]) => {
    const a = x.r;
    const b = y.r;
    const kind = gameKind(season, a, b, week);
    if (kind.kind === 'place' || kind.kind === 'toilet') return null;
    const reasons = [];
    const add = (w, text) => reasons.push({ w, text });
    const wp = pregameWinProb(season, a, b, week);
    const ra = row(a);
    const rb = row(b);

    if (kind.kind === 'title') add(100, `It's the championship. Winner takes the ${season.year} title.`);
    else if (kind.kind === 'semi') add(40, `${kind.label}: the winner plays for the title.`);
    else if (kind.kind === 'playoff') add(20, `${kind.label}: win or go home.`);

    if (odds) {
      const sw = [a, b]
        .map((r) => ({ r, t: odds.get(r) }))
        .filter((s) => s.t?.ifW != null && s.t?.ifL != null)
        .map((s) => ({ ...s, d: s.t.ifW - s.t.ifL }))
        .sort((p, q) => q.d - p.d);
      const total = sw.reduce((s, v) => s + v.d, 0);
      if (sw[0] && sw[0].d >= 0.12) {
        let t = `Huge playoff stakes: ${name(sw[0].r)} is at ${oddsPct(sw[0].t.ifW)} to make the playoffs with a win and ${oddsPct(sw[0].t.ifL)} with a loss`;
        if (sw[1] && sw[1].d >= 0.1) t += `, while ${name(sw[1].r)} swings between ${oddsPct(sw[1].t.ifW)} and ${oddsPct(sw[1].t.ifL)}`;
        add(total * 60, `${t}.`);
      }
    }
    if (ra && rb && ra.games) {
      const P = season.playoffTeams;
      if (ra.seed <= 3 && rb.seed <= 3) add(10, `A heavyweight bout: #${ra.seed} ${name(a)} (${rec(ra)}) vs #${rb.seed} ${name(b)} (${rec(rb)}).`);
      else if (week < season.playoffStart && Math.abs(ra.seed - P) <= 2 && Math.abs(rb.seed - P) <= 2)
        add(9, `Both teams are scrapping around the playoff line: #${ra.seed} at ${rec(ra)} and #${rb.seed} at ${rec(rb)}.`);
      if (season.divisions > 1 && ra.div && ra.div === rb.div) {
        if (ra.divRank <= 2 && rb.divRank <= 2 && week < season.playoffStart) add(8, `The top two in the ${season.divisionName(ra.div)} meet with the division lead on the line.`);
        else add(3, `It's a ${season.divisionName(ra.div)} division game.`);
      }
      if (pfRank(a) <= 3 && pfRank(b) <= 3) add(6, 'Two of the league’s three highest-scoring teams.');
    }
    const fav = wp.pA >= 0.5 ? a : b;
    const favP = Math.max(wp.pA, 1 - wp.pA);
    if (favP < 0.58) add(7, `The projections call it a coin flip (${name(fav)} ${pct(favP)}).`);
    const tags = matchupTags(model, season, a, b, week);
    const tag = (s) => tags.find((t) => t.label.startsWith(s));
    if (tag('Rivalry')) add(10, `One of the league’s great rivalries. ${seriesLine(model, season, a, b, week).text}`);
    if (tag('Title-game rematch')) add(9, `A rematch of the ${tag('Title-game rematch').label.match(/\d{4}/)?.[0]} title game.`);
    else if (tag('Playoff rematch')) add(5, `A playoff rematch from ${tag('Playoff rematch').label.match(/\d{4}/)?.[0]}.`);
    const earlier = season.games.filter((g) => g.final && g.week < week && same({ t1: g.a, t2: g.b }, a, b)).at(-1);
    if (earlier) {
      const aWon = (earlier.a === a ? earlier.pa : earlier.pb) > (earlier.a === a ? earlier.pb : earlier.pa);
      const loser = aWon ? b : a;
      add(6, `${name(loser)} lost the first meeting in Week ${earlier.week} by ${f2(Math.abs(earlier.pa - earlier.pb))} and wants it back.`);
    }
    for (const r of [a, b]) {
      const s = streak(row(r)?.results);
      if (s.n >= 3) add(4, s.r === 'W' ? `${name(r)} has won ${s.n} straight.` : `${name(r)} has lost ${s.n} in a row and is desperate.`);
    }
    const score = reasons.reduce((s, r) => s + r.w, 0) + (1 - Math.abs(wp.pA - 0.5) * 2) * 8 + ((2 * N - pfRank(a) - pfRank(b)) / N) * 4;
    return { a, b, x, y, kind, wp, fav, favP, reasons: reasons.sort((p, q) => q.w - p.w), score };
  }).filter(Boolean);
  if (!scored.length) return null;
  const best = scored.sort((p, q) => q.score - p.score)[0];
  if (!best.reasons.length) best.reasons.push({ w: 1, text: `The closest matchup on paper this week: ${name(best.fav)} is only a ${pct(best.favP)} favorite.` });
  return { ...best, why: best.reasons.slice(0, 3).map((r) => r.text) };
}

// ---------------------------------------------------------------------------
// Newsletter

function topStarter(lineup, players) {
  if (!lineup || !players) return null;
  const s = [...lineup.starters].sort((p, q) => q.pts - p.pts)[0];
  return s && s.pts > 0 ? { name: playerName(players, s.id), pts: s.pts } : null;
}

function gameStory(model, season, week, g, ctx) {
  const { players, lineups, allScores, stNow, stBefore, nameOf } = ctx;
  const aWon = g.pa >= g.pb;
  const [w, l, ws, ls] = aWon ? [g.a, g.b, g.pa, g.pb] : [g.b, g.a, g.pb, g.pa];
  const m = ws - ls;
  const seed = hash(w, l, week, season.year);
  const W = nameOf(w);
  const L = nameOf(l);
  const score = `${f2(ws)}–${f2(ls)}`;
  const kind = gameKind(season, g.a, g.b, week);
  const wp = pregameWinProb(season, g.a, g.b, week);
  const wPre = w === g.a ? wp.pA : 1 - wp.pA;
  const upset = m > 0 && wPre < 0.35;
  const lw = lineups.get(w);
  const ll = lineups.get(l);
  const beats = (p) => allScores.filter((x) => x < p).length;
  const others = allScores.length - 1;

  if (kind.kind === 'toilet') {
    return {
      kicker: `🚽 ${kind.label}`,
      headline: pick([`${W} Escapes the Bowl`, `${L} Keeps Circling the Drain`, `${W} Flushes ${L}`], seed),
      score, w, l,
      paras: [
        `${W} put up ${f2(ws)} to get clear of ${L} (${f2(ls)}). In the toilet bowl the lower score keeps moving toward last place, so ${pick([`${L} is one step closer to the punishment`, `${L} is now staring down the bowl`, `${L} is officially in danger`], seed)}.${kind.label.includes('final') ? ` That's the toilet bowl final: ${L} finishes last.` : ''}`,
      ],
    };
  }

  let headline;
  if (m === 0) headline = `${W} and ${L} Can't Be Separated`;
  else if (upset) headline = pick([`Upset Alert: ${W} Stuns ${L}`, `${W} Shocks ${L}`, `Nobody Saw ${W} Over ${L} Coming`], seed);
  else if (m >= 40) headline = pick([`${W} Buries ${L}`, `${W} Flattens ${L}`, `${L} Gets Run Out of the Building`], seed);
  else if (m < 5) headline = pick([`${W} Survives ${L}`, `${W} Escapes by a Hair`, `Photo Finish Goes to ${W}`], seed);
  else headline = pick([`${W} Takes Down ${L}`, `${W} Handles ${L}`, `${W} Gets Past ${L}`], seed);

  // Paragraph 1: what happened
  let p1;
  if (m === 0) p1 = `${W} and ${L} tied at ${f2(ws)}. Somehow. Nobody wins, everybody's mad.`;
  else if (m >= 40) p1 = pick([`This one was over early. ${W} hung ${f2(ws)} on ${L} and won by ${f2(m)}.`, `${W} turned this into a public service announcement, beating ${L} ${score}.`, `${L} showed up; ${W} showed out. Final: ${score}, a ${f2(m)}-point beatdown.`], seed);
  else if (m < 5) p1 = pick([`${W} edged ${L} ${score}, a ${f2(m)}-point margin that probably took a year off someone's life.`, `Sweat-through-your-shirt finish: ${W} ${f2(ws)}, ${L} ${f2(ls)}.`, `${W} won by ${f2(m)}. That's one good catch, one bad kick, or one lineup decision.`], seed);
  else p1 = pick([`${W} beat ${L} ${score}.`, `${W} took care of business against ${L}, ${score}.`, `${W} handled ${L} by ${f2(m)}, ${score}.`], seed);
  if (upset) p1 += ` The projections gave ${W} just a ${pct(wPre)} chance coming in.`;
  if (kind.kind === 'title') p1 += ` ${W} ${pick(['are your champions', 'take the crown', 'win the whole thing'], seed)}.`;
  else if (kind.kind === 'semi' || kind.kind === 'playoff') p1 += ` ${W} advances; ${L}'s season is over.`;
  const sw = topStarter(lw, players);
  const sl = topStarter(ll, players);
  if (sw) p1 += ` ${sw.name} led the way with ${f2(sw.pts)}.`;
  if (sl && m !== 0) p1 += ` ${pick([`${sl.name}'s ${f2(sl.pts)} for ${L} went to waste.`, `${L} got ${f2(sl.pts)} from ${sl.name}, and it wasn't enough.`, `${sl.name} (${f2(sl.pts)}) tried to drag ${L} along.`], seed + 1)}`;

  // Paragraph 2: the context
  const notes = [];
  if (ll && ll.optimal > ws && m > 0) {
    const bs = [...ll.bench].sort((p, q) => q.pts - p.pts)[0];
    notes.push(`The painful part: ${L}'s best possible lineup scored ${f2(ll.optimal)}, enough to win.${bs && players && bs.pts > 5 ? ` ${playerName(players, bs.id)} sat on the bench with ${f2(bs.pts)}.` : ''} ${pick(['Brutal.', 'Ouch.', 'Lineup decisions matter, folks.', 'That one will sting all week.'], seed + 2)}`);
  }
  if (m > 0 && beats(ls) >= others - 2 && others > 4) notes.push(`${L}'s ${f2(ls)} would have beaten ${beats(ls)} of the other ${others} teams. Wrong opponent, wrong week.`);
  if (m > 0 && beats(ws) <= 2 && others > 4) notes.push(`${W} won with the ${beats(ws) === 0 ? 'lowest' : beats(ws) === 1 ? 'second-lowest' : 'third-lowest'} score of the week. Ugly, but it counts.`);
  const teamScores = (r) => {
    const out = [];
    for (let k = 1; k <= week; k++) {
      const e = (season.weeks[k] || []).find((x) => x.r === r && x.m != null);
      if (e?.p) out.push(e.p);
    }
    return out;
  };
  const wsAll = teamScores(w);
  const lsAll = teamScores(l);
  if (wsAll.length >= 4 && ws >= Math.max(...wsAll)) notes.push(`That's a season high for ${W}.`);
  if (lsAll.length >= 4 && ls <= Math.min(...lsAll)) notes.push(`That's a season low for ${L}.`);
  const before = (r) => stBefore.find((x) => x.rid === r);
  const now = (r) => stNow.find((x) => x.rid === r);
  const sW = streak(now(w)?.results);
  const sL = streak(now(l)?.results);
  const lBefore = streak(before(l)?.results);
  if (sW.r === 'W' && sW.n >= 3) notes.push(`${W} has now won ${sW.n} straight.`);
  if (lBefore.r === 'W' && lBefore.n >= 3) notes.push(`That snaps ${L}'s ${lBefore.n}-game winning streak.`);
  if (sL.r === 'L' && sL.n >= 3) notes.push(`${L} has dropped ${sL.n} in a row. ${pick(['Somebody check on them.', 'The group chat has noticed.', 'Rock bottom has a basement.'], seed + 3)}`);
  if (g.type === 'regular' && now(w) && now(l)) notes.push(`${W} moves to ${rec(now(w))} (#${now(w).seed}); ${L} falls to ${rec(now(l))} (#${now(l).seed}).`);
  const series = seriesLine(model, season, g.a, g.b, week + 1);
  if (series.n >= 2) notes.push(series.text);

  return { kicker: kind.kind === 'regular' ? '' : kind.label, headline, score, w, l, paras: [p1, notes.slice(0, 4).join(' ')].filter(Boolean) };
}

function previewOf(model, season, week, x, y, ctx) {
  const { nameOf, stNow, odds } = ctx;
  const a = x.r;
  const b = y.r;
  const kind = gameKind(season, a, b, week);
  const wp = pregameWinProb(season, a, b, week);
  const fav = wp.pA >= 0.5 ? a : b;
  const dog = fav === a ? b : a;
  const favP = Math.max(wp.pA, 1 - wp.pA);
  const ra = stNow.find((r) => r.rid === a);
  const rb = stNow.find((r) => r.rid === b);
  const seed = hash(a, b, week);
  const parts = [];
  parts.push(`${nameOf(a)}${week < season.playoffStart && ra ? ` (${rec(ra)}, #${ra.seed})` : ''} vs ${nameOf(b)}${week < season.playoffStart && rb ? ` (${rec(rb)}, #${rb.seed})` : ''}.`);
  if (favP < 0.58) parts.push(pick([`Pure coin flip on paper; ${nameOf(fav)} gets the slightest edge at ${pct(favP)}.`, `Too close to call: ${nameOf(fav)} ${pct(favP)}, ${nameOf(dog)} ${pct(1 - favP)}.`], seed));
  else if (favP > 0.75) parts.push(pick([`${nameOf(fav)} is a big ${pct(favP)} favorite. ${nameOf(dog)} needs a miracle, or at least a lineup that shows up.`, `The projections love ${nameOf(fav)} here (${pct(favP)}). Upset watch is on for ${nameOf(dog)}.`], seed));
  else parts.push(`${nameOf(fav)} is a ${pct(favP)} favorite, projected ${f1(fav === a ? wp.muA : wp.muB)} to ${f1(fav === a ? wp.muB : wp.muA)}.`);
  if (odds) {
    for (const r of [a, b]) {
      const t = odds.get(r);
      if (t?.ifW != null && t?.ifL != null && t.ifW - t.ifL >= 0.1) parts.push(`${nameOf(r)}: ${oddsPct(t.ifW)} playoff odds with a win, ${oddsPct(t.ifL)} with a loss.`);
    }
  }
  const tags = matchupTags(model, season, a, b, week).filter((t) => !t.label.startsWith('Top-3') && !t.label.startsWith('Playoff bubble'));
  if (tags.length) parts.push(`Storylines: ${tags.map((t) => `${t.icon} ${t.label}`).join(', ')}.`);
  const s = seriesLine(model, season, a, b, week);
  parts.push(s.text);
  return { kicker: kind.kind === 'regular' ? '' : `${kind.kind === 'toilet' ? '🚽 ' : ''}${kind.label}`, a, b, text: parts.join(' ') };
}

/**
 * Build the newsletter for a completed week.
 * @param sim optional season simulation as of this week (adds playoff stakes to the preview)
 */
export function newsletter(model, season, week, players, sim = null) {
  const nameOf = (r) => season.rosters.get(r)?.name ?? 'Unknown';
  const games = season.games.filter((g) => g.week === week && g.final);
  if (!games.length) return null;
  const aw = weekAwards(season, week, players);
  const isReg = week < season.playoffStart;
  const stNow = seasonStandings(season, Math.min(week, season.playoffStart - 1));
  const stBefore = seasonStandings(season, Math.min(week - 1, season.playoffStart - 1));
  const lineups = new Map(players ? lineupReport(season, week, players).map((l) => [l.rid, l]) : []);
  const allScores = (season.weeks[week] || []).filter((e) => e.m != null).map((e) => e.p);
  const avg = allScores.reduce((s, x) => s + x, 0) / Math.max(1, allScores.length);
  const ctx = { players, lineups, allScores, stNow, stBefore, nameOf };
  const seed = hash(season.year, week);

  // Stories: the week's best game first, then the closest ones.
  const gotw = gameOfTheWeek(model, season, week);
  const ordered = [...games].sort((p, q) => {
    const isG = (g) => gotw && same({ t1: g.a, t2: g.b }, gotw.a, gotw.b);
    const toilet = (g) => g.type === 'consolation';
    return isG(q) - isG(p) || toilet(p) - toilet(q) || Math.abs(p.pa - p.pb) - Math.abs(q.pa - q.pb);
  });
  const stories = ordered.map((g) => gameStory(model, season, week, g, ctx));

  // Headline: biggest story of the week.
  const alerts = weekAlerts(model, season.year, week);
  const recAlert = alerts.find((a) => a.level === 'record');
  const top = aw?.top;
  const titleGame = games.find((g) => gameKind(season, g.a, g.b, week).kind === 'title');
  const upsetStory = stories.find((s) => s.headline.startsWith('Upset') || s.headline.includes('Shocks') || s.headline.includes('Nobody Saw'));
  let headline;
  if (titleGame) headline = `${nameOf(titleGame.pa >= titleGame.pb ? titleGame.a : titleGame.b)} Win It All`;
  else if (upsetStory) headline = upsetStory.headline;
  else if (top) headline = pick([`${nameOf(top.rid)} Owns Week ${week}`, `Week ${week}: ${nameOf(top.rid)} Runs the Show`, `${nameOf(top.rid)} Drops ${f2(top.pts)}`], seed);
  else headline = `Week ${week} in the Books`;

  // Lead with the headline game.
  const leadIdx = stories.findIndex((s) => s.headline === headline);
  if (leadIdx > 0) stories.unshift(...stories.splice(leadIdx, 1));

  const lede = [];
  if (top) {
    let s = pick([
      `Week ${week} belonged to ${nameOf(top.rid)}, whose ${f2(top.pts)} was the best score in the league.`,
      `Nobody did it better in Week ${week} than ${nameOf(top.rid)}: ${f2(top.pts)} points, tops in the league.`,
      `${nameOf(top.rid)} set the pace in Week ${week} with ${f2(top.pts)}.`,
    ], seed);
    s += ` The league averaged ${f2(avg)}`;
    s += aw.low ? `, and ${nameOf(aw.low.rid)} brought up the rear with ${f2(aw.low.pts)}. ${pick(['We see you. Unfortunately.', 'Thoughts and prayers.', 'It happens. It just happens to you a lot.', 'Better luck next week.'], seed + 1)}` : '.';
    lede.push(s);
  }
  if (aw?.mvp && players) lede.push(`Player of the week: ${playerName(players, aw.mvp.id)}, who dropped ${f2(aw.mvp.pts)} for ${nameOf(aw.mvp.rid)}.`);
  if (recAlert) lede.push(`🚨 Record book alert: ${recAlert.text}`);

  // Quick hits
  const hits = [];
  if (aw) {
    if (aw.unlucky) hits.push({ icon: '😭', label: 'Unluckiest loss', text: `${nameOf(aw.unlucky.rid)}: ${f2(aw.unlucky.pts)} would have beaten ${aw.beats(aw.unlucky.pts)} teams.` });
    if (aw.lucky) hits.push({ icon: '🍀', label: 'Luckiest win', text: `${nameOf(aw.lucky.rid)} won with just ${f2(aw.lucky.pts)}.` });
    if (aw.bench && aw.bench.left > 0) hits.push({ icon: '🪑', label: 'Bench blunder', text: `${nameOf(aw.bench.rid)} left ${f2(aw.bench.left)} points on the bench.` });
    if (aw.benchStar && players && aw.benchStar.pts > 10) hits.push({ icon: '🙈', label: 'Best player nobody started', text: `${playerName(players, aw.benchStar.id)} scored ${f2(aw.benchStar.pts)} on ${nameOf(aw.benchStar.rid)}'s bench.` });
    if (aw.perfect.length) hits.push({ icon: '🎯', label: 'Perfect lineup', text: aw.perfect.map((p) => nameOf(p.rid)).join(', ') });
    if (aw.blowout) hits.push({ icon: '💥', label: 'Biggest blowout', text: `${nameOf(aw.blowout.pa > aw.blowout.pb ? aw.blowout.a : aw.blowout.b)} by ${f2(Math.abs(aw.blowout.pa - aw.blowout.pb))}.` });
  }

  // Playoff picture / bracket
  const picture = [];
  if (isReg) {
    const lead = stNow[0];
    if (lead) picture.push(`${nameOf(lead.rid)} leads the league at ${rec(lead)}.`);
    const nowC = clinchStatus({ ...season, completedThrough: week, regularDone: week >= season.playoffStart - 1 });
    const befC = week > 1 ? clinchStatus({ ...season, completedThrough: week - 1, regularDone: false }) : new Map();
    const clinched = [...nowC].filter(([r, s]) => s.playoffs && !befC.get(r)?.playoffs).map(([r]) => nameOf(r));
    const elim = [...nowC].filter(([r, s]) => s.eliminated && !befC.get(r)?.eliminated).map(([r]) => nameOf(r));
    if (clinched.length) picture.push(`✓ ${clinched.join(', ')} clinched a playoff spot this week.`);
    if (elim.length) picture.push(`✗ ${elim.join(', ')} ${elim.length > 1 ? 'were' : 'was'} eliminated. ${pick(['Pour one out.', 'See you in the toilet bowl.', 'There’s always next year.'], seed + 2)}`);
    const P = season.playoffTeams;
    const cut = stNow[P - 1];
    const out = stNow[P];
    if (cut && out && week < season.playoffStart - 1) picture.push(`The last playoff spot belongs to ${nameOf(cut.rid)} (${rec(cut)}), with ${nameOf(out.rid)} (${rec(out)}) first in line behind them.`);
    if (sim && week === season.completedThrough) {
      const bubble = sim.teams.filter((t) => t.playoffs > 0.02 && t.playoffs < 0.98).sort((p, q) => q.playoffs - p.playoffs);
      if (bubble.length) picture.push(`Playoff odds on the bubble: ${bubble.map((t) => `${nameOf(t.rid)} ${oddsPct(t.playoffs)}`).join(', ')}.`);
    }
    const left = season.playoffStart - 1 - week;
    if (left > 0) picture.push(`${left} regular-season week${left === 1 ? '' : 's'} left.`);
    else picture.push('That’s a wrap on the regular season. Playoffs start next week.');
  } else {
    const adv = games.filter((g) => g.type === 'playoff').map((g) => nameOf(g.pa >= g.pb ? g.a : g.b));
    if (adv.length && !titleGame) picture.push(`Still alive: ${adv.join(', ')}.`);
  }

  // Next week
  const next = week + 1;
  const nextPairs = pairUp(season.weeks[next]);
  const nextGotw = nextPairs.length ? gameOfTheWeek(model, season, next, sim && sim.nextWeek === next ? sim : null) : null;
  const odds = sim && sim.nextWeek === next ? new Map(sim.teams.map((t) => [t.rid, t])) : null;
  const previews = nextPairs.map(([x, y]) => ({ ...previewOf(model, season, next, x, y, { nameOf, stNow, odds }), gotw: nextGotw && same({ t1: x.r, t2: y.r }, nextGotw.a, nextGotw.b) }));
  previews.sort((p, q) => q.gotw - p.gotw);

  const signoff = pick([
    'That’s all for this week. Set your lineups, check your bye weeks, and for the love of god don’t start anyone on a bye.',
    'See you next week. Somebody check the injury report for once.',
    'That’s the week. Talk your trash in the group chat, not here.',
    'Until next week: may your kickers be accurate and your opponents’ running backs be questionable.',
  ], seed + 5);

  return {
    title: `${season.year} Week ${week}`,
    headline,
    lede,
    stories,
    hits,
    picture,
    nextWeek: nextPairs.length ? next : null,
    nextGotw,
    previews,
    signoff,
  };
}

/** Plain-text version for pasting into a group chat. */
export function newsletterText(nl, leagueName, url) {
  const out = [`📰 ${leagueName} Weekly · ${nl.title}`, nl.headline.toUpperCase(), ...nl.lede];
  out.push('— GAME BY GAME —');
  for (const s of nl.stories) out.push(`${s.kicker ? `[${s.kicker}] ` : ''}${s.headline} (${s.score})\n${s.paras.join('\n')}`);
  if (nl.hits.length) out.push(`— QUICK HITS —\n${nl.hits.map((h) => `${h.icon} ${h.label}: ${h.text}`).join('\n')}`);
  if (nl.picture.length) out.push(`— PLAYOFF PICTURE —\n${nl.picture.join(' ')}`);
  if (nl.previews.length) {
    out.push(`— WEEK ${nl.nextWeek} PREVIEW —`);
    if (nl.nextGotw) out.push(`🔥 Game of the week: ${nl.nextGotw.why.join(' ')}`);
    for (const p of nl.previews) out.push(`${p.gotw ? '🔥 ' : ''}${p.kicker ? `[${p.kicker}] ` : ''}${p.text}`);
  }
  out.push(nl.signoff, url);
  return out.join('\n\n');
}
