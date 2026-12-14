// Nhân xử lý Makeup AI Local chuẩn Hypic / Meitu / Xingtu
// - MediaPipe Face Landmarker (478 điểm 3D + quét đa tỷ lệ cho ảnh nhóm)
// - Không gian màu Oklab giữ nguyên vân da, vân môi & loại trừ tròng mắt/răng/lông mày/tóc
// - Biến dạng Cỡ đầu bậc 5 (C2-smoothstep) trên GPU WebGL2 & lông mi vector vuốt nhọn ngọn
// An toàn khi import trực tiếp trong Node.js để chạy unit test.

export const DEFAULT_MAKEUP_PARAMS = Object.freeze({
  masterIntensity: 100,        // 0 .. 100: Độ đậm tổng thể toàn bộ lớp makeup
  lipIntensity: 0,
  lipColor: '#c94b2d',
  lipFinish: 'matte',          // 'matte' | 'glossy' | 'ombre'
  lashIntensity: 0,
  lashStyle: 'natural',        // 'natural' | 'manga' | 'cateye' | 'volume' | 'lower'
  lashColor: '#1a1515',
  blushIntensity: 0,
  blushColor: '#eb7b88',
  blushStyle: 'apple',         // 'apple' | 'drunk' | 'w_nose' | 'lifted' | 'round'
  contourShadow: 0,
  contourHighlight: 0,
  contourStyle: 'natural',     // 'natural' | 'nose3d' | 'vline' | 'sculpt'
  shadowIntensity: 0,
  shadowShimmer: 0,
  shadowPalette: 'peach',      // 'peach' | 'earth' | 'rose' | 'sunset' | 'smoky' | 'glitter'
  aegyoIntensity: 0,
  aegyoStyle: 'natural',       // 'natural' | 'pearl' | 'peach' | 'deep'
  freckleIntensity: 0,
  freckleStyle: 'sunkissed',   // 'sunkissed' | 'honey' | 'under_eye' | 'beauty_mark'
  headSize: 0                  // -50 .. +50
});

export const MAKEUP_PRESETS = [
  {
    id: 'none',
    label: 'Gốc (Tắt)',
    values: { ...DEFAULT_MAKEUP_PARAMS }
  },
  {
    id: 'korean_fresh',
    label: '🌸 Trong trẻo Hàn',
    values: {
      masterIntensity: 100,
      lipIntensity: 48, lipColor: '#df6c88', lipFinish: 'ombre',
      lashIntensity: 40, lashStyle: 'natural', lashColor: '#2e1e18',
      blushIntensity: 38, blushColor: '#eb7b88', blushStyle: 'apple',
      contourShadow: 22, contourHighlight: 32, contourStyle: 'nose3d',
      shadowIntensity: 32, shadowShimmer: 24, shadowPalette: 'peach',
      aegyoIntensity: 38, aegyoStyle: 'natural',
      freckleIntensity: 0, freckleStyle: 'sunkissed',
      headSize: 0
    }
  },
  {
    id: 'douyin_sweet',
    label: '🍑 Douyin Ngọt',
    values: {
      masterIntensity: 100,
      lipIntensity: 58, lipColor: '#c4475a', lipFinish: 'glossy',
      lashIntensity: 56, lashStyle: 'manga', lashColor: '#181414',
      blushIntensity: 46, blushColor: '#f29cb0', blushStyle: 'drunk',
      contourShadow: 30, contourHighlight: 44, contourStyle: 'nose3d',
      shadowIntensity: 40, shadowShimmer: 52, shadowPalette: 'rose',
      aegyoIntensity: 54, aegyoStyle: 'pearl',
      freckleIntensity: 0, freckleStyle: 'sunkissed',
      headSize: -10
    }
  },
  {
    id: 'western_mocha',
    label: '☕ Tây / Nâu trầm',
    values: {
      masterIntensity: 100,
      lipIntensity: 62, lipColor: '#9e322e', lipFinish: 'matte',
      lashIntensity: 58, lashStyle: 'cateye', lashColor: '#181414',
      blushIntensity: 34, blushColor: '#d4735a', blushStyle: 'lifted',
      contourShadow: 48, contourHighlight: 40, contourStyle: 'sculpt',
      shadowIntensity: 48, shadowShimmer: 18, shadowPalette: 'earth',
      aegyoIntensity: 16, aegyoStyle: 'natural',
      freckleIntensity: 32, freckleStyle: 'sunkissed',
      headSize: -8
    }
  },
  {
    id: 'party_glam',
    label: '✨ Dự tiệc / Lễ',
    values: {
      masterIntensity: 100,
      lipIntensity: 68, lipColor: '#b51d29', lipFinish: 'matte',
      lashIntensity: 56, lashStyle: 'volume', lashColor: '#181414',
      blushIntensity: 38, blushColor: '#eb7b88', blushStyle: 'lifted',
      contourShadow: 36, contourHighlight: 46, contourStyle: 'natural',
      shadowIntensity: 46, shadowShimmer: 56, shadowPalette: 'glitter',
      aegyoIntensity: 40, aegyoStyle: 'pearl',
      freckleIntensity: 0, freckleStyle: 'sunkissed',
      headSize: 0
    }
  }
];

export const MAKEUP_PALETTES = {
  lipColors: [
    { color: '#b51d29', label: 'Đỏ thuần' },
    { color: '#9e322e', label: 'Đỏ đất' },
    { color: '#781728', label: 'Đỏ rượu' },
    { color: '#c94b2d', label: 'Cam cháy' },
    { color: '#e06a5c', label: 'Cam đào' },
    { color: '#b85d6b', label: 'Hồng đất' },
    { color: '#df6c88', label: 'Hồng baby' },
    { color: '#b96c5a', label: 'Trà sữa' },
    { color: '#e35d52', label: 'San hô' },
    { color: '#c97b63', label: 'Nude cam' }
  ],
  lipFinishes: [
    { id: 'matte', label: 'Lì mịn' },
    { id: 'glossy', label: 'Bóng gương' },
    { id: 'ombre', label: 'Lòng môi' }
  ],
  lashStyles: [
    { id: 'natural', label: 'Tự nhiên' },
    { id: 'manga', label: 'Búp bê Douyin' },
    { id: 'cateye', label: 'Đuôi mèo' },
    { id: 'volume', label: 'Dày cong' },
    { id: 'lower', label: 'Mi dưới nhẹ' }
  ],
  lashColors: [
    { color: '#181414', label: 'Đen tuyền' },
    { color: '#2e1e18', label: 'Nâu đen' },
    { color: '#4c3224', label: 'Nâu tây' }
  ],
  blushColors: [
    { color: '#eb7b88', label: 'Hồng đào' },
    { color: '#f29cb0', label: 'Hồng sữa' },
    { color: '#ee7e64', label: 'Cam san hô' },
    { color: '#d4735a', label: 'Cam đất' },
    { color: '#c25978', label: 'Hồng mận' },
    { color: '#c4475a', label: 'Đỏ say rượu' },
    { color: '#f08d7e', label: 'Hồng mơ' },
    { color: '#c97553', label: 'Nâu nắng' }
  ],
  blushStyles: [
    { id: 'apple', label: 'Gò má' },
    { id: 'drunk', label: 'Say rượu' },
    { id: 'w_nose', label: 'Ngang mũi W' },
    { id: 'lifted', label: 'Kéo xéo' },
    { id: 'round', label: 'Tròn dễ thương' }
  ],
  contourStyles: [
    { id: 'natural', label: 'Tự nhiên' },
    { id: 'nose3d', label: 'Sống mũi 3D' },
    { id: 'vline', label: 'Thon V-Line' },
    { id: 'sculpt', label: 'Nổi khối Tây' }
  ],
  shadowPalettes: [
    { id: 'peach', label: 'Cam đào', base: '#e59f88', crease: '#b86852', shimmer: '#fff0dd' },
    { id: 'earth', label: 'Nâu đất', base: '#b98b70', crease: '#6e4532', shimmer: '#f5dfc7' },
    { id: 'rose', label: 'Hồng trà', base: '#d98a97', crease: '#9b4f62', shimmer: '#ffe8ee' },
    { id: 'sunset', label: 'Hoàng hôn', base: '#e08560', crease: '#a63e2e', shimmer: '#ffe3b3' },
    { id: 'smoky', label: 'Khói nhẹ', base: '#8e7d7b', crease: '#45393b', shimmer: '#ece4e2' },
    { id: 'glitter', label: 'Nhũ ngọc', base: '#dfb4a6', crease: '#9e6c63', shimmer: '#fff8ea' }
  ],
  aegyoStyles: [
    { id: 'natural', label: 'Tự nhiên' },
    { id: 'pearl', label: 'Ngọc trai sáng' },
    { id: 'peach', label: 'Hồng đào' },
    { id: 'deep', label: 'Nổi khối sâu' }
  ],
  freckleStyles: [
    { id: 'sunkissed', label: 'Nắng nhẹ' },
    { id: 'honey', label: 'Mật ong' },
    { id: 'under_eye', label: 'Hồng má' },
    { id: 'beauty_mark', label: 'Nốt ruồi duyên' }
  ]
};

export function hasActiveMakeup(params) {
  if (!params) return false;
  if ((params.headSize || 0) !== 0) return true;
  if ((params.masterIntensity ?? 100) <= 0) return false;
  return (
    (params.lipIntensity || 0) > 0 ||
    (params.lashIntensity || 0) > 0 ||
    (params.blushIntensity || 0) > 0 ||
    (params.contourShadow || 0) > 0 ||
    (params.contourHighlight || 0) > 0 ||
    (params.shadowIntensity || 0) > 0 ||
    (params.shadowShimmer || 0) > 0 ||
    (params.aegyoIntensity || 0) > 0 ||
    (params.freckleIntensity || 0) > 0
  );
}

// --- Chỉ số 478 điểm MediaPipe Face Mesh ---
const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const OUTER_LIP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const INNER_MOUTH = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

const LEFT_EYE_UPPER = [33, 246, 161, 160, 159, 158, 157, 173, 133];
const LEFT_EYE_LOWER = [133, 155, 154, 153, 145, 144, 163, 7, 33];
const LEFT_BROW_LOWER = [46, 53, 52, 65, 55];
const LEFT_BROW_POLY = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];

const RIGHT_EYE_UPPER = [263, 466, 388, 387, 386, 385, 384, 398, 362];
const RIGHT_EYE_LOWER = [362, 382, 381, 380, 374, 373, 390, 249, 263];
const RIGHT_BROW_LOWER = [276, 283, 282, 295, 285];
const RIGHT_BROW_POLY = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];

