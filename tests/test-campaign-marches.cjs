'use strict';
// Run the actual campaign-map bridge with its synchronized travel snapshots.
// Map probes expose camera and lifecycle work without mutating a player save.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const Travel = require('../travel.js');
const TravelUI = require('../travel-ui.js');
const MarchMap = require('../field-marches.js');
const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));

function sourceFunction(name) {
  const start = source.indexOf('  function ' + name + '(');
  assert(start >= 0, name);
  let candidate = '';
  for (const line of source.slice(start).split('\n')) {
    candidate += line + '\n';
    try { new vm.Script('(' + candidate + ')'); return candidate; }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  }
  assert.fail('Could not extract ' + name);
}

function march(id = 'castle_army', extra = {}) {
  const travel = Travel.plan({sourceCastleId:'kiyosu', targetCastleId:'odawara', ...(extra.kind === 'branch' ? {branchDirection:'east'} : {})});
  return TravelUI.cleanMarch({
    id, kind:'castle', authority:'local', status:'marching', timeBasis:'world',
    departedAtMs:1000, arrivesAtMs:1000 + travel.durationMs,
    remainingMs:travel.durationMs, troops:1000, travel, ...extra
  });
}

function fixture({rows = [march()], identity = {id:'me'}, clock = {elapsedMs:1000, running:true, speed:1}, geographyReady = true} = {}) {
  const {doc, host} = setup();
  host.id = 'main'; host.innerHTML = '<div id="world-map"></div>';
  let feed = {active:rows, history:[]}, currentClock = {...clock}, currentIdentity = identity;
  let ready = geographyReady, resumeGeography;
  const subscriptions = [], maps = [], toasts = [];
  const calls = {mount:0, update:0, marches:0, fit:0, destroy:0, subscribe:0, unsubscribe:0};
  const state = {home:'kiyosu', clan:'自領', troops:5000, resources:{rice:9000}, treaties:{}, turn:2,
    castles:{kiyosu:{owner:'自領'}, odawara:{owner:'他領'}, sunpu:{owner:'他領'}}};
  const scope = {
    document:doc, console, Promise, currentView:'map', startPending:false,
    worldMapController:null, worldMapElement:null, worldMapMarchUnsubscribe:null, worldMapMarchGeneration:0,
    selectedCastle:'kiyosu', mapRegion:'all', staffBaseId:'kyoto_gosho',
    courtController:null, fieldController:null, heroController:null, roamingController:null, covertController:null,
    data:{castles:Object.keys(state.castles).map(id => ({id, name:Travel.coordinates[id].name}))},
    state:() => state, $:selector => doc.querySelector(selector),
    game:{attackTargets:() => [{id:'odawara'}]},
    courtEstateHolding:() => null, courtEstateCastle:value => value, campaignCastleOwnership:value => value,
    campaignCastleAppearance() {}, campaignCastleTooltip() {},
    preserveInteraction(_node, render) { render(); },
    syncDomesticResidence() {}, refreshLiveControls() {}, renderHeader() {}, nav() {},
    renderStartSelection:() => '<p>拠点を選択</p>', patchHTML(node, html) { node.innerHTML = html; },
    save() { assert.fail('Displaying an army must not save or settle game state'); },
    toast(message) { toasts.push(message); },
    window:{
      SengokuSocial:{getUser:() => currentIdentity},
      SengokuTravelUI:{subscribe(listener) {
        calls.subscribe++;
        const record = {listener, active:true}; subscriptions.push(record);
        listener(feed, currentClock);
        return () => { if (record.active) { record.active = false; calls.unsubscribe++; } };
      }},
      SengokuWorldMap:{
        prepareGeography(_node, retry) { resumeGeography = retry; return ready; },
        mount(container, options) {
          calls.mount++;
          const record = {container, options, frame:{rows:[], clock:{}}, normalized:[], destroyed:false, camera:{x:25, y:45, zoom:14}};
          maps.push(record);
          record.controller = {
            update(next) { assert(!record.destroyed); calls.update++; record.options = {...record.options, ...next}; },
            updateMarches(nextRows, nextClock) {
              assert(!record.destroyed, 'A discarded map must not receive a queued travel callback');
              calls.marches++; record.frame = {rows:copy(nextRows), clock:copy(nextClock)};
              record.normalized = MarchMap.normalizeMarches(nextRows, Travel.coordinates);
            },
            fit(target) { calls.fit++; record.camera = {target}; return Boolean(record.normalized.length); },
            destroy() { assert(!record.destroyed); record.destroyed = true; calls.destroy++; }
          };
          return record.controller;
        }
      }
    }
  };
  vm.createContext(scope);
  vm.runInContext(['destroyHeroRoom', 'destroyWorldMap', 'subscribeWorldMapMarches', 'syncWorldMap', 'render'].map(sourceFunction).join('\n'), scope);
  return {
    scope, host, state, calls, maps, subscriptions, toasts,
    map:() => maps.at(-1), frame:() => maps.at(-1)?.frame,
    sync:() => scope.syncWorldMap(),
    emit(data = feed, nextClock = currentClock) {
      feed = data; currentClock = {...nextClock};
      for (const item of subscriptions) if (item.active) item.listener(feed, currentClock);
    },
    setIdentity(next) { currentIdentity = next; },
    finishGeography() { ready = true; resumeGeography?.(); },
    close() { scope.destroyWorldMap(); }
  };
}

