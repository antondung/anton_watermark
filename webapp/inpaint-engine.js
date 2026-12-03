// Bộ xử lý Xóa Người & Vật Thể Hybrid Local AI (100% trên thiết bị, 0đ Cloud API)
// Tầng 1: LaMa 512 (~62MB, < 1s) | Tầng 2A: LaMa + MI-GAN v2 (2 lượt xóa kỹ) | Tầng 2B: Moebius 0.22B (WebGPU)
// Kèm: Context-Aware Square Crop 512x512, Tự quét bóng đổ, Nội suy ánh sáng biên kiểu Poisson & Khớp nhiễu hạt thật.

const AI_MODEL_DB = 'gxtt_ai_models_v1';
const AI_MODEL_STORE = 'weights';

export const MODEL_SPECS = {
  lama: {
    id: 'lama_512_int8.onnx',
    label: 'LaMa 512 (Xóa nhanh & định hình nền)',
    localUrl: './local-models/lama_512_int8.onnx',
    remoteUrl: 'https://huggingface.co/g-ronimo/lama/resolve/main/lama_512_int8.onnx',
    approxBytes: 62067000
  },
  migan: {
    id: 'migan_pipeline_v2.onnx',
    label: 'MI-GAN v2 (Tinh chỉnh chi tiết lượt 2)',
    localUrl: './local-models/migan_pipeline_v2.onnx',
    remoteUrl: 'https://huggingface.co/andraniksargsyan/migan/resolve/main/migan_pipeline_v2.onnx',
    approxBytes: 28070000
  },
  moebius_enc: {
    id: 'moebius_vae_encoder.onnx',
    label: 'Moebius VAE Encoder (1/3)',
    localUrl: './local-models/moebius/vae_encoder.onnx',
    remoteUrl: 'https://huggingface.co/simonw/Moebius-ONNX/resolve/main/vae_encoder.onnx',
    approxBytes: 137000000
  },
  moebius_dec: {
    id: 'moebius_vae_decoder.onnx',
    label: 'Moebius VAE Decoder (2/3)',
    localUrl: './local-models/moebius/vae_decoder.onnx',
    remoteUrl: 'https://huggingface.co/simonw/Moebius-ONNX/resolve/main/vae_decoder.onnx',
    approxBytes: 198000000
  },
  moebius_unet: {
    id: 'moebius_unet.onnx',
    label: 'Moebius 0.22B UNet (3/3)',
    localUrl: './local-models/moebius/unet.onnx',
    remoteUrl: 'https://huggingface.co/simonw/Moebius-ONNX/resolve/main/unet.onnx',
    approxBytes: 907000000
  }
};

// --- Kho lưu trữ trọng số AI trong IndexedDB để tải 1 lần, dùng ngoại tuyến mãi mãi ---
class AiModelVault {
  constructor() {
    this.dbPromise = null;
    this.memCache = new Map();
  }

