import { useMemo, useState } from 'react';
import { db, fullName, KINDS, RARITY, type Support } from '../data.ts';
import { search } from '../lib/search.ts';
import { getState, type ImportResult, parseCollection, setOwned, update, useStore } from '../lib/store.ts';
import { cx, Empty, IconBtn, Img, KindIcon, LbPick, More, Named, Page, Panel, Search, Seg, Select, supportText, Toggles } from '../ui/bits.tsx';

type Owned = Record<number, number>;
const SORTS: Record<string, [string, (a: Support, b: Support, own: Owned) => number]> = {
  type: ['Type', (a, b) => b.r - a.r || a.k - b.k || b.at - a.at],
  new: ['Newest', (a, b) => b.at - a.at || b.id - a.id],
  old: ['Oldest', (a, b) => a.at - b.at || a.id - b.id],
  name: ['Name', (a, b) => a.n.localeCompare(b.n) || b.id - a.id],
  lb: ['Limit Break', (a, b, own) => (own[b.id] ?? -1) - (own[a.id] ?? -1) || b.r - a.r || b.at - a.at],
};

export default function Collection() {
  const owned = useStore((s) => s.owned);
  const notes = useStore((s) => s.notes);
  const decks = useStore((s) => s.decks);
  const plan = useStore((s) => s.plan);
  const [q, setQ] = useState('');
  const [kinds, setKinds] = useState<number[]>([]);
  const [rar, setRar] = useState<number[]>([3]);
  const [show, setShow] = useState<'all' | 'own' | 'miss'>('all');
  const [sort, setSort] = useState('new');
  // Limit breaks as they were when the order was chosen, so cards stay in place while you click through them.
  const [snap, setSnap] = useState<Owned>(owned);
  const [text, setText] = useState('');
  const [found, setFound] = useState<ImportResult | null>(null);
  const [msg, setMsg] = useState('');
  const [io, setIo] = useState(!Object.keys(owned).length);
  const known = useMemo(() => new Set(db.supports.map((s) => s.id)), []);
  const list = useMemo(() => search(db.supports.filter((s) => (!kinds.length || kinds.includes(s.k)) && (!rar.length || rar.includes(s.r)) && (show === 'all' || (s.id in owned) === (show === 'own')))
    .sort((a, b) => SORTS[sort][1](a, b, snap)), q, (s) => s.n, supportText), [q, kinds, rar, show, sort, snap, show === 'all' ? null : owned]);
  const read = (t: string) => { setText(t); setMsg(''); setFound(t.trim() ? parseCollection(t, known) : null); };
  const n = found ? Object.keys(found.owned).length : 0;
  const apply = (merge: boolean) => { if (!found) return; update((s) => ({ owned: merge ? { ...s.owned, ...found.owned } : found.owned })); setSnap(getState().owned); setMsg(`${n} cards imported from ${SOURCE[found.format]}.`); setFound(null); setText(''); };
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'umadex', owned, notes, decks, plan }, null, 1)], { type: 'application/json' }));
    a.download = 'umadex-collection.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const totals = [3, 2, 1].map((r) => { const all = db.supports.filter((s) => s.r === r); const mine = all.filter((s) => s.id in owned); return { r, all: all.length, mine: mine.length, max: mine.filter((s) => owned[s.id] === 4).length }; });
  return (
    <Page title="My Support Cards" tools={<><button type="button" className="btn" aria-expanded={io} onClick={() => setIo(!io)}>Import</button><button type="button" className="btn" onClick={save}>Export</button></>}>
      {io && (
        <Panel title="Import" tools={<IconBtn icon="close" label="Close" onClick={() => setIo(false)} />}>
          <p className="note">Choose <code>supoka.json</code> from <a href="https://github.com/Andrew123Shi/Supoka" target="_blank" rel="noopener noreferrer">Supoka</a> or an Umadex export, or paste lines such as <code>30028 4</code> (card ID, limit break).</p>
          <div className="io">
            <textarea value={text} aria-label="Collection data" placeholder={'30028 4\n30036 2'} onChange={(e) => read(e.target.value)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); f.text().then(read); } }} />
            <div className="tools"><input type="file" accept=".json,.txt,.csv" aria-label="Choose a file" onChange={(e) => e.target.files?.[0]?.text().then(read)} />
              {found && n > 0 && <><button type="button" className="btn on" onClick={() => apply(false)}>Replace My Cards</button><button type="button" className="btn" onClick={() => apply(true)}>Add to My Cards</button></>}</div>
            {found && <p className="note" role="status">{n ? `Found ${n} ${n === 1 ? 'card' : 'cards'} in this ${SOURCE[found.format]}${when(found.at)}.${found.unknown ? ` ${found.unknown} ${found.unknown === 1 ? 'is' : 'are'} not in the local data and will be skipped.` : ''} ${JSON.parse(safe(text))?.app === 'umadex' ? 'Decks, race plan, and notes are included.' : ''}` : 'No support card IDs found. Each card needs its 5-digit ID.'}</p>}
            {found && JSON.parse(safe(text))?.app === 'umadex' && <button type="button" className="btn" style={{ justifySelf: 'start' }} onClick={() => { const x = JSON.parse(safe(text)); update((s) => ({ notes: { ...s.notes, ...x.notes }, decks: [...s.decks, ...(x.decks ?? [])], plan: x.plan ?? s.plan })); setMsg('Decks, race plan, and notes imported.'); }}>Import Decks, Race Plan, and Notes</button>}
            {msg && <p role="status"><b>{msg}</b></p>}
          </div>
        </Panel>
      )}
      <dl className="facts">{totals.map((t) => <div key={t.r}><dt>{RARITY[t.r]}</dt><dd>{t.mine} <small>of {t.all}, {t.max} at MLB</small></dd></div>)}</dl>
      <div className="filters">
        <Search value={q} onChange={setQ} placeholder="Name or title" />
        <Toggles label="Card type" value={kinds} onChange={setKinds} options={KINDS.map((k, i) => [i, <KindIcon key={i} k={i} />, k])} />
        <Toggles label="Rarity" value={rar} onChange={setRar} options={[3, 2, 1].map((r) => [r, RARITY[r]])} />
        <Seg label="Show" value={show} onChange={setShow} options={[['all', 'All'], ['own', 'Owned'], ['miss', 'Missing']]} />
        <Select label="Sort" value={sort} onChange={(v) => { setSort(v); setSnap(getState().owned); }} options={Object.entries(SORTS).map(([k, [n]]) => [k, n])} />
        <button type="button" className="btn ghost" onClick={() => update((s) => ({ owned: { ...s.owned, ...Object.fromEntries(list.filter((x) => !(x.id in s.owned)).map((x) => [x.id, 0])) } }))}>Mark All Shown as Owned</button>
        <span className="count">{list.length} cards</span>
      </div>
      <div className="coll">
        <More items={list} step={90}>{(s) => { const lb = owned[s.id]; const has = lb !== undefined; return (
          <div key={s.id} className={cx('own', has && 'has')}>
            <button type="button" className="own-art" aria-pressed={has} data-tip={fullName(s)} aria-label={fullName(s)} onClick={() => setOwned(s.id, has ? null : 0)}><Img src={`support/card/${s.id}`} /><span className="tr"><KindIcon k={s.k} size={22} /></span></button>
            <LbPick value={has ? lb : null} onChange={(v) => setOwned(s.id, v)} label={fullName(s)} size={19} />
            <span className="own-name"><Named x={s} /></span>
          </div>
        ); }}</More>
      </div>
      {!list.length && <Empty>No card fits these filters.</Empty>}
    </Page>
  );
}
const SOURCE: Record<ImportResult['format'], string> = { supoka: 'Supoka export', umadex: 'Umadex export', json: 'JSON file', text: 'list' };
/** Supoka stamps its export; show the day when it can be read. */
const when = (at?: string) => { if (!at) return ''; const d = new Date(/^\d+$/.test(at) ? Number(at) * (at.length > 11 ? 1 : 1000) : at.replace(' ', 'T')); return Number.isNaN(+d) ? '' : ` from ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`; };
const safe = (t: string) => { try { JSON.parse(t); return t; } catch { return 'null'; } };
