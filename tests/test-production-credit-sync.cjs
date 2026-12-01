'use strict';
// Real economy engine + cloud coordinator. No live players or network requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {SengokuEngine:E}=require('../engine.js'),officerScope={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../officers-data.js'),'utf8'),officerScope);
const roster=officerScope.window.SENGOKU_OFFICERS,source=fs.readFileSync(path.join(__dirname,'../cloud-sync.js'),'utf8'),copy=value=>JSON.parse(JSON.stringify(value));
const KEYS=['gold','rice','wood','stone','magatama'],CAP=E.ASSET_CAP,amounts=(patch={})=>Object.fromEntries(KEYS.map(key=>[key,patch[key]||0]));
const get=(state,key)=>key==='magatama'?state.magatama:state.resources[key];
function credit(result,offered,id='credit-one'){
 const received={};for(const key of KEYS){received[key]=Math.min(offered[key]||0,CAP-get(result.save.state,key));if(key==='magatama')result.save.state.magatama+=received[key];else result.save.state.resources[key]+=received[key];}
 result.productionCredit={id,campaignId:result.save.state.walking.campaignId,committedRevision:result.revision,amounts:received};return received;
}
function memory(){const map=new Map();return{getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,String(value)),removeItem:key=>map.delete(key)};}
async function harness(){
 let game=new E({officers:roster,seed:47}),writer=null,revision=1,serial=0;const time=2000000000000;
 game.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};game.state.magatama=1000;game.applyWorldClock({id:'production-credit-clock',elapsedMs:0,running:true,speed:1});
 let stored=JSON.parse(game.exportSave());const storage=memory(),applied=[],requests=[],h={server:copy(stored),hook:null,readHook:null};
 const context={console,Date,Math,JSON,Promise,crypto:crypto.webcrypto,SengokuEngine:E,localStorage:memory(),sessionStorage:memory(),navigator:{onLine:true,userAgent:'test'},document:{hidden:false,addEventListener(){}},addEventListener(){},setTimeout:()=>++serial,clearTimeout(){}};context.window=context;vm.runInNewContext(source,context);
 const bridge={hasStarted:()=>true,getState:()=>game.state,getSave:()=>JSON.parse(game.exportSave()),getStoredSave:()=>copy(stored),getRoleAccess:()=>({isAdmin:false,isStaff:false,pending:false}),setRoleAccess(){},setSyncAccess(){},applyCloudSave(save,meta){applied.push(copy(meta));game=E.fromSave(save,roster);stored=JSON.parse(game.exportSave());return{ok:true};},beginUpkeepSync(){const initial=game,finish=game.beginUpkeepTracking();return()=>({...finish(),current:initial===game});}};
 const sync=context.SengokuCloudSync.create({device:{id:'credit-device',name:'test'},bridge:()=>bridge,storage,now:()=>time,hidden:()=>false,online:()=>true,setTimeout:()=>++serial,clearTimeout(){}});
 const snapshot=()=>({ok:true,user:{id:'player',isAdmin:false,isStaff:false},save:copy(h.server),revision,serverTime:new Date(time).toISOString(),writerDeviceId:writer,leaseExpiresAt:new Date(time+30000).toISOString(),writable:writer===sync.getDevice().id});
 await sync.start({id:'player',onUser(){},request:async(route,options={})=>{
  requests.push({route,...copy(options)});if(route==='/presence')return{ok:true};if(route.startsWith('/sync?')){const result=snapshot();return h.readHook?h.readHook(result):result;}
  if(route==='/sync/lease'){writer=options.data.deviceId;return snapshot();}if(route==='/sync/release'){writer=null;return snapshot();}
  if(route==='/sync'&&options.method==='PUT'){
   if(options.data.revision!==revision)throw Object.assign(Error('REVISION_CONFLICT'),{code:'REVISION_CONFLICT',status:409});
   h.server=copy(options.data.save);revision++;const result=snapshot();if(h.hook)await h.hook(result);h.server=copy(result.save);revision=result.revision;return result;
  }
  throw Error('Unexpected isolated route '+route);
 }});
 applied.length=0;
 return Object.assign(h,{sync,storage,applied,requests,get game(){return game;},read:()=>JSON.parse(game.exportSave()),mutate(fn){fn(game);stored=JSON.parse(game.exportSave());sync.notifySave();},putCount:()=>requests.filter(call=>call.method==='PUT').length});
}
let checks=0;async function test(name,run){const h=await harness();try{await run(h);checks++;console.log('PASS '+name);}finally{h.sync.stop();}}
(async()=>{
 await test('in-flight production, construction costs and army actions retain one actual credit for all five assets',async h=>{
  h.mutate(g=>{g.state.resources.gold++;});let expected;const received=amounts({gold:250,rice:30,wood:40,stone:50,magatama:60});
  h.hook=result=>{credit(result,received);h.mutate(g=>{assert(g.upgrade('farm').ok);g._advanceRealtime(3.5);g.state.worldClock.elapsedMs=3500;g.state.army.reverse();g.random();});expected=h.read().state;for(const key of KEYS)if(key==='magatama')expected.magatama+=received[key];else expected.resources[key]+=received[key];};
  assert((await h.sync.flush()).ok);assert.deepEqual(h.read().state,expected);assert(h.applied.some(meta=>meta.reason==='production-credit'&&!meta.backup));assert.deepEqual(JSON.parse(h.storage.getItem('sengoku-sync-pending-v1')).snapshot.state,expected);
  h.hook=null;assert((await h.sync.flush()).ok);assert.deepEqual(h.server.state,expected);assert.equal(h.storage.getItem('sengoku-sync-pending-v1'),null);
 });
 await test('direct canonical installation and an unchanged flush never add the receipt a second time',async h=>{
  h.mutate(g=>{g.state.resources.gold++;});const before=h.read().state.resources.gold,applies=h.applied.length;h.hook=result=>{credit(result,amounts({gold:300,magatama:20}));};
  assert((await h.sync.flush()).ok);assert.equal(h.read().state.resources.gold,before+300);assert.equal(h.read().state.magatama,1020);assert.equal(h.applied.length,applies+1);const puts=h.putCount();assert((await h.sync.flush()).unchanged);assert.equal(h.putCount(),puts);assert.equal(h.read().state.resources.gold,before+300);
 });
 await test('a repeated receipt ID in a later acknowledgement cannot add the same grant over new local spending',async h=>{
  h.mutate(g=>{g.state.resources.gold++;});h.hook=result=>{credit(result,amounts({gold:300}),'repeated-credit');};assert((await h.sync.flush()).ok);h.mutate(g=>{g.state.resources.gold-=17;});let expected;
  h.hook=result=>{result.productionCredit={id:'repeated-credit',campaignId:result.save.state.walking.campaignId,committedRevision:result.revision,amounts:amounts({gold:300})};h.mutate(g=>{g.state.resources.gold-=29;});expected=h.read().state.resources.gold;};
  assert((await h.sync.flush()).ok);assert.equal(h.read().state.resources.gold,expected);h.hook=null;await h.sync.flush();assert.equal(h.server.state.resources.gold,expected);
 });
 await test('the receipt log is retained once alongside newer gameplay logs',async h=>{
  h.mutate(g=>{g.state.resources.gold++;});const entry={turn:h.read().state.turn,text:'上皇の生産還元: 金銭 300を受け取りました。',kind:'court'};
  h.hook=result=>{credit(result,amounts({gold:300}),'logged-credit');result.productionCredit.logEntry=copy(entry);result.save.state.log.unshift(copy(entry));h.mutate(g=>{g.state.resources.gold-=19;g.state.log.unshift({turn:g.state.turn,text:'追加の普請を手配しました。',kind:'build'});});};
  assert((await h.sync.flush()).ok);assert.equal(h.read().state.log.filter(row=>row.text===entry.text).length,1);assert(h.read().state.log.some(row=>row.text==='追加の普請を手配しました。'));h.hook=null;await h.sync.flush();assert.equal(h.server.state.log.filter(row=>row.text===entry.text).length,1);
 });
 await test('a cap-clipped grant never revives discarded overflow after a later expense',async h=>{
  h.mutate(g=>{g.state.resources.gold=CAP-5;g.state.magatama=CAP-2;});let expected;
  h.hook=result=>{const received=credit(result,amounts({gold:1000,magatama:100}));assert.deepEqual(received,amounts({gold:5,magatama:2}));h.mutate(g=>{g.state.resources.gold-=100;g.state.magatama-=10;});expected={gold:CAP-100,magatama:CAP-10};};
  assert((await h.sync.flush()).ok);assert.equal(h.read().state.resources.gold,expected.gold);assert.equal(h.read().state.magatama,expected.magatama);h.hook=null;await h.sync.flush();assert.equal(h.server.state.resources.gold,expected.gold);
 });
 await test('repair material correction and production credit share one merge while a later construction survives',async h=>{
  h.mutate(g=>{g.state.turn=1;g.state.worldClock.elapsedMs=60000;g.state.castles.kiyosu.durability={version:1,current:5000,max:10000,updatedElapsedMs:60000};g.state.resources.gold++;});let expected;
  h.hook=result=>{
   const before=copy(result.save.state.repair),after={version:1,settledTurn:1,spent:{wood:50,stone:40},credit:{wood:0,stone:0},recovered:{castles:{kiyosu:1000},branches:{}}};result.save.state.repair=after;result.save.state.resources.wood-=50;result.save.state.resources.stone-=40;result.save.state.castles.kiyosu.durability.current=6000;result.repairAdjustment={version:1,committedRevision:result.revision,before,after:copy(after),resources:{wood:-50,stone:-40}};credit(result,amounts({wood:30,stone:20,magatama:1}));
   h.mutate(g=>{assert(g.upgrade('farm').ok);g.state.resources.wood+=7;});expected=copy(h.read().state.resources);expected.wood-=20;expected.stone-=20;
  };
  assert((await h.sync.flush()).ok);assert.deepEqual(h.read().state.resources,expected);assert.equal(h.read().state.magatama,1001);assert(h.read().state.jobs.some(job=>job.id==='farm'));assert.equal(h.read().state.repair.spent.wood,50);assert(!h.applied.some(meta=>meta.backup));h.hook=null;await h.sync.flush();assert.deepEqual(h.server.state.resources,expected);
 });
 await test('troop upkeep reconciliation preserves its reduction and the credited resources during a later tick',async h=>{
  const original=h.read().state.troops;h.mutate(g=>{g.state.resources.gold++;});let expected;
  h.hook=result=>{
   const state=result.save.state,before={army:state.troops,castles:Object.fromEntries(Object.entries(state.castles).filter(([,castle])=>castle.owner===state.clan).map(([id,castle])=>[id,castle.troops])),branches:{}};state.troops-=10;result.upkeepAdjustment={version:1,committedRevision:result.revision,removed:10,before,after:{...copy(before),army:state.troops},allocations:[{kind:'army',id:'army',removed:10}]};credit(result,amounts({gold:150,rice:30}));h.mutate(g=>{g._advanceRealtime(1);g.state.worldClock.elapsedMs=1000;});expected=copy(h.read().state.resources);expected.gold+=150;expected.rice+=30;
  };
  assert((await h.sync.flush()).ok);assert.equal(h.read().state.troops,original-10);assert.deepEqual(h.read().state.resources,expected);assert(!h.applied.some(meta=>meta.backup));
 });
 await test('a subsequent local campaign reset never imports an earlier campaign credit or rolls back the reset',async h=>{
  h.mutate(g=>{g.state.resources.gold++;});let expected;h.hook=result=>{credit(result,amounts({gold:300,magatama:20}));h.mutate(g=>{g.state.walking.campaignId+='-new';g.state.resources={gold:200,rice:200,wood:200,stone:200};g.state.magatama=3;});expected=h.read().state;};
  assert((await h.sync.flush()).ok);assert.deepEqual(h.read().state,expected);h.hook=null;await h.sync.flush();assert.deepEqual(h.server.state,expected);
 });
 await test('unbound or malformed credit receipts halt acknowledgement instead of applying arbitrary resources',async h=>{
  const mutations=[dto=>dto.committedRevision--,dto=>dto.campaignId='other-campaign',dto=>dto.amounts.gold=-1,dto=>dto.amounts.magatama=CAP+1,dto=>dto.amounts.wood=.5,dto=>dto.id='<script>',dto=>delete dto.amounts.stone];
  for(const mutate of mutations){
   h.mutate(g=>{g.state.resources.gold++;});let expected;h.hook=result=>{credit(result,amounts({gold:300,magatama:20}),crypto.randomUUID());mutate(result.productionCredit);h.mutate(g=>{g.state.resources.gold-=7;});expected=h.read().state.resources.gold;};
   const result=await h.sync.flush();assert.equal(result.ok,false);assert.match(result.message,/生産還元の受取記録/);assert.equal(h.read().state.resources.gold,expected);h.hook=null;assert((await h.sync.refresh()).ok);
  }
 });
 await test('a lost response recovers the committed canonical credit exactly once through normal conflict recovery',async h=>{
  h.mutate(g=>{g.state.resources.gold++;});let expected;h.hook=result=>{credit(result,amounts({gold:300,magatama:20}));h.server=copy(result.save);expected=result.save.state.resources.gold;throw Error('response lost after commit');};
  assert.equal((await h.sync.flush()).ok,false);h.hook=null;assert((await h.sync.refresh()).ok);assert.equal(h.read().state.resources.gold,expected);assert.equal(h.read().state.magatama,1020);const puts=h.putCount();assert((await h.sync.flush()).unchanged);assert.equal(h.putCount(),puts);
 });
 console.log(checks+' production-credit / real cloud coordinator scenarios passed. No live writes.');
})().catch(error=>{console.error(error);process.exitCode=1;});
