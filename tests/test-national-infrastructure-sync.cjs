/* Real app authority boundary, engine and cloud coordinator; private fake service only. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const model=require('../national-infrastructure-model.js');
require('../national-infrastructure-runtime.js');
const {harness:baseHarness,deferred,until}=require('./test-court-protection-sync.cjs');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8'),copy=value=>JSON.parse(JSON.stringify(value));
const start=app.indexOf('  function applyNationalInfrastructure('),end=app.indexOf('\n  function trustedBranchAuthority(',start);
assert(start>0&&end>start);
const NOW=2000000000000,DAY=model.DAY;
function projection(revision=1,extra={}){
 const p={region:'近畿',facilityId:'highway',level:1,targetLevel:0,startedAt:NOW-10000,completesAt:NOW-5000,maintenanceUntil:NOW+DAY,createdAt:NOW-10000,activeFrom:NOW-5000,previousMaintenanceUntil:0,history:[],investment:{gold:100000,rice:100000,wood:100000,stone:100000},renown:100};
 return{version:1,revision,serverNow:NOW,elapsedMs:0,running:true,speed:1,clockCoverageFrom:NOW-100000,clockEvents:[{realMs:NOW-100000,elapsedMs:0,running:false,speed:1},{realMs:NOW,elapsedMs:0,running:true,speed:1}],projects:[p],...extra};
}
function harness(options={}){
 const h=baseHarness(options);h.c.SengokuInfrastructure=model;
 vm.runInContext(app.slice(start,end),h.c);
 h.bridge.applyNationalInfrastructure=h.c.applyNationalInfrastructure;
 h.bridge.getNationalInfrastructureProjection=()=>h.c.game.getNationalInfrastructureProjection();
 h.server.infrastructureProjection=projection();
 const original=h.snapshot;h.snapshot=(...args)=>({...original(...args),infrastructureProjection:copy(h.server.infrastructureProjection)});
 h.server.hook=(call,result)=>result.save?{...result,infrastructureProjection:copy(h.server.infrastructureProjection)}:result;
 return h;
}
const tests=[],test=(name,run)=>tests.push([name,run]);

test('initial sync provides authenticated regional effects with complete clock history before gameplay',async()=>{
 const h=harness();try{
  assert((await h.start()).ok);const current=h.c.game.getNationalInfrastructureProjection();
  assert.deepEqual(current,projection());assert(h.c.game.nationalInfrastructureEffects('himeji').marchReduction>0);
  assert.equal(h.c.game.nationalInfrastructureEffects('edo').marchReduction,0);
  assert.deepEqual(h.applied[0].infrastructureProjection,projection());
  const save=h.bridge.getSave();assert.equal(save.state.infrastructureProjection,undefined);assert.equal(save.infrastructureProjection,undefined);
 }finally{h.sync.stop();}
});

test('the same private save revision receives new public works without replacing local progress',async()=>{
 const h=harness();try{
  await h.start();const game=h.c.game,applied=h.applied.length;game.state.resources.gold+=137;h.sync.notifySave();const before=copy(game.state);
  const next=projection(2);next.projects[0].level=5;h.server.infrastructureProjection=next;
  assert((await h.sync.refresh()).ok);assert.strictEqual(h.c.game,game);assert.deepEqual(game.state,before);assert.equal(h.applied.length,applied);
  assert.equal(game.getNationalInfrastructureProjection().revision,2);assert.equal(game.nationalInfrastructureEffects('himeji').marchReduction,model.facility('highway').effects.marchReduction*5);
 }finally{h.sync.stop();}
});

test('an older queued snapshot cannot undo a public receipt or drop it during private save replacement',async()=>{
 const h=harness();try{
  await h.start();const gate=deferred();let reached=false;
  h.server.hook=async(call,result)=>{const response={...result,infrastructureProjection:copy(h.server.infrastructureProjection)};if(call.route.startsWith('/sync?')&&!reached){reached=true;await gate.promise;}return response;};
  const flight=h.sync.refresh();await until(()=>reached);
  assert(h.c.applyNationalInfrastructure(projection(4)).ok);gate.resolve();await flight;
  assert.equal(h.c.game.getNationalInfrastructureProjection().revision,4);
  h.server.save.state.resources.gold+=23;h.server.revision++;
  h.server.hook=(call,result)=>({...result,infrastructureProjection:projection(2)});
  assert((await h.sync.refresh()).ok);assert.equal(h.c.game.getNationalInfrastructureProjection().revision,4);assert.equal(h.c.game.state.resources.gold,h.server.save.state.resources.gold);
 }finally{h.sync.stop();}
});

test('disconnect, offline state, account revalidation and ban remove transient bonuses',async()=>{
 for(const mode of ['stop','offline','pending','ban']){const h=harness();try{
  await h.start();assert(h.c.game.getNationalInfrastructureProjection());
  if(mode==='stop')h.sync.stop();else if(mode==='offline')h.c.setSyncAccess({reason:'offline',writable:false});else if(mode==='pending')h.sync.invalidateAccountAccess({playerId:'court-player-a'});else h.sync.suspendAccount({playerId:'court-player-a'});
  assert.equal(h.c.game.getNationalInfrastructureProjection(),null,mode);assert.equal(h.c.applyNationalInfrastructure(projection(5)).ok,false,mode);
  if(mode==='offline'){assert((await h.sync.refresh()).ok);assert(h.c.game.getNationalInfrastructureProjection(),'a fresh authenticated snapshot restores online benefits');}
 }finally{h.sync.stop();}}
});

test('foreign, malformed and imported authority cannot manufacture regional bonuses',async()=>{
 const h=harness();try{
  await h.start();const previous=h.c.game.getNationalInfrastructureProjection();
  assert.equal(h.c.applyNationalInfrastructure(projection(10),{source:'cloud',playerId:'other'}).ok,false);
  assert.equal(h.c.applyNationalInfrastructure(projection(10),{source:'file'}).ok,false);
  assert.equal(h.c.applyNationalInfrastructure(projection(10,{projects:[{region:'fake'}]})).ok,false);
  assert.deepEqual(h.c.game.getNationalInfrastructureProjection(),previous);
  const forged=h.bridge.getSave();forged.infrastructureProjection=projection(99);forged.state.infrastructureProjection=projection(99);
  assert(h.c.applyCloudSave(forged,{source:'file',infrastructureProjection:projection(99)}).ok);assert.equal(h.c.game.getNationalInfrastructureProjection(),null);
  h.server.infrastructureProjection=projection(11,{clockEvents:[null]});assert.equal((await h.sync.refresh()).ok,false);assert.equal(h.c.game.getNationalInfrastructureProjection(),null);
 }finally{h.sync.stop();}
});

test('a rejected stale infrastructure payment marker restores the paid canonical snapshot',async()=>{
 const h=harness({writer:true});try{
  await h.start();h.c.game.state.resources.gold+=137;h.sync.notifySave();let rejected=false;
  h.server.beforeRequest=call=>{if(call.method==='PUT'&&!rejected){rejected=true;h.server.save.state.infrastructureSequence=1;h.server.save.state.resources.gold=25;h.server.revision++;throw Object.assign(Error('天下普請の支払い結果を同期してください。'),{status:409,code:'INFRASTRUCTURE_REFRESH_REQUIRED'});}};
  const result=await h.sync.flush();assert(result.conflict);assert.equal(h.c.game.state.resources.gold,25);assert.equal(h.c.game.state.infrastructureSequence,1);assert.equal(h.requests.filter(row=>row.method==='PUT').length,1);assert.equal(h.applied.at(-1).reason,'conflict');
 }finally{h.sync.stop();}
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' infrastructure authority and sync scenarios passed. No external requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
