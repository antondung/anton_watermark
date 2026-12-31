import { $, drag, icon, notify, download, escapeHtml as esc } from './ui.js';
import { displayTimestamp } from '../parish/dates.js';
import {
  active,
  byLayer,
  clamp,
  compound,
  copyClip,
  end,
  lengthOf,
  newClip,
  newProject,
  outputSize,
  parseSrt,
  range,
  slice,
  split,
  timecode,
  toSrt,
  uid,
  switchSequence,
} from './timeline.js';
import { readMedia, waveform } from './media.js';
import { Renderer } from './render.js';
import { encode, formats } from './export.js';
import { loadDraft, saveDraft, listDrafts, deleteDraft } from './draft.js';
import { player } from './player.js';
import { inspector } from './inspector.js';
import { timeline } from './rail.js';
import { setupAudioAI } from './ai.js';

for (const el of document.querySelectorAll('[data-icon]')) {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  if (el.title) el.setAttribute('aria-label', el.title);
}
let groupId,
  draftId = 'project',
  saving,
  importing = false,
  generation = 0,
  allowSave = true;
const history = [],
  future = [];
const ui = {
  project: newProject(),
  media: new Map(),
  selection: new Set(),
  time: 0,
  get inside() {
    return !!groupId;
  },
  get playing() {
    return playback.playing;
  },
  get group() {
    return this.project.clips.find((c) => c.id === groupId);
  },
  get clips() {
    return this.group?.children ?? this.project.clips;
  },
  selected() {
    return this.clips.filter((c) => this.selection.has(c.id));
  },
  begin,
  select,
  refresh,
  light,
  open,
  cut,
  action,
  insert,
  analyze,
  tick(follow) {
    rail.tick();
    details.update();
    if (follow) rail.follow();
  },
  chooseBand(n) {
    details.chooseBand(n);
  },
};
const playback = player(ui);
for (const fn of ['pause', 'seek', 'preview', 'pick']) ui[fn] = playback[fn];
const details = inspector(ui);
const rail = timeline(ui);
ui.openAI = setupAudioAI(ui, library, rail, () => importing);
const snapshot = () => structuredClone({ project: ui.project, groupId, time: ui.time, selection: ui.selection });

function begin() {
  ui.pause();
  history.push(snapshot());
  if (history.length > 60) history.shift();
  future.length = 0;
}

function restore(src, dest) {
  if (!src.length) return;
  ui.pause();
  dest.push(snapshot());
  const state = src.pop();
  groupId = state.groupId;
  Object.assign(ui, { project: state.project, time: state.time, selection: state.selection });
  refresh();
}

function persist() {
  if (!allowSave) return;
  clearTimeout(saving);
  const id = ++generation;
  $('saveState').textContent = 'Đang lưu…';
  saving = setTimeout(async () => {
    try {
      await saveDraft(ui.project, ui.media, draftId);
      if (generation === id) $('saveState').textContent = 'Đã lưu trên máy';
    } catch {
      $('saveState').textContent = 'Chưa lưu được';
      notify('Không lưu được bản nháp. Kiểm tra dung lượng trình duyệt trước khi đóng.');
    }
  }, 350);
}

function light() {
  const group = ui.group;
  if (group && !group.trimmed) group.duration = Math.max(0.05, lengthOf(group.children) - group.offset);
  ui.time = clamp(ui.time, 0, lengthOf(ui.clips));
  $('undo').disabled = !history.length;
  $('redo').disabled = !future.length;
  rail.draw();
  ui.preview();
  persist();
}

function refresh(save = true) {
  ui.pick(false);
  const ids = [ui.project.sequence, ...Object.keys(ui.project.others).map(Number)].sort((a, b) => a - b);
  $('sequence').innerHTML =
    ids.map((id) => '<option value="' + id + '">Dòng ' + id + '</option>').join('') +
    '<option value="new">+ Thêm dòng</option>';
  $('sequence').value = ui.project.sequence;
  $('sequence').hidden = ui.inside;
  $('name').value = ui.project.name;
  $('ratio').value = ui.project.ratio;
  $('bg').value = ui.project.background;
  applyLayout();
  if (save) light();
  else {
    rail.draw();
    ui.preview();
    $('undo').disabled = $('redo').disabled = true;
  }
  details.show();
}

