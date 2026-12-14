import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  computeOutputDimensions,
  computeLogoPlacement,
  getLogoSizing,
  buildOutputFilename,
  resolveOutputFormat,
  buildStoreZipBlob,
  crc32
} from './webapp/engine.js';

const LOGO_ASPECT = 1929 / 475;

// 1. Kiểm tra bảo toàn độ phân giải gốc / Full HD / 4K / Facebook
assert.deepEqual(computeOutputDimensions(6000, 4000, 'original'), { width: 6000, height: 4000 });
assert.deepEqual(computeOutputDimensions(1920, 1080, 'original'), { width: 1920, height: 1080 });
assert.deepEqual(computeOutputDimensions(1280, 960, 'min-fhd'), { width: 1920, height: 1440 });
assert.deepEqual(computeOutputDimensions(3840, 2160, 'min-fhd'), { width: 3840, height: 2160 }); // không hạ ảnh 4K
assert.deepEqual(computeOutputDimensions(1920, 1080, '4k'), { width: 3840, height: 2160 });
assert.deepEqual(computeOutputDimensions(6000, 4000, '4k'), { width: 6000, height: 4000 });      // không hạ ảnh 6K
assert.deepEqual(computeOutputDimensions(6000, 4000, 'facebook'), { width: 2048, height: 1365 });

// 2. Kiểm tra quy luật tỷ lệ logo khớp với ảnh mẫu Giáo xứ
const pPortrait1 = computeLogoPlacement({ outW: 1920, outH: 2560, logoAspect: LOGO_ASPECT, corner: 'top-left' });
assert(pPortrait1.width >= 595 && pPortrait1.width <= 630, `Portrait 1920x2560 logoW=${pPortrait1.width}`);
assert(pPortrait1.x >= 34 && pPortrait1.x <= 44);

const pPortrait9 = computeLogoPlacement({ outW: 1366, outH: 2048, logoAspect: LOGO_ASPECT, corner: 'top-left' });
assert(pPortrait9.width >= 445 && pPortrait9.width <= 460, `Portrait 1366x2048 logoW=${pPortrait9.width}`);

const pLandscape = computeLogoPlacement({ outW: 2048, outH: 1365, logoAspect: LOGO_ASPECT, corner: 'top-left' });
assert(pLandscape.width >= 475 && pLandscape.width <= 500, `Landscape 2048x1365 logoW=${pLandscape.width}`);

for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
  const b = computeLogoPlacement({ outW: 3840, outH: 2160, logoAspect: LOGO_ASPECT, corner });
  assert(b.x >= 0 && b.y >= 0 && b.x + b.width <= 3840 && b.y + b.height <= 2160);
}

// Kích thước logo kéo trực tiếp dùng cùng thang với ảnh xuất, kể cả logo dọc.
{
  const sizing = getLogoSizing(1200, 800, 4);
  const box = computeLogoPlacement({
    outW: 1200, outH: 800, logoAspect: 4, corner: 'custom',
    scaleFactor: 600 / sizing.baseWidth, customPos: { x: 0.2, y: 0.2 }
  });
  assert.deepEqual([box.x, box.y, box.width, box.height], [240, 160, 600, 150]);
  const portrait = computeLogoPlacement({
    outW: 1000, outH: 500, logoAspect: 0.5, corner: 'bottom-right', scaleFactor: 5
  });
  assert.equal(portrait.width / portrait.height, 0.5);
  assert.equal(portrait.y + portrait.height, 500);
}

// 3. Kiểm tra định dạng & đặt tên không bị lặp hậu tố ở cả chế độ Logo (_GXTT) và Edit (_Edit)
assert.equal(buildOutputFilename('IMG_001.JPG', '.jpg', '_GXTT'), 'IMG_001_GXTT.jpg');
assert.equal(buildOutputFilename('IMG_001.JPG', '.jpg', '_Edit'), 'IMG_001_Edit.jpg');
assert.equal(buildOutputFilename('IMG_001_Edit.jpg', '.jpg', '_GXTT'), 'IMG_001_GXTT.jpg');
assert.equal(buildOutputFilename('mẫu 1_GXTT.png', '.jpg', '_GXTT'), 'mẫu 1_GXTT.jpg');
assert.equal(resolveOutputFormat({ name: 'a.jpg', type: 'image/jpeg' }, 'jpeg-max').quality, 0.98);
assert.equal(resolveOutputFormat({ name: 'a.png', type: 'image/png' }, 'auto-high').mimeType, 'image/png');

