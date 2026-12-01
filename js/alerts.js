// "Record book" alerts for a week, and storyline tags for upcoming matchups.
import { memo, h2hTable, seasonStandings, sideOf } from './stats.js';

const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
const nth = (n) => (n === 1 ? '' : `${ord(n)}-`);
const f2 = (n) => n.toFixed(2);
const key = (g) => g.year * 100 + g.week;

function sidesOf(games) {
  return games.flatMap((g) => [
    { g, owner: g.oa, pts: g.pa, oppOwner: g.ob, opp: g.pb },
    { g, owner: g.ob, pts: g.pb, oppOwner: g.oa, opp: g.pa },
  ]);
}

/**
 * Notable things that happened in one week: league records broken, top-5 entries,
 * season highs, career milestones, streaks and head-to-head droughts ending.
 * Returns [{level: 'record'|'top'|'note', icon, text}]
 */
export function weekAlerts(model, year, week) {
  const name = (id) => model.owners.get(id)?.name ?? 'Unknown';
  const valid = model.games.filter((g) => g.final && g.oa !== g.ob && g.type !== 'consolation');
  const cut = year * 100 + week;
  const before = valid.filter((g) => key(g) < cut);
  const now = valid.filter((g) => key(g) === cut);
  if (!now.length) return [];
  const sb = sidesOf(before);
  const sn = sidesOf(now);
  const all = [...sb, ...sn];
  const out = [];
  const when = (g) => `${g.year} Wk ${g.week}`;

  // Highest / lowest single scores
  const best = [...sb].sort((a, b) => b.pts - a.pts)[0];
  for (const s of [...sn].sort((a, b) => b.pts - a.pts)) {
    const rank = 1 + all.filter((x) => x.pts > s.pts).length;
    if (rank === 1 && best) out.push({ level: 'record', icon: '🚨', text: `${name(s.owner)} scored ${f2(s.pts)} — the highest score in league history (old record: ${f2(best.pts)} by ${name(best.owner)}, ${when(best.g)}).` });
    else if (rank <= 5 && sb.length >= 20) out.push({ level: 'top', icon: '🔥', text: `${name(s.owner)}'s ${f2(s.pts)} is the ${nth(rank)}highest score in league history.` });
  }
  const nonzero = all.filter((x) => x.pts > 0);
  const worst = sb.filter((x) => x.pts > 0).sort((a, b) => a.pts - b.pts)[0];
  for (const s of sn.filter((x) => x.pts > 0)) {
    const rank = 1 + nonzero.filter((x) => x.pts < s.pts).length;
    if (rank === 1 && worst) out.push({ level: 'record', icon: '🪦', text: `${name(s.owner)} scored ${f2(s.pts)} — the lowest score in league history (old mark: ${f2(worst.pts)} by ${name(worst.owner)}, ${when(worst.g)}).` });
    else if (rank <= 3 && sb.length >= 20) out.push({ level: 'top', icon: '🥶', text: `${name(s.owner)}'s ${f2(s.pts)} is the ${nth(rank)}lowest score in league history.` });
  }

  // Margins
  const margin = (g) => Math.abs(g.pa - g.pb);
  const winnerOf = (g) => (g.pa >= g.pb ? [g.oa, g.ob] : [g.ob, g.oa]);
  const allGames = [...before, ...now];
  for (const g of now) {
    const [w, l] = winnerOf(g);
    const rankBig = 1 + allGames.filter((x) => margin(x) > margin(g)).length;
    if (rankBig <= 3 && before.length >= 10) out.push({ level: rankBig === 1 ? 'record' : 'top', icon: '💥', text: `${name(w)} beat ${name(l)} by ${f2(margin(g))} — the ${nth(rankBig)}biggest blowout in league history.` });
    if (margin(g) > 0) {
      const rankClose = 1 + allGames.filter((x) => margin(x) > 0 && margin(x) < margin(g)).length;
      if (rankClose <= 3 && before.length >= 10) out.push({ level: rankClose === 1 ? 'record' : 'top', icon: '😬', text: `${name(w)} edged ${name(l)} by ${f2(margin(g))} — the ${nth(rankClose)}closest game in league history.` });
    }
  }

  // Season high (if not already an all-time record)
  const seasonBefore = sb.filter((x) => x.g.year === year);
  if (seasonBefore.length) {
    const top = [...sn].sort((a, b) => b.pts - a.pts)[0];
    const prev = Math.max(...seasonBefore.map((x) => x.pts));
    if (top.pts > prev && !out.some((a) => a.level === 'record' && a.text.startsWith(`${name(top.owner)} scored`))) {
      out.push({ level: 'note', icon: '📈', text: `${name(top.owner)} posted the ${year} season high with ${f2(top.pts)}.` });
    }
  }

  // Career milestones
  const career = (sides) => {
    const m = new Map();
    for (const s of sides) {
      const c = m.get(s.owner) || { w: 0, pts: 0 };
      if (s.pts > s.opp) c.w++;
      c.pts += s.pts;
      m.set(s.owner, c);
    }
    return m;
  };
  const cb = career(sb);
  const ca = career(all);
  for (const [o, a] of ca) {
    const b = cb.get(o) || { w: 0, pts: 0 };
    const wm = Math.floor(a.w / 25) * 25;
    if (wm >= 25 && b.w < wm) out.push({ level: 'note', icon: '🎉', text: `${name(o)} earned career win #${wm}.` });
    const pm = Math.floor(a.pts / 5000) * 5000;
    if (pm >= 5000 && b.pts < pm) out.push({ level: 'note', icon: '💯', text: `${name(o)} passed ${pm.toLocaleString()} career points.` });
  }

  // Streaks
  const runs = (games) => {
    const cur = new Map();
    let longest = 0;
    for (const g of games) {
      for (const o of [g.oa, g.ob]) {
        const { pts, opp } = sideOf(g, o);
        const prev = cur.get(o) || 0;
        const next = pts > opp ? (prev > 0 ? prev + 1 : 1) : pts < opp ? (prev < 0 ? prev - 1 : -1) : 0;
        cur.set(o, next);
        longest = Math.max(longest, next);
      }
    }
    return { cur, longest };
  };
  const rb = runs(before);
  const ra = runs([...before, ...now]);
  for (const g of now) {
    for (const o of [g.oa, g.ob]) {
      const s = ra.cur.get(o);
      const was = rb.cur.get(o) || 0;
      if (s >= 4) {
        const rec = s > rb.longest ? ' — a new league record' : s === rb.longest ? ' — tying the league record' : '';
        out.push({ level: rec ? 'record' : 'note', icon: '🔥', text: `${name(o)} has won ${s} straight${rec}.` });
      } else if (s <= -5) out.push({ level: 'note', icon: '🧊', text: `${name(o)} has lost ${-s} straight.` });
      if (s > 0 && was <= -5) out.push({ level: 'note', icon: '🙌', text: `${name(o)} snapped a ${-was}-game losing streak.` });
    }
  }

  // Head-to-head droughts ending
  const h2hBefore = h2hTable({ games: before }, ['regular', 'playoff']);
  for (const g of now) {
    const [w, l] = winnerOf(g);
    if (g.pa === g.pb) continue;
    const rec = h2hBefore.get(w)?.get(l);
    if (!rec) continue;
    if (rec.w === 0 && rec.l >= 3) {
      out.push({ level: 'note', icon: '🗡️', text: `${name(w)} beat ${name(l)} for the first time ever (was 0-${rec.l}).` });
      continue;
    }
    let k = 0;
    for (let i = rec.games.length - 1; i >= 0; i--) {
      const s = sideOf(rec.games[i], w);
      if (s.pts < s.opp) k++;
      else break;
    }
    if (k >= 3) out.push({ level: 'note', icon: '🗡️', text: `${name(w)} ended a ${k}-game losing streak against ${name(l)}.` });
  }

  const order = { record: 0, top: 1, note: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** Most recent week with final games. */
export function latestFinalWeek(model) {
  const g = [...model.games].reverse().find((x) => x.final);
  return g ? { year: g.year, week: g.week } : null;
}

/** Storyline tags for a matchup between two rosters in a season. */
export function matchupTags(model, season, ridA, ridB, week = Infinity) {
  const tags = [];
  const ta = season.rosters.get(ridA);
  const tb = season.rosters.get(ridB);
  if (!ta || !tb) return tags;
  const h2h = memo(model, 'h2h:rp', () => h2hTable(model, ['regular', 'playoff']));
  const rivalries = memo(model, 'rivalries', () => {
    const list = [];
    for (const [a, m] of h2h) {
      for (const [b, r] of m) {
        if (a >= b) continue;
        const n = r.w + r.l + r.t;
        const po = r.games.filter((g) => g.type === 'playoff').length;
        const close = 1 - Math.abs(r.w - r.l) / Math.max(1, n);
        list.push({ a, b, score: n + 3 * po + 2 * close, n });
      }
    }
    return list.filter((x) => x.n >= 3).sort((x, y) => y.score - x.score).slice(0, 3);
  });
  const [a, b] = [ta.owner, tb.owner];
  if (rivalries.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))) tags.push({ icon: '🔥', label: 'Rivalry' });
  const rec = h2h.get(a)?.get(b);
  const prior = rec?.games.filter((g) => g.year < season.year || g.week < week) ?? [];
  const po = prior.filter((g) => g.type === 'playoff');
  const final = po.find((g) => g.round != null && g.round === model.season(g.year)?.R);
  if (final) tags.push({ icon: '🏆', label: `Title-game rematch (${final.year})` });
  else if (po.length) tags.push({ icon: '⚔️', label: `Playoff rematch (${po.at(-1).year})` });
  if (season.divisions > 1 && ta.division && ta.division === tb.division) tags.push({ icon: '🛡️', label: 'Division game' });
  const st = memo(model, `standings:${season.year}:${season.completedThrough}`, () => seasonStandings(season));
  if (st.weeksPlayed && st.weeksPlayed < season.playoffStart - 1) {
    const seed = (rid) => st.find((r) => r.rid === rid)?.seed ?? 99;
    const [sa, sbb] = [seed(ridA), seed(ridB)];
    const P = season.playoffTeams;
    if (sa <= 3 && sbb <= 3) tags.push({ icon: '👑', label: 'Top-3 showdown' });
    else if (Math.abs(sa - P) <= 2 && Math.abs(sbb - P) <= 2) tags.push({ icon: '🎯', label: 'Playoff bubble battle' });
  }
  const earlier = prior.filter((g) => g.year === season.year).at(-1);
  if (earlier) {
    const s = sideOf(earlier, a);
    const loser = s.pts < s.opp ? a : b;
    tags.push({ icon: '↩️', label: `Revenge game for ${model.owners.get(loser)?.name} (Wk ${earlier.week})` });
  }
  return tags;
}
