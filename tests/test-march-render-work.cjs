'use strict';
// Verify visible placement against an independent exhaustive reference. Work
// counters are deterministic; this does not claim browser FPS or device timing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup, Node} = require('./helpers/dom-model.cjs');
const Travel = require('../travel.js');
const MapUI = require('../world-map.js');
const source = fs.readFileSync(require.resolve('../field-marches.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function exhaustive(point, {width, height, obstacles = [], occupied = [], labelWidth = 156, labelHeight = 42}) {
  let overlapChecks = 0;
  const overlap = (a, b) => {
    overlapChecks++;
    return Math.max(0, Math.min(a.x + a.width, b.x + b.width + 4) - Math.max(a.x, b.x - 4)) *
      Math.max(0, Math.min(a.y + a.height, b.y + b.height + 4) - Math.max(a.y, b.y - 4));
  };
  const seen = new Set(), candidates = [], ownFormation = {x:point.x - 40, y:point.y - 72, width:80, height:76};
  for (const dy of [10, -116, 58, -164, 106, -212, -54]) for (const dx of [-labelWidth / 2, 48, -labelWidth - 48, 110, -labelWidth - 110, 0, -labelWidth]) {
    const x = clamp(point.x + dx, 8, Math.max(8, width - labelWidth - 8));
    const y = clamp(point.y + dy, 8, Math.max(8, height - labelHeight - 8));
    const key = x.toFixed(1) + ',' + y.toFixed(1);
    if (seen.has(key)) continue;
    seen.add(key);
    const box = {x, y, width:labelWidth, height:labelHeight};
    const blocked = obstacles.reduce((sum, item) => sum + overlap(box, item), 0) +
      occupied.reduce((sum, item) => sum + overlap(box, item) * 4, 0) + overlap(box, ownFormation);
    candidates.push({box, score:blocked * 1000 + Math.hypot(x + labelWidth / 2 - point.x, y - point.y - 10)});
  }
  candidates.sort((a, b) => a.score - b.score);
  return {box:candidates[0]?.box ?? null, overlapChecks};
}

const math = Object.create(Math);
let minCalls = 0;
math.min = (...args) => { minCalls++; return Math.min(...args); };
const scope = {module:{exports:{}}, Math:math};
vm.runInNewContext(source, scope);
const March = scope.module.exports;
let randomState = 19241;
const random = () => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 4294967296; };
let before = 0, afterUpperBound = 0;
for (const [width, height] of [[320, 568], [768, 1024], [1440, 900]]) {
  for (let scene = 0; scene < 60; scene++) {
    const obstacles = Array.from({length:scene % 3 === 0 ? 512 : 128}, (_, i) => ({
      x:random() * width * 3 - width, y:random() * height * 3 - height,
      width:i % 8 ? 36 : 156, height:i % 8 ? 36 : 46
    }));
    if (scene % 10 === 0) obstacles.push({x:-1000000, y:-1000000, width:2000000, height:2000000});
    const point = {x:random() * width, y:random() * height};
    const occupied = [{x:width / 2, y:height / 2, width:156, height:42}];
    const options = {width, height, obstacles, occupied, labelWidth:width <= 600 ? 144 : 156};
    const expected = exhaustive(point, options);
    minCalls = 0;
    assert.deepEqual(copy(March.placeLabel(point, options)), expected.box, 'Spatial indexing must retain the exact selected label position');
    before += expected.overlapChecks;
    // Two min calls belong to each overlap. Candidate clamping adds more,
    // making this a conservative upper bound on overlap checks.
    afterUpperBound += minCalls / 2;
  }
}
assert(afterUpperBound < before * .23, 'Nearby scoring should eliminate distant-rectangle checks across all device widths');
console.log('PASS identical label placement in 180 mixed sparse/crowded and large-obstacle scenarios');
console.log(JSON.stringify({marchLabelOverlapChecks:{scenes:180,before,afterUpperBound,reductionPercent:Math.round((1 - afterUpperBound / before) * 100)}}));

