import { type ReactNode, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db, eventSkills, fullName, goldSkills, KINDS, RARITY, type Skill, STATS, STYLES, type Support, type Trainee } from '../data.ts';
import { type Metric, metricsSkill, metricsSupport, metricsTrainee, type Row, rowsFor } from '../lib/metrics.ts';
import { onScale } from '../lib/effects.ts';
import { paretoFront } from '../lib/pareto.ts';
import { search } from '../lib/search.ts';
import { atLb, getState, type Kind, setBoard, togglePin, update, useStore } from '../lib/store.ts';
import { openPeek } from '../ui/peekStore.ts';
import { cx, Empty, Face, Gate, Img, Info, KindIcon, Lb, LbPick, More, Page, Panel, PeekLink, Pin, Search, Seg, Select, SkillChip, SkillDots, StatIcon, Toggles } from '../ui/bits.tsx';
import { type Dot, Scatter, Strip, useDebounced } from '../ui/charts.tsx';
import { Picker } from '../ui/Picker.tsx';
import { fitsQuery, NO_QUERY, ResetFilters, SkillFilter, type SkillQuery } from '../ui/SkillFilter.tsx';

type View = 'field' | 'strips' | 'table';
const AXES: Record<Kind, [string, string]> = { support: ['spec', 'solo'], trainee: ['s0', 's2'], skill: ['sp', 'score'] };
/** Column each table is sorted by at first. */
const FIRST: Record<Kind, string> = { support: 'value', trainee: 'name', skill: 'name' };
/** Every skill except those with a purple icon. */
const SKILL_START: SkillQuery = { ...NO_QUERY, purple: false };

export default function Compare() {
  const { kind = 'support' } = useParams() as { kind?: Kind };
  return <Board key={kind} kind={kind} />;
}

const RowName = ({ r }: { r: Row }) => (r.sub.startsWith('[') ? <><small className="ep">{r.sub}</small><b>{r.name}</b></> : <><b>{r.name}</b><small>{r.sub}</small></>);
const rowTip = (r: Row) => (r.sub.startsWith('[') ? `${r.sub} ${r.name}` : r.name);

