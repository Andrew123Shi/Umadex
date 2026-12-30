import { type ReactNode, useState } from 'react';
import { APTS, db, KINDS, RARITY, type Trainee } from '../data.ts';
import { search } from '../lib/search.ts';
import { type Kind, useStore } from '../lib/store.ts';
import { cx, Empty, Face, KindIcon, Modal, Named, Search, Toggles, traineeText } from './bits.tsx';
import { fitsQuery, NO_QUERY, ResetFilters, SkillFilter } from './SkillFilter.tsx';

/** Filter controls for one kind of entry, plus the test they stand for. */
export function useKindFilter(kind: Kind | null): { ui: ReactNode; reset?: ReactNode; ok: (id: number, searching?: boolean) => boolean; key: string } {
  const owned = useStore((s) => s.owned);
  const [types, setTypes] = useState<number[]>([]);
  const [rar, setRar] = useState<number[]>([]);
  const [mine, setMine] = useState(false);
  const [apt, setApt] = useState<number[]>([]);
  const [q, setQ] = useState(NO_QUERY);
  const key = JSON.stringify([kind, types, rar, mine, apt, q]);
  if (kind === 'support') return {
    key,
    ui: <>
      <Toggles label="Card type" value={types} onChange={setTypes} options={KINDS.map((n, i) => [i, <KindIcon key={i} k={i} />, n])} />
      <Toggles label="Rarity" value={rar} onChange={setRar} options={[3, 2, 1].map((r) => [r, RARITY[r]])} />
      {Object.keys(owned).length > 0 && <button type="button" className={cx('btn', mine && 'on')} aria-pressed={mine} onClick={() => setMine(!mine)}>My Support Cards</button>}
    </>,
    ok: (id) => { const s = db.support.get(id)!; return (!types.length || types.includes(s.k)) && (!rar.length || rar.includes(s.r)) && (!mine || id in owned); },
  };
  if (kind === 'trainee') return {
    key,
    ui: <Toggles label="A aptitude or better" value={apt} onChange={setApt} options={APTS.map((a, i) => [i, a, `${a} A or better`])} />,
    ok: (id) => apt.every((a) => db.trainee.get(id)!.apt[a] >= 7),
  };
  if (kind === 'skill') return { key, ui: <SkillFilter value={q} onChange={setQ} purple={false} />, reset: <ResetFilters value={q} onChange={setQ} />, ok: (id, searching) => fitsQuery(db.skill.get(id)!, q, searching) };
  return { ui: null, ok: () => true, key };
}

/** Picker used by the deck, affinity tree and comparison board. Support cards always run from the newest ID down. */
export function Picker<T extends { id: number }>({ title, items, name, text, render, onPick, onClose, keepOpen, kind, filterId = (x) => x.id }: {
  title: string; items: T[]; name: (x: T) => string; text: (x: T) => string; render: (x: T) => ReactNode; onPick: (x: T) => void; onClose: () => void; keepOpen?: boolean; kind: Kind;
  /** Entry the filters look at, when the list is keyed by something else. */
  filterId?: (x: T) => number;
}) {
  const [q, setQ] = useState('');
  const f = useKindFilter(kind);
  const order = kind === 'support' ? [...items].sort((a, b) => b.id - a.id) : items;
  const list = search(order.filter((x) => f.ok(filterId(x), !!q.trim())), q, name, text);
  return (
    <Modal label={title} onClose={onClose}>{(close) => <>
      <header><h2>{title}</h2><button type="button" className="btn" onClick={close}>{keepOpen ? 'Done' : 'Cancel'}</button></header>
      <div className="picker-search"><Search value={q} onChange={setQ} placeholder="Search" />{f.reset}</div>
      <div className="picker-filters">{f.ui}<span className="count">{list.length}</span></div>
      <div className="picker-list">
        {list.slice(0, 300).map((x) => <button key={x.id} type="button" className="picker-item" onClick={() => { onPick(x); if (!keepOpen) close(); }}>{render(x)}</button>)}
        {!list.length && <Empty>No matches.</Empty>}
      </div>
    </>}</Modal>
  );
}

/** A trainee as a form field: shows who is chosen and opens the searchable list. */
export function TraineeField({ value, onChange, none }: { value: number; onChange: (id: number) => void; none: string }) {
  const [open, setOpen] = useState(false);
  const t = db.trainee.get(value);
  return (
    <div className="field uma-field"><span>Trainee</span>
      <button type="button" className="uma-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t ? <><Face src={`trainee/${t.id}`} size={32} /><span className="mini-text"><Named x={t} /></span></> : none}</button>
      {t && <button type="button" className="x" aria-label="Clear trainee" onClick={() => onChange(0)}>×</button>}
      {open && <Picker<Trainee> title="Choose a Trainee" kind="trainee" items={[...db.trainees].sort((a, b) => b.at - a.at || b.id - a.id)} name={(x) => x.n} text={traineeText} onClose={() => setOpen(false)} onPick={(x) => onChange(x.id)}
        render={(x) => <><Face src={`trainee/${x.id}`} size={40} /><span className="mini-text"><Named x={x} /></span></>} />}
    </div>
  );
}