function select(clips) {
  ui.pick(false);
  ui.selection = new Set(clips.map((c) => c.id));
  rail.draw();
  details.show();
}

$('sequence').onchange = () => {
  begin();
  const id =
    $('sequence').value === 'new'
      ? Math.max(ui.project.sequence, ...Object.keys(ui.project.others).map(Number)) + 1
      : +$('sequence').value;
  switchSequence(ui.project, id);
  ui.time = 0;
  ui.selection.clear();
  refresh();
  rail.fit();
};

function replace(clips) {
  ui.clips.splice(0, ui.clips.length, ...clips);
}

function open(c) {
  if (!c.children || ui.inside) return;
  ui.pause();
  c.trimmed = end(c) - c.start + c.offset < lengthOf(c.children) - 0.001;
  groupId = c.id;
  ui.time = clamp(ui.time - c.start + c.offset, 0, lengthOf(c.children));
  select([]);
  refresh();
}
$('root').onclick = () => {
  ui.pause();
  const c = ui.group;
  groupId = null;
  ui.time = c.start + clamp(ui.time - c.offset, 0, c.duration);
  select([c]);
  refresh();
};

function action(c, name) {
  if (name === 'detach') {
    const audio = copyClip(c);
    audio.kind = 'audio';
    audio.track = 0;
    audio.mute = false;
    c.mute = true;
    ui.clips.push(audio);
    select([audio]);
  } else if (name === 'ungroup') {
    const children = [];
    for (const child of c.children) {
      const a = Math.max(c.offset, child.start),
        b = Math.min(c.offset + c.duration, end(child));
      if (b <= a) continue;
      const item = slice(child, a - child.start, b - child.start);
      item.start = c.start + a - c.offset;
      children.push(item);
    }
    replace(ui.clips.filter((i) => i !== c).concat(children));
    select(children);
  } else if (name === 'dissolve') {
    const before = ui.clips
      .filter((i) => i.track === c.track && i.start < c.start)
      .sort(byLayer)
      .at(-1);
    if (!before) return notify('Chọn clip có một clip trước trên cùng rãnh.');
    const duration = Math.min(1, before.duration / 2, c.duration / 2);
    c.start = end(before) - duration;
    c.fadeIn = duration;
    c.enter = 'fade';
    ui.time = c.start + duration / 2;
  }
}

function cut() {
  const targets = ui.selection.size ? ui.selected() : ui.clips.filter((c) => active(c, ui.time));
  const parts = targets.map((c) => split(c, ui.time)).filter((pair) => pair.length === 2);
  if (!parts.length) return notify('Đặt vạch phát bên trong clip cần tách.');
  begin();
  for (const [left, right] of parts) {
    const i = ui.clips.findIndex((c) => c.id === left.id);
    ui.clips.splice(i, 1, left, right);
  }
  select(parts.map((p) => p[1]));
  refresh();
}

$('cut').onclick = cut;
$('undo').onclick = () => restore(history, future);
$('redo').onclick = () => restore(future, history);
$('group').onclick = () => {
  if (ui.inside || ui.selection.size < 2) return;
  begin();
  const c = compound(ui.selected());
  replace(ui.clips.filter((i) => !ui.selection.has(i.id)).concat(c));
  select([c]);
  refresh();
};
$('link').onclick = () => {
  const clips = ui.selected();
  if (clips.length < 2) return;
  begin();
  const unlink = clips[0].link && clips.every((c) => c.link === clips[0].link);
  const id = uid();
  for (const c of clips) {
    if (unlink) delete c.link;
    else c.link = id;
  }
  refresh();
};
$('remove').onclick = () => {
  if (!ui.selection.size) return;
  begin();
  replace(ui.clips.filter((c) => !ui.selection.has(c.id)));
  select([]);
  refresh();
};
$('duplicate').onclick = () => {
  const list = ui.selected();
  if (!list.length) return;
  begin();
  const delta = lengthOf(list) - Math.min(...list.map((c) => c.start));
  const copies = list.map((c) => ({ ...copyClip(c), start: c.start + delta }));
  ui.clips.push(...copies);
  ui.time += delta;
  select(copies);
  refresh();
  rail.follow();
};

