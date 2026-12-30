import { useEffect, useRef, useState } from 'react';

/** How far a mouse moves before a press becomes a drag, and how long a finger holds first. */
const SLOP = 6, HOLD = 280;

/**
 * Dragging one slot of a grid onto another. Slots carry `data-slot`. A press that stays put is still a click.
 * Touch waits for a short hold, so the page can still be scrolled from on top of a slot.
 */
export function useSlotDrag(onSwap: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<{ from: number; to: number | null } | null>(null);
  const swap = useRef(onSwap);
  swap.current = onSwap;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = (from: number) => (e: React.PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || !e.isPrimary || target.closest('.x')) return;
    stop.current?.();
    const slot = target.closest<HTMLElement>('[data-slot]')!;
    const grid = slot.parentElement!;
    const art = slot.querySelector<HTMLElement>('.slot-art')!;
    const [x0, y0] = [e.clientX, e.clientY];
    const touch = e.pointerType === 'touch';
    let ghost: HTMLElement | null = null, lifted = false, to: number | null = null, dx = 0, dy = 0, timer = 0;

    const lift = (x: number, y: number) => {
      const r = art.getBoundingClientRect();
      const k = Math.min(1, 120 / r.width);
      const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      dx = inside ? (x - r.left) * k : (r.width * k) / 2;
      dy = inside ? (y - r.top) * k : (r.height * k) / 2;
      lifted = true;
      ghost = art.cloneNode(true) as HTMLElement;
      ghost.className = 'slot-art slot-ghost';
      ghost.removeAttribute('data-tip');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.width = `${r.width * k}px`;
      document.body.append(ghost);
      document.body.classList.add('dragging');
      dispatchEvent(new Event('dragstart')); // puts the tooltip away
      setDrag({ from, to: null });
      follow(x, y);
    };
    const follow = (x: number, y: number) => {
      ghost!.style.transform = `translate(${x - dx}px, ${y - dy}px)`;
      const hit = [...grid.querySelectorAll<HTMLElement>('[data-slot]')].find((s) => {
        const r = s.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      });
      const at = hit ? Number(hit.dataset.slot) : null;
      const next = at === from ? null : at;
      if (next !== to) { to = next; setDrag({ from, to }); }
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (ghost) return follow(m.clientX, m.clientY);
      if (lifted) return;
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < SLOP) return;
      if (touch) end(); else lift(m.clientX, m.clientY);
    };
    const up = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      end();
      if (!lifted) return;
      // The click that follows a drop must not open the picker.
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', eat, true), touch ? 350 : 0);
      if (to !== null) swap.current(from, to);
    };
    // Escape drops the drag but keeps listening, so letting go still isn't a click.
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && ghost) { to = null; put(); } };
    const hold = (t: Event) => { if (ghost) t.preventDefault(); };
    const on: [string, EventListener][] = [['pointermove', move as EventListener], ['pointerup', up as EventListener], ['pointercancel', end], ['keydown', key as EventListener], ['blur', end]];
    function end() {
      clearTimeout(timer);
      on.forEach(([n, f]) => removeEventListener(n, f));
      removeEventListener('touchmove', hold);
      removeEventListener('contextmenu', hold);
      put();
      stop.current = null;
    }
    function put() { if (ghost) { ghost.remove(); ghost = null; document.body.classList.remove('dragging'); setDrag(null); } }
    on.forEach(([n, f]) => addEventListener(n, f));
    if (touch) {
      addEventListener('touchmove', hold, { passive: false });
      addEventListener('contextmenu', hold);
      timer = window.setTimeout(() => lift(x0, y0), HOLD);
    }
    stop.current = end;
  };
  return { drag, grab };
}
