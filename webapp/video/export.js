import {
  Output,
  CanvasSource,
  AudioBufferSource,
  canEncodeAudio,
  canEncodeVideo,
  WebMOutputFormat,
  Mp4OutputFormat,
  MovOutputFormat,
  BufferTarget,
  StreamTarget,
} from '../vendor/mediabunny/mediabunny.min.mjs';
import { outputSize, range } from './timeline.js';
import { mixAudio, sampleRate, hasAudio } from './media.js';
import { Renderer, canvasOf } from './render.js';

export const formats = {
  mp4: { format: Mp4OutputFormat, video: 'avc', audio: 'aac', mime: 'video/mp4' },
  webm: { format: WebMOutputFormat, video: 'vp9', audio: 'opus', mime: 'video/webm' },
  mov: { format: MovOutputFormat, video: 'avc', audio: 'pcm-s16', mime: 'video/quicktime' },
};

export async function encode(project, media, { ext, edge, fps, quality, sound, handle, signal, progress }) {
  const [from, to] = range(project),
    duration = to - from;
  if (duration <= 0) throw new Error('Chọn lại vùng xuất I / O.');
  const [width, height] = outputSize(project.ratio, edge);
  const spec = formats[ext];
  const audio = sound && hasAudio(project.clips, media);
  const bitrate = Math.round(Math.max(500000, width * height * fps * quality));
  if (!(await canEncodeVideo(spec.video, { width, height, frameRate: fps, bitrate }))) {
    throw new Error('Máy không hỗ trợ cấu hình này. Thử WebM 720p, 30 fps trên Chrome hoặc Edge qua HTTPS.');
  }
  if (audio && !(await canEncodeAudio(spec.audio, { numberOfChannels: 2, sampleRate }))) {
    throw new Error('Máy không mã hóa được âm thanh ' + spec.audio.toUpperCase() + '. Thử WebM hoặc MOV.');
  }
  const renderer = new Renderer(media);
  const canvas = canvasOf(width, height);
  const ctx = canvas.getContext('2d', { alpha: false });
  const writer = handle ? await handle.createWritable() : null;
  let output;
  try {
    // Own the file transaction so cancel never commits an incomplete export.
    const target = writer
      ? new StreamTarget(
          new WritableStream({
            write: (chunk) => writer.write(chunk),
          }),
          { chunked: true },
        )
      : new BufferTarget();
    output = new Output({ format: new spec.format(), target });
    const video = new CanvasSource(canvas, { codec: spec.video, bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(video, { frameRate: fps });
    const track = audio ? new AudioBufferSource({ codec: spec.audio, bitrate: 192000 }) : null;
    if (track) output.addAudioTrack(track);
    await output.start();
    const total = Math.ceil(duration * fps - 1e-7);
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      if (track && i % fps === 0) {
        const count = Math.min(sampleRate, Math.round((duration - i / fps) * sampleRate));
        if (count > 0) await track.add(await mixAudio(project.clips, media, from + i / fps, count));
      }
      const frame = await renderer.render(project, from + i / fps, edge);
      ctx.drawImage(frame, 0, 0);
      await video.add(i / fps, Math.min(1 / fps, duration - i / fps));
      progress((i + 1) / total);
      if (i % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    if (writer) await writer.close();
    else return new Blob([target.buffer], { type: spec.mime });
  } catch (err) {
    if (output?.state === 'started') await output.cancel().catch(() => {});
    await writer?.abort().catch(() => {});
    throw err;
  } finally {
    await renderer.close();
  }
}
