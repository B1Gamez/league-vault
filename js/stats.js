// Pure stat calculations over the league model.
import { pairUp } from './league.js';

export const memo = (model, key, fn) => (key in model.cache ? model.cache[key] : (model.cache[key] = fn()));
export const wpct = (w, l, t = 0) => (w + l + t ? (w + t / 2) / (w + l + t) : null);
export const ownerOf = (season, rid) => season.rosters.get(rid)?.owner;

export function roundName(r, R) {
  if (r === R) return 'Championship';
  if (r === R - 1) return 'Semifinals';
  if (r === R - 2) return 'Quarterfinals';
  return `Round ${r}`;
}

export const regularSeasonDone = (season) => season.completedThrough >= season.playoffStart - 1;

/**
 * Seed order: best record (wins incl. ½ for ties and median wins), then points for.
 * With divisions, division winners take the top seeds.
 */
export function rankRows(rows, divisions) {
  const sorted = [...rows].sort((a, b) => b.wins - a.wins || b.pf - a.pf);
  if (!divisions || divisions < 2) return sorted;
  const winners = [];
  const seen = new Set();
  for (const r of sorted) {
    if (r.div && !seen.has(r.div)) {
      seen.add(r.div);
      winners.push(r);
    }
  }
  if (winners.length < 2) return sorted;
  const ws = new Set(winners);
  return [...winners, ...sorted.filter((r) => !ws.has(r))];
}

function streakOf(results) {
  if (!results.length) return { text: '—', n: 0 };
  const last = results[results.length - 1];
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
  return { text: `${last}${n}`, n: last === 'W' ? n : last === 'L' ? -n : 0 };
}

/** Regular-season standings for one season, through a given week. */
export function seasonStandings(season, through = season.playoffStart - 1) {
  const last = Math.min(through, season.playoffStart - 1, season.completedThrough);
  const rows = new Map();
  for (const [rid, team] of season.rosters) {
    rows.set(rid, {
      rid, owner: team.owner, team, div: team.division,
      w: 0, l: 0, t: 0, mw: 0, ml: 0, mt: 0, dw: 0, dl: 0, dt: 0, pf: 0, pa: 0, apW: 0, apL: 0, apT: 0, scores: [], results: [],
    });
  }
  let weeksPlayed = 0;
  for (let w = 1; w <= last; w++) {
    const entries = (season.weeks[w] || []).filter((e) => e.m != null && rows.has(e.r));
    const pairs = pairUp(entries);
    if (!pairs.length || entries.every((e) => !e.p)) continue;
    weeksPlayed = w;
    for (const [x, y] of pairs) {
      const rx = rows.get(x.r);
      const ry = rows.get(y.r);
      rx.pf += x.p; rx.pa += y.p; ry.pf += y.p; ry.pa += x.p;
      rx.scores.push(x.p); ry.scores.push(y.p);
      if (x.p > y.p) { rx.w++; ry.l++; rx.results.push('W'); ry.results.push('L'); }
      else if (x.p < y.p) { ry.w++; rx.l++; ry.results.push('W'); rx.results.push('L'); }
      else { rx.t++; ry.t++; rx.results.push('T'); ry.results.push('T'); }
      if (season.divisions > 1 && rx.div && rx.div === ry.div) {
        if (x.p > y.p) { rx.dw++; ry.dl++; } else if (x.p < y.p) { ry.dw++; rx.dl++; } else { rx.dt++; ry.dt++; }
      }
    }
    for (const e of entries) {
      const r = rows.get(e.r);
      for (const o of entries) {
        if (o === e) continue;
        if (e.p > o.p) r.apW++;
        else if (e.p < o.p) r.apL++;
        else r.apT++;
      }
    }
    if (season.median) {
      // Top half beats the median; scores tied across the cut line get a median tie (as Sleeper does).
      const order = [...entries].sort((a, b) => b.p - a.p);
      const half = Math.floor(order.length / 2);
      const split = half > 0 && half < order.length && order[half - 1].p === order[half].p ? order[half].p : null;
      order.forEach((e, i) => {
        const r = rows.get(e.r);
        if (split !== null && e.p === split) r.mt++;
        else r[i < half ? 'mw' : 'ml']++;
      });
    }
  }
  const list = [...rows.values()].map((r) => {
    const games = r.w + r.l + r.t;
    const ap = r.apW + r.apL + r.apT;
    r.games = games;
    r.wins = r.w + r.mw + (r.t + r.mt) / 2;
    // Displayed record (includes median games when the league uses them)
    r.recW = r.w + r.mw;
    r.recL = r.l + r.ml;
    r.recT = r.t + r.mt;
    r.apPct = ap ? (r.apW + r.apT / 2) / ap : null;
    r.xW = (r.apPct ?? 0) * games;
    r.luck = r.w + r.t / 2 - r.xW;
    r.ppg = r.scores.length ? r.pf / r.scores.length : 0;
    const st = streakOf(r.results);
    r.streak = st.text;
    r.streakN = st.n;
    return r;
  });
  const ranked = rankRows(list, season.divisions);
  ranked.forEach((r, i) => (r.seed = i + 1));
  if (season.divisions > 1) {
    // Rank within each division and games back of the division leader.
    const byDiv = new Map();
    for (const r of [...list].sort((a, b) => b.wins - a.wins || b.pf - a.pf)) {
      if (!byDiv.has(r.div)) byDiv.set(r.div, []);
      byDiv.get(r.div).push(r);
    }
    for (const rows of byDiv.values()) {
      const lead = rows[0];
      rows.forEach((r, i) => {
        r.divRank = i + 1;
        r.gb = (lead.recW - r.recW + (r.recL - lead.recL)) / 2;
      });
    }
  }
  ranked.weeksPlayed = weeksPlayed;
  return ranked;
}

