import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Course } from '../data.ts';
import { PHASES, type Zone } from '../lib/conditions.ts';
import { cx, Face, Lb } from './bits.tsx';
import { img, lbName } from '../data.ts';

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { if (el.clientWidth) setW(el.clientWidth); }; // zero only while hidden; keep the last real width
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const niceTicks = (lo: number, hi: number, n = 5, whole = false): number[] => {
  if (hi <= lo) return [lo];
  const raw = Math.max((hi - lo) / n, whole ? 1 : 0);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw)!;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
};

export type Dot = { id: number; x: number; y: number; img: string; label: string; sub?: string; color: string; pin: number };

/** Ticks with their text. Whole-number metrics never get a tick between two whole numbers. */
const labelled = (lo: number, hi: number, v: number[], f: (v: number) => string): [number, string][] =>
  niceTicks(lo, hi, 5, v.every(Number.isInteger)).map((t): [number, string] => [t, t ? f(t) : '0']).filter(([, s], i, l) => s && s !== l[i - 1]?.[1]);

/** The whole pool on two axes. Dots become portraits when pinned, hovered or when few enough to fit. */
export function Scatter({ dots, xLabel, yLabel, fx, fy, onPick, frontier, xAxis, yAxis }: {
  /** Controls that choose each metric, placed on the axis they belong to. */
  xAxis: ReactNode; yAxis: ReactNode; dots: Dot[]; xLabel: string; yLabel: string; fx: (v: number) => string; fy: (v: number) => string; onPick: (id: number) => void; frontier: Set<number>;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Dot | null>(null);
  const H = Math.max(360, Math.min(760, w * 0.5));
  const m = { l: 58, r: 20, t: 14, b: 26 };
  const s = useMemo(() => {
    const ext = (k: 'x' | 'y') => {
      const v = dots.map((d) => d[k]);
      let lo = Math.min(...v);
      let hi = Math.max(...v);
      if (hi === lo) hi += Math.abs(hi) * 0.1 || 1;
      // Points, not bars: start near the data unless zero is close anyway.
      lo = lo > hi * 0.3 ? lo - (hi - lo) * 0.08 : Math.min(lo, 0);
      return [lo, hi + (hi - lo) * 0.05];
    };
    const [x0, x1] = dots.length ? ext('x') : [0, 1];
    const [y0, y1] = dots.length ? ext('y') : [0, 1];
    const px = (v: number) => m.l + ((v - x0) / (x1 - x0)) * (w - m.l - m.r);
    const py = (v: number) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
    // Equal values stack exactly; fan duplicates out so every item stays reachable.
    const seen = new Map<string, number>();
    const pos = new Map(dots.map((d) => {
      const k = `${Math.round(px(d.x) / 4)}:${Math.round(py(d.y) / 4)}`;
      const n = seen.get(k) ?? 0;
      seen.set(k, n + 1);
      const a = n * 2.4;
      const r = n ? 5 * Math.sqrt(n) : 0;
      return [d.id, [px(d.x) + Math.cos(a) * r, py(d.y) + Math.sin(a) * r] as const];
    }));
    return { x0, x1, y0, y1, px, py, pos };
  }, [dots, w, H]);
  const faces = dots.length <= 70;
  const line = [...dots].filter((d) => frontier.has(d.id)).sort((a, b) => a.x - b.x);
  const order = [...dots].sort((a, b) => Number(a.pin >= 0) - Number(b.pin >= 0));
  const hp = hover && s.pos.get(hover.id);
  return (
    <div className="plot"><div className="axis-y">{yAxis}</div>
    <div ref={ref} className="chart scatter" onMouseLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={`${yLabel} against ${xLabel} for ${dots.length} items`}>
          {labelled(s.x0, s.x1, dots.map((d) => d.x), fx).map(([t, n]) => <g key={`x${t}`}><line className="grid" x1={s.px(t)} x2={s.px(t)} y1={m.t} y2={H - m.b} /><text className="tick" x={s.px(t)} y={H - m.b + 17} textAnchor="middle">{n}</text></g>)}
          {labelled(s.y0, s.y1, dots.map((d) => d.y), fy).map(([t, n]) => <g key={`y${t}`}><line className="grid" x1={m.l} x2={w - m.r} y1={s.py(t)} y2={s.py(t)} /><text className="tick" x={m.l - 8} y={s.py(t) + 4} textAnchor="end">{n}</text></g>)}
          {line.length > 1 && <polyline className="frontier" points={line.map((d) => s.pos.get(d.id)!.join(',')).join(' ')} />}
          {order.map((d) => {
            const [x, y] = s.pos.get(d.id)!;
            const face = faces || d.pin >= 0;
            const r = d.pin >= 0 ? 19 : face ? 15 : 5.5;
            return (
              <g key={d.id} className={cx('dot', d.pin >= 0 && 'pinned')} transform={`translate(${x},${y})`} tabIndex={-1}
                onMouseEnter={() => setHover(d)} onClick={() => onPick(d.id)}>
                {face ? (<><rect x={-r} y={-r} width={2 * r} height={2 * r} rx={5} fill="var(--bg-2)" stroke={d.pin >= 0 ? `var(--w${d.pin % 8})` : d.color} strokeWidth={d.pin >= 0 ? 3 : 2} />
                  <image href={img(d.img)} x={-r + 1.5} width={2 * r - 3} {...(d.img.startsWith('trainee') ? { y: -r + 1.5 - (2 * r - 3) * 0.1, height: (2 * r - 3) * 1.1 } : { y: -r + 1.5, height: 2 * r - 3 })} /></>)
                  : <circle r={r} fill={d.color} fillOpacity={frontier.has(d.id) ? 1 : 0.62} stroke={frontier.has(d.id) ? 'var(--ink)' : 'none'} strokeWidth={1.5} />}
              </g>
            );
          })}
        </svg>
      )}
      {hover && hp && (
        <div className="tip" style={{ left: Math.min(Math.max(hp[0], 120), w - 120), top: hp[1] - 26 }}>
          <Face src={hover.img} size={42} />
          <div>{hover.sub?.startsWith('[') && <small>{hover.sub}</small>}<b>{hover.label}</b><span>{xLabel} <em>{fx(hover.x)}</em></span><span>{yLabel} <em>{fy(hover.y)}</em></span></div>
        </div>
      )}
    </div>
    <div className="axis-x">{xAxis}</div></div>
  );
}