  open() {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(AI_MODEL_DB, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(AI_MODEL_STORE)) {
            db.createObjectStore(AI_MODEL_STORE);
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

  async get(key) {
    if (this.memCache.has(key)) return this.memCache.get(key);
    const db = await this.open();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(AI_MODEL_STORE, 'readonly');
        const req = tx.objectStore(AI_MODEL_STORE).get(key);
        req.onsuccess = () => {
          const val = req.result || null;
          if (val) this.memCache.set(key, val);
          resolve(val);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async put(key, bytes) {
    this.memCache.set(key, bytes);
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(AI_MODEL_STORE, 'readwrite');
        tx.objectStore(AI_MODEL_STORE).put(bytes, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const aiModelVault = new AiModelVault();

async function fetchWithProgress(url, approxBytes, onProgress, label) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('Content-Length')) || approxBytes || 0;

  if (!res.body || typeof res.body.getReader !== 'function') {
    const ab = await res.arrayBuffer();
    const out = new Uint8Array(ab);
    onProgress?.(label, 1, 1);
    return out;
  }

  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    if (total > 0) {
      onProgress?.(`${label} (${Math.round(loaded / 1048576)}/${Math.round(total / 1048576)} MB)`, loaded, total);
    }
  }
  const merged = new Uint8Array(loaded);
  let off = 0;
  for (const ch of chunks) {
    merged.set(ch, off);
    off += ch.byteLength;
  }
  return merged;
}

export async function loadModelBytes(spec, onProgress) {
  const cached = await aiModelVault.get(spec.id);
  if (cached && cached.byteLength > 1000) {
    return cached instanceof Uint8Array ? cached : new Uint8Array(cached);
  }

  // 1. Ưu tiên đọc từ máy chủ local (/local-models/) để không cần tải mạng
  try {
    const head = await fetch(spec.localUrl, { method: 'HEAD' });
    if (head.ok) {
      const bytes = await fetchWithProgress(spec.localUrl, spec.approxBytes, onProgress, `Nạp ${spec.label}`);
      await aiModelVault.put(spec.id, bytes);
      return bytes;
    }
  } catch {
    // Không có server local -> tải từ Hugging Face
  }

  // 2. Fallback tải trực tiếp từ Hugging Face & lưu vĩnh viễn vào IndexedDB
  const bytes = await fetchWithProgress(spec.remoteUrl, spec.approxBytes, onProgress, `Tải ${spec.label}`);
  await aiModelVault.put(spec.id, bytes);
  return bytes;
}

// ============================================================================
// 1. PHÂN CỤM MASK ĐỘC LẬP & CẮT KHUNG VUÔNG CÓ NGỮ CẢNH (CONTEXT-AWARE CROP)
// ============================================================================

export function splitMaskIntoClusters(maskUint8, width, height) {
  // Thu gọn về lưới tối đa 256px để tìm các cụm liên thông siêu nhanh (< 2ms)
  const gridMax = 256;
  const scale = Math.min(1, gridMax / Math.max(width, height));
  const gw = Math.max(1, Math.round(width * scale));
  const gh = Math.max(1, Math.round(height * scale));

  const grid = new Uint8Array(gw * gh);
  let hasAny = false;
  for (let gy = 0; gy < gh; gy++) {
    const sy1 = Math.floor((gy * height) / gh);
    const sy2 = Math.max(sy1 + 1, Math.floor(((gy + 1) * height) / gh));
    for (let gx = 0; gx < gw; gx++) {
      const sx1 = Math.floor((gx * width) / gw);
      const sx2 = Math.max(sx1 + 1, Math.floor(((gx + 1) * width) / gw));
      let active = 0;
      outer: for (let y = sy1; y < sy2; y++) {
        const row = y * width;
        for (let x = sx1; x < sx2; x++) {
          if (maskUint8[row + x] >= 128) {
            active = 1;
            break outer;
          }
        }
      }
      if (active) {
        grid[gy * gw + gx] = 1;
        hasAny = true;
      }
    }
  }

  if (!hasAny) return [];

  const visited = new Uint8Array(gw * gh);
  const rawBoxes = [];
  const queue = new Int32Array(gw * gh);

  for (let idx = 0; idx < gw * gh; idx++) {
    if (!grid[idx] || visited[idx]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = idx;
    visited[idx] = 1;

    let minGx = gw, minGy = gh, maxGx = 0, maxGy = 0;
    while (head < tail) {
      const cur = queue[head++];
      const gx = cur % gw;
      const gy = (cur / gw) | 0;
      if (gx < minGx) minGx = gx;
      if (gy < minGy) minGy = gy;
      if (gx > maxGx) maxGx = gx;
      if (gy > maxGy) maxGy = gy;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = gx + dx;
          if (nx < 0 || nx >= gw) continue;
          const nIdx = ny * gw + nx;
          if (grid[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    // Quy đổi ngược về tọa độ ảnh gốc chính xác từng pixel
    const rx1 = Math.max(0, Math.floor((minGx * width) / gw) - 2);
    const ry1 = Math.max(0, Math.floor((minGy * height) / gh) - 2);
    const rx2 = Math.min(width, Math.ceil(((maxGx + 1) * width) / gw) + 2);
    const ry2 = Math.min(height, Math.ceil(((maxGy + 1) * height) / gh) + 2);
    rawBoxes.push({ x1: rx1, y1: ry1, x2: rx2, y2: ry2 });
  }

  // Tinh chỉnh lại biên chính xác theo maskUint8
  const clusters = rawBoxes.map((b) => {
    let minX = b.x2, minY = b.y2, maxX = b.x1, maxY = b.y1;
    for (let y = b.y1; y < b.y2; y++) {
      const row = y * width;
      for (let x = b.x1; x < b.x2; x++) {
        if (maskUint8[row + x] >= 128) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x + 1 > maxX) maxX = x + 1;
          if (y + 1 > maxY) maxY = y + 1;
        }
      }
    }
    return { x1: minX, y1: minY, x2: maxX, y2: maxY };
  }).filter((b) => b.x2 > b.x1 && b.y2 > b.y1);

  // Gộp các cụm mask nằm gần nhau để chia sẻ ngữ cảnh nhất quán
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < clusters.length && !merged; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const a = clusters[i];
        const b = clusters[j];
        const maxSide = Math.max(a.x2 - a.x1, a.y2 - a.y1, b.x2 - b.x1, b.y2 - b.y1);
        const gap = Math.round(maxSide * 0.55);
        const overlapX = Math.min(a.x2 + gap, b.x2) > Math.max(a.x1 - gap, b.x1);
        const overlapY = Math.min(a.y2 + gap, b.y2) > Math.max(a.y1 - gap, b.y1);
        if (overlapX && overlapY) {
          clusters[i] = {
            x1: Math.min(a.x1, b.x1),
            y1: Math.min(a.y1, b.y1),
            x2: Math.max(a.x2, b.x2),
            y2: Math.max(a.y2, b.y2)
          };
          clusters.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }

  return clusters;
}

export function computeContextCrop(clusterBox, imgW, imgH, scaleFactor = 2.25) {
  const mw = Math.max(1, clusterBox.x2 - clusterBox.x1);
  const mh = Math.max(1, clusterBox.y2 - clusterBox.y1);
  const maxMaskDim = Math.max(mw, mh);
  const minImgDim = Math.min(imgW, imgH);
  const maxImgDim = Math.max(imgW, imgH);

  // Cắt khung vuông rộng 2.0-2.5 lần vùng cần xóa để model đọc đủ hướng sáng & cấu trúc bàn ghế xung quanh
  const minCropSide = Math.min(384, minImgDim);
  const side = Math.max(
    minCropSide,
    Math.min(maxImgDim, Math.round(maxMaskDim * scaleFactor))
  );

  const cx = Math.round((clusterBox.x1 + clusterBox.x2) * 0.5);
  const cy = Math.round((clusterBox.y1 + clusterBox.y2) * 0.5);
  let x1 = cx - Math.floor(side / 2);
  let y1 = cy - Math.floor(side / 2);

  // Đẩy vào trong nếu nằm trọn trong ảnh; chỉ dùng reflect padding khi ảnh hẹp hơn cạnh vuông S
  if (side <= imgW) {
    x1 = Math.max(0, Math.min(x1, imgW - side));
  }
  if (side <= imgH) {
    y1 = Math.max(0, Math.min(y1, imgH - side));
  }

  const x2 = x1 + side;
  const y2 = y1 + side;
  return {
    x1,
    y1,
    x2,
    y2,
    side,
    validX1: Math.max(0, x1),
    validY1: Math.max(0, y1),
    validX2: Math.min(imgW, x2),
    validY2: Math.min(imgH, y2)
  };
}

function reflectCoord(v, maxLen) {
  if (maxLen <= 1) return 0;
  let n = v;
  while (n < 0 || n >= maxLen) {
    if (n < 0) n = -n;
    if (n >= maxLen) n = 2 * maxLen - 2 - n;
  }
  return n;
}

// ============================================================================
// 2. BỘ TỰ ĐỘNG QUÉT BÓNG ĐỔ & GIÃN BIÊN MASK (SHADOW-CATCHER)
// ============================================================================

export function dilateMaskBinary(maskUint8, width, height, radiusPx) {
  const r = Math.max(0, Math.round(radiusPx));
  if (r === 0) return new Uint8Array(maskUint8);

  const tmp = new Uint8Array(width * height);
  const out = new Uint8Array(width * height);

  // Tách 2 lượt ngang/dọc bằng khoảng cách chạy O(W*H) cực nhanh kể cả với ảnh 6K
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let dist = r + 1;
    for (let x = 0; x < width; x++) {
      dist = maskUint8[row + x] >= 128 ? 0 : dist + 1;
      if (dist <= r) tmp[row + x] = 255;
    }
    dist = r + 1;
    for (let x = width - 1; x >= 0; x--) {
      dist = maskUint8[row + x] >= 128 ? 0 : dist + 1;
      if (dist <= r) tmp[row + x] = 255;
    }
  }

  for (let x = 0; x < width; x++) {
    let dist = r + 1;
    for (let y = 0; y < height; y++) {
      dist = tmp[y * width + x] >= 128 ? 0 : dist + 1;
      if (dist <= r) out[y * width + x] = 255;
    }
    dist = r + 1;
    for (let y = height - 1; y >= 0; y--) {
      dist = tmp[y * width + x] >= 128 ? 0 : dist + 1;
      if (dist <= r) out[y * width + x] = 255;
    }
  }

  return out;
}

export function expandMaskWithCastShadow(rgbaUint8, maskUint8, width, height, options = {}) {
  const edgeDilate = options.edgeDilatePx ?? Math.max(3, Math.round(Math.min(width, height) * 0.005));
  const outMask = dilateMaskBinary(maskUint8, width, height, edgeDilate);

  if (options.autoShadow === false) {
    return outMask;
  }

  const clusters = splitMaskIntoClusters(maskUint8, width, height);
  if (clusters.length === 0) return outMask;

  // Chuyển sang lưới phân tích bóng tối đa 512px để quét cực nhanh (< 10ms)
  const scale = Math.min(1, 512 / Math.max(width, height));
  const sw = Math.max(16, Math.round(width * scale));
  const sh = Math.max(16, Math.round(height * scale));

  const lum = new Float32Array(sw * sh);
  const cbArr = new Float32Array(sw * sh);
  const crArr = new Float32Array(sw * sh);
  const sMask = new Uint8Array(sw * sh);

  for (let sy = 0; sy < sh; sy++) {
    const iy = Math.min(height - 1, Math.floor((sy * height) / sh));
    for (let sx = 0; sx < sw; sx++) {
      const ix = Math.min(width - 1, Math.floor((sx * width) / sw));
      const p = iy * width + ix;
      const o = p * 4;
      const r = rgbaUint8[o];
      const g = rgbaUint8[o + 1];
      const b = rgbaUint8[o + 2];
      const si = sy * sw + sx;
      lum[si] = 0.299 * r + 0.587 * g + 0.114 * b;
      cbArr[si] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      crArr[si] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (maskUint8[p] >= 128) sMask[si] = 1;
    }
  }

  const shadowGrid = new Uint8Array(sw * sh);
  const queue = new Int32Array(sw * sh);

  for (const c of clusters) {
    const cx1 = Math.max(0, Math.floor((c.x1 * sw) / width));
    const cy1 = Math.max(0, Math.floor((c.y1 * sh) / height));
    const cx2 = Math.min(sw, Math.ceil((c.x2 * sw) / width));
    const cy2 = Math.min(sh, Math.ceil((c.y2 * sh) / height));
    const ch = Math.max(1, cy2 - cy1);
    const cw = Math.max(1, cx2 - cx1);

    // Vùng tìm kiếm bóng đổ: bên dưới chân (0.34 * H) và nới nhẹ hai bên cạnh thân (0.28 * W)
    const sx1 = Math.max(0, cx1 - Math.round(cw * 0.28));
    const sx2 = Math.min(sw, cx2 + Math.round(cw * 0.28));
    const sy1 = Math.max(0, cy1 + Math.round(ch * 0.12));
    const sy2 = Math.min(sh, cy2 + Math.round(ch * 0.36));

    // Lấy mẫu màu sàn / tường sạch ở hai dải ngoài vùng bóng (để đo ánh sáng & sắc độ nền thật)
    const refLumSamples = [];
    const refCbSamples = [];
    const refCrSamples = [];
    const bandY1 = Math.max(0, cy2 - Math.round(ch * 0.18));
    const bandY2 = Math.min(sh, sy2 + 4);
    for (let y = bandY1; y < bandY2; y++) {
      for (let x = Math.max(0, sx1 - 12); x < Math.min(sw, sx2 + 12); x++) {
        // Chỉ lấy điểm nằm ngoài vùng hộp trung tâm
        if (x >= cx1 - 4 && x < cx2 + 4 && y <= cy2 + Math.round(ch * 0.18)) continue;
        const idx = y * sw + x;
        if (sMask[idx]) continue;
        refLumSamples.push(lum[idx]);
        refCbSamples.push(cbArr[idx]);
        refCrSamples.push(crArr[idx]);
      }
    }

    if (refLumSamples.length < 12) continue;

    refLumSamples.sort((a, b) => a - b);
    refCbSamples.sort((a, b) => a - b);
    refCrSamples.sort((a, b) => a - b);

    // Lấy phân vị 65% độ sáng làm nền sàn/tường sạch (tránh dính phần bóng râm vào mẫu chuẩn)
    const refY = refLumSamples[Math.floor(refLumSamples.length * 0.65)];
    const refCb = refCbSamples[Math.floor(refCbSamples.length * 0.5)];
    const refCr = refCrSamples[Math.floor(refCrSamples.length * 0.5)];
    if (refY < 42) continue; // Nền quá tối sẵn không cần bắt bóng

    // Gieo hạt từ rìa dưới & rìa cạnh của mask gốc, lan ra các pixel bóng đổ liên thông
    let head = 0;
    let tail = 0;
    const visited = new Uint8Array(sw * sh);

    for (let y = sy1; y < Math.min(sh, cy2 + 2); y++) {
      for (let x = cx1; x < cx2; x++) {
        const idx = y * sw + x;
        if (sMask[idx] && !visited[idx]) {
          visited[idx] = 1;
          queue[tail++] = idx;
        }
      }
    }

    while (head < tail) {
      const cur = queue[head++];
      const gx = cur % sw;
      const gy = (cur / sw) | 0;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < sy1 || ny >= sy2) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = gx + dx;
          if (nx < sx1 || nx >= sx2) continue;
          const nIdx = ny * sw + nx;
          if (visited[nIdx]) continue;
          visited[nIdx] = 1;

          if (sMask[nIdx]) {
            queue[tail++] = nIdx;
            continue;
          }

          // Điều kiện bóng đổ chuẩn: Tối hơn nền thật (0.28*refY .. 0.87*refY) nhưng cùng sắc độ bề mặt (Cb, Cr gần giống nền)
          const py = lum[nIdx];
          const pcb = cbArr[nIdx];
          const pcr = crArr[nIdx];
          const isShadow =
            py < refY * 0.87 &&
            py > refY * 0.24 &&
            Math.abs(pcb - refCb) < 11.5 &&
            Math.abs(pcr - refCr) < 11.5;

          if (isShadow) {
            shadowGrid[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }
  }

  // Ánh xạ vùng bóng đổ tìm được ngược về outMask độ phân giải gốc (có làm đầy 2px)
  const shadowFull = new Uint8Array(width * height);
  let foundShadow = false;
  for (let sy = 0; sy < sh; sy++) {
    const y1 = Math.floor((sy * height) / sh);
    const y2 = Math.max(y1 + 1, Math.floor(((sy + 1) * height) / sh));
    for (let sx = 0; sx < sw; sx++) {
      if (!shadowGrid[sy * sw + sx]) continue;
      foundShadow = true;
      const x1 = Math.floor((sx * width) / sw);
      const x2 = Math.max(x1 + 1, Math.floor(((sx + 1) * width) / sw));
      for (let y = y1; y < y2; y++) {
        const row = y * width;
        for (let x = x1; x < x2; x++) {
          shadowFull[row + x] = 255;
        }
      }
    }
  }

  if (foundShadow) {
    const dilatedShadow = dilateMaskBinary(shadowFull, width, height, Math.max(2, Math.round(edgeDilate * 0.7)));
    for (let i = 0; i < outMask.length; i++) {
      if (dilatedShadow[i]) outMask[i] = 255;
    }
  }

  return outMask;
}

// ============================================================================
// 3. TRÍCH XUẤT PATCH 512×512 & CHUẨN BỊ TENSOR CHO LAMA / MI-GAN / MOEBIUS
// ============================================================================

export function extractContextPatch512(rgbaUint8, maskUint8, imgW, imgH, cropBox, targetSize = 512) {
  const { x1, y1, side } = cropBox;
  const rgb512 = new Uint8Array(targetSize * targetSize * 3);
  const mask512 = new Float32Array(targetSize * targetSize);

  const scale = side / targetSize;
  for (let ty = 0; ty < targetSize; ty++) {
    const syf = y1 + (ty + 0.5) * scale - 0.5;
    const sy0 = Math.floor(syf);
    const sy1 = sy0 + 1;
    const wy1 = syf - sy0;
    const wy0 = 1 - wy1;
    const ry0 = reflectCoord(sy0, imgH);
    const ry1 = reflectCoord(sy1, imgH);

    for (let tx = 0; tx < targetSize; tx++) {
      const sxf = x1 + (tx + 0.5) * scale - 0.5;
      const sx0 = Math.floor(sxf);
      const sx1 = sx0 + 1;
      const wx1 = sxf - sx0;
      const wx0 = 1 - wx1;
      const rx0 = reflectCoord(sx0, imgW);
      const rx1 = reflectCoord(sx1, imgW);

      const p00 = (ry0 * imgW + rx0) * 4;
      const p10 = (ry0 * imgW + rx1) * 4;
      const p01 = (ry1 * imgW + rx0) * 4;
      const p11 = (ry1 * imgW + rx1) * 4;

      const w00 = wx0 * wy0;
      const w10 = wx1 * wy0;
      const w01 = wx0 * wy1;
      const w11 = wx1 * wy1;

      const dst = (ty * targetSize + tx) * 3;
      rgb512[dst]     = Math.round(rgbaUint8[p00] * w00 + rgbaUint8[p10] * w10 + rgbaUint8[p01] * w01 + rgbaUint8[p11] * w11);
      rgb512[dst + 1] = Math.round(rgbaUint8[p00 + 1] * w00 + rgbaUint8[p10 + 1] * w10 + rgbaUint8[p01 + 1] * w01 + rgbaUint8[p11 + 1] * w11);
      rgb512[dst + 2] = Math.round(rgbaUint8[p00 + 2] * w00 + rgbaUint8[p10 + 2] * w10 + rgbaUint8[p01 + 2] * w01 + rgbaUint8[p11 + 2] * w11);

      // Mask không nội suy làm loãng mà giữ ngưỡng nhị phân rõ nét theo điểm ảnh trong vùng lấy mẫu
      const m00 = maskUint8[ry0 * imgW + rx0] >= 128 ? 1 : 0;
      const m10 = maskUint8[ry0 * imgW + rx1] >= 128 ? 1 : 0;
      const m01 = maskUint8[ry1 * imgW + rx0] >= 128 ? 1 : 0;
      const m11 = maskUint8[ry1 * imgW + rx1] >= 128 ? 1 : 0;
      const mAvg = m00 * w00 + m10 * w10 + m01 * w01 + m11 * w11;
      mask512[ty * targetSize + tx] = mAvg >= 0.35 ? 1 : 0;
    }
  }

  return { rgb512, mask512, size: targetSize };
}

// Chuẩn hóa Tensor theo đúng chữ ký đã kiểm chứng thực tế của từng model
export function prepareLamaInput(rgb512, mask512, size = 512) {
  const plane = size * size;
  const tensor = new Float32Array(4 * plane);
  for (let p = 0; p < plane; p++) {
    const m = mask512[p] >= 0.5 ? 1.0 : 0.0;
    const keep = 1.0 - m;
    tensor[p]             = (rgb512[p * 3] / 255.0) * keep;
    tensor[plane + p]     = (rgb512[p * 3 + 1] / 255.0) * keep;
    tensor[2 * plane + p] = (rgb512[p * 3 + 2] / 255.0) * keep;
    tensor[3 * plane + p] = m;
  }
  return tensor;
}

export function parseLamaOutput(outputData, size = 512) {
  const plane = size * size;
  // g-ronimo/lama_512_int8.onnx trả [0..1]; tự bảo vệ nếu biến thể khác trả [0..255]
  let maxSample = 0;
  for (let i = 0; i < outputData.length; i += 97) {
    if (outputData[i] > maxSample) maxSample = outputData[i];
  }
  const scale = maxSample > 2.0 ? 1.0 : 255.0;

  const rgbFloat = new Float32Array(plane * 3);
  for (let p = 0; p < plane; p++) {
    rgbFloat[p * 3]     = Math.max(0, Math.min(255, outputData[p] * scale));
    rgbFloat[p * 3 + 1] = Math.max(0, Math.min(255, outputData[plane + p] * scale));
    rgbFloat[p * 3 + 2] = Math.max(0, Math.min(255, outputData[2 * plane + p] * scale));
  }
  return rgbFloat;
}

export function prepareMiganInput(rgb512, mask512, size = 512) {
  const plane = size * size;
  const image = new Uint8Array(3 * plane);
  const mask = new Uint8Array(plane);
  for (let p = 0; p < plane; p++) {
    image[p]             = rgb512[p * 3];
    image[plane + p]     = rgb512[p * 3 + 1];
    image[2 * plane + p] = rgb512[p * 3 + 2];
    // Quy ước MI-GAN v2: 255 = giữ nguyên nền, 0 = vùng cần vẽ lại
    mask[p] = mask512[p] >= 0.5 ? 0 : 255;
  }
  return { image, mask };
}

export function parseMiganOutput(outputData, size = 512) {
  const plane = size * size;
  const rgbFloat = new Float32Array(plane * 3);
  for (let p = 0; p < plane; p++) {
    rgbFloat[p * 3]     = outputData[p];
    rgbFloat[p * 3 + 1] = outputData[plane + p];
    rgbFloat[p * 3 + 2] = outputData[2 * plane + p];
  }
  return rgbFloat;
}

export function upsamplePatchBilinear(patchRgbFloat, srcSize, dstSide) {
  if (srcSize === dstSide) return new Float32Array(patchRgbFloat);
  const out = new Float32Array(dstSide * dstSide * 3);
  const scale = srcSize / dstSide;

  for (let dy = 0; dy < dstSide; dy++) {
    const syf = Math.max(0, Math.min(srcSize - 1.0001, (dy + 0.5) * scale - 0.5));
    const y0 = Math.floor(syf);
    const y1 = Math.min(srcSize - 1, y0 + 1);
    const fy = syf - y0;
    const fy0 = 1 - fy;

    for (let dx = 0; dx < dstSide; dx++) {
      const sxf = Math.max(0, Math.min(srcSize - 1.0001, (dx + 0.5) * scale - 0.5));
      const x0 = Math.floor(sxf);
      const x1 = Math.min(srcSize - 1, x0 + 1);
      const fx = sxf - x0;
      const fx0 = 1 - fx;

      const w00 = fx0 * fy0;
      const w10 = fx * fy0;
      const w01 = fx0 * fy;
      const w11 = fx * fy;

      const p00 = (y0 * srcSize + x0) * 3;
      const p10 = (y0 * srcSize + x1) * 3;
      const p01 = (y1 * srcSize + x0) * 3;
      const p11 = (y1 * srcSize + x1) * 3;
      const dst = (dy * dstSide + dx) * 3;

      out[dst]     = patchRgbFloat[p00] * w00 + patchRgbFloat[p10] * w10 + patchRgbFloat[p01] * w01 + patchRgbFloat[p11] * w11;
      out[dst + 1] = patchRgbFloat[p00 + 1] * w00 + patchRgbFloat[p10 + 1] * w10 + patchRgbFloat[p01 + 1] * w01 + patchRgbFloat[p11 + 1] * w11;
      out[dst + 2] = patchRgbFloat[p00 + 2] * w00 + patchRgbFloat[p10 + 2] * w10 + patchRgbFloat[p01 + 2] * w01 + patchRgbFloat[p11 + 2] * w11;
    }
  }
  return out;
}

// ============================================================================
// 4. HẬU XỬ LÝ: POISSON MEMBRANE BLENDING + UNSHARP MASK + KHỚP NHIỄU HẠT THẬT
// ============================================================================

function boxBlurAlphaSeparable(alpha, w, h, radius) {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  // Prefix-sum ngang
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) {
      sum += alpha[row + Math.max(0, Math.min(w - 1, x))];
    }
    const win = 2 * r + 1;
    tmp[row] = sum / win;
    for (let x = 1; x < w; x++) {
      const addX = Math.min(w - 1, x + r);
      const subX = Math.max(0, x - r - 1);
      sum += alpha[row + addX] - alpha[row + subX];
      tmp[row + x] = sum / win;
    }
  }

  // Prefix-sum dọc
  const winY = 2 * r + 1;
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) {
      sum += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
    }
    out[x] = sum / winY;
    for (let y = 1; y < h; y++) {
      const addY = Math.min(h - 1, y + r);
      const subY = Math.max(0, y - r - 1);
      sum += tmp[addY * w + x] - tmp[subY * w + x];
      out[y * w + x] = sum / winY;
    }
  }
  return out;
}

// Xấp xỉ Gaussian Feathering bằng 2 lượt Box Blur mượt mà (O(W*H))
function gaussianFeatherMask(maskBin, w, h, radius) {
  const r1 = Math.max(1, Math.round(radius * 0.58));
  let f = boxBlurAlphaSeparable(maskBin, w, h, r1);
  f = boxBlurAlphaSeparable(f, w, h, r1);
  return f;
}

// Nội suy màng đa tỷ lệ (5-level Pull-Push Pyramid — xấp xỉ nghiệm phương trình Laplace ∇²Δ = 0 của Poisson Blending)
function solvePoissonMembraneDelta(deltaR, deltaG, deltaB, knownWeight, w, h) {
  const levels = [];
  let cw = w, ch = h;
  let curR = deltaR, curG = deltaG, curB = deltaB, curW = knownWeight;
  levels.push({ w: cw, h: ch, r: curR, g: curG, b: curB, weight: curW });

  // Pull phase (hạ 2x tới tối đa 6 tầng)
  for (let lv = 0; lv < 5 && cw > 8 && ch > 8; lv++) {
    const nw = Math.max(2, Math.ceil(cw / 2));
    const nh = Math.max(2, Math.ceil(ch / 2));
    const nr = new Float32Array(nw * nh);
    const ng = new Float32Array(nw * nh);
    const nb = new Float32Array(nw * nh);
    const nwArr = new Float32Array(nw * nh);

    for (let y = 0; y < nh; y++) {
      const sy = y * 2;
      for (let x = 0; x < nw; x++) {
        const sx = x * 2;
        let sr = 0, sg = 0, sb = 0, sw = 0;
        for (let dy = 0; dy < 2; dy++) {
          const yy = Math.min(ch - 1, sy + dy);
          for (let dx = 0; dx < 2; dx++) {
            const xx = Math.min(cw - 1, sx + dx);
            const idx = yy * cw + xx;
            const wt = curW[idx];
            if (wt > 0) {
              sr += curR[idx] * wt;
              sg += curG[idx] * wt;
              sb += curB[idx] * wt;
              sw += wt;
            }
          }
        }
        const dst = y * nw + x;
        if (sw > 0) {
          nr[dst] = sr / sw;
          ng[dst] = sg / sw;
          nb[dst] = sb / sw;
          nwArr[dst] = sw * 0.25;
        }
      }
    }
    cw = nw; ch = nh;
    curR = nr; curG = ng; curB = nb; curW = nwArr;
    levels.push({ w: cw, h: ch, r: curR, g: curG, b: curB, weight: curW });
  }

  // Push phase (khuếch tán từ tầng thô về tầng mịn)
  for (let lv = levels.length - 2; lv >= 0; lv--) {
    const fine = levels[lv];
    const coarse = levels[lv + 1];
    for (let y = 0; y < fine.h; y++) {
      const cy = Math.min(coarse.h - 1, y >> 1);
      const cyNext = Math.min(coarse.h - 1, cy + 1);
      const fy = (y & 1) ? 0.25 : 0.0;
      for (let x = 0; x < fine.w; x++) {
        const idx = y * fine.w + x;
        if (fine.weight[idx] > 0.85) continue; // Giữ chặt giá trị biết rõ ở dải vành khuyên gốc

        const cx = Math.min(coarse.w - 1, x >> 1);
        const cxNext = Math.min(coarse.w - 1, cx + 1);
        const fx = (x & 1) ? 0.25 : 0.0;

        const c00 = cy * coarse.w + cx;
        const c10 = cy * coarse.w + cxNext;
        const c01 = cyNext * coarse.w + cx;
        const c11 = cyNext * coarse.w + cxNext;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const interpR = coarse.r[c00] * w00 + coarse.r[c10] * w10 + coarse.r[c01] * w01 + coarse.r[c11] * w11;
        const interpG = coarse.g[c00] * w00 + coarse.g[c10] * w10 + coarse.g[c01] * w01 + coarse.g[c11] * w11;
        const interpB = coarse.b[c00] * w00 + coarse.b[c10] * w10 + coarse.b[c01] * w01 + coarse.b[c11] * w11;

        const known = fine.weight[idx];
        fine.r[idx] = fine.r[idx] * known + interpR * (1 - known);
        fine.g[idx] = fine.g[idx] * known + interpG * (1 - known);
        fine.b[idx] = fine.b[idx] * known + interpB * (1 - known);
        fine.weight[idx] = 1.0;
      }
    }
  }

  return levels[0];
}

// Đo độ nhiễu hạt cảm biến (Sensor Grain MAD) trên vùng phẳng vành khuyên 30px quanh mask
function estimateLocalNoiseSigma(rgba, w, h, x1, y1, side, maskBin, bw, bh) {
  const residuals = [];
  const step = Math.max(1, Math.floor(side / 160));
  for (let ly = 2; ly < bh - 2; ly += step) {
    const gy = y1 + ly;
    if (gy < 2 || gy >= h - 2) continue;
    for (let lx = 2; lx < bw - 2; lx += step) {
      const gx = x1 + lx;
      if (gx < 2 || gx >= w - 2) continue;
      // Chỉ đo ngoài vùng mask
      if (maskBin[ly * bw + lx] > 0.05) continue;

      const cIdx = (gy * w + gx) * 4;
      const lC = 0.299 * rgba[cIdx] + 0.587 * rgba[cIdx + 1] + 0.114 * rgba[cIdx + 2];

      let sumN = 0;
      let maxDiff = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nIdx = ((gy + dy) * w + (gx + dx)) * 4;
          const lN = 0.299 * rgba[nIdx] + 0.587 * rgba[nIdx + 1] + 0.114 * rgba[nIdx + 2];
          sumN += lN;
          const d = Math.abs(lN - lC);
          if (d > maxDiff) maxDiff = d;
        }
      }
      // Bỏ qua cạnh sắc nét để chỉ đo nhiễu hạt tự nhiên trên bề mặt tường/sàn/vải
      if (maxDiff > 22) continue;
      residuals.push(Math.abs(lC - sumN / 8.0));
    }
  }

