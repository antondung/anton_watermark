import { active, byLayer, clamp, outputSize, resolved } from './timeline.js';
import { processor, needsGrade } from './grade.js';
import { Frames } from './media.js';
import { prepareDesignLayers } from '../design-renderer.js';

export function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function title(ctx, c, w, h, time) {
  const size = (c.fontSize * Math.min(w, h)) / 100;
  ctx.font = (c.italic ? 'italic ' : '') + (c.bold ? '700 ' : '') + size + 'px "' + c.font + '", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = c.text.split('\n');
  const max = 0.92 * w,
    lh = size * 1.28;
  const width = Math.min(max, Math.max(...lines.map((line) => ctx.measureText(line).width)));
  if (c.box) {
    ctx.fillStyle = '#000000aa';
    ctx.fillRect(-width / 2 - size * 0.3, (-lh * lines.length) / 2, width + size * 0.6, lh * lines.length);
  }
  ctx.fillStyle = c.color;
  ctx.strokeStyle = c.strokeColor || '#14171b';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.09;
  if (c.shadow) {
    ctx.shadowColor = '#000b';
    ctx.shadowBlur = size * 0.14;
    ctx.shadowOffsetY = size * 0.05;
  }
  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * lh;
    if (c.outline) ctx.strokeText(line, 0, y, max);
    ctx.fillText(line, 0, y, max);
    if (c.words && c.timedText === c.text && lines.length === 1) {
      const i = c.words.findIndex((word) => word.start <= time && time < word.end);
      if (i >= 0) {
        const prefix = c.words
          .slice(0, i)
          .map((word) => word.text)
          .join('')
          .trimStart();
        const scale = max / Math.max(max, ctx.measureText(line).width);
        ctx.save();
        ctx.scale(scale, 1);
        ctx.textAlign = 'left';
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#ffe363';
        const part = i ? c.words[i].text : c.words[i].text.trimStart();
        ctx.fillText(part, ctx.measureText(prefix).width - width / (2 * scale), y);
        ctx.restore();
      }
    }
  });
}

function animate(ctx, c, t, w) {
  const phase = clamp(t / c.duration, 0, 1);
  if (c.combo) {
    const zoom =
      c.combo === 'push'
        ? 1 + 0.18 * phase
        : c.combo === 'pull'
          ? 1.18 - 0.18 * phase
          : c.combo === 'pulse'
            ? 1.04 - 0.04 * Math.cos(phase * 4 * Math.PI)
            : 1;
    ctx.scale(zoom, zoom);
    if (c.combo === 'float') ctx.translate((phase - 0.5) * 0.12 * w, 0);
    if (c.combo === 'swing') ctx.rotate(Math.sin(phase * 4 * Math.PI) * 0.06);
  }
  const a = c.fadeIn ? clamp(t / c.fadeIn, 0, 1) : 1;
  const b = c.fadeOut ? clamp((c.duration - t) / c.fadeOut, 0, 1) : 1;
  ctx.globalAlpha = clamp(c.opacity / 100, 0, 1);
  for (const [mode, p, dir] of [
    [c.enter, a, -1],
    [c.exit, b, 1],
  ]) {
    if (p >= 1) continue;
    if (mode === 'slide') ctx.translate(dir * w * (1 - p) ** 2, 0);
    else if (mode === 'wipe') {
      ctx.beginPath();
      ctx.rect(-w / 2, -w * 3, w * p, w * 6);
      ctx.clip();
    } else if (mode === 'zoom') {
      const zoom = 0.6 + 0.4 * p;
      ctx.scale(zoom, zoom);
      ctx.globalAlpha *= p;
    } else ctx.globalAlpha *= p;
  }
}

// Render in layer order into a back buffer so seeking never displays a partially drawn frame.
export class Renderer {
  constructor(media) {
    this.media = media;
    this.frames = new Frames();
    this.layers = [];
  }

  async render(project, time, edge, clips = project.clips) {
    const [w, h] = outputSize(project.ratio, edge);
    const layer = async (items, at, depth) => {
      const target = (this.layers[depth] ??= canvasOf(w, h));
      if (target.width !== w || target.height !== h) {
        target.width = w;
        target.height = h;
      }
      const ctx = target.getContext('2d');
      if (!depth) {
        ctx.fillStyle = project.background;
        ctx.fillRect(0, 0, w, h);
      } else ctx.clearRect(0, 0, w, h);
      for (const clip of items.filter((c) => c.kind !== 'audio' && active(c, at)).sort(byLayer)) {
        const t = at - clip.start;
        const c = resolved(clip, t);
        if (c.kind === 'text' && c.font?.startsWith('font_')) await prepareDesignLayers([c]);
        let source;
        if (c.children) source = await layer(c.children, c.offset + t, depth + 1);
        else if (c.kind !== 'text') source = await this.frames.get(c, this.media.get(c.media), t, edge);
        let width, height;
        if (source) {
          this.onSource?.(clip, source, t);
          const factor = (c.fill ? Math.max : Math.min)(w / source.width, h / source.height);
          width = source.width * factor;
          height = source.height * factor;
          if (needsGrade(c)) {
            if (!processor.init()) throw new Error('Chỉnh màu cần WebGL 2. Hãy bật tăng tốc đồ họa.');
            const s = Math.min(1, edge / Math.max(source.width, source.height));
            source = await processor.render(source, source.width * s, source.height * s, c);
          }
        }
        ctx.save();
        ctx.globalCompositeOperation = c.blend || 'source-over';
        ctx.translate((w * c.x) / 100, (h * c.y) / 100);
        animate(ctx, c, t, w);
        ctx.rotate((c.rotate * Math.PI) / 180);
        ctx.scale((c.scale / 100) * (c.flip ? -1 : 1), c.scale / 100);
        if (source) {
          if (c.mask) {
            const mw = (width * (c.maskW ?? 80)) / 200,
              mh = (height * (c.maskH ?? 80)) / 200;
            ctx.beginPath();
            if (c.mask === 'oval') ctx.ellipse(0, 0, mw, mh, 0, 0, Math.PI * 2);
            else ctx.rect(-mw, -mh, mw * 2, mh * 2);
            ctx.clip();
          }
          ctx.drawImage(source, -width / 2, -height / 2, width, height);
        } else title(ctx, c, w, h, t);
        ctx.restore();
      }
      return target;
    };
    try {
      return await layer(clips, time, 0);
    } finally {
      await this.frames.release();
    }
  }

  async close() {
    await this.frames.release(true);
    this.layers.length = 0;
  }
}