const tests = [], test = (name, run) => tests.push([name, run]);
const ids = f => f.frame().rows.map(row => row.id);

test('opening the campaign map receives the existing halfway journey without resetting departure', () => {
  const unit = march(), halfway = (unit.departedAtMs + unit.arrivesAtMs) / 2;
  const f = fixture({rows:[unit], clock:{elapsedMs:halfway, running:true, speed:1}});
  try {
    f.sync();
    assert.equal(f.map().options.showMarches, true);
    assert.equal(f.map().options.initialView, 'home');
    assert.deepEqual(ids(f), [unit.id]);
    assert.equal(f.frame().rows[0].departedAtMs, unit.departedAtMs);
    assert.equal(MarchMap.progressAt(f.map().normalized[0], f.frame().clock).progress, .5);
    assert.equal(f.calls.subscribe, 1); assert.equal(f.calls.fit, 0);
  } finally { f.close(); }
});

test('three castle, support-base and shared-field armies reuse the same layer and clock', () => {
  const rows = [march('castle_army'), march('branch_army', {kind:'branch', troops:2000}), march('field_army', {kind:'field', authority:'server', actorPlayerId:'me', troops:3000})];
  const f = fixture({rows});
  try {
    f.sync();
    const before = {...f.calls}, camera = copy(f.map().camera), saved = JSON.stringify(f.state), node = f.host.querySelector('#world-map');
    for (let i = 1; i <= 20; i++) f.emit({active:rows, history:[]}, {elapsedMs:1000 + i * 1000, running:true, speed:1});
    assert.deepEqual(ids(f), rows.map(row => row.id));
    assert.deepEqual(f.map().normalized.map(row => row.kind), ['castle', 'branch', 'field']);
    assert.equal(f.frame().rows[1].travel.branchDirection, 'east');
    assert.equal(f.calls.marches, before.marches + 20);
    assert.equal(f.calls.update, before.update); assert.equal(f.calls.mount, before.mount);
    assert.equal(f.calls.fit, before.fit); assert.deepEqual(f.map().camera, camera);
    assert.equal(f.host.querySelector('#world-map'), node);
    assert.equal(JSON.stringify(f.state), saved);
  } finally { f.close(); }
});

test('ordinary map refreshes reuse one subscription and keep the explored camera', () => {
  const f = fixture();
  try {
    f.sync(); f.map().camera = {x:90, y:25, zoom:20};
    const camera = copy(f.map().camera), frame = copy(f.frame());
    for (let i = 0; i < 20; i++) { f.state.turn++; f.sync(); }
    assert.equal(f.calls.subscribe, 1); assert.equal(f.calls.unsubscribe, 0);
    assert.equal(f.calls.mount, 1); assert.equal(f.calls.update, 20);
    assert.equal(f.subscriptions.filter(item => item.active).length, 1);
    assert.deepEqual(f.map().camera, camera); assert.deepEqual(f.frame(), frame);
  } finally { f.close(); }
});

test('pause, speed, real-time and pending arrival samples never settle a battle', () => {
  const world = march(), real = march('real_army', {kind:'field', timeBasis:'real'}), f = fixture({rows:[world, real]});
  try {
    f.sync();
    for (const clock of [
      {elapsedMs:1000, realNowMs:3000, running:false, speed:1},
      {elapsedMs:5000, realNowMs:7000, running:true, speed:4},
      {elapsedMs:world.arrivesAtMs + 1, realNowMs:real.arrivesAtMs + 1, running:true, speed:1}
    ]) {
      f.emit({active:[world, real], history:[]}, clock);
      assert.deepEqual(f.frame().clock, clock);
      assert.deepEqual(ids(f), [world.id, real.id]);
    }
    assert(f.map().normalized.every(row => MarchMap.progressAt(row, f.frame().clock).arriving));
    assert(f.frame().rows.every(row => row.status === 'marching'));
    f.emit({active:[real], history:[{...world, status:'resolved', battle:{won:true}}]});
    assert.deepEqual(ids(f), [real.id]);
    f.emit({active:[], history:[{...real, status:'cancelled'}]});
    assert.deepEqual(ids(f), []);
  } finally { f.close(); }
});