/** One metric for the whole pool on a line; pinned items ride above it as their icons. */
export function Strip({ values, pins, fmt, better, median }: {
  values: { id: number; v: number }[]; pins: { id: number; v: number; i: number; label: string; img: string; lbs?: number[] }[]; fmt: (v: number) => string; better: 1 | -1; median: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const lo = Math.min(...values.map((d) => d.v), 0);
  const top0 = Math.max(...values.map((d) => d.v));
  const hi = top0 > lo ? top0 : lo + 1;
  const pad = 16;
  const x = (v: number) => { const f = (v - lo) / (hi - lo); return pad + (better === 1 ? f : 1 - f) * (w - pad * 2); };
  const bins = useMemo(() => {
    const m = new Map<number, number>();
    for (const d of values) { const b = Math.round(x(d.v) / 5); m.set(b, (m.get(b) ?? 0) + 1); }
    return [...m];
  }, [values, w, better]);
  const max = Math.max(...bins.map((b) => b[1]), 1);
  // Pins on the same value sit together as a block; blocks that would touch are lifted over each other.
  const RH = pins.some((p) => p.lbs) ? 38 : 33;
  const CW = 33;
  const ends: number[] = [];
  const same = new Map<number, typeof pins>();
  for (const p of pins) same.set(p.v, [...(same.get(p.v) ?? []), p]);
  const blocks = [...same].sort((a, b) => x(a[0]) - x(b[0])).map(([v, list]) => {
    const at = x(v);
    const cols = Math.min(Math.ceil(list.length / 3), Math.max(1, Math.floor(w / CW)));
    const high = Math.ceil(list.length / cols);
    const half = (cols * CW) / 2;
    const mid = Math.max(half, Math.min(w - half, at));
    let r = 0;
    while (Array.from({ length: high }, (_, k) => ends[r + k] ?? -99).some((e) => e > mid - half + 1)) r++;
    for (let k = 0; k < high; k++) ends[r + k] = mid + half;
    return { v, at, list, cols, half, mid, r };
  });
  const top = Math.max(1, ends.length) * RH + 3;
  const yOf = (row: number) => (ends.length - 1 - row) * RH + 2;
  return (
    <div ref={ref} className="strip" style={{ height: top + 38 }}>
      {w > 0 && (
        <>
          <svg width={w} height={top + 40} aria-hidden>
            {bins.map(([b, n]) => { const h = 3 + (n / max) * 17; return <rect key={b} x={b * 5 - 2} width={4} y={top + 22 - h} height={h} rx={1} className="bin" />; })}
            <line className="axis-line" x1={pad} x2={w - pad} y1={top + 22.5} y2={top + 22.5} />
            <line className="median" x1={x(median)} x2={x(median)} y1={top - 2} y2={top + 26} />
            {blocks.map((b) => <line key={b.v} className="stem" x1={b.at} x2={b.at} y1={yOf(b.r) + 28} y2={top + 22} stroke={b.list.length > 1 ? 'var(--dim)' : `var(--w${b.list[0].i % 8})`} />)}
            <text className="tick" x={pad} y={top + 36}>{fmt(better === 1 ? lo : hi)}</text>
            <text className="tick" x={w - pad} y={top + 36} textAnchor="end">{fmt(better === 1 ? hi : lo)}</text>
          </svg>
          {blocks.flatMap((b) => b.list.map((p, n) => <span key={`${p.id}:${p.lbs}`} className="strip-pin" style={{ left: b.mid - b.half + CW * ((n % b.cols) + 0.5), top: yOf(b.r + Math.floor(n / b.cols)), '--c': `var(--w${p.i % 8})` } as React.CSSProperties} data-tip={`${p.label}\n${p.lbs ? `${p.lbs.map(lbName).join(', ')}: ` : ''}${fmt(p.v)}`}><Face src={p.img} size={28} alt={p.label} />{p.lbs && <Lb n={p.lbs[0]} size={8} />}</span>))}
        </>
      )}
    </div>
  );
}

/** Effect value from Lv1 to cap, with limit-break levels marked. */
export function LevelCurve({ at, max, caps, level, color = 'var(--ink)' }: { at: (lv: number) => number; max: number; caps: number[]; level: number; color?: string }) {
  const [ref, w] = useWidth<HTMLSpanElement>();
  const W = Math.max(w, 40);
  const H = 24;
  const vals = Array.from({ length: max }, (_, i) => at(i + 1));
  const top = Math.max(...vals, 1);
  const x = (lv: number) => 3 + ((lv - 1) / (max - 1)) * (W - 6);
  const y = (v: number) => H - 4 - (v / top) * (H - 9);
  let d = `M${x(1)},${y(vals[0])}`;
  vals.forEach((v, i) => { if (i) d += `H${x(i + 1)}V${y(v)}`; });
  return (
    <span ref={ref} className="curve"><svg width={W} height={H} aria-hidden>
      <path d={`${d}V${H - 3}H${x(1)}Z`} fill={color} opacity={0.13} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} />
      {caps.map((c) => <circle key={c} cx={x(c)} cy={y(at(c))} r={2} className="cap" />)}
      <line x1={x(level)} x2={x(level)} y1={1} y2={H - 2} className="cursor" />
      <circle cx={x(level)} cy={y(at(level))} r={3.2} fill={color} />
    </svg></span>
  );
}

