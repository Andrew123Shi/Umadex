/** Letters and digits only, so "corner adept" is an exact match for "Corner Adept ○". */
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const wordsOf = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

/** How well a name answers a search, 0 being best. Anything found only outside the name comes last. */
export function nameRank(name: string, q: string): number {
  const n = plain(name);
  const w = plain(q);
  if (!w) return 0;
  if (n === w) return 0;
  if (n.startsWith(w)) return 1;
  if (n.includes(` ${w}`)) return 2;
  if (n.includes(w)) return 3;
  return w.split(' ').every((x) => n.includes(x)) ? 4 : 5;
}

/** Entries holding every word of the search, name matches first. Equal matches keep the order they came in. An entry with several names ranks by its best. */
export function search<T>(items: T[], q: string, name: (x: T) => string | string[], text: (x: T) => string): T[] {
  const words = wordsOf(q);
  if (!words.length) return items;
  return items
    .flatMap((x) => { const names = [name(x)].flat(); const t = `${names.join(' ')} ${text(x)}`.toLowerCase(); return words.every((w) => t.includes(w)) ? [{ x, r: Math.min(...names.map((n) => nameRank(n, q))) }] : []; })
    .sort((a, b) => a.r - b.r)
    .map(({ x }) => x);
}