// 4. Kiểm tra chuẩn CRC-32 & tạo file .ZIP hỗ trợ tên tiếng Việt UTF-8 + chống trùng tên
const helloCrc = crc32(new TextEncoder().encode('123456789'));
assert.equal(helloCrc, 0xcbf43926);

const payload1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
const payload2 = new TextEncoder().encode('Dữ liệu kiểm thử tiếng Việt Giáo Xứ Thượng Thụy');
const zipBlob = await buildStoreZipBlob([
  { name: 'mẫu 1_GXTT.jpg', getBlob: async () => new Blob([payload1]) },
  { name: 'mẫu 1_GXTT.jpg', getBlob: async () => new Blob([payload2]) }
]);

const tmpDir = path.join(process.cwd(), '.tmp_zip_check');
const outExtractDir = path.join(tmpDir, 'extracted');
fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });
const zipPath = path.join(tmpDir, 'test.zip');
fs.writeFileSync(zipPath, Buffer.from(await zipBlob.arrayBuffer()));

execFileSync('powershell.exe', [
  '-NoProfile',
  '-Command',
  `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replace(/'/g, "''")}', '${outExtractDir.replace(/'/g, "''")}')`
]);

const extracted1 = fs.readFileSync(path.join(outExtractDir, 'mẫu 1_GXTT.jpg'));
const extracted2 = fs.readFileSync(path.join(outExtractDir, 'mẫu 1_GXTT_2.jpg'));
assert.deepEqual(new Uint8Array(extracted1), payload1);
assert.deepEqual(new Uint8Array(extracted2), payload2);

fs.rmSync(tmpDir, { recursive: true, force: true });

// 5. Kiểm tra tạo chứng chỉ HTTPS X.509 v3 nội bộ cho iPhone
import https from 'node:https';
import crypto from 'node:crypto';
import { generateSelfSignedTls } from './server.mjs';

const { key, cert } = generateSelfSignedTls(['172.17.160.51']);
const x509 = new crypto.X509Certificate(cert);
assert.equal(x509.verify(x509.publicKey), true);
assert(x509.subjectAltName.includes('IP Address:172.17.160.51'));
await new Promise((resolve, reject) => {
  const srv = https.createServer({ key, cert }, (_req, res) => res.end('ok'));
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => srv.close(resolve));
});

// 6. Kiểm tra kho 148 bộ LUTs, trình đọc .cube, trạng thái Edit & khớp 100% ID giữa index.html và app.js
import {
  DEFAULT_EDIT_PARAMS,
  getAllAvailableLuts,
  getMeituCatalog,
  hasActivePhotoEdits,
  loadLutCatalog,
  loadMeituCatalog,
  parseCubeFileText
} from './webapp/photo-editor.js';

assert.equal(hasActivePhotoEdits(DEFAULT_EDIT_PARAMS), false);
assert.equal(hasActivePhotoEdits({ ...DEFAULT_EDIT_PARAMS, skinEven: 40 }), true);
assert.equal(hasActivePhotoEdits({ ...DEFAULT_EDIT_PARAMS, lutId: 'lut_001', lutIntensity: 80 }), true);
assert.equal(hasActivePhotoEdits({ ...DEFAULT_EDIT_PARAMS, lutId: 'lut_001', lutIntensity: 0 }), false);

const miniCube = [
  'TITLE "Test Mini"',
  'LUT_3D_SIZE 2',
  '0 0 0', '1 0 0', '0 1 0', '1 1 0',
  '0 0 1', '1 0 1', '0 1 1', '1 1 1'
].join('\n');
const parsedCustom = parseCubeFileText(miniCube, 'MyWarm.cube');
assert.equal(parsedCustom.size, 2);
assert.equal(parsedCustom.rgba.length, 2 * 2 * 2 * 4);

const lutManifest = JSON.parse(fs.readFileSync('webapp/assets/luts/manifest.json', 'utf8'));
assert(lutManifest.length >= 145, `Expected >=145 LUTs, got ${lutManifest.length}`);
const meituManifest = JSON.parse(fs.readFileSync('webapp/assets/luts/meitu-final/manifest.json', 'utf8'));
assert.equal(meituManifest.items.length, 370);
assert.equal(meituManifest.categories.length, 36);
assert.equal(new Set([...lutManifest, ...meituManifest.items].map((entry) => entry.id)).size,
  lutManifest.length + meituManifest.items.length);
