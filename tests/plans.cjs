'use strict';
const assert = require('node:assert/strict');
const { Plan: P, config, web, catalog } = require('../tools/check.cjs');
const start = '2028-02-28',
  days = 7;
assert.equal(P.dayFor(start), 1);
assert.equal(P.shiftDate(start, 1), '2028-02-29');
assert.equal(P.shiftDate(start, -59), '2027-12-31');
assert.equal(P.weekFor('2028-03-06', start), 2);
assert.throws(() => P.dayFor('2027-02-29'));
let count = 0;
for (const id of config.templates) {
  const p = P.validate(require(web('plans/' + id + '.json')));
  const backup = JSON.stringify(p);
  for (let i = -7; i < (p.weeks + 2) * days; i++)
    for (const extraSet of [false, true]) {
      const d = P.forDay(P.shiftDate(start, i), { start, extraSet }, p);
      assert.equal(d.week, Math.floor(i / 7) + 1);
      assert.equal(d.title, p.days[d.day - 1].title);
      assert.equal(
        d.minutes,
        d.sections.reduce((n, s) => n + s.minutes, 0)
      );
      const items = d.sections.flatMap((s) => s.items);
      assert.equal(new Set(items.map((it) => it.id)).size, items.length);
      assert(items.every((it) => it.name && it.sets >= 1 && it.sets <= 12 && it.dose));
      count++;
    }
  assert.equal(JSON.stringify(p), backup);
}
// Keep regression fixtures independent of the fork's schedule and template names.
const sample = () => ({
  format: 'openfitness/1',
  id: 'fixture',
  title: '示例',
  weeks: 2,
  description: '验证位置和自建动作',
  customExercises: [{ id: 'quietBreath', name: '坐姿呼吸', target: '放松', action: '自然呼吸' }],
  days: Array.from({ length: 7 }, () => ({
    kind: 'recovery',
    title: '日程',
    focus: '步行',
    sections: [
      {
        title: '热身',
        minutes: 2,
        items: [{ slotId: 'first', exerciseId: 'walk', sets: 1, seconds: 120 }],
      },
      {
        title: '放松',
        minutes: 2,
        items: [
          { slotId: 'middle', exerciseId: 'walk', sets: 1, seconds: 60 },
          { slotId: 'breathe', exerciseId: 'quietBreath', sets: 1, seconds: 60 },
        ],
      },
      {
        title: '收尾',
        minutes: 1,
        items: [{ slotId: 'last', exerciseId: 'quietBreath', sets: 1, seconds: 60 }],
      },
    ],
  })),
});
const home = sample();
home.weeks = 4;
home.progression = { fromWeek: 3, firstItems: 2 };
home.days[0].kind = 'strength';
home.days[0].sections[1].items = Array.from({ length: 5 }, (_, i) => ({
  slotId: 'row' + i,
  exerciseId: 'row',
  sets: 2,
  reps: [8, 12],
  rest: 75,
}));
P.validate(home);
const d = P.forDay(start, { start }, sample());
const pair = d.sections.flatMap((s) => s.items).filter((t) => t.move === 'walk');
assert.equal(pair.length, 2);
assert.notEqual(pair[0].id, pair[1].id);
assert.equal(d.sections[1].items[1].custom.name, '坐姿呼吸');
assert.equal(P.forDay(start, { start, extraSet: true }, home).workSets, 10);
assert.equal(P.forDay(P.shiftDate(start, 14), { start, extraSet: true }, home).workSets, 12);
const sampleItem = (p) => p.days[0].sections[0].items[0];
const invalid = [
  (p) => {
    p.format = 'other/1';
  },
  (p) => {
    p.profile = {};
  },
  (p) => {
    p.days.pop();
  },
  (p) => {
    p.weeks = 0;
  },
  (p) => {
    p.customExercises[0].id = 'walk';
  },
  (p) => {
    p.customExercises[0].motionId = 'external';
  },
  (p) => {
    p.title = '<b>title</b>';
  },
  (p) => {
    p.description = ' ';
  },
  (p) => {
    p.days[0].sections[2].items[0].slotId = sampleItem(p).slotId;
  },
  (p) => {
    sampleItem(p).seconds = 0;
  },
  (p) => {
    sampleItem(p).sets = 1.5;
  },
  (p) => {
    sampleItem(p).exerciseId = 'missing';
  },
  (p) => {
    sampleItem(p).slotId = 'constructor';
  },
  (p) => {
    sampleItem(p).reps = [8, 12];
  },
  (p) => {
    delete sampleItem(p).seconds;
    sampleItem(p).reps = [12, 8];
  },
  (p) => {
    sampleItem(p).rest = 901;
  },
  (p) => {
    p.days[0].sections[0].items = [];
  },
  (p) => {
    p.progression = { fromWeek: 5, firstItems: 1 };
  },
  (p) => {
    p.customExercises[0].id = '__proto__';
  },
  (p) => {
    p.days[0].sections[0].title = 'x\nx';
  },
];
for (const change of invalid) {
  const p = sample();
  change(p);
  assert.throws(() => P.validate(JSON.stringify(p)), undefined, String(change));
}
assert.throws(() => P.validate(' '.repeat(P.LIMIT + 1)));
assert.throws(() => P.validate('{"format":'));
assert.deepEqual(P.validate('\uFEFF' + JSON.stringify(sample())), sample());
const byDistance = sample();
delete sampleItem(byDistance).seconds;
sampleItem(byDistance).distanceM = 400;
assert.equal(P.forDay(start, { start }, P.validate(byDistance)).sections[0].items[0].dose, '400 米');
// Built-in text-only library entries must stay library entries, not personal custom moves.
const textPlan = require('../web/plan.js').create(require(web('plans/schema.json')), [
  ...catalog,
  { id: 'textOnly', name: '靠墙静蹲', target: '股四头肌', setup: '背靠墙', action: '屈膝静蹲' },
]);
const textSample = sample();
textSample.days[0].sections[0].items.push({
  slotId: 'textOnly',
  exerciseId: 'textOnly',
  sets: 2,
  reps: [10, 12],
  rest: 60,
});
const textDay = textPlan.forDay(start, { start }, textSample);
const textItem = textDay.sections[0].items.find((it) => it.move === 'textOnly');
assert.equal(textItem.custom, null);
assert.equal(textItem.source, null);
assert.equal(textItem.motionId, '');
assert.equal(textItem.name, '靠墙静蹲');
assert.equal(textDay.sections[1].items[1].custom.name, '坐姿呼吸');
assert.notEqual(textDay.sections[1].items[1].source, null);
console.log(
  'PASS ' +
    count +
    ' calendar cases, ' +
    (invalid.length + 2) +
    ' malformed or oversized inputs, optional progression, duplicate and text exercises.'
);
