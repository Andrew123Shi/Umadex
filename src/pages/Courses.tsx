import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { type Course, db, GRADES, type Race, STATS, turnLabel } from '../data.ts';
import { isPassive, limits, skillZones } from '../lib/conditions.ts';
import { costText, costTip, RATING_TIP, totalCost } from '../lib/metrics.ts';
import { search } from '../lib/search.ts';
import { Back, cx, Empty, Img, More, Page, Panel, PeekLink, Pin, Search, Seg, Select, SKILL_COLOR, skillClass, Toggles } from '../ui/bits.tsx';
import { CourseStrip, Lane, useDebounced } from '../ui/charts.tsx';
import { fitsQuery, NO_QUERY, ResetFilters, SkillFilter } from '../ui/SkillFilter.tsx';

const dist = (d: number) => (d <= 1400 ? 1 : d <= 1800 ? 2 : d < 2500 ? 3 : 4);
const DN = ['', 'Sprint', 'Mile', 'Medium', 'Long'];
const IO = ['', '', 'Inner', 'Outer', 'Outer to inner'];
const TURN = ['', 'Right-handed', 'Left-handed', '', 'Straight'];
export const courseName = (c: Course) => `${c.tn} ${c.d}m`;
const sub = (c: Course) => [c.gd === 1 ? 'Turf' : 'Dirt', DN[dist(c.d)], IO[c.io], TURN[c.turn]].filter(Boolean).join(' · ');

/** Words match the racetrack, distance type, surface, turn or inner/outer. Numbers match the start of the distance. */
const matches = (c: Course, q: string) => {
  const text = `${c.tn} ${sub(c)}`.toLowerCase();
  return q.toLowerCase().split(/[\s,]+/).filter(Boolean).every((w) => { const n = /^(\d+)m?$/.exec(w); return n ? String(c.d).startsWith(n[1]) : text.includes(w); });
};

export function Courses() {
  const [g, setG] = useState(0);
  const [d, setD] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const tracks = useMemo(() => {
    const m = new Map<number, Course[]>();
    for (const c of db.courses) if ((!g || c.gd === g) && (!d.length || d.includes(dist(c.d))) && matches(c, q)) m.set(c.tr, [...(m.get(c.tr) ?? []), c]);
    return [...m.values()].map((l) => l.sort((a, b) => a.gd - b.gd || a.d - b.d));
  }, [g, d, q]);
  return (
    <Page title="Courses">
      <div className="filters">
        <Search value={q} onChange={setQ} placeholder="Racetrack, distance, direction, or surface" />
        <Seg label="Surface" value={g} onChange={setG} options={[[0, 'All'], [1, 'Turf'], [2, 'Dirt']]} />
        <Toggles label="Distance" value={d} onChange={setD} options={[1, 2, 3, 4].map((x) => [x, DN[x]])} />
        <span className="count">{tracks.reduce((n, t) => n + t.length, 0)} courses</span>
      </div>
      {tracks.map((list) => <section key={list[0].tr} className="track"><div className="track-head"><Img src={`track/${list[0].tr}`} /><h2>{list[0].tn}</h2></div><div className="courses">{list.map((c) => <Link key={c.id} to={`/courses/${c.id}`} className="course-card"><div><b>{c.d}m</b><small>{sub(c).replace('-handed', '')}</small></div><CourseStrip course={c} lanes={[]} compact /></Link>)}</div></section>)}
      {!tracks.length && <Empty>No course matches.</Empty>}
    </Page>
  );
}

const raceDate = (r: Race) => `${turnLabel((r.m - 1) * 2 + r.h)} · ${['', 'Junior', 'Classic', 'Classic, Senior', 'Senior'][r.p]}`;

const SORTS: [string, string][] = [['pos', 'Earliest'], ['name', 'Name'], ['sp', 'Total Cost'], ['score', 'Rating Contribution']];
const START = { ...NO_QUERY, rar: [1, 2] };

