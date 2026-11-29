import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,appoint,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

let scopes=0,calls=0,maxBindings=0;
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Independent Sento tests must remain local');};
const clone=value=>structuredClone(value),baseRow=h=>h.sql.prepare("SELECT * FROM staff_base WHERE id='kyoto_gosho'").get(),base=h=>JSON.parse(baseRow(h).state_json);
async function scope(name,run){const h=harness(),statement=h.db.statement;h.db.statement=function(sql,params){maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement.call(this,sql,params);};try{await run(h);scopes++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const load=s=>GameEngine.fromSave(s.save,GAME_OFFICERS,{isAdmin:s.user.isAdmin,isStaff:s.user.isStaff,isDeputy:s.user.isDeputy,isSento:s.user.isSento,isCourtProtected:s.entitlements.courtProtected,staffBase:s.staffBase,maintenanceAuthority:s.maintenanceAuthority,courtEstateProjection:s.courtEstateProjection});
const write=(h,p,s,value,expected=200)=>h.api('/sync',{method:'PUT',token:p.token,expected,body:{deviceId:p.deviceId,revision:s.revision,save:value,maintenanceRevision:s.maintenanceAuthority.revision,courtEstateProof:s.courtEstateProjection?.proof}});
const estate=async(h,p)=>(await h.api('/court/estate',{token:p.token})).data.courtEstate;
const operation=(h,p,v,kind='building',id='farm')=>({requestId:crypto.randomUUID(),kind,id,baseRevision:v.base.revision,accessStamp:v.accessStamp,deviceId:p.deviceId,expectedRevision:row(h,p).revision});
async function ordain(h,p){const r=(await h.api('/court/retirement',{token:p.token})).data.retirement;await h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:r.revision,successionId:r.successionId,confirmed:true}));}
async function setup(h,{ordained=false,paid=false}={}){
 const admin=await fixture(h,'独立拠点の太政大臣',{admin:true}),target=await fixture(h,'独立拠点の退位者',{staff:true}),emperor=await fixture(h,'独立拠点の天皇',{staff:true});
 await appoint(h,target);
 const state=base(h);state.initial.castleLevel=7;state.castleLevel=7;state.initial.buildings.keep=8;state.buildings.keep=8;state.initial.buildings.farm=6;state.buildings.farm=6;h.sql.prepare("UPDATE staff_base SET state_json=?,revision=revision+1 WHERE id='kyoto_gosho'").run(JSON.stringify(state));
 const oldView=await estate(h,target),body=operation(h,target,oldView),paidResult=paid?(await h.api('/court/estate/upgrade',post(target,body))).data:null,resources=clone(save(h,target).state.resources);
 await certifySuccessor(h,admin,(await nominateSuccessor(h,target,emperor)).nomination);if(ordained)await ordain(h,target);
 const snapshot=await lease(h,target);assert.deepEqual(snapshot.save.state.resources,resources);
 return{admin,target,emperor,oldView,body,paidResult,snapshot};
}
async function assertIndependent(h,target){
 const info=(await h.api('/court',{token:target.token})).data;
 assert.equal(info.self.isRetiredEmperor,true);assert.equal(info.self.canDevelopEstate,false);assert.equal(info.features.estate,false);
 const error=(await h.api('/court/estate',{token:target.token,expected:403})).data.error;assert.equal(error.code,'COURT_ESTATE_REQUIRED');assert.match(error.message,/独立拠点/);
 for(const query of ['?limit=100','?view=owners&limit=100']){
  const field=(await h.api('/field'+query,{token:target.token})).data,own=field.targets.filter(t=>t.playerId===target.user.id);
  assert(own.some(t=>t.targetCastleId==='sento_gosho'));assert(!own.some(t=>t.targetCastleId==='kyoto_gosho'),'retired title must not append a shared Kyoto holding');assert(own.every(t=>t.canDevelopCourtEstate!==true&&t.courtEstateMember!==true));
 }
}

