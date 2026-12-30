import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DB, Skill, Support } from '../src/data.ts';
import { locations, named } from '../src/lib/conditions.ts';

// The store expects a browser.
Object.assign(globalThis, { window: { addEventListener() {} } });
const { atLb, parseCollection, swapped, viewLb } = await import('../src/lib/store.ts');

const load = (n: string) => JSON.parse(readFileSync(new URL(`../public/data/${n}.json`, import.meta.url), 'utf8'));
const skills: Skill[] = load('skills');
const supports: Support[] = load('supports');
const rewards: DB['rewards'] = load('rewards');
const known = new Set(supports.map((s) => s.id));
const nameOf = (id: number) => skills.find((s) => s.id === id)!.n;

test('every SSR leads to a gold skill', () => {
  assert.deepEqual(supports.filter((s) => s.r === 3 && !rewards.cards[s.id]?.gold?.length).map((s) => s.id), []);
});

test('third chain events that roll keep every outcome', () => {
  const odds = (id: number) => { const [g, o] = Object.entries(rewards.cards[id].odds!)[0]; return { gold: nameOf(+g), lv: [...o.lv].sort(), or: o.or.map(([i, l]) => `${nameOf(i)} +${l}`) }; };
  assert.deepEqual(odds(30010), { gold: 'Speed Star', lv: [1, 3], or: ['Prepared to Pass +1'] });
  assert.deepEqual(odds(30018), { gold: 'Beeline Burst', lv: [1, 3], or: ['Straightaway Adept +1'] });
  const ake = odds(30040);
  assert.equal(ake.gold, 'Sixth Sense');
  assert.deepEqual([ake.lv, ake.or], [[3], ['Dodging Danger +3']]);
});

test('Supoka exports import with their limit breaks', () => {
  const file = { source: 'supoka', dumped_at: '2026-12-26T22:45:36', count: 3, cards: [
    { support_card_id: 10001, level: 35, limit_break_count: 4, max_level: 40, rarity: 1, chara_name: 'Special Week', title: '[Tracen Academy]' },
    { support_card_id: 30028, level: 30, limit_break_count: 0, max_level: 30, rarity: 3, chara_name: 'Kitasan Black', title: '[Fire at My Heels]' },
    { support_card_id: 39999, level: 1, limit_break_count: 2, max_level: 30, rarity: 3, chara_name: '?', title: '[?]' },
  ] };
  assert.deepEqual(parseCollection(JSON.stringify(file), known), { owned: { 10001: 4, 30028: 0 }, unknown: 1, format: 'supoka', at: '2026-12-26T22:45:36' });
});

test('atLb forces a limit break only while it runs', () => {
  const before = viewLb(30028);
  assert.equal(atLb(1, () => viewLb(30028)), 1);
  assert.equal(viewLb(30028), before);
  assert.throws(() => atLb(2, () => { throw new Error('x'); }));
  assert.equal(viewLb(30028), before);
});

test('filters read what a skill names outright', () => {
  const by = (n: string) => skills.find((s) => s.n === n && !s.from)!;
  assert.deepEqual(named(by('Prepared to Pass'), 'running_style'), [2]);
  assert.deepEqual(named(by('Homestretch Haste'), 'running_style'), []);
  assert.ok(locations(by('Homestretch Haste')).length > 0);
});

test('moving a card trades places with whatever is in the other slot', () => {
  const deck = ['a', 'b', null];
  assert.deepEqual(swapped(deck, 0, 1), ['b', 'a', null]);
  assert.deepEqual(swapped(deck, 0, 2), [null, 'b', 'a']);
  assert.deepEqual(deck, ['a', 'b', null]);
});