  if (residuals.length < 15) return 2.2;
  residuals.sort((a, b) => a - b);
  const mad = residuals[Math.floor(residuals.length * 0.5)];
  // 1.4826 * MAD hiệu chỉnh theo sai số trung bình 8 láng giềng
  return Math.max(0.8, Math.min(14.0, mad * 1.4826 * 0.94));
}

export function harmonizeAndStitchPatch({
  baseRgba,
  baseW,
  baseH,
  patchRgbFloat,
  maskFullUint8,
  writeMaskUint8 = null,
  writeBounds = null,
  cropBox,
  featherPx = null,
  unsharpAmount = 0.26,
  addGrain = true
}) {
  const { x1, y1, side, validX1, validY1, validX2, validY2 } = cropBox;
  const bw = validX2 - validX1;
  const bh = validY2 - validY1;
  if (bw <= 0 || bh <= 0) return;

  const ox = validX1 - x1;
  const oy = validY1 - y1;

  // 1. Thu mask vùng hợp lệ [0..1]
  const maskBin = new Float32Array(bw * bh);
  for (let ly = 0; ly < bh; ly++) {
    const gy = validY1 + ly;
    for (let lx = 0; lx < bw; lx++) {
      const gx = validX1 + lx;
      maskBin[ly * bw + lx] = maskFullUint8[gy * baseW + gx] >= 128 ? 1.0 : 0.0;
    }
  }

  // 2. Tạo vành khuyên đo ánh sáng 15px ngay sát ngoài mask để khớp mean/std + Poisson membrane
  const ringScale = Math.min(1, 256 / Math.max(bw, bh));
  const rw = Math.max(16, Math.round(bw * ringScale));
  const rh = Math.max(16, Math.round(bh * ringScale));
  const deltaR = new Float32Array(rw * rh);
  const deltaG = new Float32Array(rw * rh);
  const deltaB = new Float32Array(rw * rh);
  const knownW = new Float32Array(rw * rh);

  // Vành khuyên dải ~15px bên ngoài mask
  const rimPx = Math.max(8, Math.min(20, Math.round(15 * (bw / side))));
  const maskSmall = new Float32Array(rw * rh);
  for (let ry = 0; ry < rh; ry++) {
    const ly = Math.min(bh - 1, Math.floor((ry * bh) / rh));
    for (let rx = 0; rx < rw; rx++) {
      const lx = Math.min(bw - 1, Math.floor((rx * bw) / rw));
      maskSmall[ry * rw + rx] = maskBin[ly * bw + lx];
    }
  }
  const outerRimRadius = Math.max(2, Math.round(rimPx * ringScale));
  const maskSmallUint = new Uint8Array(rw * rh);
  for (let i = 0; i < maskSmall.length; i++) maskSmallUint[i] = maskSmall[i] >= 0.5 ? 255 : 0;
  const dilatedSmall = dilateMaskBinary(maskSmallUint, rw, rh, outerRimRadius);

  // Đo độ lệch màu dọc vành khuyên 15px sát rìa mask
  let ringSumOrigR = 0, ringSumOrigG = 0, ringSumOrigB = 0;
  let ringSumPredR = 0, ringSumPredG = 0, ringSumPredB = 0;
  let ringCount = 0;

  for (let ry = 0; ry < rh; ry++) {
    const ly = Math.min(bh - 1, Math.floor((ry * bh) / rh));
    const gy = validY1 + ly;
    const py = oy + ly;
    for (let rx = 0; rx < rw; rx++) {
      const idx = ry * rw + rx;
      if (dilatedSmall[idx] >= 128 && maskSmallUint[idx] < 128) {
        const lx = Math.min(bw - 1, Math.floor((rx * bw) / rw));
        const gx = validX1 + lx;
        const px = ox + lx;

        const baseIdx = (gy * baseW + gx) * 4;
        const patchIdx = (py * side + px) * 3;
        const dr = baseRgba[baseIdx]     - patchRgbFloat[patchIdx];
        const dg = baseRgba[baseIdx + 1] - patchRgbFloat[patchIdx + 1];
        const db = baseRgba[baseIdx + 2] - patchRgbFloat[patchIdx + 2];

        deltaR[idx] = Math.max(-45, Math.min(45, dr));
        deltaG[idx] = Math.max(-45, Math.min(45, dg));
        deltaB[idx] = Math.max(-45, Math.min(45, db));
        knownW[idx] = 1.0;

        ringSumOrigR += baseRgba[baseIdx];
        ringSumOrigG += baseRgba[baseIdx + 1];
        ringSumOrigB += baseRgba[baseIdx + 2];
        ringSumPredR += patchRgbFloat[patchIdx];
        ringSumPredG += patchRgbFloat[patchIdx + 1];
        ringSumPredB += patchRgbFloat[patchIdx + 2];
        ringCount++;
      }
    }
  }

  let membrane = null;
  if (ringCount >= 4) {
    membrane = solvePoissonMembraneDelta(deltaR, deltaG, deltaB, knownW, rw, rh);
  }

  // Khớp mean độ sáng nhẹ toàn vùng nếu sai lệch trung bình lớn
  const globalBiasR = ringCount > 0 ? Math.max(-18, Math.min(18, (ringSumOrigR - ringSumPredR) / ringCount)) : 0;
  const globalBiasG = ringCount > 0 ? Math.max(-18, Math.min(18, (ringSumOrigG - ringSumPredG) / ringCount)) : 0;
  const globalBiasB = ringCount > 0 ? Math.max(-18, Math.min(18, (ringSumOrigB - ringSumPredB) / ringCount)) : 0;

  // 3. Áp chỉnh màu Poisson Membrane + Unsharp Mask nhẹ riêng lên vùng patch hợp lệ
  const harmR = new Float32Array(bw * bh);
  const harmG = new Float32Array(bw * bh);
  const harmB = new Float32Array(bw * bh);

  for (let ly = 0; ly < bh; ly++) {
    const py = oy + ly;
    const ryf = Math.min(rh - 1.0001, (ly / bh) * rh);
    const ry0 = Math.floor(ryf);
    const ry1 = Math.min(rh - 1, ry0 + 1);
    const wy = ryf - ry0;

    for (let lx = 0; lx < bw; lx++) {
      const px = ox + lx;
      const patchIdx = (py * side + px) * 3;
      let r = patchRgbFloat[patchIdx];
      let g = patchRgbFloat[patchIdx + 1];
      let b = patchRgbFloat[patchIdx + 2];

      if (membrane) {
        const rxf = Math.min(rw - 1.0001, (lx / bw) * rw);
        const rx0 = Math.floor(rxf);
        const rx1 = Math.min(rw - 1, rx0 + 1);
        const wx = rxf - rx0;
        const m00 = ry0 * rw + rx0, m10 = ry0 * rw + rx1;
        const m01 = ry1 * rw + rx0, m11 = ry1 * rw + rx1;
        const w00 = (1 - wx) * (1 - wy), w10 = wx * (1 - wy);
        const w01 = (1 - wx) * wy,       w11 = wx * wy;

        const corrR = membrane.r[m00] * w00 + membrane.r[m10] * w10 + membrane.r[m01] * w01 + membrane.r[m11] * w11;
        const corrG = membrane.g[m00] * w00 + membrane.g[m10] * w10 + membrane.g[m01] * w01 + membrane.g[m11] * w11;
        const corrB = membrane.b[m00] * w00 + membrane.b[m10] * w10 + membrane.b[m01] * w01 + membrane.b[m11] * w11;

        r += corrR * 0.72 + globalBiasR * 0.28;
        g += corrG * 0.72 + globalBiasG * 0.28;
        b += corrB * 0.72 + globalBiasB * 0.28;
      }

      const dst = ly * bw + lx;
      harmR[dst] = Math.max(0, Math.min(255, r));
      harmG[dst] = Math.max(0, Math.min(255, g));
      harmB[dst] = Math.max(0, Math.min(255, b));
    }
  }

  // 4. Đo nhiễu hạt thật trên ảnh gốc + chuẩn bị mặt nạ mờ viền Gaussian
  const sigmaNoise = addGrain ? estimateLocalNoiseSigma(baseRgba, baseW, baseH, validX1, validY1, side, maskBin, bw, bh) : 0;
  const fRadius = featherPx ?? Math.max(4, Math.min(18, Math.round(side * 0.018)));
  const alphaMask = writeMaskUint8 ? null : gaussianFeatherMask(maskBin, bw, bh, fRadius);

  // PRNG nhanh cố định theo tọa độ để nhiễu hạt tự nhiên
  let seed = ((validX1 * 73856093) ^ (validY1 * 19349663) ^ 0x9e3779b9) >>> 0;

  // 5. Ghép cụm đang xử lý. Các khung ngữ cảnh có thể chồng nhau.
  const startX = writeBounds ? Math.max(0, writeBounds.x1 - validX1) : 0;
  const startY = writeBounds ? Math.max(0, writeBounds.y1 - validY1) : 0;
  const endX = writeBounds ? Math.min(bw, writeBounds.x2 - validX1) : bw;
  const endY = writeBounds ? Math.min(bh, writeBounds.y2 - validY1) : bh;
  for (let ly = startY; ly < endY; ly++) {
    const gy = validY1 + ly;
    const lyUp = Math.max(0, ly - 1);
    const lyDn = Math.min(bh - 1, ly + 1);

    for (let lx = startX; lx < endX; lx++) {
      const idx = ly * bw + lx;
      const pixel = gy * baseW + validX1 + lx;
      const a = alphaMask ? alphaMask[idx] : Number(writeMaskUint8[pixel] >= 128);
      if (a <= 0.002) continue;

      let r = harmR[idx];
      let g = harmG[idx];
      let b = harmB[idx];

      // Unsharp Mask nhẹ (chỉ tăng độ đanh nét khi phóng từ 512 lên độ phân giải cao)
      if (unsharpAmount > 0.01 && side > 512) {
        const lxLt = Math.max(0, lx - 1);
        const lxRt = Math.min(bw - 1, lx + 1);
        const avgR = (harmR[lyUp * bw + lx] + harmR[lyDn * bw + lx] + harmR[ly * bw + lxLt] + harmR[ly * bw + lxRt]) * 0.25;
        const avgG = (harmG[lyUp * bw + lx] + harmG[lyDn * bw + lx] + harmG[ly * bw + lxLt] + harmG[ly * bw + lxRt]) * 0.25;
        const avgB = (harmB[lyUp * bw + lx] + harmB[lyDn * bw + lx] + harmB[ly * bw + lxLt] + harmB[ly * bw + lxRt]) * 0.25;
        r += (r - avgR) * unsharpAmount;
        g += (g - avgG) * unsharpAmount;
        b += (b - avgB) * unsharpAmount;
      }

      // Khớp nhiễu hạt cảm biến thật (luma-dominant grain)
      if (addGrain && sigmaNoise > 0.2) {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const u1 = ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5;
        const u2 = (((t * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;
        const lumaNoise = (u1 + u2) * 1.45 * sigmaNoise;
        const chNoiseR = u1 * 0.35 * sigmaNoise;
        const chNoiseB = u2 * 0.35 * sigmaNoise;
        r += lumaNoise + chNoiseR;
        g += lumaNoise;
        b += lumaNoise + chNoiseB;
      }

      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));

      const baseIdx = pixel * 4;
      baseRgba[baseIdx]     = Math.round(baseRgba[baseIdx]     * (1 - a) + r * a);
      baseRgba[baseIdx + 1] = Math.round(baseRgba[baseIdx + 1] * (1 - a) + g * a);
      baseRgba[baseIdx + 2] = Math.round(baseRgba[baseIdx + 2] * (1 - a) + b * a);
    }
  }
}

// ============================================================================
// 5. TRÌNH NẠP ONNX RUNTIME WEB & CHẠY SUY LUẬN LOCAL (LAMA / MI-GAN / MOEBIUS)
// ============================================================================

let ortWasmPromise = null;
let ortWebgpuPromise = null;
const sessionCache = new Map();

async function getOrtRuntime(needWebgpu = false) {
  const threads = (typeof self !== 'undefined' && self.crossOriginIsolated)
    ? Math.min(navigator.hardwareConcurrency || 4, 4)
    : 1;
  if (!needWebgpu) {
    if (!ortWasmPromise) {
      ortWasmPromise = (async () => {
        // Dùng ort.wasm.bundle.min.mjs + wasm 14MB nội bộ (< 25MB chuẩn Cloudflare Pages)
        const ort = await import('./vendor/ort/ort.wasm.bundle.min.mjs');
        ort.env.wasm.wasmPaths = new URL('./vendor/ort/', import.meta.url).href;
        ort.env.wasm.numThreads = threads;
        return ort;
      })();
    }
    return ortWasmPromise;
  }
  if (!ortWebgpuPromise) {
    ortWebgpuPromise = (async () => {
      // shortcut: jsep.wasm (28MB) vượt giới hạn 25MiB của Cloudflare Pages nên ưu tiên /local-ort/ hoặc jsDelivr khi chạy Moebius WebGPU
      const ort = await import('./vendor/ort/ort.all.bundle.min.mjs');
      let hasLocal = false;
      try {
        const head = await fetch(new URL('./local-ort/ort-wasm-simd-threaded.jsep.wasm', import.meta.url).href, { method: 'HEAD' });
        hasLocal = head.ok;
      } catch {}
      ort.env.wasm.wasmPaths = hasLocal
        ? new URL('./local-ort/', import.meta.url).href
        : 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
      ort.env.wasm.numThreads = threads;
      return ort;
    })();
  }
  return ortWebgpuPromise;
}

async function getOrCreateSession(modelKey, onProgress, preferredEps = ['wasm']) {
  const cacheKey = `${modelKey}:${preferredEps.join(',')}`;
  if (sessionCache.has(cacheKey)) return sessionCache.get(cacheKey);

  const ort = await getOrtRuntime(preferredEps.includes('webgpu'));
  const spec = MODEL_SPECS[modelKey];
  if (!spec) throw new Error(`Không rõ model: ${modelKey}`);

  const bytes = await loadModelBytes(spec, onProgress);
  onProgress?.(`Đang nạp ${spec.label} vào bộ nhớ...`, 95, 100);

  let session = null;
  for (const ep of preferredEps) {
    try {
      session = await ort.InferenceSession.create(bytes, {
        executionProviders: [ep],
        graphOptimizationLevel: 'all'
      });
      break;
    } catch (err) {
      console.warn(`Khởi tạo ${modelKey} trên ${ep} thất bại, thử fallback:`, err);
    }
  }
  if (!session) {
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  }

  sessionCache.set(cacheKey, { ort, session });
  return { ort, session };
}

async function runLamaPatch512(rgb512, mask512, onProgress) {
  const { ort, session } = await getOrCreateSession('lama', onProgress, ['wasm']);
  const inpTensor = prepareLamaInput(rgb512, mask512, 512);
  const res = await session.run({
    input: new ort.Tensor('float32', inpTensor, [1, 4, 512, 512])
  });
  return parseLamaOutput(res.output.data, 512);
}

async function runMiganPatch512(rgb512, mask512, onProgress) {
  const { ort, session } = await getOrCreateSession('migan', onProgress, ['wasm']);
  const { image, mask } = prepareMiganInput(rgb512, mask512, 512);
  const res = await session.run({
    image: new ort.Tensor('uint8', image, [1, 3, 512, 512]),
    mask: new ort.Tensor('uint8', mask, [1, 1, 512, 512])
  });
  return parseMiganOutput(res.result.data, 512);
}

// --- Pipeline Moebius 0.22B (ECCV 2026) trên WebGPU (tùy chọn nâng cao trên máy mạnh) ---
const MOEBIUS_SCALE = 0.13025;
const MOEBIUS_NOISE_OFF = 0.0357;

function makeMoebiusDDIM(steps = 20) {
  const N = 1000;
  const betas = new Float64Array(N);
  const a = Math.sqrt(0.00085);
  const b = Math.sqrt(0.012);
  for (let i = 0; i < N; i++) {
    const s = a + (b - a) * (i / (N - 1));
    betas[i] = s * s;
  }
  const alphasCumprod = new Float64Array(N);
  let acc = 1.0;
  for (let i = 0; i < N; i++) {
    acc *= 1.0 - betas[i];
    alphasCumprod[i] = acc;
  }
  const stepRatio = Math.floor(N / steps);
  const ts = [];
  for (let i = 0; i < steps; i++) ts.push(Math.round(i * stepRatio));
  ts.reverse();
  const initStep = Math.min(Math.floor(steps * 0.99), steps);
  return { alphasCumprod, timesteps: ts.slice(Math.max(steps - initStep, 0)) };
}

function seededRandn(n, seed) {
  let s = seed >>> 0;
  const rng = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    out[i] = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }
  return out;
}

