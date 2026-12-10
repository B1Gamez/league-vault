// Local stand-in for D1 so the polls page can be tried without deploying.
// Turned on in the browser with: localStorage.setItem('lv:pollsMock', '1')
// Data lives in localStorage; commissioner passcode "admin", PINs from secret "dev".
const KEY = 'lv:pollsMockDb';

export class MemoryStore {
  constructor() {
    try { this.d = JSON.parse(localStorage.getItem(KEY)) || null; } catch { this.d = null; }
    this.d ??= { polls: [], votes: [], fails: [] };
  }
  save() { localStorage.setItem(KEY, JSON.stringify(this.d)); }
  async listPolls() { return [...this.d.polls].sort((a, b) => b.created_at - a.created_at); }
  async listVotes() { return this.d.votes.map(({ poll_id, owner, choice }) => ({ poll_id, owner, choice })); }
  async getPoll(id) { return this.d.polls.find((p) => p.id === id) ?? null; }
  async insertPoll(p) { this.d.polls.push({ ...p, closed: 0 }); this.save(); }
  async setClosed(id, closed) { const p = this.d.polls.find((x) => x.id === id); if (p) p.closed = closed; this.save(); }
  async deletePoll(id) { this.d.polls = this.d.polls.filter((p) => p.id !== id); this.d.votes = this.d.votes.filter((v) => v.poll_id !== id); this.save(); }
  async upsertVote(poll_id, owner, choice, at) {
    const v = this.d.votes.find((x) => x.poll_id === poll_id && x.owner === owner);
    if (v) Object.assign(v, { choice, at }); else this.d.votes.push({ poll_id, owner, choice, at });
    this.save();
  }
  async countFails(owner, since) { return this.d.fails.filter((f) => f.owner === owner && f.at > since).length; }
  async addFail(owner, at) { this.d.fails.push({ owner, at }); this.save(); }
  async clearFails(owner) { this.d.fails = this.d.fails.filter((f) => f.owner !== owner); this.save(); }
}

export const devEnv = () => ({ STORE: new MemoryStore(), ADMIN_KEY: 'admin', PIN_SECRET: 'dev' });
