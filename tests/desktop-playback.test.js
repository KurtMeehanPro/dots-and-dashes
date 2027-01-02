'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {resolve} = require('node:path');

// Runs inside the local page. Use the actual element at each button's center:
// calling button.click() directly would bypass an overlapping status panel.
function playbackHits() {
  Object.defineProperty(document, 'hidden', {value: false});
  const byId = id => document.getElementById(id);
  function hit(id) {
    const r = byId(id).getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return el?.closest('button') || el;
  }
  const play = byId('play');
  function state() {
    return {
      hits: ['play', 'stop', 'mute'].map(id => hit(id)?.id),
      name: play.getAttribute('aria-label'),
      icons: [...play.querySelectorAll('svg')].map(icon => !!icon.getClientRects().length),
      focused: document.activeElement === play
    };
  }
  byId('message').value = 'SOS';
  byId('message').dispatchEvent(new Event('input'));
  byId('mute').click();
  play.focus();
  hit('play')?.click();
  const result = {
    width: innerWidth,
    desktop: document.body.classList.contains('tree-desktop'),
    narrow: matchMedia('(max-width: 740px)').matches,
    playing: byId('transport').classList.contains('playing'),
    active: state()
  };
  if (!result.desktop) {
    const tree = byId('tree').getBoundingClientRect();
    const header = document.querySelector('header').getBoundingClientRect();
    result.treeVisible = tree.top >= header.bottom - 1 && tree.bottom <= innerHeight + 2;
  }
  hit('play')?.click();
  result.paused = state();
  hit('mute')?.click();
  result.unmuted = byId('mute').getAttribute('aria-pressed') === 'false';
  hit('stop')?.click();
  result.stopped = byId('stop').disabled;
  if (!result.desktop) {
    result.restored = ['all', 'letters', 'figures', 'signs'].every(id =>
      !byId(id).disabled && byId(id).getBoundingClientRect().width >= 44);
  }
  return JSON.stringify(result);
}

// macOS JavaScript for Automation hosts offscreen WebKit in its own process.
// The scrollbar argument applies only to this process. No Safari or server needed.
function webKit(probe, sizes) {
  ObjC.import('Cocoa');
  ObjC.import('WebKit');
  $.NSApplication.sharedApplication;
  const file = $.NSFileManager.defaultManager.currentDirectoryPath.stringByAppendingPathComponent('index.html');
  const request = $.NSURLRequest.requestWithURL($.NSURL.fileURLWithPath(file));
  return JSON.stringify(sizes.map(size => {
    const frame = $.NSMakeRect(0, 0, size[0], size[1]);
    const window = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(frame, 0, 2, false);
    const view = $.WebView.alloc.initWithFrameFrameNameGroupName(frame, '', '');
    window.contentView = view;
    view.mainFrame.loadRequest(request);
    const run = code => ObjC.unwrap(view.stringByEvaluatingJavaScriptFromString(code));
    const deadline = Date.now() + 5000;
    while (run("typeof document.getElementById('play')?.onclick") !== 'function') {
      if (Date.now() >= deadline) throw Error('Local editor did not load');
      $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.02));
    }
    return JSON.parse(run(probe));
  }));
}

function runProbe(fn, viewports, scrollbars = 'Always') {
  const sizes = viewports.map(size => Array.isArray(size) ? size : [size, 850]);
  const probe = '(' + fn + ')()';
  const output = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-', '-AppleShowScrollBars', scrollbars], {
    cwd: resolve(__dirname, '..'),
    input: '(' + webKit + ')(' + JSON.stringify(probe) + ',' + JSON.stringify(sizes) + ')',
    encoding: 'utf8', timeout: 15000
  });
  return JSON.parse(output);
}

const hits = ['play', 'stop', 'mute'];
const playback = {
  playing: true,
  active: {hits, name: 'Pause', icons: [false, true], focused: true},
  paused: {hits, name: 'Resume', icons: [true, false], focused: true},
  unmuted: true, stopped: true
};

test('classic scrollbars leave desktop Stop and Mute reachable during playback and pause',
  {skip: process.platform !== 'darwin'}, () => {
    const widths = [741, 742];
    assert.deepEqual(runProbe(playbackHits, widths), widths.map(width => ({
      width, desktop: true, narrow: true, ...playback
    })));
  });

const phones = [[320, 568], [375, 667], [390, 844], [568, 320], [844, 390]];
const order = ['send', 'play', 'stop', 'speed', 'mute', 'spacebar', 'share',
  'copy', 'clear', 'all', 'letters', 'figures', 'signs'];

