import {
  scenes,
  entries,
  imageURL,
  albumGroups,
  galleryPhotos,
  groupLabel,
  defaultLibrary,
  batchLimit,
} from './catalog.js';
import { cropImage } from './crop.js';
import { createPreview } from './preview.js';
import { dateField, bindDateFields, setDateField } from '../parish/dates.js';

const dialog = document.createElement('dialog');
dialog.id = 'album-editor';
dialog.setAttribute('aria-labelledby', 'edit-title');
dialog.innerHTML = `
<form>
  <header><div><small>Truyền thông · Điều hành</small><h2 id="edit-title">Sửa album</h2></div>
    <button type="button" class="round close" aria-label="Đóng trình chỉnh sửa"></button>
  </header>
  <section class="editing-area">
    <aside>
      <div class="editor-tabs"><button type="button" data-section="scenes" aria-pressed="true">Trang giới thiệu</button>
      <button type="button" data-section="photos">Thư viện ảnh</button></div>
      <div class="library-actions" hidden>
        <div class="topic-row"><select aria-label="Lọc chủ đề" id="edit-group"></select>
        <button type="button" id="edit-event" hidden>Sửa chủ đề</button></div>
        <div class="create-row">
          <button type="button" id="add-photos">+ Thêm ảnh</button>
          <button type="button" id="add-event">+ Tạo chủ đề</button>
        </div>
        <small class="drag-tip">Kéo ảnh sang vị trí mới để đổi thứ tự.</small>
      </div>
      <div class="slot-list"></div>
    </aside>
    <div class="editor-fields">
      <div class="empty-gallery" hidden>
        <h3>Chủ đề chưa có ảnh</h3>
        <p>Thêm ảnh đầu tiên để mọi người có thể xem chủ đề này.</p>
        <button type="button" class="empty-add">Chọn ảnh từ máy</button>
      </div>
      <fieldset class="event-panel" hidden>
        <h3></h3>
        <label>Tên sự kiện<input id="event-name" maxlength="64" placeholder="Nhập tên sự kiện" required /></label>
        ${dateField({ id: 'event-date', label: 'Ngày tổ chức (không bắt buộc)' })}
        <p class="hint event-info"></p>
        <button type="button" class="danger" id="delete-event">Xóa chủ đề</button>
      </fieldset>
      <fieldset class="add-panel" hidden>
        <h3>Thêm ảnh vào thư viện</h3>
        <label>Chủ đề<select id="new-group" required></select></label>
        <button type="button" class="pick-files">Chọn ảnh từ máy</button>
        <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" id="new-files" />
        <p class="hint">Chọn tối đa ${batchLimit} ảnh JPG, PNG hoặc WebP mỗi lượt. Ảnh sẽ hiện công khai ở đầu thư viện sau khi lưu.</p>
        <div class="new-images"></div>
      </fieldset>
      <fieldset class="edit-panel">
      <label class="mobile-pick">Mục đang sửa<select aria-label="Chọn mục đang sửa" id="edit-target"></select></label>
      <h3 id="item-heading"></h3>
      <div class="photo-management" hidden>
        <label>Chủ đề<select id="photo-group"></select></label>
        <div class="arrange">
          <label>Vị trí<input type="number" inputmode="numeric" id="position" min="1" /></label>
          <span id="out-of"></span>
          <button type="button" id="move">Chuyển</button>
          <button type="button" class="danger" id="delete-photo">Xóa ảnh</button>
        </div>
      </div>
      <section class="image-fields">
        <div class="edit-preview"><img alt="Ảnh đang chọn" />
          <button type="button" class="crop-button">Cắt và căn ảnh</button>
        </div>
        <div class="image-actions">
          <button type="button" class="upload">Thay ảnh từ máy</button>
          <input id="album-file" type="file" accept="image/jpeg,image/png,image/webp" hidden />
          <button type="button" class="pick">Chọn ảnh có sẵn</button>
        </div>
        <div class="originals" hidden></div>
      </section>
      <div class="title-fields">
        <label>Tiêu đề dòng 1<input name="title" maxlength="24" /></label>
        <label>Dòng in nghiêng<input name="accent" maxlength="24" /></label>
      </div>
      <label class="caption-field">Chú thích<textarea name="caption" rows="3"></textarea><small id="char-count"></small></label>
      </fieldset>
    </div>
  </section>
  <p id="edit-status" role="status"></p>
  <div class="save-row">
    <button class="restore" type="button">Khôi phục bản gốc</button>
    <button class="cancel" type="button">Hủy</button>
    <button type="submit" class="save">Lưu thay đổi</button>
  </div>
</form>`;
document.body.append(dialog);
bindDateFields(dialog);
const $ = (q) => dialog.querySelector(q);
const form = $('form'),
  title = $('[name=title]'),
  accent = $('[name=accent]'),
  caption = $('[name=caption]');
