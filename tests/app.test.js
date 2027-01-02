'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const read = name => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', name), 'utf8');
const html = read('index.html');

function page(hash = '', protocol = 'https:', prefill = '', renderTree = false, configure) {
  const controllers = [];
  let time = 0, tree, sounds = 0;
  const timers = new Map(), ids = {}, copied = [], traces = [], filters = [];
  function target() {
    const listeners = {};
    return {
      dataset: {}, classList: { toggle() {}, contains() { return false; } }, value: '', disabled: false, hidden: false, textContent: '',
      addEventListener(k, fn) { (listeners[k] ??= []).push(fn); },
      fire(k, e = {}) { for (const f of listeners[k] || []) f(e); },
      setAttribute(k, v) { this[k] = v; },
      before() {}, after() {}, prepend() {}, append() {}, contains(el) { return el === this; },
      getBoundingClientRect() { return {height: 46, bottom: 500}; },
      style: {setProperty(key, value) { this[key] = value; }},
      focus() { if (!this.disabled) w.document.activeElement = this; },
      select() { this.selected = true; }, scrollIntoView() {},
      set innerHTML(v) { throw Error('Unexpected HTML write'); }
    };
  }
  for (const [tag, id] of html.matchAll(/<[^>]+ id="([^"]+)"[^>]*>/g)) {
    assert.ok(!ids[id]);
    ids[id] = target();
    ids[id].hidden = tag.includes(' hidden');
    ids[id].disabled = tag.includes(' disabled');
  }
  ids.message.value = prefill;
  ids.speed.value = '1';
  const w = target();
  w.window = w;
  w.document = Object.assign(target(), {body: target(), getElementById: id => ids[id]});
  if (!renderTree) w.document.body.clientWidth = 390;
  ids.filter.parentElement = {offsetHeight: 106};
  ids.studio.closest = () => ({parentElement: w.document.body});
  w.location = { hash, protocol, origin: 'https://example.invalid', pathname: '/dots/' };
  w.navigator = { clipboard: { async writeText(s) { copied.push(s); } } };
  w.performance = { now: () => time };
  w.setTimeout = (fn, delay) => { timers.set(fn, time + delay); return fn; };
  w.clearTimeout = fn => timers.delete(fn);
  w.AudioContext = class { constructor() { sounds++; throw Error('silent fixture'); } };
  w.MorseTree = { mount(host, opts) {
    assert.equal(host, ids.tree);
    tree = opts;
    return {trace: code => traces.push(code), filter: value => filters.push(value), setSelectionEnabled() {}};
  }};
  if (renderTree) installSvg(w, ids);
  configure?.(w);
  vm.createContext(w, {codeGeneration: {strings: false, wasm: false}});
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    const file = src.split("?")[0];
    if (renderTree || file !== 'scripts/tree.js') vm.runInContext(read(file), w, {filename: file});
    if (file === 'scripts/interaction.js') {
      // Keep the real input and playback controllers so we can probe replay.
      const {create} = w.MorseInteraction;
      w.MorseInteraction = {create(options) {
        const controller = create(options);
        controllers.push(controller);
        return controller;
      }};
    }
  }
  function tick(ms) {
    time += ms;
    for (const [fn, at] of [...timers]) if (at <= time) { timers.delete(fn); fn(); }
  }
  function click(id) {
    assert.ok(!ids[id].disabled && !ids[id].hidden, id);
    return ids[id].onclick();
  }
  function type(s) { ids.message.value = s; ids.message.oninput(); }
  function tap(ms) {
    ids.key.onpointerdown({pointerId: 7, button: 0, isPrimary: true, preventDefault() {}});
    tick(ms);
    w.fire('pointerup', {pointerId: 7});
    ids.key.onlostpointercapture({pointerId: 7});
  }
  function navigate(hash) { w.location.hash = hash; w.fire('hashchange'); }
  return {w, ids, tick, click, type, tap, copied, traces, filters, tree, navigate, controllers, sounds: () => sounds};
}

for (const mode of ['timed', 'tree', 'typed']) {
  test(mode + ' composes, copies and restores without autoplay', async () => {
    const p = page();
    if (mode === 'timed') {
      p.tap(99); p.tick(100); p.tap(200); p.tick(200);
    } else if (mode === 'tree') {
      p.tree.onSelect('.-'); p.tick(499); assert.equal(p.ids.message.value, '');
      p.tick(1);
    } else p.type('A');
    assert.equal(p.ids.message.value, 'A');
    p.type(p.ids.message.value + ' T');
    p.ids.speed.value = '0.5'; p.ids.speed.onchange(); p.click('mute');
    await p.click('copy'); await p.click('share');
    assert.equal(p.copied[0], '.- / -');
    const q = page(new URL(p.copied[1]).hash);
    assert.equal(q.ids.message.value, 'A T');
    assert.equal(q.ids.notation.value, p.copied[0]);
    assert.equal(q.ids.speed.value, '0.5');
    assert.equal(q.ids.mute['aria-pressed'], 'true');
    assert.equal(q.ids.play.disabled, false);
    assert.equal(q.sounds(), 0);
    assert.equal(q.ids.stop.disabled, true);
  });
}

test('manual thresholds and words remain independent of playback speed', () => {
  const p = page();
  p.ids.speed.value = '0.25'; p.ids.speed.onchange();
  p.tap(199); p.tick(199); assert.equal(p.ids.message.value, '');
  p.tick(301); p.tap(200); p.tick(200);
  assert.equal(p.ids.message.value, 'E T');
  p.click('letters');
  assert.deepEqual(p.filters, ['letters']);
});

test('ambiguous, invalid and operator-only signals never append by accident', () => {
  const p = page();
  p.tree.onSelect('-..-'); p.tick(3000);
  assert.equal(p.ids.message.value, '');
  p.click('alt'); assert.equal(p.ids.message.value, '×');
  p.tree.onSelect('-.-'); p.tick(3000); p.click('add');
  p.tree.onSelect('........'); p.tick(3000);
  for (let i = 0; i < 6; i++) p.tap(300);
  p.tick(1000);
  assert.equal(p.ids.message.value, '×K');
});

for (const speed of [1, 0.5, 0.25]) {
  test('caption and hand edges, replay, stop, return at ' + speed, () => {
    const p = page(), u = 100 / speed;
    p.type('E T'); p.ids.speed.value = String(speed); p.ids.speed.onchange();
    p.click('send');
    assert.ok(p.ids.editor.hidden && p.ids.studio.hidden && !p.ids.bunker.hidden);
    assert.equal(p.sounds(), 0);
    p.click('play'); assert.equal(p.ids.hand.dataset.down, 'true');
    p.tick(u - 1); assert.equal(p.ids.caption.textContent, '');
    p.tick(1); assert.equal(p.ids.caption.textContent, 'E');
    assert.equal(p.ids.hand.dataset.down, 'false');
    p.tick(7 * u); assert.equal(p.ids.hand.dataset.down, 'true');
    p.tick(3 * u - 1); assert.equal(p.ids.caption.textContent, 'E');
    p.tick(1); assert.equal(p.ids.caption.textContent, 'E T');
    assert.equal(p.ids['play-label'].textContent, 'Replay');
    p.click('play'); p.tick(9 * u); p.click('stop'); p.tick(5000);
    assert.equal(p.ids.caption.textContent, 'E');
    assert.equal(p.ids.hand.dataset.down, 'false');
    p.click('back'); assert.equal(p.ids.message.value, 'E T');
    assert.equal(p.ids.speed.value, String(speed));
    p.click('play'); p.tick(8 * u); assert.equal(p.traces.at(-1), '-');
    p.w.fire('blur'); p.tick(5000); assert.equal(p.ids.stop.disabled, true);
  });
}

test('bad fragments, untrusted text and limit violations stay inert', () => {
  for (const h of ['#dd2.20.A', '#dd1.20.%3Ctag%3E', '#dd1.20.' + 'E'.repeat(251)]) {
    const p = page(h);
    assert.match(p.ids.status.textContent, /Invalid/);
    for (const text of ['A<tag>', 'A\u0000B', 'A'.repeat(251), '💡']) {
      p.type(text);
      assert.ok(p.ids.play.disabled && p.ids.send.disabled && p.ids.copy.disabled && p.ids.share.disabled);
      assert.equal(p.ids.notation.value, '');
    }
    assert.equal(p.sounds(), 0);
  }
});

test('late clipboard failure cannot replace a new validation warning', async () => {
  const p = page('', 'file:');
  p.type('SOS'); await p.click('share');
  assert.ok(p.copied[0].startsWith('#dd1.'));
  p.w.navigator.clipboard.writeText = async () => { throw Error('denied'); };
  const copy = p.click('copy'); p.type('<x>'); await copy;
  assert.ok(!p.ids.notation.selected);
  assert.match(p.ids.validation.textContent, /Unsupported/);
  p.type('A'); await p.click('copy'); assert.equal(p.ids.notation.selected, true);
});

