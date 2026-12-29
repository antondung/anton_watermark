import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { frameFor } from '../webapp/portfolio/crop.js';

test('crop bounds preserve the selected aspect at all zoom levels', () => {
  for (const aspect of [0.4, 1, 1.5, 3]) {
    for (const ratio of [aspect, 0.25, 9 / 16, 1, 4 / 3, 16 / 9, 4]) {
      for (const zoom of [1, 2.3, 8]) {
        const { x, y, w, h } = frameFor(aspect, ratio, zoom, -2, 5);
        assert.equal(x, 0);
        assert.ok(Math.abs(y + h - 1) < 1e-8);
        assert.ok(Math.abs(aspect * w / h - ratio) < 1e-8);
        assert.ok(Math.abs(Math.max(w, h) * zoom - 1) < 1e-8);
      }
    }
  }
});

test('album editing requires media or board access and keeps crop sources out of public responses', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'parish-crop-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  process.env.PARISH_DATA_DIR = folder;
  process.env.LOCAL_PREVIEW = '1';
  const { albumView, updateAlbum } = await import('../parish-album.mjs');
  const { photoRequest } = await import('../parish-photos.mjs');
  const board = { id: 'board', team: 'board', verified: true, media: false };
  const member = { id: 'member', team: 'member', verified: true };
  const media = { ...member, id: 'media', media: true };
  const state = {};
  const save = (user, cmd) => updateAlbum(state, { actor: user?.id, ...cmd }, user);
  const cover = { action: 'edit', key: 'cover', version: 0, caption: 'Ảnh bìa' };
  for (const user of [null, member, { ...member, verified: false }]) {
    assert.ok(!albumView(state, user).actor);
    assert.throws(() => save(user, cover), { status: 403 });
  }
  assert.throws(() => save(board, { ...cover, actor: media.id }), { status: 403 });
  assert.equal(albumView(state, board).actor, board.id);
  assert.equal(albumView(state, media).actor, media.id);
  const crop = frameFor(1.5, 1, 2, 0.5, 0.5);
  assert.throws(() => save(board, { ...cover, crop: { ...crop, y: 2 } }), { status: 400 });
  const path = '/api/parish/photos';
  async function upload() {
    // The upload handler validates only envelope bytes. Browser tests cover image decoding.
    const file = Buffer.concat([Buffer.from([255, 216]), Buffer.alloc(36), Buffer.from([255, 217])]);
    const req = Object.assign(Readable.from([file]), { method: 'POST', url: path, headers: { 'content-type': 'image/jpeg' } });
    let result;
    await photoRequest(req, { writeHead() {}, end(body) { result = JSON.parse(body); } }, board);
    return result.id;
  }
  const get = (id, user) => photoRequest({ method: 'GET', url: path + '/' + id }, { writeHead() {}, end() {} }, user, state);
  const photos = [await upload(), await upload()], cropped = [await upload(), await upload()];
  assert.throws(() => save(media, { ...cover, photos, cropped, crop }), { status: 400 });
  save(board, { ...cover, photos, cropped, crop });
  assert.deepEqual(albumView(state, board).entries.cover.original.photos, photos);
  assert.equal(albumView(state).entries.cover.original, undefined);
  await get(cropped[0], null);
  await get(photos[0], media);
  await assert.rejects(get(photos[0], member), { status: 404 });
  await assert.rejects(get(photos[0], null), { status: 404 });
  assert.throws(() => save(board, cover), { status: 409 });
  save(media, { ...cover, version: 1, caption: 'Đổi chú thích' });
  assert.deepEqual(state.album.cover.crop, crop);
  assert.deepEqual(state.album.cover.photos, cropped);
  assert.deepEqual(state.album.cover.original.photos, photos);
  save(board, { ...cover, version: 2, crop: null });
  assert.deepEqual(state.album.cover.photos, photos);
  assert.equal(state.album.cover.original, undefined);
  await get(photos[0], null);
  await assert.rejects(get(cropped[0], board), { status: 404 });
  save(board, { ...cover, version: 3, reset: true });
  await assert.rejects(get(photos[0], board), { status: 404 });

  // Restoring or deleting a gallery item must not delete a source also used on the home page.
  const added = [await upload(), await upload()], framed = [await upload(), await upload()];
  save(board, { action: 'add', libraryVersion: 0, group: '0', items: [
    { photos: added, cropped: framed, crop, caption: 'Chú thích' },
  ] });
  const key = state.albumLibrary.order[0];
  const feature = { key: 'home-1', action: 'edit', title: 'Sân nhà thờ', accent: 'của chúng mình' };
  save(media, { ...feature, version: 0, copyKey: key, copyVersion: 1 });
  save(media, { action: 'delete', key, version: 1, libraryVersion: 1 });
  const { albumHighlights } = await import('../parish.mjs');
  const [card] = albumHighlights(state);
  assert.equal(card.url, '/api/parish/photos/' + framed[1]);
  assert.equal(card.title, feature.title);
  await get(framed[1], null);
  await get(added[0], board);
  await assert.rejects(get(added[0], null), { status: 404 });
  save(media, { ...feature, version: 1, reset: true });
  await assert.rejects(get(added[0], board), { status: 404 });
  await assert.rejects(get(framed[1], null), { status: 404 });
});
