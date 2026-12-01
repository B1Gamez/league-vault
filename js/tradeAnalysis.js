// Trade grades and waiver-pickup value, measured in points each player actually
// scored in the receiving manager's starting lineup after the move.
// Redraft leagues: counted through the end of that season. Keeper/dynasty: through today.

/** Starter points `pid` scored for `owner`, from (season, fromWeek) onward. */
export function startedPointsFor(model, owner, pid, season, fromWeek) {
  const seasons = season.leagueType === 0 ? [season] : model.seasons.filter((s) => s.year >= season.year);
  let pts = 0;
  let starts = 0;
  for (const s of seasons) {
    const start = s === season ? Math.max(1, fromWeek) : 1;
    for (let w = start; w < s.weeks.length && w <= s.completedThrough; w++) {
      for (const e of s.weeks[w] || []) {
        if (e.m == null || s.rosters.get(e.r)?.owner !== owner) continue;
        if (!e.st?.includes(pid)) continue;
        const i = e.pl.indexOf(pid);
        pts += i >= 0 ? e.pp[i] ?? 0 : 0;
        starts++;
      }
    }
  }
  return { pts, starts };
}

function resolvePick(drafts, pick) {
  const d = drafts.find((x) => x.year === pick.season);
  if (!d) return null;
  const slot = Object.entries(d.slots).find(([, rid]) => rid === pick.orig)?.[0];
  return d.picks.find((p) => p.round === pick.round && String(p.slot) === String(slot)) ?? null;
}

function grade(rel) {
  if (rel >= 1.3) return 'A';
  if (rel >= 1.1) return 'B';
  if (rel >= 0.9) return 'C';
  if (rel >= 0.7) return 'D';
  return 'F';
}

export function analyzeTrades(model, txSeasons, drafts) {
  const trades = txSeasons.flatMap((t) => t.trades.map((tr) => ({ ...tr, season: t.season })));
  return trades.map((tr) => {
    const s = tr.season;
    const sides = tr.rosters.map((rid) => {
      const owner = s.rosters.get(rid)?.owner;
      const items = [];
      for (const [pid, to] of Object.entries(tr.adds)) {
        if (to !== rid) continue;
        const v = startedPointsFor(model, owner, pid, s, tr.leg);
        items.push({ kind: 'player', pid, ...v });
      }
      for (const p of tr.picks.filter((x) => x.to === rid)) {
        const made = resolvePick(drafts, p);
        const draftSeason = model.season(p.season);
        const v = made && draftSeason ? startedPointsFor(model, owner, made.pid, draftSeason, 1) : { pts: 0, starts: 0 };
        items.push({ kind: 'pick', pick: p, made, ...v });
      }
      const faab = tr.faab.filter((f) => f.to === rid).reduce((a, f) => a + f.amount, 0);
      if (faab) items.push({ kind: 'faab', amount: faab, pts: 0, starts: 0 });
      return { rid, owner, items, pts: items.reduce((a, x) => a + x.pts, 0) };
    });
    const total = sides.reduce((a, x) => a + x.pts, 0);
    const n = sides.length || 1;
    // Give a trade at least 3 completed weeks (or a finished season) before grading it.
    const weeksSince = s.status === 'complete' ? 99 : s.completedThrough - tr.leg + 1;
    const tooEarly = total < 30 || weeksSince < 3;
    for (const side of sides) {
      side.share = total ? side.pts / total : 1 / n;
      side.grade = tooEarly ? '—' : grade(side.share * n);
    }
    const ranked = [...sides].sort((a, b) => b.pts - a.pts);
    const winner = !tooEarly && ranked.length > 1 && ranked[0].pts > ranked[1].pts ? ranked[0] : null;
    return { ...tr, sides, total, tooEarly, winner, margin: ranked.length > 1 ? ranked[0].pts - ranked[1].pts : 0 };
  });
}

/** Waiver / free-agent pickups with what they produced for the team that added them. */
export function analyzePickups(model, txSeasons) {
  const out = [];
  for (const { season, moves } of txSeasons) {
    for (const m of moves) {
      const owner = season.rosters.get(m.rid)?.owner;
      if (!owner) continue;
      out.push({ ...m, season, owner, ...startedPointsFor(model, owner, m.pid, season, m.leg) });
    }
  }
  return out;
}
