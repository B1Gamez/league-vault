// Mathematical clinch / elimination (not simulation).
//
// A team has clinched a playoff spot when it makes the playoffs in EVERY
// possible outcome of the remaining regular-season games, even losing every
// points-for tiebreaker. It is eliminated when it misses in every outcome even
// winning every tiebreaker. Points-for is unknowable ahead of time, so ties in
// wins are always resolved against the team when checking a clinch and in its
// favor when checking elimination.
//
// With few games left every outcome is enumerated exactly. Earlier in the season
// a looser (but still always correct) bound is used: the team at its worst vs.
// everyone else at their best, and the reverse.
import { pairUp } from './league.js';
import { seasonStandings, memo } from './stats.js';
import { html } from './ui.js';
import { bracketSize } from './sim.js';

const MAX_EXACT_GAMES = 16; // 2^16 = 65,536 outcomes

/**
 * How many teams finish ahead of team x, in the worst and best case of
 * tiebreakers, given final win totals W. Division winners take the top seeds.
 */
function aheadOf(W, div, divIds, x) {
  const wx = W[x];
  const n = W.length;
  if (divIds.length < 2) {
    let ge = 0;
    let gt = 0;
    for (let i = 0; i < n; i++) {
      if (i === x) continue;
      if (W[i] >= wx) ge++;
      if (W[i] > wx) gt++;
    }
    return { worst: ge, best: gt, leadsWorst: false, leadsBest: false };
  }
  let worst = 0;
  let best = 0;
  let worstIfLeader = 0;
  let bestIfLeader = 0;
  let mateGE = 0;
  let mateGT = 0;
  for (const d of divIds) {
    let ge = 0;
    let gt = 0;
    let max = -Infinity;
    for (let i = 0; i < n; i++) {
      if (i === x || div[i] !== d) continue;
      if (W[i] >= wx) ge++;
      if (W[i] > wx) gt++;
      if (W[i] > max) max = W[i];
    }
    if (d === div[x]) {
      mateGE = ge;
      mateGT = gt;
    } else {
      // Another division's winner is always seeded ahead of a wild card.
      worst += Math.max(1, ge);
      best += Math.max(1, gt);
      if (max >= wx) worstIfLeader++;
      if (max > wx) bestIfLeader++;
    }
  }
  const leadsWorst = mateGE === 0; // wins the division even losing ties
  const leadsBest = mateGT === 0; // can win the division by winning ties
  return {
    worst: leadsWorst ? worstIfLeader : worst + mateGE,
    best: leadsBest ? bestIfLeader : best + mateGT,
    leadsWorst,
    leadsBest,
  };
}

export function clinchStatus(season) {
  const rows = seasonStandings(season);
  const N = rows.length;
  const P = Math.min(season.playoffTeams, N);
  const byes = Math.max(0, bracketSize(P) - P);
  const out = new Map();
  if (!rows.weeksPlayed) return out;

  // Once the regular season is over, the playoff results ("Finish") take over.
  if (season.regularDone || season.completedThrough >= season.playoffStart - 1) return out;

  const ix = new Map(rows.map((r, i) => [r.rid, i]));
  const W0 = rows.map((r) => r.wins);
  const div = rows.map((r) => r.div || 0);
  const divIds = season.divisions > 1 ? [...new Set(div)].filter(Boolean) : [];
  const regEnd = season.playoffStart - 1;

  const games = [];
  const gamesLeft = new Array(N).fill(0);
  let scheduleKnown = true;
  for (let w = season.completedThrough + 1; w <= regEnd; w++) {
    const pairs = pairUp(season.weeks[w]).map(([a, b]) => [ix.get(a.r), ix.get(b.r)]).filter(([a, b]) => a != null && b != null);
    if (!pairs.length) {
      scheduleKnown = false;
      for (let i = 0; i < N; i++) gamesLeft[i]++;
      continue;
    }
    for (const [a, b] of pairs) {
      games.push([a, b]);
      gamesLeft[a]++;
      gamesLeft[b]++;
    }
  }
  const weeksLeft = regEnd - season.completedThrough;
  const extra = season.median ? weeksLeft : 0; // median games: +1 possible win per week

  // Track, per team, the worst and best results across all outcomes.
  const maxWorst = new Array(N).fill(-1);
  const minBest = new Array(N).fill(Infinity);
  const alwaysLeads = new Array(N).fill(true);

  const consider = (W, x) => {
    const r = aheadOf(W, div, divIds, x);
    if (r.worst > maxWorst[x]) maxWorst[x] = r.worst;
    if (r.best < minBest[x]) minBest[x] = r.best;
    if (!r.leadsWorst) alwaysLeads[x] = false;
  };

  if (scheduleKnown && !season.median && games.length <= MAX_EXACT_GAMES) {
    const W = new Float64Array(N);
    const total = 1 << games.length;
    for (let mask = 0; mask < total; mask++) {
      for (let i = 0; i < N; i++) W[i] = W0[i];
      for (let g = 0; g < games.length; g++) W[(mask >> g) & 1 ? games[g][0] : games[g][1]] += 1;
      for (let x = 0; x < N; x++) consider(W, x);
    }
  } else {
    // Bound: x at its floor vs. everyone else at their ceiling, and the reverse.
    const max = W0.map((w, i) => w + gamesLeft[i] + extra);
    for (let x = 0; x < N; x++) {
      const low = max.slice();
      low[x] = W0[x];
      const r1 = aheadOf(low, div, divIds, x);
      maxWorst[x] = r1.worst;
      alwaysLeads[x] = r1.leadsWorst;
      const high = W0.slice();
      high[x] = max[x];
      minBest[x] = aheadOf(high, div, divIds, x).best;
    }
  }

  rows.forEach((r, x) => {
    if (minBest[x] >= P) out.set(r.rid, { eliminated: true });
    else if (maxWorst[x] < P) {
      out.set(r.rid, {
        playoffs: true,
        bye: byes > 0 && maxWorst[x] < byes,
        division: divIds.length > 1 && alwaysLeads[x],
        top: maxWorst[x] === 0,
      });
    } else if (divIds.length > 1 && alwaysLeads[x]) {
      out.set(r.rid, { playoffs: true, division: true });
    }
  });
  return out;
}

