// Nhân xử lý màu 3D LUT & Làm đẹp da kiểu Hypic / Meitu / Xingtu bằng GPU WebGL2
// Tái sử dụng 1 ngữ cảnh WebGL2 duy nhất để xử lý mượt 100+ ảnh 4K không rò rỉ bộ nhớ.

export const DEFAULT_EDIT_PARAMS = Object.freeze({
  lutId: '',            // '' = Không dùng LUT
  lutIntensity: 80,     // 0 .. 100 (%)
  // Làm đẹp da (tham khảo Hypic / Xingtu / Meitu)
  skinEven: 0,          // 0 .. 100: Đều màu da (khử loang đỏ/vàng, đều sắc độ da)
  skinSmooth: 0,        // 0 .. 100: Mịn da giữ chi tiết mắt/tóc (Surface Bilateral)
  skinWhite: 0,         // 0 .. 100: Làm trắng sáng da (nâng sáng riêng vùng da)
  skinTone: 0,          // -50 .. +50: Sắc da (- = Trắng sứ lạnh Xingtu, + = Trắng hồng đào Meitu)
  antiShine: 0,         // 0 .. 100: Khử bóng dầu trán/mũi dưới đèn flash
  // Chỉnh màu cơ bản
  exposure: 0,          // -50 .. +50: Độ sáng
  contrast: 0,          // -50 .. +50: Tương phản
  highlights: 0,        // -50 .. +50: Vùng sáng (kéo âm để cứu cháy áo lễ/váy cưới trắng)
  shadows: 0,           // -50 .. +50: Vùng tối (kéo dương để mở chi tiết góc tối)
  saturation: 0,        // -50 .. +50: Độ tươi màu (Vibrance-aware)
  warmth: 0             // -50 .. +50: Nhiệt độ màu Ấm / Lạnh
});

export const BEAUTY_PRESETS = [
  {
    id: 'none',
    label: 'Gốc (Tắt)',
    values: { skinEven: 0, skinSmooth: 0, skinWhite: 0, skinTone: 0, antiShine: 0 }
  },
  {
    id: 'natural',
    label: '✨ Tự nhiên',
    values: { skinEven: 48, skinSmooth: 32, skinWhite: 26, skinTone: 10, antiShine: 28 }
  },
  {
    id: 'meitu_pink',
    label: '🌸 Trắng hồng Meitu',
    values: { skinEven: 62, skinSmooth: 52, skinWhite: 50, skinTone: 24, antiShine: 38 }
  },
  {
    id: 'xingtu_ivory',
    label: '❄️ Trắng sứ Xingtu',
    values: { skinEven: 68, skinSmooth: 46, skinWhite: 58, skinTone: -14, antiShine: 42 }
  },
  {
    id: 'church_fix',
    label: '🕯️ Khử da đèn vàng',
    values: { skinEven: 58, skinSmooth: 36, skinWhite: 38, skinTone: -8, antiShine: 30, warmth: -16, shadows: 16 }
  }
];

export const LUT_CATEGORIES = [
  { id: 'all', label: 'Tất cả' },
  { id: 'fav', label: '❤️ Yêu thích' },
  { id: 'portrait', label: '🌸 Chân dung & Trong' },
  { id: 'warm', label: '☕ Cafe & Ấm dịu' },
  { id: 'film', label: '🎞️ Film & Cảnh' },
  { id: 'cinema', label: '🎬 Điện ảnh' },
  { id: 'log', label: '📹 Hệ LOG' }
];

export function hasActivePhotoEdits(params) {
  if (!params) return false;
  if (params.lutId && (params.lutIntensity ?? 80) > 0) return true;
  return (
    (params.skinEven || 0) > 0 ||
    (params.skinSmooth || 0) > 0 ||
    (params.skinWhite || 0) > 0 ||
    (params.skinTone || 0) !== 0 ||
    (params.antiShine || 0) > 0 ||
    (params.exposure || 0) !== 0 ||
    (params.contrast || 0) !== 0 ||
    (params.highlights || 0) !== 0 ||
    (params.shadows || 0) !== 0 ||
    (params.saturation || 0) !== 0 ||
    (params.warmth || 0) !== 0
  );
}

