'use strict';
// Count actual DOM writes while exercising the mounted camera. Geometry is
// compared with the unchanged projection contract, not a machine-specific FPS.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup, Node} = require('./helpers/dom-model.cjs');
const M = require('../world-map.js');
const source = fs.readFileSync(require.resolve('../world-map.js'), 'utf8');
const seas = [[134.3,39.1,'日 本 海'], [143.1,33.1,'太 平 洋'], [126.4,29.2,'東 シ ナ 海'], [144.3,45.5,'オホーツク海']];
const plain = value => JSON.parse(JSON.stringify(value));
if (!Object.getOwnPropertyDescriptor(Node.prototype, 'lastElementChild')) Object.defineProperty(Node.prototype, 'lastElementChild', {get() { return [...this.childNodes].reverse().find(node => node.nodeType === 1) || null; }});

function expectedGrid(view, width, height) {
  const nw = M.unproject(view.x, view.y), se = M.unproject(view.x + view.width, view.y + view.height);
  const step = view.zoom > 10 ? .5 : view.zoom > 3 ? 1 : 2;
  const paths = [];
  for (let lon = Math.ceil(nw[0] / step) * step; lon < se[0] && paths.length < 100; lon += step) paths.push(`M${M.project(lon,36)[0]},${view.y}V${view.y + view.height}`);
  for (let lat = Math.ceil(se[1] / step) * step; lat < nw[1] && paths.length < 100; lat += step) paths.push(`M${view.x},${M.project(135,lat)[1]}H${view.x + view.width}`);
  return paths.join('');
}

