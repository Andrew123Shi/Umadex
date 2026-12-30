import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db, eventSkills, fullName, goldSkills, KINDS, lbName, RARITY, released, STAT_VARS, STATS, type Support } from '../data.ts';
import { baseEffects, describeUnique, effectsAt, fmtFx, fxName, LB_CAPS, lbLevel, rowAt, uniqueIsModelled, uniqueIsSituational, unlockLevel } from '../lib/effects.ts';
import { metricsSupport, soloRainbow } from '../lib/metrics.ts';
import { search } from '../lib/search.ts';
import { setOwned, update, useStore } from '../lib/store.ts';
import { cardValue, type DeckCard, DEFAULT_MODEL, NO_BONUS, placementOf, simulate, type TrainingSetup } from '../lib/training.ts';
import { cx, Back, Empty, GoldSkills, Img, KindIcon, Lb, LbPick, MoodPick, More, Named, Page, Panel, Pin, Range, RarityIcon, Search, Select, SkillChip, StatIcon, SupportMini, Switch, supportText, Toggles, TraineeMini, Upcoming } from '../ui/bits.tsx';
import { LevelCurve, Strip, useDebounced } from '../ui/charts.tsx';
import { OwnedToggle } from './Compare.tsx';
import { EventList, useEvents } from './Events.tsx';

export const kindColor = (k: number) => (k < 5 ? `var(${STAT_VARS[k]})` : k === 5 ? 'var(--pal)' : 'var(--grp)');

export function Supports() {
  const { owned, ownedOnly, lb } = useStore((s) => s);
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [kinds, setKinds] = useState<number[]>([]);
  const [rar, setRar] = useState<number[]>([3]);
  const [sort, setSort] = useState('new');
  const m = metricsSupport().find((x) => x.key === sort);
  const list = useMemo(() => {
    const teaches = (s: Support) => [...s.hs, ...goldSkills(s.id), ...eventSkills(s.id)].map((h) => db.skill.get(h)?.n ?? '').join(' ');
    const out = db.supports.filter((s) => (!kinds.length || kinds.includes(s.k)) && (!rar.length || rar.includes(s.r)) && (!ownedOnly || s.id in owned));
    const v = m && new Map(out.map((s) => [s.id, m.get(s)]));
    out.sort((a, b) => (v ? (v.get(b.id)! - v.get(a.id)!) * m!.better : sort === 'name' ? a.n.localeCompare(b.n) : b.at - a.at || b.id - a.id));
    return search(out, dq, (s) => s.n, (s) => `${supportText(s)} ${teaches(s)}`);
  }, [dq, kinds, rar, sort, m, owned, ownedOnly, lb]);
  return (
    <Page title="Support Cards" tools={<Link to="/compare/support" className="btn">Compare Cards</Link>}>
      <div className="filters">
        <Search value={q} onChange={setQ} placeholder="Name, title, or skill" />
        <Toggles label="Card type" value={kinds} onChange={setKinds} options={KINDS.map((n, i) => [i, <KindIcon key={i} k={i} />, n])} />
        <Toggles label="Rarity" value={rar} onChange={setRar} options={[3, 2, 1].map((r) => [r, RARITY[r]])} />
        <OwnedToggle />
        <Select label="Sort" value={sort} onChange={setSort} options={[['new', 'Newest'], ['name', 'Name'], ...metricsSupport().filter((x) => x.only !== 'table').map((x): [string, string] => [x.key, x.label])]} />
        {m && <LbPick value={lb} onChange={(v) => update({ lb: v })} />}
        <span className="count">{list.length} cards</span>
      </div>
      <div className="grid-cards">
        <More items={list}>{(s) => (
          <div key={s.id} className="card">
            <Link to={`/supports/${s.id}`} data-tip={fullName(s)} className="card-art">
              <Img src={`support/card/${s.id}`} alt={fullName(s)} /><span className="tl"><RarityIcon r={s.r} size={30} /></span><span className="tr"><KindIcon k={s.k} size={24} /></span>{s.id in owned && <span className="bl"><Lb n={owned[s.id]} size={14} /></span>}
            </Link>
            <div className="card-name"><Named x={s} /><Pin kind="support" id={s.id} /></div>
            {m ? <div className="card-key"><span>{m.label}</span><b>{m.fmt(m.get(s))}</b></div> : <Upcoming at={s.at} />}
          </div>
        )}</More>
      </div>
      {!list.length && <Empty>No card fits these filters.</Empty>}
    </Page>
  );
}

