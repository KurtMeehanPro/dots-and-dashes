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
  byId('message').value = 'SOS';
  byId('message').dispatchEvent(new Event('input'));
  byId('mute').click();
  byId('play').click();
  const result = {
    width: innerWidth,
    desktop: document.body.classList.contains('tree-desktop'),
    narrow: matchMedia('(max-width: 740px)').matches,
    playing: byId('transport').classList.contains('playing'),
    active: [hit('stop')?.id, hit('mute')?.id]
  };
  byId('play').click();
  if (byId('play').getAttribute('aria-label') !== 'Resume') throw Error('Playback did not pause');
  result.paused = [hit('stop')?.id, hit('mute')?.id];
  hit('mute')?.click();
  result.unmuted = byId('mute').getAttribute('aria-pressed') === 'false';
  hit('stop')?.click();
  result.stopped = byId('stop').disabled;
  return JSON.stringify(result);
}

// macOS JavaScript for Automation hosts offscreen WebKit in its own process.
// The scrollbar argument applies only to this process. No Safari or server needed.
function webKit(probe, widths) {
  ObjC.import('Cocoa');
  ObjC.import('WebKit');
  $.NSApplication.sharedApplication;
  const file = $.NSFileManager.defaultManager.currentDirectoryPath.stringByAppendingPathComponent('index.html');
  const request = $.NSURLRequest.requestWithURL($.NSURL.fileURLWithPath(file));
  return JSON.stringify(widths.map(width => {
    const frame = $.NSMakeRect(0, 0, width, 850);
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

function runProbe(fn, widths) {
  const probe = '(' + fn + ')()';
  const output = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-', '-AppleShowScrollBars', 'Always'], {
    cwd: resolve(__dirname, '..'),
    input: '(' + webKit + ')(' + JSON.stringify(probe) + ',' + JSON.stringify(widths) + ')',
    encoding: 'utf8', timeout: 15000
  });
  return JSON.parse(output);
}

test('classic scrollbars leave desktop Stop and Mute reachable during playback and pause',
  {skip: process.platform !== 'darwin'}, () => {
    const widths = [741, 742];
    assert.deepEqual(runProbe(playbackHits, widths), widths.map(width => ({
      width, desktop: true, narrow: true, playing: true,
      active: ['stop', 'mute'], paused: ['stop', 'mute'], unmuted: true, stopped: true
    })));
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
      assert.deepEqual(result.ids, ['send', 'play', 'stop', 'speed', 'mute', 'spacebar', 'share',
        'copy', 'clear', 'all', 'letters', 'figures', 'signs']);
      assert.ok(result.row && result.aligned);
      assert.equal(result.divider, '0px');
      // WebKit can round fractional grid tracks by a small fraction of a CSS pixel.
      assert.ok(result.gaps.every(gap => gap > 0 && Math.abs(gap - result.gaps[0]) < 0.1));
    }
  });

test('desktop Sparks fills yellow only while the message can be sent',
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
    for (const states of runProbe(boltStates, [741, 1440])) {
      assert.deepEqual(states, [hollow, yellow, hollow, yellow, hollow, yellow, hollow]);
    }
  });