const PHASE_NAME = ['Early-Race', 'Mid-Race', 'Late-Race', 'Last Spurt'];
/**
 * The course drawn the way Umalator draws it: phases tint the sky, the hill is grass or sand, and
 * one bar underneath carries straights and corners. Slopes are marked along the hill itself.
 */
export function CourseStrip({ course: co, lanes, compact }: { course: Course; lanes: { key: string | number; zones: Zone[]; color: string }[]; compact?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const x = (m: number) => (m / co.d) * w;
  const PH = compact ? 40 : 118;
  const BAR = compact ? 7 : 20;
  // The ground as straight sections that meet exactly where a slope starts or ends. Each section's border is
  // cut along the bisector of the joint, so two colours share one clean seam.
  const T = compact ? 2 : 3;
  const ground = useMemo(() => {
    const cuts = [...new Set([0, co.d, ...co.slopes.flatMap(([s, l]) => [s, Math.min(co.d, s + l)])])].sort((a, b) => a - b);
    const parts = cuts.slice(1).map((e, i) => { const s = cuts[i]; const mid = (s + e) / 2; return { s, e, g: co.slopes.find(([a, l]) => mid >= a && mid < a + l)?.[2] ?? 0 }; });
    const lift = [0];
    for (const p of parts) lift.push(lift[lift.length - 1] + ((p.e - p.s) * p.g) / 100);
    const lo = Math.min(...lift);
    const hi = Math.max(...lift, lo + 0.5);
    const top = cuts.map((m, i): [number, number] => [(m / co.d) * w, PH * 0.84 - ((lift[i] - lo) / (hi - lo)) * (PH * 0.42)]);
    const dir = parts.map((_, i) => { const [dx, dy] = [top[i + 1][0] - top[i][0], top[i + 1][1] - top[i][1]]; const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; });
    const under = top.map(([x0, y0], i): [number, number] => {
      const [a, b] = [dir[i - 1], dir[i]];
      if (!a || !b) return [x0, y0 + T / (a ?? b)[0]];
      const k = T / (1 + a[0] * b[0] + a[1] * b[1]);
      return [x0 - (a[1] + b[1]) * k, y0 + (a[0] + b[0]) * k];
    });
    const pts = (l: [number, number][]) => l.map((p) => p.join(',')).join(' ');
    return parts.map((p, i) => ({ ...p, fill: pts([top[i], top[i + 1], [top[i + 1][0], PH], [top[i][0], PH]]), edge: pts([top[i], top[i + 1], under[i + 1], under[i]]) }));
  }, [co, w, PH, T]);
  const n = co.corners.length;
  const segs = useMemo(() => {
    const out: { s: number; e: number; corner: number }[] = [];
    let p = 0;
    co.corners.forEach(([s, l], i) => {
      if (s > p) out.push({ s: p, e: s, corner: 0 });
      out.push({ s, e: s + l, corner: 4 - ((n - 1 - i) % 4) });
      p = s + l;
    });
    if (p < co.d) out.push({ s: p, e: co.d, corner: 0 });
    return out;
  }, [co, n]);
  const step = [100, 200, 400, 500, 1000].find((v) => x(v) >= 44) ?? 1000;
  const marks = Array.from({ length: Math.floor(co.d / step) + 1 }, (_, i) => i * step).filter((m) => m === 0 || x(co.d - m) > 64).concat(co.d);
  const phase = at === null ? 0 : PHASES.findIndex(([a, b]) => at / co.d >= a && at / co.d <= b);
  const seg = at === null ? null : segs.find((g) => at >= g.s && at <= g.e);
  const grade = at === null ? 0 : co.slopes.find(([s, l]) => at >= s && at < s + l)?.[2] ?? 0;
  return (
    <div ref={ref} className={cx('course', compact && 'compact', co.gd === 2 && 'dirt')}
      onMouseMove={compact ? undefined : (e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(co.d, Math.max(0, ((e.clientX - r.left) / r.width) * co.d))); }} onMouseLeave={() => setAt(null)}>
      {w > 0 && (
        <svg width={w} height={PH + BAR + (compact ? 0 : 20)} role="img" aria-label={`${co.tn} ${co.d}m course map`}>
          {PHASES.map(([a, b], i) => <g key={i}><rect x={a * w} width={(b - a) * w} y={0} height={PH} className={`phase p${i}`} />{!compact && (b - a) * w > 66 && <text className={`phase-name p${i}`} x={a * w + 7} y={16}>{PHASE_NAME[i]}</text>}</g>)}
          {lanes.flatMap((l) => l.zones.map(([a, b]) => <rect key={`${l.key}:${a}`} x={x(a)} width={Math.max(3, x(b - a))} y={compact ? 0 : 22} height={PH - (compact ? 0 : 22)} fill={l.color} fillOpacity={0.4} stroke={l.color} strokeWidth={1.5} rx={2} />))}
          {ground.map((p) => <polygon key={p.s} points={p.fill} className={cx('ground', p.g > 0 && 'uphill', p.g < 0 && 'downhill')} />)}
          {ground.map((p) => <polygon key={p.s} points={p.edge} className={cx('ground-edge', p.g > 0 && 'uphill', p.g < 0 && 'downhill')} />)}
          {!compact && ground.map((p) => p.g !== 0 && x(p.e - p.s) > 24 && <text key={p.s} className={p.g > 0 ? 'up-name' : 'down-name'} x={x((p.s + p.e) / 2)} y={PH - 6} textAnchor="middle">{x(p.e - p.s) > 70 ? (p.g > 0 ? 'Uphill \u2197' : 'Downhill \u2198') : p.g > 0 ? '\u2197' : '\u2198'}</text>)}
          {segs.map((g) => <g key={g.s} className={g.corner ? 'seg-corner' : 'seg-straight'}>
            <rect x={x(g.s) + 0.5} width={Math.max(1, x(g.e - g.s) - 1)} y={PH + 0.5} height={BAR - 1} />
            {!compact && x(g.e - g.s) > 20 && <text x={x((g.s + g.e) / 2)} y={PH + 14} textAnchor="middle">{g.corner ? (x(g.e - g.s) > 66 ? `Corner ${g.corner}` : g.corner) : x(g.e - g.s) > 58 ? 'Straight' : ''}</text>}
          </g>)}
          {!compact && marks.map((m) => <text key={m} className="tick" x={x(m)} y={PH + BAR + 15} textAnchor={m === 0 ? 'start' : m === co.d ? 'end' : 'middle'}>{m}m</text>)}
          {at !== null && <line className="course-cursor" x1={x(at)} x2={x(at)} y1={0} y2={PH + BAR} />}
        </svg>
      )}
      {at !== null && <div className="course-tip" style={{ left: Math.min(Math.max(x(at), 76), w - 76) }}><b>{Math.round(at)}m</b> <span>{Math.round(co.d - at)}m left</span><small>{PHASE_NAME[phase]}, {seg?.corner ? `Corner ${seg.corner}` : 'Straight'}{grade ? `, ${grade > 0 ? '+' : '\u2212'}${Math.abs(grade)}%` : ''}</small></div>}
    </div>
  );
}