async function runMoebiusPatch512(rgb512, mask512, onProgress) {
  const eps = (typeof navigator !== 'undefined' && 'gpu' in navigator) ? ['webgpu', 'wasm'] : ['wasm'];
  const { ort, session: enc } = await getOrCreateSession('moebius_enc', onProgress, eps);
  const { session: dec } = await getOrCreateSession('moebius_dec', onProgress, eps);
  const { session: unet } = await getOrCreateSession('moebius_unet', onProgress, eps);

  const IMG = 512;
  const LAT = 64;
  const plane = IMG * IMG;
  const latPlane = LAT * LAT;

  const maskedCHW = new Float32Array(3 * plane);
  for (let p = 0; p < plane; p++) {
    const keep = mask512[p] >= 0.5 ? 0 : 1;
    maskedCHW[p]             = ((rgb512[p * 3] / 255) * 2 - 1) * keep;
    maskedCHW[plane + p]     = ((rgb512[p * 3 + 1] / 255) * 2 - 1) * keep;
    maskedCHW[2 * plane + p] = ((rgb512[p * 3 + 2] / 255) * 2 - 1) * keep;
  }

  const mask64 = new Float32Array(latPlane);
  for (let y = 0; y < LAT; y++) {
    for (let x = 0; x < LAT; x++) {
      mask64[y * LAT + x] = mask512[y * 8 * IMG + x * 8] >= 0.5 ? 1 : 0;
    }
  }

  onProgress?.('Moebius: Mã hóa ngữ cảnh...', 10, 100);
  const encRes = await enc.run({ image: new ort.Tensor('float32', maskedCHW, [1, 3, IMG, IMG]) });
  const moments = encRes.moments.data;
  const maskedLat = new Float32Array(4 * latPlane);
  for (let i = 0; i < maskedLat.length; i++) maskedLat[i] = moments[i] * MOEBIUS_SCALE;

  const seed = 42;
  let latents = seededRandn(4 * latPlane, seed);
  const off = seededRandn(4, seed ^ 0x9e3779b9);
  for (let c = 0; c < 4; c++) {
    for (let p = 0; p < latPlane; p++) latents[c * latPlane + p] += MOEBIUS_NOISE_OFF * off[c];
  }

  const ddim = makeMoebiusDDIM();
  const ids = new BigInt64Array(20);
  for (let i = 0; i < 10; i++) {
    ids[i] = BigInt(10 + i); // uncond
    ids[10 + i] = BigInt(i); // cond
  }
  const inputIdsTensor = new ort.Tensor('int64', ids, [2, 10]);
  const guidance = 2;

  for (let stepIdx = 0; stepIdx < ddim.timesteps.length; stepIdx++) {
    const t = ddim.timesteps[stepIdx];
    const prevT = stepIdx + 1 < ddim.timesteps.length ? ddim.timesteps[stepIdx + 1] : -1;
    onProgress?.(`Moebius đang tái tạo cấu trúc (${stepIdx + 1}/${ddim.timesteps.length})...`, 20 + Math.round((stepIdx / ddim.timesteps.length) * 70), 100);

    const nine2 = new Float32Array(2 * 9 * latPlane);
    nine2.set(latents.subarray(0, 4 * latPlane), 0);
    nine2.set(mask64, 4 * latPlane);
    nine2.set(maskedLat.subarray(0, 4 * latPlane), 5 * latPlane);
    nine2.set(nine2.subarray(0, 9 * latPlane), 9 * latPlane);

    const uOut = await unet.run({
      latent: new ort.Tensor('float32', nine2, [2, 9, LAT, LAT]),
      timesteps: new ort.Tensor('int64', new BigInt64Array([BigInt(t), BigInt(t)]), [2]),
      input_ids: inputIdsTensor
    });
    const noise = uOut.noise.data;
    const n4 = 4 * latPlane;
    const acT = ddim.alphasCumprod[t];
    const acPrev = prevT >= 0 ? ddim.alphasCumprod[prevT] : 1.0;
    const sqrtAcT = Math.sqrt(acT), sqrtBetaT = Math.sqrt(1 - acT);
    const sqrtAcPrev = Math.sqrt(acPrev), sqrtOneMinusAcPrev = Math.sqrt(1 - acPrev);

    const nextLat = new Float32Array(n4);
    for (let i = 0; i < n4; i++) {
      const epsVal = noise[i] + guidance * (noise[n4 + i] - noise[i]);
      const predX0 = (latents[i] - sqrtBetaT * epsVal) / sqrtAcT;
      nextLat[i] = sqrtAcPrev * predX0 + sqrtOneMinusAcPrev * epsVal;
    }
    latents = nextLat;
    await new Promise((r) => setTimeout(r, 0));
  }

  onProgress?.('Moebius: Giải mã chi tiết sắc nét...', 94, 100);
  const decScaled = new Float32Array(latents.length);
  for (let i = 0; i < latents.length; i++) decScaled[i] = latents[i] / MOEBIUS_SCALE;
  const decOut = await dec.run({ latent: new ort.Tensor('float32', decScaled, [1, 4, LAT, LAT]) });
  const chw = decOut.image.data;

  const rgbFloat = new Float32Array(plane * 3);
  for (let p = 0; p < plane; p++) {
    rgbFloat[p * 3]     = Math.max(0, Math.min(255, ((chw[p] + 1) * 0.5) * 255));
    rgbFloat[p * 3 + 1] = Math.max(0, Math.min(255, ((chw[plane + p] + 1) * 0.5) * 255));
    rgbFloat[p * 3 + 2] = Math.max(0, Math.min(255, ((chw[2 * plane + p] + 1) * 0.5) * 255));
  }
  return rgbFloat;
}

