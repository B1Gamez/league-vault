// Monte Carlo playoff odds.
// Each team's weekly score is drawn from a normal distribution built from its
// scores so far, regressed toward the league average (so early-season odds
// aren't driven by one hot week). The remaining regular-season schedule is
// played out, seeds are assigned, then the playoff bracket is simulated too.
import { pairUp } from './league.js';
import { seasonStandings, rankRows } from './stats.js';

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const variance = (a) => {
  const m = mean(a);
  return a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1);
};

function gauss() {
  let u = 0;
  let v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function bracketSize(n) {
  let s = 1;
  while (s < n) s *= 2;
  return s;
}

/** Standard bracket placement: [1,8,4,5,2,7,3,6] for 8. Seeds beyond the field are byes. */
export function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

function randomPairs(n) {
  const idx = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const out = [];
  for (let i = 0; i + 1 < n; i += 2) out.push([idx[i], idx[i + 1]]);
  return out;
}

const REGRESS_GAMES = 4; // weight of the league average, in games

export function simulateSeason(season, sims = 10000) {
  const regEnd = season.playoffStart - 1;
  const base = seasonStandings(season);
  const done = Math.min(season.completedThrough, regEnd);
  const N = base.length;
  const P = Math.min(season.playoffTeams, N);
  const ix = new Map(base.map((r, i) => [r.rid, i]));

  const all = base.flatMap((r) => r.scores);
  const lgMu = all.length ? mean(all) : 115;
  const lgVar = all.length > 5 ? variance(all) : 25 ** 2;
  const K = REGRESS_GAMES;
  const mu = base.map((r) => {
    const n = r.scores.length;
    return ((n ? mean(r.scores) * n : 0) + K * lgMu) / (n + K);
  });
  const sd = base.map((r) => {
    const n = r.scores.length;
    const v = n > 1 ? variance(r.scores) : lgVar;
    return Math.sqrt((n * v + K * lgVar) / (n + K));
  });

  const weeks = [];
  let unknownWeeks = 0;
  for (let w = done + 1; w <= regEnd; w++) {
    let pairs = pairUp(season.weeks[w])
      .map(([x, y]) => [ix.get(x.r), ix.get(y.r)])
      .filter(([a, b]) => a != null && b != null);
    if (!pairs.length) {
      pairs = null;
      unknownWeeks++;
    }
    weeks.push({ week: w, pairs });
  }
  const next = weeks[0] ?? null;

  const S = bracketSize(P);
  const order = seedOrder(S);
  const byes = S - P;
  const T = base.map(() => ({ seed: new Float64Array(N), playoffs: 0, bye: 0, top: 0, last: 0, div: 0, final: 0, title: 0, ifW: [0, 0], ifL: [0, 0] }));
  const hasDivs = season.divisions > 1;
  // Toilet bowl: non-playoff teams, losers advance; whoever loses the final is last.
  const tbN = N - P;
  const toilet = season.toiletBowl && tbN >= 2;
  const tbOrder = toilet ? seedOrder(bracketSize(tbN)) : null;
  const wins = new Float64Array(N);
  const pf = new Float64Array(N);
  const sc = new Float64Array(N);
  const nextRes = new Int8Array(N);
  const rows = base.map((r, i) => ({ i, wins: 0, pf: 0, div: r.div }));
  const draw = (i) => mu[i] + sd[i] * gauss();

  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < N; i++) {
      wins[i] = base[i].wins;
      pf[i] = base[i].pf;
      nextRes[i] = 0;
    }
    for (const wk of weeks) {
      for (let i = 0; i < N; i++) sc[i] = draw(i);
      for (const [a, b] of wk.pairs || randomPairs(N)) {
        pf[a] += sc[a];
        pf[b] += sc[b];
        const aWon = sc[a] > sc[b];
        wins[aWon ? a : b] += 1;
        if (wk === next) {
          nextRes[a] = aWon ? 1 : -1;
          nextRes[b] = aWon ? -1 : 1;
        }
      }
      if (season.median) {
        const idx = [...Array(N).keys()].sort((x, y) => sc[y] - sc[x]);
        for (let k = 0; k < Math.floor(N / 2); k++) wins[idx[k]] += 1;
      }
    }
    for (let i = 0; i < N; i++) {
      rows[i].wins = wins[i];
      rows[i].pf = pf[i];
    }
    const ranked = rankRows(rows, season.divisions);
    for (let k = 0; k < N; k++) {
      const i = ranked[k].i;
      const t = T[i];
      t.seed[k]++;
      const made = k < P ? 1 : 0;
      t.playoffs += made;
      if (k < byes) t.bye++;
      if (k === 0) t.top++;
      if (k === N - 1 && !toilet) t.last++;
      if (nextRes[i] === 1) { t.ifW[0] += made; t.ifW[1]++; }
      else if (nextRes[i] === -1) { t.ifL[0] += made; t.ifL[1]++; }
    }
    if (hasDivs) {
      const seen = new Set();
      for (const r of ranked) if (r.div && !seen.has(r.div)) { seen.add(r.div); T[r.i].div++; }
    }
    if (toilet) {
      // Seed 1 = best non-playoff team. A bye means safe; the lower score advances.
      let slots = tbOrder.map((seed) => (seed <= tbN ? ranked[P + seed - 1].i : -1));
      let first = true;
      while (slots.length > 1) {
        const nx = [];
        for (let k = 0; k < slots.length; k += 2) {
          const a = slots[k];
          const b = slots[k + 1];
          if (a < 0 || b < 0) nx.push(first ? -1 : a < 0 ? b : a); // first-round bye = safe
          else nx.push(draw(a) < draw(b) ? a : b);
        }
        slots = nx;
        first = false;
      }
      if (slots[0] >= 0) T[slots[0]].last++;
    }
    // Playoff bracket (fixed, no re-seeding)
    let slots = order.map((seed) => (seed <= P ? ranked[seed - 1].i : -1));
    while (slots.length > 1) {
      if (slots.length === 2) for (const x of slots) if (x >= 0) T[x].final++;
      const nx = [];
      for (let k = 0; k < slots.length; k += 2) {
        const a = slots[k];
        const b = slots[k + 1];
        if (a < 0 || b < 0) nx.push(a < 0 ? b : a);
        else nx.push(draw(a) > draw(b) ? a : b);
      }
      slots = nx;
    }
    if (slots[0] >= 0) T[slots[0]].title++;
  }

  const teams = base.map((r, i) => {
    const t = T[i];
    const dist = [...t.seed].map((c) => c / sims);
    return {
      row: r,
      rid: r.rid,
      mu: mu[i],
      sd: sd[i],
      playoffs: t.playoffs / sims,
      bye: t.bye / sims,
      top: t.top / sims,
      last: t.last / sims,
      div: t.div / sims,
      final: t.final / sims,
      title: t.title / sims,
      dist,
      avgSeed: dist.reduce((s, p, k) => s + p * (k + 1), 0),
      ifW: t.ifW[1] ? t.ifW[0] / t.ifW[1] : null,
      ifL: t.ifL[1] ? t.ifL[0] / t.ifL[1] : null,
    };
  });
  teams.sort((a, b) => a.avgSeed - b.avgSeed);
  return { sims, N, P, byes, toilet, hasDivs, done, regEnd, unknownWeeks, nextWeek: next?.week ?? null, remaining: weeks.length, teams };
}