/** Playoff finish for a roster in a season. */
export function seasonFinish(season, rid) {
  if (!season.regularDone || !season.winners.length) return null;
  if (season.championRid === rid) return { label: 'Champion', cls: 'gold', rank: 1 };
  if (season.runnerUpRid === rid) return { label: 'Runner-up', cls: 'silver', rank: 2 };
  if (season.thirdRid === rid) return { label: '3rd place', cls: 'bronze', rank: 3 };
  if (season.lastPlaceRid === rid) return { label: 'Last place 🚽', cls: 'shame', rank: 99 };
  if (season.playoffRids.has(rid)) {
    const lost = season.winners.find((e) => season.mainIds.has(e.m) && e.l === rid);
    if (lost) return { label: `Lost in ${roundName(lost.r, season.R)}`, cls: 'playoff', rank: 4 };
    return { label: 'Playoffs', cls: 'playoff', rank: 4 };
  }
  return { label: 'Missed playoffs', cls: '', rank: 9 };
}

/** Last-place finisher of a season: { rid, how } or null while undecided. */
export function lastPlaceOf(season) {
  if (season.lastPlaceRid != null) return { rid: season.lastPlaceRid, how: season.lastPlaceHow };
  if (season.lastPlaceHow === 'record') {
    const last = seasonStandings(season).at(-1);
    return last ? { rid: last.rid, how: 'Worst regular-season record' } : null;
  }
  return null;
}

/** Career totals per manager. Regular-season W-L; playoff W-L separately. */
export function careerStats(model) {
  const S = new Map();
  const row = (id) => {
    let r = S.get(id);
    if (!r) S.set(id, (r = { owner: id, w: 0, l: 0, t: 0, pf: 0, pa: 0, g: 0, pw: 0, pl: 0, pt: 0, titles: 0, titleYears: [], runnerUps: 0, apps: 0, seasons: 0 }));
    return r;
  };
  for (const g of model.games) {
    if (!g.final || g.oa === g.ob || g.type === 'consolation') continue;
    for (const [o, f, a] of [[g.oa, g.pa, g.pb], [g.ob, g.pb, g.pa]]) {
      const r = row(o);
      if (g.type === 'regular') {
        r.g++; r.pf += f; r.pa += a;
        if (f > a) r.w++; else if (f < a) r.l++; else r.t++;
      } else {
        if (f > a) r.pw++; else if (f < a) r.pl++; else r.pt++;
      }
    }
  }
  for (const s of model.seasons) {
    if (!s.started) continue;
    for (const t of s.rosters.values()) row(t.owner).seasons++;
    for (const rid of s.playoffRids) row(ownerOf(s, rid)).apps++;
    if (s.championRid != null) {
      const r = row(ownerOf(s, s.championRid));
      r.titles++;
      r.titleYears.push(s.year);
    }
    if (s.runnerUpRid != null) row(ownerOf(s, s.runnerUpRid)).runnerUps++;
  }
  return [...S.values()]
    .filter((r) => r.seasons > 0)
    .map((r) => ({ ...r, pct: wpct(r.w, r.l, r.t), ppg: r.g ? r.pf / r.g : 0, ppct: wpct(r.pw, r.pl, r.pt) }));
}

