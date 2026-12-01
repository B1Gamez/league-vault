import { html, raw, fmt, table, teamCell, ownerCell, rankList, empty, heat } from '../ui.js';
import { memo } from '../stats.js';
import { loadDrafts } from '../extras.js';
import { analyzeDraft } from '../draftAnalysis.js';

const valueStyle = (v) => (v > 0 ? heat(Math.min(1, v / 12), 'good') : v < 0 ? heat(Math.min(1, -v / 12), 'bad') : '');

export async function draftsView(ctx, [idParam]) {
  const { model } = ctx;
  const drafts = await loadDrafts(model);
  if (!drafts.length) return empty('No completed drafts found for this league.');
  const sorted = [...drafts].sort((a, b) => b.year - a.year || (b.start ?? 0) - (a.start ?? 0));
  const draft = sorted.find((d) => d.id === idParam) ?? sorted[0];
  const a = memo(model, `draft:${draft.id}:${draft.season.completedThrough}`, () => analyzeDraft(draft));
  const s = draft.season;
  const name = (id) => model.owners.get(id)?.name ?? '?';

  // Draft board: columns = draft slots, rows = rounds
  const slots = [...new Set(a.picks.map((p) => p.slot))].sort((x, y) => x - y);
  const slotRid = (slot) => draft.slots[slot] ?? a.picks.find((p) => p.slot === slot && p.round === 1)?.rid;
  const cell = (p) =>
    p
      ? html`<td class="dcell" style="${valueStyle(p.keeper ? 0 : p.value)}" title="${p.name} — drafted ${p.pos}${p.drafted}, finished ${p.pos}${p.finished}">
          <div class="dname">${p.name || p.pid}</div>
          <div class="dmeta"><span class="pos pos-${p.pos}">${p.pos}</span> ${p.no} · ${fmt.pts1(p.pts)}${p.keeper ? ' · K' : ''}</div>
        </td>`
      : html`<td class="dcell"></td>`;
  const board = html`<div class="table-wrap"><table class="draft-board">
    <thead><tr><th class="num sticky-col">Rd</th>${slots.map((sl) => {
      const rid = slotRid(sl);
      return html`<th>${rid != null ? teamCell(model, s, rid, { sub: false, size: 'sm' }) : `Slot ${sl}`}</th>`;
    })}</tr></thead>
    <tbody>${Array.from({ length: a.rounds }, (_, i) => i + 1).map(
      (r) => html`<tr><td class="num sticky-col">${r}</td>${slots.map((sl) => cell(a.picks.find((p) => p.round === r && p.slot === sl)))}</tr>`
    )}</tbody></table></div>`;

  const pickItem = (p) =>
    html`<div class="rl-main"><div class="who-name">${p.name} <span class="muted">${p.pos}</span></div><div class="rl-when">${name(p.owner)} · Rd ${p.round}, pick ${p.no} · drafted ${p.pos}${p.drafted} → finished ${p.pos}${p.finished}</div></div><div class="rl-val">${fmt.signed(p.value, 0)}<small>${fmt.pts1(p.pts)} pts</small></div>`;

  const teamCols = [
    { label: 'Grade', value: (t) => -t.rank, render: (t) => html`<span class="grade grade-${t.grade[0]}">${t.grade}</span>` },
    { label: 'Team', value: (t) => s.rosters.get(t.rid)?.name, render: (t) => teamCell(model, s, t.rid), cls: 'team-col' },
    { label: 'Drafted pts', value: (t) => t.pts, render: (t) => fmt.pts1(t.pts), cls: 'num', title: 'Season points scored by this team’s draft picks (for any team)' },
    { label: 'Value', value: (t) => t.value, render: (t) => html`<span class="${t.value > 0 ? 'good' : t.value < 0 ? 'bad' : ''}">${fmt.signed(t.value, 0)}</span>`, cls: 'num', title: 'Sum of positional value over all picks' },
    { label: 'Best pick', sort: false, render: (t) => (t.best ? html`${t.best.name} <span class="muted">Rd ${t.best.round} (${fmt.signed(t.best.value, 0)})</span>` : '') },
  ];

  // All-time drafter ranking across every draft
  const all = memo(model, 'draftAll', () => {
    const m = new Map();
    for (const d of drafts) {
      const r = analyzeDraft(d);
      for (const t of r.teams) {
        const x = m.get(t.owner) || { owner: t.owner, drafts: 0, rankSum: 0, value: 0, best: null };
        x.drafts++;
        x.rankSum += (t.rank - 1) / Math.max(1, r.teams.length - 1);
        x.value += t.value;
        for (const p of t.picks) if (!p.keeper && (!x.best || p.value > x.best.value)) x.best = { ...p, year: d.year };
        m.set(t.owner, x);
      }
    }
    return [...m.values()].map((x) => ({ ...x, pctile: 1 - x.rankSum / x.drafts }));
  });
  const allCols = [
    { label: 'Manager', value: (x) => name(x.owner), render: (x) => ownerCell(model, x.owner, { size: 'sm' }), cls: 'team-col' },
    { label: 'Drafts', value: (x) => x.drafts, cls: 'num' },
    { label: 'Avg finish', value: (x) => x.pctile, render: (x) => `${Math.round(x.pctile * 100)}`, cls: 'num', style: (x) => heat(x.pctile), title: '100 = best draft in the league every year, 0 = worst' },
    { label: 'Total value', value: (x) => x.value, render: (x) => fmt.signed(x.value, 0), cls: 'num' },
    { label: 'Best pick ever', sort: false, render: (x) => (x.best ? html`${x.best.name} <span class="muted">${x.best.year} Rd ${x.best.round}</span>` : '') },
  ];

  return {
    title: `${draft.year} Draft`,
    html: html`
      <div class="page-head">
        <div><h1>${draft.year} Draft</h1><div class="sub">${draft.type === 'snake' ? 'Snake' : draft.type === 'auction' ? 'Auction' : 'Linear'} · ${a.rounds} rounds · ${a.picks.length} picks${a.inProgress ? ' · season in progress, values so far' : ''}</div></div>
        <div class="controls"><select class="select" data-nav="#/drafts/{v}" aria-label="Draft">${sorted.map(
          (d) => html`<option value="${d.id}" ${d.id === draft.id ? raw('selected') : ''}>${d.year} ${d.type} draft</option>`
        )}</select></div>
      </div>

      <section><h2 style="margin-bottom:10px">Draft grades</h2>${table(teamCols, a.teams)}
        <p class="note">Grades rank teams by the regular-season points their picks scored. <strong>Value</strong> compares where each player was drafted at his position with where he finished: drafted RB8, finished RB2 = +6.</p></section>

      <section class="section"><div class="grid grid-2">
        ${rankList('Biggest steals', a.hits, pickItem)}
        ${rankList('Biggest busts (first half of draft)', a.busts, pickItem)}
      </div></section>

      <section class="section"><div class="section-head"><h2>Draft board</h2><span class="note">Green = outperformed draft slot, red = underperformed</span></div>${board}</section>

      ${drafts.length > 1 ? html`<section class="section"><h2 style="margin-bottom:10px">All-time best drafters</h2>${table(allCols, all.sort((x, y) => y.pctile - x.pctile))}</section>` : ''}`,
  };
}
