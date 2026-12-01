// Draft grading. A pick's value compares where the player was drafted among
// his position with where he finished (in league scoring) among drafted players
// at that position. Drafted RB8 who finished RB2 = +6.

/** Points each player scored in the season's completed regular-season weeks (any roster). */
export function seasonPlayerPoints(season) {
  const pts = new Map();
  const last = Math.min(season.completedThrough, season.playoffStart - 1);
  for (let w = 1; w <= last && w < season.weeks.length; w++) {
    const seen = new Set();
    for (const e of season.weeks[w] || []) {
      e.pl?.forEach((pid, i) => {
        if (seen.has(pid)) return;
        seen.add(pid);
        pts.set(pid, (pts.get(pid) ?? 0) + (e.pp[i] ?? 0));
      });
    }
  }
  return pts;
}

const LETTERS = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F'];

export function analyzeDraft(draft) {
  const s = draft.season;
  const pts = seasonPlayerPoints(s);
  const picks = draft.picks.map((p) => ({ ...p, owner: s.rosters.get(p.rid)?.owner, pts: pts.get(p.pid) ?? 0, pos: p.pos || '?' }));
  const byPos = new Map();
  for (const p of picks) {
    if (!byPos.has(p.pos)) byPos.set(p.pos, []);
    byPos.get(p.pos).push(p);
  }
  for (const list of byPos.values()) {
    [...list].sort((a, b) => a.no - b.no).forEach((p, i) => (p.drafted = i + 1));
    [...list].sort((a, b) => b.pts - a.pts || a.no - b.no).forEach((p, i) => (p.finished = i + 1));
    for (const p of list) p.value = p.drafted - p.finished;
  }
  const n = picks.length;
  const graded = picks.filter((p) => !p.keeper);
  const hits = [...graded].sort((a, b) => b.value - a.value || b.pts - a.pts).slice(0, 6);
  const busts = [...graded].filter((p) => p.no <= n / 2).sort((a, b) => a.value - b.value || a.pts - b.pts).slice(0, 6);

  const teams = new Map();
  for (const p of picks) {
    const t = teams.get(p.rid) || { rid: p.rid, owner: p.owner, picks: [], pts: 0, value: 0 };
    t.picks.push(p);
    t.pts += p.pts;
    if (!p.keeper) t.value += p.value;
    teams.set(p.rid, t);
  }
  const list = [...teams.values()];
  // Grade on drafted points (what the draft produced), ranked within the league.
  const sorted = [...list].sort((a, b) => b.pts - a.pts);
  sorted.forEach((t, i) => {
    t.rank = i + 1;
    t.grade = LETTERS[Math.min(LETTERS.length - 1, Math.round((i / Math.max(1, sorted.length - 1)) * (LETTERS.length - 2)))];
    t.best = [...t.picks].sort((a, b) => b.value - a.value || b.pts - a.pts)[0];
  });
  const rounds = Math.max(0, ...picks.map((p) => p.round));
  return { draft, picks, hits, busts, teams: sorted, rounds, inProgress: s.completedThrough < s.playoffStart - 1 };
}
