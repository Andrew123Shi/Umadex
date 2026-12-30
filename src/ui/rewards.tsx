import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { db, type GameEvent, type RewardEntry, STAT_VARS, STATS } from '../data.ts';
import { branches, type Fold, fold, isBadCondition, REWARD_STAT as STAT, REWARD_WORD as WORD } from '../lib/rewards.ts';
import { cx, SkillChip, SkillDot, StatIcon } from './bits.tsx';

const TONE: Record<string, string> = { en: 'en', me: 'en', mo: 'mo', bo: 'bo', '5s': 'all', pt: 'pt' };
const isDown = (v: unknown) => typeof v === 'string' && v.startsWith('-') && !v.includes('+');
const tint = (i: number) => ({ '--c': `var(${STAT_VARS[i]})` }) as React.CSSProperties;
const condTone = (n: string) => (isBadCondition(n) ? 'poor' : 'cond-tag');

function Entry({ e }: { e: RewardEntry }) {
  const [code, v, x] = e;
  const down = isDown(v);
  const maybe = e[3] === 1 ? <small>may happen</small> : null;
  if (code in STAT) return <span className={cx('rw', down && 'neg')} style={tint(STAT[code])}><StatIcon i={STAT[code]} size={16} />{STATS[STAT[code]]} <b>{v}</b>{maybe}</span>;
  if (code in WORD) return <span className={cx('rw', TONE[code], down && 'neg')}>{WORD[code]} <b>{v}</b>{maybe}</span>;
  if (code === 'sk' || code === 'sg') return <SkillChip id={x as number} note={`${code === 'sg' ? 'Obtained' : v ? `Hint ${v}` : 'Hint'}${maybe ? ', may happen' : ''}`} />;
  if (code === 'se') return <span className={cx('rw', condTone(String(x)))}>{v ? `${v} ` : ''}{x}{maybe}</span>;
  return <span className="rw">{v}{maybe}</span>;
}

/** What labels a branch: its chance, or which roll it is. */
const rolls = (g: ReturnType<typeof branches>) => g.map((b, i) => {
  const same = g.filter((x) => x.when === b.when).length > 1;
  return !same ? '' : b.chance ? `${b.chance}%` : i && g[i - 1].when === b.when ? 'or' : 'Either';
});

/** One choice's outcome. Rolls and conditions are kept apart. */
export function Outcome({ entries }: { entries: RewardEntry[] }) {
  const groups = branches(entries);
  const tags = rolls(groups);
  return (
    <div className="outcome">
      {groups.map((g, i) => (
        <div key={i} className="outcome-row">
          {g.when && g.when !== groups[i - 1]?.when && <span className="rw-head">{g.when}</span>}
          {tags[i] && <small className="or-tag">{tags[i]}</small>}
          {g.e.map((e, j): ReactNode => <Entry key={j} e={e} />)}
        </div>
      ))}
    </div>
  );
}

const word = ([code, v, x, m]: RewardEntry) => {
  const skill = db.skill.get(x as number)?.n ?? 'Skill';
  const s = code in STAT ? `${STATS[STAT[code]]} ${v}` : code in WORD ? `${WORD[code]} ${v}` : code === 'sk' ? `${skill} Hint ${v ?? ''}`.trim()
    : code === 'sg' ? `${skill} (Obtained)` : code === 'se' ? `${v ? `${v} ` : ''}${x}` : String(v ?? '');
  return m === 1 ? `${s} (may happen)` : s;
};
/** The same in plain text, for a tooltip. */
export function outcomeText(entries: RewardEntry[]): string {
  const groups = branches(entries);
  const tags = rolls(groups);
  return groups.map((g, i) => [g.when, tags[i]].filter(Boolean).map((t) => `${t}: `).join('') + g.e.map(word).join(', ')).join('\n');
}

function Bit({ f, cut }: { f: Fold; cut: boolean }) {
  const cls = cx('dg', cut && 'cut', TONE[f.code], f.code === 'se' && condTone(f.label), isDown(f.value) && 'neg');
  if (f.skill) return <span className={cls}><SkillDot id={f.skill} />{f.value && <b>{f.value}</b>}</span>;
  if (f.stats.length) return <span className={cls} style={f.stats.length === 1 ? tint(f.stats[0]) : undefined}>{f.stats.map((i) => <StatIcon key={i} i={i} size={16} />)}<b>{f.value}</b></span>;
  return <span className={cls}>{f.label}{f.value && <b>{f.value}</b>}</span>;
}

