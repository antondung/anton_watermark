import {
  scenes,
  albumGroups,
  defaultLibrary,
  galleryPhotos,
  groupLabel,
  chapters as stories,
  imageURL,
  captions,
} from './catalog.js';
const endpoint = '/api/parish/album';
const grid = document.querySelector('#grid');

const slotNodes = new Map();
const chapterNodes = [];

for (const [i, scene] of stories.entries()) {
  const article = document.querySelector('#chapter-template').content.firstElementChild.cloneNode(true);
  article.id = 'chuong-' + (i + 1);
  article.querySelector('.tag').textContent = '0' + (i + 1) + ' / 0' + stories.length;
  const button = article.querySelector('a');
  button.hidden = true;
  article.classList.toggle('current', i === 0);
  article.inert = i !== 0;
  slotNodes.set(scene.key, article.querySelector('img'));
  chapterNodes.push(article);
  document.querySelector('.steps').before(article);
}
slotNodes.set('cover', document.querySelector('.cover img'));
slotNodes.set('closing', document.querySelector('footer>img'));
document.querySelectorAll('.floating img').forEach((el, i) => slotNodes.set('float-' + (i + 1), el));
function heading(el, entry) {
  const accent = document.createElement('i');
  accent.textContent = entry.accent;
  el.classList.toggle('long', Math.max(entry.title.length, entry.accent.length) > 14);
  el.replaceChildren(entry.title, document.createElement('br'), accent);
}
const originalCaption = document.querySelector('#cover-caption').cloneNode(true);
function applyAlbum(data) {
  for (const spec of scenes) {
    const item = { ...spec, ...data[spec.key] };
    const img = slotNodes.get(item.key);
    if (img) {
      const url = imageURL(item),
        small = imageURL(item, true);
      img.alt = item.photos ? item.caption || item.label : captions.get(item.source);
      if (item.key.startsWith('float-') || item.key === 'closing') {
        const parent = img.parentElement;
        let note = parent.querySelector('.scene-caption');
        if (item.caption) {
          if (!note) {
            note = document.createElement('p');
            note.className = 'scene-caption';
            if (item.key === 'closing') parent.querySelector('h2').after(note);
            else parent.append(note);
          }
          note.textContent = item.caption;
        } else note?.remove();
      }
      if (img.dataset.url !== url) {
        img.dataset.url = url;
        if (!item.key.startsWith('float-')) {
          const cover = item.key === 'cover';
          if (cover) {
            img.parentElement.classList.toggle('group-shot', item.source === 'img-3045' && !item.photos);
            img.onload = () =>
              img.parentElement.classList.toggle('portrait', img.naturalHeight > img.naturalWidth);
            const canonical = document.querySelector('link[rel="canonical"]').href;
            document.querySelector('meta[property="og:image"]').content = new URL(url, canonical).href;
          }
          const wide = item.photos ? cover : item.source === 'img-3045';
          img.srcset = small + ' ' + (wide ? 1080 : 640) + 'w, ' + url + ' ' + (wide ? 2256 : 1720) + 'w';
          img.src = url;
        } else img.src = small;
      }
    }
    if (item.key === 'cover') {
      const caption = document.querySelector('#cover-caption');
      if (item.caption === spec.caption) caption.replaceWith(originalCaption.cloneNode(true));
      else {
        caption.textContent = item.caption;
        caption.classList.toggle('extended', item.caption.length > 42);
      }
    } else if (item.key === 'intro') heading(document.querySelector('#invite-title'), item);
    else if (item.key === 'closing') heading(document.querySelector('footer h2'), item);
    else if (item.key.startsWith('chapter-')) {
      const parent = img.closest('article');
      heading(parent.querySelector('h2'), item);
      parent.querySelector('.description').textContent = item.caption;
    }
  }
}
applyAlbum({});
const $ = (q, root = document) => root.querySelector(q);
const all = (q) => [...document.querySelectorAll(q)];
const clamp = (n) => Math.min(1, Math.max(0, n));
function ease(n) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
const stage = $('.stage'),
  opening = $('.opening'),
  journey = $('.journey'),
  chapters = all('.chapters article'),
  steps = all('.steps a');
