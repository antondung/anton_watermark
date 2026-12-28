import { entries, captions } from './webapp/portfolio/catalog.js';
import { validatePhotos, cleanPhotos } from './parish-photos.mjs';
import { error, denied, trim, store, parishFile } from './parish-records.mjs';

export function albumView(state, user) {
  return {
    entries: state.album || {},
    ...(user?.media ? { actor: user.id } : {}),
  };
}

// Only explicitly published fields live here. Never expose the private directory,
// original filenames, editor identities or attachments from unrelated posts.
export function updateAlbum(state, cmd, user) {
  if (!user?.media || user.id !== cmd.actor) throw denied();
  const spec = entries.get(cmd.key);
  if (!spec) throw error(400, 'Không tìm thấy mục trong album.');
  const previous = state.album?.[spec.key] || { version: 0 };
  if (cmd.version !== previous.version)
    throw error(409, 'Mục này vừa được sửa ở nơi khác. Hãy tải lại trang để xem bản mới nhất.');
  const next = { version: previous.version + 1 };
  if (cmd.reset !== true) {
    if (spec.limit) next.caption = trim(cmd.caption, spec.limit, true);
    if (spec.title) {
      next.title = trim(cmd.title, 24, true);
      next.accent = trim(cmd.accent, 24, true);
    }
    if (spec.source) {
      if (cmd.photos !== undefined) {
        if (!Array.isArray(cmd.photos) || cmd.photos.length !== 2 || cmd.source !== undefined)
          throw error(400, 'Hãy chọn lại ảnh.');
        // The two renditions must be fresh uploads from this editor.
        next.photos = validatePhotos(cmd.photos, [], user);
      } else if (cmd.source !== undefined) {
        if (!captions.has(cmd.source)) throw error(400, 'Ảnh không thuộc album.');
        next.source = cmd.source;
      } else if (previous.photos) next.photos = previous.photos;
      else if (previous.source) next.source = previous.source;
    }
  }
  (state.album ??= {})[spec.key] = next;
  // Retain a version even when restoring defaults so stale editors can't overwrite a reset.
  store(parishFile, state);
  cleanPhotos(previous.photos || [], next.photos || []);
}
