import { plain } from './views.js';

function nameParts(value) {
  const original = value.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
  const words = plain(original.replace(/\([^)]*\)/g, ' ')).match(/[a-z0-9]+/g) || [];
  return { original, words, compact: words.join('') };
}

// Allow one mistyped, omitted or transposed letter in a longer word. Short
// Vietnamese given names like My and Vy should remain distinct.
function typo(a, b) {
  if (Math.max(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length < b.length) [a, b] = [b, a];
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && b[i] === a[i + 1] && a.slice(i + 2) === b.slice(i + 2));
}

function rank(left, right) {
  if (!left.compact || !right.compact) return 0;
  if (left.original === right.original) return 100;
  if (left.compact === right.compact) return 90;
  let a = left.words, b = right.words;
  if (a.length < b.length) [a, b] = [b, a];
  if (b.length < 2) return 0;
  // Compare from the given name back, allowing an omitted baptismal name.
  let common = 0;
  while (common < b.length && a.at(-1 - common) === b.at(-1 - common)) common++;
  if (common === b.length) return 80 - Math.min(9, a.length - b.length);
  if (common >= 3 || (common >= 2 && a.slice(0, -common).some((w) => b.slice(0, -common).includes(w)))) return 70;
  // A missing middle name still needs a matching family and given name.
  if (common && a.length === b.length + 1 && a[0] === b[0] &&
      b.slice(0, -common).every((word, i) => a[i] === word)) return 65;
  const offset = a.length - b.length;
  const different = b.findIndex((w, i) => a[i + offset] !== w);
  if (different >= 0 && different + common === b.length - 1 &&
      typo(a[different + offset], b[different])) return 60 - offset;
  return 0;
}

// Build the eligible pool once per roster render. Only owners receive account
// records, and a locked account remains attached to its current profile.
export function accountMatcher(s) {
  if (!s.user?.primary) return () => [];
  const taken = new Set(s.directory.map((p) => p.accountId));
  const candidates = s.accounts.filter((a) => !a.disabled && !taken.has(a.id))
    .map((account) => ({ account, name: nameParts(account.name) }));
  return (person) => {
    if (person.accountId) return [];
    const member = nameParts(person.name);
    return candidates.map(({ account, name }) => ({ account, score: rank(member, name) }))
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score || a.account.username.localeCompare(b.account.username, 'vi'))
      .slice(0, 3);
  };
}
