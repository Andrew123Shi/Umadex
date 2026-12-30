import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db, KINDS, lbName, RARITY } from '../data.ts';
import { search } from '../lib/search.ts';
import { useStore } from '../lib/store.ts';
import { cardValue, DEFAULT_MODEL, type ValueModel } from '../lib/training.ts';
import { cx, Empty, Face, KindIcon, Lb, More, Named, Page, Panel, PeekLink, Pin, Range, Search, Seg, supportText, Toggles } from '../ui/bits.tsx';
import { Stack } from '../ui/charts.tsx';
import { LimitBreaks } from './Supports.tsx';

const PARTS: [keyof ReturnType<typeof cardValue> & ('start' | 'train' | 'rainbow' | 'race'), string, string][] = [
  ['start', 'Starting Stats', 'var(--r-white)'], ['train', 'Ordinary Training', 'var(--spd)'], ['rainbow', 'Friendship Training', 'var(--r-gold)'], ['race', 'Races', 'var(--wit)'],
];

export default function Breaks() {
  const [params, setParams] = useSearchParams();
  const owned = useStore((s) => s.owned);
  const has = Object.keys(owned).length > 0;
  const [m, setM] = useState<ValueModel>(DEFAULT_MODEL);
  const [scope, setScope] = useState<'mine' | 'all'>(has ? 'mine' : 'all');
  const [rank, setRank] = useState<'next' | 'value' | 'all'>(has ? 'next' : 'all');
  const [kinds, setKinds] = useState<number[]>([]);
  const [rar, setRar] = useState<number[]>([3]);
  const [q, setQ] = useState('');
  const sel = db.support.get(+(params.get('card') ?? 0));
  const sc = db.scenarios.list.filter((s) => s.live).at(-1)!;

  const rows = useMemo(() => db.supports.filter((s) => s.k < 5 && (!kinds.length || kinds.includes(s.k)) && (!rar.length || rar.includes(s.r)) && (scope === 'all' || s.id in owned)).map((s) => {
    const v = [0, 1, 2, 3, 4].map((lb) => cardValue(s, lb, m, sc, db.scenarios.fail));
    const at = scope === 'mine' ? owned[s.id] : rank === 'all' ? 4 : 0;
    const next = at < 4 ? v[at + 1].total - v[at].total : 0;
    return { s, v, at, next, span: v[4].total - v[0].total };
  }).sort((a, b) => (rank === 'next' ? b.next - a.next : rank === 'value' ? b.v[b.at].total - a.v[a.at].total : b.span - a.span)), [m, scope, rank, kinds, rar, owned, sc]);
  // Places are those of the whole ranking, so a search doesn't renumber them.
  const list = useMemo(() => search(rows.map((r, i) => ({ ...r, place: i + 1 })), q, (r) => r.s.n, (r) => supportText(r.s)), [rows, q]);
  const max = Math.max(1, ...rows.map((r) => r.v[4].total));
  const choose = (id: number) => { setParams({ card: String(id) }); scrollTo(0, 0); };
  const gain = (r: (typeof rows)[number]) => (rank === 'next' ? (r.at < 4 ? `Career Value gained from ${lbName(r.at)} to ${lbName(r.at + 1)}` : undefined) : rank === 'value' ? `Career Value at ${lbName(r.at)}` : 'Career Value gained from LB0 to MLB');
  const set = (k: keyof ValueModel) => (v: number) => setM({ ...m, [k]: v });

  return (
    <Page title="Limit Breaks">
      {sel && <><div className="tools"><PeekLink kind="support" id={sel.id} className="mini"><Face src={`support/${sel.id}`} size={40} /><span className="mini-text"><Named x={sel} /></span></PeekLink><button type="button" className="btn ghost" onClick={() => setParams({})}>Close</button></div><LimitBreaks s={sel} model={m} /></>}
      <div className="sim">
        <Panel title="Ranking"
          tools={<>
            <Seg label="Cards" value={scope} onChange={setScope} options={[['mine', 'My Support Cards'], ['all', 'All']]} />
            <Seg label="Rank by" value={rank} onChange={setRank} options={[['next', scope === 'all' ? 'LB0 to LB1' : 'Next Copy'], ['value', 'Value Now'], ['all', 'LB0 to MLB']]} />
            <Toggles label="Type" value={kinds} onChange={setKinds} options={KINDS.slice(0, 5).map((n, i) => [i, <KindIcon key={i} k={i} size={18} />, n])} />
            <Toggles label="Rarity" value={rar} onChange={setRar} options={[3, 2, 1].map((r) => [r, RARITY[r]])} />
          </>}>
          <Search value={q} onChange={setQ} placeholder="Name, title, or type" />
          <div className="legend">{PARTS.map(([k, n, c]) => <span key={k}><i style={{ background: c }} />{n}</span>)}</div>
          {list.length ? <div className="rows"><More items={list} step={50}>{(r) => (
            <div key={r.s.id} className={cx('row break-row', sel?.id === r.s.id && 'on')} onClick={(e) => { if (!(e.target as Element).closest('button')) choose(r.s.id); }}>
              <small>{r.place}</small>
              <button type="button" className="mini" aria-pressed={sel?.id === r.s.id} onClick={() => choose(r.s.id)}><Face src={`support/${r.s.id}`} size={34} /><span className="mini-text"><Named x={r.s} /></span><Lb n={r.at} size={10} /></button>
              <Stack max={max} parts={PARTS.map(([k, n, c]) => [r.v[r.at][k], c, n])} />
              <span style={{ textAlign: 'right' }} data-tip={gain(r)}>{rank === 'value' ? <b>{Math.round(r.v[r.at].total)}</b> : rank === 'next' ? (r.at === 4 ? <small>Maxed</small> : <b className="up">+{Math.round(r.next)}</b>) : <b className="up">+{Math.round(r.span)}</b>}</span>
              <Pin kind="support" id={r.s.id} />
            </div>
          )}</More></div> : <Empty>{scope === 'mine' && !has ? <>No cards marked as yours yet. <Link className="link" to="/collection">Add Your Collection</Link></> : <>No card fits these filters. {q.trim() && (scope !== 'all' || kinds.length > 0 || rar.length > 0) && <button type="button" className="link" onClick={() => { setScope('all'); setKinds([]); setRar([]); }}>Search Every Card</button>}</>}</Empty>}
        </Panel>
        <Panel title="Assumptions" note="Friendship training starts at 80 friendship. Hints, events, and Pal and Group cards are not counted." tools={<button type="button" className="btn ghost" onClick={() => setM(DEFAULT_MODEL)}>Reset</button>}>
          <div className="ctl">
            <Range label="Training Turns" value={m.turns} min={15} max={60} onChange={set('turns')} />
            <Range label="Off-Specialty Use" value={m.offSpecialty} min={0} max={100} step={5} show={`${m.offSpecialty}%`} onChange={set('offSpecialty')} />
            <Range label="Other Partners" value={m.partners} min={0} max={4} onChange={set('partners')} />
            <Range label="Facility Level" value={m.facility} min={1} max={5} onChange={set('facility')} />
            <Range label="Stats From Races" value={m.raceStats} min={0} max={800} step={25} onChange={set('raceStats')} />
            <Range label="Value of 1 SP" value={m.spWeight} min={0} max={1.5} step={0.1} show={m.spWeight.toFixed(1)} onChange={set('spWeight')} />
          </div>
        </Panel>
      </div>
    </Page>
  );
}
