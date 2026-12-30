import type { Course, Skill, SkillEffect } from '../data.ts';

export type Clause = { key: string; op: string; val: number };
/** "@" separates alternatives, "&" joins requirements. */
export const parseCondition = (s: string): Clause[][] =>
  s.split('@').filter(Boolean).map((alt) =>
    alt.split('&').map((c) => {
      const m = /^([a-z_0-9]+)(==|!=|>=|<=|>|<)(-?\d+)$/.exec(c.trim());
      return m ? { key: m[1], op: m[2], val: +m[3] } : { key: c.trim(), op: '', val: 0 };
    }));

const PHASE = ['early-race', 'mid-race', 'late-race', 'last spurt'];
const ENUMS: Record<string, [string, Record<number, string>]> = {
  distance_type: ['', { 1: 'Sprint race', 2: 'Mile race', 3: 'Medium race', 4: 'Long race' }],
  running_style: ['', { 1: 'Front Runner', 2: 'Pace Chaser', 3: 'Late Surger', 4: 'End Closer' }],
  ground_type: ['', { 1: 'Turf', 2: 'Dirt' }],
  ground_condition: ['', { 1: 'Firm ground', 2: 'Good ground', 3: 'Soft ground', 4: 'Heavy ground' }],
  weather: ['', { 1: 'Sunny', 2: 'Cloudy', 3: 'Rainy', 4: 'Snowy' }],
  season: ['', { 1: 'Spring', 2: 'Summer', 3: 'Fall', 4: 'Winter', 5: 'Spring (cherry blossom)' }],
  rotation: ['', { 1: 'Right-handed track', 2: 'Left-handed track', 4: 'Straight track' }],
  track_id: ['', {
    10001: 'Sapporo', 10002: 'Hakodate', 10003: 'Niigata', 10004: 'Fukushima', 10005: 'Nakayama', 10006: 'Tokyo', 10007: 'Chukyo',
    10008: 'Kyoto', 10009: 'Hanshin', 10010: 'Kokura', 10101: 'Oi', 10103: 'Kawasaki', 10104: 'Funabashi', 10105: 'Morioka', 10201: 'Longchamp',
  }],
  time: ['', { 1: 'Morning', 2: 'Daytime', 3: 'Evening', 4: 'Night' }],
  grade: ['', { 100: 'G1', 200: 'G2', 300: 'G3', 400: 'OP' }],
  motivation: ['mood ', { 1: 'Awful', 2: 'Bad', 3: 'Normal', 4: 'Good', 5: 'Great' }],
  slope: ['', { 0: 'on flat ground', 1: 'on an uphill', 2: 'on a downhill' }],
  straight_front_type: ['', { 1: 'on the home straight', 2: 'on the back straight' }],
  lane_type: ['in the ', { 0: 'innermost lane', 1: 'inner lanes', 2: 'middle lanes', 3: 'outer lanes' }],
};
const FLAGS: Record<string, [string, string]> = {
  is_finalcorner: ['from the final corner onward', 'before the final corner'],
  is_finalcorner_laterhalf: ['second half of the final corner', 'not in the second half of the final corner'],
  is_finalcorner_random: ['random point on the final corner', ''],
  is_lastspurt: ['during the last spurt', 'before the last spurt'],
  is_last_straight: ['on the final straight', 'before the final straight'],
  is_last_straight_onetime: ['on entering the final straight', ''],
  last_straight_random: ['random point on the final straight', ''],
  all_corner_random: ['random point on any corner', ''],
  straight_random: ['random point on a straight', ''],
  down_slope_random: ['random point on a downhill', ''],
  up_slope_random: ['random point on an uphill', ''],
  is_overtake: ['while targeting someone to overtake', 'while not targeting anyone to overtake'],
  is_surrounded: ['while surrounded', 'while not surrounded'],
  is_behind_in: ['with an Uma close behind on the inside', ''],
  is_move_lane: ['while changing lanes', 'while holding her lane'],
  is_badstart: ['after a late start', 'without a late start'],
  is_temptation: ['while rushed', 'while not rushed'],
  is_basis_distance: ['standard distance (multiple of 400m)', 'non-standard distance'],
  is_dirtgrade: ['dirt graded race', 'not a dirt graded race'],
  is_activate_any_skill: ['when another of her skills activates', ''],
  is_other_character_activate_advantage_skill: ['when another Uma activates a buff', ''],
  is_activate_other_skill_detail: ['when another of her skills activates', ''],
  blocked_front: ['while blocked in front', 'while not blocked in front'],
  always: ['always active', ''],
};
const cmp: Record<string, string> = { '==': 'exactly', '>=': 'at least', '<=': 'at most', '>': 'more than', '<': 'less than', '!=': 'not' };
const NUM: Record<string, (c: string, v: number, op: string) => string> = {
  order: (c, v, op) => (op === '==' ? `in ${ord(v)} place` : op === '<=' ? `in ${ord(v)} place or better` : op === '>=' ? `in ${ord(v)} place or worse` : `position ${c} ${v}`),
  order_rate: (_, v, op) => (op.startsWith('<') ? `in the top ${v}% of the field` : op.startsWith('>') ? `in the bottom ${100 - v}% of the field` : `at ${v}% of the field`),
  remain_distance: (c, v, op) => (op === '==' ? `with ${v}m left` : `with ${c} ${v}m left`),
  distance_rate: (_, v, op) => (op.startsWith('>') ? `past ${v}% of the race` : op.startsWith('<') ? `before ${v}% of the race` : `at ${v}% of the race`),
  distance_rate_after_random: (_, v) => `random point after ${v}% of the race`,
  accumulatetime: (c, v) => `${c} ${v}s into the race`,
  hp_per: (c, v) => `with ${c} ${v}% stamina left`,
  popularity: (c, v, op) => (op === '==' ? `as the ${ord(v)} favourite` : `popularity ${c} ${v}`),
  post_number: (c, v) => `gate block ${c} ${v}`,
  base_power: (c, v) => `${c} ${v} base Power`,
  random_lot: (_, v) => `${v}% chance`,
  bashin_diff_infront: (c, v) => `${c} ${v} lengths behind the Uma in front`,
  bashin_diff_behind: (c, v) => `${c} ${v} lengths ahead of the Uma behind`,
  distance_diff_top: (c, v) => `${c} ${v}m behind the leader`,
  distance_diff_rate: (c, v) => `${c} ${v}% back through the pack`,
  near_count: (c, v) => `${c} ${v} Umas nearby`,
  change_order_onetime: (_, v, op) => (op === '<' && v === 0 ? 'on passing someone' : op === '>' && v === 0 ? 'on being passed' : `position change ${op} ${v}`),
  change_order_up_end_after: (c, v) => `having passed ${c} ${v} in the late-race`,
  change_order_up_finalcorner_after: (c, v) => `having passed ${c} ${v} since the final corner`,
  activate_count_all: (c, v) => `${c} ${v} skills activated so far`,
  activate_count_start: (c, v) => `${c} ${v} skills activated in the early-race`,
  activate_count_middle: (c, v) => `${c} ${v} skills activated in the mid-race`,
  activate_count_end_after: (c, v) => `${c} ${v} skills activated from the late-race on`,
  activate_count_later_half: (c, v) => `${c} ${v} skills activated in the second half`,
  activate_count_heal: (c, v) => `${c} ${v} recovery skills activated`,
  overtake_target_time: (c, v) => `chasing an overtake target for ${c} ${v}s`,
  overtake_target_no_order_up_time: (c, v) => `chasing without passing for ${c} ${v}s`,
  infront_near_lane_time: (c, v) => `someone close in front for ${c} ${v}s`,
  behind_near_lane_time: (c, v) => `someone close behind for ${c} ${v}s`,
  behind_near_lane_time_set1: (c, v) => `someone close behind for ${c} ${v}s`,
  blocked_front_continuetime: (c, v) => `blocked in front for ${c} ${v}s`,
  blocked_side_continuetime: (c, v) => `blocked on the side for ${c} ${v}s`,
  temptation_count: (c, v, op) => (op === '==' && v === 0 ? 'without having been rushed' : `rushed ${c} ${v} times`),
  temptation_opponent_count_behind: (c, v) => `${c} ${v} rushed Umas behind`,
  temptation_opponent_count_infront: (c, v) => `${c} ${v} rushed Umas ahead`,
  compete_fight_count: (c, v, op) => (op === '>' && v === 0 ? 'while duelling' : `${c} ${v} duels`),
  running_style_count_same: (c, v) => `${c} ${v} Umas with her style`,
  running_style_count_same_rate: (c, v) => `${c} ${v}% of the field with her style`,
  running_style_equal_popularity_one: () => 'the favourite shares her style',
  remain_distance_viewer_id: (c, v) => `with ${c} ${v}m left`,
  is_exist_chara_id: (_, v) => `${charaNames[v] ?? 'a specific rival'} is in the race`,
  same_skill_horse_count: (c, v) => `${c} ${v} Umas have this skill`,
};
let charaNames: Record<string, string> = {};
export const setCharaNames = (n: Record<string, string>) => void (charaNames = n);
const STYLE_OF: Record<string, string> = { nige: 'Front Runner', senko: 'Pace Chaser', sashi: 'Late Surger', oikomi: 'End Closer' };
const ord = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Clauses the client writes that can never be false, such as "1st place or worse". */
export const isVacuous = (c: Clause) => (c.key === 'order' && c.op === '>=' && c.val <= 1) || (c.key === 'order_rate' && ((c.op === '>' && c.val <= 0) || (c.op === '<=' && c.val >= 100)));

