'use strict';
// Exercise the campaign target picker before its existing army/attack dialog.
// No account, live battle, resource spending or persistent save is used here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const TravelUI = require('../travel-ui.js');
const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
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
  const {doc, host} = setup(), battles = [], sources = [], messages = [], modals = [], frames = [], marches = [{id:'busy_army',kind:'castle',status:'marching'}], history = [], clock = {elapsedMs:100000,running:true,speed:1};
  let resultPatches=0;
  const castles = [
    {id:'home', name:'清洲城', region:'東海', province:'尾張', owner:'自領'},
    {id:'tokai', name:'岡崎城', region:'東海', province:'三河', owner:'徳川家'},
    {id:'parent', name:'浜松城', region:'東海', province:'遠江', owner:'今川家'},
    {id:'shikoku', name:'高松城', region:'四国', province:'讃岐', owner:'長宗我部家'},
    {id:'same_tokai', name:'松山城', region:'東海', province:'伊勢', owner:'同名の領主'},
    {id:'same_shikoku', name:'松山城', region:'四国', province:'伊予', owner:'同名の領主'},
    {id:'far', name:'小田原城', region:'関東', province:'相模', owner:'北条家'},
    {id:'ally', name:'岐阜城', region:'東海', province:'美濃', owner:'同盟家'},
    {id:'edo', name:'江戸城', region:'関東', province:'武蔵', owner:'江戸家'},
    {id:'kyoto_gosho', name:'京都御所', region:'近畿', province:'山城', owner:'朝廷'},
    {id:'sento_gosho', name:'仙洞御所', region:'近畿', province:'山城', owner:'院'},
    {id:'kagoshima', name:'鹿児島城', region:'九州', province:'薩摩', owner:'島津家'}
  ];
  const state = {
    home:'home', clan:'自領', turn:10, gameOver:false, command:0, troops:0, army:[], resources:{rice:0, gold:0},
    treaties:{'同盟家':20}, castles:Object.fromEntries(castles.map(row => [row.id, {owner:row.owner, level:2, wall:1, troops:1500}])),
    branches:[
      {id:'parent_north', parentCastleId:'parent', direction:'north', name:'浜松城・北支拠点', level:2, troops:800},
      {id:'parent_east', parentCastleId:'parent', direction:'east', name:'浜松城・東支拠点', level:3, troops:900}
    ]
  };
  const adjacent = new Set(castles.filter(row => row.id !== 'far').map(row => row.id));
  const restricted = new Set(['edo', 'kyoto_gosho', 'sento_gosho', 'kagoshima']);
  const courtDenied = new Map();
  const game = {
    state, isAdmin:false, isStaff:false, isSento:false,
    castle(id) { const row = castles.find(castle => castle.id === id); return row ? {...row, ...state.castles[id]} : null; },
    adjacentTargets() { return castles.filter(row => adjacent.has(row.id)).map(row => this.castle(row.id)); },
    attackTargetIds() { return castles.filter(row => state.castles[row.id].owner !== state.clan && !restricted.has(row.id)).map(row => row.id); },
    activeBranches(id) { return state.branches.filter(row => row.parentCastleId === id && row.level > 0 && !row.fallen && !row.retreating); },
    branchDefense(id) { return {force:state.branches.find(row => row.id === id)?.troops || 0}; },
    canOwnCastle:id => !restricted.has(id),
    courtAttackPermission(_source, target) { return courtDenied.has(target) ? {ok:false, message:courtDenied.get(target)} : {ok:true}; },
    attack() { assert.fail('Choosing a target must not launch an attack'); },
    departAttack() { assert.fail('Choosing a target must not launch a march'); },
    assignArmy() { assert.fail('Choosing a target must not select a formation'); },
    previewBattle() { assert.fail('The target list must not use army/resource readiness to remove destinations'); },
    ownedCastleIds() { return castles.filter(row => state.castles[row.id].owner === state.clan && !restricted.has(row.id)).map(row => row.id); },
    getMarchStatuses:() => marches
  };
  let armyFocus = null, scrolls = 0;
  const scope = {
    document:doc, console, game, data:{castles, staffBaseId:'kyoto_gosho', deputyBaseId:'kagoshima'}, staffBaseId:'kyoto_gosho',
    state:() => state, regionalAttackRegion:'all', regionalAttackQuery:'', regionalAttackSourceCastleId:'', regionalAttackSignature:'', activeModal:'', startPending:false, saveEnabled:true,
    esc, num:value => String(value ?? 0), icon:() => '', canMutate:() => true,
    $:selector => host.querySelector(selector), catalogMatches:(text, query) => String(text).toLocaleLowerCase('ja-JP').includes(String(query).trim().toLocaleLowerCase('ja-JP')),
    courtEstateHolding:() => null, campaignOwnerInfo:castle => ({label:castle.owner}),
    toast(message) { messages.push(message); },
    patchHTML(node, html) { if (node) {if(node.id==='regional-attack-results')resultPatches++;node.innerHTML = html;} },
    save() { assert.fail('Choosing a target must not persist or change the game'); },
    modal(title, subtitle, body, footer, id) {
      scope.activeModal = id;
      modals.push({title, subtitle, body, footer, id});
      host.innerHTML = '<dialog id="modal" open><header><h2>' + esc(title) + '</h2></header><section class="modal-body">' + body + '</section><footer>' + footer + '</footer></dialog>';
    },
    battleModal(id, preserve, branchId, sourceCastleId) {
      sources.push(sourceCastleId);
      battles.push({id, preserve, branchId});
      host.innerHTML = '<dialog id="modal" open><div id="battle-army-picker"><select><option>現在の部隊</option></select><button>部隊を選ぶ</button></div></dialog>';
      const picker = host.querySelector('#battle-army-picker');
      picker.scrollIntoView = () => { scrolls++; };
      armyFocus = picker.querySelector('select');
    },
    window:{
      SengokuTravelUI:{...TravelUI,snapshot:()=>({active:[],history})},
      SengokuWorldClock:{snapshot:()=>({clock})},SengokuSocial:{getUser:()=>({id:'self'})},
      SengokuBranches:{name:(_game, id) => state.branches.find(row => row.id === id)?.name || '支拠点'},
      requestAnimationFrame(callback) { frames.push(callback); return frames.length; }
    }
  };
  vm.createContext(scope);
  vm.runInContext(['campaignAttackSources', 'campaignSourceOptions', 'campaignMarchContext', 'campaignTargetMarchStatus', 'regionalAttackRows', 'regionalAttackShape', 'regionalAttackResults', 'refreshRegionalAttackProgress', 'regionalAttackModal', 'updateRegionalAttackFilter', 'selectRegionalAttackTarget'].map(sourceFunction).join('\n'), scope);
  return {
    scope, doc, host, game, state, castles, adjacent, restricted, courtDenied, battles, sources, messages, modals, marches, history, clock, resultPatches:()=>resultPatches,
    rows:() => scope.regionalAttackRows(),
    open:() => scope.regionalAttackModal(),
    results() { const html = scope.regionalAttackResults(); host.innerHTML = html; return html; },
    select(id, branchId = '') { const result = scope.selectRegionalAttackTarget(id, branchId); while (frames.length) frames.shift()(); return result; },
    filter(id, value) { const node = host.querySelector('#' + id); assert(node, 'Filter is mounted: ' + id); node.value = value; return scope.updateRegionalAttackFilter(node); },
    armyFocus:() => armyFocus, scrolls:() => scrolls
  };
}

