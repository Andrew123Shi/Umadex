import { APTS, db, KINDS, LETTERS, RARITY, type Skill, STATS, type Support, type Trainee } from '../data.ts';
import { limits, lowerTiers, mainFx, skillGroups } from './conditions.ts';
import { effectsAt, fmtFx, FX, lbLevel } from './effects.ts';
import { getState, type Kind, viewLb } from './store.ts';
import { cardValue, DEFAULT_MODEL, NO_BONUS, placementOf, simulate } from './training.ts';

export type Metric<T> = {
  key: string; label: string; group: string; get: (x: T) => number; fmt: (v: number) => string; better: 1 | -1; core?: boolean;
  /** Narrow header for the table, and what the number means where that is not obvious. */
  short?: string; help?: string;
  /** Zero means "does not apply" for this entry, not a weakness. */
  blank?: (x: T) => boolean;
  /** One value per stat, drawn together in a single column, and the middle and top of their shared colour scale. */
  parts?: (x: T) => number[]; scale?: [mid: number, top: number];
  /** Second, smaller figure under the number. */
  under?: (x: T) => string;
  only?: 'table' | 'charts';
  /** What the table cell says when that is more than the number, and its tooltip. */
  text?: (x: T) => string; tip?: (x: T) => string;
};
const n0 = (v: number) => String(Math.round(v));
const n1 = (v: number) => (Math.round(v * 10) / 10).toString();
const pct = (v: number) => `${n1(v)}%`;

const latest = () => db.scenarios.list.filter((s) => s.live).at(-1)!;
const fx = (s: Support, t: number) => effectsAt(s, lbLevel(s.r, viewLb(s.id))).get(t) ?? 0;

/** One support alone on her specialty with friendship up: Lv3 facility, great mood, no other bonuses. */
export function soloRainbow(s: Support, lb: number): number {
  if (s.k === 5) return 0;
  const d = { card: s, lb, bond: 100, passion: true };
  const at = (t: number) => simulate(t, [d], [d], {
    scenario: latest(), fail: db.scenarios.fail, levels: [3, 3, 3, 3, 3], growth: [0, 0, 0, 0, 0], mood: 2, energy: 70, extras: 0,
    fans: 100000, speedSkills: 3, bonus: NO_BONUS,
  }).total;
  return s.k < 5 ? at(s.k) : Math.max(...[0, 1, 2, 3, 4].map(at));
}
const valueCache = new Map<string, number>();
const careerValue = (s: Support) => {
  const lb = viewLb(s.id);
  const k = `${s.id}:${lb}`;
  let v = valueCache.get(k);
  if (v === undefined) valueCache.set(k, (v = cardValue(s, lb, DEFAULT_MODEL, latest(), db.scenarios.fail).total));
  return v;
};

