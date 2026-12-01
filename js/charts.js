// Small dependency-free SVG line chart.
// Every team is drawn as a thin gray context line; up to 4 picked teams get the
// categorical colors (assigned when picked, kept while picked) plus end labels.
// Hover/tap shows a crosshair and a tooltip; a table view is always available.
import { html, esc } from './ui.js';

const MAX_PICKED = 4;
let uid = 0;

/**
 * @param {object} o
 * @param {string} o.title
 * @param {number[]} o.xs              x values (weeks)
 * @param {{key:string|number,name:string,values:(number|null)[]}[]} o.series
 * @param {{min:number,max:number,invert?:boolean,format:(v:number)=>string,ticks?:number[]}} o.y
 * @param {(string|number)[]} [o.picked] keys highlighted at first
 * @param {{name:string,values:(number|null)[]}} [o.reference] dashed reference line (e.g. league average)
 * @param {string} [o.desc] one-line description under the title
 */
export function lineChart(o) {
  const id = `chart-${++uid}`;
  const xLabel = o.xLabel || ((x) => `Wk ${x}`);
  const table = html`<details class="chart-table"><summary>Show as table</summary><div class="table-wrap"><table>
    <thead><tr><th>Team</th>${o.xs.map((x) => html`<th class="num">${xLabel(x)}</th>`)}</tr></thead>
    <tbody>${o.series.map((s) => html`<tr><td>${s.name}</td>${s.values.map((v) => html`<td class="num">${v == null ? '—' : o.y.format(v)}</td>`)}</tr>`)}</tbody>
  </table></div></details>`;
  return {
    html: html`<section class="chart-card card" id="${id}">
      <div class="chart-head"><h3>${o.title}</h3>${o.desc ? html`<p class="note" style="margin:2px 0 0">${o.desc}</p>` : ''}</div>
      <div class="chart-legend" role="group" aria-label="Highlight teams (up to ${MAX_PICKED})"></div>
      <div class="chart-plot"><div class="chart-tip" hidden></div></div>
      ${table}
    </section>`,
    mount(root) {
      const el = root.querySelector(`#${id}`);
      if (el) mountChart(el, o, xLabel);
    },
  };
}

