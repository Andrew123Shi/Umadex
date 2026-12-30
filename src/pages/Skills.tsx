import { type MouseEvent, type ReactNode, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { type Course, db, DISTANCES, type Skill, SKILL_KIND, STYLES, type Support } from '../data.ts';
import { fxInfo, isDebuff, isPassive, limits, skillZones } from '../lib/conditions.ts';
import { costText, costTip, RATING_TIP, sourceCount, totalCost } from '../lib/metrics.ts';
import { search } from '../lib/search.ts';
import { cx, Back, Empty, Img, More, Page, Panel, Pin, Search, Select, SKILL_COLOR, SkillChip, skillClass, SupportMini, TraineeMini } from '../ui/bits.tsx';
import { CourseStrip, useDebounced } from '../ui/charts.tsx';
import { durationOf, EvoIf, Raw, Triggers } from '../ui/Cond.tsx';
import { DISTANCE_COLOR, fitsQuery, GROUND_COLOR, NO_QUERY, ResetFilters, SkillFilter, STYLE_COLOR } from '../ui/SkillFilter.tsx';

/** What a skill is limited to, in the colours used by the filter bar. */
const Tags = ({ s }: { s: Skill }) => {
  const t = [
    ...limits(s, 'running_style').map((x) => [STYLES[x], STYLE_COLOR[x]]), ...limits(s, 'distance_type').map((x) => [DISTANCES[x], DISTANCE_COLOR[x]]),
    ...limits(s, 'ground_type').map((x) => [['', 'Turf', 'Dirt'][x], GROUND_COLOR[x]]),
  ];
  return <span className="tags">{t.map(([n, c]) => <span key={n} className="ctag" style={{ '--c': c } as React.CSSProperties}>{n}</span>)}</span>;
};
export const SkillRow = ({ s }: { s: Skill }) => {
  const t = s.tr[0];
  const nav = useNavigate();
  const to = `/skills/${s.id}`;
  // The whole row opens the page, except where it holds something else to click.
  const open = (e: MouseEvent) => {
    if ((e.target as Element).closest('a, button') || e.button > 1 || getSelection()?.toString()) return;
    if (e.button === 1 || e.ctrlKey || e.metaKey) window.open(`#${to}`); else nav(to);
  };
  return (
    <div className={cx('skill-row', skillClass(s))} onClick={open} onAuxClick={open}>
      <Img src={`skill/${s.ic}`} size={28} />
      <Link to={to} className="rn" data-skill={s.id}>{s.n}{s.from && <small> Inherited</small>}</Link>
      <span className="sr-desc">{s.d}</span>
      <span className="sr-cond">{t && <Raw text={t.if} line />}{s.tr.length > 1 && <span className="ctag" data-tip={`${s.tr.length} conditions`}>+{s.tr.length - 1}</span>}</span>
      <Tags s={s} />
      <span className="sr-dur">{t ? durationOf(t) : ''}</span>
      <span className="sr-fx">{t?.fx.slice(0, 3).map((f, i) => <span key={i}>{fxInfo(f.t).n} <b>{fxInfo(f.t).f(f.v)}</b>{isDebuff(f) ? ', rivals' : ''}</span>)}</span>
      <span className="sr-sp" data-tip={costTip(s) || undefined}>{s.sp ? <><b>{s.sp}</b>{totalCost(s) > s.sp && <> ({totalCost(s)})</>} <small>SP</small></> : ''}</span>
      <Pin kind="skill" id={s.id} />
    </div>
  );
};

const SORTS: [string, string, (a: Skill, b: Skill) => number][] = [
  ['name', 'Name', (a, b) => a.n.localeCompare(b.n)],
  ['sp', 'Total Cost', (a, b) => (totalCost(a) || 9999) - (totalCost(b) || 9999)],
  ['score', 'Rating Contribution', (a, b) => b.score - a.score],
  ['src', 'Most Sources', (a, b) => sourceCount(b.id) - sourceCount(a.id)],
];

export function Skills() {
  const [text, setText] = useState('');
  const dq = useDebounced(text);
  const [q, setQ] = useState(NO_QUERY);
  const [sort, setSort] = useState('name');
  const list = useMemo(() => {
    const w = dq.trim();
    const byId = /^\d{5,}$/.test(w) && db.skill.get(+w);
    if (byId) return [byId];
    const fits = db.skills.filter((s) => fitsQuery(s, q, !!w)).sort(SORTS.find((x) => x[0] === sort)![2]);
    return search(fits, w, (s) => s.n, (s) => `${s.d} ${s.from ? 'inherited' : ''} ${s.tr.map((x) => x.if).join(' ')}`);
  }, [dq, q, sort]);
  return (
    <Page title="Skills" tools={<Link to="/compare/skill" className="btn">Compare Skills</Link>}>
      <div className="filters">
        <Search value={text} onChange={setText} placeholder="Name, description, condition, or skill ID" />
        <ResetFilters value={q} onChange={setQ} />
        <Select label="Sort" value={sort} onChange={setSort} options={SORTS.map(([k, n]) => [k, n])} />
        <span className="count">{list.length} skills</span>
        <SkillFilter value={q} onChange={setQ} />
      </div>
      <div className="rows"><More items={list}>{(s) => <SkillRow key={s.id} s={s} />}</More></div>
      {!list.length && <Empty>No skill fits all of these filters.</Empty>}
    </Page>
  );
}

const courseLabel = (c: Course) => `${c.d}m ${c.gd === 1 ? 'Turf' : 'Dirt'}${['', '', ' (Inner)', ' (Outer)', ' (Outer to Inner)'][c.io] ?? ''}`;

/** Where one course lets the skill activate: pick the racetrack, then the distance. */
function ActivationZone({ s }: { s: Skill }) {
  const [id, setId] = useState(10606);
  const fits = useMemo(() => db.courses.flatMap((c) => { const z = skillZones(s, c); return z ? [{ c, z }] : []; }), [s]);
  const cur = fits.find((x) => x.c.id === id) ?? fits.find((x) => x.c.tr === db.course.get(id)?.tr) ?? fits[0];
  if (isPassive(s)) return <Panel title="Activation Zone"><Empty>Passive</Empty></Panel>;
  if (!cur) return <Panel title="Activation Zone"><Empty>No current course allows this skill.</Empty></Panel>;
  const tracks = [...new Map(fits.map((x) => [x.c.tr, x.c.tn]))];
  const here = fits.filter((x) => x.c.tr === cur.c.tr).sort((a, b) => a.c.gd - b.c.gd || a.c.d - b.c.d);
  // Keep the closest match to the current distance when the racetrack changes.
  const move = (tr: number) => setId([...fits.filter((x) => x.c.tr === tr)].sort((a, b) => Math.abs(a.c.gd - cur.c.gd) * 9999 + Math.abs(a.c.d - cur.c.d) - Math.abs(b.c.gd - cur.c.gd) * 9999 - Math.abs(b.c.d - cur.c.d))[0].c.id);
  return (
    <Panel title="Activation Zone" tools={<>
      <Select label="Location" value={cur.c.tr} onChange={move} options={tracks} />
      <Select label="Distance" value={cur.c.id} onChange={setId} options={here.map(({ c }) => [c.id, courseLabel(c)])} />
      <Link className="btn ghost" to={`/courses/${cur.c.id}`}>Open Course</Link>
    </>}>
      <CourseStrip course={cur.c} lanes={[{ key: s.id, zones: cur.z, color: SKILL_COLOR[skillClass(s)] }]} />
    </Panel>
  );
}

const Source = ({ n, children }: { n: string; children: ReactNode }) => <div className="source"><h3>{n}</h3>{children}</div>;

export function SkillDetail() {
  const s = db.skill.get(+useParams().id!);
  if (!s) return <Page title="Skill Not Found"><Empty><Link className="link" to="/skills">Back to Skills</Link></Empty></Page>;
  const src = db.sources.get(s.id);
  const family = s.r <= 2 ? (db.family.get(s.g) ?? []).filter((x) => x.id !== s.id) : [];
  const evolved = [...new Set(db.trainees.flatMap((t) => t.evo.filter((e) => e.base === s.id).map((e) => e.s)))].map((i) => db.skill.get(i)!);
  // Inherited versions share the unique's name and icon but are separate, weaker skills.
  const twin = s.from ? db.skill.get(s.from) : db.skills.find((x) => x.from === s.id);
  const bases = [...new Set((src?.evo ?? []).map((e) => e[1]))].filter((b) => b !== null).map((b) => db.skill.get(b)!);
  const active = s.tr.filter((t) => t.dur > 0);
  const evo = src?.evo ?? [];
  const variants = [...family, ...bases, ...evolved, ...(twin ? [twin] : [])];
  const cards = (l: Support[]) => <div className="minis">{[...l].sort((a, b) => b.r - a.r || b.at - a.at).map((x) => <SupportMini key={x.id} s={x} />)}</div>;
  return (
    <div className="page" style={{ '--a': SKILL_COLOR[skillClass(s)] } as React.CSSProperties}>
      <Back to="/skills">Skills</Back>
      <header className="skill-hero">
        <Img src={`skill/${s.ic}`} size={60} />
        <div><h1 className={cx('rn', skillClass(s))}>{s.n}</h1><p>{s.d}</p>
        <dl className="facts">
          <div><dt>Rarity</dt><dd>{s.from ? 'Inherited' : SKILL_KIND[s.r]}</dd></div>
          {s.sp ? <div data-tip={costTip(s) || undefined}><dt>Base Cost</dt><dd>{costText(s)} <small>SP</small></dd></div> : null}
          {s.score ? <div data-tip={RATING_TIP}><dt>Rating Contribution</dt><dd>{s.score}</dd></div> : null}
          {active.length > 0 && active[0].cd < 500 && <div><dt>Cooldown</dt><dd>{active[0].cd} <small>s</small></dd></div>}
          <div><dt>Skill ID</dt><dd className="id">{s.id}</dd></div>
        </dl></div>
        <Pin kind="skill" id={s.id} />
      </header>
      <div className="two">
        <Panel title="Activation"><Triggers s={s} /></Panel>
        <ActivationZone s={s} />
      </div>
      {variants.length > 0 && <Panel title="Variants"><div className="rows">{variants.map((x) => <SkillRow key={x.id} s={x} />)}</div></Panel>}
      <Panel title="Sources">
        {!src && <Empty>No known source. It may come from a scenario.</Empty>}
        {src && src.unique.length > 0 && <Source n="Unique"><div className="minis">{src.unique.map((t) => <TraineeMini key={t.id} t={t} />)}</div></Source>}
        {evo.length > 0 && <Source n="Evolution">{evo.map(([t, b]) => { const e = t.evo.find((x) => x.s === s.id); return <div key={t.id} className="evo-src"><TraineeMini t={t} />{b && <SkillChip id={b} />}{e && <EvoIf rules={e.if} />}</div>; })}</Source>}
        {src && src.event.length > 0 && <Source n={`Events (${src.event.length})`}>{cards(src.event)}</Source>}
        {src && src.hint.length > 0 && <Source n={`Hints (${src.hint.length})`}>{cards(src.hint)}</Source>}
        {src && src.innate.length > 0 && <Source n={`Innate (${src.innate.length})`}><div className="minis">{src.innate.map((t) => <TraineeMini key={t.id} t={t} />)}</div></Source>}
        {src && src.awaken.length > 0 && <Source n={`Potential (${src.awaken.length})`}><div className="minis">{src.awaken.map(([t, r]) => <TraineeMini key={t.id} t={t} note={`Lvl ${r}`} />)}</div></Source>}
      </Panel>
    </div>
  );
}
