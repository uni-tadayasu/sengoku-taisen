'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),scope={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),scope);
const officers=JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS)),copy=structuredClone;
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function game(options={}){
 const g=new E({officers,seed:123,isAdmin:true,...options});g.state.command=g.commandMax();g.state.troops=1000000;g.state.resources={gold:1000000,rice:10000000,wood:1000000,stone:1000000};g._cpuTurn=()=>[];return g;
}
const selected=(g,count,offset=0)=>g.edoSalvoTargets().filter(row=>row.ok&&row.kind==='castle').slice(offset,offset+count).map(({kind,targetId})=>({kind,targetId}));
function rejected(g,targets,options,code){const before=copy(g.state),r=g.departEdoSalvo(targets,options);assert.equal(r.ok,false);if(code)assert.equal(r.code,code);assert.deepEqual(g.state,before);return r;}
function advance(g,seconds){const results=[];for(let left=seconds;left>1e-9;){const step=Math.min(5,left);results.push(...g.tick(step).marchResults||[]);left-=step;}return results;}

test('only the current Edo lord can create a salvo or see its target roster',()=>{
 const edo=game(),targets=selected(edo,4);
 for(const options of [{isAdmin:false},{isAdmin:false,isDeputy:true},{isAdmin:false,isSento:true},{isAdmin:false,isSecondaryOperator:true},{isAdmin:false,isStaff:true}]){
  const g=game(options);assert.deepEqual(g.edoSalvoTargets(),[]);rejected(g,targets,{troops:1200},'EDO_RESIDENCE_REQUIRED');
 }
 edo.state.castles.edo.owner='在地衆';rejected(edo,targets,{troops:1200},'EDO_RESIDENCE_REQUIRED');
});

test('a read-only roster and quote preserve protected targets and allocate the remainder exactly once',()=>{
 const g=game(),before=copy(g.state),rows=g.edoSalvoTargets();assert(rows.some(row=>row.ok));
 for(const targetId of ['edo','kyoto_gosho','sento_gosho','muromachi_dono']){const row=rows.find(row=>row.targetId===targetId);if(row)assert.equal(row.ok,false,targetId);}
 const targets=selected(g,5),q=g.edoSalvoQuote(targets,{troops:10003,tactic:'balanced'});
 assert(q.ok,q.message);assert.equal(q.maxTargets,35);assert.equal(q.minTroops,1500);assert.equal(q.maxTroops,1000000);
 assert.deepEqual(q.allocations.map(row=>row.troops),[2001,2001,2001,2000,2000]);assert.equal(q.allocations.reduce((n,row)=>n+row.troops,0),10003);
 assert.equal(q.commandCost,5);assert.equal(q.foodCost,q.allocations.reduce((n,row)=>n+row.foodCost,0));assert.deepEqual(q.cost,{rice:q.foodCost});
 assert(q.allocations.every(row=>row.travel.sourceCastleId==='edo'&&row.commandCost===1&&row.army.length===1&&row.commanderName));
 assert.equal(new Set(q.allocations.flatMap(row=>row.army)).size,5);assert.deepEqual(q.allocations.slice(0,3).map(row=>row.army[0]),g.state.army);
 assert.deepEqual(g.state,before);q.allocations[0].army.length=0;assert.deepEqual(g.state,before);
});

test('one confirmed wave reserves finite soldiers, individual costs and commanders across more than three marches',()=>{
 const g=game(),targets=selected(g,5),q=g.edoSalvoQuote(targets,{troops:10003}),before=copy(g.state),r=g.departEdoSalvo(targets,{troops:10003,confirmationKey:q.confirmationKey});
 assert(r.accepted,r.message);assert.equal(r.marches.length,5);assert.equal(g.getMarchStatuses().length,5);assert.equal(g.state.troops,before.troops-10003);assert.equal(g.reservedTroops(),10003);
 assert.equal(g.state.command,before.command-5);assert.equal(g.state.resources.rice,before.resources.rice-q.foodCost);
 assert(r.marches.every(row=>row.edoSalvoId===r.edoSalvoId&&row.sourceCastleId==='edo'));assert.equal(new Set(r.marches.map(row=>row.departedElapsedMs)).size,1);
 assert.equal(new Set(r.marches.flatMap(row=>row.profile.army)).size,5);assert.deepEqual(g.state.army,before.army);
 for(const key of ['gold','wood','stone'])assert.equal(g.state.resources[key],before.resources[key]);assert.equal(g.state.stats.battles,0);
 const loaded=E.fromSave(g.exportSave(),officers,{isAdmin:true});assert.deepEqual(loaded.getMarchStatuses(),g.getMarchStatuses());assert.equal(loaded.reservedTroops(),10003);
 rejected(g,targets,{troops:10003,confirmationKey:q.confirmationKey},'EDO_SALVO_CHANGED');
});