test('Space key targets, cancellation and fresh playback after edit', () => {
  const p = page();
  const space = target => p.w.fire('keydown', {code: 'Space', target, preventDefault() {}});
  space(p.ids.message);
  assert.equal(p.sounds(), 0);
  space(p.ids.key); p.tick(150); p.w.fire('keyup', {code: 'Space'}); p.tick(200);
  assert.equal(p.ids.message.value, 'E');
  space(p.ids.key); p.w.fire('blur'); p.w.fire('keyup', {code: 'Space'}); p.tick(800);
  assert.equal(p.ids.message.value, 'E');
  p.click('play'); p.click('stop'); p.type('T'); p.click('play');
  assert.equal(p.traces.at(-1), '-');
  p.w.fire('keydown', {key: 'Escape'}); p.tick(800);
  assert.equal(p.ids.caption.textContent, '');
  assert.equal(p.ids.speed.disabled, false);
});

test('paired editor actions and transport order in both views', () => {
  const p = page();
  const section = id => html.split('<section id="' + id + '"')[1].split('</section>')[0];
  const controls = id => [...section(id).matchAll(/<(?:textarea|select|button) id="([^"]+)"/g)]
    .map(([, name]) => name).filter(name => !p.ids[name].hidden);
  assert.deepEqual(controls('editor'), ['message', 'clear', 'notation', 'copy']);
  assert.match(section('editor'), /id="notation"[^>]*\breadonly\b/);
  assert.match(section('transport'), /id="send"[^>]*aria-label="Send it, Sparks!"/);
  assert.match(section('transport'), /id="speed"[^>]*aria-label="Playback speed"/);
  assert.match(section('transport'), /<button id="spacebar"[^>]*aria-label="Spacebar"/);
  const common = ['play', 'stop', 'speed', 'mute'];
  assert.deepEqual(controls('transport'), [...common, 'spacebar', 'share', 'send']);
  p.type('SOS'); p.click('send');
  assert.deepEqual(controls('transport'), [...common, 'share', 'back']);
  p.click('back');
  assert.deepEqual(controls('transport'), [...common, 'spacebar', 'share', 'send']);
  assert.equal(p.ids.message.value, 'SOS');
  assert.equal(p.sounds(), 0);
});

test('single heading, Press key and handoff become usable with a complete message', () => {
  const p = page();
  assert.equal(html.match(/<h[1-6]\b/g).length, 1);
  assert.equal(html.match(/<button\b[^>]*aria-label="Play"/g).length, 1);
  assert.match(html, /<h1>Dots and Dashes<\/h1>/);
  assert.match(html, /id="key"[^>]*>Press<\/button>/);
  assert.match(html, /id="studio"[^>]*>\s*<header>\s*<h1>Dots and Dashes<\/h1>\s*<div id="filter"/);
  assert.doesNotMatch(html, /id="(?:dot|dash|undo|fit|less|more|reset|space)"/);
  assert.equal(p.ids.message.value, '');
  assert.equal(p.ids.send.disabled, true);
  p.type('   '); assert.equal(p.ids.send.disabled, true);
  p.type('S'); assert.equal(p.ids.send.disabled, false);
  p.tap(90); p.tick(199); assert.equal(p.ids.send.disabled, true);
  p.tick(1); assert.equal(p.ids.send.disabled, false);
  p.tree.onSelect('.'); p.tick(99); assert.equal(p.ids.send.disabled, true);
  p.tick(1); p.click('send');
  assert.equal(p.ids.message.value, 'SEE');
  assert.ok(p.ids.filter.hidden && p.ids.clear.hidden && p.ids.send.hidden);
  p.click('back'); p.click('clear');
  assert.equal(p.ids.send.disabled, true);
});

test('Space on the page is timed input without intercepting editing or other controls', () => {
  const p = page();
  const press = (target, extra = {}) => {
    let handled = false;
    p.w.fire('keydown', {code: 'Space', target, ...extra, preventDefault() { handled = true; }});
    return handled;
  };
  for (const id of ['message','notation','speed','filter','letters','play','spacebar','share','link']) {
    assert.equal(press(p.ids[id]), false);
  }
  const body = p.w.document.body;
  assert.equal(press(body, {altKey: true}), false);
  assert.equal(press(body, {isComposing: true}), false);
  assert.equal(press(body), true);
  p.tick(125); press(body, {repeat: true}); p.tick(100);
  p.w.fire('keyup', {code: 'Space'}); p.tick(200);
  assert.equal(p.ids.message.value, 'T');
  p.ids.key.onclick({detail: 0}); p.tick(200);
  assert.equal(p.ids.message.value, 'TE');
  p.click('send'); assert.equal(press(body), false);
});

test('canceled key, stale preview and view changes do not leak characters', () => {
  const p = page();
  p.ids.key.onpointerdown({pointerId: 3, button: 0, isPrimary: true, preventDefault() {}});
  p.w.fire('pointercancel', {pointerId: 3});
  p.w.fire('pointerup', {pointerId: 3}); p.tick(500);
  assert.equal(p.ids.message.value, '');
  p.tree.onSelect('...'); p.tick(100); p.type('E'); p.tick(1000);
  assert.equal(p.ids.message.value, 'E');
  p.click('play'); p.tick(100); assert.ok(p.ids.send.disabled);
  p.tick(500); p.click('send');
  assert.equal(p.ids.caption.textContent, '');
  p.click('play'); p.tick(100);
  assert.equal(p.ids.caption.textContent, 'E');
  p.click('back'); p.click('send');
  assert.equal(p.ids.caption.textContent, '');
  assert.equal(p.ids.stop.disabled, true);
});

test('changing the link during playback stops it and restores the new greeting silently', () => {
  const p = page();
  p.type('T'); p.click('send'); p.click('play');
  p.navigate(p.w.MorseShare.encode({text: 'E', speed: 0.5})); p.tick(6000);
  assert.equal(p.ids.message.value, 'E');
  assert.equal(p.ids.speed.value, '0.5');
  assert.ok(p.ids.stop.disabled && p.ids.bunker.hidden);
  assert.equal(p.ids.hand.dataset.down, 'false');
  assert.equal(p.sounds(), 1);
});

test('Clear resets filter, text, selection and pending input without changing playback settings', () => {
  const p = page();
  assert.equal(p.tree.pressKey, p.ids.key);
  assert.equal(p.ids.filter.hidden, false);
  p.ids.speed.value = '0.25'; p.ids.speed.onchange(); p.click('mute');
  for (const name of ['letters', 'figures', 'signs']) {
    p.click(name);
    assert.equal(p.filters.at(-1), name);
    assert.equal(p.ids[name]['aria-pressed'], 'true');
    assert.equal(p.ids.all['aria-pressed'], 'false');
    p.click('clear');
    assert.equal(p.ids.all['aria-pressed'], 'true');
    assert.equal(p.filters.at(-1), 'all');
  }
  p.type('A'); p.tree.onSelect('-..-'); p.tick(1500);
  assert.ok(!p.ids.add.hidden && !p.ids.alt.hidden);
  p.click('clear');
  assert.ok(p.ids.add.hidden && p.ids.alt.hidden && !p.ids.key.disabled);
  p.tap(80); p.click('clear'); p.tick(600);
  p.tree.onSelect('...'); p.tick(80); p.click('clear'); p.tick(800);
  assert.equal(p.ids.message.value, '');
  assert.equal(p.ids.notation.value, '');
  assert.equal(p.traces.at(-1), '');
  assert.ok(p.ids.send.disabled && p.ids.clear.disabled);
  assert.equal(p.ids.speed.value, '0.25');
  assert.equal(p.ids.mute['aria-pressed'], 'true');
});

test('only Press accepts pointer timing and subsequent pointer clicks cannot duplicate it', () => {
  const p = page();
  for (const id of ['tree','studio','all','letters','message','editor']) {
    const other = p.ids[id];
    const e = {pointerId: 7, target: other, button: 0, isPrimary: true, preventDefault() { assert.fail(); }};
    other.onpointerdown?.(e); other.fire('pointerdown', e);
    p.w.document.fire('pointerdown', e); p.w.fire('pointerdown', e);
    p.tick(250); p.w.fire('pointerup', e); p.tick(510);
  }
  for (const code of ['', 'invalid', '......']) p.tree.onSelect(code);
  assert.equal(p.sounds(), 0);
  assert.equal(p.ids.message.value, '');
  p.tap(100);
  p.ids.key.onclick({detail: 1, pointerType: 'mouse'});
  p.ids.key.onclick({detail: 0, pointerType: 'touch'});
  p.tick(200);
  assert.equal(p.ids.message.value, 'E');
  assert.equal(p.sounds(), 1);
});

test('typed text, timed key and character selection compose one editable message', () => {
  const p = page();
  p.type('S'); p.tap(250); p.tick(90); p.tap(250); p.tick(90); p.tap(250); p.tick(220);
  p.tree.onSelect('...'); p.tick(500);
  assert.equal(p.ids.message.value, 'SOS');
  assert.equal(p.ids.notation.value, '... --- ...');
  p.type('SO'); p.click('send'); p.click('back');
  assert.equal(p.ids.message.value, 'SO');
});