for (const [i, id] of ['markI', 'markO'].entries())
  $(id).onclick = () => {
    const t = ui.time;
    if ((i === 1 && t <= 0) || (i === 0 && t >= lengthOf(ui.clips))) return notify('Chọn một mốc nằm trong video.');
    begin();
    ui.project.marks[i] = t;
    const [a, b] = range(ui.project);
    if (b <= a) ui.project.marks[1 - i] = null;
    light();
  };
$('clear').onclick = () => {
  begin();
  ui.project.marks = [null, null];
  light();
};

function library() {
  const files = [...ui.media.values()];
  for (const m of files) if (m.kind === 'audio' && m.duration < 600 && !m.wave && !m.analyzing) analyze(m);
  $('drop').hidden = !!files.length;
  $('bin').innerHTML = files
    .map(
      (m) =>
        '<button draggable="true" data-media="' +
        m.id +
        '" title="' +
        esc(m.name) +
        ' · Bấm để thêm">' +
        (m.thumb ? '<img draggable="false" alt="" src="' + m.thumb + '">' : icon('music')) +
        '<small>' +
        esc(m.name) +
        '</small>' +
        (m.kind === 'image' ? '' : '<em>' + timecode(m.duration, false) + '</em>') +
        '</button>',
    )
    .join('');
  $('fileInfo').textContent = files.length
    ? 'Bấm để thêm hoặc kéo tệp vào rãnh.'
    : 'Tệp được xử lý ngay trên thiết bị.';
}

async function analyze(m) {
  if (m.analyzing) return;
  m.analyzing = true;
  try {
    m.wave = await waveform(m);
    rail.draw();
  } catch {
    notify('Không tạo được dạng sóng của ' + m.name);
  } finally {
    m.analyzing = false;
  }
}

function mediaClip(m, at, track) {
  const audio = m.kind === 'audio';
  const row = audio ? Math.min(track ?? 0, 0) : Math.max(track ?? 1, 1);
  const start = at ?? (row === 1 ? lengthOf(ui.clips.filter((c) => c.track === 1)) : ui.time);
  return newClip(m.kind, start, m.duration, row, { media: m.id });
}
function insert(id, at, track) {
  const m = ui.media.get(id);
  if (!m) return;
  begin();
  const c = mediaClip(m, at, track);
  ui.clips.push(c);
  ui.time = c.start;
  select([c]);
  refresh();
  rail.follow();
}

function textClip(style = 'heading') {
  const preset = {
    heading: { text: 'Tiêu đề', fontSize: 10, shadow: true },
    caption: { text: 'Phụ đề', fontSize: 5, y: 87, outline: true },
    gold: { text: 'Kỷ niệm', fontSize: 10, font: 'Georgia', italic: true, color: '#ffdb99', bold: false },
    label: { text: 'Ghi chú', fontSize: 6, box: true, color: '#52e1c3', y: 78 },
  };
  const left = lengthOf(ui.clips) - ui.time;
  return newClip('text', ui.time, left > 0.05 ? Math.min(4, left) : 4, 3, {
    color: '#ffffff',
    font: 'Arial',
    bold: true,
    ...preset[style],
  });
}

