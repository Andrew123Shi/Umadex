import type { CSSProperties } from 'react';
import { db, DISTANCES, type Skill, STYLES } from '../data.ts';
import { LOCATIONS, locations, named } from '../lib/conditions.ts';
import { cx, Img } from './bits.tsx';

/** What the filter bar has switched on. An empty list leaves that group alone. */
export type SkillQuery = { icon: string[]; rar: number[]; style: number[]; dist: number[]; ground: number[]; loc: number[];
  /** Set where purple-icon skills can be left out as a whole. Picking a purple icon still shows it. */
  purple?: boolean };
export const NO_QUERY: SkillQuery = { icon: [], rar: [], style: [], dist: [], ground: [], loc: [] };

export const STYLE_COLOR = ['', '#6ea8fe', '#75b798', '#ffc107', '#fd7e14'];
export const DISTANCE_COLOR = ['', '#ef7aaf', '#c6eb6c', '#f4bd3e', '#6b9fd4'];
export const GROUND_COLOR = ['', '#34d27b', '#c98a56'];
const LOCATION_COLOR = '#9fb3cf';

/** Icon families, as Umalator groups them. Scenario skills reuse a picture under another number. */
const FAMILY: [string, string[], string][] = [
  ['1001', ['1001', '1010'], '#87d239'], ['1002', ['1002', '2018'], '#87d239'], ['1003', ['1003'], '#87d239'], ['1004', ['1004'], '#87d239'], ['1005', ['1005'], '#87d239'], ['1006', ['1006'], '#87d239'], ['4001', ['4001'], '#87d239'],
  ['2002', ['2002', '2011', '2028'], '#18d0fc'],
  ['2001', ['2001', '2010', '2014', '2015', '2016', '2019', '2021', '2022', '2024', '2026', '2029', '2031', '2032', '2033'], '#ffc01f'],
  ['2004', ['2004', '2012', '2017', '2020', '2025', '2027', '2030'], '#ffc01f'], ['2005', ['2005', '2013'], '#ffc01f'], ['2006', ['2006'], '#ffc01f'], ['2009', ['2009'], '#ffc01f'],
  ['3001', ['3001'], '#f77c7c'], ['3002', ['3002'], '#f77c7c'], ['3004', ['3004'], '#f77c7c'], ['3005', ['3005'], '#f77c7c'], ['3007', ['3007'], '#f77c7c'],
];
const iconOf = (s: Skill) => (s.ic % 10 === 4 ? `p${s.ic}` : FAMILY.find(([, l]) => l.some((x) => String(s.ic).startsWith(x)))?.[0] ?? '');
export const rarityOf = (s: Skill) => (s.from ? 7 : s.r >= 3 && s.r <= 5 ? 3 : s.r);

type Facts = { icon: string; rar: number; style: number[]; dist: number[]; ground: number[]; loc: number[] };
const facts = new Map<number, Facts>();
const factsOf = (s: Skill) => {
  let f = facts.get(s.id);
  if (!f) facts.set(s.id, (f = { icon: iconOf(s), rar: rarityOf(s), style: named(s, 'running_style'), dist: named(s, 'distance_type'), ground: named(s, 'ground_type'), loc: locations(s) }));
  return f;
};
/** Inherited copies share a name and icon with the real unique, so they only show in a search or when asked for. */
export function fitsQuery(s: Skill, q: SkillQuery, searching = false): boolean {
  const f = factsOf(s);
  const any = (want: number[], has: number[]) => !want.length || want.some((x) => has.includes(x));
  if (q.purple === false && !q.icon.length && f.icon.startsWith('p')) return false;
  return (q.rar.length ? q.rar.includes(f.rar) : searching || f.rar !== 7) && (!q.icon.length || q.icon.includes(f.icon))
    && any(q.style, f.style) && any(q.dist, f.dist) && any(q.ground, f.ground) && any(q.loc, f.loc);
}

