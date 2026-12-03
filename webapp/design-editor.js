import {
  designAssetUrl, drawDesignLayer, limitDesignSize, loadDesignCatalog, moveDesignLayer, prepareDesignLayers,
  MIN_DESIGN_SIZE, MAX_DESIGN_SIZE
} from './design-renderer.js';

const PAGE_SIZE = 18;

export function bindDesignEditor({ panel, canvas, handles, draft, activate, notify, isComparing }) {
  const context = canvas.getContext('2d');
  const field = (name) => panel.querySelector(`[data-design="${name}"]`);
  const addText = field('add');
  const selection = field('selection');
  const details = field('details');
  const textFields = field('text-fields');
  const content = field('content');
  const font = field('font');
  const size = field('size');
  const color = field('color');
  const gallery = field('gallery');
  const status = field('status');
  const previous = field('previous');
  const next = field('next');
  const buttons = new Map();
  let catalog;
  let selectedId;
  let drag;
  let collection = 'styles';
  let page = 0;
  let assetRequest = 0;

  const layers = () => draft()?.layers || [];
  const selectedLayer = () => layers().find((layer) => layer.id === selectedId);
  const layerName = (layer) => layer.kind === 'graphic'
    ? catalog?.graphics.get(layer.asset)?.label || 'Đồ họa'
    : layer.text.trim().slice(0, 36) || 'Chữ';
  const dimensions = () => ({ width: canvas.width, height: canvas.height });
  const measure = (layer) => drawDesignLayer(context, layer, canvas.width, canvas.height, false);

  function syncSize() {
    const layer = selectedLayer();
    const output = draft()?.output;
    if (!output || !layer) return;
    const shortSide = Math.min(output.width, output.height);
    size.min = String(Math.max(1, Math.round(shortSide * MIN_DESIGN_SIZE)));
    size.max = String(Math.round(shortSide * MAX_DESIGN_SIZE));
    size.value = String(Math.max(1, Math.round(layer.size * shortSide)));
    field('size-label').textContent = layer.kind === 'text' ? 'Cỡ chữ (px)' : 'Cạnh dài (px)';
  }

  function syncControls() {
    const layer = selectedLayer();
    selection.replaceChildren(...layers().map((item) => new Option(layerName(item), item.id, false, item === layer)));
    selection.hidden = !layers().length;
    details.hidden = !layer;
    textFields.hidden = layer?.kind !== 'text';
    if (layer?.kind === 'text') {
      if (content.value !== layer.text) content.value = layer.text;
      font.value = layer.font;
      color.value = layer.color;
      color.closest('label').hidden = !layer.font && Boolean(catalog?.styles.get(layer.style)?.glyphs);
    }
    syncSize();
  }

  function updateHitboxes(visibleLayers) {
    for (const [id, button] of buttons) {
      if (visibleLayers.some((layer) => layer.id === id)) continue;
      button.remove();
      buttons.delete(id);
    }
    for (const layer of visibleLayers) {
      let button = buttons.get(layer.id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'design-hitbox';
        button.dataset.designLayer = layer.id;
        for (const corner of ['nw', 'ne', 'sw', 'se']) {
          const grip = document.createElement('span');
          grip.className = 'logo-resize-grip';
          grip.dataset.logoGrip = corner;
          grip.setAttribute('aria-hidden', 'true');
          button.append(grip);
        }
        buttons.set(layer.id, button);
        handles.append(button);
      }
      const { x, y, width, height } = measure(layer);
      button.setAttribute('aria-label', layerName(layer));
      button.classList.toggle('is-selected', layer.id === selectedId);
      button.style.left = `${x / canvas.width * 100}%`;
      button.style.top = `${y / canvas.height * 100}%`;
      button.style.width = `${width / canvas.width * 100}%`;
      button.style.height = `${height / canvas.height * 100}%`;
    }
  }

  function render(width = canvas.width, height = canvas.height) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.clearRect(0, 0, width, height);
    const visibleLayers = isComparing() ? [] : layers();
    for (const layer of visibleLayers) drawDesignLayer(context, layer, width, height);
    updateHitboxes(visibleLayers);
  }

  function fit(layer) {
    const { width, height } = dimensions();
    moveDesignLayer(layer, measure(layer), layer.x, layer.y, width, height);
  }

  async function refreshAssets() {
    const current = ++assetRequest;
    const snapshot = layers().map((layer) => ({ ...layer }));
    render();
    try {
      await prepareDesignLayers(snapshot);
      if (current === assetRequest) {
        for (const layer of layers()) fit(layer);
        render();
      }
    } catch (error) {
      if (current === assetRequest) notify(error.message);
    }
  }

  function select(layer, openPanel = false) {
    selectedId = layer?.id;
    if (openPanel) activate();
    syncControls();
    render();
  }

  function add(values) {
    const layer = { id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, x: 0.5, y: 0.5, ...values };
    layers().push(layer);
    select(layer);
    void refreshAssets();
    return layer;
  }

  function addTextLayer(style) {
    return add({ kind: 'text', text: style?.text || 'Chữ của bạn', font: '', size: 0.07,
      color: style?.color || '#ffffff', style: style?.id || '' });
  }

  function drawGallery() {
    const entries = catalog ? [...catalog[collection].values()] : [];
    const start = page * PAGE_SIZE;
    gallery.replaceChildren(...entries.slice(start, start + PAGE_SIZE).map((asset) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'design-asset';
      card.title = asset.label;
      card.setAttribute('aria-label', asset.label);
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.src = designAssetUrl(asset.preview || asset.file);
      card.append(image);
      card.addEventListener('click', () => {
        if (!draft()) return;
        if (collection === 'graphics') {
          add({ kind: 'graphic', asset: asset.id, size: 0.3 });
        } else {
          const layer = selectedLayer();
          if (layer?.kind === 'text') {
            layer.style = asset.id;
            layer.font = '';
            layer.color = asset.color || '#ffffff';
            syncControls();
            void refreshAssets();
          } else {
            addTextLayer(asset);
          }
        }
      });
      return card;
    }));
    previous.disabled = page === 0;
    next.disabled = start + PAGE_SIZE >= entries.length;
    status.textContent = entries.length ? `${page + 1} / ${Math.ceil(entries.length / PAGE_SIZE)}` : '';
  }

  async function open() {
    selectedId = layers().at(-1)?.id;
    syncControls();
    render();
    if (!catalog) {
      try {
        catalog = await loadDesignCatalog();
        font.replaceChildren(new Option('Theo mẫu / mặc định', ''), ...[...catalog.fonts.values()].map((entry) => new Option(entry.label, entry.id)));
        drawGallery();
        syncControls();
      } catch (error) {
        notify(error.message);
      }
    }
    await refreshAssets();
  }

  addText.addEventListener('click', () => {
    if (!draft()) return;
    addTextLayer();
    content.focus();
    content.select();
  });
  selection.addEventListener('change', () => select(layers().find((layer) => layer.id === selection.value)));
  content.addEventListener('input', () => {
    const layer = selectedLayer();
    if (layer?.kind !== 'text') return;
    layer.text = content.value;
    if (selection.selectedOptions[0]) selection.selectedOptions[0].textContent = layerName(layer);
    void refreshAssets();
  });
  font.addEventListener('change', () => {
    const layer = selectedLayer();
    if (layer?.kind !== 'text') return;
    layer.font = font.value;
    syncControls();
    void refreshAssets();
  });
  color.addEventListener('input', () => {
    const layer = selectedLayer();
    if (layer?.kind !== 'text') return;
    layer.color = color.value;
    render();
  });
  size.addEventListener('change', () => {
    const layer = selectedLayer();
    if (!layer || !draft()?.output) return;
    const { width, height } = draft().output;
    if (size.valueAsNumber > 0) layer.size = limitDesignSize(size.valueAsNumber / Math.min(width, height));
    fit(layer);
    syncSize();
    render();
  });
  field('delete').addEventListener('click', () => {
    const index = layers().findIndex((layer) => layer.id === selectedId);
    if (index === -1) return;
    layers().splice(index, 1);
    select(layers()[Math.max(0, index - 1)]);
  });
  panel.querySelectorAll('[data-design-collection]').forEach((button) => {
    button.addEventListener('click', () => {
      collection = button.dataset.designCollection;
      page = 0;
      panel.querySelectorAll('[data-design-collection]').forEach((item) => {
        item.setAttribute('aria-pressed', String(item === button));
      });
      drawGallery();
    });
  });
  previous.addEventListener('click', () => { page--; drawGallery(); });
  next.addEventListener('click', () => { page++; drawGallery(); });

  function targetId(target) {
    return target.closest?.('[data-design-layer]')?.dataset.designLayer || null;
  }

  handles.addEventListener('pointerdown', (event) => {
    const layer = layers().find((item) => item.id === targetId(event.target));
    if (!layer || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    handles.setPointerCapture(event.pointerId);
    drag = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      layer, initial: { ...layer }, box: measure(layer), grip: event.target.dataset.logoGrip
    };
    select(layer, true);
  });
  handles.addEventListener('pointermove', (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const { width, height } = dimensions();
    const dx = (event.clientX - drag.x) / rect.width;
    const dy = (event.clientY - drag.y) / rect.height;
    const { layer, initial, box, grip } = drag;
    let x = initial.x + dx;
    let y = initial.y + dy;
    if (grip) {
      const sx = grip.endsWith('w') ? -1 : 1;
      const sy = grip.startsWith('n') ? -1 : 1;
      const growth = (dx * width * sx * box.width + dy * height * sy * box.height)
        / (box.width ** 2 + box.height ** 2);
      layer.size = limitDesignSize(initial.size * (1 + growth));
      const resized = measure(layer);
      x = initial.x + sx * (resized.width - box.width) / (2 * width);
      y = initial.y + sy * (resized.height - box.height) / (2 * height);
      syncSize();
    }
    moveDesignLayer(layer, measure(layer), x, y, width, height);
    render();
  });
  const finish = (event) => {
    if (drag?.pointerId === event.pointerId) drag = null;
  };
  handles.addEventListener('pointerup', finish);
  handles.addEventListener('pointercancel', finish);
  handles.addEventListener('lostpointercapture', finish);
  handles.addEventListener('click', (event) => {
    const layer = layers().find((item) => item.id === targetId(event.target));
    if (layer) select(layer, true);
  });

  return {
    open, render, targetId,
    cancelDrag() {
      if (!drag) return;
      Object.assign(drag.layer, drag.initial);
      drag = null;
      syncSize();
      render();
    },
    resize(id, factor) {
      const layer = layers().find((item) => item.id === id);
      if (!layer || !Number.isFinite(factor) || factor <= 0) return;
      if (selectedId !== id) select(layer, true);
      layer.size = limitDesignSize(layer.size * factor);
      fit(layer);
      syncSize();
      render();
    }
  };
}