function mounted() {
  const {doc, host} = setup(), frames = new Map();
  let stamp = 0, nextFrame = 0, projectionCalls = 0;
  doc.hidden = false;
  doc.createElementNS = (namespace, name) => new Node(1, name, doc, namespace);
  const win = {
    document:doc, SengokuTravel:Travel, performance:{now:() => stamp},
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    matchMedia:() => ({matches:false, addEventListener(){}, removeEventListener(){}})
  };
  const context = vm.createContext({window:win});
  vm.runInContext('var localeCalls = 0; const localeFormat = Number.prototype.toLocaleString; Number.prototype.toLocaleString = function(...args) { localeCalls++; return localeFormat.apply(this, args); };', context);
  vm.runInContext(source, context);
  host.innerHTML = '<div class="sg-map-surface"><div data-map-markers></div></div>';
  const surface = host.firstElementChild;
  const overlay = win.SengokuMarchMap.mount(surface, {project:(lon, lat) => { projectionCalls++; return MapUI.project(lon, lat); }});
  const viewport = {view:{x:0, y:-100, width:600, height:360}, width:600, height:360,
    obstacles:Array.from({length:128}, (_, i) => ({x:i % 16 * 40, y:Math.floor(i / 16) * 45, width:18, height:18}))};
  overlay.setView(viewport);
  const travel = Travel.plan({sourceCastleId:'kiyosu', targetCastleId:'odawara'});
  const marches = ['one', 'two', 'three'].map(id => ({id, kind:'field', status:'marching', timeBasis:'world', travel,
    departedAtMs:1000, arrivesAtMs:1000 + travel.durationMs, troops:3000}));
  const clock = {elapsedMs:1000 + travel.durationMs * .4, running:true, speed:1};
  overlay.update({marches, clock});
  return {
    overlay, host, viewport, marches, clock, frames, context,
    projectCalls:() => projectionCalls,
    tick(ms) { stamp += ms; const work = [...frames.values()]; frames.clear(); for (const callback of work) callback(stamp); }
  };
}

{
  const f = mounted(), nodes = f.host.querySelectorAll('[data-march-unit]');
  const fullRoute = f.host.querySelector('.sg-march-route'), path = fullRoute.getAttribute('d');
  let previous = f.projectCalls();
  for (let i = 0; i < 20; i++) f.overlay.update({marches:f.marches, clock:f.clock});
  const clockUpdateProjectionCalls = f.projectCalls() - previous;
  assert.equal(clockUpdateProjectionCalls, 120, 'Clock snapshots only project current/direction points, never 49 unchanged route samples');
  previous = f.projectCalls();
  f.overlay.setView({...f.viewport, obstacles:[{x:20, y:20, width:200, height:80}]});
  assert.equal(f.projectCalls() - previous, 6, 'Changed castle exclusions do not change the geographic route');
  previous = f.projectCalls();
  f.overlay.setView({...f.viewport, view:{...f.viewport.view, x:10}});
  assert.equal(f.projectCalls() - previous, 153, 'A changed camera reprojects all route samples immediately');
  assert.notEqual(fullRoute.getAttribute('d'), path);
  f.context.localeCalls = 0;
  const unitBefore = nodes[0].style.transform;
  for (let i = 0; i < 60; i++) f.tick(34);
  assert.equal(f.frames.size, 1, 'Three armies still share one continuous animation loop');
  assert.notEqual(nodes[0].style.transform, unitBefore, 'Position must continue advancing every frame');
  assert.deepEqual(f.host.querySelectorAll('[data-march-unit]'), nodes, 'Optimization preserves stable DOM nodes');
  assert(f.context.localeCalls <= 18, `Formatted status updates stay bounded while positions move: ${f.context.localeCalls}`);
  console.log(JSON.stringify({marchClockRefresh:{snapshots:20,previousProjectionCalls:3060,currentProjectionCalls:clockUpdateProjectionCalls},marchLocaleFormatting:{frames:60,armies:3,previous:540,current:f.context.localeCalls}}));
  const progressed = Number(nodes[0].getAttribute('data-progress'));
  f.overlay.update({marches:f.marches, clock:{...f.clock, elapsedMs:f.clock.elapsedMs - 5000}});
  assert(Number(nodes[0].getAttribute('data-progress')) < progressed, 'An authoritative backward clock correction immediately changes display position');
  const changedTravel = Travel.plan({sourceCastleId:'odawara', targetCastleId:'edo'});
  const routeBefore = fullRoute.getAttribute('d'), oldProjections = f.projectCalls();
  const changedMarch = {...f.marches[0], travel:changedTravel, arrivesAtMs:1000 + changedTravel.durationMs};
  f.overlay.update({marches:[changedMarch], clock:{elapsedMs:1000 + changedTravel.durationMs / 2, running:false, speed:1}});
  assert.notEqual(fullRoute.getAttribute('d'), routeBefore, 'Changed endpoints invalidate cached geographic samples even with the same army ID');
  assert.equal(f.projectCalls() - oldProjections, 51);
  assert.equal(nodes[0].getAttribute('data-progress'), '0.500000');
  assert.equal(f.frames.size, 0, 'A corrected paused clock stops animation immediately');
  f.overlay.update({marches:[{...f.marches[0], troops:9000, sourceName:'新しい出発城', targetName:'新しい帰還城', phase:'returning'}], clock:f.clock});
  const description = nodes[0].getAttribute('aria-label');
  assert.match(description, /9,000人/); assert.match(description, /新しい出発城から新しい帰還城へ帰還/);
  f.overlay.destroy(); assert.equal(f.frames.size, 0);
  console.log('PASS clock/camera invalidation, live position, metadata changes, and lifecycle remain correct');
}
