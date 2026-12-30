/** Goddess colours, in the order the game lists them. */
export const GODDESS = [
  { c: 'Red', n: 'Darley Arabian', v: '--god-r' },
  { c: 'Blue', n: 'Godolphin Barb', v: '--god-b' },
  { c: 'Yellow', n: 'Byerley Turk', v: '--god-y' },
] as const;

/** s: 0-4 stats, 5 skill points. c: goddess colour. */
export type Fragment = { s: number; c: number };
export type Grand = {
  frags: (Fragment | null)[];
  /** Stat of the six Crystals and the Wisdom when it did not come from the left side (it does 80% of the time). */
  kind: (number | null)[];
  /** Insight Lvl of each Goddess, 0-5. */
  insight: number[];
  /** Colour of the Divine Wisdom absorbed this turn, or -1. */
  wisdom: number;
  /** Blue Wisdom gives the stat item twice when a card has no skill left to hint. */
  hintsLeft: boolean;
};
export const NO_GRAND: Grand = {
  frags: Array(8).fill(null), kind: Array(7).fill(null), insight: [0, 0, 0], wisdom: -1, hintsLeft: true,
};

const TRAINING = [0, 5, 8, 11, 13, 15];
const ENERGY_CUT = [0, 10, 15, 18, 20, 23];
/** Absorbing a Wisdom raises that Goddess by one level before the training resolves. */
export const insightNow = (g: Grand) => g.insight.map((l, i) => Math.min(5, l + (g.wisdom === i ? 1 : 0)));
export const insightTraining = (g: Grand) => insightNow(g).reduce((n, l) => n + TRAINING[l], 0);
export const insightEnergyCut = (g: Grand) => ENERGY_CUT[insightNow(g)[0]];

export type TreeNode = Fragment & { plus: number };
/** Crystals 0-3 are fragment pairs, 4-5 crystal pairs, 6 the Wisdom. The left side decides the colour. */
export function crystals(g: Grand): (TreeNode | null)[] {
  const join = (a: Fragment | null | undefined, b: Fragment | null | undefined, i: number): TreeNode | null =>
    (a && b ? { s: g.kind[i] ?? a.s, c: a.c, plus: a.c === b.c ? 2 : 3 } : null);
  const f = g.frags;
  const low = [0, 1, 2, 3].map((i) => join(f[i * 2], f[i * 2 + 1], i));
  const mid = [join(low[0], low[1], 4), join(low[2], low[3], 5)];
  return [...low, ...mid, join(mid[0], mid[1], 6)];
}
/** Flat bonus per stat (index 5 is SP), before Insight training effectiveness. */
export function treeBonus(g: Grand): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  for (const f of g.frags) if (f) out[f.s]++;
  for (const c of crystals(g)) if (c) out[c.s] += c.plus;
  return out;
}
/** Chance of each Wisdom colour, once both halves have a leading Fragment. */
export function wisdomOdds(g: Grand): number[] | null {
  const a = g.frags[0]?.c;
  const b = g.frags[4]?.c;
  if (a === undefined || b === undefined) return null;
  const out = [0, 0, 0];
  if (a === b) { out[a] = 1; return out; }
  const n = (c: number) => g.frags.filter((f) => f?.c === c).length;
  const d = n(a) - n(b);
  out[a] = d > 0 ? 1 : d < 0 ? 0 : 0.5;
  out[b] = 1 - out[a];
  return out;
}

/** Stat item a card gives in its hint event, as [speed, stamina, power, guts, wit, SP]. */
const ITEM = [[6, 0, 2, 0, 0, 0], [0, 6, 0, 2, 0, 0], [0, 2, 6, 0, 0, 0], [1, 0, 1, 6, 0, 0], [0, 0, 0, 0, 6, 5]];
/** Everything Blue Wisdom adds on top of the training. Pal and Group cards give nothing. */
export function blueWisdom(g: Grand, kinds: number[]): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  for (const k of kinds) {
    if (k > 4) continue;
    ITEM[k].forEach((v, i) => (out[i] += v * (g.hintsLeft ? 1 : 2)));
    out[5] += 20;
  }
  const tree = treeBonus(g);
  const given = [0, 1, 2, 3, 4, 5].filter((i) => kinds.some((k) => k < 5 && ITEM[k][i]));
  for (const i of given) out[i] += tree[i];
  return out;
}