// ============================================================================
// 6. QUY TRÌNH TỔNG HỢP: CHẠY 1 LƯỢT NHANH HOẶC 2 LƯỢT KỸ TRÊN ẢNH ĐỘ NÉT GỐC
// ============================================================================

async function refinePatchSeam(rgb, mask, generated, runner, onProgress) {
  const size = 512;
  const outside = Uint8Array.from(mask, (value) => value >= 0.5 ? 0 : 255);
  const edge = dilateMaskBinary(outside, size, size, 10);
  const seam = Float32Array.from(mask, (value, index) => value >= 0.5 && edge[index] ? 1 : 0);
  if (!seam.some(Boolean)) return generated;

  const input = new Uint8ClampedArray(rgb);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 0.5) continue;
    for (let c = 0; c < 3; c++) input[i * 3 + c] = generated[i * 3 + c];
  }
  const refined = await runner('migan', input, seam, onProgress);
  if (refined?.length !== rgb.length || !refined.every(Number.isFinite)) {
    throw new Error('Kết quả chỉnh mép MI-GAN không hợp lệ.');
  }
  for (let i = 0; i < seam.length; i++) {
    if (!seam[i]) continue;
    for (let c = 0; c < 3; c++) {
      const p = i * 3 + c;
      generated[p] = generated[p] * 0.45 + refined[p] * 0.55;
    }
  }
  return generated;
}