/** One skill's activation zones as a thin bar, aligned with a CourseStrip above it. */
export const Lane = ({ course, zones, color, name, value }: { course: Course; zones: Zone[]; color: string; name: ReactNode; value: ReactNode }) => (
  <div className="lane">
    <span className="lane-name">{name}</span>
    <div className="lane-bar">{PHASES.slice(1).map(([a]) => <i key={a} style={{ left: `${a * 100}%` }} />)}{zones.map(([a, b]) => <span key={a} style={{ left: `${(a / course.d) * 100}%`, width: `max(3px, ${((b - a) / course.d) * 100}%)`, background: color }} />)}</div>
    <small className="lane-value">{value}</small>
  </div>
);

export const Bar = ({ v, max, color }: { v: number; max: number; color: string }) => (
  <span className="bar"><i style={{ width: `${Math.max(0, Math.min(1, v / max)) * 100}%`, background: color }} /></span>
);
export const Stack = ({ parts, max }: { parts: [number, string, string][]; max: number }) => (
  <span className="stack">{parts.map(([v, c, n]) => <i key={n} data-tip={`${n}: ${Math.round(v)}`} style={{ width: `${(Math.max(0, v) / max) * 100}%`, background: c }} />)}</span>
);

export function useDebounced<T>(v: T, ms = 120): T {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
