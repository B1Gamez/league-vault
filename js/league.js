// Loads a Sleeper league plus every previous season (via previous_league_id)
// and normalizes it into a model the views can query.
import { sleeper } from './api.js';

const MIN = 60_000;
const MAX_WEEK = 18;

export const avatarUrl = (id) => (id ? `https://sleepercdn.com/avatars/thumbs/${id}` : '');

const stripUser = (u) => ({
  id: u.user_id,
  name: u.display_name || u.username || 'Unknown',
  avatar: u.avatar || '',
  team: u.metadata?.team_name || '',
  teamAvatar: u.metadata?.avatar || '',
});
const stripRoster = (r) => ({ rid: r.roster_id, owner: r.owner_id || null, division: r.settings?.division || 0 });
// Keep each roster's players and their points (parallel arrays) plus the starters,
// which is enough for bench points, optimal lineups, trade and draft values.
const stripMatchups = (ms) =>
  (ms || []).map((m) => {
    const pl = (m.players || []).filter(Boolean);
    return {
      r: m.roster_id,
      m: m.matchup_id ?? null,
      p: Number(m.custom_points ?? m.points ?? 0),
      // Aligned with the league's lineup slots; '' marks an empty slot.
      st: (m.starters || []).map((x) => (x && x !== '0' ? x : '')),
      pl,
      pp: pl.map((id) => Math.round((m.players_points?.[id] ?? 0) * 100) / 100),
    };
  });
const stripBracket = (b) =>
  (Array.isArray(b) ? b : []).map((e) => ({
    r: e.r, m: e.m, t1: e.t1 ?? null, t2: e.t2 ?? null, w: e.w ?? null, l: e.l ?? null,
    p: e.p ?? null, t1_from: e.t1_from ?? null, t2_from: e.t2_from ?? null,
  }));

export function loadNflState() {
  return sleeper('/state/nfl', { ttl: 30 * MIN });
}

/** Find a user's leagues by username (for the setup screen). */
export async function findLeaguesForUser(username, season) {
  const user = await sleeper(`/user/${encodeURIComponent(username.trim())}`, { ttl: 60 * MIN });
  if (!user?.user_id) throw new Error(`No Sleeper user named "${username}".`);
  const leagues = await sleeper(`/user/${user.user_id}/leagues/nfl/${season}`, { ttl: 10 * MIN });
  return (leagues || []).map((l) => ({ id: l.league_id, name: l.name, season: l.season, avatar: avatarUrl(l.avatar), teams: l.total_rosters }));
}

const getLeague = (id) => sleeper(`/league/${id}`, { ttl: 30 * MIN, permanent: (v) => v?.status === 'complete' });

/**
 * Sleeper gives a league a new ID every time it renews, and a league only links
 * backward (previous_league_id). To move forward, look through a few managers'
 * leagues for next season and find the one that renewed from this league.
 */
async function findRenewal(lg) {
  const next = Number(lg.season) + 1;
  const users = await sleeper(`/league/${lg.league_id}/users`, {
    ttl: 6 * 60 * MIN,
    permanent: lg.status === 'complete',
    transform: (us) => (us || []).map(stripUser),
  });
  for (const u of users.slice(0, 3)) {
    let leagues;
    try {
      leagues = await sleeper(`/user/${u.id}/leagues/nfl/${next}`, {
        ttl: 6 * 60 * MIN,
        transform: (ls) => (ls || []).map((l) => ({ id: l.league_id, prev: l.previous_league_id })),
      });
    } catch {
      continue;
    }
    const hit = leagues.find((l) => l.prev === lg.league_id);
    if (hit) return hit.id;
  }
  return null;
}

/** Follow renewals forward to the league's newest season. */
async function newestLeagueId(id, state, onProgress) {
  const newestSeason = Math.max(Number(state.season) || 0, Number(state.league_create_season) || 0);
  let lg = await getLeague(id);
  const seen = new Set([id]);
  while (lg && Number(lg.season) < newestSeason) {
    onProgress(`Checking for the ${Number(lg.season) + 1} season…`);
    const nextId = await findRenewal(lg).catch(() => null);
    if (!nextId || seen.has(nextId)) break;
    seen.add(nextId);
    const nextLg = await getLeague(nextId);
    if (!nextLg) break;
    id = nextId;
    lg = nextLg;
  }
  return id;
}

