const MAX_ZOOM = 8;
const ZOOM_STEP = 1.25;

export function nextImageView(view, zoom, from, to, bounds) {
  const scale = Math.max(1, Math.min(MAX_ZOOM, zoom));
  const ratio = scale / view.scale;
  // Cho phép đưa cả mép ảnh vào giữa khung khi đang soi chi tiết.
  const maxX = scale > 1 ? bounds.imageWidth * scale / 2 : 0;
  const maxY = scale > 1 ? bounds.imageHeight * scale / 2 : 0;
  return {
    scale,
    x: maxX ? Math.max(-maxX, Math.min(maxX, to.x + (view.x - from.x) * ratio)) : 0,
    y: maxY ? Math.max(-maxY, Math.min(maxY, to.y + (view.y - from.y) * ratio)) : 0
  };
}

export function bindImageViewport({
  viewport, image, zoomIn, zoomOut, zoomValue, resetButton, panButton,
  isOpen, isEditTarget, isLogoTarget, isLogoResizeGrip, resizeLogo, cancelEdit
}) {
  const center = { x: 0, y: 0 };
  let view = { scale: 1, ...center };
  let panMode = false;
  let spaceHeld = false;
  let pointerOverViewport = false;
  let dragging = null;
  let pinching = false;
  let pinchingLogo = false;
  const touches = new Map();

  function render(zoom = view.scale, from = center, to = from) {
    view = nextImageView(view, zoom, from, to, {
      imageWidth: image.offsetWidth,
      imageHeight: image.offsetHeight
    });
    image.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    zoomValue.textContent = `${Math.round(view.scale * 100)}%`;
    zoomOut.disabled = view.scale <= 1;
    zoomIn.disabled = view.scale >= MAX_ZOOM;
    resetButton.disabled = view.scale === 1;
    panButton.disabled = view.scale === 1;
  }

  function updateCursor() {
    viewport.classList.toggle('is-panning', panMode || spaceHeld);
    viewport.classList.toggle('is-dragging', Boolean(dragging) || pinching);
    panButton.setAttribute('aria-pressed', String(panMode));
    panButton.textContent = panMode ? 'Chỉnh ảnh' : 'Kéo ảnh';
    panButton.title = panMode
      ? 'Đang kéo ảnh. Bấm để quay lại công cụ chỉnh ảnh.'
      : 'Bật kéo ảnh bằng chuột hoặc một ngón tay.';
  }

  function zoomAt(zoom, from = center, to = from) {
    const wasFit = view.scale === 1;
    render(zoom, from, to);
    if (wasFit && view.scale > 1) panMode = true;
    if (view.scale === 1) panMode = false;
    updateCursor();
  }

  function point(event) {
    const rect = viewport.getBoundingClientRect();
    return {
      x: event.clientX - rect.left - rect.width / 2,
      y: event.clientY - rect.top - rect.height / 2
    };
  }

  function pinch() {
    const [a, b] = touches.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function consume(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  viewport.addEventListener('wheel', (event) => {
    if (!isOpen() || !event.deltaY) return;
    consume(event);
    cancelEdit();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
    zoomAt(view.scale * Math.exp(-Math.max(-400, Math.min(400, delta)) * 0.0025), point(event));
  }, { passive: false });
  viewport.addEventListener('auxclick', (event) => {
    if (event.button === 1) event.preventDefault();
  });

  viewport.addEventListener('pointerdown', (event) => {
    if (!isOpen() || (event.button !== 0 && event.button !== 1)) return;
    const current = point(event);
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, { ...current, onLogo: isLogoTarget(event.target) });
      if (touches.size >= 2) {
        consume(event);
        if (!pinching) {
          pinchingLogo = !spaceHeld && [...touches.values()].some((touch) => touch.onLogo);
          cancelEdit();
        }
        pinching = true;
        dragging = null;
        for (const id of touches.keys()) viewport.setPointerCapture(id);
        updateCursor();
        return;
      }
    }
    if (!spaceHeld && event.button === 0 &&
        (isLogoResizeGrip(event.target) || (!panMode && isEditTarget(event.target)))) return;
    consume(event);
    cancelEdit();
    dragging = { id: event.pointerId, point: current };
    viewport.setPointerCapture(event.pointerId);
    updateCursor();
  }, true);

  viewport.addEventListener('pointermove', (event) => {
    const current = point(event);
    if (touches.has(event.pointerId)) {
      const touch = touches.get(event.pointerId);
      if (pinching && touches.size >= 2) {
        const before = pinch();
        Object.assign(touch, current);
        const after = pinch();
        consume(event);
        const factor = after.distance / Math.max(before.distance, 1);
        if (pinchingLogo) resizeLogo(factor);
        else zoomAt(view.scale * factor, before, after);
        return;
      }
      Object.assign(touch, current);
      if (pinching) {
        consume(event);
        return;
      }
    }
    if (dragging?.id !== event.pointerId) return;
    consume(event);
    render(view.scale, dragging.point, current);
    dragging.point = current;
  }, true);

  function finish(event) {
    const handled = dragging?.id === event.pointerId || (pinching && touches.has(event.pointerId));
    touches.delete(event.pointerId);
    if (!handled) return;
    consume(event);
    if (pinching && !pinchingLogo && touches.size === 1) {
      const [[id, remaining]] = touches;
      dragging = { id, point: remaining };
    } else if (touches.size < 2) {
      dragging = null;
    }
    pinching = touches.size >= 2 || (pinchingLogo && touches.size === 1);
    if (!pinching) pinchingLogo = false;
    updateCursor();
  }
  viewport.addEventListener('pointerup', finish, true);
  viewport.addEventListener('pointercancel', finish, true);
  viewport.addEventListener('lostpointercapture', (event) => {
    if (event.target === viewport) finish(event);
  });

  viewport.addEventListener('pointerenter', () => { pointerOverViewport = true; });
  viewport.addEventListener('pointerleave', () => { pointerOverViewport = false; });
  window.addEventListener('keydown', (event) => {
    if (!isOpen() || event.code !== 'Space' || event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    if (pointerOverViewport || event.target === viewport.ownerDocument.body) {
      event.preventDefault();
      spaceHeld = true;
      updateCursor();
    }
  });
  function releaseSpace() {
    if (!spaceHeld) return;
    spaceHeld = false;
    updateCursor();
  }
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') releaseSpace();
  });
  window.addEventListener('blur', releaseSpace);

  panButton.addEventListener('click', () => {
    if (view.scale === 1) return;
    panMode = !panMode;
    cancelEdit();
    updateCursor();
  });
  zoomIn.addEventListener('click', () => { cancelEdit(); zoomAt(view.scale * ZOOM_STEP); });
  zoomOut.addEventListener('click', () => { cancelEdit(); zoomAt(view.scale / ZOOM_STEP); });
  function reset() {
    cancelEdit();
    view = { scale: 1, ...center };
    panMode = false;
    render();
    updateCursor();
  }
  resetButton.addEventListener('click', reset);
  return {
    render,
    get scale() { return view.scale; },
    useEditTool() {
      panMode = false;
      updateCursor();
    },
    clear() {
      touches.clear();
      dragging = null;
      pinching = false;
      pinchingLogo = false;
      spaceHeld = false;
      pointerOverViewport = false;
      reset();
    }
  };
}
