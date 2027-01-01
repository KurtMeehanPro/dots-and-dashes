'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {encode, decode} = require('../scripts/share.js');

test('v1 keeps original spelling, periods, literal plus, slash and Unicode', () => {
  assert.equal(encode({text: 'A.B+C / D'}), '#dd1.20.A.B%2BC%20%2F%20D');
  for (const speed of [0.25, 0.5, 1]) for (const muted of [true, false]) {
    const value = {text: "Été 2%\nA+B / 'X'", speed, muted};
    assert.deepEqual(decode(encode(value)), value);
  }
});

test('rejects unknown settings, bad escapes, markup and appended instructions', () => {
  for (const hash of [null, '', '#dd2.20.E', '#dd1.30.E', '#dd1.22.E', '#dd1.20.',
    '#dd1.20.%', '#dd1.20.%C0%AF', '#dd1.20.%00', '#dd1.20.%3Cscript%3E',
    '#dd1.20.E&play=1', '#dd1.20.E#run', '#dd1.20.%61', '#dd1.20. ']) {
    assert.equal(decode(hash), null, String(hash));
  }
  for (const opts of [{text: 5}, {text: ''}, {text: '  '}, {text: '<x>'},
    {text: 'E', speed: '1'}, {text: 'E', muted: 1}]) assert.throws(() => encode(opts));
  assert.deepEqual(decode(encode({text: '%2E', autoplay: true})),
    {text: '%2E', speed: 1, muted: false});
});

test('bounds both raw and decoded lengths before translation', () => {
  const text = '‰'.repeat(250);
  assert.equal(decode(encode({text})).text, text);
  assert.throws(() => encode({text: text + 'A'}));
  assert.equal(decode('#dd1.20.' + 'E'.repeat(251)), null);
  assert.equal(decode('#dd1.20.' + '%20'.repeat(10000)), null);
});

test('classic scripts restore plain data silently and stop on pagehide', () => {
  const vm = require('node:vm'), fs = require('node:fs');
  const page = new EventTarget();
  let opened = 0, requests = 0;
  const scope = {
    addEventListener: page.addEventListener.bind(page),
    removeEventListener: page.removeEventListener.bind(page),
    AudioContext: class { constructor() { opened++; throw Error('unavailable'); } },
    fetch() { requests++; }
  };
  vm.createContext(scope);
  for (const name of ['morse', 'timing', 'share', 'interaction']) {
    const file = require.resolve('../scripts/' + name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), scope);
  }
  const value = scope.MorseShare.decode('#dd1.20.X');
  assert.equal(value.text, 'X');
  const events = [];
  const clock = {now: () => 0, set() {}, clear() {}};
  const api = scope.MorseInteraction.create({...value, clock, onEvent: e => events.push(e.type)});
  assert.equal(opened, 0);
  assert.deepEqual(events, []);
  api.play(scope.Morse.encode(value.text).words);
  page.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(events, ['markStart', 'stop']);
  assert.equal(api.isPlaying(), false);
  assert.equal(opened, 1);
  assert.equal(requests, 0);
  api.dispose();
});
