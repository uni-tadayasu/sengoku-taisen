'use strict';
// Exercise the real shared-field mount with read-only journey updates.
// No account, API, persistent save or battle settlement is used here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const StableDOM = require('../stable-dom.js');
const Travel = require('../travel.js');
const TravelUI = require('../travel-ui.js');
const fieldSource = fs.readFileSync(require.resolve('../field.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const rules = {targetCastles:true, specialBaseBattles:true, occupiedTerritoryBattles:true, branchBattles:true};

function march(id = 'army_one', extra = {}) {
  const route = Travel.plan({sourceCastleId:'kiyosu', targetCastleId:'odawara'});
  return TravelUI.cleanMarch({
    id, kind:'field', authority:'server', status:'marching', timeBasis:'world',
    departedAtMs:1000, arrivesAtMs:1000 + route.durationMs,
    remainingMs:route.durationMs, troops:1000, travel:route, ...extra
  });
}

function home(playerId, castleId) {
  const name = Travel.coordinates[castleId].name;
  return {
    playerId, name:'領主' + playerId, clan:'織田家', homeCastleId:castleId,
    homeCastleName:name, targetCastleId:castleId, targetCastleName:name,
    level:3, keepLevel:4, defenseTroops:1200, defensePower:4200,
    attackable:true, battleMode:'raid', capturable:false
  };
}

function fixture({rows = [march()], identity = {id:'me'}, clock = {elapsedMs:1000, running:true, speed:1, realNowMs:2000000000000}} = {}) {
  const {doc, host} = setup();
  doc.hidden = false;
  let currentFeed = {active:rows, history:[]}, currentClock = {...clock}, currentIdentity = identity;
  const subscriptions = [], maps = [], timers = new Map();
  const calls = {subscriptions:0, unsubscriptions:0, fullMapUpdates:0, marchUpdates:0, mapDestroys:0, details:0, requests:0};
  let timerSequence = 0;
  const local = {home:'kiyosu', troops:5000, command:3, resources:{rice:9000, gold:1000}, army:[], tech:{}, morale:80};
  const castles = ['kiyosu', 'odawara', 'sunpu', 'edo'].map(id => ({id, name:Travel.coordinates[id].name}));
  const geography = {castles:Travel.coordinates};
  const scope = {
    document:doc, URLSearchParams,
    setTimeout(fn, delay) { timers.set(++timerSequence, {fn, delay}); return timerSequence; },
    clearTimeout(id) { timers.delete(id); },
    SENGOKU_DATA:{staffBaseId:'kyoto_gosho', deputyBaseId:'kagoshima', castles},
    SengokuTravel:Travel, SengokuStableDOM:StableDOM,
    SengokuWorldClock:{snapshot:() => ({ready:true, clock:currentClock})},
    SengokuTravelUI:{...TravelUI,
      snapshot:() => currentFeed,
      subscribe(listener) {
        calls.subscriptions++;
        const record = {listener, active:true}; subscriptions.push(record);
        listener(currentFeed, currentClock);
        return () => { if (record.active) { record.active = false; calls.unsubscriptions++; } };
      }
    },
    SengokuOfficerHealthUI:{refresh() { calls.details++; }, armyMarkup:() => ''},
    SengokuWorldMap:{mount(_container, options) {
      const record = {options, frame:{rows:copy(options.marches || []), clock:copy(options.marchClock || {})}, destroyed:false};
      maps.push(record);
      return {
        update(next) {
          calls.fullMapUpdates++;
          record.options = {...record.options, ...next};
          if (Object.hasOwn(next, 'marches')) record.frame.rows = copy(next.marches);
          if (Object.hasOwn(next, 'marchClock')) record.frame.clock = copy(next.marchClock);
        },
        updateMarches(nextRows, nextClock) {
          assert.equal(record.destroyed, false, 'A destroyed map must not receive journey updates');
          calls.marchUpdates++;
          record.frame = {rows:copy(nextRows), clock:copy(nextClock)};
        },
        destroy() { assert.equal(record.destroyed, false); record.destroyed = true; calls.mapDestroys++; }
      };
    }}
  };
  scope.window = scope;
  vm.runInNewContext(fieldSource, scope);
  const mountOptions = {
    stateKey:'march-field-fixture', identity, geography,
    getState:() => local, getSyncStatus:() => ({writable:true}),
    request:async (route, options) => {
      calls.requests++;
      assert.equal(options.method, 'GET', 'Viewing marches must never send a mutation');
      if (route.startsWith('/field/me')) return {
        rules, relationships:[], battles:[], self:{homeCastleId:local.home},
        attack:{ready:true, availableTroops:5000, minTroops:300, maxTroops:100000, command:3, rice:9000}
      };
      const targets = [home('me', local.home), home('other', 'odawara'), home('new_me', 'sunpu')];
      return {targets, players:[], total:3, nextCursor:null, rules};
    }
  };
  const controller = scope.SengokuField.mount(host, mountOptions);
  return {
    doc, host, local, scope, controller, calls, maps, subscriptions, timers,
    map:() => maps.at(-1),
    frame:() => maps.at(-1)?.frame,
    setFeed(data, nextClock = currentClock) { currentFeed = data; currentClock = {...nextClock}; },
    emit(data = currentFeed, nextClock = currentClock) {
      currentFeed = data; currentClock = {...nextClock};
      for (const subscription of [...subscriptions]) if (subscription.active) subscription.listener(currentFeed, currentClock);
    },
    switchIdentity(next, data = {active:[], history:[]}) {
      currentIdentity = next; currentFeed = data;
      controller.update({identity:next});
    },
    remount() { return scope.SengokuField.mount(host, {...mountOptions, identity:currentIdentity}); }
  };
}

const tests = [];
function test(name, run) { tests.push([name, run]); }
const ids = f => f.frame().rows.map(row => row.id);

test('opening the field midway keeps the first immediate travel snapshot and departure time', async () => {
  const unit = march(), halfway = (unit.departedAtMs + unit.arrivesAtMs) / 2;
  const f = fixture({rows:[unit], clock:{elapsedMs:halfway, running:true, speed:1}});
  try {
    await f.controller.refresh();
    assert.equal(f.calls.subscriptions, 1);
    assert.equal(f.map().options.showMarches, true);
    assert.deepEqual(ids(f), [unit.id]);
    assert.equal(f.frame().clock.elapsedMs, halfway);
    assert.equal(f.frame().rows[0].departedAtMs, unit.departedAtMs);
    assert.equal(TravelUI.progress(f.frame().rows[0], f.frame().clock), 50);
    assert.equal(f.remount(), f.controller, 'Existing mounted fields reuse their controller');
    assert.equal(f.subscriptions.filter(s => s.active).length, 1, 'Repeated field updates do not accumulate subscriptions');
  } finally { f.controller.destroy(); }
});

test('three independent active journeys update without repainting terrain, sidebar or game state', async () => {
  const three = [march('army_one'), march('army_two', {departedAtMs:2000, arrivesAtMs:90000, troops:2000}), march('army_three', {departedAtMs:4000, arrivesAtMs:130000, troops:3000})];
  const f = fixture({rows:three});
  try {
    await f.controller.refresh();
    const before = {...f.calls}, state = JSON.stringify(f.local), nodes = f.host.querySelector('[data-field-detail]'), timerCount = f.timers.size;
    for (let i = 1; i <= 20; i++) f.emit({active:three, history:[]}, {elapsedMs:1000 + i * 1000, running:true, speed:1});
    assert.deepEqual(ids(f), three.map(row => row.id));
    assert.deepEqual(f.frame().rows.map(row => [row.departedAtMs, row.arrivesAtMs, row.troops]), three.map(row => [row.departedAtMs, row.arrivesAtMs, row.troops]));
    assert(f.calls.marchUpdates > before.marchUpdates, 'The march layer receives the changing shared clock');
    assert.equal(f.calls.fullMapUpdates, before.fullMapUpdates, 'March clocks do not rebuild the map');
    assert.equal(f.calls.details, before.details, 'March clocks do not patch the battle sidebar');
    assert.equal(f.calls.requests, before.requests, 'The overlay reuses existing synchronized data');
    assert.equal(f.timers.size, timerCount, 'Journey snapshots add no field polling timer');
    assert.equal(f.host.querySelector('[data-field-detail]'), nodes);
    assert.equal(JSON.stringify(f.local), state, 'A view cannot mutate troops, supplies, or battle state');
  } finally { f.controller.destroy(); }
});

test('clock pause, speed changes and pending arrival reach the overlay without settling battle', async () => {
  const unit = march(), f = fixture({rows:[unit]});
  try {
    await f.controller.refresh();
    const before = {...f.calls};
    for (const clock of [
      {elapsedMs:5000, running:false, speed:1},
      {elapsedMs:5000, running:false, speed:4},
      {elapsedMs:9000, running:true, speed:4},
      {elapsedMs:unit.arrivesAtMs + 1000, running:true, speed:1}
    ]) {
      f.emit({active:[unit], history:[]}, clock);
      assert.deepEqual(f.frame().clock, clock);
      assert.deepEqual(ids(f), [unit.id]);
    }
    assert.equal(f.frame().rows[0].status, 'marching', 'An elapsed arrival time still awaits server confirmation');
    assert.equal(f.calls.fullMapUpdates, before.fullMapUpdates);
    assert.equal(f.calls.requests, before.requests);
  } finally { f.controller.destroy(); }
});

test('authoritative completion and cancellation remove only the affected armies', async () => {
  const one = march('army_one'), two = march('army_two'), three = march('army_three');
  const f = fixture({rows:[one, two, three]});
  try {
    await f.controller.refresh();
    const resolved = {...one, status:'resolved', battle:{won:true}}, cancelled = {...two, status:'cancelled'};
    f.emit({active:[two, three], history:[resolved]});
    assert.deepEqual(ids(f), [two.id, three.id]);
    f.emit({active:[three], history:[resolved, cancelled]});
    assert.deepEqual(ids(f), [three.id]);
    f.emit({active:[], history:[resolved, cancelled, {...three, status:'resolved', battle:{won:false}}]});
    assert.deepEqual(ids(f), []);
  } finally { f.controller.destroy(); }
});

test('the field accepts owner-scoped DTOs without an actor ID and excludes foreign or unrelated rows', async () => {
  const missing = march('missing_actor'), matching = march('matching_actor', {actorPlayerId:'me'}), foreign = march('foreign_actor', {actorPlayerId:'someone_else'});
  const f = fixture({rows:[missing, matching, foreign, march('covert_dispatch', {kind:'covert'}), march('finished', {status:'resolved', battle:{won:true}})]});
  try {
    await f.controller.refresh();
    assert.equal(missing.actorPlayerId, '');
    assert.deepEqual(ids(f), [missing.id, matching.id]);
    f.switchIdentity(null, {active:[missing, matching], history:[]});
    await f.controller.refresh();
    assert.deepEqual(ids(f), [], 'A guest must never inherit the previous player\'s army overlay');
    f.emit({active:[missing, matching], history:[]});
    assert.deepEqual(ids(f), []);
  } finally { f.controller.destroy(); }
});

test('identity changes replace the subscription and ignore late callbacks from the old identity', async () => {
  const old = march('old_army'), next = march('new_army', {actorPlayerId:'new_me'}), f = fixture({rows:[old]});
  try {
    await f.controller.refresh();
    const oldSubscription = f.subscriptions[0];
    f.switchIdentity({id:'new_me'}, {active:[next], history:[]});
    await f.controller.refresh();
    assert.equal(oldSubscription.active, false);
    assert.equal(f.subscriptions.filter(s => s.active).length, 1);
    assert.deepEqual(ids(f), [next.id]);
    const before = {...f.calls}, frame = copy(f.frame());
    oldSubscription.listener({active:[old], history:[]}, {elapsedMs:9999, running:true, speed:1});
    assert.deepEqual(f.frame(), frame, 'An already queued callback cannot reveal the former identity\'s army');
    assert.equal(f.calls.marchUpdates, before.marchUpdates);
    assert.equal(f.calls.fullMapUpdates, before.fullMapUpdates);
  } finally { f.controller.destroy(); }
});

test('destroying the field unsubscribes and rejects callbacks already queued for delivery', async () => {
  const unit = march(), f = fixture({rows:[unit]});
  await f.controller.refresh();
  const listener = f.subscriptions[0].listener;
  f.controller.destroy();
  const after = {...f.calls};
  assert.equal(f.subscriptions.filter(s => s.active).length, 0);
  assert.equal(f.timers.size, 0);
  listener({active:[unit], history:[]}, {elapsedMs:9000, running:true, speed:1});
  f.emit({active:[unit], history:[]});
  f.controller.destroy();
  assert.deepEqual(f.calls, after, 'No map, timer or network work continues after disposal');
});

test('moving home does not relocate an army already travelling from its recorded departure castle', async () => {
  const unit = march(), f = fixture({rows:[unit]});
  try {
    await f.controller.refresh();
    f.local.home = 'sunpu';
    f.controller.update({});
    f.emit({active:[unit], history:[]}, {elapsedMs:15000, running:true, speed:1});
    const displayed = f.frame().rows[0];
    assert.equal(displayed.sourceCastleId, 'kiyosu');
    assert.equal(displayed.travel.sourceCastleId, 'kiyosu');
    assert.equal(displayed.targetCastleId, 'odawara');
    assert.equal(displayed.arrivesAtMs, unit.arrivesAtMs);
  } finally { f.controller.destroy(); }
});

test('travel sanitization preserves valid support-base directions through the shared march store', () => {
  for (const branchDirection of ['north', 'east', 'south', 'west']) {
    const travel = Travel.plan({sourceCastleId:'kiyosu', targetCastleId:'edo', branchDirection});
    const before = JSON.stringify(travel), cleaned = TravelUI.cleanTravel(travel);
    assert.equal(cleaned.branchDirection, branchDirection);
    assert.equal(cleaned.distanceKm, travel.distanceKm);
    assert.equal(cleaned.durationMs, travel.durationMs);
    const unit = march('support_' + branchDirection, {travel, arrivesAtMs:1000 + travel.durationMs});
    assert.equal(unit.travel.branchDirection, branchDirection);
    const store = TravelUI.createStore();
    store.reset('me:campaign');
    assert.equal(store.ingest({active:[unit], history:[]}), true);
    assert.equal(store.snapshot().active[0].travel.branchDirection, branchDirection);
    assert.equal(JSON.stringify(travel), before);
  }
  const ordinary = Travel.plan({sourceCastleId:'kiyosu', targetCastleId:'edo'});
  assert.equal(Object.hasOwn(TravelUI.cleanTravel(ordinary), 'branchDirection'), false);
  for (const value of ['north-east', '<svg onload=alert(1)>', {}, 1, null]) {
    const clean = TravelUI.cleanTravel({...ordinary, branchDirection:value});
    assert(!clean || !Object.hasOwn(clean, 'branchDirection'), 'Unrecognized direction metadata is not exposed to the map');
  }
});

test('optional travel offsets remain bounded numeric metadata', () => {
  const route = Travel.plan({sourceCastleId:'kiyosu', targetCastleId:'edo'});
  for (const localOffsetKm of [0, 2, 20]) assert.equal(TravelUI.cleanTravel({...route, localOffsetKm}).localOffsetKm, localOffsetKm);
  for (const localOffsetKm of [-1, 20.01, Infinity, NaN, '2', {}]) {
    const cleaned = TravelUI.cleanTravel({...route, localOffsetKm});
    assert(!cleaned || !Object.hasOwn(cleaned, 'localOffsetKm'));
  }
});

(async () => {
  for (const [name, run] of tests) { await run(); console.log('PASS ' + name); }
  console.log(`Shared-field march bridge: ${tests.length} scenarios passed.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