const tests = [], test = (name, run) => tests.push([name, run]);
const row = (f, id, branchId = '') => f.rows().find(item => item.id === id && item.branchId === branchId);
const buttons = f => [...f.host.querySelectorAll('[data-action="regional-attack-target"]')];
const visibleIds = f => buttons(f).map(button => button.dataset.id);

test('all castles are grouped by their region without merging same-name destinations', () => {
  const f = fixture(); f.open();
  const tokai = f.host.querySelector('[aria-label="東海の攻撃先"]'), shikoku = f.host.querySelector('[aria-label="四国の攻撃先"]');
  assert(tokai); assert(shikoku);
  assert(tokai.querySelector('[data-id="tokai"]')); assert(shikoku.querySelector('[data-id="shikoku"]'));
  assert.equal(tokai.querySelector('[data-id="shikoku"]'), null);
  const same = buttons(f).filter(button => button.querySelector('strong').textContent === '松山城');
  assert.equal(same.length, 2); assert.deepEqual(same.map(button => button.dataset.id).sort(), ['same_shikoku', 'same_tokai']);
  assert.equal(f.rows().length, f.castles.length + 2, 'Every ordinary castle and its two support bases remain distinct');
  assert.equal(row(f, 'same_tokai').region, '東海'); assert.equal(row(f, 'same_shikoku').region, '四国');
  assert(sourceFunction('renderMap').includes('data-action="regional-attack-open"'));
});

