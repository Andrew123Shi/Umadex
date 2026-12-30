import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { affinityRank, characters, RANK_MARK, shared, type Tree, treeScore } from '../lib/affinity.ts';
import { db } from '../data.ts';
import { Empty, Face, Page, Panel } from '../ui/bits.tsx';
import { Picker } from '../ui/Picker.tsx';

const LABEL = ['Trainee', 'Parent 1', 'Parent 2', 'Grandparent 1A', 'Grandparent 1B', 'Grandparent 2A', 'Grandparent 2B'];
/** Slots that cannot share a character with this one. */
const CLASH = [[1, 2, 3, 4, 5, 6], [0, 2, 3, 4], [0, 1, 5, 6], [0, 1, 4], [0, 1, 3], [0, 2, 6], [0, 2, 5]];

export default function Affinity() {
  const [params, setParams] = useSearchParams();
  const tree = useMemo(() => { const g = (params.get('tree') ?? params.get('t') ?? '').split(',').map(Number); return Array.from({ length: 7 }, (_, i) => g[i] || 0) as Tree; }, [params]);
  const [pick, setPick] = useState<number | null>(null);
  const chars = useMemo(characters, []);
  const by = useMemo(() => new Map(chars.map((c) => [c.id, c])), [chars]);
  const { parts, total } = treeScore(tree);
  const pts = [total, parts.p1, parts.p2, parts.a, parts.b, parts.c, parts.d];
  const set = (i: number, ch: number) => { const t = [...tree] as Tree; t[i] = ch; setParams({ tree: t.join(',') }, { replace: true }); };
  const options = (i: number) => chars.filter((c) => !CLASH[i].some((j) => tree[j] === c.id)).map((c) => { const t = [...tree] as Tree; t[i] = c.id; return { ...c, gain: treeScore(t).total }; }).sort((a, b) => b.gain - a.gain || a.name.localeCompare(b.name));
  /** Greedy fill: best parents as a pair first, then each grandparent on its own. */
  const fill = () => {
    const t = [...tree] as Tree;
    if (!t[0]) return;
    const c1 = t[1] ? [t[1]] : chars.map((c) => c.id);
    const c2 = t[2] ? [t[2]] : chars.map((c) => c.id);
    let best = -1;
    for (const a of c1) for (const b of c2) {
      if (a === b || a === t[0] || b === t[0]) continue;
      const v = shared(t[0], a) + shared(t[0], b) + shared(a, b);
      if (v > best) { best = v; t[1] = a; t[2] = b; }
    }
    for (const [i, p] of [[3, 1], [4, 1], [5, 2], [6, 2]]) {
      if (t[i]) continue;
      const free = chars.filter((c) => !CLASH[i].some((j) => t[j] === c.id)).map((c) => [c.id, shared(t[0], t[p], c.id)]).sort((a, b) => b[1] - a[1])[0];
      if (free) t[i] = free[0];
    }
    setParams({ tree: t.join(',') }, { replace: true });
  };
  const node = (i: number) => {
    const c = by.get(tree[i]);
    return <button key={i} type="button" className="node" onClick={() => setPick(i)}>{c ? <Face src={`chara/${c.id}`} size={44} /> : null}<span className="mini-text"><small>{LABEL[i]}</small><b>{c?.name ?? 'Choose'}</b></span>{c && i > 0 && <span className="pts">{pts[i]}</span>}</button>;
  };
  return (
    <Page title="Affinity" note={`Shared G1 wins add more in game and are not counted here. ○ starts at ${db.affinity.ranks[1][0]} points, ◎ at ${db.affinity.ranks[2][0]}.`}
      tools={<><button type="button" className="btn" disabled={!tree[0]} onClick={fill}>Fill Empty Slots</button><button type="button" className="btn ghost" onClick={() => setParams({})}>Clear</button></>}>
      <Panel>
        <div className="tree">
          <div className="tree-col">{node(0)}<div className="aff-sum"><span className="aff-total">{total} {RANK_MARK[affinityRank(total)]}</span><small>Between Parents: {parts.pp}</small></div></div>
          <div className="tree-col parents">{node(1)}{node(2)}</div>
          <div className="tree-col">{node(3)}{node(4)}{node(5)}{node(6)}</div>
        </div>
      </Panel>
      {tree[0] > 0 && <Panel title={`${by.get(tree[0])?.name} Pairs`}>
        <div className="minis">{chars.filter((c) => c.id !== tree[0]).map((c) => ({ ...c, p: shared(tree[0], c.id) })).sort((a, b) => b.p - a.p).map((c) => <button key={c.id} type="button" className="mini" disabled={tree.includes(c.id)} onClick={() => set(!tree[1] ? 1 : 2, c.id)}><Face src={`chara/${c.id}`} size={40} /><span className="mini-text"><b>{c.name}</b></span><span className="mini-note">{c.p}</span></button>)}</div>
      </Panel>}
      {!tree[0] && <Empty>Choose a trainee to start.</Empty>}
      {pick !== null && <Picker title={LABEL[pick]} kind="trainee" filterId={(c) => db.trainees.find((t) => t.ch === c.id)!.id} items={options(pick)} name={(c) => c.name} text={(c) => c.name} onClose={() => setPick(null)} onPick={(c) => set(pick, c.id)} render={(c) => <><Face src={`chara/${c.id}`} size={40} /><b>{c.name}</b>{pick > 0 && <span className="tag">Total {c.gain}</span>}</>} />}
    </Page>
  );
}