const header = $('.mast'),
  hero = $('.hero'),
  invitation = $('.invitation'),
  cover = $('.cover'),
  floating = all('.floating');
const motion = $('.motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = reduced.matches,
  frame,
  pointerX = 0,
  pointerY = 0,
  offsetX = 0,
  offsetY = 0,
  lastPaint = 0;
const stars = $('.stars');
const sky = stars.getContext('2d');
const points = Array.from({ length: 310 }, () => ({
  x: Math.random(),
  y: Math.random() * 0.68,
  r: 0.35 + Math.random() ** 4 * 1.45,
  t: Math.random() * 10,
}));
function resizeSky() {
  const scale = Math.min(1.5, devicePixelRatio);
  stars.width = Math.round(stage.clientWidth * scale);
  stars.height = Math.round(stage.clientHeight * scale);
  sky.setTransform(scale, 0, 0, scale, 0, 0);
}
function shimmer(time) {
  const width = stage.clientWidth,
    height = stage.clientHeight;
  sky.clearRect(0, 0, width, height);
  for (const { x, y, r, t } of points) {
    const left = x * width + Math.sin(time * 0.0001 + t) * 6 + offsetX * r;
    const top = y * height + Math.cos(time * 0.00014 + t) * 9 + offsetY * r;
    sky.fillStyle = t > 6 ? '#ffd8ab' : '#e4e6ff';
    sky.globalAlpha = (0.55 + 0.35 * Math.cos(time * 0.001 + t)) * (1 - y);
    sky.beginPath();
    sky.arc(left, top, r, 0, Math.PI * 2);
    sky.fill();
    if (r > 1.55) {
      sky.globalAlpha *= 0.16;
      sky.beginPath();
      sky.arc(left, top, r * 2.1, 0, Math.PI * 2);
      sky.fill();
    }
  }
}
// Draw the atmosphere once. Scrolling composites the layers without rendering new noise.
const lattice = Float32Array.from({ length: 65536 }, () => Math.random() - 0.5);
const at = (x, y) => lattice[((y & 255) << 8) + (x & 255)];
const mix = (a, b, t) => a + (b - a) * t;
function noise(x, y) {
  const a = Math.floor(x),
    b = Math.floor(y),
    u = ease(x - a),
    v = ease(y - b);
  return mix(mix(at(a, b), at(a + 1, b), u), mix(at(a, b + 1), at(a + 1, b + 1), u), v);
}
function turbulence(x, y) {
  let n = 0,
    weight = 0.58;
  for (let i = 0; i < 7; i++) {
    n += noise(x, y) * weight;
    const next = 1.7 * x + 1.17 * y;
    y = 1.7 * y - 1.17 * x;
    x = next;
    weight *= 0.55;
  }
  return n;
}
function paint(canvas, width, height, pixel) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d'),
    texture = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      pixel(x / width, y / height, texture.data, index);
    }
  }
  ctx.putImageData(texture, 0, 0);
}
function clouds(el, near) {
  paint(el, 850, 385, (x, y, buf, i) => {
    const n = turbulence(x * 6 + (near ? 0 : 78), y * 3);
    const fine = turbulence(10 * x + 31, 5 * y + 0.5 * n);
    const height = y + 0.3 * n + 0.15 * fine - 0.14 * Math.cos((x - 0.5) * 8);
    const density = ease((height - (near ? 0.03 : 0)) * 2) * ease(y * 3.5);
    const light = clamp(0.6 + 0.54 * fine + 0.5 * n + 0.3 * Math.cos(x * 8 - 4) - 0.32 * y);
    buf[i] = mix(near ? 101 : 108, 255, light);
    buf[i + 1] = mix(near ? 81 : 87, 210, light);
    buf[i + 2] = mix(near ? 107 : 138, 214, light);
    buf[i + 3] = density * (near ? 235 : 209);
  });
}
function sea() {
  paint($('.water'), 1060, 385, (x, y, buf, i) => {
    const distance = 1 / (0.1 + y);
    const waves = turbulence(x * 10 * distance - 7, distance * 23);
    const reflection = clamp(1 - Math.abs(x - 0.5) * 5 + waves * 1.3);
    const n = clamp(0.7 - y * 0.52 + waves * 0.47);
    const glint = ease((waves - 0.11) * 6) * reflection;
    const glow = clamp(0.35 * reflection + glint);
    buf[i] = mix(70 + 139 * n, 255, glow);
    buf[i + 1] = mix(47 + 110 * n, 220, glow);
    buf[i + 2] = mix(100 + 93 * n, 198, glow);
    buf[i + 3] = 255;
  });
}
let active = -1,
  inSky = false;
