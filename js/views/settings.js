import { html, avatar, esc } from '../ui.js';
import { findLeaguesForUser, loadNflState } from '../league.js';
import { clearAllCache } from '../api.js';

export function settingsView(ctx) {
  const current = ctx.leagueId;
  const shareUrl = current ? `${location.origin}${location.pathname}?league=${encodeURIComponent(current)}` : '';
  return {
    title: 'Settings',
    html: html`
      <div class="page-head"><div><h1>${current ? 'League settings' : 'Welcome to League Vault'}</h1>
        <div class="sub">${current ? 'Switch leagues or share this app with your league.' : 'Connect your Sleeper league to see all-time records, head-to-head history and playoff odds.'}</div></div></div>
      <div class="grid grid-2">
        <section class="card">
          <h3>Find your league</h3>
          <form id="user-form">
            <label class="lbl" for="username">Sleeper username</label>
            <div class="form-row">
              <input class="input" id="username" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="e.g. your_sleeper_name" required>
              <select class="select" id="season" aria-label="Season"></select>
              <button class="btn" type="submit">Search</button>
            </div>
          </form>
          <div id="user-results" class="league-pick" aria-live="polite"></div>
        </section>
        <section class="card">
          <h3>Or enter a league ID</h3>
          <form id="id-form">
            <label class="lbl" for="league-id">League ID</label>
            <div class="form-row">
              <input class="input" id="league-id" name="league" inputmode="numeric" placeholder="e.g. 1048276153128783872" value="${current || ''}" required>
              <button class="btn" type="submit">Load</button>
            </div>
            <p class="note">In the Sleeper app or website, open your league → Settings (gear) → scroll to the bottom; the ID is also the long number in the league's web URL. Any season's league works: older seasons are found automatically, and the app follows the league to the next season when it renews.</p>
          </form>
        </section>
        ${current
          ? html`<section class="card">
              <h3>Share with your league</h3>
              <p class="note" style="margin-top:0">Anyone who opens this link goes straight to your league:</p>
              <div class="form-row"><input class="input" id="share-url" readonly value="${shareUrl}"><button class="btn secondary" type="button" id="copy-btn">Copy</button></div>
              <p class="note">On a phone, open it and use “Add to Home Screen” to install it like an app.</p>
            </section>
            <section class="card">
              <h3>Data</h3>
              <p class="note" style="margin-top:0">Completed seasons are cached on this device so the app loads fast. Clear the cache if something looks out of date.</p>
              <button class="btn secondary" type="button" id="clear-btn">Clear cached data</button>
            </section>`
          : ''}
      </div>`,
    async mount(el) {
      const seasonSel = el.querySelector('#season');
      const state = await loadNflState().catch(() => null);
      const thisYear = Number(state?.league_season || state?.season || new Date().getFullYear());
      for (let y = thisYear; y >= thisYear - 8; y--) seasonSel.add(new Option(String(y), String(y)));

      el.querySelector('#id-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const id = el.querySelector('#league-id').value.trim();
        if (/^\d{6,}$/.test(id)) ctx.setLeague(id);
        else el.querySelector('#league-id').setCustomValidity('League IDs are long numbers.'), el.querySelector('#league-id').reportValidity();
      });
      el.querySelector('#league-id').addEventListener('input', (e) => e.target.setCustomValidity(''));

      const results = el.querySelector('#user-results');
      el.querySelector('#user-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = el.querySelector('#username').value.trim();
        results.innerHTML = '<p class="muted">Searching…</p>';
        try {
          const leagues = await findLeaguesForUser(name, seasonSel.value);
          if (!leagues.length) {
            results.innerHTML = `<p class="muted">No ${esc(seasonSel.value)} NFL leagues found for ${esc(name)}.</p>`;
            return;
          }
          results.innerHTML = leagues
            .map((l) => html`<button type="button" data-id="${l.id}">${avatar(l.avatar, l.name)}<span><strong>${l.name}</strong><br><span class="muted" style="font-size:.8rem">${l.season} · ${l.teams} teams · ID ${l.id}</span></span></button>`.s)
            .join('');
        } catch (err) {
          results.innerHTML = `<p class="bad">${esc(err.message)}</p>`;
        }
      });
      results.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-id]');
        if (b) ctx.setLeague(b.dataset.id);
      });

      el.querySelector('#copy-btn')?.addEventListener('click', async (e) => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          e.target.textContent = 'Copied!';
        } catch {
          el.querySelector('#share-url').select();
        }
      });
      el.querySelector('#clear-btn')?.addEventListener('click', () => {
        clearAllCache();
        ctx.refresh();
      });
    },
  };
}