try{
 for(const ordained of [false,true])await scope((ordained?'cloistered':'retired')+' sovereign has an independent residence and no Kyoto shared entry, even with old staff service',async h=>{
  const{admin,target,body,snapshot}=await setup(h,{ordained}),before=row(h,target),sharedBefore=baseRow(h),effects=load(snapshot).courtEstateEffects();
  await assertIndependent(h,target);assert.equal((await h.api('/court/estate/upgrade',post(target,body,403))).data.error.code,'COURT_ESTATE_REQUIRED');
  assert.deepEqual(row(h,target),before);assert.deepEqual(baseRow(h),sharedBefore);assert.equal(effects.enhancements.active,true);assert.equal(effects.enhancements.buildings.farm,6);assert.equal(load(snapshot).effectiveBuildings().farm,6);
  await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:target.user.id,requestId:crypto.randomUUID()}));assert(h.sql.prepare('SELECT 1 FROM staff_members WHERE user_id=?').get(target.user.id));
  const restored=await lease(h,target);assert.equal(restored.user.isSento,true);assert.equal(restored.user.isStaff,false);assert.equal(restored.save.state.home,'sento_gosho');
  await assertIndependent(h,target);
  assert.equal((await h.api('/staff/base',{token:target.token,expected:403})).data.error.code,'STAFF_BASE_REQUIRED');
  const legacy={...body,requestId:crypto.randomUUID(),expectedRevision:restored.revision,baseRevision:baseRow(h).revision};delete legacy.accessStamp;
  const preserved={player:row(h,target),base:baseRow(h)};assert.equal((await h.api('/staff/base/upgrade',post(target,legacy,403))).data.error.code,'STAFF_BASE_REQUIRED');assert.deepEqual(row(h,target),preserved.player);assert.deepEqual(baseRow(h),preserved.base);
 });
 await scope('personal Sento construction, paid Kyoto work and inherited benefits remain separate through completion',async h=>{
  const{admin,target,emperor,body,paidResult,snapshot}=await setup(h,{paid:true}),privateGame=load(snapshot),sharedBefore=baseRow(h),paid=h.sql.prepare('SELECT * FROM staff_base_requests WHERE actor_id=? AND request_id=?').get(target.user.id,body.requestId);
  assert(paidResult.receipt.jobId);assert(base(h).jobs.some(j=>j.jobId===paidResult.receipt.jobId));assert.equal(privateGame.buildingCatalog().length,12);
  const original=clone(privateGame.state),farmCost=privateGame.costs('farm'),castleCost=privateGame.castleUpgradeCost('sento_gosho');assert(privateGame.upgrade('farm').ok);assert(privateGame.upgradeCastle('sento_gosho').ok);
  const started=(await write(h,target,snapshot,JSON.parse(privateGame.exportSave()))).data;
  assert.equal(started.save.state.sentoDevelopment.jobs[0].id,'farm');assert(started.save.state.jobs.some(j=>j.kind==='castle'&&j.id==='sento_gosho'));
  for(const key of ['gold','rice','wood','stone'])assert.equal(started.save.state.resources[key],original.resources[key]-(farmCost[key]||0)-(castleCost[key]||0));
  assert.deepEqual(started.save.state.buildings,original.buildings);assert.deepEqual(baseRow(h),sharedBefore,'personal work does not change the shared Kyoto record');
  const privateBefore=row(h,target),emperorView=await estate(h,emperor),forged=operation(h,emperor,emperorView,'castle','sento_gosho');
  await h.api('/court/estate/upgrade',post(emperor,forged,400));const legacy={...forged};delete legacy.accessStamp;await h.api('/staff/base/upgrade',post(emperor,legacy,400));assert.deepEqual(row(h,target),privateBefore);
  const construction=(await h.api('/court/estate/upgrade',post(emperor,operation(h,emperor,emperorView,'building','market')))).data;assert.equal(construction.receipt.kind,'building');assert.deepEqual(row(h,target),privateBefore,'another participant cannot rewrite or debit the Sento save');
  const outsider=await fixture(h,'独立拠点の一般領主'),wrongOwner=await lease(h,outsider),forgedSave=clone(wrongOwner.save);forgedSave.state.home='sento_gosho';forgedSave.state.castles.sento_gosho.owner=forgedSave.state.clan;
  assert.equal((await write(h,outsider,wrongOwner,forgedSave,403)).data.error.code,'SENTO_ENTITLEMENT_REQUIRED');assert.deepEqual(row(h,target),privateBefore);
  await h.api('/court/estate/upgrade',post(target,{...body,expectedRevision:started.revision},403));assert.deepEqual(row(h,target),privateBefore);assert.deepEqual(h.sql.prepare('SELECT * FROM staff_base_requests WHERE actor_id=? AND request_id=?').get(target.user.id,body.requestId),paid);
  assert(base(h).jobs.some(j=>j.jobId===paidResult.receipt.jobId));
  h.now+=Math.max(farmCost.seconds*1000,castleCost.seconds*1000,paidResult.receipt.completesElapsedMs-paidResult.receipt.startedElapsedMs)+1;
  const latest=await lease(h,target),advanced=load(latest);assert(advanced.applyWorldClock(latest.clock).ok);
  const completed=(await write(h,target,latest,JSON.parse(advanced.exportSave()))).data;
  assert.equal(completed.save.state.sentoDevelopment.buildings.farm,2);assert.equal(completed.save.state.castles.sento_gosho.level,2);assert.equal(completed.save.state.sentoDevelopment.jobs.length,0);assert(!completed.save.state.jobs.some(j=>j.kind==='castle'&&j.id==='sento_gosho'));
  assert.equal(load(completed).effectiveBuildings().farm,7,'Kyoto enhancement remains a benefit rather than private construction');assert.equal(completed.save.state.buildings.farm,original.buildings.farm);
  assert.equal(base(h).history.filter(event=>event.jobId===paidResult.receipt.jobId).length,1);assert.deepEqual(h.sql.prepare('SELECT * FROM staff_base_requests WHERE actor_id=? AND request_id=?').get(target.user.id,body.requestId),paid);
  const again=await lease(h,target);assert.equal(again.save.state.sentoDevelopment.buildings.farm,2);assert.equal(again.save.state.castles.sento_gosho.level,2);assert.equal(again.save.state.stats.castleUpgrades,completed.save.state.stats.castleUpgrades);
 });
}finally{globalThis.fetch=network;}
console.log(`Independent Sento estate: ${scopes} scopes, ${calls} API calls, max ${maxBindings} bindings; local SQLite only.`);