export function SupportDetail() {
  const s = db.support.get(+useParams().id!);
  const own = useStore((x) => (s ? x.owned[s.id] : undefined));
  const [level, setLevel] = useState(50);
  const [uq, setUq] = useState(true);
  useEffect(() => { if (s) setLevel(lbLevel(s.r, own ?? 4)); }, [s?.id]);
  const events = useEvents();
  const mine = useMemo(() => (s ? events?.filter((e) => (e.o === 's' && e.k === s.id) || (e.o === 'sc' && e.k === s.ch)) : null), [events, s]);
  if (!s) return <Page title="Card Not Found"><Empty><Link className="link" to="/supports">Back to Support Cards</Link></Empty></Page>;
  const caps = LB_CAPS[s.r];
  const max = caps[4];
  const lv = Math.min(level, max);
  const locked = !!s.uq && lv < s.uq.lv;
  const now = effectsAt(s, lv, { on: uq });
  const table = baseEffects(s, lv);
  const color = kindColor(s.k);
  const others = db.supports.filter((x) => x.ch === s.ch && x.id !== s.id);
  const gold = goldSkills(s.id);
  const ev = eventSkills(s.id);
  const sp = (h: number) => (db.skill.get(h)?.sp ? `${db.skill.get(h)!.sp} SP` : null);
  // Effects only the unique brings still need a line of their own.
  const rows = [...s.fx.map((r) => r[0]), ...[...now.keys()].filter((t) => !s.fx.some((r) => r[0] === t))];
  return (
    <div className="page" style={{ '--a': color } as React.CSSProperties}>
      <Back to="/supports">Support Cards</Back>
      <header className="hero">
        <div className="hero-art"><Img src={`support/full/${s.id}`} alt={fullName(s)} /></div>
        <div className="hero-text">
          <h1><Named x={s} /></h1>
          <div className="hero-meta"><RarityIcon r={s.r} size={30} /><span data-tip={KINDS[s.k]}><KindIcon k={s.k} size={26} /></span><span>{released(s.at)}</span><Upcoming at={s.at} /></div>
          <div className="tools"><button type="button" className={cx('btn', own !== undefined && 'on')} aria-pressed={own !== undefined} onClick={() => setOwned(s.id, own === undefined ? 0 : null)}>{own === undefined ? 'Not Owned' : 'Owned'}</button><LbPick value={own ?? null} onChange={(v) => setOwned(s.id, v)} label="Your limit break" size={20} /><Pin kind="support" id={s.id} /></div>
          {others.length > 0 && <div><h3>Other {s.n} Cards</h3><div className="minis">{others.map((x) => <SupportMini key={x.id} s={x} />)}</div></div>}
        </div>
        <div className="hero-side">
          {gold.length > 0 && <div><h3>Gold Skill</h3><GoldSkills id={s.id} /></div>}
          {ev.length > 0 && <div><h3>Event Skills</h3><div className="chips">{ev.map((h) => <SkillChip key={h} id={h} note={sp(h)} />)}</div></div>}
          {s.hs.length > 0 && <div><h3>Training Hints</h3><div className="chips">{s.hs.map((h) => <SkillChip key={h} id={h} note={sp(h)} />)}</div></div>}
          {s.hst.length > 0 && <div><h3>Stat Hint Gain</h3><p>{s.hst.map(([k, v]) => `${k === 30 ? 'SP' : STATS[k - 1]} +${v}`).join(', ')}</p></div>}
          {s.grp.length > 0 && <div><h3>Members</h3><div className="chips">{s.grp.map((c) => { const t = db.trainees.find((x) => x.ch === c); return t ? <TraineeMini key={c} t={t} /> : <span key={c} className="tag">{db.meta.charas[c]}</span>; })}</div></div>}
        </div>
      </header>

      <div className="split">
        <div className="stackv">
        <Panel title="Effects" note={uniqueIsSituational(s) ? 'With full friendship, 70 energy, and a typical deck.' : undefined} tools={<div className="level">
          <input type="range" min={1} max={max} value={lv} aria-label="Card level" onChange={(e) => setLevel(+e.target.value)} />
          <output>Lv {lv}</output>
          <LbPick label="Level cap" value={Math.max(0, caps.findLastIndex((c) => c <= lv))} onChange={(i) => setLevel(caps[i])} />
        </div>}>
          {s.uq && (
            <div className={cx('unique-box', (locked || !uq) && 'locked')}>
              <div><b>Unique Effect{locked ? ` (Lv ${s.uq.lv})` : ''}</b>
              {(s.uq.fx.length ? s.uq.fx.map((f) => describeUnique(f, db.meta.effectNames) || s.uq!.d) : [s.uq.d]).map((d, i) => <p key={i}>{d}</p>)}
              {!uniqueIsModelled(s) && <p className="note">The calculators do not model this effect.</p>}</div>
              <Switch on={uq} onChange={setUq}>{uq ? 'On' : 'Off'}</Switch>
            </div>
          )}
          <div className="effects">
            {rows.map((t) => {
              const row = s.fx.find((r) => r[0] === t);
              const v = table.get(t) ?? 0;
              const total = Math.round((now.get(t) ?? 0) * 10) / 10;
              const help = [db.meta.effectHelp[t], total !== v && (v ? `${fmtFx(t, v)} without the unique effect` : 'Only from the unique effect')].filter(Boolean).join('\n');
              return (
                <div key={t} className={cx('effect', !total && 'locked', total !== v && 'has-uq')} data-tip={help || undefined}>
                  <span>{fxName(t, db.meta.effectNames)}</span>
                  {row ? <LevelCurve at={(l) => rowAt(row, l)} max={max} caps={caps} level={lv} color={color} /> : <i />}
                  <b>{total ? fmtFx(t, total) : row ? <small>Lv {unlockLevel(row)}+</small> : fmtFx(t, 0)}</b>
                </div>
              );
            })}
          </div>
        </Panel>
        <LimitBreaks s={s} />
        </div>
        <div className="stackv">
        <Expected s={s} level={lv} unique={uq} />
        <EventList key={s.id} events={mine} rarity={s.r} inline />
        </div>
      </div>
      <Standing s={s} />
    </div>
  );
}

