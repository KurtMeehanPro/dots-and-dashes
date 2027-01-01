'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {create} = require('../scripts/interaction.js');
const {encode} = require('../scripts/morse.js');

function fixture(options = {}) {
  let time = 0;
  const events = [], pending = new Map();
  const clock = {
    now: () => time,
    set(fn, ms) { pending.set(fn, time + ms); return fn; },
    clear(fn) { pending.delete(fn); }
  };
  function at(ms, flush = true) {
    time = ms;
    if (flush) for (const [fn, due] of pending) {
      if (due <= time) { pending.delete(fn); fn(); }
    }
  }
  const api = create({clock, onEvent: e => events.push(e), ...options});
  return {api, at, events, pending};
}

test('manual thresholds include exact deadlines even before a delayed timer', () => {
  const {api, at, events} = fixture();
  assert.equal(api.release(), false);
  api.press();
  assert.equal(api.press(), false);
  at(199); api.release();
  at(398); api.press();
  at(598); api.release();
  at(798, false); api.press();
  at(900); api.release();
  at(1400, false); api.press();
  assert.deepEqual(events.filter(e => e.type === 'character').map(e => [e.atMs, e.labels]),
    [[798, ['A']], [1100, ['E']]]);
  assert.deepEqual(events.slice(-2).map(e => [e.type, e.atMs]), [['word', 1400], ['markStart', 1400]]);
  api.stop();
  assert.equal(api.release(), false);
});

test('manual speed, unknown code, late gap and pending cancellation', () => {
  const {api, at, events} = fixture({speed: 0.5});
  for (let i = 0; i < 6; i++) {
    api.press(); at(i * 500 + 400); api.release(); at(i * 500 + 500);
  }
  at(5000);
  const chars = events.filter(e => e.type === 'character');
  assert.deepEqual(chars.map(e => [e.code, e.labels]), [['------', []]]);
  assert.equal(events.at(-1).type, 'word');
  api.press(); at(5300); api.release();
  assert.equal(events.at(-1).mark, '.');
  api.stop(); at(9000);
  assert.equal(events.at(-1).type, 'stop');
});

test('AN E plays all edges in order at three speeds even after one late wakeup', () => {
  for (const speed of [1, 0.5, 0.25]) {
    const {api, at, events, pending} = fixture({speed});
    api.play(encode('AN E').words);
    assert.equal(api.press(), false);
    at(10000);
    assert.deepEqual(events.map(e => [e.type, e.atMs * speed]), [
      ['markStart',0], ['markEnd',100], ['markStart',200], ['markEnd',500], ['character',500],
      ['markStart',800], ['markEnd',1100], ['markStart',1200], ['markEnd',1300],
      ['character',1300], ['word',1300], ['markStart',2000], ['markEnd',2100],
      ['character',2100], ['end',2100]
    ]);
    assert.deepEqual(events.filter(e => e.type === 'character').map(e => e.labels[0]), ['A','N','E']);
    assert.equal(api.isPlaying(), false);
    assert.equal(pending.size, 0);
  }
});

test('stop, replay from a snapshot, stale callbacks and speed changes', () => {
  const {api, at, events, pending} = fixture();
  const words = encode('T').words;
  assert.equal(api.replay(), false);
  api.play(words);
  words[0][0] = '.';
  const stale = [...pending.keys()][0];
  at(50); api.stop(); api.stop(); api.setSpeed(0.25);
  api.replay(); stale();
  at(1249);
  assert.deepEqual(events.map(e => e.type), ['markStart','stop','markStart']);
  at(1250);
  assert.equal(events.at(-2).code, '-');
  assert.equal(events.at(-1).type, 'end');
  api.replay(); api.setSpeed(1);
  assert.equal(api.isPlaying(), false);
  api.dispose();
  assert.equal(api.replay(), false);
  assert.equal(api.press(), false);
});

function audioFixture() {
  const calls = [];
  class Audio {
    state = 'running';
    currentTime = 10;
    createGain() {
      return {connect() {}, gain: {setValueAtTime() {}, linearRampToValueAtTime(v, t) {
        if (!v) calls.push(t);
      }}};
    }
    createOscillator() {
      return {frequency: {}, connect() {}, start() {}, disconnect() { calls.push('disconnect'); },
        stop(t) { calls.push(t ?? 'quiet'); }};
    }
    async close() {}
  }
  return {Audio, calls};
}

test('audio uses the actual mark intervals and stops immediately on mute', () => {
  const {Audio, calls} = audioFixture();
  const {api, at} = fixture({Audio});
  api.play([['.-']]);
  assert.deepEqual(calls, [10.1, 10.5, 10.5]);
  at(150); api.setMuted(true);
  assert.deepEqual(calls.slice(-2), ['quiet', 'disconnect']);
  assert.equal(api.isPlaying(), true);
  api.setMuted(false);
  assert.deepEqual(calls.slice(-2), [10.35, 10.35]);
  api.dispose();
  assert.deepEqual(calls.slice(-2), ['quiet', 'disconnect']);
});

test('late audio resume cannot sound a canceled press', async () => {
  let resume, count = 0;
  class Audio {
    state = 'suspended';
    resume() { return new Promise(resolve => { resume = resolve; }); }
    createGain() { count++; }
    async close() {}
  }
  const {api} = fixture({Audio});
  api.press(); api.stop(); resume();
  await Promise.resolve();
  assert.equal(count, 0);
  api.dispose();
});

test('the presentation tail leaves the audio release and ITU gaps on their original deadlines', () => {
  for (const speed of [1, 0.5, 0.25]) {
    const {Audio, calls} = audioFixture();
    const {api, at, events, pending} = fixture({Audio, speed, tailMs: 500});
    const end = 2100 / speed;
    api.play(encode('AN E').words);
    at(end + 499); // One late wakeup must not start another 500 ms wait.
    assert.deepEqual(calls, [100, 500, 1100, 1300, 2100, 2100].map(t => 10 + t / speed / 1000));
    assert.deepEqual(events.slice(-3).map(e => [e.type, e.atMs]),
      [['markEnd', end], ['character', end], ['tail', end]]);
    assert.deepEqual([...pending.values()], [end + 500]);
    at(end + 500);
    assert.equal(events.at(-1).type, 'end');
    assert.equal(events.at(-1).atMs, end + 500);
    assert.equal(pending.size, 0);
  }
});

test('a queued tail callback cannot stop a replay or complete a canceled job', () => {
  const {api, at, events, pending} = fixture({tailMs: 500});
  api.play(encode('E').words); at(100);
  const [old] = pending.keys();
  api.replay(); old();
  assert.equal(events.at(-1).type, 'markStart');
  at(200);
  const [current] = pending.keys();
  api.stop(); current(); at(1000);
  assert.deepEqual(events.filter(e => ['stop', 'end'].includes(e.type)).map(e => e.type), ['stop', 'stop']);
  assert.equal(pending.size, 0);
});
