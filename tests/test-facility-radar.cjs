'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const radar = require('../facility-radar.js');
const {SengokuEngine: Engine} = require('../engine.js');
const {setup} = require('./helpers/dom-model.cjs');
const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
function declaration(name) {
  const start = source.indexOf('  function ' + name + '(');
  assert(start >= 0, name);
  for (let end = source.indexOf('\n', start); end >= 0; end = source.indexOf('\n', end + 1)) {
    const code = source.slice(start, end);
    if (!code.trimEnd().endsWith('}')) continue;
    try { new vm.Script(code); return code; } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  }
  assert.fail('Unclosed declaration ' + name);
}
let count = 0;
function test(name, run) { run(); count++; console.log('PASS ' + name); }

test('completed levels produce exact, bounded progress including unbuilt and highest stage', () => {
  for (const [level, expected] of [[0,0], [1,3.1], [16,50], [31,96.9], [32,100], [40,100]]) {
    const view = radar.describe({level, maximum:32});
    assert.equal(view.growth, expected);
    assert.equal(view.complete, level >= 32);
  }
  const {host} = setup();
  host.innerHTML = radar.markup({name:'田畑"<script>', level:16, maximum:32});
  const meter = host.querySelector('[role="progressbar"]');
  assert.equal(meter.getAttribute('aria-valuenow'), '50');
  assert.match(meter.getAttribute('aria-valuetext'), /Lv\.16 \/ 32/);
  assert.equal(host.querySelector('script'), null);
  assert.match(host.textContent, /50%/);
});

test('all 64 normal facilities use real completed levels without changing the campaign', () => {
  const game = new Engine({seed:82});
  const catalog = game.buildingCatalog();
  catalog.forEach((building,index) => { game.state.buildings[building.id] = index % 33; });
  const before = JSON.stringify(game.state), {host} = setup();
  for (const building of catalog) {
    host.innerHTML = radar.fromGame(game, building);
    const meter = host.querySelector('[role="progressbar"]');
    const expected = radar.describe({level:game.buildingLevel(building.id), maximum:game.buildingMax(building.id)});
    assert.equal(meter.getAttribute('aria-valuenow'), String(expected.growth), building.id);
  }
  assert.equal(catalog.length, 64);
  assert.equal(JSON.stringify(game.state), before);
});

test('palace facility progress uses 200 levels and base changes stay accurate', () => {
  const {host} = setup();
  for (const options of [{isSento:true}, {isSecondaryOperator:true}]) {
    const game = new Engine({seed:82,...options});
    const development = options.isSento ? game.state.sentoDevelopment : game.state.muromachiDevelopment;
    development.buildings.farm = 123;
    const farm = game.buildingCatalog().find(building => building.id === 'farm');
    const before = JSON.stringify(game.state);
    host.innerHTML = radar.fromGame(game, farm);
    assert.equal(host.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '61.5');
    assert.match(host.textContent, /Lv\.123 \/ 200/);
    assert(!host.textContent.includes('100%'));
    assert.equal(JSON.stringify(game.state), before);
  }
  const game = new Engine({seed:82,isSento:true,isDeputy:true});
  const farm = game.buildingCatalog().find(building => building.id === 'farm');
  game.state.buildings.farm = 16;
  assert(game.setDomesticBase('kagoshima').ok);
  host.innerHTML = radar.fromGame(game, farm);
  assert.equal(host.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '50');
  assert(game.setDomesticBase('sento_gosho').ok);
  host.innerHTML = radar.fromGame(game, farm);
  assert.match(host.textContent, /Lv\.200 \/ 200/);
  assert.equal(host.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '100');
});

test('existing construction clock updates the radar without resizing it or replacing focused controls', () => {
  const game = new Engine({seed:82}), {doc,host} = setup();
  game.state.resources = {gold:100000000,rice:100000000,wood:100000000,stone:100000000};
  game.state.command = game.commandMax();
  assert(game.upgrade('farm').ok);
  const job = game.constructionJobs().find(row => row.id === 'farm');
  const farm = game.buildingCatalog().find(building => building.id === 'farm');
  const context = {window:{SengokuFacilityRadar:radar},document:doc,game,state:()=>game.state,activeModal:'',staffBaseId:'kyoto_gosho'};
  vm.createContext(context);
  vm.runInContext(['constructionJobs','jobKey','jobDuration','jobClockText','refreshJobTimers'].map(declaration).join('\n'), context);
  host.innerHTML = '<button id="farm">' + radar.fromGame(game,farm,{job,jobKey:context.jobKey}) + '</button><input id="draft">';
  const meter = host.querySelector('[data-facility-radar-job]'), input = host.querySelector('#draft');
  input.value = '次は木材を強化'; input.focus(); input.setSelectionRange(2,4); host.scrollTop = 120;
  const running = game.state.jobs.find(row => row.id === 'farm');
  running.remainingSeconds = running.totalSeconds / 2;
  for (let tick = 0; tick < 60; tick++) context.refreshJobTimers();
  assert.equal(meter.getAttribute('aria-valuenow'), '50');
  assert.equal(meter.querySelector('[data-radar-job-value]').textContent, '50%');
  assert.equal(host.querySelector('[data-radar-job-arc]').getAttribute('stroke-dasharray'), '50 100');
  assert.equal(meter.style.width, undefined);
  assert.strictEqual(doc.activeElement, input);
  assert.equal(input.value, '次は木材を強化');
  assert.deepEqual([input.selectionStart,input.selectionEnd,host.scrollTop], [2,4,120]);
  assert.strictEqual(host.querySelector('[data-facility-radar-job]'), meter);
  radar.updateJob(meter,{queued:true},70);
  assert.equal(meter.getAttribute('aria-valuenow'), '0');
  assert.match(meter.getAttribute('aria-valuetext'), /予約待ち/);
  radar.updateJob(meter,null,0);
  assert.equal(meter.getAttribute('aria-valuenow'), '100');
  assert.match(meter.getAttribute('aria-valuetext'), /普請完了/);
});

