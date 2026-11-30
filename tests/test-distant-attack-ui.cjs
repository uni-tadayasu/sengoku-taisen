'use strict';
// Render the real campaign views with a real engine and a deterministic DOM.
// This test never contacts a live account, launches a battle or writes a save.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const {SengokuEngine: Engine, SENGOKU_DATA: data} = require('../engine.js');
const MapView = require('../world-map.js');
const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
const assets = {window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'), 'utf8'), assets);
vm.runInNewContext(fs.readFileSync(require.resolve('../map-data.js'), 'utf8'), assets);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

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

function fixture() {
  const {doc, host} = setup();
  const game = new Engine({officers:assets.window.SENGOKU_OFFICERS, clan:'織田家', seed:17});
  Object.assign(game.state.resources, {gold:1000000, rice:1000000});
  game.state.troops = 20000;
  const neighbors = new Set(game.adjacentTargets().map(castle => castle.id));
  const legal = game.attackTargets().filter(castle => game.canOwnCastle(castle.id))
    .map(castle => ({castle, preview:game.previewBattle(castle.id, 'balanced', 1000)})).filter(row => row.preview.ok);
  const distant = legal.filter(row => !neighbors.has(row.castle.id) && row.castle.region !== game.castle(game.state.home).region)
    .sort((a, b) => b.preview.travel.distanceKm - a.preview.travel.distanceKm)[0];
  const nearby = legal.find(row => neighbors.has(row.castle.id));
  assert(distant?.preview.travel.distanceKm > 500, 'A real remote destination is more than 500 km away');
  assert(nearby, 'A real adjacent destination is available');
  const maps = [], battles = [];
  const controller = {update:options => maps.push(options), destroy(){}};
  const scope = {
    document:doc, game, data, staffBaseId:data.staffBaseId, state:() => game.state,
    saveEnabled:true, branchBookingPending:false, canMutate:() => true, syncMessage:() => '',
    currentView:'map', startPending:false, selectedCastle:game.state.home,
    mapRegion:'all', mapQuery:'', territoryState:'all', territoryPage:1,
    regionalAttackRegion:'all', regionalAttackQuery:'', regionalAttackSourceCastleId:'', regionalAttackSignature:'',
    worldMapController:null, worldMapElement:null, worldMapMarchUnsubscribe:null, worldMapMarchGeneration:0,
    esc, num:value => Number(value || 0).toLocaleString('ja-JP'), icon:() => '', clanCrest:() => '',
    $:selector => host.querySelector(selector),
    catalogMatches:(text, query) => String(text).toLocaleLowerCase('ja-JP').includes(String(query).trim().toLocaleLowerCase('ja-JP')),
    currentJob:() => null, castleLevelLimit:id => game.castleLevelLimit(id),
    retainedResidenceMarkup:() => '', retainedResidenceAvailable:() => false,
    castleReleaseAction:() => '', durabilityMarkup:() => '', durabilityHelp:() => '',
    campaignCastleOwnerAppearance:() => undefined, costHtml:() => '',
    catalogChips:() => '', pageControls:() => '',
    campaignCastleAppearance:() => null, campaignCastleTooltip:() => null,
    preserveInteraction:(_host, draw) => draw(), render(){},
    toast(message) { assert.fail('Unexpected target rejection: ' + message); },
    patchHTML(node, html) { if (node) node.innerHTML = html; },
    battleModal(id, preserve, branchId) { battles.push({id, preserve, branchId}); },
    save() { assert.fail('Viewing a target must not save the game'); },
    window:{SengokuWorldMap:{mount(_host, options){maps.push(options);return controller;}}}
  };
  vm.createContext(scope);
  vm.runInContext([
    'campaignOwnerInfo', 'campaignCastleOwnership', 'campaignOwnerMarkup', 'courtEstateHolding', 'courtEstateCastle',
    'campaignCastleGrowth', 'castleDetail', 'territoryRows', 'territoryResults',
    'campaignAttackSources', 'campaignSourceOptions', 'campaignMarchContext', 'campaignTargetMarchStatus',
    'regionalAttackRows', 'regionalAttackShape', 'regionalAttackResults', 'selectRegionalAttackTarget',
    'destroyWorldMap', 'subscribeWorldMapMarches', 'syncWorldMap'
  ].map(sourceFunction).join('\n'), scope);
  return {
    game, scope, doc, host, neighbors, distant:distant.castle, nearby:nearby.castle, maps, battles,
    detail(id) { host.innerHTML = scope.castleDetail(id); return host; },
    regional() { host.innerHTML = scope.regionalAttackResults(); return host; },
    territories() { host.innerHTML = scope.territoryResults(); return host; },
    map() { if (!host.querySelector('#world-map')) host.innerHTML = '<div id="world-map"></div>'; scope.syncWorldMap(); return maps.at(-1); }
  };
}

const tests = [], test = (name, run) => tests.push([name, run]);
test('distant castle details enable sortie preparation while keeping scouting local', () => {
  const f = fixture(), before = JSON.stringify(f.game.state);
  for (const castle of [f.nearby, f.distant]) {
    const detail = f.detail(castle.id), attack = detail.querySelector('[data-action="prepare-battle"]');
    assert(attack); assert.equal(attack.disabled, false, castle.name);
    assert.equal(attack.dataset.id, castle.id);
    assert.equal(detail.querySelector('[data-action="scout"]').disabled, !f.neighbors.has(castle.id));
    assert.equal(f.game.previewBattle(castle.id, 'balanced', 1000).ok, true);
  }
  assert.equal(f.game.scout(f.distant.id).ok, false, 'Remote sortie access does not enlarge the scouting range');
  assert.equal(JSON.stringify(f.game.state), before);
});

test('the region picker selects a real distant castle and hands its exact ID to the existing army dialog', () => {
  const f = fixture(), before = JSON.stringify(f.game.state);
  f.scope.regionalAttackRegion = f.distant.region;
  f.scope.regionalAttackQuery = f.distant.name;
  const targets = [...f.regional().querySelectorAll('[data-action="regional-attack-target"]')];
  assert.equal(targets.length, 1);
  assert.equal(targets[0].dataset.id, f.distant.id);
  assert.equal(targets[0].disabled, false);
  f.scope.selectRegionalAttackTarget(f.distant.id);
  assert.deepEqual(f.battles, [{id:f.distant.id, preserve:false, branchId:''}]);
  assert.equal(JSON.stringify(f.game.state), before, 'Destination selection does not spend soldiers, resources or commands');
});

test('territory filters include remote candidates while retaining region and ownership boundaries', () => {
  const f = fixture(), before = JSON.stringify(f.game.state);
  f.scope.territoryState = 'reachable';
  f.scope.mapRegion = f.distant.region;
  f.scope.mapQuery = f.distant.name;
  const host = f.territories(), remote = host.querySelector('[data-action="select-castle"]');
  assert(remote); assert.equal(remote.dataset.id, f.distant.id); assert.equal(remote.disabled, false);
  assert.match(remote.querySelector('.territory-label').textContent, /進軍候補/);
  f.scope.mapRegion = f.game.castle(f.game.state.home).region;
  assert.equal(f.territories().querySelector('[data-action="select-castle"]'), null);
  f.scope.mapRegion = 'all'; f.scope.mapQuery = ''; f.scope.territoryState = 'own';
  const own = [...f.territories().querySelectorAll('[data-action="select-castle"]')];
  assert.deepEqual(own.map(node => node.dataset.id), [f.game.state.home]);
  assert.equal(JSON.stringify(f.game.state), before);
});

test('map projection exposes remote candidates and preserves protected-base selection rules', () => {
  const f = fixture(), before = JSON.stringify(f.game.state), options = f.map();
  const points = MapView.castlePoints(options.castles, assets.window.SENGOKU_GEOGRAPHY.castles, options);
  const remote = points.find(point => point.id === f.distant.id);
  assert(remote); assert.equal(remote.reachable, true); assert.equal(remote.disabled, false);
  assert.equal(points.find(point => point.id === f.game.state.home).reachable, false);
  for (const id of ['edo', 'kyoto_gosho', 'sento_gosho']) assert.equal(points.find(point => point.id === id).disabled, true, id);
  options.onSelect(f.distant.id); assert.equal(f.scope.selectedCastle, f.distant.id);
  options.onSelect('edo'); assert.equal(f.scope.selectedCastle, f.distant.id);
  assert.equal(JSON.stringify(f.game.state), before);
});

test('distance freedom keeps alliance, ownership and lost-home restrictions in the rendered controls', () => {
  const f = fixture(), castle = f.distant;
  f.game.state.treaties[castle.owner] = f.game.state.turn + 6;
  assert.equal(f.detail(castle.id).querySelector('[data-action="prepare-battle"]').disabled, true);
  assert.equal(f.scope.regionalAttackRows().find(row => row.id === castle.id && !row.branchId).selectable, false);
  delete f.game.state.treaties[castle.owner];
  f.game.state.castles[castle.id].owner = f.game.state.clan;
  assert.equal(f.detail(castle.id).querySelector('[data-action="prepare-battle"]'), null);
  assert.equal(f.scope.regionalAttackRows().find(row => row.id === castle.id && !row.branchId).selectable, false);
  f.game.state.castles[castle.id].owner = castle.owner;
  f.game.state.gameOver = true;
  assert.equal(f.detail(castle.id).querySelector('[data-action="prepare-battle"]').disabled, true);
  assert.equal(f.scope.regionalAttackRows().find(row => row.id === castle.id && !row.branchId).selectable, false);
});

for (const [name, run] of tests) { run(); console.log('PASS ' + name); }
console.log(`Distant campaign attack UI: ${tests.length} real-engine scenarios passed. No external requests.`);
