// Week-level analysis: optimal lineups / bench points, weekly awards, power rankings.
import { pairUp } from './league.js';
import { playerPos } from './extras.js';

const SLOT_ELIGIBLE = {
  QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], K: ['K'], DEF: ['DEF'],
  DL: ['DL'], LB: ['LB'], DB: ['DB'],
  FLEX: ['RB', 'WR', 'TE'],
  WRRB_FLEX: ['RB', 'WR'],
  REC_FLEX: ['WR', 'TE'],
  SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'],
  IDP_FLEX: ['DL', 'LB', 'DB'],
};

/**
 * Best possible lineup score from a roster's players that week.
 * Fills the most restrictive slots first, which is optimal for nested
 * flex structures like Sleeper's.
 */
export function optimalLineup(entry, slots, players) {
  const pool = entry.pl.map((id, i) => ({ id, pts: entry.pp[i] ?? 0, pos: playerPos(players, id) }));
  pool.sort((a, b) => b.pts - a.pts);
  const used = new Set();
  const order = slots
    .map((s) => SLOT_ELIGIBLE[s] || [s])
    .sort((a, b) => a.length - b.length);
  let total = 0;
  const lineup = [];
  for (const elig of order) {
    const pick = pool.find((p) => !used.has(p.id) && p.pos.some((x) => elig.includes(x)));
    if (!pick) continue;
    used.add(pick.id);
    total += pick.pts;
    lineup.push(pick);
  }
  return { total: Math.round(total * 100) / 100, lineup };
}

/** Lineup efficiency for every roster in a week. */
export function lineupReport(season, week, players) {
  return (season.weeks[week] || [])
    .filter((e) => e.m != null && e.pl?.length)
    .map((e) => {
      const opt = optimalLineup(e, season.slots, players);
      const optimal = Math.max(opt.total, e.p);
      const starters = new Set(e.st);
      const bench = e.pl.map((id, i) => ({ id, pts: e.pp[i] ?? 0 })).filter((x) => !starters.has(x.id));
      const startersPts = e.pl.map((id, i) => ({ id, pts: e.pp[i] ?? 0 })).filter((x) => starters.has(x.id));
      return { rid: e.r, actual: e.p, optimal, left: Math.max(0, optimal - e.p), eff: optimal > 0 ? e.p / optimal : 1, bench, starters: startersPts };
    });
}

/** Weeks of a season whose scores are final (regular season + playoffs). */
export function finalWeeks(season) {
  const out = [];
  for (let w = 1; w < season.weeks.length; w++) {
    if (w > season.completedThrough) break;
    if (pairUp(season.weeks[w]).some(([a, b]) => a.p > 0 || b.p > 0)) out.push(w);
  }
  return out;
}

/** Fun awards for one week. Needs the players map for lineup-based awards. */
export function weekAwards(season, week, players) {
  const games = season.games.filter((g) => g.week === week && g.final && g.type !== 'consolation');
  const sides = games.flatMap((g) => [
    { rid: g.a, pts: g.pa, opp: g.pb, oppRid: g.b, g },
    { rid: g.b, pts: g.pb, opp: g.pa, oppRid: g.a, g },
  ]);
  if (!sides.length) return null;
  const by = (arr, f) => [...arr].sort(f)[0];
  const allScores = (season.weeks[week] || []).filter((e) => e.m != null).map((e) => e.p);
  const beats = (pts) => allScores.filter((x) => x < pts).length;
  const lineups = players ? lineupReport(season, week, players).filter((l) => sides.some((s) => s.rid === l.rid)) : [];
  const allStarters = lineups.flatMap((l) => l.starters.map((p) => ({ ...p, rid: l.rid })));
  const allBench = lineups.flatMap((l) => l.bench.map((p) => ({ ...p, rid: l.rid })));
  const losers = sides.filter((s) => s.pts < s.opp);
  const winners = sides.filter((s) => s.pts > s.opp);
  const margin = (g) => Math.abs(g.pa - g.pb);
  return {
    top: by(sides, (a, b) => b.pts - a.pts),
    low: by(sides, (a, b) => a.pts - b.pts),
    blowout: by(games, (a, b) => margin(b) - margin(a)),
    close: by(games, (a, b) => margin(a) - margin(b)),
    unlucky: losers.length ? { ...by(losers, (a, b) => b.pts - a.pts), beats: 0 } : null,
    lucky: winners.length ? by(winners, (a, b) => a.pts - b.pts) : null,
    beats,
    bench: lineups.length ? by(lineups, (a, b) => b.left - a.left) : null,
    perfect: lineups.filter((l) => l.left < 0.01),
    worstEff: lineups.length ? by(lineups, (a, b) => a.eff - b.eff) : null,
    mvp: allStarters.length ? by(allStarters, (a, b) => b.pts - a.pts) : null,
    benchStar: allBench.length ? by(allBench, (a, b) => b.pts - a.pts) : null,
    lineups,
  };
}

