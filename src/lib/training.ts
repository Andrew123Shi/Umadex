import type { Scenario, Support } from '../data.ts';
import { effectsAt, FX, lbLevel, NO_FAIL, type UniqueContext } from './effects.ts';
import { blueWisdom, type Grand, insightEnergyCut, insightTraining, treeBonus } from './grandmasters.ts';

export type DeckCard = {
  card: Support; lb: number; bond: number;
  /** Exact card level, when it is not one of the limit break caps. */
  level?: number;
  /** false switches her unique effect off. */
  unique?: boolean;
  /** Group cards only: Pure Passion is active, so her trainings count as Friendship Training. */
  passion?: boolean;
};
export type TrainingSetup = {
  scenario: Scenario; fail: number[][]; levels: number[]; growth: number[]; mood: number; energy: number; maxEnergy?: number;
  /** Partners on the training that are not support cards (director, reporter, team members). */
  extras: number; fans: number; speedSkills: number; stacks?: number; bonus: ScenarioBonus;
  /** Her stats before the training. Gains past 1200 are halved. */
  current?: number[];
};
/** Scenario mechanics expressed as training modifiers. */
export type ScenarioBonus = {
  training: number; friendship: number; specialty: number; energyMul: number; noFail: boolean;
  /** Added after every multiplier: [speed, stamina, power, guts, wit, SP], plus energy. */
  flat: number[]; flatEnergy: number;
  grand: Grand | null;
};
export const NO_BONUS: ScenarioBonus = {
  training: 0, friendship: 0, specialty: 0, energyMul: 1, noFail: false, flat: [0, 0, 0, 0, 0, 0], flatEnergy: 0, grand: null,
};

export const levelKnown = (s: Scenario, level: number) => !!s.lv[level - 1];
/** A level the sources do not cover is interpolated between Lv1 and Lv5, and flagged in the UI. */
export function facilityBase(s: Scenario, t: number, level: number): number[] {
  const at = s.lv[Math.min(5, Math.max(1, level)) - 1];
  if (at) return at[t];
  return s.lv[0]![t].map((a, i) => Math.round(a + ((s.lv[4]![t][i] - a) * (level - 1)) / 4));
}

export const levelOf = (d: DeckCard) => d.level ?? lbLevel(d.card.r, d.lb);
export const isFriendship = (d: DeckCard, t: number, b: ScenarioBonus) =>
  d.card.k !== 5 && (b.grand?.wisdom === 2 || (d.card.k === 6 ? !!d.passion : d.card.k === t && d.bond >= 80));
/** Stat points past 1200 count half. */
export const halve = (now: number, n: number) => { const full = Math.min(n, Math.max(0, 1200 - now)); return full + Math.floor((n - full) / 2); };

export type TrainingResult = {
  stats: number[]; sp: number; energy: number; fail: number; rainbow: number; total: number;
  /** The part of stats and SP that came from the scenario rather than the training itself. */
  extra: number[];
  factors: { base: number[]; bonus: number[]; mood: number; training: number; support: number; friendship: number };
};

const CAP = 100;