async function importFiles(files, drop) {
  if (importing || !files.length) return;
  importing = true;
  const items = [],
    errors = [];
  ui.pause();
  $('import').disabled = true;
  try {
    for (const file of files) {
      $('fileInfo').textContent = 'Đang đọc ' + file.name;
      try {
        if (/\.srt$/i.test(file.name)) {
          const cues = parseSrt(await file.text());
          if (!cues.length) throw new Error('Không tìm thấy phụ đề SRT hợp lệ.');
          items.push(...cues.map((cue) => Object.assign(textClip('caption'), cue)));
        } else items.push(await readMedia(file));
      } catch (err) {
        errors.push(file.name + ' · ' + err.message);
      }
    }
    if (items.length) {
      begin();
      const first = !ui.clips.length,
        added = [];
      let audioAt = drop?.at ?? ui.time,
        videoAt = drop?.at;
      for (const m of items) {
        let c = m;
        if (m.file) {
          ui.media.set(m.id, m);
          if (first && m.width && !added.some((item) => item.track === 1)) {
            const match = [...$('ratio').options].find((option) => {
              const [w, h] = option.value.split(':').map(Number);
              return Math.abs(m.width / m.height - w / h) < 0.01;
            });
            ui.project.ratio = match?.value ?? (m.width > m.height ? '16:9' : '9:16');
          }
          c = mediaClip(m, m.kind === 'audio' ? audioAt : videoAt, drop?.track);
          if (m.kind === 'audio') audioAt = end(c);
          else if (drop) videoAt = end(c);
        }
        added.push(c);
        ui.clips.push(c);
      }
      ui.time = added[0].start;
      library();
      select([added[0]]);
      refresh();
      rail.fit();
      if (matchMedia('(max-width:680px)').matches) $('rail').scrollTop = 42;
    }
  } finally {
    importing = false;
    $('import').disabled = false;
    if (errors.length) {
      library();
      notify(errors.join(' · ').slice(0, 450));
    }
  }
}

$('bin').onclick = (e) => {
  const id = e.target.closest('[data-media]')?.dataset.media;
  if (id) insert(id);
};
$('bin').ondragstart = (e) => e.dataTransfer.setData('application/x-gxtt', e.target.dataset.media);
for (const id of ['import', 'drop', 'choose', 'srtIn']) $(id).onclick = () => $('files').click();
$('files').onchange = (e) => {
  importFiles([...e.target.files]);
  e.target.value = '';
};
document.ondragover = (e) => {
  e.preventDefault();
  if (e.dataTransfer.types.includes('Files')) document.body.classList.add('dragging');
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
};
document.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const lane = e.target.closest('.lane');
  if (!document.querySelector('dialog[open]'))
    importFiles([...e.dataTransfer.files], lane ? { at: rail.pos(e), track: +lane.dataset.track } : null);
};

$('tabs').onclick = async (e) => {
  const page = e.target.closest('button')?.dataset.page;
  if (!page) return;
  for (const b of $('tabs').children) {
    b.classList.toggle('on', b.dataset.page === page);
    $(b.dataset.page).hidden = b.dataset.page !== page;
  }
  if (page === 'art' && !$('graphics').children.length) {
    try {
      const { graphics } = await (await fetch('./assets/meitu-text/manifest.json')).json();
      $('graphics').innerHTML = graphics
        .map(
          (g) =>
            '<button data-src="' +
            esc(g.file) +
            '" title="' +
            esc(g.label) +
            '"><img loading="lazy" alt="' +
            esc(g.label) +
            '" src="./assets/meitu-text/' +
            esc(g.file) +
            '"></button>',
        )
        .join('');
    } catch {
      notify('Chưa tải được thư viện đồ họa.');
    }
  }
};

