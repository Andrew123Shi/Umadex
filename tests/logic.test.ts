import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Course, DB, GameEvent, Skill, Support } from '../src/data.ts';
import { describeClause, fxInfo, isPassive, lowerTiers, parseCondition, skillZones, SKILL_FX, zonesFor } from '../src/lib/conditions.ts';
import { baseEffects, describeUnique, effectsAt, FX, onScale, uniqueIsModelled } from '../src/lib/effects.ts';
import { blueWisdom, crystals, NO_GRAND, treeBonus, wisdomOdds, type Grand } from '../src/lib/grandmasters.ts';
import { paretoFront } from '../src/lib/pareto.ts';
import { nameRank, search } from '../src/lib/search.ts';
import { cardValue, DEFAULT_MODEL, expectedTurn, facilityBase, halve, NO_BONUS, placement, placementOf, simulate, type TrainingSetup } from '../src/lib/training.ts';

const load = (n: string) => JSON.parse(readFileSync(new URL(`../public/data/${n}.json`, import.meta.url), 'utf8'));
const skills: Skill[] = load('skills');
const supports: Support[] = load('supports');
const courses: Course[] = load('courses');
const scenarios: DB['scenarios'] = load('scenarios');
const names = load('meta').effectNames;
const kitasan = supports.find((s) => s.id === 30028)!;
const ura = scenarios.list.find((s) => s.id === 1)!;
const setup: TrainingSetup = {
  scenario: ura, fail: scenarios.fail, levels: [1, 1, 1, 1, 1], growth: [0, 0, 0, 0, 0], mood: 0, energy: 100, extras: 0,
  fans: 0, speedSkills: 0, bonus: NO_BONUS,
};

test('every condition in the game parses and has a description', () => {
  const unknown = new Set<string>();
  for (const s of skills)
    for (const t of s.tr)
      for (const cond of [t.if, t.pre])
        for (const alt of parseCondition(cond))
          for (const c of alt) if (!c.op || !describeClause(c)) unknown.add(`${c.key}${c.op}${c.val}`);
  assert.deepEqual([...unknown], []);
});

test('every skill effect type has a name', () => {
  const missing = new Set(skills.flatMap((s) => s.tr.flatMap((t) => t.fx.map((f) => f.t))).filter((t) => !SKILL_FX[t]));
  assert.deepEqual([...missing], []);
  for (const { n } of Object.values(SKILL_FX)) assert.ok(n.split(' ').every((w) => w === 'of' || /^[A-Z]/.test(w)), n);
  assert.equal(fxInfo(27).f(0.35), '+0.35 m/s');
  assert.equal(fxInfo(9).f(0.055), '+5.5%');
  assert.equal(fxInfo(1).f(60), '+60');
});

test('support effects interpolate between breakpoints', () => {
  const at = (lv: number, type: number) => baseEffects(kitasan, lv).get(type) ?? 0;
  assert.equal(at(30, 1), 20);
  assert.equal(at(45, 1), 25);
  assert.equal(at(50, 1), 25);
  assert.equal(at(40, 1), 23); // 20 -> 25 over Lv30..45
  assert.equal(at(5, 8), 0); // locked until Lv10
  assert.equal(at(50, 19), 80);
  const full = effectsAt(kitasan, 50);
  assert.equal(full.get(19), 116); // (100 + 80) x 1.20 - 100: specialty multiplies with the unique
  assert.equal(full.get(8), 15);
});

test('every unique effect has a description', () => {
  for (const s of supports) for (const f of s.uq?.fx ?? []) assert.ok(describeUnique(f, names), `${s.id} type ${f[0]}`);
});

