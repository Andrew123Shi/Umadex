// Loads the synced Global data once and builds the lookups every page shares.

export type SkillEffect = { t: number; v: number; tg: number; tv: number; u: number };
export type SkillTrigger = { pre: string; if: string; dur: number; cd: number; du: number; fx: SkillEffect[] };
export type Skill = {
  id: number; n: string; d: string; r: number; g: number; gr: number; ic: number; tags: number[];
  score: number; sp: number | null; from: number | null; gen: boolean; tr: SkillTrigger[];
};
/** [type, value, v1, v2, v3, v4] */
export type UniqueFx = number[];
export type Support = {
  id: number; ch: number; n: string; ep: string; r: number; k: number; fx: number[][];
  uq: { lv: number; fx: UniqueFx[]; n: string; d: string } | null;
  hs: number[]; hst: number[][]; at: number; grp: number[];
};
export type Goal = { turn: number; k: number; v: number; race?: string; gr?: number; co?: number; c?: number };
export type Trainee = {
  id: number; ch: number; n: string; ep: string; va: string; bd: string; r: number; style: number; grow: number[];
  stars: { r: number; s: number[]; u: number | null }[]; apt: number[]; innate: number[]; awaken: [number, number][];
  evo: { rank: number; s: number; base: number | null; if: string[][] }[]; goals: Goal[]; at: number;
};
export type Scenario = {
  id: number; n: string; full: string; d: string; caps: number[]; at: number; live: boolean;
  /** Facility values at Lv1..Lv5; null where only Lv1 and Lv5 are known. Each row is [speed, stamina, power, guts, wit, SP, energy]. */
  lv: (number[][] | null)[];
  /** Values above Lv5, reached only on a Red Wisdom turn. */
  red: number[][] | null;
};
export type Course = {
  id: number; tr: number; tn: string; d: number; gd: number; io: number; turn: number; st: number[]; tmin: number; tmax: number;
  corners: [number, number][]; straights: [number, number, number][]; slopes: [number, number, number][];
};
export type Race = {
  id: number; n: string; gr: number; co: number; m: number; h: number; p: number; need: number; fans: number; f: boolean; e: number; tm: number;
  /** Fans for 1st to 5th place, before the deck's Fan Bonus. */
  fp?: number[];
};
export type GameEvent = {
  id: number; t: string; c: number; o: 's' | 'sc' | 't' | 'c' | 'n'; k: number; p?: [number, number]; ch?: [string, string[]][];
};
/** [code, value?, detail?, chance?]: see scripts/import_rewards.py for the codes. */
export type RewardEntry = [string, string?, (number | string)?, (number | string)?];
/** Hint levels a gold skill can come with, and the [skill, hint level] pairs that can come instead. */
export type GoldOdds = { lv: number[]; or: [number, number][] };
export type Rewards = {
  at: number; ev: Record<string, RewardEntry[][]>; alt: Record<string, Record<string, RewardEntry[][]>>;
  cards: Record<string, { ev?: number[]; gold?: number[]; odds?: Record<string, GoldOdds> }>;
};
export type Meta = {
  syncedAt: number; gameData: number; effectNames: Record<string, string>; effectHelp: Record<string, string>;
  charas: Record<string, string>; counts: Record<string, number>;
};

export type DB = {
  skills: Skill[]; supports: Support[]; trainees: Trainee[]; scenarios: { list: Scenario[]; fail: number[][] };
  courses: Course[]; races: Race[]; affinity: { groups: [number, number[]][]; ranks: number[][] }; meta: Meta;
  skill: Map<number, Skill>; support: Map<number, Support>; trainee: Map<number, Trainee>; course: Map<number, Course>;
  rewards: Rewards; sources: Map<number, SkillSources>; family: Map<number, Skill[]>;
};
export type SkillSources = {
  hint: Support[]; event: Support[]; innate: Trainee[]; awaken: [Trainee, number][]; unique: Trainee[]; evo: [Trainee, number | null][];
};

export const base = import.meta.env.BASE_URL;
export const img = (path: string) => `${base}assets/${path}.webp`;

const read = async <T,>(name: string, cache: RequestCache): Promise<T> => {
  const r = await fetch(`${base}data/${name}.json`, { cache });
  if (!r.ok) throw new Error(`${name}.json: HTTP ${r.status}`);
  return r.json();
};
/** A bad cached copy must not survive a reload, so the second try skips the cache. */
const get = <T,>(name: string): Promise<T> => read<T>(name, 'default').catch(() => read<T>(name, 'reload'));

export let db: DB;