/** Head-to-head table: Map ownerA -> Map ownerB -> record (from A's perspective). */
export function h2hTable(model, types) {
  const M = new Map();
  const rec = (a, b) => {
    let m = M.get(a);
    if (!m) M.set(a, (m = new Map()));
    let r = m.get(b);
    if (!r) m.set(b, (r = { w: 0, l: 0, t: 0, pf: 0, pa: 0, games: [] }));
    return r;
  };
  for (const g of model.games) {
    if (!g.final || g.oa === g.ob || !types.includes(g.type)) continue;
    const ra = rec(g.oa, g.ob);
    const rb = rec(g.ob, g.oa);
    ra.pf += g.pa; ra.pa += g.pb; rb.pf += g.pb; rb.pa += g.pa;
    if (g.pa > g.pb) { ra.w++; rb.l++; } else if (g.pa < g.pb) { ra.l++; rb.w++; } else { ra.t++; rb.t++; }
    ra.games.push(g);
    rb.games.push(g);
  }
  return M;
}

/** Score from an owner's perspective. */
export function sideOf(g, owner) {
  const mine = g.oa === owner;
  return { pts: mine ? g.pa : g.pb, opp: mine ? g.pb : g.pa, oppOwner: mine ? g.ob : g.oa, rid: mine ? g.a : g.b, oppRid: mine ? g.b : g.a };
}

export function leagueRecords(model, types) {
  const games = model.games.filter((g) => g.final && g.oa !== g.ob && types.includes(g.type));
  const sides = games.flatMap((g) => [
    { g, owner: g.oa, rid: g.a, pts: g.pa, oppOwner: g.ob, opp: g.pb },
    { g, owner: g.ob, rid: g.b, pts: g.pb, oppOwner: g.oa, opp: g.pa },
  ]);
  const top = (arr, cmp, n = 10) => [...arr].sort(cmp).slice(0, n);
  const margin = (g) => Math.abs(g.pa - g.pb);
  return {
    high: top(sides, (a, b) => b.pts - a.pts),
    low: top(sides.filter((s) => s.pts > 0), (a, b) => a.pts - b.pts),
    blowouts: top(games, (a, b) => margin(b) - margin(a)),
    closest: top(games.filter((g) => margin(g) > 0), (a, b) => margin(a) - margin(b)),
    shootouts: top(games, (a, b) => b.pa + b.pb - (a.pa + a.pb)),
    bestLoss: top(sides.filter((s) => s.pts < s.opp), (a, b) => b.pts - a.pts),
    worstWin: top(sides.filter((s) => s.pts > s.opp), (a, b) => a.pts - b.pts),
  };
}

/** Records over completed regular seasons. */
export function seasonRecords(model) {
  const rows = model.seasons
    .filter((s) => s.started && regularSeasonDone(s))
    .flatMap((s) => seasonStandings(s).map((r) => ({ ...r, season: s })));
  const top = (cmp, n = 10) => [...rows].sort(cmp).slice(0, n);
  const pct = (r) => wpct(r.w, r.l, r.t) ?? 0;
  return {
    mostPF: top((a, b) => b.pf - a.pf),
    fewestPF: top((a, b) => a.pf - b.pf),
    bestRecord: top((a, b) => pct(b) - pct(a) || b.pf - a.pf),
    worstRecord: top((a, b) => pct(a) - pct(b) || a.pf - b.pf),
    luckiest: top((a, b) => b.luck - a.luck),
    unluckiest: top((a, b) => a.luck - b.luck),
  };
}

/** Longest winning / losing streaks (regular season + playoffs). */
export function streaks(model) {
  const byOwner = new Map();
  for (const g of model.games) {
    if (!g.final || g.oa === g.ob || g.type === 'consolation') continue;
    for (const o of [g.oa, g.ob]) {
      if (!byOwner.has(o)) byOwner.set(o, []);
      byOwner.get(o).push(g);
    }
  }
  const runs = [];
  for (const [owner, gs] of byOwner) {
    let cur = null;
    const close = () => cur && cur.len > 1 && runs.push(cur);
    for (const g of gs) {
      const { pts, opp } = sideOf(g, owner);
      const res = pts > opp ? 'W' : pts < opp ? 'L' : 'T';
      if (cur && cur.res === res) {
        cur.len++;
        cur.to = g;
      } else {
        close();
        cur = res === 'T' ? null : { owner, res, len: 1, from: g, to: g };
      }
    }
    if (cur) cur.active = true;
    close();
  }
  return {
    wins: runs.filter((r) => r.res === 'W').sort((a, b) => b.len - a.len).slice(0, 10),
    losses: runs.filter((r) => r.res === 'L').sort((a, b) => b.len - a.len).slice(0, 10),
  };
}
