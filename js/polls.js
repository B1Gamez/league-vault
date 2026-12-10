// Client for the polls API (worker/worker.js). The API's address comes from
// "pollsApi" in content/league.json. Setting localStorage 'lv:pollsMock' runs
// the worker in-page against a local store instead, for trying it out.
import { loadConfig } from './content.js';

const VOTER = 'lv:voter';
const ADMIN = 'lv:pollAdmin';

let base = null;
async function apiBase() {
  if (localStorage.getItem('lv:pollsMock')) return 'mock';
  if (base == null) base = String((await loadConfig()).pollsApi || '').replace(/\/+$/, '');
  return base;
}

export async function pollsEnabled() {
  return !!(await apiBase());
}

async function call(method, path, data, admin = false) {
  const b = await apiBase();
  if (!b) throw new Error('Polls are not set up yet.');
  const headers = { 'Content-Type': 'application/json' };
  if (admin) headers['X-Admin-Key'] = adminKey() || '';
  const init = { method, headers, cache: 'no-store', ...(data !== undefined ? { body: JSON.stringify(data) } : {}) };
  let res;
  if (b === 'mock') {
    const [{ handle }, { devEnv }] = await Promise.all([import('../worker/worker.js'), import('../worker/dev-store.js')]);
    res = await handle(new Request(`https://mock.local${path}`, init), devEnv());
  } else {
    try {
      res = await fetch(b + path, init);
    } catch {
      throw new Error('Could not reach the polls server.');
    }
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(out.error || `Polls server error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return out;
}

export const listPolls = () => call('GET', '/polls');
export const checkVoter = (owner, pin) => call('POST', '/me', { owner, pin });
export const castVote = (id, choice) => {
  const v = voter();
  return call('POST', `/polls/${encodeURIComponent(id)}/vote`, { owner: v?.owner, pin: v?.pin, choice });
};
export const checkAdmin = () => call('GET', '/admin', undefined, true);
export const createPoll = (p) => call('POST', '/polls', p, true);
export const closePoll = (id, reopen = false) => call('POST', `/polls/${encodeURIComponent(id)}/${reopen ? 'reopen' : 'close'}`, {}, true);
export const deletePoll = (id) => call('DELETE', `/polls/${encodeURIComponent(id)}`, undefined, true);
export const teamPins = (owners) => call('POST', '/pins', { owners }, true);

export function voter() {
  try { return JSON.parse(localStorage.getItem(VOTER)) || null; } catch { return null; }
}
export function setVoter(v) {
  if (v) localStorage.setItem(VOTER, JSON.stringify(v)); else localStorage.removeItem(VOTER);
}
export const adminKey = () => localStorage.getItem(ADMIN) || '';
export function setAdminKey(k) {
  if (k) localStorage.setItem(ADMIN, k); else localStorage.removeItem(ADMIN);
}
