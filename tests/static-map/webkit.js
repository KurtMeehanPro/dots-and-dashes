'use strict';
const {execFileSync} = require('node:child_process');
const {resolve} = require('node:path');

// Runs in the actual file: page. Advance only to settled filter endpoints.
function inspect() {
  const byId = id => document.getElementById(id);
  const svg = document.querySelector('.tree-stage svg');
  let now = performance.now(), id = 0;
  const frames = new Map();
  window.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  window.cancelAnimationFrame = key => frames.delete(key);
  const mask = document.createElement('style');
  document.head.append(mask);
  window.layer = (hideInk, bare) => {
    const hide = selector => selector + ' { visibility: hidden !important }';
    mask.textContent = (hideInk ? hide('.lines circle:not(.backing), .lines rect, .nodes text') : '') +
      (bare ? hide('.nodes, #key') : '');
    return svg.getBoundingClientRect().height;
  };
  const box = e => {
    const {x, y, width, height} = e.getBoundingClientRect();
    return [x + scrollX, y + scrollY, width, height];
  };
  function visible(e) {
    for (let n = e; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility !== 'visible' || +s.opacity === 0) return false;
    }
    return true;
  }
  const elements = (parent, selector) => [...parent.querySelectorAll(selector)].filter(visible);
  function point(e, p = new DOMPoint()) {
    const q = p.matrixTransform(e.getScreenCTM());
    return [q.x + scrollX, q.y + scrollY];
  }
  window.observe = filter => {
    byId(filter).click();
    for (let i = 0; frames.size && i < 4; i++) {
      now += 2000;
      const callbacks = [...frames.values()];
      frames.clear();
      for (const fn of callbacks) fn(now);
    }
    if (frames.size || svg.hasAttribute('inert') || byId(filter).getAttribute('aria-pressed') !== 'true') {
      throw Error('Filter did not settle: ' + filter);
    }
    const edges = elements(svg, '.lines > g').map(g => {
      const path = g.querySelector('path');
      const marks = elements(g, 'circle:not(.backing), rect');
      const tag = g.dataset.path, stroke = getComputedStyle(path);
      if (!visible(path) || stroke.stroke === 'none' || stroke.stroke === 'rgba(0, 0, 0, 0)' ||
          parseFloat(stroke.strokeWidth) <= 0 ||
          +stroke.strokeOpacity === 0 || marks.length !== 1) {
        throw Error('Missing connector or wrong marker count: ' + tag);
      }
      const at = length => point(path, path.getPointAtLength(length));
      const from = at(0), to = at(path.getTotalLength());
      // A right-angle connector has one bend, at the end of the horizontal run.
      const via = path.getAttribute('d').includes('H') ? at(Math.abs(to[0] - from[0]) / path.getScreenCTM().a) : null;
      return {tag, from, via, to, shape: marks[0].localName, box: box(marks[0])};
    });
    const nodes = elements(svg, '.nodes > g').map(g => {
      const bg = elements(g, 'rect:not(.ring)')[0], text = elements(g, 'text');
      return {tag: g.dataset.code, at: point(g), role: g.getAttribute('role'), tab: g.getAttribute('tabindex'),
        aria: g.getAttribute('aria-label'), title: g.querySelector('title').textContent,
        glyphs: text.map(t => t.textContent), letters: text.map(box),
        color: bg && getComputedStyle(bg).fill, badge: bg && box(bg)};
    });
    const [x, y, w, h] = box(byId('key'));
    return {nodes, edges, root: [x + w / 2, y + h / 2], size: [innerWidth, innerHeight],
      bounds: [box(byId('tree')), box(svg)], desktop: document.body.classList.contains('tree-desktop'),
      fit: getComputedStyle(byId('tree')).getPropertyValue('--tree-fit').trim() || 'desktop'};
  };
}

// JavaScript for Automation, in a separate macOS process. Return just the
// sampled rectangles. All four layers are rendered in memory.
function webKit(probe, width, height, scale, filters) {
  ObjC.import('Cocoa');
  ObjC.import('WebKit');
  ObjC.import('CoreGraphics');
  $.NSApplication.sharedApplication;
  const frame = $.NSMakeRect(0, 0, width, height);
  const window = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(frame, 0, 2, false);
  const view = $.WebView.alloc.initWithFrameFrameNameGroupName(frame, '', '');
  window.contentView = view;
  const file = $.NSFileManager.defaultManager.currentDirectoryPath.stringByAppendingPathComponent('index.html');
  view.mainFrame.loadRequest($.NSURLRequest.requestWithURL($.NSURL.fileURLWithPath(file)));
  const run = code => ObjC.unwrap(view.stringByEvaluatingJavaScriptFromString(code));
  const deadline = Date.now() + 5000;
  while (run('document.readyState + location.protocol') !== 'completefile:') {
    if (Date.now() >= deadline) throw Error('Local editor did not load');
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.01));
  }
  if (run(probe + '; typeof window.observe') !== 'function') throw Error('Probe did not load');
  const doc = view.mainFrame.frameView.documentView;
  function capture(boxes, hideInk, bare) {
    run('layer(' + hideInk + ',' + bare + ')');
    const size = doc.bounds.size;
    const w = size.width * scale, h = size.height * scale;
    const image = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      null, w, h, 8, 4, true, false, $.NSCalibratedRGBColorSpace, w * 4, 32);
    image.size = size;
    doc.cacheDisplayInRectToBitmapImageRep(doc.bounds, image);
    const pixels = ObjC.castRefToObject($.CGDataProviderCopyData($.CGImageGetDataProvider(image.CGImage)));
    if (Number(pixels.length) !== w * h * 4) throw Error('Unexpected WebKit bitmap stride');
    return boxes.map(([x, y, dx, dy]) => {
      const left = Math.floor(x * scale), right = Math.ceil((x + dx) * scale);
      const top = Math.floor(y * scale), bottom = Math.ceil((y + dy) * scale);
      if (left < 0 || right > w || top < 0 || bottom > h) throw Error('Outside document');
      const crop = $.NSMutableData.data;
      for (let row = top; row < bottom; row++) {
        crop.appendData(pixels.subdataWithRange($.NSMakeRange(4 * (row * w + left), 4 * (right - left))));
      }
      return ObjC.unwrap(crop.base64EncodedStringWithOptions(0));
    });
  }
  return JSON.stringify(filters.map(filter => {
    const data = run("try { JSON.stringify(observe('" + filter + "')) } catch (e) { String(e) }");
    if (!data || !data.startsWith('{')) throw Error(filter + ': ' + data);
    const map = JSON.parse(data);
    const signals = map.edges.map(e => e.box);
    const all = signals.concat(...map.nodes.map(n => n.letters));
    map.painted = capture(all, false, false);
    map.masked = capture(all, true, false);
    map.bare = capture(signals, false, true);
    map.blank = capture(signals, true, true);
    run('layer(false,false)');
    return map;
  }));
}

module.exports = (width, height, scale, filters) => {
  const args = ['(' + inspect + ')()', width, height, scale, filters].map(v => JSON.stringify(v));
  const input = '(' + webKit + ')(' + args.join(',') + ')';
  const data = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-', '-AppleShowScrollBars', 'Always'], {
    cwd: resolve(__dirname, '../..'), input, encoding: 'utf8', timeout: 30000, maxBuffer: 16 * 1024 * 1024
  });
  return JSON.parse(data);
};