export async function loadLeague(leagueId, onProgress = () => {}) {
  onProgress('Checking the NFL calendar…');
  const state = await loadNflState();

  const chain = [];
  const seen = new Set();
  let id = await newestLeagueId(String(leagueId).trim(), state, onProgress);
  const newestId = id;
  while (id && id !== '0' && !seen.has(id) && chain.length < 40) {
    seen.add(id);
    onProgress(`Tracing league history… (${chain.length + 1} season${chain.length ? 's' : ''})`);
    const lg = await getLeague(id);
    if (!lg) {
      if (!chain.length) throw new Error(`No Sleeper league found with ID ${leagueId}.`);
      break;
    }
    chain.push(lg);
    id = lg.previous_league_id;
  }
  chain.reverse(); // oldest first

  const raw = [];
  for (const [i, lg] of chain.entries()) {
    onProgress(`Loading ${lg.season} season (${i + 1} of ${chain.length})…`);
    raw.push(await fetchSeason(lg));
  }
  const model = buildModel(newestId, raw, state);
  model.configuredLeagueId = String(leagueId);
  return model;
}

async function fetchSeason(lg) {
  const done = lg.status === 'complete';
  const o = { ttl: 5 * MIN, permanent: done };
  const id = lg.league_id;
  const weekNums = Array.from({ length: MAX_WEEK }, (_, i) => i + 1);
  const [users, rosters, winners, losers, ...weeks] = await Promise.all([
    sleeper(`/league/${id}/users`, { ...o, transform: (us) => (us || []).map(stripUser) }),
    sleeper(`/league/${id}/rosters`, { ...o, transform: (rs) => (rs || []).map(stripRoster) }),
    sleeper(`/league/${id}/winners_bracket`, { ...o, transform: stripBracket }),
    sleeper(`/league/${id}/losers_bracket`, { ...o, transform: stripBracket }),
    ...weekNums.map((w) => sleeper(`/league/${id}/matchups/${w}`, { ...o, transform: stripMatchups })),
  ]);
  return { lg, users, rosters, winners, losers, weeks: [[], ...weeks] };
}

/** Last week whose scores are final for this league. */
function completedThrough(lg, state) {
  if (lg.status === 'complete') return 99;
  if (lg.status === 'pre_draft' || lg.status === 'drafting') return 0;
  if (String(state.season) !== String(lg.season)) return Number(state.season) > Number(lg.season) ? 99 : 0;
  if (state.season_type === 'pre') return 0;
  if (state.season_type === 'post' || state.season_type === 'off') return 99;
  return Math.max(0, (state.week || 1) - 1);
}

/** Weeks that make up playoff round r (of R total rounds). */
export function weeksForRound(season, r, R) {
  const st = season.playoffStart;
  if (season.roundType === 2) return [st + 2 * (r - 1), st + 2 * (r - 1) + 1];
  if (season.roundType === 1 && r === R) return [st + r - 1, st + r];
  return [st + r - 1];
}

export function pairUp(entries) {
  const byId = new Map();
  for (const e of entries || []) {
    if (e.m == null) continue;
    if (!byId.has(e.m)) byId.set(e.m, []);
    byId.get(e.m).push(e);
  }
  return [...byId.values()].filter((g) => g.length === 2);
}

/**
 * Match ids on the road to the championship. Sleeper's winners bracket also
 * contains placement games (losers playing for 5th, 7th…), only some of which
 * carry a `p` value, so walk back from the final through "winner of" links.
 */
export function mainBracketIds(entries) {
  const byM = new Map(entries.map((e) => [e.m, e]));
  let final = entries.find((e) => e.p === 1);
  if (!final) {
    const R = Math.max(0, ...entries.map((e) => e.r || 0));
    const last = entries.filter((e) => e.r === R && !e.p);
    if (last.length !== 1) return new Set(entries.filter((e) => !e.p).map((e) => e.m));
    final = last[0];
  }
  const ids = new Set();
  const stack = [final];
  while (stack.length) {
    const e = stack.pop();
    if (ids.has(e.m)) continue;
    ids.add(e.m);
    for (const f of [e.t1_from, e.t2_from]) if (f?.w != null && byM.has(f.w)) stack.push(byM.get(f.w));
    // Filled-in brackets often drop the *_from links: follow each team back to
    // the previous-round match it won instead.
    for (const t of [e.t1, e.t2]) {
      if (typeof t !== 'number') continue;
      const prev = entries.find((x) => x.r === e.r - 1 && x.w === t && (x.t1 === t || x.t2 === t));
      if (prev) stack.push(prev);
    }
  }
  return ids;
}

/**
 * Sleeper sometimes leaves out the "winner of / loser of" links, e.g. a bye
 * team's semifinal shows only the bye team. Fill a missing link from the
 * previous round when the match-up is unambiguous: empty slots of the round's
 * bracket games take that round's unclaimed winners, in match order, and empty
 * placement games take its unclaimed losers.
 */