/** Plain-English clause, or null when the client key is not understood yet. */
export function describeClause({ key, op, val }: Clause): string | null {
  const c = cmp[op];
  if (ENUMS[key]) {
    const [pre, names] = ENUMS[key];
    const n = names[val] ?? String(val);
    return op === '==' ? pre + n : op === '!=' ? `not ${pre}${n}` : `${pre || key.replaceAll('_', ' ') + ' '}${c} ${n}`;
  }
  if (FLAGS[key]) return FLAGS[key][(op === '==' && val !== 0) || (op === '>=' && val > 0) ? 0 : 1] || null;
  if (key === 'phase')
    return op === '==' ? `in the ${PHASE[val]}` : op === '>=' ? `from the ${PHASE[val]} onward` : op === '<=' ? `up to the ${PHASE[val]}` : op === '>' ? `after the ${PHASE[val]}` : op === '<' ? `before the ${PHASE[val]}` : `not in the ${PHASE[val]}`;
  if (key === 'phase_random') return `random point in the ${PHASE[val]}`;
  if (key === 'phase_firsthalf_random') return `random point in the first half of the ${PHASE[val]}`;
  if (key === 'phase_laterhalf_random') return `random point in the second half of the ${PHASE[val]}`;
  if (key === 'corner') return val === 0 ? (op === '==' ? 'on a straight' : 'on a corner') : `on corner ${val}`;
  if (key === 'corner_random') return `random point on corner ${val}`;
  if (key === 'lastspurt') return `last spurt state ${val}`;
  const cont = /^order_rate_(in|out)(\d+)_continue$/.exec(key);
  if (cont) return cont[1] === 'in' ? `held the top ${cont[2]}% throughout` : `stayed outside the top ${cont[2]}% throughout`;
  const other = /^running_style_(count|temptation_opponent_count)_(nige|senko|sashi|oikomi)(_otherself)?$/.exec(key);
  if (other) return `${c} ${val} ${other[1] === 'count' ? 'other' : 'rushed'} ${STYLE_OF[other[2]]}${val === 1 ? '' : 's'}`;
  return NUM[key]?.(c, val, op) ?? null;
}