function Board({ kind }: { kind: Kind }) {
  const pins = useStore((s) => s.board[kind]);
  const { owned, ownedOnly, lb } = useStore((s) => s);
  const [view, setView] = useState<View>('table');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [kinds, setKinds] = useState<number[]>([]);
  const [rar, setRar] = useState<number[]>([3]);
  const [skill, setSkill] = useState(SKILL_START);
  const [style, setStyle] = useState(0);
  const [adding, setAdding] = useState(false);
  /** Limit breaks drawn side by side in Strips. Empty follows the setting used everywhere else. */
  const [lbs, setLbs] = useState<number[]>([]);

  const metrics = (kind === 'support' ? metricsSupport() : kind === 'trainee' ? metricsTrainee() : metricsSkill()) as Metric<unknown>[];
  const item = (id: number): unknown => (kind === 'support' ? db.support.get(id) : kind === 'trainee' ? db.trainee.get(id) : db.skill.get(id));
  const all = useMemo(() => rowsFor(kind), [kind]);
  const byId = useMemo(() => new Map(all.map((r) => [r.id, r])), [all]);

  const pool = useMemo(() => {
    return search(all.filter((r) => {
      if (kind === 'support') {
        const s = item(r.id) as Support;
        return (!kinds.length || kinds.includes(s.k)) && (!rar.length || rar.includes(s.r)) && (!ownedOnly || r.id in owned);
      }
      if (kind === 'trainee') return !style || (item(r.id) as Trainee).apt[5 + style] >= 7;
      return fitsQuery(item(r.id) as Skill, skill, !!dq.trim());
    }), dq, (r) => r.name, (r) => r.text);
  }, [all, dq, kinds, rar, skill, style, owned, ownedOnly, kind]);

  // lb and ownedOnly change what the support metrics return, so they are real dependencies.
  const cols = useMemo(() => {
    const ids = new Set([...pool.map((r) => r.id), ...pins]);
    return new Map(metrics.map((m) => [m.key, new Map([...ids].map((id) => [id, m.get(item(id))]))]));
  }, [pool, pins, metrics, lb, ownedOnly, owned]);

  const shared: Shared = { kind, pins, pool, byId, metrics, cols, item, q: dq };
  const newest = useMemo(() => (kind === 'trainee' ? [...all].sort((a, b) => db.trainee.get(b.id)!.at - db.trainee.get(a.id)!.at || b.id - a.id) : all), [all, kind]);
  return (
    <Page title={`Compare ${kind === 'support' ? 'Cards' : kind === 'trainee' ? 'Trainees' : 'Skills'}`}>
      <div className="tray">
        {pins.map((id, i) => {
          const r = byId.get(id);
          return r && <button key={id} type="button" className="tray-item" data-tip={`Remove ${rowTip(r)}`} onClick={() => togglePin(kind, id)}><Gate i={i} small /><Face src={r.img} size={28} /><span>{r.name}</span></button>;
        })}
        <button type="button" className="btn" onClick={() => setAdding(true)}>Add {kind === 'support' ? 'Cards' : kind === 'trainee' ? 'Trainees' : 'Skills'}</button>
        {pool.length <= 60 && pool.length > 0 && <button type="button" className="btn ghost" onClick={() => setBoard(kind, [...pins, ...pool.map((r) => r.id)])}>Pin All {pool.length}</button>}
        {pins.length > 0 && <button type="button" className="btn ghost" onClick={() => setBoard(kind, [])}>Clear</button>}
      </div>

      <div className="filters">
        <Seg label="View" value={view} onChange={setView} options={[['table', 'Table'], ['strips', 'Strips'], ['field', 'Field']]} />
        <Search value={q} onChange={setQ} placeholder={kind === 'support' ? 'Name, title, or type' : kind === 'trainee' ? 'Name or outfit' : 'Name or description'} />
        {kind === 'skill' && <ResetFilters value={skill} base={SKILL_START} onChange={setSkill} />}
        {kind === 'support' && <>
          <Toggles label="Card type" value={kinds} onChange={setKinds} options={KINDS.map((n, i) => [i, <KindIcon key={i} k={i} />, n])} />
          <Toggles label="Rarity" value={rar} onChange={setRar} options={[3, 2, 1].map((r) => [r, RARITY[r]])} />
          {view === 'strips'
            ? <Toggles label="Limit breaks to show" value={lbs.length ? lbs : ownedOnly ? [] : [lb]} onChange={(v) => setLbs([...v].sort())} options={[0, 1, 2, 3, 4].map((n) => [n, <Lb key={n} n={n} size={12} />])} />
            : <LbPick value={lb} onChange={(v) => update({ lb: v })} />}
          <OwnedToggle />
        </>}
        {kind === 'trainee' && <Select label="Style" value={style} onChange={setStyle} options={STYLES.map((s, i) => [i, s || 'Any'])} />}
        <span className="count">{pool.length} shown</span>
        {kind === 'skill' && <SkillFilter value={skill} onChange={setSkill} />}
      </div>

      {view === 'table' && <Table {...shared} />}
      {view === 'strips' && <Strips {...shared} lbs={kind === 'support' ? lbs : []} />}
      {view === 'field' && <Field {...shared} />}

      {adding && (
        <Picker title="Add to Comparison" kind={kind} keepOpen items={newest} name={(r) => r.name} text={(r) => r.text} onClose={() => setAdding(false)} onPick={(r) => togglePin(kind, r.id)}
          render={(r) => <><Face src={r.img} size={38} /><span className="mini-text"><RowName r={r} /></span><PinMark kind={kind} id={r.id} /></>} />
      )}
    </Page>
  );
}
const PinMark = ({ kind, id }: { kind: Kind; id: number }) => { const i = useStore((s) => s.board[kind].indexOf(id)); return i >= 0 ? <Gate i={i} small /> : null; };

export function OwnedToggle() {
  const on = useStore((s) => s.ownedOnly);
  const n = useStore((s) => Object.keys(s.owned).length);
  if (!n) return <Link className="btn ghost" to="/collection">Import My Support Cards</Link>;
  return <button type="button" className={cx('btn', on && 'on')} aria-pressed={on} data-tip="At their own limit breaks" onClick={() => update({ ownedOnly: !getState().ownedOnly })}>My Support Cards</button>;
}

