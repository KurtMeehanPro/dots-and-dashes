(() => {
  'use strict';
  const Morse = typeof module === 'object' ? require('./morse.js') : globalThis.Morse;
  const speeds = [0.25, 0.5, 1];
  const MAX_TEXT = 250;
  // #dd1.<speed index><mute bit>.<URI component>. No execution flags.
  const MAX_HASH = 8 + 9 * MAX_TEXT;

  function encode({text, speed = 1, muted = false}) {
    if (typeof text !== 'string' || text.length > MAX_TEXT ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(text) ||
        !Morse.encode(text).words.length) throw new RangeError('Invalid Morse message');
    const index = speeds.indexOf(speed);
    if (index < 0 || typeof muted !== 'boolean') throw new RangeError('Invalid settings');
    return '#dd1.' + index + Number(muted) + '.' + encodeURIComponent(text);
  }

  // Pure data only. The caller displays text via value or textContent.
  function decode(hash) {
    if (typeof hash !== 'string' || hash.length > MAX_HASH) return null;
    const match = /^#dd1\.([012])([01])\.(.+)$/.exec(hash);
    if (!match) return null;
    try {
      const value = {text: decodeURIComponent(match[3]), speed: speeds[match[1]], muted: match[2] === '1'};
      return encode(value) === hash ? value : null;
    } catch {
      return null;
    }
  }

  const api = Object.freeze({encode, decode, MAX_TEXT});
  if (typeof module === 'object') module.exports = api;
  else globalThis.MorseShare = api;
})();