function moveStage() {
  const stageHeight = stage.offsetHeight;
  const progress = clamp(-opening.getBoundingClientRect().top / (opening.offsetHeight - stageHeight));
  const light = ease((progress - 0.26) / 0.48),
    out = 1 - ease((progress - 0.15) / 0.38);
  const visible = light > 0.45;
  stage.style.setProperty('--out', out);
  stage.style.setProperty('--light', light);
  stage.classList.toggle('shown', visible);
  hero.inert = visible;
  invitation.inert = !visible;
  const motionProgress = paused ? 0 : progress;
  cover.style.transform =
    'translate3d(calc(0% + ' +
    offsetX +
    'px),calc(' +
    -motionProgress * 81 +
    '% + ' +
    offsetY +
    'px),0) scale(' +
    (1 + (Math.abs(offsetX) * 2.2) / stage.clientWidth + motionProgress * 0.36) +
    ')';
  hero.style.transform = 'translateY(' + -motionProgress * 9 + '%)';
  invitation.style.transform = 'translateY(' + (paused ? 0 : (1 - light) * 15) + '%)';
  floating.forEach(
    (el, i) =>
      (el.style.translate = paused
        ? 'none'
        : (i % 2 ? 1 : -1) * (1 - light) * 44 +
          '% ' +
          ((1 - light) * 60 + (progress - 0.85) * (i + 1) * -22) +
          '%'),
  );
}
function animate(time) {
  frame = 0;
  if (document.hidden || !inSky || paused) return;
  if (time - lastPaint > 32) {
    lastPaint = time;
    offsetX = mix(offsetX, pointerX, 0.08);
    offsetY = mix(offsetY, pointerY, 0.08);
    shimmer(time);
    if (Math.abs(pointerX - offsetX) + Math.abs(pointerY - offsetY) > 0.025) moveStage();
  }
  frame = requestAnimationFrame(animate);
}
function update() {
  header.classList.toggle('compact', scrollY > 80);
  const openingBox = opening.getBoundingClientRect();
  if (openingBox.bottom >= 0) moveStage();
  inSky = openingBox.bottom > stage.clientHeight * 1.2 && !document.hidden;
  if (inSky && !paused && !frame) frame = requestAnimationFrame(animate);
  const box = journey.getBoundingClientRect();
  if (box.top > innerHeight || box.bottom < 0) return;
  const t = clamp(-box.top / Math.max(1, box.height - $('.chapters').offsetHeight));
  const index = Math.round(t * (chapters.length - 1));
  if (index !== active) {
    active = index;
    chapters.forEach((article, i) => {
      article.classList.toggle('current', index === i);
      article.inert = index !== i;
      if (index === i) steps[i].setAttribute('aria-current', 'step');
      else steps[i].removeAttribute('aria-current');
    });
  }
  if (!paused)
    $('img', chapters[index]).style.transform =
      'scale(' + (1.02 + (t * (chapters.length - 1) - index + 0.5) * 0.1) + ')';
}
function setMotion(disabled) {
  paused = disabled;
  motion.title = disabled ? 'Bật chuyển động' : 'Tạm dừng chuyển động';
  motion.setAttribute('aria-label', motion.title);
  $('span', motion).textContent = motion.title;
  document.body.classList.toggle('still', disabled);
  if (disabled) {
    offsetX = offsetY = 0;
    chapters.forEach((chapter) => ($('img', chapter).style.transform = 'none'));
    shimmer(0);
  }
  update();
}
motion.onclick = () => setMotion(!paused);
reduced.addEventListener('change', (e) => setMotion(e.matches));
document.addEventListener('visibilitychange', update);
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !inSky || paused) return;
  pointerX = (e.clientX / innerWidth - 0.5) * 14;
  pointerY = (e.clientY / innerHeight - 0.5) * 10;
});
window.addEventListener('resize', () => {
  resizeSky();
  shimmer(0);
  update();
});
window.addEventListener('scroll', update, { passive: true });
window.addEventListener('pageshow', update);
function gotoChapter(i, instant = false) {
  const y =
    journey.getBoundingClientRect().top +
    scrollY +
    ((journey.offsetHeight - $('.chapters').offsetHeight) * i) / (steps.length - 1);
  window.scrollTo({ top: y, behavior: instant || paused ? 'instant' : 'smooth' });
}
steps.forEach(
  (a, i) =>
    (a.onclick = (e) => {
      e.preventDefault();
      gotoChapter(i);
    }),
);
const fromLink = steps.findIndex((a) => a.hash === location.hash);
if (fromLink !== -1) gotoChapter(fromLink, true);
const menu = $('#menu'),
  viewer = $('#viewer');