type Shared = { kind: Kind; pins: number[]; pool: Row[]; byId: Map<number, Row>; metrics: Metric<unknown>[]; cols: Map<string, Map<number, number>>; item: (id: number) => unknown; q: string };

const metricOptions = (m: Metric<unknown>[]): [string, string][] => m.filter((x) => x.only !== 'table').map((x) => [x.key, x.label]);

function Field({ kind, pins, pool, byId, metrics, cols }: Shared) {
  const [xk, setX] = useState(AXES[kind][0]);
  const [yk, setY] = useState(AXES[kind][1]);
  const mx = metrics.find((m) => m.key === xk)!;
  const my = metrics.find((m) => m.key === yk)!;
  const dots = useMemo(() => {
    const ids = [...new Set([...pool.map((r) => r.id), ...pins])];
    return ids.flatMap((id): Dot[] => {
      const r = byId.get(id);
      const x = cols.get(xk)!.get(id);
      const y = cols.get(yk)!.get(id);
      if (!r || x === undefined || y === undefined) return [];
      const pin = pins.indexOf(id);
      // No cost, no such effect, or a Pal card with no specialty: not a point worth plotting.
      if (pin < 0 && (kind === 'skill' ? !x || !y : !x && !y)) return [];
      return [{ id, x, y, img: r.img, label: r.name, sub: r.sub.slice(0, 90), color: r.color, pin }];
    });
  }, [pool, pins, xk, yk, cols, byId, kind]);
  const front = useMemo(() => paretoFront(dots.filter((d) => kind !== 'skill' || (d.x && d.y)), mx.better, my.better), [dots, mx, my, kind]);
  return (
    <Panel title={`${my.label} vs ${mx.label}`} className="field-panel" tools={
      <div className="front-list"><h3>Pareto Frontier<Info>On the dashed line: nothing else is at least as good on both axes and better on one.</Info></h3>{[...front].slice(0, 24).map((id) => { const r = byId.get(id)!; return <PeekLink key={id} kind={kind} id={id} className="front-item" tip={kind === 'skill' ? undefined : rowTip(r)}><Face src={r.img} size={28} alt={r.name} /></PeekLink>; })}{front.size > 24 && <small>+{front.size - 24}</small>}</div>}>
      <Scatter dots={dots} xLabel={mx.label} yLabel={my.label} fx={mx.fmt} fy={my.fmt} onPick={(id) => togglePin(kind, id)} frontier={front}
        yAxis={<Select bare label="Vertical axis" value={yk} onChange={setY} options={metricOptions(metrics)} />} xAxis={<Select bare label="Horizontal axis" value={xk} onChange={setX} options={metricOptions(metrics)} />} />
      {!dots.length && <Empty>Nothing here has both values.</Empty>}
    </Panel>
  );
}

function Strips({ kind, pins, pool, byId, metrics, item, lbs }: Shared & { lbs: number[] }) {
  const [every, setEvery] = useState(false);
  const { lb, ownedOnly, owned } = useStore((s) => s);
  const rows = useMemo(() => {
    const runs: (number | null)[] = lbs.length ? lbs : [null];
    return metrics.filter((m) => m.only !== 'table' && (every || m.core)).flatMap((m) => {
      const at = (id: number) => runs.map((l) => ({ l, v: atLb(l, () => m.get(item(id))) }));
      const values = pool.flatMap((r) => at(r.id).map(({ v }) => ({ id: r.id, v })));
      const marks = pins.flatMap((id, i) => {
        // Limit breaks that change nothing share one marker.
        const by = new Map<number, number[]>();
        for (const { l, v } of at(id)) by.set(v, [...(by.get(v) ?? []), ...(l === null ? [] : [l])]);
        return [...by].map(([v, l]) => ({ id, v, i, label: rowTip(byId.get(id)!), img: byId.get(id)!.img, lbs: l.length ? l : undefined }));
      });
      const nums = values.map((d) => d.v).sort((a, b) => a - b);
      if (!nums.length || !marks.length || (nums[0] === nums[nums.length - 1] && marks.every((x) => x.v === nums[0]))) return [];
      const best = marks.reduce((a, b) => ((b.v - a.v) * m.better > 0 ? b : a));
      return [{ m, values, marks, best, median: nums[nums.length >> 1], rank: 1 + nums.filter((x) => (m.better === 1 ? x > best.v : x < best.v)).length }];
    });
  }, [metrics, every, pool, pins, lbs, byId, lb, ownedOnly, owned]);
  if (!pins.length) return <Panel><Empty>Nothing pinned yet.</Empty></Panel>;
  return (
    <Panel title="Pin Ranking" tools={<button type="button" className="btn" aria-pressed={every} onClick={() => setEvery(!every)}>{every ? 'Key Metrics' : 'All Metrics'}</button>}>
      <div className="strips">
        {rows.map(({ m, values, marks, best, median, rank }) => (
          <div key={m.key} className="strip-row">
            <div className="strip-name"><b data-tip={m.help}>{m.label}</b><small><Face src={best.img} size={18} /> {m.fmt(best.v)} <span className="rank">#{rank}</span></small></div>
            <Strip values={values} median={median} fmt={m.fmt} better={m.better} pins={marks} />
          </div>
        ))}
      </div>
      {kind === 'support' && <SkillOverlap pins={pins} />}
    </Panel>
  );
}

