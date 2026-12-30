import { useSyncExternalStore } from 'react';

export type Kind = 'support' | 'trainee' | 'skill';
export type DeckSlot = { id: number; lb: number; bond: number } | null;
export type Deck = { n: string; s: DeckSlot[] };
export const emptySlots = (): DeckSlot[] => [null, null, null, null, null, null];
/** A copy with two places traded. */
export const swapped = <T,>(l: T[], a: number, b: number): T[] => l.map((x, i) => (i === a ? l[b] : i === b ? l[a] : x));
type State = {
  /** support id -> limit break 0..4 */
  owned: Record<number, number>;
  /** comparison boards: any number of ids per kind */
  board: Record<Kind, number[]>;
  /** event id -> what the player saw each choice do */
  notes: Record<number, string[]>;
  /** Saved decks; `deckAt` is the open one. */
  decks: Deck[];
  deckAt: number;
  /** Races on the player's own schedule, as year * 1000000 + race id. */
  plan: number[];
  ownedOnly: boolean;
  lb: number;
};

const KEY = 'umadex.v1';
const initial: State = {
  owned: {}, board: { support: [], trainee: [], skill: [] }, notes: {}, decks: [{ n: 'Deck 1', s: emptySlots() }], deckAt: 0, plan: [], ownedOnly: false, lb: 4,
};
const read = (): State => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const { deck, ...rest } = s; // before decks had names there was only one
    const decks = s.decks?.length ? s.decks : deck ? [{ n: 'Deck 1', s: deck }] : initial.decks;
    return { ...initial, ...rest, decks, deckAt: Math.min(s.deckAt ?? 0, decks.length - 1), board: { ...initial.board, ...s.board } };
  } catch {
    return initial;
  }
};

let state = read();
const subs = new Set<() => void>();
export const getState = () => state;
export function update(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: keep working in memory.
  }
  subs.forEach((f) => f());
}
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = read();
  subs.forEach((f) => f());
});

export const useStore = <T,>(pick: (s: State) => T): T =>
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => pick(state));

export const togglePin = (kind: Kind, id: number) =>
  update((s) => {
    const b = s.board[kind];
    return { board: { ...s.board, [kind]: b.includes(id) ? b.filter((x) => x !== id) : [...b, id] } };
  });
export const setBoard = (kind: Kind, ids: number[]) => update((s) => ({ board: { ...s.board, [kind]: [...new Set(ids)] } }));
export const setOwned = (id: number, lb: number | null) =>
  update((s) => {
    const owned = { ...s.owned };
    if (lb === null) delete owned[id];
    else owned[id] = lb;
    return { owned };
  });
let forced: number | null = null;
/** LB to show for a card: the real one if owned, otherwise the global "view at" setting. */
export const viewLb = (id: number, s: State = state) => forced ?? (s.ownedOnly && id in s.owned ? s.owned[id] : s.lb);
/** Runs `f` with every card at one limit break, whatever the settings say. null leaves them alone. */
export function atLb<T>(lb: number | null, f: () => T): T {
  const was = forced;
  forced = lb;
  try { return f(); } finally { forced = was; }
}

// ---------------------------------------------------------------- collection import

export type ImportResult = { owned: Record<number, number>; unknown: number; format: 'text' | 'json' | 'supoka' | 'umadex'; at?: string };

const ID_KEYS = ['support_card_id', 'supportCardId', 'support_id', 'card_id', 'cardId', 'id'];
const LB_KEYS = ['limit_break_count', 'limitBreakCount', 'limit_break', 'limitBreak', 'lb', 'mlb'];

/**
 * Accepts supoka.json, an Umadex export, any JSON holding support card objects at any depth (game API dumps,
 * other tools' exports), an {id: lb} map, or plain "30028 4" lines.
 */
export function parseCollection(text: string, known: Set<number>): ImportResult {
  const owned: Record<number, number> = {};
  let unknown = 0;
  const put = (id: number, lb: unknown) => {
    if (!known.has(id)) {
      if (id >= 10000 && id < 40000) unknown++;
      return;
    }
    const n = Number(lb);
    owned[id] = Math.max(owned[id] ?? 0, Number.isFinite(n) ? Math.min(4, Math.max(0, Math.round(n))) : 0);
  };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    for (const line of text.split(/\r?\n/)) {
      const m = /\b([123]\d{4})\b(?:\D+([0-4])\b)?/.exec(line);
      if (m) put(+m[1], m[2] ?? 0);
    }
    return { owned, unknown, format: 'text' };
  }
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) {
      x.forEach((v) => (typeof v === 'number' ? put(v, 0) : walk(v)));
      return;
    }
    if (!x || typeof x !== 'object') return;
    const o = x as Record<string, unknown>;
    const idKey = ID_KEYS.find((k) => k in o && known.has(Number(o[k])));
    if (idKey) {
      put(Number(o[idKey]), o[LB_KEYS.find((k) => k in o) ?? ''] ?? 0);
      return;
    }
    // Named as a support card, but not one we have: count it, so the import can say so.
    const other = ID_KEYS.slice(0, 3).find((k) => k in o);
    if (other) { put(Number(o[other]), 0); return; }
    for (const [k, v] of Object.entries(o)) {
      if (/^[123]\d{4}$/.test(k) && typeof v === 'number') put(+k, v);
      else walk(v);
    }
  };
  // Our own export also holds decks, whose cards may not be owned.
  const own = json as { app?: string; owned?: unknown; source?: string; dumped_at?: unknown } | null;
  walk(own?.app === 'umadex' ? own.owned : json);
  const format = own?.app === 'umadex' ? 'umadex' : own?.source === 'supoka' ? 'supoka' : 'json';
  return { owned, unknown, format, ...(format === 'supoka' && own?.dumped_at ? { at: String(own.dumped_at) } : {}) };
}
