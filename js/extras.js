// Data that only some pages need, loaded on demand: NFL player names,
// trades/transactions and drafts.
import { sleeper } from './api.js';

const HOUR = 3_600_000;
const MAX_LEG = 18;

/**
 * All NFL players reduced to { id: [name, positions[], team] }.
 * The raw endpoint is ~5 MB, so the reduced copy is kept for 3 days.
 */
export function loadPlayers(model) {
  return (model.cache.playersPromise ??= sleeper('/players/nfl', {
    permanent: true,
    staleAfter: 72 * HOUR,
    transform: (all) => {
      const out = {};
      for (const [id, p] of Object.entries(all || {})) {
        const name = p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || id;
        const pos = p.fantasy_positions?.length ? p.fantasy_positions : p.position ? [p.position] : [];
        out[id] = [name, pos, p.team || ''];
      }
      return out;
    },
  }).catch((err) => {
    model.cache.playersPromise = null;
    throw err;
  }));
}

export const playerName = (players, id) => players?.[id]?.[0] ?? (/^[A-Z]{2,3}$/.test(id) ? `${id} D/ST` : `Player ${id}`);
export const playerPos = (players, id) => players?.[id]?.[1] ?? (/^[A-Z]{2,3}$/.test(id) ? ['DEF'] : []);
export const playerTeam = (players, id) => players?.[id]?.[2] ?? '';

const stripTx = (list) => {
  const trades = [];
  const moves = []; // completed waiver / free-agent adds
  for (const t of list || []) {
    if (t.status !== 'complete') continue;
    if (t.type === 'trade') {
      trades.push({
        id: t.transaction_id,
        leg: t.leg,
        ts: t.status_updated || t.created,
        rosters: t.roster_ids || [],
        adds: t.adds || {},
        drops: t.drops || {},
        picks: (t.draft_picks || []).map((d) => ({ season: Number(d.season), round: d.round, orig: d.roster_id, from: d.previous_owner_id, to: d.owner_id })),
        faab: (t.waiver_budget || []).map((b) => ({ from: b.sender, to: b.receiver, amount: b.amount })),
      });
    } else if (t.adds) {
      for (const [pid, rid] of Object.entries(t.adds)) {
        moves.push({ rid, pid, type: t.type, leg: t.leg, bid: t.type === 'waiver' ? t.settings?.waiver_bid ?? 0 : 0 });
      }
    }
  }
  return { trades, moves };
};

/** Trades and add/drop activity for every season. */
export function loadTransactions(model) {
  return (model.cache.txPromise ??= Promise.all(
    model.seasons.map(async (s) => {
      const opt = { ttl: 5 * 60_000, permanent: s.status === 'complete', transform: stripTx };
      const legs = await Promise.all(
        Array.from({ length: MAX_LEG + 1 }, (_, leg) => sleeper(`/league/${s.id}/transactions/${leg}`, opt))
      );
      const seen = new Set();
      const trades = [];
      for (const l of legs) for (const t of l.trades) if (!seen.has(t.id) && seen.add(t.id)) trades.push({ ...t, year: s.year });
      trades.sort((a, b) => a.ts - b.ts);
      return { season: s, trades, moves: legs.flatMap((l) => l.moves) };
    })
  ).catch((err) => {
    model.cache.txPromise = null;
    throw err;
  }));
}

/** Every completed draft attached to any season of the league. */
export function loadDrafts(model) {
  return (model.cache.draftsPromise ??= Promise.all(
    model.seasons.map(async (s) => {
      const done = s.status === 'complete';
      const list = await sleeper(`/league/${s.id}/drafts`, { ttl: 30 * 60_000, permanent: done });
      const drafts = await Promise.all(
        (list || [])
          .filter((d) => d.status === 'complete')
          .map(async (d) => {
            const info = await sleeper(`/draft/${d.draft_id}`, {
              permanent: true,
              transform: (x) => ({ id: x.draft_id, type: x.type, season: Number(x.season), rounds: x.settings?.rounds, slots: x.slot_to_roster_id || {}, start: x.start_time }),
            });
            const picks = await sleeper(`/draft/${d.draft_id}/picks`, {
              permanent: true,
              transform: (ps) =>
                (ps || []).map((p) => ({
                  round: p.round,
                  no: p.pick_no,
                  slot: p.draft_slot,
                  rid: p.roster_id,
                  pid: p.player_id,
                  keeper: !!p.is_keeper,
                  name: [p.metadata?.first_name, p.metadata?.last_name].filter(Boolean).join(' '),
                  pos: p.metadata?.position || '',
                  team: p.metadata?.team || '',
                })),
            });
            return { ...info, year: info.season, picks, season: s };
          })
      );
      return drafts;
    })
  )
    .then((x) => x.flat())
    .catch((err) => {
      model.cache.draftsPromise = null;
      throw err;
    }));
}