function measurePatchFill(rgb, mask, generated) {
  if (generated?.length !== rgb.length || !generated.every(Number.isFinite)) return null;
  const size = 512;
  let boundaryError = 0, boundarySamples = 0;
  let contextError = 0, contextSamples = 0;
  let clippedFill = 0, clippedContext = 0, fillSamples = 0;
  const clippedColor = (data, p) => {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    return Math.min(r, g, b) < 8 && Math.max(r, g, b) > 247;
  };
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) {
      if (p % 11) continue;
      contextSamples++;
      clippedContext += Number(clippedColor(rgb, p * 3));
      for (let c = 0; c < 3; c++) contextError += Math.abs(rgb[p * 3 + c] - generated[p * 3 + c]);
      continue;
    }
    fillSamples++;
    clippedFill += Number(clippedColor(generated, p * 3));
    const x = p % size;
    const neighbor = x > 0 && !mask[p - 1] ? p - 1
      : x + 1 < size && !mask[p + 1] ? p + 1
      : p >= size && !mask[p - size] ? p - size
      : p + size < mask.length && !mask[p + size] ? p + size : -1;
    if (neighbor < 0) continue;
    boundarySamples++;
    for (let c = 0; c < 3; c++) boundaryError += Math.abs(generated[p * 3 + c] - rgb[neighbor * 3 + c]);
  }
  return {
    seam: boundaryError / Math.max(1, boundarySamples * 3),
    context: contextError / Math.max(1, contextSamples * 3),
    excessClipping: clippedFill / Math.max(1, fillSamples) - clippedContext / Math.max(1, contextSamples)
  };
}