for (const view of ['simple', 'bunker']) {
  test(view + ' link changes clear both replays and pending playback before restoring', () => {
    for (const hash of ['#dd1.20.%ZZ', '#dd2.20.SOS', '', '#dd1.11.A']) {
      const p = page('#dd1.20.E%20T'), {ids} = p;
      p.tree.onSelect('.'); p.tick(100); // Prime the input controller replay.
      if (view === 'bunker') p.click('send');
      p.click('play'); p.tick(825);
      assert.equal(ids.caption.textContent, 'E');
      assert.equal(ids.hand.dataset.down, 'true');
      const sounds = p.sounds();
      p.navigate(hash); p.tick(10000);
      const valid = hash === '#dd1.11.A';
      assert.equal(ids.message.value, valid ? 'A' : '');
      assert.equal(ids.notation.value, valid ? '.-' : '');
      assert.equal(ids.status.textContent.includes('Invalid'), !!hash && !valid);
      assert.ok(ids.bunker.hidden && !ids.editor.hidden && !ids.studio.hidden);
      assert.equal(ids.hand.dataset.down, 'false');
      assert.equal(ids['play-label'].textContent, 'Play');
      assert.equal(p.traces.at(-1), '');
      for (const id of ['path', 'meaning', 'caption']) assert.equal(ids[id].textContent, '');
      for (const id of ['play', 'copy', 'share', 'send']) assert.equal(ids[id].disabled, !valid);
      assert.ok(ids.stop.disabled && !ids.speed.disabled);
      assert.equal(p.controllers.length, 2);
      for (const controller of p.controllers) assert.equal(controller.replay(), false);
      assert.equal(p.sounds(), sounds);
    }
  });
}

test('initial hashless text survives, but history navigation uses only the current link', async () => {
  const p = page('', 'https:', 'SOS'), {ids} = p;
  assert.equal(ids.message.value, 'SOS');
  assert.equal(ids.notation.value, '... --- ...');
  assert.equal(page('#bad', 'https:', 'SOS').ids.message.value, '');
  const valid = '#dd1.20.A';
  p.navigate(valid);
  p.w.navigator.clipboard.writeText = async () => { throw Error('denied'); };
  const copy = p.click('share');
  assert.ok(ids.link.value.endsWith(valid));
  p.navigate('#bad');
  await copy;
  assert.ok(ids.link.hidden && !ids.link.value && !ids.link.selected);
  assert.match(ids.status.textContent, /Invalid/);
  for (const hash of [valid, '', valid, '#bad']) {
    p.navigate(hash);
    assert.equal(ids.message.value, hash === valid ? 'A' : '');
    assert.equal(ids.play.disabled, hash !== valid);
    assert.equal(ids.stop.disabled, true);
  }
  assert.equal(p.sounds(), 0);
});

test('pending manual marks, node previews and ambiguous choices cannot cross links', () => {
  const p = page('#dd1.20.T');
  p.tap(70); p.navigate(''); p.tick(600);
  assert.equal(p.ids.message.value, '');
  p.tree.onSelect('...'); p.tick(50); p.navigate('#dd1.20.A'); p.tick(1000);
  assert.equal(p.ids.message.value, 'A');
  p.tree.onSelect('-..-'); p.tick(1500);
  assert.ok(!p.ids.alt.hidden);
  p.navigate('#bad');
  assert.ok(p.ids.alt.hidden && p.ids.add.hidden && !p.ids.key.disabled);
  p.tap(70); p.tick(200);
  assert.equal(p.ids.message.value, 'E');
});

// Run the shipped renderer and app together. Only the browser's DOM is stubbed.
function installSvg(w, ids) {
  const doc = w.document;
  const element = () => ({
    style: {setProperty() {}}, children: [],
    classList: {toggle(name, on) { this[name] = on; }, remove() {}},
    get lastChild() { return this.children.at(-1); },
    append(child) { this.children.push(child); child.remove = () => this.children.pop(); },
    setAttribute(name, value) { this[name] = String(value); },
    focus() { doc.activeElement = this; }
  });
  const svg = element(), lines = element(), nodes = element();
  svg.querySelector = selector => ({'.lines': lines, '.nodes': nodes})[selector];
  ids.tree.nodes = nodes.children;
  ids.tree.lines = lines.children;
  ids.tree.svg = svg;
  svg.removeAttribute = name => { delete svg[name]; };
  ids.tree.ownerDocument = doc;
  ids.tree.closest = selector => selector === 'main' ? ids.studio : null;
  ids.key.style = {};
  ids.studio.style = element().style;
  ids.tree.clientWidth = ids.tree.scrollWidth = 1440;
  ids.tree.clientHeight = ids.tree.scrollHeight = 640;
  ids.tree.append = stage => { ids.tree.stage = stage; };
  ids.key.before = () => {};
  doc.defaultView = w;
  doc.createComment = element;
  doc.createElementNS = (_, localName) => Object.assign(element(), {localName});
  doc.createElement = () => ({
    style: element().style, prepend() {},
    querySelector() { return svg; }
  });
  w.matchMedia = () => ({matches: true, addEventListener() {}});
  w.ResizeObserver = class { observe() {} };
}

for (const [fit, width, height] of [['desktop', 1440, 568], ['portrait', 308, 435], ['landscape', 556, 210]]) {
  test('All uses one orthogonal path and one distinct signal per Morse prefix in ' + fit, () => {
    const {w, ids: {tree}} = page('', 'file:', '', true, w => {
      const port = w.document.getElementById('tree');
      port.clientWidth = width;
      port.clientHeight = height;
      w.getComputedStyle = () => ({getPropertyValue: () => fit === 'desktop' ? '' : fit});
    });
    const prefixes = new Set();
    for (const {code} of w.Morse.entries) {
      for (let n = 1; n <= code.length; n++) prefixes.add(code.slice(0, n));
    }
    const nodes = new Map(tree.nodes.map(g => [g['data-code'], g]));
    const edges = new Map(tree.lines.map(g => [g['data-path'], g.children]));
    assert.deepEqual(new Set(nodes.keys()), prefixes);
    assert.deepEqual(new Set(edges.keys()), prefixes);
    assert.equal(tree.lines.length, prefixes.size);

    const marks = [];
    const point = code => nodes.get(code).transform.slice(7, -1).split(' ').slice(-2).map(Number);
    for (const [code, [path, pad, mark]] of edges) {
      const labeled = w.Morse.lookup(code).labels.length > 0;
      assert.equal(nodes.get(code).role, labeled ? 'button' : 'group', code);
      assert.equal(nodes.get(code).tabindex, labeled ? '0' : '-1', code);
      const coords = path.d.slice(1).split(/ H| L| /).map(Number);
      const [x, y] = coords, [u, v] = point(code);
      if (code.length > 1) assert.deepEqual([x, y], point(code.slice(0, -1)), code);
      assert.deepEqual(coords.slice(-2), [u, v], code);
      assert.equal(coords.length === 5 ? coords[2] : x, u, code);
      const cx = Number(pad.cx), cy = Number(pad.cy), r = Number(pad.r);
      assert.ok(cy === y || cx === u, code);
      assert.ok(cx >= Math.min(x, u) && cx <= Math.max(x, u), code);
      assert.ok(cy >= Math.min(y, v) && cy <= Math.max(y, v), code);
      const dot = code.endsWith('.');
      assert.equal(mark.r !== undefined, dot, code);
      const mx = dot ? Number(mark.cx) : Number(mark.x) + Number(mark.width) / 2;
      const my = dot ? Number(mark.cy) : Number(mark.y) + Number(mark.height) / 2;
      assert.ok(Math.hypot(cx - mx, cy - my) < 1e-6, code);
      for (const other of marks) {
        assert.ok(Math.hypot(cx - other.cx, cy - other.cy) > r + other.r, code);
      }
      marks.push({cx, cy, r});
    }
    // The two unlabelled prefixes on 5 → ERR still contribute dots.
    for (const code of ['......', '.......', '........', '...-.-']) {
      assert.equal(point(code)[0], point(code.slice(0, -1))[0], code);
    }
    if (fit === 'desktop') {
      assert.ok(point('........')[1] <= 40);
      assert.ok(point('...-.')[1] - point('...-.-')[1] <= 120);
    }
  });
}

test('desktop scrollbar reservation uses the viewport including the scrollbar', () => {
  let reserved;
  const p = page('', 'file:', '', true, w => {
    w.innerWidth = 741;
    w.innerHeight = 650;
    w.document.body.clientWidth = 724;
    w.document.body.classList.contains = name => name === 'tree-desktop' && reserved;
    w.document.body.classList.toggle = (name, value) => {
      if (name === 'tree-desktop') reserved = value;
    };
  });
  assert.equal(reserved, true);
  assert.equal(p.ids.studio.dataset.layout, 'compact');
  for (const [width, height, expected] of [[740,650,false], [844,390,false],
    [1100,540,false], [1101,540,true], [741,541,true], [390,844,false]]) {
    p.w.innerWidth = width;
    p.w.innerHeight = height;
    p.w.fire('resize');
    assert.equal(reserved, expected);
    assert.equal(p.ids.studio.dataset.layout === 'mobile', !expected);
  }
});

