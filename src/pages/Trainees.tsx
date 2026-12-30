import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { APTS, db, fullName, type Goal, GRADES, LETTERS, released, STAT_VARS, STATS, type Trainee, turnLabel } from '../data.ts';
import { bestPartners } from '../lib/affinity.ts';
import { search } from '../lib/search.ts';
import { Apt, Back, Empty, Img, More, Named, Page, Panel, Pin, Search, Seg, Select, SkillChip, StatIcon, Toggles, TraineeMini, traineeText, Upcoming } from '../ui/bits.tsx';
import { Bar, useDebounced } from '../ui/charts.tsx';
import { EventList, useEvents } from './Events.tsx';
import { EvoIf } from '../ui/Cond.tsx';

export const Growth = ({ t }: { t: Trainee }) => <span className="grow">{t.grow.map((g, i) => g > 0 && <span key={i} style={{ color: `var(${STAT_VARS[i]})` }}><StatIcon i={i} size={15} />+{g}%</span>)}</span>;

export function Trainees() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [need, setNeed] = useState<number[]>([]);
  const [grow, setGrow] = useState<number[]>([]);
  const [min, setMin] = useState(7);
  const [sort, setSort] = useState('new');
  const list = useMemo(() => {
    const skills = (t: Trainee) => [...t.innate, ...t.awaken.map((a) => a[1]), ...t.evo.map((e) => e.s), t.stars.at(-1)!.u].map((i) => (i && db.skill.get(i)?.n) || '').join(' ');
    const out = db.trainees.filter((t) => need.every((a) => t.apt[a] >= min) && grow.every((g) => t.grow[g] > 0))
      .sort((a, b) => (sort === 'name' ? a.n.localeCompare(b.n) : sort === 'new' ? b.at - a.at : b.grow[+sort] - a.grow[+sort]));
    return search(out, dq, (t) => t.n, (t) => `${traineeText(t)} ${skills(t)}`);
  }, [dq, need, grow, min, sort]);
  return (
    <Page title="Trainees" tools={<Link to="/compare/trainee" className="btn">Compare Trainees</Link>}>
      <div className="filters">
        <Search value={q} onChange={setQ} placeholder="Name, outfit, or skill" />
        <Toggles label="Aptitude" value={need} onChange={setNeed} options={APTS.map((a, i) => [i, a])} />
        <Select label="At least" value={min} onChange={setMin} options={[7, 6, 5, 4].map((v) => [v, LETTERS[v]])} />
        <Toggles label="Growth" value={grow} onChange={setGrow} options={STATS.map((s, i) => [i, <StatIcon key={i} i={i} />, `${s} growth`])} />
        <Select label="Sort" value={sort} onChange={setSort} options={[['new', 'Newest'], ['name', 'Name'], ...STATS.map((s, i): [string, string] => [String(i), `${s} Growth`])]} />
        <span className="count">{list.length} trainees</span>
      </div>
      <div className="grid-cards stand">
        <More items={list}>{(t) => (
          <div key={t.id} className="card">
            <Link to={`/trainees/${t.id}`} data-tip={fullName(t)} className="card-art"><Img src={`stand/s/${t.id}`} alt={fullName(t)} /></Link>
            <div className="card-name"><Named x={t} /><Pin kind="trainee" id={t.id} /></div>
            <Growth t={t} /><Upcoming at={t.at} />
          </div>
        )}</More>
      </div>
      {!list.length && <Empty>No trainee fits these filters.</Empty>}
    </Page>
  );
}

export const goalText = (g: Goal) => {
  if (g.k === 1) return g.v === 0 ? 'Run' : g.v === 1 ? 'Win' : `Finish in the top ${g.v}`;
  if (g.k === 2) return `${g.v <= 1 ? 'Win' : `Top ${g.v} in`} ${g.c} ${GRADES[g.gr ?? 0] ?? ''} race${g.c === 1 ? '' : 's'}`;
  if (g.k === 3) return `Reach ${g.v.toLocaleString()} fans`;
  return 'Objective';
};
/** OP, Pre-OP, and Debut take GameTora's colours. Fan goals stay grey. */
const GRADE_COLOR: Record<number, string> = { 100: 'var(--w3)', 200: '#d6455d', 300: 'var(--w5)', 400: '#fca805', 700: '#fca805', 900: '#94ca08' };
const yearOf = (turn: number) => ['Junior', 'Classic', 'Senior'][Math.floor((turn - 1) / 24)] ?? 'Final';

