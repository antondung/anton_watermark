const ASSET_ROOT = './assets/meitu-text/';
const assetImages = new Map();
const fontLoads = new Map();
const glyphPacks = new Map();
const glyphImages = new Map();
let catalog;
let catalogRequest;

export function loadDesignCatalog() {
  if (!catalogRequest) {
    catalogRequest = fetch(ASSET_ROOT + 'manifest.json').then((res) => {
      if (!res.ok) throw new Error('Không tải được kho chữ & đồ họa');
      return res.json();
    }).then(({ fonts, styles, graphics }) => {
      catalog = {
        fonts: new Map(fonts.map((font) => [font.id, font])),
        styles: new Map(styles.map((style) => [style.id, style])),
        graphics: new Map(graphics.map((graphic) => [graphic.id, graphic]))
      };
      return catalog;
    }).catch((error) => {
      catalogRequest = null;
      throw error;
    });
  }
  return catalogRequest;
}

export const designAssetUrl = (file) => ASSET_ROOT + file;

function loadImage(url) {
  const img = new Image();
  return new Promise((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không mở được mẫu đồ họa'));
    img.src = url;
  });
}

function loadOnce(cache, key, load) {
  if (!cache.has(key)) {
    const entry = { value: null };
    cache.set(key, entry);
    entry.promise = load().then((value) => {
      entry.value = value;
    }).catch((error) => {
      cache.delete(key);
      throw error;
    });
  }
  return cache.get(key).promise;
}

const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('vi', { granularity: 'grapheme' })
  : null;
const characters = (text) => segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text);

async function prepareLayer(layer) {
  if (layer.kind === 'graphic') {
    const graphic = catalog.graphics.get(layer.asset);
    if (!graphic) throw new Error('Không tìm thấy mẫu đồ họa đã chọn');
    return loadOnce(assetImages, graphic.id, () => loadImage(designAssetUrl(graphic.file)));
  }

  const style = catalog.styles.get(layer.style);
  const font = catalog.fonts.get(layer.font || style?.font);
  if (font) {
    return loadOnce(fontLoads, font.id, async () => {
      const face = await new FontFace(font.id, `url("${designAssetUrl(font.file)}")`).load();
      document.fonts.add(face);
      return face;
    });
  }
  if (!style?.glyphs) return;
  const chars = [...new Set(characters(layer.text.normalize('NFC')))].filter((char) => Object.hasOwn(style.glyphs, char));
  if (!chars.length) return;
  await loadOnce(glyphPacks, style.id, async () => {
    const res = await fetch(designAssetUrl(style.file));
    if (!res.ok) throw new Error('Không tải được mẫu chữ');
    return res.blob();
  });
  const pack = glyphPacks.get(style.id).value;
  await Promise.all(chars.map((char) => loadOnce(glyphImages, style.id + '/' + char, async () => {
    const [offset, length] = style.glyphs[char];
    const url = URL.createObjectURL(pack.slice(offset, offset + length));
    try {
      return await loadImage(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  })));
}

export async function prepareDesignLayers(layers) {
  if (!layers.length) return;
  await loadDesignCatalog();
  await Promise.all(layers.map(prepareLayer));
}

export const MIN_DESIGN_SIZE = 0.008;
export const MAX_DESIGN_SIZE = 1.5;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const limitDesignSize = (size) => clamp(size, MIN_DESIGN_SIZE, MAX_DESIGN_SIZE);

function paintText(ctx, layer, x, y, size, draw) {
  const style = catalog?.styles.get(layer.style);
  const useGlyphs = !layer.font && style?.glyphs;
  const lineHeight = size * 1.2;
  const padding = size * 0.15;
  ctx.font = `${size}px "${layer.font || style?.font || 'Arial'}", Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = layer.color;
  ctx.strokeStyle = style?.outline || '#201812';
  ctx.lineWidth = size * (style?.outline ? 0.075 : 0.04);
  ctx.lineJoin = 'round';

  function paint(value, left, middle) {
    if (style?.outline !== layer.color) ctx.strokeText(value, left, middle);
    ctx.fillText(value, left, middle);
  }

  const lines = (layer.text || ' ').normalize('NFC').split('\n').map((line) => {
    if (!useGlyphs) return { text: line, width: ctx.measureText(line).width };
    const glyphs = characters(line).map((char) => {
      const img = glyphImages.get(style.id + '/' + char)?.value;
      return { char, img, width: img ? size * img.naturalWidth / img.naturalHeight : ctx.measureText(char).width };
    });
    return { glyphs, width: glyphs.reduce((width, glyph) => width + glyph.width, 0) };
  });
  const width = Math.max(size, ...lines.map((line) => line.width)) + padding * 2;
  const height = lineHeight * lines.length + padding * 2;
  if (draw) {
    lines.forEach((line, index) => {
      const middle = y + (index - (lines.length - 1) / 2) * lineHeight;
      let left = x - line.width / 2;
      if (line.glyphs) {
        for (const glyph of line.glyphs) {
          if (glyph.img) ctx.drawImage(glyph.img, left, middle - size / 2, glyph.width, size);
          else paint(glyph.char, left, middle);
          left += glyph.width;
        }
      } else {
        paint(line.text, left, middle);
      }
    });
  }
  return { x: x - width / 2, y: y - height / 2, width, height };
}

export function drawDesignLayer(ctx, layer, width, height, draw = true) {
  const x = layer.x * width;
  const y = layer.y * height;
  const size = layer.size * Math.min(width, height);
  ctx.save();
  try {
    if (layer.kind === 'graphic') {
      const img = assetImages.get(layer.asset)?.value;
      const aspect = img ? img.naturalWidth / img.naturalHeight : 1;
      const w = size * Math.min(aspect, 1);
      const h = size / Math.max(aspect, 1);
      const box = { x: x - w / 2, y: y - h / 2, width: w, height: h };
      if (draw && img) ctx.drawImage(img, box.x, box.y, w, h);
      return box;
    }
    return paintText(ctx, layer, x, y, size, draw);
  } finally {
    ctx.restore();
  }
}

// Giữ cùng tọa độ tương đối ở mọi kích thước ảnh và mức zoom của khung xem.
export function moveDesignLayer(layer, box, x, y, width, height) {
  const paddingX = Math.min(0.5, box.width / (2 * width));
  const paddingY = Math.min(0.5, box.height / (2 * height));
  layer.x = clamp(x, paddingX, 1 - paddingX);
  layer.y = clamp(y, paddingY, 1 - paddingY);
}
