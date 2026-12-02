import assert from 'node:assert/strict';
import {assertSentoUpgradeTransition} from './sento-upgrades.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave,appoint,nominateSuccessor,certifySuccessor,acceptReaccession} from './test-court-support.mjs';

const clone=structuredClone,user={is_sento:true},fail=(status,code,message)=>{throw Object.assign(Error(message),{status,code});};
const reject=(before,after)=>assert.throws(()=>assertSentoUpgradeTransition(before,after,user,fail),{code:'SENTO_UPGRADE_LIMIT'});
let checks=0,calls=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
const game=new GameEngine({officers:GAME_OFFICERS,isSento:true,seed:9}),base=JSON.parse(game.exportSave()),rules=globalThis.SENGOKU_DATA.sentoRules;
test('all 12 residence facilities begin at 1 and can reach 200',()=>{
 assert.equal(rules.facilityIds.length,12);assert.equal(rules.limit,200);
 for(const id of rules.facilityIds){assert.equal(base.state.sentoDevelopment.buildings[id],1);for(const level of [20,21,32,100,200]){const next=clone(base);next.state.sentoDevelopment.buildings[id]=level;assertSentoUpgradeTransition(base,next,user,fail);}}
});
test('development rejects the other 52 facilities and out-of-range levels',()=>{
 const excluded=globalThis.SENGOKU_DATA.buildings.filter(def=>!rules.facilityIds.includes(def.id));assert.equal(excluded.length,52);
 for(const {id} of excluded){const next=clone(base);next.state.sentoDevelopment.buildings[id]=1;reject(base,next);delete next.state.sentoDevelopment.buildings[id];next.state.sentoDevelopment.jobs.push({kind:'building',id,targetLevel:2});reject(base,next);}
 for(const level of [0,-1,1.5,NaN,201,Infinity,Number.MAX_SAFE_INTEGER+1]){const next=clone(base);next.state.sentoDevelopment.buildings.farm=level;reject(base,next);next.state.sentoDevelopment.buildings.farm=1;next.state.sentoDevelopment.jobs=[{kind:'building',id:'farm',targetLevel:level}];reject(base,next);}
});
test('Sento cannot mutate the preserved personal estate or start new personal queues',()=>{
 for(const building of globalThis.SENGOKU_DATA.buildings){
  const next=clone(base);next.state.buildings[building.id]++;reject(base,next);
  next.state.buildings[building.id]--;next.state.jobs.push({kind:'building',id:building.id,targetLevel:next.state.buildings[building.id]+1});reject(base,next);
 }
});
test('only an authenticated holder of both residences can begin retained personal development',()=>{
 const before=clone(base);before.state.castles.kagoshima.owner=before.state.clan;
 const after=clone(before);after.state.jobs.push({kind:'building',id:'dojo',targetLevel:after.state.buildings.dojo+1});
 assertSentoUpgradeTransition(before,after,{is_sento:true,is_deputy:true},fail);
 assert.throws(()=>assertSentoUpgradeTransition(before,after,{is_sento:true},fail),{code:'SENTO_UPGRADE_LIMIT'});
 const forged=clone(after);forged.state.isDeputy=true;
 assert.throws(()=>assertSentoUpgradeTransition(before,forged,{is_sento:true},fail),{code:'SENTO_UPGRADE_LIMIT'});
 for(const side of ['before','after']){
  const old=clone(before),next=clone(after);(side==='before'?old:next).state.castles.kagoshima.owner='在地衆';
  assert.throws(()=>assertSentoUpgradeTransition(old,next,{is_sento:true,is_deputy:true},fail),{code:'SENTO_UPGRADE_LIMIT'});
 }
 const invalid=clone(after);invalid.state.sentoDevelopment.buildings.dojo=1;
 assert.throws(()=>assertSentoUpgradeTransition(before,invalid,{is_sento:true,is_deputy:true},fail),{code:'SENTO_UPGRADE_LIMIT'});
});
test('retained personal progress and paid queues survive stale saves and deputy revocation',()=>{
 const before=clone(base);before.state.castles.kagoshima.owner=before.state.clan;before.state.buildings.dojo=8;before.state.jobs=[{kind:'building',id:'dojo',targetLevel:9}];
 for(const actor of [{is_sento:true,is_deputy:true},{is_sento:true}]){
  const lost=clone(before);lost.state.jobs=[];
  assert.throws(()=>assertSentoUpgradeTransition(before,lost,actor,fail),{code:'PERSONAL_DEVELOPMENT_CHANGED'});
  const rewind=clone(before);rewind.state.buildings.dojo=7;
  assert.throws(()=>assertSentoUpgradeTransition(before,rewind,actor,fail),{code:'PERSONAL_DEVELOPMENT_CHANGED'});
  const complete=clone(before);complete.state.jobs=[];complete.state.buildings.dojo=9;
  assertSentoUpgradeTransition(before,complete,actor,fail);
 }
});
test('legacy high completed levels remain loadable but cannot start another over-cap job',()=>{
 const old=clone(base);old.state.buildings.farm=30;old.state.buildings.dojo=12;
 assertSentoUpgradeTransition(old,clone(old),user,fail);
 for(const id of ['farm','dojo']){const next=clone(old);next.state.jobs.push({kind:'building',id,targetLevel:next.state.buildings[id]+1});reject(old,next);}
});
test('paid legacy queues may remain and complete, without authorizing further queued levels',()=>{
 const old=clone(base);old.state.buildings.farm=20;old.state.buildings.dojo=7;old.state.jobs=[{kind:'building',id:'farm',targetLevel:21},{kind:'building',id:'dojo',targetLevel:8}];
 assertSentoUpgradeTransition(old,clone(old),user,fail);
 const complete=clone(old);complete.state.jobs=[];complete.state.buildings.farm=21;complete.state.buildings.dojo=8;assertSentoUpgradeTransition(old,complete,user,fail);
 const extra=clone(complete);extra.state.jobs.push({kind:'building',id:'dojo',targetLevel:9});reject(old,extra);
});
test('a departed holder can finish paid residence queues without starting new ones or losing progress',()=>{
 const old=clone(base);old.state.sentoDevelopment.buildings.farm=100;old.state.sentoDevelopment.jobs=[{kind:'building',id:'farm',targetLevel:101}];
 const complete=clone(old);complete.state.sentoDevelopment.jobs=[];complete.state.sentoDevelopment.buildings.farm=101;
 assertSentoUpgradeTransition(old,complete,{},fail);
 const extra=clone(complete);extra.state.sentoDevelopment.jobs.push({kind:'building',id:'farm',targetLevel:102});assert.throws(()=>assertSentoUpgradeTransition(old,extra,{},fail),{code:'SENTO_DEVELOPMENT_CHANGED'});
 const discarded=clone(old);discarded.state.sentoDevelopment.jobs=[];assert.throws(()=>assertSentoUpgradeTransition(old,discarded,user,fail),{code:'SENTO_DEVELOPMENT_CHANGED'});
 const rewind=clone(complete);rewind.state.sentoDevelopment.buildings.farm=1;assert.throws(()=>assertSentoUpgradeTransition(complete,rewind,user,fail),{code:'SENTO_DEVELOPMENT_CHANGED'});
});
test('a new story may reset the residence, while an ordinary account cannot preseed an unearned ledger',()=>{
 const old=clone(base);old.state.sentoDevelopment.buildings.farm=5;old.state.sentoDevelopment.jobs=[{kind:'building',id:'farm',targetLevel:6}];
 const fresh=clone(base);fresh.state.walking.campaignId+='-new';assertSentoUpgradeTransition(old,fresh,user,fail);
 const ordinary=clone(fresh);delete ordinary.state.sentoDevelopment;assertSentoUpgradeTransition(old,ordinary,{},fail);
 assert.throws(()=>assertSentoUpgradeTransition(ordinary,fresh,{},fail),{code:'SENTO_ENTITLEMENT_REQUIRED'});
});
test('ordinary and Kyoto players keep their existing32-level building rules',()=>{
 const next=clone(base);for(const id in next.state.buildings)next.state.buildings[id]=32;
 for(const actor of [{},{is_staff:true},{is_admin:true,is_sento:true}])assertSentoUpgradeTransition(base,next,actor,fail);
});
test('active Sento castle work cannot disappear before completion or rewind a completed level',()=>{
 const old=clone(base);old.state.castles.sento_gosho.level=7;old.state.jobs=[{kind:'castle',id:'sento_gosho',targetLevel:8}];
 assertSentoUpgradeTransition(old,clone(old),user,fail);
 const lost=clone(old);lost.state.jobs=[];assert.throws(()=>assertSentoUpgradeTransition(old,lost,user,fail),{code:'SENTO_CASTLE_CHANGED'});
 const complete=clone(lost);complete.state.castles.sento_gosho.level=8;assertSentoUpgradeTransition(old,complete,user,fail);
 const next=clone(complete);next.state.jobs=[{kind:'castle',id:'sento_gosho',targetLevel:9}];assertSentoUpgradeTransition(old,next,user,fail);
 const rewind=clone(complete);rewind.state.castles.sento_gosho.level=7;assert.throws(()=>assertSentoUpgradeTransition(complete,rewind,user,fail),{code:'SENTO_CASTLE_CHANGED'});
});
test('castle continuity keeps revocation and new-story resets valid without constraining ordinary castles',()=>{
 const old=clone(base);old.state.castles.sento_gosho.level=7;old.state.jobs=[{kind:'castle',id:'sento_gosho',targetLevel:8}];
 const reset=clone(base);for(const actor of [{},{is_staff:true},{is_admin:true,is_sento:true}])assertSentoUpgradeTransition(old,reset,actor,fail);
 reset.state.walking.campaignId+='-new';assertSentoUpgradeTransition(old,reset,user,fail);
 const ordinary=clone(base);ordinary.state.castles.kiyosu.level=7;ordinary.state.jobs=[{kind:'castle',id:'kiyosu',targetLevel:8}];assertSentoUpgradeTransition(ordinary,clone(base),user,fail);
});