test('training math', () => {
  const solo = simulate(0, [], [], setup);
  assert.deepEqual(solo.stats, [11, 0, 6, 0, 0]);
  assert.equal(solo.fail, 0);
  const d = { card: kitasan, lb: 4, bond: 100 };
  const r = simulate(0, [d], [d], setup);
  assert.equal(r.rainbow, 1);
  // 11 x 1.15 training x 1.05 support x 1.25 friendship = 16.6
  assert.equal(r.stats[0], 16);
  assert.equal(simulate(0, [{ ...d, bond: 79 }], [d], setup).rainbow, 0);
  assert.ok(simulate(0, [], [], { ...setup, energy: 30 }).fail > 30);
});

test('placement and expectation are probabilities', () => {
  const p = placement(kitasan, 100);
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9);
  assert.ok(Math.abs(p[0] - 200 / 650) < 1e-9);
  const deck = supports.filter((s) => s.r === 3 && s.k < 5).slice(0, 6).map((card) => ({ card, lb: 4, bond: 100 }));
  for (const e of expectedTurn(deck, setup)) assert.ok(e.rainbow >= 0 && e.rainbow <= 1 && Number.isFinite(e.total));
});

test('limit breaks never make a card worse in the value model', () => {
  const bad: string[] = [];
  for (const s of supports) {
    const v = [0, 1, 2, 3, 4].map((lb) => cardValue(s, lb, DEFAULT_MODEL, ura, scenarios.fail).total);
    assert.ok(v.every(Number.isFinite), String(s.id));
    for (let i = 1; i < 5; i++) if (v[i] < v[i - 1] - 8) bad.push(`${s.n} ${s.id} LB${i}: ${v[i - 1].toFixed(0)} -> ${v[i].toFixed(0)}`);
  }
  assert.deepEqual(bad, []);
  console.log('uniques not modelled:', supports.filter((s) => !uniqueIsModelled(s)).map((s) => `${s.n} ${s.id}`).join(', '));
});

test('course zones stay on the course', () => {
  const tokyo = courses.find((c) => c.tn === 'Tokyo' && c.d === 2400 && c.gd === 1)!;
  for (const c of courses) for (const s of skills) for (const [a, b] of skillZones(s, c) ?? []) assert.ok(a >= 0 && b <= c.d + 0.01 && b > a, `${s.n} on ${c.id}`);
  assert.deepEqual(zonesFor('phase_random==1', tokyo)!.map((z) => z.map(Math.round)), [[400, 1600]]);
  assert.equal(zonesFor('distance_type==1', tokyo), null);
  assert.equal(zonesFor('track_id==10005', tokyo), null);
  assert.ok(skills.some(isPassive));
});

const card = (id: number) => supports.find((s) => s.id === id)!;
const gm = scenarios.list.find((s) => s.id === 5)!;
const uq = (id: number, type: number, ctx: object) => {
  const on = effectsAt(card(id), 50, ctx).get(type) ?? 0;
  const off = effectsAt(card(id), 50, { ...ctx, on: false }).get(type) ?? 0;
  return type === 1 || type === 19 ? Math.round((((100 + on) / (100 + off)) * 100 - 100) * 10) / 10 : on - off;
};

test('every unique on Global is modelled', () => {
  assert.deepEqual(supports.filter((s) => !uniqueIsModelled(s)).map((s) => s.id), []);
});

