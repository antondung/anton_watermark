import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  computeOutputDimensions,
  computeLogoPlacement,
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

// 3. Kiểm tra định dạng & đặt tên không bị lặp hậu tố
assert.equal(buildOutputFilename('IMG_001.JPG', '.jpg'), 'IMG_001_GXTT.jpg');
assert.equal(buildOutputFilename('mẫu 1_GXTT.png', '.jpg'), 'mẫu 1_GXTT.jpg');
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

console.log('ALL_ENGINE_AND_HTTPS_TESTS_PASSED');
