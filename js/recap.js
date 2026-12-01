// Written weekly recap, assembled from the week's scores, awards, records,
// standings changes and next week's slate. Template choice is deterministic
// (seeded by the teams and week) so the same week always reads the same way.
import { pairUp } from './league.js';
import { seasonStandings } from './stats.js';
import { weekAwards } from './weekly.js';
import { weekAlerts, matchupTags } from './alerts.js';
import { clinchStatus } from './clinch.js';
import { pregameWinProb } from './sim.js';
import { playerName } from './extras.js';

const f2 = (n) => n.toFixed(2);
const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
const hash = (...xs) => xs.join('|').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
const rec = (r) => (r.recT ? `${r.recW}-${r.recL}-${r.recT}` : `${r.recW}-${r.recL}`);

function topStarter(season, week, rid, players) {
  if (!players) return null;
  const e = (season.weeks[week] || []).find((x) => x.r === rid);
  if (!e) return null;
  let best = null;
  for (const pid of e.st || []) {
    if (!pid) continue;
    const i = e.pl.indexOf(pid);
    const pts = i >= 0 ? e.pp[i] ?? 0 : 0;
    if (!best || pts > best.pts) best = { pid, pts };
  }
  return best && best.pts > 0 ? { name: playerName(players, best.pid), pts: best.pts } : null;
}

