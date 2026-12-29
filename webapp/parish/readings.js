import { action, canEditMass, esc, icon, longDate, parts, songKeys, shortDate } from './views.js';
import { tagged, tagPicker } from './wall.js';

const sections = {
  readers: 'Bài đọc 1',
  psalm: 'Đáp ca',
  reader2: 'Bài đọc 2',
  gospel: 'Tin Mừng',
  entrance: parts[0],
  alleluia: parts[2],
  offertory: parts[3],
  communion: parts[4],
  closing: parts[5],
};
const fromSource = ['readers', 'reader2', 'psalm', 'gospel'];
const api = '/api/parish/readings/';
const fileURL = (file) => api + 'file/' + file.id;
export const sectionKey = (key) => (Object.hasOwn(sections, key) ? key : 'readers');
const masses = (s) => s.masses.filter((r) => r.date === s.readingDay);
export function selectedMass(s) {
  const list = masses(s);
  return list.find((m) => m.id === s.readingMass) || list[0];
}
const titleFor = (m, key) =>
  songKeys.includes(key) ? m?.songs[songKeys.indexOf(key)] || '' : m?.passages?.[key]?.title || '';
const ready = (p) => !!(p?.sheet || p?.text || p?.audio);
const label = (m) => (m.time ? m.time + ' · ' : '') + m.title + (m.place ? ' · ' + m.place : '');
const itemLabel = (m, k) => sections[k] + (ready(m?.passages?.[k]) ? ' · Đã đăng' : '');
const selected = (a, b) => (a === b ? 'selected' : '');
function recipients(s, m, key) {
  const ids = m?.readingTags?.[key] || [];
  return s.tagPeople.filter((person) => ids.includes(person.id));
}
function readingPicker(s, m, key) {
  return `<div class="reading-picker">
    ${tagPicker(s, recipients(s, m, key))}
    <small>Chọn tối đa 20 người. Khi lưu, người mới được nhắc sẽ nhận thông báo mở đúng phần này. Phân công phục vụ vẫn giữ nguyên.</small>
  </div>`;
}
export function readingTagForm(s, m, key) {
  return `<form id="readingTagForm" data-section="${key}">
    <div class="sheet">
      <div class="duty"><strong>${sections[key]} · ${esc(label(m))}</strong><span>${longDate(m.date)}</span></div>
      ${readingPicker(s, m, key)}
    </div>
    <footer>${action('close', 'Hủy', '', 'white-btn')}<button type="submit" class="solid">Lưu nhắc tên</button></footer>
  </form>`;
}
export function dailyServices(s) {
  const m = selectedMass(s);
  const options = Object.entries(sections)
    .map(([key, name], i) => {
      const title = titleFor(m, key).split('\n')[0];
      const page = m?.passages?.[key];
      return `${i === 4 ? '<h4>Thánh ca</h4>' : ''}<button type="button" data-action="read-section" data-section="${key}" aria-pressed="${key === s.readingSection}" class="reader-index-item">
     ${icon(i < 4 && key !== 'psalm' ? 'book-open' : 'music-2')}<span>${name}${title ? '<small>' + esc(title) + '</small>' : ''}</span>${page?.audio ? icon('audio-lines') : ready(page) ? icon('file-text') : icon('chevron-right')}</button>`;
    })
    .join('');
  return `<h3>${icon('book-open-text')} Bài đọc và thánh ca</h3><div class="reader-list">${options}</div>
 <div class="reader-calendar">${m ? action('view-mass', 'Chi tiết lễ', 'calendar-days', 'text-link', `data-id="${m.id}"`) : ''}${action('reading-calendar', 'Lịch tháng', 'calendar-days', 'text-link')}</div>`;
}
export function dailyReadings(s) {
  const m = selectedMass(s),
    day = s.readingDay,
    key = s.readingSection,
    entry = m?.passages?.[key];
  const title = titleFor(m, key);
  const list = masses(s);
  const board = canEditMass(s.user);
  const next = !m ? s.masses.find((x) => x.date > day) : null;
  return `<div class="reading-feature">
    <div class="reading-source">${icon('calendar-days')}${longDate(day)}</div>
    <h3>${m ? esc(m.title) : 'Lời Chúa mỗi ngày'}</h3>
    ${m?.time || m?.place ? '<strong>' + esc([m.time, m.place].filter(Boolean).join(' · ')) + '</strong>' : ''}
    ${!m ? `<p>Giáo xứ chưa có lịch lễ ngày này.</p><div class="actions">${board ? action('new-mass', 'Thêm lễ ngày này', 'calendar-plus', 'solid') : ''}${next ? action('reading-day', 'Lễ tiếp theo · ' + shortDate(next.date), 'chevron-right', 'white-btn', `data-day="${next.date}"`) : ''}</div>` : ''}
   </div>
   ${list.length > 1 ? `<label class="reader-label">Chọn lễ trong ngày<select id="readingMass">${list.map((r) => `<option value="${r.id}" ${selected(r.id, m.id)}>${esc(label(r))}</option>`).join('')}</select></label>` : ''}
   <label class="reader-label reader-mobile">Bài đọc và thánh ca<select id="readingPart">${Object.keys(
     sections,
   )
     .map((k) => `<option value="${k}" ${selected(k, key)}>${esc(itemLabel(m, k))}</option>`)
     .join('')}</select></label>
   <div class="reader-head"><h3>${sections[key]}</h3>${board && m ? `<div class="reader-tools">
     ${action('tag-reading', '@ Nhắc tên', '', 'white-btn')}
     ${action('edit-reading', entry ? 'Chỉnh sửa' : 'Thêm nội dung', 'pencil', 'soft')}
   </div>` : ''}</div>
   ${board && m ? tagged(recipients(s, m, key)) : ''}
   <article class="reader-article">
    ${title ? `<h4>${esc(title)}</h4>` : ''}
    ${entry?.audio ? `<audio controls preload="metadata" src="${fileURL(entry.audio)}" aria-label="Nghe ${sections[key]}"></audio>` : ''}
    <div id="readingBody" aria-live="polite"></div>
    ${entry?.sheet ? (entry.sheet.type === 'application/pdf' ? `<div id="readerPdf" aria-label="Bản PDF"><p>Đang mở bản PDF…</p></div>` : `<img src="${fileURL(entry.sheet)}" alt="Bản ${sections[key]}">`) : ''}
    ${ready(entry) ? '<small class="source-note">Nội dung do Ban Điều hành đăng</small>' : ''}
   </article>
   <div class="reader-calendar reader-mobile">${m ? action('view-mass', 'Chi tiết lễ', 'calendar-days', 'text-link', `data-id="${m.id}"`) : ''}${action('reading-calendar', 'Lịch tháng', 'calendar-days', 'text-link')}</div>`;
}
export function readingsPage(s) {
  return `<div class="page-heading"><div><h2>Bài đọc Thánh lễ</h2><p>Chọn ngày và lễ để đọc Lời Chúa, xem bản nhạc hoặc nghe bản thu.</p></div></div>
 <section class="readings-layout">
   <div class="panel scripture"><div class="reading-date">
    ${action('reading-shift', '', 'chevron-left', 'bare', 'data-dir="-1" aria-label="Ngày trước"')}
    <input type="date" id="readingDate" min="1000-01-01" max="9999-12-31" value="${s.readingDay}" aria-label="Ngày bài đọc">
    ${action('reading-shift', '', 'chevron-right', 'bare', 'data-dir="1" aria-label="Ngày sau"')}
    ${action('reading-today', 'Hôm nay', '', 'white-btn')}
   </div><div id="dailyReadings">${dailyReadings(s)}</div></div>
   <aside class="panel reading-services" id="dailyServices">${dailyServices(s)}</aside>
 </section>`;
}

