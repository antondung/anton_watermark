import {openMedia,closeMedia} from './test-media-session.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const python = resolve('.video-ai', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const dir = await mkdtemp(join(tmpdir(), 'gxtt-audio-test-'));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const file = join(dir, 'test.wav');
  // Synthetic fixture, no user's media or microphone needed.
  execFileSync(
    python,
    [
      '-X',
      'utf8',
      '-c',
      `
import sys, numpy as np, soundfile as sf
from vieneu import Vieneu
tts=Vieneu(mode="v3nano",onnx_dir="models/video-ai/voice")
x=tts.infer("Xin chào các bạn. Hôm nay chúng ta sẽ cùng tìm hiểu cách chỉnh sửa video trên máy tính.",voice="Minh Quân",seed=27)
t=np.arange(len(x))/tts.sample_rate
tone=.016*np.sin(t*2*np.pi*330)+.015*np.sin(t*2*np.pi*440)
sf.write(sys.argv[1],np.column_stack((x+tone,x+tone)),tts.sample_rate)
`,
      file,
    ],
    { env: { ...process.env, HF_HUB_OFFLINE: '1' } },
  );
  const page = await browser.newPage({ viewport: { width: 1260, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openMedia(page);
  await page.click('[data-enter-mode=video]');
  const frame = page.frameLocator('#videoStudio iframe');
  const $ = (sel) => frame.locator(sel);
  const click = (sel) => $(sel).click({ timeout: 10000 });
  const run = async () => {
    await click('#aiRun');
    await $('#aiCancel').waitFor({ state: 'hidden', timeout: 300000 });
    assert(await $('#aiApply').isVisible(), await $('#aiStatus').textContent());
  };
  const add = async () => {
    await click('#aiApply');
    await $('#aiBox').waitFor({ state: 'hidden' });
  };
  await $('#saveState').getByText('Lưu trên máy').waitFor();
  await $('#files').setInputFiles(file);
  await $('.clip.audio').waitFor();
  await click('[data-action=audio]');
  await click('[data-action=aiDenoise]');
  await run();
  assert.equal(await $('#aiOutputs audio').count(), 1);
  await add();
  assert.equal(await $('.clip.audio').count(), 2);
  await click('#undo');
  assert.equal(await $('.clip.audio').count(), 1);
  await click('#ai');
  await run();
  assert.equal(await $('#aiOutputs audio').count(), 2);
  await add();
  assert.equal(await $('.clip.audio').count(), 3);
  await click('#ai');
  await click('[data-task=captions]');
  await run();
  const text = await $('#aiCues input').evaluateAll((inputs) => inputs.map((input) => input.value).join(' '));
  assert.match(text, /chào|hôm nay|video/i);
  console.log('Recognized', text);
  await add();
  assert((await $('.clip.text').count()) >= 1);
  await click('#ai');
  await click('[data-task=clone]');
  await $('#aiSource').selectOption('file');
  await $('#voiceFile').setInputFiles(file);
  await $('#sampleListen').waitFor();
  await $('#speechText').fill('Chúc các bạn một ngày thật vui vẻ.');
  await click('#aiRun');
  assert.match(await $('#aiStatus').textContent(), /quyền/);
  await click('#aiConsent');
  await run();
  assert.equal(await $('#aiOutputs audio').count(), 1);
  await add();
  assert.equal(await $('.clip.audio').count(), 4);
  // Mute the separated vocal so the rendered output contains only the new narration.
  await $('.clip.audio').filter({ hasText: 'Giọng đã tách' }).click();
  await click('[data-action=audio]');
  await click('[data-k=mute]');
  await click('#export');
  await $('#format').selectOption('mp4');
  await $('#size').selectOption('854');
  await $('#fps').selectOption('24');
  const finished = page.waitForEvent('download', { timeout: 120000 });
  await click('#start');
  const download = await finished;
  const output = join(dir, 'result.mp4');
  await download.saveAs(output);
  assert((await stat(output)).size > 5000);
  const result = execFileSync(
    python,
    [
      '-X',
      'utf8',
      '-c',
      `
import sys,av,numpy as np
with av.open(sys.argv[1]) as f:
    frames=list(f.decode(video=0))
    assert len(frames)>50
    assert max(np.max(frame.to_ndarray(format="rgb24")) for frame in frames)>120
with av.open(sys.argv[1]) as f:
    peak=max(abs(frame.to_ndarray()).max() for frame in f.decode(audio=0))
    assert peak>.01
print(len(frames),'video frames, audio peak',peak)
`,
      output,
    ],
    { encoding: 'utf8' },
  );
  console.log(result);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await closeMedia();
  await rm(dir, { recursive: true, force: true });
}
