'use strict';
const assert = require('node:assert/strict');
const {expected} = require('./itu.js');

const colors = {letters: '#006e64', figures: '#ffc756', signs: '#bc3f2b'};

// Native WebKit resolves a presentation attribute to CSS rgb().
function color(value) {
  const rgb = value?.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return rgb ? '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('') : value;
}
const distance = ([x, y], [u, v]) => Math.hypot(u - x, v - y);
const center = ([x, y, w, h]) => [x + w / 2, y + h / 2];

function onSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  return t >= 0 && t <= 1 && distance(p, [a[0] + t * dx, a[1] + t * dy]) < 0.05;
}

// Recover the sequence from the drawing. Only then check data-code and data-path.
// Coordinates are either SVG units (portable fixture) or CSS pixels (WebKit).
function checkMap({root, edges, nodes}, filter) {
  const paths = expected(filter);
  const seen = new Set();
  assert.equal(edges.length, paths.size, filter + ' connector count');
  assert.equal(nodes.length, paths.size, filter + ' node count');

  function visit(origin, prefix) {
    // The HTML Press button is rounded to layout pixels independently of the SVG.
    for (const edge of edges) {
      if (distance(origin, edge.from) >= (prefix ? 0.05 : 1)) continue;
      const {from, via, to, shape, box} = edge;
      const [, , w, h] = box;
      const dot = shape === 'circle' && Math.abs(w - h) < 0.05;
      const dash = shape === 'rect' && w > 2.5 * h;
      assert.ok(w > 0 && h > 0 && (dot || dash), 'bad marker at ' + edge.tag);
      const code = prefix + (dot ? '.' : '-');
      assert.ok(paths.has(code) && !seen.has(code), 'unexpected or repeated path ' + code);
      seen.add(code);
      assert.equal(edge.tag, code, 'connector ' + code);
      const mid = center(box);
      assert.ok(onSegment(mid, from, via || to) || (via && onSegment(mid, via, to)), 'off path ' + code);
      const matches = nodes.filter(n => distance(n.at, to) < 0.05);
      assert.equal(matches.length, 1, 'endpoint ' + code);
      const [node] = matches, labels = paths.get(code);
      const spoken = Array.from(code, s => s === '.' ? 'dot' : 'dash').join(' ');
      const name = labels.length ? labels.map(l => l.name).join(' / ') + '  ' + spoken : 'Prefix ' + spoken;
      assert.equal(node.tag, code);
      assert.equal(node.role, labels.length ? 'button' : 'group', code);
      assert.equal(node.tab, labels.length ? '0' : '-1', code);
      assert.equal(node.aria, name, 'accessible name ' + code);
      assert.equal(node.title, name, 'title ' + code);
      assert.deepEqual(node.glyphs, labels.map(l => l.glyph), 'visible label ' + code);
      assert.equal(color(node.color), colors[labels[0]?.group], 'category ' + code);
      visit(node.at, code);
    }
  }
  visit(root, '');
  assert.deepEqual(seen, new Set(paths.keys()), filter + ' unreachable paths');
}
module.exports = {checkMap};