test('desktop morphs interpolate compact endpoints without chasing rounded layout widths', () => {
  let frame, cap = 1600, reads = 0, signal = 0;
  const p = page('', 'file:', '', true, w => {
    const port = w.document.getElementById('tree');
    w.document.body.clientWidth = w.innerWidth = 1600;
    port.nextElementSibling = {id: 'keys', getBoundingClientRect: () => ({height: signal})};
    port.closest('main').style.setProperty = (name, value) => {
      if (name === '--tree-cap') cap = Math.min(w.innerWidth, parseFloat(value));
    };
    Object.defineProperty(port, 'clientWidth', {get() { reads++; return Math.round(cap - 66); }});
    w.matchMedia = () => ({matches: false, addEventListener() {}});
    w.requestAnimationFrame = fn => { frame = fn; return 1; };
    w.cancelAnimationFrame = () => { frame = null; };
  });
  const {tree} = p.ids;
  const sizes = {
    all: [1534, 1534 * 568 / 1440], letters: [1304, 1304 * 429 / 1073.68],
    figures: [984, 984 * 445 / 960], signs: [1470, 1470 * 650 / 1456]
  };
  const size = () => [parseFloat(tree.stage.style.width), parseFloat(tree.stage.style.height)];
  const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, a + ' vs ' + b);
  const advance = dt => { p.tick(dt); frame(p.w.performance.now()); };
  for (const id of 'letters figures signs letters all figures letters signs figures all signs all'.split(' ')) {
    const start = size(), end = sizes[id], initialReads = reads;
    p.click(id);
    let prev = start;
    for (let j = 0; j < 29; j++) {
      advance(50);
      const xy = size();
      for (let k = 0; k < 2; k++) assert.ok((xy[k] - prev[k]) * (end[k] - start[k]) >= -1e-6);
      near((xy[0]-start[0])/(end[0]-start[0]), (xy[1]-start[1])/(end[1]-start[1]));
      if (j < 28) assert.equal(reads, initialReads);
      prev = xy;
    }
    near(prev[0], end[0]); near(prev[1], end[1]);
  }
  signal = 48;
  p.click('figures');
  near(parseFloat(tree.stage.style.marginBottom), 48);
  signal = 0;
  advance(800);
  const mid = size(), gap = parseFloat(tree.stage.style.marginBottom);
  assert.ok(gap > 0 && gap < 48);
  p.click('signs');
  near(size()[0], mid[0]); near(size()[1], mid[1]);
  near(parseFloat(tree.stage.style.marginBottom), gap);
  advance(1500);
  assert.equal(tree.stage.style.marginBottom, '');
  near(size()[0], sizes.signs[0]); near(size()[1], sizes.signs[1]);
});

test('portrait ABC centers both first marks and forks over Press and keeps their children attached', () => {
  for (const [width, height] of [[320, 435], [390, 530], [740, 640]]) {
    const p = page('', 'file:', '', true, w => {
      w.innerWidth = width;
      w.getComputedStyle = () => ({getPropertyValue: () => 'portrait'});
      const port = w.document.getElementById('tree');
      port.clientWidth = width - 12;
      port.clientHeight = height;
    });
    p.click('letters');
    const {tree, key} = p.ids;
    const [, , w, h] = tree.svg.viewBox.split(' ').map(Number);
    const cx = w / 2, cy = h / 2;
    assert.equal(parseFloat(key.style.left), 50);
    assert.equal(parseFloat(key.style.top), 50);
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
    const edge = code => tree.lines.find(g => g['data-path'] === code).children;
    const fork = code => {
      const node = tree.nodes.find(g => g['data-code'] === code);
      const [x, y] = node.transform.slice(7, -1).split(' ').slice(-2).map(Number);
      const [path, , mark] = edge(code);
      const route = path.d.slice(1).split(/ H| L| /).map(Number);
      near(x, cx);
      near(route[0], cx);
      near(route[1], cy);
      near(route.at(-2), x);
      near(route.at(-1), y);
      near(code === '.' ? +mark.cx : +mark.x + mark.width / 2, cx);
      for (const child of [code + '.', code + '-']) {
        const [u, v] = edge(child)[0].d.slice(1).split(/ H| L| /).map(Number);
        near(u, x);
        near(v, y);
      }
      return y;
    };
    const e = fork('.'), t = fork('-');
    assert.ok(e < cy && t > cy);
    near(cy - e, t - cy);
  }
});

test('phone layouts fit both axes through all twelve routes and a mid-morph rotation', () => {
  let frame, resize, fit;
  function phone(w, portrait) {
    const port = w.document.getElementById('tree');
    fit = portrait ? 'portrait' : 'landscape';
    w.innerWidth = portrait ? 390 : 844;
    port.clientWidth = w.innerWidth - 12;
    port.clientHeight = portrait ? 530 : 312;
  }
  const p = page('', 'file:', '', true, w => {
    phone(w, true);
    w.getComputedStyle = () => ({getPropertyValue: () => fit});
    w.matchMedia = () => ({matches: false, addEventListener() {}});
    w.ResizeObserver = class { constructor(fn) { resize = fn; } observe() {} };
    w.requestAnimationFrame = fn => { frame = fn; return 1; };
    w.cancelAnimationFrame = () => { frame = null; };
  });
  const {tree, key} = p.ids;
  function check() {
    const {width, height} = tree.stage.style;
    assert.ok(parseFloat(width) <= tree.clientWidth + .01);
    assert.ok(parseFloat(height) <= tree.clientHeight + .01);
    const y = parseFloat(key.style.top) / 100 * parseFloat(height);
    assert.ok(y >= 22 && y <= parseFloat(height) - 22);
    const [, top, w, h] = tree.svg.viewBox.split(' ').map(Number);
    for (const g of tree.nodes) {
      if (g.style.display === 'none' || g.style.opacity === 0 || g.classList.junction) continue;
      const [s,,,,x,y] = g.transform.slice(7, -1).split(' ').map(Number);
      assert.ok(Math.min(x, w - x, y - top, top + h - y) >= 27 * s, g['data-code']);
    }
  }
  for (const portrait of [true, false]) {
    phone(p.w, portrait);
    resize();
    check();
    for (const id of 'letters figures signs letters all figures letters signs figures all signs all'.split(' ')) {
      p.click(id);
      assert.ok(frame);
      for (const dt of [150, 550, 350, 400]) {
        if (id === 'figures') phone(p.w, dt === 550 ? !portrait : portrait);
        p.tick(dt);
        frame(p.w.performance.now());
        check();
      }
      assert.equal(tree.svg.inert, undefined);
    }
  }
});

test('tree and Spacebar compose HELLO WORLD, share it and play a seven-unit word gap', async () => {
  const p = page('', 'https:', '', true), {ids} = p;
  const select = code => {
    ids.tree.nodes.find(node => node['data-code'] === code).onclick();
    assert.ok(!ids.spacebar.disabled);
    p.tick(3000);
  };
  for (const code of ['....', '.', '.-..', '.-..']) select(code);
  const hello = '.... . .-.. .-.. ---';
  await p.click('share');
  ids.tree.nodes.find(node => node['data-code'] === '---').onclick();
  p.tick(20); p.click('spacebar'); p.tick(1079);
  assert.equal(ids.message.value, 'HELL');
  p.tick(1);
  assert.equal(ids.message.value, 'HELLO ');
  assert.equal(ids.notation.value, hello);
  assert.ok(!ids.spacebar.disabled && ids.link.hidden && !ids.share.disabled && !ids.play.disabled);
  select('.--');
  assert.equal(ids.message.value, 'HELLO W');
  assert.equal(ids.notation.value, hello + ' / .--');
  for (const code of ['---', '.-.', '.-..', '-..']) select(code);
  assert.equal(ids.message.value, 'HELLO WORLD');
  assert.equal(ids.notation.value, hello + ' / .-- --- .-. .-.. -..');
  await p.click('share');
  const restored = page(new URL(p.copied.at(-1)).hash);
  assert.equal(restored.ids.message.value, 'HELLO WORLD');
  assert.equal(restored.ids.notation.value, ids.notation.value);
  assert.ok(restored.ids.stop.disabled);
  p.click('play');
  // H=7, E=1, L=9, L=9, O=11 and four three-unit letter gaps.
  p.tick(49 * 100);
  assert.equal(ids.caption.textContent, 'HELLO');
  assert.equal(ids.hand.dataset.down, 'false');
  p.tick(699);
  assert.equal(ids.hand.dataset.down, 'false');
  p.tick(1);
  assert.equal(ids.hand.dataset.down, 'true');
  p.tick(20000);
  assert.equal(ids.caption.textContent, 'HELLO WORLD');
});

test('Spacebar prevents empty, repeated, invalid and over-limit separators without rewriting text', () => {
  const p = page(), {ids} = p;
  for (const text of ['', '  ', 'T ', 'T\t', 'T\n', 'T\u00a0']) {
    p.type(text);
    p.click('spacebar'); p.click('spacebar');
    assert.equal(ids.message.value, text);
  }
  for (const text of ['X<>', 'T\u0085', 'E'.repeat(250), 'E'.repeat(251)]) {
    p.type(text);
    assert.ok(ids.spacebar.disabled);
    ids.spacebar.onclick();
    assert.equal(ids.message.value, text);
  }
  p.type('a  b'); p.click('spacebar');
  assert.equal(ids.message.value, 'a  b ');
  assert.equal(ids.notation.value, '.- / -...');
  p.type('E'.repeat(249)); p.click('spacebar');
  assert.equal(ids.message.value, 'E'.repeat(249) + ' ');
  assert.ok(ids.spacebar.disabled && !ids.play.disabled);
  p.click('clear');
  assert.ok(!ids.spacebar.disabled);
});