// --- Quản lý danh sách LUT & bộ nhớ đệm 3D LUT ---
let lutCatalogCache = null;
let meituCatalogCache = null;
const lutDataCache = new Map(); // lutId -> { size: number, rgba: Uint8Array }
const customLuts = new Map();   // lutId -> { id, name, category, size, rgba, colors }

export async function loadLutCatalog() {
  if (lutCatalogCache) return lutCatalogCache;
  const res = await fetch('./assets/luts/manifest.json');
  if (!res.ok) throw new Error('Không tải được danh mục LUT màu');
  lutCatalogCache = await res.json();
  return lutCatalogCache;
}

export async function loadMeituCatalog() {
  if (meituCatalogCache) return meituCatalogCache;
  const res = await fetch('./assets/luts/meitu-final/manifest.json');
  if (!res.ok) throw new Error('Không tải được danh mục Màu Meitu');
  const catalog = await res.json();
  if (!Array.isArray(catalog?.categories) || !Array.isArray(catalog?.items)) {
    throw new Error('Danh mục Màu Meitu không hợp lệ');
  }
  meituCatalogCache = catalog;
  return meituCatalogCache;
}

export function getMeituCatalog() {
  return meituCatalogCache;
}

export function getAllAvailableLuts() {
  const base = lutCatalogCache || [];
  return [...customLuts.values(), ...base];
}

export async function getLut3DData(lutId) {
  if (!lutId) return null;
  if (lutDataCache.has(lutId)) return lutDataCache.get(lutId);
  if (customLuts.has(lutId)) {
    const c = customLuts.get(lutId);
    const data = { size: c.size, rgba: c.rgba };
    lutDataCache.set(lutId, data);
    return data;
  }

  const catalog = lutId.startsWith('meitu_fixed_')
    ? (await loadMeituCatalog()).items
    : await loadLutCatalog();
  const entry = catalog.find((it) => it.id === lutId);
  if (!entry) return null;

  const img = await decodeImg(`./assets/luts/${entry.file}`);
  const c = document.createElement('canvas');
  c.width = entry.size;
  c.height = entry.size * entry.size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const out = { size: entry.size, rgba: new Uint8Array(data.buffer.slice(0)) };
  c.width = 1;
  c.height = 1;
  lutDataCache.set(lutId, out);
  return out;
}

// Đọc file .cube người dùng tự tải thêm từ máy tính / điện thoại
export function parseCubeFileText(text, fileName = 'Custom LUT') {
  const lines = text.split(/\r?\n/);
  let size = 0;
  let dMin = [0, 0, 0];
  let dMax = [1, 1, 1];
  const rgba = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const up = line.toUpperCase();
    if (up.startsWith('TITLE')) continue;
    if (up.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    if (up.startsWith('DOMAIN_MIN')) {
      dMin = line.split(/\s+/).slice(1, 4).map(Number);
      continue;
    }
    if (up.startsWith('DOMAIN_MAX')) {
      dMax = line.split(/\s+/).slice(1, 4).map(Number);
      continue;
    }
    if (/^[A-Z_]/.test(up)) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = (parseFloat(parts[0]) - dMin[0]) / (dMax[0] - dMin[0] || 1);
      const g = (parseFloat(parts[1]) - dMin[1]) / (dMax[1] - dMin[1] || 1);
      const b = (parseFloat(parts[2]) - dMin[2]) / (dMax[2] - dMin[2] || 1);
      rgba.push(
        Math.max(0, Math.min(255, Math.round(r * 255))),
        Math.max(0, Math.min(255, Math.round(g * 255))),
        Math.max(0, Math.min(255, Math.round(b * 255))),
        255
      );
    }
  }

  const expected = size * size * size * 4;
  if (!size || rgba.length < expected) {
    throw new Error('File .cube không hợp lệ hoặc không phải 3D LUT chuẩn');
  }

  const bytes = new Uint8Array(rgba.slice(0, expected));
  const sampleHex = (r01, g01, b01) => {
    const ri = Math.round(r01 * (size - 1));
    const gi = Math.round(g01 * (size - 1));
    const bi = Math.round(b01 * (size - 1));
    const idx = (bi * size * size + gi * size + ri) * 4;
    const h = (n) => n.toString(16).padStart(2, '0');
    return `#${h(bytes[idx])}${h(bytes[idx + 1])}${h(bytes[idx + 2])}`;
  };

  const cleanName = fileName.replace(/\.cube$/i, '').trim() || 'LUT Tùy chỉnh';
  const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item = {
    id,
    name: `★ ${cleanName}`,
    category: 'portrait',
    size,
    rgba: bytes,
    colors: [
      sampleHex(0.88, 0.72, 0.64),
      sampleHex(0.35, 0.62, 0.78),
      sampleHex(0.18, 0.16, 0.20)
    ]
  };
  customLuts.set(id, item);
  lutDataCache.set(id, { size, rgba: bytes });
  return item;
}

function decodeImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không đọc được tài nguyên: ${url}`));
    img.src = url;
  });
}

// --- WebGL2 Shader Pipeline (Chỉnh màu + Đều màu/Mịn/Trắng da Hypic-Meitu + 3D LUT) ---
const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  // Lật trục Y để khớp tọa độ ảnh HTML
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const fragmentSource = (video) => `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform sampler3D u_lut;
uniform vec2 u_texelSize;      // (1/W, 1/H)
uniform float u_radiusScale;   // Tỷ lệ bán kính theo độ phân giải (giúp ảnh 4K mịn giống hệt bản xem trước)

uniform float u_skinEven;      // 0..1
uniform float u_skinSmooth;    // 0..1
uniform float u_skinWhite;     // 0..1
uniform float u_skinTone;      // -1..+1 (- = lạnh trắng sứ, + = hồng đào)
uniform float u_antiShine;     // 0..1

uniform float u_exposure;      // -1..+1
uniform float u_contrast;      // -1..+1
uniform float u_highlights;    // -1..+1
uniform float u_shadows;       // -1..+1
uniform float u_saturation;    // -1..+1
uniform float u_warmth;        // -1..+1

uniform int u_hasLut;
uniform float u_lutSize;
uniform float u_lutIntensity;  // 0..1
${video?.declarations ?? ''}

// Chuyển đổi RGB <-> YCbCr (không gian chuẩn tách sắc độ da người khỏi độ sáng)
vec3 rgb2ycbcr(vec3 c) {
  float y  =  0.2990 * c.r + 0.5870 * c.g + 0.1140 * c.b;
  float cb = -0.1687 * c.r - 0.3313 * c.g + 0.5000 * c.b + 0.5;
  float cr =  0.5000 * c.r - 0.4187 * c.g - 0.0813 * c.b + 0.5;
  return vec3(y, cb, cr);
}

vec3 ycbcr2rgb(vec3 ycc) {
  float y  = ycc.x;
  float cb = ycc.y - 0.5;
  float cr = ycc.z - 0.5;
  float r = y + 1.4020 * cr;
  float g = y - 0.3441 * cb - 0.7141 * cr;
  float b = y + 1.7720 * cb;
  return clamp(vec3(r, g, b), 0.0, 1.0);
}

// Mặt nạ da mềm (Soft Skin Confidence Mask 0..1) bảo vệ mắt, lông mày, tóc, răng & nền
float computeSkinWeight(vec3 rgb, vec3 ycc) {
  float y = ycc.x;
  float cb = ycc.y * 255.0;
  float cr = ycc.z * 255.0;

  float maxC = max(rgb.r, max(rgb.g, rgb.b));
  float minC = min(rgb.r, min(rgb.g, rgb.b));
  float sat = (maxC - minC) / (maxC + 0.001);

  // Giới hạn mềm vùng sắc độ da Á Đông (cả dưới nắng lẫn dưới đèn vàng nhà thờ)
  float wCb = smoothstep(74.0, 88.0, cb) * (1.0 - smoothstep(120.0, 133.0, cb));
  // Tách nhẹ vùng môi đỏ đậm (cr > 168) để môi không bị làm bợt trắng
  float wCr = smoothstep(131.0, 140.0, cr) * (1.0 - smoothstep(166.0, 178.0, cr));
  // Bảo vệ tóc đen/con ngươi (y thấp) và vùng trắng tinh như áo lễ/tròng mắt (sat thấp hoặc y rất cao)
  float wLum = smoothstep(0.09, 0.20, y) * (1.0 - smoothstep(0.91, 0.985, y));
  float wSat = smoothstep(0.06, 0.15, sat) * (1.0 - smoothstep(0.68, 0.85, sat));
  float wWarm = smoothstep(-0.01, 0.05, rgb.r - rgb.g);

  return clamp(wCb * wCr * wLum * wSat * wWarm, 0.0, 1.0);
}

