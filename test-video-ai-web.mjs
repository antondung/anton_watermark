import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

process.env.VIDEO_AI_KEY = randomUUID();
delete process.env.VIDEO_AI_PUBLIC;
const { handleVideoAI } = await import('./video-ai/api.mjs');
const { infer } = await import('./webapp/video/ai-audio.js');
// Simulate HTTPS termination on this computer. No network calls to the live site.
const server = http
  .createServer((req, res) => {
    req.headers.host = 'anton.duwn.id.vn';
    req.headers.origin = 'https://anton.duwn.id.vn';
    req.headers['x-forwarded-proto'] = 'https';
    handleVideoAI(req, res).catch((err) => {
      console.error(err);
      res.destroy();
    });
  })
  .listen(0, '127.0.0.1');
await once(server, 'listening');
const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => realFetch('http://127.0.0.1:' + server.address().port + url, options);
try {
  const status = await (await fetch('/api/video-ai')).json();
  assert(status.ready && status.remote && status.locked);
  assert(status.voices.length >= 4);
  const signal = new AbortController().signal;
  const request = {
    task: 'speak',
    voice: status.voices[0].id,
    text: 'Chào mừng các bạn đến với chương trình hôm nay.',
    speed: 1,
  };
  const empty = new Blob([new Uint8Array(4)]);
  const call = (opts, blob, key = process.env.VIDEO_AI_KEY) => infer(opts, blob, signal, () => {}, true, key);
  await assert.rejects(call(request, empty, 'wrong'), /Mã AI/);
  const result = await call(request, empty);
  assert(result.files.speech.size > 10000);
  console.log('HTTPS voice', request.voice, result.files.speech.size);
  const silent = await call({ task: 'captions', language: 'vi' }, new Blob([new Uint8Array(48000 * 4 * 45)]));
  assert.deepEqual(silent.words, []);
  console.log('Chunked HTTPS upload passed');
} finally {
  globalThis.fetch = realFetch;
  server.close();
}