export function weekRecap(model, season, week, players) {
  const name = (rid) => season.rosters.get(rid)?.name ?? 'Unknown';
  const games = season.games.filter((g) => g.week === week && g.final && g.type !== 'consolation');
  if (!games.length) return null;
  const aw = weekAwards(season, week, players);
  const isReg = week < season.playoffStart;
  const standings = isReg ? seasonStandings(season, week) : [];
  const recOf = (rid) => {
    const r = standings.find((x) => x.rid === rid);
    return r ? rec(r) : '';
  };
  const paras = [];

  // 1. Headline + top performer + biggest record
  const top = aw.top;
  const beat = aw.beats(top.pts);
  const others = season.rosters.size - 1;
  let p1 = pick(
    [
      `Week ${week} belonged to ${name(top.rid)}, whose ${f2(top.pts)} was the best score in the league${beat === others ? ' and would have beaten every team' : ''}.`,
      `${name(top.rid)} owned Week ${week}, putting up a league-high ${f2(top.pts)}.`,
      `Nobody scored more in Week ${week} than ${name(top.rid)}, who dropped ${f2(top.pts)}.`,
    ],
    hash(top.rid, week)
  );
  if (aw.mvp) {
    const owner = aw.mvp.rid === top.rid ? 'They were powered by' : `The week's top player was`;
    p1 += ` ${owner} ${playerName(players, aw.mvp.id)}, who scored ${f2(aw.mvp.pts)}${aw.mvp.rid === top.rid ? '' : ` for ${name(aw.mvp.rid)}`}.`;
  }
  const alerts = weekAlerts(model, season.year, week);
  const record = alerts.find((a) => a.level === 'record');
  if (record) p1 += ` 🚨 ${record.text}`;
  paras.push(p1);

  // 2. Game by game, biggest margin first
  const lines = [...games]
    .sort((a, b) => Math.abs(b.pa - b.pb) - Math.abs(a.pa - a.pb))
    .map((g) => {
      const aWon = g.pa >= g.pb;
      const [w, l, ws, ls] = aWon ? [g.a, g.b, g.pa, g.pb] : [g.b, g.a, g.pb, g.pa];
      const m = ws - ls;
      const seed = hash(w, l, week);
      const score = `${f2(ws)}–${f2(ls)}`;
      let s;
      if (m === 0) s = `${name(w)} and ${name(l)} tied at ${f2(ws)}.`;
      else if (m >= 40) s = pick([`${name(w)} flattened ${name(l)} ${score}.`, `${name(w)} ran away from ${name(l)}, winning by ${f2(m)}.`, `${name(w)} buried ${name(l)} ${score}.`], seed);
      else if (m < 5) s = pick([`${name(w)} survived ${name(l)} by just ${f2(m)} (${score}).`, `${name(w)} edged ${name(l)} in a nail-biter, ${score}.`, `${name(w)} escaped ${name(l)} ${score}.`], seed);
      else s = pick([`${name(w)} beat ${name(l)} ${score}.`, `${name(w)} took care of ${name(l)}, ${score}.`, `${name(w)} handled ${name(l)} ${score}.`], seed);
      const star = topStarter(season, week, w, players);
      if (star && m !== 0) s = s.replace(/\.$/, `, behind ${star.name}'s ${f2(star.pts)}.`);
      if (isReg && recOf(w)) s += ` ${name(w)} moves to ${recOf(w)}; ${name(l)} falls to ${recOf(l)}.`;
      if (g.type === 'playoff') s += ' 🏆 Playoffs.';
      return s;
    });
  paras.push(lines.join(' '));

  // 3. Hard luck and lineup blunders
  const luck = [];
  if (aw.unlucky) luck.push(`Hard luck for ${name(aw.unlucky.rid)}: ${f2(aw.unlucky.pts)} would have beaten ${aw.beats(aw.unlucky.pts)} teams, and it still lost.`);
  if (aw.lucky && aw.beats(aw.lucky.pts) <= 3) luck.push(`${name(aw.lucky.rid)} got away with one, winning with just ${f2(aw.lucky.pts)}.`);
  if (aw.bench && aw.bench.left >= 15) {
    const b = [...aw.bench.bench].sort((x, y) => y.pts - x.pts)[0];
    luck.push(`${name(aw.bench.rid)} left ${f2(aw.bench.left)} points on the bench${b && players ? `, including ${playerName(players, b.id)}'s ${f2(b.pts)}` : ''}.`);
  }
  if (aw.perfect.length) luck.push(`Perfect lineup${aw.perfect.length > 1 ? 's' : ''} from ${aw.perfect.map((l) => name(l.rid)).join(' and ')}.`);
  if (luck.length) paras.push(luck.join(' '));

  // 4. Playoff picture (regular season)
  if (isReg && standings.length) {
    const pic = [];
    const lead = standings[0];
    pic.push(`${name(lead.rid)} sits atop the standings at ${rec(lead)}.`);
    const now = clinchStatus({ ...season, completedThrough: week, regularDone: week >= season.playoffStart - 1 });
    const before = week > 1 ? clinchStatus({ ...season, completedThrough: week - 1, regularDone: false }) : new Map();
    const clinched = [...now].filter(([rid, s]) => s.playoffs && !before.get(rid)?.playoffs).map(([rid]) => name(rid));
    const elim = [...now].filter(([rid, s]) => s.eliminated && !before.get(rid)?.eliminated).map(([rid]) => name(rid));
    if (clinched.length) pic.push(`✓ ${clinched.join(', ')} clinched a playoff spot.`);
    if (elim.length) pic.push(`✗ ${elim.join(', ')} ${elim.length > 1 ? 'were' : 'was'} eliminated from playoff contention.`);
    const P = season.playoffTeams;
    const cut = standings[P - 1];
    const out = standings[P];
    if (cut && out && week < season.playoffStart - 1) {
      pic.push(`The last playoff spot belongs to ${name(cut.rid)} (${rec(cut)}), with ${name(out.rid)} (${rec(out)}) right behind.`);
    }
    paras.push(pic.join(' '));
  }

  // 5. Next week
  const next = week + 1;
  const nextPairs = pairUp(season.weeks[next]);
  if (nextPairs.length && next > season.completedThrough) {
    const scored = nextPairs.map(([x, y]) => {
      const tags = matchupTags(model, season, x.r, y.r, next);
      const wp = pregameWinProb(season, x.r, y.r, next);
      const weight = tags.length * 2 + (1 - Math.abs(wp.pA - 0.5) * 2);
      return { x, y, tags, wp, weight };
    });
    const headline = scored.sort((a, b) => b.weight - a.weight)[0];
    const fav = headline.wp.pA >= 0.5 ? headline.x.r : headline.y.r;
    const favP = Math.round(Math.max(headline.wp.pA, 1 - headline.wp.pA) * 100);
    paras.push(
      `Next up: ${name(headline.x.r)} vs ${name(headline.y.r)} headlines Week ${next}${headline.tags.length ? ` (${headline.tags.slice(0, 2).map((t) => t.label).join(', ')})` : ''}. ${name(fav)} enters as a ${favP}% favorite.`
    );
  }

  return { title: `${season.year} Week ${week} Recap`, paragraphs: paras };
}