test('special uniques follow their conditions', () => {
  // 101: two effects from a friendship threshold
  assert.equal(uq(30053, 3, { bond: 79 }), 0); assert.equal(uq(30053, 3, { bond: 80 }), 1); assert.equal(uq(30053, 30, { bond: 80 }), 1);
  assert.equal(uq(30082, 7, { bond: 99 }), 0); assert.equal(uq(30082, 7, { bond: 100 }), 3);
  // 102: only away from her specialty
  assert.equal(uq(30083, 8, { onSpecialty: true }), 0); assert.equal(uq(30083, 8, { onSpecialty: false }), 20); assert.equal(uq(30083, 8, { onSpecialty: false, bond: 60 }), 0);
  // 103: distinct card types, Pal and Group counted separately
  assert.equal(uq(30085, 8, { deck: [0, 1, 2, 3, 3, 3] }), 0); assert.equal(uq(30085, 8, { deck: [0, 1, 2, 5, 6, 6] }), 15);
  // 104: fans
  assert.equal(uq(30086, 8, { fans: 9999 }), 0); assert.equal(uq(30086, 8, { fans: 125000 }), 12); assert.equal(uq(30086, 8, { fans: 999999 }), 20);
  // 105: initial stats from the deck, herself included
  assert.equal(uq(30090, 9, { deck: [1, 0, 0, 5] }), 22); assert.equal(uq(30090, 10, { deck: [1, 0, 0, 5] }), 12); assert.equal(uq(30090, 13, { deck: [1, 0, 0, 5] }), 2);
  // 106: stacks, multiplying the base friendship bonus
  assert.equal(uq(30091, 1, { stacks: 0 }), 0); assert.equal(uq(30091, 1, { stacks: 2 }), 6); assert.equal(uq(30091, 1, { stacks: 9 }), 15);
  // 107: low energy
  assert.equal(uq(30094, 1, { energy: 100 }), 5); assert.equal(uq(30094, 1, { energy: 0 }), 15);
  // 108: maximum energy
  assert.equal(uq(30095, 8, { maxEnergy: 100 }), 5); assert.equal(uq(30095, 8, { maxEnergy: 104 }), 8); assert.equal(uq(30095, 8, { maxEnergy: 120 }), 20);
  // 109: deck friendship
  assert.equal(uq(30099, 8, { deckBond: 600 }), 20); assert.equal(uq(30099, 8, { deckBond: 59 }), 1);
  // 110: supports on the training, herself included
  assert.equal(uq(30102, 8, { partners: 0 }), 5); assert.equal(uq(30102, 8, { partners: 4 }), 25);
  // 111: facility level
  assert.equal(uq(30107, 8, { facility: 1 }), 5); assert.equal(uq(30107, 8, { facility: 5 }), 25);
  // 112: failure can vanish
  assert.equal(uq(30108, 112, {}), 20);
  // 113: friendship training only
  assert.equal(uq(30052, 28, { friendshipTraining: false }), 0); assert.equal(uq(30052, 28, { friendshipTraining: true }), 30);
  // 114: high energy
  assert.equal(uq(30115, 8, { energy: 100 }), 20); assert.equal(uq(30115, 8, { energy: 52 }), 10);
  // 115: deck-wide initial friendship
  assert.equal(uq(30146, 14, {}), 5);
  // 116: speed skills
  assert.equal(uq(30134, 8, { speedSkills: 2 }), 8); assert.equal(uq(30134, 8, { speedSkills: 9 }), 20);
});

test('uniques stay locked until their level and can be switched off', () => {
  assert.equal(effectsAt(kitasan, kitasan.uq!.lv - 1).get(19), baseEffects(kitasan, kitasan.uq!.lv - 1).get(19));
  const on = { card: kitasan, lb: 4, bond: 100 };
  assert.equal(placementOf(on)[0].toFixed(3), (216 / 666).toFixed(3));
  assert.equal(placementOf({ ...on, unique: false })[0].toFixed(3), (180 / 630).toFixed(3));
});

test('facility levels are complete and never fall', () => {
  for (const s of scenarios.list) for (let t = 0; t < 5; t++) for (let l = 2; l <= 5; l++) {
    const [a, b] = [facilityBase(s, t, l - 1), facilityBase(s, t, l)];
    for (let i = 0; i < 6; i++) assert.ok(b[i] >= a[i], `${s.n} ${t} Lv${l}`);
  }
  assert.deepEqual(facilityBase(gm, 0, 3), [12, 0, 3, 0, 0, 5, -21]);
});

