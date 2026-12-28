import {openMedia,closeMedia} from './test-media-session.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Optional browser regression test. See VIDEO.md for setup.
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMedia(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const enter = async () => {
    if (await page.locator('#mobileBar').isVisible()) {
      await page.click('#mobileBar [data-page=tools]');
      await page.click('[data-action=studio][data-mode=video]');
    } else await page.click('[data-enter-mode=video]');
  };
  await enter();
  const frame = page.frameLocator('#videoStudio iframe');
  const find = (selector) => frame.locator(selector);
  const click = (selector) => find(selector).click();
  await find('#choose').waitFor();
  await find('#saveState').getByText('Lưu trên máy').waitFor();

  // Build a short test card and a steady audio signal entirely in the test browser.
  await find('#files').evaluate(async (input) => {
    const { Output, WebMOutputFormat, BufferTarget, CanvasSource, AudioBufferSource } = await import(
      './vendor/mediabunny/mediabunny.min.mjs'
    );
    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    const video = new CanvasSource(canvas, { codec: 'vp9', bitrate: 500000 });
    const sound = new AudioBufferSource({ codec: 'opus', bitrate: 128000 });
    output.addVideoTrack(video, { frameRate: 24 });
    output.addAudioTrack(sound);
    await output.start();
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = i < 24 ? '#ce7344' : '#1b6bd5';
      ctx.fillRect(0, 0, 320, 180);
      await video.add(i / 24, 1 / 24);
      if (i % 24 === 0) {
        const buffer = new AudioBuffer({ length: 48000, sampleRate: 48000, numberOfChannels: 1 });
        const samples = buffer.getChannelData(0);
        for (let j = 0; j < samples.length; j++) samples[j] = 0.1 * Math.sin((j * Math.PI) / 40);
        await sound.add(buffer);
      }
    }
    await output.finalize();
    const data = new DataTransfer();
    data.items.add(new File([target.buffer], 'Mẫu.webm', { type: 'video/webm' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
  });
  await find('.clip.video').waitFor();
  assert.equal(await find('#total').textContent(), '00:02.00');
  await click('.clip.video');
  await click('#cut');
  assert.equal(await find('.clip.video').count(), 2);
  await click('#undo');
  assert.equal(await find('.clip.video').count(), 1);
  await click('[data-action=grade]');
  await find('[data-k=exposure]').fill('17');
  await click('#logo');
  await click('[data-page=titles]');
  await click('#addText');
  await find('textarea[data-k=text]').fill('Thượng Thụy');
  await click('#viewer > .row:first-child b');
  await click('#markO');
  await click('#export');
  await find('#format').selectOption('webm');
  await find('#size').selectOption('854');
  const waiting = page.waitForEvent('download', { timeout: 90000 });
  await click('#start');
  const download = await waiting;
  assert.match(download.suggestedFilename(), /\.webm$/i);
  await find('#exportBox').waitFor({ state: 'hidden' });
  await find('#files').setInputFiles(await download.path());
  await find('.clip.video').nth(1).waitFor();
  await find('#saveState').getByText('Đã lưu trên máy').waitFor();
  const result = await find('#files').evaluate(async () => {
    const { loadDraft } = await import('./video/draft.js');
    const { readMedia, mixAudio } = await import('./video/media.js');
    const { newClip } = await import('./video/timeline.js');
    const { Renderer } = await import('./video/render.js');
    const draft = await loadDraft();
    const m = await readMedia(draft.files.at(-1)[1]);
    const media = new Map([[m.id, m]]);
    const clips = [newClip('video', 0, m.duration, 1, { media: m.id })];
    const audio = await mixAudio(clips, media, 0, 4800);
    const renderer = new Renderer(media);
    const canvas = await renderer.render({ ratio: '16:9', background: '#000', clips }, 0.2, 854);
    const rgb = [...canvas.getContext('2d').getImageData(150, 180, 1, 1).data].slice(0, 3);
    await renderer.close();
    m.input.dispose();
    return {
      duration: m.duration,
      width: m.width,
      height: m.height,
      rgb,
      peak: Math.max(...audio.getChannelData(0)),
    };
  });
  assert.equal(result.width, 854);
  assert.equal(result.height, 480);
  assert(Math.abs(result.duration - 1) < 0.06, JSON.stringify(result));
  assert(result.peak > 0.06 && result.peak < 0.16, JSON.stringify(result));
  assert(result.rgb[0] > 230 && result.rgb[2] < 110, JSON.stringify(result));
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await find('body').evaluate((body) => body.scrollWidth <= 390));
  await page.context().setOffline(true);
  await page.reload();
  await page.locator('[data-action=retry]').waitFor();
  assert.equal(await page.locator('#mediaMobile').isVisible(),false);
  assert.equal(await page.evaluate(async()=>!!(await caches.match('/video.html'))),false);
  await page.context().setOffline(false);
  await page.reload();
  await page.locator('#mediaMobile').waitFor();
  await enter();
  await find('.clip').nth(3).waitFor();
  assert.equal(await find('.clip.text').textContent(), 'Thượng Thụy');
  assert.deepEqual(errors, []);
  console.log('Video browser round trip passed.', result);
} finally {
  await browser.close();
  await closeMedia();
}