// ---------------------------------------------------------------- where on a course

export type Zone = [number, number];
/** Phase boundaries as fractions of the race: 1/6, 2/3, 5/6. */
export const PHASES: Zone[] = [[0, 1 / 6], [1 / 6, 2 / 3], [2 / 3, 5 / 6], [5 / 6, 1]];

const and = (a: Zone[], b: Zone[]): Zone[] =>
  a.flatMap(([s, e]) => b.map(([x, y]): Zone => [Math.max(s, x), Math.min(e, y)]).filter(([x, y]) => y > x));
const merge = (z: Zone[]): Zone[] => {
  const out: Zone[] = [];
  for (const [s, e] of [...z].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && s <= last[1] + 0.5) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
};
const range = (op: string, v: number, max: number): Zone[] =>
  op === '==' ? [[v, Math.min(max, v + max * 0.01)]] : op.startsWith('>') ? [[v, max]] : op.startsWith('<') ? [[0, v]] : [[0, max]];

/** Course-fixed facts. undefined = depends on the race day or the runner. */
function fits(c: Clause, co: Course): boolean | undefined {
  const dt = co.d <= 1400 ? 1 : co.d <= 1800 ? 2 : co.d < 2500 ? 3 : 4;
  const v: Record<string, number> = {
    distance_type: dt, ground_type: co.gd, track_id: co.tr, rotation: co.turn, is_basis_distance: co.d % 400 === 0 ? 1 : 0, course_distance: co.d,
  };
  if (!(c.key in v)) return undefined;
  const x = v[c.key];
  return c.op === '==' ? x === c.val : c.op === '!=' ? x !== c.val : c.op === '>=' ? x >= c.val : c.op === '<=' ? x <= c.val : c.op === '>' ? x > c.val : x < c.val;
}

