(() => {
  'use strict';
  const common = typeof module === 'object';
  const timing = common ? require('./timing.js') : globalThis.MorseTiming;
  const morse = common ? require('./morse.js') : globalThis.Morse;
  const longest = Math.max(...morse.entries.map(entry => entry.code.length));
  const realClock = {
    now: () => performance.now(),
    set: (fn, ms) => setTimeout(fn, ms),
    clear: id => clearTimeout(id)
  };

  // One voice. The audio clock owns every playback edge, including the final stop.
  function voice(Audio, clock) {
    let ctx, osc, envelope, generation = 0;
    function quiet(fade = false) {
      generation++;
      // A mid-mark pause can cut a nonzero sample. Release just the outgoing voice.
      if (fade && osc) {
        try {
          const outgoing = osc, now = ctx.currentTime;
          const level = envelope.value;
          envelope.cancelScheduledValues(now);
          envelope.setValueAtTime(level, now);
          envelope.linearRampToValueAtTime(0, now + 0.003);
          outgoing.onended = () => outgoing.disconnect();
          outgoing.stop(now + 0.003);
          osc = null;
          return;
        } catch {} // Fall through to immediate silence on older Web Audio engines.
      }
      try { osc?.stop(); } catch {}
      try { osc?.disconnect(); } catch {}
      osc = null;
    }
    function sound(plan) {
      quiet();
      if (!Audio) return;
      const id = generation;
      function schedule() {
        if (id !== generation) return;
        const base = ctx.currentTime;
        const origin = plan ? base - (clock.now() - plan.start) / 1000 : base;
        const end = plan && origin + plan.durationMs / 1000;
        if (plan && end <= base) return;
        const gain = ctx.createGain();
        envelope = gain.gain;
        osc = ctx.createOscillator();
        osc.frequency.value = 600;
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0, base);
        if (plan) {
          for (const s of plan.segments) {
            if (s.kind !== 'dot' && s.kind !== 'dash') continue;
            const a = Math.max(base, origin + s.startMs / 1000);
            const b = origin + s.endMs / 1000;
            if (b <= a) continue;
            const ramp = Math.min(0.004, (b - a) / 3);
            gain.gain.setValueAtTime(0, a);
            gain.gain.linearRampToValueAtTime(0.08, a + ramp);
            gain.gain.setValueAtTime(0.08, b - ramp);
            gain.gain.linearRampToValueAtTime(0, b);
          }
        } else gain.gain.linearRampToValueAtTime(0.08, base + 0.004);
        osc.start(base);
        if (plan) osc.stop(end);
      }
      try {
        ctx ??= new Audio();
        if (ctx.state === 'running') schedule();
        else ctx.resume().then(schedule).catch(() => { if (id === generation) quiet(); });
      } catch { quiet(); }
    }
    function close() {
      quiet();
      try { ctx?.close().catch(() => {}); } catch {}
    }
    return {sound, quiet, close};
  }

  function create({onEvent = () => {}, speed = 1, muted = false, tailMs = 0, clock = realClock,
    Audio = globalThis.AudioContext || globalThis.webkitAudioContext} = {}) {
    if (!Number.isFinite(tailMs) || tailMs < 0) throw new RangeError('Invalid playback tail');
    let unit = timing.unitMs({speed});
    const tone = voice(Audio, clock);
    let down = null, prefix = '', job = null, last = null, disposed = false;

    function emit(type, source, atMs, code = '', mark = null) {
      const labels = code ? morse.lookup(code)?.labels.map(x => x.label) || [] : [];
      onEvent({type, source, atMs, code, mark, labels});
    }
    function clear() {
      if (job) clock.clear(job.timer);
      job = null;
    }
    function stop() {
      const source = job?.source || (down !== null ? 'manual' : null);
      clear();
      down = null;
      prefix = '';
      tone.quiet();
      if (source) emit('stop', source, clock.now());
    }

    // Drain overdue events in order. Stale callbacks cannot operate on a new job.
    function pump(batch, through = null) {
      while (job === batch && batch.pausedAt == null) {
        const [offset, type, code, mark] = batch.events[batch.index];
        const at = batch.start + offset;
        const wait = at - (through ?? clock.now());
        if (wait > 0) {
          if (through === null) batch.timer = clock.set(() => pump(batch), Math.ceil(wait));
          return;
        }
        if (type === 'character') prefix = '';
        if (type === 'end') tone.quiet();
        if (++batch.index === batch.events.length) job = null;
        emit(type, batch.source, at, code, mark);
      }
    }

    function press() {
      if (disposed || down !== null || job?.source === 'playback') return false;
      if (job) {
        const pending = job;
        clock.clear(pending.timer);
        pump(pending, clock.now());
        if (disposed || down !== null || (job && job !== pending)) return false;
        job = null;
      }
      down = clock.now();
      if (!muted) tone.sound();
      emit('markStart', 'manual', down, prefix);
      return true;
    }
    function release() {
      if (down === null) return false;
      const start = clock.now();
      const mark = start - down < 2 * unit ? '.' : '-';
      down = null;
      tone.quiet();
      // One extra mark keeps an overlong sequence invalid without unbounded growth.
      if (prefix.length <= longest) prefix += mark;
      // Recognition midpoints measured from the same release, never cumulative.
      const batch = job = {source: 'manual', start, index: 0,
        events: [[2 * unit, 'character', prefix], [5 * unit, 'word']]};
      emit('markEnd', 'manual', start, prefix, mark);
      pump(batch);
      return true;
    }

    function play(words) {
      if (disposed) return false;
      const plan = timing.buildTimeline(words, {speed});
      stop();
      if (disposed || down !== null || job || !plan.segments.length) return false;
      last = words.map(word => word.slice());
      const events = [];
      for (const s of plan.segments) {
        if (s.kind === 'wordGap') events.push([s.startMs, 'word']);
        if (s.kind !== 'dot' && s.kind !== 'dash') continue;
        const code = last[s.wordIndex][s.charIndex];
        const i = s.symbolIndex, mark = code[i];
        events.push([s.startMs, 'markStart', code.slice(0, i + 1), mark],
          [s.endMs, 'markEnd', code.slice(0, i + 1), mark]);
        if (i + 1 === code.length) events.push([s.endMs, 'character', code]);
      }
      // Hold the presentation only. The audio clock still releases at the last mark.
      if (tailMs) events.push([plan.durationMs, 'tail']);
      events.push([plan.durationMs + tailMs, 'end']);
      const batch = job = {...plan, source: 'playback', start: clock.now(), index: 0, events};
      if (!muted) tone.sound(batch);
      pump(batch);
      return true;
    }
    function isPaused() { return job?.pausedAt != null; }
    function pause() {
      if (job?.source !== 'playback' || isPaused()) return false;
      const batch = job, now = clock.now();
      clock.clear(batch.timer);
      // Commit edges already due, even if the UI timer was late. The tail stays replayable.
      if (now >= batch.start + batch.durationMs) {
        pump(batch);
        return false;
      }
      pump(batch, now);
      if (job !== batch) return false;
      batch.pausedAt = now;
      tone.quiet(true);
      return true;
    }
    function resume() {
      if (!isPaused()) return false;
      // Keep the event cursor and partial interval. A fresh identity rejects pre-pause callbacks.
      const elapsed = job.pausedAt - job.start;
      const batch = job = {...job, start: clock.now() - elapsed, pausedAt: null};
      if (!muted) tone.sound(batch);
      pump(batch);
      return true;
    }
    // Ordinary Stop keeps its replay snapshot. Replacing a greeting must not.
    function clearReplay() { last = null; }
    function setSpeed(next) {
      const ms = timing.unitMs({speed: next});
      if (ms !== unit) stop();
      unit = ms;
      speed = next;
    }
    function setMuted(next) {
      if (disposed || muted === Boolean(next)) return;
      muted = Boolean(next);
      if (muted) tone.quiet();
      else if (down !== null) tone.sound();
      else if (job?.source === 'playback' && !isPaused()) tone.sound(job);
    }
    const hide = () => { if (globalThis.document?.hidden) stop(); };
    globalThis.addEventListener?.('blur', stop);
    globalThis.addEventListener?.('pagehide', stop);
    globalThis.document?.addEventListener('visibilitychange', hide);
    function dispose() {
      if (disposed) return;
      disposed = true;
      globalThis.removeEventListener?.('blur', stop);
      globalThis.removeEventListener?.('pagehide', stop);
      globalThis.document?.removeEventListener('visibilitychange', hide);
      stop();
      tone.close();
    }
    return {press, release, play, pause, resume, isPaused, replay: () => !!last && play(last), stop, clearReplay,
      setSpeed, setMuted, dispose, isPlaying: () => job?.source === 'playback' && !isPaused()};
  }

  const api = Object.freeze({create});
  if (common) module.exports = api;
  else globalThis.MorseInteraction = api;
})();
