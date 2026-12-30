import type { RewardEntry } from '../data.ts';

export const REWARD_STAT: Record<string, number> = { sp: 0, st: 1, po: 2, gu: 3, in: 4 };
export const REWARD_WORD: Record<string, string> = { '5s': 'All Stats', pt: 'SP', en: 'Energy', me: 'Max Energy', mo: 'Mood', bo: 'Friendship' };

/** One way a choice can turn out: rolled by chance, or decided by a condition. */
export type Branch = { when?: string; chance?: string; e: RewardEntry[] };

export function branches(entries: RewardEntry[]): Branch[] {
  const out: Branch[] = [{ e: [] }];
  let when: string | undefined;
  for (const e of entries) {
    if (e[0] === 'h') out.push({ when: (when = e[1]), e: [] });
    else if (e[0] === 'or') out.push({ when, chance: (e[1] ?? e[3] ?? undefined) as string | undefined, e: [] });
    else out.at(-1)!.e.push(e);
  }
  return out.filter((b) => b.e.length);
}

/** A reward folded over every branch of its choice. */
export type Fold = {
  /** Reward code, 't' for anything worded by hand. */
  code: string;
  /** Stats that gain the same. */
  stats: number[];
  label: string; value: string; skill?: number;
};

const SHORT: Record<string, string> = {
  'Hint related to the race': 'Race Hint', 'Usual race rewards': 'Race Rewards', 'Heals a negative condition': 'Cure',
  'Heals every negative condition': 'Cure All', 'Event chain ends': 'Chain Ends', 'No reward': 'No Reward',
  'Changes the goal race': 'Goal Changes', 'Energy fully restored': 'Full Energy',
};
const BAD = ['Practice Poor', 'Slow Metabolism', 'Night Owl', 'Slacker', 'Under the Weather', 'Not Ready', 'Legs of Glass'];
export const isBadCondition = (n: string) => BAD.includes(n);

const nums = (v: string) => (v.match(/[+-]\d+/g) ?? []).map(Number);
const sign = (n: number) => `${n < 0 ? '-' : '+'}${Math.abs(n)}`;
/** Smallest size first: "+5–10", "-5–20". */
export function span(lo: number, hi: number): string {
  if (lo === hi) return sign(lo);
  if (lo < 0 && hi >= 0) return `${sign(lo)}/${sign(hi)}`;
  return lo < 0 ? `${sign(hi)}–${-lo}` : `${sign(lo)}–${hi}`;
}

type Item = { key: string; code: string; label: string; skill?: number; vals: number[] };
function itemOf([code, v, x]: RewardEntry): Item {
  const it = (key: string, label: string, vals: number[], c = code, skill?: number): Item => ({ key, code: c, label, vals, skill });
  if (code === 'sk' || code === 'sg') return it(`${code}${x}`, '', nums(v ?? ''), code, x as number);
  if (code === 'se') { const s = `${v ? `${v} ` : ''}${x}`; return it(`se:${s}`, s, []); }
  if (code in REWARD_STAT || code in REWARD_WORD) return it(code, REWARD_WORD[code] ?? '', nums(String(v ?? '')));
  const text = String(v ?? '');
  let g = /^Energy ([+-]\d+) or ([+-]\d+)$/.exec(text);
  if (g) return it('en', 'Energy', nums(text), 'en');
  let label = SHORT[text] ?? text, vals: number[] = [];
  if (text === "The gold skill's hint is +3") return it(`t:${text}`, text, []);
  g = /^(.+?) ([+-][\d/+-]+)$/.exec(text);
  if (g) {
    vals = nums(g[2]);
    const rnd = /^(\d) random stats?$/.exec(g[1]);
    label = rnd ? (rnd[1] === '1' ? 'Any Stat' : `${rnd[1]} Stats`) : g[1] === 'Last trained stat' ? 'Last Stat'
      : g[1] === 'Performance tokens' ? 'Tokens' : g[1].replace(/^Director /, '').replace(/ bond$/, ' Friendship');
  }
  return it(`t:${label}`, label, vals);
}

const RANK = (f: { code: string }) => (f.code in REWARD_STAT ? REWARD_STAT[f.code] : { '5s': 5, sk: 6, sg: 6, pt: 7, en: 8, me: 9, mo: 10, t: 11, se: 12, bo: 13 }[f.code] ?? 11);

/**
 * Every branch of a choice in one short list. Values that differ become a range; which branch gives
 * what is left to the full view. The order is fixed, with what matters least at the end.
 */
export function fold(...choices: RewardEntry[][]): Fold[] {
  const groups = choices.flatMap(branches);
  const all = new Map<string, Item>();
  for (const g of groups) {
    const here = new Map<string, Item>();
    for (const e of g.e) {
      const it = itemOf(e);
      const was = here.get(it.key);
      // Given twice in one outcome: it adds up.
      if (was && was.vals.length === 1 && it.vals.length === 1) was.vals = [was.vals[0] + it.vals[0]];
      else if (!was) here.set(it.key, it);
    }
    for (const it of here.values()) {
      const sum = all.get(it.key);
      if (sum) sum.vals.push(...it.vals); else all.set(it.key, { ...it, vals: [...it.vals] });
    }
  }
  let items = [...all.values()];
  // A footnote on another reward, kept for the full view.
  if (items.length > 1) items = items.filter((i) => i.label !== "The gold skill's hint is +3" && i.label !== SHORT['No reward']);
  const rank = (i: Item) => (i.label.startsWith('Any Stat') || i.label.endsWith(' Stats') || i.label === 'Last Stat' ? 5.5 : RANK(i));
  items.sort((a, b) => rank(a) - rank(b));
  const out: Fold[] = [];
  for (const i of items) {
    const value = i.vals.length ? span(Math.min(...i.vals), Math.max(...i.vals)) : '';
    const last = out.at(-1);
    if (i.code in REWARD_STAT) {
      if (last?.stats.length && last.value === value) { last.stats.push(REWARD_STAT[i.code]); continue; }
      out.push({ code: i.code, stats: [REWARD_STAT[i.code]], label: '', value });
    } else out.push({ code: i.code in REWARD_WORD || ['sk', 'sg', 'se'].includes(i.code) ? i.code : 't', stats: [], label: i.label, value, skill: i.skill });
  }
  for (const f of out) if (f.stats.length === 5) Object.assign(f, { code: '5s', stats: [], label: REWARD_WORD['5s'] });
  return out;
}

/** Whether folding an outcome loses anything. */
export const isFolded = (e: RewardEntry[]) => branches(e).length > 1 || e.some((x) => x[3] === 1);
