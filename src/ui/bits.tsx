import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, fullName, goldOdds, goldSkills, img, isUpcoming, KINDS, lbName, LETTERS, RARITY, type Skill, STATS, type Support, type Trainee } from '../data.ts';
import { type Kind, togglePin, useStore } from '../lib/store.ts';
import { openPeek } from './peekStore.ts';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

export const Img = ({ src, alt = '', size, className }: { src: string; alt?: string; size?: number; className?: string }) => (
  <img src={img(src)} alt={alt} width={size} height={size} loading="lazy" decoding="async" className={className}
    onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
);
export const KindIcon = ({ k, size = 22 }: { k: number; size?: number }) => <Img src={`ui/type_${k}`} alt={KINDS[k]} size={size} />;
export const StatIcon = ({ i, size = 20 }: { i: number; size?: number }) => <Img src={`ui/stat_${i}`} alt={STATS[i] ?? 'Skill Points'} size={size} />;
export const Apt = ({ v }: { v: number }) => <Img src={`ui/apt_${v}`} alt={LETTERS[v]} className="apt" />;
export const RarityIcon = ({ r, size = 28 }: { r: number; size?: number }) => <Img src={`ui/rarity_${r}`} alt={RARITY[r]} size={size} />;

/** Starting-gate number in the eight JRA bracket colours: the identity of a pinned item everywhere. */
export const Gate = ({ i, small }: { i: number; small?: boolean }) => <span className={cx('gate', `g${i % 8}`, small && 'small')}>{i + 1}</span>;

/** (i) for the few things the app decides for itself. Shown by <Tips>. */
export const Info = ({ children }: { children: string | (string | number)[] }) => { const t = [children].flat().join(''); return <button type="button" className="info" aria-label={t} data-tip={t}>i</button>; };

/** Square portrait. Trainee art is taller than its frame, so the frame is matched and the ears stick out. */
export const Face = ({ src, size = 38, alt = '' }: { src: string; size?: number; alt?: string }) => (
  <span className={cx('face', /^(trainee|chara)\//.test(src) && 'uma')} style={{ '--s': `${size}px` } as React.CSSProperties}><Img src={src} alt={alt} /></span>
);
/** Card or outfit title over the character's name, as the game writes it. */
export const Named = ({ x }: { x: { n: string; ep: string } }) => <><small className="ep">[{x.ep}]</small><b>{x.n}</b></>;

/** Limit break as the game's four diamonds. */
export const Lb = ({ n, size = 12 }: { n: number; size?: number }) => (
  <span className="lb4" role="img" aria-label={lbName(n)} style={{ '--s': `${size}px` } as React.CSSProperties}>{[1, 2, 3, 4].map((i) => <img key={i} src={img(`ui/lb_${n >= i ? 1 : 0}`)} alt="" />)}</span>
);
/** The same diamonds as a control. Clicking the last filled one takes it away, which is how you reach LB0. */
export const LbPick = ({ value, onChange, label = 'Limit break', size = 17 }: { value: number | null; onChange: (v: number) => void; label?: string; size?: number }) => (
  <span className={cx('lb4 pick', value === null && 'none')} role="group" aria-label={`${label}: ${value === null ? 'not owned' : lbName(value)}`} style={{ '--s': `${size}px` } as React.CSSProperties}>
    {[1, 2, 3, 4].map((i) => { const to = value === i ? i - 1 : i; return <button key={i} type="button" aria-label={lbName(to)} data-tip={lbName(to)} onClick={() => onChange(to)}><img src={img(`ui/lb_${(value ?? 0) >= i ? 1 : 0}`)} alt="" /></button>; })}
  </span>
);

export function Pin({ kind, id }: { kind: Kind; id: number }) {
  const at = useStore((s) => s.board[kind].indexOf(id));
  return (
    <button type="button" className={cx('pin', at >= 0 && 'on')} aria-pressed={at >= 0}
      data-tip={at >= 0 ? 'Remove From Comparison' : 'Add to Comparison'}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); togglePin(kind, id); }}>
      {at >= 0 ? <Gate i={at} /> : <span className="plus" aria-label="Add to comparison">+</span>}
    </button>
  );
}

const PATH: Record<Kind, string> = { support: 'supports', trainee: 'trainees', skill: 'skills' };
/** A link to an entry that opens its summary first. Ctrl-click or middle-click still opens the page itself. */
export const PeekLink = ({ kind, id, className, tip, children }: { kind: Kind; id: number; className?: string; tip?: string; children: ReactNode }) => (
  <a href={`#/${PATH[kind]}/${id}`} className={className} data-tip={tip} data-skill={kind === 'skill' ? id : undefined} aria-haspopup="dialog"
    onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openPeek(kind, id); }}>{children}</a>
);

