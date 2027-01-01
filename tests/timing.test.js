'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require.resolve('../scripts/timing.js');
const {buildTimeline, unitMs} = require('../scripts/timing.js');

test('A T / I has one gap at each boundary and no outer silence', () => {
  const t = buildTimeline([['.-', '-'], ['..']]);
  assert.equal(t.unitMs, 100);
  assert.equal(t.totalUnits, 21);
  assert.equal(t.durationMs, 2100);
  assert.deepEqual(t.segments.map(s => [s.kind, s.startMs, s.endMs]), [
    ['dot', 0, 100], ['symbolGap', 100, 200], ['dash', 200, 500],
    ['characterGap', 500, 800], ['dash', 800, 1100], ['wordGap', 1100, 1800],
    ['dot', 1800, 1900], ['symbolGap', 1900, 2000], ['dot', 2000, 2100]
  ]);
  assert.deepEqual(t.segments.map(s => [s.wordIndex, s.charIndex, s.symbolIndex]), [
    [0,0,0], [0,0,1], [0,0,1], [0,1,0], [0,1,0],
    [1,0,0], [1,0,0], [1,0,1], [1,0,1]
  ]);
});

test('three letters differ from one continuous distress signal', () => {
  const letters = buildTimeline([['...', '---', '...']]);
  assert.equal(letters.totalUnits, 27);
  assert.deepEqual(letters.segments.filter(s => s.kind === 'dash').map(s => s.startUnit), [8,12,16]);
  assert.equal(buildTimeline([['...---...']]).totalUnits, 23);
});

const paris = Object.freeze(['.--.', '.-', '.-.', '..', '...']);
test('PARIS starts recur every 50 units, ending at the last keyed edge', () => {
  for (const [speed, dot, period] of [[1, 60, 3000], [0.5, 120, 6000], [0.25, 240, 12000]]) {
    const t = buildTimeline([paris, paris], {wpm: 20, speed});
    assert.equal(t.unitMs, dot);
    assert.equal(t.segments.find(s => s.wordIndex === 1 && s.kind === 'dot').startMs, period);
    assert.equal(t.totalUnits, 93);
    assert.equal(t.durationMs, 93 * dot);
  }
});

test('fractional dot lengths do not accumulate rounding error', () => {
  const t = buildTimeline(Array(100).fill(paris), {wpm: 17});
  assert.equal(t.totalUnits, 4993);
  assert.equal(t.durationMs, 4993 * (1200 / 17));
  let end = 0;
  for (const s of t.segments) {
    assert.equal(s.startMs, end);
    assert.equal(s.endMs, (s.startUnit + s.units) * (1200 / 17));
    end = s.endMs;
  }
  assert.equal(end, t.durationMs);
});

test('empty words preserve source indices without inserting silence', () => {
  for (const words of [[], [[], []]]) {
    assert.deepEqual(buildTimeline(words), {unitMs: 100, totalUnits: 0, durationMs: 0, segments: []});
  }
  const t = buildTimeline([[], ['-'], [], [], ['.'], []]);
  assert.deepEqual(t.segments.map(s => [s.kind, s.wordIndex, s.units]),
    [['dash', 1, 3], ['wordGap', 4, 7], ['dot', 4, 1]]);
  assert.equal(t.durationMs, 1100);
});

test('reject malformed tokens, raw notation and invalid rates', () => {
  for (const words of [null, ['.-'], [[null]], [['']], [['. -']], [['/']], [['.\n']], [Array(1)]]) {
    assert.throws(() => buildTimeline(words), TypeError);
  }
  for (const wpm of [0, -1, NaN, Infinity, '12', Number.MIN_VALUE]) {
    assert.throws(() => unitMs({wpm}), RangeError);
  }
  for (const speed of [0, 0.75, 2, '1', NaN]) assert.throws(() => unitMs({speed}), RangeError);
  assert.throws(() => buildTimeline([['-']], {wpm: 1e-305}), RangeError);
});

test('classic browser script works without Node or a DOM', () => {
  const browser = {};
  vm.runInNewContext(fs.readFileSync(path, 'utf8'), browser);
  assert.equal(browser.MorseTiming.buildTimeline([['.-']], {speed: 0.25}).durationMs, 2000);
});