test('new command-sized waves coexist with three ordinary marches and earlier marked waves',()=>{
 const g=game(),all=selected(g,73);
 for(let index=0;index<3;index++){assert(g.assignArmy([g.state.officers[index]]).ok);assert(g.departAttack(all[index].targetId,'balanced',500,'edo').accepted);}
 g.state.command=35;const first=all.slice(3,38),q=g.edoSalvoQuote(first,{troops:35000});assert(q.ok,q.message);assert.equal(q.maxTargets,35);
 assert(g.departEdoSalvo(first,{troops:35000,confirmationKey:q.confirmationKey}).accepted);assert.equal(g.getMarchStatuses().length,38);
 g.state.command=35;const second=all.slice(38,73),q2=g.edoSalvoQuote(second,{troops:35000});assert(q2.ok,q2.message);assert.equal(q2.maxTargets,35);
 assert(g.departEdoSalvo(second,{troops:35000,confirmationKey:q2.confirmationKey}).accepted);assert.equal(g.getMarchStatuses().length,73);assert.equal(g.reservedTroops(),71500);
 const ids=g.getMarchStatuses().flatMap(row=>row.profile.army);assert.equal(new Set(ids).size,ids.length);
 const loaded=E.fromSave(g.exportSave(),officers,{isAdmin:true});assert.equal(loaded.getMarchStatuses().length,73);assert.equal(loaded.reservedTroops(),71500);
 const before=copy(g.state),ordinary=g.departAttack(all[0].targetId,'balanced',300,'edo');assert.equal(ordinary.ok,false);assert.deepEqual(g.state,before);
});

test('idle selection never borrows governors, branch commanders or already marching officers',()=>{
 const g=game(),targets=selected(g,7),governor=g.state.officers[4],branchCommander=g.state.officers[5],marching=g.state.officers[6];
 assert(g.assignGovernor('farm',governor).ok);g.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false,stationedTroops:600,commanders:[branchCommander]}];
 assert(g.assignArmy([marching]).ok);assert(g.departAttack(targets[0].targetId,'balanced',500,'edo').accepted);g.state.command=35;
 const old=copy(g.state),q=g.edoSalvoQuote(targets.slice(1),{troops:6000});assert(q.ok,q.message);
 const used=q.allocations.flatMap(row=>row.army);for(const id of [governor,branchCommander,marching])assert(!used.includes(id));assert.equal(new Set(used).size,used.length);
 assert(g.departEdoSalvo(targets.slice(1),{troops:6000,confirmationKey:q.confirmationKey}).accepted);assert.deepEqual(g.state.governors,old.governors);assert.deepEqual(g.state.branches,old.branches);
});

test('commander-free detachments use the existing no-officer combat profile',()=>{
 const g=game({officers:[]}),targets=selected(g,4),q=g.edoSalvoQuote(targets,{troops:4000});assert(q.ok,q.message);assert(q.allocations.every(row=>row.army.length===0&&row.commanderName==='武将なし'));
 const r=g.departEdoSalvo(targets,{troops:4000,confirmationKey:q.confirmationKey});assert(r.accepted);assert(r.marches.every(row=>row.profile.army.length===0&&row.profile.attackPower>0));
 assert.equal(E.fromSave(g.exportSave(),[],{isAdmin:true}).getMarchStatuses().length,4);
});

test('invalid targets, duplication and per-target troop limits reject the whole request',()=>{
 const g=game(),targets=selected(g,5);
 for(const value of [null,[],{},[{kind:'field',targetId:'kiyosu'}],[{kind:'castle',targetId:'missing'}],[{kind:'castle',targetId:'kiyosu',extra:true}],Array.from({length:36},()=>targets[0])])rejected(g,value,{troops:5000},'INVALID_SALVO_TARGETS');
 rejected(g,[targets[0],targets[0]],{troops:1000},'DUPLICATE_SALVO_TARGET');
 for(const troops of [0,1499,1.5,'5000',NaN,Infinity,1000001])rejected(g,targets,{troops},'INVALID_SALVO_TROOPS');
 g.state.troops=100000000;rejected(g,targets,{troops:5000001},'INVALID_SALVO_TROOPS');
 rejected(g,targets,{troops:5000,tactic:'missing'},'INVALID_TACTIC');
});

test('one unavailable target or insufficient combined food leaves every soldier and resource unchanged',()=>{
 const g=game(),targets=selected(g,5);rejected(g,[...targets.slice(0,4),{kind:'castle',targetId:'edo'}],{troops:5000});
 g.state.resources.rice=1000;const q=rejected(g,targets,{troops:1500},'INSUFFICIENT_SALVO_RICE');assert.equal(q.foodCost,1200);
 g.state.resources.rice=100000;g.state.command=4;rejected(g,targets,{troops:5000},'SALVO_COMMAND_REQUIRED');
 g.state.command=35;g.state.treaties[g.state.castles[targets[4].targetId].owner]=g.state.turn+2;rejected(g,targets,{troops:5000});
});