test('Spacebar stays locked through manual input, playback and Sparks but accepts choices', () => {
  const p = page(), {ids} = p;
  p.type('A');
  ids.key.onpointerdown({pointerId: 3, button: 0, preventDefault() {}});
  assert.ok(ids.spacebar.disabled);
  p.tick(75); p.w.fire('pointerup', {pointerId: 3});
  assert.ok(ids.spacebar.disabled);
  p.tick(200); p.click('spacebar'); p.tick(500);
  p.tree.onSelect('-..-'); p.tick(2000);
  assert.ok(!ids.spacebar.disabled && !ids.alt.hidden);
  p.click('add');
  assert.equal(ids.message.value, 'AE X');
  p.click('play');
  assert.ok(ids.spacebar.disabled);
  ids.spacebar.onclick();
  p.click('stop');
  assert.equal(ids.message.value, 'AE X');
  assert.equal(ids.spacebar.disabled, false);
  p.click('send');
  assert.ok(ids.spacebar.hidden && ids.spacebar.disabled);
  p.click('back');
  assert.ok(!ids.spacebar.hidden && !ids.spacebar.disabled);
});

test('Spacebar queues once during the first icon and again after a trailing space', () => {
  const p = page('', 'https:', '', true), {ids} = p;
  for (const [category, code, expected] of [
    ['letters', '.', 'E '], ['figures', '.----', 'E 1 '], ['signs', '..--..', 'E 1 ? ']
  ]) {
    p.click(category);
    const before = ids.message.value;
    ids.tree.nodes.find(node => node['data-code'] === code).onclick();
    p.click('spacebar'); p.click('spacebar');
    assert.equal(ids.message.value, before);
    p.tick(3000); p.click('spacebar');
    assert.equal(ids.message.value, expected);
  }
  assert.equal(ids.notation.value, '. / .---- / ..--..');
});

test('queued space waits for an explicit shared-code choice and skips operator-only signals', () => {
  for (const [code, choice, label] of [['-..-', 'add', 'X'], ['-..-', 'alt', '×'], ['-.-', 'add', 'K']]) {
    for (const duringPreview of [true, false]) {
      const p = measured();
      p.show(); p.type('A'); p.tree.onSelect(code);
      if (duringPreview) p.click('spacebar');
      p.tick(3000);
      if (!duringPreview) p.click('spacebar');
      assert.equal(p.ids.message.value, 'A');
      assert.ok(!p.ids.spacebar.disabled && !p.ids.add.hidden && p.ids.play.disabled);
      p.click(choice);
      assert.equal(p.ids.message.value, 'A' + label + ' ');
      p.tree.onSelect('........'); p.click('spacebar'); p.tick(3000);
      p.tree.onSelect('.--'); p.tick(1000);
      assert.equal(p.ids.message.value, 'A' + label + ' W');
      p.check('page_view');
    }
  }
});

test('canceling an audition or choice drops its separator before manual or tree input', () => {
  for (const draft of [false, true]) {
    for (const cancel of [
      p => p.click('stop'), p => p.click('clear'), p => p.type('NEW'),
      p => p.navigate('#dd1.20.NEW'), p => p.w.fire('keydown', {key: 'Escape'}),
      p => p.w.fire('blur'), p => p.hide(),
      p => { p.w.document.hidden = true; p.w.document.fire('visibilitychange'); p.w.document.hidden = false; }
    ]) {
      const p = measured();
      p.show(); p.type('A'); p.tree.onSelect(draft ? '-..-' : '---');
      if (draft) p.tick(2000);
      p.click('spacebar'); cancel(p);
      const prefix = p.ids.message.value;
      p.tick(3000);
      assert.equal(p.ids.message.value, prefix);
      p.tree.onSelect('.--'); p.tick(1000);
      assert.equal(p.ids.message.value, prefix + 'W');
      p.tap(80); p.tick(200);
      assert.equal(p.ids.message.value, prefix + 'WE');
      p.check('page_view');
    }
  }
});

test('the selected icon has priority over a queued space at the limit, including a manual gap', () => {
  for (const n of [248, 249]) {
    const p = page();
    p.type('A'.repeat(n)); p.tree.onSelect('.'); p.click('spacebar'); p.tick(100);
    assert.equal(p.ids.message.value, 'A'.repeat(n) + (n === 248 ? 'E ' : 'E'));
    assert.ok(p.ids.spacebar.disabled && !p.ids.play.disabled);
  }
  const p = page();
  p.tap(80); p.tick(500);
  p.tree.onSelect('---'); p.click('spacebar'); p.tick(1100);
  assert.equal(p.ids.message.value, 'E O ');
  p.type('A'.repeat(247)); p.tap(80); p.tick(500);
  p.tree.onSelect('---'); p.click('spacebar'); p.tick(1100);
  assert.equal(p.ids.message.value, 'A'.repeat(247) + 'E O');
});

test('an unresolved X stays selected until confirmation or cancellation', () => {
  const p = page('', 'https:', '', true), {ids} = p;
  const node = code => ids.tree.nodes.find(g => g['data-code'] === code);
  const x = node('-..-'), e = node('.');
  x.onclick();
  assert.ok(node('-').classList.chosen); // First mark of the audition.
  p.tick(1200);
  assert.ok(!ids.add.hidden && !ids.alt.hidden);
  e.onclick();
  assert.ok(x.classList.chosen && !e.classList.chosen);
  assert.equal(p.w.document.activeElement, x);
  assert.equal(ids.path.textContent, '-..-');
  assert.equal(e.tabindex, '-1');
  e.onkeydown({key: 'Enter', preventDefault() {}});
  x.onkeydown({key: 'ArrowDown', preventDefault() {}});
  assert.ok(x.classList.chosen);
  p.click('add');
  assert.equal(ids.message.value, 'X');
  assert.equal(e.tabindex, '0');
  e.onclick(); p.tick(100);
  assert.equal(ids.message.value, 'XE');
  x.onclick(); p.tick(1200); p.click('stop');
  e.onkeydown({key: ' ', preventDefault() {}}); p.tick(100);
  assert.equal(ids.message.value, 'XEE');
  e.onkeydown({key: 'ArrowRight', preventDefault() {}});
  assert.ok(node('.-').classList.chosen); // Idle exploration still works.
});

test('node activation cannot replace an audition, playback or manual path', () => {
  const p = page('', 'https:', '', true), {ids} = p;
  const node = code => ids.tree.nodes.find(g => g['data-code'] === code);
  const e = node('.'), t = node('-');
  t.onclick(); e.onclick();
  assert.ok(t.classList.chosen);
  p.tick(300); p.click('play'); e.onclick();
  assert.ok(t.classList.chosen);
  p.tick(300); assert.ok(ids.key.disabled);
  p.tick(500); p.tap(80); t.onclick();
  assert.ok(e.classList.chosen && !ids.key.disabled);
  p.tick(80); p.tap(250); p.tick(200);
  assert.equal(ids.message.value, 'TA');
  assert.ok(node('.-').classList.chosen);
  p.click('send'); e.onclick();
  assert.ok(!e.classList.chosen);
  p.click('back'); e.onclick(); p.tick(100);
  assert.equal(ids.message.value, 'TAE');
});

// The real page scripts run in a browser-shaped VM. fetch is always a local recorder.
const published = 'https://kurtmeehanpro.github.io';
const endpoint = 'https://km-analytics.kurt-meehan-pro.workers.dev/project-event';
function measured({origin = published, pathname = '/dots-and-dashes/', hash = '', failure} = {}) {
  const calls = [], forbidden = [];
  const p = page(hash, 'https:', '', false, w => {
    Object.assign(w.location, {origin, pathname, search: '?should-not-leave-the-page'});
    for (const [owner, field] of [[w.document,'cookie'], [w,'localStorage'], [w,'sessionStorage'],
      [w,'indexedDB'], [w.navigator,'sendBeacon'], [w,'XMLHttpRequest']]) {
      const deny = () => { forbidden.push(field); throw Error(field); };
      Object.defineProperty(owner, field, {get: deny, set: deny});
    }
    w.fetch = (url, options) => {
      calls.push({url, options});
      if (failure === 'throw') throw Error('offline');
      if (failure === 'reject') return Promise.reject(Error('offline'));
      return Promise.resolve({});
    };
  });
  p.check = (...events) => {
    assert.deepEqual(forbidden, []);
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), events.map(event => ({
      url: endpoint, options: {
        method: 'POST', headers: {'Content-Type': 'text/plain;charset=UTF-8'},
        body: JSON.stringify({project:'dots_and_dashes', page:'app', event}),
        credentials:'omit', referrerPolicy:'no-referrer', keepalive:true
      }
    })));
  };
  p.show = (persisted = false) => p.w.fire('pageshow', {isTrusted:true, persisted});
  p.hide = () => p.w.fire('pagehide', {isTrusted:true, persisted:true});
  p.play = (overrides = {}) => p.ids.play.onclick({
    type:'click', isTrusted:true, currentTarget:p.ids.play, ...overrides
  });
  return p;
}

