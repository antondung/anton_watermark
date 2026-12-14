// Bộ xử lý ảnh bản quyền & chỉnh màu/da - Truyền Thông Giới Trẻ Giáo Xứ Thượng Thụy
// Xử lý 100% trên thiết bị, tuần tự tiết kiệm RAM, bảo toàn độ phân giải gốc / Full HD / 4K.

import { gpuPhotoEditor, hasActivePhotoEdits, DEFAULT_EDIT_PARAMS } from './photo-editor.js';
import { DEFAULT_MAKEUP_PARAMS, hasActiveMakeup, applyMakeupToCanvas } from './makeup-engine.js';
import { drawDesignLayer, prepareDesignLayers } from './design-renderer.js';

export const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

export const CORNER_LABELS = {
  'top-left': 'Trên - Trái',
  'top-right': 'Trên - Phải',
  'bottom-left': 'Dưới - Trái',
  'bottom-right': 'Dưới - Phải',
  'custom': 'Tùy chỉnh tay'
};

// --- Lưu trữ Blob tạm bằng IndexedDB để xử lý 100-200 ảnh 4K không tràn RAM trình duyệt ---
const DB_NAME = 'gxtt_watermark_store_v1';
const STORE_NAME = 'rendered_blobs';

class BlobVault {
  constructor() {
    this.dbPromise = null;
    this.memFallback = new Map();
  }