async function fillPatch(rgb, mask, mode, deepBackend, runner, onProgress, onFallback) {
  if (mode === 'deep' && deepBackend === 'moebius') {
    try {
      const generated = await runner('moebius', rgb, mask, onProgress);
      const score = measurePatchFill(rgb, mask, generated);
      if (score && score.context <= 42 && score.excessClipping <= 0.18 && score.seam <= 58) return generated;
      console.warn('Moebius: vùng lấp không đạt kiểm tra màu và độ liền mép.', score);
    } catch (error) {
      console.warn('Moebius không xử lý được vùng chọn:', error);
    }
    onFallback?.();
    onProgress?.('Đang thử lại bằng LaMa và MI-GAN...', 10, 100);
  }
  const lama = await runner('lama', rgb, mask, onProgress);
  if (lama?.length !== rgb.length || !lama.every(Number.isFinite)) {
    throw new Error('Kết quả lấp vùng của LaMa không hợp lệ.');
  }
  if (mode !== 'deep') return lama;

  const coverage = mask.reduce((count, value) => count + value, 0) / mask.length;
  try {
    if (coverage < 0.075) {
      return await refinePatchSeam(rgb, mask, lama, runner, onProgress);
    }
    // Với vùng lớn, thử hai cách tái tạo nền độc lập và ưu tiên kết quả liền mép hơn.
    onProgress?.('Đang so khớp hai phương án lấp nền...', 50, 100);
    const alternative = await runner('migan', rgb, mask, onProgress);
    const main = measurePatchFill(rgb, mask, lama);
    const other = measurePatchFill(rgb, mask, alternative);
    if (other && (!main || other.seam + 35 * Math.max(0, other.excessClipping) + 2 <
        main.seam + 35 * Math.max(0, main.excessClipping))) {
      return alternative;
    }
  } catch (error) {
    console.warn('MI-GAN không xử lý được vùng chọn:', error);
  }
  return lama;
}

