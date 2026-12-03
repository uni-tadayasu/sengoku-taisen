/* Exercise home reinforcement against the real troop ledger, without live requests. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const tests=[],test=(name,run)=>tests.push([name,run]),helpers={writable:true,surface:'modal'};
function game(options={}){
 const g=new E({seed:29,...options});g.state.buildings.keep=10;g.state.command=g.commandMax();g.state.troops=4000;
 g.state.castles[g.state.home].troops=900;
 g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};return g;
}
function mount(g,options=helpers){const dom=setup();stable.patch(dom.host,B.renderHomeReinforcement(g,options),{key:'home-send'});return dom;}
function entry(g,options={writable:true,surface:'town'}){const dom=setup();stable.patch(dom.host,B.renderHomeReinforcementEntry(g,options),{key:'home-entry'});return dom;}

test('ordinary and special homes receive a fixed-route order with conserved troops and one command',()=>{
 for(const [home,options]of [['kiyosu',{}],['sunpu',{startCastle:'sunpu'}],['edo',{isAdmin:true}],['kagoshima',{isDeputy:true}],['sento_gosho',{isSento:true}],['muromachi_dono',{isSecondaryOperator:true}]]){
  const g=game(options),before=JSON.stringify(g.state);assert.equal(g.state.home,home);assert(B.prepareHomeReinforcement(g));
  assert.equal(B.homeReinforcementReason(g),'');assert.deepEqual(B.troopTransferSelection(g,home),{from:'army',to:'castle:'+home,troops:'1000'});
  const dom=mount(g),form=dom.$('[data-branch-troop-form]');assert.equal(form.dataset.branchTroopParent,home);
  assert(dom.$('[data-branch-troop-mode="home"]'));assert.equal(dom.$('[data-branch-troop-field="from"]').value,'army');assert.equal(dom.$('[data-branch-troop-field="to"]').value,'castle:'+home);
  assert.equal(dom.$('[data-branch-troop-field="from"]').getAttribute('type'),'hidden');assert.equal(dom.$('[data-branch-troop-field="to"]').getAttribute('type'),'hidden');assert.equal(dom.host.querySelectorAll('select').length,0);
  assert.equal(dom.$('[data-branch-troop-submit]').disabled,false);assert.match(dom.host.textContent,/本隊から兵を送り、本拠の守備兵を増やします/);assert.match(dom.host.textContent,/指令1回/);assert.match(dom.host.textContent,/資材の消費なし/);
  for(const label of dom.host.querySelectorAll('label[for]'))assert(dom.$('#'+label.getAttribute('for')));
  const shortcut=entry(g);assert.equal(shortcut.$('[data-action="open-home-reinforcement"]').dataset.id,home);assert.equal(shortcut.$('[data-castle-stationed]').textContent,'900人');
  assert.equal(JSON.stringify(g.state),before);
  const q=B.troopTransferQuote(g,home),resources={...g.state.resources},command=g.state.command,total=g.state.troops+g.state.castles[home].troops,result=g.transferTroops(q.from,q.to,q.troops);
  assert(result.ok,result.message);assert.equal(g.state.troops,3000);assert.equal(g.state.castles[home].troops,1900);assert.equal(g.state.troops+g.state.castles[home].troops,total);assert.equal(g.state.command,command-1);assert.deepEqual(g.state.resources,resources);
  stable.patch(dom.host,B.renderHomeReinforcement(g,helpers),{key:'home-send'});assert.equal(dom.$('[data-home-army]').textContent,'3,000人');assert.equal(dom.$('[data-castle-stationed]').textContent,'1,900人');
 }
});

test('home presets obey both the available army and the remaining castle capacity',()=>{
 const g=game(),home=g.state.home;assert(B.prepareHomeReinforcement(g));
 for(const [preset,amount]of [['1000',1000],['half',2000],['max',4000]]){assert(B.setTroopTransferPreset(g,home,preset));assert.equal(B.troopTransferQuote(g,home).troops,amount);}
 let previous=B.troopTransferSelection(g,home);assert.equal(B.setTroopTransferPreset(g,home,'10000'),false);assert.deepEqual(B.troopTransferSelection(g,home),previous);
 g.state.troops=22000;assert(B.setTroopTransferPreset(g,home,'10000'));assert.equal(B.troopTransferQuote(g,home).troops,10000);
 g.state.castles[home].troops=E.ASSET_CAP-17;
 assert(B.setTroopTransferPreset(g,home,'half'));assert.equal(B.troopTransferQuote(g,home).troops,8);
 assert(B.setTroopTransferPreset(g,home,'max'));const q=B.troopTransferQuote(g,home);assert(q.ok,q.reason);assert.equal(q.troops,17);assert.equal(q.destinationAfter,E.ASSET_CAP);
 const dom=mount(g);assert.equal(dom.$('[data-branch-troop-field="troops"]').getAttribute('max'),'17');assert(dom.$('[data-preset="1000"]').disabled);assert(dom.$('[data-preset="10000"]').disabled);
 assert(g.transferTroops(q.from,q.to,q.troops).ok);previous=B.troopTransferSelection(g,home);assert.equal(B.setTroopTransferPreset(g,home,'max'),false);assert.deepEqual(B.troopTransferSelection(g,home),previous);assert(B.homeReinforcementReason(g));assert(mount(g).$('[data-branch-troop-submit]').disabled);assert.equal(B.prepareHomeReinforcement(g),false);
});

test('shared Kyoto troops, unavailable orders and lost ownership stay blocked',()=>{
 const staff=game({isStaff:true}),staffBefore=JSON.stringify(staff.state);assert.equal(staff.state.home,'kyoto_gosho');assert.equal(B.prepareHomeReinforcement(staff),false);assert.match(B.homeReinforcementReason(staff),/共同拠点/);assert(entry(staff).$('[data-action="open-home-reinforcement"]').disabled);assert.equal(JSON.stringify(staff.state),staffBefore);
 const g=game();assert(B.prepareHomeReinforcement(g));g.state.command=0;assert(B.homeReinforcementReason(g));assert(mount(g).$('[data-branch-troop-submit]').disabled);
 g.state.command=g.commandMax();const readOnly=mount(g,{writable:false,writableReason:'別の端末で操作中です。'});assert(readOnly.$('[data-branch-troop-submit]').disabled);assert.match(readOnly.$('[data-branch-troop-reason]').textContent,/別の端末/);for(const button of readOnly.host.querySelectorAll('[data-preset]'))assert(button.disabled);
 g.state.troops=0;assert.equal(B.prepareHomeReinforcement(g),false);assert.equal(B.setTroopTransferPreset(g,g.state.home,'max'),false);assert(entry(g).$('[data-action="open-home-reinforcement"]').disabled);
 g.state.castles[g.state.home].owner='他家';assert.equal(B.prepareHomeReinforcement(g),false);assert.equal(B.renderHomeReinforcement(g),'');assert.equal(B.renderHomeReinforcementEntry(g),'');assert(B.homeReinforcementReason(g));
});

test('a different saved route cannot submit through the home screen or use its presets',()=>{
 const g=game(),home=g.state.home;g.state.castles.sunpu.owner=g.state.clan;g.state.castles.sunpu.troops=300;assert(B.prepareHomeReinforcement(g));
 assert(B.setTroopTransferSelection(g,home,{from:'army',to:'castle:sunpu',troops:'250'}));assert(mount(g).$('[data-branch-troop-submit]').disabled);assert.equal(B.setTroopTransferPreset(g,home,'max'),false);
 assert(B.prepareHomeReinforcement(g));assert.deepEqual(B.troopTransferSelection(g,home),{from:'army',to:'castle:'+home,troops:'1000'});
 assert(B.setTroopTransferSelection(g,home,{from:'castle:'+home,to:'army',troops:'25'}));assert(mount(g).$('[data-branch-troop-submit]').disabled);assert.equal(B.setTroopTransferPreset(g,home,'half'),false);
 assert(B.prepareHomeReinforcement(g));g.state.home='sunpu';assert.equal(B.setTroopTransferPreset(g,home,'max'),false);assert(B.prepareHomeReinforcement(g));assert.equal(B.troopTransferSelection(g,'sunpu').to,'castle:sunpu');assert.equal(entry(g).$('[data-action="open-home-reinforcement"]').dataset.id,'sunpu');
});

test('retained town visits leave the actual home as the fixed destination',()=>{
 const g=game({isSento:true,isDeputy:true});g.state.castles.kagoshima.owner=g.state.clan;assert(g.setDomesticBase('kagoshima').ok);assert.equal(g.domesticBaseId(),'kagoshima');assert.equal(g.state.home,'sento_gosho');
 assert(B.prepareHomeReinforcement(g));assert.equal(B.troopTransferSelection(g,'sento_gosho').to,'castle:sento_gosho');assert.equal(entry(g).$('[data-action="open-home-reinforcement"]').dataset.id,'sento_gosho');assert.match(mount(g).host.textContent,/本拠・仙洞御所へ兵を送る/);
});

test('a valid amount survives repaint and canonical save replacement without resetting focus',()=>{
 const g=game(),home=g.state.home;assert(B.prepareHomeReinforcement(g));assert(B.setTroopTransferSelection(g,home,{troops:'275'}));assert(B.prepareHomeReinforcement(g));assert.equal(B.troopTransferSelection(g,home).troops,'275');
 const dom=mount(g),input=dom.$('[data-branch-troop-field="troops"]');input.focus();input.value='275';dom.host.scrollTop=140;
 g.state.resources.rice++;stable.patch(dom.host,B.renderHomeReinforcement(g,helpers),{key:'home-send'});assert.strictEqual(dom.$('[data-branch-troop-field="troops"]'),input);assert.strictEqual(dom.doc.activeElement,input);assert.equal(input.value,'275');assert.equal(dom.host.scrollTop,140);
 const canonical=E.fromSave(g.exportSave());assert(B.transferSelection(g,canonical));assert.deepEqual(B.troopTransferSelection(canonical,home),B.troopTransferSelection(g,home));
 for(const amount of ['', '0', '-1', '1.5', '2e3', '9007199254740992']){assert(B.setTroopTransferSelection(canonical,home,{troops:amount}));assert(mount(canonical).$('[data-branch-troop-submit]').disabled);}
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' home reinforcement checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
