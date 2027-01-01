(() => {
  'use strict';

  // ITU-R M.1677-1, Annex 1, Part I §2. Each gap replaces shorter gaps.
  const UNITS = Object.freeze({dot: 1, dash: 3, symbolGap: 1, characterGap: 3, wordGap: 7});
  // Project default. PARIS plus its following word space spans 50 units.
  const DEFAULT_WPM = 12;

  function unitMs(options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Expected {wpm, speed}');
    }
    const {wpm = DEFAULT_WPM, speed = 1} = options;
    if (!Number.isFinite(wpm) || wpm <= 0 || ![0.25, 0.5, 1].includes(speed)) {
      throw new RangeError('Use positive WPM and speed 0.25, 0.5 or 1');
    }
    const ms = 1200 / (wpm * speed);
    if (!Number.isFinite(ms)) throw new RangeError('Dot duration overflow');
    return ms;
  }

  // Each word is an array of encoded characters, e.g. [['.-', '-'], ['..']].
  // Only dot and dash are keyed. Gaps carry the next mark's source indices.
  // All times are absolute offsets from playback start, start inclusive, end exclusive.
  function buildTimeline(words, options) {
    if (!Array.isArray(words)) throw new TypeError('Expected an array of words');
    const ms = unitMs(options);
    const segments = [];
    let totalUnits = 0;

    function add(kind, wordIndex, charIndex, symbolIndex) {
      const startUnit = totalUnits;
      const units = UNITS[kind];
      totalUnits += units;
      const endMs = totalUnits * ms;
      if (!Number.isFinite(endMs)) throw new RangeError('Message duration overflow');
      segments.push({kind, wordIndex, charIndex, symbolIndex, startUnit, units,
        startMs: startUnit * ms, endMs});
    }

    for (const [w, word] of words.entries()) {
      if (!Array.isArray(word)) throw new TypeError('Expected an array of characters');
      for (const [c, code] of word.entries()) {
        if (typeof code !== 'string' || !code || /[^.-]/.test(code)) {
          throw new TypeError('Expected a nonempty dot/dash code');
        }
        if (totalUnits) add(c === 0 ? 'wordGap' : 'characterGap', w, c, 0);
        for (let s = 0; s < code.length; s++) {
          if (s) add('symbolGap', w, c, s);
          add(code[s] === '.' ? 'dot' : 'dash', w, c, s);
        }
      }
    }
    return {unitMs: ms, totalUnits, durationMs: totalUnits * ms, segments};
  }

  const api = Object.freeze({DEFAULT_WPM, UNITS, unitMs, buildTimeline});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.MorseTiming = api;
})();