const f = (s: number, c: number) => ({ s, c });
const grand = (x: Partial<Grand>): Grand => ({ ...NO_GRAND, ...x });
test('Insight Tree', () => {
  // The guide's own example: Power + SP of different colours becomes a Power Crystal, worth +4 Power and +1 SP.
  assert.deepEqual(treeBonus(grand({ frags: [f(2, 0), f(5, 1), ...Array(6).fill(null)] })), [0, 0, 4, 0, 0, 1]);
  // Eight red Speed: 8 fragments, then +2 for each of 4 Crystals, 2 merged Crystals and the Wisdom.
  const red = grand({ frags: Array(8).fill(f(0, 0)) });
  assert.equal(treeBonus(red)[0], 8 + 7 * 2);
  assert.equal(crystals(red)[6]?.c, 0);
  assert.deepEqual(wisdomOdds(red), [1, 0, 0]);
  assert.deepEqual(wisdomOdds(grand({ frags: [f(0, 0), f(0, 2), f(0, 2), f(0, 2), f(0, 1), f(0, 1), null, null] })), [0, 1, 0]);
  assert.deepEqual(wisdomOdds(grand({ frags: [f(0, 0), null, null, null, f(0, 2), null, null, null] })), [0.5, 0, 0.5]);
});

test('Grandmasters training', () => {
  const s = (g: Partial<Grand>, over: Partial<TrainingSetup> = {}): TrainingSetup => ({ ...setup, scenario: gm, bonus: { ...NO_BONUS, grand: grand(g) }, ...over });
  assert.deepEqual(simulate(0, [], [], s({})).stats, [10, 0, 3, 0, 0]);
  // (10 + 1) x 1.05 = 11.55
  assert.equal(simulate(0, [], [], s({ frags: [f(0, 0), ...Array(7).fill(null)], insight: [1, 0, 0] })).stats[0], 11);
  // A Stamina Fragment does nothing on Speed.
  assert.equal(simulate(0, [], [], s({ frags: [f(1, 0), ...Array(7).fill(null)] })).stats[1], 0);
  // Red: values past Lv5, Great mood, and her level counts at once. (15 x 1.2 = 18) x 1.05
  const red = simulate(0, [], [], s({ wisdom: 0 }));
  assert.equal(red.stats[0], 18); assert.equal(red.energy, -22);
  // Yellow: a Speed card below 80 friendship on Wit still does friendship training, a Pal does not.
  const low = { card: kitasan, lb: 4, bond: 0 };
  const pal = { card: supports.find((x) => x.k === 5 && x.r === 3)!, lb: 4, bond: 100 };
  assert.equal(simulate(4, [low, pal], [low, pal], s({ wisdom: 2 })).rainbow, 1);
  assert.equal(simulate(4, [low, pal], [low, pal], s({})).rainbow, 0);
  // Blue: a Speed card gives Speed 6, Power 2 and SP 20, plus the tree again for those stats.
  assert.deepEqual(blueWisdom(grand({ frags: [f(0, 0), ...Array(7).fill(null)] }), [0, 6]), [7, 0, 2, 0, 0, 20]);
  // Group cards need Pure Passion.
  const group = { card: supports.find((x) => x.k === 6 && x.r === 3)!, lb: 4, bond: 100 };
  assert.equal(simulate(1, [group], [group], s({})).rainbow, 0);
  assert.equal(simulate(1, [{ ...group, passion: true }], [group], s({})).rainbow, 1);
});

test('gains past 1200 are halved', () => {
  assert.equal(halve(0, 30), 30); assert.equal(halve(1200, 31), 15); assert.equal(halve(1190, 30), 20);
  assert.equal(simulate(0, [], [], { ...setup, current: [1200, 0, 0, 0, 0] }).stats[0], 5);
});

