import { html, fmt, avatar, teamCell, ownerCell, empty } from '../ui.js';
import { memo, careerStats, seasonStandings, regularSeasonDone, lastPlaceOf } from '../stats.js';

function seasonCard(model, s) {
  const st = s.started ? seasonStandings(s) : [];
  const champ = s.championRid;
  const pfLeader = [...st].sort((a, b) => b.pf - a.pf)[0];
  const regDone = regularSeasonDone(s);
  const lp = lastPlaceOf(s);
  const champTeam = champ != null ? s.rosters.get(champ) : null;
  const champOwner = champTeam ? model.owners.get(champTeam.owner) : null;
  const status = champ != null ? '' : s.status === 'pre_draft' || s.status === 'drafting' ? 'Not started' : 'In progress';

  return html`<article class="card season-card">
    <div class="season-card-head">
      <div><div class="season-year">${s.year}</div><div class="muted" style="font-size:.85rem">${s.name} · ${s.rosters.size} teams</div></div>
      ${status ? html`<span class="badge ${status === 'In progress' ? 'live' : ''}">${status}</span>` : ''}
    </div>
    ${champTeam
      ? html`<div class="champ-row">${avatar(champTeam.avatar || champOwner?.avatar, champTeam.name, 'lg')}<div style="min-width:0"><div class="tile-label">🏆 Champion</div><a class="who-name" href="#/manager/${encodeURIComponent(champTeam.owner)}" style="display:block;font-size:1.05rem;color:var(--text)">${champTeam.name}</a><div class="muted" style="font-size:.85rem">${champOwner?.name}</div></div></div>`
      : ''}
    <dl class="kv">
      ${s.runnerUpRid != null ? html`<dt>Runner-up</dt><dd>${teamCell(model, s, s.runnerUpRid, { size: 'sm' })}</dd>` : ''}
      ${s.thirdRid != null ? html`<dt>3rd place</dt><dd>${teamCell(model, s, s.thirdRid, { size: 'sm' })}</dd>` : ''}
      ${st.length && st.weeksPlayed ? html`<dt>${regDone ? 'Reg. season #1' : 'Current #1'}</dt><dd>${teamCell(model, s, st[0].rid, { size: 'sm' })}</dd>` : ''}
      ${pfLeader && st.weeksPlayed ? html`<dt>Most points</dt><dd>${teamCell(model, s, pfLeader.rid, { size: 'sm' })} <span class="muted">${fmt.pts1(pfLeader.pf)}</span></dd>` : ''}
      ${lp ? html`<dt>Last place 🚽</dt><dd>${teamCell(model, s, lp.rid, { size: 'sm' })}</dd>` : ''}
    </dl>
    <div class="controls"><a class="btn secondary" href="#/standings/${s.year}">Standings</a><a class="btn secondary" href="#/playoffs/${s.year}">Bracket</a></div>
  </article>`;
}

export function historyView(ctx) {
  const { model } = ctx;
  const career = memo(model, 'career', () => careerStats(model));
  const champs = career.filter((r) => r.titles).sort((a, b) => b.titles - a.titles || a.titleYears[0] - b.titleYears[0]);
  const titleless = career.filter((r) => !r.titles && r.seasons >= 3).sort((a, b) => b.seasons - a.seasons);

  return {
    title: 'History',
    html: html`
      <div class="page-head"><div><h1>League History</h1><div class="sub">Champions and season-by-season results.</div></div></div>
      <section>
        <h2 style="margin-bottom:10px">Trophy case</h2>
        ${champs.length
          ? html`<div class="trophy-case">${champs.map(
              (r) => html`<div class="trophy-item">${ownerCell(model, r.owner, { sub: r.titleYears.join(', ') })}<span class="trophies" title="${r.titles} titles">${'🏆'.repeat(r.titles)}</span></div>`
            )}</div>`
          : empty('No champions crowned yet.')}
        ${titleless.length
          ? html`<p class="note">Still chasing a first title: ${titleless.map((r, i) => html`${i ? ', ' : ''}<a href="#/manager/${encodeURIComponent(r.owner)}">${model.owners.get(r.owner)?.name}</a> (${r.seasons} seasons)`)}</p>`
          : ''}
      </section>
      <section class="section">
        <h2 style="margin-bottom:10px">Seasons</h2>
        <div class="grid grid-2">${[...model.seasons].reverse().map((s) => seasonCard(model, s))}</div>
      </section>`,
  };
}


