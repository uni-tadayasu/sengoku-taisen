'use strict';
// Actual map mounting and camera lifecycle; a small overlay probe makes clock
// anchor resets observable without depending on browser frame rates or saves.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup, Node} = require('./helpers/dom-model.cjs');
const source = fs.readFileSync(require.resolve('../world-map.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-8, `${actual} is not near ${expected}`);

if (!Object.getOwnPropertyDescriptor(Node.prototype, 'lastElementChild')) {
  Object.defineProperty(Node.prototype, 'lastElementChild', {get() { return [...this.childNodes].reverse().find(child => child.nodeType === 1) || null; }});
}

function fixture({showMarches = true} = {}) {
  const {doc, host} = setup(), frames = new Map(), events = new Map(), fontEvents = new Map(), resizeObservers = new Set();
  doc.fonts = {
    addEventListener(type, fn) { if (!fontEvents.has(type)) fontEvents.set(type, new Set()); fontEvents.get(type).add(fn); },
    removeEventListener(type, fn) { fontEvents.get(type)?.delete(fn); }
  };
  let stamp = 1000, frameId = 0, width = 800, height = 600;
  const oldBounds = Node.prototype.getBoundingClientRect;
  Node.prototype.getBoundingClientRect = () => ({top:0, left:0, bottom:height, right:width, width, height});
  const overlays = [], calls = {mount:0, update:0, view:0, bounds:0, destroy:0};
  const marches = [{id:'army_one', kind:'field', status:'marching', sourceCastleId:'a', targetCastleId:'b', departedAtMs:1000, arrivesAtMs:61000}];
  const marchClock = {elapsedMs:10000, running:true, speed:1};
  const geography = {
    bounds:[130, 30, 145, 42],
    land:{type:'Polygon', coordinates:[[[130,30], [145,30], [145,42], [130,42], [130,30]]]},
    castles:{a:[135,35], b:[139,37], c:[132,33]}
  };
  const castles = [
    {id:'a', name:'出発城', owner:'自領', ownerLabel:'領主 あなた', level:1},
    {id:'b', name:'目的城', owner:'他領', ownerLabel:'領主 相手', level:2},
    {id:'c', name:'西の城', owner:'自領', ownerLabel:'領主 あなた', level:3}
  ];
  const win = {
    document:doc, matchMedia:() => ({matches:true}), performance:{now:() => stamp},
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    ResizeObserver:class {
      constructor(callback) { this.callback = callback; this.targets = new Set(); resizeObservers.add(this); }
      observe(target) { this.targets.add(target); }
      disconnect() { this.targets.clear(); resizeObservers.delete(this); }
    },
    addEventListener(type, fn) { if (!events.has(type)) events.set(type, new Set()); events.get(type).add(fn); },
    removeEventListener(type, fn) { events.get(type)?.delete(fn); },
    SengokuMarchMap:{mount(surface, options) {
      calls.mount++;
      assert.equal(surface, host.querySelector('.sg-map-surface'));
      assert.equal(typeof options.project, 'function');
      const anchor = options.project(135, 35), destination = options.project(139, 37);
      const record = {surface, options, sample:null, sampledAt:stamp, frame:null, disposed:false,
        bounds:{x:anchor[0], y:destination[1], width:destination[0] - anchor[0], height:anchor[1] - destination[1]}};
      overlays.push(record);
      return {
        update(value) {
          assert.equal(record.disposed, false);
          calls.update++; record.sample = copy(value); record.sampledAt = stamp;
        },
        setView(value) {
          assert.equal(record.disposed, false);
          calls.view++; record.frame = copy(value);
        },
        getBounds() { calls.bounds++; return record.bounds; },
        destroy() { assert.equal(record.disposed, false); calls.destroy++; record.disposed = true; }
      };
    }}
  };
  vm.runInNewContext(source, {window:win});
  const controller = win.SengokuWorldMap.mount(host, {
    stateKey:'march-map-integration', geography, castles, clan:'自領', homeId:'a', selectedId:'b',
    markerSize:48, showMarches, marches, marchClock
  });
  function flush() {
    let limit = 100;
    while (frames.size) {
      assert(limit-- > 0, 'Camera frames terminate');
      const queued = [...frames.values()]; frames.clear(); stamp += 16;
      for (const callback of queued) callback(stamp);
    }
  }
  flush();
  return {
    doc, host, win, controller, frames, events, fontEvents, resizeObservers, overlays, calls, marches, marchClock, castles,
    overlay:() => overlays.at(-1), flush,
    advance(ms) { stamp += ms; },
    elapsed() {
      const record = overlays.at(-1), clock = record.sample.clock;
      return clock.elapsedMs + (clock.running === false ? 0 : (stamp - record.sampledAt) * (clock.speed || 1));
    },
    resize(w, h) { width = w; height = h; for (const callback of events.get('resize') || []) callback(); for (const observer of resizeObservers) if (observer.targets.has(host.querySelector('.sg-map-surface'))) observer.callback([]); flush(); },
    click(action) {
      const target = host.querySelector(`[data-map-action="${action}"]`);
      assert(target); host.dispatchEvent({type:'click', target, stopPropagation() {}}); flush();
    },
    close() { controller.destroy(); Node.prototype.getBoundingClientRect = oldBounds; }
  };
}

const tests = [];
const test = (name, run) => tests.push([name, run]);

test('march rendering is explicitly enabled and leaves ordinary maps without an overlay', () => {
  for (const showMarches of [false, true]) {
    const f = fixture({showMarches});
    try {
      assert.equal(f.calls.mount, showMarches ? 1 : 0);
      assert.equal(f.calls.update, showMarches ? 1 : 0);
      if (showMarches) {
        assert.deepEqual(f.overlay().sample, {marches:f.marches, clock:f.marchClock});
        assert(f.calls.view > 0);
      } else {
        f.controller.updateMarches(f.marches, f.marchClock);
        assert.equal(f.calls.mount, 0);
        assert.equal(f.calls.update, 0);
        assert.equal(f.controller.fit('marches', false), false);
      }
    } finally { f.close(); }
  }
});

test('travel snapshots update the overlay without scheduling a terrain or marker render', () => {
  const f = fixture();
  try {
    const terrain = f.host.querySelector('.sg-map-geography'), html = terrain.innerHTML;
    const marker = f.host.querySelector('[data-map-marker="a"]'), views = f.calls.view, updates = f.calls.update;
    marker.focus();
    for (let i = 1; i <= 20; i++) {
      f.controller.updateMarches(f.marches, {elapsedMs:10000 + i * 1000, running:true, speed:1});
      assert.equal(f.frames.size, 0, 'A journey clock must not schedule a full-map animation frame');
    }
    assert.equal(f.calls.update, updates + 20);
    assert.equal(f.calls.view, views, 'No terrain camera render occurred');
    assert.equal(terrain.innerHTML, html);
    assert.equal(f.host.querySelector('[data-map-marker="a"]'), marker);
    assert.equal(f.doc.activeElement, marker);
    assert.equal(f.calls.bounds, 0, 'Clock updates do not automatically move the player\'s camera');
  } finally { f.close(); }
});

test('ordinary field rerenders with the same journey and clock references do not restart the elapsed-time anchor', () => {
  const f = fixture();
  try {
    const rows = f.marches, clock = {elapsedMs:20000, running:true, speed:4};
    f.controller.updateMarches(rows, clock);
    const updates = f.calls.update;
    for (let i = 0; i < 10; i++) {
      f.advance(150);
      const displayedBefore = f.elapsed();
      f.controller.update({castles:f.castles, marches:rows, marchClock:clock, turn:i});
      f.flush();
      assert.equal(f.calls.update, updates, 'Unchanged journey-clock references must not be presented as a fresh sample');
      assert(f.elapsed() >= displayedBefore, 'A field refresh must never move a marching unit backward to an old sample');
    }
    const nextClock = {elapsedMs:30000, running:false, speed:4};
    f.controller.update({marches:rows, marchClock:nextClock}); f.flush();
    assert.equal(f.calls.update, updates + 1, 'A newly received clock sample must still reach the overlay');
    f.advance(500); assert.equal(f.elapsed(), 30000);
    f.controller.update({marches:[...rows], marchClock:nextClock}); f.flush();
    assert.equal(f.calls.update, updates + 2, 'Changed journey data must still reach the overlay');
  } finally { f.close(); }
});

test('camera renders deliver current viewport plus castle-symbol and visible-label obstacles', () => {
  const f = fixture();
  try {
    function verify(width, height) {
      const frame = f.overlay().frame, camera = copy(f.controller.getView()); delete camera.zoom;
      assert.equal(frame.width, width); assert.equal(frame.height, height);
      assert.deepEqual(frame.view, camera);
      assert(Array.isArray(frame.obstacles) && frame.obstacles.length > 0);
      assert(frame.obstacles.every(rect => ['x', 'y', 'width', 'height'].every(key => Number.isFinite(rect[key])) && rect.width > 0 && rect.height > 0));
      const markers = f.host.querySelectorAll('[data-map-marker]');
      let labels = 0;
      for (const marker of markers) {
        const x = Number.parseFloat(marker.style.left), y = Number.parseFloat(marker.style.top);
        assert(frame.obstacles.some(rect => rect.x < x && rect.x + rect.width > x && rect.y < y && rect.y + rect.height > y), 'Each castle symbol reserves screen space');
        const label = marker.lastElementChild;
        if (!label.style.width) continue;
        const left = Number.parseFloat(label.style.left.match(/\+\s*([\d.-]+)px/)?.[1]);
        const top = Number.parseFloat(label.style.top.match(/\+\s*([\d.-]+)px/)?.[1]);
        const cx = x + left + Number.parseFloat(label.style.width) / 2, cy = y + top + Number.parseFloat(label.style.height) / 2;
        assert(frame.obstacles.some(rect => rect.x < cx && rect.x + rect.width > cx && rect.y < cy && rect.y + rect.height > cy), 'Each visible castle label reserves screen space');
        labels++;
      }
      assert(markers.length > 0 && labels > 0, 'This fixture contains both symbols and readable labels');
      assert(frame.obstacles.length >= markers.length + labels);
    }
    verify(800, 600);
    f.resize(390, 520); verify(390, 520);
    f.controller.zoomIn(); f.flush(); verify(390, 520);
  } finally { f.close(); }
});

test('measured map controls and legend exclude troop labels in surface coordinates without per-tick layout reads', () => {
  const f = fixture();
  try {
    const surface = f.host.querySelector('.sg-map-surface');
    let measurements = 0, queries = 0;
    const bounds = (left, top, width, height) => ({left, top, width, height, right:left + width, bottom:top + height});
    surface.getBoundingClientRect = () => { measurements++; return bounds(100, 50, 400, 300); };
    const layout = {
      heading:bounds(110, 60, 100, 40), north:bounds(470, 60, 20, 40),
      zoom:bounds(470, 110, 20, 150), layers:bounds(110, 290, 80, 20),
      bottom:bounds(110, 320, 360, 20), footer:bounds(100, 340, 400, 20)
    };
    for (const [name, rect] of Object.entries(layout)) {
      const node = f.host.querySelector('.sg-map-' + name);
      node.getBoundingClientRect = () => { measurements++; return rect; };
    }
    const query = f.host.querySelector.bind(f.host);
    f.host.querySelector = selector => { queries++; return query(selector); };
    f.controller.update({turn:1}); f.flush();
    const obstacles = f.overlay().frame.obstacles;
    for (const [name, rect] of Object.entries(layout)) {
      const expected = {x:(rect.left - 100) * 2, y:(rect.top - 50) * 2, width:rect.width * 2, height:Math.min(rect.height * 2, 600 - (rect.top - 50) * 2)};
      assert(obstacles.some(box => box.x <= expected.x && box.y <= expected.y && box.x + box.width >= expected.x + expected.width && box.y + box.height >= expected.y + expected.height && Math.abs(box.width - expected.width) <= 8 && Math.abs(box.height - expected.height) <= 8), `${name} is reserved with screen scaling and clipping`);
    }
    const before = {measurements, queries, views:f.calls.view};
    for (let i = 0; i < 20; i++) f.controller.updateMarches(f.marches, {elapsedMs:10000 + i * 1000, running:true, speed:1});
    assert.deepEqual({measurements, queries, views:f.calls.view}, before, 'Journey ticks reuse camera exclusions without querying or measuring the map');
    const count = obstacles.length;
    layout.footer.top = 350; layout.footer.bottom = 370;
    f.controller.update({turn:2}); f.flush();
    assert.equal(f.overlay().frame.obstacles.length, count - 1, 'A footer entirely outside the surface excludes no map space');
    layout.zoom.width = 0;
    f.controller.update({turn:3}); f.flush();
    assert.equal(f.overlay().frame.obstacles.length, count - 2, 'A non-displayed control with no width excludes no map space');
  } finally { f.close(); }
});

test('focusing marches uses their bounds only on request and handles an empty route set', () => {
  const f = fixture();
  try {
    assert.equal(f.calls.bounds, 0);
    const prior = copy(f.controller.getView()), bounds = f.overlay().bounds;
    assert.equal(f.controller.fit('marches', false), true); f.flush();
    assert.equal(f.calls.bounds, 1);
    const view = f.controller.getView();
    assert.notDeepEqual(copy(view), prior);
    near(view.x + view.width / 2, bounds.x + bounds.width / 2);
    near(view.y + view.height / 2, bounds.y + bounds.height / 2);
    assert(view.x <= bounds.x && view.y <= bounds.y && view.x + view.width >= bounds.x + bounds.width && view.y + view.height >= bounds.y + bounds.height);
    f.overlay().bounds = null;
    assert.equal(f.controller.fit('marches', false), false); f.flush();
    assert.equal(f.calls.bounds, 2);
    assert.deepEqual(copy(f.controller.getView()), copy(view), 'An empty march set does not jump to another part of Japan');
  } finally { f.close(); }
});

test('camera frames reuse control exclusions without repeated layout reads, and content, resize and fonts invalidate them', () => {
  const f = fixture();
  try {
    let measured = 0;
    const nodes = ['surface', 'heading', 'north', 'zoom', 'layers', 'bottom', 'footer'].map(name => f.host.querySelector('.sg-map-' + name));
    for (const node of nodes) {
      const original = node.getBoundingClientRect.bind(node);
      node.getBoundingClientRect = () => { measured++; return original(); };
    }
    for (let i = 0; i < 60; i++) { f.controller.fit(i % 2 ? 'nation' : 'home', false); f.flush(); }
    assert.equal(measured, 0, 'Moving terrain must not measure stationary controls after writing markers');
    f.controller.update({turn:1}); f.flush();
    assert.equal(measured, 7, 'Fresh content can reflow labels and must measure exclusions once');
    const beforeResize = measured;
    f.resize(390, 520);
    assert.equal(measured - beforeResize, 8, 'Resize measures the surface and its seven exclusion bounds exactly once');
    const beforeFonts = measured;
    for (const callback of f.fontEvents.get('loadingdone')) callback();
    f.flush();
    assert.equal(measured - beforeFonts, 7, 'A loaded Japanese font can alter heading/legend wrapping');
    const beforeWrap = measured;
    const bottom = f.host.querySelector('.sg-map-bottom');
    for (const observer of f.resizeObservers) if (observer.targets.has(bottom)) observer.callback([{target:bottom}]);
    f.flush();
    assert.equal(measured - beforeWrap, 7, 'Scale-induced legend wrapping refreshes exclusions without measuring every camera frame');
    console.log(JSON.stringify({cameraControlMeasurements:{frames:60,previous:420,current:0}}));
  } finally { f.close(); }
  assert.equal(f.fontEvents.get('loadingdone')?.size || 0, 0, 'Destroy releases font notifications');
  assert.equal(f.resizeObservers.size, 0, 'Destroy releases both viewport and control observers');
});

test('map destruction disposes its march overlay and cancels queued camera work', () => {
  const f = fixture();
  try {
    f.controller.zoomIn();
    assert(f.frames.size > 0);
    f.controller.destroy();
    assert.equal(f.calls.destroy, 1); assert.equal(f.frames.size, 0);
    const after = {...f.calls};
    f.controller.update({marches:[], marchClock:{}});
    f.controller.updateMarches([], {});
    f.controller.destroy(); f.flush();
    assert.deepEqual(f.calls, after);
    assert.equal(f.events.get('resize')?.size || 0, 0);
  } finally { f.close(); }
});

for (const [name, run] of tests) { run(); console.log('PASS ' + name); }
console.log(`Shared-field map integration: ${tests.length} scenarios passed. No external requests.`);
