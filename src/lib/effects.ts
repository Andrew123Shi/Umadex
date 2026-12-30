import type { Support, UniqueFx } from '../data.ts';

export const LV_BREAKS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
/** Level cap at LB0..LB4 by rarity (R, SR, SSR). */
export const LB_CAPS: Record<number, number[]> = { 1: [20, 25, 30, 35, 40], 2: [25, 30, 35, 40, 45], 3: [30, 35, 40, 45, 50] };
export const lbLevel = (r: number, lb: number) => LB_CAPS[r][lb];

export const FX = {
  friendship: 1, mood: 2, statBonus: [3, 4, 5, 6, 7], training: 8, initStat: [9, 10, 11, 12, 13], initBond: 14, race: 15,
  fan: 16, hintLv: 17, hintRate: 18, specialty: 19, eventRec: 25, eventEff: 26, failure: 27, energy: 28, sp: 30, witRec: 31,
};
const PERCENT = new Set([1, 2, 8, 15, 16, 18, 25, 26, 27, 28, 112]);
export const fmtFx = (type: number, v: number) => (PERCENT.has(type) ? `${v}%` : type === 17 ? `Lv +${v}` : `+${v}`);

/**
 * Value of one effect row at a level. -1 marks "no breakpoint here"; between two real
 * breakpoints the game interpolates and floors. (926 rows restate the old value right before
 * a ramp, which only makes sense with interpolation.) Before the first breakpoint it is locked.
 */
export function rowAt(row: number[], level: number): number {
  let lo = -1;
  let hi = -1;
  for (let i = 0; i < LV_BREAKS.length; i++) {
    if (row[i + 1] === -1) continue;
    if (LV_BREAKS[i] <= level) lo = i;
    else {
      hi = i;
      break;
    }
  }
  if (lo < 0) return 0;
  const a = row[lo + 1];
  if (hi < 0) return a;
  return Math.floor(a + ((row[hi + 1] - a) * (level - LV_BREAKS[lo])) / (LV_BREAKS[hi] - LV_BREAKS[lo]));
}
export const unlockLevel = (row: number[]) => LV_BREAKS[row.slice(1).findIndex((v) => v !== -1)] ?? 1;

/** Effects from the level table only. */
export function baseEffects(card: Support, level: number): Map<number, number> {
  const m = new Map<number, number>();
  for (const row of card.fx) {
    const v = rowAt(row, level);
    if (v) m.set(row[0], v);
  }
  return m;
}

export type UniqueContext = {
  /** false leaves the unique effect out entirely. */
  on: boolean;
  bond: number; friendshipTraining: boolean; onSpecialty: boolean;
  /** Other support cards on the same training. */
  partners: number;
  facility: number; energy: number; maxEnergy: number; deckBond: number;
  /** Card type of every card in the deck, herself included. */
  deck: number[];
  fans: number; speedSkills: number; stacks: number;
};
export const DEFAULT_CTX: UniqueContext = {
  on: true, bond: 100, friendshipTraining: false, onSpecialty: true, partners: 0, facility: 3, energy: 70, maxEnergy: 120, deckBond: 480,
  deck: [0, 0, 1, 2, 4, 5], fans: 100000, speedSkills: 3, stacks: 3,
};

/** Not a card effect of its own in the game data: a chance that the failure rate drops to zero (unique type 112). */
export const NO_FAIL = 112;
const MODELLED = new Set([101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116]);
export const uniqueIsModelled = (card: Support) => !card.uq || card.uq.fx.every((f) => f[0] < 32 || MODELLED.has(f[0]));
export const fxName = (type: number, names: Record<string, string>) => (type === NO_FAIL ? 'No-Failure Chance' : names[type]);
/** Uniques whose value moves with the situation, as opposed to a fixed bonus. */
export const uniqueIsSituational = (card: Support) => !!card.uq?.fx.some((f) => f[0] >= 100);

/** What the unique effect is worth right now, as [type, value] pairs. */
export function uniqueEffects(card: Support, level: number, c: UniqueContext): [number, number][] {
  if (!c.on || !card.uq || level < card.uq.lv) return [];
  const out: [number, number][] = [];
  for (const f of card.uq.fx) out.push(...resolveUnique(f, c));
  return out;
}

