/* Quick controls exercise the existing real troop ledger; no live requests. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const tests=[],test=(name,run)=>tests.push([name,run]),helpers={writable:true,surface:'modal'};
function game(){
 const g=new E({seed:29,isAdmin:true});g.state.buildings.keep=10;g.state.command=g.commandMax();g.state.troops=4000;
 g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
 for(const id of ['edo','nijo','osaka','nagoya']){g.state.castles[id].owner=g.state.clan;g.state.castles[id].level=4;}
 g.state.branches=['edo','nijo','osaka','nagoya'].map(id=>({id:id+'_north',parentCastleId:id,direction:'north',level:4,fallen:false,stationedTroops:320}));
 g.state.branches.push({id:'nijo_south',parentCastleId:'nijo',direction:'south',level:3,fallen:false,stationedTroops:80});return g;
}
function mount(g,parent='nijo',options=helpers){const dom=setup();stable.patch(dom.host,B.renderQuickReinforcement(g,parent,options),{key:'quick-send'});return dom;}

test('all four major cities open a local branch with the home army already selected',()=>{
 const g=game(),before=JSON.stringify(g.state);
 for(const id of ['edo','nijo','osaka','nagoya']){
  assert(B.prepareQuickReinforcement(g,id));
  assert.deepEqual(B.troopTransferSelection(g,id),{from:'army',to:'branch:'+id+'_north',troops:'1000'});
  const q=B.troopTransferQuote(g,id);assert(q.ok,q.reason);assert.equal(q.maxTroops,4000);
 }
 assert.equal(JSON.stringify(g.state),before);
 assert.equal(B.prepareQuickReinforcement(g,'nijo','nagoya_north'),false);
 assert.equal(B.prepareQuickReinforcement(g,'sunpu'),false);
 assert.equal(B.prepareQuickReinforcement(g,'nijo','missing'),false);
});

test('the short form uses the existing submit contract and only offers its city branches',()=>{
 const g=game();assert(B.prepareQuickReinforcement(g,'nijo','nijo_south'));const dom=mount(g);
 const form=dom.$('[data-branch-troop-form]');assert(form);assert.equal(form.dataset.branchTroopParent,'nijo');
 assert.equal(dom.$('[data-branch-troop-mode="quick"]').dataset.branchTroopSurface,'modal');
 const from=dom.$('[data-branch-troop-field="from"]');assert.equal(from.getAttribute('type'),'hidden');assert.equal(from.value,'army');
 const to=dom.$('[data-branch-troop-field="to"]');assert.equal(to.value,'branch:nijo_south');
 assert.deepEqual(to.options.map(option=>option.value).filter(Boolean),['branch:nijo_north','branch:nijo_south']);
 assert.equal(dom.$('[data-branch-troop-submit]').disabled,false);assert.match(dom.host.textContent,/この支拠点へ兵を送る/);
 assert.match(dom.host.textContent,/資材の消費なし/);assert.match(dom.host.textContent,/指令1回/);
 for(const label of dom.host.querySelectorAll('label[for]'))assert(dom.$('#'+label.getAttribute('for')));
 const q=B.troopTransferQuote(g,'nijo'),resources={...g.state.resources},result=g.transferTroops(q.from,q.to,q.troops);
 assert(result.ok,result.message);assert.equal(g.state.troops,3000);assert.equal(g.branch('nijo_south').stationedTroops,1080);assert.deepEqual(g.state.resources,resources);
 assert.equal(g.branch('nijo_north').stationedTroops,320);assert.equal(g.state.troopTransferSequence,1);
});

test('presets select exact values, half or the maximum accepted by both ends',()=>{
 const g=game();assert(B.prepareQuickReinforcement(g,'nijo'));
 for(const [preset,amount]of [['1000',1000],['half',2000],['max',4000]]){assert(B.setTroopTransferPreset(g,'nijo',preset));assert.equal(B.troopTransferQuote(g,'nijo').troops,amount);}
 const previous=B.troopTransferSelection(g,'nijo');assert.equal(B.setTroopTransferPreset(g,'nijo','10000'),false);assert.deepEqual(B.troopTransferSelection(g,'nijo'),previous);
 assert.equal(B.setTroopTransferPreset(g,'nijo','-1'),false);
 g.state.troops=22000;assert(B.setTroopTransferPreset(g,'nijo','10000'));assert.equal(B.troopTransferQuote(g,'nijo').troops,10000);
 g.state.branches.find(row=>row.id==='nijo_north').stationedTroops=E.ASSET_CAP-17;
 assert(B.setTroopTransferPreset(g,'nijo','half'));assert.equal(B.troopTransferQuote(g,'nijo').troops,8);
 assert(B.setTroopTransferPreset(g,'nijo','max'));assert.equal(B.troopTransferQuote(g,'nijo').troops,17);assert.equal(B.setTroopTransferPreset(g,'nijo','1000'),false);
 const dom=mount(g);assert.equal(dom.$('[data-branch-troop-field="troops"]').getAttribute('max'),'17');assert(dom.$('[data-preset="1000"]').disabled);assert(dom.$('[data-preset="10000"]').disabled);
 g.state.branches.find(row=>row.id==='nijo_north').stationedTroops=E.ASSET_CAP;assert.equal(B.setTroopTransferPreset(g,'nijo','max'),false);assert(mount(g).$('[data-branch-troop-submit]').disabled);
});

test('safe drafts persist while unavailable destinations remain visible and blocked',()=>{
 const g=game();assert(B.prepareQuickReinforcement(g,'nijo','nijo_south'));assert(B.setTroopTransferSelection(g,'nijo',{troops:'275'}));assert(B.prepareQuickReinforcement(g,'nijo'));
 assert.equal(B.troopTransferSelection(g,'nijo').troops,'275');
 let dom=mount(g),amount=dom.$('[data-branch-troop-field="troops"]');amount.focus();amount.value='275';dom.host.scrollTop=140;
 g.state.resources.rice++;stable.patch(dom.host,B.renderQuickReinforcement(g,'nijo',helpers),{key:'quick-send'});
 assert.strictEqual(dom.$('[data-branch-troop-field="troops"]'),amount);assert.strictEqual(dom.doc.activeElement,amount);assert.equal(amount.value,'275');assert.equal(dom.host.scrollTop,140);
 const replacement=E.fromSave(g.exportSave(),undefined,{isAdmin:true});assert(B.transferSelection(g,replacement));assert.deepEqual(B.troopTransferSelection(replacement,'nijo'),B.troopTransferSelection(g,'nijo'));
 g.state.branches.find(row=>row.id==='nijo_south').fallen=true;dom=mount(g);assert.equal(B.troopTransferSelection(g,'nijo').to,'branch:nijo_south');assert(dom.$('option[value="branch:nijo_south"]').disabled);assert(dom.$('[data-branch-troop-submit]').disabled);assert.match(dom.$('[data-branch-troop-reason]').textContent,/撤収/);
 assert.equal(B.prepareQuickReinforcement(g,'nijo','nijo_south'),false);
 g.state.branches=g.state.branches.filter(row=>row.id!=='nijo_south');dom=mount(g);assert.match(dom.$('[data-branch-troop-field="to"]').textContent,/選択していた支拠点を確認/);assert(dom.$('[data-branch-troop-submit]').disabled);
});

test('entry cards are limited to owned major cities with branches and obey write/command/stock rules',()=>{
 const g=game(),dom=setup();stable.patch(dom.host,B.renderReinforcementEntry(g,{writable:true,surface:'town'}),{key:'entry'});
 assert.equal(dom.host.querySelectorAll('[data-action="open-branch-reinforcement"]').length,4);
 assert.match(dom.host.textContent,/大都市を選び/);
 g.state.castles.nagoya.owner='他家';g.state.branches=g.state.branches.filter(row=>row.parentCastleId!=='osaka');
 stable.patch(dom.host,B.renderReinforcementEntry(g,{writable:true,surface:'town'}),{key:'entry'});
 assert.equal(dom.host.querySelectorAll('[data-action="open-branch-reinforcement"]').length,2);
 assert.equal(B.renderQuickReinforcement(g,'nagoya',helpers),'');assert.equal(B.prepareQuickReinforcement(g,'nagoya'),false);
 assert(B.prepareQuickReinforcement(g,'nijo'));g.state.command=0;assert(B.quickReinforcementReason(g,'nijo'));assert(mount(g).$('[data-branch-troop-submit]').disabled);
 g.state.command=g.commandMax();const readOnly=mount(g,'nijo',{writable:false,writableReason:'別の端末で操作中です。'});assert(readOnly.$('[data-branch-troop-submit]').disabled);assert.match(readOnly.$('[data-branch-troop-reason]').textContent,/別の端末/);for(const button of readOnly.host.querySelectorAll('[data-preset]'))assert(button.disabled);
 g.state.troops=0;assert.equal(B.setTroopTransferPreset(g,'nijo','max'),false);assert(B.quickReinforcementReason(g,'nijo'));
});

test('owned branch cards expose direct reinforcement shortcuts without changing general transfers',()=>{
 const g=game(),dom=setup();stable.patch(dom.host,B.render(g,'nijo',helpers),{key:'branches'});
 for(const branch of ['nijo_north','nijo_south']){const button=dom.$('[data-action="open-branch-reinforcement"][data-branch="'+branch+'"]');assert(button);assert.equal(button.dataset.id,'nijo');assert.equal(button.disabled,false);}
 g.state.branches.find(row=>row.id==='nijo_north').fallen=true;stable.patch(dom.host,B.render(g,'nijo',helpers),{key:'branches'});assert(dom.$('[data-branch="nijo_north"]').disabled);
 assert(B.setTroopTransferSelection(g,'nijo',{from:'branch:nijo_north',to:'army',troops:'25'}));assert(B.troopTransferQuote(g,'nijo').ok);assert.equal(B.setTroopTransferPreset(g,'nijo','half'),false);
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' quick branch reinforcement checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
