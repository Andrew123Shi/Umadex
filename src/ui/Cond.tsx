import { Fragment } from 'react';
import type { Skill, SkillTrigger } from '../data.ts';
import { describeClause, fxInfo, isVacuous, parseCondition } from '../lib/conditions.ts';
import { cx } from './bits.tsx';

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The game's own condition. Each clause explains itself on hover. */
export const Raw = ({ text, line }: { text: string; line?: boolean }) => (
  <span className={cx('raw', line && 'line')}>
    {parseCondition(text).map((alt, i) => (
      <Fragment key={i}>
        {i > 0 && <small className="or">or</small>}
        <span className="raw-alt">{alt.map((c, j) => <code key={j} data-tip={isVacuous(c) ? 'Always true' : upper(describeClause(c) ?? c.key)}>{c.key}{c.op}{c.op && c.val}</code>)}</span>
      </Fragment>
    ))}
  </span>
);

export const FxList = ({ t }: { t: SkillTrigger }) => (
  <span className="fx-list">
    {t.fx.map((f, i) => <span key={i}>{fxInfo(f.t).n} <b>{fxInfo(f.t).f(f.v)}</b>{f.tg !== 1 ? (f.v < 0 ? ', rivals' : ', others too') : ''}{f.u > 1 ? ', scales' : ''}</span>)}
  </span>
);

/** How long it lasts. Skills that act all race are passive; an instant effect has nothing to show. */
export const durationOf = (t: SkillTrigger) => (t.dur > 0 ? `${t.dur}s` : t.dur < 0 ? 'Passive' : '');
/** What a trainee has to do before a skill evolves. */
export const EvoIf = ({ rules }: { rules: string[][] }) => (
  <div className="evo-if">{rules.map((alt, i) => <span key={i}>{rules.length > 1 ? `${i + 1}. ` : ''}{alt.join(' or ')}</span>)}</div>
);

/** Everything a skill does: numbered when it has more than one way to activate. */
export function Triggers({ s }: { s: Skill }) {
  const n = (i: number) => (s.tr.length > 1 ? ` ${i + 1}` : '');
  return (
    <div className="trigs">{s.tr.map((t, i) => (
      <dl key={i}>
        {t.pre && <><dt>Precondition{n(i)}</dt><dd><Raw text={t.pre} /></dd></>}
        <dt>Condition{n(i)}</dt><dd><Raw text={t.if} /></dd>
        <dt>Effect{n(i)}</dt><dd><FxList t={t} /></dd>
        {durationOf(t) && <><dt>Duration{n(i)}</dt><dd>{t.dur > 0 ? <b>{durationOf(t)}</b> : durationOf(t)}</dd></>}
      </dl>
    ))}</div>
  );
}
