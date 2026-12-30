import { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { db, KINDS, RARITY } from './data.ts';
import { search } from './lib/search.ts';
import { type Kind, useStore } from './lib/store.ts';
import Affinity from './pages/Affinity.tsx';
import Collection from './pages/Collection.tsx';
import Compare from './pages/Compare.tsx';
import { CourseDetail, Courses } from './pages/Courses.tsx';
import Events from './pages/Events.tsx';
import Home from './pages/Home.tsx';
import Breaks from './pages/Breaks.tsx';
import Races from './pages/Races.tsx';
import { SkillDetail, Skills } from './pages/Skills.tsx';
import { SupportDetail, Supports } from './pages/Supports.tsx';
import { TraineeDetail, Trainees } from './pages/Trainees.tsx';
import Training from './pages/Training.tsx';
import { cx, Face, FindBar, Img, Modal, Toggles } from './ui/bits.tsx';
import { Peek } from './ui/Peek.tsx';
import { useKindFilter } from './ui/Picker.tsx';
import { Tips } from './ui/Tip.tsx';

/** Goes up by 0.1 with each round of review. */
const VERSION = '1.0';
const GITHUB = 'https://github.com/Andrew123Shi/Umadex';

const NAV: [string, [string, string][], string][] = [
  ['Dex', [['/skills', 'Skills'], ['/supports', 'Support Cards'], ['/trainees', 'Trainees'], ['/courses', 'Courses'], ['/races', 'Race Calendar'], ['/events', 'Events']], '--sec-dex'],
  ['Lab', [['/compare/support', 'Compare Cards'], ['/compare/trainee', 'Compare Trainees'], ['/compare/skill', 'Compare Skills'], ['/training', 'Training Simulator'], ['/breaks', 'Limit Breaks'], ['/affinity', 'Affinity']], '--sec-lab'],
  ['Collection', [['/collection', 'My Support Cards']], '--sec-mine'],
];
const sectionOf = (path: string) => NAV.find(([, l]) => l.some(([to]) => path.startsWith(to)))?.[2] ?? '--sec-dex';

export default function App() {
  const loc = useLocation();
  const [menu, setMenu] = useState(false);
  const [find, setFind] = useState(false);
  const board = useStore((s) => s.board);
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName);
      if ((e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !document.querySelector('dialog[open]')) || (e.key === '/' && !typing)) { e.preventDefault(); setFind(true); }
    };
    const open = () => setFind(true);
    addEventListener('keydown', h);
    addEventListener('umadex:find', open);
    return () => { removeEventListener('keydown', h); removeEventListener('umadex:find', open); };
  }, []);
  return (
    <div className="shell" style={{ '--a': `var(${sectionOf(loc.pathname)})` } as React.CSSProperties}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <aside className={cx('side', menu && 'open')}>
        <div className="side-top">
          <NavLink to="/" className="brand"><img src="./icon.png" alt="" width={34} height={34} />Umadex<span className="version">v{VERSION}</span></NavLink>
          <FindBar />
          <button type="button" className="btn menu-btn" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button>
        </div>
        <nav>
          {NAV.map(([g, links, c]) => <div key={g} className="nav-group" style={{ '--a': `var(${c})` } as React.CSSProperties}><h2>{g}</h2>{links.map(([to, n]) => { const pins = board[to.split('/')[2] as Kind]?.length ?? 0; return <NavLink key={to} to={to}>{n}{pins > 0 && <span className="nav-count">{pins}</span>}</NavLink>; })}</div>)}
        </nav>
        <div className="side-foot">
          <a className="gh" href={GITHUB} target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 16 16" width={16} height={16} fill="currentColor" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>GitHub</a>
          <p>Global data, synced {new Date(db.meta.syncedAt * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{!db.rewards.at && <b className="down">Event rewards did not load</b>}</p>
        </div>
      </aside>
      <div className="content">
      <div className="topbar"><FindBar /></div>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/skills/:id" element={<SkillDetail />} />
          <Route path="/supports" element={<Supports />} />
          <Route path="/supports/:id" element={<SupportDetail />} />
          <Route path="/trainees" element={<Trainees />} />
          <Route path="/trainees/:id" element={<TraineeDetail />} />
          <Route path="/events" element={<Events />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/courses/:id" element={<CourseDetail />} />
          <Route path="/races" element={<Races />} />
          <Route path="/compare" element={<Navigate to="/compare/support" replace />} />
          <Route path="/compare/:kind" element={<Compare />} />
          <Route path="/training" element={<Training />} />
          <Route path="/breaks" element={<Breaks />} />
          <Route path="/affinity" element={<Affinity />} />
          <Route path="/collection" element={<Collection />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      </div>
      {find && <Finder onClose={() => setFind(false)} />}
      <Peek />
      <Tips />
    </div>
  );
}

type Hit = { key: string; id: number; n: string; sub: string; img: string; to: string; kind: string; t: string };
const FIND: [string, Kind | null][] = [['Skill', 'skill'], ['Support', 'support'], ['Trainee', 'trainee'], ['Course', null]];
function Finder({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [only, setOnly] = useState<string[]>([]);
  // Finer filters make sense once the search is down to one kind of entry.
  const f = useKindFilter(only.length === 1 ? FIND.find(([n]) => n === only[0])![1] : null);
  const index = useMemo<Hit[]>(() => [
    ...[...db.trainees].sort((a, b) => b.at - a.at).map((t) => ({ key: `t${t.id}`, id: t.id, n: t.n, sub: `[${t.ep}]`, img: `trainee/${t.id}`, to: `/trainees/${t.id}`, kind: 'Trainee' })),
    ...[...db.supports].sort((a, b) => b.r - a.r || b.at - a.at).map((s) => ({ key: `s${s.id}`, id: s.id, n: s.n, sub: `[${s.ep}]`, more: `${RARITY[s.r]} ${KINDS[s.k]}`, img: `support/${s.id}`, to: `/supports/${s.id}`, kind: 'Support' })),
    ...[...db.skills].sort((a, b) => Number(!!a.from) - Number(!!b.from)).map((s) => ({ key: `k${s.id}`, id: s.id, n: s.n, sub: s.from ? `Inherited. ${s.d}` : s.d, img: `skill/${s.ic}`, to: `/skills/${s.id}`, kind: 'Skill' })),
    ...db.courses.map((c) => ({ key: `c${c.id}`, id: c.id, n: `${c.tn} ${c.d}m`, sub: c.gd === 1 ? 'Turf' : 'Dirt', img: `track/${c.tr}`, to: `/courses/${c.id}`, kind: 'Course' })),
  ].map((x) => ({ ...x, t: `${x.n} ${x.sub} ${x.kind} ${'more' in x ? x.more : ''}`.toLowerCase() })), []);
  const hits = useMemo(() => {
    if (!q.trim() && !only.length) return [];
    return search(index.filter((h) => (!only.length || only.includes(h.kind)) && (only.length !== 1 || f.ok(h.id, !!q.trim()))), q, (h) => h.n, (h) => h.t).slice(0, 60);
  }, [q, index, only, f.key]);
  return (
    <Modal label="Find anything" className="finder" onClose={onClose}>{(close) => {
      const go = (h?: Hit) => { if (h) { nav(h.to); close(); } };
      return <>
        <input type="search" className="search" autoFocus value={q} placeholder="Find Anything" aria-label="Find anything"
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(hits.length - 1, at + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)); }
            if (e.key === 'Enter') go(hits[at]);
          }} />
        <div className="picker-filters"><Toggles label="Show" value={only} onChange={(v) => { setOnly(v); setAt(0); }} options={FIND.map(([n]) => [n, `${n}s`])} />{f.reset}{f.ui}</div>
        <div className="picker-list">
          {hits.map((h, i) => <button key={h.key} type="button" className={cx('picker-item', i === at && 'at')} onMouseMove={() => setAt(i)} onClick={() => go(h)}>{h.kind === 'Course' ? <Img src={h.img} size={38} /> : <Face src={h.img} size={36} />}<span className="mini-text">{h.sub.startsWith('[') ? <><small className="ep">{h.sub}</small><b>{h.n}</b></> : <><b>{h.n}</b><small>{h.sub}</small></>}</span><span className="tag">{h.kind}</span></button>)}
          {(q || only.length > 0) && !hits.length && <p className="empty">No matches.</p>}
        </div>
      </>;
    }}</Modal>
  );
}