const full = $('img', viewer),
  caption = $('figcaption', viewer);
$('.menu-open').onclick = () => menu.showModal();
all('#menu a').forEach((a) => a.addEventListener('click', () => menu.close()));
for (const dialog of [menu, viewer]) {
  const close = $('.close', dialog);
  close.onclick = () => dialog.close();
  // Some mobile browsers suppress the synthetic click immediately after a swipe.
  close.addEventListener(
    'touchend',
    (e) => {
      const point = e.changedTouches[0];
      if (point && close.contains(document.elementFromPoint(point.clientX, point.clientY))) {
        e.preventDefault();
        dialog.close();
      }
    },
    { passive: false },
  );
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}
const expand = $('.expand'),
  filters = $('.filters'),
  empty = $('#album-message');
let photos = [],
  group = 'all',
  expanded = false,
  current = 0,
  list = [],
  viewerGroup = 'all';
const inGroup = (id) => (id === 'all' ? photos : photos.filter((tile) => tile.dataset.group === id));
function renderSelection() {
  const matches = inGroup(group);
  for (const b of filters.children) b.setAttribute('aria-pressed', String(b.dataset.filter === group));
  $('#album .tag').textContent = matches.length + ' ảnh';
  expand.hidden = matches.length <= 15;
  expand.setAttribute('aria-expanded', String(expanded));
  expand.textContent = expanded ? 'Thu gọn album' : 'Xem tất cả ' + matches.length + ' ảnh';
  const shown = new Set(expanded ? matches : matches.slice(0, 15));
  for (const photo of photos) photo.hidden = !shown.has(photo);
  empty.hidden = !!matches.length;
  empty.textContent = 'Chưa có ảnh trong thư viện.';
  filters.hidden = !photos.length;
}
function rebuildGallery(data) {
  const selected = list[current]?.dataset.photo;
  const previous = new Map(photos.map((node) => [node.dataset.photo, node]));
  const collection = galleryPhotos(data);
  const topics = albumGroups(data.library || defaultLibrary());
  const active = new Set(collection.map((spec) => spec.group));
  if (!active.has(group)) group = 'all';
  const names = [{ id: 'all', name: 'Tất cả' }, ...topics.filter((t) => active.has(t.id))];
  filters.replaceChildren(
    ...names.map((t) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.filter = t.id;
      button.textContent = groupLabel(t);
      if (t.id.startsWith('event-')) button.className = 'event-filter';
      return button;
    }),
  );
  photos = collection.map((item) => {
    const tile = previous.get(item.key) || $('#tile-template').content.firstElementChild.cloneNode(true);
    tile.dataset.photo = item.key;
    tile.dataset.group = item.group;
    tile.href = imageURL(item);
    const img = $('img', tile);
    const small = imageURL(item, true);
    if (img.getAttribute('src') !== small) img.src = small;
    img.alt = item.caption;
    $('b', tile).textContent = item.caption;
    return tile;
  });
  renderSelection();
  grid.replaceChildren(...photos);
  chapterNodes.forEach((article, i) => {
    const button = $('a', article);
    const first = photos.find((p) => p.dataset.group === String(i));
    button.hidden = !first;
    if (first) {
      button.href = first.href;
      button.dataset.photo = first.dataset.photo;
    } else {
      button.removeAttribute('href');
      delete button.dataset.photo;
    }
  });
  if (viewer.open) {
    list = inGroup(viewerGroup);
    const idx = list.findIndex((tile) => tile.dataset.photo === selected);
    if (!list.length) viewer.close();
    else showPhoto(idx >= 0 ? idx : Math.min(current, list.length - 1));
  }
}
expand.onclick = () => {
  expanded = !expanded;
  renderSelection();
  if (!expanded) $('#album').scrollIntoView();
};
function showPhoto(pos) {
  if (!list.length) return;
  current = (pos + list.length) % list.length;
  const link = list[current];
  const alt = $('img', link).alt;
  full.alt = alt;
  if (full.src !== link.href) full.src = link.href;
  caption.textContent = alt;
  $('.count', viewer).textContent = String(current + 1).padStart(2, '0') + ' / ' + list.length;
  if (!viewer.open) viewer.showModal();
}
function openPhoto(e) {
  const link = e.target.closest('a[data-photo]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const target = photos.find((tile) => tile.dataset.photo === link.dataset.photo);
  if (!target) return;
  viewerGroup = link.closest('.chapters') ? target.dataset.group : group;
  list = inGroup(viewerGroup);
  showPhoto(list.indexOf(target));
}
grid.addEventListener('click', openPhoto);
$('.chapters').addEventListener('click', openPhoto);
filters.onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  group = button.dataset.filter;
  expanded = false;
  renderSelection();
};
$('.prev').onclick = () => showPhoto(current - 1);
$('.next').onclick = () => showPhoto(current + 1);
viewer.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    showPhoto(current + (e.key === 'ArrowLeft' ? -1 : 1));
  }
});
let start;
full.ondragstart = () => false;
full.onpointerdown = (e) => {
  start = [e.clientX, e.clientY];
  full.setPointerCapture(e.pointerId);
};
full.onpointercancel = () => {
  start = null;
};
full.onpointerup = (e) => {
  if (!start) return;
  const dx = e.clientX - start[0];
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - start[1]))
    showPhoto(current + (dx < 0 ? 1 : -1));
  start = null;
};
resizeSky();
shimmer(0);
setMotion(paused);
requestAnimationFrame(() => {
  clouds($('.distant'), false);
  requestAnimationFrame(() => {
    clouds($('.near'), true);
    requestAnimationFrame(sea);
  });
});