function normCdf(z) {
  // Abramowitz–Stegun approximation of the standard normal CDF.
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/**
 * Pre-game win probability for roster a vs roster b in a given week, using each
 * team's scores from earlier weeks (regressed toward the league average).
 */
export function pregameWinProb(season, a, b, week) {
  const scores = new Map();
  const all = [];
  for (let w = 1; w < week && w < season.weeks.length; w++) {
    for (const e of season.weeks[w] || []) {
      if (e.m == null || !e.p) continue;
      if (!scores.has(e.r)) scores.set(e.r, []);
      scores.get(e.r).push(e.p);
      all.push(e.p);
    }
  }
  const lgMu = all.length ? mean(all) : 115;
  const lgVar = all.length > 5 ? variance(all) : 25 ** 2;
  const model = (rid) => {
    const s = scores.get(rid) || [];
    const n = s.length;
    const mu = ((n ? mean(s) * n : 0) + REGRESS_GAMES * lgMu) / (n + REGRESS_GAMES);
    const v = ((n > 1 ? variance(s) : lgVar) * n + REGRESS_GAMES * lgVar) / (n + REGRESS_GAMES);
    return { mu, v };
  };
  const A = model(a);
  const B = model(b);
  return { pA: normCdf((A.mu - B.mu) / Math.sqrt(A.v + B.v)), muA: A.mu, muB: B.mu };
}