let icons: { key: string; ic: number; color: string }[] | null = null;
const iconList = () => (icons ??= (() => {
  const have = new Set(db.skills.map((s) => s.ic));
  const main = FAMILY.flatMap(([key, , color]) => { const ic = [`${key}1`, `${key}2`].map(Number).find((x) => have.has(x)); return ic ? [{ key, ic, color }] : []; });
  return [...main, ...[...have].filter((x) => x % 10 === 4).sort().map((ic) => ({ key: `p${ic}`, ic, color: '#ba79fb' }))];
})());

type Group = 'rar' | 'style' | 'dist' | 'ground' | 'loc';
const PILLS: Record<Group, [string, [number, string, string][]]> = {
  rar: ['Rarity', [[1, 'Normal', '#ccd4ea'], [2, 'Rare', '#ffd166'], [3, 'Unique', '#ffe8a6'], [7, 'Inherited', '#ce93d8'], [6, 'Evolved', '#ff8fd0']]],
  style: ['Style', [1, 2, 3, 4].map((i) => [i, STYLES[i], STYLE_COLOR[i]])],
  dist: ['Distance', [1, 2, 3, 4].map((i) => [i, DISTANCES[i], DISTANCE_COLOR[i]])],
  ground: ['Surface', [[1, 'Turf', GROUND_COLOR[1]], [2, 'Dirt', GROUND_COLOR[2]]]],
  loc: ['Location', LOCATIONS.map((n, i) => [i, n, LOCATION_COLOR])],
};

/** Sits beside the search bar and keeps its space while there is nothing to reset, so the page never shifts. */
export const ResetFilters = ({ value, base = NO_QUERY, onChange }: { value: SkillQuery; base?: SkillQuery; onChange: (q: SkillQuery) => void }) => (
  <button type="button" className="btn ghost reset" style={{ visibility: JSON.stringify(value) === JSON.stringify(base) ? 'hidden' : undefined }} onClick={() => onChange(base)}>Reset Filters</button>
);

export function SkillFilter({ value: q, onChange, groups = ['rar', 'style', 'dist', 'ground', 'loc'], purple = true }: {
  value: SkillQuery; onChange: (q: SkillQuery) => void; groups?: Group[]; purple?: boolean;
}) {
  const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  const list = iconList().filter((x) => purple || !x.key.startsWith('p'));
  return (
    <div className="sf">
      <div className="sf-icons" role="group" aria-label="Skill type">
        {list.map((x, i) => (
          <button key={x.key} type="button" aria-label={`Icon ${x.key}`} aria-pressed={q.icon.includes(x.key)} style={{ '--c': x.color } as CSSProperties}
            className={cx(q.icon.includes(x.key) && 'on', (q.icon.length > 0 ? !q.icon.includes(x.key) : q.purple === false && x.key.startsWith('p')) && 'off', i > 0 && list[i - 1].color !== x.color && 'gap')}
            onClick={() => onChange({ ...q, icon: flip(q.icon, x.key) })}><Img src={`skill/${x.ic}`} size={30} /></button>
        ))}
        {q.purple !== undefined && <button type="button" className={cx('pill', q.purple && 'on')} aria-pressed={q.purple} style={{ '--c': '#ba79fb' } as CSSProperties} onClick={() => onChange({ ...q, purple: !q.purple })}>Show Purple</button>}
      </div>
      <div className="sf-pills">
        {groups.map((g) => (
          <span key={g} role="group" aria-label={PILLS[g][0]}>
            {PILLS[g][1].map(([v, n, c]) => <button key={v} type="button" className={cx('pill', g === 'rar' && v === 3 && 'rainbow', q[g].includes(v) && 'on')} aria-pressed={q[g].includes(v)} style={{ '--c': c } as CSSProperties} onClick={() => onChange({ ...q, [g]: flip(q[g], v) })}>{n}</button>)}
          </span>
        ))}
      </div>
    </div>
  );
}
