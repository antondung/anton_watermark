import { action, icon, esc, empty, findText } from './views.js';
const fb = 'https://www.facebook.com/profile.php?id=61576388163787&locale=vi_VN';
const tiktok = 'https://www.tiktok.com/@gioitrethuongthuy2211';
export const photoSrc = (id) => '/api/parish/photos/' + id;
const dateLabel = (value) => value.split('-').reverse().join('/');
const brandLinks = `<div class="networks"><a href="/portfolio/" target="_blank" rel="noopener" class="portfolio-link">${icon('images')}Album ${icon('arrow-up-right')}</a>
<a href="${fb}" target="_blank" rel="noopener noreferrer"><b class="fb-logo">f</b>Facebook ${icon('arrow-up-right')}</a>
<a href="${tiktok}" target="_blank" rel="noopener noreferrer"><b class="tt-logo">♪</b>TikTok ${icon('arrow-up-right')}</a></div>`;
export function wallHeader(s) {
  const pub = s.wall === 'public';
  return `<div class="wall-header"><div class="switch wall-switch">${action('wall', 'Công khai', 'megaphone', '', `data-mode="public" aria-pressed="${pub}"`)}${action('wall', 'Nội bộ', 'lock-keyhole', '', `data-mode="internal" aria-pressed="${!pub}"`)}</div>
 ${pub && s.user?.primary ? action('fanpage', 'Kết nối Fanpage', 'refresh-cw', 'white-btn') : ''}
 ${(pub ? s.user?.media : s.user?.verified) ? action('compose', pub ? 'Đăng tin' : 'Viết bài', 'plus', 'solid', `data-type="${pub ? 'public' : 'post'}"`) : ''}</div>`;
}
const expanded = new Set();
export function postText(p) {
  if (!p.text) return '';
  const open = expanded.has(p.id);
  const id = 'story-' + esc(p.id);
  return `<div class="story-copy${open ? ' expanded' : ''}">
    <p id="${id}">${esc(p.text)}</p>
    <button type="button" data-action="post-text" aria-controls="${id}" aria-expanded="${open}" ${open ? '' : 'hidden'}>${open ? 'Thu gọn' : 'Xem thêm'}</button>
  </div>`;
}
export function togglePostText(button) {
  const text = button.closest('.story-copy');
  const article = button.closest('article');
  const open = text.classList.toggle('expanded');
  const id = article.id.slice('post-'.length);
  if (open) expanded.add(id);
  else expanded.delete(id);
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? 'Thu gọn' : 'Xem thêm';
  if (!open && article.getBoundingClientRect().top < document.getElementById('hubTop').getBoundingClientRect().bottom)
    article.scrollIntoView({ block: 'start' });
}
let storyObserver;
export function mountWall(root) {
  storyObserver?.disconnect();
  const stream = root.querySelector('.wall-stream');
  if (stream) {
    const measure = (p) => {
      if (p.isConnected && !p.parentElement.classList.contains('expanded'))
        p.nextElementSibling.hidden = p.scrollHeight <= p.clientHeight + 1;
    };
    if (window.ResizeObserver) storyObserver = new ResizeObserver((entries) => {
      for (const { target } of entries) measure(target);
    });
    const paragraphs = stream.querySelectorAll('.story-copy p');
    for (const p of paragraphs) {
      if (storyObserver) storyObserver.observe(p);
      else measure(p);
    }
    document.fonts?.ready.then(() => {
      if (stream.isConnected) paragraphs.forEach(measure);
    });
  }
  for (const img of root.querySelectorAll('.wall-gallery img, .wall-album img')) {
    const layout = () => {
      if (!img.naturalWidth) {
        img.parentElement.classList.add('photo-unavailable');
        return;
      }
      const gallery = img.closest('.wall-gallery');
      if (!gallery || img.parentElement !== gallery.firstElementChild) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      gallery.classList.toggle('portrait', ratio < 0.93);
      gallery.classList.toggle('wide', ratio > 1.25);
    };
    if (img.complete) layout();
    else img.onload = img.onerror = layout;
  }
}
function fanpageCard(p) {
  const date = new Date(p.created).toLocaleString('vi-VN', {
    hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
  });
  return `<article id="post-${esc(p.id)}" class="panel post social-post fb-story">
    <div class="post-meta"><img class="wall-avatar" src="./assets/icon-192.png" alt="">
    <div class="post-author"><strong>Giới Trẻ Cecilia Giáo Xứ Thượng Thụy</strong><small>${date}</small></div>
    <span>Facebook</span></div>
    ${postText(p)}
    ${attachment(p)}
    <div class="fb-actions">
      <a href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${p.video ? 'Xem video' : 'Xem bài gốc'} trên Facebook ${icon('arrow-up-right')}</a>
      ${action('copy-facebook', 'Sao chép', 'copy', 'text-link', 'aria-label="Sao chép liên kết bài Facebook" title="Dán liên kết vào Safari hoặc Chrome để xem bài"')}
    </div>
  </article>`;
}
export const batchSize = 10;
export function publicStories(s) {
  const remote = s.fanpagePosts || [];
  // Local entries older than the remote cursor may belong on a later page.
  const oldest = s.feedNext && remote.length ? remote.at(-1).created : -Infinity;
  const local = s.posts.filter((p) => p.type === 'public' && p.created >= oldest);
  return local.concat(remote).sort((a, b) => b.created - a.created);
}
export function storyCards(items, s, card) {
  return items.map((p) => p.type === 'public' ? card(p, s.user) : fanpageCard(p)).join('');
}
export function feedFooter(s, length) {
  const more = s.feedNext || length > (s.wallLimit || batchSize);
  const retry = s.feedError;
  if (!more && !retry && s.feedReady !== false)
    return length >= batchSize ? '<p class="feed-end">Bạn đã xem hết bài viết.</p>' : '';
  return `<button type="button" class="white-btn" data-action="older-posts" ${s.feedBusy ? 'disabled' : ''}>
    ${s.feedBusy ? 'Đang tải bài viết…' : retry ? 'Thử tải lại bài viết' : 'Xem thêm bài viết'}
    ${icon(retry ? 'refresh-cw' : 'chevron-down')}</button>`;
}
export function publicPage(s, card) {
  const list = s.posts.filter((p) => p.type === 'public');
  const all = publicStories(s);
  const timeline = all.slice(0, s.wallLimit || batchSize);
  const focus = list.find((p) => p.id === s.focusPost);
  if (focus && !timeline.includes(focus)) timeline.unshift(focus);
  const events = list
    .filter(
      (p) => p.event && Date.parse(p.event.date + 'T' + (p.event.time || '23:59') + ':00+07:00') >= Date.now(),
    )
    .sort((a, b) => (a.event.date + a.event.time).localeCompare(b.event.date + b.event.time));
  const pictures = timeline.flatMap((p) => photosOf(p).slice(0, 9).map((src, i) => ({ p, src, i }))).slice(0, 9);
  const noPosts = s.user?.primary
    ? 'Mở Kết nối Fanpage để kiểm tra đồng bộ hoặc chọn Đăng tin để đăng trực tiếp.'
    : s.user?.media ? 'Chọn Đăng tin để chia sẻ bài viết, ảnh hoặc sự kiện đầu tiên.' : '';
  return `<section class="panel youth-cover">
   <img src="./parish/account-photo.webp" alt="Giới trẻ Thượng Thụy trước nhà thờ">
   <div class="identity-band"><img src="./assets/icon-192.png" width="80" height="80" alt=""><div><h1>Bảng tin Giới trẻ Thượng Thụy</h1><p>Giới trẻ Cecilia · Giáo xứ Thượng Thụy</p></div>${brandLinks}</div></section>
   <div class="wall-columns"><div class="wall-stream">
    <h3 class="stream-heading">Bài viết mới</h3>
    ${storyCards(timeline, s, card) || (s.feedReady === false ? '' : `<section class="panel blank-wall">${empty('camera', 'Chưa có bài viết công khai', noPosts ? `<p>${noPosts}</p>` : '')}</section>`)}
    <div class="feed-footer" aria-live="polite">${feedFooter(s, all.length)}</div>
   </div><aside class="wall-aside"><section class="panel"><h3>${icon('calendar-days')} Sự kiện sắp tới</h3>
    ${events.map(({ id, event: e }) => `<button class="wall-event" data-action="jump-post" data-post="${id}"><span>${e.date.slice(-2)}<small>Thg ${e.date.slice(5, 7)}</small></span><strong>${esc(e.title)}<small>${[e.time, esc(e.place)].filter(Boolean).join(' · ') || dateLabel(e.date)}</small></strong></button>`).join('') || '<p>Chưa có sự kiện sắp tới.</p>'}</section>
   ${pictures.length ? `<section class="panel"><h3>${icon('images')} Ảnh gần đây</h3><div class="wall-album">${pictures.map(({ p, src, i }) => photoButton(p, src, i)).join('')}</div></section>` : ''}</aside></div>`;
}
const photosOf = (p) => p.images || (p.photos || []).map(photoSrc);
function photoButton(p, src, i, more = 0) {
  return `<button type="button" data-action="show-photo" data-post="${esc(p.id)}" data-index="${i}" aria-label="Xem ảnh ${i + 1}${more ? ', còn ' + more + ' ảnh khác' : ''}">
    <img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(src)}" alt="Ảnh ${i + 1} trong bài viết">${more ? `<span>+${more}</span>` : ''}</button>`;
}
export function attachment(p) {
  const e = p.event,
    photos = photosOf(p);
  return `${e ? `<div class="event-detail">${icon('calendar-days')}<div><b>${esc(e.title)}</b><p>${[dateLabel(e.date), e.time, esc(e.place)].filter(Boolean).join(' · ')}</p></div></div>` : ''}
 ${
   photos.length
     ? `<div class="wall-gallery count-${Math.min(5, photos.length)}">${photos
         .slice(0, 5)
         .map((src, i) => photoButton(p, src, i, i === 4 ? photos.length - 5 : 0))
         .join('')}</div>`
     : ''
 }`;
}
export function openPhoto(p, index, dialog, modal) {
  const photos = photosOf(p);
  const n = photos.length;
  if (!photos[index]) return;
  const arrows = n > 1 ? `<button type="button" data-step="-1" aria-label="Ảnh trước">${icon('chevron-left')}</button>
    <button type="button" data-step="1" aria-label="Ảnh tiếp theo">${icon('chevron-right')}</button>` : '';
  modal('Xem ảnh', `<div class="wall-viewer">
    <div class="viewer-frame">
      <div class="photo-stage"></div>
      <div class="photo-loading" role="status">Đang tải ảnh…</div>
      <button type="button" class="photo-retry" hidden>${icon('refresh-cw')} Tải lại ảnh</button>
      ${arrows}
    </div>
    ${n > 1 ? '<div class="photo-strip" aria-label="Ảnh trong bài viết"></div>' : ''}
  </div>`, p);
  const viewer = dialog.querySelector('.wall-viewer');
  const title = dialog.querySelector('h2');
  title.setAttribute('aria-live', 'polite');
  const stage = viewer.querySelector('.photo-stage');
  const loading = viewer.querySelector('.photo-loading');
  const retry = viewer.querySelector('.photo-retry');
  const strip = viewer.querySelector('.photo-strip');
  const zoom = document.createElement('button');
  zoom.type = 'button';
  zoom.className = 'zoom-photo';
  title.after(zoom);
  function setZoom(on, x = 0.5, y = 0.5) {
    stage.classList.toggle('zoomed', on);
    zoom.setAttribute('aria-pressed', String(on));
    zoom.textContent = on ? 'Thu nhỏ' : 'Phóng to';
    stage.scrollLeft = stage.scrollWidth * x - stage.clientWidth / 2;
    stage.scrollTop = stage.scrollHeight * y - stage.clientHeight / 2;
  }
  zoom.onclick = () => setZoom(!stage.classList.contains('zoomed'));
  function show(next) {
    index = (next + n) % n;
    title.textContent = `Ảnh ${index + 1} / ${n}`;
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.alt = `Ảnh ${index + 1} trong bài viết`;
    image.draggable = false;
    zoom.disabled = retry.hidden = true;
    loading.hidden = false;
    stage.replaceChildren(image);
    setZoom(false);
    image.onload = image.onerror = () => {
      if (!image.isConnected) return;
      loading.hidden = true;
      image.hidden = zoom.disabled = !image.naturalWidth;
      retry.hidden = !image.hidden;
    };
    image.src = photos[index];
    if (!strip) return;
    const focused = strip.contains(document.activeElement);
    const start = Math.max(0, Math.min(index - 4, n - 9));
    strip.innerHTML = photos.slice(start, start + 9).map((src, offset) => {
      const i = start + offset;
      return `<button type="button" data-photo="${i}" aria-current="${i === index}" aria-label="Ảnh ${i + 1}">
        <img referrerpolicy="no-referrer" src="${esc(src)}" alt=""></button>`;
    }).join('');
    const active = strip.querySelector('[aria-current=true]');
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    if (focused) active.focus({ preventScroll: true });
  }
  viewer.onclick = (event) => {
    const button = event.target.closest('button');
    if (button?.dataset.step) show(index + Number(button.dataset.step));
    else if (button?.dataset.photo) show(Number(button.dataset.photo));
    else if (button === retry) show(index);
    else if (event.target.parentElement === stage) {
      const rect = stage.getBoundingClientRect();
      setZoom(!stage.classList.contains('zoomed'), (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height);
    }
  };
  let touch;
  stage.ontouchstart = (event) => {
    touch = event.touches.length === 1 && !stage.classList.contains('zoomed') ? event.touches[0] : null;
  };
  stage.ontouchend = (event) => {
    if (!touch || n < 2) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX, dy = end.clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.4)) {
      if (event.cancelable) event.preventDefault();
      show(index + (dx > 0 ? -1 : 1));
    }
  };
  dialog.onkeydown = (event) => {
    if (n < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(index + (event.key === 'ArrowLeft' ? -1 : 1));
  };
  dialog.addEventListener('close', () => { dialog.onkeydown = null; }, { once: true });
  show(index);
}
export const tagged = (tags) =>
  (tags || []).length
    ? `<div class="mentions">${tags.map((t) => `<span>@${esc(t.name)}</span>`).join('')}</div>`
    : '';