test('unavailable and owned branches cannot slip into an otherwise valid castle wave',()=>{
 const g=game();g.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false,stationedTroops:600}];
 const rows=g.edoSalvoTargets();assert.equal(rows.find(row=>row.kind==='branch'&&row.targetId==='edo_north').ok,false);
 const castles=selected(g,3);
 rejected(g,[...castles,{kind:'branch',targetId:'nijo_north'}],{troops:4000},'BRANCH_NOT_FOUND');
 rejected(g,[...castles,{kind:'branch',targetId:'edo_north'}],{troops:4000});
 assert.equal(g.getMarchStatuses().length,0);assert.equal(g.state.branches[0].stationedTroops,600);
});

test('an unexpected later departure failure cannot commit a partial wave',()=>{
 const g=game(),targets=selected(g,5),quote=g.edoSalvoQuote(targets,{troops:5000}),original=E.prototype._departMarch;
 E.prototype._departMarch=function(kind,id,...args){if(id===targets[3].targetId)return{ok:false,code:'FIXTURE_REJECTED',message:'途中の拠点が更新されました。'};return original.call(this,kind,id,...args);};
 try{rejected(g,targets,{troops:5000,confirmationKey:quote.confirmationKey},'FIXTURE_REJECTED');}finally{E.prototype._departMarch=original;}
});

test('review identities survive production and command recovery, but bind ownership and chosen commanders',()=>{
 const g=game(),targets=selected(g,5),q=g.edoSalvoQuote(targets,{troops:5000});g.state.resources.rice++;g.state.command=34;g.state.officerHealth.values[g.state.army[0]]=90;
 assert.equal(g.edoSalvoQuote(targets,{troops:5000}).confirmationKey,q.confirmationKey);assert(g.departEdoSalvo(targets,{troops:5000,confirmationKey:q.confirmationKey}).accepted);
 for(const mutate of [h=>h.state.troops--,h=>h.state.troopTransferSequence++,h=>h.state.army.reverse(),h=>h.state.castles[targets[0].targetId].owner='在地衆']){
  const h=game(),review=h.edoSalvoQuote(targets,{troops:5000});mutate(h);rejected(h,targets,{troops:5000,confirmationKey:review.confirmationKey},'EDO_SALVO_CHANGED');
 }
});

test('ordinary queues stay capped and malformed or excessive salvo records are rejected',()=>{
 const g=game(),targets=selected(g,5);assert(g.departEdoSalvo(targets,{troops:5000}).accepted);
 for(const change of [s=>s.march.edoSalvoId='!',s=>s.march.sourceCastleId='kiyosu',s=>s.march.kind='roaming',s=>{for(const row of E.activeMarches(s))delete row.edoSalvoId;},s=>s.march.troops=1000001]){
  const raw=JSON.parse(g.exportSave());change(raw.state);assert.throws(()=>E.fromSave(raw,officers,{isAdmin:true}));
 }
 const tooMany=Array.from({length:148},(_,index)=>({...copy(g.state.march),id:'edo-salvo-overflow-'+index}));assert.throws(()=>E.setActiveMarches(g.state,tooMany));
 const regular=game({isAdmin:false}),t=regular.adjacentTargets().slice(0,4);
 for(let index=0;index<3;index++){assert(regular.assignArmy([regular.state.officers[index]]).ok);assert(regular.departAttack(t[index].id,'balanced',300).accepted);}
 const before=copy(regular.state);assert.equal(regular.departAttack(t[3].id,'balanced',300).code,'MARCH_ACTIVE');assert.deepEqual(regular.state,before);assert.equal(E.maxConcurrentMarches,3);
});

test('all marked armies resolve once, while role loss preserves them long enough to refund',()=>{
 const g=game(),targets=selected(g,5);for(const row of targets){g.state.castles[row.targetId].troops=100;g.state.castles[row.targetId].wall=1;}
 const r=g.departEdoSalvo(targets,{troops:5000});assert(r.accepted);const duration=Math.max(...r.marches.map(row=>row.arrivesElapsedMs-g._marchElapsed()));
 const results=advance(g,duration/1000);assert.equal(results.length,5);assert(results.every(row=>row.status==='resolved'));assert.equal(g.getMarchStatuses().length,0);assert.equal(g.state.stats.battles,5);assert.deepEqual(g.resolveDueMarches(),[]);
 const demoted=game(),before=demoted.state.troops,launched=demoted.departEdoSalvo(selected(demoted,5),{troops:5000});assert(launched.accepted);
 assert(demoted.setRoleAccess({isAdmin:false}).ok);assert.equal(demoted.getMarchStatuses().length,5);
 const loaded=E.fromSave(demoted.exportSave(),officers,{isAdmin:false});assert.equal(loaded.getMarchStatuses().length,5);
 const cancelled=loaded.resolveDueMarches();assert.equal(cancelled.length,5);assert(cancelled.every(row=>row.status==='cancelled'));assert.equal(loaded.getMarchStatuses().length,0);assert.equal(loaded.state.troops,before);
 assert.deepEqual(loaded.resolveDueMarches(),[]);
});

console.log(JSON.stringify({ok:true,checks,externalRequests:0}));