test('exact ties stay on the Pareto frontier', () => {
  const p = [{ id: 1, x: 5, y: 1 }, { id: 2, x: 3, y: 3 }, { id: 3, x: 3, y: 3 }, { id: 4, x: 3, y: 2 }, { id: 5, x: 1, y: 3 }, { id: 6, x: 0, y: 9 }];
  assert.deepEqual([...paretoFront(p, 1, 1)].sort(), [1, 2, 3, 6]);
  assert.deepEqual([...paretoFront(p, -1, 1)], [6]);
});

test('total cost counts every version that has to be bought first', () => {
  const total = (n: string) => {
    const s = skills.find((x) => x.n === n && !x.from)!;
    return [s, ...lowerTiers(s, skills.filter((x) => x.r <= 2 && x.g === s.g))].reduce((t, x) => t + x.sp!, 0);
  };
  const own = (n: string) => skills.find((x) => x.n === n && !x.from)!.sp!;
  assert.equal(total('Strong Steps'), own('Strong Steps') + own('Solid Steps'));
  assert.equal(total('Solid Steps'), own('Solid Steps'));
  assert.equal(total('Right-Handed Demon'), 90 + 110 + 130);
  // Two versions on the same tier would be counted twice.
  for (const s of skills) { const l = lowerTiers(s, skills.filter((x) => x.r <= 2 && x.g === s.g)).map((x) => x.gr); assert.equal(new Set(l).size, l.length, s.n); }
});

test('searches put name matches first', () => {
  const l = ['Swinging Maestro', 'Corner Recovery ○', 'Corner Adept ○', 'Professor of Curvature'].map((n) => ({ n, d: n.startsWith('Prof') ? 'Better than corner adept' : 'corner' }));
  const find = (q: string) => search(l, q, (x) => x.n, (x) => x.d).map((x) => x.n);
  assert.deepEqual(find('corner adept'), ['Corner Adept ○', 'Professor of Curvature']);
  assert.deepEqual(find('corner'), ['Corner Recovery ○', 'Corner Adept ○', 'Swinging Maestro', 'Professor of Curvature']);
  assert.deepEqual(find(''), l.map((x) => x.n));
  assert.ok(nameRank('Kitasan Black', 'black') < nameRank('Blackboard Notes on Kitasan', 'kitasan black'));
});

test('an entry with several names ranks by its best', () => {
  const l = [{ n: ['Talking to Light Hello'], d: '' }, { n: ['A Stroll', 'Light Hello'], d: '' }];
  assert.deepEqual(search(l, 'light hello', (x) => x.n, (x) => x.d).map((x) => x.n[0]), ['A Stroll', 'Talking to Light Hello']);
});

test('the stat scale keeps every value apart', () => {
  const top = (l: number[]) => Math.max(...supports.flatMap((s) => l.map((t) => effectsAt(s, [0, 40, 45, 50][s.r]).get(t) ?? 0)));
  const bonus: [number, number] = [1, top(FX.statBonus)];
  const init: [number, number] = [20, top(FX.initStat)];
  assert.equal(onScale(1, bonus), 0.5); assert.equal(onScale(bonus[1], bonus), 1);
  assert.equal(onScale(20, init), 0.5); assert.equal(onScale(init[1], init), 1);
  assert.ok(onScale(2, bonus) < onScale(3, bonus)); assert.ok(onScale(40, init) < onScale(55, init));
});

test('Pal events belong to the character, so every card of hers has them', () => {
  const ev = load('events') as GameEvent[];
  assert.equal(ev.filter((e) => e.o === 'sc' && e.k === 9008 && e.t !== 'A Hint for Growth').length, 12);
  assert.deepEqual(ev.filter((e) => e.k === 9008 && e.p).map((e) => e.p![0]).sort(), [1, 2, 3, 4, 5]);
});

test('almost every choice event has its rewards', () => {
  const ev = load('rewards').ev;
  const blank = (load('events') as GameEvent[]).filter((e) => e.ch && !(e.id in ev));
  assert.ok(blank.length <= 7, `${blank.length} unknown`);
});
