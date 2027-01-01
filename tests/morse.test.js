'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { entries, root, lookup, encode, prosign } = require('../scripts/morse.js');

test('every entry is reachable exactly once, including empty intermediate nodes', () => {
  const found = [];
  let occupied = 0;
  function visit(n, code) {
    if (!n) return;
    assert.equal(n.code, code);
    assert.equal(lookup(code), n);
    assert.ok(Object.isFrozen(n) && Object.isFrozen(n.labels));
    if (n.labels.length) occupied++;
    for (const e of n.labels) {
      assert.equal(e.code, code);
      found.push(e);
    }
    visit(n.dot, code + '.');
    visit(n.dash, code + '-');
  }
  visit(root, '');
  assert.equal(occupied, 55);
  assert.equal(found.length, 57);
  assert.deepEqual(new Set(found), new Set(entries));
  assert.equal(lookup('......').labels.length, 0);
  assert.equal(lookup('.........'), null);
  assert.equal(lookup('.?'), null);
});

test('letters by tree depth, accented E and all figures', () => {
  for (const [depth, row] of ['ET', 'IANM', 'SURWDKGO'].entries()) {
    for (const [i, ch] of [...row].entries()) {
      const code = i.toString(2).padStart(depth + 1, '0').replaceAll('0', '.').replaceAll('1', '-');
      assert.equal(encode(ch).notation, code);
    }
  }
  assert.equal(encode('HVFLPJBXCYZQ').notation,
    '.... ...- ..-. .-.. .--. .--- -... -..- -.-. -.-- --.. --.-');
  assert.equal(encode('éÉe\u0301').notation, '..-.. ..-.. ..-..');
  assert.equal(encode('0123456789').notation,
    '----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.');
});

test('all punctuation and signs, with distinct slash and word spacing', () => {
  assert.equal(encode(".,:?'−/()“=+×@").notation,
    '.-.-.- --..-- ---... ..--.. .----. -....- -..-. -.--. -.--.- .-..-. -...- .-.-. -..- .--.-.');
  assert.deepEqual(encode(' a/\t b\n'), {
    normalized: 'A/ B', words: [['.-', '-..-.'], ['-...']],
    notation: '.- -..-. / -...', unsupported: []
  });
  assert.deepEqual(lookup('-.-').labels.map(e => e.category), ['letter', 'prosign']);
  assert.deepEqual(lookup('-..-').labels.map(e => e.label), ['X', '×']);
});

test('operator codes require an explicit call', () => {
  const cases = { SN: '...-.', VE: '...-.', HH: '........', K: '-.-', AS: '.-...',
    SK: '...-.-', VA: '...-.-', KA: '-.-.-', CT: '-.-.-' };
  for (const [name, code] of Object.entries(cases)) assert.equal(prosign(name), code);
  assert.equal(prosign('wait'), '.-...');
  assert.equal(prosign('unknown'), null);
  assert.equal(encode('SK HH AS').notation, '... -.- / .... .... / .- ...');
  assert.equal(encode('<SK>').notation, '');
});

test('section 3 signs, quotes and prime marks', () => {
  assert.equal(encode('× % ‰').normalized, 'X 0/0 0/00');
  assert.equal(encode('2%').notation, '..--- -....- ----- -..-. -----');
  assert.equal(encode('4½‰').normalized, '4-1/2-0/00');
  assert.equal(encode('4¹⁄₂‰').normalized, '4-1/2-0/00');
  assert.equal(encode('1/2 %').normalized, '1/2-0/0');
  assert.equal(encode('1′15″').notation, '.---- .----. .---- ..... .----. .----.');
  assert.equal(encode('“5”').notation, '.-..-. ..... .-..-.');
  assert.equal(encode('it’s').normalized, "IT'S");
});

test('section 4 keeps groups intact and preserves ambiguous literal fractions', () => {
  for (const [input, expected] of [
    ['x1 25th 30me', 'X1 25TH 30ME'], ['1¾', '1-3/4'], ['1 3/4', '1-3/4'],
    ['13/4', '13/4'], ['¾ 8', '3/4-8'], ['363½ 4 5642', '363-1/2 4 5642']
  ]) assert.equal(encode(input).normalized, expected);
});

test('invalid text never produces a partial message', () => {
  assert.deepEqual(encode('A÷ß🚀÷\u200b″').unsupported, ['÷', 'ß', '🚀', '\u200b', '″']);
  for (const input of ['<tag>', 'ß', 'a\u0000b', 'О', 'A☃', '\ud800']) {
    const result = encode(input);
    assert.ok(result.unsupported.length);
    assert.deepEqual(result.words, []);
    assert.equal(result.notation, '');
  }
  assert.deepEqual(encode(' \n '), { normalized: '', words: [], notation: '', unsupported: [] });
  assert.throws(() => encode(null), TypeError);
});