const LOCAL_MODEL_URL = new URL('./assets/models/face_landmarker.task', import.meta.url).href;
const REMOTE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const faceDetectionCache = new WeakMap();
let landmarkerPromise = null;
let probeCanvas = null;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const clean = String(hex || '#c94b2d').replace('#', '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean.padEnd(6, '0');
  const num = parseInt(full, 16) || 0;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbaStr(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

// ============================================================================
// 1. KHÔNG GIAN MÀU CẢM QUAN OKLAB (GIỮ VÂN DA, VÂN MÔI & SẮC ĐỘ TƯƠI THẬT)
// ============================================================================

function srgbByteToLinear(u8) {
  const c = u8 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgbByte(lin) {
  const c = lin <= 0 ? 0 : lin >= 1 ? 1 : lin <= 0.0031308 ? 12.92 * lin : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
  return clamp(Math.round(c * 255), 0, 255);
}

export function srgbToOklab(r, g, b) {
  const lr = srgbByteToLinear(r);
  const lg = srgbByteToLinear(g);
  const lb = srgbByteToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  };
}

export function oklabToSrgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    linearToSrgbByte(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgbByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgbByte(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
  ];
}

function hexToOklab(hex) {
  const { r, g, b } = hexToRgb(hex);
  return srgbToOklab(r, g, b);
}

export function blendLipOklabPixel(r, g, b, smoothL, targetLab, alpha, finish = 'matte') {
  if (alpha <= 0.001) return [r, g, b];
  const orig = srgbToOklab(r, g, b);
  const a = clamp(alpha, 0, 1);
  const detailL = orig.L - smoothL;

  const chromaShift = clamp(a * 0.88, 0, 1);
  const outA = orig.a + (targetLab.a - orig.a) * chromaShift;
  const outB = orig.b + (targetLab.b - orig.b) * chromaShift;

  // Hướng dẫn độ sáng nền mềm giúp son hồng/cam đào lên màu tươi ngay cả trên môi sậm
  const targetGuideL = smoothL + (targetLab.L - smoothL) * 0.52;
  const newBaseL = smoothL + (targetGuideL - smoothL) * a;
  const detailWeight = finish === 'matte' ? 0.85 : 1.06;
  const outL = clamp(newBaseL + detailL * detailWeight, 0.02, 0.98);

  return oklabToSrgb(outL, outA, outB);
}

// ============================================================================
// 2. NHẬN DIỆN 478 ĐIỂM KHUÔN MẶT BẰNG MEDIAPIPE FACE LANDMARKER (ĐA TỶ LỆ)
// ============================================================================

async function fetchModelBuffer() {
  for (const url of [LOCAL_MODEL_URL, REMOTE_MODEL_URL]) {
    try {
      const res = await fetch(url);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch {
      // Thử nguồn dự phòng tiếp theo
    }
  }
  throw new Error('Không tải được mô hình AI nhận diện khuôn mặt.');
}

async function ensureFaceLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { FilesetResolver, FaceLandmarker } = await import('./vendor/mediapipe/vision_bundle.mjs');
      const wasmRoot = new URL('./vendor/mediapipe/wasm', import.meta.url).href;
      const vision = await FilesetResolver.forVisionTasks(wasmRoot);
      const modelBytes = await fetchModelBuffer();

      for (const delegate of ['GPU', 'CPU']) {
        try {
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetBuffer: modelBytes.slice(),
              delegate
            },
            runningMode: 'IMAGE',
            numFaces: 12,
            minFaceDetectionConfidence: 0.25,
            minFacePresenceConfidence: 0.25
          });
        } catch (err) {
          if (delegate === 'CPU') throw err;
        }
      }
      throw new Error('Không khởi tạo được MediaPipe Face Landmarker');
    })().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

function estimateFaceNormalizedWidth(pts) {
  const l = pts[234] || pts[0];
  const r = pts[454] || pts[0];
  return Math.hypot(r.x - l.x, r.y - l.y);
}

export async function detectFacesForImage(source, cacheKey = null) {
  if (cacheKey && typeof cacheKey === 'object' && faceDetectionCache.has(cacheKey)) {
    return faceDetectionCache.get(cacheKey);
  }

  const landmarker = await ensureFaceLandmarker();
  const sw = source.naturalWidth || source.videoWidth || source.width || 0;
  const sh = source.naturalHeight || source.videoHeight || source.height || 0;
  if (!sw || !sh) return [];

  if (!probeCanvas) probeCanvas = document.createElement('canvas');

  const detectRegion = (rx, ry, rw, rh, targetMaxDim) => {
    const sx = Math.round(rx * sw);
    const sy = Math.round(ry * sh);
    const sWidth = Math.max(16, Math.round(rw * sw));
    const sHeight = Math.max(16, Math.round(rh * sh));
    const scale = Math.min(1, targetMaxDim / Math.max(sWidth, sHeight));
    probeCanvas.width = Math.max(16, Math.round(sWidth * scale));
    probeCanvas.height = Math.max(16, Math.round(sHeight * scale));
    const pCtx = probeCanvas.getContext('2d', { alpha: false });
    pCtx.drawImage(source, sx, sy, sWidth, sHeight, 0, 0, probeCanvas.width, probeCanvas.height);

    const res = landmarker.detect(probeCanvas);
    return (res?.faceLandmarks || []).map((pts) =>
      pts.map((pt) => ({
        x: rx + pt.x * rw,
        y: ry + pt.y * rh,
        z: (pt.z || 0) * rw
      }))
    );
  };

  let faces = detectRegion(0, 0, 1, 1, 1600);

  // Ảnh toàn thân hoặc ảnh nhóm đông người có mặt nhỏ: quét lưới ô vuông theo pixel thực để mặt đủ lớn cho AI
  const widths = faces.map(estimateFaceNormalizedWidth).sort((a, b) => a - b);
  const medianWidth = widths.length ? widths[Math.floor(widths.length / 2)] : 0;
  if (faces.length === 0 || medianWidth < 0.13) {
    const tilePx = clamp(Math.round(Math.min(sw, sh) * 0.40), 256, 900);
    const rw = Math.min(1, tilePx / sw);
    const rh = Math.min(1, tilePx / sh);
    const axisSteps = (span, minStart, maxEnd) => {
      if (span >= maxEnd - minStart) return [minStart];
      const count = Math.max(2, Math.ceil((maxEnd - minStart - span) / (span * 0.58)) + 1);
      const stride = (maxEnd - minStart - span) / (count - 1);
      return Array.from({ length: count }, (_, i) => minStart + i * stride);
    };
    const xs = axisSteps(rw, 0, 1);
    const ys = axisSteps(rh, 0.06, Math.min(1, 0.84 + rh * 0.1));

    const collected = [...faces];
    for (const ry of ys) {
      for (const rx of xs) {
        if (collected.length >= 24) break;
        for (const f of detectRegion(rx, ry, rw, rh, 640)) {
          const nose = f[4] || f[1] || f[0];
          const dup = collected.some((existing) => {
            const en = existing[4] || existing[1] || existing[0];
            return Math.hypot(en.x - nose.x, en.y - nose.y) < 0.032;
          });
          if (!dup && collected.length < 24) collected.push(f);
        }
      }
    }
    faces = collected;
  }

  if (cacheKey && typeof cacheKey === 'object') {
    faceDetectionCache.set(cacheKey, faces);
  }
  return faces;
}

// ============================================================================
// 3. TOÁN HỌC CHỈNH CỠ ĐẦU (C2 QUINTIC SMOOTHERSTEP + WEBGL2 TỐI ĐA 16 MẶT)
// ============================================================================

const HEAD_OUTER_RATIO = 2.15;
const HEAD_MAX_DELTA = 0.125; // +-12.5% tỷ lệ đầu

export function computeHeadGeometry(landmarks, w, h) {
  if (!landmarks?.length || !w || !h) return null;
  const pt = (idx) => {
    const p = landmarks[idx] || { x: 0.5, y: 0.5 };
    return { x: p.x * w, y: p.y * h };
  };
  const top = pt(10);
  const chin = pt(152);
  const leftCheek = pt(234);
  const rightCheek = pt(454);
  const leftEye = pt(33);
  const rightEye = pt(263);

  const fh = Math.hypot(chin.x - top.x, chin.y - top.y);
  const fw = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
  if (fh < 4 || fw < 4) return null;

  const upX = (top.x - chin.x) / fh;
  const upY = (top.y - chin.y) / fh;
  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);

  const midX = (top.x + chin.x) * 0.5;
  const midY = (top.y + chin.y) * 0.5;
  const cx = midX + upX * fh * 0.08;
  const cy = midY + upY * fh * 0.08;

  return {
    cx,
    cy,
    rx: fw * 0.90,
    ry: fh * 0.92,
    roll,
    cosR: Math.cos(roll),
    sinR: Math.sin(roll),
    outerRatio: HEAD_OUTER_RATIO
  };
}

function headRadiusFactor(r, scale, outerRatio) {
  if (r <= 1.0) return scale;
  if (r >= outerRatio) return 1.0;
  const t = (r - 1.0) / (outerRatio - 1.0);
  const w = 1.0 - t * t * t * (10.0 + t * (-15.0 + 6.0 * t));
  return 1.0 + (scale - 1.0) * w;
}

export function evalHeadWarpInverse(x, y, geom, headSize) {
  if (!geom || !headSize) return { x, y };
  const scale = 1.0 + (clamp(headSize, -50, 50) / 50) * HEAD_MAX_DELTA;
  const dx = x - geom.cx;
  const dy = y - geom.cy;
  const u = dx * geom.cosR + dy * geom.sinR;
  const v = -dx * geom.sinR + dy * geom.cosR;
  const r = Math.hypot(u / geom.rx, v / geom.ry);
  if (r >= geom.outerRatio) return { x, y };

  const f = headRadiusFactor(r, scale, geom.outerRatio);
  const uSrc = u / f;
  const vSrc = v / f;
  return {
    x: geom.cx + uSrc * geom.cosR - vSrc * geom.sinR,
    y: geom.cy + uSrc * geom.sinR + vSrc * geom.cosR
  };
}

