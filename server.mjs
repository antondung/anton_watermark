import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { handleVideoAI } from './video-ai/api.mjs';
import { sweepAbandoned, webAIInfo } from './video-ai/jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(__dirname, 'webapp');
const httpPort = Number(process.env.PORT || 3456);
const httpsPort = Number(process.env.HTTPS_PORT || 3443);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function getLocalIPv4s() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

// --- Tự tạo chứng chỉ HTTPS X.509 v3 bằng Node.js thuần (không phụ thuộc OpenSSL ngoài) ---
function derLen(len) {
  if (len < 128) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTlv(tag, content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content);
  return Buffer.concat([Buffer.from([tag]), derLen(buf.length), buf]);
}

function derSeq(...items) {
  return derTlv(0x30, Buffer.concat(items));
}

function formatUtcTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const yy = pad(date.getUTCFullYear() % 100);
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return `${yy}${mm}${dd}${hh}${mi}${ss}Z`;
}

export function generateSelfSignedTls(ips = []) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  // sha256WithRSAEncryption (1.2.840.113549.1.1.11)
  const algId = derSeq(
    derTlv(0x06, [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]),
    Buffer.from([0x05, 0x00])
  );

  const serialBytes = crypto.randomBytes(12);
  serialBytes[0] &= 0x7f;
  if (serialBytes[0] === 0) serialBytes[0] = 1;

  // CN = GX Thuong Thuy Local HTTPS (2.5.4.3)
  const cnAttr = derSeq(
    derTlv(0x06, [0x55, 0x04, 0x03]),
    derTlv(0x0c, Buffer.from('GX Thuong Thuy Local HTTPS', 'utf8'))
  );
  const nameDer = derSeq(derTlv(0x31, cnAttr));

  const now = new Date(Date.now() - 3600_000);
  const exp = new Date(Date.now() + 800 * 86400_000);
  const validity = derSeq(
    derTlv(0x17, Buffer.from(formatUtcTime(now), 'ascii')),
    derTlv(0x17, Buffer.from(formatUtcTime(exp), 'ascii'))
  );

  // SubjectAltName: DNS:localhost + IP:127.0.0.1 + các IP Wi-Fi LAN
  const allIps = Array.from(new Set(['127.0.0.1', ...ips]));
  const generalNames = [
    derTlv(0x82, Buffer.from('localhost', 'ascii')),
    ...allIps
      .filter((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip))
      .map((ip) => derTlv(0x87, Buffer.from(ip.split('.').map(Number))))
  ];

  const extBasicConstraints = derSeq(
    derTlv(0x06, [0x55, 0x1d, 0x13]),
    derTlv(0x04, derSeq())
  );
  const extSan = derSeq(
    derTlv(0x06, [0x55, 0x1d, 0x11]),
    derTlv(0x04, derSeq(...generalNames))
  );
  const extensions = derTlv(0xa3, derSeq(extBasicConstraints, extSan));

  const tbsCert = derSeq(
    derTlv(0xa0, derTlv(0x02, [0x02])), // v3
    derTlv(0x02, serialBytes),
    algId,
    nameDer,
    validity,
    nameDer,
    spkiDer,
    extensions
  );

  const sig = crypto.sign('sha256', tbsCert, privateKey);
  const certDer = derSeq(
    tbsCert,
    algId,
    derTlv(0x03, Buffer.concat([Buffer.from([0x00]), sig]))
  );

  const b64 = certDer.toString('base64').match(/.{1,64}/g).join('\n');
  const certPem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
  return { key: keyPem, cert: certPem };
}

function getCachedOrNewTls(ips) {
  try {
    const sslDir = path.join(os.tmpdir(), 'gxtt_watermark_tls_v2');
    fs.mkdirSync(sslDir, { recursive: true });
    const sig = ['127.0.0.1', ...ips].sort().join(',');
    const sigPath = path.join(sslDir, 'ips.txt');
    const keyPath = path.join(sslDir, 'key.pem');
    const certPath = path.join(sslDir, 'cert.pem');

    if (
      fs.existsSync(keyPath) &&
      fs.existsSync(certPath) &&
      fs.existsSync(sigPath) &&
      fs.readFileSync(sigPath, 'utf8') === sig
    ) {
      return { key: fs.readFileSync(keyPath, 'utf8'), cert: fs.readFileSync(certPath, 'utf8') };
    }

    const creds = generateSelfSignedTls(ips);
    fs.writeFileSync(keyPath, creds.key, 'utf8');
    fs.writeFileSync(certPath, creds.cert, 'utf8');
    fs.writeFileSync(sigPath, sig, 'utf8');
    return creds;
  } catch {
    return generateSelfSignedTls(ips);
  }
}

function handleRequest(req, res) {
  if (req.url === '/api/video-ai') {
    handleVideoAI(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    return;
  }
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath.includes('\0')) throw new Error();
  } catch {
    res.writeHead(400);
    res.end('Invalid URL');
    return;
  }

  const rootDir = webRoot;
  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');

  const fullPath = path.resolve(rootDir, relPath);
  const rootPrefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;

  if (fullPath !== rootDir && !fullPath.startsWith(rootPrefix)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(fullPath).pipe(res);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  webAIInfo();
  sweepAbandoned().catch(() => {});
  setInterval(() => sweepAbandoned().catch(() => {}), 86400_000).unref();
  const ips = getLocalIPv4s();
  const tlsCreds = getCachedOrNewTls(ips);

  http.createServer(handleRequest).listen(httpPort, '0.0.0.0', () => {
    console.log(`\n===================================================================`);
    console.log(` App Đóng Dấu Bản Quyền - Giới Trẻ Giáo Xứ Thượng Thụy`);
    console.log(`===================================================================`);
    console.log(` 💻 Trên Máy tính này:   http://localhost:${httpPort}`);

    https.createServer(tlsCreds, handleRequest).listen(httpsPort, '0.0.0.0', () => {
      console.log(`\n 📱 TRÊN IPHONE / ANDROID (CÙNG MẠNG WI-FI):`);
      console.log(`    Mở bằng trình duyệt SAFARI trên iPhone theo link bảo mật HTTPS:`);
      for (const ip of ips) {
        console.log(`    👉 https://${ip}:${httpsPort}`);
      }
      console.log(`    (Lần đầu mở trên Wi-Fi, bấm "Hiển thị chi tiết -> Truy cập trang web này")`);
      console.log(`===================================================================\n`);
    });
  });
}
