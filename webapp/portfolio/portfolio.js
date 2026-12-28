import { scenes, photos as collection, chapters as stories, imageURL, captions } from './catalog.js';
const endpoint = '/api/parish/album';
const grid = document.querySelector('#grid');
document.querySelector('#album .tag').textContent = collection.length + ' ảnh';
const slotNodes = new Map();
const chapterNodes = [];
for (const [i, entry] of collection.entries()) {
  const tile = document.querySelector('#tile-template').content.firstElementChild.cloneNode(true);
  tile.dataset.photo = i;
  tile.dataset.group = entry.group;
  tile.hidden = i >= 15;
  slotNodes.set(entry.key, tile.querySelector('img'));
  grid.append(tile);
}
for (const [i, scene] of stories.entries()) {
  const article = document.querySelector('#chapter-template').content.firstElementChild.cloneNode(true);
  article.id = 'chuong-' + (i + 1);
  article.querySelector('.tag').textContent = '0' + (i + 1) + ' / 0' + stories.length;
  const button = article.querySelector('a');
  const first = collection.findIndex((p) => p.group === i);
  button.dataset.photo = first;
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
  for (const spec of [...scenes, ...collection]) {
    const item = { ...spec, ...data[spec.key] };
    const img = slotNodes.get(item.key);
    if (img) {
      const url = imageURL(item),
        small = imageURL(item, true);
      const tile = img.closest('a[data-photo]');
      img.alt = tile ? item.caption : item.photos ? item.caption || item.label : captions.get(item.source);
      if (tile) {
        tile.href = url;
        tile.querySelector('b').textContent = item.caption;
      }
      if (img.dataset.url !== url) {
        img.dataset.url = url;
        if (!tile && !item.key.startsWith('float-')) {
          const cover = item.key === 'cover';
          if (cover) {
            img.parentElement.classList.toggle('group-shot', item.source === 'img-3045' && !item.photos);
            img.onload = () =>
              img.parentElement.classList.toggle('portrait', img.naturalHeight > img.naturalWidth);
            document.querySelector('meta[property="og:image"]').content = url;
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
  for (const article of chapterNodes) {
    const a = article.querySelector('a');
    a.href = grid.children[Number(a.dataset.photo)].href;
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
  viewer = $('#viewer'),
  photos = all('.photos a'),
  filters = all('.filters button');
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
const expand = $('.expand');
let group = 'all',
  expanded = false;
function renderSelection() {
  expand.hidden = group !== 'all';
  expand.setAttribute('aria-expanded', String(expanded));
  expand.textContent = expanded ? 'Thu gọn album' : 'Xem tất cả ' + photos.length + ' ảnh';
  photos.forEach((photo, i) => {
    photo.hidden = group === 'all' ? !expanded && i >= 15 : group !== photo.dataset.group;
  });
}
renderSelection();
expand.onclick = () => {
  expanded = !expanded;
  renderSelection();
  if (!expanded) $('#album').scrollIntoView();
};
let current = 0,
  list = photos;
function showPhoto(pos) {
  current = (pos + list.length) % list.length;
  const link = list[current];
  const alt = $('img', link).alt;
  full.alt = alt;
  full.src = link.href;
  caption.textContent = alt;
  $('.count', viewer).textContent = String(current + 1).padStart(2, '0') + ' / ' + list.length;
  if (!viewer.open) viewer.showModal();
}
all('a[data-photo]').forEach((link) =>
  link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const target = photos[Number(link.dataset.photo)];
    list = link.closest('.chapters')
      ? photos.filter((a) => a.dataset.group === target.dataset.group)
      : group === 'all'
        ? photos
        : photos.filter((a) => !a.hidden);
    showPhoto(list.indexOf(target));
  }),
);
filters.forEach(
  (button) =>
    (button.onclick = () => {
      group = button.dataset.filter;
      expanded = false;
      filters.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      renderSelection();
    }),
);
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

// Optional wind and surf. Generate noise locally, starting only after a tap.
const soundButton = $('.sound');
let audio;
async function toggleSound() {
  if (!audio) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) {
      soundButton.hidden = true;
      return;
    }
    audio = new Context();
    const wind = audio.createBufferSource();
    const buffer = audio.createBuffer(1, audio.sampleRate * 8, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    wind.buffer = buffer;
    wind.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    filter.Q.value = -3;
    const level = audio.createGain();
    level.gain.value = 0.07;
    const wave = audio.createOscillator();
    wave.frequency.value = 0.124;
    const depth = audio.createGain();
    depth.gain.value = 440;
    wave.connect(depth).connect(filter.frequency);
    wind.connect(filter).connect(level).connect(audio.destination);
    wave.start();
    wind.start();
  }
  const play = soundButton.getAttribute('aria-pressed') !== 'true';
  if (play) await audio.resume();
  else await audio.suspend();
  soundButton.setAttribute('aria-pressed', String(play));
  soundButton.title = play ? 'Tắt tiếng sóng' : 'Bật tiếng sóng';
}
soundButton.onclick = () =>
  toggleSound().catch(() => {
    soundButton.title = 'Thiết bị không thể phát âm thanh';
  });
document.addEventListener('visibilitychange', () => {
  if (audio && soundButton.getAttribute('aria-pressed') === 'true') {
    if (document.hidden) audio.suspend();
    else audio.resume();
  }
});
// Public content remains usable with the built-in photographs if the server is offline.
const editButton = $('.edit-album'),
  editCurrent = $('.edit-current');
let editorData,
  syncId = 0;
function receive(data) {
  editorData = data;
  editButton.hidden = editCurrent.hidden = !data.actor;
  applyAlbum(data.entries);
  if (viewer.open) showPhoto(current);
}
async function refreshAlbum() {
  const id = ++syncId;
  try {
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (id === syncId) receive(data);
  } catch {
    if (id === syncId) editButton.hidden = editCurrent.hidden = true;
  }
}
async function openEditor(key) {
  if (!editorData?.actor) return;
  const { editAlbum } = await import('./editor.js');
  editAlbum(key, editorData, (updated) => {
    ++syncId;
    receive(updated);
  });
}
editButton.onclick = () => {
  let key = 'cover';
  if ($('#ket-noi').getBoundingClientRect().top < innerHeight * 0.6) key = 'closing';
  else if ($('#album').getBoundingClientRect().top < innerHeight * 0.6)
    key = collection[Number($('.photos a:not([hidden])').dataset.photo)].key;
  else if (journey.getBoundingClientRect().top < innerHeight * 0.6 && active >= 0) key = stories[active].key;
  else if (stage.classList.contains('shown')) key = 'intro';
  openEditor(key);
};
editCurrent.onclick = () => openEditor(collection[Number(list[current].dataset.photo)].key);
refreshAlbum();
window.addEventListener('pageshow', (e) => {
  if (e.persisted) refreshAlbum();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('#album-editor[open]')) refreshAlbum();
});
