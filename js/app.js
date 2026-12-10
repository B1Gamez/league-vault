// App shell: hash router, league loading, header, and shared event delegation.
import { loadLeague } from './league.js';
import { clearVolatileCache } from './api.js';
import { html, avatar, esc } from './ui.js';
import { homeView } from './views/home.js';
import { standingsView } from './views/standings.js';
import { playoffsView } from './views/playoffs.js';
import { h2hView, h2hDetailView } from './views/h2h.js';
import { recordsView } from './views/records.js';
import { historyView } from './views/history.js';
import { managersView, managerView } from './views/managers.js';
import { settingsView } from './views/settings.js';
import { weeklyView } from './views/weekly.js';
import { tradesView } from './views/trades.js';
import { draftsView } from './views/drafts.js';
import { leagueView } from './views/league.js';
import { matchupView } from './views/matchup.js';
import { newsletterView } from './views/newsletter.js';
import { loadConfig } from './content.js';
import { pollsView } from './views/polls.js';

const STORE_KEY = 'lv:leagueId';
const $app = document.getElementById('app');

const routes = [
  { re: /^\/?$/, view: homeView, tab: 'home' },
  { re: /^\/standings(?:\/(\d{4}))?$/, view: standingsView, tab: 'standings' },
  { re: /^\/weekly(?:\/(\d{4}))?(?:\/(\d{1,2}))?$/, view: weeklyView, tab: 'weekly' },
  { re: /^\/playoffs(?:\/(\d{4}))?$/, view: playoffsView, tab: 'playoffs' },
  { re: /^\/trades$/, view: tradesView, tab: 'trades' },
  { re: /^\/drafts(?:\/(\d+))?$/, view: draftsView, tab: 'drafts' },
  { re: /^\/league$/, view: leagueView, tab: 'league' },
  { re: /^\/polls$/, view: pollsView, tab: 'polls' },
  { re: /^\/matchup\/(\d{4})\/(\d{1,2})\/(\d+)$/, view: matchupView, tab: 'weekly' },
  { re: /^\/newsletter(?:\/(\d{4}))?(?:\/(\d{1,2}))?$/, view: newsletterView, tab: 'weekly' },
  { re: /^\/h2h$/, view: h2hView, tab: 'h2h' },
  { re: /^\/h2h\/([^/]+)\/([^/]+)$/, view: h2hDetailView, tab: 'h2h' },
  { re: /^\/records$/, view: recordsView, tab: 'records' },
  { re: /^\/history$/, view: historyView, tab: 'history' },
  { re: /^\/managers$/, view: managersView, tab: 'managers' },
  { re: /^\/manager\/([^/]+)$/, view: managerView, tab: 'managers' },
  { re: /^\/settings$/, view: settingsView, tab: 'settings', noData: true },
];

const ctx = {
  model: null,
  leagueId: readLeagueId(),
  error: null,
  setLeague(id) {
    try { localStorage.setItem(STORE_KEY, id); } catch { /* private mode */ }
    ctx.leagueId = id;
    ctx.model = null;
    ctx.error = null;
    if (location.hash === '#/' || location.hash === '') render();
    else location.hash = '#/';
  },
  refresh() {
    clearVolatileCache();
    ctx.model = null;
    ctx.error = null;
    render();
  },
};

function readLeagueId() {
  const fromUrl = new URLSearchParams(location.search).get('league');
  if (fromUrl && /^\d+$/.test(fromUrl)) {
    try { localStorage.setItem(STORE_KEY, fromUrl); } catch { /* ignore */ }
    history.replaceState(null, '', location.pathname + (location.hash || '#/'));
    return fromUrl;
  }
  try { return localStorage.getItem(STORE_KEY); } catch { return null; }
}

let loading = null;
function ensureLoaded() {
  if (ctx.model || !ctx.leagueId) return Promise.resolve();
  if (!loading) {
    const id = ctx.leagueId;
    loading = loadLeague(id, showLoading)
      .then((m) => { if (ctx.leagueId === id) { ctx.model = m; ctx.error = null; } })
      .catch((e) => { if (ctx.leagueId === id) ctx.error = e; })
      .finally(() => { loading = null; paintHeader(); });
  }
  return loading;
}

function showLoading(msg) {
  $app.innerHTML = `<div class="loading"><div class="spinner"></div><div>${esc(msg)}</div></div>`;
}

function paintHeader() {
  const m = ctx.model;
  const name = document.getElementById('brand-name');
  const sub = document.getElementById('brand-sub');
  const av = document.getElementById('brand-avatar');
  if (m) {
    name.textContent = m.current.name;
    const status = m.liveWeek ? `Week ${m.liveWeek}` : m.current.status === 'complete' ? 'Season complete' : m.current.status === 'pre_draft' ? 'Pre-draft' : '';
    sub.textContent = [`${m.current.year} season`, status].filter(Boolean).join(' · ');
    av.innerHTML = '<img src="img/logo-192.png" alt="League logo">';
  } else {
    name.textContent = 'League Vault';
    sub.textContent = 'Sleeper league history';
    av.innerHTML = '<img src="img/logo-192.png" alt="">';
  }
}