// Start on entry, but never start a newly opened background tab audibly.
const soundButton = $('.sound');
const music = $('#album-music');
const musicNote = $('#music-note');
let noteTimer;
let resumeOnShow = document.hidden;
let waitingForGesture = false;
function showMusicNote(text) {
  clearTimeout(noteTimer);
  musicNote.textContent = text;
  if (text) noteTimer = setTimeout(() => (musicNote.textContent = ''), 3500);
}
function syncSound() {
  const enabled = !music.paused && !music.error;
  soundButton.setAttribute('aria-pressed', String(enabled));
  soundButton.title = (enabled ? 'Tạm dừng' : 'Phát nhạc') + ' · Vì Ngoài Chúa Ra 2';
}
function musicFailed() {
  resumeOnShow = false;
  waitingForGesture = false;
  music.pause();
  syncSound();
  showMusicNote('Chưa phát được nhạc. Bấm nút loa để thử lại.');
}
async function playMusic() {
  waitingForGesture = false;
  if (!music.src) music.src = music.dataset.src;
  else if (music.error) music.load();
  try {
    await music.play();
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      // Direct visits can lack the activation provided by clicking Album on the wall.
      waitingForGesture = true;
      syncSound();
      showMusicNote('Chạm vào trang để nghe nhạc nền.');
      return;
    }
    // A quick second tap or switching tabs can cancel a pending play request.
    if (err.name !== 'AbortError') musicFailed();
  }
}
music.addEventListener('play', syncSound);
music.addEventListener('pause', syncSound);
music.addEventListener('error', musicFailed);
function startAfterGesture(event) {
  if (!waitingForGesture || !event.isTrusted || document.hidden || soundButton.contains(event.target)) return;
  showMusicNote('');
  playMusic();
}
document.addEventListener('click', startAfterGesture, true);
document.addEventListener('touchend', startAfterGesture, { capture: true, passive: true });
document.addEventListener('keydown', startAfterGesture, true);
soundButton.onclick = () => {
  if (music.paused || music.error) {
    showMusicNote('Vì Ngoài Chúa Ra 2 · Angelo Band');
    playMusic();
  } else {
    music.pause();
    showMusicNote('');
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resumeOnShow = !music.paused;
    music.pause();
  } else if (resumeOnShow) {
    resumeOnShow = false;
    playMusic();
  }
});
if (!document.hidden) playMusic();