export const skillClass = (s: Skill) => (s.from ? 'inherited' : ['', 'white', 'gold', 'unique', 'unique', 'unique', 'evo'][s.r]);
/** One solid colour per rarity, for charts. Names and chips of real uniques are rainbow. */
export const SKILL_COLOR: Record<string, string> = { white: 'var(--r-white)', gold: 'var(--r-gold)', unique: 'var(--r-unique)', inherited: 'var(--r-inherited)', evo: 'var(--r-evo)' };
export const SkillChip = ({ id, note, quiet }: { id: number; note?: ReactNode; quiet?: boolean }) => {
  const s = db.skill.get(id);
  if (!s) return null;
  return (
    <PeekLink kind="skill" id={id} className={cx('chip', skillClass(s), quiet && 'quiet')}>
      <Img src={`skill/${s.ic}`} size={22} />
      <span className="chip-name">{s.n}</span>
      {note != null && <span className="chip-note">{note}</span>}
    </PeekLink>
  );
};
/** Just the icon, for tables where many skills share a cell. */
export const SkillDot = ({ id }: { id: number }) => {
  const s = db.skill.get(id);
  return s ? <PeekLink kind="skill" id={id} className={cx('skill-dot', skillClass(s))}><Img src={`skill/${s.ic}`} alt={s.n} size={22} /></PeekLink> : null;
};
/** A row of skill icons that never grows past `max`, so columns stay put. */
export const SkillDots = ({ ids, max }: { ids: number[]; max: number }) => (
  <span className="dots">{ids.slice(0, max).map((x) => <SkillDot key={x} id={x} />)}{ids.length > max && <span className="dots-more" data-tip={ids.slice(max).map((x) => db.skill.get(x)?.n).join('\n')}>+{ids.length - max}</span>}</span>
);
/** The gold skill a card's events lead to, with what the game may roll instead. */
export const GoldSkills = ({ id }: { id: number }) => <>{goldSkills(id).map((g) => {
  const o = goldOdds(id, g);
  return <div key={g} className="chips"><SkillChip id={g} note={o ? `Hint ${o.lv.map((l) => `+${l}`).join(' or ')}` : null} />{o?.or.map(([i, l]) => <span key={i} className="or-chip"><small>or</small><SkillChip id={i} note={`Hint +${l}`} /></span>)}</div>;
})}</>;

export const SupportMini = ({ s, note }: { s: Support; note?: ReactNode }) => {
  const lb = useStore((x) => x.owned[s.id]);
  return (
    <PeekLink kind="support" id={s.id} className="mini" tip={fullName(s)}>
      <span className="mini-art"><Face src={`support/${s.id}`} size={40} /><span className="mini-kind"><KindIcon k={s.k} size={16} /></span></span>
      <span className="mini-text"><Named x={s} />{lb !== undefined && <Lb n={lb} size={9} />}</span>{note != null && <span className="mini-note">{note}</span>}
    </PeekLink>
  );
};
export const TraineeMini = ({ t, note }: { t: Trainee; note?: ReactNode }) => (
  <PeekLink kind="trainee" id={t.id} className="mini" tip={fullName(t)}>
    <span className="mini-art"><Face src={`trainee/${t.id}`} size={40} /></span>
    <span className="mini-text"><Named x={t} /></span>{note != null && <span className="mini-note">{note}</span>}
  </PeekLink>
);

export const Upcoming = ({ at }: { at: number }) => (isUpcoming(at) ? <span className="tag soon">Upcoming</span> : null);