export function CourseDetail() {
  const c = db.course.get(+useParams().id!);
  const [q, setQ] = useState(START);
  const [text, setText] = useState('');
  const dq = useDebounced(text);
  const [sort, setSort] = useState('pos');
  const [only, setOnly] = useState(false);
  const list = useMemo(() => {
    if (!c) return [];
    const fits = db.skills.flatMap((s) => {
      if (isPassive(s) || !fitsQuery(s, q)) return [];
      const zones = skillZones(s, c);
      if (!zones?.length) return [];
      if (only && !limits(s, 'distance_type').length && !s.tr.some((t) => /track_id|rotation|is_basis/.test(t.if))) return [];
      return [{ s, zones }];
    }).sort((a, b) => (sort === 'name' ? 0 : sort === 'sp' ? (totalCost(a.s) || 9999) - (totalCost(b.s) || 9999) : sort === 'score' ? b.s.score - a.s.score : a.zones[0][0] - b.zones[0][0]) || a.s.n.localeCompare(b.s.n));
    return search(fits, dq, (x) => x.s.n, (x) => x.s.d);
  }, [c, q, sort, only, dq]);
  if (!c) return <Page title="Course Not Found"><Empty><Link className="link" to="/courses">Back to Courses</Link></Empty></Page>;
  // One line per race and date, however many years it can be entered in. Highest grade first, then through the year.
  const races = [...new Map(db.races.filter((r) => r.co === c.id && r.p < 5).map((r) => [`${r.n} ${r.m} ${r.h}`, r])).values()].sort((a, b) => a.gr - b.gr || a.m - b.m || a.h - b.h);
  return (
    <Page back={<Back to="/courses">Courses</Back>} title={courseName(c)} accent={c.gd === 1 ? 'var(--turf)' : 'var(--dirt)'} tools={<span className="sub">{sub(c)}</span>}>
      <div className="stackv">
        <Panel title="Course Map">
          <CourseStrip course={c} lanes={[]} />
          <dl className="facts gap-above">
            <div><dt>Corners</dt><dd>{c.corners.length}</dd></div>
            <div><dt>Final Straight</dt><dd>{c.corners.length ? Math.round(c.d - c.corners.at(-1)![0] - c.corners.at(-1)![1]) : c.d} <small>m</small></dd></div>
            <div><dt>Last Spurt From</dt><dd>{Math.round((c.d * 2) / 3)} <small>m</small></dd></div>
            <div><dt>Bonus Stats</dt><dd>{c.st.length ? c.st.map((x) => STATS[x - 1]).join(', ') : <small>None</small>}</dd></div>
          </dl>
        </Panel>
        <Panel title="Races" className="venue"><div className="venue-in"><Img src={`track/${c.tr}`} alt={c.tn} className="track-img" />{races.length ? <div className="rows">{races.map((r) => <div key={r.id} className="race"><span className={cx('grade', `g${r.gr}`)}>{GRADES[r.gr]}</span><span>{r.n}</span><small className="race-date">{raceDate(r)}</small><small>{r.fans.toLocaleString()} fans</small></div>)}</div> : <Empty>No career race uses this course.</Empty>}</div></Panel>
      </div>
      <Panel title={`Skills (${list.length})`} tools={<>
          <Select label="Sort" value={sort} onChange={setSort} options={SORTS} />
          <button type="button" className={cx('btn', only && 'on')} aria-pressed={only} onClick={() => setOnly(!only)}>Course-Specific Only</button>
        </>}>
        <div className="tools lane-tools"><Search value={text} onChange={setText} placeholder="Name or description" /><ResetFilters value={q} base={START} onChange={setQ} /></div>
        <SkillFilter value={q} onChange={setQ} groups={['rar', 'style']} purple={false} />
        <div className="lane-head"><CourseStrip course={c} lanes={[]} /></div>
        <More items={list} step={60}>{({ s, zones }) => (
          <Lane key={s.id} course={c} zones={zones} color={SKILL_COLOR[skillClass(s)]}
            name={<><Pin kind="skill" id={s.id} /><PeekLink kind="skill" id={s.id} className={cx('rn', skillClass(s))}><Img src={`skill/${s.ic}`} size={20} /><span>{s.n}</span></PeekLink></>}
            value={<><b data-tip={RATING_TIP}>{s.score || ''}</b><small data-tip={costTip(s) || undefined}>{s.sp ? `${costText(s)} SP` : ''}</small></>} />
        )}</More>
        {!list.length && <Empty>No skill in this selection can activate here.</Empty>}
      </Panel>
    </Page>
  );
}
