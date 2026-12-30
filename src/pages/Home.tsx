import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { db, fmtDate, fullName, isUpcoming, type Trainee } from '../data.ts';
import { FindBar, Img, Panel, PeekLink, SupportMini, TraineeMini, Upcoming } from '../ui/bits.tsx';

const DOORS: [string, string, string][] = [
  ['/compare/support', 'Compare Cards', '--sec-lab'], ['/compare/trainee', 'Compare Trainees', '--sec-lab'], ['/compare/skill', 'Compare Skills', '--sec-lab'], ['/training', 'Training Simulator', '--sec-lab'], ['/breaks', 'Limit Breaks', '--sec-lab'], ['/affinity', 'Affinity', '--sec-lab'],
  ['/skills', 'Skills', '--sec-dex'], ['/supports', 'Support Cards', '--sec-dex'], ['/trainees', 'Trainees', '--sec-dex'],
  ['/courses', 'Courses', '--sec-dex'], ['/races', 'Race Calendar', '--sec-dex'], ['/events', 'Events', '--sec-dex'], ['/collection', 'My Support Cards', '--sec-mine'],
];

const SHOWN = 5;
/** Five trainees at random, drawn again on every visit. */
function Lineup() {
  const { key } = useLocation();
  const lineup = useMemo(() => {
    const out: Trainee[] = [];
    while (out.length < SHOWN) { const left = db.trainees.filter((t) => !out.some((x) => x.ch === t.ch)); out.push(left[Math.floor(Math.random() * left.length)]); }
    return out;
  }, [key]);
  return <div className="splash-art">{lineup.map((t) => <PeekLink key={t.id} kind="trainee" id={t.id} tip={fullName(t)}><Img src={`stand/${t.id}`} alt={fullName(t)} /></PeekLink>)}</div>;
}

export default function Home() {
  const newest = <T extends { at: number }>(a: T[]) => [...a].sort((x, y) => y.at - x.at);
  const trainees = newest(db.trainees);
  const supports = newest(db.supports);
  const scenario = db.scenarios.list.filter((s) => s.live).at(-1)!;
  const { counts } = db.meta;
  return (
    <div className="page">
      <section className="splash">
        <img className="splash-logo" src="./home-logo.webp" alt="" />
        <div className="splash-text">
          <h1>Umadex</h1>
          <p>{counts.skills.toLocaleString()} skills, {counts.supports} support cards, {counts.trainees} trainees, {counts.events.toLocaleString()} events</p>
          <p>Current scenario: <b>{scenario.full}</b>, since {fmtDate(scenario.at)}</p>
        </div>
        <Lineup />
      </section>
      <div className="home-find"><FindBar /></div>
      <div className="doors">
        {DOORS.map(([to, n, c]) => <Link key={to} to={to} className="door" style={{ '--a': `var(${c})` } as React.CSSProperties}>{n}</Link>)}
      </div>
      <div className="two">
        <Panel title="Newest Support Cards"><div className="minis">{supports.slice(0, 24).map((s) => <SupportMini key={s.id} s={s} note={isUpcoming(s.at) ? <Upcoming at={s.at} /> : fmtDate(s.at)} />)}</div></Panel>
        <Panel title="Newest Trainees"><div className="minis">{trainees.slice(0, 24).map((t) => <TraineeMini key={t.id} t={t} note={isUpcoming(t.at) ? <Upcoming at={t.at} /> : fmtDate(t.at)} />)}</div></Panel>
      </div>
    </div>
  );
}
