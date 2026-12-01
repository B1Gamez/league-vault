// Playoff bracket builders + renderer.
import { html, fmt, teamCell } from './ui.js';
import { weeksForRound, mainBracketIds } from './league.js';
import { seasonStandings, roundName } from './stats.js';
import { bracketSize, seedOrder } from './sim.js';

const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;

function seedMap(season) {
  return new Map(seasonStandings(season).map((r) => [r.rid, r.seed]));
}

export function roundScore(season, rid, weeks) {
  let total = 0;
  let any = false;
  for (const w of weeks) {
    const e = (season.weeks[w] || []).find((x) => x.r === rid);
    if (e && e.p) {
      total += e.p;
      any = true;
    }
  }
  return any ? total : null;
}

/**
 * In a toilet bowl Sleeper records the LOWER scorer as each match's "w" (the
 * team that advances toward last place). Detect that from decided matches.
 */
export function isToiletBracket(season, entries, R) {
  let lowW = 0;
  let highW = 0;
  for (const e of entries) {
    if (e.w == null || e.l == null) continue;
    const weeks = weeksForRound(season, e.r, R);
    if (weeks.some((w) => w > season.completedThrough)) continue;
    const pw = roundScore(season, e.w, weeks) ?? 0;
    const pl = roundScore(season, e.l, weeks) ?? 0;
    if (pw < pl) lowW++;
    else if (pw > pl) highW++;
  }
  return lowW > 0 ? lowW >= highW : highW === 0; // undecided: assume toilet bowl
}

/** Rounds for a bracket Sleeper has already created (winners or losers). */
export function actualBracket(season, which = 'winners') {
  const entries = season[which] || [];
  const ids = mainBracketIds(entries);
  const main = entries.filter((e) => ids.has(e.m));
  if (!main.length) return { rounds: [], placements: [] };
  const R = Math.max(...main.map((e) => e.r));
  const toilet = which === 'losers' && isToiletBracket(season, entries, R);
  const seeds = seedMap(season);
  const toSlot = (e, t, from, weeks, isFinal) => {
    if (typeof t === 'number') {
      // Green = scored more. In a toilet bowl that's the team Sleeper calls "l".
      const advanced = e.w === t;
      const win = toilet ? e.l === t : advanced;
      const lose = toilet ? advanced : e.l === t;
      return { rid: t, seed: seeds.get(t), score: roundScore(season, t, weeks), win, lose, flag: toilet && isFinal && advanced ? '🚽' : !toilet && isFinal && e.p === 1 && advanced && which === 'winners' ? '🏆' : '' };
    }
    if (from && (from.w != null || from.l != null)) {
      const w = from.w != null;
      const label = toilet ? (w ? 'Loser' : 'Winner') : w ? 'Winner' : 'Loser';
      return { placeholder: `${label} of Match ${from.w ?? from.l}` };
    }
    return { placeholder: 'TBD' };
  };
  const card = (e) => {
    const weeks = weeksForRound(season, e.r, R);
    const isFinal = ids.has(e.m) && e.r === R;
    return { label: `Match ${e.m}`, weeks, slots: [toSlot(e, e.t1, e.t1_from, weeks, isFinal), toSlot(e, e.t2, e.t2_from, weeks, isFinal)] };
  };
  const rounds = [];
  for (let r = 1; r <= R; r++) {
    const ms = main.filter((e) => e.r === r).sort((a, b) => a.m - b.m);
    if (!ms.length) continue;
    const weeks = weeksForRound(season, r, R);
    const name = which === 'winners' ? roundName(r, R) : toilet ? (r === R ? 'Toilet Bowl Final' : `Toilet Bowl Round ${r}`) : r === R ? 'Final' : `Round ${r}`;
    rounds.push({ name, weeks, matches: ms.map(card) });
  }
  const placements = entries
    .filter((e) => !ids.has(e.m))
    .sort((a, b) => (a.p ?? 99) - (b.p ?? 99) || a.r - b.r || a.m - b.m)
    .map((e) => ({ ...card(e), label: toilet ? `Consolation · Match ${e.m}` : e.p ? `${ordinal(e.p)} place game` : `Placement round ${e.r} · Match ${e.m}` }));
  return { rounds, placements, toilet };
}

/** "If the season ended today" bracket from a seed list (array of rids, best first). */
export function projectedBracket(season, seededRids) {
  const P = seededRids.length;
  const S = bracketSize(P);
  const total = Math.log2(S);
  let slots = seedOrder(S).map((seed) => (seed <= P ? { rid: seededRids[seed - 1], seed } : null));
  const rounds = [];
  let r = 1;
  while (slots.length > 1) {
    const name = roundName(r, total);
    const weeks = weeksForRound(season, r, total);
    const matches = [];
    const next = [];
    for (let i = 0; i < slots.length; i += 2) {
      const a = slots[i];
      const b = slots[i + 1];
      if (!a || !b) {
        next.push(a || b);
        continue;
      }
      const label = `${name.replace(/s$/, '')}${slots.length > 2 ? ` ${matches.length + 1}` : ''}`;
      matches.push({ label, slots: [a, b] });
      next.push({ placeholder: a.seed && b.seed ? `Winner of #${a.seed} vs #${b.seed}` : `Winner of ${label}` });
    }
    rounds.push({ name, weeks, matches });
    slots = next;
    r++;
  }
  return { rounds, placements: [] };
}

function slotRow(model, season, s) {
  if (s.placeholder) {
    return html`<div class="bslot tbd"><span class="seed"></span><span>${s.placeholder}</span><span></span></div>`;
  }
  return html`<div class="bslot ${s.win ? 'win' : ''} ${s.lose ? 'lose' : ''}"><span class="seed">${s.seed ?? ''}</span>${teamCell(model, season, s.rid, { sub: false, size: 'sm' })}<span class="score">${s.flag ? html`<span class="bflag">${s.flag}</span>` : ''}${s.score != null ? fmt.pts(s.score) : ''}</span></div>`;
}

const matchCard = (model, season, m) =>
  html`<div class="bmatch">${m.label ? html`<div class="bmatch-label">${m.label}</div>` : ''}${m.slots.map((s) => slotRow(model, season, s))}</div>`;

const weeksText = (weeks) => (weeks?.length ? `Wk ${weeks.join('–')}` : '');

export function renderBracket(model, season, { rounds, placements, toilet }) {
  return html`<div class="bracket-scroll"><div class="bracket ${toilet ? 'toilet' : ''}">${rounds.map(
    (rd, i) => html`<div class="round ${i === rounds.length - 1 ? 'champ' : ''}">
        <div class="round-title">${rd.name} <span class="muted">· ${weeksText(rd.weeks)}</span></div>
        <div class="round-matches">${rd.matches.map((m) => matchCard(model, season, m))}</div>
      </div>`
  )}</div></div>
  ${placements.length
    ? html`<div class="grid grid-3" style="margin-top:14px">${placements.map((m) => matchCard(model, season, m))}</div>`
    : ''}`;
}
