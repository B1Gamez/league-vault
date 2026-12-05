import { html, raw, fmt, table, teamCell, seasonSelect, empty, heat } from '../ui.js';
import { memo } from '../stats.js';
import { loadPlayers, playerName, playerPos } from '../extras.js';
import { weekAwards, powerRankings, finalWeeks, seasonEfficiency } from '../weekly.js';
import { weekAlerts } from '../alerts.js';
import { pairUp } from '../league.js';
import { weekRecap } from '../recap.js';
import { drawRecapCard, shareCanvas } from '../shareCard.js';

export function alertList(alerts, { limit = 99 } = {}) {
  if (!alerts.length) return html`<p class="muted" style="margin:0">No records fell this week.</p>`;
  return html`<ul class="alerts">${alerts.slice(0, limit).map(
    (a) => html`<li class="alert ${a.level}"><span class="alert-icon" aria-hidden="true">${a.icon}</span><span>${a.text}</span></li>`
  )}</ul>`;
}

function award(icon, title, body, value, sub) {
  return html`<div class="award card"><div class="award-head"><span class="award-icon" aria-hidden="true">${icon}</span><h3>${title}</h3></div>
    <div class="award-body"><div class="award-who">${body}</div><div class="award-val">${value}${sub ? html`<small>${sub}</small>` : ''}</div></div></div>`;
}

const pName = (players, id) => {
  const pos = playerPos(players, id)[0];
  return `${playerName(players, id)}${pos ? ` (${pos})` : ''}`;
};