export function tagPicker(s, selected = [], swap = false) {
  const people = s.tagPeople.filter((u) => u.id !== s.user.id || selected.some((t) => t.id === u.id));
  if (!people.length) return '<small>Chưa có thành viên khác để nhắc tên.</small>';
  return `<details class="tag-picker" ${selected.length ? 'open' : ''}><summary>@ ${swap ? 'Nhờ thành viên đổi lịch' : 'Nhắc tên thành viên'} <span>${selected.length || ''}</span></summary>
 <input type="search" placeholder="Tìm theo tên thành viên" aria-label="Tìm người để nhắc tên" data-tag-search>
 <div>${people.map((u) => `<label><input type="checkbox" name="tags" value="${u.id}" ${selected.some((t) => t.id === u.id) ? 'checked' : ''}>${esc(u.name)} ${u.username ? '<small>@' + esc(u.username) + '</small>' : ''}</label>`).join('')}</div></details>`;
}
export function tagInput(target) {
  const picker = target.closest('.tag-picker');
  if (!picker) return;
  picker.querySelector('summary span').textContent = picker.querySelectorAll('input:checked').length || '';
  if (target.hasAttribute('data-tag-search'))
    picker
      .querySelectorAll('label')
      .forEach(
        (l) =>
          (l.hidden =
            l.querySelector('input').disabled ||
            (!findText(l.textContent, target.value) && !l.querySelector('input').checked)),
      );
}
export function storyForm(s, type, p = {}) {
  const pub = type === 'public',
    event = p.event;
  return `<form id="storyForm" data-type="${type}"><div class="sheet">
 <div class="publish-policy">${icon(pub ? 'megaphone' : 'lock-keyhole')}${pub ? 'Công khai · Khách cũng xem được bài và bình luận' : 'Nội bộ · Chỉ thành viên đã được xác nhận'}</div>
 <textarea name="text" maxlength="5000" rows="5" aria-label="Nội dung" placeholder="${pub ? 'Chia sẻ hoạt động của giới trẻ…' : 'Bạn muốn chia sẻ điều gì với mọi người?'}">${esc(p.text)}</textarea>
 <div id="storyPhotos">${(p.photos || []).map((id) => preview(id, photoSrc(id))).join('')}</div>
 <label class="photo-upload">${icon('image-up')}Thêm ảnh<input id="storyFiles" type="file" accept="image/png,image/jpeg,image/webp" multiple></label>
 <small id="photoProgress" role="status">Tối đa 8 ảnh. Ảnh được thu nhỏ trước khi tải lên.</small>
 ${
   pub
     ? `<label class="event-check"><input type="checkbox" name="includeEvent" ${event ? 'checked' : ''}>${icon('calendar-plus')}Thêm thông tin sự kiện</label>
 <fieldset id="eventFields" ${event ? '' : 'disabled hidden'}><label>Tên sự kiện<input name="eventTitle" value="${esc(event?.title)}" maxlength="150" required></label>
 <div class="pair"><label>Ngày<input type="date" name="eventDate" value="${esc(event?.date)}" required></label><label>Giờ<input type="time" name="eventTime" value="${esc(event?.time)}"></label></div>
 <label>Địa điểm<input name="eventPlace" maxlength="200" value="${esc(event?.place)}"></label></fieldset>`
     : tagPicker(s, p.tags)
 }
 </div><footer>${action('close', 'Hủy', '', 'white-btn')}<button class="solid" type="submit">${p.id ? 'Lưu thay đổi' : pub ? 'Đăng công khai' : 'Đăng nội bộ'}</button></footer></form>`;
}
function preview(id, src) {
  return `<div data-photo="${id}"><img src="${src}" alt="Ảnh đã chọn"><button type="button" data-action="drop-photo" aria-label="Bỏ ảnh">${icon('x')}</button></div>`;
}
export async function addImages(input) {
  const files = [...input.files],
    form = input.form,
    grid = form.querySelector('#storyPhotos'),
    msg = form.querySelector('#photoProgress');
  input.value = '';
  if (files.length + grid.childElementCount > 8) throw Error('Chọn tối đa 8 ảnh cho một bài.');
  input.disabled = true;
  const save = form.querySelector('[type=submit]');
  save.disabled = true;
  try {
    for (const [i, file] of files.entries()) {
      msg.textContent = 'Đang xử lý ảnh ' + (i + 1) + ' / ' + files.length;
      if (!file.type.match(/^image\/(png|jpeg|webp)$/) || file.size > 32000000)
        throw Error('Chọn ảnh JPEG, PNG hoặc WebP dưới 32 MB.');
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas'),
        scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const toJpeg = (q) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
      let blob = await toJpeg(0.86);
      if (blob?.size > 2000000) blob = await toJpeg(0.67);
      if (!blob || !form.isConnected) return;
      const res = await fetch('/api/parish/photos', {
        method: 'POST',
        body: blob,
        headers: { 'Content-Type': 'image/jpeg' },
      });
      if (!res.ok) throw Error('Không tải được ảnh. Vui lòng chọn ảnh nhỏ hơn hoặc đăng nhập lại.');
      const { id } = await res.json();
      if (!form.isConnected) return;
      grid.insertAdjacentHTML('beforeend', preview(id, URL.createObjectURL(blob)));
    }
  } finally {
    input.disabled = false;
    save.disabled = false;
    msg.textContent = grid.childElementCount + ' / 8 ảnh đã chọn';
  }
}
export function storyCommand(form, p) {
  const data = new FormData(form);
  const event = data.has('includeEvent')
    ? {
        title: data.get('eventTitle'),
        date: data.get('eventDate'),
        time: data.get('eventTime'),
        place: data.get('eventPlace'),
      }
    : null;
  return {
    op: p?.id ? 'editPost' : 'publish',
    post: p?.id,
    version: p?.version,
    type: form.dataset.type,
    event,
    photos: [...form.querySelectorAll('[data-photo]')].map((el) => el.dataset.photo),
    text: data.get('text'),
    tags: data.getAll('tags'),
  };
}