/** Which hint skills the pinned supports share, and which only one of them brings. */
function SkillOverlap({ pins }: { pins: number[] }) {
  const m = new Map<number, number[]>();
  pins.forEach((id, i) => db.support.get(id)?.hs.forEach((s) => m.set(s, [...(m.get(s) ?? []), i])));
  const rows = [...m].sort((a, b) => b[1].length - a[1].length);
  return (
    <div className="overlap"><h3>Training Hints</h3>
      <div className="overlap-grid">{rows.map(([id, who]) => { const s = db.skill.get(id); return s && <PeekLink key={id} kind="skill" id={id} className="overlap-row"><Img src={`skill/${s.ic}`} size={22} /><span>{s.n}</span><span className="gates">{who.map((i) => <Face key={i} src={`support/${pins[i]}`} alt={fullName(db.support.get(pins[i])!)} size={22} />)}</span></PeekLink>; })}</div>
    </div>
  );
}

/** Rank within the column on a continuous hue scale, after tomato.gg: orange, olive, green, teal, violet. */
const HEAT: [number, number, number, number][] = [[0, 8, 66, 31], [0.2, 28, 80, 29], [0.4, 48, 90, 25], [0.6, 88, 70, 26], [0.78, 147, 78, 26], [0.92, 194, 72, 33], [1, 268, 52, 47]];
const NOTHING = 'hsl(0 62% 17%)';
/** Colour at a point on the scale, 0 to 1. */
function tint(at: number): string {
  const f = Math.min(1, Math.max(0, at));
  const i = Math.max(1, HEAT.findIndex(([x]) => x >= f));
  const [a, b] = [HEAT[i - 1], HEAT[i]];
  const k = (f - a[0]) / (b[0] - a[0]);
  const mix = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * k;
  return `hsl(${mix(1)} ${mix(2)}% ${mix(3)}%)`;
}
function heat(sorted: number[], v: number, better: 1 | -1): string {
  const below = sorted.filter((x) => (better === 1 ? x < v : x > v)).length;
  const same = sorted.filter((x) => x === v).length;
  // A column where everything ties is neither good nor bad.
  return tint(same === sorted.length ? 0.5 : below + same === sorted.length ? 1 : below ? (below + (same - 1) / 2) / (sorted.length - 1) : 0);
}
function SkillCells({ id }: { id: number }) {
  const s = db.support.get(id)!;
  const gold = goldSkills(id);
  return <>
    <td className="sk-col gold-col">{gold.map((x) => <SkillChip key={x} id={x} />)}</td>
    <td className="sk-col ev-col"><SkillDots ids={eventSkills(id)} max={5} /></td>
    <td className="sk-col hint-col"><SkillDots ids={s.hs} max={10} /></td>
  </>;
}
function TraineeSkillCells({ id }: { id: number }) {
  const t = db.trainee.get(id)!;
  const unique = t.stars.at(-1)!.u;
  return <>
    <td className="sk-col gold-col">{unique && <SkillChip id={unique} />}</td>
    <td className="sk-col"><SkillDots ids={t.innate} max={10} /></td>
    <td className="sk-col"><SkillDots ids={t.awaken.map((a) => a[1])} max={10} /></td>
  </>;
}
const diff = (d: number) => (Math.abs(d) < 0.005 ? '=' : `${d > 0 ? '+' : '−'}${parseFloat(Math.abs(d).toFixed(Math.abs(d) < 10 ? 2 : 0))}`);

