import { error } from './parish-records.mjs';

// Fetch only public, date-specific Mass texts. Never return remote HTML or media to clients.
const headings = new Map([
  ['bài đọc i', 'readers'],
  ['bài đọc 1', 'readers'],
  ['bài đọc ii', 'reader2'],
  ['bài đọc 2', 'reader2'],
  ['đáp ca', 'psalm'],
  ['tin mừng', 'gospel'],
]);
const entities = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};
function decode(s) {
  return s
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (raw, key) => {
      if (key.startsWith('#')) {
        const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
      }
      return Object.hasOwn(entities, key) ? entities[key] : raw;
    })
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
}
export function parseKpv(html, day) {
  const [year, month, date] = day.split('-').map(Number);
  const plain = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|nav|footer|noscript|svg|button|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h[1-6]\b[^>]*>/gi, '\n@@')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<br\b[^>]*>|<\/(?:p|div|li|blockquote|tr)>/gi, '\n')
    .replace(/<\/sup>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  const lines = plain.split('\n').map(decode).filter(Boolean);
  const header = lines.slice(0, 28).join(' ');
  if (
    !new RegExp('\\b0?' + date + ' tháng 0?' + month + '(?: năm|,)? ' + year + '\\b', 'i').test(header) &&
    !header.includes(day)
  )
    return null;
  const result = {};
  let key;
  for (const line of lines) {
    if (line.startsWith('@@')) {
      key = headings.get(line.slice(2).trim().toLowerCase());
      if (key && result[key]) return null; // Avoid merging multiple liturgies.
    } else if (key) (result[key] ??= []).push(line);
  }
  for (const k in result) {
    result[k] = result[k].join('\n');
    if (result[k].length < 25 || result[k].length > 35000) delete result[k];
  }
  return result.readers || result.gospel ? result : null;
}
const cache = new Map(),
  pending = new Map();
let pausedUntil = 0;
async function load(day) {
  try {
    const r = await fetch('https://kpv.vn/liturgy/mass-readings?date=' + day, {
      redirect: 'error',
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok || r.headers.get('cf-mitigated') || !r.headers.get('content-type')?.includes('text/html')) {
      if ([403, 429].includes(r.status)) pausedUntil = Date.now() + 5 * 60000;
      await r.body?.cancel();
      return null;
    }
    const chunks = [];
    let size = 0;
    for await (const part of r.body) {
      if ((size += part.length) > 2000000) return null;
      chunks.push(part);
    }
    return parseKpv(Buffer.concat(chunks).toString('utf8'), day);
  } catch {
    return null;
  }
}
export async function fromKpv(day, read) {
  const time = Date.parse(day);
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== day ||
    (Math.abs(time - Date.parse(today)) > 31 * 86400000 &&
      !read().items.some((m) => m.kind === 'mass' && m.date === day))
  )
    throw error(404, 'Ngày này chưa có lịch lễ.');
  const saved = cache.get(day);
  if (saved?.until > Date.now()) return saved.data;
  if (pending.has(day)) return pending.get(day);
  if (pausedUntil > Date.now() || pending.size >= 3) return { sections: null };
  const result = load(day)
    .then((sections) => {
      const data = { sections };
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(day, { data, until: Date.now() + (sections ? 6 * 3600000 : 60000) });
      return data;
    })
    .finally(() => pending.delete(day));
  pending.set(day, result);
  return result;
}
