// Draws a 1080×1350 weekly recap image (good for group chats / Instagram) and
// shares it with the phone's share sheet, or downloads it on desktop.
import { playerName } from './extras.js';

const W = 1080;
const H = 1350;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const C = {
  bg1: '#0d1117', bg2: '#16213a', card: 'rgba(255,255,255,0.06)', line: 'rgba(255,255,255,0.10)',
  text: '#f0f3f8', muted: '#9aa7b8', accent: '#5b93ff', gold: '#e3b341', good: '#3fb950', bad: '#f85149',
};

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function wrap(ctx, text, max, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = fit(ctx, `${lines[maxLines - 1]}…`, max);
  }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** @returns {HTMLCanvasElement} */
export function drawRecapCard({ leagueName, season, week, aw, alerts, power, players, url }) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const name = (rid) => season.rosters.get(rid)?.name ?? '?';

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, C.bg1);
  g.addColorStop(1, C.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = C.accent;
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText(`${season.year} · WEEK ${week} RECAP`, 64, 100);
  ctx.fillStyle = C.text;
  ctx.font = `800 64px ${FONT}`;
  ctx.fillText(fit(ctx, leagueName, W - 128), 64, 172);

  // Awards
  const awards = [
    ['👑', 'Top score', name(aw.top.rid), aw.top.pts.toFixed(2)],
    ['💩', 'Lowest score', name(aw.low.rid), aw.low.pts.toFixed(2)],
    aw.unlucky && ['😭', 'Unluckiest loss', name(aw.unlucky.rid), aw.unlucky.pts.toFixed(2)],
    aw.lucky && ['🍀', 'Luckiest win', name(aw.lucky.rid), aw.lucky.pts.toFixed(2)],
    ['💥', 'Biggest blowout', name(aw.blowout.pa > aw.blowout.pb ? aw.blowout.a : aw.blowout.b), `+${Math.abs(aw.blowout.pa - aw.blowout.pb).toFixed(2)}`],
    ['😬', 'Nail-biter', name(aw.close.pa > aw.close.pb ? aw.close.a : aw.close.b), `+${Math.abs(aw.close.pa - aw.close.pb).toFixed(2)}`],
    aw.mvp && ['⭐', 'Player of the week', playerName(players, aw.mvp.id), aw.mvp.pts.toFixed(2)],
    aw.bench && aw.bench.left > 0 && ['🪑', 'Bench blunder', name(aw.bench.rid), `−${aw.bench.left.toFixed(2)}`],
  ].filter(Boolean).slice(0, 8);

  let y = 230;
  const rowH = 82;
  ctx.fillStyle = C.card;
  roundRect(ctx, 48, y, W - 96, awards.length * rowH + 24, 28);
  ctx.fill();
  y += 12;
  awards.forEach(([icon, title, who, val], i) => {
    const cy = y + i * rowH;
    if (i) {
      ctx.fillStyle = C.line;
      ctx.fillRect(80, cy, W - 160, 2);
    }
    ctx.font = `44px ${FONT}`;
    ctx.fillStyle = C.text;
    ctx.fillText(icon, 80, cy + 56);
    ctx.font = `600 22px ${FONT}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(title.toUpperCase(), 150, cy + 34);
    ctx.font = `700 32px ${FONT}`;
    ctx.fillStyle = C.text;
    ctx.fillText(fit(ctx, who, 620), 150, cy + 70);
    ctx.font = `800 38px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = val.startsWith('−') ? C.bad : C.text;
    ctx.fillText(val, W - 80, cy + 58);
    ctx.textAlign = 'left';
  });
  y += awards.length * rowH + 40;

  // Power rankings (top 5) or record book
  if (power?.length) {
    ctx.font = `700 26px ${FONT}`;
    ctx.fillStyle = C.accent;
    ctx.fillText('POWER RANKINGS', 64, y + 20);
    y += 40;
    power.slice(0, 5).forEach((r, i) => {
      ctx.font = `800 30px ${FONT}`;
      ctx.fillStyle = i === 0 ? C.gold : C.muted;
      ctx.fillText(`${i + 1}`, 64, y + 34);
      ctx.font = `600 30px ${FONT}`;
      ctx.fillStyle = C.text;
      ctx.fillText(fit(ctx, name(r.rid), 640), 110, y + 34);
      ctx.textAlign = 'right';
      ctx.fillStyle = C.muted;
      ctx.fillText(`${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`, W - 64, y + 34);
      ctx.textAlign = 'left';
      y += 46;
    });
    y += 10;
  }
  const notes = alerts.filter((a) => a.level !== 'note').concat(alerts.filter((a) => a.level === 'note')).slice(0, 2);
  if (notes.length && y < H - 200) {
    ctx.font = `700 26px ${FONT}`;
    ctx.fillStyle = C.accent;
    ctx.fillText('RECORD BOOK', 64, y + 20);
    y += 36;
    ctx.font = `500 26px ${FONT}`;
    for (const a of notes) {
      const lines = wrap(ctx, `${a.icon} ${a.text}`, W - 128, 2);
      for (const l of lines) {
        if (y > H - 130) break;
        ctx.fillStyle = C.text;
        ctx.fillText(l, 64, y + 26);
        y += 36;
      }
      y += 6;
    }
  }

  // Footer
  ctx.fillStyle = C.line;
  ctx.fillRect(64, H - 96, W - 128, 2);
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(fit(ctx, url, W - 128), 64, H - 52);
  return cv;
}

/** Share via the system share sheet when possible, otherwise download. */
export async function shareCanvas(cv, filename, title) {
  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}