test('the shipped town card keeps its button through upgrades and refreshes the completed growth', () => {
  const game = new Engine({seed:82}), {doc,host} = setup();
  const stable = require('../stable-dom.js');
  game.state.resources = {gold:100000000,rice:100000000,wood:100000000,stone:100000000};
  game.state.command = game.commandMax(); game._cpuTurn = () => [];
  const farm = game.buildingCatalog().find(building => building.id === 'farm');
  const context = {window:{SengokuFacilityRadar:radar},document:doc,game,state:()=>game.state,staffBaseId:'kyoto_gosho',icon:()=>'',esc:String,buildingOutput:()=>'',facilityGovernorLabel:()=>''};
  vm.createContext(context);
  vm.runInContext(['constructionJobs','currentJob','jobKey','jobDuration','jobClockText','buildingCard'].map(declaration).join('\n'), context);
  const draw = () => stable.patch(host,context.buildingCard(farm));
  draw();
  const button = host.querySelector('.building-card'); button.focus(); host.scrollTop = 91;
  const initial = game.buildingLevel('farm');
  assert(game.upgrade('farm').ok); draw();
  assert.strictEqual(host.querySelector('.building-card'),button);
  assert(button.querySelector('[data-facility-radar-job]'));
  assert.equal(button.querySelector('.facility-radar-screen').getAttribute('aria-valuenow'),String(radar.describe({level:initial,maximum:32}).growth));
  game._advanceRealtime(300); draw();
  assert.equal(game.buildingLevel('farm'),initial + 1);
  assert.equal(button.querySelector('[data-facility-radar-job]'),null);
  assert.equal(button.querySelector('.facility-radar-screen').getAttribute('aria-valuenow'),String(radar.describe({level:initial+1,maximum:32}).growth));
  assert.strictEqual(doc.activeElement,button); assert.equal(host.scrollTop,91);
});

test('expanding and collapsing the town legend preserves every facility radar and its real progress', () => {
  const game = new Engine({seed:82}), {doc,host} = setup();
  const stable = require('../stable-dom.js'), catalog = game.buildingCatalog();
  catalog.forEach((building,index) => { game.state.buildings[building.id] = index % 33; });
  game.state.buildings.keep = 32; game.state.buildings.farm = 16;
  game.state.resources = {gold:100000000,rice:100000000,wood:100000000,stone:100000000};
  game.state.command = game.commandMax(); assert(game.upgrade('farm').ok);
  const job = game.state.jobs.find(row => row.id === 'farm'); job.remainingSeconds = job.totalSeconds / 2;
  const context = {window:{SengokuFacilityRadar:radar},document:doc,game,state:()=>game.state,
    activeModal:'',staffBaseId:'kyoto_gosho',currentView:'town',interactionEpoch:0,
    settings:{townLegendExpanded:true},safeSettings(){},refreshLiveControls(){},
    patchHTML:stable.patch,$:selector=>doc.querySelector(selector),icon:()=>'',esc:String};
  vm.createContext(context);
  vm.runInContext(['constructionJobs','currentJob','jobKey','jobDuration','jobClockText','refreshJobTimers','toggleTownFacilities'].map(declaration).join('\n'),context);
  host.innerHTML='<button id="town-legend-toggle" data-action="toggle-town-legend"></button><small id="town-legend-count"></small><div id="town-legend-grid"></div><button id="town-legend-toggle-bottom" data-action="toggle-town-legend"></button>';
  const top=doc.querySelector('#town-legend-toggle'),bottom=doc.querySelector('#town-legend-toggle-bottom');
  const check=count=>{
    const buttons=host.querySelectorAll('.town-facility-button');
    assert.equal(buttons.length,count); assert.equal(host.querySelectorAll('[data-facility-radar]').length,count);
    for(const button of buttons){
      const id=button.dataset.id,expected=radar.describe({level:game.buildingLevel(id),maximum:game.buildingMax(id)});
      assert.equal(button.querySelector('.facility-radar-screen').getAttribute('aria-valuenow'),String(expected.growth),id);
    }
    const farm=host.querySelector('.town-facility-button[data-id="farm"]');
    assert.equal(farm.querySelector('[data-facility-radar-job]').getAttribute('aria-valuenow'),'50');
    return farm;
  };
  const before=JSON.stringify(game.state);
  context.toggleTownFacilities(top,true);const farm=check(8);farm.focus();
  context.toggleTownFacilities(top,true);check(64);
  assert.strictEqual(host.querySelector('.town-facility-button[data-id="farm"]'),farm);
  assert.strictEqual(doc.activeElement,farm);assert.equal(top.getAttribute('aria-expanded'),'true');
  context.toggleTownFacilities(bottom,true);check(8);
  assert.equal(top.getAttribute('aria-expanded'),'false');assert(bottom.hidden);assert.strictEqual(doc.activeElement,top);
  assert.equal(JSON.stringify(game.state),before);
});

console.log(count + ' facility radar accuracy and live continuity checks passed.');