void main() {
  vec3 orig = texture(u_tex, v_uv).rgb;
  vec3 c = orig;

  // === BƯỚC 1: LÀM ĐẸP DA KIỂU HYPIC / MEITU / XINGTU (chỉ chạy khi có bật thanh làm đẹp) ===
  if (u_skinEven > 0.001 || u_skinSmooth > 0.001 || u_skinWhite > 0.001 || abs(u_skinTone) > 0.001 || u_antiShine > 0.001) {
    vec3 centerYcc = rgb2ycbcr(c);
    float skinW = computeSkinWeight(c, centerYcc);

    if (skinW > 0.01) {
      // 1A. Mịn da vi điểm + Đều màu da (Dual-ring Golden-Angle Poisson Bilateral)
      if (u_skinSmooth > 0.001 || u_skinEven > 0.001) {
        vec2 fineStep = u_texelSize * u_radiusScale * (1.6 + u_skinSmooth * 2.2);
        vec2 wideStep = u_texelSize * u_radiusScale * (5.5 + u_skinEven * 7.5);

        // 8 hướng lấy mẫu đối xứng vàng
        const vec2 dirs[8] = vec2[8](
          vec2( 0.9659,  0.2588),
          vec2(-0.2588,  0.9659),
          vec2(-0.9659, -0.2588),
          vec2( 0.2588, -0.9659),
          vec2( 0.7071,  0.7071),
          vec2(-0.7071,  0.7071),
          vec2(-0.7071, -0.7071),
          vec2( 0.7071, -0.7071)
        );

        // Vòng hẹp: Làm mịn bề mặt da nhưng khóa chặt cạnh mắt/lông mày/tóc
        float smoothY = centerYcc.x;
        if (u_skinSmooth > 0.001) {
          float sumY = centerYcc.x * 1.6;
          float sumW = 1.6;
          float sigmaY = 0.042 + u_skinSmooth * 0.048;
          for (int i = 0; i < 8; i++) {
            vec3 sRgb = texture(u_tex, clamp(v_uv + dirs[i] * fineStep, 0.0, 1.0)).rgb;
            float sy = dot(sRgb, vec3(0.299, 0.587, 0.114));
            float dy = (sy - centerYcc.x) / sigmaY;
            float w = exp(-0.5 * dy * dy);
            sumY += sy * w;
            sumW += w;
          }
          float blurredY = sumY / sumW;
          // Giữ lại ~18% chi tiết kết cấu siêu nhỏ để da thật, không bị tượng sáp
          smoothY = mix(centerYcc.x, blurredY, u_skinSmooth * 0.82 * skinW);
        }

        // Vòng rộng: Đều màu da (khử đốm loang đỏ/vàng & làm dịu quầng tối không đều trên mặt)
        float finalY = smoothY;
        float finalCb = centerYcc.y;
        float finalCr = centerYcc.z;

        if (u_skinEven > 0.001) {
          float sumEvenY = centerYcc.x;
          float sumCb = centerYcc.y;
          float sumCr = centerYcc.z;
          float wTotal = 1.0;

          for (int i = 0; i < 8; i++) {
            vec3 wRgb = texture(u_tex, clamp(v_uv + dirs[i] * wideStep, 0.0, 1.0)).rgb;
            vec3 wYcc = rgb2ycbcr(wRgb);
            float nSkin = computeSkinWeight(wRgb, wYcc);
            float lumSim = exp(-abs(wYcc.x - centerYcc.x) * 9.0);
            float w = nSkin * lumSim;
            sumEvenY += wYcc.x * w;
            sumCb += wYcc.y * w;
            sumCr += wYcc.z * w;
            wTotal += w;
          }

          float avgSkinY = sumEvenY / wTotal;
          float avgCb = sumCb / wTotal;
          float avgCr = sumCr / wTotal;

          // Đưa các đốm ửng đỏ hoặc ám vàng loang lổ về cùng tông da trung bình quanh đó
          float evenAmt = u_skinEven * skinW;
          finalCb = mix(finalCb, avgCb, evenAmt * 0.78);
          finalCr = mix(finalCr, avgCr, evenAmt * 0.82);

          // Nâng nhẹ các vùng da sạm/quầng tối hơn vùng da lân cận (không làm phẳng khối sáng)
          float shadowPatchLift = max(0.0, avgSkinY - smoothY);
          finalY = smoothY + shadowPatchLift * evenAmt * 0.55;
        }

        centerYcc = vec3(finalY, finalCb, finalCr);
      }

      // 1B. Khử bóng dầu lóa trắng trên trán/mũi dưới đèn flash sự kiện
      if (u_antiShine > 0.001 && centerYcc.x > 0.72) {
        float shineExcess = smoothstep(0.72, 0.96, centerYcc.x);
        centerYcc.x -= shineExcess * 0.11 * u_antiShine * skinW;
      }

      // 1C. Làm trắng sáng da (nâng đường cong Midtone riêng của da + khử xỉn vàng nhẹ)
      if (u_skinWhite > 0.001) {
        float wAmt = u_skinWhite * skinW;
        float y = centerYcc.x;
        centerYcc.x = clamp(y + wAmt * y * (1.0 - y) * 0.46, 0.0, 1.0);
        // Khử nhẹ sắc vàng xỉn khi nâng trắng giúp da trong trẻo kiểu Hypic/Meitu
        centerYcc.y = clamp(centerYcc.y + wAmt * 0.012, 0.0, 1.0);
        centerYcc.z = clamp(centerYcc.z - wAmt * 0.008, 0.0, 1.0);
      }

      // 1D. Tông da: Trắng sứ lạnh (-1) <-> Hồng đào Meitu (+1)
      if (abs(u_skinTone) > 0.001) {
        float tAmt = u_skinTone * skinW;
        // Dương (+): tăng nhẹ sắc hồng ấm (Cr+, Cb nhẹ); Âm (-): trắng lạnh trong (Cb+, Cr-)
        centerYcc.z = clamp(centerYcc.z + tAmt * 0.022, 0.0, 1.0);
        centerYcc.y = clamp(centerYcc.y - tAmt * 0.010, 0.0, 1.0);
      }

      c = ycbcr2rgb(centerYcc);
    }
  }

  // === BƯỚC 2: CHỈNH MÀU CƠ BẢN (Sáng, Tương phản, Vùng sáng/tối, Nhiệt độ màu, Độ tươi) ===
  if (abs(u_exposure) > 0.001) {
    c *= pow(2.0, u_exposure * 0.85);
  }

  if (abs(u_warmth) > 0.001) {
    c.r += u_warmth * 0.075;
    c.b -= u_warmth * 0.075;
    c.g += u_warmth * 0.012;
  }

  c = clamp(c, 0.0, 1.0);
  float lum = dot(c, vec3(0.299, 0.587, 0.114));

  // Cứu vùng tối (Shadows) & dịu vùng cháy sáng (Highlights) - dùng nhân trực tiếp tránh pow(0, y) gây NaN trên D3D11
  if (abs(u_shadows) > 0.001) {
    float invLum = 1.0 - lum;
    float shadowMask = invLum * invLum;
    c += u_shadows * 0.28 * shadowMask;
  }
  if (abs(u_highlights) > 0.001) {
    float highMask = lum * lum;
    c += u_highlights * 0.26 * highMask;
  }

  c = clamp(c, 0.0, 1.0);

  // Tương phản đường cong chữ S quanh trung điểm 0.5
  if (abs(u_contrast) > 0.001) {
    float k = 1.0 + u_contrast * 0.55;
    c = clamp((c - 0.5) * k + 0.5, 0.0, 1.0);
  }

  // Độ tươi màu thông minh (Vibrance-weighted Saturation để không làm da bị cam gắt)
  if (abs(u_saturation) > 0.001) {
    float gray = dot(c, vec3(0.299, 0.587, 0.114));
    float maxCh = max(c.r, max(c.g, c.b));
    float minCh = min(c.r, min(c.g, c.b));
    float curSat = maxCh - minCh;
    float boost = u_saturation > 0.0
      ? u_saturation * (1.0 - curSat * 0.45)
      : u_saturation;
    c = clamp(mix(vec3(gray), c, 1.0 + boost * 0.75), 0.0, 1.0);
  }

  // === BƯỚC 3: ÁP BỘ MÀU 3D LUT PHẦN CỨNG (Trilinear 3D Texture) ===
  if (u_hasLut == 1 && u_lutIntensity > 0.001) {
    vec3 lutCoord = (c * (u_lutSize - 1.0) + 0.5) / u_lutSize;
    vec3 lutCol = texture(u_lut, lutCoord).rgb;
    c = mix(c, lutCol, u_lutIntensity);
  }

  ${video ? 'c = gradeVideo(orig, c, v_uv);' : ''}
  outColor = vec4(clamp(c, 0.0, 1.0), ${video ? 'texture(u_tex, v_uv).a' : '1.0'});
}
`;

export class WebGLPhotoProcessor {
  constructor(video = null) {
    this.video = video;
    this.canvas = null;
    this.gl = null;
    this.program = null;
    this.quadBuf = null;
    this.photoTex = null;
    this.lutTex = null;
    this.uploadedLutId = null;
    this.uniforms = {};
    this.maxTexSize = 4096;
    this.failed = false;
  }

  init() {
    if (this.gl) return true;
    if (this.failed || typeof document === 'undefined') return false;

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', {
        alpha: Boolean(this.video),
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true
      });
      if (!gl) {
        this.failed = true;
        return false;
      }

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.gl = null;
        this.uploadedLutId = null;
      });

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource(this.video));
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'WebGL2 link error');
      }

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const photoTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, photoTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const lutTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, lutTex);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // Khởi tạo sẵn texture 3D 2x2x2 hợp lệ trên TEXTURE1 để tránh lỗi GL_INVALID_OPERATION
      // khi u_tex (sampler2D) và u_lut (sampler3D) trỏ chung vào TEXTURE0 lúc chưa chọn LUT!
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA8,
        2,
        2,
        2,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(2 * 2 * 2 * 4)
      );

      gl.useProgram(prog);
      const uNames = [
        'u_tex', 'u_lut', 'u_texelSize', 'u_radiusScale',
        'u_skinEven', 'u_skinSmooth', 'u_skinWhite', 'u_skinTone', 'u_antiShine',
        'u_exposure', 'u_contrast', 'u_highlights', 'u_shadows', 'u_saturation', 'u_warmth',
        'u_hasLut', 'u_lutSize', 'u_lutIntensity'
      ];
      const uniforms = {};
      for (const name of uNames) {
        uniforms[name] = gl.getUniformLocation(prog, name);
      }
      // Khóa cố định sampler2D -> unit 0, sampler3D -> unit 1 ngay từ đầu
      gl.uniform1i(uniforms.u_tex, 0);
      gl.uniform1i(uniforms.u_lut, 1);
      this.video?.init(gl, prog);

      this.canvas = canvas;
      this.gl = gl;
      this.program = prog;
      this.vao = vao;
      this.quadBuf = quad;
      this.photoTex = photoTex;
      this.lutTex = lutTex;
      this.uniforms = uniforms;
      this.maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      return true;
    } catch (err) {
      console.warn('WebGL2 không khả dụng, chuyển sang bộ lọc dự phòng:', err);
      this.failed = true;
      return false;
    }
  }

  async render(imgSource, targetW, targetH, editParams) {
    const p = { ...DEFAULT_EDIT_PARAMS, ...(editParams || {}) };
    if (!this.init()) {
      return renderFallback2D(imgSource, targetW, targetH, p);
    }

    // Nạp dữ liệu 3D LUT bất đồng bộ TRƯỚC KHI thiết lập trạng thái WebGL để toàn bộ lệnh vẽ GPU diễn ra đồng bộ 100%
    const lutData = (p.lutId && p.lutIntensity > 0) ? await getLut3DData(p.lutId) : null;

    // Kiểm tra lại ngữ cảnh phòng trường hợp context bị mất trong lúc chờ mạng
    if (!this.gl && !this.init()) {
      return renderFallback2D(imgSource, targetW, targetH, p);
    }

    const gl = this.gl;
    const u = this.uniforms;

    const clampScale = Math.min(1, this.maxTexSize / Math.max(targetW, targetH));
    const rw = Math.max(1, Math.round(targetW * clampScale));
    const rh = Math.max(1, Math.round(targetH * clampScale));

    if (this.canvas.width !== rw || this.canvas.height !== rh) {
      this.canvas.width = rw;
      this.canvas.height = rh;
    }
    gl.viewport(0, 0, rw, rh);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgSource);
    gl.uniform1i(u.u_tex, 0);

    // Luôn gắn TEXTURE_3D hợp lệ vào TEXTURE1 kể cả khi không bật LUT (bắt buộc theo chuẩn WebGL2)
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    gl.uniform1i(u.u_lut, 1);

    let hasLut = 0;
    let lutSize = 2;
    if (lutData) {
      hasLut = 1;
      lutSize = lutData.size;
      if (this.uploadedLutId !== p.lutId) {
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          gl.RGBA8,
          lutData.size,
          lutData.size,
          lutData.size,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          lutData.rgba
        );
        this.uploadedLutId = p.lutId;
      }
    }

    const minEdge = Math.min(rw, rh);
    const radiusScale = Math.max(0.75, minEdge / 960.0);

    gl.uniform2f(u.u_texelSize, 1.0 / rw, 1.0 / rh);
    gl.uniform1f(u.u_radiusScale, radiusScale);

    gl.uniform1f(u.u_skinEven, clamp01(p.skinEven / 100));
    gl.uniform1f(u.u_skinSmooth, clamp01(p.skinSmooth / 100));
    gl.uniform1f(u.u_skinWhite, clamp01(p.skinWhite / 100));
    gl.uniform1f(u.u_skinTone, Math.max(-1, Math.min(1, p.skinTone / 50)));
    gl.uniform1f(u.u_antiShine, clamp01(p.antiShine / 100));

    gl.uniform1f(u.u_exposure, Math.max(-1, Math.min(1, p.exposure / 50)));
    gl.uniform1f(u.u_contrast, Math.max(-1, Math.min(1, p.contrast / 50)));
    gl.uniform1f(u.u_highlights, Math.max(-1, Math.min(1, p.highlights / 50)));
    gl.uniform1f(u.u_shadows, Math.max(-1, Math.min(1, p.shadows / 50)));
    gl.uniform1f(u.u_saturation, Math.max(-1, Math.min(1, p.saturation / 50)));
    gl.uniform1f(u.u_warmth, Math.max(-1, Math.min(1, p.warmth / 50)));

    gl.uniform1i(u.u_hasLut, hasLut);
    gl.uniform1f(u.u_lutSize, lutSize);
    gl.uniform1f(u.u_lutIntensity, clamp01((p.lutIntensity ?? 80) / 100));
    this.video?.bind(gl, p);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const err = gl.getError();
    if (err !== gl.NO_ERROR) {
      console.warn('WebGL2 draw error, chuyển sang 2D fallback:', err);
      return renderFallback2D(imgSource, targetW, targetH, p);
    }
    return this.canvas;
  }

  releaseFrameMemory() {
    if (this.canvas) {
      this.canvas.width = 1;
      this.canvas.height = 1;
    }
  }
}

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(info || 'Lỗi biên dịch GLSL Shader');
  }
  return sh;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

// Dự phòng 2D Canvas nếu thiết bị quá cũ không có WebGL2
function renderFallback2D(imgSource, targetW, targetH, p) {
  const c = document.createElement('canvas');
  c.width = targetW;
  c.height = targetH;
  const ctx = c.getContext('2d', { alpha: false });
  const bright = 100 + (p.exposure || 0) * 0.8 + (p.skinWhite || 0) * 0.15;
  const cont = 100 + (p.contrast || 0) * 0.7;
  const sat = 100 + (p.saturation || 0) * 0.8;
  ctx.filter = `brightness(${bright}%) contrast(${cont}%) saturate(${sat}%)`;
  ctx.drawImage(imgSource, 0, 0, targetW, targetH);
  return c;
}

export const gpuPhotoEditor = new WebGLPhotoProcessor();