  open() {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async put(key, blob) {
    const db = await this.open();
    if (!db) {
      this.memFallback.set(key, blob);
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(blob, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          this.memFallback.set(key, blob);
          resolve();
        };
      } catch {
        this.memFallback.set(key, blob);
        resolve();
      }
    });
  }

  async get(key) {
    if (this.memFallback.has(key)) return this.memFallback.get(key);
    const db = await this.open();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async delete(key) {
    this.memFallback.delete(key);
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async clear() {
    this.memFallback.clear();
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const blobVault = new BlobVault();

// --- Tính toán kích thước đầu ra đảm bảo chuẩn Full HD / 4K / Gốc 100% ---
export function computeOutputDimensions(srcW, srcH, resolutionMode = 'original') {
  const maxEdge = Math.max(srcW, srcH);
  if (resolutionMode === 'original') {
    return { width: srcW, height: srcH };
  }
  if (resolutionMode === 'min-fhd') {
    // Ảnh nhỏ hơn Full HD sẽ nâng chuẩn lên 1920px cạnh dài; ảnh 2K/4K/6K giữ nguyên gốc 100%
    if (maxEdge >= 1920) return { width: srcW, height: srcH };
    const ratio = 1920 / maxEdge;
    return { width: Math.round(srcW * ratio), height: Math.round(srcH * ratio) };
  }
  if (resolutionMode === '4k') {
    // Chuẩn 4K Ultra HD (3840px cạnh dài; nếu ảnh gốc cao hơn 4K vẫn giữ nguyên không hạ nét)
    if (maxEdge >= 3840) return { width: srcW, height: srcH };
    const ratio = 3840 / maxEdge;
    return { width: Math.round(srcW * ratio), height: Math.round(srcH * ratio) };
  }
  if (resolutionMode === 'facebook') {
    // Chuẩn nét đăng Facebook (2048px cạnh dài như 9 ảnh mẫu)
    if (maxEdge <= 2048) return { width: srcW, height: srcH };
    const ratio = 2048 / maxEdge;
    return { width: Math.round(srcW * ratio), height: Math.round(srcH * ratio) };
  }
  return { width: srcW, height: srcH };
}

// --- Quy luật tỷ lệ chuẩn của Giáo xứ (đo từ 9 ảnh mẫu thực tế) ---
export function getLogoSizing(outW, outH, logoAspect) {
  const baseWidth = Math.min(0.238 * Math.max(outW, outH), outW * (outH > outW ? 0.332 : 0.40));
  const maxWidth = Math.max(1, Math.floor(Math.min(outW * 0.88, outH * logoAspect)));
  const minWidth = Math.min(maxWidth, Math.max(64, Math.ceil(16 * logoAspect)));
  return { baseWidth, minWidth, maxWidth };
}

export function computeLogoPlacement({
  outW,
  outH,
  logoAspect,
  corner = 'top-left',
  scaleFactor = 1.0,
  marginFactor = 1.0,
  customPos = null
}) {
  const minDim = Math.min(outW, outH);
  const { baseWidth, minWidth, maxWidth } = getLogoSizing(outW, outH, logoAspect);
  const logoW = Math.max(minWidth, Math.min(maxWidth, Math.round(baseWidth * scaleFactor)));
  const logoH = Math.max(1, Math.min(outH, Math.round(logoW / logoAspect)));

  const marginX = Math.round(0.020 * minDim * marginFactor);
  const marginY = Math.round(0.021 * minDim * marginFactor);

  let x = marginX;
  let y = marginY;

  if (corner === 'custom' && customPos) {
    x = Math.round(customPos.x * outW);
    y = Math.round(customPos.y * outH);
  } else if (corner === 'top-right') {
    x = outW - marginX - logoW;
    y = marginY;
  } else if (corner === 'bottom-left') {
    x = marginX;
    y = outH - marginY - logoH;
  } else if (corner === 'bottom-right') {
    x = outW - marginX - logoW;
    y = outH - marginY - logoH;
  }

  x = Math.max(0, Math.min(x, Math.max(0, outW - logoW)));
  y = Math.max(0, Math.min(y, Math.max(0, outH - logoH)));

  return { x, y, width: logoW, height: logoH, marginX, marginY };
}

// --- Bộ nhận diện khuôn mặt & độ thoáng 4 góc (chạy trực tiếp trên thiết bị, 100% offline) ---
let nativeFaceDetectorState = 'untested'; // 'untested' | 'ready' | 'unavailable'
let nativeFaceDetector = null;

async function detectNativeFaces(imgSource) {
  if (nativeFaceDetectorState === 'unavailable') return [];
  if (typeof window === 'undefined' || !('FaceDetector' in window)) {
    nativeFaceDetectorState = 'unavailable';
    return [];
  }
  try {
    if (!nativeFaceDetector) {
      nativeFaceDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 15 });
    }
    const faces = await nativeFaceDetector.detect(imgSource);
    nativeFaceDetectorState = 'ready';
    return faces.map((f) => f.boundingBox);
  } catch {
    // shortcut: Chrome desktop without platform vision service throws NotSupportedError; fall back to pixel analyzer
    nativeFaceDetectorState = 'unavailable';
    return [];
  }
}

const analysisCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;

export async function analyzeSmartPlacement({
  img,
  srcW,
  srcH,
  logoAspect,
  mode = 'hybrid', // 'standard' | 'hybrid' | 'smart'
  preferredCorner = 'top-left',
  scaleFactor = 1.0,
  marginFactor = 1.0
}) {
  // Ở chế độ tiêu chuẩn nhưng vẫn đo nhanh vùng nền dưới góc đã chọn để chỉnh bóng đổ tự nhiên
  const maxProbe = 320;
  const probeScale = Math.min(1, maxProbe / Math.max(srcW, srcH));
  const pw = Math.max(32, Math.round(srcW * probeScale));
  const ph = Math.max(32, Math.round(srcH * probeScale));

  if (!analysisCanvas) {
    return {
      corner: preferredCorner,
      smartScaleAdjust: 1.0,
      shadowBoost: 0.15,
      autoMoved: false,
      reason: 'Chuẩn mặc định'
    };
  }

  analysisCanvas.width = pw;
  analysisCanvas.height = ph;
  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, pw, ph);
  const { data } = ctx.getImageData(0, 0, pw, ph);

  const totalPx = pw * ph;
  const lum = new Float32Array(totalPx);
  const skin = new Uint8Array(totalPx);
  const edge = new Float32Array(totalPx);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[p] = y;

    // Nhận diện sắc thái da người trong không gian YCbCr chặt chẽ (loại trừ tường vàng nhạt nhà thờ)
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (
      y > 55 && y < 235 &&
      r > 95 && g > 45 && b > 25 &&
      r > g + 12 && r > b + 22 &&
      cb >= 80 && cb <= 124 &&
      cr >= 138 && cr <= 172 &&
      cr > cb + 18
    ) {
      skin[p] = 1;
    }
  }

  // Độ biến thiên cạnh (Sobel rút gọn) để nhận diện chi tiết khuôn mặt/chữ/vật thể rối
  for (let y = 1; y < ph - 1; y++) {
    const row = y * pw;
    for (let x = 1; x < pw - 1; x++) {
      const idx = row + x;
      const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
      const gy = Math.abs(lum[idx + pw] - lum[idx - pw]);
      edge[idx] = Math.min(255, gx + gy);
    }
  }

  let nativeFaces = [];
  if (mode !== 'standard') {
    const rawFaces = await detectNativeFaces(analysisCanvas);
    nativeFaces = rawFaces.map((box) => ({
      // Mở rộng nhẹ lên phía trên để bao phủ cả phần tóc/đầu người
      x1: Math.max(0, box.x - box.width * 0.12),
      y1: Math.max(0, box.y - box.height * 0.30),
      x2: Math.min(pw, box.x + box.width * 1.12),
      y2: Math.min(ph, box.y + box.height * 1.10)
    }));
  }

  // Đánh giá thông số cho cả 4 góc
  const cornerStats = {};
  const tieOrder = [
    preferredCorner,
    ...CORNERS.filter((c) => c !== preferredCorner)
  ];

  for (const corner of CORNERS) {
    const box = computeLogoPlacement({
      outW: pw,
      outH: ph,
      logoAspect,
      corner,
      scaleFactor,
      marginFactor
    });

    // Mở rộng nhẹ vùng kiểm tra phía dưới logo một chút để tránh đè sát trán người đứng gần góc
    const padBottom = corner.startsWith('top-') ? Math.round(box.height * 0.18) : 0;
    const x1 = Math.max(1, box.x);
    const y1 = Math.max(1, box.y);
    const x2 = Math.min(pw - 1, box.x + box.width);
    const y2 = Math.min(ph - 1, box.y + box.height + padBottom);
    const boxArea = Math.max(1, (x2 - x1) * (y2 - y1));

    let lumSum = 0;
    let brightWhiteCount = 0;
    let edgeSum = 0;
    let skinCount = 0;
    let skinWithDetailCount = 0;
    let darkHairCount = 0;

    for (let yy = y1; yy < y2; yy++) {
      const row = yy * pw;
      for (let xx = x1; xx < x2; xx++) {
        const idx = row + xx;
        const l = lum[idx];
        const e = edge[idx];
        lumSum += l;
        edgeSum += e;
        if (l > 212) brightWhiteCount++;
        if (l < 45 && e > 10) darkHairCount++;
        if (skin[idx]) {
          skinCount++;
          if (e > 8) skinWithDetailCount++;
        }
      }
    }

    let nativeOverlapRatio = 0;
    for (const f of nativeFaces) {
      const ix1 = Math.max(x1, f.x1);
      const iy1 = Math.max(y1, f.y1);
      const ix2 = Math.min(x2, f.x2);
      const iy2 = Math.min(y2, f.y2);
      if (ix2 > ix1 && iy2 > iy1) {
        nativeOverlapRatio += ((ix2 - ix1) * (iy2 - iy1)) / boxArea;
      }
    }

    const meanLum = lumSum / boxArea;
    const whiteRatio = brightWhiteCount / boxArea;
    const clutter = Math.min(1, (edgeSum / boxArea) / 38); // 0 = rất phẳng, 1 = cực rối
    const skinRatio = skinCount / boxArea;
    const skinEdgeRatio = skinWithDetailCount / boxArea;
    const hairRatio = darkHairCount / boxArea;

    // Mặt/đầu người thật luôn có mảng da đủ lớn đi kèm tóc tối màu hoặc đường nét mắt/mũi/miệng (loại trừ tường vàng phẳng)
    const hasFacialStructure = hairRatio > 0.035 || skinEdgeRatio > 0.032;
    const heuristicFaceScore =
      skinRatio > 0.14 && hasFacialStructure
        ? skinRatio * 1.35
        : skinEdgeRatio * 0.6;
    const faceRisk = Math.max(nativeOverlapRatio, heuristicFaceScore);

    // Độ tăng bóng đổ mềm khi nền sáng trắng (giúp viền trắng của logo tách khỏi phông trắng)
    const shadowBoost = whiteRatio > 0.30
      ? Math.min(0.55, 0.18 + whiteRatio * 0.42)
      : meanLum > 175
        ? 0.22
        : 0.10;

    const tiePenalty = tieOrder.indexOf(corner) * 0.065;
    const totalPenalty = faceRisk * 8.5 + clutter * 1.35 + whiteRatio * 0.18 + tiePenalty;

    cornerStats[corner] = {
      corner,
      meanLum,
      whiteRatio,
      clutter,
      faceRisk,
      shadowBoost,
      totalPenalty
    };
  }

  // 1. Chế độ Tiêu chuẩn: Cố định góc ưu tiên 100%, chỉ tự tinh chỉnh bóng đổ nền sáng
  if (mode === 'standard') {
    const chosen = cornerStats[preferredCorner];
    return {
      corner: preferredCorner,
      smartScaleAdjust: 1.0,
      shadowBoost: chosen.shadowBoost,
      autoMoved: false,
      reason: 'Chuẩn cố định theo mẫu Giáo xứ'
    };
  }

  // Tìm góc có điểm phạt thấp nhất (thoáng và an toàn nhất)
  let best = cornerStats[preferredCorner];
  for (const c of tieOrder) {
    if (cornerStats[c].totalPenalty < best.totalPenalty) {
      best = cornerStats[c];
    }
  }

  // 2. Chế độ Phối hợp (Mặc định): Ưu tiên giữ góc chuẩn để đồng bộ cả album,
  // chỉ tự dời góc khi góc chuẩn bị vướng mặt người hoặc quá rối so với góc thoáng khác
  if (mode === 'hybrid') {
    const pref = cornerStats[preferredCorner];
    const hasFaceCollision = pref.faceRisk > 0.085 && best.faceRisk < pref.faceRisk * 0.55;
    const hasHeavyClutter = pref.clutter > 0.62 && best.clutter < pref.clutter - 0.28 && best.faceRisk < 0.06;

    if ((hasFaceCollision || hasHeavyClutter) && best.corner !== preferredCorner) {
      return {
        corner: best.corner,
        smartScaleAdjust: best.clutter > 0.45 ? 0.94 : 1.0,
        shadowBoost: best.shadowBoost,
        autoMoved: true,
        reason: hasFaceCollision
          ? `Tự dời sang ${CORNER_LABELS[best.corner]} để tránh che mặt/người`
          : `Tự dời sang ${CORNER_LABELS[best.corner]} vì góc chuẩn quá rối`
      };
    }

    return {
      corner: preferredCorner,
      smartScaleAdjust: pref.clutter > 0.55 ? 0.95 : 1.0,
      shadowBoost: pref.shadowBoost,
      autoMoved: false,
      reason: 'Giữ góc chuẩn đồng bộ & tự cân bằng bóng đổ'
    };
  }

  // 3. Chế độ Thông minh Toàn diện: Chọn góc đẹp và thoáng nhất cho từng bức ảnh
  const moved = best.corner !== preferredCorner;
  const smartScaleAdjust = best.clutter < 0.16 ? 1.03 : best.clutter > 0.48 ? 0.93 : 1.0;
  return {
    corner: best.corner,
    smartScaleAdjust,
    shadowBoost: best.shadowBoost,
    autoMoved: moved,
    reason: moved
      ? `AI chọn góc thoáng nhất (${CORNER_LABELS[best.corner]})`
      : `Góc ${CORNER_LABELS[best.corner]} thoáng đẹp nhất`
  };
}

