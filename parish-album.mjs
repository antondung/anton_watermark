import { randomUUID } from 'node:crypto';
import {
  entries,
  captions,
  defaultLibrary,
  albumGroups,
  galleryPhotos,
  batchLimit,
} from './webapp/portfolio/catalog.js';
import { validatePhotos, cleanPhotos, canEditAlbum } from './parish-photos.mjs';
import { error, denied, trim, store, parishFile } from './parish-records.mjs';

export function albumView(state, user) {
  const editable = canEditAlbum(user);
  const entries = state.album || {};
  return {
    entries: editable ? entries : Object.fromEntries(
      Object.entries(entries).map(([key, { original, ...published }]) => [key, published]),
    ),
    library: state.albumLibrary || defaultLibrary(),
    ...(editable ? { actor: user.id } : {}),
  };
}

function conflict() {
  throw error(409, 'Album vừa thay đổi. Hãy tải lại trang để xem bản mới nhất.');
}
function renditions(ids, user) {
  if (!Array.isArray(ids) || ids.length !== 2) throw error(400, 'Hãy chọn lại ảnh.');
  return validatePhotos(ids, [], user);
}
const photoIds = (entry) => [...(entry.photos || []), ...(entry.original?.photos || [])];

// Derive the source from the selected entry, never from an arbitrary client-provided image ID.
function frameImage(image, cmd, user) {
  if (cmd.crop === undefined && cmd.cropped === undefined) return image;
  const original = image.original || (image.photos ? { photos: image.photos } : { source: image.source });
  if (cmd.crop === null && cmd.cropped === undefined) return original;
  const { x, y, w, h } = cmd.crop || {};
  if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
      x + w > 1.000001 || y + h > 1.000001 || Math.max(w, h) < 1 / 8 - 1e-6)
    throw error(400, 'Khung cắt ảnh không hợp lệ.');
  const photos = renditions(cmd.cropped, user);
  if (photos.some((id) => original.photos?.includes(id))) throw error(400, 'Bản cắt phải khác ảnh gốc.');
  return { original, crop: { x, y, w, h }, photos };
}
function requireGroup(library, id) {
  if (!albumGroups(library).some((g) => g.id === id)) throw error(400, 'Chọn một chủ đề có trong album.');
  return id;
}
function changeEvent(library, gallery, cmd) {
  const existing = library.events.find((event) => event.id === cmd.id);
  if (cmd.action !== 'createEvent' && !existing) throw error(400, 'Không tìm thấy chủ đề sự kiện.');
  if (cmd.action === 'deleteEvent') {
    if (gallery.some((photo) => photo.group === existing.id))
      throw error(400, 'Hãy chuyển hoặc xóa hết ảnh của chủ đề trước.');
    library.events = library.events.filter((event) => event !== existing);
    return;
  }
  const name = trim(cmd.name, 64, true).normalize('NFC').replace(/\s+/g, ' ');
  const date = cmd.date ?? '';
  if (
    typeof date !== 'string' ||
    (date &&
      (!/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date))
  )
    throw error(400, 'Ngày sự kiện không hợp lệ.');
  const sameName = (text) => text.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi');
  if (
    sameName('Tất cả') ||
    albumGroups(library).some((g) => g !== existing && sameName(g.name) && (g.date || '') === date)
  )
    throw error(400, 'Chủ đề đã có. Hãy đổi tên hoặc chọn ngày khác.');
  if (existing) Object.assign(existing, { name, date });
  else library.events.unshift({ id: 'event-' + randomUUID(), name, date });
}
function addPhotos(library, album, cmd, user) {
  const group = requireGroup(library, cmd.group);
  if (!Array.isArray(cmd.items) || !cmd.items.length || cmd.items.length > batchLimit)
    throw error(400, 'Mỗi lượt thêm từ 1 đến ' + batchLimit + ' ảnh.');
  const used = new Set();
  const keys = cmd.items.map((item) => {
    const image = frameImage({ photos: renditions(item?.photos, user) }, item, user);
    for (const id of photoIds(image)) {
      if (used.has(id)) throw error(400, 'Ảnh bị lặp trong lần tải lên.');
      used.add(id);
    }
    const key = 'photo-user-' + randomUUID();
    album[key] = { version: 1, ...image, group, caption: trim(item.caption, 160, true) };
    return key;
  });
  library.order.unshift(...keys);
}
// Reordering a filtered set leaves the other topics in their original slots.
function movePhoto(library, gallery, photo, cmd) {
  const group = cmd.scope || '';
  if (group && group !== photo.group) throw error(400, 'Ảnh không nằm trong chủ đề này.');
  const keys = gallery.filter((p) => !group || p.group === group).map((p) => p.key);
  if (!Number.isInteger(cmd.position) || cmd.position < 1 || cmd.position > keys.length)
    throw error(400, 'Vị trí ảnh không hợp lệ.');
  keys.splice(keys.indexOf(photo.key), 1);
  keys.splice(cmd.position - 1, 0, photo.key);
  let i = 0;
  library.order = gallery.map((p) => (!group || p.group === group ? keys[i++] : p.key));
}
function editEntry(library, gallery, cmd, previous, photo, user) {
  const original = entries.get(cmd.key);
  const spec = original || photo;
  if (!spec) throw error(400, 'Không tìm thấy mục trong album.');
  const next = { version: previous.version + 1 };
  if (photo) {
    const group = requireGroup(library, cmd.group ?? photo.group);
    if (group !== photo.group) library.version++;
    if (group !== String(original?.group)) next.group = group;
  }
  if (cmd.reset === true) {
    if (!original) throw error(400, 'Ảnh bổ sung không có bản gốc để khôi phục.');
    return next;
  }
  if (spec.limit) next.caption = trim(cmd.caption, spec.limit, true);
  else if (spec.source && !spec.key.startsWith('home-') && (cmd.caption ?? previous.caption))
    next.caption = trim(cmd.caption ?? previous.caption, 100);
  if (spec.title) {
    next.title = trim(cmd.title, 24, true);
    next.accent = trim(cmd.accent, 24, true);
  }
  if (spec.source || photo) {
    if ([cmd.photos, cmd.source, cmd.copyKey].filter((v) => v !== undefined).length > 1)
      throw error(400, 'Hãy chọn một nguồn ảnh.');
    let image = previous;
    if (cmd.photos !== undefined) image = { photos: renditions(cmd.photos, user) };
    else if (cmd.copyKey !== undefined) {
      // Only gallery entries are shareable. Never accept a reference to an arbitrary attachment.
      const from = gallery.find((p) => p.key === cmd.copyKey);
      if (!from || (from.version || 0) !== cmd.copyVersion) conflict();
      image = from;
    } else if (cmd.source !== undefined) {
      if (!captions.has(cmd.source)) throw error(400, 'Ảnh không thuộc album.');
      image = { source: cmd.source };
    }
    const base = image.photos ? { photos: image.photos } : { source: image.source || spec.source };
    if (image.crop) Object.assign(base, { crop: image.crop, original: image.original });
    Object.assign(next, frameImage(base, cmd, user));
  }
  return next;
}
export function updateAlbum(state, cmd, user) {
  if (!canEditAlbum(user) || user.id !== cmd.actor) throw denied();
  const action = cmd.action ?? 'edit';
  const current = albumView(state, user);
  const gallery = galleryPhotos(current);
  const library = {
    ...current.library,
    order: [...current.library.order],
    events: current.library.events.map((e) => ({ ...e })),
  };
  const album = { ...current.entries };
  const photo = gallery.find((p) => p.key === cmd.key);
  if (action !== 'edit' && cmd.libraryVersion !== library.version) conflict();
  let before = [];
  switch (action) {
    case 'createEvent':
    case 'updateEvent':
    case 'deleteEvent':
      changeEvent(library, gallery, cmd);
      break;
    case 'add':
      addPhotos(library, album, cmd, user);
      break;
    case 'edit':
    case 'move':
    case 'delete': {
      if (!photo && (action !== 'edit' || entries.get(cmd.key)?.group != null)) conflict();
      if (!photo && !entries.has(cmd.key)) throw error(400, 'Không tìm thấy mục trong album.');
      const previous = album[cmd.key] || { version: 0 };
      if (cmd.version !== previous.version) conflict();
      if (action === 'move') movePhoto(library, gallery, photo, cmd);
      else {
        before = photoIds(previous);
        if (action === 'delete') {
          library.order = library.order.filter((key) => key !== photo.key);
          delete album[photo.key];
        } else album[cmd.key] = editEntry(library, gallery, cmd, previous, photo, user);
      }
      break;
    }
    default:
      throw error(400, 'Thao tác không hợp lệ.');
  }
  if (action !== 'edit') library.version++;
  state.album = album;
  state.albumLibrary = library;
  store(parishFile, state);
  // A cover, story or another gallery item may still use the same uploaded image.
  cleanPhotos(
    before,
    Object.values(album).flatMap(photoIds),
  );
}
