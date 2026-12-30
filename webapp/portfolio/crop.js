// Save a rectangle relative to the uncut source. The same geometry drives the
// framed preview and the two JPEGs published by the editor.
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export function frameFor(aspect, ratio, zoom, cx, cy) {
  const w = Math.min(1, ratio / aspect) / zoom;
  const h = Math.min(1, aspect / ratio) / zoom;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
}

export async function cropImage(src, previous, render, startPreview) {
  const modal = document.createElement('dialog');
  modal.id = 'album-crop';
  modal.setAttribute('aria-labelledby', 'crop-title');
  modal.innerHTML = `
    <header><h2 id="crop-title">Cắt và căn ảnh</h2>
      <button type="button" class="crop-reset">Đặt lại</button></header>
    <div class="crop-panes"><div class="crop-workspace">
      <p role="status">Đang mở ảnh gốc…</p>
      <div class="crop-frame" hidden tabindex="0" aria-label="Kéo ảnh hoặc dùng phím mũi tên để căn chỉnh">
        <img alt="" draggable="false">
      </div>
    </div></div>
    <div class="crop-controls">
      <p class="crop-instructions">Kéo để di chuyển ảnh. Dùng hai ngón tay hoặc thanh trượt để thu phóng.</p>
      <div class="crop-ratios" role="group" aria-label="Tỉ lệ khung cắt">
        <button data-ratio="0">Gốc</button>
        <button data-ratio="1">1:1</button>
        <button data-ratio="1.3333333333333333">4:3</button>
        <button data-ratio="1.7777777777777777">16:9</button>
        <button data-ratio="0.8">4:5</button>
        <button data-ratio="0.5625">9:16</button>
        <button data-ratio="-1">Tự do</button>
      </div>
      <label class="free-ratio" hidden>Tỉ lệ <input type="range" min="0.25" max="4" step="0.01"><output></output></label>
      <label class="crop-zoom">Thu phóng <input type="range" min="100" max="800" step="1"><output></output></label>
    </div>
    <div class="save-row"><button class="cancel">Hủy</button><button class="save" disabled>Áp dụng</button></div>`;
  document.body.append(modal);
  const $ = (selector) => modal.querySelector(selector);
  const img = $('img'), stage = $('.crop-workspace'), frame = $('.crop-frame');
  const zoomControl = $('.crop-zoom input'), custom = $('.free-ratio input');
  const apply = $('.save'), status = $('[role=status]');
  const preview = startPreview($('.crop-panes'));
  const pointers = new Map();
  let aspect, ratio, zoom, rect, saving = false;
  const ratios = [...modal.querySelectorAll('[data-ratio]')];

  function paint(cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2) {
    rect = frameFor(aspect, ratio, zoom, cx, cy);
    const width = Math.min(stage.clientWidth - 24, (stage.clientHeight - 24) * ratio);
    frame.style.width = width + 'px';
    frame.style.height = width / ratio + 'px';
    img.style.width = 100 / rect.w + '%';
    img.style.height = 100 / rect.h + '%';
    img.style.left = -100 * rect.x / rect.w + '%';
    img.style.top = -100 * rect.y / rect.h + '%';
    preview.paint(img, rect);
    zoomControl.value = Math.round(zoom * 100);
    $('.crop-zoom output').textContent = zoomControl.value + '%';
    $('.free-ratio output').textContent = ratio.toFixed(2) + ' : 1';
  }
  function selectRatio(option) {
    for (const b of ratios) b.setAttribute('aria-pressed', String(option === b));
    const value = Number(option.dataset.ratio);
    $('.free-ratio').hidden = value !== -1;
    if (value === -1) {
      custom.value = ratio;
      ratio = Number(custom.value);
    } else ratio = value || aspect;
    paint();
  }
  function move(dx, dy) {
    paint(rect.x + rect.w / 2 + dx, rect.y + rect.h / 2 + dy);
  }
  function magnify(scale, x = 0.5, y = 0.5, dx = 0, dy = 0) {
    const old = zoom;
    zoom = clamp(scale, 1, 8);
    // Keep the source point below the gesture centre as two fingers move.
    move(rect.w * ((x - 0.5) * (1 - old / zoom) - dx),
         rect.h * ((y - 0.5) * (1 - old / zoom) - dy));
  }
  for (const button of ratios) button.onclick = () => selectRatio(button);
  custom.oninput = () => { ratio = Number(custom.value); paint(); };
  zoomControl.oninput = () => magnify(Number(zoomControl.value) / 100);
  $('.crop-reset').onclick = () => {
    rect = { x: 0, y: 0, w: 1, h: 1 };
    zoom = 1;
    selectRatio(ratios[0]);
  };
  frame.onkeydown = (e) => {
    const step = (e.shiftKey ? 0.08 : 0.02);
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!Object.hasOwn(arrows, e.key)) return;
    e.preventDefault();
    const [dx, dy] = arrows[e.key];
    move(dx * rect.w, dy * rect.h);
  };
  frame.onwheel = (e) => {
    e.preventDefault();
    const box = frame.getBoundingClientRect();
    magnify(zoom * Math.exp(-e.deltaY * 0.0015), (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  };
  function gesture() {
    const [a, b = a] = pointers.values();
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
  }
  frame.onpointerdown = (e) => {
    if (e.button !== 0 || pointers.size >= 2) return;
    frame.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  };
  frame.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const start = gesture();
    pointers.set(e.pointerId, e);
    const end = gesture(), box = frame.getBoundingClientRect();
    const scale = start.distance > 0 ? end.distance / start.distance : 1;
    magnify(zoom * scale, (end.x - box.left) / box.width, (end.y - box.top) / box.height,
      (end.x - start.x) / box.width, (end.y - start.y) / box.height);
  };
  frame.onpointerup = frame.onpointercancel = frame.onlostpointercapture = (e) => pointers.delete(e.pointerId);
  const resize = new ResizeObserver(() => { if (rect) paint(); });
  $('.crop-controls').inert = true;
  $('.crop-reset').disabled = true;
  modal.oncancel = (e) => { if (saving) e.preventDefault(); };
  $('.cancel').onclick = () => modal.close();
  let result;
  const closed = new Promise((resolve) => {
    modal.onclose = () => {
      preview.clear();
      resize.disconnect();
      modal.remove();
      resolve(result);
    };
  });
  modal.showModal();
  img.src = src;
  img.decode().then(() => {
    if (!modal.open) return;
    aspect = img.naturalWidth / img.naturalHeight;
    rect = previous || { x: 0, y: 0, w: 1, h: 1 };
    ratio = aspect * rect.w / rect.h;
    zoom = 1 / Math.max(rect.w, rect.h);
    status.hidden = true;
    frame.hidden = false;
    $('.crop-controls').inert = false;
    $('.crop-reset').disabled = apply.disabled = false;
    selectRatio(ratios.find((b) => Math.abs((Number(b.dataset.ratio) || aspect) - ratio) < 0.00001) || ratios.at(-1));
    resize.observe(stage);
  }).catch(() => {
    status.textContent = 'Không mở được ảnh gốc. Đóng và thử lại.';
  });
  apply.onclick = async () => {
    saving = true;
    modal.inert = true;
    const crop = rect.w === 1 && rect.h === 1 ? null : rect;
    try {
      result = { crop, pair: crop ? await render(img, crop) : null };
      modal.close();
    } catch {
      status.hidden = false;
      status.textContent = 'Không cắt được ảnh. Vui lòng thử lại.';
    } finally {
      modal.inert = false;
      saving = false;
    }
  };
  return closed;
}