test('region and castle, owner or province search narrow only the target results', () => {
  const f = fixture(), before = JSON.stringify(f.state); f.open();
  const region = f.host.querySelector('#regional-attack-region'), search = f.host.querySelector('#regional-attack-search');
  assert(f.filter('regional-attack-region', '四国'));
  assert.deepEqual(visibleIds(f).sort(), ['same_shikoku', 'shikoku']);
  assert(f.filter('regional-attack-search', '松山')); assert.deepEqual(visibleIds(f), ['same_shikoku']);
  assert(f.filter('regional-attack-region', 'all')); assert.deepEqual(visibleIds(f).sort(), ['same_shikoku', 'same_tokai']);
  f.filter('regional-attack-search', '長宗我部'); assert.deepEqual(visibleIds(f), ['shikoku']);
  f.filter('regional-attack-search', '三河'); assert.deepEqual(visibleIds(f), ['tokai']);
  f.filter('regional-attack-search', '存在しない拠点'); assert.equal(buttons(f).length, 0);
  assert(f.host.querySelector('#regional-attack-results').textContent.includes('条件に合う拠点はありません'));
  assert.equal(f.host.querySelector('#regional-attack-region'), region); assert.equal(f.host.querySelector('#regional-attack-search'), search);
  assert.equal(JSON.stringify(f.state), before); assert.equal(f.battles.length, 0);
});

test('surviving support bases are individually selectable while their parent castle explains the gate', () => {
  const f = fixture(); f.open();
  const parent = row(f, 'parent'), north = row(f, 'parent', 'parent_north'), east = row(f, 'parent', 'parent_east');
  assert.equal(parent.selectable, false); assert(parent.reason.includes('支拠点'));
  assert.equal(north.selectable, true); assert.equal(east.selectable, true);
  assert.equal(north.region, parent.region); assert.equal(north.troops, 800); assert.equal(east.troops, 900);
  const targets = buttons(f).filter(button => button.dataset.id === 'parent');
  assert.equal(targets.length, 3);
  assert.equal(targets.find(button => !button.dataset.branchId).disabled, true);
  for (const id of ['parent_north', 'parent_east']) assert.equal(targets.find(button => button.dataset.branchId === id).disabled, false);
  f.state.branches[0].fallen = true; assert.equal(row(f, 'parent', 'parent_north'), undefined); assert.equal(row(f, 'parent').selectable, false);
  f.state.branches[1].retreating = true; assert.equal(row(f, 'parent').selectable, true);
});

test('blocked destinations remain visible with the current ownership, access or treaty reason', () => {
  const f = fixture();
  f.courtDenied.set('tokai', '現在の朝廷権限では出陣できません。'); f.open();
  for (const [id, reason] of [['home', '自領'], ['ally', '同盟'], ['edo', '共通フィールド'], ['kyoto_gosho', '共通フィールド'], ['sento_gosho', '共通フィールド'], ['kagoshima', '共通フィールド'], ['tokai', '朝廷権限']]) {
    const target = row(f, id); assert.equal(target.selectable, false, id); assert(target.reason.includes(reason), id);
    const button = buttons(f).find(item => item.dataset.id === id && !item.dataset.branchId);
    assert(button); assert.equal(button.disabled, true, id); assert(button.textContent.includes(target.reason), id);
  }
  f.state.gameOver = true;
  assert(f.rows().every(target => !target.selectable && target.reason.includes('本拠を失')));
});

test('distant castles and support bases remain selectable without an adjacent territory', () => {
  const f = fixture(), before = JSON.stringify(f.state);
  f.adjacent.clear(); f.open();
  for (const [id, branchId] of [['far', ''], ['shikoku', ''], ['parent', 'parent_north'], ['parent', 'parent_east']]) {
    assert.equal(row(f, id, branchId).selectable, true, id + ':' + branchId);
    const button = buttons(f).find(item => item.dataset.id === id && item.dataset.branchId === branchId);
    assert(button); assert.equal(button.disabled, false);
  }
  f.select('far'); assert.deepEqual(f.battles, [{id:'far', preserve:false, branchId:''}]);
  assert.equal(JSON.stringify(f.state), before, 'Selecting a distant target does not spend resources or launch a battle');
});