test('CSP permits only the project endpoint for connections and suppresses referrers', () => {
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.deepEqual(policy.split(';').map(v=>v.trim()).filter(v=>v.startsWith('connect-src')), ['connect-src '+endpoint]);
  assert.match(policy, /default-src 'none'/);
  assert.match(html, /name="referrer" content="no-referrer"/);
});

test('Info links directly to the README disclosure without a referrer or click tracking', () => {
  const link = html.match(/<a id="info"[^>]*>[\s\S]*?<\/a>/)[0];
  assert.match(read('README.md'), /^## Privacy & Analytics$/m);
  assert.match(link, /href="https:\/\/github\.com\/KurtMeehanPro\/dots-and-dashes\/blob\/main\/README\.md#privacy--analytics"/);
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  assert.match(link, /referrerpolicy="no-referrer"/);
  assert.doesNotMatch(link, /\s(?:ping|onclick)=/);
  for (const name of ['aria-label', 'title']) assert.ok(link.includes(name + '="Privacy &amp; analytics"'));
  assert.match(link, /<svg [^>]*aria-hidden="true"/);
  assert.equal(link.replace(/<[^>]+>/g, '').trim(), '');

  const p = measured({hash: '#dd1.20.SOS'});
  p.show();
  p.ids.info.fire('click', {isTrusted: true});
  assert.equal(p.ids.info.onclick, undefined);
  assert.equal(p.ids.message.value, 'SOS');
  p.check('page_view');
});

test('counts only the deployed app paths and real page shows, including history', () => {
  for (const path of ['/dots-and-dashes/', '/dots-and-dashes/index.html']) {
    const p = measured({pathname:path});
    p.w.fire('pageshow', {isTrusted:false});
    p.check();
    p.show(); p.hide(); p.show(true);
    p.check('page_view', 'page_view');
  }
  for (const input of [{origin:'null'}, {origin:'http://localhost:8000'}, {origin:published+'.invalid'},
    {origin:published.replace('https:', 'http:')}, {pathname:'/'}, {pathname:'/dots-and-dashes/preview.html'},
    {pathname:'/dots-and-dashes/other/'}, {pathname:'/other/dots-and-dashes/'}]) {
    const p = measured(input);
    p.show(); p.type('E'); p.play(); p.tick(500); p.check();
  }
});

test('Spacebar invalidates a prior share and preserves a literal trailing space on restore', async () => {
  const p = measured();
  p.show(); p.type('HELLO'); await p.click('share');
  assert.ok(!p.ids.link.hidden);
  p.click('spacebar');
  assert.ok(p.ids.link.hidden && !p.ids.link.value);
  await p.click('share');
  const restored = page(new URL(p.copied.at(-1)).hash);
  restored.click('spacebar');
  assert.equal(restored.ids.message.value, 'HELLO ');
  p.check('page_view');
});

test('keyboard and touch activation insert one space without keying or analytics', () => {
  for (const activation of [{detail: 0}, {detail: 1, pointerType: 'touch'}]) {
    const p = measured(), button = p.ids.spacebar;
    p.show(); p.type('O');
    const event = {code: 'Space', key: ' ', target: button, preventDefault() { assert.fail('native button'); }};
    if (!activation.detail) {
      p.w.fire('keydown', event); p.w.fire('keyup', event);
    }
    button.onclick(activation); button.onclick(activation); p.tick(1000);
    assert.equal(p.ids.message.value, 'O ');
    assert.equal(p.sounds(), 0);
    assert.ok(p.ids.stop.disabled);
    p.check('page_view');
  }
});

test('shares, keying, tree previews, filters, copy and entering Sparks never report a play', async () => {
  const p = measured({hash:'#dd1.20.PRIVATE%20SAMPLE'});
  p.show();
  assert.equal(p.ids.message.value, 'PRIVATE SAMPLE');
  p.tap(70); p.tick(900);
  p.tree.onSelect('.-'); p.tick(1000);
  p.click('letters'); p.type('SECRET');
  await p.click('share'); await p.click('copy');
  p.click('send'); p.click('back'); p.navigate('#dd1.21.ALL%20CLEAR');
  p.check('page_view');
  p.play({detail:0}); // Muted keyboard activation still starts the message.
  p.check('page_view', 'playback_start');
});

test('ignore disabled, hidden, programmatic, prevented and failed playback starts', () => {
  const p = measured();
  p.show(); p.play();
  p.type('E'); p.w.document.hidden = true; p.play(); p.w.document.hidden = false;
  for (const options of [{isTrusted:false}, {defaultPrevented:true}, {currentTarget:p.ids.send}]) {
    p.play(options); p.tick(500);
  }
  p.click('play'); p.tick(500);
  const player = p.controllers[1], play = player.play;
  player.play = () => false;
  p.play(); p.check('page_view');
  player.play = play;
  p.click('stop'); p.play();
  p.check('page_view', 'playback_start');
});

test('count each accepted Play or Replay in either view, including before initial pageshow', () => {
  const p = measured();
  p.type('E'); p.play(); p.play(); p.play(); // Pause and Resume do not count as starts.
  p.tick(500); p.show();
  p.check('playback_start', 'page_view');
  p.play(); p.tick(500);
  p.navigate('#dd1.20.T'); p.click('send'); p.play(); p.tick(1000);
  p.check('playback_start', 'page_view', 'playback_start', 'playback_start');
  p.hide(); p.show(true);
  p.check('playback_start', 'page_view', 'playback_start', 'playback_start', 'page_view');
  p.play(); p.click('stop'); p.click('back'); p.play();
  p.check('playback_start', 'page_view', 'playback_start', 'playback_start', 'page_view',
    'playback_start', 'playback_start');
});

test('no duplicate count on controller replay or scripted page restoration', () => {
  const p = measured();
  p.show(); p.type('E'); p.play(); p.tick(500);
  p.controllers[1].replay(); p.tick(500);
  p.w.fire('pageshow', {isTrusted:false, persisted:true});
  p.check('page_view', 'playback_start');
});

for (const failure of ['throw','reject']) {
  test('delivery failure does not interrupt or retry playback: '+failure, async () => {
    const p = measured({failure});
    p.show(); p.type('T'); p.click('send'); p.play(); p.tick(1000);
    assert.equal(p.ids.caption.textContent, 'T');
    p.play(); p.tick(1000);
    await Promise.resolve();
    p.check('page_view','playback_start','playback_start');
  });
}

for (const view of ['simple', 'sparks']) {
  for (const speed of [1, 0.5, 0.25]) {
    test(view + ' holds the final released mark for 500 ms at ' + speed + '×', () => {
      for (const [text, code] of [['E T', '-'], ['T E', '.']]) {
        const p = measured(), {ids} = p;
        p.show(); p.type(text);
        ids.speed.value = String(speed); ids.speed.onchange();
        if (view === 'sparks') p.click('send');
        p.play(); p.tick(1100 / speed - 1);
        assert.equal(ids.hand.dataset.down, 'true');
        assert.equal(ids.caption.textContent, text[0]);
        assert.equal(ids.play.disabled, view === 'sparks');
        function checkFinish(playing) {
          assert.equal(ids.hand.dataset.down, 'false');
          assert.equal(ids.caption.textContent, text);
          if (view === 'simple') assert.equal(ids.path.textContent, code);
          assert.equal(ids.status.textContent, playing ? 'Playing…' : 'Playback complete.');
          assert.equal(ids.stop.disabled, !playing);
          assert.equal(ids.speed.disabled, playing);
          assert.equal(ids.spacebar.disabled, playing || view === 'sparks');
          assert.equal(ids.play.disabled, false);
          assert.equal(p.controllers[1].isPlaying(), playing);
        }
        p.tick(1); checkFinish(true);
        p.tick(499); checkFinish(true);
        p.tick(1); checkFinish(false);
        p.check('page_view', 'playback_start');
      }
    });
  }

  test(view + ' cancels the tail on stop, edit, navigation and loss of focus', () => {
    for (const cancel of [
      p => p.click('stop'), p => p.w.fire('keydown', {key: 'Escape'}),
      p => p.w.fire('blur'), p => p.hide(),
      p => { p.w.document.hidden = true; p.w.document.fire('visibilitychange'); },
      p => p.navigate('#dd1.20.NEW'),
      ...(view === 'sparks' ? [p => p.click('back')] : [p => p.type('NEW'), p => p.click('clear')])
    ]) {
      const p = measured();
      p.show(); p.type('E');
      if (view === 'sparks') p.click('send');
      p.play(); p.tick(599);
      assert.ok(p.controllers[1].isPlaying());
      cancel(p);
      assert.equal(p.controllers[1].isPlaying(), false);
      const status = p.ids.status.textContent;
      p.tick(1000);
      assert.equal(p.ids.status.textContent, status);
      assert.notEqual(status, 'Playback complete.');
      p.check('page_view', 'playback_start');
    }
  });

  test(view + ' accepts one deliberate Replay during the tail and ignores the old finish', () => {
    const p = measured();
    p.show(); p.type('T');
    if (view === 'sparks') p.click('send');
    p.play(); p.tick(550); p.play(); p.tick(250);
    assert.equal(p.ids.hand.dataset.down, 'true');
    assert.equal(p.ids.caption.textContent, '');
    assert.equal(p.ids.status.textContent, 'Playing…');
    p.tick(550);
    assert.equal(p.ids.status.textContent, 'Playback complete.');
    assert.equal(p.ids.caption.textContent, 'T');
    p.check('page_view', 'playback_start', 'playback_start');
  });
}

test('an incoming message stays silent until header Play, then pauses and resumes the same mark', () => {
  const p = measured({hash:'#dd1.20.TE'}), {ids} = p;
  assert.equal(ids.studio.dataset.layout, 'mobile');
  p.show();
  function action(name) {
    assert.equal(ids.play.disabled, false);
    assert.equal(ids.play['aria-label'], name);
    assert.equal(ids['play-label'].textContent, name);
  }
  action('Play');
  assert.equal(p.sounds(), 0);
  p.check('page_view');
  p.play(); action('Pause'); p.tick(137); p.play(); action('Resume');
  assert.ok(!ids.stop.disabled && !ids.play.disabled && ids.speed.disabled && ids.share.disabled &&
    ids.spacebar.disabled && ids.send.disabled && ids.key.disabled);
  p.click('mute'); p.click('mute'); p.tick(3000);
  assert.equal(ids.path.textContent, '-');
  assert.equal(ids.caption.textContent, '');
  assert.equal(ids.status.textContent, 'Paused.');
  p.play(); action('Pause'); p.tick(162);
  assert.equal(ids.caption.textContent, '');
  p.tick(1); assert.equal(ids.caption.textContent, 'T');
  p.tick(119); p.play(); p.tick(1200); p.play(); p.tick(180);
  assert.equal(ids.path.textContent, '-');
  p.tick(1); assert.equal(ids.path.textContent, '.');
  p.tick(100); action('Replay');
  assert.equal(ids.caption.textContent, 'TE');
  assert.ok(!ids.play.disabled && !ids.stop.disabled);
  p.tick(499); assert.equal(ids.status.textContent, 'Playing…');
  p.tick(1); assert.equal(ids.status.textContent, 'Playback complete.');
  p.check('page_view', 'playback_start');
});

test('mobile Pause, Resume and deliberate tail replay count only fresh starts', () => {
  const p = measured(), {ids} = p;
  p.show(); p.type('E'); p.play(); p.tick(30); p.play();
  assert.equal(ids.play['aria-label'], 'Resume');
  p.tick(999);
  assert.equal(ids.caption.textContent, '');
  p.play(); p.tick(70); p.play(); // Header Replay during the old tail.
  assert.equal(ids.caption.textContent, '');
  p.tick(100); p.play(); p.tick(599);
  assert.equal(ids.status.textContent, 'Playing…');
  p.tick(1); assert.equal(ids.status.textContent, 'Playback complete.');
  p.click('send'); assert.ok(ids.studio.hidden && !ids.play.disabled);
  p.check('page_view', 'playback_start', 'playback_start', 'playback_start');
});

test('paused playback cannot cross cancellation, edits, navigation or a replacement message', () => {
  for (const cancel of [
    p => p.click('stop'), p => p.click('clear'), p => p.type('A'), p => p.navigate('#dd1.20.NEW'),
    p => p.w.fire('blur'), p => p.w.fire('keydown', {key:'Escape'}), p => p.hide(),
    p => { p.w.document.hidden = true; p.w.document.fire('visibilitychange'); }
  ]) {
    const p = measured({hash:'#dd1.20.TE'});
    p.show(); p.play(); p.tick(230); p.play(); cancel(p); p.tick(5000);
    assert.equal(p.controllers[1].resume(), false);
    assert.ok(p.ids.stop.disabled && !p.ids.speed.disabled);
    assert.equal(p.ids.play['aria-label'], p.ids.message.value === 'TE' ? 'Replay' : 'Play');
    assert.equal(p.ids.caption.textContent, '');
    assert.notEqual(p.ids.status.textContent, 'Playback complete.');
    p.check('page_view', 'playback_start');
  }
});

test('header activation respects validity, manual keying, tree previews and trusted start attribution', () => {
  const p = measured(), {ids} = p;
  p.show(); p.play(); p.type('💡'); p.play();
  p.type('T'); p.tap(50); p.play(); p.tick(200);
  p.tree.onSelect('-..-'); p.play(); p.tick(1500); p.play(); p.click('stop');
  p.w.document.hidden = true; p.play(); p.w.document.hidden = false;
  p.play({defaultPrevented:true});
  assert.ok(ids.stop.disabled);
  p.play({isTrusted:false}); p.click('stop');
  p.play({currentTarget:ids.stop}); p.click('stop');
  p.check('page_view');
  p.play({detail:0}); p.play({pointerType:'touch'}); p.play({detail:0});
  p.check('page_view', 'playback_start');
});

// Emulate the responsive host without replacing either playback controller.
function desktopPage() {
  const p = measured({hash:'#dd1.11.TE'}), {w} = p;
  const body = w.document.body;
  let desktop = false;
  body.classList.contains = name => name === 'tree-desktop' && desktop;
  p.resize = (width, isDesktop = true) => {
    desktop = isDesktop;
    body.clientWidth = width;
    w.fire('resize');
  };
  p.resize(1440);
  return p;
}

test('mobile Sparks moves the transport only on view changes and stops playback on return', () => {
  const p = desktopPage(), {ids, w} = p;
  const send = ids.send;
  const moves = [];
  ids.actions.prepend = el => moves.push(['first', el]);
  ids.share.after = el => moves.push(['after share', el]);
  ids.transport.prepend = el => moves.push(['transport', el]);
  ids.filter.before = el => moves.push(['header', el]);
  send.focus();
  p.resize(390, false);
  assert.equal(ids.studio.dataset.layout, 'mobile');
  assert.equal(w.document.activeElement, send);
  assert.deepEqual(moves, []);
  p.click('send');
  assert.ok(send.hidden && ids.spacebar.hidden && ids.editor.hidden && !ids.bunker.hidden);
  assert.equal(w.document.activeElement, ids.play);
  p.resize(844, false);
  assert.equal(ids.studio.dataset.layout, undefined);
  assert.deepEqual(moves, [['transport', ids.actions], ['after share', send]]);
  p.check();
  p.play(); p.tick(100);
  assert.ok(ids.play.disabled && !ids.stop.disabled);
  p.click('back'); p.tick(3000);
  assert.ok(!send.hidden && !ids.spacebar.hidden && !ids.editor.hidden && ids.bunker.hidden);
  assert.ok(ids.stop.disabled && !ids.play.disabled);
  assert.equal(ids.caption.textContent, '');
  assert.equal(ids.studio.dataset.layout, 'mobile');
  assert.deepEqual(moves.slice(2), [['header', ids.actions], ['first', send]]);
  assert.equal(ids.message.value, 'TE');
  assert.equal(ids.notation.value, '- .');
  assert.equal(ids.speed.value, '0.5');
  assert.equal(ids.mute['aria-pressed'], 'true');
  p.play(); assert.ok(send.disabled);
  p.click('stop'); assert.ok(!send.disabled);
  p.click('clear'); assert.ok(send.disabled);
  p.check('playback_start', 'playback_start');
});

test('Sparks uses one hollow decorative bolt and keeps its name and mobile text', () => {
  const button = html.match(/<button id="send"[^>]*>[\s\S]*?<\/button>/g);
  assert.equal(button.length, 1);
  assert.match(button[0], /aria-label="Send it, Sparks!"/);
  assert.match(button[0], /<svg [^>]*aria-hidden="true"[^>]*focusable="false"/);
  assert.match(button[0], /<path fill="none" stroke="currentColor"/);
  assert.equal(button[0].match(/<path /g).length, 1);
  assert.match(button[0], /<span>Send it, Sparks!<\/span>/);
  assert.doesNotMatch(button[0], /<img/);
  assert.match(html, /<title>Dots and Dashes<\/title>/);
});

test('desktop puts Copy then Clear before the categories and the editor before the tree', () => {
  const p = desktopPage(), {ids} = p;
  p.resize(390, false);
  const moves = [];
  ids.filter.before = el => moves.push(el);
  ids.actions.append = (...els) => moves.push(...els);
  ids.tree.before = el => moves.push(el);
  p.resize(1280); p.resize(1120);
  assert.equal(ids.studio.dataset.layout, 'wide');
  p.resize(760);
  assert.equal(ids.studio.dataset.layout, 'compact');
  assert.deepEqual(moves, []);
  p.click('send');
  assert.ok(!ids.bunker.hidden && !ids.studio.dataset.layout);
  assert.equal(p.sounds(), 0);
  p.click('back');
  assert.deepEqual(moves, [ids.actions, ids.copy, ids.clear, ids.editor]);
  assert.equal(ids.studio.dataset.layout, 'compact');
  assert.equal(ids.message.value, 'TE');
  p.check();
});

test('the same editor stays above the tree across resizes with focus and contents intact', () => {
  const p = desktopPage(), {ids, w} = p;
  const placements = [];
  ids.studio.after = el => placements.push(['after studio', el]);
  ids.tree.before = el => placements.push(['before tree', el]);
  p.type('SOS '.repeat(50).trim());
  const text = ids.message.value, morse = ids.notation.value;
  assert.ok(morse.length > text.length);
  ids.message.focus();
  p.resize(390, false);
  assert.equal(w.document.activeElement, ids.message);
  ids.notation.focus();
  p.resize(1440); p.resize(741);
  assert.equal(w.document.activeElement, ids.notation);
  assert.deepEqual(placements, []);
  assert.equal(ids.message.value, text);
  assert.equal(ids.notation.value, morse);
  p.check();
});

test('wrapped field heights stay fixed during category changes and repeated key input', () => {
  const p = desktopPage(), {ids} = p;
  let reads = 0;
  for (const field of [ids.message, ids.notation]) {
    field.getBoundingClientRect = () => {
      assert.equal(ids.editor.dataset.measuring, '');
      reads++;
      return {height: field.value.length > 20 ? 94 : 46};
    };
    field.scrollHeight = 120;
  }
  p.type('SOS SOS SOS SOS SOS SOS SOS');
  assert.equal(reads, 2);
  assert.equal(ids.notation.style['--field-height'], '94px');
  assert.ok(!('measuring' in ids.editor.dataset));
  p.click('figures'); p.click('all');
  p.tap(50); p.tick(200);
  assert.equal(reads, 2);
  assert.equal(ids.notation.scrollTop, 120);
  assert.equal(ids.message.scrollTop, 120);
  p.click('clear');
  assert.equal(ids.notation.style['--field-height'], '46px');
});

test('desktop playback scrolls only as far as the space taken by the fields', () => {
  const p = desktopPage(), {ids, w} = p;
  const offsets = [];
  w.innerHeight = 540;
  let reveals = 0;
  ids.studio.scrollIntoView = () => { w.scrollY = 0; reveals++; };
  w.scrollBy = (x, y) => { offsets.push([x, y]); w.scrollY += y; };
  ids.editor.getBoundingClientRect = () => ({height:123});
  for (const bottom of [500, 590, 800]) {
    ids.tree.getBoundingClientRect = () => ({bottom});
    p.play(); p.click('stop');
  }
  assert.deepEqual(offsets, [[0, 50], [0, 123]]);
  assert.equal(reveals, 5); // Three starts and two unpins.
  assert.equal(w.scrollY, 0);
  p.play(); w.scrollY = 80; p.click('stop');
  assert.equal(w.scrollY, 80);
  p.play(); p.tick(2400);
  assert.equal(w.scrollY, 0);
});

test('desktop pause, resume, replay and stop retain timing and count only fresh starts', () => {
  const p = desktopPage(), {ids} = p;
  p.show(); p.play(); p.tick(200);
  assert.equal(ids.play['aria-label'], 'Pause');
  p.play({detail:0}); p.tick(3000);
  assert.equal(ids.play['aria-label'], 'Resume');
  assert.ok(ids.copy.disabled && ids.speed.disabled && ids.send.disabled);
  p.play(); p.tick(399);
  assert.equal(ids.caption.textContent, '');
  p.tick(1);
  assert.equal(ids.caption.textContent, 'T');
  p.tick(800); // At 0.5× the character gap and final dot take 600 + 200 ms.
  assert.equal(ids.play['aria-label'], 'Replay');
  p.play(); p.click('stop');
  assert.ok(ids.stop.disabled && !ids.play.disabled);
  p.check('page_view', 'playback_start', 'playback_start');
});

test('paused playback keeps one focused Play button across desktop and phone rotation', () => {
  const p = desktopPage(), {ids, w} = p;
  ids.play.focus(); p.play(); p.tick(100); p.play();
  for (const [width, desktop, layout] of [[390,false,'mobile'], [844,false,'mobile'],
    [741,true,'compact'], [1280,true,'wide']]) {
    p.resize(width, desktop);
    assert.equal(ids.studio.dataset.layout, layout);
    assert.equal(w.document.activeElement, ids.play);
    assert.equal(ids.play.disabled, false);
    assert.equal(ids.play['aria-label'], 'Resume');
    assert.ok(ids.speed.disabled && ids.send.disabled);
  }
  p.play(); p.tick(500);
  assert.equal(ids.caption.textContent, 'T');
  p.check('playback_start');
});

test('toolbar multiplier and sound state follow native changes and incoming links', async () => {
  const p = desktopPage(), {ids} = p;
  assert.equal(ids.multiplier.textContent, '0.5×');
  assert.equal(ids.mute['aria-pressed'], 'true');
  ids.speed.value = '0.25'; ids.speed.onchange(); p.click('mute');
  assert.equal(ids.multiplier.textContent, '0.25×');
  assert.equal(ids.mute['aria-pressed'], 'false');
  await p.click('share');
  assert.equal(new URL(p.copied[0]).hash, '#dd1.00.TE');
  p.navigate('#dd1.21.NEW');
  assert.equal(ids.multiplier.textContent, '1×');
  assert.equal(ids.mute['aria-pressed'], 'true');
  p.check();
});

// The real renderer supplies these SVG elements. Retain shape names rather than
// inferring dots and dashes from the path IDs that the test needs to verify.
function settledMap({tree, key}) {
  const visible = e => e.style.display !== 'none' && e.style.opacity !== 0 && e.style.opacity !== '0';
  const [x, y, width, height] = tree.svg.viewBox.split(' ').map(Number);
  const root = [x + width * parseFloat(key.style.left) / 100, y + height * parseFloat(key.style.top) / 100];
  const edges = tree.lines.filter(visible).map(g => {
    const [path, backing, mark] = g.children;
    assert.equal(g.children.length, 3);
    assert.equal(path.localName, 'path');
    assert.equal(backing.class, 'backing');
    assert.ok(visible(path) && visible(mark));
    const coords = path.d.slice(1).split(/ H| L| /).map(Number);
    assert.ok(coords.length === 4 || coords.length === 5);
    const via = coords.length === 5 ? [coords[2], coords[1]] : null;
    const box = mark.localName === 'circle' ?
      [mark.cx - mark.r, mark.cy - mark.r, 2 * mark.r, 2 * mark.r] :
      [mark.x, mark.y, mark.width, mark.height].map(Number);
    return {tag: g['data-path'], from: coords.slice(0, 2), via, to: coords.slice(-2), shape: mark.localName, box};
  });
  const nodes = tree.nodes.filter(visible).map(g => {
    const at = g.transform.slice(7, -1).split(' ').slice(-2).map(Number);
    const children = g.children.filter(visible);
    return {tag: g['data-code'], at, role: g.role, tab: g.tabindex, aria: g['aria-label'],
      title: children.find(c => c.localName === 'title').textContent,
      glyphs: children.filter(c => c.localName === 'text').map(c => c.textContent),
      color: children.find(c => c.localName === 'rect' && c.class !== 'ring')?.fill};
  });
  return {root, nodes, edges};
}

const {checkMap} = require('./static-map/check.js');
const {filters} = require('./static-map/itu.js');

for (const [fit, width, height] of [['desktop', 1440, 568], ['portrait', 308, 435], ['landscape', 556, 210]]) {
  test('settled ' + fit + ' paths and labels match ITU in every filter', () => {
    const p = page('', 'file:', '', true, w => {
      const port = w.document.getElementById('tree');
      port.clientWidth = width;
      port.clientHeight = height;
      w.getComputedStyle = () => ({getPropertyValue: () => fit === 'desktop' ? '' : fit});
    });
    for (const filter of [...filters, 'all']) {
      p.click(filter);
      checkMap(settledMap(p.ids), filter);
    }
  });
}

test('the independent map check rejects corrupted observations', () => {
  const map = settledMap(page('', 'file:', '', true).ids);
  checkMap(map, 'all');
  const mutations = {
    'wrong marker': m => { m.edges[0].shape = 'rect'; },
    'invisible dot': m => { m.edges[0].box[2] = 0; },
    'missing junction': m => m.edges.splice(m.edges.findIndex(e => e.tag === '......'), 1),
    'disconnected': m => { m.edges[0].from[0] += 20; },
    'moved signal': m => { m.edges[0].box[1] += 50; },
    'duplicate': m => { m.edges[1] = m.edges[0]; },
    'wrong glyph': m => { m.nodes[0].glyphs = ['T']; },
    'missing alias': m => m.nodes.find(n => n.tag === '-.-').glyphs.pop(),
    'wrong category': m => { m.nodes[0].color = 'red'; },
    'wrong speech': m => { m.nodes[0].aria = 'dash'; }
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const copy = structuredClone(map);
    mutate(copy);
    assert.throws(() => checkMap(copy, 'all'), assert.AssertionError, name);
  }
});
