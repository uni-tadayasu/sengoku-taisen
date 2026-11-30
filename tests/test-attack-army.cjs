'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E}=require('../engine.js');
const Planner=require('../army-planner.js'),Picker=require('../attack-army.js');
const {setup}=require('./helpers/dom-model.cjs');
const roster=Array.from({length:14},(_,index)=>({id:'officer_'+index,name:'武将'+(index+1),clan:'織田家',region:'東海',lead:90-index,valor:90-index,intellect:70+index,politics:60+index,rank:'D',rarity:'D',skill:index===0?'commander':index===1?'ranged':'merchant',description:'部隊選択検証'}));
function fixture(){const g=new E({officers:roster,clan:'織田家',seed:17});g._cpuTurn=()=>[];g.state.officers=roster.map(o=>o.id);g.state.officerVariants=roster.map(o=>o.id+':D');g.state.army=roster.slice(0,3).map(o=>o.id);g.state.governors={};g.state.officerHealth.values=Object.fromEntries(roster.map(o=>[o.id,100]));g.state.resources.rice=1000000;g.state.troops=10000;g.state.command=3;return g;}
const clone=value=>JSON.parse(JSON.stringify(value));
const protectedState=g=>JSON.stringify({resources:g.state.resources,command:g.state.command,troops:g.state.troops,marches:E.activeMarches(g.state),seed:g.state.seed});
function html(g,options){const d=setup();d.host.innerHTML=Picker.markup(g,options);return d;}
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}

test('rendering never plans, saves or changes state and reuses rank display work across ticks',()=>{
 const g=fixture(),before=JSON.stringify(g.state),build=Planner.build,views=g.officerViews.bind(g);let viewReads=0;
 Planner.build=()=>{throw Error('A render must not plan combinations');};g.officerViews=ids=>{viewReads++;return views(ids);};g.armyHealth=()=>{throw Error('A render must not project health');};
 try{for(let i=0;i<5;i++){const d=html(g);assert.equal(d.host.querySelectorAll('[data-attack-army-march]').length,3);assert.equal(d.host.querySelectorAll('[data-attack-army-slot]').length,3);assert.match(d.host.textContent,/進軍中 0 \/ 3/);}assert.equal(viewReads,1);assert.equal(JSON.stringify(g.state),before);
  g.state.officerVariants.push('officer_0:S');html(g);assert.equal(viewReads,2);g.state.officers.pop();html(g);assert.equal(viewReads,3);
 }finally{Planner.build=build;}
});

test('auto selection skips every marching army and assigned duty without spending or departing',()=>{
 const g=fixture(),targets=g.adjacentTargets().slice(0,3).map(c=>c.id);assert.equal(targets.length,3);g.state.governors.farm='officer_12';g.state.branches=[{id:'nijo_north',parentCastleId:'nijo',level:1,commanders:['officer_13']}];
 const first=g.departAttack(targets[0],'balanced',500);assert(first.accepted,first.message);const snapshot=clone(first.march),before=protectedState(g);
 const result=Picker.apply(g,{kind:'auto',tactic:'balanced'});assert(result.ok,result.message);assert(result.changed);assert(g.state.army.length>0);assert(g.state.army.every(id=>!snapshot.profile.army.includes(id)&&id!=='officer_12'&&id!=='officer_13'));assert.equal(protectedState(g),before);
 const second=g.departAttack(targets[1],'balanced',501);assert(second.accepted,second.message);const selected=Picker.apply(g,{kind:'auto'});assert(selected.ok,selected.message);assert(g.state.army.every(id=>!E.marchingOfficerIds(g.state).includes(id)));
 const third=g.departAttack(targets[2],'balanced',502);assert(third.accepted,third.message);assert.equal(E.activeMarches(g.state).length,3);assert.equal(new Set(E.activeMarches(g.state).flatMap(m=>m.profile.army)).size,9);
 const full=JSON.stringify(g.state);assert.equal(Picker.apply(g,{kind:'auto'}).ok,false);assert.equal(Picker.apply(g,{kind:'officer',slot:0,id:'officer_9'}).ok,false);assert.equal(JSON.stringify(g.state),full);
 const d=html(g);assert(d.$('[data-action="attack-army-auto"]').hasAttribute('disabled'));assert(d.$('[data-attack-army-slot="0"]').hasAttribute('disabled'));assert.match(d.host.textContent,/3部隊が進軍中/);
});

test('all five existing preset slots remain available and named; choice only changes the formation',()=>{
 const g=fixture();for(let slot=0;slot<5;slot++)assert(g.saveArmyPreset(slot,'編成 '+(slot+1),[roster[slot+3].id]).ok);
 const d=html(g,{actionAttribute:'data-field-action',actionPrefix:'army-'});assert.equal(d.host.querySelectorAll('[data-field-action="army-preset"]').length,5);assert.match(d.host.textContent,/編成 5/);
 const before=protectedState(g),presets=clone(g.state.progress.presets),result=Picker.apply(g,{kind:'preset',slot:4});assert(result.ok);assert(result.changed);assert.deepEqual(g.state.army,['officer_7']);assert.equal(protectedState(g),before);assert.deepEqual(g.state.progress.presets,presets);
 const same=JSON.stringify(g.state),again=Picker.apply(g,{kind:'preset',slot:4});assert(again.ok);assert.equal(again.changed,false);assert.equal(JSON.stringify(g.state),same);
});