test('phone playback keeps focus and leaves Pause, Resume, Stop and Mute reachable',
  {skip: process.platform !== 'darwin'}, () => {
    assert.deepEqual(runProbe(playbackHits, phones), phones.map(([width]) => ({
      width, desktop: false, narrow: width <= 740, treeVisible: true, restored: true, ...playback
    })));
  });

test('phone controls wrap in reading order with 44px targets above both fields and the tree',
  {skip: process.platform !== 'darwin'}, () => {
    function phoneToolbar() {
      const rect = id => document.getElementById(id).getBoundingClientRect();
      const items = [...document.querySelectorAll('header button, header select')].filter(el => el.offsetWidth);
      const rows = [];
      let previous;
      const fits = items.every(el => {
        const box = el.getBoundingClientRect();
        if (!previous || box.top >= previous.bottom) rows.push([]);
        else if (box.left < previous.right || box.top < previous.top) return false;
        rows.at(-1).push(el.id);
        previous = box;
        return box.width >= 44 && box.height >= 44 && box.left >= 0 && box.top >= 0 &&
          box.right <= document.documentElement.clientWidth && box.bottom <= innerHeight;
      });
      return JSON.stringify({
        size: [innerWidth, innerHeight], layout: document.getElementById('studio').dataset.layout,
        rows, fits, stacked: previous.bottom <= rect('message').top &&
          rect('message').bottom <= rect('notation').top && rect('notation').bottom <= rect('tree').top
      });
    }
    const rowCounts = [3, 2, 2, 2, 1];
    const results = runProbe(phoneToolbar, phones, 'WhenScrolling');
    for (const [i, result] of results.entries()) {
      assert.deepEqual(result.size, phones[i]);
      assert.equal(result.layout, 'mobile');
      assert.ok(result.fits && result.stacked, String(result.size));
      assert.deepEqual(result.rows.flat(), order);
      assert.equal(result.rows.length, rowCounts[i], String(result.size));
      assert.deepEqual(result.rows.at(-1).slice(-4), order.slice(-4));
    }
  });

test('desktop actions and categories form one evenly spaced row aligned with both fields',
  {skip: process.platform !== 'darwin'}, () => {
    function toolbar() {
      const items = [...document.querySelectorAll('header button, header select')].filter(el => el.offsetWidth);
      const boxes = items.map(el => el.getBoundingClientRect());
      const [first] = boxes;
      const fields = ['message', 'notation'].map(id => document.getElementById(id).getBoundingClientRect());
      return JSON.stringify({
        ids: items.map(el => el.id),
        row: boxes.every(b => b.top === first.top && b.height === first.height),
        gaps: boxes.slice(1).map((b, i) => b.left - boxes[i].right),
        aligned: fields.every(b => b.left === first.left && boxes.at(-1).right <= b.right + 0.1),
        divider: getComputedStyle(document.getElementById('filter')).borderInlineStartWidth
      });
    }
    for (const result of runProbe(toolbar, [741, 742, 758, 1024, 1440])) {
      assert.deepEqual(result.ids, order);
      assert.ok(result.row && result.aligned);
      assert.equal(result.divider, '0px');
      // WebKit can round fractional grid tracks by a small fraction of a CSS pixel.
      assert.ok(result.gaps.every(gap => gap > 0 && Math.abs(gap - result.gaps[0]) < 0.1));
    }
  });

test('editor Sparks fills yellow only while the message can be sent',
  {skip: process.platform !== 'darwin'}, () => {
    function boltStates() {
      Object.defineProperty(document, 'hidden', {value: false});
      const byId = id => document.getElementById(id);
      const button = byId('send'), path = button.querySelector('path');
      const states = [];
      function sample() {
        states.push([button.disabled, getComputedStyle(path).fill]);
      }
      function edit(text) {
        byId('message').value = text;
        byId('message').dispatchEvent(new Event('input'));
        sample();
      }
      sample();
      edit('SOS');
      edit('X<>');
      edit('E');
      byId('mute').click();
      byId('play').click();
      sample();
      byId('stop').click();
      sample();
      byId('clear').click();
      sample();
      return JSON.stringify(states);
    }
    const hollow = [true, 'none'], yellow = [false, 'rgb(255, 212, 59)'];
    for (const states of runProbe(boltStates, [[390, 844], 741, 1440])) {
      assert.deepEqual(states, [hollow, yellow, hollow, yellow, hollow, yellow, hollow]);
    }
  });
