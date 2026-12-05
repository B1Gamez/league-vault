// The weekly newsletter page: #/newsletter/:year/:week
import { html, raw, avatar, seasonSelect, empty } from '../ui.js';
import { memo, regularSeasonDone } from '../stats.js';
import { simulateSeason } from '../sim.js';
import { finalWeeks } from '../weekly.js';
import { loadPlayers } from '../extras.js';
import { newsletter, newsletterText } from '../newsletter.js';

/** The current season's simulation, shared with the Playoffs page. */
export function currentSim(model, season) {
  if (season !== model.current || !season.started || regularSeasonDone(season)) return null;
  return memo(model, `sim:${season.year}:${season.completedThrough}`, () => simulateSeason(season, 10000));
}

export async function newsletterView(ctx, [yearParam, weekParam]) {
  const { model } = ctx;
  const season = yearParam ? model.season(yearParam) : [...model.seasons].reverse().find((s) => finalWeeks(s).length);
  if (!season) return empty('No completed weeks yet.');
  const weeks = finalWeeks(season);
  if (!weeks.length) return empty(`No completed weeks in ${season.year} yet.`);
  const week = weekParam && weeks.includes(Number(weekParam)) ? Number(weekParam) : weeks.at(-1);
  const players = await loadPlayers(model).catch(() => null);
  const sim = week === season.completedThrough ? currentSim(model, season) : null;
  const nl = memo(model, `newsletter:${season.year}:${week}:${season.completedThrough}:${!!players}`, () => newsletter(model, season, week, players, sim));
  if (!nl) return empty(`No final games in Week ${week}.`);
  const name = (r) => season.rosters.get(r)?.name ?? '?';
  const av = (r, size = 'sm') => {
    const t = season.rosters.get(r);
    return avatar(t?.avatar || model.owners.get(t?.owner)?.avatar, t?.name, size);
  };
  const g = nl.nextGotw;

  return {
    title: `Newsletter · ${season.year} Week ${week}`,
    html: html`
      <div class="page-head">
        <div><h1>Newsletter</h1><div class="sub">A weekly write-up of every game, plus what's next</div></div>
        <div class="controls">
          ${seasonSelect(model, season.year, '#/newsletter/{v}')}
          <select class="select" data-nav="#/newsletter/${season.year}/{v}" aria-label="Week">${[...weeks].reverse().map((w) => html`<option value="${w}" ${w === week ? raw('selected') : ''}>Week ${w}</option>`)}</select>
          <button class="btn" type="button" id="copy-nl">Copy text</button>
        </div>
      </div>

      <article class="nl card">
        <header class="nl-mast">
          <div class="nl-brand">📰 ${season.name} Weekly</div>
          <div class="nl-date">${season.year} season · Week ${week}</div>
        </header>
        <h2 class="nl-headline">${nl.headline}</h2>
        <div class="nl-lede">${nl.lede.map((p) => html`<p>${p}</p>`)}</div>

        <h3 class="nl-sec">Game by game</h3>
        ${nl.stories.map(
          (s) => html`<section class="nl-story">
            ${s.kicker ? html`<div class="nl-kicker">${s.kicker}</div>` : ''}
            <h4>${s.headline}</h4>
            <div class="nl-score">
              <span class="nl-side win">${av(s.w)}<span>${name(s.w)}</span></span>
              <strong>${s.score}</strong>
              <span class="nl-side">${av(s.l)}<span>${name(s.l)}</span></span>
            </div>
            ${s.paras.map((p) => html`<p>${p}</p>`)}
            <a class="nl-more" href="#/matchup/${season.year}/${week}/${s.w}">Lineups →</a>
          </section>`
        )}

        ${nl.hits.length
          ? html`<h3 class="nl-sec">Quick hits</h3>
            <ul class="nl-hits">${nl.hits.map((h) => html`<li><span aria-hidden="true">${h.icon}</span><span><b>${h.label}:</b> ${h.text}</span></li>`)}</ul>`
          : ''}

        ${nl.picture.length ? html`<h3 class="nl-sec">${week < season.playoffStart ? 'Playoff picture' : 'Playoff bracket'}</h3><p>${nl.picture.join(' ')}</p>` : ''}

        ${nl.previews.length
          ? html`<h3 class="nl-sec">Week ${nl.nextWeek} preview</h3>
            ${g
              ? html`<div class="nl-gotw">
                  <div class="nl-kicker">🔥 Game of the week</div>
                  <div class="nl-score"><span class="nl-side">${av(g.a)}<span>${name(g.a)}</span></span><strong>vs</strong><span class="nl-side">${av(g.b)}<span>${name(g.b)}</span></span></div>
                  <p>${g.why.join(' ')}</p>
                </div>`
              : ''}
            <ul class="nl-previews">${nl.previews.map((p) => html`<li class="${p.gotw ? 'is-gotw' : ''}">${p.kicker ? html`<span class="nl-kicker">${p.kicker}</span> ` : ''}${p.text}</li>`)}</ul>`
          : ''}

        <p class="nl-signoff">${nl.signoff}</p>
      </article>`,
    mount(el) {
      el.querySelector('#copy-nl')?.addEventListener('click', async (e) => {
        const text = newsletterText(nl, season.name, location.href);
        try {
          await navigator.clipboard.writeText(text);
          e.target.textContent = 'Copied ✓';
        } catch {
          e.target.textContent = 'Copy failed';
        }
        setTimeout(() => (e.target.textContent = 'Copy text'), 2000);
      });
    },
  };
}
