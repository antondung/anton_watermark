import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { captionClips, emptyTrack, pcm16, wavPreview, readAIResponse } from './webapp/video/ai-audio.js';
import { newClip, split, end, toSrt } from './webapp/video/timeline.js';
import { handleVideoAI } from './video-ai/api.mjs';

const channels = [new Float32Array([0.5, -2, 0]), new Float32Array([1, -0.5, 0.125])];
const pcm = pcm16({ numberOfChannels: 2, length: 3, getChannelData: (i) => channels[i] });
assert.deepEqual([...pcm], [16384, 32767, -32768, -16384, 0, 4096]);
const wav = wavPreview(new Blob([pcm]));
const header = Buffer.from(await wav.arrayBuffer());
assert.equal(header.toString('ascii', 0, 4), 'RIFF');
assert.equal(header.readUInt32LE(24), 48000);
assert.equal(header.readUInt32LE(40), 12);
const captions = captionClips(
  [
    { text: ' Xin', start: 0, end: 0.25 },
    { text: ' chào!', start: 0.25, end: 0.8 },
    { text: ' Chúng', start: 1, end: 1.3 },
    { text: ' ta', start: 1.3, end: 1.5 },
    { text: ' cùng', start: 2.5, end: 2.8 },
    { text: ' đi.', start: 2.8, end: 3.5 },
  ],
  7,
  3,
  30,
  true,
);
assert.deepEqual(
  captions.map((c) => c.text),
  ['Xin chào!', 'Chúng ta', 'cùng đi.'],
);
assert.equal(captions[1].start, 8);
assert.equal(end(captions[2]), 10);
assert.equal(captions[1].words[0].start, 0);
const [, right] = split(captions[0], 7.25);
assert.equal(right.words[1].start, 0);
assert.match(toSrt(captions), /00:00:07,000 --> 00:00:07,950/);
assert.equal(emptyTrack(captions, 7, 3, 'text'), 4);
assert.equal(emptyTrack([newClip('audio', 7, 3, 0)], 10, 1, 'audio'), 0);
assert.equal(emptyTrack([newClip('audio', 7, 3, 0)], 9, 1, 'audio'), -1);
const message = Buffer.concat([
  Buffer.from(
    '{"progress":17}\n{"done":true,"label":"Giọng","files":[{"id":"vocals","size":3},{"id":"backing","size":2}]}\n',
  ),
  Buffer.from([10, 0, 255, 3, 10]),
]);
for (const width of [1, 7, 20, 4096]) {
  const chunks = new ReadableStream({
    start(controller) {
      for (let i = 0; i < message.length; i += width) controller.enqueue(message.subarray(i, i + width));
      controller.close();
    },
  });
  const result = await readAIResponse(new Response(chunks), (p) => assert.equal(p, 17));
  assert.equal(result.label, 'Giọng');
  assert.deepEqual([...new Uint8Array(await result.files.vocals.arrayBuffer())], [10, 0, 255]);
  assert.deepEqual([...new Uint8Array(await result.files.backing.arrayBuffer())], [3, 10]);
}
await assert.rejects(
  readAIResponse(new Response('{"error":"Hết chỗ"}\n'), () => {}),
  /Hết chỗ/,
);
const testServer = http.createServer(handleVideoAI).listen(0, '127.0.0.1');
await once(testServer, 'listening');
try {
  const origin = 'http://127.0.0.1:' + testServer.address().port;
  const status = await fetch(origin);
  assert.equal(status.headers.get('cache-control'), 'no-store');
  assert.equal(typeof (await status.json()).ready, 'boolean');
  assert.equal((await fetch(origin, { headers: { origin: 'https://unrelated.example' } })).status, 403);
  const send = (data, bytes = 48000 * 4 * 3) =>
    fetch(origin, {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/octet-stream',
        'X-Video-AI': Buffer.from(JSON.stringify(data)).toString('base64'),
      },
      body: Buffer.alloc(bytes),
    });
  assert.equal((await send({ task: 'unknown' })).status, 400);
  assert.equal((await send({ task: 'clone', text: 'Xin chào', speed: 1, consent: false })).status, 400);
  assert.equal((await send({ task: 'clone', text: 'Xin chào', speed: 1, consent: true }, 32)).status, 400);
  assert.equal((await send({ task: 'captions' }, 57)).status, 413);
} finally {
  testServer.close();
}
console.log('AI timing, PCM, stream framing, consent and local API tests passed.');
