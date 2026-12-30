import { type KeyboardEvent, memo, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { db, fullName, type GameEvent, loadEvents, type RewardEntry } from '../data.ts';
import { isFolded } from '../lib/rewards.ts';
import { search } from '../lib/search.ts';
import { update, useStore } from '../lib/store.ts';
import { cx, Empty, Face, Modal, More, Page, Panel, PeekLink, Search, Toggles } from '../ui/bits.tsx';
import { Digest, Outcome, outcomeText, promptFor, rewardsOf } from '../ui/rewards.tsx';
import { useDebounced, useWidth } from '../ui/charts.tsx';

export const REWARD_NOTE = 'Rewards are from uma.guide and GameTora, before Event Recovery and Event Effectiveness.';

/** Every support character has this one, and it never says more than its title. */
const FILLER = 'A Hint for Growth';
export function useEvents(): GameEvent[] | null {
  const [e, set] = useState<GameEvent[] | null>(null);
  useEffect(() => { let on = true; loadEvents().then((x) => on && set(x.filter((y) => y.o === 'n' || y.t !== FILLER))); return () => { on = false; }; }, []);
  return e;
}

/** The game files an event under one card or outfit, or under the character for all of hers. Both are the same type here. */
const TYPES = ['Scenario', 'Support Card', 'Trainee'] as const;
const typeOf = (e: GameEvent) => TYPES[e.o === 'n' ? 0 : e.o === 's' || e.o === 'sc' ? 1 : 2];
const ownerOf = (e: GameEvent) => (e.o === 's' ? db.support.get(e.k) : e.o === 't' ? db.trainee.get(e.k) : undefined);
/** The character, or the scenario. */
const who = (e: GameEvent) => ownerOf(e)?.n ?? (e.o === 'n' ? db.scenarios.list.find((s) => s.id === e.k)?.n ?? 'Every Scenario' : db.meta.charas[e.k] ?? '');
const choicesOf = (e: GameEvent) => Math.max(0, ...(e.ch ?? []).map((c) => c[1].length));
const hasChoice = (e: GameEvent) => choicesOf(e) > 1;
/** Support events are few and nearly all give something, so they show even without a choice. */
const matters = (e: GameEvent) => typeOf(e) === 'Support Card' || hasChoice(e);
const rewardFor = (e: GameEvent, rarity?: number) => rewardsOf(e, rarity ?? (e.o === 's' ? db.support.get(e.k)?.r : undefined));
const isChain = (e?: GameEvent): e is GameEvent & { p: [number, number] } => !!e?.p && e.p[1] > 1;
/** b carries on the chain a belongs to. Some chains end in one of two events, which share the last step. */
const follows = (a?: GameEvent, b?: GameEvent) => isChain(a) && isChain(b) && a.o === b.o && a.k === b.k && a.p[1] === b.p[1] && (b.p[0] === a.p[0] + 1 || b.p[0] === a.p[0]);

/** `slot` is where a note for this choice is kept. */
type Opt = { text?: string; r?: RewardEntry[]; slot?: number };
type View = { opts: Opt[]; other: Opt[][]; known: boolean; opens: boolean };
const views = new WeakMap<GameEvent, Map<number, View>>();
/** An event's choices with their rewards, and any other prompts it asks along the way. */
function viewOf(e: GameEvent, rarity?: number): View {
  let m = views.get(e);
  if (!m) views.set(e, (m = new Map()));
  const hit = m.get(rarity ?? 0);
  if (hit) return hit;
  const r = rewardFor(e, rarity);
  const prompts = e.ch ?? [];
  let main = r ? promptFor(e, r) : -1;
  if (!r && hasChoice(e)) main = prompts.findIndex((c) => c[1].length === choicesOf(e));
  let slot = 0;
  const other: Opt[][] = [];
  let opts: Opt[] = r ? r.map((x) => ({ r: x })) : [];
  prompts.forEach(([, list], i) => {
    // A prompt with one answer gives nothing to decide, so it only shows when it carries the reward.
    if (list.length < 2 && i !== main) return;
    const o = list.map((text, j): Opt => ({ text, slot: slot++, r: i === main ? r?.[j] : undefined }));
    if (i === main) opts = o; else other.push(o);
  });
  const v = { opts, other, known: !!r, opens: !!r || hasChoice(e) };
  m.set(rarity ?? 0, v);
  return v;
}
const allSame = (o: Opt[]) => o.length > 1 && !!o[0].r && o.every((x) => JSON.stringify(x.r) === JSON.stringify(o[0].r));

const Num = ({ i }: { i: number }) => <i className="opt-n">{i + 1}</i>;

function Note({ e, o }: { e: GameEvent; o: Opt }) {
  const v = useStore((s) => s.notes[e.id]?.[o.slot!] ?? '');
  const save = (t: string) => update((s) => { const a = [...(s.notes[e.id] ?? [])]; a[o.slot!] = t; const n = { ...s.notes, [e.id]: a.map((x) => x ?? '') }; if (!a.some(Boolean)) delete n[e.id]; return { notes: n }; });
  return <input value={v} placeholder="Your note" aria-label={`Note for: ${o.text}`} onChange={(x) => save(x.target.value)} />;
}
function Full({ e, o, i, many, known, noted }: { e: GameEvent; o: Opt; i: number; many: boolean; known: boolean; noted?: string }) {
  return (
    <div className="choice">
      {many && <Num i={i} />}
      <div className="choice-in">
        {o.text && <span className="choice-text">{o.text}</span>}
        {o.r && <Outcome entries={o.r} />}
        {o.slot !== undefined && (!known || noted) && <Note e={e} o={o} />}
      </div>
    </div>
  );
}

/** Every choice in full. */
function Detail({ e, v }: { e: GameEvent; v: View }) {
  const notes = useStore((s) => s.notes[e.id]);
  return <div className="ev-detail">{[v.opts, ...v.other].filter((l) => l.length).map((l, k) => (
    <div key={k} className="choices">{l.map((o, i) => <Full key={i} e={e} o={o} i={i} many={l.length > 1} known={v.known} noted={o.slot === undefined ? undefined : notes?.[o.slot]} />)}</div>
  ))}</div>;
}

const tipOf = (o: Opt, always = false) => [o.text, o.r && (always || isFolded(o.r)) ? outcomeText(o.r) : ''].filter(Boolean).join('\n');
const tipAll = (opts: Opt[], from = 0) => opts.slice(from).map((o, i) => `${from + i + 1}. ${tipOf(o, true)}`).join('\n\n');

/** One line holding every choice, side by side. Up to three all show; of more, only `keep`. */
function Gains({ e, v, keep }: { e: GameEvent; v: View; keep: number }) {
  const notes = useStore((s) => s.notes[e.id]);
  const { opts, known } = v;
  if (!known) {
    const noted = notes?.filter(Boolean).join(' / ');
    return <div className="ev-gain"><div className="opt" data-tip={tipAll(opts) || undefined}>{noted ? <span className="opt-note">{noted}</span> : <span className="tag">Unknown</span>}</div></div>;
  }
  if (allSame(opts)) return <div className="ev-gain"><div className="opt" data-tip={tipAll(opts)}><span className="tag">Any Choice</span><Digest entries={opts[0].r!} /></div></div>;
  const shown = opts.length > 3 ? opts.slice(0, keep) : opts;
  const left = opts.length - shown.length;
  return (
    <div className="ev-gain">
      {shown.map((o, i) => <div key={i} className="opt" data-tip={tipOf(o) || undefined}>{opts.length > 1 && <Num i={i} />}<Digest entries={o.r!} tip={tipOf(o, true)} /></div>)}
      {left > 0 && <div className="opt more" data-tip={tipAll(opts, shown.length)}><span className="tag">{left} More</span></div>}
    </div>
  );
}

const Owner = ({ e }: { e: GameEvent }) => {
  const x = ownerOf(e);
  const kind = e.o === 's' ? 'support' : 'trainee';
  const art = x ? `${kind}/${e.k}` : e.o === 'n' ? null : `chara/${e.k}`;
  const over = x ? `[${x.ep}]` : e.o === 'sc' ? 'All Cards' : e.o === 'c' ? 'All Outfits' : null;
  const body = <>{art && <Face src={art} size={26} />}<span className="who">{over && <small className={cx(x && 'ep')}>{over}</small>}<span>{who(e)}</span></span></>;
  return x ? <PeekLink kind={kind} id={e.k} className="owner" tip={fullName(x)}>{body}</PeekLink> : <span className="owner">{body}</span>;
};

/** Where an event sits in its chain. The line runs to the next step when that is the next row, and breaks off when it is elsewhere. */
function Step({ e, prev, next }: { e: GameEvent; prev?: GameEvent; next?: GameEvent }) {
  if (!isChain(e)) return <div className="ev-rail" />;
  const [n, of] = e.p;
  return <div className={cx('ev-rail', follows(prev, e) ? 'joins-up' : n > 1 && 'cut-up', follows(e, next) ? 'joins-down' : n < of && 'cut-down')}><span className={cx(n === of && 'last')} data-tip={`Chain event ${n} of ${of}`}>{n}</span></div>;
}

type RowProps = { e: GameEvent; prev?: GameEvent; next?: GameEvent; from: boolean; chains: boolean; keep: number; rarity?: number; on: boolean; inline: boolean; pick: (id: number) => void };
const Row = memo(function Row({ e, prev, next, from, chains, keep, rarity, on, inline, pick }: RowProps) {
  const v = viewOf(e, rarity);
  return (
    <div className={cx('ev', on && 'on', v.opens && 'go')} data-ev={e.id} onClick={(x) => {
      if (!v.opens || (x.target as Element).closest('a, input')) return;
      if (inline && on && getSelection()?.toString()) return;
      pick(e.id);
    }}>
      <div className="ev-line">
        {chains && <Step e={e} prev={prev} next={next} />}
        <div className="ev-name">{v.opens ? <button type="button" aria-current={(on && !inline) || undefined} aria-expanded={inline ? on : undefined}>{e.t}</button> : <span>{e.t}</span>}</div>
        {from && <><div className="ev-from"><Owner e={e} /></div><div className="ev-type">{typeOf(e)}</div></>}
        {!v.opens ? <div className="ev-gain" /> : inline && on ? <div className="ev-gain full"><Detail e={e} v={v} /></div> : <Gains e={e} v={v} keep={keep} />}
      </div>
    </div>
  );
});

const Head = ({ e, from }: { e: GameEvent; from: boolean }) => (
  <header className="ev-title"><h2>{e.t}</h2>{(from || isChain(e)) && <div>{from && <Owner e={e} />}{isChain(e) && <span className="tag">Chain {e.p[0]} of {e.p[1]}</span>}</div>}</header>
);

/**
 * Events as rows of one height. The chosen event is shown in full beside the list where there is
 * room, and in a popup elsewhere. With `inline`, rows open in place instead, their rewards growing
 * down inside their own column. `from` adds whose event it is.
 */
function EventTable({ events, from = false, inline = false, rarity, head }: { events: GameEvent[]; from?: boolean; inline?: boolean; rarity?: number; head?: (key: SortKey, label: string) => ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const side = !inline && w >= (from ? 1280 : 1120);
  const [open, setOpen] = useState<number[]>([]);
  const [sel, setSel] = useState(0);
  const [pop, setPop] = useState(false);
  const live = useMemo(() => events.filter((e) => viewOf(e, rarity).opens), [events, rarity]);
  const at = live.findIndex((e) => e.id === sel);
  // Until one is chosen, the side panel shows the first event nearby that has rewards.
  const cur = at >= 0 ? live[at] : side ? live.slice(0, 8).find((e) => viewOf(e, rarity).known) ?? live[0] : undefined;
  const pick = useCallback((id: number) => {
    if (inline) return setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
    setSel(id); setPop(!side);
    // So the arrow keys carry on from a row clicked anywhere.
    if (side) ref.current?.querySelector<HTMLElement>(`[data-ev="${id}"] .ev-name button`)?.focus({ preventScroll: true });
  }, [side, inline, ref]);
  const chains = events.some(isChain);
  const h = head ?? ((_: SortKey, label: string) => label);
  // Roughly the room left for rewards under the breakpoints in the stylesheet.
  const list = side ? w - Math.min(460, Math.max(360, w * 0.3)) - 18 : w;
  const room = list <= (from ? 1000 : 560) ? list - 40 : list - (from ? (list > 1100 ? 550 : 450) : 300);
  const keep = room >= 1100 ? 5 : room >= 560 ? 2 : 1;
  const step = (d: number) => {
    const to = cur && live[live.indexOf(cur) + d];
    if (!to) return;
    setSel(to.id);
    if (!side) return;
    const row = ref.current?.querySelector(`[data-ev="${to.id}"]`);
    row?.querySelector<HTMLElement>('.ev-name button')?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  };
  const popping = !side && pop && !!cur;
  const keys = (k: KeyboardEvent<HTMLElement> | globalThis.KeyboardEvent) => {
    if ((k.target as HTMLElement).tagName === 'INPUT' || document.querySelector('dialog[open]:not(.ev-pop)')) return;
    const d = k.key === 'ArrowDown' || (!side && k.key === 'ArrowRight') ? 1 : k.key === 'ArrowUp' || (!side && k.key === 'ArrowLeft') ? -1 : 0;
    if (cur && d) { k.preventDefault(); step(d); }
  };
  useEffect(() => {
    if (!popping) return;
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  });
  const body = cur && <><Head e={cur} from={from} /><Detail e={cur} v={viewOf(cur, rarity)} /></>;
  return (
    <div ref={ref} className={cx('evs', side && 'sided', inline && 'inline')}>
      <div className={cx('evt', from && 'who-too', chains && 'chained')} onKeyDown={side ? keys : undefined}>
        <div className="ev-line ev-head">
          {chains && <div className="ev-rail" />}<div className="ev-name">{h('name', 'Event')}</div>
          {from && <><div className="ev-from">{h('from', 'From')}</div><div className="ev-type">{h('type', 'Type')}</div></>}
          <div className="ev-gain">Rewards</div>
        </div>
        <More items={events} step={80}>{(e, i) => <Row key={e.id} e={e} prev={events[i - 1]} next={events[i + 1]} from={from} chains={chains} keep={keep} rarity={rarity} inline={inline} on={inline ? open.includes(e.id) : cur?.id === e.id && (side || pop)} pick={pick} />}</More>
      </div>
      {side && cur && <aside className="ev-side" aria-label="Event details" key={cur.id}>{body}</aside>}
      {!side && pop && cur && <Modal label={cur.t} className="peek ev-pop" onClose={() => { setPop(false); setSel(0); }}>{(close) => <>
        <div className="peek-body" key={cur.id}>{body}</div>
        <footer>
          <button type="button" className="btn ghost" disabled={at <= 0} onClick={() => step(-1)}>Previous</button>
          <button type="button" className="btn ghost" disabled={at >= live.length - 1} onClick={() => step(1)}>Next</button>
          <button type="button" className="btn" style={{ marginLeft: 'auto' }} onClick={close}>Close</button>
        </footer>
      </>}</Modal>}
    </div>
  );
}

/** Events for one card or trainee: chains first, then the others, then those without a choice on request. */
export function EventList({ events, rarity, inline }: { events: GameEvent[] | null | undefined; rarity?: number; inline?: boolean }) {
  const [all, setAll] = useState(false);
  const [main, rest] = useMemo(() => {
    const known = (e: GameEvent) => Number(e.id in db.rewards.ev);
    const step = (e: GameEvent) => (isChain(e) ? e.p[0] : 99);
    const l = events ?? [];
    return [l.filter(matters).sort((a, b) => step(a) - step(b)), l.filter((e) => !matters(e)).sort((a, b) => known(b) - known(a))];
  }, [events]);
  const shown = useMemo(() => (all ? [...main, ...rest] : main), [main, rest, all]);
  const tools = rest.length > 0 && <button type="button" className="btn" onClick={() => setAll(!all)}>{all ? 'Choices Only' : `Show ${rest.length} Without Choices`}</button>;
  return (
    <Panel title="Events" note={REWARD_NOTE} tools={tools}>
      {!events ? <Empty>Loading events…</Empty> : !events.length ? <Empty>No events in the local data.</Empty> : shown.length > 0 && <EventTable events={shown} rarity={rarity} inline={inline} />}
    </Panel>
  );
}

type SortKey = 'name' | 'from' | 'type';
const az = new Intl.Collator('en').compare;
const BY: Record<SortKey, (a: GameEvent, b: GameEvent) => number> = {
  name: (a, b) => az(a.t, b.t), from: (a, b) => az(who(a), who(b)), type: (a, b) => az(typeOf(a), typeOf(b)),
};
/** Order within equal rows: by character, her newest card first, chains in sequence, then by title. */
const settle = (a: GameEvent, b: GameEvent) => BY.type(a, b) || BY.from(a, b) || Number(!!ownerOf(b)) - Number(!!ownerOf(a)) || b.k - a.k || (isChain(a) ? a.p[0] : 99) - (isChain(b) ? b.p[0] : 99) || BY.name(a, b);
const rewardText = (e: GameEvent) => (db.rewards.ev[e.id] ?? []).flat().map((x) => (x[0] === 'sk' || x[0] === 'sg' ? db.skill.get(x[2] as number)?.n : x[0] === 'se' ? x[2] : '')).join(' ');

export default function Events() {
  const events = useEvents();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 180);
  const [types, setTypes] = useState<string[]>([]);
  const [quiet, setQuiet] = useState(false);
  const [noted, setNoted] = useState(false);
  const [sort, setSort] = useState<[SortKey, 1 | -1]>(['type', 1]);
  const notes = useStore((s) => s.notes);
  const index = useMemo(() => (events ? [...events].sort(settle) : []).map((e) => ({ e, names: [e.t, who(e), ownerOf(e)?.ep ?? ''], t: `${e.ch?.flatMap((c) => [c[0], ...c[1]]).join(' ') ?? ''} ${rewardText(e)}` })), [events]);
  const list = useMemo(() => {
    const fits = index.filter(({ e }) => (quiet || matters(e)) && (!types.length || types.includes(typeOf(e))) && (!noted || e.id in notes));
    fits.sort((a, b) => BY[sort[0]](a.e, b.e) * sort[1]);
    return search(fits, dq, (x) => x.names, (x) => x.t).map((x) => x.e);
  }, [index, dq, types, quiet, noted, notes, sort]);
  const head = (key: SortKey, label: string) => <button type="button" className={cx(sort[0] === key && 'on')} onClick={() => setSort([key, sort[0] === key ? (-sort[1] as 1 | -1) : 1])}>{label}{sort[0] === key && (sort[1] === 1 ? ' ▴' : ' ▾')}</button>;
  return (
    <Page title="Events" note={REWARD_NOTE}>
      <div className="filters">
        <Search value={q} onChange={setQ} placeholder="Character, card, title, dialogue, choice, or reward" />
        <Toggles label="Type" value={types} onChange={setTypes} options={TYPES.map((k) => [k, k])} />
        <button type="button" className={cx('btn', quiet && 'on')} aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>No-Choice Events</button>
        <button type="button" className={cx('btn', noted && 'on')} aria-pressed={noted} onClick={() => setNoted(!noted)}>My Notes</button>
        <span className="count">{list.length.toLocaleString()} events</span>
      </div>
      {!events ? <Empty>Loading events…</Empty> : list.length ? <section className="panel evt-panel"><EventTable events={list} from head={head} /></section> : <Empty>No event matches.</Empty>}
    </Page>
  );
}