export function evalHeadWarpForward(x, y, geom, headSize) {
  if (!geom || !headSize) return { x, y };
  const scale = 1.0 + (clamp(headSize, -50, 50) / 50) * HEAD_MAX_DELTA;
  const dx = x - geom.cx;
  const dy = y - geom.cy;
  const uSrc = dx * geom.cosR + dy * geom.sinR;
  const vSrc = -dx * geom.sinR + dy * geom.cosR;
  const rSrc = Math.hypot(uSrc / geom.rx, vSrc / geom.ry);
  if (rSrc < 1e-6 || rSrc >= geom.outerRatio) return { x, y };

  let rDst;
  if (rSrc * scale <= 1.0) {
    rDst = rSrc * scale;
  } else {
    let lo = 1.0;
    let hi = geom.outerRatio;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) * 0.5;
      const g = mid / headRadiusFactor(mid, scale, geom.outerRatio);
      if (g < rSrc) lo = mid;
      else hi = mid;
    }
    rDst = (lo + hi) * 0.5;
  }

  const ratio = rDst / rSrc;
  const uDst = uSrc * ratio;
  const vDst = vSrc * ratio;
  return {
    x: geom.cx + uDst * geom.cosR - vDst * geom.sinR,
    y: geom.cy + uDst * geom.sinR + vDst * geom.cosR
  };
}

export function transformFaceLandmarks(landmarks, w, h, headSize) {
  if (!headSize || !landmarks?.length) return landmarks;
  const geom = computeHeadGeometry(landmarks, w, h);
  if (!geom) return landmarks;
  return landmarks.map((pt) => {
    const mapped = evalHeadWarpForward(pt.x * w, pt.y * h, geom, headSize);
    return { x: mapped.x / w, y: mapped.y / h, z: pt.z || 0 };
  });
}

const HEAD_WARP_VERT = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const HEAD_WARP_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform vec2 u_size;
uniform int u_count;
uniform float u_scale;
uniform vec4 u_geom[16];
uniform vec2 u_rot[16];