export function Seg<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: [T, ReactNode, string?][]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, n, tip]) => (
        <button key={String(v)} type="button" data-tip={tip} aria-pressed={v === value} className={cx(v === value && 'on')} onClick={() => onChange(v)}>{n}</button>
      ))}
    </div>
  );
}
/** Multi-select toggles; an empty set means "no filter". */
export function Toggles<T extends string | number>({ value, options, onChange, label }: {
  value: T[]; options: [T, ReactNode, string?][]; onChange: (v: T[]) => void; label: string;
}) {
  return (
    <div className="toggles" role="group" aria-label={label}>
      {options.map(([v, n, tip]) => {
        const on = value.includes(v);
        return (
          <button key={String(v)} type="button" data-tip={tip} aria-label={tip} aria-pressed={on} className={cx(on && 'on', value.length > 0 && !on && 'off')}
            onClick={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])}>{n}</button>
        );
      })}
    </div>
  );
}
export const Switch = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => onChange(!on)}><i />{children}</button>
);
/** Opens the search from anywhere, such as the bar on the front page. */
export const FindBar = () => <button type="button" className="find-btn" onClick={() => dispatchEvent(new Event('umadex:find'))}><span>Find Anything</span><kbd>Ctrl F</kbd></button>;
/** Mood as the game's five icons, -2 to 2. */
const MOODS = ['Awful', 'Bad', 'Normal', 'Good', 'Great'];
export const MoodPick = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
  <div className="field mood-field"><span>Mood</span><div className="moods" role="group" aria-label="Mood">{MOODS.map((n, i) => <button key={n} type="button" aria-label={n} data-tip={n} aria-pressed={value === i - 2} className={cx(value === i - 2 && 'on')} onClick={() => onChange(i - 2)}><img src={img(`ui/mood_${i}`)} alt="" /></button>)}</div></div>
);
const PATHS = {
  edit: 'M11.2 2.3l2.5 2.5L5.5 13H3v-2.5zM9.6 3.9l2.5 2.5', copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3', trash: 'M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.7 9h6.6l.7-9M6.7 7v4M9.3 7v4', close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
};
export const IconBtn = ({ icon, label, onClick, danger }: { icon: keyof typeof PATHS; label: string; onClick: () => void; danger?: boolean }) => (
  <button type="button" className={cx('icon-btn', danger && 'danger')} aria-label={label} data-tip={label} onClick={onClick}><svg viewBox="0 0 16 16" width={15} height={15} aria-hidden><path d={PATHS[icon]} /></svg></button>
);
export const Search = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) => (
  <input type="search" className="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
);
export const Select = <T extends string | number>({ value, options, onChange, label, bare }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; bare?: boolean }) => (
  <label className="field">{!bare && <span>{label}</span>}
    <select value={String(value)} aria-label={label} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}>
      {options.map(([v, n]) => <option key={String(v)} value={String(v)}>{n}</option>)}
    </select>
  </label>
);
export const Range = ({ label, value, min, max, step = 1, onChange, show }: {
  label: ReactNode; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: ReactNode;
}) => (
  <label className="field range"><span>{label}</span><b>{show ?? value}</b>
    <input type="range" min={min} max={max} step={step} value={value} style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(+e.target.value)} />
  </label>
);
/** `note` goes behind an (i) bubble beside the title. */
export const Panel = ({ title, note, tools, children, className }: { title?: ReactNode; note?: string; tools?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('panel', className)}>
    {(title || tools) && <header>{title && <h2>{title}{note && <Info>{note}</Info>}</h2>}{tools && <div className="tools">{tools}</div>}</header>}
    {children}
  </section>
);
export const Page = ({ title, note, tools, children, accent, back }: { title: ReactNode; note?: string; tools?: ReactNode; children: ReactNode; accent?: string; back?: ReactNode }) => (
  <div className="page" style={accent ? ({ '--a': accent } as React.CSSProperties) : undefined}>
    {back}
    <header className="page-head"><h1>{title}{note && <Info>{note}</Info>}</h1>{tools && <div className="tools">{tools}</div>}</header>
    {children}
  </div>
);
/** Way back to the list a detail page belongs to. */
export const Back = ({ to, children }: { to: string; children: ReactNode }) => <p className="crumb"><Link to={to}>&lt;&lt; {children}</Link></p>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

/** Renders long lists in slices as they scroll into view. */
export function More<T>({ items, step = 60, children }: { items: T[]; step?: number; children: (x: T, i: number) => ReactNode }) {
  const [n, setN] = useState(step);
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => setN(step), [items, step]);
  useEffect(() => {
    const el = ref.current;
    if (!el || n >= items.length) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setN((x) => x + step), { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [n, items, step]);
  return <>{items.slice(0, n).map(children)}{n < items.length && <Sentinel at={ref} />}</>;
}
/** A <div> is not allowed directly inside a table body, so the marker matches its parent. */
function Sentinel({ at }: { at: React.RefObject<HTMLElement | null> }) {
  return <template ref={(el) => { at.current = (el?.previousElementSibling as HTMLElement | null) ?? null; }} />;
}

/** Modal shell: closes on Escape, on the backdrop, and through `close`. */
export function Modal({ onClose, className, label, children }: { onClose: () => void; className?: string; label: string; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={label} className={cx('picker', className)} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="picker-body">{children(() => ref.current?.close())}</div>
    </dialog>
  );
}

export const supportText = (s: Support) => `${s.n} ${s.ep} ${KINDS[s.k]} ${RARITY[s.r]}`;
export const traineeText = (t: Trainee) => `${t.n} ${t.ep}`;
