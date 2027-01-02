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
function webKit(probe) {
  ObjC.import('Cocoa');
  ObjC.import('WebKit');
  $.NSApplication.sharedApplication;
  const file = $.NSFileManager.defaultManager.currentDirectoryPath.stringByAppendingPathComponent('index.html');
  const request = $.NSURLRequest.requestWithURL($.NSURL.fileURLWithPath(file));
  return JSON.stringify([741, 742].map(width => {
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

test('classic scrollbars leave desktop Stop and Mute reachable during playback and pause',
  {skip: process.platform !== 'darwin'}, () => {
    const probe = '(' + playbackHits + ')()';
    const output = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-', '-AppleShowScrollBars', 'Always'], {
      cwd: resolve(__dirname, '..'), input: '(' + webKit + ')(' + JSON.stringify(probe) + ')',
      encoding: 'utf8', timeout: 15000
    });
    assert.deepEqual(JSON.parse(output), [741, 742].map(width => ({
      width, desktop: true, narrow: true, playing: true,
      active: ['stop', 'mute'], paused: ['stop', 'mute'], unmuted: true, stopped: true
    })));
  });