export function TraineeDetail() {
  const t = db.trainee.get(+useParams().id!);
  const [star, setStar] = useState(3);
  const events = useEvents();
  const mine = useMemo(() => (t ? events?.filter((e) => (e.o === 't' && e.k === t.id) || (e.o === 'c' && e.k === t.ch)) : null), [events, t]);
  if (!t) return <Page title="Trainee Not Found"><Empty><Link className="link" to="/trainees">Back to Trainees</Link></Empty></Page>;
  const cur = t.stars.find((s) => s.r === star) ?? t.stars.at(-1)!;
  const peak = Math.max(...db.trainees.flatMap((x) => x.stars.at(-1)!.s));
  const uniques = [...new Set(t.stars.map((s) => s.u))].filter((u): u is number => !!u);
  const outfits = db.trainees.filter((x) => x.ch === t.ch && x.id !== t.id);
  const sp = (i: number) => (db.skill.get(i)?.sp ? `${db.skill.get(i)!.sp} SP` : null);
  // Each evolution sits on the row of the skill it grows out of.
  const rows = [2, 3, 4, 5].map((r) => {
    const ids = t.awaken.filter((a) => a[0] === r).map((a) => a[1]);
    const evo = t.evo.filter((e) => (e.base && t.awaken.some((a) => a[1] === e.base) ? ids.includes(e.base) : e.rank === r));
    return { r, plain: ids.filter((i) => !evo.some((e) => e.base === i)), evo };
  }).filter((x) => x.plain.length || x.evo.length);
  return (
    <div className="page" style={{ '--a': ['', 'var(--spd)', 'var(--wit)', 'var(--pow)', 'var(--gut)'][t.style] } as React.CSSProperties}>
      <Back to="/trainees">Trainees</Back>
      <header className="hero uma">
        <div className="hero-art stand-full"><Img src={`stand/${t.id}`} alt={t.n} /></div>
        <div className="hero-text">
          <h1><Named x={t} /></h1>
          <div className="hero-meta"><span className="stars">{'★'.repeat(t.r)}</span><span>{released(t.at)}</span>{t.bd && <span>Born {t.bd}</span>}{t.va && <span>Voiced by {t.va}</span>}<Upcoming at={t.at} /></div>
          <Growth t={t} />
          <div className="tools"><Pin kind="trainee" id={t.id} /><Link className="btn" to={`/affinity?t=${t.ch}`}>Plan Legacy</Link></div>
          {outfits.length > 0 && <div><h3>Other {t.n} Outfits</h3><div className="minis">{outfits.map((x) => <TraineeMini key={x.id} t={x} />)}</div></div>}
        </div>
        <div className="hero-side"><div><h3>Aptitudes</h3>
          <div className="apts">{([['Surface', 0, 2], ['Distance', 2, 6], ['Style', 6, 10]] as const).map(([n, a, b]) => <div key={n}><h3>{n}</h3>{APTS.slice(a, b).map((x, i) => <span key={x}><Apt v={t.apt[a + i]} />{x}</span>)}</div>)}</div>
        </div></div>
      </header>
      <div className="two">
        <div className="stackv">
        <Panel title="Starting Stats" tools={<Seg label="Star level" value={cur.r} onChange={setStar} options={t.stars.map((s) => [s.r, `${s.r}★`])} />}>
          <div className="stat-rows">{STATS.map((n, i) => <div key={n} className="stat-row"><StatIcon i={i} /><span>{n}</span><Bar v={cur.s[i]} max={peak} color={`var(${STAT_VARS[i]})`} /><b>{cur.s[i]}</b><em style={{ color: t.grow[i] ? `var(${STAT_VARS[i]})` : 'var(--dim)' }}>{t.grow[i] ? `+${t.grow[i]}%` : '–'}</em></div>)}</div>
        </Panel>
        <Panel title="Best Legacy Partners">
          <div className="minis">{bestPartners(t.ch, 8).map((p) => <TraineeMini key={p.id} t={db.trainee.get(p.trainee)!} note={`${p.pts} points`} />)}</div>
        </Panel>
        </div>
        <Panel title="Skill Path">
          <ul className="path">
            <li><span>Unique</span><div className="chips">{uniques.map((u) => <SkillChip key={u} id={u} note={uniques.length > 1 ? `${t.stars.filter((s) => s.u === u).map((s) => s.r).join(', ')}★` : null} />)}</div></li>
            <li><span>Innate</span><div className="chips">{t.innate.map((i) => <SkillChip key={i} id={i} note={sp(i)} />)}</div></li>
          </ul>
          {rows.length > 0 && <h3 className="path-head">Potential</h3>}
          <ul className="path">
            {rows.map((a) => <li key={a.r}><span>Lvl {a.r}</span><div className="path-skills">
              {a.plain.length > 0 && <div className="chips">{a.plain.map((i) => <SkillChip key={i} id={i} note={sp(i)} />)}</div>}
              {[...new Set(a.evo.map((e) => e.base))].map((b) => <div key={b} className="evo-path">
                {b ? <SkillChip id={b} note={sp(b)} /> : <span />}<span className="evo-arrow" role="img" aria-label="evolves into">→</span>
                <div className="evo-to">{a.evo.filter((e) => e.base === b).map((e) => <div key={e.s}><SkillChip id={e.s} /><EvoIf rules={e.if} /></div>)}</div></div>)}
            </div></li>)}
          </ul>
        </Panel>
      </div>
      {t.goals.length > 0 && <Panel title="Career Objectives"><div className="goals">{t.goals.map((g, i) => { const c = g.co ? db.course.get(g.co) : null; return <div key={i} className="goal" style={{ '--c': GRADE_COLOR[g.gr ?? 0] } as React.CSSProperties}><small>{yearOf(g.turn)}, {turnLabel(g.turn)}</small><b>{goalText(g)}</b>{g.race && <span>{g.race}</span>}{c && <Link to={`/courses/${c.id}`}><small>{GRADES[g.gr ?? 0]} · {c.tn} {c.gd === 1 ? 'Turf' : 'Dirt'} {c.d}m</small></Link>}</div>; })}</div></Panel>}
      <EventList key={t.id} events={mine} />
    </div>
  );
}