/** One observer serves every reward line on the page. */
const watchers = new Map<Element, () => void>();
let observer: ResizeObserver | undefined;
function watch(el: Element, f: () => void) {
  const o = (observer ??= new ResizeObserver((l) => l.forEach((x) => watchers.get(x.target)?.())));
  watchers.set(el, f); o.observe(el);
  document.fonts.ready.then(() => watchers.get(el)?.());
  return () => { watchers.delete(el); o.unobserve(el); };
}

const cache = new WeakMap<RewardEntry[], Fold[]>();
const folded = (e: RewardEntry[]) => { let f = cache.get(e); if (!f) cache.set(e, (f = fold(e).filter((x) => !x.skill || db.skill.has(x.skill)))); return f; };

const MORE = 30;
/** A choice's rewards on a single line that never wraps. What doesn't fit becomes a count. */
export function Digest({ entries, tip }: { entries: RewardEntry[]; /** Tooltip for when something is left out. */ tip?: string }) {
  const list = folded(entries);
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const box = ref.current!;
    return watch(box, () => {
      const els = ([...box.children] as HTMLElement[]).filter((c) => !c.classList.contains('dg-more'));
      const at0 = box.getBoundingClientRect();
      const ends = els.map((c) => c.getBoundingClientRect().right - at0.left);
      const w = at0.width + 1;
      // Fading and masking only repaint, so the line keeps the width its content asks for.
      const show = (f: [number, number] | null, look = '') => {
        box.classList.toggle('fade', look === 'fade'); box.classList.toggle('squeeze', look === 'squeeze');
        setFit((o) => (o && f && o[0] === f[0] && o[1] === f[1] ? o : f));
      };
      if (!els.length || ends.at(-1)! <= w) return show(null);
      if (els.length === 1) return show([1, -1], 'fade');
      // Friendship alone is not worth a badge of its own; the tooltip and the full view have it.
      const lone = ends.length > 1 && list.at(-1)!.code === 'bo' && !list.at(-1)!.value.includes('–') && ends.at(-2)! <= w;
      if (lone) return show([list.length - 1, -1]);
      const n = ends.filter((x) => x <= w - MORE).length;
      if (n) return show([n, els[n].getBoundingClientRect().left - at0.left]);
      // The first reward always shows, shortened if it has to be.
      const at = Math.max(0, Math.floor(at0.width - MORE + 6));
      box.style.setProperty('--room', `${at - 4}px`);
      show([1, at], 'squeeze');
    });
  }, [list]);
  const n = fit ? fit[0] : list.length;
  const rest = useMemo(() => list.slice(n).map((f) => `${f.skill ? db.skill.get(f.skill)!.n : f.stats.map((i) => STATS[i]).join(', ') || f.label} ${f.value}`.trim()).join('\n'), [list, n]);
  return (
    <span ref={ref} className="dg-line" data-tip={fit && tip !== undefined ? tip : undefined}>
      {list.map((f, i) => <Bit key={i} f={f} cut={i >= n} />)}
      {fit && fit[1] >= 0 && <span className="dg-more" data-tip={tip ? undefined : rest} style={{ left: fit[1] }}>+{list.length - n}</span>}
    </span>
  );
}

/** Rewards for an event, using the values for this card's rarity where they differ. */
export function rewardsOf(e: GameEvent, rarity?: number): RewardEntry[][] | null {
  return (rarity && db.rewards.alt[e.id]?.[rarity]) || db.rewards.ev[e.id] || null;
}
/**
 * Rewards line up with one prompt's options. Events with several prompts carry one list, which
 * belongs to the prompt with as many options; -1 means no prompt matches and it stands alone.
 */
export function promptFor(e: GameEvent, r: RewardEntry[][]): number {
  const real = (e.ch ?? []).map((c, i) => [i, c[1].length]);
  const hit = real.filter(([, n]) => n === r.length);
  return hit.length ? hit.at(-1)![0] : -1;
}
