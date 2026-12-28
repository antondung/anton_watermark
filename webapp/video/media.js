import {
  Input,
  ALL_FORMATS,
  BlobSource,
  CanvasSink,
  AudioBufferSink,
} from '../vendor/mediabunny/mediabunny.min.mjs';
import { uid, clamp, end, sourceTime, valueAt } from './timeline.js';

function thumbnail(source) {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 108;
  const scale = Math.max(192 / source.width, 108 / source.height);
  const w = source.width * scale,
    h = source.height * scale;
  canvas.getContext('2d').drawImage(source, (192 - w) / 2, (108 - h) / 2, w, h);
  return canvas.toDataURL('image/webp', 0.75);
}

export async function readMedia(file, id = uid()) {
  const item = { id, file, name: file.name, duration: 5 };
  if (file.type.startsWith('image/') || /\.(jpg|png|webp|jpeg|avif)$/i.test(file.name)) {
    item.kind = 'image';
    item.image = await createImageBitmap(file);
    item.width = item.image.width;
    item.height = item.image.height;
    item.thumb = thumbnail(item.image);
    return item;
  }
  if (!window.isSecureContext) throw new Error('Mở ứng dụng qua HTTPS hoặc localhost để đọc video và âm thanh.');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (!audio && !video) throw new Error('Không tìm thấy hình hoặc âm thanh.');
    if (video && !(await video.canDecode()))
      throw new Error('Máy không giải mã được video. Thử MP4 H.264 hoặc WebM.');
    if (audio && !(await audio.canDecode())) throw new Error('Máy không giải mã được âm thanh của tệp này.');
    item.input = input;
    item.kind = video ? 'video' : 'audio';
    item.origin = await (video || audio).getFirstTimestamp();
    item.duration = (await (video || audio).computeDuration()) - item.origin;
    if (!Number.isFinite(item.duration) || item.duration <= 0) throw new Error('Không xác định được thời lượng.');
    if (audio) item.audio = new AudioBufferSink(audio);
    if (video) {
      item.video = video;
      item.width = await video.getDisplayWidth();
      item.height = await video.getDisplayHeight();
      const first = await new CanvasSink(video, { width: 256, alpha: true }).getCanvas(
        item.origin + Math.min(0.1, item.duration * 0.25),
      );
      if (!first) throw new Error('Không thể đọc khung hình đầu tiên.');
      item.thumb = thumbnail(first.canvas);
    }
    return item;
  } catch (err) {
    input.dispose();
    throw err;
  }
}

// Keep one look-ahead frame per active clip. A cut or backwards seek starts a new decoder.
export class Frames {
  constructor() {
    this.cursors = new Map();
  }

  async get(c, media, t, edge) {
    if (media.image) return media.image;
    const time =
      media.origin + clamp(sourceTime(c, t) - (c.reverse ? 0.0001 : 0), 0, Math.max(0, media.duration - 0.0001));
    const width = Math.min(media.width, Math.ceil((edge * media.width) / Math.max(media.width, media.height)));
    let cursor = this.cursors.get(c.id);
    if (
      !cursor ||
      cursor.width !== width ||
      time < cursor.frame.timestamp - 1e-6 ||
      time > cursor.frame.timestamp + 0.6
    ) {
      await cursor?.iter.return();
      this.cursors.delete(c.id);
      const sink = new CanvasSink(media.video, { width, alpha: true, poolSize: 3 });
      const iter = sink.canvases(time);
      const frame = (await iter.next()).value;
      if (!frame) throw new Error('Không đọc được khung hình của ' + media.name);
      cursor = { iter, frame, width };
      this.cursors.set(c.id, cursor);
    }
    cursor.used = true;
    while (!cursor.done) {
      if (!cursor.next) {
        const next = await cursor.iter.next();
        cursor.done = next.done;
        cursor.next = next.value;
      }
      if (!cursor.next || cursor.next.timestamp > time + 1e-6) break;
      cursor.frame = cursor.next;
      cursor.next = null;
    }
    return cursor.frame.canvas;
  }

  async release(all = false) {
    for (const [id, cursor] of this.cursors) {
      if (all || !cursor.used) {
        this.cursors.delete(id);
        await cursor.iter.return();
      } else cursor.used = false;
    }
  }
}

export const sampleRate = 48000;

// Downsample to peak values only. Long recordings are analyzed on demand.
export async function waveform(m) {
  const bins = new Float32Array(Math.min(12000, Math.ceil(m.duration * 60)));
  for await (const { buffer, timestamp } of m.audio.buffers(m.origin, m.origin + m.duration)) {
    const samples = buffer.getChannelData(0);
    for (let j = 0; j < samples.length; j += 4) {
      const bin = Math.floor(((timestamp - m.origin + j / buffer.sampleRate) / m.duration) * bins.length);
      if (bin >= 0 && bin < bins.length) bins[bin] = Math.max(bins[bin], Math.abs(samples[j]));
    }
  }
  return bins;
}
export function hasAudio(clips, media) {
  return clips.some((c) => !c.mute && (c.children ? hasAudio(c.children, media) : !!media.get(c.media)?.audio));
}