test('a fresh selection rejects presets reassigned to marching, governor or branch duty',()=>{
 for(const duty of ['march','governor','branch','removed']){const g=fixture();assert(g.saveArmyPreset(4,'突撃隊',['officer_4']).ok);html(g);
  if(duty==='march'){assert(g.assignArmy(['officer_4']).ok);assert(g.departAttack(g.adjacentTargets()[0].id,'balanced',500).accepted);}if(duty==='governor')g.state.governors.farm='officer_4';if(duty==='branch')g.state.branches=[{id:'nijo_north',parentCastleId:'nijo',level:1,commanders:['officer_4']}];if(duty==='removed')g.state.officers=g.state.officers.filter(id=>id!=='officer_4');
  const before=JSON.stringify(g.state),result=Picker.apply(g,{kind:'preset',slot:4});assert.equal(result.ok,false,duty);assert.equal(JSON.stringify(g.state),before,duty);const d=html(g);assert(d.$('[data-army-preset="4"]').hasAttribute('disabled'),duty);
 }
});

test('manual selection replaces a marching formation one officer at a time without reusing its snapshot',()=>{
 const g=fixture(),first=g.departAttack(g.adjacentTargets()[0].id,'balanced',500);assert(first.accepted);const before=protectedState(g),snapshot=clone(first.march.profile.army);
 for(let slot=0;slot<3;slot++){const result=Picker.apply(g,{kind:'officer',slot,id:'officer_'+(slot+3)});assert(result.ok,result.message);assert(result.changed);assert.equal(protectedState(g),before);if(slot<2)assert.match(Picker.getModel(g).currentReason,/進軍中/);}
 assert.deepEqual(g.state.army,['officer_3','officer_4','officer_5']);assert.equal(Picker.getModel(g).currentReason,'');assert.deepEqual(g.state.march.profile.army,snapshot);
 const second=g.departAttack(g.adjacentTargets()[1].id,'balanced',500);assert(second.accepted,second.message);assert.deepEqual(second.march.profile.army,['officer_3','officer_4','officer_5']);
});

test('manual selections swap existing ready officers, permit removal and reject invalid or busy choices',()=>{
 const g=fixture();assert(Picker.apply(g,{kind:'officer',slot:0,id:'officer_1'}).ok);assert.deepEqual(g.state.army,['officer_1','officer_0','officer_2']);assert(Picker.apply(g,{kind:'officer',slot:1,id:''}).ok);assert.deepEqual(g.state.army,['officer_1','officer_2']);
 const before=JSON.stringify(g.state);for(const choice of [{slot:-1,id:'officer_3'},{slot:3,id:'officer_3'},{slot:0,id:'missing'}])assert.equal(Picker.apply(g,{kind:'officer',...choice}).ok,false);assert.equal(JSON.stringify(g.state),before);
 g.state.governors.farm='officer_4';const state=JSON.stringify(g.state);assert.equal(Picker.apply(g,{kind:'officer',slot:0,id:'officer_4'}).ok,false);assert.equal(JSON.stringify(g.state),state);
 const d=html(g);assert(d.$('[data-attack-army-slot="0"] option[value="officer_4"]').hasAttribute('disabled'));
});

test('read-only and empty-roster views stay usable without making selection or auto requests',()=>{
 const g=fixture();g.state.officers=[];g.state.army=[];g.state.officerVariants=[];const before=JSON.stringify(g.state),d=html(g);assert(d.$('[data-action="attack-army-auto"]').hasAttribute('disabled'));assert.equal(Picker.apply(g,{kind:'auto'}).ok,false);assert.equal(JSON.stringify(g.state),before);
 const normal=fixture(),readOnly=html(normal,{disabled:true});assert(readOnly.$('[data-action="attack-army-auto"]').hasAttribute('disabled'));assert(readOnly.$('[data-attack-army-slot="1"]').hasAttribute('disabled'));assert.equal(Picker.markup(null),'');assert.equal(Picker.apply(null,{kind:'auto'}).ok,false);
});

test('saved names and dynamic action attributes cannot inject markup',()=>{
 const g=fixture();g.saveArmyPreset(0,'<img src=x onerror=x>',['officer_3']);const d=html(g,{actionAttribute:'onclick="bad()"'});assert.equal(d.host.querySelector('img'),null);assert(d.$('[data-action="attack-army-auto"]'));assert.match(d.host.textContent,/<img src=x onerror=x>/);
});

console.log(`Attack army picker: ${passed} scenarios passed.`);
