'use strict';
// Exercise exact large-army selection through the mounted field and its guarded payload.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const StableDOM = require('../stable-dom.js');
const F = require('../field.js');
const source = fs.readFileSync(require.resolve('../field.js'), 'utf8');
const rules = {targetCastles:true, occupiedTerritoryBattles:true, maxTroops:100000000};
const target = (territory = false) => ({
  playerId:'rival', name:'相手領主', homeCastleId:'odawara', homeCastleName:'小田原城',
  targetCastleId:territory ? 'inuyama' : 'odawara', targetCastleName:territory ? '犬山城' : '小田原城',
  holdingKind:territory ? 'territory' : null, attackable:true, battleMode:territory ? 'capture' : 'raid',
  capturable:territory, defenseTroops:300000, defensePower:400000, level:1
});
const context = (troops = 1234567) => ({
  player:target(), identity:{id:'me'}, access:{writable:true}, rules,
  me:{attack:{ready:true, availableTroops:troops, maxTroops:troops, minTroops:300}},
  state:{home:'kiyosu', troops, morale:100, command:3, tech:{}, army:[], resources:{rice:100000000}},
  troops, tactic:'balanced'
});
function fixture({troops = 1234567, rice = 100000000, territory = false} = {}) {
  const {doc, host} = setup(), listeners = new Map(), posts = [], messages = [];
  doc.hidden = false; doc.addEventListener = doc.removeEventListener = () => {};
  const add = host.addEventListener.bind(host);
  host.addEventListener = (type, handler) => { listeners.set(type, handler); add(type, handler); };
  const ctx = context(troops); ctx.player = target(territory); ctx.state.resources.rice = rice;
  ctx.state.garrisons = {kiyosu:9000000}; ctx.state.transport = {troops:8000000};
  let writable = true, combatReads = 0;
  const scope = {
    document:doc, setTimeout:() => 1, clearTimeout() {}, SengokuStableDOM:StableDOM,
    SengokuWorldMap:{mount() { return {update() {}, destroy() {}}; }},
    SengokuBattleAdvisor:{
      compare(candidates, options) {
        const proposed = candidates.find(c => c.troops === 1000 && c.tactic === 'balanced') || candidates[0];
        const full = candidates.find(c => c.troops === options.fullForceTroops && c.tactic === 'balanced');
        return proposed ? {...proposed, fullForce:full || {ok:false, message:options.fullForceUnavailableMessage}} : {ok:false, message:options.emptyMessage};
      },
      markup:() => ''
    }
  };
  scope.window = scope; vm.runInNewContext(source, scope);
  const controller = scope.SengokuField.mount(host, {
    stateKey:'full-army-test', identity:ctx.identity, getState:() => ctx.state,
    getSyncStatus:() => ({writable}),
    getGame:() => ({courtEstateCombatEffects() { combatReads++; return {military:.25}; }}),
    onMessage:(message, error) => messages.push({message, error}),
    request:async (route, options) => {
      if (options.method === 'POST') {
        posts.push({route, data:JSON.parse(JSON.stringify(options.data))});
        return {ok:true, battle:{id:'large-army-receipt', won:false, troops:options.data.troops, attackerPlayerId:'me', defenderPlayerId:'rival'}};
      }
      if (route.startsWith('/field/me')) return {rules, ...ctx.me, self:{homeCastleId:'kiyosu'}, relationships:[], battles:[]};
      return {rules, targets:[ctx.player], total:1};
    }
  });
  const node = selector => host.querySelector(selector);
  const click = async action => {
    const button = node('[data-field-action="' + action + '"]'); assert(button, action);
    await listeners.get('click')({target:button, stopPropagation() {}, preventDefault() {}});
  };
  return {ctx, controller, posts, messages, node, click, combatReads:() => combatReads,
    setWritable:next => { writable = next; },
    input(value) { const input = node('[data-field-input="troops"]'); input.value = value; listeners.get('input')({target:input}); }
  };
}
const cases = [];
const test = (name, run) => cases.push([name, run]);

