import { html, raw, fmt, teamCell, empty } from '../ui.js';
import { memo, seasonStandings, lastPlaceOf } from '../stats.js';
import { simulateSeason } from '../sim.js';
import { clinchMap, oddsPct } from '../clinch.js';
import { loadConfig, loadConstitution, markdown } from '../content.js';

const STATUS = { completed: ['good', 'Completed'], pending: ['live', 'Pending'], 'in progress': ['playoff', 'In progress'] };

export async function leagueView(ctx) {
  const { model } = ctx;
  const [config, constitution] = await Promise.all([loadConfig(), loadConstitution()]);
  const shame = new Map((config.hallOfShame || []).map((x) => [Number(x.season), x]));
  const cur = model.current;

  // Last-place watch for the current season
  let watch = '';
  if (cur.started && lastPlaceOf(cur) == null && !cur.regularDone) {
    const sim = memo(model, `sim:${cur.year}:${cur.completedThrough}`, () => simulateSeason(cur, 10000));
    const bottom = [...sim.teams].sort((a, b) => b.last - a.last).filter((t) => t.last > 0).slice(0, 4);
    watch = html`<section class="card"><h3>🚽 Last-place watch · ${cur.year}</h3>
      <ol class="rank-list">${bottom.map(
        (t) => html`<li><span class="rk"></span><div class="rl-main">${teamCell(model, cur, t.rid, { size: 'sm' })}</div><div class="rl-val">${oddsPct(t.last, { no: !!clinchMap(model, cur).get(t.rid)?.playoffs })}<small>${fmt.rec(t.row.recW, t.row.recL, t.row.recT)}</small></div></li>`
      )}</ol><p class="note">${sim.toilet
        ? `Chance of losing the toilet bowl and finishing last, from 10,000 simulations of the rest of the season. The ${sim.N - sim.P} non-playoff teams play the toilet bowl, and the lower score advances.`
        : 'Chance of finishing last in the regular season, from the playoff-odds simulation.'}</p></section>`;
  }

  const seasons = [...model.seasons].reverse().filter((s) => s.started && lastPlaceOf(s));
  const shameRows = seasons.map((s) => {
    const lp = lastPlaceOf(s);
    const last = seasonStandings(s).find((r) => r.rid === lp.rid);
    const entry = shame.get(s.year);
    const [cls, label] = STATUS[(entry?.status || '').toLowerCase()] || ['', entry?.status || ''];
    return html`<article class="card shame">
      <div class="season-card-head"><div class="season-year">${s.year}</div>${label ? html`<span class="badge ${cls}">${label}</span>` : ''}</div>
      <div style="margin:8px 0">${teamCell(model, s, last.rid)}</div>
      <div class="muted" style="font-size:.85rem">${lp.how} · ${fmt.rec(last.recW, last.recL, last.recT)} regular season · ${fmt.pts1(last.pf)} PF</div>
      ${entry?.punishment ? html`<p style="margin:10px 0 0">${entry.punishment}</p>` : ''}
      ${entry?.proof ? html`<p style="margin:6px 0 0"><a href="${entry.proof}" target="_blank" rel="noopener">See the proof →</a></p>` : ''}
    </article>`;
  });

  return {
    title: 'League',
    html: html`
      <div class="page-head"><div><h1>League Office</h1><div class="sub">Constitution, punishments and the Hall of Shame.</div></div></div>
      <div class="grid grid-2">
        <section class="card"><h3>⚖️ This season's punishment</h3>
          <p style="margin:0;font-size:1.05rem">${config.punishment?.current || 'No punishment set yet.'}</p>
          ${config.punishment?.decidedBy ? html`<p class="note">Decided by: ${config.punishment.decidedBy}</p>` : ''}
        </section>
        ${watch}
      </div>

      <section class="section"><h2 style="margin-bottom:10px">Hall of Shame</h2>
        ${shameRows.length ? html`<div class="grid grid-3">${shameRows}</div>` : empty('No last-place finishers yet.')}
      </section>

      <section class="section"><h2 style="margin-bottom:10px">Constitution</h2>
        ${constitution ? html`<article class="card prose">${raw(markdown(constitution))}</article>` : empty('No constitution yet — add content/constitution.md.')}
      </section>
      <p class="note">Commissioner: edit <code>content/league.json</code> (punishments, Hall of Shame entries, default league) and <code>content/constitution.md</code> in the repository, and the site picks up the changes on the next deploy.</p>`,
  };
}
