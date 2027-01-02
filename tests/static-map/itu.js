'use strict';

// Independent transcription of ITU-R M.1677-1, Annex 1, Part I §1.
// https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en
// Keep the table independent of the encoder, lookup tree and renderer.
const table = {
  letter: {
    A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', É: '..-..', F: '..-.', G: '--.', H: '....',
    I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-',
    R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..'
  },
  figure: {
    1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....',
    6: '-....', 7: '--...', 8: '---..', 9: '----.', 0: '-----'
  },
  punctuation: {
    '.': '.-.-.-', ',': '--..--', ':': '---...', '?': '..--..', "'": '.----.',
    '-': '-....-', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '"': '.-..-.'
  },
  sign: {'=': '-...-', '+': '.-.-.', '×': '-..-', '@': '.--.-.'},
  prosign: {
    Understood: '...-.', Error: '........', 'Invitation to transmit': '-.-',
    Wait: '.-...', 'End of work': '...-.-', 'Starting signal': '-.-.-'
  }
};

// Display spellings, operator shortcuts and category names are UI conventions.
const symbols = {Understood: 'OK', Error: 'ERR', 'Invitation to transmit': 'INV', Wait: 'WAIT',
  'End of work': 'END', 'Starting signal': 'GO', "'": '’', '-': '−', '"': '“”'};
const names = {
  É: 'Accented E', '.': 'Period', ',': 'Comma', ':': 'Colon or division',
  '?': 'Question or request to repeat', "'": 'Apostrophe', '-': 'Hyphen, dash or subtraction',
  '/': 'Fraction bar or division', '(': 'Open parenthesis', ')': 'Close parenthesis',
  '"': 'Quotation marks', '=': 'Double hyphen', '+': 'Cross or addition',
  '×': 'Multiplication', '@': 'Commercial at'
};
const groups = {letters: 'Letters', figures: 'Figures', signs: 'Punctuation & signs'};
const entries = Object.entries(table).flatMap(([category, row]) =>
  Object.entries(row).map(([label, code]) => ({category, label, code})));

function expected(filter) {
  const paths = new Map();
  for (const {category, label, code} of entries) {
    const group = {letter: 'letters', figure: 'figures'}[category] || 'signs';
    if (filter !== 'all' && filter !== group) continue;
    // Include unlabeled junctions. K/INV and X/× each share a single path.
    for (let i = 1; i <= code.length; i++) {
      const prefix = code.slice(0, i);
      if (!paths.has(prefix)) paths.set(prefix, []);
    }
    paths.get(code).push({group, glyph: symbols[label] || label, name: groups[group] + ' · ' + (names[label] || label)});
  }
  return paths;
}

module.exports = {entries, expected, filters: ['all', 'letters', 'figures', 'signs']};