test('available main army can exceed the old 100k and 1m ceilings up to the save cap', () => {
  for (const troops of [100001, 1234567, 100000000]) {
    const ctx = context(troops), before = JSON.stringify(ctx);
    assert.deepEqual(F.attackTroopBounds(ctx.me, ctx.state, ctx.rules), {minimum:300, maximum:troops});
    assert.equal(F.attackValidation(ctx).ok, true);
    assert.equal(F.attackValidation(ctx).payload.troops, troops);
    assert.equal(F.attackValidation({...ctx, troops:troops + 1}).ok, false);
    assert.equal(F.attackValidation({...ctx, troops:troops - .5}).ok, false);
    assert.equal(JSON.stringify(ctx), before);
  }
});
test('full selection remains bounded by server availability, local changes and explicit rules', () => {
  const ctx = context();
  assert.equal(F.attackTroopBounds(ctx.me, {...ctx.state, troops:1200000}, rules).maximum, 1200000);
  assert.equal(F.attackTroopBounds({...ctx.me, attack:{...ctx.me.attack, availableTroops:1100000}}, ctx.state, rules).maximum, 1100000);
  assert.equal(F.attackTroopBounds(ctx.me, ctx.state, {maxTroops:100000}).maximum, 100000);
  assert.equal(F.attackTroopBounds({...ctx.me, attack:{...ctx.me.attack, maxTroops:0}}, ctx.state, rules).maximum, 0);
  assert.equal(F.attackTroopBounds({}, ctx.state, rules).maximum, 0);
});
test('second and third marches use remaining soldiers, while a fourth is blocked', () => {
  const ctx = context(9000), m = id => ({id, kind:'castle', army:['traveling_'+id], troops:2000});
  ctx.state.army = ['ready_general']; ctx.state.march = m('one');
  assert.equal(F.attackValidation({...ctx, troops:9000}).ok, true);
  ctx.state.marchQueue = [m('two')];
  assert.equal(F.attackValidation({...ctx, troops:9000}).ok, true);
  assert.equal(F.attackTroopBounds(ctx.me, ctx.state, ctx.rules).maximum, 9000);
  assert.equal(F.attackValidation({...ctx, troops:11000}).ok, false, 'reserved soldiers cannot be reused');
  ctx.state.marchQueue.push(m('three'));
  const blocked = F.attackValidation({...ctx, troops:1000});
  assert.equal(blocked.ok, false); assert.equal(blocked.code, 'MARCH_ACTIVE'); assert.match(blocked.message, /3部隊/);
  ctx.state.marchQueue.shift(); assert.equal(F.attackValidation({...ctx, troops:1000}).ok, true);
});
test('a general in any departing army must be replaced before the next departure', () => {
  const ctx = context(9000); ctx.state.army = ['general_b'];
  ctx.state.march = {id:'one', army:['general_a']};
  ctx.state.marchQueue = [{id:'two', army:['general_b']}];
  const blocked = F.attackValidation({...ctx, troops:1000});
  assert.equal(blocked.ok, false); assert.equal(blocked.code, 'OFFICER_MARCHING'); assert.match(blocked.message, /軍団編成/);
  ctx.state.army = ['general_c']; assert.equal(F.attackValidation({...ctx, troops:1000}).ok, true);
});
test('large force estimates show exact reserves and verified court military effects', () => {
  const ctx = context(), normal = F.estimateBattle(ctx), strengthened = F.estimateBattle({...ctx, combatEffects:{military:.25}});
  assert.equal(normal.ok, true); assert.equal(normal.allTroops, true); assert.equal(normal.reserveAfter.troops, 0);
  assert.equal(normal.reserveAfter.rice, ctx.state.resources.rice - F.foodCost(ctx.troops, ctx.tactic, rules));
  assert.equal(strengthened.attackPower, Math.round(ctx.troops * 1.2 * .75 * 1.25));
  assert(strengthened.attackPower > normal.attackPower);
  assert.equal(F.estimateBattle({...ctx, combatEffects:{military:Infinity}}).attackPower, normal.attackPower);
  const unknown = F.estimateBattle({...ctx, state:{morale:100}});
  assert.equal(unknown.allTroops, false); assert.equal(unknown.reserveAfter.troops, null);
});
for (const territory of [false, true]) test((territory ? 'occupied territory' : 'player home') + ' sends every available soldier only after confirmation', async () => {
  const f = fixture({territory});
  try {
    await f.controller.refresh(); await f.click('select-player');
    assert.equal(f.node('[data-field-input="troops"]').getAttribute('step'), '1');
    await f.click('all-troops');
    assert.equal(f.node('[data-field-input="troops"]').value, '1234567');
    assert.equal(f.node('[data-field-reserve]').textContent, '0');
    assert.equal(f.posts.length, 0);
    await f.click('confirm-attack'); assert.equal(f.posts.length, 0);
    await f.click('attack');
    assert.equal(f.posts.length, 1);
    assert.deepEqual(f.posts[0], {route:'/field/attack', data:{targetPlayerId:'rival', targetCastleId:territory ? 'inuyama' : 'odawara', troops:1234567, tactic:'balanced'}});
  } finally { f.controller.destroy(); }
});
test('mounted field reports the three slots and updates the departure guard after arrival', async () => {
  const f = fixture({troops:9000});
  try {
    f.ctx.state.march = {id:'one', army:['general_a']};
    f.ctx.state.marchQueue = [{id:'two', army:['general_b']}];
    await f.controller.refresh(); await f.click('select-player');
    assert.match(f.node('[data-field-march-capacity]').textContent, /2 \/ 3部隊/);
    assert.equal(f.node('[data-field-action="confirm-attack"]').disabled, false);
    f.ctx.state.marchQueue.push({id:'three', army:['general_c']}); f.controller.update();
    assert.match(f.node('[data-field-march-capacity]').textContent, /3 \/ 3部隊/);
    assert.equal(f.node('[data-field-action="confirm-attack"]').disabled, true);
    await f.click('confirm-attack'); assert.equal(f.posts.length, 0);
    f.ctx.state.marchQueue.pop(); f.controller.update();
    assert.equal(f.node('[data-field-action="confirm-attack"]').disabled, false);
  } finally { f.controller.destroy(); }
});
test('insufficient rice preserves all selected troops and blocks sending', async () => {
  const f = fixture({rice:9000});
  try {
    await f.controller.refresh(); await f.click('select-player'); await f.click('all-troops');
    assert.equal(f.node('[data-field-input="troops"]').value, '1234567');
    assert.equal(f.node('[data-field-action="confirm-attack"]').disabled, true);
    assert.match(f.node('[data-field-attack-reason]').textContent, /兵糧/);
    await f.click('confirm-attack'); assert.equal(f.posts.length, 0);
  } finally { f.controller.destroy(); }
});
test('full troop selection invalidates old confirmation and rechecks local troop changes', async () => {
  const f = fixture();
  try {
    await f.controller.refresh(); await f.click('select-player'); await f.click('confirm-attack');
    assert(f.node('[data-field-action="attack"]'));
    await f.click('all-troops'); assert.equal(f.node('[data-field-action="attack"]'), null);
    f.ctx.state.troops = 345678; f.controller.update();
    assert.equal(f.node('[data-field-action="confirm-attack"]').disabled, true);
    assert.equal(f.node('[data-field-input="troops"]').value, '1234567');
    await f.click('all-troops');
    assert.equal(f.node('[data-field-input="troops"]').value, '345678');
    assert.equal(f.node('[data-field-reserve]').textContent, '0');
    assert.equal(f.posts.length, 0);
  } finally { f.controller.destroy(); }
});
test('full-force AI adoption selects its freshly validated plan without attacking', async () => {
  const f = fixture();
  try {
    await f.controller.refresh(); await f.click('select-player');
    assert.equal(f.controller.applyAdvice('full-force'), true);
    assert.equal(f.node('[data-field-input="troops"]').value, '1234567');
    assert.equal(f.posts.length, 0); assert(f.combatReads() > 0);
    f.ctx.state.resources.rice = 0;
    assert.equal(f.controller.applyAdvice('full-force'), false);
    assert.equal(f.posts.length, 0);
  } finally { f.controller.destroy(); }
});
test('followers cannot select or adopt a new full troop plan', async () => {
  const f = fixture();
  try {
    await f.controller.refresh(); await f.click('select-player'); f.setWritable(false); f.controller.update();
    const before = f.node('[data-field-input="troops"]').value;
    await f.click('all-troops'); assert.equal(f.node('[data-field-input="troops"]').value, before);
    assert.equal(f.controller.applyAdvice('full-force'), false); assert.equal(f.posts.length, 0);
  } finally { f.controller.destroy(); }
});
(async () => {
  for (const [name, run] of cases) { await run(); console.log('PASS ' + name); }
  console.log(cases.length + ' full army field checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });

