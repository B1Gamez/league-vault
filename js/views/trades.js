import { html, fmt, table, teamCell, ownerCell, segmented, rankList, empty, tile } from '../ui.js';
import { memo } from '../stats.js';
import { loadPlayers, loadTransactions, loadDrafts, playerName, playerPos } from '../extras.js';
import { analyzeTrades, analyzePickups } from '../tradeAnalysis.js';

const date = (ts) => (ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');

function itemRow(model, season, players, it) {
  if (it.kind === 'faab') return html`<li><span>$${it.amount} FAAB</span><span></span></li>`;
  if (it.kind === 'pick') {
    const origTeam = season.rosters.get(it.pick.orig)?.name;
    const label = `${it.pick.season} Round ${it.pick.round} pick${origTeam ? ` (${origTeam})` : ''}`;
    return html`<li><span>${label}${it.made ? html`<span class="muted"> → ${playerName(players, it.made.pid) || it.made.name}</span>` : ''}</span><span class="pts">${it.made ? fmt.pts1(it.pts) : '—'}</span></li>`;
  }
  const pos = playerPos(players, it.pid)[0];
  return html`<li><span>${playerName(players, it.pid)} <span class="muted">${pos || ''}</span></span><span class="pts" title="${it.starts} starts">${fmt.pts1(it.pts)}</span></li>`;
}

function tradeCard(model, players, t) {
  const s = t.season;
  return html`<article class="card trade">
    <div class="trade-head"><span>${date(t.ts)} · ${s.year} Week ${t.leg}</span>${t.tooEarly ? html`<span class="badge">Too early to grade</span>` : t.winner ? html`<span class="badge playoff">Won by ${s.rosters.get(t.winner.rid)?.name}</span>` : html`<span class="badge">Even</span>`}</div>
    <div class="trade-sides">${t.sides.map(
      (side) => html`<div class="trade-side">
        <div class="trade-side-head">${teamCell(model, s, side.rid, { size: 'sm' })}<span class="grade grade-${side.grade.replace(/[^A-F]/g, '') || 'na'}">${side.grade}</span></div>
        <div class="muted" style="font-size:.75rem;margin:6px 0 2px">RECEIVED</div>
        <ul class="trade-items">${side.items.map((it) => itemRow(model, s, players, it))}</ul>
        <div class="trade-total"><span>Points started since</span><strong>${fmt.pts1(side.pts)}</strong></div>
      </div>`
    )}</div>
  </article>`;
}

export async function tradesView(ctx, _p, query) {
  const { model } = ctx;
  const [players, tx, drafts] = await Promise.all([loadPlayers(model).catch(() => null), loadTransactions(model), loadDrafts(model).catch(() => [])]);
  const trades = memo(model, 'tradeAnalysis', () => analyzeTrades(model, tx, drafts));
  const pickups = memo(model, 'pickupAnalysis', () => analyzePickups(model, tx));
  const years = [...new Set(model.seasons.map((s) => s.year))].reverse();
  const yr = years.includes(Number(query.season)) ? Number(query.season) : null;
  const shown = trades.filter((t) => !yr || t.year === yr).reverse();
  const name = (id) => model.owners.get(id)?.name ?? '?';

  // Per-manager ledger
  const ledger = new Map();
  const row = (o) => ledger.get(o) || ledger.set(o, { owner: o, trades: 0, won: 0, lost: 0, gained: 0, given: 0 }).get(o);
  for (const t of trades) {
    for (const side of t.sides) {
      const r = row(side.owner);
      r.trades++;
      r.gained += side.pts;
      r.given += t.total - side.pts;
      if (t.winner) {
        if (t.winner.owner === side.owner) r.won++;
        else r.lost++;
      }
    }
  }
  const ledgerRows = [...ledger.values()].map((r) => ({ ...r, net: r.gained - r.given }));
  const ledgerCols = [
    { label: 'Manager', value: (r) => name(r.owner), render: (r) => ownerCell(model, r.owner, { size: 'sm' }), cls: 'team-col' },
    { label: 'Trades', value: (r) => r.trades, cls: 'num' },
    { label: 'Won–Lost', value: (r) => r.won - r.lost, render: (r) => fmt.rec(r.won, r.lost), cls: 'num', title: 'Trades won/lost by points started since (ungraded trades excluded)' },
    { label: 'Pts gained', value: (r) => r.gained, render: (r) => fmt.pts1(r.gained), cls: 'num' },
    { label: 'Pts given up', value: (r) => r.given, render: (r) => fmt.pts1(r.given), cls: 'num' },
    { label: 'Net', value: (r) => r.net, render: (r) => html`<span class="${r.net > 0 ? 'good' : r.net < 0 ? 'bad' : ''}">${fmt.signed(r.net)}</span>`, cls: 'num' },
  ];

  // Waiver activity
  const act = new Map();
  for (const m of pickups) {
    const k = `${m.owner}`;
    const a = act.get(k) || { owner: m.owner, adds: 0, faab: 0, pts: 0 };
    a.adds++;
    a.faab += m.bid || 0;
    a.pts += m.pts;
    act.set(k, a);
  }
  const actCols = [
    { label: 'Manager', value: (r) => name(r.owner), render: (r) => ownerCell(model, r.owner, { size: 'sm' }), cls: 'team-col' },
    { label: 'Pickups', value: (r) => r.adds, cls: 'num' },
    { label: 'FAAB spent', value: (r) => r.faab, render: (r) => `$${r.faab}`, cls: 'num' },
    { label: 'Pts started from pickups', value: (r) => r.pts, render: (r) => fmt.pts1(r.pts), cls: 'num' },
    { label: 'Pts per pickup', value: (r) => r.pts / r.adds, render: (r) => fmt.pts1(r.pts / r.adds), cls: 'num' },
  ];
  const bestPickups = [...pickups].sort((a, b) => b.pts - a.pts).slice(0, 10);
  const pickupItem = (m) =>
    html`<div class="rl-main"><div class="who-name">${playerName(players, m.pid)} <span class="muted">${playerPos(players, m.pid)[0] || ''}</span></div><div class="rl-when">${name(m.owner)} · ${m.season.year} Wk ${m.leg} · ${m.type === 'waiver' ? `waiver${m.bid ? ` $${m.bid}` : ''}` : 'free agent'}</div></div><div class="rl-val">${fmt.pts1(m.pts)}<small>${m.starts} starts</small></div>`;

  const graded = trades.filter((t) => t.winner);
  const lopsided = [...graded].sort((a, b) => b.margin - a.margin)[0];
  const mostActive = [...ledgerRows].sort((a, b) => b.trades - a.trades)[0];
  const bestTrader = [...ledgerRows].filter((r) => r.trades >= 2).sort((a, b) => b.net - a.net)[0];

  const seg = segmented([{ label: 'All seasons', href: '#/trades', active: !yr }, ...years.map((y) => ({ label: String(y), href: `#/trades?season=${y}`, active: yr === y }))]);

  return {
    title: 'Trades',
    html: html`
      <div class="page-head"><div><h1>Trades &amp; Transactions</h1><div class="sub">Every trade, graded by the points each side actually started afterward${model.current.leagueType === 0 ? ' (through the end of that season)' : ''}.</div></div></div>
      <div class="grid grid-tiles">
        ${tile('Total trades', String(trades.length), `${pickups.length} waiver / FA pickups`)}
        ${mostActive ? tile('Most active trader', name(mostActive.owner), `${mostActive.trades} trades`) : ''}
        ${bestTrader ? tile('Best trader', name(bestTrader.owner), `${fmt.signed(bestTrader.net)} net points`) : ''}
        ${lopsided ? tile('Most lopsided trade', fmt.pts1(lopsided.margin), `won by ${name(lopsided.winner.owner)} · ${lopsided.year} Wk ${lopsided.leg}`) : ''}
      </div>

      <section class="section"><div class="section-head"><h2>Trade log</h2>${seg}</div>
        ${shown.length ? html`<div class="grid grid-2">${shown.map((t) => tradeCard(model, players, t))}</div>` : empty('No trades yet.')}
        <p class="note">Grades compare each side's share of the points started after the trade: A ≥ 65%, B ≥ 55%, C ≈ even, D ≤ 45%, F ≤ 35% (for 2-team deals). Traded draft picks count the player who was drafted with them.</p>
      </section>

      ${ledgerRows.length ? html`<section class="section"><h2 style="margin-bottom:10px">Trade ledger</h2>${table(ledgerCols, ledgerRows.sort((a, b) => b.net - a.net))}</section>` : ''}

      <section class="section"><div class="grid grid-2">
        ${rankList('Best waiver / free-agent pickups', bestPickups, pickupItem)}
        <section><h2 style="margin-bottom:10px">Waiver wire activity</h2>${act.size ? table(actCols, [...act.values()].sort((a, b) => b.pts - a.pts)) : empty('No pickups yet.')}</section>
      </div></section>`,
  };
}