export async function inpaintRgbaBuffer({
  rgbaUint8,
  maskUint8,
  width,
  height,
  mode = 'fast',            // 'fast' | 'deep'
  deepBackend = 'hybrid-2pass', // 'hybrid-2pass' | 'moebius'
  autoShadow = true,
  runModelPatch = null,     // Cho phép chích runner trong kiểm thử
  onProgress = null,
  onFallback = null
}) {
  const outRgba = new Uint8ClampedArray(rgbaUint8);
  const selected = autoShadow
    ? expandMaskWithCastShadow(rgbaUint8, maskUint8, width, height, { autoShadow: true, edgeDilatePx: 0 })
    : maskUint8;
  let selectedCount = 0;
  for (const value of selected) if (value >= 128) selectedCount++;
  if (!selectedCount) return outRgba;
  if (selectedCount >= width * height * 0.95) {
    throw new Error('Vùng tô gần kín ảnh. Hãy chừa lại phần nền để app có dữ liệu lấp vùng xóa.');
  }
  onProgress?.('Đang phân tích vùng xóa...', 5, 100);
  // Model không nhìn thấy viền sát vật thể, nhưng kết quả chỉ được ghi vào vùng đã chọn.
  const inferenceMask = dilateMaskBinary(selected, width, height,
    Math.max(2, Math.min(16, Math.round(Math.min(width, height) * 0.004))));
  const clusters = splitMaskIntoClusters(inferenceMask, width, height);

  const runner = runModelPatch || (async (kind, rgb512, mask512, cb) => {
    if (kind === 'moebius') return runMoebiusPatch512(rgb512, mask512, cb);
    if (kind === 'migan') return runMiganPatch512(rgb512, mask512, cb);
    return runLamaPatch512(rgb512, mask512, cb);
  });

  let backend = deepBackend;
  const fallback = () => {
    backend = 'hybrid-2pass';
    onFallback?.();
  };
  for (let i = 0; i < clusters.length; i++) {
    const bounds = clusters[i];
    const cropBox = computeContextCrop(bounds, width, height, 1.8);
    const { rgb512, mask512 } = extractContextPatch512(rgbaUint8, inferenceMask, width, height, cropBox, 512);
    const progress = 10 + Math.round((i / clusters.length) * 78);
    onProgress?.(`Đang lấp nền vùng ${i + 1}/${clusters.length}...`, progress, 100);
    const pred512 = await fillPatch(rgb512, mask512, mode, backend, runner, onProgress, fallback);
    const predFull = upsamplePatchBilinear(pred512, 512, cropBox.side);

    harmonizeAndStitchPatch({
      baseRgba: outRgba,
      baseW: width,
      baseH: height,
      patchRgbFloat: predFull,
      maskFullUint8: inferenceMask,
      writeMaskUint8: selected,
      writeBounds: bounds,
      cropBox,
      unsharpAmount: 0.18
    });
  }

  onProgress?.('Hoàn tất xóa & đồng bộ độ nét ảnh gốc!', 100, 100);
  return outRgba;
}

export async function inpaintPhotoCanvas({
  sourceCanvas,
  maskCanvas,
  mode = 'fast',
  deepBackend = 'hybrid-2pass',
  autoShadow = true,
  onProgress = null,
  onFallback = null
}) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });

  const srcData = srcCtx.getImageData(0, 0, w, h);
  const maskImg = maskCtx.getImageData(0, 0, w, h);

  // Tách kênh alpha của canvas tô mask thành mask nhị phân 1 kênh
  const maskUint8 = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    maskUint8[p] = maskImg.data[p * 4 + 3] >= 64 ? 255 : 0;
  }

  const resRgba = await inpaintRgbaBuffer({
    rgbaUint8: srcData.data,
    maskUint8,
    width: w,
    height: h,
    mode,
    deepBackend,
    autoShadow,
    onProgress,
    onFallback
  });

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { alpha: false });
  outCtx.putImageData(new ImageData(resRgba, w, h), 0, 0);
  return outCanvas;
}

export function restorePhotoCanvas(sourceCanvas, maskCanvas, originalImage) {
  const maskContext = maskCanvas.getContext('2d');
  maskContext.save();
  // Dùng nền đen như pipeline ảnh đã làm phẳng kênh alpha của app.
  maskContext.globalCompositeOperation = 'source-atop';
  maskContext.fillStyle = '#000';
  maskContext.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
  maskContext.drawImage(originalImage, 0, 0, maskCanvas.width, maskCanvas.height);
  maskContext.restore();
  sourceCanvas.getContext('2d').drawImage(maskCanvas, 0, 0);
  return sourceCanvas;
}

// ============================================================================
// 7. CÔNG CỤ CHẠM CHỌN NGƯỜI / VẬT THỂ 1 CHẠM (MEDIAPIPE MAGIC TOUCH + FALLBACK)
// ============================================================================

class MagicSelectHelper {
  constructor() {
    this.segmenter = null;
    this.initPromise = null;
    this.currentEncodedSource = null;
    this.failed = false;
  }

  async ensureSegmenter() {
    if (this.segmenter) return this.segmenter;
    if (this.failed) return null;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        try {
          const mp = await import('./vendor/mediapipe/vision_bundle.mjs');
          const wasmUrl = new URL('./vendor/mediapipe/wasm', import.meta.url).href;
          const modelUrl = new URL('./assets/models/magic_touch.tflite', import.meta.url).href;
          const vision = await mp.FilesetResolver.forVisionTasks(wasmUrl);
          this.segmenter = await mp.InteractiveSegmenter.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: modelUrl,
              delegate: 'GPU'
            },
            outputCategoryMask: true,
            outputConfidenceMasks: false
          });
          return this.segmenter;
        } catch (err) {
          console.warn('MediaPipe InteractiveSegmenter lỗi trên GPU, thử CPU:', err);
          try {
            const mp = await import('./vendor/mediapipe/vision_bundle.mjs');
            const wasmUrl = new URL('./vendor/mediapipe/wasm', import.meta.url).href;
            const modelUrl = new URL('./assets/models/magic_touch.tflite', import.meta.url).href;
            const vision = await mp.FilesetResolver.forVisionTasks(wasmUrl);
            this.segmenter = await mp.InteractiveSegmenter.createFromOptions(vision, {
              baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
              outputCategoryMask: true,
              outputConfidenceMasks: false
            });
            return this.segmenter;
          } catch (err2) {
            console.warn('MediaPipe không khả dụng, dùng bộ lan vùng thông minh dự phòng:', err2);
            this.failed = true;
            return null;
          }
        }
      })();
    }
    return this.initPromise;
  }

  async segmentAtPoint(sourceCanvas, normX, normY) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const seg = await this.ensureSegmenter();

    if (seg) {
      try {
        const maskUint8 = new Uint8Array(w * h);
        let gotMask = false;
        seg.segment(sourceCanvas, { keypoint: { x: normX, y: normY } }, (result) => {
          const catMask = result.categoryMask;
          if (!catMask) return;
          const mw = catMask.width;
          const mh = catMask.height;
          const data = connectedMaskAtPoint(catMask.getAsUint8Array(), mw, mh, normX, normY);
          catMask.close?.();
          if (!data) return;

          for (let y = 0; y < h; y++) {
            const my = Math.min(mh - 1, Math.floor((y * mh) / h));
            for (let x = 0; x < w; x++) {
              const mx = Math.min(mw - 1, Math.floor((x * mw) / w));
              // InteractiveSegmenter: 1 (hoặc > 0) = vật thể được chạm
              if (data[my * mw + mx] > 0) {
                maskUint8[y * w + x] = 255;
                gotMask = true;
              }
            }
          }
        });
        if (gotMask) return maskUint8;
      } catch (err) {
        console.warn('Segment point error, fallback region grow:', err);
      }
    }

    // Fallback: Lan vùng tương đồng màu có khóa biên cạnh (Edge-Aware Region Grow)
    return fallbackSmartRegionGrow(sourceCanvas, normX, normY);
  }
}

function connectedMaskAtPoint(mask, width, height, normX, normY) {
  const x = Math.min(width - 1, Math.floor(normX * width));
  const y = Math.min(height - 1, Math.floor(normY * height));
  const start = y * width + x;
  if (!mask[start]) return null;
  const visited = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  let tail = 1;
  queue[0] = start;
  visited[start] = 1;
  const limit = mask.length * 0.9;
  for (let head = 0; head < tail && tail < limit; head++) {
    const pixel = queue[head];
    const px = pixel % width;
    const py = (pixel / width) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (px + dx < 0 || px + dx >= width || py + dy < 0 || py + dy >= height) continue;
        const next = pixel + dy * width + dx;
        if (!mask[next] || visited[next]) continue;
        visited[next] = 1;
        queue[tail++] = next;
      }
    }
  }
  return tail < limit ? visited : null;
}

function fallbackSmartRegionGrow(canvas, normX, normY) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, w, h);

  const sx = Math.max(0, Math.min(w - 1, Math.round(normX * w)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(normY * h)));
  const sIdx = (sy * w + sx) * 4;
  const sr = data[sIdx], sg = data[sIdx + 1], sb = data[sIdx + 2];

  const out = new Uint8Array(w * h);
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  const start = sy * w + sx;
  visited[start] = 1;
  out[start] = 255;
  queue[tail++] = start;

  const maxPixels = Math.round(w * h * 0.25);
  let count = 0;

  while (head < tail && count < maxPixels) {
    const cur = queue[head++];
    const x = cur % w;
    const y = (cur / w) | 0;
    const cOff = cur * 4;

    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= w) continue;
        const nIdx = ny * w + nx;
        if (visited[nIdx]) continue;
        visited[nIdx] = 1;

        const nOff = nIdx * 4;
        const drSeed = data[nOff] - sr;
        const dgSeed = data[nOff + 1] - sg;
        const dbSeed = data[nOff + 2] - sb;
        const distSeed = drSeed * drSeed + dgSeed * dgSeed + dbSeed * dbSeed;

        const drStep = data[nOff] - data[cOff];
        const dgStep = data[nOff + 1] - data[cOff + 1];
        const dbStep = data[nOff + 2] - data[cOff + 2];
        const distStep = drStep * drStep + dgStep * dgStep + dbStep * dbStep;

        if (distSeed < 4200 && distStep < 950) {
          out[nIdx] = 255;
          queue[tail++] = nIdx;
          count++;
        }
      }
    }
  }
  return out;
}

export const magicSelector = new MagicSelectHelper();