async function overlay(src, name, logo = false) {
  try {
    const res = await fetch(src);
    if (!res.ok) throw new Error('Không tải được ảnh.');
    const m = await readMedia(new File([await res.blob()], name, { type: 'image/png' }));
    begin();
    ui.media.set(m.id, m);
    const duration = lengthOf(ui.clips);
    const c = mediaClip(m, logo ? 0 : ui.time, logo ? 4 : 2);
    if (logo) Object.assign(c, { x: 82, y: 13, scale: 29, duration: duration || 5 });
    else Object.assign(c, { scale: 32, duration: Math.min(5, duration - ui.time) || 5 });
    ui.clips.push(c);
    library();
    select([c]);
    refresh();
  } catch (err) {
    notify(err.message);
  }
}
$('logo').onclick = () => overlay('./assets/logo-trimmed.png', 'Logo GX', true);
$('graphics').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) overlay('./assets/meitu-text/' + b.dataset.src, b.title);
};
$('titles').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b || (!b.dataset.preset && b.id !== 'addText')) return;
  begin();
  const c = textClip(b.dataset.preset);
  ui.clips.push(c);
  select([c]);
  refresh();
  const input = $('props').querySelector('textarea');
  input?.focus();
  input?.select();
};
$('srtOut').onclick = () => {
  const srt = toSrt(ui.clips);
  if (!srt) return notify('Dòng thời gian này chưa có văn bản.');
  download(new Blob([srt], { type: 'text/plain;charset=utf-8' }), ui.project.name + '.srt');
};

async function capture(freeze) {
  ui.pause();
  const renderer = new Renderer(ui.media);
  try {
    const time = Math.min(ui.time, Math.max(0, lengthOf(ui.clips) - 0.0001));
    const frame = await renderer.render(ui.project, time, +$('size').value, ui.clips);
    const blob = await new Promise((resolve) => frame.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Máy không đủ bộ nhớ tạo ảnh.');
    if (!freeze) return download(blob, ui.project.name + '.png');
    const m = await readMedia(new File([blob], 'Khung tĩnh.png', { type: 'image/png' }));
    begin();
    ui.media.set(m.id, m);
    const c = mediaClip(m, ui.time, Math.min(8, Math.max(...ui.clips.map((c) => c.track), 1) + 1));
    c.duration = 2;
    ui.clips.push(c);
    library();
    select([c]);
    refresh();
  } catch (err) {
    notify(err.message);
  } finally {
    await renderer.close();
  }
}
$('still').onclick = () => capture(false);
$('freeze').onclick = () => capture(true);

function applyLayout() {
  for (const side of ['left', 'right', 'bottom']) {
    const n = ui.project.layout[side];
    document.body.style.setProperty('--' + side, n ? n + 'px' : '');
  }
}
for (const side of ['left', 'right', 'bottom'])
  $(side).onpointerdown = (e) => {
    drag(
      e,
      (event) => {
        ui.project.layout[side] = clamp(
          side === 'left'
            ? event.clientX
            : side === 'right'
              ? innerWidth - event.clientX
              : innerHeight - event.clientY,
          100,
          innerWidth,
        );
        applyLayout();
      },
      persist,
    );
  };
$('resetLayout').onclick = () => {
  ui.project.layout = {};
  applyLayout();
  persist();
  $('guide').close();
};
$('layoutDefault').onclick = () => {
  $('resetLayout').click();
  $('preferences').close();
};
$('selectLeft').onclick = () => select(ui.clips.filter((c) => c.start < ui.time));
$('selectRight').onclick = () => select(ui.clips.filter((c) => end(c) > ui.time));
async function refreshProjects() {
  const list = await listDrafts();
  const choices = list.filter((entry) => entry.id !== draftId);
  $('drafts').replaceChildren(
    new Option('Đang mở · ' + ui.project.name, draftId),
    ...choices.map(
      (entry) => new Option(entry.name + ' · ' + displayTimestamp(entry.time, { seconds: true, local: true }), entry.id),
    ),
  );
  $('drafts').onchange();
}
$('drafts').onchange = () => {
  $('loadProject').disabled = $('removeProject').disabled = !$('drafts').value || $('drafts').value === draftId;
};
$('loadProject').onclick = () => switchProject($('drafts').value);
$('removeProject').onclick = async () => {
  const draft = $('drafts').selectedOptions[0];
  if (
    !draft ||
    draft.value === draftId ||
    !confirm('Xóa dự án “' + draft.text + '” cùng bản sao tư liệu trên trình duyệt này?')
  )
    return;
  try {
    await deleteDraft(draft.value);
    await refreshProjects();
  } catch {
    alert('Không thể xóa dự án. Hãy kiểm tra lại bộ nhớ trình duyệt.');
  }
};
$('settings').onclick = () => {
  ui.pause();
  $('preferences').showModal();
  refreshProjects().catch(() => {
    $('drafts').replaceChildren();
    $('drafts').onchange();
  });
  $('retention').value = localStorage.getItem('gxtt-cache-days') ?? '30';
};
$('retention').onchange = () => {
  localStorage.setItem('gxtt-cache-days', $('retention').value);
  navigator.serviceWorker?.controller?.postMessage({ type: 'cache-days', days: +$('retention').value });
};
$('cleanNow').onclick = () => {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) {
    $('cacheReport').textContent = 'Tải lại ứng dụng để kích hoạt bộ nhớ ngoại tuyến.';
    return;
  }
  const channel = new MessageChannel();
  channel.port1.onmessage = (e) => {
    $('cacheReport').textContent = 'Đã xóa ' + e.data + ' tệp đệm. Bản nháp vẫn được giữ.';
    channel.port1.close();
  };
  worker.postMessage({ type: 'clean-cache' }, [channel.port2]);
};
$('help').onclick = () => {
  ui.pause();
  $('guide').showModal();
};
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
$('ratio').onchange = () => {
  begin();
  ui.project.ratio = $('ratio').value;
  refresh();
};
$('bg').onchange = () => {
  begin();
  ui.project.background = $('bg').value;
  refresh();
};
$('name').onchange = () => {
  ui.project.name = $('name').value.trim() || 'Dự án mới';
  refresh();
};
function disposeMedia(media) {
  for (const m of media.values()) {
    m.input?.dispose();
    m.image?.close();
  }
  media.clear();
}