function exercise(input, size, verify = false) {
  const {doc, host} = setup(), frames = new Map(), events = new Map();
  let frameId = 0, stamp = 1, [width, height] = size;
  const oldBounds = Node.prototype.getBoundingClientRect;
  Node.prototype.getBoundingClientRect = () => ({top:0, left:0, bottom:height, right:width, width, height});
  const win = {
    document:doc, performance:{now:() => stamp}, matchMedia:() => ({matches:true}),
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; }, cancelAnimationFrame(id) { frames.delete(id); },
    addEventListener(type, fn) { if (!events.has(type)) events.set(type, new Set()); events.get(type).add(fn); },
    removeEventListener(type, fn) { events.get(type)?.delete(fn); }
  };
  vm.runInNewContext(input, {window:win});
  const castles = [
    {id:'a', name:'本拠', owner:'自領', ownerLabel:'領主 自分', level:3},
    {id:'b', name:'隣城', owner:'他領', ownerLabel:'領主 相手', level:2}
  ];
  const geography = {bounds:[130,30,145,42], land:{type:'Polygon', coordinates:[[[130,30],[145,30],[145,42],[130,42],[130,30]]]}, castles:{a:[135,35], b:[135.2,35.1]}};
  const controller = win.SengokuWorldMap.mount(host, {geography, castles, clan:'自領', homeId:'a', selectedId:'b', initialView:'home', markerSize:48});
  const surface = host.querySelector('.sg-map-surface'), grid = host.querySelector('[data-map-grid]'), seaLayer = host.querySelector('[data-map-seas]');
  const initialGrid = grid.firstElementChild, initialSeas = [...seaLayer.childNodes];
  const inner = Object.getOwnPropertyDescriptor(Node.prototype, 'innerHTML');
  const calls = {gridSubtreeWrites:0, seaSubtreeWrites:0, styleWrites:0}, reset = () => { for (const key of Object.keys(calls)) calls[key] = 0; };
  for (const [node, key] of [[grid,'gridSubtreeWrites'], [seaLayer,'seaSubtreeWrites']]) Object.defineProperty(node, 'innerHTML', {get() { return inner.get.call(this); }, set(value) { calls[key]++; inner.set.call(this, value); }});
  for (const node of host.querySelectorAll('*')) {
    const style = node.style;
    node.style = new Proxy(style, {
      get(target, name) { if (name === 'setProperty') return (...args) => { calls.styleWrites++; return target.setProperty(...args); }; return Reflect.get(target, name); },
      set(target, name, value) { calls.styleWrites++; return Reflect.set(target, name, value); }
    });
  }
  function flush() { let limit = 50; while (frames.size) { assert(limit-- > 0); const work = [...frames.values()]; frames.clear(); stamp += 16; for (const callback of work) callback(stamp); } }
  function check() {
    const view = plain(controller.getView());
    assert.equal(grid.firstElementChild.getAttribute('d'), expectedGrid(view,width,height));
    assert.equal(seaLayer.childNodes.length, 4);
    for (let index = 0; index < seas.length; index++) {
      const [lon,lat,name] = seas[index], node = seaLayer.childNodes[index], [x,y] = M.project(lon,lat);
      assert.equal(node.textContent, name); assert.equal(Number(node.getAttribute('x')), x); assert.equal(Number(node.getAttribute('y')), y);
      assert.equal(Number(node.getAttribute('font-size')), view.width / width * (name.length > 6 ? 14 : 18));
    }
    if (verify) { assert.equal(grid.firstElementChild, initialGrid); assert.deepEqual(seaLayer.childNodes, initialSeas); }
    return {view, grid:grid.firstElementChild.getAttribute('d'), seas:[...seaLayer.childNodes].map(node => [node.textContent,node.getAttribute('x'),node.getAttribute('y'),node.getAttribute('font-size')]), markers:host.querySelectorAll('[data-map-marker]').map(node => [node.dataset.mapMarker,node.style.left,node.style.top,node.style.zIndex,node.getAttribute('aria-label'),node.lastElementChild.hidden,node.lastElementChild.style.left,node.lastElementChild.style.top])};
  }
  const snapshots = [], measurements = {};
  try {
    flush(); check(); reset();
    for (let i = 0; i < 60; i++) { controller.fit('home',false); flush(); snapshots.push(check()); }
    measurements.unchangedCamera = {...calls};
    if (verify) assert.equal(calls.styleWrites, 0, 'Repeated same-camera requests do not rewrite CSS positions or sizes');
    reset();
    for (let i = 0; i < 60; i++) { surface.dispatchEvent({type:'keydown', key:i % 2 ? 'ArrowLeft' : 'ArrowRight'}); flush(); snapshots.push(check()); }
    measurements.keyboardPan = {...calls}; reset();
    for (let i = 0; i < 60; i++) { surface.dispatchEvent({type:'wheel', clientX:width*.4, clientY:height*.6, deltaY:i % 2 ? 12 : -12, deltaMode:0}); flush(); snapshots.push(check()); }
    measurements.wheelZoom = {...calls}; reset();
    surface.dispatchEvent({type:'pointerdown', pointerId:1, button:0, clientX:width*.4, clientY:height*.5});
    surface.dispatchEvent({type:'pointerdown', pointerId:2, button:0, clientX:width*.6, clientY:height*.5});
    for (let i = 0; i < 20; i++) { surface.dispatchEvent({type:'pointermove', pointerId:2, clientX:width*(i % 2 ? .6 : .65), clientY:height*.5}); flush(); snapshots.push(check()); }
    surface.dispatchEvent({type:'pointerup', pointerId:2, clientX:width*.6, clientY:height*.5});
    surface.dispatchEvent({type:'pointerup', pointerId:1, clientX:width*.4, clientY:height*.5});
    measurements.touchPinch = {...calls};
    [width,height] = [height,width]; for (const callback of events.get('resize') || []) callback(); flush(); snapshots.push(check());
    castles[0].ownerLabel = '領主 最新'; controller.update({castles}); flush(); snapshots.push(check());
    assert(host.querySelector('[data-map-marker="a"]').getAttribute('aria-label').includes('領主 最新'));
    if (verify) for (const measurement of Object.values(measurements)) { assert.equal(measurement.gridSubtreeWrites,0); assert.equal(measurement.seaSubtreeWrites,0); }
    controller.destroy(); assert.equal(frames.size,0); assert([...events.values()].every(list => list.size === 0));
    return {viewport:size, measurements, snapshots};
  } finally { controller.destroy(); Node.prototype.getBoundingClientRect = oldBounds; }
}

const baselinePath = process.argv[2];
const baselineSource = baselinePath ? fs.readFileSync(baselinePath,'utf8') : null;
for (const viewport of [[320,568], [768,1024], [1440,900]]) {
  const current = exercise(source,viewport,true);
  if (baselineSource) {
    const before = exercise(baselineSource,viewport,false);
    assert.deepEqual(current.snapshots,before.snapshots, 'Every camera, grid, sea label, marker and accessibility value matches the baseline');
    console.log(JSON.stringify({viewport, before:before.measurements, after:current.measurements, identicalFrames:current.snapshots.length}));
  } else console.log(JSON.stringify({viewport, after:current.measurements, verifiedFrames:current.snapshots.length}));
}
console.log('PASS retained map layers, exact geometry, keyboard/wheel/touch camera controls, owner refresh, orientation changes and cleanup.');
