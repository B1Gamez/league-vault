// Thin Sleeper API client with a two-level cache (memory + localStorage).
// Data from completed seasons never changes, so it is stored permanently;
// current-season data expires after a short TTL.
const BASE = 'https://api.sleeper.app/v1';
const PREFIX = 'lv2:';
const mem = new Map();

// Drop caches written by older versions of the app.
try {
  for (const k of Object.keys(localStorage)) if (/^lv\d+:/.test(k) && !k.startsWith(PREFIX)) localStorage.removeItem(k);
} catch {
  /* storage unavailable */
}

function lsGet(key) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function lsKeys() {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
  } catch {
    return [];
  }
}

function lsSet(key, entry) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    // Storage full: drop expiring entries and try once more.
    try {
      for (const k of lsKeys()) {
        const e = JSON.parse(localStorage.getItem(k));
        if (!e?.p) localStorage.removeItem(k);
      }
      localStorage.setItem(PREFIX + key, JSON.stringify(entry));
    } catch {
      /* caching is best-effort */
    }
  }
}

/**
 * GET a Sleeper endpoint.
 * @param {string} path e.g. "/league/123/users"
 * @param {{ttl?: number, permanent?: boolean | ((v:any)=>boolean), staleAfter?: number, transform?: (v:any)=>any}} opts
 * staleAfter: refetch even a permanent entry once it is this old (falls back to it if offline).
 */
export async function sleeper(path, { ttl = 5 * 60_000, permanent = false, staleAfter = 0, transform = (v) => v } = {}) {
  const hit = mem.get(path) ?? lsGet(path);
  const age = hit ? Date.now() - hit.t : Infinity;
  if (hit && ((hit.p && !(staleAfter && age > staleAfter)) || age < ttl)) {
    mem.set(path, hit);
    return hit.v;
  }
  let res;
  try {
    res = await fetch(BASE + path);
  } catch (err) {
    if (hit) return hit.v; // offline: fall back to stale data
    throw new Error('Could not reach the Sleeper API. Check your connection.');
  }
  if (!res.ok) {
    if (hit) return hit.v;
    throw new Error(`Sleeper API returned ${res.status} for ${path}`);
  }
  const v = transform(await res.json());
  const p = typeof permanent === 'function' ? !!permanent(v) : !!permanent;
  const entry = { v, t: Date.now(), p };
  mem.set(path, entry);
  lsSet(path, entry);
  return v;
}

/** Forget everything that can still change (current season, NFL state). */
export function clearVolatileCache() {
  for (const [k, e] of mem) if (!e.p) mem.delete(k);
  for (const k of lsKeys()) {
    try {
      const e = JSON.parse(localStorage.getItem(k));
      if (!e?.p) localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  }
}

/** Forget everything, including completed seasons. */
export function clearAllCache() {
  mem.clear();
  for (const k of lsKeys()) {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
  }
}
