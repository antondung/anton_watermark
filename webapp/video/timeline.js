export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const uid = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
export const end = (c) => c.start + c.duration;
export const lengthOf = (clips) => clips.reduce((t, c) => Math.max(t, end(c)), 0);
export const active = (c, t) => t >= c.start && t < end(c);
export const byLayer = (a, b) => a.track - b.track || a.start - b.start;
export const sourceTime = (c, t) => c.offset + (c.reverse ? c.duration - t : t) * c.speed;
export const minClip = 0.05;
export const timecode = (seconds, precise = true) => {
  const n = Math.max(0, Math.round(seconds * 100));
  const pad = (x) => String(x).padStart(2, '0');
  return pad(Math.floor(n / 6000)) + ':' + pad(Math.floor(n / 100) % 60) + (precise ? '.' + pad(n % 100) : '');
};

export function newProject() {
  return {
    name: 'Dự án mới',
    clips: [],
    ratio: '16:9',
    background: '#000000',
    snap: true,
    magnet: true,
    hover: false,
    layout: {},
    marks: [null, null],
    sequence: 1,
    others: {},
  };
}

export function newClip(kind, start, duration, track, props = {}) {
  return {
    id: uid(),
    kind,
    start,
    duration,
    track,
    offset: 0,
    speed: 1,
    reverse: false,
    x: 50,
    y: 50,
    scale: 100,
    rotate: 0,
    opacity: 100,
    volume: 100,
    keys: {},
    fadeIn: 0,
    fadeOut: 0,
    enter: 'fade',
    exit: 'fade',
    ...props,
  };
}

export function copyClip(c) {
  const result = structuredClone(c);
  result.id = uid();
  delete result.link;
  if (c.children) result.children = c.children.map(copyClip);
  return result;
}

export function valueAt(c, key, t) {
  const keys = c.keys[key];
  if (!keys?.length) return c[key] ?? 0;
  const idx = keys.findIndex((k) => k.t >= t);
  if (idx < 0) return keys.at(-1).v;
  if (idx === 0) return keys[0].v;
  const a = keys[idx - 1],
    b = keys[idx];
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

export function keyAt(c, key, t) {
  return c.keys[key]?.find((k) => Math.abs(k.t - t) < 0.001);
}

export function setValue(c, key, t, value, addKey = false) {
  if (!addKey && !c.keys[key]?.length) {
    c[key] = value;
    return;
  }
  const existing = keyAt(c, key, t);
  if (existing) existing.v = value;
  else {
    const points = (c.keys[key] ??= []);
    points.push({ t, v: value });
    points.sort((a, b) => a.t - b.t);
  }
}

export function resolved(c, t) {
  if (!Object.keys(c.keys).length) return c;
  const frame = { ...c };
  for (const k in c.keys) frame[k] = valueAt(c, k, t);
  return frame;
}

// All edit times are seconds. offset points to the lower source bound even when reversed.
export function slice(c, from, to) {
  const next = { ...c, start: c.start + from, duration: to - from, keys: {} };
  if (c.words) next.words = c.words.map((w) => ({ ...w, start: w.start - from, end: w.end - from }));
  if (['video', 'audio', 'group'].includes(c.kind)) {
    next.offset = c.offset + (c.reverse ? c.duration - to : from) * c.speed;
  }
  for (const [key, keys] of Object.entries(c.keys)) {
    const inner = keys.filter((k) => k.t > from && k.t < to).map((k) => ({ ...k, t: k.t - from }));
    next.keys[key] = [{ t: 0, v: valueAt(c, key, from) }, ...inner, { t: next.duration, v: valueAt(c, key, to) }];
  }
  return next;
}

export function trim(c, side, time, sourceDuration = Infinity) {
  const availableLeft = (c.reverse ? sourceDuration - c.offset - c.duration * c.speed : c.offset) / c.speed;
  const availableRight = (c.reverse ? c.offset + c.duration * c.speed : sourceDuration - c.offset) / c.speed;
  const still = ['image', 'text'].includes(c.kind);
  if (side === 'left') {
    const left = clamp(time - c.start, still ? -c.start : Math.max(-c.start, -availableLeft), c.duration - minClip);
    return slice(c, left, c.duration);
  }
  return slice(c, 0, clamp(time - c.start, minClip, still ? Infinity : availableRight));
}

export function split(c, time) {
  const at = time - c.start;
  if (at < minClip || c.duration - at < minClip) return [c];
  const left = slice(c, 0, at),
    right = copyClip(slice(c, at, c.duration));
  left.fadeOut = right.fadeIn = 0;
  return [left, right];
}

export function setSpeed(c, speed) {
  const factor = c.speed / speed;
  c.duration *= factor;
  c.speed = speed;
  for (const keys of Object.values(c.keys)) for (const k of keys) k.t *= factor;
}

export function compound(clips) {
  const start = Math.min(...clips.map((c) => c.start));
  const track = Math.max(...clips.map((c) => c.track), 1);
  return newClip('group', start, lengthOf(clips) - start, track, {
    name: 'Clip ghép',
    children: clips.map((c) => ({ ...c, start: c.start - start })),
  });
}

export function snap(time, anchors, tolerance) {
  const best = anchors.reduce((a, b) => (Math.abs(a - time) <= Math.abs(b - time) ? a : b), Infinity);
  return Math.abs(best - time) <= tolerance ? best : time;
}

export function outputSize(ratio, longEdge) {
  const [x, y] = ratio.split(':').map(Number);
  const scale = longEdge / Math.max(x, y);
  return [x, y].map((n) => Math.max(2, Math.round((n * scale) / 2) * 2));
}

export function range(project) {
  const total = lengthOf(project.clips);
  const [a, b] = project.marks;
  return [clamp(a ?? 0, 0, total), clamp(b ?? total, 0, total)];
}

export function switchSequence(project, id) {
  const { clips, marks, ratio, background, sequence, others } = project;
  const target = others[id] || { clips: [], marks: [null, null], ratio, background };
  others[sequence] = { clips, marks, ratio, background };
  delete others[id];
  Object.assign(project, target, { sequence: id });
}

export function parseSrt(data) {
  const cues = [];
  const sec = (s) =>
    s
      .replace(',', '.')
      .split(':')
      .reduce((v, n) => v * 60 + Number(n), 0);
  for (const block of data
    .replaceAll('\r', '')
    .trim()
    .split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((s) => s.includes('-->'));
    const match = lines[i]?.match(/(\d+:\d\d:\d\d[,.]\d+)\s*-->\s*(\d+:\d\d:\d\d[,.]\d+)/);
    if (!match) continue;
    const text = lines
      .slice(i + 1)
      .join('\n')
      .replace(/<\/?[ibu]>/gi, '')
      .trim();
    const start = sec(match[1]),
      duration = sec(match[2]) - start;
    if (duration >= minClip && text) cues.push({ start, duration, text });
  }
  return cues;
}

export function toSrt(clips) {
  const stamp = (t) => {
    const ms = Math.round(t * 1000);
    return new Date(ms).toISOString().slice(11, 23).replace('.', ',');
  };
  return clips
    .filter((c) => c.kind === 'text' && c.text.trim())
    .sort((a, b) => a.start - b.start)
    .map((c, i) => [i + 1, stamp(c.start) + ' --> ' + stamp(end(c)), c.text].join('\n'))
    .join('\n\n');
}