async function switchProject(id) {
  if (importing || id === draftId) return;
  importing = true;
  ui.pause();
  $('preferences').close();
  document.body.inert = true;
  const nextMedia = new Map();
  try {
    clearTimeout(saving);
    generation++;
    if (
      allowSave &&
      (history.length ||
        ui.media.size ||
        ui.clips.length ||
        ui.project.name !== 'Dự án mới' ||
        Object.keys(ui.project.layout).length ||
        id)
    )
      await saveDraft(ui.project, ui.media, draftId);
    const draft = id ? await loadDraft(id) : null;
    if (id && !draft) throw new Error('Dự án đã bị xóa.');
    for (const [key, file] of draft?.files || []) nextMedia.set(key, await readMedia(file, key));
    await playback.release();
    const nextProject = { ...newProject(), ...draft?.project };
    const nextId = id || 'draft-' + uid();
    await saveDraft(nextProject, nextMedia, nextId);
    disposeMedia(ui.media);
    for (const [key, m] of nextMedia) ui.media.set(key, m);
    nextMedia.clear();
    draftId = nextId;
    ui.project = nextProject;
    ui.time = 0;
    groupId = null;
    allowSave = true;
    history.length = future.length = 0;
    ui.selection.clear();
    library();
    refresh(false);
    rail.fit();
    $('saveState').textContent = 'Đã lưu trên máy';
  } catch (err) {
    disposeMedia(nextMedia);
    notify('Không chuyển được dự án. ' + err.message);
    persist();
  } finally {
    document.body.inert = false;
    importing = false;
  }
}
$('new').onclick = () => switchProject();
$('back').onclick = () => {
  ui.pause();
  if (window.frameElement) window.frameElement.closest('dialog').close();
  else location.href = './index.html';
};