/** What this one card does to a training, with the rest of the deck left out. */
function Expected({ s, level, unique }: { s: Support; level: number; unique: boolean }) {
  const live = db.scenarios.list.filter((x) => x.live);
  const [sid, setSid] = useState(live.at(-1)!.id);
  const [bond, setBond] = useState(100);
  const [fac, setFac] = useState(3);
  const [mood, setMood] = useState(2);
  const [energy, setEnergy] = useState(70);
  const [partners, setPartners] = useState(0);
  const [passion, setPassion] = useState(true);
  const d: DeckCard = { card: s, lb: 4, level, bond, unique, passion };
  const setup: TrainingSetup = {
    scenario: db.scenarios.list.find((x) => x.id === sid)!, fail: db.scenarios.fail, levels: Array(5).fill(fac), growth: [0, 0, 0, 0, 0], mood, energy,
    extras: partners, fans: 100000, speedSkills: 3, bonus: NO_BONUS,
  };
  const p = placementOf(d);
  const rows = [0, 1, 2, 3, 4].map((t) => ({ t, p: p[t], w: simulate(t, [d], [d], setup), o: simulate(t, [], [], setup) }));
  return (
    <Panel title="Expected Training" tools={<Select label="Scenario" value={sid} onChange={setSid} options={live.map((x) => [x.id, x.n])} />}>
      <div className="exp-set">
        <Range label="Friendship" value={bond} min={0} max={100} step={5} onChange={setBond} />
        <Range label="Facility Level" value={fac} min={1} max={5} onChange={setFac} />
        <Range label="Energy" value={energy} min={0} max={100} step={5} onChange={setEnergy} />
        <Range label="Other Partners" value={partners} min={0} max={4} onChange={setPartners} />
        <MoodPick value={mood} onChange={setMood} />
        {s.k === 6 && <Switch on={passion} onChange={setPassion}>Pure Passion</Switch>}
      </div>
      <div className="table-wrap">
        <table className="exp">
          <thead><tr><th>Training</th><th>Appears</th>{STATS.map((n, i) => <th key={n} data-tip={n}><StatIcon i={i} size={17} /></th>)}<th>Total</th><th data-tip="Part of the total this card adds">From Card</th><th>SP</th></tr></thead>
          <tbody>{rows.map(({ t, p: at, w, o }) => (
            <tr key={t} className={cx(w.rainbow > 0 && 'rainbow')} style={{ '--c': `var(${STAT_VARS[t]})` } as React.CSSProperties}>
              <th scope="row"><StatIcon i={t} size={18} />{STATS[t]}</th>
              <td>{Math.round(at * 1000) / 10}%</td>
              {w.stats.map((v, i) => <td key={i} style={{ color: v > 0 ? `var(${STAT_VARS[i]})` : undefined }}>{v > 0 ? v : ''}</td>)}
              <td><b>{w.total}</b></td><td className={w.total > o.total ? 'up' : 'same'}>+{w.total - o.total}</td><td style={{ color: 'var(--sp)' }}>{w.sp}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Every effect that changes with copies, one row each. Colour is the gain over the limit break you own, or over LB0. */
export function LimitBreaks({ s, model: given }: { s: Support; model?: typeof DEFAULT_MODEL }) {
  const model = given ?? DEFAULT_MODEL;
  const own = useStore((x) => x.owned[s.id]);
  const sc = db.scenarios.list.filter((x) => x.live).at(-1)!;
  const steps = LB_CAPS[s.r].map((level, lb) => ({ level, lb, fx: effectsAt(s, level), v: Math.round(cardValue(s, lb, model, sc, db.scenarios.fail).total), solo: soloRainbow(s, lb) }));
  const types = [...new Set(steps.flatMap((x) => [...x.fx.keys()]))];
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const rows: { n: string; v: number[]; f: (v: number) => string; top?: boolean }[] = [
    { n: 'Career Value', v: steps.map((x) => x.v), f: String, top: true },
    ...(s.k !== 5 ? [{ n: 'Solo Friendship Gain', v: steps.map((x) => x.solo), f: String }] : []),
    ...types.map((t) => ({ n: fxName(t, db.meta.effectNames), v: steps.map((x) => r1(x.fx.get(t) ?? 0)), f: (v: number) => (v ? fmtFx(t, v) : '–') })),
  ].filter((r, i) => !i || r.v.some((v) => v !== r.v[0]));
  const from = own ?? 0;
  const opens = s.uq ? steps.findIndex((x) => x.level >= s.uq!.lv) : -1;
  return (
    <Panel title="Limit Breaks" note="Career Value estimates the stat points this card adds over a career, using the assumptions on the Limit Breaks page." tools={!given && <Link className="btn ghost" to={`/breaks?card=${s.id}`}>Assumptions</Link>}>
      <div className="table-wrap">
        <table className="lbt">
          <thead><tr><th />{steps.map((x) => <th key={x.lb} className={cx(own === x.lb && 'own')}><Lb n={x.lb} size={13} /><small>Lv {x.level}{own === x.lb && ' · Yours'}</small></th>)}</tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.n} className={cx(r.top && 'top')}><th scope="row">{r.n}</th>{r.v.map((v, i) => {
              const d = i > from ? r1(v - r.v[from]) : 0;
              const all = r.v[4] - r.v[from];
              const over = own === undefined ? 'LB0' : `your ${lbName(own)}`;
              return <td key={i} className={cx(d > 0 && 'rise', i < from && 'past', own === i && 'own')} style={{ '--k': d > 0 && all > 0 ? d / all : 0 } as React.CSSProperties} data-tip={d > 0 ? `+${d} ${r.n} over ${over}` : undefined}>{r.f(v)}{r.top && d > 0 && <small>+{d}</small>}</td>;
            })}</tr>)}
            {opens > 0 && <tr><th scope="row">Unique Effect</th>{steps.map((x) => <td key={x.lb} className={cx('uq-cell', x.lb >= opens && 'has', x.lb < from && 'past', own === x.lb && 'own')}>{x.lb >= opens ? 'Active' : '–'}</td>)}</tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const PEERS: [number, string][] = [[3, 'SSR'], [2, 'SR'], [1, 'R']];
function Standing({ s }: { s: Support }) {
  const lb = useStore((x) => x.lb);
  useStore((x) => x.ownedOnly);
  const [rar, setRar] = useState<number[]>([s.r]);
  useEffect(() => setRar([s.r]), [s.id]);
  const peers = db.supports.filter((x) => x.id === s.id || (x.k === s.k && (!rar.length || rar.includes(x.r))));
  const rows = metricsSupport().filter((m) => m.core && m.only !== 'table').map((m) => {
    const values = peers.map((x) => ({ id: x.id, v: m.get(x) }));
    const nums = values.map((x) => x.v).sort((a, b) => a - b);
    const v = m.get(s);
    return { m, values, median: nums[nums.length >> 1], v, rank: 1 + nums.filter((n) => n > v).length, flat: nums[0] === nums[nums.length - 1] };
  }).filter((r) => !r.flat);
  return (
    <Panel title={`${KINDS[s.k]} Card Ranking`}
      tools={<><span className="count">({peers.length} {peers.length === 1 ? 'card' : 'cards'} shown)</span><Toggles label="Rarities to compare with" value={rar} onChange={setRar} options={PEERS} /><LbPick value={lb} onChange={(v) => update({ lb: v })} /></>}>
      <div className="strips">{rows.map((r) => <div key={r.m.key} className="strip-row"><div className="strip-name"><b>{r.m.label}</b><small>{r.m.fmt(r.v)} <span className="rank">#{r.rank}</span></small></div><Strip values={r.values} median={r.median} fmt={r.m.fmt} better={1} pins={[{ id: s.id, v: r.v, i: 0, label: fullName(s), img: `support/${s.id}` }]} /></div>)}</div>
      {!rows.length && <Empty>No other card to compare with.</Empty>}
    </Panel>
  );
}