test('resources and deployed armies do not hide destinations before the existing army dialog', () => {
  const f = fixture(), before = JSON.stringify(f.state);
  assert.equal(f.state.troops, 0); assert.equal(f.state.resources.rice, 0); assert.equal(f.state.command, 0);
  assert.equal(f.game.getMarchStatuses().length, 1);
  f.open(); assert.equal(row(f, 'tokai').selectable, true);
  f.select('tokai'); assert.deepEqual(f.battles, [{id:'tokai', preserve:false, branchId:''}]);
  assert.equal(JSON.stringify(f.state), before, 'The existing battle dialog decides readiness without a list-side mutation');
  assert.equal(f.scrolls(), 1); assert(f.host.querySelector('#battle-army-picker').contains(f.doc.activeElement), 'Opening a destination brings its army controls into focus');
});

test('same-name castles and support bases open the exact selected target', () => {
  for (const [id, branchId] of [['same_tokai', ''], ['same_shikoku', ''], ['parent', 'parent_north'], ['parent', 'parent_east']]) {
    const f = fixture(), before = JSON.stringify(f.state); f.open(); f.select(id, branchId);
    assert.deepEqual(f.battles, [{id, preserve:false, branchId}]); assert.equal(f.messages.length, 0);
    assert.equal(JSON.stringify(f.state), before); assert.equal(f.scrolls(), 1);
  }
});

test('selection rechecks ownership, castle eligibility, alliances, court access and branch survival', () => {
  const cases = [
    ['ownership', f => { f.state.castles.tokai.owner = f.state.clan; }, 'tokai', ''],
    ['castle eligibility', f => f.restricted.add('tokai'), 'tokai', ''],
    ['alliance', f => { f.state.treaties['徳川家'] = 50; }, 'tokai', ''],
    ['court access', f => f.courtDenied.set('tokai', '新しい権限では出陣できません。'), 'tokai', ''],
    ['fallen support base', f => { f.state.branches[0].fallen = true; }, 'parent', 'parent_north'],
    ['new support base', f => f.state.branches.push({id:'tokai_north', parentCastleId:'tokai', direction:'north', level:1, troops:300}), 'tokai', ''],
    ['lost home', f => { f.state.gameOver = true; }, 'tokai', ''],
    ['removed destination', f => { f.castles.splice(f.castles.findIndex(castle => castle.id === 'tokai'), 1); }, 'tokai', '']
  ];
  for (const [label, change, id, branchId] of cases) {
    const f = fixture(); f.open(); assert.equal(row(f, id, branchId).selectable, true, label);
    change(f); const before = JSON.stringify(f.state); f.select(id, branchId);
    assert.equal(f.battles.length, 0, label); assert.equal(f.messages.length, 1, label);
    assert.equal(JSON.stringify(f.state), before, label);
    const button = buttons(f).find(target => target.dataset.id === id && target.dataset.branchId === branchId);
    assert(!button || button.disabled, label + ' is refreshed in the visible list');
  }
});

test('picker validation and escaped display text keep input changes local to the dialog', () => {
  const f = fixture(); f.scope.regionalAttackRegion = 'unknown'; f.scope.regionalAttackQuery = '"><img src=x onerror=alert(1)>';
  f.open(); assert.equal(f.scope.regionalAttackRegion, 'all'); assert.equal(f.host.querySelector('img'), null);
  f.filter('regional-attack-search', 'x'.repeat(160)); assert.equal(f.scope.regionalAttackQuery.length, 120);
  f.filter('regional-attack-search', ''); f.filter('regional-attack-region', 'unknown'); assert.equal(f.scope.regionalAttackRegion, 'all');
  f.state.castles.tokai.owner = '<script>owner</script>'; f.castles.find(castle => castle.id === 'tokai').name = '<img src=x>城';
  const html = f.results(); assert(html.includes('&lt;script&gt;')); assert(html.includes('&lt;img src=x&gt;城')); assert.equal(f.host.querySelector('script'), null); assert.equal(f.host.querySelector('img'), null);
  const before = copy({region:f.scope.regionalAttackRegion, query:f.scope.regionalAttackQuery});
  assert.equal(f.scope.updateRegionalAttackFilter({id:'unrelated', value:'四国'}), false);
  f.scope.activeModal = 'battle'; assert.equal(f.scope.updateRegionalAttackFilter({id:'regional-attack-region', value:'四国'}), false);
  assert.deepEqual({region:f.scope.regionalAttackRegion, query:f.scope.regionalAttackQuery}, before);
});