for (const category of meituManifest.categories) {
  const matching = meituManifest.items.filter((entry) => entry.category === category.id);
  assert.equal(matching.length, category.count, category.label);
  assert(matching.every((entry) => entry.groupName === category.label));
}
assert.equal(meituManifest.categories.reduce((total, category) => total + category.count, 0), meituManifest.items.length);

const designRoot = 'webapp/assets/meitu-text';
const designManifest = JSON.parse(fs.readFileSync(path.join(designRoot, 'manifest.json'), 'utf8'));
const fontIds = new Set(designManifest.fonts.map((font) => font.id));
assert.equal(fontIds.size, designManifest.fonts.length);
for (const entry of [...designManifest.fonts, ...designManifest.graphics]) {
  assert(fs.statSync(path.join(designRoot, entry.file)).size > 0);
}
for (const style of designManifest.styles) {
  assert(fs.statSync(path.join(designRoot, style.preview)).size > 0);
  if (style.font) assert(fontIds.has(style.font));
  if (!style.glyphs) continue;
  const length = fs.statSync(path.join(designRoot, style.file)).size;
  for (const [offset, size] of Object.values(style.glyphs)) {
    assert(offset >= 0 && size > 0 && offset + size <= length);
  }
}

for (const entry of [...lutManifest, ...meituManifest.items]) {
  const p = path.join('webapp/assets/luts', entry.file);
  const buf = fs.readFileSync(p);
  assert.equal(buf[0], 0x89);
  assert.equal(buf.readUInt32BE(16), entry.size, `Width of ${entry.file} must equal size`);
  assert.equal(buf.readUInt32BE(20), entry.size * entry.size, `Height of ${entry.file} must equal size^2`);
}

const originalFetch = globalThis.fetch;
const catalogs = new Map([
  ['./assets/luts/manifest.json', lutManifest],
  ['./assets/luts/meitu-final/manifest.json', meituManifest]
]);
try {
  globalThis.fetch = async (url) => {
    assert(catalogs.has(url), `Unexpected catalog URL: ${url}`);
    return Response.json(catalogs.get(url));
  };
  await Promise.all([loadLutCatalog(), loadMeituCatalog()]);
  assert.deepEqual(getAllAvailableLuts().map((entry) => entry.id),
    [parsedCustom.id, ...lutManifest.map((entry) => entry.id)]);
  assert.deepEqual(getMeituCatalog(), meituManifest);
} finally {
  globalThis.fetch = originalFetch;
}

