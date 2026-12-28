import { scenes, photos, entries, imageURL, topics } from './catalog.js';

const dialog = document.createElement('dialog');
dialog.id = 'album-editor';
dialog.setAttribute('aria-labelledby', 'edit-title');
dialog.innerHTML = `
<form>
  <header><div><small>Ban Truyền thông</small><h2 id="edit-title">Sửa album</h2></div>
    <button type="button" class="round close" aria-label="Đóng trình chỉnh sửa"></button>
  </header>
  <section class="editing-area">
    <aside>
      <div class="editor-tabs"><button type="button" data-section="scenes" aria-pressed="true">Trang giới thiệu</button>
      <button type="button" data-section="photos">Thư viện ảnh</button></div>
      <select aria-label="Lọc chủ đề" id="edit-group"><option value="">Tất cả chủ đề</option></select>
      <div class="slot-list"></div>
    </aside>
    <div class="editor-fields">
      <label class="mobile-pick">Mục đang sửa<select aria-label="Chọn mục đang sửa" id="edit-target"></select></label>
      <h3 id="item-heading"></h3>
      <section class="image-fields">
        <div class="edit-preview"><img alt="Ảnh đang chọn" /></div>
        <div class="image-actions">
          <button type="button" class="upload">Tải ảnh lên</button>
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
let state,
  selected,
  onSave,
  section,
  source,
  blobs,
  previewURL,
  busy = false,
  dirty = false;
const current = (spec) => ({ ...spec, ...state.entries[spec.key] });
const label = (spec) => spec.label || current(spec).caption;
const nameOf = (spec) =>
  spec.label || topics[spec.group] + ' · ' + String(photos.indexOf(spec) + 1).padStart(2, '0');
const allowLeave = () => !busy && (!dirty || confirm('Bỏ thay đổi chưa lưu ở mục này?'));
function showStatus(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
  $('.save').disabled = !dirty;
}
function dropPreview() {
  if (previewURL) URL.revokeObjectURL(previewURL);
  blobs = null;
  previewURL = null;
  source = undefined;
  upload.value = '';
}
function lock(value) {
  busy = value;
  form.inert = busy;
  form.setAttribute('aria-busy', String(busy));
}
function count() {
  $('#char-count').textContent = caption.value.length + ' / ' + caption.maxLength;
}
function buildList() {
  const nav = $('.editor-tabs');
  for (const b of nav.querySelectorAll('button'))
    b.setAttribute('aria-pressed', String(b.dataset.section === section));
  group.hidden = section !== 'photos';
  list.classList.toggle('tiles', section === 'photos');
  list.replaceChildren();
  target.replaceChildren();
  const options =
    section === 'scenes' ? scenes : photos.filter((p) => !group.value || String(p.group) === group.value);
  for (const spec of options) {
    const item = current(spec);
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(spec === selected));
    button.dataset.key = spec.key;
    button.title = label(spec);
    if (item.source) {
      const img = new Image();
      img.alt = '';
      img.loading = 'lazy';
      img.src = imageURL(item, true);
      button.append(img);
    }
    const text = document.createElement('span');
    text.textContent = label(spec);
    button.append(text);
    button.onclick = () => {
      if (spec !== selected && allowLeave()) select(spec);
    };
    list.append(button);
    target.add(new Option(label(spec), spec.key, false, spec === selected));
  }
}
function select(spec) {
  selected = spec;
  const item = current(spec);
  dirty = false;
  dropPreview();
  showStatus('');
  picker.hidden = true;
  $('.pick').textContent = 'Chọn ảnh có sẵn';
  $('.image-fields').hidden = !spec.source;
  if (spec.source) preview.src = imageURL(item);
  $('#item-heading').textContent = nameOf(spec);
  $('.title-fields').hidden = !spec.title;
  for (const input of [title, accent]) {
    input.disabled = !spec.title;
    input.required = !!spec.title;
    input.value = item[input.name] || '';
  }
  $('.caption-field').hidden = !spec.limit;
  caption.disabled = !spec.limit;
  caption.required = !!spec.limit;
  caption.maxLength = spec.limit || 0;
  caption.value = item.caption || '';
  count();
  $('.restore').disabled = !item.version || Object.keys(state.entries[spec.key]).length === 1;
  buildList();
  $('.editor-fields').scrollTop = 0;
  const active = list.querySelector('[aria-pressed=true]');
  if (active && list.clientHeight) {
    const dy = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (dy < 0 || dy > list.clientHeight - active.offsetHeight)
      list.scrollTop += dy - list.clientHeight / 2 + active.offsetHeight / 2;
  }
}
function close() {
  if (allowLeave()) dialog.close();
}
dialog.oncancel = (e) => {
  e.preventDefault();
  close();
};
dialog.onclose = () => {
  dropPreview();
  preview.removeAttribute('src');
  state = null;
  onSave = null;
};
$('.close').onclick = $('.cancel').onclick = close;
for (const b of dialog.querySelectorAll('[data-section]')) {
  b.onclick = () => {
    if (section === b.dataset.section || !allowLeave()) return;
    section = b.dataset.section;
    group.value = lastGroup = '';
    list.scrollTop = 0;
    select(section === 'scenes' ? scenes[0] : photos[0]);
  };
}
topics.forEach((topic, i) => group.add(new Option(topic, i)));
let lastGroup = '';
group.onchange = () => {
  if (!allowLeave()) {
    group.value = lastGroup;
    return;
  }
  lastGroup = group.value;
  select(photos.find((p) => !group.value || String(p.group) === group.value));
};
target.onchange = () => {
  if (!allowLeave()) {
    target.value = selected.key;
    return;
  }
  select(entries.get(target.value));
};
for (const input of [title, accent, caption])
  input.oninput = () => {
    dirty = true;
    count();
    showStatus('');
  };
$('.pick').onclick = () => {
  picker.hidden = !picker.hidden;
  $('.pick').textContent = picker.hidden ? 'Chọn ảnh có sẵn' : 'Đóng kho ảnh';
  if (!picker.childElementCount) {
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
        source = photo.source;
        preview.src = imageURL(photo);
        if (selected.group != null) {
          caption.value = photo.caption;
          count();
        }
        $('.pick').click();
        dirty = true;
        showStatus('Đã chọn ảnh. Kiểm tra nội dung trước khi lưu.');
      };
    }
  }
};
$('.upload').onclick = () => upload.click();
async function resize(bitmap, size, quality) {
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const jpeg = (q) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
  let blob = await jpeg(quality);
  if (blob?.size > 2000000) blob = await jpeg(0.69);
  if (!blob || blob.size > 2000000) throw Error('Ảnh quá lớn, vui lòng chọn ảnh khác.');
  return blob;
}
upload.onchange = async () => {
  const file = upload.files[0];
  if (!file || busy) return;
  lock(true);
  showStatus('Đang chuẩn bị ảnh…');
  let bitmap;
  try {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 32000000)
      throw Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 32 MB.');
    bitmap = await createImageBitmap(file);
    const next = [
      await resize(bitmap, 2256, 0.87),
      await resize(bitmap, selected.key === 'cover' ? 1080 : 640, 0.79),
    ];
    dropPreview();
    blobs = next;
    previewURL = URL.createObjectURL(blobs[0]);
    preview.src = previewURL;
    if (!picker.hidden) $('.pick').click();
    dirty = true;
    showStatus('Ảnh mới sẽ hiển thị công khai trên album khi bạn lưu.');
  } catch (e) {
    showStatus(e.name === 'Error' ? e.message : 'Không đọc được ảnh này.', true);
  } finally {
    bitmap?.close();
    lock(false);
    upload.value = '';
  }
};
async function post(url, body, type) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': type }, body });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Không thể lưu thay đổi.');
  return data;
}
async function save(reset = false) {
  if (busy) return;
  const cmd = {
    op: 'saveAlbum',
    actor: state.actor,
    key: selected.key,
    version: current(selected).version || 0,
    reset,
  };
  if (!reset) {
    if (selected.limit) cmd.caption = caption.value.trim();
    if (selected.title) {
      cmd.title = title.value.trim();
      cmd.accent = accent.value.trim();
    }
    if ((selected.limit && !cmd.caption) || (selected.title && (!cmd.title || !cmd.accent)))
      return showStatus('Vui lòng điền đầy đủ nội dung.', true);
    if (source) cmd.source = source;
  }
  lock(true);
  showStatus('Đang lưu…');
  try {
    if (!reset && blobs) {
      cmd.photos = [];
      for (const blob of blobs) {
        const { id } = await post('/api/parish/photos', blob, 'image/jpeg');
        cmd.photos.push(id);
      }
    }
    state = await post('/api/parish/album', JSON.stringify(cmd), 'application/json');
    onSave(state);
    select(selected);
    showStatus(reset ? 'Đã khôi phục bản gốc.' : 'Đã lưu thay đổi trên album.');
  } catch (e) {
    showStatus(e.name === 'Error' ? e.message : 'Chưa lưu được. Vui lòng kiểm tra kết nối.', true);
  } finally {
    lock(false);
  }
}
form.onsubmit = (e) => {
  e.preventDefault();
  save();
};
$('.restore').onclick = () => {
  if (confirm('Khôi phục ảnh và nội dung gốc của riêng mục này?')) save(true);
};
export function editAlbum(key, data, callback) {
  if (dialog.open) return;
  state = data;
  onSave = callback;
  section = key.startsWith('photo-') ? 'photos' : 'scenes';
  group.value = lastGroup = '';
  dialog.showModal();
  select(entries.get(key));
}