function mountChart(el, o, xLabel) {
  const plot = el.querySelector('.chart-plot');
  const tip = el.querySelector('.chart-tip');
  const legend = el.querySelector('.chart-legend');
  const slots = new Map(); // key -> slot 1..4
  for (const k of (o.picked || []).slice(0, MAX_PICKED)) slots.set(k, slots.size + 1);
  let hoverIdx = null;
  let geom = null;

  const freeSlot = () => [1, 2, 3, 4].find((n) => ![...slots.values()].includes(n));

  function renderLegend() {
    legend.innerHTML = o.series
      .map((s) => {
        const slot = slots.get(s.key);
        return `<button type="button" class="chip ${slot ? 'on' : ''}" data-key="${esc(s.key)}" aria-pressed="${slot ? 'true' : 'false'}">
          <span class="sw" style="${slot ? `background:var(--series-${slot})` : ''}"></span>${esc(s.name)}</button>`;
      })
      .join('') + (o.reference ? `<span class="chip ref" aria-hidden="true"><span class="sw dash"></span>${esc(o.reference.name)}</span>` : '');
  }

  legend.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-key]');
    if (!b) return;
    const s = o.series.find((x) => String(x.key) === b.dataset.key);
    if (!s) return;
    if (slots.has(s.key)) slots.delete(s.key);
    else {
      if (slots.size >= MAX_PICKED) slots.delete([...slots.keys()][0]); // drop the oldest pick
      slots.set(s.key, freeSlot());
    }
    renderLegend();
    draw();
  });

  function draw() {
    const W = Math.max(280, plot.clientWidth);
    const narrow = W < 520;
    const H = narrow ? 230 : 280;
    const m = { l: 40, r: narrow || !slots.size ? 14 : 118, t: 12, b: 26 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const n = o.xs.length;
    const x = (i) => m.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
    const span = o.y.max - o.y.min || 1;
    const y = (v) => m.t + (o.y.invert ? (v - o.y.min) / span : 1 - (v - o.y.min) / span) * ih;
    geom = { x, y, m, iw, ih, W, H, n };
    const path = (vals) => {
      let d = '';
      let pen = false;
      vals.forEach((v, i) => {
        if (v == null) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      });
      return d;
    };
    const ticks = o.y.ticks || [o.y.min, (o.y.min + o.y.max) / 2, o.y.max];
    const xStep = Math.max(1, Math.ceil(n / (narrow ? 6 : 12)));
    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">`;
    for (const t of ticks) {
      svg += `<line class="grid" x1="${m.l}" x2="${m.l + iw}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${esc(o.y.format(t))}</text>`;
    }
    o.xs.forEach((xv, i) => {
      if (i % xStep === 0 || i === n - 1) svg += `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(xLabel(xv).replace('Wk ', narrow ? '' : 'Wk '))}</text>`;
    });
    if (o.reference) svg += `<path class="ref-line" d="${path(o.reference.values)}"/>`;
    for (const s of o.series) if (!slots.has(s.key)) svg += `<path class="ctx-line" d="${path(s.values)}"><title>${esc(s.name)}</title></path>`;
    const picked = o.series.filter((s) => slots.has(s.key));
    for (const s of picked) {
      const c = `var(--series-${slots.get(s.key)})`;
      svg += `<path class="sel-line" style="stroke:${c}" d="${path(s.values)}"/>`;
      const li = s.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
      if (li != null) svg += `<circle class="end-dot" cx="${x(li)}" cy="${y(s.values[li])}" r="4" style="fill:${c}"/>`;
    }
    // End labels for picked teams (wide screens), nudged apart so they don't collide.
    if (!narrow && picked.length) {
      const labels = picked
        .map((s) => {
          const li = s.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
          return li == null ? null : { s, yy: y(s.values[li]) };
        })
        .filter(Boolean)
        .sort((a, b) => a.yy - b.yy);
      for (let i = 1; i < labels.length; i++) if (labels[i].yy - labels[i - 1].yy < 14) labels[i].yy = labels[i - 1].yy + 14;
      for (const l of labels) {
        const name = l.s.name.length > 15 ? `${l.s.name.slice(0, 14)}…` : l.s.name;
        svg += `<text class="end-label" x="${m.l + iw + 8}" y="${l.yy + 4}">${esc(name)}</text>`;
      }
    }
    if (hoverIdx != null) {
      svg += `<line class="crosshair" x1="${x(hoverIdx)}" x2="${x(hoverIdx)}" y1="${m.t}" y2="${m.t + ih}"/>`;
      for (const s of picked) {
        const v = s.values[hoverIdx];
        if (v != null) svg += `<circle class="hover-dot" cx="${x(hoverIdx)}" cy="${y(v)}" r="5" style="fill:var(--series-${slots.get(s.key)})"/>`;
      }
    }
    svg += `<rect class="hit" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}"/></svg>`;
    plot.querySelector('svg')?.remove();
    plot.insertAdjacentHTML('afterbegin', svg);
  }

  function showTip(i, px) {
    hoverIdx = i;
    draw();
    const picked = o.series.filter((s) => slots.has(s.key));
    const list = (picked.length ? picked : [...o.series])
      .filter((s) => s.values[i] != null)
      .sort((a, b) => (o.y.invert ? a.values[i] - b.values[i] : b.values[i] - a.values[i]))
      .slice(0, picked.length ? MAX_PICKED : 5);
    tip.innerHTML = `<div class="tip-title">${esc(xLabel(o.xs[i]))}</div>${list
      .map((s) => `<div class="tip-row"><span class="sw" style="${slots.has(s.key) ? `background:var(--series-${slots.get(s.key)})` : ''}"></span><span class="tip-name">${esc(s.name)}</span><strong>${esc(o.y.format(s.values[i]))}</strong></div>`)
      .join('')}${o.reference && o.reference.values[i] != null ? `<div class="tip-row muted"><span class="sw dash"></span><span class="tip-name">${esc(o.reference.name)}</span><strong>${esc(o.y.format(o.reference.values[i]))}</strong></div>` : ''}`;
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(0, px + 12), geom.W - tw - 4)}px`;
    if (px + 12 + tw > geom.W) tip.style.left = `${Math.max(0, px - tw - 12)}px`;
    tip.style.top = `${geom.m.t}px`;
  }

  plot.addEventListener('pointermove', (e) => {
    if (!geom) return;
    const r = plot.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < geom.m.l - 10 || px > geom.m.l + geom.iw + 10) return;
    const i = geom.n <= 1 ? 0 : Math.round(((px - geom.m.l) / geom.iw) * (geom.n - 1));
    showTip(Math.max(0, Math.min(geom.n - 1, i)), geom.x(Math.max(0, Math.min(geom.n - 1, i))));
  });
  plot.addEventListener('pointerleave', () => {
    hoverIdx = null;
    tip.hidden = true;
    draw();
  });

  renderLegend();
  draw();
  let rw = plot.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(plot.clientWidth - rw) > 4) {
      rw = plot.clientWidth;
      draw();
    }
  }).observe(plot);
}

