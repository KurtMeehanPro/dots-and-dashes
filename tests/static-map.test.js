'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {entries, filters, expected} = require('./static-map/itu.js');
const {checkMap} = require('./static-map/check.js');
const render = require('./static-map/webkit.js');
const morse = require('../scripts/morse.js');

test('all ITU signals and the nine operator shortcuts keep their assigned paths', () => {
  const key = e => [e.category, e.label, e.code].join(' ');
  assert.equal(entries.length, 57);
  assert.equal(new Set(entries.map(e => e.code)).size, 55);
  assert.deepEqual(morse.entries.map(key).sort(), entries.map(key).sort());
  for (const code of expected('all').keys()) {
    const assigned = entries.filter(e => e.code === code);
    assert.deepEqual(morse.lookup(code)?.labels.map(key).sort(), assigned.map(key).sort(), code);
  }
  const aliases = {SN: 'Understood', VE: 'Understood', HH: 'Error', K: 'Invitation to transmit',
    AS: 'Wait', SK: 'End of work', VA: 'End of work', KA: 'Starting signal', CT: 'Starting signal'};
  for (const [name, label] of Object.entries(aliases)) {
    assert.equal(morse.prosign(name), entries.find(e => e.label === label).code, name);
  }
});

function inside([x, y, w, h], [left, top, width, height], name) {
  const slack = 0.1; // Fractional CSS pixel rounding in WebKit.
  assert.ok(w > 0 && h > 0 && x >= left - slack && y >= top - slack &&
    x + w <= left + width + slack && y + h <= top + height + slack, 'clipped ' + name);
}

function changedPixels(a, b) {
  const before = Buffer.from(a, 'base64'), after = Buffer.from(b, 'base64');
  assert.equal(before.length, after.length);
  assert.equal(before.length % 4, 0);
  let ink = 0;
  for (let i = 0; i < before.length; i += 4) {
    for (let j = i; j < i + 4; j++) {
      if (Math.abs(before[j] - after[j]) > 8) { ink++; break; }
    }
  }
  return ink;
}

function checkInk(name, visible, bare) {
  assert.ok(visible > 0, 'missing ink ' + name);
  assert.equal(visible, bare, 'covered ' + name + ' (' + visible + '/' + bare + ' pixels)');
}

function checkPaint(map, filter) {
  const {edges, nodes, painted, masked, bare, blank, bounds} = map;
  const letters = nodes.flatMap(n => n.letters);
  for (const layer of [painted, masked]) assert.equal(layer.length, edges.length + letters.length);
  for (const layer of [bare, blank]) assert.equal(layer.length, edges.length);
  for (const frame of bounds) {
    for (const e of edges) inside(e.box, frame, filter + ' marker ' + e.tag);
    for (const n of nodes) {
      if (n.glyphs.length) inside(n.badge, frame, filter + ' badge ' + n.tag);
      assert.equal(n.letters.length, n.glyphs.length);
      for (const box of n.letters) {
        inside(box, frame, filter + ' text ' + n.tag);
        const [x, y, w, h] = box;
        const [left, top, width, height] = n.badge;
        assert.ok(Math.abs(x + w / 2 - (left + width / 2)) < width / 2 &&
          Math.abs(y + h / 2 - (top + height / 2)) < height / 2, 'displaced text ' + n.tag);
      }
    }
  }
  // Measure the same pixels twice, with and without badges and the Press key.
  // A marker can have a valid SVG box yet be partly painted over by a badge.
  edges.forEach((e, i) => checkInk(filter + ' marker ' + e.tag,
    changedPixels(painted[i], masked[i]), changedPixels(bare[i], blank[i])));
  let index = edges.length;
  for (const n of nodes) for (const glyph of n.glyphs) {
    assert.ok(changedPixels(painted[index], masked[index]) > 0, 'missing glyph ' + glyph);
    index++;
  }
}

test('visibility check rejects clipping and the partial dots from the #67 All view', () => {
  // Simulate the recorded coverage at 741 × 850, classic scrollbars, 2×.
  // The healthy control and each damaged sample use the same paint verifier.
  function sample(pixels) {
    const data = Buffer.alloc(14 * 14 * 4);
    data.fill(255, 0, pixels * 4);
    return data.toString('base64');
  }
  for (const [tag, visible, full] of [['......', 72, 132], ['........', 83, 133]]) {
    const view = {edges: [{tag, box: [2, 2, 7, 7]}], nodes: [], bounds: [[0, 0, 10, 10]],
      painted: [sample(full)], masked: [sample(0)], bare: [sample(full)], blank: [sample(0)]};
    checkPaint(view, 'all');
    assert.throws(() => checkPaint({...view, painted: [sample(visible)]}, 'all'), /covered/);
    assert.throws(() => checkPaint({...view, painted: [sample(0)]}, 'all'), /missing/);
    view.edges[0].box[0] = -1;
    assert.throws(() => checkPaint(view, 'all'), /clipped/);
  }
});

for (const [width, height, scale] of [[1440, 900, 1], [741, 850, 2], [390, 844, 2], [568, 320, 1]]) {
  test('WebKit paints every settled path and label at ' + width + '×' + height + ' @' + scale + 'x',
    {skip: process.platform !== 'darwin' && 'requires macOS WebKit and osascript'}, () => {
      const views = render(width, height, scale, filters);
      assert.equal(views.length, 4);
      for (const [i, view] of views.entries()) {
        assert.deepEqual(view.size, [width, height]);
        assert.equal(view.desktop, width >= 741);
        // At 741 the reserved scrollbar can also engage narrow CSS in WebKit.
        if (width !== 741) assert.equal(view.fit, width >= 741 ? 'desktop' : width > height ? 'landscape' : 'portrait');
        checkMap(view, filters[i]);
        checkPaint(view, filters[i]);
      }
    });
}