/** Columns sorted by a name rather than a number. */
const nameOf = (key: string, id: number, r: Row): string | undefined =>
  (key === 'name' ? r.name : db.skill.get(key === 'gold' ? goldSkills(id)[0] ?? 0 : db.trainee.get(id)!.stars.at(-1)!.u ?? 0)?.n);
const BY_NAME = ['name', 'gold', 'unique'];

function Table({ kind, pins, pool, byId, metrics, cols, item, q }: Shared) {
  const [scope, setScope] = useState<'pins' | 'pool'>(pins.length > 1 ? 'pins' : 'pool');
  /** A metric, one stat of a five-stat metric ("bonus:2"), or one of BY_NAME. */
  const [sort, setSort] = useState<[string, 1 | -1]>([FIRST[kind], 1]);
  const sortBy = (key: string) => setSort([key, sort[0] === key ? (-sort[1] as 1 | -1) : 1]);
  const mark = (key: string) => sort[0] === key && <i>{(sort[1] === 1) === BY_NAME.includes(key) ? ' ▴' : ' ▾'}</i>;
  const sorted = (key: string) => (sort[0].split(':')[0] !== key ? undefined : (sort[1] === 1) === BY_NAME.includes(key) ? 'ascending' : 'descending');
  const [baseId, setBase] = useState<number | null>(null);
  const shown = metrics.filter((m) => m.only !== 'charts');
  const ref = baseId !== null && pins.includes(baseId) ? baseId : null;
  const rows = useMemo(() => {
    const ids = scope === 'pins' ? pins : [...new Set([...pins, ...pool.map((r) => r.id)])];
    const known = ids.filter((id) => byId.has(id));
    const [key, part] = sort[0].split(':');
    let list: number[];
    if (BY_NAME.includes(key)) {
      const v = new Map(known.map((id) => [id, nameOf(key, id, byId.get(id)!)]));
      // Entries without that skill stay at the bottom either way.
      list = known.sort((a, b) => { const [x, y] = [v.get(a), v.get(b)]; return x && y ? x.localeCompare(y, 'en') * sort[1] : +!x - +!y; });
    } else {
      const c = cols.get(key)!;
      const m = metrics.find((x) => x.key === key)!;
      // A zero is a missing effect or cost here, so it never leads a column where less is better.
      const v = (id: number) => { const x = part ? m.parts!(item(id))[+part] : c.get(id)!; return m.better === -1 && !x ? Infinity : x; };
      list = known.sort((a, b) => { const [x, y] = [v(a), v(b)]; return x === y ? 0 : part && !(x && y) ? +!x - +!y : (y > x ? 1 : -1) * m.better * sort[1]; });
    }
    return scope === 'pins' ? list : search(list, q, (id) => byId.get(id)!.name, (id) => (pins.includes(id) ? q : byId.get(id)!.text));
  }, [scope, pins, pool, cols, sort, byId, metrics, q]);
  // On support cards an effect the card lacks is a real zero, except where it could never apply.
  const absent = (m: Metric<unknown>, id: number) => !cols.get(m.key)!.get(id) && (kind !== 'support' || !!m.blank?.(item(id)));
  // Colour is standing among the rows on screen.
  const scale = useMemo(() => new Map(metrics.map((m) => [m.key, rows.filter((id) => !absent(m, id)).map((id) => cols.get(m.key)!.get(id)!).sort((a, b) => a - b)])), [rows, cols, metrics]);
  const cell = (m: Metric<unknown>, id: number): ReactNode => {
    const v = cols.get(m.key)!.get(id)!;
    const against = ref !== null && ref !== id;
    if (m.parts) {
      const own = m.parts(item(id));
      const base = against ? m.parts(item(ref)) : null;
      return <td key={m.key} className="quint-col"><span className={cx('quint', m.key === 'inits' && 'wide')}>{own.map((n, i) => { const d = base ? n - base[i] : n; return <i key={i} style={n > 0 ? { background: tint(onScale(n, m.scale!)) } : base && d ? { background: NOTHING } : undefined}>{d ? (base ? diff(d) : n) : ''}</i>; })}</span></td>;
    }
    const none = absent(m, id);
    // Difference of what is displayed, so 183 against 174 always reads +9.
    const dec = /\.(\d+)/.exec(m.fmt(v))?.[1].length ?? 0;
    const round = (n: number) => Math.round(n * 10 ** dec) / 10 ** dec;
    const d = against ? round(v) - round(cols.get(m.key)!.get(ref)!) : 0;
    const text = against && !(none && !d) ? diff(d) : none ? '–' : m.text?.(item(id)) || m.fmt(v);
    const letter = m.group === 'Aptitude';
    const apt = letter && !against;
    const under = m.under?.(item(id));
    return <td key={m.key} className={cx('num', none ? 'none' : !letter && 'heat')} data-tip={(!against && m.tip?.(item(id))) || undefined} style={none || letter ? undefined : { background: kind === 'support' && !v ? NOTHING : heat(scale.get(m.key)!, v, m.better) }}>{apt ? <Img src={`ui/apt_${v}`} alt={m.fmt(v)} className="apt" /> : text}{under && !against && <small>{under}</small>}</td>;
  };
  return (
    <Panel title={ref !== null ? `Against ${byId.get(ref)!.name}` : scope === 'pins' ? `Pins (${pins.length})` : `All (${rows.length})`}
      tools={<>
        {pins.length > 1 && <Select label="Baseline" value={ref ?? 0} onChange={(v) => setBase(v || null)} options={[[0, 'None'], ...pins.map((id): [number, string] => [id, `${pins.indexOf(id) + 1}. ${byId.get(id)?.name}`])]} />}
        <Seg label="Rows" value={scope} onChange={setScope} options={[['pins', 'Pins'], ['pool', 'All']]} />
      </>}>
      {rows.length ? (
        <div className="table-wrap tall">
          <table className={cx('data', kind)}>
            <thead><tr><th className="pin-col" aria-label="Pinned" /><th className="name-col" aria-sort={sorted('name')}><button type="button" onClick={() => sortBy('name')}>Name{mark('name')}</button></th>
              {shown.map((m) => <th key={m.key} data-tip={[m.short ? m.label : '', m.help ?? ''].filter(Boolean).join('\n') || undefined} aria-sort={sorted(m.key)}>
                <button type="button" onClick={() => sortBy(m.key)}>{m.short ?? m.label}{mark(m.key)}</button>
                {m.parts && <span className={cx('quint', m.key === 'inits' && 'wide')}>{STATS.map((n, i) => { const k = `${m.key}:${i}`; return <button key={n} type="button" className={cx('by', sort[0] === k && 'on', sort[1] === -1 && 'up')} aria-label={`Sort by ${m.label}: ${n}`} data-tip={n} onClick={() => sortBy(k)}><StatIcon i={i} size={16} /></button>; })}</span>}</th>)}
              {kind === 'support' && <><th className="sk-col" aria-sort={sorted('gold')}><button type="button" onClick={() => sortBy('gold')}>Gold Skill{mark('gold')}</button></th><th className="sk-col">Event Skills</th><th className="sk-col">Training Hints</th></>}
              {kind === 'trainee' && <><th className="sk-col" aria-sort={sorted('unique')}><button type="button" onClick={() => sortBy('unique')}>Unique Skill{mark('unique')}</button></th><th className="sk-col">Innate</th><th className="sk-col">Potential</th></>}</tr></thead>
            <tbody>
              <More items={rows} step={80}>{(id) => { const r = byId.get(id)!; return <tr key={id} className={cx('go', ref === id && 'base')} onClick={(e) => { if (!(e.target as Element).closest('a, button')) openPeek(kind, id); }}><td className="pin-col"><Pin kind={kind} id={id} /></td><td className="name-col"><PeekLink kind={kind} id={id} tip={kind === 'skill' ? undefined : rowTip(r)}><Face src={r.img} size={32} /><span><RowName r={r} /></span></PeekLink></td>{shown.map((m) => cell(m, id))}{kind === 'support' && <SkillCells id={id} />}{kind === 'trainee' && <TraineeSkillCells id={id} />}</tr>; }}</More>
            </tbody>
          </table>
        </div>
      ) : <Empty>Nothing pinned yet.</Empty>}
    </Panel>
  );
}