// Đối chiếu mọi getElementById trong app.js đều tồn tại trong index.html
const htmlSrc = fs.readFileSync('webapp/index.html', 'utf8');
const appSrc = fs.readFileSync('webapp/app.js', 'utf8');
const htmlIds = new Set([...htmlSrc.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of appSrc.matchAll(/getElementById\('([^']+)'\)/g)) {
  assert(htmlIds.has(m[1]), `Missing id="${m[1]}" in webapp/index.html!`);
}

// Giữ điểm đang soi dưới con trỏ và chặn kéo ảnh lọt khỏi khung.
{
  const { nextImageView } = await import('./webapp/editor-viewport.js');
  const fit = { scale: 1, x: 0, y: 0 };
  const bounds = { imageWidth: 500, imageHeight: 500 };
  const cursor = { x: 70, y: 100 };
  const movedCursor = { x: 20, y: 90 };
  const zoomed = nextImageView(fit, 2, cursor, cursor, bounds);
  assert.deepEqual(zoomed, { scale: 2, x: -70, y: -100 });
  assert.deepEqual(nextImageView(fit, 2, cursor, movedCursor, bounds), { scale: 2, x: -120, y: -110 });
  const portrait = { imageWidth: 180, imageHeight: 500 };
  assert.deepEqual(nextImageView(
    { scale: 1.25, x: 0, y: 0 }, 1.25, fit, { x: 200, y: -400 }, portrait
  ), { scale: 1.25, x: 112.5, y: -312.5 });
  assert.deepEqual(nextImageView(zoomed, 1, cursor, cursor, bounds), fit);
  assert.equal(nextImageView(zoomed, 40, cursor, cursor, bounds).scale, 8);
}

// Phông chữ và vị trí được tính theo ảnh, kể cả khi khung xem và file xuất khác độ phân giải.
{
  const { drawDesignLayer, moveDesignLayer, limitDesignSize } = await import('./webapp/design-renderer.js');
  const layer = { kind: 'text', text: 'Thượng Thụy\nGiới trẻ', x: 0.5, y: 0.5, size: 0.1, color: '#ffffff' };
  const canvas = {
    save() {},
    restore() {},
    measureText(text) { return { width: text.length * parseFloat(this.font) * 0.5 }; }
  };
  const preview = drawDesignLayer(canvas, layer, 640, 480, false);
  const output = drawDesignLayer(canvas, layer, 2560, 1920, false);
  for (const key of ['x', 'y', 'width', 'height']) assert.equal(output[key], preview[key] * 4);
  moveDesignLayer(layer, preview, 0.75, 0.8, 640, 480);
  assert.equal(layer.x, 0.75);
  assert.equal(layer.y, 0.8);
  moveDesignLayer(layer, preview, -1, 2, 640, 480);
  assert.equal(layer.x, preview.width / 1280);
  assert.equal(layer.y, 1 - preview.height / 960);
  assert.equal(limitDesignSize(100), 1.5);
}

// 7. Kiểm tra Makeup AI: bảng màu, cấu hình 8 công cụ, toán học Chỉnh cỡ đầu, sợi mi & tàn nhang
{
  const {
    DEFAULT_MAKEUP_PARAMS,
    MAKEUP_PRESETS,
    hasActiveMakeup,
    computeHeadGeometry,
    evalHeadWarpInverse,
    evalHeadWarpForward,
    transformFaceLandmarks,
    generateLashStrands,
    generateFrecklePoints,
    srgbToOklab,
    oklabToSrgb,
    blendLipOklabPixel
  } = await import('./webapp/makeup-engine.js');

  assert.equal(hasActiveMakeup(DEFAULT_MAKEUP_PARAMS), false);
  for (const [k, v] of [
    ['lipIntensity', 40],
    ['lashIntensity', 40],
    ['blushIntensity', 40],
    ['contourShadow', 40],
    ['contourHighlight', 40],
    ['shadowIntensity', 40],
    ['shadowShimmer', 40],
    ['aegyoIntensity', 40],
    ['freckleIntensity', 40],
    ['headSize', -20]
  ]) {
    assert.equal(hasActiveMakeup({ ...DEFAULT_MAKEUP_PARAMS, [k]: v }), true, `Expected active makeup for ${k}`);
  }
  for (const preset of MAKEUP_PRESETS) {
    assert.equal(hasActiveMakeup(preset.values), preset.id !== 'none', `Preset ${preset.id}`);
  }
  assert.equal(hasActiveMakeup({ ...DEFAULT_MAKEUP_PARAMS, lipIntensity: 60, masterIntensity: 0, headSize: 0 }), false);
  assert.equal(hasActiveMakeup({ ...DEFAULT_MAKEUP_PARAMS, lipIntensity: 60, masterIntensity: 0, headSize: -20 }), true);

  // Kiểm tra khử hồi Oklab chính xác <= 1 mức RGB & bảo toàn vân môi khi tô son sáng
  for (const rgb of [[230, 185, 165], [190, 82, 92], [250, 248, 246], [28, 22, 20]]) {
    const lab = srgbToOklab(rgb[0], rgb[1], rgb[2]);
    const back = oklabToSrgb(lab.L, lab.a, lab.b);
    for (let c = 0; c < 3; c++) assert(Math.abs(back[c] - rgb[c]) <= 1, `Oklab round-trip ${rgb} -> ${back}`);
  }
  const targetPink = srgbToOklab(0xdf, 0x6c, 0x88);
  const dullBase = srgbToOklab(130, 88, 86);
  const paintedLip = blendLipOklabPixel(130, 88, 86, dullBase.L, targetPink, 0.72, 'matte');
  const paintedCrease = blendLipOklabPixel(115, 75, 74, dullBase.L, targetPink, 0.72, 'matte');
  const paintedLab = srgbToOklab(paintedLip[0], paintedLip[1], paintedLip[2]);
  assert(paintedLip[0] > 130 && paintedLab.L > dullBase.L, `Bright pink must lift dull lip: ${paintedLip}`);
  assert(paintedLab.a > dullBase.a + 0.04, `Pink chroma must increase`);
  assert(paintedLip[0] > paintedCrease[0] + 6, `Lip crease detail must remain visible`);

  // Tạo bộ landmark giả lập 478 điểm hợp lệ quanh tâm (500, 400)
  const fakeLm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.4, z: 0 }));
  fakeLm[10] = { x: 0.5, y: 0.22, z: 0 };   // đỉnh trán
  fakeLm[152] = { x: 0.5, y: 0.58, z: 0 };  // cằm
  fakeLm[234] = { x: 0.36, y: 0.4, z: 0 };  // má trái
  fakeLm[454] = { x: 0.64, y: 0.4, z: 0 };  // má phải
  fakeLm[33] = { x: 0.41, y: 0.36, z: 0 };  // đuôi mắt trái
  fakeLm[133] = { x: 0.47, y: 0.36, z: 0 };
  fakeLm[263] = { x: 0.59, y: 0.36, z: 0 }; // đuôi mắt phải
  fakeLm[362] = { x: 0.53, y: 0.36, z: 0 };
  fakeLm[118] = { x: 0.43, y: 0.42, z: 0 };
  fakeLm[347] = { x: 0.57, y: 0.42, z: 0 };
  fakeLm[195] = { x: 0.5, y: 0.41, z: 0 };
  fakeLm[4] = { x: 0.5, y: 0.45, z: 0 };
  fakeLm[212] = { x: 0.45, y: 0.5, z: 0 };

  const geom = computeHeadGeometry(fakeLm, 1000, 1000);
  assert(geom && geom.rx > 100 && geom.ry > 100);

  // Tại tâm mặt, không dịch chuyển; ở -50 tỷ lệ lõi co còn 0.875x; ngoài outerRatio (2.15) dịch chuyển = 0
  const nearCenterDst = { x: geom.cx + 100, y: geom.cy };
  const mappedCoreSrc = evalHeadWarpInverse(nearCenterDst.x, nearCenterDst.y, geom, -50);
  assert(Math.abs((mappedCoreSrc.x - geom.cx) - 100 / 0.875) < 0.05);

  const farPt = { x: geom.cx + geom.rx * 2.25, y: geom.cy };
  assert.deepEqual(evalHeadWarpInverse(farPt.x, farPt.y, geom, -50), farPt);

  // Round-trip forward <-> inverse chính xác (< 0.5px) và đơn điệu tăng trên toàn dải bán kính [0..2.2]
  let prevSrcR = -1;
  for (let step = 0; step <= 22; step++) {
    const xDst = geom.cx + (step / 22) * geom.rx * 2.2;
    const src = evalHeadWarpInverse(xDst, geom.cy, geom, -35);
    const curSrcR = src.x - geom.cx;
    assert(curSrcR > prevSrcR, `Head warp must be monotonic at step ${step}`);
    prevSrcR = curSrcR;
    const back = evalHeadWarpForward(src.x, src.y, geom, -35);
    assert(Math.hypot(back.x - xDst, back.y - geom.cy) < 0.5, `Round-trip mismatch at step ${step}`);
  }
  const shiftedLm = transformFaceLandmarks(fakeLm, 1000, 1000, -30);
  assert.equal(shiftedLm.length, 478);

  // Kiểm tra 5 kiểu lông mi & tính tất định của tàn nhang
  const eyeUp = [{ x: 400, y: 360 }, { x: 430, y: 348 }, { x: 470, y: 360 }];
  const eyeLow = [{ x: 470, y: 360 }, { x: 430, y: 368 }, { x: 400, y: 360 }];
  for (const lashStyle of ['natural', 'manga', 'cateye', 'volume', 'lower']) {
    const strands = generateLashStrands(eyeUp, eyeLow, lashStyle, 'left', 70, 0);
    assert(strands.length >= 15, `Expected strands for ${lashStyle}`);
    assert(strands.every((s) => Number.isFinite(s.x0) && Number.isFinite(s.x1)));
  }

  const f1 = generateFrecklePoints(fakeLm, 1000, 1000, 'sunkissed');
  const f2 = generateFrecklePoints(fakeLm, 1000, 1000, 'sunkissed');
  assert(f1.length >= 20 && f1.length === f2.length);
  assert.deepEqual(f1, f2);
  assert.equal(buildOutputFilename('IMG_001.jpg', '.jpg', '_Makeup'), 'IMG_001_Makeup.jpg');

  // Kiểm tra file model & WASM không vượt quá trần 25 MiB của Cloudflare Pages
  assert(fs.statSync('webapp/assets/models/face_landmarker.task').size > 3_000_000);
  assert(fs.statSync('webapp/vendor/mediapipe/vision_bundle.mjs').size > 50_000);
  const checkMax25M = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) checkMax25M(full);
      else assert(fs.statSync(full).size < 25 * 1024 * 1024, `File > 25 MiB: ${full}`);
    }
  };
  checkMax25M('webapp');
}

console.log('ALL_ENGINE_LUT_UI_AND_HTTPS_TESTS_PASSED');