/** Season-long lineup efficiency per roster through the final weeks. */
export function seasonEfficiency(season, players) {
  const acc = new Map();
  for (const w of finalWeeks(season)) {
    for (const l of lineupReport(season, w, players)) {
      const a = acc.get(l.rid) || { rid: l.rid, actual: 0, optimal: 0, left: 0, weeks: 0, perfect: 0, worst: null };
      a.actual += l.actual;
      a.optimal += l.optimal;
      a.left += l.left;
      a.weeks++;
      if (l.left < 0.01) a.perfect++;
      if (!a.worst || l.left > a.worst.left) a.worst = { week: w, left: l.left };
      acc.set(l.rid, a);
    }
  }
  return [...acc.values()].map((a) => ({ ...a, eff: a.optimal ? a.actual / a.optimal : 1 }));
}

/**
 * Power rankings after a given regular-season week.
 * Score = 50% season all-play win %, 30% last-3-weeks all-play win %, 20% actual win %.
 */
export function powerRankings(season, week) {
  const last = Math.min(week, season.playoffStart - 1, season.completedThrough);
  const weekly = []; // [{w, scores: Map rid->pts, results: Map rid->'W'|'L'|'T'}]
  for (let w = 1; w <= last; w++) {
    const pairs = pairUp(season.weeks[w]);
    if (!pairs.length || pairs.every(([a, b]) => !a.p && !b.p)) continue;
    const scores = new Map();
    const results = new Map();
    for (const [a, b] of pairs) {
      scores.set(a.r, a.p);
      scores.set(b.r, b.p);
      results.set(a.r, a.p > b.p ? 'W' : a.p < b.p ? 'L' : 'T');
      results.set(b.r, b.p > a.p ? 'W' : b.p < a.p ? 'L' : 'T');
    }
    weekly.push({ w, scores, results });
  }
  if (!weekly.length) return [];
  const allPlay = (weeks, rid) => {
    let w = 0, n = 0;
    for (const wk of weeks) {
      const me = wk.scores.get(rid);
      if (me == null) continue;
      for (const [o, pts] of wk.scores) {
        if (o === rid) continue;
        n++;
        if (me > pts) w++;
        else if (me === pts) w += 0.5;
      }
    }
    return n ? w / n : 0;
  };
  const recent = weekly.slice(-3);
  const rows = [...season.rosters.keys()].map((rid) => {
    let w = 0, l = 0, t = 0, pf = 0;
    for (const wk of weekly) {
      const r = wk.results.get(rid);
      if (r === 'W') w++;
      else if (r === 'L') l++;
      else if (r === 'T') t++;
      pf += wk.scores.get(rid) ?? 0;
    }
    const ap = allPlay(weekly, rid);
    const ap3 = allPlay(recent, rid);
    const winPct = w + l + t ? (w + t / 2) / (w + l + t) : 0;
    const score = 100 * (0.5 * ap + 0.3 * ap3 + 0.2 * winPct);
    const lastPts = weekly.at(-1).scores.get(rid) ?? 0;
    return { rid, w, l, t, pf, ap, ap3, score, lastPts, lastRes: weekly.at(-1).results.get(rid) };
  });
  rows.sort((a, b) => b.score - a.score || b.pf - a.pf);
  rows.forEach((r, i) => (r.rank = i + 1));
  rows.week = weekly.at(-1).w;
  return rows;
}