export function simulate(t: number, here: DeckCard[], deck: DeckCard[], s: TrainingSetup): TrainingResult {
  const g = s.bonus.grand;
  const red = g?.wisdom === 0;
  const base = red && s.scenario.red ? s.scenario.red[t] : facilityBase(s.scenario, t, s.levels[t]);
  const level = red ? 5 : s.levels[t];
  const maxEnergy = s.maxEnergy ?? 100;
  const energyNow = red ? Math.min(maxEnergy, s.energy + 50) : s.energy;
  const mood = red ? 2 : s.mood;
  const deckBond = deck.reduce((n, d) => n + d.bond, 0);
  const kinds = deck.map((d) => d.card.k);
  const bonus = [0, 0, 0, 0, 0, 0];
  let moodEff = 0;
  let train = s.bonus.training;
  let friend = 1;
  let energyCut = 0;
  let failMul = 1;
  let witRec = 0;
  let rainbow = 0;
  for (const d of here) {
    const isRainbow = isFriendship(d, t, s.bonus);
    const ctx: Partial<UniqueContext> = {
      on: d.unique !== false, bond: d.bond, friendshipTraining: isRainbow, onSpecialty: d.card.k === t, partners: here.length - 1,
      facility: level, energy: energyNow, maxEnergy, deckBond, deck: kinds, fans: s.fans, speedSkills: s.speedSkills,
      ...(s.stacks === undefined ? {} : { stacks: s.stacks }),
    };
    const e = effectsAt(d.card, levelOf(d), ctx);
    const v = (k: number) => e.get(k) ?? 0;
    FX.statBonus.forEach((k, i) => (bonus[i] += v(k)));
    bonus[5] += v(FX.sp);
    moodEff += v(FX.mood);
    train += v(FX.training);
    energyCut += v(FX.energy);
    failMul *= (1 - v(FX.failure) / 100) * (1 - v(NO_FAIL) / 100);
    if (isRainbow) {
      rainbow++;
      friend *= 1 + v(FX.friendship) / 100;
      witRec += v(FX.witRec);
    }
  }
  if (rainbow) friend *= 1 + s.bonus.friendship / 100;
  const moodMul = 1 + mood * 0.1 * (1 + moodEff / 100);
  const trainMul = 1 + train / 100;
  const supportMul = 1 + 0.05 * (here.length + s.extras);
  const mul = moodMul * trainMul * supportMul * friend;
  // The training's own gain. Growth never applies to skill points.
  const own = [0, 1, 2, 3, 4, 5].map((i) =>
    (base[i] ? Math.min(CAP, Math.floor((base[i] + bonus[i]) * mul * (i < 5 ? 1 + s.growth[i] / 100 : 1) + 1e-6)) : 0));
  const extra = own.map((n, i) => (n || s.bonus.flat[i] ? s.bonus.flat[i] : 0));
  if (g) {
    const tree = treeBonus(g);
    const eff = 100 + insightTraining(g);
    own.forEach((n, i) => { if (n) extra[i] += Math.floor(((n + tree[i]) * eff) / 100 + 1e-6) - n; });
    if (g.wisdom === 1) blueWisdom(g, here.map((d) => d.card.k)).forEach((n, i) => (extra[i] += n));
  }
  const now = s.current ?? [0, 0, 0, 0, 0];
  const got = own.map((n, i) => {
    if (i === 5) return n + extra[i];
    const a = halve(now[i], n);
    extra[i] = halve(now[i] + a, extra[i]);
    return a + extra[i];
  });
  const cost = base[6] < 0 ? Math.floor(Math.floor(-base[6] * s.bonus.energyMul * Math.max(0, 1 - energyCut / 100)) * (g ? 1 - insightEnergyCut(g) / 100 : 1) + 1e-6) : 0;
  const energy = (base[6] < 0 ? -cost : base[6] + witRec) + s.bonus.flatEnergy;
  const x0 = s.fail[t][level - 1];
  const raw = energyNow >= x0 ? 0 : ((100 - energyNow) * (x0 - energyNow)) / 40;
  const fail = s.bonus.noFail ? 0 : Math.min(99, Math.ceil(Math.min(99, raw) * failMul));
  const stats = got.slice(0, 5);
  return {
    stats, sp: got[5], energy, fail, rainbow, extra, total: stats.reduce((a, b) => a + b, 0),
    factors: { base, bonus, mood: moodMul, training: trainMul, support: supportMul, friendship: friend },
  };
}

/** Chance she shows up at each training; index 5 is "absent". Specialty Priority adds weight to one facility. */
export function placement(card: Support, specialty: number): number[] {
  const w = [100, 100, 100, 100, 100, 50];
  if (card.k < 5) w[card.k] += specialty;
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}

export const placementOf = (d: DeckCard, bonus = 0) =>
  placement(d.card, (effectsAt(d.card, levelOf(d), { on: d.unique !== false, bond: d.bond }).get(FX.specialty) ?? 0) + bonus);

