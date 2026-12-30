import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DB, RewardEntry } from '../src/data.ts';
import { branches, fold, isFolded, span } from '../src/lib/rewards.ts';

const rewards: DB['rewards'] = JSON.parse(readFileSync(new URL('../public/data/rewards.json', import.meta.url), 'utf8'));
const text = (e: RewardEntry[]) => fold(e).map((f) => `${f.skill ?? (f.stats.length ? f.stats.join('') : f.label)} ${f.value}`.trim());

test('ranges read smallest first', () => {
  assert.equal(span(5, 5), '+5');
  assert.equal(span(5, 10), '+5–10');
  assert.equal(span(-20, -5), '-5–20');
  assert.equal(span(-10, 20), '-10/+20');
});

test('rolls fold into one list with ranges', () => {
  const e: RewardEntry[] = [['or', '90%'], ['sp', '+10'], ['pt', '+20'], ['or', '10%'], ['sp', '+5']];
  assert.equal(branches(e).length, 2);
  assert.deepEqual(text(e), ['0 +5–10', 'SP +20']);
  assert.ok(isFolded(e));
});

test('equal stats merge, and the order is fixed', () => {
  assert.deepEqual(text([['bo', '+5'], ['sk', '+1', 200512], ['pt', '+15'], ['st', '+10'], ['sp', '+10']]), ['01 +10', '200512 +1', 'SP +15', 'Friendship +5']);
  assert.deepEqual(text(['sp', 'st', 'po', 'gu', 'in'].map((c): RewardEntry => [c, '+3'])), ['All Stats +3']);
  assert.ok(!isFolded([['sp', '+5']]));
});

test('every known reward folds into something', () => {
  for (const [id, list] of Object.entries(rewards.ev)) for (const e of list) if (e.length) assert.ok(fold(e).length, id);
});