const preview = $('.edit-preview img'),
  upload = $('#album-file'),
  picker = $('.originals');
const target = $('#edit-target'),
  group = $('#edit-group'),
  list = $('.slot-list'),
  status = $('#edit-status');
const photoGroup = $('#photo-group'),
  newGroup = $('#new-group'),
  position = $('#position'),
  files = $('#new-files');
const live = createPreview($('.editing-area'));
let state,
  selected,
  onSave,
  section,
  mode,
  copy,
  blobs,
  previewURL,
  cropChange,
  cropURL,
  busy = false,
  dirty = false;
let photos = [],
  groups = [],
  filter = '',
  drafts = [],
  activeDraft,
  editingEvent = null;
const current = (spec) => ({ ...spec, ...state.entries[spec.key] });
const visiblePhotos = () => photos.filter((p) => !filter || p.group === filter);
const activeEvent = () => state.library.events.find((t) => t.id === filter);
const allowLeave = () => !busy && (!dirty || confirm('Bỏ thay đổi chưa lưu ở mục này?'));
function previewItem() {
  if (mode === 'add' && activeDraft) {
    const index = drafts.indexOf(activeDraft);
    return {
      key: 'new-' + index, url: activeDraft.url, gallery: true, index,
      total: drafts.length + photos.length,
      caption: activeDraft.input.value.trim() || groups.find((g) => g.id === newGroup.value)?.name || '',
    };
  }
  if (mode !== 'edit') return null;
  const item = { key: selected.key, url: preview.getAttribute('src'), caption: caption.value.trim() };
  if (selected.title) Object.assign(item, { title: title.value.trim(), accent: accent.value.trim() });
  if (selected.key.startsWith('home-')) {
    item.cards = scenes.filter((s) => s.key.startsWith('home-')).map((s) => {
      const card = current(s);
      return s === selected ? { ...card, ...item } : { ...card, url: imageURL(card, true) };
    });
  } else if (selected.group != null) {
    const visible = visiblePhotos();
    Object.assign(item, { gallery: true, index: visible.indexOf(selected), total: visible.length });
  } else if (selected.key === 'cover') {
    item.groupShot = item.url === '/portfolio/album/img-3045.webp';
  }
  return item;
}
function refreshPreview() {
  live.show(previewItem());
}
function focusDraft(draft) {
  activeDraft = draft;
  for (const d of drafts) d.input.closest('.draft').classList.toggle('active', d === draft);
  refreshPreview();
}
function showStatus(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
  $('.save').disabled = !dirty || (mode === 'add' && !drafts.length);
}
function changed() {
  dirty = true;
  count();
  refreshPreview();
  showStatus('');
}
function dropPreview() {
  if (previewURL) URL.revokeObjectURL(previewURL);
  if (cropURL) URL.revokeObjectURL(cropURL);
  cropURL = cropChange = null;
  blobs = null;
  previewURL = null;
  copy = null;
  upload.value = '';
}
function releaseDrafts() {
  activeDraft = null;
  for (const draft of drafts) URL.revokeObjectURL(draft.url);
  drafts = [];
  files.value = '';
  $('.new-images').replaceChildren();
}
function lock(value) {
  busy = value;
  form.inert = busy;
  form.setAttribute('aria-busy', String(busy));
}
function count() {
  $('#char-count').textContent = caption.value.length + ' / ' + caption.maxLength;
}
function loadState(data) {
  state = { ...data, library: data.library || defaultLibrary() };
  photos = galleryPhotos(state);
  groups = albumGroups(state.library);
  picker.replaceChildren();
  if (filter && !groups.some((g) => g.id === filter)) filter = '';
  for (const select of [group, photoGroup, newGroup]) {
    select.replaceChildren();
    if (select === group) select.add(new Option('Tất cả chủ đề', ''));
    if (select === newGroup) select.add(new Option('Chọn chủ đề…', ''));
    for (const t of groups) select.add(new Option(groupLabel(t), t.id));
  }
}
function enableDrag(button, spec, index) {
  button.draggable = true;
  button.ondragstart = (e) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', spec.key);
    button.classList.add('dragging');
  };
  button.ondragover = (e) => {
    if (!list.querySelector('.dragging')) return;
    e.preventDefault();
    button.classList.add('drop-target');
  };
  button.ondragleave = () => button.classList.remove('drop-target');
  button.ondragend = () =>
    list
      .querySelectorAll('.dragging,.drop-target')
      .forEach((b) => b.classList.remove('dragging', 'drop-target'));
  button.ondrop = (e) => {
    e.preventDefault();
    button.classList.remove('drop-target');
    const from = list.querySelector('.dragging')?.dataset.key;
    const photo = visiblePhotos().find((p) => p.key === from);
    if (photo && photo !== spec) move(photo, index + 1);
  };
}
function buildList() {
  for (const b of dialog.querySelectorAll('[data-section]'))
    b.setAttribute('aria-pressed', String(b.dataset.section === section));
  const gallery = section === 'photos';
  $('.library-actions').hidden = !gallery;
  group.value = filter;
  $('#edit-event').hidden = !activeEvent();
  const scroll = list.scrollTop;
  list.classList.toggle('tiles', gallery);
  list.replaceChildren();
  target.replaceChildren();
  const options = gallery ? visiblePhotos() : scenes;
  for (const [index, spec] of options.entries()) {
    const item = current(spec);
    const label = spec.label || item.caption;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(spec === selected));
    button.dataset.key = spec.key;
    button.title = label;
    if (item.source || item.photos) {
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.loading = 'lazy';
      img.src = imageURL(item, true);
      button.append(img);
    }
    const text = document.createElement('span');
    text.textContent = gallery ? index + 1 + '. ' + label : label;
    button.append(text);
    button.onclick = () => {
      if (spec !== selected && allowLeave()) select(spec);
    };
    if (gallery) enableDrag(button, spec, index);
    list.append(button);
    target.add(new Option(text.textContent, spec.key, false, spec === selected));
  }
  list.scrollTop = scroll;
  const active = list.querySelector('[aria-pressed=true]');
  if (active && list.clientHeight) {
    const dy = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (dy < 0 || dy > list.clientHeight - active.offsetHeight)
      list.scrollTop += dy - list.clientHeight / 2 + active.offsetHeight / 2;
  }
}
function panel(next, spec = null) {
  mode = next;
  selected = spec;
  dirty = false;
  if (mode !== 'edit') live.clear();
  dropPreview();
  releaseDrafts();
  showStatus('');
  picker.hidden = true;
  $('.pick').textContent = 'Chọn ảnh có sẵn';
  for (const name of ['add', 'event', 'edit']) {
    const el = $('.' + name + '-panel');
    el.disabled = el.hidden = mode !== name;
  }
  $('.empty-gallery').hidden = mode !== 'empty';
  $('.restore').hidden = mode !== 'edit' || !entries.has(spec?.key);
  $('.save').hidden = mode === 'empty';
  $('.save').textContent =
    mode === 'add' ? 'Đăng ảnh' : mode === 'event' && !editingEvent ? 'Tạo chủ đề' : 'Lưu thay đổi';
  $('.cancel').textContent = mode === 'event' || mode === 'add' ? 'Quay lại' : 'Đóng';
  $('.editor-fields').scrollTop = 0;
  buildList();
}
function select(spec) {
  if (!spec) {
    panel('empty');
    return;
  }
  panel('edit', spec);
  const item = current(spec);
  const gallery = spec.group != null;
  $('.photo-management').hidden = !gallery;
  position.disabled = photoGroup.disabled = !gallery;
  $('#item-heading').textContent = spec.label || 'Chi tiết ảnh';
  if (gallery) {
    photoGroup.value = spec.group;
    const visible = visiblePhotos();
    position.max = visible.length;
    position.value = visible.indexOf(spec) + 1;
    $('#out-of').textContent = '/ ' + visible.length;
  }
  $('.image-fields').hidden = !(item.source || item.photos);
  if (item.source || item.photos) preview.src = imageURL(item);
  else preview.removeAttribute('src');
  $('.title-fields').hidden = !spec.title;
  for (const input of [title, accent]) {
    input.disabled = !spec.title;
    input.required = !!spec.title;
    input.value = item[input.name] || '';
  }
  caption.disabled = $('.caption-field').hidden = !spec.limit && (!spec.source || spec.key.startsWith('home-'));
  caption.required = !!spec.limit;
  caption.maxLength = spec.limit || 100;
  caption.placeholder = spec.limit ? 'Nhập chú thích ảnh' : 'Không bắt buộc';
  caption.value = item.caption || '';
  count();
  refreshPreview();
  $('.restore').disabled = !Object.keys(state.entries[spec.key] || {}).some(
    (k) => !['version', 'group'].includes(k),
  );
}
function showGroup(id, key) {
  section = 'photos';
  filter = id;
  const remaining = visiblePhotos();
  select(remaining.find((p) => p.key === key) || remaining[0]);
}
function close() {
  if (allowLeave()) dialog.close();
}
dialog.oncancel = (e) => {
  e.preventDefault();
  close();
};
dialog.onclose = () => {
  if (dialog.open) return;
  live.clear();
  dropPreview();
  releaseDrafts();
  preview.removeAttribute('src');
  state = null;
  onSave = null;
};
$('.close').onclick = close;
$('.cancel').onclick = () => {
  if (mode === 'event' || mode === 'add') {
    if (allowLeave()) showGroup(filter);
    return;
  }
  close();
};
for (const button of dialog.querySelectorAll('[data-section]')) {
  button.onclick = () => {
    if ((section === button.dataset.section && mode === 'edit') || !allowLeave()) return;
    section = button.dataset.section;
    filter = '';
    list.scrollTop = 0;
    select(section === 'scenes' ? scenes[0] : photos[0]);
  };
}
group.onchange = () => {
  if (!allowLeave()) {
    group.value = filter;
    return;
  }
  showGroup(group.value);
};
target.onchange = () => {
  if (!allowLeave()) {
    target.value = selected.key;
    return;
  }
  select((section === 'photos' ? photos : scenes).find((p) => p.key === target.value));
};
for (const input of [title, accent, caption, $('#event-name'), $('#event-date'), $('#event-date-text')]) input.oninput = changed;
photoGroup.onchange = changed;
newGroup.onchange = refreshPreview;
$('.pick').onclick = () => {
  picker.hidden = !picker.hidden;
  $('.pick').textContent = picker.hidden ? 'Chọn ảnh có sẵn' : 'Đóng kho ảnh';
  if (picker.childElementCount) return;
  if (!photos.length) {
    picker.textContent = 'Thư viện chưa có ảnh.';
    return;
  }
  for (const photo of photos) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const img = new Image();
    img.loading = 'lazy';
    img.src = imageURL(photo, true);
    img.alt = photo.caption;
    btn.title = photo.caption;
    btn.append(img);
    picker.append(btn);
    btn.onclick = () => {
      dropPreview();
      copy = photo;
      preview.src = imageURL(photo);
      if (selected.group != null) caption.value = photo.caption;
      $('.pick').click();
      changed();
      showStatus('Đã chọn ảnh. Kiểm tra nội dung trước khi lưu.');
    };
  }
};
$('.upload').onclick = () => upload.click();
async function resize(bitmap, size, quality, crop = { x: 0, y: 0, w: 1, h: 1 }) {
  const canvas = document.createElement('canvas');
  const width = bitmap.naturalWidth || bitmap.width, height = bitmap.naturalHeight || bitmap.height;
  const w = crop.w * width, h = crop.h * height;
  const ratio = Math.min(1, size / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * ratio));
  canvas.height = Math.max(1, Math.round(h * ratio));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, crop.x * width, crop.y * height, w, h, 0, 0, canvas.width, canvas.height);
  const jpeg = (q) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
  let blob = await jpeg(quality);
  if (blob?.size > 2000000) blob = await jpeg(0.69);
  if (!blob || blob.size > 2000000) throw Error('Ảnh quá lớn, vui lòng chọn ảnh khác.');
  return blob;
}
async function renderPair(bitmap, cover, crop) {
  return [await resize(bitmap, 2256, 0.87, crop), await resize(bitmap, cover ? 1080 : 640, 0.79, crop)];
}
$('.crop-button').onclick = async () => {
  const item = copy || current(selected);
  const src = previewURL || imageURL(item.original || item);
  const crop = cropChange ? cropChange.crop : previewURL ? null : item.crop;
  const result = await cropImage(src, crop, (img, rect) => renderPair(img, selected.key === 'cover', rect), live.crop);
  refreshPreview();
  if (!result) return;
  if (cropURL) URL.revokeObjectURL(cropURL);
  cropChange = result;
  cropURL = result.pair && URL.createObjectURL(result.pair[0]);
  preview.src = cropURL || src;
  changed();
  showStatus('Đã căn ảnh. Bấm Lưu thay đổi để cập nhật Album.');
};
async function prepare(file, cover = false) {
  // Some WebKit file pickers leave the MIME type empty. We still decode and re-encode the image.
  const allowed = file.type ? ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    : /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!allowed || file.size > 32000000)
    throw Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 32 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    return await renderPair(bitmap, cover);
  } finally {
    bitmap.close();
  }
}
upload.onchange = async () => {
  const file = upload.files[0];
  if (!file || busy) return;
  lock(true);
  showStatus('Đang chuẩn bị ảnh…');
  try {
    const next = await prepare(file, selected.key === 'cover');
    dropPreview();
    blobs = next;
    previewURL = URL.createObjectURL(blobs[0]);
    preview.src = previewURL;
    if (!picker.hidden) $('.pick').click();
    changed();
    showStatus('Ảnh mới sẽ hiển thị công khai trên album khi bạn lưu.');
  } catch (e) {
    showStatus(e.name === 'Error' ? e.message : 'Không đọc được ảnh này.', true);
  } finally {
    lock(false);
    upload.value = '';
  }
};
function beginAdd() {
  if (!allowLeave()) return;
  const id = filter || selected?.group || '';
  panel('add');
  newGroup.value = id;
}
$('#add-photos').onclick = beginAdd;
$('.empty-add').onclick = () => {
  beginAdd();
  files.click();
};
$('.pick-files').onclick = () => files.click();
function addDraft(pair) {
  const draft = { pair, url: URL.createObjectURL(pair[1]) };
  const row = document.createElement('div');
  row.className = 'draft';
  const img = new Image();
  img.alt = '';
  img.src = draft.url;
  const crop = document.createElement('button');
  crop.type = 'button';
  crop.className = 'draft-crop';
  crop.append(img, 'Cắt ảnh');
  crop.onclick = async () => {
    focusDraft(draft);
    const src = URL.createObjectURL(pair[0]);
    try {
      const result = await cropImage(src, draft.frame?.crop, (bitmap, rect) => renderPair(bitmap, false, rect), live.crop);
      refreshPreview();
      if (!result) return;
      draft.frame = result;
      URL.revokeObjectURL(draft.url);
      draft.url = URL.createObjectURL((result.pair || pair)[1]);
      img.src = draft.url;
      changed();
    } finally {
      URL.revokeObjectURL(src);
    }
  };
  const label = document.createElement('label');
  label.textContent = 'Chú thích';
  const input = document.createElement('input');
  input.maxLength = 160;
  input.placeholder = 'Mặc định dùng tên chủ đề';
  draft.input = input;
  input.oninput = changed;
  row.addEventListener('focusin', () => focusDraft(draft));
  label.append(input);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = '×';
  remove.setAttribute('aria-label', 'Bỏ ảnh này');
  remove.onclick = () => {
    URL.revokeObjectURL(draft.url);
    drafts.splice(drafts.indexOf(draft), 1);
    row.remove();
    dirty = !!drafts.length;
    focusDraft(drafts[0]);
    showStatus('');
  };
  drafts.push(draft);
  row.append(crop, label, remove);
  $('.new-images').append(row);
}
files.onchange = async () => {
  if (!files.files.length || busy) return;
  const picked = Array.from(files.files);
  files.value = '';
  if (picked.length + drafts.length > batchLimit)
    return showStatus('Mỗi lượt thêm tối đa ' + batchLimit + ' ảnh.', true);
  lock(true);
  let failed = 0;
  try {
    for (const [i, file] of picked.entries()) {
      showStatus('Đang chuẩn bị ảnh ' + (i + 1) + ' / ' + picked.length + '…');
      try {
        addDraft(await prepare(file));
      } catch {
        failed++;
      }
    }
    dirty = !!drafts.length;
    focusDraft(activeDraft || drafts[0]);
    showStatus(
      failed
        ? 'Có ' + failed + ' ảnh không đọc được hoặc lớn hơn 32 MB. Kiểm tra danh sách trước khi đăng.'
        : drafts.length + ' ảnh đã sẵn sàng.',
      !!failed,
    );
  } finally {
    lock(false);
  }
};
function eventPanel(event) {
  if (!allowLeave()) return;
  editingEvent = event;
  panel('event');
  $('.event-panel h3').textContent = event ? 'Sửa chủ đề' : 'Tạo chủ đề sự kiện';
  $('#event-name').value = event?.name || '';
  setDateField($('#event-date'), event?.date);
  $('#delete-event').hidden = !event;
  const n = event ? visiblePhotos().length : 0;
  $('#delete-event').disabled = !!n;
  $('.event-info').textContent = n
    ? 'Chủ đề có ' + n + ' ảnh. Chuyển hoặc xóa hết ảnh trước khi xóa chủ đề.'
    : 'Chủ đề sẽ xuất hiện trên album công khai khi có ảnh đầu tiên.';
  $('#event-name').focus();
}
$('#add-event').onclick = () => eventPanel(null);
$('#edit-event').onclick = () => eventPanel(activeEvent());
async function post(url, body, type) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': type }, body });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Không thể lưu thay đổi.');
  return data;
}
async function uploadPair(pair) {
  const ids = [];
  for (const blob of pair) {
    blob.uploadId ??= (await post('/api/parish/photos', blob, 'image/jpeg')).id;
    ids.push(blob.uploadId);
  }
  return ids;
}
async function addFrame(cmd, frame) {
  if (!frame) return;
  cmd.crop = frame.crop;
  if (frame.pair) cmd.cropped = await uploadPair(frame.pair);
}
async function commit(cmd, after, notice) {
  if (busy) return;
  lock(true);
  showStatus('Đang lưu…');
  try {
    cmd.op = 'saveAlbum';
    cmd.actor = state.actor;
    cmd.libraryVersion = state.library.version;
    if (cmd.action === 'add') {
      cmd.items = [];
      const name = groups.find((t) => t.id === cmd.group).name;
      for (const [index, draft] of drafts.entries()) {
        showStatus('Đang tải ảnh ' + (index + 1) + ' / ' + drafts.length + '…');
        const item = { caption: draft.input.value.trim() || name, photos: await uploadPair(draft.pair) };
        await addFrame(item, draft.frame);
        cmd.items.push(item);
      }
    } else if (cmd.action === 'edit' && !cmd.reset) {
      if (blobs) cmd.photos = await uploadPair(blobs);
      await addFrame(cmd, cropChange);
    }
    const data = await post('/api/parish/album', JSON.stringify(cmd), 'application/json');
    loadState(data);
    onSave(data);
    after();
    showStatus(notice);
  } catch (e) {
    showStatus(e.name === 'Error' ? e.message : 'Chưa lưu được. Vui lòng kiểm tra kết nối.', true);
  } finally {
    lock(false);
  }
}
function save(reset = false) {
  const key = selected.key;
  const cmd = { action: 'edit', key, version: current(selected).version || 0, reset };
  if (!reset) {
    if (!caption.disabled) cmd.caption = caption.value.trim();
    if (selected.title) {
      cmd.title = title.value.trim();
      cmd.accent = accent.value.trim();
    }
    if ((selected.limit && !cmd.caption) || (selected.title && (!cmd.title || !cmd.accent)))
      return showStatus('Vui lòng điền đầy đủ nội dung.', true);
    if (copy) {
      cmd.copyKey = copy.key;
      cmd.copyVersion = copy.version || 0;
    }
    if (selected.group != null) cmd.group = photoGroup.value;
  }
  commit(
    cmd,
    () => {
      if (section === 'photos') showGroup(filter ? cmd.group || filter : '', key);
      else select(entries.get(key));
    },
    reset ? 'Đã khôi phục bản gốc.' : 'Đã lưu thay đổi trên album.',
  );
}
function move(photo, to) {
  if (to === visiblePhotos().indexOf(photo) + 1) return;
  if (!Number.isInteger(to) || to < 1 || to > visiblePhotos().length)
    return showStatus('Vị trí phải nằm trong danh sách đang xem.', true);
  if (!allowLeave()) return;
  commit(
    { action: 'move', key: photo.key, version: photo.version || 0, scope: filter, position: to },
    () => showGroup(filter, photo.key),
    'Đã chuyển ảnh đến vị trí ' + to + '.',
  );
}
$('#move').onclick = () => move(selected, position.valueAsNumber);
position.onkeydown = (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('#move').click();
  }
};
$('#delete-photo').onclick = () => {
  if (
    !confirm('Xóa ảnh này khỏi thư viện công khai? Các vị trí khác đang dùng ảnh, như ảnh bìa, vẫn được giữ.')
  )
    return;
  const visible = visiblePhotos(),
    index = visible.indexOf(selected);
  const next = visible[index + 1] || visible[index - 1];
  commit(
    { action: 'delete', key: selected.key, version: selected.version || 0 },
    () => showGroup(filter, next?.key),
    'Đã xóa ảnh khỏi thư viện.',
  );
};
$('#delete-event').onclick = () => {
  if (confirm('Xóa chủ đề trống này?'))
    commit({ action: 'deleteEvent', id: editingEvent.id }, () => showGroup(''), 'Đã xóa chủ đề.');
};
form.onsubmit = (e) => {
  e.preventDefault();
  if (busy || !dirty) return;
  if (mode === 'add') {
    if (!drafts.length) return;
    const id = newGroup.value;
    commit(
      { action: 'add', group: id },
      () => showGroup(id),
      'Đã đăng ' + drafts.length + ' ảnh vào thư viện.',
    );
  } else if (mode === 'event') {
    const name = $('#event-name').value.trim(),
      date = $('#event-date').value;
    const id = editingEvent?.id;
    commit(
      { action: id ? 'updateEvent' : 'createEvent', id, name, date },
      () => showGroup(id || state.library.events[0].id),
      id ? 'Đã lưu chủ đề.' : 'Đã tạo chủ đề. Hãy thêm ảnh cho sự kiện.',
    );
  } else if (mode === 'edit') save();
};
$('.restore').onclick = () => {
  if (confirm('Khôi phục ảnh và nội dung gốc của riêng mục này?')) save(true);
};
export function editAlbum(key, data, callback, initialGroup = 'all') {
  if (dialog.open) return;
  onSave = callback;
  filter = '';
  loadState(data);
  dialog.showModal();
  if (key === 'photos' || key.startsWith('photo-'))
    showGroup(initialGroup === 'all' ? '' : initialGroup, key);
  else {
    section = 'scenes';
    select(entries.get(key));
  }
}