test('only this destination is disabled while its own army is marching or awaiting a result', () => {
  const f=fixture(),march={id:'same_destination',kind:'castle',status:'marching',targetCastleId:'tokai',actorPlayerId:'self',departedAtMs:90000,arrivesAtMs:110000,timeBasis:'world',remainingMs:10000,travel:{sourceCastleId:'home',targetCastleId:'tokai',sourceName:'清洲城',targetName:'岡崎城',distanceKm:10,durationMs:20000}};
  f.marches.push(march);f.open();
  const active=buttons(f).find(button=>button.dataset.id==='tokai');
  assert.equal(active.disabled,true);assert.match(active.textContent,/進軍中/);assert.match(active.textContent,/到着まで/);
  assert.equal(row(f,'shikoku').selectable,true);assert.equal(row(f,'same_tokai').selectable,true);
  f.select('tokai');assert.equal(f.battles.length,0);assert.match(f.messages[0],/進軍中/);
  const patches=f.resultPatches(),search=f.host.querySelector('#regional-attack-search');search.focus();
  f.clock.elapsedMs+=1000;f.scope.refreshRegionalAttackProgress();assert.equal(f.resultPatches(),patches,'remaining seconds do not rebuild the target list');
  f.clock.elapsedMs=110001;f.scope.refreshRegionalAttackProgress();assert.equal(row(f,'tokai').march.label,'到着確認中');assert.match(buttons(f).find(button=>button.dataset.id==='tokai').textContent,/到着確認中/);assert.equal(f.doc.activeElement,search);
  f.history.push({...march,status:'resolved',battle:{won:false}});f.scope.refreshRegionalAttackProgress();assert.equal(row(f,'tokai').selectable,true);assert.equal(buttons(f).find(button=>button.dataset.id==='tokai').disabled,false);
});

test('sibling support bases, other owners and field journeys do not block an independent campaign target', () => {
  const f=fixture();f.marches.push({id:'north_march',kind:'branch',targetCastleId:'parent',targetBranchId:'parent_north'},{id:'another_player',kind:'castle',targetCastleId:'tokai',actorPlayerId:'someone_else'},{id:'field_march',kind:'field',targetCastleId:'shikoku',targetPlayerId:'rival'});f.open();
  assert.equal(row(f,'parent','parent_north').selectable,false);assert.match(row(f,'parent','parent_north').march.label,/進軍中/);
  assert.equal(row(f,'parent','parent_east').selectable,true);assert.equal(row(f,'tokai').selectable,true);assert.equal(row(f,'shikoku').selectable,true);
  f.marches[1].status='cancelled';assert.equal(row(f,'parent','parent_north').selectable,true);
});

test('a march that starts after opening the list blocks stale selection without changing resources', () => {
  const f=fixture();f.open();assert.equal(row(f,'tokai').selectable,true);
  f.marches.push({id:'just_started',kind:'castle',targetCastleId:'tokai'});const before=JSON.stringify(f.state);f.select('tokai');
  assert.equal(f.battles.length,0);assert.equal(JSON.stringify(f.state),before);assert.equal(buttons(f).find(button=>button.dataset.id==='tokai').disabled,true);
});

test('an occupied departure is selectable and retained into the battle dialog without moving the home or army', () => {
  const f=fixture();f.state.castles.shikoku.owner=f.state.clan;f.open();const before=JSON.stringify(f.state),select=f.host.querySelector('#regional-attack-source');
  assert(select);assert.match(select.textContent,/自動（最寄りの領地）/);assert.match(select.textContent,/高松城 · 占領領地/);assert(!select.querySelector('[value="tokai"]'));
  assert(f.filter('regional-attack-source','shikoku'));f.select('tokai');assert.deepEqual(f.sources,['shikoku']);assert.equal(JSON.stringify(f.state),before);
  assert.equal(f.state.home,'home');
});

test('loss of the selected departure rejects the stale target and asks for a fresh origin', () => {
  const f=fixture();f.state.castles.shikoku.owner=f.state.clan;f.open();f.filter('regional-attack-source','shikoku');
  f.state.castles.shikoku.owner='新しい領主';const before=JSON.stringify(f.state);f.select('tokai');assert.equal(f.battles.length,0);assert.match(f.messages[0],/出発拠点/);assert.equal(JSON.stringify(f.state),before);
  f.scope.refreshRegionalAttackProgress();assert.match(f.host.querySelector('#regional-attack-source').textContent,/選び直してください/);
  assert(f.filter('regional-attack-source',''));assert.equal(row(f,'tokai').selectable,true);
});

for (const [name, run] of tests) { run(); console.log('PASS ' + name); }
console.log(`Campaign regional attack picker: ${tests.length} scenarios passed. No external requests.`);