const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const load=snapshot=>GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isSento:snapshot.user.isSento,isAdmin:snapshot.user.isAdmin,isStaff:snapshot.user.isStaff,isDeputy:snapshot.user.isDeputy,isCourtProtected:snapshot.entitlements.courtProtected,staffBase:snapshot.staffBase,maintenanceAuthority:snapshot.maintenanceAuthority,courtEstateProjection:snapshot.courtEstateProjection});
const write=(h,p,snapshot,value,expected=200)=>h.api('/sync',{method:'PUT',token:p.token,expected,body:{deviceId:p.deviceId,revision:snapshot.revision,save:value,maintenanceRevision:snapshot.maintenanceAuthority.revision,courtEstateProof:snapshot.courtEstateProjection?.proof}});
async function scope(name,run){const h=harness();try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h){
 const admin=await fixture(h,'仙洞普請の太政大臣',{admin:true}),retired=await fixture(h,'仙洞普請の天皇'),successor=await fixture(h,'仙洞普請の後継',{staff:true});
 updateSave(h,retired,s=>{for(const id of rules.facilityIds)s.buildings[id]=20;s.buildings.keep=32;s.buildings.dojo=7;s.command=7;s.troops=50000;s.castles[s.home].troops=23456;s.jobs=[{kind:'building',id:'farm',targetLevel:21,total:3,remaining:3,totalSeconds:180,remainingSeconds:180},{kind:'building',id:'dojo',targetLevel:8,total:2,remaining:2,totalSeconds:120,remainingSeconds:120}];});
 const original=save(h,retired);
 await h.api('/admin/staff',post(admin,{targetPlayerId:retired.user.id,action:'appoint',requestId:crypto.randomUUID()}));await lease(h,retired);
 await appoint(h,retired);const nomination=await nominateSuccessor(h,retired,successor);await certifySuccessor(h,admin,nomination.nomination);
 return{admin,retired,successor,original,snapshot:await lease(h,retired)};
}
async function ordain(h,p){const retirement=(await h.api('/court/retirement',{token:p.token})).data.retirement;return h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));}
const realFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Sento upgrade tests must stay local');};
try{
 await scope('retirement starts12 facilities at1 and preserves the personal estate, paid queues and both troop stocks',async h=>{
  const{retired,original,snapshot}=await setup(h),s=snapshot.save.state;
  assert.equal(snapshot.entitlements.sentoGosho,true);assert.deepEqual(s.buildings,original.state.buildings);assert.deepEqual(s.jobs,original.state.jobs);assert.deepEqual(s.resources,original.state.resources);assert.equal(s.troops,original.state.troops);assert.equal(s.castles[original.state.home].troops,original.state.castles[original.state.home].troops);
  assert.deepEqual(s.sentoDevelopment,{version:1,buildings:Object.fromEntries(rules.facilityIds.map(id=>[id,1])),jobs:[]});
  const targets=(await h.api('/field?limit=100')).data.targets,target=targets.find(t=>t.playerId===retired.user.id&&t.targetCastleId==='sento_gosho');assert(target);assert.equal(target.keepLevel,1);
  const forged=clone(snapshot.save);forged.state.buildings.farm=22;forged.state.jobs=forged.state.jobs.filter(job=>job.id!=='farm');assert.equal((await write(h,retired,snapshot,forged,409)).data.error.code,'SENTO_UPGRADE_LIMIT');
  const excessive=clone(snapshot.save);excessive.state.sentoDevelopment.buildings.farm=Number.MAX_SAFE_INTEGER+1;assert.equal((await write(h,retired,snapshot,excessive,400)).data.error.code,'INVALID_SAVE');
  const outside=clone(snapshot.save);outside.state.sentoDevelopment.buildings.dojo=1;assert.equal((await write(h,retired,snapshot,outside,400)).data.error.code,'INVALID_SAVE');assert.equal(row(h,retired).revision,snapshot.revision);
 });
 await scope('existing Lv20 Sento saves migrate once without reducing troops or losing Kyoto effects',async h=>{
  const{retired}=await setup(h);updateSave(h,retired,s=>{delete s.sentoDevelopment;});
  const raw=row(h,retired),before=save(h,retired).state;
  const shared=JSON.parse(h.sql.prepare("SELECT state_json FROM staff_base WHERE id='kyoto_gosho'").get().state_json);for(const id of Object.keys(shared.buildings)){shared.buildings[id]=32;shared.initial.buildings[id]=32;}h.sql.prepare("UPDATE staff_base SET state_json=?,revision=revision+1 WHERE id='kyoto_gosho'").run(JSON.stringify(shared));
  const snapshot=await lease(h,retired),after=snapshot.save.state;assert.equal(snapshot.revision,raw.revision+1);assert.deepEqual(after.buildings,before.buildings);assert.deepEqual(after.jobs,before.jobs);assert.deepEqual(after.resources,before.resources);assert.equal(after.troops,before.troops);assert.deepEqual(after.castles,before.castles);assert(Object.values(after.sentoDevelopment.buildings).every(level=>level===1));
  const stable=row(h,retired),again=await lease(h,retired);assert.equal(again.revision,stable.revision);assert.equal(row(h,retired).save_json,stable.save_json);
  const g=load(snapshot);assert.equal(g.buildingLevel('farm'),1);assert.equal(g.effectiveBuildings().farm,32);assert.equal(g.effectiveBuildings().barracks,32);assert(g.troopCapacity()>after.troops);
  h.now+=60000;const current=await lease(h,retired),progress=load(current),advanced=progress.applyWorldClock(current.clock);assert(advanced.ok&&!advanced.pending);assert.equal(progress.state.troops,before.troops);assert.equal(progress.state.upkeep.settledTurn,progress.state.turn);
  const committed=(await write(h,retired,current,JSON.parse(progress.exportSave()))).data;assert.equal(committed.save.state.troops,before.troops);assert.equal(committed.save.state.sentoDevelopment.buildings.farm,1);
 });
 await scope('paid Sento upgrades persist through ordination, reload and clock completion independently of old paid work',async h=>{
  const{retired,snapshot}=await setup(h),g=load(snapshot),before=clone(g.state.resources),cost=g.costs('farm');assert(g.upgrade('farm').ok);
  for(const key of Object.keys(before))assert.equal(g.state.resources[key],before[key]-(cost[key]||0));assert.equal(g.state.sentoDevelopment.jobs[0].targetLevel,2);assert.equal(g.state.buildings.farm,20);
  const started=(await write(h,retired,snapshot,JSON.parse(g.exportSave()))).data;assert.deepEqual(started.save.state.sentoDevelopment,g.state.sentoDevelopment);
  const prior=row(h,retired);await ordain(h,retired);assert.deepEqual(row(h,retired),prior);const cloistered=await lease(h,retired);assert.deepEqual(cloistered.save.state.sentoDevelopment,g.state.sentoDevelopment);
  const legacy=clone(cloistered.save);delete legacy.state.sentoDevelopment;assert.equal((await write(h,retired,cloistered,legacy,409)).data.error.code,'SENTO_DEVELOPMENT_REFRESH_REQUIRED');assert.deepEqual(row(h,retired),prior);
  h.now+=180000;const current=await lease(h,retired),advanced=load(current);assert(advanced.applyWorldClock(current.clock).ok);const finished=(await write(h,retired,current,JSON.parse(advanced.exportSave()))).data;
  assert.equal(finished.save.state.sentoDevelopment.buildings.farm,2);assert.deepEqual(finished.save.state.sentoDevelopment.jobs,[]);assert.equal(finished.save.state.buildings.farm,21);assert.equal(finished.save.state.buildings.dojo,8);assert.deepEqual(finished.save.state.jobs,[]);
  const rewind=clone(finished.save);rewind.state.sentoDevelopment.buildings.farm=1;assert.equal((await write(h,retired,finished,rewind,409)).data.error.code,'SENTO_DEVELOPMENT_CHANGED');
  const fresh=new GameEngine({officers:GAME_OFFICERS,isSento:true,seed:19});fresh.applyWorldClock(finished.clock);const restarted=(await write(h,retired,finished,JSON.parse(fresh.exportSave()))).data;assert.notEqual(restarted.save.state.walking.campaignId,finished.save.state.walking.campaignId);assert.equal(restarted.save.state.sentoDevelopment.buildings.farm,1);
 });
 await scope('construction charges, saves and completes up to Lv200 with matching public keep levels',async h=>{
  const {retired}=await setup(h);
  for(const from of [20,32,100,199]){
   updateSave(h,retired,s=>{for(const id of rules.facilityIds)s.sentoDevelopment.buildings[id]=from;s.sentoDevelopment.jobs=[];s.command=3+Math.floor(from/8);for(const key of Object.keys(s.resources))s.resources[key]=GameEngine.ASSET_CAP;});
   const ready=await lease(h,retired),g=load(ready),cost=g.costs('farm'),before=clone(g.state.resources);
   assert.equal(g.buildingMax('farm'),200);assert.equal(g.buildingLevel('keep'),from);assert.equal(g.effectiveBuildings().farm,from);assert.equal(g.commandMax(),3+Math.floor(from/8));assert.equal(g.state.command,g.commandMax());
   const target=(await h.api('/field?limit=100')).data.targets.find(t=>t.playerId===retired.user.id&&t.targetCastleId==='sento_gosho');assert(target);assert.equal(target.keepLevel,from);
   assert(cost&&Object.values(cost).every(Number.isFinite));assert(g.upgrade('farm').ok);for(const key of Object.keys(before))assert.equal(g.state.resources[key],before[key]-(cost[key]||0));
   const started=(await write(h,retired,ready,JSON.parse(g.exportSave()))).data;assert.equal(started.save.state.sentoDevelopment.jobs[0].targetLevel,from+1);assert.equal(started.save.state.sentoDevelopment.buildings.farm,from);
   h.now+=cost.seconds*1000;const snapshot=await lease(h,retired),completed=load(snapshot);assert(completed.applyWorldClock(snapshot.clock).ok);
   const finished=(await write(h,retired,snapshot,JSON.parse(completed.exportSave()))).data;assert.equal(finished.save.state.sentoDevelopment.buildings.farm,from+1);assert.deepEqual(finished.save.state.sentoDevelopment.jobs,[]);
   const restored=load(await lease(h,retired));assert.equal(restored.buildingLevel('farm'),from+1);assert.equal(restored.effectiveBuildings().farm,from+1);assert(restored.income().gross.rice>0);
  }
 });
 await scope('pre-cap residence saves and work orders migrate on read and reject over-cap uploads',async h=>{
  const {retired}=await setup(h);
  updateSave(h,retired,s=>{const dev=s.sentoDevelopment;dev.buildings.keep=240;dev.buildings.wall=202;dev.buildings.farm=199;s.castles.sento_gosho.wall=202;s.command=33;
   const job={kind:'building',total:3,remaining:3,totalSeconds:180,remainingSeconds:180};
   dev.jobs=[{...job,id:'wall',targetLevel:203},{...job,id:'farm',targetLevel:200},{...job,id:'farm',targetLevel:201}];});
  const snapshot=await lease(h,retired),s=snapshot.save.state;
  assert.equal(s.sentoDevelopment.buildings.keep,200);assert.equal(s.sentoDevelopment.buildings.wall,200);
  assert.equal(s.castles.sento_gosho.wall,200);assert.equal(s.command,28);
  assert.deepEqual(s.sentoDevelopment.jobs.map(j=>[j.id,j.targetLevel]),[['farm',200]]);
  const above=clone(snapshot.save);above.state.sentoDevelopment.buildings.wall=201;
  assert.equal((await write(h,retired,snapshot,above,400)).data.error.code,'INVALID_SAVE');
  const committed=(await write(h,retired,snapshot,snapshot.save)).data;
  assert.deepEqual(committed.save.state.sentoDevelopment,s.sentoDevelopment);
 });
 await scope('the save validator derives Sento command capacity from its keep while ordinary buildings and staff commands retain their limits',async h=>{
  const {retired,successor}=await setup(h);updateSave(h,retired,s=>{s.sentoDevelopment.buildings.keep=100;s.command=15;});
  const high=await lease(h,retired),valid=(await write(h,retired,high,high.save)).data;assert.equal(valid.save.state.command,15);assert.equal(valid.save.state.sentoDevelopment.buildings.keep,100);
  const over=clone(valid.save);delete over.state.staffService;over.state.command=16;assert.equal((await write(h,retired,valid,over,400)).data.error.code,'INVALID_SAVE');
  const ordinary=await fixture(h,'通常施設の上限確認'),normal=await lease(h,ordinary),beyond=clone(normal.save);beyond.state.buildings.keep=33;assert.equal((await write(h,ordinary,normal,beyond,400)).data.error.code,'INVALID_SAVE');
  const command=clone(normal.save);command.state.command=8;assert.equal((await write(h,ordinary,normal,command,400)).data.error.code,'INVALID_SAVE');
  const shared=await lease(h,successor),staffOver=clone(shared.save);staffOver.state.command=8;assert.equal((await write(h,successor,shared,staffOver,400)).data.error.code,'INVALID_SAVE');
 });
 await scope('wall levels beyond32 finish their paid queues and remain loadable after retirement authority ends',async h=>{
  const {retired}=await setup(h);updateSave(h,retired,s=>{s.sentoDevelopment.buildings.keep=100;s.sentoDevelopment.buildings.wall=32;s.castles.sento_gosho.wall=32;s.command=15;for(const key of Object.keys(s.resources))s.resources[key]=GameEngine.ASSET_CAP;});
  const ready=await lease(h,retired),g=load(ready);assert(g.upgrade('wall').ok);assert(g.upgrade('wall').ok);assert.deepEqual(g.state.sentoDevelopment.jobs.map(job=>job.targetLevel),[33,34]);
  const started=(await write(h,retired,ready,JSON.parse(g.exportSave()))).data;assert.equal(started.save.state.castles.sento_gosho.wall,32);
  h.now+=360000;const current=await lease(h,retired),advanced=load(current);assert(advanced.applyWorldClock(current.clock).ok);assert.equal(advanced.state.sentoDevelopment.buildings.wall,34);assert.equal(advanced.state.castles.sento_gosho.wall,34);
  const finished=(await write(h,retired,current,JSON.parse(advanced.exportSave()))).data;assert.equal(finished.save.state.castles.sento_gosho.wall,34);assert.deepEqual(finished.save.state.sentoDevelopment.jobs,[]);
  const restored=await lease(h,retired);assert.equal(load(restored).state.castles.sento_gosho.wall,34);
  const invalid=clone(restored.save);invalid.state.castles.kiyosu.wall=33;assert.equal((await write(h,retired,restored,invalid,400)).data.error.code,'INVALID_SAVE');
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(retired.user.id);
  const departed=await lease(h,retired);assert.equal(departed.user.isSento,false);assert.equal(departed.save.state.sentoDevelopment.buildings.wall,34);assert.equal(load(departed).state.sentoDevelopment.buildings.wall,34);
  // Leaving the residence restores the protected castle's public state; the
  // account-owned development remains available for a later verified return.
  const preserved=(await write(h,retired,departed,departed.save)).data;assert.equal(preserved.save.state.sentoDevelopment.buildings.wall,34);assert.equal(preserved.save.state.castles.sento_gosho.wall,departed.save.state.castles.sento_gosho.wall);
  const unauthorized=clone(preserved.save);unauthorized.state.sentoDevelopment.jobs=[{kind:'building',id:'wall',targetLevel:35,total:3,remaining:3,totalSeconds:180,remainingSeconds:180}];assert.equal((await write(h,retired,preserved,unauthorized,409)).data.error.code,'SENTO_DEVELOPMENT_CHANGED');
 });
 await scope('Sento castle work survives server normalization, ordination and reload and completes once on the shared clock',async h=>{
  const{retired,snapshot}=await setup(h),g=load(snapshot),id='sento_gosho',before=clone(g.state.resources),command=g.state.command,cost=g.castleUpgradeCost(id),originalBuildings=clone(g.state.buildings);
  assert.equal(g.castle(id).level,1);assert(g.upgradeCastle(id).ok);assert.equal(g.state.command,command-1);
  for(const key of Object.keys(before))assert.equal(g.state.resources[key],before[key]-(cost[key]||0));
  const pending=clone(g.state.jobs),started=(await write(h,retired,snapshot,JSON.parse(g.exportSave()))).data;
  assert.deepEqual(started.save.state.jobs,pending);assert.equal(started.save.state.jobs.find(job=>job.kind==='castle'&&job.id===id).targetLevel,2);
  const queuedRow=row(h,retired),lostWork=clone(started.save);lostWork.state.jobs=lostWork.state.jobs.filter(job=>job.kind!=='castle'||job.id!==id);
  assert.equal((await write(h,retired,started,lostWork,409)).data.error.code,'SENTO_CASTLE_CHANGED');assert.deepEqual(row(h,retired),queuedRow);
  await ordain(h,retired);const cloistered=await lease(h,retired),restored=load(cloistered);assert.equal(cloistered.user.isSento,true);assert.deepEqual(cloistered.save.state.jobs,pending);assert.deepEqual(restored.state.resources,g.state.resources);
  const paid=clone(restored.state);assert.equal(restored.upgradeCastle(id).ok,false);assert.deepEqual(restored.state,paid);
  h.now+=cost.seconds*1000;const current=await lease(h,retired),advanced=load(current);assert(advanced.applyWorldClock(current.clock).ok);
  const finished=(await write(h,retired,current,JSON.parse(advanced.exportSave()))).data;
  assert.equal(finished.save.state.castles[id].level,2);assert.equal(finished.save.state.stats.castleUpgrades,1);assert(!finished.save.state.jobs.some(job=>job.kind==='castle'&&job.id===id));assert.deepEqual(finished.save.state.buildings,originalBuildings);
  const again=await lease(h,retired);assert.equal(again.save.state.castles[id].level,2);assert.equal(again.save.state.stats.castleUpgrades,1);
  const completedRow=row(h,retired),rewind=clone(again.save);rewind.state.castles[id].level=1;
  assert.equal((await write(h,retired,again,rewind,409)).data.error.code,'SENTO_CASTLE_CHANGED');assert.deepEqual(row(h,retired),completedRow);
  const stable=row(h,retired),excessive=clone(again.save);excessive.state.castles[id].level=129;assert.equal((await write(h,retired,again,excessive,400)).data.error.code,'INVALID_SAVE');assert.deepEqual(row(h,retired),stable);
 });
 await scope('reaccession retains Sento development and blocks an old client from dropping it while away',async h=>{
  const{admin,retired,successor}=await setup(h);updateSave(h,retired,s=>{s.sentoDevelopment.buildings.wall=34;s.castles.sento_gosho.wall=34;});const snapshot=await lease(h,retired),g=load(snapshot);assert(g.upgrade('rice_paddy').ok);const started=(await write(h,retired,snapshot,JSON.parse(g.exportSave()))).data,development=clone(started.save.state.sentoDevelopment);
  await ordain(h,retired);await h.api('/admin/staff',post(admin,{targetPlayerId:retired.user.id,action:'appoint',requestId:crypto.randomUUID()}));let nomination=await nominateSuccessor(h,successor,retired);await acceptReaccession(h,retired,await certifySuccessor(h,admin,nomination.nomination));
  const reigning=await lease(h,retired);assert.equal(reigning.user.isSento,false);assert.equal(reigning.save.state.home,'kyoto_gosho');assert.deepEqual(reigning.save.state.sentoDevelopment,development);
  const legacy=clone(reigning.save);delete legacy.state.sentoDevelopment;const before=row(h,retired);assert.equal((await write(h,retired,reigning,legacy,409)).data.error.code,'SENTO_DEVELOPMENT_REFRESH_REQUIRED');assert.deepEqual(row(h,retired),before);
  await h.api('/admin/staff',post(admin,{targetPlayerId:successor.user.id,action:'appoint',requestId:crypto.randomUUID()}));nomination=await nominateSuccessor(h,retired,successor);await acceptReaccession(h,successor,await certifySuccessor(h,admin,nomination.nomination));
  const returned=await lease(h,retired);assert.equal(returned.user.isSento,true);assert.deepEqual(returned.save.state.sentoDevelopment,development);assert.equal(returned.save.state.home,'sento_gosho');
 });
}finally{globalThis.fetch=realFetch;}
console.log(`${checks} Sento server upgrade scenarios passed, ${calls} local API requests.`);
