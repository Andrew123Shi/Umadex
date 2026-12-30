import { type ReactNode, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { APTS, db, eventSkills, goldSkills, KINDS, type Skill, SKILL_KIND, released, STAT_VARS, STATS, type Support, type Trainee } from '../data.ts';
import { baseEffects, describeUnique, effectsAt, fmtFx, fxName, lbLevel } from '../lib/effects.ts';
import { costText, costTip, soloRainbow } from '../lib/metrics.ts';
import { update, useStore, viewLb } from '../lib/store.ts';
import { Apt, GoldSkills, Img, KindIcon, Lb, LbPick, Modal, Named, Pin, RarityIcon, SkillChip, skillClass, StatIcon, SupportMini, TraineeMini, Upcoming, cx } from './bits.tsx';
import { EvoIf, Triggers } from './Cond.tsx';
import { backPeek, closePeek, usePeek } from './peekStore.ts';

/** Summary dialog for any skill, support card or trainee named on another page. */
export function Peek() {
  const stack = usePeek();
  const loc = useLocation();
  useEffect(closePeek, [loc.pathname]);
  const top = stack.at(-1);
  if (!top) return null;
  const s = top.kind === 'support' && db.support.get(top.id);
  const t = top.kind === 'trainee' && db.trainee.get(top.id);
  const k = top.kind === 'skill' && db.skill.get(top.id);
  const to = `/${{ support: 'supports', trainee: 'trainees', skill: 'skills' }[top.kind]}/${top.id}`;
  return (
    <Modal label="Summary" className="peek" onClose={closePeek}>{(close) => <>
      <div className="peek-body" key={`${top.kind}${top.id}`}>
        {s && <SupportPeek s={s} />}{t && <TraineePeek t={t} />}{k && <SkillPeek s={k} />}
      </div>
      <footer>
        {stack.length > 1 && <button type="button" className="btn ghost" onClick={backPeek}>Back</button>}
        <Pin kind={top.kind} id={top.id} />
        <button type="button" className="btn" style={{ marginLeft: 'auto' }} onClick={close}>Close</button>
        <Link className="btn on" to={to}>Full Page</Link>
      </footer>
    </>}</Modal>
  );
}
const Sec = ({ n, children }: { n: string; children: ReactNode }) => <section><h3>{n}</h3>{children}</section>;
const Chips = ({ n, ids }: { n: string; ids: number[] }) => (ids.length ? <Sec n={n}><div className="chips">{ids.map((i) => <SkillChip key={i} id={i} />)}</div></Sec> : null);

function SupportPeek({ s }: { s: Support }) {
  const lb = useStore((x) => x.lb);
  const own = useStore((x) => (x.ownedOnly ? x.owned[s.id] : undefined));
  const lv = lbLevel(s.r, viewLb(s.id));
  const base = baseEffects(s, lv);
  const all = effectsAt(s, lv);
  return <>
    <header className="peek-head"><span className="card-img"><Img src={`support/card/${s.id}`} /></span>
      <div><h2><Named x={s} /></h2><div className="hero-meta"><RarityIcon r={s.r} /><KindIcon k={s.k} /><span>{released(s.at)}</span><Upcoming at={s.at} /></div>
        <div className="hero-meta">{own === undefined ? <LbPick value={lb} onChange={(v) => update({ lb: v })} /> : <Lb n={own} size={17} />}<span>Lv {lv}</span></div></div></header>
    {s.uq && <div className={cx('unique-box', lv < s.uq.lv && 'locked')}><b>Unique Effect{lv < s.uq.lv && ` (Lv ${s.uq.lv})`}</b>{(s.uq.fx.length ? s.uq.fx.map((f) => describeUnique(f, db.meta.effectNames) || s.uq!.d) : [s.uq.d]).map((d, i) => <p key={i}>{d}</p>)}</div>}
    <div className="peek-fx">{[...all].map(([t, v]) => { const u = Math.round((v - (base.get(t) ?? 0)) * 10) / 10; return <div key={t} className={cx(u > 0 && 'has-uq')}><span>{fxName(t, db.meta.effectNames)}</span><b>{fmtFx(t, Math.round(v * 10) / 10)}</b></div>; })}
      {s.k !== 5 && <div className="sum"><span>Solo Friendship Gain</span><b>{soloRainbow(s, viewLb(s.id))}</b></div>}</div>
    {goldSkills(s.id).length > 0 && <Sec n="Gold Skill"><GoldSkills id={s.id} /></Sec>}
    <Chips n="Event Skills" ids={eventSkills(s.id)} />
    <Chips n="Training Hints" ids={s.hs} />
  </>;
}

function TraineePeek({ t }: { t: Trainee }) {
  const top = t.stars.at(-1)!;
  return <>
    <header className="peek-head"><span className="stand-img"><Img src={`stand/s/${t.id}`} /></span>
      <div><h2><Named x={t} /></h2><div className="hero-meta"><span className="stars">{'★'.repeat(t.r)}</span><span>{released(t.at)}</span><Upcoming at={t.at} /></div></div></header>
    <div className="peek-stats">{STATS.map((n, i) => <div key={n} style={{ '--c': `var(${STAT_VARS[i]})` } as React.CSSProperties}><StatIcon i={i} /><b>{top.s[i]}</b><small>{t.grow[i] ? `+${t.grow[i]}%` : '–'}</small></div>)}</div>
    <div className="peek-apts">{APTS.map((a, i) => <span key={a}><Apt v={t.apt[i]} />{a}</span>)}</div>
    {top.u && <Chips n="Unique" ids={[top.u]} />}
    <Chips n="Innate" ids={t.innate} />
    {t.awaken.length > 0 && <Sec n="Potential"><div className="chips">{t.awaken.map(([r, i]) => <SkillChip key={i} id={i} note={`Lvl ${r}`} />)}</div></Sec>}
    <Chips n="Evolved" ids={t.evo.map((e) => e.s)} />
  </>;
}

const CAP = 12;
function SkillPeek({ s }: { s: Skill }) {
  const src = db.sources.get(s.id);
  const order = (l: Support[]) => [...l].sort((a, b) => b.r - a.r || b.at - a.at);
  const umas = src ? [...src.unique.map((x) => [x, 'Unique'] as const), ...src.innate.map((x) => [x, 'Innate'] as const), ...src.awaken.map(([x, r]) => [x, `Lvl ${r}`] as const)] : [];
  const evo = src?.evo ?? [];
  const more = (n: number) => n > CAP && <small>{n - CAP} more on the full page</small>;
  return <>
    <header className="peek-head skill"><Img src={`skill/${s.ic}`} size={52} /><div><h2 className={cx('rn', skillClass(s))}>{s.n}</h2><small data-tip={costTip(s) || undefined}>{s.from ? 'Inherited' : SKILL_KIND[s.r]}{s.sp ? ` · ${costText(s)} SP` : ''}</small></div></header>
    <p>{s.d}</p>
    <Triggers s={s} />
    {src && ([['From Events', src.event], ['From Hints', src.hint]] as const).map(([n, l]) => l.length > 0 && <Sec key={n} n={n}><div className="minis">{order(l).slice(0, CAP).map((x) => <SupportMini key={x.id} s={x} />)}</div>{more(l.length)}</Sec>)}
    {evo.length > 0 && <Sec n={evo.length > 1 ? 'Trainees' : 'Trainee'}>{evo.map(([x]) => { const e = x.evo.find((y) => y.s === s.id); return <div key={x.id} className="evo-src"><TraineeMini t={x} />{e && <EvoIf rules={e.if} />}</div>; })}</Sec>}
    {umas.length > 0 && <Sec n={umas.length > 1 ? 'Trainees' : 'Trainee'}><div className="minis">{umas.slice(0, CAP).map(([x, n]) => <TraineeMini key={x.id + n} t={x} note={n} />)}</div>{more(umas.length)}</Sec>}
  </>;
}
export { KINDS };