// --- Chỉnh màu/da GPU + Ghép logo độ phân giải cao và xuất Blob chất lượng gốc ---
export async function renderPhotoItem({
  file,
  logoImg,
  settings,
  itemOverride = null
}) {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(srcUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    const workflowMode = settings.workflowMode || 'logo'; // 'logo' | 'edit' | 'both' | 'design' | 'makeup'
    const enableEdit = workflowMode === 'edit' || workflowMode === 'both';
    const enableMakeup = workflowMode === 'makeup';
    const enableLogo = (workflowMode === 'logo' || workflowMode === 'both') && Boolean(logoImg);
    const layers = itemOverride?.layers || [];

    const effectiveEdit = enableEdit
      ? { ...DEFAULT_EDIT_PARAMS, ...(settings.editParams || {}), ...(itemOverride?.editParams || {}) }
      : null;
    const effectiveMakeup = enableMakeup
      ? { ...DEFAULT_MAKEUP_PARAMS, ...(settings.makeupParams || {}), ...(itemOverride?.makeupParams || {}) }
      : null;
    const isEdited = enableEdit && hasActivePhotoEdits(effectiveEdit);
    const isMakeupActive = enableMakeup && hasActiveMakeup(effectiveMakeup);

    const { width: outW, height: outH } = computeOutputDimensions(srcW, srcH, settings.resolutionMode);

    // Render ảnh đầu ra ở đúng độ phân giải chuẩn (Full HD / 4K / Gốc 100%)
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // BƯỚC 1: Chạy Chỉnh màu + 3D LUT + Làm đẹp da hoặc Makeup AI
    if (isEdited) {
      const editedSurface = await gpuPhotoEditor.render(img, outW, outH, effectiveEdit);
      ctx.drawImage(editedSurface, 0, 0, outW, outH);
      gpuPhotoEditor.releaseFrameMemory();
    } else {
      ctx.drawImage(img, 0, 0, outW, outH);
    }

    let makeupResult = null;
    if (isMakeupActive) {
      makeupResult = await applyMakeupToCanvas(canvas, effectiveMakeup, { sourceKey: file });
    }

    // BƯỚC 2: Tự động căn chỉnh & đóng dấu Logo (chỉ chạy ở mục 1 "Logo" và mục 3 "Logo + Edit")
    let chosenCorner = settings.preferredCorner || 'top-left';
    let placementRatio = null;
    let autoMoved = false;
    let reason = makeupResult
      ? (makeupResult.applied ? 'Đã áp dụng Makeup AI' : 'Không tìm thấy khuôn mặt rõ trong ảnh')
      : (isEdited ? 'Đã áp dụng chỉnh màu / làm đẹp' : 'Ảnh gốc giữ nguyên độ nét');

    if (enableLogo) {
      const logoAspect = logoImg.naturalWidth / logoImg.naturalHeight;
      let smartScaleAdjust = 1.0;
      let shadowBoost = 0.16;
      let customPos = null;

      // Đo trên bề mặt ảnh đã chỉnh sáng/màu để bóng đổ dưới logo thích ứng chuẩn nhất
      const probeSource = isEdited ? canvas : img;

      if (itemOverride && itemOverride.corner) {
        chosenCorner = itemOverride.corner;
        customPos = itemOverride.customPos || null;
        const stats = await analyzeSmartPlacement({
          img: probeSource,
          srcW: outW,
          srcH: outH,
          logoAspect,
          mode: 'standard',
          preferredCorner: chosenCorner === 'custom' ? 'top-left' : chosenCorner,
          scaleFactor: settings.scaleFactor,
          marginFactor: settings.marginFactor
        });
        shadowBoost = stats.shadowBoost;
        reason = chosenCorner === 'custom' ? 'Đã kéo chỉnh vị trí tay' : `Đã chọn góc ${CORNER_LABELS[chosenCorner]}`;
      } else {
        const smart = await analyzeSmartPlacement({
          img: probeSource,
          srcW: outW,
          srcH: outH,
          logoAspect,
          mode: settings.mode,
          preferredCorner: settings.preferredCorner || 'top-left',
          scaleFactor: settings.scaleFactor,
          marginFactor: settings.marginFactor
        });
        chosenCorner = smart.corner;
        smartScaleAdjust = smart.smartScaleAdjust;
        shadowBoost = smart.shadowBoost;
        autoMoved = smart.autoMoved;
        reason = smart.reason;
      }

      const individualScale = itemOverride?.scaleFactor ?? 1.0;
      const effectiveScale = settings.scaleFactor * smartScaleAdjust * individualScale;

      const placement = computeLogoPlacement({
        outW,
        outH,
        logoAspect,
        corner: chosenCorner,
        scaleFactor: effectiveScale,
        marginFactor: settings.marginFactor,
        customPos
      });

      ctx.save();
      ctx.globalAlpha = settings.opacity ?? 1.0;
      if (shadowBoost > 0.05) {
        ctx.shadowColor = `rgba(0, 0, 0, ${shadowBoost.toFixed(2)})`;
        ctx.shadowBlur = Math.max(3, Math.round(placement.height * 0.075));
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(1, Math.round(placement.height * 0.022));
      }
      ctx.drawImage(logoImg, placement.x, placement.y, placement.width, placement.height);
      ctx.restore();

      placementRatio = {
        xRatio: placement.x / outW,
        yRatio: placement.y / outH,
        wRatio: placement.width / outW,
        hRatio: placement.height / outH
      };
    }

    await prepareDesignLayers(layers);
    for (const layer of layers) drawDesignLayer(ctx, layer, outW, outH);

    const { mimeType, quality, ext } = resolveOutputFormat(file, settings.formatMode);
    const fullBlob = await canvasToBlob(canvas, mimeType, quality);

    // Tạo ảnh xem trước nhẹ (~520px) cho lưới 100 ảnh mượt nhẹ trên điện thoại
    const previewScale = Math.min(1, 520 / Math.max(outW, outH));
    const prevCanvas = document.createElement('canvas');
    prevCanvas.width = Math.max(1, Math.round(outW * previewScale));
    prevCanvas.height = Math.max(1, Math.round(outH * previewScale));
    const pCtx = prevCanvas.getContext('2d', { alpha: false });
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = 'high';
    pCtx.drawImage(canvas, 0, 0, prevCanvas.width, prevCanvas.height);

    // Giải phóng bộ nhớ đệm Canvas độ phân giải cao ngay lập tức (tránh tràn RAM trên iOS Safari)
    canvas.width = 1;
    canvas.height = 1;

    const previewBlob = await canvasToBlob(prevCanvas, 'image/jpeg', 0.85);
    prevCanvas.width = 1;
    prevCanvas.height = 1;

    const suffix = enableLogo ? '_GXTT' : workflowMode === 'makeup' ? '_Makeup' : workflowMode === 'design' ? '_Text' : '_Edit';
    const outputName = buildOutputFilename(file.name, ext, suffix);

    return {
      fullBlob,
      previewBlob,
      outputName,
      mimeType,
      srcW,
      srcH,
      outW,
      outH,
      hasLogo: enableLogo,
      isEdited,
      hasMakeup: Boolean(makeupResult?.applied),
      hasDesign: layers.length > 0,
      corner: chosenCorner,
      placement: placementRatio,
      autoMoved,
      reason
    };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export function resolveOutputFormat(file, formatMode = 'auto-high') {
  const lower = (file.name || '').toLowerCase();
  const isPngInput = file.type === 'image/png' || lower.endsWith('.png');

  if (formatMode === 'png') {
    return { mimeType: 'image/png', quality: undefined, ext: '.png' };
  }
  if (formatMode === 'jpeg-max') {
    return { mimeType: 'image/jpeg', quality: 0.98, ext: '.jpg' };
  }
  // Mặc định auto-high: PNG giữ PNG không nén, JPG/HEIC/WebP xuất JPG chất lượng cực đại 98%
  if (isPngInput) {
    return { mimeType: 'image/png', quality: undefined, ext: '.png' };
  }
  return { mimeType: 'image/jpeg', quality: 0.98, ext: '.jpg' };
}

export function buildOutputFilename(originalName, ext, suffix = '_GXTT') {
  const base = (originalName || 'anh').replace(/\.[^.]+$/, '').replace(/_(GXTT|Edit|Clean)$/i, '');
  return `${base}${suffix}${ext}`;
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không đọc được định dạng ảnh: ${url}`));
    img.src = url;
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không thể xuất dữ liệu ảnh từ Canvas'));
      },
      mimeType,
      quality
    );
  });
}

// --- Bộ đóng gói file .ZIP chế độ STORE (không nén lại ảnh, không tốn RAM, hỗ trợ tên tiếng Việt UTF-8) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export async function buildStoreZipBlob(entries, onProgress = null) {
  // entries: Array<{ name: string, getBlob: () => Promise<Blob> }>
  const encoder = new TextEncoder();
  const parts = [];
  const centralRecords = [];
  const usedNames = new Set();
  let offset = 0;

  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  for (let i = 0; i < entries.length; i++) {
    const blob = await entries[i].getBlob();
    if (!blob) continue;

    // Đảm bảo không trùng tên file trong cùng 1 gói ZIP
    let fileName = entries[i].name;
    if (usedNames.has(fileName.toLowerCase())) {
      const dot = fileName.lastIndexOf('.');
      const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
      const ext = dot > 0 ? fileName.slice(dot) : '';
      let idx = 2;
      while (usedNames.has(`${stem}_${idx}${ext}`.toLowerCase())) idx++;
      fileName = `${stem}_${idx}${ext}`;
    }
    usedNames.add(fileName.toLowerCase());

    const nameBytes = encoder.encode(fileName);
    const ab = await blob.arrayBuffer();
    const fileBytes = new Uint8Array(ab);
    const crc = crc32(fileBytes);
    const size = fileBytes.byteLength;

    // Local file header (30 bytes + nameBytes)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);     // version needed 2.0
    lv.setUint16(6, 0x0800, true); // bit 11: UTF-8 filename
    lv.setUint16(8, 0, true);      // method 0: STORE (giữ nguyên 100% chất lượng ảnh gốc)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Tham chiếu trực tiếp tới Blob gốc thay vì giữ bản sao Uint8Array trong RAM
    parts.push(localHeader, blob);

    // Central directory header (46 bytes + nameBytes)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true);     // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralRecords.push(central);

    offset += localHeader.byteLength + size;
    if (onProgress) onProgress(i + 1, entries.length);
  }

  let centralSize = 0;
  for (const c of centralRecords) {
    parts.push(c);
    centralSize += c.byteLength;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, centralRecords.length, true);
  ev.setUint16(10, centralRecords.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);
  parts.push(eocd);

  return new Blob(parts, { type: 'application/zip' });
}
