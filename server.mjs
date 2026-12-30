import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { handleVideoAI } from './video-ai/api.mjs';
import { parishApi, startReminders, upcomingMasses, albumHighlights } from './parish.mjs';
import { pageAt, pageHead, publicLinks, publicPages, siteOrigin } from './webapp/parish/public.js';
import { albumFeature, esc, longDate } from './webapp/parish/views.js';
import { mediaAccess } from './parish-auth.mjs';
import { sweepAbandoned, webAIInfo } from './video-ai/jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(__dirname, 'webapp');
const siteHost = new URL(siteOrigin).hostname;
const httpPort = Number(process.env.PORT || 3456);
const httpsPort = Number(process.env.HTTPS_PORT || 3443);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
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

function calendarPreview() {
  try {
    const rows = upcomingMasses();
    if (!rows.length) return '';
    return `<section class="panel public-calendar"><h2>Các lễ sắp tới</h2><ul>${rows.map((m) =>
      `<li><strong>${esc(longDate(m.date))} · ${esc(m.time)}</strong> ${esc(m.title)} · ${esc(m.place)}</li>`
    ).join('')}</ul></section>`;
  } catch {
    // An unavailable calendar must not take down the public site.
    return '';
  }
}
function renderPublic(html, page) {
  const info = publicPages[page];
  let cards;
  if (page === 'home') {
    try {
      cards = albumHighlights();
    } catch {
      // Show the default album invitation if the data store is unavailable.
    }
  }
  const content = `<section class="welcome"><h1>${info.heading}</h1><p>${info.description}</p></section>
    ${page === 'home' ? albumFeature(cards) : ''}
    ${page === 'masses' ? calendarPreview() : ''}${publicLinks(page)}`;
  return html.replace(/<title>[^<]*<\/title>/, () => pageHead(page))
    .replace('<!-- public-content -->', () => content);
}

export function handleRequest(req, res) {
  // Upgrade public links before loading the app. Keep local previews and API access checks intact.
  const host = req.headers.host?.toLowerCase().replace(/:(80|443)$/, '');
  const protocol = req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http');
  if (host === siteHost && protocol === 'http' && (req.method === 'GET' || req.method === 'HEAD') &&
      req.url.startsWith('/') && !req.url.startsWith('/api/')) {
    res.writeHead(308, { Location: siteOrigin + req.url });
    return res.end();
  }
  if (req.url.startsWith('/api/')) res.setHeader('X-Robots-Tag', 'noindex');
  if (/^\/api\/parish\/fanpage(?:[/?]|$)/.test(req.url)) {
    import('./parish-fanpage.mjs')
      .then(({ fanpageRequest }) => fanpageRequest(req, res))
      .catch(() => {
        if (!res.headersSent) res.writeHead(503, { 'Cache-Control': 'no-store' });
        res.end();
      });
    return;
  }
  if (req.url === '/api/parish' || req.url === '/api/parish/events' || req.url === '/api/parish/album' ||
      req.url === '/api/parish/photos' || req.url.startsWith('/api/parish/photos/') ||
      req.url.startsWith('/api/parish/readings/')) {
    parishApi(req, res);
    return;
  }
  if (req.url === '/api/video-ai') {
    if (!mediaAccess(req)) {
      res.writeHead(403,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify({error:'Chỉ dành cho Ban Truyền thông.'}));
      return;
    }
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

  const trailing = urlPath.endsWith('/') && pageAt(urlPath.slice(0, -1));
  if (trailing || urlPath === '/portfolio') {
    const location = trailing ? publicPages[trailing].path : '/portfolio/';
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    res.writeHead(301, { Location: location + query });
    return res.end();
  }
  const rootDir = webRoot;
  const page = pageAt(urlPath);
  const relPath = page ? 'index.html'
    : urlPath === '/portfolio/' ? 'portfolio/index.html'
    : urlPath.replace(/^\/+/, '');

  const fullPath = path.resolve(rootDir, relPath);
  const rootPrefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;

  if (fullPath !== rootDir && !fullPath.startsWith(rootPrefix)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const relative = path.relative(rootDir,fullPath).split(path.sep).join('/');
  const publicFile = /^(index\.html|styles\.css|sw\.js|manifest\.webmanifest|parish\/[a-z0-9-]+\.(?:css|js|svg|webp|woff2)|assets\/(?:icon-192|icon-512|icon-maskable-512|apple-touch-icon|logo-trimmed)\.png)$/.test(relative);
  const portfolioFile = /^portfolio\/(?:index\.html|portfolio\.(?:css|js)|catalog\.js|crop\.js|preview\.js|editor\.(?:js|css)|newsreader-(?:latin|vietnamese)-(?:normal|italic)\.woff2|album\/[a-z0-9-]+\.webp)$/.test(relative);
  const albumMusic = relative === 'portfolio/vi-ngoai-chua-ra-2.mp3';
  const readerFile = /^vendor\/pdfjs\/(?:pdf(?:-worker)?\.js|LICENSE)$/.test(relative);
  const searchFile = ['google4992ad6ad32ec7b5.html', 'sitemap.xml', 'robots.txt'].includes(relative);
  if(!publicFile && !portfolioFile && !albumMusic && !readerFile && !searchFile && !mediaAccess(req)){
    res.writeHead(403,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    res.end('Chỉ tài khoản Ban Truyền thông được sử dụng khu vực này.');
    return;
  }
  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Cache-Control': 'no-store' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': albumMusic ? 'public, max-age=86400' : 'no-store',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless'
    };
    if (relative === 'index.html') {
      fs.readFile(fullPath, 'utf8', (error, template) => {
        if (error) {
          res.writeHead(503, { 'Cache-Control': 'no-store' });
          return res.end();
        }
        const document = renderPublic(template, page || 'home');
        headers['Content-Length'] = Buffer.byteLength(document);
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : document);
      });
      return;
    }
    let range;
    if (albumMusic) {
      // Media players, including mobile Safari, request individual byte ranges.
      headers['Accept-Ranges'] = 'bytes';
      const match = req.method === 'GET' && /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range || '');
      if (match && (match[1] || match[2])) {
        const start = match[1] ? Number(match[1]) : Math.max(0, stat.size - Number(match[2]));
        const end = match[1] && match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
        if (start > end) {
          res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size });
          res.end();
          return;
        }
        range = { start, end };
        headers['Content-Length'] = end - start + 1;
        headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
      }
    }
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const file = fs.createReadStream(fullPath, range);
    res.on('close', () => file.destroy());
    file.on('error', () => res.destroy());
    file.pipe(res);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  webAIInfo();
  startReminders();
  import('./parish-fanpage.mjs').then(({ startFanpage }) => startFanpage())
    .catch(() => console.error('Đồng bộ Fanpage tạm ngừng.'));
  sweepAbandoned().catch(() => {});
  setInterval(() => sweepAbandoned().catch(() => {}), 86400_000).unref();
  const ips = getLocalIPv4s();
  const tlsCreds = getCachedOrNewTls(ips);

  const address = process.env.LOCAL_PREVIEW === '1' ? '127.0.0.1' : '0.0.0.0';
  http.createServer(handleRequest).listen(httpPort, address, () => {
    console.log(`\n===================================================================`);
    console.log(` Giới trẻ Giáo xứ Thượng Thụy`);
    console.log(`===================================================================`);
    console.log(` 💻 Trên Máy tính này:   http://localhost:${httpPort}`);

    if (process.env.LOCAL_PREVIEW === '1') return;
    https.createServer(tlsCreds, handleRequest).listen(httpsPort, address, () => {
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