function resolveUnique([type, v, a, b, x, y]: UniqueFx, c: UniqueContext): [number, number][] {
  if (type < 100) return [[type, v]];
  switch (type) {
    case 101: // while bond >= v
      return c.bond >= v ? ([[a, b], [x, y]] as [number, number][]).filter((p) => p[0] && p[1]) : [];
    case 102: // bond >= v and not on her preferred training
      return c.bond >= v && !c.onSpecialty ? [[8, a]] : [];
    case 103: // v+ different card types in the deck
      return new Set(c.deck).size >= v ? [[8, a]] : [];
    case 104: // 1% per v fans, up to a
      return [[8, Math.min(a, Math.floor(c.fans / v))]];
    case 105: { // each card in the deck adds v to its own initial stat; Pal and Group add a to all five
      const init = [0, 0, 0, 0, 0];
      for (const k of c.deck) k < 5 ? (init[k] += v) : init.forEach((_, i) => (init[i] += a));
      return init.flatMap((n, i): [number, number][] => (n ? [[FX.initStat[i], n]] : []));
    }
    case 106: // +b friendship bonus per friendship training together, up to v stacks
      return [[a, b * Math.min(v, c.stacks)]];
    case 107: // y% at full energy, +1% for every a energy missing, up to x
      return [[v, Math.min(x, y + Math.floor(Math.max(0, 100 - c.energy) / a))]];
    case 108: // grows with maximum energy: x at a, y at a + 20, one step per 4 points
      return [[v, x + ((y - x) / 5) * Math.floor(Math.max(0, Math.min(c.maxEnergy, a + 20) - a) / 4)]];
    case 109: // 1% per a total bond in the deck
      return [[v, Math.floor(c.deckBond / a)]];
    case 110: // a% per support on the training, herself included
      return [[v, a * Math.min(5, c.partners + 1)]];
    case 111: // a% per facility level
      return [[v, a * Math.min(5, c.facility)]];
    case 112: // v% chance the failure rate becomes 0
      return [[NO_FAIL, v]];
    case 113: // only on friendship training
      return c.friendshipTraining ? [[v, a]] : [];
    case 114: // 1% per a energy, up to b
      return [[v, Math.min(b, Math.floor(c.energy / a))]];
    case 115: // every card in the deck starts with a more friendship, herself included
      return [[v, a]];
    case 116: // b% per speed skill, up to x
      return [[a, b * Math.min(x, c.speedSkills)]];
    default:
      return [];
  }
}

/** Friendship Bonus and Specialty Priority multiply with the unique; every other effect adds. */
const MULTIPLIES = new Set([FX.friendship, FX.specialty]);
export const joinUnique = (type: number, base: number, unique: number) =>
  (MULTIPLIES.has(type) ? Math.round(((100 + base) * (1 + unique / 100) - 100) * 100) / 100 : base + unique);

/** Level table plus unique. */
export function effectsAt(card: Support, level: number, ctx: Partial<UniqueContext> = {}): Map<number, number> {
  const m = baseEffects(card, level);
  for (const [t, v] of uniqueEffects(card, level, { ...DEFAULT_CTX, ...ctx })) {
    m.set(t, joinUnique(t, m.get(t) ?? 0, v));
  }
  return m;
}

export function describeUnique(f: UniqueFx, names: Record<string, string>): string {
  const [type, v, a, b, x, y] = f;
  const e = (t: number, n: number) => `${names[t]} ${fmtFx(t, n)}`;
  switch (type) {
    case 101:
      return `While friendship is ${v} or higher: ${[a && b ? e(a, b) : '', x && y ? e(x, y) : ''].filter(Boolean).join(', ')}`;
    case 102: return `${e(8, a)} on trainings that are not her specialty, at friendship ${v}+`;
    case 103: return `${e(8, a)} if the deck has ${v}+ different card types`;
    case 104: return `Training Effectiveness +1% per ${v.toLocaleString()} fans, up to ${a}%`;
    case 105: return `Each card in the deck gives +${v} to its own initial stat; Pal and Group cards give +${a} to all five`;
    case 106: return `${e(a, b)} per friendship training together, up to ${v} times`;
    case 107: return `${names[v]} ${y}% at full energy, rising to ${x}% as energy falls`;
    case 108: return `${names[v]} ${x}% at ${a} maximum energy, rising to ${y}% at ${a + 20}`;
    case 109: return `${names[v]} +1% per ${a} total friendship across the deck`;
    case 110: return `${names[v]} +${a}% per support card on the training, up to ${a * 5}%`;
    case 111: return `${names[v]} +${a}% per facility level`;
    case 112: return `${v}% chance that failure rate drops to 0%`;
    case 113: return `${e(v, a)} during friendship training`;
    case 114: return `${names[v]} +1% per ${a} energy, up to ${b}%`;
    case 115: return `Initial Friendship Gauge +${a} for every support card in the deck`;
    case 116: return `${names[a]} +${b}% per speed skill learned, up to ${x} skills`;
    default: return type < 100 ? e(type, v) : '';
  }
}

/** Place on a scale of 0 to 1 that puts `mid` halfway and `top` at the end. */
export const onScale = (v: number, [mid, top]: [number, number]) => (v <= mid ? v / mid / 2 : 0.5 + (v - mid) / (top - mid) / 2);