function clauseZones(c: Clause, co: Course): Zone[] | null {
  const D = co.d;
  const all: Zone[] = [[0, D]];
  const ph = (i: number): Zone => [PHASES[i][0] * D, PHASES[i][1] * D];
  const corners = co.corners.map(([s, l]): Zone => [s, s + l]);
  const n = corners.length;
  const last = corners[n - 1];
  const straights = co.straights.map(([s, e]): Zone => [s, e]);
  const finalStraight: Zone[] = [[last ? last[1] : straights.at(-1)?.[0] ?? 0, D]];
  // Corners are numbered backwards from the finish: the last one is always corner 4.
  const corner = (k: number) => corners.filter((_, i) => 4 - ((n - 1 - i) % 4) === k);
  const slopes = (up: boolean) => co.slopes.filter((s) => (up ? s[2] > 0 : s[2] < 0)).map(([s, l]): Zone => [s, s + l]);
  switch (c.key) {
    case 'phase':
      return PHASES.flatMap((_, i) => {
        const ok = c.op === '==' ? i === c.val : c.op === '>=' ? i >= c.val : c.op === '<=' ? i <= c.val : c.op === '>' ? i > c.val : c.op === '<' ? i < c.val : i !== c.val;
        return ok ? [ph(i)] : [];
      });
    case 'phase_random': return [ph(c.val)];
    case 'phase_firsthalf_random': { const [s, e] = ph(c.val); return [[s, (s + e) / 2]]; }
    case 'phase_laterhalf_random': { const [s, e] = ph(c.val); return [[(s + e) / 2, e]]; }
    case 'corner': {
      const on = c.val === 0 ? corners : corner(c.val);
      return (c.op === '==') === (c.val !== 0) ? on : invert(on, D);
    }
    case 'corner_random': return corner(c.val);
    case 'all_corner_random': return corners;
    case 'straight_random': return invert(corners, D);
    case 'is_finalcorner': return !last ? [] : c.val ? [[last[0], D]] : [[0, last[0]]];
    case 'is_finalcorner_random': return last ? [last] : [];
    case 'is_finalcorner_laterhalf': return last ? [[(last[0] + last[1]) / 2, last[1]]] : [];
    case 'is_last_straight': case 'last_straight_random': return finalStraight;
    case 'is_last_straight_onetime': return [[finalStraight[0][0], Math.min(D, finalStraight[0][0] + D * 0.01)]];
    case 'is_lastspurt': return c.val ? [[(D * 2) / 3, D]] : [[0, (D * 2) / 3]];
    case 'down_slope_random': return slopes(false);
    case 'up_slope_random': return slopes(true);
    case 'slope': return c.val === 1 ? slopes(true) : c.val === 2 ? slopes(false) : invert([...slopes(true), ...slopes(false)], D);
    case 'straight_front_type': return co.straights.filter((s) => s[2] === c.val).map(([s, e]): Zone => [s, e]);
    case 'distance_rate': return range(c.op, (c.val / 100) * D, D);
    case 'distance_rate_after_random': return [[(c.val / 100) * D, D]];
    case 'remain_distance': case 'remain_distance_viewer_id':
      return c.op === '==' ? [[D - c.val, Math.min(D, D - c.val + D * 0.01)]] : c.op.startsWith('<') ? [[Math.max(0, D - c.val), D]] : [[0, Math.max(0, D - c.val)]];
    default: return all;
  }
}
const invert = (z: Zone[], D: number): Zone[] => {
  const out: Zone[] = [];
  let at = 0;
  for (const [s, e] of merge(z)) {
    if (s > at) out.push([at, s]);
    at = Math.max(at, e);
  }
  if (at < D) out.push([at, D]);
  return out;
};

