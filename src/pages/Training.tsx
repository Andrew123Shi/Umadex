import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { db, eventSkills, fullName, goldSkills, STAT_VARS, STATS } from '../data.ts';
import { lbLevel } from '../lib/effects.ts';
import { crystals, GODDESS, type Grand, insightNow, insightTraining, NO_GRAND, treeBonus, wisdomOdds } from '../lib/grandmasters.ts';
import { type DeckSlot, emptySlots, swapped, update, useStore, viewLb } from '../lib/store.ts';
import { type DeckCard, expectedTurn, isFriendship, levelKnown, NO_BONUS, placementOf, type ScenarioBonus, simulate, type TrainingSetup } from '../lib/training.ts';
import { cx, Empty, Face, IconBtn, Img, KindIcon, Lb, LbPick, MoodPick, Named, Page, Panel, Range, Seg, Select, SkillChip, StatIcon, supportText, Switch } from '../ui/bits.tsx';
import { Picker, TraineeField } from '../ui/Picker.tsx';
import { useSlotDrag } from '../ui/slotDrag.ts';

/** Scenario mechanics as controls. `apply` adds to the bonus for facility t. */
type Ctl = { key: string; label: string; options: [number, string][]; apply: (b: ScenarioBonus, v: number, t: number) => void };
/** Unity Cup flat gains as [speed, stamina, power, guts, wit, SP]; index = arrows. */
const ARROWS: number[][][] = [
  [[], [], [2, 0, 0, 0, 0, 0], [3, 0, 1, 0, 0, 1], [5, 0, 2, 0, 0, 2], [7, 0, 3, 0, 0, 3]],
  [[], [], [0, 2, 0, 0, 0, 0], [0, 3, 0, 1, 0, 1], [0, 5, 0, 2, 0, 2], [0, 7, 0, 3, 0, 3]],
  [[], [], [0, 0, 2, 0, 0, 0], [0, 1, 3, 0, 0, 1], [0, 2, 5, 0, 0, 2], [0, 3, 7, 0, 0, 3]],
  [[], [], [0, 0, 0, 2, 0, 0], [1, 0, 1, 2, 0, 1], [2, 0, 1, 4, 0, 2], [2, 0, 2, 6, 0, 3]],
  [[], [], [0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 2, 1], [1, 0, 0, 0, 3, 2], [2, 0, 0, 0, 4, 3]],
];
/** Spirit Bursts: one, one with a scenario-link card, two, three. */
const BURST: number[][][] = [
  [[], [15, 0, 7, 0, 0, 0], [20, 0, 10, 0, 0, 0], [30, 0, 14, 0, 0, 0], [45, 0, 21, 0, 0, 0]],
  [[], [0, 15, 0, 7, 0, 0], [0, 20, 0, 10, 0, 0], [0, 30, 0, 14, 0, 0], [0, 45, 0, 21, 0, 0]],
  [[], [0, 7, 15, 0, 0, 0], [0, 10, 20, 0, 0, 0], [0, 14, 30, 0, 0, 0], [0, 21, 45, 0, 0, 0]],
  [[], [3, 0, 3, 15, 0, 0], [5, 0, 5, 20, 0, 0], [6, 0, 6, 30, 0, 0], [11, 0, 11, 50, 0, 0]],
  [[], [2, 0, 0, 0, 10, 5], [5, 0, 0, 0, 15, 5], [4, 0, 0, 0, 20, 10], [6, 0, 0, 0, 30, 15]],
];
const addFlat = (b: ScenarioBonus, v: number[] | undefined) => { if (v?.length) b.flat = b.flat.map((n, i) => n + v[i]); };
const CONTROLS: Record<number, Ctl[]> = {
  2: [
    { key: 'arrows', label: 'Unity Arrows', options: [[0, '0 or 1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], apply: (b, v, t) => addFlat(b, ARROWS[t][v]) },
    { key: 'burst', label: 'Spirit Bursts', options: [[0, 'None'], [1, '1'], [2, '1, scenario link'], [3, '2'], [4, '3']], apply: (b, v, t) => { addFlat(b, BURST[t][v]); if (v) b.flatEnergy += t === 4 ? 5 : [0, -5, -5, -11, -15][v]; } },
  ],
  4: [
    { key: 'mega', label: 'Megaphone', options: [[0, 'None'], [20, '+20%'], [40, '+40%'], [60, '+60%']], apply: (b, v) => { b.training += v; } },
    { key: 'ankle', label: 'Ankle Weights', options: [[-1, 'None'], ...STATS.slice(0, 4).map((s, i): [number, string] => [i, s])], apply: (b, v, t) => { if (v === t) { b.training += 50; b.energyMul *= 1.2; } } },
    { key: 'charm', label: 'Good-Luck Charm', options: [[0, 'Not Used'], [1, 'No Failure']], apply: (b, v) => { if (v) b.noFail = true; } },
  ],
  3: [
    { key: 'live', label: 'Concert Friendship Bonus', options: Array.from({ length: 13 }, (_, i) => [i * 5, i ? `+${i * 5}%` : 'None']), apply: (b, v) => { b.friendship += v; } },
    { key: 'spec', label: 'Concert Specialty Bonus', options: [0, 5, 10, 15, 20, 25, 30].map((v) => [v, v ? `+${v}` : 'None']), apply: (b, v) => { b.specialty += v; } },
  ],
};
const TYPES: [number, string][] = [...STATS.map((s, i): [number, string] => [i, s]), [5, 'SP']];
const cvar = (i: number) => ({ '--c': `var(${STAT_VARS[i]})` }) as React.CSSProperties;

export default function Training() {
  const decks = useStore((s) => s.decks);
  const deckAt = useStore((s) => s.deckAt);
  const owned = useStore((s) => s.owned);
  const deck = decks[deckAt].s;
  const live = db.scenarios.list.filter((s) => s.live);
  const [sid, setSid] = useState(live.at(-1)!.id);
  const [levels, setLevels] = useState([3, 3, 3, 3, 3]);
  const [mood, setMood] = useState(2);
  const [energy, setEnergy] = useState(70);
  const [maxEnergy, setMaxEnergy] = useState(100);
  const [tid, setTid] = useState(0);
  const [extras, setExtras] = useState(0);
  const [fans, setFans] = useState(100000);
  const [speedSkills, setSpeedSkills] = useState(3);
  const [stacks, setStacks] = useState(3);
  const [current, setCurrent] = useState([0, 0, 0, 0, 0]);
  const [passion, setPassion] = useState(true);
  const [uniques, setUniques] = useState(true);
  const [ctl, setCtl] = useState<Record<string, number>>({});
  const [grand, setGrand] = useState<Grand>(NO_GRAND);
  const [mode, setMode] = useState<'avg' | 'turn'>('avg');
  const [where, setWhere] = useState<number[]>([0, 1, 2, 3, 4, 5]);
  const [pick, setPick] = useState<number | null>(null);

  const scenario = db.scenarios.list.find((s) => s.id === sid)!;
  const trainee = db.trainee.get(tid);
  const controls = CONTROLS[sid] ?? [];
  const cards = deck.map((d): DeckCard | null => { const card = d && db.support.get(d.id); return card ? { card, lb: d.lb, bond: d.bond, passion, unique: uniques } : null; });
  const full = cards.filter((c) => c !== null);
  const has = (type: number) => full.some((c) => c.card.uq?.fx.some((f) => f[0] === type));
  const setupFor = (t: number): TrainingSetup => {
    const bonus: ScenarioBonus = { ...NO_BONUS, grand: sid === 5 ? grand : null };
    for (const c of controls) c.apply(bonus, ctl[c.key] ?? c.options[0][0], t);
    return { scenario, fail: db.scenarios.fail, levels, growth: trainee?.grow ?? [0, 0, 0, 0, 0], mood, energy: Math.min(energy, maxEnergy), maxEnergy, extras, fans, speedSkills, stacks, bonus, current };
  };
  // Controls can differ by facility (ankle weights), so each facility is evaluated with its own setup.
  const results = useMemo(() => [0, 1, 2, 3, 4].map((t) => {
    const s = setupFor(t);
    if (mode === 'avg') { const e = expectedTurn(full, s)[t]; return { stats: e.mean, sp: e.sp, total: e.total, energy: e.energy, fail: e.fail, rainbow: e.rainbow, factors: null }; }
    return simulate(t, cards.filter((c, i) => c && where[i] === t) as DeckCard[], full, s);
  }), [deck, sid, levels, mood, energy, maxEnergy, tid, extras, fans, speedSkills, stacks, current, passion, uniques, ctl, grand, mode, where]);
  const best = results.reduce((b, r, i) => (r.total > results[b].total ? i : b), 0);
  const peak = Math.max(1, ...results.map((r) => r.total));
  const f = (v: number) => (mode === 'avg' ? v.toFixed(1) : String(v));
  const save = (s: DeckSlot[]) => update((x) => ({ decks: x.decks.map((d, i) => (i === x.deckAt ? { ...d, s } : d)) }));
  const setSlot = (i: number, v: DeckSlot) => save(deck.map((d, j) => (j === i ? v : d)));
  // In Exact Turn a card keeps its training when it changes slots.
  const { drag, grab } = useSlotDrag((a, b) => { save(swapped(deck, a, b)); setWhere(swapped(where, a, b)); });
  const handle = (i: number) => ({ onPointerDown: grab(i), onDragStart: (e: React.DragEvent) => e.preventDefault() });
  const chances = cards.map((c) => (c ? placementOf(c, setupFor(0).bonus.specialty) : null));
  const roll = () => setWhere(chances.map((p) => { if (!p) return 5; let r = Math.random(); return Math.max(0, p.findIndex((x) => (r -= x) < 0)); }));
  const put = (i: number, t: number) => setWhere(where.map((w, j) => (j === i ? t : w)));
  const heads = (t: number) => (
    <div className="heads">{cards.map((c, i) => c && where[i] === t && (
      <button key={i} type="button" draggable className={cx('head', t < 5 && isFriendship(c, t, setupFor(t).bonus) && 'rainbow')} data-tip={`${fullName(c.card)}\nDrag to another training, or click to move on.`}
        onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))} onClick={() => put(i, (t + 1) % 6)}><Face src={`support/${c.card.id}`} alt={c.card.n} size={38} /></button>
    ))}</div>
  );
  const drop = (t: number) => (mode === 'turn' ? {
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); const i = Number(e.dataTransfer.getData('text/plain')); if (cards[i]) put(i, t); },
  } : {});

  return (
    <Page title="Training Simulator"
      tools={<><Seg label="Mode" value={mode} onChange={setMode} options={[['avg', 'Average Turn'], ['turn', 'Exact Turn']]} />{mode === 'turn' && <button type="button" className="btn" disabled={!full.length} onClick={roll}>Roll</button>}</>}>
      <DeckBar />
      <div className="sim">
        <div className="stackv">
          <div className="six deck">
            {deck.map((d, i) => {
              const c = cards[i];
              const over = drag?.to === i && 'over';
              if (!c || !d) return <div key={i} className={cx('slot', over)} data-slot={i}><button type="button" className="add" onClick={() => setPick(i)}>Add Card</button></div>;
              return (
                <div key={i} className={cx('slot full', over, drag?.from === i && 'lifted')} data-slot={i}>
                  <button type="button" className="slot-art" {...handle(i)} onClick={() => setPick(i)} data-tip={fullName(c.card)} aria-label={`Change ${fullName(c.card)}`}><Img src={`support/card/${c.card.id}`} alt={c.card.n} /><span className="tr"><KindIcon k={c.card.k} size={24} /></span></button>
                  <span className="slot-name" {...handle(i)}><span><Named x={c.card} /></span><button type="button" className="x" aria-label={`Remove ${c.card.n}`} onClick={() => setSlot(i, null)}>×</button></span>
                  <span className="slot-lb"><LbPick value={d.lb} onChange={(v) => setSlot(i, { ...d, lb: v })} label={`${c.card.n} limit break`} /><small>Lv {lbLevel(c.card.r, d.lb)}</small></span>
                  <Range label="Friendship" value={d.bond} min={0} max={100} step={5} onChange={(v) => setSlot(i, { ...d, bond: v })} />
                  <div className="odds">{chances[i]!.slice(0, 5).map((p, t) => <span key={t} style={cvar(t)} data-tip={`${STATS[t]}: here ${Math.round(p * 100)}% of the time`}><i style={{ height: `${Math.min(100, p * 200)}%` }} /><small>{Math.round(p * 100)}</small></span>)}</div>
                </div>
              );
            })}
          </div>
          <div className="six facilities">
            {results.map((r, t) => (
              <div key={t} className={cx('fac', t === best && r.total > 0 && 'best')} style={cvar(t)} {...drop(t)}>
                <h2><StatIcon i={t} size={22} />{STATS[t]}
                  <select aria-label={`${STATS[t]} level`} value={levels[t]} onChange={(e) => setLevels(levels.map((l, j) => (j === t ? +e.target.value : l)))}>{[1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>Lv {l}</option>)}</select></h2>
                {mode === 'turn' && heads(t)}
                <span className="big">{f(r.total)}</span>
                <span className="fac-meter"><i style={{ width: `${(r.total / peak) * 100}%` }} /></span>
                <div className="fac-stats">{r.stats.map((v, i) => v > 0 && <div key={i} style={cvar(i)}><span>{STATS[i]}</span><b>+{f(v)}</b></div>)}<div style={cvar(5)}><span>SP</span><b>+{f(r.sp)}</b></div></div>
                <div className="fac-stats plain"><div><span>Energy</span><b>{r.energy > 0 ? '+' : ''}{f(r.energy)}</b></div><div><span>Failure</span><b className={r.fail >= 20 ? 'down' : undefined}>{Math.round(r.fail)}%</b></div><div><span>Friendship</span><b>{mode === 'avg' ? `${Math.round(r.rainbow * 100)}%` : r.rainbow || '–'}</b></div></div>
                {r.factors && <details className="factors"><summary>Multipliers</summary><div className="fac-stats plain">{([['Friendship', r.factors.friendship], ['Mood', r.factors.mood], ['Training', r.factors.training], ['Partners', r.factors.support]] as const).map(([n, v]) => <div key={n}><span>{n}</span><b>×{v.toFixed(2)}</b></div>)}</div></details>}
              </div>
            ))}
            {mode === 'turn'
              ? <div className="fac away" {...drop(5)}><h2>Away</h2>{heads(5)}</div>
              : <div className="fac away"><h2>Any Friendship</h2><Turn full={full} setup={setupFor(0)} /></div>}
          </div>
          {sid === 5 && <Insight g={grand} set={setGrand} />}
          <DeckSkills cards={full} />
        </div>
        <Panel title="Setup" className="setup">
          <div className="ctl">
            <Select label="Scenario" value={sid} onChange={(v) => { setSid(v); setCtl({}); }} options={live.map((s) => [s.id, s.n])} />
            <TraineeField value={tid} onChange={setTid} none="No growth bonus" />
            <MoodPick value={mood} onChange={setMood} />
            <Range label="Energy" value={Math.min(energy, maxEnergy)} min={0} max={maxEnergy} onChange={setEnergy} />
            <Range label="Maximum Energy" value={maxEnergy} min={100} max={120} onChange={setMaxEnergy} />
            <Range label={sid === 2 ? 'Teammates Present' : 'Other Partners'} value={extras} min={0} max={5} onChange={setExtras} />
            {controls.length > 0 && <h3>{scenario.n}</h3>}
            {controls.map((c) => <Select key={c.key} label={c.label} value={ctl[c.key] ?? c.options[0][0]} onChange={(v) => setCtl({ ...ctl, [c.key]: v })} options={c.options} />)}
            {full.some((c) => c.card.k === 6) && <Switch on={passion} onChange={setPassion}>Pure Passion</Switch>}
            <Switch on={uniques} onChange={setUniques}>Unique Effects</Switch>
            {has(104) && <Range label="Fans" value={fans} min={0} max={300000} step={10000} show={fans.toLocaleString()} onChange={setFans} />}
            {has(116) && <Range label="Speed Skills Learned" value={speedSkills} min={0} max={10} onChange={setSpeedSkills} />}
            {has(106) && <Range label="Friendship Trainings Done" value={stacks} min={0} max={5} onChange={setStacks} />}
            <h3>Current Stats</h3>
            <div className="levels">{STATS.map((s, i) => <label key={s} data-tip={`${s}, capped at ${scenario.caps[i]}. Gains past 1200 are halved.`}><StatIcon i={i} /><input className="num-in" type="number" min={0} max={2000} aria-label={`Current ${s}`} value={current[i] || ''} placeholder="0" onChange={(e) => setCurrent(current.map((v, j) => (j === i ? Math.max(0, +e.target.value || 0) : v)))} /></label>)}</div>
            {levels.some((l) => !levelKnown(scenario, l)) && <p className="note">Some of these facility levels are estimated for this scenario.</p>}
          </div>
        </Panel>
      </div>
      {pick !== null && <Picker title="Choose a Support Card" kind="support" items={db.supports.filter((s) => !deck.some((d, i) => d && i !== pick && db.support.get(d.id)?.ch === s.ch))} name={(s) => s.n} text={supportText} onClose={() => setPick(null)}
        onPick={(s) => setSlot(pick, { id: s.id, lb: owned[s.id] ?? viewLb(s.id), bond: 80 })}
        render={(s) => <><Face src={`support/${s.id}`} size={40} /><span className="mini-text"><Named x={s} /></span><span className="picker-end">{s.id in owned && <Lb n={owned[s.id]} />}<KindIcon k={s.k} size={20} /></span></>} />}
    </Page>
  );
}

