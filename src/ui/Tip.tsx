import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../data.ts';
import { cx, Img, skillClass } from './bits.tsx';
import { costText } from '../lib/metrics.ts';
import { durationOf, FxList, Raw } from './Cond.tsx';

type At = { el: HTMLElement; x: number; text: string; skill: number };
const FIND = '[data-tip],[data-skill]';

/**
 * The one tooltip in the app. Anything with `data-tip` (text) or `data-skill` (a skill id) gets it on
 * hover and keyboard focus. Touch has no hover, so there a tap works on whatever is not a control.
 */
export function Tips() {
  const [at, setAt] = useState<At | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer = 0;
    let cur: Element | null = null;
    const hide = () => { clearTimeout(timer); cur = null; setAt(null); };
    const show = (el: HTMLElement, x: number, wait: number) => {
      if (el === cur) return;
      hide();
      cur = el;
      timer = window.setTimeout(() => {
        if (el.isConnected && (el.dataset.tip || el.dataset.skill)) setAt({ el, x, text: el.dataset.tip ?? '', skill: Number(el.dataset.skill ?? 0) });
      }, wait);
    };
    const near = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>(FIND) : null);
    const over = (e: PointerEvent) => { if (e.pointerType === 'touch') return; const el = near(e); el ? show(el, e.clientX, 140) : cur && hide(); };
    const click = (e: MouseEvent) => {
      const el = near(e);
      const control = el?.closest('a, button, summary, label, .ev.go');
      const touch = (e as PointerEvent).pointerType === 'touch';
      if (el && (el.classList.contains('info') || (touch && !control))) { cur = null; show(el, e.clientX, 0); } else hide();
    };
    const focus = (e: FocusEvent) => { const el = near(e); if (el?.matches(':focus-visible')) show(el, el.getBoundingClientRect().left, 0); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    const on: [string, EventListener][] = [['pointerover', over as EventListener], ['click', click as EventListener], ['focusin', focus as EventListener], ['focusout', hide], ['keydown', key as EventListener], ['scroll', hide], ['dragstart', hide]];
    on.forEach(([n, f]) => addEventListener(n, f, true));
    document.documentElement.addEventListener('pointerleave', hide);
    return () => { clearTimeout(timer); on.forEach(([n, f]) => removeEventListener(n, f, true)); document.documentElement.removeEventListener('pointerleave', hide); };
  }, []);
  useLayoutEffect(() => {
    const b = box.current;
    if (!b || !at) return;
    const r = at.el.getBoundingClientRect();
    const [w, h] = [b.offsetWidth, b.offsetHeight];
    // A wide row has its tooltip follow the pointer; anything smaller is centred.
    const mid = r.width > 360 ? at.x : r.left + r.width / 2;
    b.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, mid - w / 2))}px`;
    b.style.top = `${r.top - h - 7 >= 6 ? r.top - h - 7 : Math.min(innerHeight - h - 6, r.bottom + 7)}px`;
    b.style.visibility = 'visible';
  }, [at]);
  if (!at) return null;
  const s = at.skill ? db.skill.get(at.skill) : undefined;
  // A dialog sits in the top layer, so its tooltips have to be rendered inside it.
  return createPortal(
    <div ref={box} role="tooltip" className={cx('bubble', s && 'rich')}>
      {s ? <>
        <span className="bubble-head"><Img src={`skill/${s.ic}`} size={30} /><b className={cx('rn', skillClass(s))}>{s.n}</b>{(s.from || s.sp) && <small>{s.from ? 'Inherited ' : ''}{s.sp ? `${costText(s)} SP` : ''}</small>}</span>
        <p>{s.d}</p>
        {s.tr.map((t, i) => <span key={i} className="bubble-trig"><FxList t={t} />{durationOf(t) && <span className="bubble-dur">{t.dur > 0 ? <>Duration <b>{durationOf(t)}</b></> : durationOf(t)}</span>}<Raw text={t.if} /></span>)}
      </> : at.text}
    </div>, at.el.closest('dialog') ?? document.body);
}