const MORE_TABS = new Set(['h2h', 'records', 'trades', 'drafts', 'history', 'managers', 'polls', 'league', 'settings']);
const moreSheet = document.getElementById('more-sheet');
const moreBtn = document.getElementById('more-btn');
function setMore(open) {
  moreSheet.hidden = !open;
  moreBtn.setAttribute('aria-expanded', String(open));
  if (open) moreSheet.querySelector('a')?.focus();
}
moreBtn.addEventListener('click', () => setMore(moreSheet.hidden));
moreSheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]') || e.target.closest('a')) setMore(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !moreSheet.hidden) {
    setMore(false);
    moreBtn.focus();
  }
});

function setTab(tab) {
  for (const a of document.querySelectorAll('#bottom-nav a, #more-sheet a')) a.classList.toggle('active', a.dataset.tab === tab);
  moreBtn.classList.toggle('active', MORE_TABS.has(tab));
  for (const a of document.querySelectorAll('#tabs a')) {
    const on = a.dataset.tab === tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.querySelector('#tabs a.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function paint(result, routeChanged) {
  const out = result?.html ?? result;
  $app.innerHTML = out?.s ?? String(out ?? '');
  const leagueName = ctx.model?.current.name;
  document.title = [result?.title, leagueName || 'League Vault'].filter(Boolean).join(' · ');
  if (routeChanged) window.scrollTo(0, 0);
  result?.mount?.($app);
}

function paintError(err) {
  $app.innerHTML = html`<div class="card error-box" style="margin-top:16px">
    <h2>Couldn't load the league</h2>
    <p>${err?.message || String(err)}</p>
    <div class="controls"><button class="btn" type="button" id="retry-btn">Try again</button><a class="btn secondary" href="#/settings">Change league</a></div>
  </div>`.s;
  document.getElementById('retry-btn')?.addEventListener('click', () => ctx.refresh());
}

let token = 0;
let lastPath = null;
async function render() {
  const my = ++token;
  const [rawPath, qs = ''] = location.hash.replace(/^#/, '').split('?');
  const path = rawPath || '/';
  const query = Object.fromEntries(new URLSearchParams(qs));
  const route = routes.find((r) => r.re.test(path));
  if (!route) {
    location.hash = '#/';
    return;
  }
  const params = path.match(route.re).slice(1).filter((x) => x != null).map(decodeURIComponent);
  const routeChanged = path !== lastPath;
  lastPath = path;
  setTab(route.tab);

  if (!route.noData) {
    if (!ctx.leagueId) {
      setTab(null);
      return paint(settingsView(ctx), routeChanged);
    }
    if (!ctx.model && !ctx.error) {
      showLoading('Loading league…');
      await ensureLoaded();
      if (my !== token) return;
    }
    if (ctx.error) return paintError(ctx.error);
  }
  try {
    const pending = route.view(ctx, params, query);
    let slow = null;
    if (pending instanceof Promise) slow = setTimeout(() => my === token && showLoading('Crunching the numbers…'), 150);
    const result = await pending;
    clearTimeout(slow);
    if (my !== token) return;
    paint(result, routeChanged);
  } catch (err) {
    console.error(err);
    paintError(err);
  }
}

// Sortable tables (any <th data-sort>)
$app.addEventListener('click', (e) => {
  const th = e.target.closest('th[data-sort]');
  if (!th) return;
  const tableEl = th.closest('table');
  const idx = [...th.parentNode.children].indexOf(th);
  const dir = th.dataset.dir === 'desc' ? 'asc' : 'desc';
  tableEl.querySelectorAll('th').forEach((h) => delete h.dataset.dir);
  th.dataset.dir = dir;
  const body = tableEl.tBodies[0];
  const rows = [...body.rows];
  rows.sort((a, b) => {
    const va = a.cells[idx]?.dataset.v ?? '';
    const vb = b.cells[idx]?.dataset.v ?? '';
    const na = parseFloat(va);
    const nb = parseFloat(vb);
    const c = !Number.isNaN(na) && !Number.isNaN(nb) ? na - nb : va.localeCompare(vb);
    return dir === 'asc' ? c : -c;
  });
  body.querySelectorAll('tr.cutline').forEach((r) => r.classList.remove('cutline'));
  rows.forEach((r) => body.appendChild(r));
});

// <select data-nav="#/path/{v}"> navigation
$app.addEventListener('change', (e) => {
  const s = e.target.closest('select[data-nav]');
  if (s) location.hash = s.dataset.nav.replace('{v}', encodeURIComponent(s.value));
});

document.getElementById('refresh-btn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.classList.add('spinning');
  ctx.refresh();
  await (loading || Promise.resolve());
  btn.classList.remove('spinning');
});

window.addEventListener('hashchange', render);

// The deployed site can ship a default league in content/league.json.
(async () => {
  if (!ctx.leagueId) {
    const config = await loadConfig();
    if (config.leagueId && /^\d+$/.test(String(config.leagueId))) ctx.leagueId = String(config.leagueId);
  }
  render();
})();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
