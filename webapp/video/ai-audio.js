import { mixAudio, sampleRate } from './media.js';
import { clamp, end, newClip } from './timeline.js';

export const endpoint = '/api/video-ai';

export function pcm16(buffer) {
  const samples = new Int16Array(buffer.length * 2);
  const l = buffer.getChannelData(0),
    r = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);
  for (let i = 0; i < buffer.length; i++) {
    samples[2 * i] = clamp(Math.round(l[i] * 32768), -32768, 32767);
    samples[2 * i + 1] = clamp(Math.round(r[i] * 32768), -32768, 32767);
  }
  return samples;
}

export async function renderInput({ clips, media, start, duration }, signal, progress) {
  const frames = Math.round(duration * sampleRate);
  const chunks = [];
  for (let i = 0; i < frames; i += sampleRate * 4) {
    signal.throwIfAborted();
    const size = Math.min(sampleRate * 4, frames - i);
    const audio = await mixAudio(clips, media, start + i / sampleRate, size);
    chunks.push(pcm16(audio));
    progress((i + size) / frames);
  }
  return new Blob(chunks, { type: 'application/octet-stream' });
}

export function wavPreview(pcm) {
  const bytes = new ArrayBuffer(44),
    view = new DataView(bytes);
  const text = (at, s) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + pcm.size, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, pcm.size, true);
  return new Blob([bytes, pcm], { type: 'audio/wav' });
}

// Read newline-delimited progress up to the final manifest, then stream raw WAV bytes.
export async function readAIResponse(response, progress) {
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let pending = '',
    manifest;
  const parts = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      let offset = 0;
      while (!manifest && offset < value.length) {
        const lf = value.indexOf(10, offset);
        const bytes = value.subarray(offset, lf < 0 ? value.length : lf);
        pending += decoder.decode(bytes, { stream: lf < 0 });
        offset = lf < 0 ? value.length : lf + 1;
        if (lf < 0) break;
        const message = JSON.parse(pending);
        pending = '';
        if (message.error) throw new Error(message.error);
        if (message.done) manifest = message;
        else progress(message.progress);
      }
      if (offset < value.length) parts.push(value.subarray(offset));
    }
  } finally {
    reader.releaseLock();
  }
  if (!manifest) throw new Error('Mất kết nối với máy xử lý AI.');
  const buffer = new Blob(parts);
  let offset = 0;
  const files = {};
  for (const { id, size } of manifest.files) {
    files[id] = buffer.slice(offset, offset + size, 'audio/wav');
    offset += size;
  }
  if (offset !== buffer.size) throw new Error('Chưa nhận đủ âm thanh. Hãy thử lại.');
  return { ...manifest, files };
}

async function inferWeb(headers, pcm, signal, progress, secret) {
  const request = async (op, custom = {}, body, raw = false) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      cache: 'no-store',
      signal: op === 'stop' ? undefined : signal,
      headers: { 'Content-Type': 'application/octet-stream', 'X-AI-Op': op, ...custom },
      body,
    });
    if (raw && response.ok) return response.blob();
    const data = await response.json().catch(() => ({ error: 'Máy chủ AI không phản hồi. Hãy kiểm tra kết nối.' }));
    if (!response.ok || data.error) throw new Error(data.error || 'Máy chủ AI chưa sẵn sàng.');
    return data;
  };
  const { id, chunk } = await request('start', {
    ...headers,
    'X-AI-Size': String(pcm.size),
    'X-AI-Key': btoa(String.fromCharCode(...new TextEncoder().encode(secret))),
  });
  const job = { 'X-AI-Id': id };
  try {
    for (let i = 0; i < pcm.size; i += chunk) {
      const part = pcm.slice(i, i + chunk);
      await request('upload', { ...job, 'X-AI-Offset': String(i), 'X-AI-Bytes': String(part.size) }, part);
      progress(Math.round((10 * (i + part.size)) / pcm.size));
    }
    let result;
    do {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      result = await request('status', job);
      progress(Math.round(10 + (result.progress ?? 100) * 0.8));
    } while (!result.done);
    const files = {};
    for (const { id: file, size } of result.files) {
      const parts = [];
      for (let i = 0; i < size; i += chunk)
        parts.push(
          await request('download', { ...job, 'X-AI-File': file, 'X-AI-Offset': String(i) }, undefined, true),
        );
      files[file] = new Blob(parts, { type: 'audio/wav' });
      if (files[file].size !== size) throw new Error('Tệp tải về không đầy đủ.');
    }
    return { ...result, files };
  } finally {
    await request('stop', job).catch(() => {});
  }
}

export async function infer(options, pcm, signal, progress, remote = false, secret = '') {
  const bytes = new TextEncoder().encode(JSON.stringify(options));
  const headers = { 'X-Video-AI': btoa(String.fromCharCode(...bytes)) };
  if (remote) return inferWeb(headers, pcm, signal, progress, secret);
  const response = await fetch(endpoint, { method: 'POST', headers, body: pcm, signal, cache: 'no-store' });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || 'Không kết nối được AI. Hãy chạy lại ứng dụng bằng node server.mjs.');
  }
  return readAIResponse(response, progress);
}

// Preserve source word timing when applying or exporting captions after trimming.
export function captionClips(words, start, duration, maxChars = 38, highlight = false) {
  const clips = [];
  let group = [];
  const join = (items) =>
    items
      .map((w) => w.text)
      .join('')
      .trim();
  const flush = () => {
    if (!group.length) return;
    const t = group[0].start;
    const last = Math.min(duration, Math.max(t + 0.12, group.at(-1).end));
    if (last > t) {
      const text = join(group);
      const clip = newClip('text', start + t, last - t, 3, {
        text,
        y: 86,
        font: 'Arial',
        fontSize: 5,
        color: '#ffffff',
        bold: true,
        outline: true,
        box: true,
        caption: true,
      });
      if (highlight) {
        clip.timedText = text;
        clip.words = group.map((w) => ({ text: w.text, start: w.start - t, end: w.end - t }));
      }
      clips.push(clip);
    }
    group = [];
  };
  for (const word of words) {
    if (!word.text.trim() || word.start >= duration) continue;
    if (
      group.length &&
      (join([...group, word]).length > maxChars ||
        word.start - group.at(-1).end > 0.55 ||
        word.end - group[0].start > 4.5)
    )
      flush();
    group.push(word);
    if (/[.!?。！？]$/u.test(word.text)) flush();
  }
  flush();
  clips.forEach((c, i) => {
    const next = clips[i + 1];
    c.duration = Math.min(c.duration + 0.15, (next?.start ?? start + duration) - c.start);
  });
  return clips.filter((c) => c.duration >= 0.05);
}

export function emptyTrack(clips, start, duration, kind) {
  const ids = kind === 'audio' ? [0, -1, -2, -3, -4, -5, -6, -7] : [3, 4, 5, 6, 7, 8, 2];
  const available = ids.find(
    (n) => !clips.some((c) => c.track === n && end(c) > start && c.start < start + duration),
  );
  if (available == null)
    throw new Error('Không còn rãnh trống trong đoạn này. Hãy chuyển bớt clip sang dòng khác.');
  return available;
}