/** Where a condition can be true on this course. null = the course itself rules it out. */
export function zonesFor(cond: string, co: Course): Zone[] | null {
  const zones: Zone[] = [];
  let eligible = false;
  for (const alt of parseCondition(cond)) {
    if (alt.some((c) => fits(c, co) === false)) continue;
    let z: Zone[] = [[0, co.d]];
    for (const c of alt) z = and(z, clauseZones(c, co) ?? []);
    if (z.length) eligible = true;
    zones.push(...z);
  }
  return eligible ? merge(zones) : null;
}
export const skillZones = (s: Skill, co: Course): Zone[] | null => {
  const z = s.tr.map((t) => zonesFor(t.if, co)).filter((x) => x !== null);
  return z.length ? merge(z.flat()) : null;
};
export const isPassive = (s: Skill) => s.tr.every((t) => t.dur < 0);

/** Styles / distances / surfaces a skill is locked to; empty = no restriction. */
export function limits(s: Skill, key: 'running_style' | 'distance_type' | 'ground_type'): number[] {
  const out = new Set<number>();
  for (const t of s.tr)
    for (const alt of parseCondition(t.if)) {
      const c = alt.find((x) => x.key === key && x.op === '==');
      if (!c) return [];
      out.add(c.val);
    }
  return [...out].sort();
}

/** Values a skill's own conditions name outright, for filters: "Front Runner" finds Front Runner skills. */
export function named(s: Skill, key: 'running_style' | 'distance_type' | 'ground_type'): number[] {
  return [...new Set(s.tr.flatMap((t) => parseCondition(t.if).flat()).filter((c) => c.key === key && c.op === '==').map((c) => c.val))].sort();
}
export const LOCATIONS = ['Early-Race', 'Mid-Race', 'Late-Race', 'Last Spurt', 'Final Corner', 'Final Straight'];
/** Parts of the race a skill's conditions name, as indexes into LOCATIONS. */
export function locations(s: Skill): number[] {
  const out = new Set<number>();
  for (const { key, op, val } of s.tr.flatMap((t) => parseCondition(t.if).flat())) {
    if ((key === 'phase' && (op === '==' || op === '>=')) || /^phase_\w*random$/.test(key)) out.add(val);
    if (key === 'is_lastspurt' && val === 1) out.add(3);
    if (/^is_finalcorner/.test(key) && val === 1) out.add(4);
    if (/^(is_last_straight|last_straight)/.test(key) && val === 1) out.add(5);
  }
  return [...out];
}