export function envelope(c, t) {
  return Math.min(
    1,
    c.fadeIn ? clamp(t / c.fadeIn, 0, 1) : 1,
    c.fadeOut ? clamp((c.duration - t) / c.fadeOut, 0, 1) : 1,
  );
}

// Mix only the requested time slice, never expand an entire recording to PCM.
export async function mixAudio(clips, media, from, count) {
  const result = new AudioBuffer({ numberOfChannels: 2, sampleRate, length: count });
  const left = result.getChannelData(0),
    right = result.getChannelData(1);
  async function mix(list, origin, begin, finish, parentGain) {
    for (const c of list) {
      if (c.mute) continue;
      const start = origin + c.start;
      const a = Math.max(start, begin),
        b = Math.min(origin + end(c), finish);
      if (a >= b) continue;
      const gain = (time) =>
        parentGain(time) * valueAt(c, 'volume', time - start) * 0.01 * envelope(c, time - start);
      if (c.children) {
        await mix(c.children, start - c.offset, a, b, gain);
        continue;
      }
      const m = media.get(c.media);
      if (!m?.audio) continue;
      const sa = sourceTime(c, a - start) + m.origin,
        sb = sourceTime(c, b - start) + m.origin;
      const speed = c.reverse ? -c.speed : c.speed;
      const first = Math.max(0, Math.ceil((a - from) * sampleRate - 1e-6));
      const last = Math.min(count, Math.ceil((b - from) * sampleRate - 1e-6));
      // Prime a soft noise gate with a short pre-roll at each chunk boundary.
      let level = 0;
      for await (const { buffer, timestamp, duration } of m.audio.buffers(
        Math.min(sa, sb) - 0.1,
        Math.max(sa, sb) + 0.05,
      )) {
        const l = buffer.getChannelData(0),
          r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
        let gate;
        if (c.denoise) {
          gate = new Float32Array(l.length);
          const attack = 1 - Math.exp(-1 / (buffer.sampleRate * 0.002));
          const release = 1 - Math.exp(-1 / (buffer.sampleRate * 0.06));
          for (let j = 0; j < l.length; j++) {
            const amp = Math.max(Math.abs(l[j]), Math.abs(r[j]));
            level += (amp - level) * (amp > level ? attack : release);
            gate[j] = 0.08 + 0.92 * clamp((level - 0.005) / 0.016, 0, 1);
          }
        }
        const i0 = ((timestamp - sa) / speed + a - from) * sampleRate;
        const i1 = i0 + (duration * sampleRate) / speed;
        const stop = Math.min(last, Math.ceil(Math.max(i0, i1)) + 1);
        for (let i = Math.max(first, Math.floor(Math.min(i0, i1)) - 1); i < stop; ++i) {
          const index = ((i - i0) * speed * buffer.sampleRate) / sampleRate;
          if (index < -1e-6 || index >= buffer.length - 1e-6) continue;
          const j = Math.max(0, Math.floor(index)),
            k = Math.min(j + 1, l.length - 1);
          let x = l[j] + (l[k] - l[j]) * (index - j),
            y = r[j] + (r[k] - r[j]) * (index - j);
          if (c.channel === 'center') x = y = (x + y) / 2;
          if (c.channel === 'side') x = y = (x - y) / 2;
          const amp = gain(from + i / sampleRate) * (gate?.[j] ?? 1);
          left[i] += x * amp;
          right[i] += y * amp;
        }
      }
    }
  }
  await mix(clips, 0, from, from + count / sampleRate, () => 1);
  for (let i = 0; i < count; i++) {
    left[i] = clamp(left[i], -1, 1);
    right[i] = clamp(right[i], -1, 1);
  }
  return result;
}

export async function normalizedGain(c, media) {
  let energy = 0,
    peak = 0,
    count = 0;
  const start = media.origin + c.offset;
  for await (const { buffer } of media.audio.buffers(start, start + c.duration * c.speed)) {
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      const data = buffer.getChannelData(i);
      for (const x of data) {
        energy += x * x;
        peak = Math.max(peak, Math.abs(x));
      }
      count += data.length;
    }
  }
  if (!energy) throw new Error('Clip không có tín hiệu âm thanh.');
  return Math.round(100 * Math.min(3, 0.96 / peak, 0.126 / Math.sqrt(energy / count)));
}