let supportMetrics: Metric<Support>[] | null = null;
export function metricsSupport(): Metric<Support>[] {
  if (supportMetrics) return supportMetrics;
  const e = (t: number, short: string, core = false, more: Partial<Metric<Support>> = {}): Metric<Support> => ({
    key: `fx${t}`, label: db.meta.effectNames[t], short, help: db.meta.effectHelp[t], group: 'Card effects', get: (s) => fx(s, t), fmt: (v) => fmtFx(t, Math.round(v * 10) / 10), better: 1, core, ...more,
  });
  const each = (l: number[]) => (s: Support) => l.map((t) => fx(s, t));
  const sum = (l: number[]) => (s: Support) => l.reduce((n, t) => n + fx(s, t), 0);
  const shows = (s: Support) => (s.k > 4 ? 0 : placementOf({ card: s, lb: viewLb(s.id), bond: 100 })[s.k] * 100);
  const most = (l: number[]) => Math.max(...db.supports.flatMap((s) => { const at = effectsAt(s, lbLevel(s.r, 4)); return l.map((t) => at.get(t) ?? 0); }));
  const always = { blank: () => true };
  const chart = { only: 'charts' as const };
  return (supportMetrics = [
    { key: 'value', label: 'Career Value', help: 'Estimated stat points this card adds over a career, using the assumptions on the Limit Breaks page.', group: 'Overall', get: careerValue, fmt: n0, better: 1, core: true },
    { key: 'solo', label: 'Solo Friendship Gain', short: 'Solo Gain', help: 'Stats from one friendship training with only this card: Lv 3 facility, Great mood, 70 energy.', group: 'Overall', get: (s) => soloRainbow(s, viewLb(s.id)), fmt: n0, better: 1, core: true },
    e(1, 'Friend Bonus', true), e(2, 'Mood Effect', true), e(8, 'Train Effect', true),
    { key: 'bonus', label: 'Stat Bonus', group: 'Card effects', get: sum(FX.statBonus), fmt: n0, better: 1, parts: each(FX.statBonus), scale: [1, most(FX.statBonus)], only: 'table' },
    e(3, '', false, chart), e(4, '', false, chart), e(5, '', false, chart), e(6, '', false, chart), e(7, '', false, chart), e(30, 'SP Bonus', true),
    e(19, 'Spec. Priority', true, { help: 'Below it: chance of appearing on the specialty training each turn.', under: (s) => (s.k > 4 ? '' : `${Math.round(shows(s))}%`) }),
    { key: 'spec', label: 'Appears on Specialty', group: 'Overall', get: shows, fmt: pct, better: 1, core: true, only: 'charts' },
    e(15, 'Race Bonus', true), e(16, 'Fan Bonus'), e(14, 'Initial Friend', true), e(17, 'Hint Levels', true), e(18, 'Hint Freq.', true),
    e(27, 'Fail Protect', false, always), e(28, 'Energy Cost', false, always), e(31, 'Wit Recov.', false, { blank: (s) => s.k !== 4 }), e(25, 'Event Recov.', false, always), e(26, 'Event Effect', false, always),
    { key: 'init', label: 'Total Initial Stats', short: 'Total Initial', group: 'Card effects', get: sum(FX.initStat), fmt: n0, better: 1 },
    { key: 'inits', label: 'Initial Stats', group: 'Card effects', get: sum(FX.initStat), fmt: n0, better: 1, parts: each(FX.initStat), scale: [20, most(FX.initStat)], only: 'table' },
    e(9, '', false, chart), e(10, '', false, chart), e(11, '', false, chart), e(12, '', false, chart), e(13, '', false, chart),
  ]);
}

let traineeMetrics: Metric<Trainee>[] | null = null;
export function metricsTrainee(): Metric<Trainee>[] {
  const max = (t: Trainee) => t.stars[t.stars.length - 1].s;
  return (traineeMetrics ??= [
    ...STATS.map((s, i): Metric<Trainee> => ({ key: `g${i}`, label: `${s} Growth`, group: 'Growth', get: (t) => t.grow[i], fmt: (v) => `${v ? '+' : ''}${v}%`, better: 1, core: true })),
    ...STATS.map((s, i): Metric<Trainee> => ({ key: `s${i}`, label: `${s} at 5★`, group: 'Base stats', get: (t) => max(t)[i], fmt: n0, better: 1 })),
    { key: 'apt', label: 'Aptitudes at A or Better', short: 'A or Better', group: 'Overall', get: (t) => t.apt.filter((a) => a >= 7).length, fmt: n0, better: 1, core: true },
    { key: 'aptB', label: 'Aptitudes at B or Better', short: 'B or Better', group: 'Overall', get: (t) => t.apt.filter((a) => a >= 6).length, fmt: n0, better: 1, core: true },
    ...APTS.map((a, i): Metric<Trainee> => ({ key: `a${i}`, label: a, group: 'Aptitude', get: (t) => t.apt[i], fmt: (v) => LETTERS[Math.round(v)], better: 1, core: true })),
  ]);
}