// ---------------------------------------------------------------- effects

type FxInfo = { n: string; group: string; f: (v: number) => string };
const sgn = (v: number, d = 0) => `${v > 0 ? '+' : ''}${parseFloat(v.toFixed(d))}`;
export const SKILL_FX: Record<number, FxInfo> = {
  1: { n: 'Speed', group: 'Stat', f: (v) => sgn(v) }, 2: { n: 'Stamina', group: 'Stat', f: (v) => sgn(v) }, 3: { n: 'Power', group: 'Stat', f: (v) => sgn(v) },
  4: { n: 'Guts', group: 'Stat', f: (v) => sgn(v) }, 5: { n: 'Wit', group: 'Stat', f: (v) => sgn(v) }, 6: { n: 'Runaway Style', group: 'Other', f: () => '' },
  8: { n: 'Field of View', group: 'Other', f: (v) => `${sgn(v, 1)}m` }, 9: { n: 'Stamina Recovery', group: 'Recovery', f: (v) => `${sgn(v * 100, 2)}%` },
  10: { n: 'Start Delay', group: 'Start', f: (v) => `×${v}` }, 13: { n: 'Rushed Duration', group: 'Other', f: (v) => `${sgn(v, 1)}s` },
  14: { n: 'Added Start Delay', group: 'Start', f: (v) => `${sgn(v, 2)}s` }, 21: { n: 'Current Speed', group: 'Speed', f: (v) => `${sgn(v, 3)} m/s` },
  22: { n: 'Current Speed', group: 'Speed', f: (v) => `${sgn(v, 3)} m/s` }, 27: { n: 'Target Speed', group: 'Speed', f: (v) => `${sgn(v, 3)} m/s` },
  28: { n: 'Lane Change Speed', group: 'Lane', f: (v) => `${sgn(v, 3)} m/s` }, 29: { n: 'Rushed Chance', group: 'Other', f: (v) => `${sgn(v)}%` },
  31: { n: 'Acceleration', group: 'Acceleration', f: (v) => `${sgn(v, 3)} m/s²` }, 32: { n: 'All Stats', group: 'Stat', f: (v) => sgn(v) },
  35: { n: 'Lane Target', group: 'Lane', f: () => '' }, 37: { n: 'Activates Random Gold Skills', group: 'Other', f: (v) => (v >= 1 ? `×${v}` : '') },
  501: { n: 'Event Bonus', group: 'Other', f: () => '' }, 502: { n: 'Event Bonus', group: 'Other', f: () => '' }, 503: { n: 'Event Bonus', group: 'Other', f: () => '' },
};
export const FX_GROUPS = ['Speed', 'Acceleration', 'Recovery', 'Stat', 'Lane', 'Start', 'Other', 'Debuff'];
export const fxInfo = (t: number): FxInfo => SKILL_FX[t] ?? { n: `Effect ${t}`, group: 'Other', f: (v) => String(v) };
/** Targets other than 1 (self) hit other runners. */
export const isDebuff = (f: SkillEffect) => f.tg !== 1 && f.v < 0;
export const skillGroups = (s: Skill): string[] => [
  ...new Set(s.tr.flatMap((t) => t.fx.map((f) => (isDebuff(f) ? 'Debuff' : fxInfo(f.t).group)))),
];

/** Skills of the same family that have to be bought before this one, lowest first. */
export const lowerTiers = (s: Skill, family: Skill[] | undefined): Skill[] =>
  (s.sp && s.r <= 2 && !s.from ? (family ?? []).filter((x) => !x.from && !!x.sp && x.gr > 0 && x.gr < s.gr) : []);
export const mainFx = (s: Skill, type: number) => Math.max(0, ...s.tr.flatMap((t) => t.fx.filter((f) => f.t === type && f.tg === 1).map((f) => f.v)));