export function linkBracket(entries) {
  const out = entries.map((e) => ({ ...e }));
  const R = Math.max(0, ...out.map((e) => e.r || 0));
  for (let r = 2; r <= R; r++) {
    const prev = out.filter((e) => e.r === r - 1 && !e.p).sort((a, b) => a.m - b.m);
    const here = out.filter((e) => e.r === r).sort((a, b) => a.m - b.m);
    for (const kind of ['w', 'l']) {
      const games = here.filter((e) => (kind === 'w' ? !e.p : e.p));
      const claimed = new Set(games.flatMap((e) => [e.t1_from?.[kind], e.t2_from?.[kind]]).filter((x) => x != null));
      // A known winner (or loser) already sitting in this round claims its match too.
      for (const p of prev) {
        const t = p[kind];
        if (t != null && games.some((e) => e.t1 === t || e.t2 === t)) claimed.add(p.m);
      }
      const open = prev.filter((p) => !claimed.has(p.m));
      const slots = games.flatMap((e) => ['t1', 't2'].filter((k) => typeof e[k] !== 'number' && !e[`${k}_from`]).map((k) => [e, k]));
      if (!slots.length || slots.length !== open.length) continue;
      slots.forEach(([e, k], i) => (e[`${k}_from`] = { [kind]: open[i].m }));
    }
  }
  return out;
}

/**
 * Before a playoff week is played, Sleeper can still hold placeholder pairings
 * from the regular-season schedule. Re-pair those weeks from the brackets.
 * Teams with no bracket game that week (byes) get no match-up.
 */
function pairPlayoffWeeks(season) {
  const brackets = [season.winners, season.losers].map((b) => ({ b, R: Math.max(0, ...b.map((e) => e.r || 0)) }));
  for (let w = season.playoffStart; w < season.weeks.length; w++) {
    if (w <= season.completedThrough) continue;
    const ids = new Map();
    brackets.forEach(({ b, R }, bi) => {
      for (const e of b) {
        if (typeof e.t1 !== 'number' || typeof e.t2 !== 'number') continue;
        if (!weeksForRound(season, e.r, R).includes(w)) continue;
        const id = (bi + 1) * 100 + e.m;
        ids.set(e.t1, id);
        ids.set(e.t2, id);
      }
    });
    if (!ids.size) continue;
    season.weeks[w] = (season.weeks[w] || []).map((e) => ({ ...e, m: ids.get(e.r) ?? null }));
  }
}

function samePair(e, a, b) {
  return (e.t1 === a && e.t2 === b) || (e.t1 === b && e.t2 === a);
}

function buildGames(season) {
  const games = [];
  const R = season.R;
  for (let w = 1; w < season.weeks.length; w++) {
    for (const [x, y] of pairUp(season.weeks[w])) {
      const ta = season.rosters.get(x.r);
      const tb = season.rosters.get(y.r);
      if (!ta || !tb) continue;
      let type = 'regular';
      let round = null;
      if (w >= season.playoffStart) {
        const inRound = (e) => samePair(e, x.r, y.r) && weeksForRound(season, e.r, R).includes(w);
        const hit = season.winners.find(inRound) ?? season.winners.find((e) => samePair(e, x.r, y.r));
        if (hit && season.mainIds.has(hit.m)) {
          type = 'playoff';
          round = hit.r;
        } else {
          type = 'consolation';
        }
      }
      const final = w <= season.completedThrough && (x.p > 0 || y.p > 0);
      games.push({ year: season.year, week: w, a: x.r, b: y.r, oa: ta.owner, ob: tb.owner, pa: x.p, pb: y.p, type, round, final });
    }
  }
  return games;
}

function roundPoints(season, rid, weeks) {
  let total = 0;
  for (const w of weeks) total += (season.weeks[w] || []).find((e) => e.r === rid)?.p ?? 0;
  return total;
}

/**
 * Who finished last. In a toilet bowl (losers advance) the team that loses the
 * losers-bracket final on points is last; Sleeper records that team as the
 * match's "w" (the toilet-bowl "winner"), which we cross-check with points.
 * Without a losers bracket (everyone made the playoffs) it is the loser of the
 * lowest placement game; with no brackets at all, the worst regular-season record.
 */