export async function loadDB(): Promise<void> {
  const [skills, supports, trainees, scenarios, courses, races, affinity, meta, rewards] = await Promise.all([
    get<Skill[]>('skills'), get<Support[]>('supports'), get<Trainee[]>('trainees'), get<DB['scenarios']>('scenarios'),
    get<Course[]>('courses'), get<Race[]>('races'), get<DB['affinity']>('affinity'), get<Meta>('meta'),
    // The app still works without rewards; `at: 0` makes the sidebar say they are missing.
    get<Rewards>('rewards').catch((e): Rewards => { console.error('Event rewards did not load.', e); return { at: 0, ev: {}, alt: {}, cards: {} }; }),
  ]);
  // The short client label for one scenario ("TS Climax") is not the name Global uses.
  for (const s of scenarios.list) if (!s.full.includes(s.n)) s.n = s.full.split(':')[0];
  const skill = new Map(skills.map((s) => [s.id, s]));
  const sources = new Map<number, SkillSources>();
  const src = (id: number) => {
    let s = sources.get(id);
    if (!s) sources.set(id, (s = { hint: [], event: [], innate: [], awaken: [], unique: [], evo: [] }));
    return s;
  };
  for (const s of supports) for (const h of s.hs) src(h).hint.push(s);
  for (const s of supports) for (const h of cardSkills(rewards, s.id)) src(h).event.push(s);
  for (const t of trainees) {
    for (const i of t.innate) src(i).innate.push(t);
    for (const [rank, i] of t.awaken) src(i).awaken.push([t, rank]);
    for (const e of t.evo) src(e.s).evo.push([t, e.base]);
    for (const u of new Set(t.stars.map((x) => x.u))) if (u) src(u).unique.push(t);
  }
  const family = new Map<number, Skill[]>();
  for (const s of skills) {
    if (s.r > 2) continue;
    const f = family.get(s.g);
    if (f) f.push(s);
    else family.set(s.g, [s]);
  }
  for (const f of family.values()) f.sort((a, b) => a.gr - b.gr || a.r - b.r);
  db = {
    skills, supports, trainees, scenarios, courses, races, affinity, meta, rewards, skill, sources, family,
    support: new Map(supports.map((s) => [s.id, s])), trainee: new Map(trainees.map((t) => [t.id, t])),
    course: new Map(courses.map((c) => [c.id, c])),
  };
}

/** Every skill a card's own events can give, gold ones first. */
const cardSkills = (r: Rewards, id: number) => [...new Set([...(r.cards[id]?.gold ?? []), ...(r.cards[id]?.ev ?? [])])];
export const goldOdds = (id: number, skill: number): GoldOdds | undefined => db.rewards.cards[id]?.odds?.[skill];
export const goldSkills = (id: number) => db.rewards.cards[id]?.gold ?? [];
export const eventSkills = (id: number) => (db.rewards.cards[id]?.ev ?? []).filter((x) => !goldSkills(id).includes(x));

let eventsPromise: Promise<GameEvent[]> | null = null;
export const loadEvents = () => (eventsPromise ??= get<GameEvent[]>('events'));

export const STATS = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit'] as const;
export const STAT_VARS = ['--spd', '--sta', '--pow', '--gut', '--wit', '--sp'];
export const KINDS = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit', 'Pal', 'Group'] as const;
export const RARITY = ['', 'R', 'SR', 'SSR'];
export const APTS = ['Turf', 'Dirt', 'Sprint', 'Mile', 'Medium', 'Long', 'Front', 'Pace', 'Late', 'End'];
export const STYLES = ['', 'Front Runner', 'Pace Chaser', 'Late Surger', 'End Closer'];
export const DISTANCES = ['', 'Sprint', 'Mile', 'Medium', 'Long'];
export const LETTERS = ['', 'G', 'F', 'E', 'D', 'C', 'B', 'A', 'S'];
export const GRADES: Record<number, string> = { 100: 'G1', 200: 'G2', 300: 'G3', 400: 'OP', 700: 'Pre-OP', 800: 'Maiden', 900: 'Debut' };
export const SKILL_KIND = ['', 'Normal', 'Rare', 'Unique', 'Unique', 'Unique', 'Evolved'];

/** The way the game writes it: [Fire at My Heels] Kitasan Black. */
export const fullName = (x: { n: string; ep: string }) => `[${x.ep}] ${x.n}`;
export const lbName = (n: number) => (n === 4 ? 'MLB' : `LB${n}`);
export const isUpcoming = (at: number) => at * 1000 > Date.now();
export const fmtDate = (at: number) =>
  new Date(at * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
export const released = (at: number) => `${isUpcoming(at) ? 'Releases' : 'Released'} ${fmtDate(at)}`;
/** Turn 1 is early January of the junior year; two turns a month. */
export const turnLabel = (turn: number) => {
  const m = Math.floor((turn - 1) / 2) % 12;
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m];
  return `${turn % 2 ? 'Early' : 'Late'} ${mon}`;
};