export async function weeklyView(ctx, [yearParam, weekParam]) {
  const { model } = ctx;
  const season = yearParam ? model.season(yearParam) : [...model.seasons].reverse().find((s) => finalWeeks(s).length);
  if (!season) return empty('No completed weeks yet.');
  const weeks = finalWeeks(season);
  if (!weeks.length) return empty(`No completed weeks in ${season.year} yet.`);
  const week = weekParam && weeks.includes(Number(weekParam)) ? Number(weekParam) : weeks.at(-1);

  let players = null;
  let playersError = '';
  try {
    players = await loadPlayers(model);
  } catch (e) {
    playersError = 'Player data could not be loaded, so lineup awards are hidden.';
  }

  const aw = weekAwards(season, week, players);
  const recap = memo(model, `recap:${season.year}:${week}:${season.completedThrough}:${!!players}`, () => weekRecap(model, season, week, players));
  const alerts = memo(model, `alerts:${season.year}:${week}`, () => weekAlerts(model, season.year, week));
  const isReg = week < season.playoffStart;
  const power = isReg ? powerRankings(season, week) : [];
  const prev = isReg && week > 1 ? new Map(powerRankings(season, week - 1).map((r) => [r.rid, r.rank])) : new Map();
  const team = (rid) => teamCell(model, season, rid, { size: 'sm' });
  const teamName = (rid) => season.rosters.get(rid)?.name ?? '?';

  const awards = aw
    ? [
        award('👑', 'Top score', team(aw.top.rid), fmt.pts(aw.top.pts), `beat ${aw.beats(aw.top.pts)} of ${season.rosters.size - 1} teams`),
        award('💩', 'Lowest score', team(aw.low.rid), fmt.pts(aw.low.pts), `beat ${aw.beats(aw.low.pts)} team${aw.beats(aw.low.pts) === 1 ? '' : 's'}`),
        aw.unlucky && award('😭', 'Unluckiest loss', team(aw.unlucky.rid), fmt.pts(aw.unlucky.pts), `would have beaten ${aw.beats(aw.unlucky.pts)} teams`),
        aw.lucky && award('🍀', 'Luckiest win', team(aw.lucky.rid), fmt.pts(aw.lucky.pts), `beat ${teamName(aw.lucky.oppRid)} (${fmt.pts(aw.lucky.opp)})`),
        award('💥', 'Biggest blowout', html`${teamName(aw.blowout.pa > aw.blowout.pb ? aw.blowout.a : aw.blowout.b)} <span class="muted">over</span> ${teamName(aw.blowout.pa > aw.blowout.pb ? aw.blowout.b : aw.blowout.a)}`, `+${fmt.pts(Math.abs(aw.blowout.pa - aw.blowout.pb))}`, `${fmt.pts(Math.max(aw.blowout.pa, aw.blowout.pb))}–${fmt.pts(Math.min(aw.blowout.pa, aw.blowout.pb))}`),
        award('😬', 'Nail-biter', html`${teamName(aw.close.pa > aw.close.pb ? aw.close.a : aw.close.b)} <span class="muted">over</span> ${teamName(aw.close.pa > aw.close.pb ? aw.close.b : aw.close.a)}`, `+${fmt.pts(Math.abs(aw.close.pa - aw.close.pb))}`, `${fmt.pts(Math.max(aw.close.pa, aw.close.pb))}–${fmt.pts(Math.min(aw.close.pa, aw.close.pb))}`),
        aw.mvp && award('⭐', 'Player of the week', html`${pName(players, aw.mvp.id)}<div class="muted" style="font-size:.8rem">started by ${teamName(aw.mvp.rid)}</div>`, fmt.pts(aw.mvp.pts), 'points'),
        aw.bench && aw.bench.left > 0 && award('🪑', 'Bench blunder', team(aw.bench.rid), `−${fmt.pts(aw.bench.left)}`, `left on the bench (${Math.round(aw.bench.eff * 100)}% efficient)`),
        aw.benchStar && aw.benchStar.pts > 0 && award('🙈', 'Best player on a bench', html`${pName(players, aw.benchStar.id)}<div class="muted" style="font-size:.8rem">benched by ${teamName(aw.benchStar.rid)}</div>`, fmt.pts(aw.benchStar.pts), 'points on the bench'),
        aw.perfect.length > 0 && award('🎯', 'Perfect lineup', html`${aw.perfect.map((l, i) => html`${i ? ', ' : ''}${teamName(l.rid)}`)}`, '100%', 'started the best possible lineup'),
      ].filter(Boolean)
    : [];

  const powerCols = [
    { label: '#', value: (r) => r.rank, cls: 'num' },
    {
      label: '', sort: false, cls: 'num',
      render: (r) => {
        const p = prev.get(r.rid);
        if (!p || p === r.rank) return html`<span class="muted">–</span>`;
        return p > r.rank ? html`<span class="good">▲${p - r.rank}</span>` : html`<span class="bad">▼${r.rank - p}</span>`;
      },
    },
    { label: 'Team', value: (r) => teamName(r.rid), render: (r) => teamCell(model, season, r.rid), cls: 'team-col' },
    { label: 'Record', value: (r) => r.w + r.t / 2, render: (r) => fmt.rec(r.w, r.l, r.t), cls: 'num' },
    { label: 'Power', value: (r) => r.score.toFixed(2), render: (r) => r.score.toFixed(1), cls: 'num', style: (r) => heat(r.score / 100), title: '50% season all-play, 30% last-3-weeks all-play, 20% win %' },
    { label: 'All-play', value: (r) => r.ap, render: (r) => fmt.wpct(r.ap), cls: 'num' },
    { label: 'Last 3', value: (r) => r.ap3, render: (r) => fmt.wpct(r.ap3), cls: 'num', title: 'All-play win % over the last three weeks' },
    { label: `Wk ${week}`, value: (r) => r.lastPts, render: (r) => html`${fmt.pts(r.lastPts)} <span class="${r.lastRes === 'W' ? 'good' : r.lastRes === 'L' ? 'bad' : 'muted'}">${r.lastRes || ''}</span>`, cls: 'num' },
  ];

  const lineupCols = [
    { label: 'Team', value: (l) => teamName(l.rid), render: (l) => teamCell(model, season, l.rid, { size: 'sm' }), cls: 'team-col' },
    { label: 'Scored', value: (l) => l.actual, render: (l) => fmt.pts(l.actual), cls: 'num' },
    { label: 'Best possible', value: (l) => l.optimal, render: (l) => fmt.pts(l.optimal), cls: 'num' },
    { label: 'Left on bench', value: (l) => l.left, render: (l) => (l.left > 0.005 ? html`<span class="bad">−${fmt.pts(l.left)}</span>` : html`<span class="good">Perfect</span>`), cls: 'num' },
    { label: 'Efficiency', value: (l) => l.eff, render: (l) => `${(l.eff * 100).toFixed(1)}%`, cls: 'num', style: (l) => heat(Math.max(0, (l.eff - 0.7) / 0.3), 'good') },
    {
      label: 'Top bench player', sort: false,
      render: (l) => {
        const b = [...l.bench].sort((x, y) => y.pts - x.pts)[0];
        return b ? html`${playerName(players, b.id)} <span class="muted">${fmt.pts(b.pts)}</span>` : '';
      },
    },
  ];
  const eff = players ? memo(model, `eff:${season.year}:${season.completedThrough}`, () => seasonEfficiency(season, players)) : [];
  const effCols = [
    { label: 'Team', value: (a) => teamName(a.rid), render: (a) => teamCell(model, season, a.rid, { size: 'sm' }), cls: 'team-col' },
    { label: 'Efficiency', value: (a) => a.eff, render: (a) => `${(a.eff * 100).toFixed(1)}%`, cls: 'num', style: (a) => heat(Math.max(0, (a.eff - 0.7) / 0.3), 'good') },
    { label: 'Pts left on bench', value: (a) => a.left, render: (a) => fmt.pts1(a.left), cls: 'num' },
    { label: 'Per week', value: (a) => a.left / a.weeks, render: (a) => fmt.pts(a.left / a.weeks), cls: 'num' },
    { label: 'Perfect weeks', value: (a) => a.perfect, cls: 'num' },
    { label: 'Worst week', value: (a) => a.worst?.left ?? 0, render: (a) => (a.worst ? `Wk ${a.worst.week}: −${fmt.pts(a.worst.left)}` : '—'), cls: 'num' },
  ];

  return {
    title: `${season.year} Week ${week}`,
    html: html`
      <div class="page-head">
        <div><h1>${season.year} · Week ${week}</h1><div class="sub">${isReg ? 'Regular season' : 'Playoffs'} · awards, power rankings and lineup grades</div></div>
        <div class="controls">
          ${seasonSelect(model, season.year, '#/weekly/{v}')}
          <select class="select" data-nav="#/weekly/${season.year}/{v}" aria-label="Week">${[...weeks].reverse().map((w) => html`<option value="${w}" ${w === week ? raw('selected') : ''}>Week ${w}</option>`)}</select>
        </div>
      </div>

      ${recap
        ? html`<section class="card recap">
            <div class="section-head" style="margin-bottom:6px"><h3 style="margin:0">📝 Weekly recap</h3>
              <div class="controls"><a class="btn secondary" href="#/newsletter/${season.year}/${week}">📰 Full newsletter</a><button class="btn secondary" type="button" id="copy-recap">Copy text</button><button class="btn" type="button" id="share-recap">Share image</button></div></div>
            ${recap.paragraphs.map((p) => html`<p>${p}</p>`)}
          </section>`
        : ''}

      <section class="card section"><h3>📰 Record book</h3>${alertList(alerts)}</section>

      <section class="section"><h2 style="margin-bottom:10px">Matchups</h2><div class="grid grid-3">${pairUp(season.weeks[week]).map(
        ([x, y]) => html`<a class="card mini-game" href="#/matchup/${season.year}/${week}/${x.r}">
          <div class="mini-row ${x.p > y.p ? 'lead' : ''}"><span>${teamName(x.r)}</span><strong>${fmt.pts(x.p)}</strong></div>
          <div class="mini-row ${y.p > x.p ? 'lead' : ''}"><span>${teamName(y.r)}</span><strong>${fmt.pts(y.p)}</strong></div></a>`
      )}</div></section>

      <section class="section"><h2 style="margin-bottom:10px">Weekly awards</h2>
        ${playersError ? html`<p class="note">${playersError}</p>` : ''}
        <div class="grid grid-3">${awards}</div>
      </section>

      ${power.length
        ? html`<section class="section"><div class="section-head"><h2>Power rankings</h2><span class="note">After Week ${week} · arrows show movement from last week</span></div>
            ${table(powerCols, power)}
            <p class="note">Power score = 50% season all-play win % + 30% all-play win % over the last 3 weeks + 20% actual win %. It rewards scoring consistently well, not schedule luck.</p></section>`
        : ''}

      ${aw?.lineups.length
        ? html`<section class="section"><h2 style="margin-bottom:10px">Lineup grades — Week ${week}</h2>${table(lineupCols, [...aw.lineups].sort((a, b) => b.eff - a.eff))}
            <p class="note">“Best possible” is the highest score the team could have started from its own roster that week, respecting lineup slots (${season.slots.join(', ')}).</p></section>
          <section class="section"><h2 style="margin-bottom:10px">${season.year} season lineup efficiency</h2>${table(effCols, [...eff].sort((a, b) => b.eff - a.eff))}</section>`
        : ''}`,
    mount(el) {
      el.querySelector('#copy-recap')?.addEventListener('click', async (e) => {
        const text = [recap.title, ...recap.paragraphs, location.href].join('\n\n');
        try {
          await navigator.clipboard.writeText(text);
          e.target.textContent = 'Copied!';
        } catch {
          e.target.textContent = 'Copy failed';
        }
        setTimeout(() => (e.target.textContent = 'Copy text'), 2000);
      });
      el.querySelector('#share-recap')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const cv = drawRecapCard({ leagueName: season.name, season, week, aw, alerts, power, players, url: `${location.origin}${location.pathname}` });
          const how = await shareCanvas(cv, `${season.name.replace(/[^a-z0-9]+/gi, '-')}-${season.year}-week-${week}.png`, recap?.title || 'Weekly recap');
          btn.textContent = how === 'downloaded' ? 'Saved!' : how === 'shared' ? 'Shared!' : 'Share image';
        } catch {
          btn.textContent = 'Couldn’t create image';
        }
        btn.disabled = false;
        setTimeout(() => (btn.textContent = 'Share image'), 2500);
      });
    },
  };
}