function lastPlace(season) {
  const none = { lastPlaceRid: null, lastPlaceHow: null, toiletBowl: season.losers.length > 0 };
  if (!season.regularDone) return none;
  const L = season.losers;
  if (L.length) {
    const final = L.find((e) => e.p === 1);
    if (!final || typeof final.t1 !== 'number' || typeof final.t2 !== 'number') return none;
    const R = Math.max(...L.map((e) => e.r || 0));
    const weeks = weeksForRound(season, final.r, R);
    if (weeks.some((w) => w > season.completedThrough)) return none; // not decided yet
    const a = roundPoints(season, final.t1, weeks);
    const b = roundPoints(season, final.t2, weeks);
    const rid = a === b || (!a && !b) ? final.w : a < b ? final.t1 : final.t2;
    return { ...none, lastPlaceRid: rid ?? null, lastPlaceHow: 'Lost the toilet bowl' };
  }
  if (season.status !== 'complete') return none;
  if (season.winners.length && season.playoffRids.size >= season.rosters.size) {
    const worst = [...season.winners].filter((e) => e.p && e.l != null).sort((x, y) => y.p - x.p)[0];
    if (worst) return { ...none, lastPlaceRid: worst.l, lastPlaceHow: `Lost the ${worst.p}th-place game` };
  }
  return { ...none, lastPlaceRid: null, lastPlaceHow: 'record' }; // resolved from standings by the caller
}

function buildModel(leagueId, raw, state) {
  const owners = new Map();
  const seasons = raw.map(({ lg, users, rosters, winners: rawW, losers: rawL, weeks }) => {
    const winners = linkBracket(rawW);
    const losers = linkBracket(rawL);
    const s = lg.settings || {};
    const year = Number(lg.season);
    const userMap = new Map(users.map((u) => [u.id, u]));
    const season = {
      id: lg.league_id,
      year,
      name: lg.name,
      avatar: avatarUrl(lg.avatar),
      status: lg.status,
      playoffStart: s.playoff_week_start || 15,
      playoffTeams: s.playoff_teams || 6,
      roundType: s.playoff_round_type || 0,
      divisions: s.divisions || 0,
      median: s.league_average_match === 1,
      leagueType: s.type ?? 0, // 0 redraft, 1 keeper, 2 dynasty
      slots: (lg.roster_positions || []).filter((x) => !['BN', 'IR', 'TAXI'].includes(x)),
      divisionName: (n) => lg.metadata?.[`division_${n}`] || `Division ${n}`,
      weeks,
      winners,
      losers,
      R: winners.reduce((m, e) => Math.max(m, e.r || 0), 0),
      mainIds: mainBracketIds(winners),
      rosters: new Map(),
      completedThrough: completedThrough(lg, state),
    };
    for (const r of rosters) {
      const u = r.owner ? userMap.get(r.owner) : null;
      const owner = r.owner || `orphan-${lg.league_id}-${r.rid}`;
      season.rosters.set(r.rid, {
        rid: r.rid,
        owner,
        name: (u?.team || u?.name || `Team ${r.rid}`).trim(),
        avatar: u?.teamAvatar || avatarUrl(u?.avatar),
        division: r.division,
      });
      const o = owners.get(owner) || { id: owner, name: u?.name || 'Orphan team', avatar: '', years: [] };
      if (u) {
        o.name = u.name;
        o.avatar = avatarUrl(u.avatar) || o.avatar;
      }
      o.years.push(year);
      o.lastTeam = season.rosters.get(r.rid).name;
      owners.set(owner, o);
    }
    const champ = winners.find((e) => e.p === 1);
    const third = winners.find((e) => e.p === 3);
    season.championRid = champ?.w ?? null;
    season.runnerUpRid = champ?.w != null ? champ.l : null;
    season.thirdRid = third?.w ?? null;
    // Sleeper fills the bracket provisionally during the regular season, so only
    // count playoff appearances once the regular season is actually over.
    season.regularDone = season.completedThrough >= season.playoffStart - 1;
    season.playoffRids = season.regularDone
      ? new Set(winners.flatMap((e) => [e.t1, e.t2]).filter((x) => typeof x === 'number'))
      : new Set();
    if (season.regularDone) pairPlayoffWeeks(season);
    season.games = buildGames(season);
    season.started = season.games.some((g) => g.final);
    Object.assign(season, lastPlace(season));
    return season;
  });

  // Pages default to the newest season with games played, so a freshly renewed
  // (pre-draft) league doesn't blank out standings and odds during the offseason.
  const newest = seasons[seasons.length - 1];
  const current =
    newest?.started || newest?.status === 'in_season' ? newest : [...seasons].reverse().find((s) => s.started) ?? newest;
  let liveWeek = null;
  if (
    current &&
    String(state.season) === String(current.year) &&
    state.season_type === 'regular' &&
    current.status !== 'complete' &&
    current.status !== 'pre_draft'
  ) {
    // state.week flips to the upcoming week on Tuesday, so this shows next week's
    // matchups as a preview, then live scores through the weekend.
    const w = state.week;
    if (w >= 1 && w <= MAX_WEEK && pairUp(current.weeks[w]).length) liveWeek = w;
  }

  return {
    leagueId,
    state,
    seasons,
    current,
    owners,
    games: seasons.flatMap((s) => s.games),
    liveWeek,
    cache: {},
    season: (year) => seasons.find((s) => s.year === Number(year)),
  };
}
