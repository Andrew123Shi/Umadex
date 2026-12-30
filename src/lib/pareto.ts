/** Items nobody else beats on both axes at once. */
export function paretoFront(p: { id: number; x: number; y: number }[], bx: 1 | -1, by: 1 | -1): Set<number> {
  const s = [...p].sort((a, b) => (b.x - a.x) * bx || (b.y - a.y) * by);
  const out = new Set<number>();
  let best = -Infinity;
  let bestX = NaN;
  // An exact tie on both axes is beaten by nobody, so it belongs on the frontier too.
  for (const d of s) if (d.y * by > best || (d.y * by === best && d.x === bestX)) { best = d.y * by; bestX = d.x; out.add(d.id); }
  return out;
}
