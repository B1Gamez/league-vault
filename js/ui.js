// Tiny HTML templating helpers (auto-escaping) and shared UI pieces.
export class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Raw(String(s));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);
const out = (v) =>
  v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v);

export function html(strings, ...values) {
  let s = strings[0];
  values.forEach((v, i) => {
    s += out(v) + strings[i + 1];
  });
  return new Raw(s);
}

export const fmt = {
  pts: (n) => Number(n || 0).toFixed(2),
  pts1: (n) => Number(n || 0).toFixed(1),
  rec: (w, l, t = 0) => (t ? `${w}-${l}-${t}` : `${w}-${l}`),
  wpct: (p) => (p == null || Number.isNaN(p) ? '—' : p.toFixed(3).replace(/^0(?=\.)/, '')),
  pct: (p) => {
    if (p == null) return '—';
    if (p >= 1) return '100%';
    if (p > 0.995) return '>99%';
    if (p <= 0) return '0%';
    if (p < 0.005) return '<1%';
    return `${Math.round(p * 100)}%`;
  },
  signed: (n, d = 1) => (n > 0 ? '+' : '') + n.toFixed(d),
  when: (g) => `${g.year} · Wk ${g.week}${g.type === 'playoff' ? ' · Playoffs' : ''}`,
};

const initials = (n) =>
  (n || '?')
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export const avatar = (url, name, size = '') =>
  url
    ? html`<img class="av ${size}" src="${url}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : html`<span class="av ${size}" aria-hidden="true">${initials(name)}</span>`;

/** Team (season-specific) with its manager as the subtitle. */
export function teamCell(model, season, rid, { sub = true, size = '' } = {}) {
  const t = season?.rosters.get(rid);
  if (!t) return html`<span class="muted">TBD</span>`;
  const o = model.owners.get(t.owner);
  const showSub = sub && o && o.name !== t.name;
  return html`<a class="who" href="#/manager/${encodeURIComponent(t.owner)}">${avatar(t.avatar || o?.avatar, t.name, size)}<span class="who-text"><span class="who-name">${t.name}</span>${showSub ? html`<span class="who-sub">${o.name}</span>` : ''}</span></a>`;
}

/** Manager (across seasons) with an optional subtitle. */
export function ownerCell(model, ownerId, { sub = '', size = '' } = {}) {
  const o = model.owners.get(ownerId);
  if (!o) return html`<span class="muted">Unknown</span>`;
  return html`<a class="who" href="#/manager/${encodeURIComponent(ownerId)}">${avatar(o.avatar, o.name, size)}<span class="who-text"><span class="who-name">${o.name}</span>${sub ? html`<span class="who-sub">${sub}</span>` : ''}</span></a>`;
}

export function seasonSelect(model, year, tpl) {
  return html`<select class="select" data-nav="${tpl}" aria-label="Season">${[...model.seasons]
    .reverse()
    .map((s) => html`<option value="${s.year}" ${s.year === year ? raw('selected') : ''}>${s.year} season</option>`)}</select>`;
}

export function segmented(items) {
  return html`<div class="seg" role="tablist">${items.map(
    (it) => html`<a href="${it.href}" class="${it.active ? 'active' : ''}" role="tab" aria-selected="${it.active ? 'true' : 'false'}">${it.label}</a>`
  )}</div>`;
}

export const tile = (label, value, sub) =>
  html`<div class="tile"><div class="tile-label">${label}</div><div class="tile-value">${value}</div>${sub ? html`<div class="tile-sub">${sub}</div>` : ''}</div>`;

/** Background tint for a 0..1 probability. */
export const heat = (p, color = 'accent') =>
  p > 0 ? `background: color-mix(in srgb, var(--${color}) ${Math.round(8 + p * 62)}%, transparent)` : '';

/** Green for >.500, red for <.500. */
export const recordHeat = (p) =>
  p == null ? '' : p >= 0.5 ? heat((p - 0.5) * 1.6, 'good') : heat((0.5 - p) * 1.6, 'bad');

/**
 * Sortable table. cols: [{label, value(row) (sort key), render?(row), cls?, title?, sort?}]
 */
export function table(cols, rows, { cls = '', rowCls = () => '', sortable = true } = {}) {
  return html`<div class="table-wrap"><table class="${cls}"><thead><tr>${cols.map(
    (c) =>
      html`<th class="${c.cls || ''}" ${sortable && c.sort !== false ? raw('data-sort') : ''} title="${c.title || ''}" scope="col">${c.label}</th>`
  )}</tr></thead><tbody>${rows.map(
    (r) =>
      html`<tr class="${rowCls(r)}">${cols.map((c) => {
        const v = c.value ? c.value(r) : '';
        return html`<td class="${c.cls || ''}" data-v="${v ?? ''}" style="${c.style ? c.style(r) : ''}">${c.render ? c.render(r) : v}</td>`;
      })}</tr>`
  )}</tbody></table></div>`;
}

export const empty = (msg) => html`<div class="card empty">${msg}</div>`;

export function rankList(title, items, render) {
  return html`<section class="card"><h3>${title}</h3>${
    items.length
      ? html`<ol class="rank-list">${items.map((it, i) => html`<li><span class="rk">${i + 1}</span>${render(it)}</li>`)}</ol>`
      : html`<p class="muted">Not enough games yet.</p>`
  }</section>`;
}