// Leave the introduction visible if the gallery cannot be loaded.
const editButton = $('.edit-album'),
  editCurrent = $('.edit-current');
let editorData,
  syncId = 0;
function receive(data) {
  editorData = data;
  editButton.hidden = editCurrent.hidden = !data.actor;
  applyAlbum(data.entries);
  rebuildGallery(data);
}
async function refreshAlbum() {
  const id = ++syncId;
  try {
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (id === syncId) receive(data);
  } catch {
    if (id === syncId) {
      editButton.hidden = editCurrent.hidden = true;
      if (!editorData) empty.textContent = 'Chưa tải được thư viện. Vui lòng tải lại trang.';
    }
  }
}
async function openEditor(key) {
  if (!editorData?.actor) return;
  const { editAlbum } = await import('./editor.js');
  editAlbum(
    key,
    editorData,
    (updated) => {
      ++syncId;
      receive(updated);
    },
    viewer.open ? viewerGroup : group,
  );
}
editButton.onclick = () => {
  let key = 'cover';
  if ($('#ket-noi').getBoundingClientRect().top < innerHeight * 0.6) key = 'closing';
  else if ($('#album').getBoundingClientRect().top < innerHeight * 0.6)
    key = $('.photos a:not([hidden])')?.dataset.photo || 'photos';
  else if (journey.getBoundingClientRect().top < innerHeight * 0.6 && active >= 0) key = stories[active].key;
  else if (stage.classList.contains('shown')) key = 'intro';
  openEditor(key);
};
editCurrent.onclick = () => openEditor(list[current].dataset.photo);
refreshAlbum();
window.addEventListener('pageshow', (e) => {
  if (e.persisted) refreshAlbum();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('#album-editor[open]')) refreshAlbum();
});
