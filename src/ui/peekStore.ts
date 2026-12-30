import { useSyncExternalStore } from 'react';
import type { Kind } from '../lib/store.ts';

/** Summaries opened from other pages. A stack, so a skill opened from a card can go back to it. */
export type PeekItem = { kind: Kind; id: number };
let stack: PeekItem[] = [];
const subs = new Set<() => void>();
const set = (s: PeekItem[]) => { stack = s; subs.forEach((f) => f()); };
export const openPeek = (kind: Kind, id: number) => {
  const top = stack.at(-1);
  if (top?.kind !== kind || top.id !== id) set([...stack, { kind, id }]);
};
export const backPeek = () => set(stack.slice(0, -1));
export const closePeek = () => { if (stack.length) set([]); };
export const usePeek = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => stack);
