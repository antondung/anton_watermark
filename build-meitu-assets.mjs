import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { crc32 } from './webapp/engine.js';
import { parseCubeFileText } from './webapp/photo-editor.js';

const lutFolder = 'webapp/assets/luts/meitu-final';
const designFolder = 'webapp/assets/meitu-text';
const textSource = 'meitu_texts';
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
const order = (a, b) => a.localeCompare(b, 'vi', { numeric: true });

function pngChunk(kind, content) {
  const body = Buffer.concat([Buffer.from(kind), content]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(content.length);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), chunk.length - 4);
  return chunk;
}

function createLutPng(size, rgba) {
  const height = size * size;
  const stride = size * 3 + 1;
  const pixels = Buffer.alloc(height * stride);
  for (let row = 0; row < height; row++) {
    const start = row * stride;
    pixels[start] = 1; // PNG Sub filter
    for (let x = 0; x < size; x++) {
      const source = (row * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        pixels[start + 1 + x * 3 + c] = rgba[source + c] - (x ? rgba[source + c - 4] : 0);
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(pixels, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function buildColors() {
  const root = 'meitu_final_web';
  const categories = [];
  const items = [];
  fs.mkdirSync(lutFolder, { recursive: true });
  for (const dir of fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort(order)) {
    const groupName = dir.normalize('NFC');
    const category = 'group_' + hash(groupName);
    const files = fs.readdirSync(path.join(root, dir)).filter((file) => /\.cube$/i.test(file)).sort(order);
    if (!files.length) continue;
    categories.push({ id: category, label: groupName, count: files.length });
    for (const file of files) {
      const name = path.basename(file, path.extname(file)).normalize('NFC');
      const { size, rgba, colors } = parseCubeFileText(fs.readFileSync(path.join(root, dir, file), 'utf8'), file);
      const pngName = hash(rgba) + '.png';
      const destination = path.join(lutFolder, pngName);
      if (!fs.existsSync(destination)) fs.writeFileSync(destination, createLutPng(size, rgba));
      items.push({ id: 'meitu_fixed_' + hash(groupName + '/' + name), name, category, groupName, size, file: 'meitu-final/' + pngName, colors });
    }
  }
  writeJson(path.join(lutFolder, 'manifest.json'), { categories, items });
  console.log(`Màu Meitu: ${items.length} LUT, ${categories.length} nhóm`);
}

function copyAsset(source, group) {
  const bytes = fs.readFileSync(source);
  const file = group + '/' + hash(bytes) + path.extname(source).toLowerCase();
  fs.writeFileSync(path.join(designFolder, file), bytes);
  return file;
}

function plistValue(xml, key) {
  return xml.match(new RegExp(`<key>${key}</key>\\s*<(?:string|integer|real)>([^<]*)<\\/`))?.[1]
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
}

function plistColor(xml, key) {
  const values = (plistValue(xml, key) || '').split(',').map(Number);
  return values.length === 5 && values.every(Number.isFinite)
    ? '#' + values.slice(1, 4).map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('')
    : null;
}

function readPostscriptName(file) {
  const fd = fs.openSync(file, 'r');
  function read(size, position) {
    const bytes = Buffer.alloc(size);
    return fs.readSync(fd, bytes, 0, size, position) === size ? bytes : null;
  }
  try {
    const header = read(12, 0);
    if (!header) return null;
    const count = header.readUInt16BE(4);
    if (count > 100) return null;
    const records = read(count * 16, 12);
    if (!records) return null;
    for (let i = 0; i < records.length; i += 16) {
      if (records.toString('ascii', i, i + 4) !== 'name') continue;
      const length = records.readUInt32BE(i + 12);
      if (length > 1024 * 1024) return null;
      const table = read(length, records.readUInt32BE(i + 8));
      if (!table || length < 6) return null;
      const nameCount = table.readUInt16BE(2);
      const storageOffset = table.readUInt16BE(4);
      for (let j = 0; j < nameCount; j++) {
        const record = 6 + 12 * j;
        if (record + 12 > storageOffset || record + 12 > length) break;
        const platform = table.readUInt16BE(record);
        if (table.readUInt16BE(record + 6) !== 6 || ![0, 3].includes(platform)) continue;
        const start = storageOffset + table.readUInt16BE(record + 10);
        const end = start + table.readUInt16BE(record + 8);
        if (end > length || (end - start) % 2) continue;
        return Buffer.from(table.subarray(start, end)).swap16().toString('utf16le');
      }
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function buildDesigns() {
  for (const group of ['fonts', 'previews', 'graphics', 'glyphs']) fs.mkdirSync(path.join(designFolder, group), { recursive: true });
  const fonts = [];
  const seenFonts = new Set();
  const fontNames = new Map();
  const fontRoot = path.join(textSource, '_fonts_vietnamese');
  function addFont(source, label, postscript) {
    const file = copyAsset(source, 'fonts');
    const id = 'font_' + path.basename(file, path.extname(file));
    if (postscript) fontNames.set(postscript, id);
    if (seenFonts.has(file)) return;
    seenFonts.add(file);
    fonts.push({ id, label, file });
  }
  // Các font CJK lớn trong thư mục nguồn có thể lên đến vài chục MB mỗi file.
  const isWebFontCandidate = (source) => /\.(otf|ttf)$/i.test(source) && fs.statSync(source).size <= 768 * 1024;
  for (const name of fs.readdirSync(fontRoot).sort(order)) {
    const source = path.join(fontRoot, name);
    if (isWebFontCandidate(source)) addFont(source, path.parse(name).name, readPostscriptName(source));
  }

  const styles = [];
  const graphics = [];
  const seenGraphics = new Set();
  const catalog = readJson(path.join(textSource, 'catalog.json'));
  for (const entry of catalog) {
    if (!entry.dir) continue;
    const root = path.join(textSource, ...entry.dir.split(/[\\/]/));
    if (!fs.existsSync(root)) continue;
    const preview = entry.preview && path.join(textSource, ...entry.preview.split(/[\\/]/));
    const label = entry.name || `Mẫu ${entry.id}`;
    const id = String(entry.id);
    if (['3044', '704', '706'].includes(String(entry.category))) {
      const definition = path.join(root, 'res', 'data.json');
      if (!fs.existsSync(definition) || !preview || !fs.existsSync(preview)) continue;
      const glyphs = {};
      const images = [];
      let offset = 0;
      for (const glyph of readJson(definition).list || []) {
        if (!glyph.path || !/^[\x21-\x7E\p{Script=Latin}\p{P}]$/u.test(glyph.name)) continue;
        const asset = path.join(path.dirname(definition), glyph.path);
        if (!fs.existsSync(asset) || Object.hasOwn(glyphs, glyph.name)) continue;
        const bytes = fs.readFileSync(asset);
        glyphs[glyph.name] = [offset, bytes.length];
        images.push(bytes);
        offset += bytes.length;
      }
      if (!Object.hasOwn(glyphs, 'A') && !Object.hasOwn(glyphs, 'a')) continue;
      const file = 'glyphs/' + id + '.bin';
      fs.writeFileSync(path.join(designFolder, file), Buffer.concat(images));
      styles.push({ id, label: entry.meta?.nickname || label, preview: copyAsset(preview, 'previews'), file, glyphs });
      continue;
    }
    if (!['116200002', 'Mau_chu'].includes(String(entry.category))) continue;
    const config = path.join(root, 'ar', 'configuration.plist');
    if (!fs.existsSync(config)) continue;
    const xml = fs.readFileSync(config, 'utf8');
    const line = xml.match(/<key>TextString<\/key>[\s\S]*?<key>ORGBA<\/key>\s*<string>[^<]*<\/string>/)?.[0];
    if (line && preview && fs.existsSync(preview)) {
      const sample = plistValue(line, 'TextString')?.trim();
      const fill = plistColor(line, 'ORGBA') || '#ffffff';
      const outline = plistColor(xml.slice(xml.indexOf(line) + line.length), 'ORGBA');
      styles.push({ id, label: entry.name || sample || label, text: sample, color: fill, outline,
        postscript: plistValue(line, 'FontLibrary')?.split(',')[0], preview: copyAsset(preview, 'previews') });
    }
    const images = path.join(root, 'ar', 'res', 'arp');
    if (!fs.existsSync(images)) continue;
    for (const name of fs.readdirSync(images).filter((name) => /\.(png|webp)$/i.test(name) && !/_\d{4,}\./.test(name))) {
      const source = path.join(images, name);
      if (fs.statSync(source).size < 800) continue;
      const file = copyAsset(source, 'graphics');
      if (seenGraphics.has(file)) continue;
      seenGraphics.add(file);
      graphics.push({ id: 'graphic_' + path.parse(file).name, label: entry.name || plistValue(line || '', 'TextString') || label, file });
    }
  }
  const needed = new Set(styles.map((style) => style.postscript).filter((name) => name && !fontNames.has(name)));
  const originalFonts = path.join(textSource, '_fonts');
  for (const name of fs.readdirSync(originalFonts).sort(order)) {
    if (!needed.size) break;
    const source = path.join(originalFonts, name);
    if (!isWebFontCandidate(source)) continue;
    const postscript = readPostscriptName(source);
    if (needed.delete(postscript)) addFont(source, postscript, postscript);
  }
  for (const style of styles) {
    if (fontNames.has(style.postscript)) style.font = fontNames.get(style.postscript);
    delete style.postscript;
  }
  fonts.sort((a, b) => order(a.label, b.label));
  writeJson(path.join(designFolder, 'manifest.json'), { fonts, styles, graphics });
  console.log(`Chữ & đồ họa: ${fonts.length} font, ${styles.length} mẫu, ${graphics.length} đồ họa`);
}

buildColors();
buildDesigns();