test('the campaign bridge excludes foreign, dispatched and completed rows while supporting local play', () => {
  const local = march(), matching = march('mine', {kind:'field', actorPlayerId:'me'});
  const rows = [march('foreign', {actorPlayerId:'other'}), march('covert', {kind:'covert'}), null,
    march('done', {status:'resolved', battle:{won:true}}), march('cancelled', {status:'cancelled'}), local, matching];
  const f = fixture({rows});
  try {
    f.sync(); assert.deepEqual(ids(f), [local.id, matching.id]);
    f.setIdentity(null); f.emit({active:[local, matching], history:[]});
    assert.deepEqual(ids(f), [local.id]);
    f.emit({active:null, history:[]}); assert.deepEqual(ids(f), []);
  } finally { f.close(); }
});

test('replacing the map container disposes the old subscription and rejects late callbacks', () => {
  const f = fixture();
  try {
    f.sync(); const old = f.map(), oldListener = f.subscriptions[0].listener;
    f.host.innerHTML = '<div id="world-map"></div>'; f.sync();
    assert.equal(old.destroyed, true); assert.equal(f.subscriptions[0].active, false);
    assert.equal(f.calls.mount, 2); assert.equal(f.calls.subscribe, 2); assert.equal(f.calls.unsubscribe, 1);
    const before = {...f.calls}, frame = copy(f.frame());
    oldListener({active:[march('stale')], history:[]}, {elapsedMs:9999});
    assert.deepEqual(f.calls, before); assert.deepEqual(f.frame(), frame);
  } finally { f.close(); }
});

test('leaving the map or returning to start selection stops updates and can reopen cleanly', () => {
  for (const exit of ['view', 'start']) {
    const f = fixture();
    try {
      f.sync(); const oldListener = f.subscriptions[0].listener;
      if (exit === 'view') { f.scope.currentView = 'army'; f.sync(); }
      else { f.scope.startPending = true; f.scope.render(); }
      assert.equal(f.scope.worldMapController, null); assert.equal(f.scope.worldMapElement, null);
      assert.equal(f.subscriptions.filter(item => item.active).length, 0);
      const before = {...f.calls};
      oldListener({active:[march('stale')], history:[]}, {elapsedMs:9999});
      f.emit(); assert.deepEqual(f.calls, before);
      f.scope.currentView = 'map'; f.scope.startPending = false;
      f.host.innerHTML = '<div id="world-map"></div>'; f.sync();
      assert.equal(f.subscriptions.filter(item => item.active).length, 1);
      assert.deepEqual(ids(f), ['castle_army']);
    } finally { f.close(); }
  }
});

test('geography loading subscribes only after a usable map exists', () => {
  const f = fixture({geographyReady:false});
  try {
    f.sync(); assert.equal(f.calls.mount, 0); assert.equal(f.calls.subscribe, 0);
    f.finishGeography(); assert.equal(f.calls.mount, 1); assert.equal(f.calls.subscribe, 1);
    assert.deepEqual(ids(f), ['castle_army']);
  } finally { f.close(); }
});

test('the explicit march action is the only operation that fits the routes', () => {
  const f = fixture();
  try {
    f.sync(); assert.equal(f.calls.fit, 0);
    const action = source.match(/case 'map-marches':([\s\S]*?)\bbreak;/);
    assert(action, 'The campaign toolbar has a march focus action');
    assert(sourceFunction('renderMap').includes('data-action="map-marches"'));
    vm.runInContext(action[1], f.scope);
    assert.equal(f.calls.fit, 1); assert.deepEqual(f.map().camera, {target:'marches'}); assert.equal(f.toasts.length, 0);
    f.emit({active:[], history:[]}); vm.runInContext(action[1], f.scope);
    assert.equal(f.toasts.length, 1, 'An empty route selection receives a useful message');
  } finally { f.close(); }
});

for (const [name, run] of tests) { run(); console.log('PASS ' + name); }
console.log(`Campaign-map march bridge: ${tests.length} scenarios passed. No external requests.`);