void main() {
  vec2 p = v_uv * u_size;
  for (int i = 0; i < 16; i++) {
    if (i >= u_count) break;
    vec4 g = u_geom[i];
    vec2 rot = u_rot[i];
    vec2 d = p - g.xy;
    vec2 uv = vec2(d.x * rot.x + d.y * rot.y, -d.x * rot.y + d.y * rot.x);
    float r = length(uv / g.zw);
    if (r < ${HEAD_OUTER_RATIO.toFixed(2)}) {
      float f = u_scale;
      if (r > 1.0) {
        float t = (r - 1.0) / ${(HEAD_OUTER_RATIO - 1.0).toFixed(2)};
        float w = 1.0 - t * t * t * (10.0 + t * (-15.0 + 6.0 * t));
        f = 1.0 + (u_scale - 1.0) * w;
      }
      uv /= f;
      p = g.xy + vec2(uv.x * rot.x - uv.y * rot.y, uv.x * rot.y + uv.y * rot.x);
    }
  }
  vec2 uvClamped = clamp(p / u_size, vec2(0.0), vec2(1.0));
  uvClamped.y = 1.0 - uvClamped.y;
  outColor = texture(u_tex, uvClamped);
}`;

let headWarpGlState = null;

function ensureHeadWarpGl() {
  if (headWarpGlState === false) return null;
  if (headWarpGlState) return headWarpGlState;
  if (typeof document === 'undefined') return null;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true
    });
    if (!gl) {
      headWarpGlState = false;
      return null;
    }
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, HEAD_WARP_VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, HEAD_WARP_FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);

    headWarpGlState = {
      canvas,
      gl,
      prog,
      vao,
      tex,
      maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
      uSize: gl.getUniformLocation(prog, 'u_size'),
      uCount: gl.getUniformLocation(prog, 'u_count'),
      uScale: gl.getUniformLocation(prog, 'u_scale'),
      uGeom: gl.getUniformLocation(prog, 'u_geom'),
      uRot: gl.getUniformLocation(prog, 'u_rot')
    };
    return headWarpGlState;
  } catch {
    headWarpGlState = false;
    return null;
  }
}

export function warpHeadSizeCanvas(canvas, faces, headSize) {
  if (!headSize || !faces?.length) return;
  const w = canvas.width;
  const h = canvas.height;
  const geoms = faces.map((f) => computeHeadGeometry(f, w, h)).filter(Boolean).slice(0, 16);
  if (!geoms.length) return;

  const scale = 1.0 + (clamp(headSize, -50, 50) / 50) * HEAD_MAX_DELTA;
  const state = ensureHeadWarpGl();

  if (state && Math.max(w, h) <= state.maxTex) {
    const { canvas: glCanvas, gl } = state;
    if (glCanvas.width !== w || glCanvas.height !== h) {
      glCanvas.width = w;
      glCanvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(state.prog);
    gl.bindVertexArray(state.vao);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);

    const geomArr = new Float32Array(64);
    const rotArr = new Float32Array(32);
    for (let i = 0; i < geoms.length; i++) {
      geomArr[i * 4] = geoms[i].cx;
      geomArr[i * 4 + 1] = geoms[i].cy;
      geomArr[i * 4 + 2] = geoms[i].rx;
      geomArr[i * 4 + 3] = geoms[i].ry;
      rotArr[i * 2] = geoms[i].cosR;
      rotArr[i * 2 + 1] = geoms[i].sinR;
    }
    gl.uniform2f(state.uSize, w, h);
    gl.uniform1i(state.uCount, geoms.length);
    gl.uniform1f(state.uScale, scale);
    gl.uniform4fv(state.uGeom, geomArr);
    gl.uniform2fv(state.uRot, rotArr);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (gl.getError() === gl.NO_ERROR) {
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.drawImage(glCanvas, 0, 0, w, h);
      glCanvas.width = glCanvas.height = 1;
      return;
    }
    glCanvas.width = glCanvas.height = 1;
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const srcImg = ctx.getImageData(0, 0, w, h);
  const srcData = srcImg.data;
  const outImg = new ImageData(new Uint8ClampedArray(srcData), w, h);
  const outData = outImg.data;

  for (const geom of geoms) {
    const rad = Math.max(geom.rx, geom.ry) * geom.outerRatio + 4;
    const x1 = Math.max(0, Math.floor(geom.cx - rad));
    const y1 = Math.max(0, Math.floor(geom.cy - rad));
    const x2 = Math.min(w - 1, Math.ceil(geom.cx + rad));
    const y2 = Math.min(h - 1, Math.ceil(geom.cy + rad));

    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        const mapped = evalHeadWarpInverse(x, y, geom, headSize);
        if (mapped.x === x && mapped.y === y) continue;
        const sx = clamp(mapped.x, 0, w - 1.001);
        const sy = clamp(mapped.y, 0, h - 1.001);
        const ix = sx | 0;
        const iy = sy | 0;
        const fx = sx - ix;
        const fy = sy - iy;
        const o00 = (iy * w + ix) * 4;
        const o10 = o00 + 4;
        const o01 = o00 + w * 4;
        const o11 = o01 + 4;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const outOff = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          outData[outOff + c] = Math.round(
            srcData[o00 + c] * w00 + srcData[o10 + c] * w10 + srcData[o01 + c] * w01 + srcData[o11 + c] * w11
          );
        }
      }
    }
  }
  ctx.putImageData(outImg, 0, 0);
}

// ============================================================================
// 4. HÌNH HỌC, BLUR TÁCH BIẾN CHÍNH XÁC (AN TOÀN SAFARI) & MẶT NẠ GIẢI PHẪU
// ============================================================================

function toPx(landmarks, idx, w, h) {
  const p = landmarks[idx];
  return { x: p.x * w, y: p.y * h };
}

function listPx(landmarks, indices, w, h) {
  return indices.map((idx) => toPx(landmarks, idx, w, h));
}

function polyBounds(pts, pad = 20, maxW = 99999, maxH = 99999) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of pts) {
    if (p.x < x1) x1 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.x > x2) x2 = p.x;
    if (p.y > y2) y2 = p.y;
  }
  const rx1 = Math.max(0, Math.floor(x1 - pad));
  const ry1 = Math.max(0, Math.floor(y1 - pad));
  const rx2 = Math.min(maxW, Math.ceil(x2 + pad));
  const ry2 = Math.min(maxH, Math.ceil(y2 + pad));
  return { x: rx1, y: ry1, w: Math.max(1, rx2 - rx1), h: Math.max(1, ry2 - ry1) };
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distSqToPolyline(x, y, pts, closed = false) {
  let minSq = Infinity;
  const end = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < end; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const lenSq = vx * vx + vy * vy;
    const t = lenSq > 1e-8 ? clamp(((x - a.x) * vx + (y - a.y) * vy) / lenSq, 0, 1) : 0;
    const dx = x - (a.x + t * vx);
    const dy = y - (a.y + t * vy);
    const dSq = dx * dx + dy * dy;
    if (dSq < minSq) minSq = dSq;
  }
  return minSq;
}

function traceSpline(ctx, points, closed = false, ox = 0, oy = 0) {
  const n = points.length;
  if (n < 2) return;
  const get = (i) => {
    if (closed) return points[(i % n + n) % n];
    return points[clamp(i, 0, n - 1)];
  };
  ctx.moveTo(points[0].x - ox, points[0].y - oy);
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6 - ox;
    const c1y = p1.y + (p2.y - p0.y) / 6 - oy;
    const c2x = p2.x - (p3.x - p1.x) / 6 - ox;
    const c2y = p2.y - (p3.y - p1.y) / 6 - oy;
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2.x - ox, p2.y - oy);
  }
  if (closed) ctx.closePath();
}

// Gaussian Blur tách biến 3 lượt O(W*H) hoạt động đồng nhất 100% trên mọi trình duyệt (kể cả Safari iOS)
function boxBlur1D(src, dst, w, h, radius) {
  if (radius < 1) {
    dst.set(src);
    return;
  }
  const tmp = new Float32Array(w * h);
  const win = 2 * radius + 1;
  const inv = 1 / win;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * radius;
    for (let k = 0; k <= radius; k++) sum += src[row + Math.min(w - 1, k)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const outIdx = Math.max(0, x - radius);
      const inIdx = Math.min(w - 1, x + radius + 1);
      sum += src[row + inIdx] - src[row + outIdx];
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * radius;
    for (let k = 0; k <= radius; k++) sum += tmp[Math.min(h - 1, k) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const outY = Math.max(0, y - radius);
      const inY = Math.min(h - 1, y + radius + 1);
      sum += tmp[inY * w + x] - tmp[outY * w + x];
    }
  }
}

function gaussianBlurFloat(buf, w, h, sigma) {
  if (sigma <= 0.4) return buf;
  // 3 lượt box blur với bán kính r khớp Gaussian sigma = sqrt((n*(w^2 - 1))/12)
  const r = Math.max(1, Math.round((Math.sqrt((4 * sigma * sigma) + 1) - 1) * 0.5));
  const ping = new Float32Array(buf);
  const pong = new Float32Array(w * h);
  boxBlur1D(ping, pong, w, h, r);
  boxBlur1D(pong, ping, w, h, r);
  boxBlur1D(ping, pong, w, h, r);
  return pong;
}

let rasterCanvas = null;
function rasterizePolysAlpha(w, h, ox, oy, polys, scale = 1) {
  if (!rasterCanvas) rasterCanvas = document.createElement('canvas');
  if (rasterCanvas.width !== w || rasterCanvas.height !== h) {
    rasterCanvas.width = w;
    rasterCanvas.height = h;
  }
  const ctx = rasterCanvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  for (const poly of polys) {
    ctx.beginPath();
    const scaled = scale === 1 ? poly : poly.map((p) => ({ x: p.x * scale, y: p.y * scale }));
    traceSpline(ctx, scaled, true, ox * scale, oy * scale);
    ctx.fill();
  }
  const data = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3] / 255;
  return out;
}

function sampleBilinearFloat(arr, mw, mh, fx, fy) {
  const cx = clamp(fx, 0, mw - 1.001);
  const cy = clamp(fy, 0, mh - 1.001);
  const ix = cx | 0;
  const iy = cy | 0;
  const tx = cx - ix;
  const ty = cy - iy;
  const idx = iy * mw + ix;
  const a00 = arr[idx];
  const a10 = arr[idx + 1];
  const a01 = arr[idx + mw];
  const a11 = arr[idx + mw + 1];
  return (a00 * (1 - tx) + a10 * tx) * (1 - ty) + (a01 * (1 - tx) + a11 * tx) * ty;
}

function computeFacePose(landmarks, w, h) {
  const lCheek = toPx(landmarks, 234, w, h);
  const rCheek = toPx(landmarks, 454, w, h);
  const nose = toPx(landmarks, 4, w, h);
  const bridge = toPx(landmarks, 168, w, h);
  const lEyeOut = toPx(landmarks, 33, w, h);
  const rEyeOut = toPx(landmarks, 263, w, h);

  const fw = Math.hypot(rCheek.x - lCheek.x, rCheek.y - lCheek.y);
  const roll = Math.atan2(rEyeOut.y - lEyeOut.y, rEyeOut.x - lEyeOut.x);

  // Chiếu ngang trục khuôn mặt để đo độ xoay 3D (yaw)
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const projX = (p) => (p.x - bridge.x) * cosR + (p.y - bridge.y) * sinR;
  const dLeft = Math.max(1, projX(nose) - projX(lCheek));
  const dRight = Math.max(1, projX(rCheek) - projX(nose));
  const span = dLeft + dRight;

  return {
    fw,
    roll,
    cosR,
    sinR,
    leftVis: smoothstep(0.16, 0.40, dLeft / span),
    rightVis: smoothstep(0.16, 0.40, dRight / span)
  };
}

function sampleMedianSkinOklab(rgba, box, imgW, imgH, landmarks, pose) {
  const sampleIndices = [151, 9, 199];
  if (pose.leftVis > 0.35) sampleIndices.push(50, 118, 205);
  if (pose.rightVis > 0.35) sampleIndices.push(280, 347, 425);

  const ls = [], as = [], bs = [];
  for (const idx of sampleIndices) {
    const p = landmarks[idx];
    if (!p) continue;
    const cx = clamp(Math.round(p.x * imgW) - box.x, 0, box.w - 1);
    const cy = clamp(Math.round(p.y * imgH) - box.y, 0, box.h - 1);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = clamp(cx + dx, 0, box.w - 1);
        const py = clamp(cy + dy, 0, box.h - 1);
        const off = (py * box.w + px) * 4;
        const lab = srgbToOklab(rgba[off], rgba[off + 1], rgba[off + 2]);
        ls.push(lab.L);
        as.push(lab.a);
        bs.push(lab.b);
      }
    }
  }
  if (!ls.length) return { L: 0.72, a: 0.04, b: 0.06 };
  const med = (arr) => arr.sort((x, y) => x - y)[Math.floor(arr.length / 2)];
  return { L: med(ls), a: med(as), b: med(bs) };
}

// ============================================================================
// 5. THUẬT TOÁN SINH SỢI LÔNG MI VUỐT NHỌN & TÀN NHANG (EXPORT CHO TEST)
// ============================================================================

export function generateLashStrands(eyeUpper, eyeLower, style, side, eyeWidth, roll = 0) {
  if (!eyeUpper?.length || eyeUpper.length < 3 || eyeWidth <= 0) return [];
  const strands = [];
  const samplePoly = (pts, t) => {
    const scaled = clamp(t, 0, 1) * (pts.length - 1);
    const idx = Math.min(pts.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    const a = pts[idx];
    const b = pts[idx + 1];
    return { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
  };

  // Vector tiếp tuyến & pháp tuyến cục bộ hướng ra ngoài mí mắt
  const tangentAt = (pts, t) => {
    const a = samplePoly(pts, clamp(t - 0.05, 0, 1));
    const b = samplePoly(pts, clamp(t + 0.05, 0, 1));
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };

  const upAngle = roll - Math.PI / 2;
  const upMid = samplePoly(eyeUpper, 0.5);
  const lowMid = eyeLower?.length >= 2 ? samplePoly(eyeLower, 0.5) : upMid;
  const openness = clamp(Math.hypot(lowMid.x - upMid.x, lowMid.y - upMid.y) / (eyeWidth * 0.24), 0.26, 1.0);
  // Khi mắt nhắm/nheo: mi hơi chúc ngang tự nhiên thay vì dựng đứng lên chân mày
  const closedBlend = 1 - smoothstep(0.28, 0.65, openness);

  if (style === 'manga') {
    const peaks = [0.09, 0.22, 0.36, 0.50, 0.64, 0.78, 0.89];
    for (let pi = 0; pi < peaks.length; pi++) {
      const tCenter = peaks[pi];
      const lenMul = (1 - Math.abs(tCenter - 0.36) * 0.42) * (pi % 2 === 0 ? 1.05 : 0.88);
      const len = eyeWidth * 0.18 * openness * lenMul;
      const tip = samplePoly(eyeUpper, tCenter);
      const flare = (0.48 - tCenter) * -0.58 * (side === 'left' ? 1 : -1) - closedBlend * 0.35 * (side === 'left' ? 1 : -1);
      const targetX = tip.x + Math.cos(upAngle + flare) * len;
      const targetY = tip.y + Math.sin(upAngle + flare) * len;
      for (const off of [-0.02, 0, 0.02]) {
        const root = samplePoly(eyeUpper, clamp(tCenter + off, 0.04, 0.94));
        strands.push({
          isUpper: true,
          x0: root.x,
          y0: root.y,
          cx: (root.x + targetX) * 0.5 + (tip.x - root.x) * 0.16,
          cy: (root.y + targetY) * 0.5 + Math.sin(upAngle) * len * 0.06,
          x1: targetX + Math.cos(roll) * (off * eyeWidth * 0.09),
          y1: targetY + Math.sin(roll) * (off * eyeWidth * 0.09),
          width: eyeWidth * (off === 0 ? 0.015 : 0.010)
        });
      }
    }
  } else {
    const count = style === 'volume' ? 28 : style === 'cateye' ? 24 : 20;
    for (let i = 0; i < count; i++) {
      const t = 0.05 + (i / (count - 1)) * 0.88;
      const root = samplePoly(eyeUpper, t);
      const tang = tangentAt(eyeUpper, t);
      const localUpAng = Math.atan2(tang.y, tang.x) + (side === 'left' ? -Math.PI / 2 : Math.PI / 2);
      const outerBoost = style === 'cateye'
        ? (1.32 - t * 0.60)
        : style === 'volume'
          ? (1.08 - Math.abs(t - 0.38) * 0.32)
          : (0.96 - Math.abs(t - 0.42) * 0.35);
      const baseLen = style === 'volume' ? 0.175 : style === 'cateye' ? 0.17 : style === 'lower' ? 0.125 : 0.145;
      const len = eyeWidth * baseLen * openness * outerBoost * (i % 3 === 0 ? 1.05 : 0.92);
      const flare = (0.48 - t) * (style === 'cateye' ? -0.78 : -0.50) * (side === 'left' ? 1 : -1)
        - closedBlend * 0.30 * (side === 'left' ? 1 : -1);
      const ang = localUpAng * 0.55 + upAngle * 0.45 + flare * 0.65;
      strands.push({
        isUpper: true,
        x0: root.x,
        y0: root.y,
        cx: root.x + Math.cos(ang - flare * 0.25) * len * 0.54,
        cy: root.y + Math.sin(ang - flare * 0.25) * len * 0.54,
        x1: root.x + Math.cos(ang) * len,
        y1: root.y + Math.sin(ang) * len,
        width: eyeWidth * (style === 'volume' ? 0.015 : 0.0115)
      });
    }
  }

  if (eyeLower?.length >= 3 && (style === 'manga' || style === 'lower' || style === 'volume')) {
    const downAngle = roll + Math.PI / 2;
    const lowerCount = style === 'manga' ? 6 : style === 'lower' ? 9 : 7;
    for (let i = 0; i < lowerCount; i++) {
      const t = 0.28 + (i / (lowerCount - 1)) * 0.64;
      const root = samplePoly(eyeLower, t);
      const len = eyeWidth * (style === 'lower' ? 0.095 : 0.072) * openness * (0.8 + t * 0.3);
      const flare = (t - 0.35) * 0.4 * (side === 'left' ? -1 : 1);
      const ang = downAngle + flare;
      strands.push({
        isUpper: false,
        x0: root.x,
        y0: root.y,
        cx: root.x + Math.cos(ang) * len * 0.55,
        cy: root.y + Math.sin(ang) * len * 0.55,
        x1: root.x + Math.cos(ang) * len,
        y1: root.y + Math.sin(ang) * len,
        width: eyeWidth * 0.0085
      });
    }
  }
  return strands;
}

export function generateFrecklePoints(landmarks, w, h, style = 'sunkissed') {
  if (!landmarks?.length || !w || !h) return [];
  const leftEyePoly = listPx(landmarks, [...LEFT_EYE_UPPER, ...LEFT_EYE_LOWER.slice(1, -1)], w, h);
  const rightEyePoly = listPx(landmarks, [...RIGHT_EYE_UPPER, ...RIGHT_EYE_LOWER.slice(1, -1)], w, h);
  const lipPoly = listPx(landmarks, OUTER_LIP, w, h);

  const lCheek = toPx(landmarks, 118, w, h);
  const rCheek = toPx(landmarks, 347, w, h);
  const noseBridge = toPx(landmarks, 195, w, h);
  const noseTip = toPx(landmarks, 4, w, h);
  const faceSpan = Math.hypot(rCheek.x - lCheek.x, rCheek.y - lCheek.y) || w * 0.25;

  const isForbidden = (x, y) => {
    if (pointInPolygon(x, y, leftEyePoly) || pointInPolygon(x, y, rightEyePoly) || pointInPolygon(x, y, lipPoly)) {
      return true;
    }
    if (Math.hypot(x - noseTip.x, y - (noseTip.y + faceSpan * 0.05)) < faceSpan * 0.115) {
      return true;
    }
    return false;
  };

  if (style === 'beauty_mark') {
    const candidates = [
      { x: lCheek.x - faceSpan * 0.04, y: lCheek.y - faceSpan * 0.06, rx: faceSpan * 0.014, ry: faceSpan * 0.014, alpha: 0.85, angle: 0, color: '#452b20' },
      { x: noseBridge.x + faceSpan * 0.075, y: noseBridge.y + faceSpan * 0.04, rx: faceSpan * 0.011, ry: faceSpan * 0.011, alpha: 0.72, angle: 0, color: '#533528' },
      { x: toPx(landmarks, 212, w, h).x, y: toPx(landmarks, 212, w, h).y - faceSpan * 0.03, rx: faceSpan * 0.012, ry: faceSpan * 0.012, alpha: 0.75, angle: 0, color: '#452b20' }
    ];
    return candidates.filter((c) => !isForbidden(c.x, c.y));
  }

  const rng = createRng(style === 'honey' ? 202607 : style === 'under_eye' ? 202619 : 202603);
  const points = [];
  const shades = ['#7c4a32', '#91583c', '#6a3e2a'];
  const count = style === 'honey' ? 72 : style === 'under_eye' ? 50 : 58;
  const zones = [
    { cx: lCheek.x, cy: lCheek.y + (style === 'under_eye' ? -faceSpan * 0.02 : faceSpan * 0.025), rx: faceSpan * 0.23, ry: faceSpan * 0.105 },
    { cx: rCheek.x, cy: rCheek.y + (style === 'under_eye' ? -faceSpan * 0.02 : faceSpan * 0.025), rx: faceSpan * 0.23, ry: faceSpan * 0.105 },
    { cx: noseBridge.x, cy: noseBridge.y + faceSpan * 0.02, rx: faceSpan * 0.13, ry: faceSpan * 0.085 }
  ];

  for (let i = 0; i < count; i++) {
    const z = i < count * 0.40 ? zones[0] : i < count * 0.80 ? zones[1] : zones[2];
    const ang = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng());
    const x = z.cx + Math.cos(ang) * z.rx * dist;
    const y = z.cy + Math.sin(ang) * z.ry * dist;
    if (isForbidden(x, y)) continue;
    const rBase = faceSpan * (0.0036 + rng() * (style === 'honey' ? 0.0052 : 0.0040));
    points.push({
      x,
      y,
      rx: rBase,
      ry: rBase * (0.76 + rng() * 0.44),
      angle: rng() * Math.PI,
      alpha: 0.34 + rng() * 0.46,
      color: shades[i % shades.length]
    });
  }
  return points;
}

// ============================================================================
// 6. CÁC HÀM ĐÁNH BÓNG / PHẤN ĐỊNH HÌNH MỀM THEO GIẢI PHẪU KHUÔN MẶT
// ============================================================================

function evalPolylineGaussian(x, y, pts, sigma) {
  const dSq = distSqToPolyline(x, y, pts, false);
  return Math.exp(-dSq / (2 * sigma * sigma));
}

function evalEllipticalGaussian(x, y, cx, cy, rx, ry, cosA, sinA) {
  const dx = x - cx;
  const dy = y - cy;
  const u = (dx * cosA + dy * sinA) / rx;
  const v = (-dx * sinA + dy * cosA) / ry;
  return Math.exp(-0.5 * (u * u + v * v));
}

function buildBlushField(landmarks, w, h, pose, params) {
  const fw = pose.fw;
  const lApple = toPx(landmarks, 50, w, h);
  const rApple = toPx(landmarks, 280, w, h);
  const lUnder = toPx(landmarks, 118, w, h);
  const rUnder = toPx(landmarks, 347, w, h);
  const lOuter = toPx(landmarks, 123, w, h);
  const rOuter = toPx(landmarks, 352, w, h);
  const nose = toPx(landmarks, 195, w, h);

  const style = params.blushStyle || 'apple';
  const blobs = [];
  const pushBlob = (x, y, rx, ry, ang, a) => {
    blobs.push({ x, y, rx, ry, cosA: Math.cos(ang), sinA: Math.sin(ang), a });
  };

  if (style === 'drunk') {
    if (pose.leftVis > 0.05) pushBlob(lUnder.x, lUnder.y + fw * 0.025, fw * 0.145, fw * 0.072, pose.roll, 0.85 * pose.leftVis);
    if (pose.rightVis > 0.05) pushBlob(rUnder.x, rUnder.y + fw * 0.025, fw * 0.145, fw * 0.072, pose.roll, 0.85 * pose.rightVis);
    pushBlob(nose.x, nose.y + fw * 0.02, fw * 0.095, fw * 0.050, pose.roll, 0.55);
  } else if (style === 'w_nose') {
    if (pose.leftVis > 0.05) pushBlob((lUnder.x + lApple.x) * 0.5, (lUnder.y + lApple.y) * 0.5, fw * 0.135, fw * 0.078, pose.roll + 0.15, 0.82 * pose.leftVis);
    if (pose.rightVis > 0.05) pushBlob((rUnder.x + rApple.x) * 0.5, (rUnder.y + rApple.y) * 0.5, fw * 0.135, fw * 0.078, pose.roll - 0.15, 0.82 * pose.rightVis);
    pushBlob(nose.x, nose.y + fw * 0.035, fw * 0.088, fw * 0.052, pose.roll, 0.65);
  } else if (style === 'lifted') {
    if (pose.leftVis > 0.05) pushBlob((lApple.x + lOuter.x) * 0.5, (lApple.y + lOuter.y) * 0.5 - fw * 0.02, fw * 0.15, fw * 0.065, pose.roll + 0.42, 0.85 * pose.leftVis);
    if (pose.rightVis > 0.05) pushBlob((rApple.x + rOuter.x) * 0.5, (rApple.y + rOuter.y) * 0.5 - fw * 0.02, fw * 0.15, fw * 0.065, pose.roll - 0.42, 0.85 * pose.rightVis);
  } else if (style === 'round') {
    if (pose.leftVis > 0.05) pushBlob((lApple.x + lUnder.x) * 0.5, (lApple.y + lUnder.y) * 0.5, fw * 0.11, fw * 0.10, pose.roll, 0.90 * pose.leftVis);
    if (pose.rightVis > 0.05) pushBlob((rApple.x + rUnder.x) * 0.5, (rApple.y + rUnder.y) * 0.5, fw * 0.11, fw * 0.10, pose.roll, 0.90 * pose.rightVis);
  } else {
    if (pose.leftVis > 0.05) pushBlob(lApple.x, lApple.y, fw * 0.135, fw * 0.092, pose.roll + 0.15, 0.85 * pose.leftVis);
    if (pose.rightVis > 0.05) pushBlob(rApple.x, rApple.y, fw * 0.135, fw * 0.092, pose.roll - 0.15, 0.85 * pose.rightVis);
  }
  return blobs;
}

function buildContourSpec(landmarks, w, h, pose, params) {
  const fw = pose.fw;
  const style = params.contourStyle || 'natural';
  const noseMul = style === 'nose3d' ? 1.28 : style === 'sculpt' ? 1.12 : 0.92;
  const jawMul = style === 'vline' ? 1.32 : style === 'sculpt' ? 1.18 : 0.86;
  const cheekMul = style === 'sculpt' ? 1.30 : style === 'vline' ? 1.0 : 0.84;

  const shadows = [];
  if (pose.leftVis > 0.05) {
    shadows.push({ pts: listPx(landmarks, [55, 193, 122, 196], w, h), sigma: fw * 0.030, w: 0.48 * noseMul * pose.leftVis });
    shadows.push({ pts: listPx(landmarks, [198, 209], w, h), sigma: fw * 0.025, w: 0.36 * noseMul * pose.leftVis });
    shadows.push({ pts: listPx(landmarks, [234, 147, 213, 192], w, h), sigma: fw * 0.072, w: 0.45 * cheekMul * pose.leftVis });
    shadows.push({ pts: listPx(landmarks, [172, 136, 150, 149], w, h), sigma: fw * 0.068, w: 0.52 * jawMul * pose.leftVis });
    shadows.push({ pts: listPx(landmarks, [54, 103], w, h), sigma: fw * 0.068, w: 0.30 * cheekMul * pose.leftVis });
  }
  if (pose.rightVis > 0.05) {
    shadows.push({ pts: listPx(landmarks, [285, 417, 351, 419], w, h), sigma: fw * 0.030, w: 0.48 * noseMul * pose.rightVis });
    shadows.push({ pts: listPx(landmarks, [420, 429], w, h), sigma: fw * 0.025, w: 0.36 * noseMul * pose.rightVis });
    shadows.push({ pts: listPx(landmarks, [454, 376, 433, 416], w, h), sigma: fw * 0.072, w: 0.45 * cheekMul * pose.rightVis });
    shadows.push({ pts: listPx(landmarks, [397, 365, 379, 378], w, h), sigma: fw * 0.068, w: 0.52 * jawMul * pose.rightVis });
    shadows.push({ pts: listPx(landmarks, [284, 332], w, h), sigma: fw * 0.068, w: 0.30 * cheekMul * pose.rightVis });
  }
  shadows.push({ pts: listPx(landmarks, [2, 97, 326], w, h), sigma: fw * 0.026, w: 0.28 * noseMul });

  // Sống mũi '!' kiểu Xingtu + tam giác rãnh lệ làm đầy mặt + trán/cằm
  const noseTip = toPx(landmarks, 4, w, h);
  const forehead = toPx(landmarks, 151, w, h);
  const cupid = toPx(landmarks, 0, w, h);
  const chin = toPx(landmarks, 199, w, h);
  const lMidFace = toPx(landmarks, 118, w, h);
  const rMidFace = toPx(landmarks, 347, w, h);

  const highlights = {
    noseBeam: { pts: listPx(landmarks, [168, 6, 197, 195], w, h), sigma: fw * 0.021, w: 0.82 * noseMul },
    dots: [
      { x: noseTip.x, y: noseTip.y, sigma: fw * 0.024, w: 0.85 * noseMul },
      { x: forehead.x, y: forehead.y, sigma: fw * 0.088, w: 0.42 },
      { x: cupid.x, y: cupid.y, sigma: fw * 0.022, w: 0.42 },
      { x: chin.x, y: chin.y, sigma: fw * 0.048, w: 0.42 },
      ...(pose.leftVis > 0.15 ? [{ x: lMidFace.x, y: lMidFace.y, sigma: fw * 0.072, w: 0.46 * pose.leftVis }] : []),
      ...(pose.rightVis > 0.15 ? [{ x: rMidFace.x, y: rMidFace.y, sigma: fw * 0.072, w: 0.46 * pose.rightVis }] : [])
    ]
  };
  return { shadows, highlights };
}

function buildEyeshadowPolys(landmarks, w, h, pose) {
  const makeSide = (upperIdx, lowerIdx, browIdx, vis) => {
    if (vis <= 0.05) return null;
    const upperPts = listPx(landmarks, upperIdx, w, h);
    const lowerPts = listPx(landmarks, lowerIdx, w, h);
    const browPts = listPx(landmarks, browIdx, w, h);
    const outer = upperPts[0];
    const inner = upperPts[upperPts.length - 1];
    const eyeW = Math.hypot(inner.x - outer.x, inner.y - outer.y);
    if (eyeW < 5) return null;

    const creasePts = upperPts.map((u, i) => {
      const bIdx = Math.min(browPts.length - 1, Math.round((i / (upperPts.length - 1)) * (browPts.length - 1)));
      const b = browPts[bIdx];
      return { x: u.x + (b.x - u.x) * 0.46, y: u.y + (b.y - u.y) * 0.46 };
    });
    const tailExt = {
      x: outer.x + (outer.x - inner.x) * 0.20,
      y: outer.y + (outer.y - inner.y) * 0.20 - eyeW * 0.05
    };
    const midU = upperPts[Math.floor(upperPts.length / 2)];
    const midC = creasePts[Math.floor(creasePts.length / 2)];
    const lowerOuter = lowerPts.slice(Math.floor(lowerPts.length * 0.56));

    return {
      eyeW,
      vis,
      lidPoly: [tailExt, ...creasePts, ...upperPts.slice().reverse()],
      outer,
      lowerOuter,
      shimmerCenter: { x: (midU.x + midC.x) * 0.5, y: (midU.y + midC.y) * 0.5 }
    };
  };

  return [
    makeSide(LEFT_EYE_UPPER, LEFT_EYE_LOWER, LEFT_BROW_LOWER, pose.leftVis),
    makeSide(RIGHT_EYE_UPPER, RIGHT_EYE_LOWER, RIGHT_BROW_LOWER, pose.rightVis)
  ].filter(Boolean);
}

function buildAegyoCurves(landmarks, w, h, pose, style) {
  const depth = style === 'deep' ? 1.18 : style === 'pearl' ? 1.05 : 0.92;
  const downX = -pose.sinR;
  const downY = pose.cosR;

  const makeSide = (upperIdx, lowerIdx, vis) => {
    if (vis <= 0.05) return null;
    const upper = listPx(landmarks, upperIdx, w, h);
    const lower = listPx(landmarks, lowerIdx, w, h);
    const eyeW = Math.hypot(upper[upper.length - 1].x - upper[0].x, upper[upper.length - 1].y - upper[0].y);
    if (eyeW < 5) return null;

    const puffCurve = [];
    const creaseCurve = [];
    for (let i = 1; i < lower.length - 1; i++) {
      const t = i / (lower.length - 1);
      const bell = Math.pow(Math.sin(t * Math.PI), 1.4);
      const pOff = eyeW * (0.026 + 0.058 * bell) * depth;
      const cOff = eyeW * (0.095 + 0.048 * bell) * depth;
      puffCurve.push({ x: lower[i].x + downX * pOff, y: lower[i].y + downY * pOff });
      creaseCurve.push({ x: lower[i].x + downX * cOff, y: lower[i].y + downY * cOff });
    }
    return { eyeW, vis, puffCurve, creaseCurve };
  };

  return [
    makeSide(LEFT_EYE_UPPER, LEFT_EYE_LOWER, pose.leftVis),
    makeSide(RIGHT_EYE_UPPER, RIGHT_EYE_LOWER, pose.rightVis)
  ].filter(Boolean);
}

// ============================================================================
// 7. BỘ RENDER PER-FACE OKLAB (LOẠI BỎ 100% LEM MẮT / LEM RĂNG / LEM TÓC)
// ============================================================================

function renderFaceOklabMakeup(canvas, ctx, landmarks, params) {
  const w = canvas.width;
  const h = canvas.height;
  const pose = computeFacePose(landmarks, w, h);
  const fw = pose.fw;
  if (fw < 8) return;

  const master = clamp((params.masterIntensity ?? 100) / 100, 0, 1);
  if (master <= 0) return;

  const oval = listPx(landmarks, FACE_OVAL, w, h);
  const faceBox = polyBounds(oval, fw * 0.12, w, h);
  if (faceBox.w < 6 || faceBox.h < 6) return;

  const imgData = ctx.getImageData(faceBox.x, faceBox.y, faceBox.w, faceBox.h);
  const px = imgData.data;

  // Đọc mẫu màu da tham chiếu ngay trong faceBox để tránh copy toàn bộ canvas lớn
  const refSkin = sampleMedianSkinOklab(px, faceBox, w, h, landmarks, pose);

  // Tỷ lệ tính mask trơn (tối đa 560px cho mặt lớn để giữ tốc độ 4K siêu nhanh)
  const bw = faceBox.w;
  const bh = faceBox.h;
  const mScale = Math.min(1, 560 / Math.max(bw, bh));
  const mw = Math.max(8, Math.round(bw * mScale));
  const mh = Math.max(8, Math.round(bh * mScale));

  const lEyePoly = listPx(landmarks, [...LEFT_EYE_UPPER, ...LEFT_EYE_LOWER.slice(1, -1)], w, h);
  const rEyePoly = listPx(landmarks, [...RIGHT_EYE_UPPER, ...RIGHT_EYE_LOWER.slice(1, -1)], w, h);
  const lBrowPoly = listPx(landmarks, LEFT_BROW_POLY, w, h);
  const rBrowPoly = listPx(landmarks, RIGHT_BROW_POLY, w, h);
  const outerLipPts = listPx(landmarks, OUTER_LIP, w, h);
  const innerMouthPts = listPx(landmarks, INNER_MOUTH, w, h);

  const faceOvalRaw = rasterizePolysAlpha(mw, mh, faceBox.x, faceBox.y, [oval], mScale);
  const faceOvalMask = gaussianBlurFloat(faceOvalRaw, mw, mh, Math.max(1.2, fw * mScale * 0.032));

  const eyeProtectRaw = rasterizePolysAlpha(mw, mh, faceBox.x, faceBox.y, [lEyePoly, rEyePoly], mScale);
  const eyeProtectMask = gaussianBlurFloat(eyeProtectRaw, mw, mh, Math.max(1.0, fw * mScale * 0.012));

  const browProtectRaw = rasterizePolysAlpha(mw, mh, faceBox.x, faceBox.y, [lBrowPoly, rBrowPoly], mScale);
  const browProtectMask = gaussianBlurFloat(browProtectRaw, mw, mh, Math.max(1.0, fw * mScale * 0.012));

  const lipProtectRaw = rasterizePolysAlpha(mw, mh, faceBox.x, faceBox.y, [outerLipPts], mScale);
  const lipProtectMask = gaussianBlurFloat(lipProtectRaw, mw, mh, Math.max(1.2, fw * mScale * 0.025));

  // Mặt nạ phấn mắt (nếu bật)
  const shadowPct = clamp(((params.shadowIntensity || 0) / 100) * master, 0, 1);
  const shimmerPct = clamp(((params.shadowShimmer || 0) / 100) * master, 0, 1);
  const shadowSides = (shadowPct > 0 || shimmerPct > 0) ? buildEyeshadowPolys(landmarks, w, h, pose) : [];
  const palette = MAKEUP_PALETTES.shadowPalettes.find((p) => p.id === params.shadowPalette)
    || MAKEUP_PALETTES.shadowPalettes[0];
  const shadowBaseLab = hexToOklab(palette.base);
  const shadowCreaseLab = hexToOklab(palette.crease);
  const shadowMask = shadowSides.length
    ? gaussianBlurFloat(
      rasterizePolysAlpha(mw, mh, faceBox.x, faceBox.y, shadowSides.map((s) => s.lidPoly), mScale),
      mw, mh, Math.max(1.5, fw * mScale * 0.024)
    )
    : null;

  // Các thông số cấu hình hiệu ứng
  const contourShadowPct = clamp(((params.contourShadow || 0) / 100) * master, 0, 1);
  const contourHiPct = clamp(((params.contourHighlight || 0) / 100) * master, 0, 1);
  const contourSpec = (contourShadowPct > 0 || contourHiPct > 0) ? buildContourSpec(landmarks, w, h, pose, params) : null;

  const blushPct = clamp(((params.blushIntensity || 0) / 100) * master, 0, 1);
  const blushBlobs = blushPct > 0 ? buildBlushField(landmarks, w, h, pose, params) : [];
  const blushLab = hexToOklab(params.blushColor || '#eb7b88');

  const aegyoPct = clamp(((params.aegyoIntensity || 0) / 100) * master, 0, 1);
  const aegyoCurves = aegyoPct > 0 ? buildAegyoCurves(landmarks, w, h, pose, params.aegyoStyle || 'natural') : [];
  const aegyoTintLab = hexToOklab(params.aegyoStyle === 'peach' ? '#f5a8aa' : '#fff5ea');

  // Bước A: Áp dụng Khối + Má hồng + Phấn mắt + Bọng mắt trên vùng faceBox trong Oklab
  const hasFacePixelsWork = contourShadowPct > 0 || contourHiPct > 0 || blushPct > 0 || shadowPct > 0 || shimmerPct > 0 || aegyoPct > 0;
  if (hasFacePixelsWork) {
    for (let ly = 0; ly < bh; ly++) {
      const my = ly * mScale;
      const gx = faceBox.x;
      const gy = faceBox.y + ly;
      for (let lx = 0; lx < bw; lx++) {
        const mx = lx * mScale;
        const fOval = sampleBilinearFloat(faceOvalMask, mw, mh, mx, my);
        if (fOval < 0.01 && !shadowSides.length) continue;

        const eyeP = sampleBilinearFloat(eyeProtectMask, mw, mh, mx, my);
        const browP = sampleBilinearFloat(browProtectMask, mw, mh, mx, my);
        const protectEye = 1 - eyeP;
        if (protectEye <= 0.01) continue;

        const off = (ly * bw + lx) * 4;
        const lab = srgbToOklab(px[off], px[off + 1], px[off + 2]);
        const dL = Math.abs(lab.L - refSkin.L);
        const dC = Math.hypot(lab.a - refSkin.a, lab.b - refSkin.b);
        const skinConf = Math.exp(-0.5 * ((dL / 0.28) ** 2 + (dC / 0.095) ** 2));

        const x = gx + lx;
        const y = gy;
        let outL = lab.L;
        let outA = lab.a;
        let outB = lab.b;
        let modified = false;

        // 1. Tạo khối & Highlight
        if (contourSpec && fOval > 0.01 && skinConf > 0.05) {
          const baseGate = fOval * skinConf * protectEye * (1 - browP);
          if (contourShadowPct > 0 && baseGate > 0.01) {
            let sw = 0;
            for (const s of contourSpec.shadows) {
              sw = Math.max(sw, s.w * evalPolylineGaussian(x, y, s.pts, s.sigma));
            }
            const eff = clamp(sw * contourShadowPct * baseGate, 0, 1);
            if (eff > 0.004) {
              outL -= 0.072 * eff;
              const calm = 1 - 0.08 * eff;
              outA *= calm;
              outB *= calm;
              modified = true;
            }
          }
          if (contourHiPct > 0 && baseGate > 0.01) {
            let hw = contourSpec.highlights.noseBeam.w * evalPolylineGaussian(
              x, y, contourSpec.highlights.noseBeam.pts, contourSpec.highlights.noseBeam.sigma
            );
            for (const d of contourSpec.highlights.dots) {
              const distSq = (x - d.x) ** 2 + (y - d.y) ** 2;
              hw = Math.max(hw, d.w * Math.exp(-distSq / (2 * d.sigma * d.sigma)));
            }
            const eff = clamp(hw * contourHiPct * baseGate, 0, 1);
            if (eff > 0.004) {
              outL += (1 - outL) * 0.16 * eff;
              modified = true;
            }
          }
        }

        // 2. Má hồng (lớp sắc tố trong veo, không làm xỉn da)
        if (blushBlobs.length && fOval > 0.01 && skinConf > 0.05) {
          const lipP = sampleBilinearFloat(lipProtectMask, mw, mh, mx, my);
          const gate = fOval * skinConf * protectEye * (1 - browP) * (1 - lipP);
          if (gate > 0.01) {
            let bwAcc = 0;
            for (const b of blushBlobs) {
              const v = b.a * evalEllipticalGaussian(x, y, b.x, b.y, b.rx, b.ry, b.cosA, b.sinA);
              bwAcc = 1 - (1 - bwAcc) * (1 - v);
            }
            const eff = clamp(bwAcc * blushPct * gate * 0.56, 0, 0.72);
            if (eff > 0.004) {
              outA += (blushLab.a - outA) * eff;
              outB += (blushLab.b - outB) * eff;
              outL += 0.012 * eff;
              modified = true;
            }
          }
        }

        // 3. Phấn mắt & Nhũ mắt (khóa chặt 100% ngoài tròng mắt & lông mày)
        if (shadowMask && (1 - browP) > 0.05) {
          const sMaskVal = sampleBilinearFloat(shadowMask, mw, mh, mx, my) * protectEye * (1 - browP) * (0.35 + 0.65 * skinConf);
          if (sMaskVal > 0.01) {
            let outerWeight = 0;
            let shimmerGlow = 0;
            let sideVisMax = 0;
            for (const s of shadowSides) {
              sideVisMax = Math.max(sideVisMax, s.vis);
              const dOutSq = (x - s.outer.x) ** 2 + (y - s.outer.y) ** 2;
              outerWeight = Math.max(outerWeight, Math.exp(-dOutSq / (2 * (s.eyeW * 0.34) ** 2)));
              if (shimmerPct > 0) {
                const dShimSq = (x - s.shimmerCenter.x) ** 2 + (y - s.shimmerCenter.y) ** 2;
                shimmerGlow = Math.max(shimmerGlow, s.vis * Math.exp(-dShimSq / (2 * (s.eyeW * 0.22) ** 2)));
              }
            }
            if (shadowPct > 0) {
              const eff = clamp(sMaskVal * shadowPct * sideVisMax * 0.52, 0, 0.72);
              const tgtA = shadowBaseLab.a + (shadowCreaseLab.a - shadowBaseLab.a) * outerWeight;
              const tgtB = shadowBaseLab.b + (shadowCreaseLab.b - shadowBaseLab.b) * outerWeight;
              const tgtL = shadowBaseLab.L + (shadowCreaseLab.L - shadowBaseLab.L) * outerWeight;
              outA += (tgtA - outA) * eff;
              outB += (tgtB - outB) * eff;
              outL += (tgtL - outL) * eff * 0.35;
              modified = true;
            }
            if (shimmerGlow > 0.01 && shimmerPct > 0) {
              const seff = clamp(shimmerGlow * shimmerPct * protectEye * (1 - browP) * 0.55, 0, 0.75);
              outL += (1 - outL) * 0.26 * seff;
              modified = true;
            }
          }
        }

        // 4. Bọng mắt cười Aegyo-sal (sát mi dưới, không bọng phồng mệt mỏi)
        if (aegyoCurves.length && skinConf > 0.05) {
          const gate = protectEye * (1 - browP) * skinConf;
          if (gate > 0.01) {
            let puffW = 0;
            let creaseW = 0;
            for (const c of aegyoCurves) {
              puffW = Math.max(puffW, c.vis * evalPolylineGaussian(x, y, c.puffCurve, c.eyeW * 0.042));
              creaseW = Math.max(creaseW, c.vis * evalPolylineGaussian(x, y, c.creaseCurve, c.eyeW * 0.020));
            }
            const hiEff = clamp(puffW * aegyoPct * gate * (params.aegyoStyle === 'pearl' ? 0.85 : 0.65), 0, 1);
            const shEff = clamp(creaseW * aegyoPct * gate * (params.aegyoStyle === 'deep' ? 0.85 : 0.62), 0, 1);
            if (hiEff > 0.004) {
              outL += (1 - outL) * 0.16 * hiEff;
              outA += (aegyoTintLab.a - outA) * hiEff * 0.25;
              outB += (aegyoTintLab.b - outB) * hiEff * 0.25;
              modified = true;
            }
            if (shEff > 0.004) {
              outL -= 0.048 * shEff;
              modified = true;
            }
          }
        }

        if (modified) {
          const [nr, ng, nb] = oklabToSrgb(clamp(outL, 0.01, 0.99), outA, outB);
          px[off] = nr;
          px[off + 1] = ng;
          px[off + 2] = nb;
        }
      }
    }
  }

  // Bước B: Tàn nhang tự nhiên (khóa da + tránh mắt/lông mày/môi)
  const frecklePct = clamp(((params.freckleIntensity || 0) / 100) * master, 0, 1);
  if (frecklePct > 0) {
    const fPoints = generateFrecklePoints(landmarks, w, h, params.freckleStyle || 'sunkissed');
    const visWeight = Math.max(pose.leftVis, pose.rightVis);
    for (const fp of fPoints) {
      const rx = Math.max(1, Math.ceil(fp.rx * 1.4));
      const ry = Math.max(1, Math.ceil(fp.ry * 1.4));
      const x1 = Math.max(faceBox.x, Math.floor(fp.x - rx));
      const y1 = Math.max(faceBox.y, Math.floor(fp.y - ry));
      const x2 = Math.min(faceBox.x + bw - 1, Math.ceil(fp.x + rx));
      const y2 = Math.min(faceBox.y + bh - 1, Math.ceil(fp.y + ry));
      const cosA = Math.cos(fp.angle);
      const sinA = Math.sin(fp.angle);

      for (let y = y1; y <= y2; y++) {
        for (let x = x1; x <= x2; x++) {
          const g = evalEllipticalGaussian(x, y, fp.x, fp.y, Math.max(0.7, fp.rx * 0.65), Math.max(0.7, fp.ry * 0.65), cosA, sinA);
          if (g < 0.05) continue;
          const mx = (x - faceBox.x) * mScale;
          const my = (y - faceBox.y) * mScale;
          const maskGate = (1 - sampleBilinearFloat(eyeProtectMask, mw, mh, mx, my))
            * (1 - sampleBilinearFloat(browProtectMask, mw, mh, mx, my))
            * (1 - sampleBilinearFloat(lipProtectMask, mw, mh, mx, my));
          if (maskGate < 0.1) continue;

          const off = ((y - faceBox.y) * bw + (x - faceBox.x)) * 4;
          const lab = srgbToOklab(px[off], px[off + 1], px[off + 2]);
          const dL = Math.abs(lab.L - refSkin.L);
          const dC = Math.hypot(lab.a - refSkin.a, lab.b - refSkin.b);
          const skinConf = Math.exp(-0.5 * ((dL / 0.25) ** 2 + (dC / 0.09) ** 2));
          const eff = clamp(g * fp.alpha * frecklePct * visWeight * maskGate * skinConf * 0.72, 0, 0.88);
          if (eff < 0.01) continue;
          const [nr, ng, nb] = oklabToSrgb(clamp(lab.L - 0.11 * eff, 0.02, 0.98), lab.a + 0.014 * eff, lab.b + 0.016 * eff);
          px[off] = nr;
          px[off + 1] = ng;
          px[off + 2] = nb;
        }
      }
    }
  }

  // Bước C: Son môi Oklab độ phân giải đầy đủ trên lipBox + Chặn răng tuyệt đối
  const lipPct = clamp(((params.lipIntensity || 0) / 100) * master, 0, 1);
  if (lipPct > 0) {
    const lipW = Math.hypot(outerLipPts[10].x - outerLipPts[0].x, outerLipPts[10].y - outerLipPts[0].y);
    if (lipW >= 6) {
      const lBox = polyBounds(outerLipPts, lipW * 0.14, faceBox.x + bw, faceBox.y + bh);
      // Cắt chặt trong vùng faceBox
      const lx0 = Math.max(faceBox.x, lBox.x);
      const ly0 = Math.max(faceBox.y, lBox.y);
      const lx1 = Math.min(faceBox.x + bw, lBox.x + lBox.w);
      const ly1 = Math.min(faceBox.y + bh, lBox.y + lBox.h);
      const lw = lx1 - lx0;
      const lh = ly1 - ly0;

      if (lw >= 4 && lh >= 4) {
        const finish = params.lipFinish || 'matte';
        const targetLab = hexToOklab(params.lipColor || '#c94b2d');

        // Blur outer lip và inner mouth RIÊNG BIỆT để sắc son không lem vào răng khi mở miệng
        const outerRaw = rasterizePolysAlpha(lw, lh, lx0, ly0, [outerLipPts], 1);
        const outerBlur = gaussianBlurFloat(outerRaw, lw, lh, Math.max(0.8, lipW * (finish === 'glossy' ? 0.014 : 0.022)));
        const innerRaw = rasterizePolysAlpha(lw, lh, lx0, ly0, [innerMouthPts], 1);
        const innerBlur = gaussianBlurFloat(innerRaw, lw, lh, Math.max(0.6, lipW * 0.010));

        const origLGrid = new Float32Array(lw * lh);
        const lipLs = [];
        for (let y = 0; y < lh; y++) {
          for (let x = 0; x < lw; x++) {
            const off = ((ly0 - faceBox.y + y) * bw + (lx0 - faceBox.x + x)) * 4;
            const lab = srgbToOklab(px[off], px[off + 1], px[off + 2]);
            origLGrid[y * lw + x] = lab.L;
            const mVal = outerBlur[y * lw + x] * (1 - innerBlur[y * lw + x]);
            if (mVal > 0.65 && lab.L > 0.18) lipLs.push(lab.L);
          }
        }
        const smoothLGrid = gaussianBlurFloat(origLGrid, lw, lh, Math.max(1.2, lipW * 0.042));
        const lipMedL = lipLs.length ? lipLs.sort((a, b) => a - b)[Math.floor(lipLs.length / 2)] : 0.55;

        const lowerBulge = toPx(landmarks, 17, w, h);
        const innerLowerMid = toPx(landmarks, 14, w, h);
        const ridgeX = (lowerBulge.x + innerLowerMid.x) * 0.5;
        const ridgeY = (lowerBulge.y + innerLowerMid.y) * 0.5;
        const lipRoll = Math.atan2(outerLipPts[10].y - outerLipPts[0].y, outerLipPts[10].x - outerLipPts[0].x);
        const cosLR = Math.cos(lipRoll);
        const sinLR = Math.sin(lipRoll);

        for (let y = 0; y < lh; y++) {
          const gy = ly0 + y;
          for (let x = 0; x < lw; x++) {
            const idx = y * lw + x;
            let mAlpha = outerBlur[idx] * (1 - innerBlur[idx]);
            if (mAlpha < 0.01) continue;

            const off = ((gy - faceBox.y) * bw + (lx0 + x - faceBox.x)) * 4;
            const lab = srgbToOklab(px[off], px[off + 1], px[off + 2]);

            // Khóa răng trắng & khoang miệng tối ở cấp độ từng pixel
            const chroma = Math.hypot(lab.a, lab.b);
            if ((chroma < 0.032 && lab.L > lipMedL + 0.055) || lab.L < 0.16) continue;

            let eff = mAlpha * lipPct * (finish === 'matte' ? 0.84 : 0.80);
            if (finish === 'ombre') {
              const gx = lx0 + x;
              const dInner = Math.sqrt(distSqToPolyline(gx, gy, innerMouthPts, true));
              const dOuter = Math.sqrt(distSqToPolyline(gx, gy, outerLipPts, true));
              const ratio = dOuter / (dInner + dOuter + 1e-4);
              eff *= smoothstep(0.08, 0.72, ratio);
            }

            let [nr, ng, nb] = blendLipOklabPixel(
              px[off], px[off + 1], px[off + 2],
              smoothLGrid[idx], targetLab, eff, finish
            );

            // Lớp bóng gương căng mọng bám theo gợn vân môi dưới
            if (finish === 'glossy' && mAlpha > 0.4) {
              const gx = lx0 + x;
              const dx = gx - ridgeX;
              const dy = gy - ridgeY;
              const u = dx * cosLR + dy * sinLR;
              const v = -dx * sinLR + dy * cosLR;
              const ridge = Math.exp(-0.5 * ((u / (lipW * 0.24)) ** 2 + (v / (lipW * 0.048)) ** 2));
              const crest = clamp((lab.L - smoothLGrid[idx] + 0.015) / 0.05, 0, 1);
              const spec = ridge * crest * lipPct * mAlpha * 0.55;
              if (spec > 0.02) {
                nr = clamp(Math.round(nr + (255 - nr) * spec), 0, 255);
                ng = clamp(Math.round(ng + (252 - ng) * spec), 0, 255);
                nb = clamp(Math.round(nb + (252 - nb) * spec), 0, 255);
              }
            }
            px[off] = nr;
            px[off + 1] = ng;
            px[off + 2] = nb;
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, faceBox.x, faceBox.y);

  // Bước D: Vẽ hạt nhũ mắt lấp lánh (nếu bật) và Lông mi + Tightline vector sắc nét (cắt ngoài tròng mắt!)
  if ((shimmerPct > 0 || (params.lashIntensity || 0) > 0)) {
    const lEyeHole = lEyePoly;
    const rEyeHole = rEyePoly;
    ctx.save();
    // Khóa clip ngoài vùng tròng mắt để nhũ/lông mi không bao giờ đè vào con ngươi
    ctx.beginPath();
    ctx.rect(faceBox.x, faceBox.y, bw, bh);
    traceSpline(ctx, lEyeHole, true);
    traceSpline(ctx, rEyeHole, true);
    ctx.clip('evenodd');

    if (shimmerPct > 0 && shadowSides.length) {
      for (const s of shadowSides) {
        const rng = createRng(Math.round(s.shimmerCenter.x) ^ 7919);
        for (let i = 0; i < 14; i++) {
          const ang = rng() * Math.PI * 2;
          const r = Math.sqrt(rng()) * s.eyeW * 0.22;
          const pxDot = s.shimmerCenter.x + Math.cos(ang) * r;
          const pyDot = s.shimmerCenter.y + Math.sin(ang) * r * 0.62;
          const rad = clamp(s.eyeW * (0.010 + rng() * 0.012), 0.55, 1.35);
          ctx.fillStyle = rgbaStr('#fffaf0', (0.35 + rng() * 0.50) * shimmerPct * s.vis);
          ctx.beginPath();
          ctx.arc(pxDot, pyDot, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const lashPct = clamp(((params.lashIntensity || 0) / 100) * master, 0, 1);
    if (lashPct > 0) {
      const style = params.lashStyle || 'natural';
      const color = params.lashColor || '#181414';
      const sides = [
        { side: 'left', vis: pose.leftVis, upper: listPx(landmarks, LEFT_EYE_UPPER, w, h), lower: listPx(landmarks, LEFT_EYE_LOWER, w, h) },
        { side: 'right', vis: pose.rightVis, upper: listPx(landmarks, RIGHT_EYE_UPPER, w, h), lower: listPx(landmarks, RIGHT_EYE_LOWER, w, h) }
      ];
      for (const s of sides) {
        if (s.vis <= 0.08) continue;
        const eyeW = Math.hypot(s.upper[s.upper.length - 1].x - s.upper[0].x, s.upper[s.upper.length - 1].y - s.upper[0].y);
        if (eyeW < 6) continue;
        const strands = generateLashStrands(s.upper, s.lower, style, s.side, eyeW, pose.roll);

        // Viền chân mi (Tightline) ôm sát gốc mí trên
        ctx.strokeStyle = rgbaStr(color, 0.45 * lashPct * s.vis);
        ctx.lineWidth = Math.max(0.7, eyeW * (style === 'cateye' ? 0.018 : 0.013));
        ctx.lineCap = 'round';
        ctx.beginPath();
        traceSpline(ctx, s.upper, false);
        ctx.stroke();

        // Sợi mi hình lưỡi nhọn dần về ngọn (tapered filled Bezier blade)
        for (const st of strands) {
          const halfBase = Math.max(0.38, st.width * 0.58);
          const dx = st.x1 - st.x0;
          const dy = st.y1 - st.y0;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;

          const grad = ctx.createLinearGradient(st.x0, st.y0, st.x1, st.y1);
          grad.addColorStop(0, rgbaStr(color, 0.85 * lashPct * s.vis));
          grad.addColorStop(0.60, rgbaStr(color, 0.48 * lashPct * s.vis));
          grad.addColorStop(1, rgbaStr(color, 0.04));

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(st.x0 + nx * halfBase, st.y0 + ny * halfBase);
          ctx.quadraticCurveTo(st.cx + nx * (halfBase * 0.32), st.cy + ny * (halfBase * 0.32), st.x1, st.y1);
          ctx.quadraticCurveTo(st.cx - nx * (halfBase * 0.32), st.cy - ny * (halfBase * 0.32), st.x0 - nx * halfBase, st.y0 - ny * halfBase);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

// ============================================================================
// 8. CỔNG CHÍNH ÁP DỤNG MAKEUP TOÀN DIỆN LÊN CANVAS
// ============================================================================

export async function applyMakeupToCanvas(canvas, makeupParams, options = {}) {
  const params = { ...DEFAULT_MAKEUP_PARAMS, ...(makeupParams || {}) };
  if (!hasActiveMakeup(params)) {
    return { applied: false, faceCount: options.precomputedFaces?.length || 0, faces: options.precomputedFaces || [] };
  }

  let faces = options.precomputedFaces;
  if (!Array.isArray(faces)) {
    faces = await detectFacesForImage(canvas, options.sourceKey || null);
  }
  if (!faces?.length) {
    return { applied: false, faceCount: 0, faces: [] };
  }

  const w = canvas.width;
  const h = canvas.height;
  let workingFaces = faces;

  if ((params.headSize || 0) !== 0) {
    warpHeadSizeCanvas(canvas, faces, params.headSize);
    workingFaces = faces.map((f) => transformFaceLandmarks(f, w, h, params.headSize));
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  for (const landmarks of workingFaces) {
    renderFaceOklabMakeup(canvas, ctx, landmarks, params);
  }

  return { applied: true, faceCount: workingFaces.length, faces: workingFaces };
}
