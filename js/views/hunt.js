// "In the Hunt" board for the playoffs page during the regular season:
// who holds a playoff spot, who's chasing it, and who's done.
import { html, fmt, avatar } from '../ui.js';
import { seasonStandings } from '../stats.js';
import { pairUp } from '../league.js';
import { clinchMap, oddsPct } from '../clinch.js';

const gbText = (d) => (d <= 0 ? 'Tied' : `${Number.isInteger(d) ? d : d.toFixed(1)} GB`);

export function huntSection(model, season, sim) {
  const cm = clinchMap(model, season);
  const st = seasonStandings(season);
  const P = Math.min(season.playoffTeams, st.length);
  const odds = new Map(sim.teams.map((t) => [t.rid, t]));
  const name = (rid) => season.rosters.get(rid)?.name ?? '?';
  const av = (rid, size = '') => {
    const t = season.rosters.get(rid);
    return avatar(t?.avatar || model.owners.get(t?.owner)?.avatar, t?.name, size);
  };

  // Next week's opponents, and the game with the most playoff odds riding on it.
  const opp = new Map();
  let gotw = null;
  if (sim.nextWeek) {
    for (const [a, b] of pairUp(season.weeks[sim.nextWeek])) {
      opp.set(a.r, b.r);
      opp.set(b.r, a.r);
      const swing = (r) => {
        const t = odds.get(r);
        return t?.ifW != null && t?.ifL != null ? t.ifW - t.ifL : 0;
      };
      const s = swing(a.r) + swing(b.r);
      if (s > 0.05 && (!gotw || s > gotw.s)) gotw = { a: a.r, b: b.r, s };
    }
  }

  const cut = st[P - 1];
  const holding = st.slice(0, P);
  const rest = st.slice(P);
  const chasing = rest.filter((r) => !cm.get(r.rid)?.eliminated);
  const done = rest.filter((r) => cm.get(r.rid)?.eliminated);
  const clinched = holding.filter((r) => cm.get(r.rid)?.playoffs).length;

  const bar = (p) => html`<div class="hunt-bar" role="img" aria-label="${oddsPct(p)} playoff odds"><span style="width:${Math.round(p * 100)}%"></span></div>`;
  const next = (rid) => (opp.has(rid) ? html`<div class="hunt-next">Wk ${sim.nextWeek}: vs ${name(opp.get(rid))}</div>` : '');

  const inCard = (r) => {
    const s = cm.get(r.rid);
    const p = odds.get(r.rid)?.playoffs ?? 0;
    const tags = [
      s?.playoffs ? html`<span class="badge clinch">✓ Clinched</span>` : '',
      sim.byes > 0 && r.seed <= sim.byes ? html`<span class="badge gold">Bye</span>` : '',
      season.divisions > 1 && r.divRank === 1 ? html`<span class="badge playoff">${season.divisionName(r.div)} leader</span>` : '',
    ];
    return html`<a class="hunt-card in ${s?.playoffs ? 'locked' : ''}" href="#/manager/${encodeURIComponent(season.rosters.get(r.rid)?.owner)}">
      <div class="hunt-seed">${r.seed}</div>
      ${av(r.rid, 'lg')}
      <div class="hunt-body">
        <div class="hunt-name">${name(r.rid)}</div>
        <div class="hunt-meta">${fmt.rec(r.recW, r.recL, r.recT)} · ${fmt.pts1(r.pf)} PF</div>
        <div class="hunt-tags">${tags}</div>
        ${s?.playoffs ? '' : html`<div class="hunt-odds">${bar(p)}<strong>${oddsPct(p)}</strong></div>`}
        ${next(r.rid)}
      </div>
    </a>`;
  };

  const chaseCard = (r) => {
    const p = odds.get(r.rid)?.playoffs ?? 0;
    return html`<a class="hunt-card chase" href="#/manager/${encodeURIComponent(season.rosters.get(r.rid)?.owner)}">
      ${av(r.rid, 'lg')}
      <div class="hunt-body">
        <div class="hunt-name">${name(r.rid)}</div>
        <div class="hunt-meta">${fmt.rec(r.recW, r.recL, r.recT)} · <strong>${gbText(cut.wins - r.wins)}</strong></div>
        <div class="hunt-odds">${bar(p)}<strong>${oddsPct(p)}</strong></div>
        ${next(r.rid)}
      </div>
    </a>`;
  };

  const left = sim.remaining;
  return html`<section class="section hunt" style="margin-top:0">
    <div class="hunt-hero">
      <div>
        <div class="hunt-kicker">${season.year} · Week ${season.completedThrough} final</div>
        <h2>🎯 In the Hunt</h2>
      </div>
      <div class="hunt-stats">
        <div><b>${P}</b><span>spots</span></div>
        <div><b>${clinched}</b><span>clinched</span></div>
        <div><b>${chasing.length}</b><span>chasing</span></div>
        <div><b>${done.length}</b><span>out</span></div>
        <div><b>${left}</b><span>week${left === 1 ? '' : 's'} left</span></div>
      </div>
    </div>

    ${gotw
      ? html`<div class="hunt-gotw"><span class="hunt-gotw-icon">🔥</span><div><b>Game of the week · Wk ${sim.nextWeek}</b>
          <div class="hunt-stakes">${[gotw.a, gotw.b].map((r) => {
            const t = odds.get(r);
            return html`<div>${av(r, 'sm')}<span class="hunt-stake-name">${name(r)}</span><span><span class="good">${oddsPct(t.ifW)}</span> with a win · <span class="bad">${oddsPct(t.ifL)}</span> with a loss</span></div>`;
          })}</div></div></div>`
      : ''}

    <h3 class="hunt-lane-title"><span class="dot in"></span>In position</h3>
    <div class="hunt-grid">${holding.map(inCard)}</div>

    <div class="hunt-cut"><span>Playoff line · #${P} seed at ${fmt.rec(cut.recW, cut.recL, cut.recT)}</span></div>

    ${chasing.length
      ? html`<h3 class="hunt-lane-title"><span class="dot chase"></span>In the hunt</h3>
        <div class="hunt-grid">${chasing.map(chaseCard)}</div>`
      : ''}

    ${done.length
      ? html`<h3 class="hunt-lane-title"><span class="dot out"></span>Eliminated</h3>
        <div class="hunt-out">${done.map((r) => html`<span class="hunt-chip">${av(r.rid, 'sm')}${name(r.rid)} <span class="muted">${fmt.rec(r.recW, r.recL, r.recT)}</span></span>`)}</div>`
      : ''}
  </section>`;
}