let controller;
function summary() {
  const [a, b] = range(ui.project);
  $('summary').textContent =
    outputSize(ui.project.ratio, +$('size').value).join(' × ') + ' px · ' + timecode(a) + ' – ' + timecode(b);
}
$('diskRow').hidden = !window.showSaveFilePicker;
$('export').onclick = () => {
  ui.pause();
  summary();
  $('exportInfo').textContent = 'Giữ trang này mở trong lúc xuất video.';
  $('exportBox').showModal();
};
$('size').onchange = summary;
$('cancel').onclick = () => controller?.abort();
$('exportBox').oncancel = (e) => {
  if (controller) {
    e.preventDefault();
    controller.abort();
  }
};
$('start').onclick = async () => {
  const ext = $('format').value;
  const name = ui.project.name.replace(/[\\/:*?"<>|]/g, '_') + '.' + ext;
  const info = $('exportInfo');
  const busy = (value) => {
    $('config').disabled = $('start').hidden = $('exportBox').querySelector('[data-close]').disabled = value;
    $('cancel').hidden = $('progress').hidden = !value;
  };
  try {
    controller = new AbortController();
    busy(true);
    $('progress').value = 0;
    info.textContent = 'Đang chuẩn bị…';
    let handle;
    if ($('disk').checked)
      handle = await showSaveFilePicker({
        suggestedName: name,
        types: [{ description: ext.toUpperCase(), accept: { [formats[ext].mime]: ['.' + ext] } }],
      });
    await playback.release();
    const blob = await encode(ui.project, ui.media, {
      ext,
      edge: +$('size').value,
      fps: +$('fps').value,
      quality: +$('quality').value,
      sound: $('sound').checked,
      handle,
      signal: controller.signal,
      progress(value) {
        $('progress').value = value;
        info.textContent = 'Đang xuất · ' + Math.round(100 * value) + '%';
      },
    });
    if (blob) download(blob, name);
    $('exportBox').close();
    notify(handle ? 'Đã ghi video vào ổ đĩa.' : 'Đã xuất ' + name);
  } catch (err) {
    info.textContent = err.name === 'AbortError' ? 'Đã hủy xuất video.' : err.message;
  } finally {
    controller = null;
    busy(false);
    ui.preview();
  }
};

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.matches('input,textarea,select,[contenteditable]')) return;
  const key = e.key.toLowerCase();
  const command = e.ctrlKey || e.metaKey;
  const actions = command
    ? { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', d: 'duplicate', g: 'group' }
    : {
        ' ': 'play',
        arrowleft: 'prev',
        arrowright: 'next',
        a: 'pointer',
        b: 'blade',
        s: 'cut',
        delete: 'remove',
        backspace: 'remove',
        i: 'markI',
        o: 'markO',
        l: 'link',
      };
  if (Object.hasOwn(actions, key)) {
    e.preventDefault();
    $(actions[key]).click();
  }
  if (key === '[' || key === ']')
    select(ui.clips.filter((c) => (key === '[' ? c.start < ui.time : end(c) > ui.time)));
  if (key === 'escape') {
    ui.pick(false);
    $('pointer').click();
    select([]);
  }
});

document.body.inert = true;
if (window.top === window) {
  navigator.serviceWorker?.register('./sw.js').catch(() => {});
  // The embedded editor is already covered by the parent page's session checks.
  const checkAccess = async () => {
    if (document.hidden) return;
    try {
      const response = await fetch('./video.html', { method: 'HEAD', cache: 'no-store' });
      if ([401, 403].includes(response.status)) location.replace('./#tools');
    } catch {
      // Keep an open draft intact during a temporary loss of connectivity.
    }
  };
  setInterval(checkAccess, 20000);
  window.addEventListener('focus', checkAccess);
  document.addEventListener('visibilitychange', checkAccess);
}
$('saveState').textContent = 'Đang mở…';
try {
  const draft = await loadDraft();
  if (draft) {
    draftId = draft.id;
    for (const [id, file] of draft.files) ui.media.set(id, await readMedia(file, id));
    ui.project = { ...newProject(), ...draft.project };
    $('saveState').textContent = 'Đã mở bản nháp';
  } else $('saveState').textContent = 'Lưu trên máy';
} catch (err) {
  allowSave = false;
  $('saveState').textContent = 'Chưa lưu';
  notify('Không mở được bản nháp. Chọn Dự án mới để lưu lại. ' + err.message);
} finally {
  document.body.inert = false;
  library();
  refresh(false);
  rail.fit();
}
