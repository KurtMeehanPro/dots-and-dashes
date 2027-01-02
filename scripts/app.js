(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const message = $('message'), speed = $('speed'), key = $('key'), caption = $('caption');
  let toolbar = false, playbackScroll = null;
  const tell = text => { $('status').textContent = text; };
  // Only the player follows the speed selector. Recognition stays at 1×.
  const hand = MorseInteraction.create({ onEvent: inputEvent });
  const player = MorseInteraction.create({ onEvent: playbackEvent, tailMs: 500 });
  let muted = false, sending = false, settling = false, played = false, held = null;
  let draft = '', preview = null, pending = false, gap = false, canSpace = false;
  let queuedSpace = false, valid = true;
  let encoded, ready = false, revision = 0, cursor = 0;
  const categories = ['all', 'letters', 'figures', 'signs'];
  let category = 'all';
  // scripts/tree.js renders into #tree. Only an explicit node selection emits
  // onSelect(code). trace('') clears the path. filter(name) takes a category above.
  // There is one native Press key. The renderer may position it at its root.
  const tree = globalThis.MorseTree?.mount($('tree'), { onSelect: audition, pressKey: key });
  const choices = code => Morse.lookup(code)?.labels.filter(e => e.category !== 'prosign') || [];

  function path(code) {
    const node = Morse.lookup(code);
    tree?.trace(node ? code : '');
    $('path').textContent = code;
    $('meaning').textContent = !code ? '' : !node ? 'Invalid path' :
      node.labels.map(e => e.label).join(' / ') || 'Continue the path';
  }
  function canCompose() {
    return !sending && !pending && held === null && $('bunker').hidden;
  }
  function canSelectNode() {
    return canCompose() && !preview && !draft;
  }
  function controls() {
    const busy = sending || !!preview || held !== null;
    const incomplete = pending || !!draft;
    const options = choices(draft);
    tree?.setSelectionEnabled(canSelectNode());
    key.disabled = sending || !!preview || !!draft;
    for (const name of categories) $(name).disabled = busy || incomplete;
    $('add').hidden = !options.length;
    $('add').disabled = busy;
    $('add').textContent = options.length ? 'Add ' + options[0].label : '';
    $('alt').hidden = options.length < 2;
    $('alt').disabled = busy;
    $('alt').textContent = options.length > 1 ? 'Add ' + options[1].label : '';
    const active = sending && !settling;
    const action = active ? (player.isPaused() ? 'Resume' : 'Pause') : 'Play';
    const play = $('play');
    const label = active && toolbar ? action : played ? 'Replay' : 'Play';
    play.disabled = !ready || incomplete || (busy && !settling && !(sending && toolbar));
    play.setAttribute('aria-label', label);
    play.title = $('play-label').textContent = label;
    $('stop').disabled = !busy && !incomplete;
    $('copy').disabled = $('share').disabled = $('send').disabled = !ready || busy || incomplete;
    $('spacebar').disabled = !canCompose() || !valid || message.value.length >= MorseShare.MAX_TEXT;
    speed.disabled = sending;
    if (!sending && playbackScroll !== null) {
      // Restore the toolbar when it unpins, unless the user has scrolled away.
      if (toolbar && window.scrollY === playbackScroll) $('studio').scrollIntoView({ block: 'start' });
      playbackScroll = null;
    }
    if (!sending) delete $('studio').dataset.short;
    $('transport').classList.toggle('playing', sending);
    $('clear').disabled = !message.value && !busy && !incomplete &&
      !$('path').textContent && category === 'all';
  }
  function invalidateCopy() {
    revision++;
    $('link').hidden = true;
    $('link').value = '';
  }
  function refresh(appending = false) {
    invalidateCopy();
    played = false;
    cursor = 0;
    caption.textContent = '';
    const text = message.value;
    let error = '';
    if (text.length > MorseShare.MAX_TEXT) error = 'Use up to 250 characters.';
    else if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(text)) error = 'Remove control characters.';
    encoded = Morse.encode(error ? '' : text);
    if (encoded.unsupported.length) {
      const names = encoded.unsupported.map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
      error = 'Unsupported characters: ' + names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '');
    }
    valid = !error;
    ready = valid && !!encoded.words.length;
    message.setAttribute('aria-invalid', String(!valid));
    $('validation').textContent = error;
    $('notation').value = encoded.notation;
    if (toolbar && appending) {
      // A key or tree tap must not move the next target out from under the pointer.
      for (const field of [message, $('notation')]) field.scrollTop = field.scrollHeight;
    } else sizeFields();
    tell('');
    controls();
  }
  function append(ch) {
    // A manual word gap precedes this character. A queued Spacebar follows it.
    const value = message.value + (gap && ch !== ' ' && !/\s$/.test(message.value) ? ' ' : '') + ch;
    const addSpace = queuedSpace && value.length < MorseShare.MAX_TEXT;
    queuedSpace = false;
    if (value.length > MorseShare.MAX_TEXT) {
      tell('Message full. Edit the text before adding more.');
      return false;
    }
    gap = false;
    message.value = addSpace ? value + ' ' : value;
    refresh(true);
    if (addSpace) tell('Space added.');
    return true;
  }

  function stop() {
    if (sending) tell('Stopped.');
    else if (draft || pending || preview) tell('');
    held = preview = null;
    sending = settling = pending = canSpace = queuedSpace = false;
    draft = '';
    hand.stop();
    player.stop();
    key.dataset.down = $('hand').dataset.down = 'false';
    path('');
    controls();
  }
  function finish(code) {
    const labels = Morse.lookup(code)?.labels || [];
    const text = choices(code);
    if (!text.length) queuedSpace = false;
    canSpace = false;
    draft = '';
    if (!labels.length) tell('Incomplete or invalid signal. Nothing added.');
    else if (!text.length) tell(labels[0].label + ' is an operator signal. Nothing added.');
    else if (labels.length === 1) canSpace = append(text[0].label);
    else {
      draft = code;
      tell('Shared code. Choose a label or stop to discard.');
    }
    controls();
  }
  function inputEvent(e) {
    if (e.source === 'manual') {
      if (e.type === 'markStart' || e.type === 'markEnd') {
        pending = e.type === 'markEnd';
        key.dataset.down = String(!pending);
        path(e.code);
      } else if (e.type === 'character') {
        pending = false;
        finish(e.code);
      } else if (e.type === 'word' && canSpace) gap = true;
      return;
    }
    if (!preview) return;
    if (e.type === 'markStart') path(e.code);
    if (e.type === 'end') {
      const code = preview;
      preview = null;
      finish(code);
    }
  }
  function audition(code) {
    if (!canSelectNode() || document.hidden || !code || !Morse.lookup(code)?.labels.length) return;
    hand.stop();
    canSpace = false;
    preview = code;
    controls();
    hand.play([[code]]);
  }
  for (const [i, id] of ['add', 'alt'].entries()) {
    $(id).onclick = () => {
      const entry = choices(draft)[i];
      if (!entry) return;
      hand.stop();
      if (append(entry.label)) draft = '';
      controls();
    };
  }
  function filter(name) {
    category = name;
    for (const id of categories) $(id).setAttribute('aria-pressed', String(id === name));
    tree?.filter(name);
    path('');
    controls();
  }
  $('filter').hidden = !tree;
  for (const name of categories) $(name).onclick = () => filter(name);

  function begin(id) {
    if (held !== null || key.disabled || document.hidden || !$('bunker').hidden) return;
    queuedSpace = false;
    held = id;
    if (!hand.press()) held = null;
    // press() may first drain an overdue, ambiguous character.
    if (draft) { hand.stop(); held = null; key.dataset.down = 'false'; path(draft); }
    controls();
  }
  function release(id) {
    if (held !== id) return;
    held = null;
    hand.release();
    controls();
  }
  key.onpointerdown = e => {
    if (e.button !== 0 || e.isPrimary === false || held !== null || key.disabled) return;
    e.preventDefault();
    key.focus({ preventScroll: true });
    begin(e.pointerId);
    if (held === e.pointerId) {
      try { key.setPointerCapture(e.pointerId); } catch {}
    }
  };
  // Assistive activation without a pointer or a held key is a short press.
  key.onclick = e => {
    if (e.detail === 0 && !e.pointerType && !key.disabled) {
      begin('assist');
      release('assist');
    }
  };
  window.addEventListener('pointerup', e => release(e.pointerId), true);
  const lost = e => { if (held === e.pointerId) stop(); };
  key.onlostpointercapture = lost;
  window.addEventListener('pointercancel', lost, true);
  window.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (e.key === 'Escape' && !$('stop').disabled) return stop();
    if (!(e.code === 'Space' && (e.target === document.body || e.target === key)) &&
        !(e.key === 'Enter' && e.target === key)) return;
    if (!$('bunker').hidden || key.disabled) return;
    e.preventDefault();
    if (!e.repeat) begin(e.code);
  });
  window.addEventListener('keyup', e => release(e.code), true);
  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

  // The collector accepts only these two fixed events. Never build a report from editor or link data.
  const countPlayback = (() => {
    if (location.origin !== 'https://kurtmeehanpro.github.io' ||
        !['/dots-and-dashes/', '/dots-and-dashes/index.html'].includes(location.pathname)) return () => {};

    function report(event) {
      try {
        fetch('https://km-analytics.kurt-meehan-pro.workers.dev/project-event', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({ project: 'dots_and_dashes', page: 'app', event }),
          credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true
        }).catch(() => {});
      } catch {
        // Delivery is best effort. Playback and editing must work offline.
      }
    }

    let away = false;
    window.addEventListener('pagehide', e => { if (e.isTrusted) away = true; });
    window.addEventListener('pageshow', e => {
      if (!e.isTrusted) return;
      away = false;
      report('page_view');
    });
    return () => { if (!away) report('playback_start'); };
  })();

  function playbackEvent(e) {
    if (!sending) return;
    if (e.type === 'markStart' || e.type === 'markEnd') {
      $('hand').dataset.down = String(e.type === 'markStart');
      if ($('bunker').hidden) path(e.code);
    } else if (e.type === 'character') {
      if (encoded.normalized[cursor] === ' ') cursor++;
      caption.textContent = encoded.normalized.slice(0, ++cursor);
      caption.scrollTop = caption.scrollHeight;
    } else if (e.type === 'tail') {
      settling = true;
      controls();
    } else if (e.type === 'end') {
      sending = settling = false;
      controls();
      tell('Playback complete.');
    }
  }
  function startPlayback(button, event) {
    if (button.disabled || document.hidden) return;
    stop();
    invalidateCopy();
    played = sending = true;
    cursor = 0;
    caption.textContent = '';
    tell('Playing…');
    controls();
    const started = player.play(encoded.words);
    if (started && event?.isTrusted && !event.defaultPrevented && event.currentTarget === button) {
      countPlayback();
    }
    fitPlayback();
    $($('bunker').hidden ? 'studio' : 'scene').scrollIntoView({ block: 'start' });
    if (toolbar && host === document.body) {
      // Reveal the lower branch without scrolling past the original tree position.
      const overflow = $('tree').getBoundingClientRect().bottom - window.innerHeight;
      if (overflow > 0) {
        window.scrollBy(0, Math.min(overflow, $('editor').getBoundingClientRect().height));
        playbackScroll = window.scrollY;
      }
    }
  }
  function togglePlayback(button, event) {
    if (button.disabled || document.hidden || event?.defaultPrevented) return;
    if (!sending || settling) return startPlayback(button, event);
    if (player.isPaused()) {
      if (player.resume()) tell('Playing…');
    } else if (player.pause()) tell('Paused.');
    controls();
  }
  $('play').onclick = event => togglePlayback($('play'), event);
  $('stop').onclick = () => { stop(); tell('Stopped.'); };
  // Reserve the wrapped height on edits and host resizes, never mid-morph.
  // Read both native textarea heights in one layout pass before painting.
  function sizeFields() {
    if (!toolbar) return;
    const editor = $('editor'), fields = [message, $('notation')];
    editor.dataset.measuring = '';
    const heights = fields.map(field => field.getBoundingClientRect().height);
    delete editor.dataset.measuring;
    fields.forEach((field, i) => field.style.setProperty('--field-height', heights[i] + 'px'));
  }

  // Preserve all four filters whenever the header and tree fit together.
  // Drop disabled filters first. At high zoom, keep every enabled action.
  function fitPlayback() {
    const studio = $('studio');
    delete studio.dataset.short;
    if (sending && studio.dataset.layout === 'mobile') {
      const room = window.innerHeight - $('tree').clientHeight;
      const header = $('filter').parentElement;
      if (header.offsetHeight >= room) studio.dataset.short = 'filters';
      if (header.offsetHeight >= room) studio.dataset.short = 'controls';
    }
  }

  // Measure the outer host, never the animated width of a category.
  // WebKit can scale container-query thresholds differently at page zoom.
  const host = $('studio').closest('main').parentElement;
  let fieldWidth;
  function sizeToolbar() {
    if (!toolbar) return;
    const width = host.clientWidth;
    const desktop = document.body.classList.contains('tree-desktop');
    // The desktop page still fits one row with a classic scrollbar.
    // Keep the existing wrap point for independently sized embeds.
    const oneRow = host === document.body || width >= 726;
    const layout = !desktop ? 'mobile' : width >= 1040 ? 'wide' : width >= 900 ? 'medium' :
      oneRow ? 'compact' : width >= 520 ? 'stacked' : 'small';
    const changed = $('studio').dataset.layout !== layout;
    if (changed) $('studio').dataset.layout = layout;
    if (changed || width !== fieldWidth) {
      fieldWidth = width;
      sizeFields();
    }
    if (sending) fitPlayback();
  }
  if (host !== document.body) {
    new ResizeObserver(() => requestAnimationFrame(sizeToolbar)).observe(host);
  }

  // Keep the same controls in the editor across resizes. Only Sparks
  // needs them moved to its own transport.
  function placeControls() {
    const editing = $('bunker').hidden;
    if (editing === toolbar) return;
    const focus = document.activeElement;
    const actions = $('actions'), editor = $('editor');
    toolbar = editing;
    if (editing) {
      $('filter').before(actions);
      actions.prepend($('send'));
      actions.append($('copy'), $('clear'));
      $('tree').before(editor);
      fieldWidth = undefined;
      sizeToolbar();
    } else {
      delete $('studio').dataset.layout;
      $('transport').prepend(actions);
      $('share').after($('send'));
      $('message').after($('clear'));
      $('notation').after($('copy'));
      $('studio').after(editor);
    }
    controls();
    if (focus && (actions.contains(focus) || editor.contains(focus))) focus.focus({preventScroll: true});
  }
  window.addEventListener('resize', sizeToolbar);
  function view(bunker) {
    stop();
    invalidateCopy();
    caption.textContent = '';
    document.body.dataset.view = bunker ? 'bunker' : 'simple';
    $('bunker').hidden = $('back').hidden = !bunker;
    $('studio').hidden = $('editor').hidden = $('clear').hidden = bunker;
    $('filter').hidden = bunker || !tree;
    $('spacebar').hidden = $('send').hidden = bunker;
    placeControls();
    controls();
    $(bunker ? 'play' : 'message').focus();
    tell('');
  }
  $('send').onclick = () => { if (!$('send').disabled) view(true); };
  $('back').onclick = () => view(false);
  function audioSettings() {
    invalidateCopy();
    hand.setMuted(muted);
    player.setMuted(muted);
    player.setSpeed(Number(speed.value));
    $('mute').setAttribute('aria-pressed', String(muted));
    $('mute').title = $('mute-label').textContent = muted ? 'Unmute' : 'Mute';
    $('multiplier').textContent = speed.value + '×';
  }
  speed.onchange = audioSettings;
  $('mute').onclick = () => { muted = !muted; audioSettings(); };
  $('spacebar').onclick = () => {
    if ($('spacebar').disabled || document.hidden) return;
    if (preview || draft) {
      queuedSpace = true;
      tell(draft ? 'Space queued. Choose a label or stop to discard.' : 'Space queued.');
      return;
    }
    if (!ready || /\s$/.test(message.value)) return;
    canSpace = false; // Ignore any pending word boundary from the last manual mark.
    if (append(' ')) tell('Space added.');
  };
  message.oninput = () => { stop(); gap = false; refresh(); };
  $('clear').onclick = () => {
    message.value = '';
    message.oninput();
    filter('all');
    key.focus({ preventScroll: true });
  };

  async function copy(share) {
    if (!ready) return;
    const local = share && location.protocol === 'file:';
    const out = $(share ? 'link' : 'notation');
    const request = ++revision;
    if (share) {
      const hash = MorseShare.encode({ text: message.value, speed: Number(speed.value), muted });
      out.value = local ? hash : location.origin + location.pathname + hash;
      out.hidden = false;
    }
    const value = out.value;
    const current = () => revision === request && out.value === value;
    const note = local ? 'Local preview. Append this fragment to another copy of the page.' : '';
    try {
      await navigator.clipboard.writeText(value);
      if (current()) tell(note || (share ? 'Link copied.' : 'Morse copied.'));
    } catch {
      if (!current()) return;
      out.focus();
      out.select();
      tell('Use Copy on the selection. ' + note);
    }
  }
  $('copy').onclick = () => copy(false);
  $('share').onclick = () => copy(true);
  function restore({initial = false} = {}) {
    stop();
    hand.clearReplay();
    player.clearReplay();
    gap = false;
    const hash = location.hash;
    const value = MorseShare.decode(hash);
    // Only the initial load without a link may keep an existing editor draft.
    if (!initial || hash) message.value = value?.text ?? '';
    if (value) {
      speed.value = String(value.speed);
      muted = value.muted;
    }
    audioSettings();
    refresh();
    if (!initial) view(false);
    if (!value && hash) tell('Invalid shared link. Enter a message or request a new link.');
  }
  window.addEventListener('hashchange', () => restore());
  for (const [id, file] of [['room', 'room'], ['up', 'key-up'], ['down', 'key-down']]) {
    const image = $(id);
    image.onload = () => { image.hidden = false; };
    image.src = 'assets/war-bunker/' + file + '.webp';
  }
  placeControls();
  restore({initial: true});
})();