export type Expected = { mean: number[]; sp: number; total: number; rainbow: number; energy: number; fail: number };

/** Exact expectation for each facility: every attendance combination, weighted by its probability. */
export function expectedTurn(deck: DeckCard[], s: TrainingSetup): Expected[] {
  const probs = deck.map((d) => placementOf(d, s.bonus.specialty));
  return [0, 1, 2, 3, 4].map((t) => {
    const out: Expected = { mean: [0, 0, 0, 0, 0], sp: 0, total: 0, rainbow: 0, energy: 0, fail: 0 };
    for (let mask = 0; mask < 1 << deck.length; mask++) {
      let p = 1;
      const here: DeckCard[] = [];
      deck.forEach((d, i) => {
        if (mask & (1 << i)) {
          p *= probs[i][t];
          here.push(d);
        } else p *= 1 - probs[i][t];
      });
      if (!p) continue;
      const r = simulate(t, here, deck, s);
      r.stats.forEach((v, i) => (out.mean[i] += p * v));
      out.sp += p * r.sp;
      out.total += p * r.total;
      out.energy += p * r.energy;
      out.fail += p * r.fail;
      if (r.rainbow) out.rainbow += p;
    }
    return out;
  });
}

// ---------------------------------------------------------------- career value of one card

export type ValueModel = { turns: number; offSpecialty: number; partners: number; facility: number; mood: number; spWeight: number; raceStats: number };
export const DEFAULT_MODEL: ValueModel = { turns: 40, offSpecialty: 25, partners: 1, facility: 3, mood: 2, spWeight: 0.5, raceStats: 250 };
export type CardValue = { start: number; train: number; rainbow: number; race: number; total: number; bondTurn: number };

const NO_GROWTH = [0, 0, 0, 0, 0];

/**
 * Rough stat points one card adds over a career, compared with an empty slot.
 * Deliberately simple and fully adjustable: it ranks limit breaks, it does not predict a run.
 */
export function cardValue(card: Support, lb: number, m: ValueModel, scenario: Scenario, fail: number[][]): CardValue {
  const level = lbLevel(card.r, lb);
  const e = effectsAt(card, level, { bond: 0, deck: [card.k] });
  const start = FX.initStat.reduce((n, k) => n + (e.get(k) ?? 0), 0);
  const race = (m.raceStats * (e.get(FX.race) ?? 0)) / 100;
  const setup: TrainingSetup = {
    scenario, fail, levels: [m.facility, m.facility, m.facility, m.facility, m.facility], growth: NO_GROWTH, mood: m.mood,
    energy: 70, extras: m.partners, fans: 100000, speedSkills: 3, bonus: NO_BONUS,
  };
  const others: DeckCard[] = [];
  const gain = (bond: number): [number, number] => {
    const d = { card, lb, bond };
    const p = placementOf(d);
    let normal = 0;
    let rainbow = 0;
    for (let t = 0; t < 5; t++) {
      const pick = card.k === t ? 1 : m.offSpecialty / 100;
      const w = simulate(t, [d, ...others], [d], setup);
      const o = simulate(t, others, [], setup);
      const delta = p[t] * pick * (w.total - o.total + m.spWeight * (w.sp - o.sp));
      if (w.rainbow) rainbow += delta;
      else normal += delta;
    }
    return [normal, rainbow];
  };
  const p = placementOf({ card, lb, bond: 0 });
  const seen = p.slice(0, 5).reduce((n, x, t) => n + x * (card.k === t ? 1 : m.offSpecialty / 100), 0);
  const bondTurn = Math.min(m.turns, Math.max(0, 80 - (e.get(FX.initBond) ?? 0)) / 7 / seen);
  const [n0] = gain(0);
  const [n1, r1] = gain(100);
  const train = n0 * bondTurn + n1 * (m.turns - bondTurn);
  const rainbow = r1 * (m.turns - bondTurn);
  return { start, train, rainbow, race, total: start + train + rainbow + race, bondTurn };
}