/** Saved decks: open, rename, copy, delete. */
function DeckBar() {
  const decks = useStore((s) => s.decks);
  const at = useStore((s) => s.deckAt);
  const [edit, setEdit] = useState<{ i: number; n: string } | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  useEffect(() => { setEdit(null); setSure(null); }, [decks.length]);
  const add = (n: string, s: DeckSlot[]) => update((x) => ({ decks: [...x.decks, { n, s }], deckAt: x.decks.length }));
  const free = () => { let i = decks.length + 1; while (decks.some((d) => d.n === `Deck ${i}`)) i++; return `Deck ${i}`; };
  const rename = () => { const n = edit?.n.trim(); if (edit && n) update((x) => ({ decks: x.decks.map((d, i) => (i === edit.i ? { ...d, n } : d)) })); setEdit(null); };
  const remove = (i: number) => {
    setSure(null);
    update((x) => (x.decks.length > 1 ? { decks: x.decks.filter((_, j) => j !== i), deckAt: Math.min(x.deckAt > i ? x.deckAt - 1 : x.deckAt, x.decks.length - 2) } : { decks: [{ n: 'Deck 1', s: emptySlots() }], deckAt: 0 }));
  };
  return (
    <div className="deckbar">
      {decks.map((d, i) => {
        const faces = <span className="deck-faces">{d.s.map((x, j) => (x ? <Face key={j} src={`support/${x.id}`} size={22} /> : <i key={j} />))}</span>;
        return (
          <div key={i} className={cx('deck-tab', i === at && 'on')}>
            {edit?.i === i
              ? <div className="deck-pick">{faces}<input autoFocus value={edit.n} aria-label="Deck name" maxLength={40} onFocus={(e) => e.target.select()} onChange={(e) => setEdit({ i, n: e.target.value })} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setEdit(null); }} /></div>
              : <button type="button" className="deck-pick" aria-pressed={i === at} onClick={() => update({ deckAt: i })}>{faces}<b>{d.n}</b></button>}
            {sure === i
              ? <span className="deck-sure"><button type="button" className="btn danger" onClick={() => remove(i)}>Delete</button><button type="button" className="btn ghost" onClick={() => setSure(null)}>Keep</button></span>
              : <span className="deck-icons"><IconBtn icon="edit" label="Rename" onClick={() => setEdit({ i, n: d.n })} /><IconBtn icon="copy" label="Duplicate" onClick={() => add(`${d.n} copy`, d.s)} /><IconBtn icon="trash" label="Delete" danger onClick={() => setSure(i)} /></span>}
          </div>
        );
      })}
      <button type="button" className="btn" onClick={() => add(free(), emptySlots())}>New Deck</button>
    </div>
  );
}