let skillMetrics: Metric<Skill>[] | null = null;
/** Everything it takes to own a skill: its own cost and that of the versions below it. */
export const needs = (s: Skill) => lowerTiers(s, db.family.get(s.g));
export const totalCost = (s: Skill) => needs(s).reduce((n, x) => n + x.sp!, s.sp ?? 0);
export const costText = (s: Skill) => (!s.sp ? '' : needs(s).length ? `${s.sp} (${totalCost(s)})` : String(s.sp));
export const costTip = (s: Skill) => (needs(s).length ? `${[...needs(s), s].map((x) => `${x.n}: ${x.sp} SP`).join('\n')}\nTotal: ${totalCost(s)} SP` : '');
export const RATING_TIP = "Contribution to Trainee's Overall Rating";
export const sourceCount = (id: number) => {
  const s = db.sources.get(id);
  return s ? s.hint.length + s.event.filter((x) => !s.hint.includes(x)).length + s.innate.length + s.awaken.length + s.unique.length + s.evo.length : 0;
};
export function metricsSkill(): Metric<Skill>[] {
  const ms = (v: number) => String(parseFloat(v.toFixed(3)));
  return (skillMetrics ??= [
    { key: 'v', label: 'Target Speed (m/s)', group: 'Effect', get: (s) => mainFx(s, 27), fmt: ms, better: 1, core: true },
    { key: 'cv', label: 'Current Speed (m/s)', group: 'Effect', get: (s) => Math.max(mainFx(s, 21), mainFx(s, 22)), fmt: ms, better: 1 },
    { key: 'ac', label: 'Acceleration (m/s²)', group: 'Effect', get: (s) => mainFx(s, 31), fmt: ms, better: 1, core: true },
    { key: 'hp', label: 'Stamina Recovery (%)', group: 'Effect', get: (s) => mainFx(s, 9) * 100, fmt: ms, better: 1, core: true },
    { key: 'dur', label: 'Base Duration (s)', group: 'Effect', get: (s) => Math.max(0, ...s.tr.map((t) => t.dur)), fmt: ms, better: 1, core: true },
    { key: 'sp', label: 'Skill Point Cost', help: 'In parentheses: the total with the versions that have to be bought first.', group: 'Overall', get: totalCost, fmt: n0, better: -1, core: true, text: costText, tip: costTip },
    { key: 'score', label: 'Rating Contribution', help: RATING_TIP, group: 'Overall', get: (s) => s.score, fmt: n0, better: 1, core: true },
    { key: 'scoreEff', label: 'Rating per SP', help: 'Rating Contribution divided by the total skill point cost.', group: 'Overall', get: (s) => (s.sp ? s.score / totalCost(s) : 0), fmt: (v) => v.toFixed(2), better: 1, core: true, tip: (s) => (needs(s).length ? `${s.score} / ${totalCost(s)} SP` : '') },
    { key: 'src', label: 'Sources', group: 'Overall', get: (s) => sourceCount(s.id), fmt: n0, better: 1 },
  ]);
}

export type Row = { id: number; name: string; sub: string; img: string; link: string; color: string; text: string };
export function rowsFor(kind: Kind): Row[] {
  if (kind === 'support')
    return db.supports.map((s) => ({
      id: s.id, name: s.n, sub: `[${s.ep}]`, img: `support/${s.id}`, link: `/supports/${s.id}`,
      color: ['var(--spd)', 'var(--sta)', 'var(--pow)', 'var(--gut)', 'var(--wit)', 'var(--pal)', 'var(--grp)'][s.k], text: `${s.n} ${s.ep} ${KINDS[s.k]} ${RARITY[s.r]}`.toLowerCase(),
    }));
  if (kind === 'trainee')
    return db.trainees.map((t) => ({ id: t.id, name: t.n, sub: `[${t.ep}]`, img: `trainee/${t.id}`, link: `/trainees/${t.id}`, color: ['', 'var(--spd)', 'var(--wit)', 'var(--pow)', 'var(--gut)'][t.style] || 'var(--mut)', text: `${t.n} ${t.ep}`.toLowerCase() }));
  return db.skills.map((s) => ({ id: s.id, name: s.n, sub: s.from ? `Inherited. ${s.d}` : s.d, img: `skill/${s.ic}`, link: `/skills/${s.id}`, color: `var(--r-${s.from ? 'inherited' : ['', 'white', 'gold', 'unique', 'unique', 'unique', 'evo'][s.r]})`, text: `${s.n} ${s.d} ${skillGroups(s).join(' ')}${s.from ? ' inherited' : ''}`.toLowerCase() }));
}

export const inOwned = (id: number) => id in getState().owned;
export { limits };
