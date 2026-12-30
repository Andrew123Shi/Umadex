import { db } from '../data.ts';

let sets: { pts: number; m: Set<number> }[] | null = null;
const groups = () => (sets ??= db.affinity.groups.map(([pts, ids]) => ({ pts, m: new Set(ids) })));

/** Points from every relation group that contains all the given characters. A character never pairs with herself. */
export function shared(...ch: number[]): number {
  if (ch.some((c) => !c) || new Set(ch).size !== ch.length) return 0;
  let n = 0;
  for (const g of groups()) if (ch.every((c) => g.m.has(c))) n += g.pts;
  return n;
}
/** trainee, parent 1, parent 2, then P1's two parents and P2's two parents (character ids, 0 = empty). */
export type Tree = [number, number, number, number, number, number, number];
export function treeScore([t, p1, p2, a, b, c, d]: Tree) {
  const parts = {
    p1: shared(t, p1), p2: shared(t, p2), pp: shared(p1, p2),
    a: shared(t, p1, a), b: shared(t, p1, b), c: shared(t, p2, c), d: shared(t, p2, d),
  };
  return { parts, total: Object.values(parts).reduce((x, y) => x + y, 0) };
}
/** 0 = triangle, 1 = circle, 2 = double circle */
export const affinityRank = (n: number) => (n >= db.affinity.ranks[2][0] ? 2 : n >= db.affinity.ranks[1][0] ? 1 : 0);
export const RANK_MARK = ['△', '○', '◎'];

export const characters = (): { id: number; name: string; trainee: number }[] => {
  const m = new Map<number, { id: number; name: string; trainee: number }>();
  for (const t of db.trainees) if (!m.has(t.ch)) m.set(t.ch, { id: t.ch, name: t.n, trainee: t.id });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
};
export const bestPartners = (ch: number, n = 12) =>
  characters().filter((c) => c.id !== ch).map((c) => ({ ...c, pts: shared(ch, c.id) })).sort((a, b) => b.pts - a.pts).slice(0, n);
