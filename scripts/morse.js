// ITU-R M.1677-1 (2009), Annex 1, Part I, sections 1, 3 and 4.
// https://www.itu.int/dms_pubrec/itu-r/rec/m/R-REC-M.1677-1-200910-I!!PDF-E.pdf
(function () {
  'use strict';

  const entries = [];
  function add(category, label, code, ...aliases) {
    entries.push(Object.freeze({ category, label, code, aliases: Object.freeze(aliases) }));
  }

  const letters = [
    '.-', '-...', '-.-.', '-..', '.', '..-.', '--.', '....', '..', '.---',
    '-.-', '.-..', '--', '-.', '---', '.--.', '--.-', '.-.', '...', '-',
    '..-', '...-', '.--', '-..-', '-.--', '--..'
  ];
  letters.forEach((code, i) => add('letter', String.fromCharCode(65 + i), code));
  add('letter', 'É', '..-..', 'accented E');
  for (let n = 0; n < 10; n++) {
    const code = n <= 5 ? '.'.repeat(n) + '-'.repeat(5 - n)
                        : '-'.repeat(n - 5) + '.'.repeat(10 - n);
    add('figure', String(n), code);
  }

  add('punctuation', '.', '.-.-.-', 'period', 'full stop');
  add('punctuation', ',', '--..--', 'comma');
  add('punctuation', ':', '---...', 'colon', 'division');
  add('punctuation', '?', '..--..', 'question mark', 'repeat request');
  add('punctuation', "'", '.----.', 'apostrophe');
  add('punctuation', '-', '-....-', 'hyphen', 'dash', 'minus');
  add('punctuation', '/', '-..-.', 'fraction bar', 'division');
  add('punctuation', '(', '-.--.', 'open parenthesis');
  add('punctuation', ')', '-.--.-', 'close parenthesis');
  add('punctuation', '"', '.-..-.', 'quotation mark');
  add('sign', '=', '-...-', 'double hyphen');
  add('sign', '+', '.-.-.', 'plus', 'cross');
  add('sign', '×', '-..-', 'multiply');
  add('sign', '@', '.--.-.', 'at');

  // Mnemonics are explicit operator shortcuts, never directives in typed text.
  add('prosign', 'Understood', '...-.', 'SN', 'VE');
  add('prosign', 'Error', '........', 'HH');
  add('prosign', 'Invitation to transmit', '-.-', 'K');
  add('prosign', 'Wait', '.-...', 'AS');
  add('prosign', 'End of work', '...-.-', 'SK', 'VA');
  add('prosign', 'Starting signal', '-.-.-', 'KA', 'CT');
  Object.freeze(entries);

  const branch = code => ({ code, labels: [], dot: null, dash: null });
  const root = branch('');
  const textCodes = new Map(), operators = new Map();
  for (const entry of entries) {
    let node = root;
    for (const mark of entry.code) {
      const side = mark === '.' ? 'dot' : 'dash';
      if (!node[side]) node[side] = branch(node.code + mark);
      node = node[side];
    }
    node.labels.push(entry);
    if (entry.category === 'prosign') {
      for (const name of [entry.label, ...entry.aliases]) {
        operators.set(name.toUpperCase(), entry.code);
      }
    } else textCodes.set(entry.label, entry.code);
  }
  function seal(node) {
    if (!node) return;
    seal(node.dot);
    seal(node.dash);
    Object.freeze(node.labels);
    Object.freeze(node);
  }
  seal(root);

  function lookup(prefix) {
    if (typeof prefix !== 'string') return null;
    let node = root;
    for (const mark of prefix) {
      node = mark === '.' ? node.dot : mark === '-' ? node.dash : null;
      if (!node) return null;
    }
    return node;
  }

  function prosign(name) {
    return typeof name === 'string' ? operators.get(name.trim().toUpperCase()) ?? null : null;
  }

  function normalize(text) {
    // Explicit spellings only. Do not compatibility-fold arbitrary user input.
    return text.replace(/[Ee]\u0301/g, 'É').replace(/[a-zé]/g, c => c.toUpperCase())
      .replace(/\p{White_Space}+/gu, ' ').replace(/^ | $/g, '')
      .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑–—−]/g, '-')
      .replace(/×/g, 'X').replace(/⁄/g, '/')
      // Only a prime after a digit denotes minutes or seconds. " stays a quote.
      .replace(/(\d)([′″])/g, (_, d, p) => d + (p === '′' ? "'" : "''"))
      // Distinguish 1¾ or 1 3/4 from literal 13/4. Prefer the whole on the left.
      .replace(/(\d)?([¼½¾⅐-⅞↉])/gu, (_, d, f) =>
        (d ? d + '-' : '') + f.normalize('NFKC').replace('⁄', '/'))
      .replace(/(^|[^⁰¹²³⁴-⁹])([⁰¹²³⁴-⁹]+\/[₀-₉0-9]+)/gu, (_, before, f) =>
        before + (/\d/.test(before) ? '-' : '') + f.normalize('NFKC'))
      .replace(/(^| )(\d+) (\d+\/\d+)/g, '$1$2-$3')
      .replace(/(^| )(\d+\/\d+) (\d+)(?= |$)/g, '$1$2-$3')
      .replace(/(\d) ?(?=[%‰])/g, '$1-')
      .replace(/%/g, '0/0').replace(/‰/g, '0/00');
  }

  // Each word contains one code per transmitted character. A written slash
  // becomes -..-. in the data. A bare slash in copy notation separates words.
  // Use : or / explicitly for division. Reject ambiguous ÷ and all unknowns.
  function encode(text) {
    if (typeof text !== 'string') throw new TypeError('Expected a string');
    const normalized = normalize(text);
    const invalid = new Set();
    for (const c of normalized) if (c !== ' ' && !textCodes.has(c)) invalid.add(c);
    const words = invalid.size || !normalized ? [] :
      normalized.split(' ').map(word => Array.from(word, c => textCodes.get(c)));
    const notation = words.map(word => word.join(' ')).join(' / ');
    return { normalized, words, notation, unsupported: [...invalid] };
  }

  const api = Object.freeze({ entries, root, lookup, encode, prosign });
  globalThis.Morse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