async function readText(file) {
  const res = await fetch(fileURL(file), { cache: 'no-store' });
  if (!res.ok) throw new Error('Không mở được bản văn. Hãy tải lại trang trước khi sửa.');
  return res.text();
}
let source, pdfTask;
export function stopReader() {
  source?.abort();
  source = null;
  if (pdfTask) pdfTask.destroy().catch(() => {});
  pdfTask = null;
}
async function showPdf(panel, file) {
  const showError = () => {
    if (panel.isConnected)
      panel.innerHTML = `<p>Không hiển thị được bản PDF trên thiết bị này.</p><a download="${esc(file.name)}" href="${fileURL(file)}">Tải bản PDF</a>`;
  };
  try {
    const lib = await import('../vendor/pdfjs/pdf.js');
    if (!panel.isConnected) return;
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf-worker.js', import.meta.url).href;
    pdfTask = lib.getDocument({
      url: fileURL(file),
      isEvalSupported: false,
      enableXfa: false,
      useSystemFonts: true,
      disableAutoFetch: true,
      disableStream: true,
    });
    const doc = await pdfTask.promise;
    if (!panel.isConnected) return;
    panel.innerHTML =
      '<canvas></canvas><div class="pdf-controls"><button type="button" class="white-btn">Trang trước</button><span></span><button type="button" class="white-btn">Trang sau</button></div>';
    const canvas = panel.querySelector('canvas'),
      [prev, next] = panel.querySelectorAll('button');
    let number = 1;
    async function paint(n) {
      try {
        prev.disabled = next.disabled = true;
        const page = await doc.getPage(n);
        if (!panel.isConnected) return;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(1700 / base.width, 2300 / base.height) });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        number = n;
        panel.querySelector('span').textContent = n + ' / ' + doc.numPages;
        prev.disabled = n === 1;
        next.disabled = n === doc.numPages;
        page.cleanup();
      } catch {
        showError();
      }
    }
    prev.onclick = () => paint(number - 1);
    next.onclick = () => paint(number + 1);
    await paint(1);
  } catch {
    showError();
  }
}
export async function mountReader(s) {
  stopReader();
  const body = document.getElementById('readingBody');
  if (!body) return;
  const m = selectedMass(s),
    key = s.readingSection,
    entry = m?.passages?.[key];
  if (entry?.sheet?.type === 'application/pdf') showPdf(document.getElementById('readerPdf'), entry.sheet);
  if (ready(entry) && !entry.text) {
    body.hidden = true;
    return;
  }
  const empty =
    key === 'reader2' ? 'Chưa có Bài đọc 2. Một số lễ chỉ có một bài đọc.' : 'Chưa có nội dung cho phần này.';
  const note = (message) => {
    body.innerHTML = `<p class="reader-note">${esc(message)}</p>`;
  };
  const display = (value, by = '') => {
    body.innerHTML = `<div class="reading-prose">${esc(value)}</div>${by ? '<small class="source-note">' + esc(by) + '</small>' : ''}`;
  };
  if (entry?.text) {
    note('Đang mở bản văn…');
    try {
      display(await readText(entry.text));
    } catch (err) {
      note(err.message);
    }
    return;
  }
  if (!fromSource.includes(key)) {
    note(m ? 'Chưa có lời bài hát, bản nhạc hoặc bản thu.' : 'Chưa có lễ để xem thánh ca ngày này.');
    return;
  }
  const multiple = masses(s).length > 1;
  if (multiple && !s.showDailySource) {
    note('Lễ này chưa có bản văn riêng. Có nhiều lễ trong ngày, hãy đối chiếu tên lễ khi đọc bản chung.');
    body.insertAdjacentHTML(
      'beforeend',
      action('daily-source', 'Xem bản chung trong ngày', 'book-open', 'text-link'),
    );
    return;
  }
  const controller = (source = new AbortController());
  note('Đang tải bản văn trong ngày từ KPV…');
  try {
    const res = await fetch(api + 'kpv/' + s.readingDay, { signal: controller.signal, cache: 'no-store' });
    if (res.status === 404) return note(empty);
    if (!res.ok) throw Error();
    const { sections } = await res.json();
    if (!sections) throw Error();
    if (!sections[key]) return note(empty);
    display(sections[key], 'Bản văn trong ngày · Nhóm Phiên Dịch Các Giờ Kinh Phụng Vụ (KPV)');
  } catch {
    if (!controller.signal.aborted)
      note(
        'Chưa nhận được bản văn từ KPV. ' +
          (m
            ? 'Ban Điều hành có thể đăng nội dung trực tiếp cho lễ này.'
            : 'Ban Điều hành có thể thêm lịch lễ và đăng bản văn tại đây.'),
      );
  }
}
function upload(field, label, accept, limit, existing) {
  return `<div class="reader-upload"><label>${label}<input type="file" name="${field}" accept="${accept}"></label>
 <small>${limit}</small>${existing ? `<label class="reader-clear"><input name="clear_${field}" type="checkbox"> Gỡ tệp “${esc(existing.name)}”</label>` : ''}</div>`;
}
export function passageForm(m, key, s) {
  const entry = m.passages?.[key],
    song = songKeys.includes(key);
  return `<form id="passageForm" data-section="${key}">
 <div class="sheet"><div class="duty"><strong>${esc(label(m))}</strong><span>${longDate(m.date)} · ${sections[key]}</span></div>
 <label>${song ? 'Tên bài hát và tác giả' : 'Tiêu đề hoặc trích dẫn'}<textarea rows="2" name="title" maxlength="500" placeholder="${song ? 'Tên bài hát' : 'Có thể để trống'}">${esc(titleFor(m, key))}</textarea></label>
 <label>${song ? 'Lời bài hát hoặc bản văn' : 'Bản văn'}<textarea name="text" maxlength="35000" rows="9" placeholder="Nhập hoặc dán nội dung tại đây" ${entry?.text ? 'disabled' : ''}></textarea></label>
 <label class="reader-import">Nhập từ tệp văn bản (.txt)<input type="file" accept=".txt,text/plain" id="importText" ${entry?.text ? 'disabled' : ''}></label>
 ${upload('sheet', 'Bản đọc hoặc bản nhạc', '.pdf,.png,.jpg,.jpeg,.webp', 'PDF, JPG, PNG, WebP · tối đa 8 MB', entry?.sheet)}
 ${upload('audio', 'Bản thu', '.mp3,.wav,.m4a,.ogg', 'MP3, WAV, M4A, OGG · tối đa 20 MB', entry?.audio)}
 ${readingPicker(s, m, key)}
 <small>Sau khi lưu, mọi người đều có thể xem. Chỉ đăng nội dung bạn có quyền chia sẻ. Tệp mới thay thế tệp cũ cùng loại.</small>
 ${entry ? action('remove-reading', 'Gỡ nội dung đã đăng', '', 'danger-link') : ''}
 </div>
 <footer>${action('close', 'Hủy', '', 'white-btn')}<button type="submit" class="solid" ${entry?.text ? 'disabled' : ''}>${entry?.text ? 'Đang tải…' : 'Lưu nội dung'}</button></footer>
 </form>`;
}
export async function prepareEditor(form, m, onError) {
  const area = form.elements.text,
    picker = form.querySelector('#importText'),
    save = form.querySelector('[type=submit]');
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    picker.value = '';
    if (file.size > 140000 || !file.name.toLowerCase().endsWith('.txt'))
      return onError('Chọn tệp .txt tối đa 35.000 ký tự.');
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (!form.isConnected) return;
      if (text.length > 35000 || text.includes('\0'))
        return onError('Kiểm tra nội dung tệp. Tối đa 35.000 ký tự.');
      if (!area.value || confirm('Thay nội dung trong ô bằng tệp vừa chọn?')) area.value = text;
    } catch {
      if (form.isConnected) onError('Cần tệp văn bản được lưu ở dạng UTF-8.');
    }
  };
  const file = m.passages?.[form.dataset.section]?.text;
  if (!file) return;
  try {
    area.value = await readText(file);
    save.disabled = area.disabled = picker.disabled = false;
    save.textContent = 'Lưu nội dung';
  } catch (err) {
    if (form.isConnected) {
      save.textContent = 'Chưa tải được';
      onError(err.message);
    }
  }
}
export async function savePassage(form, m, user, remove) {
  const data = new FormData(form);
  if (form.id === 'readingTagForm') data.set('mode', 'tags');
  if (form.querySelector('.tag-picker')) data.set('syncTags', 'yes');
  if (!remove && data.getAll('tags').length > 20) throw new Error('Chọn tối đa 20 người.');
  if (remove) data.set('remove', 'yes');
  data.set('version', String(m.version));
  const res = await fetch(api + m.id + '/' + form.dataset.section, {
    method: 'POST',
    headers: { 'X-Parish-Actor': user.id },
    body: data,
  });
  if (!res.ok) {
    const result = await res.json().catch(() => ({}));
    throw new Error(result.error || 'Không lưu được. Hãy kiểm tra dung lượng tệp và kết nối.');
  }
  return res.json();
}