function Turn({ full, setup }: { full: DeckCard[]; setup: TrainingSetup }) {
  // Cards are placed independently, so the chance that none lines up is a product.
  const p = full.map((c) => placementOf(c, setup.bonus.specialty).slice(0, 5).reduce((n, x, t) => n + (isFriendship(c, t, setup.bonus) ? x : 0), 0));
  const any = 1 - p.reduce((n, x) => n * (1 - x), 1);
  return <>
    <span className="big">{Math.round(any * 100)}%</span>
    <div className="fac-stats plain"><div><span>Expected per Turn</span><b>{p.reduce((a, b) => a + b, 0).toFixed(2)}</b></div></div>
    <div className="fac-stats plain">{full.map((c, i) => <div key={c.card.id}><span>{c.card.n}</span><b>{Math.round(p[i] * 100)}%</b></div>)}</div>
  </>;
}

/** Grandmasters: the Insight Tree, Goddess levels, and the Divine Wisdom absorbed this turn. */
function Insight({ g, set }: { g: Grand; set: (g: Grand) => void }) {
  const tree = crystals(g);
  const plus = treeBonus(g);
  const odds = wisdomOdds(g);
  const now = insightNow(g);
  const frag = (i: number, s: number, c: number) => set({ ...g, frags: g.frags.map((f, j) => (j === i ? (s < 0 ? null : { s, c }) : f)) });
  const node = (i: number, name: string): ReactNode => {
    const n = tree[i];
    if (!n) return <div key={i} className="crystal none"><small>{name}</small></div>;
    return (
      <div key={i} className="crystal" style={{ '--g': `var(${GODDESS[n.c].v})` } as React.CSSProperties}>
        <small>{name} <b>+{n.plus}</b></small>
        <select aria-label={`${name} type`} value={g.kind[i] ?? -1} onChange={(e) => set({ ...g, kind: g.kind.map((k, j) => (j === i ? (+e.target.value < 0 ? null : +e.target.value) : k)) })}>
          <option value={-1}>{TYPES[n.s][1]}</option>{TYPES.filter(([t]) => t !== n.s).map(([t, l]) => <option key={t} value={t}>{l}</option>)}
        </select>
      </div>
    );
  };
  return (
    <Panel title="Insight Tree" note="Crystals take the left Fragment's type 80% of the time. Change the type if yours went the other way."
      tools={<><button type="button" className="btn ghost" onClick={() => set({ ...NO_GRAND, insight: g.insight })}>Clear Tree</button></>}>
      <div className="insight">
        <div className="tree8">{g.frags.map((f, i) => (
          <div key={i} className={cx('frag', !f && 'none')} style={f ? ({ '--g': `var(${GODDESS[f.c].v})` } as React.CSSProperties) : undefined}>
            <span className="frag-c">{GODDESS.map((x, c) => <button key={c} type="button" className={cx(f?.c === c && 'on')} style={{ '--g': `var(${x.v})` } as React.CSSProperties} aria-label={`Fragment ${i + 1} ${x.c}`} aria-pressed={f?.c === c} onClick={() => (f?.c === c ? frag(i, -1, c) : frag(i, f?.s ?? 0, c))} />)}</span>
            <select aria-label={`Fragment ${i + 1} type`} value={f?.s ?? -1} onChange={(e) => frag(i, +e.target.value, f?.c ?? 0)}><option value={-1}>Empty</option>{TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select>
          </div>
        ))}</div>
        <div className="tree4">{[0, 1, 2, 3].map((i) => node(i, 'Crystal'))}</div>
        <div className="tree2">{[4, 5].map((i) => node(i, 'Merged'))}</div>
        <div className="tree1">{node(6, 'Wisdom')}</div>
        <div className="insight-sum">
          <span>Bonus <b>{plus.some(Boolean) ? plus.map((v, i) => v > 0 && <em key={i} style={{ color: `var(${STAT_VARS[i]})` }}>{TYPES[i][1]} +{v} </em>) : 'none'}</b></span>
          <span>Training Effectiveness <b>+{insightTraining(g)}%</b></span>
          {odds && <span>Next Wisdom {odds.map((p, c) => p > 0 && <b key={c} style={{ color: `var(${GODDESS[c].v})` }}>{GODDESS[c].c} {Math.round(p * 100)}% </b>)}</span>}
        </div>
        <div className="goddesses">
          {GODDESS.map((x, c) => <Range key={c} label={<span style={{ color: `var(${x.v})` }}>{x.n}</span>} value={g.insight[c]} min={0} max={5} show={`Lv ${g.insight[c]}${now[c] > g.insight[c] ? ` → ${now[c]}` : ''}`} onChange={(v) => set({ ...g, insight: g.insight.map((l, j) => (j === c ? v : l)) })} />)}
          <div className="wis"><small>Wisdom Absorbed This Turn</small><Seg label="Wisdom absorbed this turn" value={g.wisdom} onChange={(v) => set({ ...g, wisdom: v })} options={[[-1, 'None'], ...GODDESS.map((x, c): [number, ReactNode, string] => [c, <span key={c} style={{ color: g.wisdom === c ? undefined : `var(${x.v})` }}>{x.c}</span>, ['+50 energy, Great mood, facilities beyond Lv5', 'Every stat card on the training gives its hint, stat item, 20 SP, and 5 friendship', 'Every stat and Group card does friendship training'][c]])]} />
            {g.wisdom === 1 && <Switch on={g.hintsLeft} onChange={(v) => set({ ...g, hintsLeft: v })}>Cards Still Have Hints</Switch>}</div>
        </div>
      </div>
    </Panel>
  );
}

/** Every skill the deck can bring, with which cards bring it. */
function DeckSkills({ cards }: { cards: DeckCard[] }) {
  if (!cards.length) return null;
  const collect = (get: (id: number, hs: number[]) => number[]) => {
    const m = new Map<number, number>();
    for (const c of cards) for (const s of get(c.card.id, c.card.hs)) m.set(s, (m.get(s) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const groups: [string, [number, number][]][] = [['Gold Skills', collect((id) => goldSkills(id))], ['Event Skills', collect((id) => eventSkills(id))], ['Training Hints', collect((_, hs) => hs)]];
  return (
    <Panel title="Deck Skills">
      {groups.some(([, l]) => l.length) ? groups.map(([n, l]) => l.length > 0 && <div key={n} className="source"><h3>{n} ({l.length})</h3><div className="chips">{l.map(([id, k]) => <SkillChip key={id} id={id} note={k > 1 ? `×${k}` : null} />)}</div></div>) : <Empty>These cards give no skills.</Empty>}
    </Panel>
  );
}
