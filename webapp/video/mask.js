import { $, drag } from './ui.js';
import { clamp } from './timeline.js';

export const drawn = (zone) => ['brush', 'pen', 'letters'].includes(zone);

// All points are expressed in normalized, untransformed layer coordinates.
export function paintMask(ctx, c) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.lineJoin = ctx.lineCap = 'round';
  if (c.zone === 'letters') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + (h * (c.ch ?? 60)) / 100 + 'px Arial';
    ctx.fillText(c.zoneText ?? 'GX', (w * (c.cx ?? 50)) / 100, (h * (c.cy ?? 50)) / 100, (w * (c.cw ?? 60)) / 100);
  }
  if (c.zone === 'brush') {
    for (const stroke of c.strokes || []) {
      const size = (stroke.size * Math.min(w, h)) / 100;
      ctx.lineWidth = size;
      ctx.beginPath();
      for (const [x, y] of stroke.points) ctx.lineTo(x * w, y * h);
      if (stroke.points.length === 1) {
        const [[x, y]] = stroke.points;
        ctx.arc(x * w, y * h, size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.stroke();
    }
  }
  if (c.zone === 'pen') {
    ctx.beginPath();
    for (const [x, y] of c.polygon || []) ctx.lineTo(x * w, y * h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function bindMaskEditor(panel, ui) {
  panel.addEventListener('pointerdown', (e) => {
    if (e.target.id !== 'maskPad') return;
    const c = ui.selected()[0];
    const pad = e.target;
    const rect = pad.getBoundingClientRect();
    const point = (event) => [
      clamp((event.clientX - rect.left) / rect.width, 0, 1),
      clamp((event.clientY - rect.top) / rect.height, 0, 1),
    ];
    ui.begin();
    if (c.zone === 'pen') {
      (c.polygon ??= []).push(point(e));
      updateMaskPad(c);
      ui.light();
      return;
    }
    const stroke = { size: c.diameter ?? 10, points: [point(e)] };
    (c.strokes ??= []).push(stroke);
    const update = () => {
      updateMaskPad(c);
      ui.preview();
    };
    update();
    drag(
      e,
      (event) => {
        const [x, y] = point(event);
        const [a, b] = stroke.points.at(-1);
        if (Math.hypot(x - a, y - b) > 0.004) {
          stroke.points.push([x, y]);
          update();
        }
      },
      () => ui.light(),
    );
  });
}

export function updateMaskPad(c) {
  const pad = $('maskPad');
  if (!pad) return;
  const ctx = pad.getContext('2d');
  paintMask(ctx, c);
  if (c.zone === 'pen') {
    ctx.fillStyle = '#43d7c3';
    ctx.strokeStyle = '#43d7c3';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const [x, y] of c.polygon || []) {
      ctx.lineTo(x * pad.width, y * pad.height);
      ctx.fillRect(x * pad.width - 6, y * pad.height - 6, 12, 12);
    }
    ctx.stroke();
  }
}
