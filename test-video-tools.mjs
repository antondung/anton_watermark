import {openMedia,closeMedia} from './test-media-session.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 816 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(10000);
  await openMedia(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.click('[data-enter-mode=video]');
  const frame = page.frameLocator('#videoStudio iframe');
  const $ = (sel) => frame.locator(sel);
  const click = (sel) => $(sel).click();
  await $('#saveState').getByText('Lưu trên máy').waitFor();
  const result = await $('.lane[data-track="2"]').evaluate(async (lane) => {
    const { Output, WebMOutputFormat, BufferTarget, CanvasSource } = await import(
      './vendor/mediabunny/mediabunny.min.mjs'
    );
    const { readMedia } = await import('./video/media.js');
    const { Renderer } = await import('./video/render.js');
    const { newClip, newProject } = await import('./video/timeline.js');
    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    const video = new CanvasSource(canvas, { codec: 'vp9', bitrate: 500000, alpha: 'keep' });
    output.addVideoTrack(video, { frameRate: 10 });
    await output.start();
    ctx.fillStyle = '#804040';
    ctx.fillRect(0, 0, 160, 180);
    for (let i = 0; i < 10; i++) await video.add(i / 10, 1 / 10);
    await output.finalize();
    const file = new File([target.buffer], 'overlay.webm', { type: 'video/webm' });
    const drop = new DataTransfer();
    drop.items.add(file);
    lane.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: drop, clientX: 0 }));
    const m = await readMedia(file);
    const renderer = new Renderer(new Map([[m.id, m]]));
    const clip = newClip('video', 0, 1, 2, { media: m.id });
    const project = { ...newProject(), background: '#00ff00', clips: [clip] };
    async function pixels(params) {
      Object.assign(clip, params);
      const frame = await renderer.render(project, 0.1, 320);
      return [
        [80, 45],
        [80, 135],
        [240, 90],
      ].map(([x, y]) => [...frame.getContext('2d').getImageData(x, y, 1, 1).data]);
    }
    const original = await pixels({});
    const brush = await pixels({
      zone: 'brush',
      strokes: [{ points: [[0.25, 0.25]], size: 24 }],
      soft: 0,
      exposure: 40,
    });
    const pen = await pixels({
      zone: 'pen',
      polygon: [
        [0.1, 0.1],
        [0.4, 0.1],
        [0.4, 0.4],
        [0.1, 0.4],
      ],
    });
    await renderer.close();
    m.input.dispose();
    return { original, brush, pen };
  });
  console.log('VP9 and mask pixels', result);
  assert(result.original[2][1] > 245);
  for (const mask of [result.brush, result.pen]) {
    assert(mask[0][0] > result.original[0][0] + 35);
    assert(Math.abs(mask[1][0] - result.original[1][0]) < 3);
    assert(mask[2][1] > 245);
  }
  await $('.lane[data-track="2"] .clip.video').waitFor();
  const bounds = await $('.clip.video').boundingBox();
  const x = bounds.x + 80,
    y = bounds.y + 18;
  await page.keyboard.down('Control');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 140, y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  assert.equal(await $('.clip.video').count(), 2);
  await click('#undo');
  await click('#markI');
  await page.mouse.click(x + 210, y);
  await click('#markO');
  const band = await $('.region').boundingBox();
  await page.mouse.move(band.x + 35, band.y + 4);
  await page.mouse.down();
  await page.mouse.move(band.x + 145, band.y + 4);
  await page.mouse.up();
  assert((await $('.region').boundingBox()).x > band.x + 85);
  await click('#clear');
  await page.mouse.click(x, y);
  await click('[data-action=quickSkin]');
  assert(await $('[data-id=skin]').evaluate((el) => el.open));
  await $('[data-k=skinSmooth]').fill('23');
  await click('[data-action=jump-wheels]');
  await click('[data-k=log]');
  await click('[data-key=wx0]');
  await click('#wheel');
  assert(await $('[data-key=wx0]').evaluate((el) => el.classList.contains('on')));
  await click('[data-action=jump-region]');
  await $('[data-k=zone]').selectOption('brush');
  await click('#maskPad');
  await click('#undo');
  await click('[data-page=titles]');
  await click('#addText');
  assert((await $('[data-k=font] optgroup').count()) === 2);
  assert((await $('[data-k=font] optgroup').last().locator('option').count()) > 1);
  await $('[data-k=font]').selectOption({ index: 8 });
  await page.waitForFunction(() => document.querySelector('#videoStudio iframe').contentDocument.fonts.size > 0);
  await click('#selectRight');
  await click('#group');
  await $('.clip.group').waitFor();
  await click('[data-action=motion]');
  await $('[data-k=combo]').selectOption('pulse');
  const box = await $('.clip.group').boundingBox();
  await page.mouse.dblclick(box.x + 24, box.y + 20);
  await $('.clip.text').waitFor();
  await click('#root');
  await $('.clip.group').waitFor();
  await $('#saveState').getByText('Đã lưu trên máy').waitFor();
  await click('#settings');
  await page.evaluate(async () => {
    const cache = await caches.open('gxtt-video-assets-v1');
    for (const [name, time] of [
      ['expired', Date.now() - 2 * 86400000],
      ['recent', Date.now()],
    ]) {
      await cache.put('/assets/' + name, new Response('test', { headers: { 'x-gxtt-cached-at': String(time) } }));
    }
  });
  await $('#retention').selectOption('1');
  await page.waitForFunction(async () => !(await caches.match('/assets/expired')));
  assert(await page.evaluate(async () => !!(await caches.match('/assets/recent'))));
  await click('#cleanNow');
  await $('#cacheReport')
    .getByText(/Đã xóa/)
    .waitFor();
  await click('#preferences [data-close]');
  assert(await page.evaluate(async () => !(await caches.match('/assets/recent'))));
  await $('#name').fill('Lớp phủ');
  await $('#name').blur();
  const handle = await $('#left').boundingBox();
  await page.mouse.move(handle.x + 2, handle.y + 15);
  await page.mouse.down();
  await page.mouse.move(handle.x + 52, handle.y + 15);
  await page.mouse.up();
  const layout = () => $('body').evaluate((body) => body.style.getPropertyValue('--left'));
  const left = await layout();
  assert(left.endsWith('px'));
  await click('#new');
  await $('.clip.group').waitFor({ state: 'hidden' });
  assert.equal(await layout(), '');
  await click('#settings');
  await $('#drafts option').nth(1).waitFor({ state: 'attached' });
  await $('#drafts').selectOption({ index: 1 });
  await click('#loadProject');
  await $('.clip.group').waitFor();
  assert.equal(await layout(), left);
  assert.equal(await $('#name').inputValue(), 'Lớp phủ');
  await page.reload();
  await page.click('[data-enter-mode=video]');
  await $('.clip.group').waitFor();
  assert.deepEqual(errors, []);
  console.log('Overlay, mask, font, group and cache tools passed.');
} finally {
  await browser.close();
  await closeMedia();
}
