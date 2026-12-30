import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db, GRADES, LETTERS, type Race, STYLES, turnLabel } from '../data.ts';
import { update, useStore } from '../lib/store.ts';
import { cx, Empty, Page, Panel, Search, Seg, Select, Toggles } from '../ui/bits.tsx';
import { TraineeField } from '../ui/Picker.tsx';

const YEARS: [number, string, number[]][] = [[1, 'Junior', [1]], [2, 'Classic', [2, 3]], [3, 'Senior', [3, 4]]];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dist = (d: number) => (d <= 1400 ? 1 : d <= 1800 ? 2 : d < 2500 ? 3 : 4);
const YEAR = 1e6;
const turnOf = (year: number, r: Race) => (year - 1) * 24 + (r.m - 1) * 2 + r.h;

export default function Races() {
  const [params, setParams] = useSearchParams();
  const [year, setYear] = useState(2);
  const [gr, setGr] = useState<number[]>([100, 200, 300]);
  const [min, setMin] = useState(6);
  const [q, setQ] = useState('');
  const plan = useStore((s) => s.plan);
  const t = db.trainee.get(+(params.get('t') ?? 0));
  const months = useMemo(() => {
    const perms = YEARS[year - 1][2];
    const list = db.races.filter((r) => {
      const c = db.course.get(r.co)!;
      return perms.includes(r.p) && (!gr.length || gr.includes(r.gr)) && `${r.n} ${c.tn}`.toLowerCase().includes(q.toLowerCase().trim())
        && (!t || (t.apt[c.gd - 1] >= min && t.apt[1 + dist(c.d)] >= min));
    });
    return MON.map((n, i) => ({ n, halves: [1, 2].map((h) => list.filter((r) => r.m === i + 1 && r.h === h)) })).filter((m) => m.halves.some((h) => h.length));
  }, [year, gr, min, q, t]);
  const goals = new Set(t?.goals.filter((g) => Math.floor((g.turn - 1) / 24) + 1 === year).map((g) => g.race));

  const byId = useMemo(() => new Map(db.races.map((r) => [r.id, r])), []);
  const planned = plan.flatMap((k) => { const r = byId.get(k % YEAR); const y = Math.floor(k / YEAR); return r ? [{ k, r, y, turn: turnOf(y, r) }] : []; }).sort((a, b) => a.turn - b.turn);
  const turns = new Set(planned.map((p) => p.turn));
  const run = (n: number) => { let a = n; while (turns.has(a - 1)) a--; return n - a + 1; };
  const toggle = (r: Race) => {
    const k = year * YEAR + r.id;
    const at = turnOf(year, r);
    // One race a turn: picking another replaces it.
    update({ plan: plan.includes(k) ? plan.filter((x) => x !== k) : [...planned.filter((p) => p.turn !== at).map((p) => p.k), k] });
  };
  return (
    <Page title="Race Calendar">
      <div className="filters">
        <Seg label="Year" value={year} onChange={setYear} options={YEARS.map(([y, n]) => [y, n])} />
        <Toggles label="Grade" value={gr} onChange={setGr} options={[100, 200, 300, 400].map((g) => [g, GRADES[g]])} />
        <TraineeField value={t?.id ?? 0} onChange={(v) => setParams(v ? { t: String(v) } : {})} none="Any" />
        {t && <Select label="Aptitude at Least" value={min} onChange={setMin} options={[7, 6, 5, 4].map((v) => [v, LETTERS[v]])} />}
        <Search value={q} onChange={setQ} placeholder="Race or track" />
        {t && <span className="count">{STYLES[t.style]}</span>}
      </div>
      {planned.length > 0 && (
        <Panel title={`Race Plan (${planned.length})`} note="Fans count a win in every race, before Fan Bonus."
          tools={<><b>{planned.reduce((n, p) => n + p.r.fans, 0).toLocaleString()} fans</b><span className="tag">{planned.filter((p) => p.r.gr === 100).length} G1</span><button type="button" className="btn ghost" onClick={() => update({ plan: [] })}>Clear</button></>}>
          <div className="plan">{planned.map((p) => <button key={p.k} type="button" className={cx('plan-item', run(p.turn) >= 3 && 'warn')} data-tip={run(p.turn) >= 3 ? 'Three or more races in a row can lower mood and stats' : undefined} aria-label={`Remove ${p.r.n}`} onClick={() => update({ plan: plan.filter((x) => x !== p.k) })}><span className={cx('grade', `g${p.r.gr}`)}>{GRADES[p.r.gr]}</span><span><b>{p.r.n}</b><small>{YEARS[p.y - 1][1]}, {turnLabel(p.turn)}{run(p.turn) >= 3 ? `, ${run(p.turn)} in a row` : ''}</small></span></button>)}</div>
        </Panel>
      )}
      <div className="cal">
        {months.map((m) => (
          <section key={m.n} className="month"><h2>{m.n}</h2>
            {m.halves.map((h, i) => h.length > 0 && <div key={i} className="half"><small>{i ? 'Late' : 'Early'}</small>
              {h.map((r) => {
                const c = db.course.get(r.co)!;
                const on = plan.includes(year * YEAR + r.id);
                return (
                  <div key={r.id} className={cx('race', on && 'on')}><span className={cx('grade', `g${r.gr}`)}>{GRADES[r.gr]}</span>
                    <Link to={`/courses/${c.id}`} data-tip={`Needs ${r.need.toLocaleString()} fans, ${r.e} runners`}>{r.n}{goals.has(r.n) && <> <span className="tag soon">Objective</span></>}<br /><small>{c.tn} {c.gd === 1 ? 'Turf' : 'Dirt'} {c.d}m</small></Link>
                    <small data-tip="Fans for a win">+{r.fans.toLocaleString()}</small>
                    <button type="button" className={cx('plan-add', on && 'on')} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${r.n} ${on ? 'from' : 'to'} the race plan`} data-tip={on ? 'Remove From Race Plan' : 'Add to Race Plan'} onClick={() => toggle(r)}>{on ? '✓' : '+'}</button></div>
                );
              })}</div>)}
          </section>
        ))}
      </div>
      {!months.length && <Empty>No races match.</Empty>}
    </Page>
  );
}