/** Short badge for a team's status (or null). */
export function clinchBadge(status) {
  if (!status) return null;
  if (status.eliminated) return { cls: 'elim', text: '✗ Eliminated', title: 'Cannot make the playoffs in any remaining outcome' };
  const seed = status.top ? '#1 seed' : status.bye ? 'bye' : status.playoffs ? 'playoffs' : '';
  const parts = [seed, status.division ? 'division' : ''].filter(Boolean);
  if (!parts.length) return null;
  return {
    cls: 'clinch',
    text: `✓ ${parts.join(' + ')}`,
    title: `Clinched ${parts.join(' and ')} in every remaining outcome, even losing every points tiebreaker`,
  };
}

/** Cached clinch map for a season (recomputed when a new week goes final). */
export const clinchMap = (model, season) =>
  memo(model, `clinch:${season.year}:${season.completedThrough}`, () => clinchStatus(season));

/** Team cell followed by its clinched / eliminated badge. */
export function withClinch(map, rid, cell) {
  const b = clinchBadge(map.get(rid));
  return b ? html`<div class="team-badge">${cell}<span class="badge ${b.cls}" title="${b.title}">${b.text}</span></div>` : cell;
}

export const isEliminated = (map, rid) => !!map.get(rid)?.eliminated;

export function clinchLegend(map) {
  if (!map.size) return '';
  return html`<p class="note"><span class="badge clinch">✓</span> clinched (in every remaining outcome, even losing all points tiebreakers) · <span class="badge elim">✗</span> eliminated (can't reach the playoffs in any outcome).</p>`;
}

/**
 * Odds as text. Only says 100% / 0% when the outcome is mathematically certain
 * (yes / no); a simulation that never saw it happen shows >99.9% / <0.1%.
 */
export function oddsPct(p, { yes = false, no = false } = {}) {
  if (yes) return '100%';
  if (no) return '0%';
  if (p == null || Number.isNaN(p)) return '—';
  if (p >= 0.999) return '>99.9%';
  if (p > 0.99) return `${(Math.floor(p * 1000) / 10).toFixed(1)}%`;
  if (p <= 0.001) return '<0.1%';
  if (p < 0.01) return `${(Math.ceil(p * 1000) / 10).toFixed(1)}%`;
  return `${Math.round(p * 100)}%`;
}

/** What's mathematically settled for a team, per odds column. */
export function oddsCertainty(map, rid) {
  const s = map.get(rid) || {};
  const out = !!s.eliminated;
  return {
    playoffs: { yes: !!s.playoffs, no: out },
    bye: { yes: !!(s.bye || s.top), no: out },
    top: { yes: !!s.top, no: out },
    div: { yes: !!s.division, no: out },
    final: { no: out },
    title: { no: out },
    last: { no: !!s.playoffs },
  };
}
