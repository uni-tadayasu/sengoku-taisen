import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const H=globalThis.SengokuHero,clone=value=>structuredClone(value);
const current=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const status=async(h,p)=>(await h.api('/branches?deviceId='+p.deviceId,{token:p.token})).data;
const engine=s=>GameEngine.fromSave(s.save,GAME_OFFICERS,{isAdmin:s.user.isAdmin,isStaff:s.user.isStaff,isDeputy:s.user.isDeputy,isSecondaryOperator:s.user.isSecondaryOperator,isSento:s.user.isSento,staffBase:s.staffBase,maintenanceAuthority:s.maintenanceAuthority,courtEstateProjection:s.courtEstateProjection});
const write=async(h,p,value,expected=200)=>(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:value},expected})).data;
const mutate=async(h,p,action)=>{const game=engine(await current(h,p));const result=action(game);assert(result.ok,result.message);return write(h,p,game.exportSnapshot());};
const receipts=(h,p)=>h.sql.prepare('SELECT * FROM branch_deployment_requests WHERE actor_id=? ORDER BY request_id').all(p.user.id);
const movement=(h,p)=>h.sql.prepare('SELECT * FROM troop_transfer_states WHERE actor_id=? AND campaign_id=?').get(p.user.id,save(h,p).state.walking.campaignId);
const stable=(h,p)=>clone({row:row(h,p),movement:movement(h,p),receipts:receipts(h,p)});
const total=s=>s.troops+(s.hero?.troops||0);
async function player(h,name,options={}){const p=await fixture(h,name,options);await mutate(h,p,g=>g.createHero({name:'千代丸'}));return p;}
async function transferBody(h,p,{from='army',to='hero',troops=1000,...extra}={}){
 const s=await status(h,p);
 return{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:s.revision,campaignId:s.campaignId,sequence:s.sequence,from,to,troops,expectedHeroTroops:s.save.state.hero?.troops||0,...extra};
}
const transfer=async(h,p,body,expected=200)=>(await h.api('/branches/transfer-troops',post(p,body||await transferBody(h,p),expected))).data;
let scenarios=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Hero troop checks must stay local');};
try{
 await scope('formation transfers debit the army once and safely replay their immutable receipt',async h=>{
  const p=await player(h,'兵を率いる領主'),before=save(h,p),request=await transferBody(h,p,{troops:1200});
  const accepted=await transfer(h,p,request),state=accepted.save.state;
  assert.equal(state.troops,before.state.troops-1200);assert.equal(state.hero.troops,1200);assert.equal(total(state),total(before.state));assert.equal(state.hero.revision,before.state.hero.revision+1);
  assert.equal(state.troopTransferSequence,1);assert.equal(movement(h,p).sequence,1);assert.equal(receipts(h,p).length,1);
  const committed=stable(h,p),retry=await transfer(h,p,{...request,deviceId:'old-device',expectedRevision:0});assert(retry.idempotent);assert.deepEqual(stable(h,p),committed);
  const returned=await transfer(h,p,await transferBody(h,p,{from:'hero',to:'army',troops:500}));
  assert.equal(returned.save.state.hero.troops,700);assert.equal(returned.save.state.troops,before.state.troops-700);assert.equal(total(returned.save.state),total(before.state));
  assert.equal((await h.api('/config')).data.features.characterTroopFormations,true);
 });

 await scope('invalid and changed formations cannot partially move soldiers',async h=>{
  const p=await player(h,'編成の検証'),request=await transferBody(h,p),before=stable(h,p);
  for(const extra of [{troops:-1},{troops:1.5},{troops:100000001},{expectedHeroTroops:-1},{expectedHeroTroops:1.5},{expectedHeroTroops:100000001},{from:'army',to:'castle:kiyosu',expectedHeroTroops:0}])await transfer(h,p,{...request,...extra},400);
  for(const extra of [{troops:10001},{from:'castle:kiyosu',to:'hero',troops:1},{from:'hero',to:'castle:kiyosu',troops:1}])await transfer(h,p,{...request,...extra},409);
  assert.equal((await transfer(h,p,{...request,expectedHeroTroops:1},409)).error.code,'HERO_FORMATION_CHANGED');assert.deepEqual(stable(h,p),before);
  await transfer(h,p,request);await mutate(h,p,g=>g.deployHero('field','inuyama'));
  const deployed=stable(h,p);await transfer(h,p,await transferBody(h,p,{troops:1}),409);await transfer(h,p,await transferBody(h,p,{from:'hero',to:'army',troops:1}),409);assert.deepEqual(stable(h,p),deployed);
 });

 await scope('legacy uploads preserve the canonical troop pool and explicit edits cannot mint or erase soldiers',async h=>{
  const p=await player(h,'旧端末の編成'),old=save(h,p);await transfer(h,p,await transferBody(h,p,{troops:1200}));
  const committed=stable(h,p);await write(h,p,old,409);assert.deepEqual(stable(h,p),committed);
  const cached=clone(save(h,p));delete cached.state.hero.troops;
  const retained=await write(h,p,cached);assert.equal(retained.save.state.hero.troops,1200);assert.equal(retained.save.state.troops,8800);
  const missing=clone(retained.save);delete missing.state.hero;assert.equal((await write(h,p,missing)).save.state.hero.troops,1200);
  for(const amount of [0,1199,1201,100000000]){
   const forged=clone(save(h,p));forged.state.hero.troops=amount;forged.state.troops=0;
   const before=stable(h,p);assert.equal((await write(h,p,forged,409)).error.code,'HERO_TROOPS_CHANGED');assert.deepEqual(stable(h,p),before);
  }
  const full=clone(save(h,p));delete full.state.hero.troops;full.state.troops=GameEngine.ASSET_CAP;
  const before=stable(h,p);assert.equal((await write(h,p,full,409)).error.code,'HERO_TROOP_CAPACITY');assert.deepEqual(stable(h,p),before);
 });

 await scope('first imports and a newly created character cannot introduce unbacked formation troops',async h=>{
  const p=await h.session('編成付き初回取込');p.deviceId='initial-hero-device';
  const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
  const game=new GameEngine({officers:GAME_OFFICERS,seed:42});game.applyWorldClock(lease.clock);assert(game.createHero({name:'初陣'}).ok);game.state.hero.troops=100;game.state.troops-=100;
  const result=await write(h,p,game.exportSnapshot(),409);assert.equal(result.error.code,'HERO_TROOP_IMPORT_RECALL_REQUIRED');assert.equal(row(h,p).save_json,null);
  game.state.troops+=game.state.hero.troops;game.state.hero.troops=0;
  assert.equal((await write(h,p,game.exportSnapshot())).save.state.hero.troops,0);
  const ordinary=await fixture(h,'未編成の新キャラ'),g=engine(await current(h,ordinary));g.createHero({name:'若武者'});g.state.hero.troops=100;g.state.troops-=100;
  assert.equal((await write(h,ordinary,g.exportSnapshot(),409)).error.code,'HERO_TROOPS_CHANGED');
 });

 await scope('patrol and normal return retain the formation and bulk map recall returns it exactly once',async h=>{
  const p=await player(h,'隊を連れた巡察');await transfer(h,p,await transferBody(h,p,{troops:1000}));
  updateSave(h,p,s=>{for(const castle of Object.values(s.castles))if(castle.owner===s.clan)castle.troops=0;});
  await mutate(h,p,g=>g.deployHero('field','inuyama'));
  for(const route of ['/field?limit=100','/field?view=owners&limit=100']){
   const feed=(await h.api(route,{token:p.token})).data,hero=feed.heroes.find(item=>item.playerId===p.user.id).hero;
   assert.equal(hero.troops,1000);assert.equal(hero.deployment.castleId,'inuyama');
  }
  const returned=await mutate(h,p,g=>g.recallHero());assert.equal(returned.save.state.hero.troops,1000);assert.equal(returned.save.state.troops,9000);
  await mutate(h,p,g=>g.deployHero('map','inuyama'));
  const s=await status(h,p),quote=s.mapTroopRecall;assert(quote.ok);assert.equal(quote.totalTroops,1000);
  const request={requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:s.revision,campaignId:s.campaignId,sequence:s.sequence,homeCastleId:s.save.state.home,confirmationKey:quote.confirmationKey};
  const result=(await h.api('/branches/recall-all-map-troops',post(p,request))).data;
  assert.equal(result.save.state.troops,10000);assert.equal(result.save.state.hero.troops,0);assert.equal(result.save.state.hero.deployment,null);
  const committed=stable(h,p);assert((await h.api('/branches/recall-all-map-troops',post(p,request))).data.idempotent);assert.deepEqual(stable(h,p),committed);
 });

 await scope('Muramasa includes assigned soldiers and prevents stale saves from undoing their casualties',async h=>{
  const owner=await player(h,'村正を使う領主',{admin:true}),p=await player(h,'護衛兵の領主');
  await transfer(h,p,await transferBody(h,p,{troops:8000}));await mutate(h,p,g=>g.deployHero('field','inuyama'));
  updateSave(h,p,s=>{s.troops=0;for(const castle of Object.values(s.castles))if(castle.owner===s.clan)castle.troops=0;});
  const old=save(h,p),beforeRevision=old.state.hero.revision,request={requestId:crypto.randomUUID(),deviceId:owner.deviceId,expectedRevision:row(h,owner).revision,targetPlayerId:p.user.id};
  const cast=(await h.api('/edo/muramasa',post(owner,request))).data;
  assert.deepEqual([cast.muramasa.troopsBefore,cast.muramasa.removedTroops,cast.muramasa.troopsAfter],[8000,2000,6000]);
  assert.equal(save(h,p).state.hero.troops,6000);assert.equal(save(h,p).state.hero.revision,beforeRevision+1);assert.equal(save(h,p).state.troopTransferSequence,movement(h,p).sequence);
  const after=stable(h,p);assert((await h.api('/edo/muramasa',post(owner,request))).data.muramasa.idempotent);assert.deepEqual(stable(h,p),after);
  await write(h,p,old,409);assert.deepEqual(stable(h,p),after);
  const legacy=clone(save(h,p));delete legacy.state.hero.troops;assert.equal((await write(h,p,legacy)).save.state.hero.troops,6000);
 });

 for(const legacy of [false,true])await scope((legacy?'missing-receipt':'modern')+' monthly upkeep reduces hero troops once with an auditable adjustment',async h=>{
  const p=await player(h,'護衛兵の維持費'+legacy);
  updateSave(h,p,s=>{s.troops=0;s.hero.troops=25000;s.resources.rice=0;s.buildings.market=32;s.buildings.farm=1;for(const castle of Object.values(s.castles))if(castle.owner===s.clan)castle.troops=0;});
  const prior=await current(h,p);h.now+=(Math.floor(prior.clock.elapsedMs/60000)+1)*60000-prior.clock.elapsedMs;
  const snap=await current(h,p),game=engine(snap),advanced=game.applyWorldClock(snap.clock,{maxSeconds:86400,rebalanceTroops:!legacy});assert(advanced.ok&&!advanced.pending);
  const outgoing=game.exportSnapshot();if(legacy)delete outgoing.state.upkeep;
  const result=await write(h,p,outgoing);assert(result.save.state.hero.troops<25000);assert(result.save.state.upkeep.heroReductions>0);
  assert.equal(result.upkeepAdjustment.before.hero,25000);assert.equal(result.upkeepAdjustment.after.hero,result.save.state.hero.troops);assert(result.upkeepAdjustment.allocations.some(item=>item.kind==='hero'&&item.id==='hero'));
  const next=await write(h,p,result.save);assert.equal(next.save.state.hero.troops,result.save.state.hero.troops);assert.deepEqual(next.save.state.upkeep,result.save.state.upkeep);assert(!next.upkeepAdjustment);
  const forged=clone(next.save);forged.state.hero.troops--;forged.state.upkeep.heroReductions++;
  const before=stable(h,p);assert.equal((await write(h,p,forged,409)).error.code,'HERO_TROOPS_CHANGED');assert.deepEqual(stable(h,p),before);
 });

 await scope('a client that omits assigned troops cannot advance time without their upkeep',async h=>{
  const p=await player(h,'旧版の維持費');await transfer(h,p,await transferBody(h,p,{troops:1000}));
  const before=await current(h,p);h.now+=1000;
  const snapshot=await current(h,p),game=engine(snapshot);assert(game.applyWorldClock(snapshot.clock).ok);
  const outgoing=game.exportSnapshot();delete outgoing.state.hero.troops;
  const prior=stable(h,p);assert.equal((await write(h,p,outgoing,409)).error.code,'HERO_TROOPS_REFRESH_REQUIRED');assert.deepEqual(stable(h,p),prior);
  assert.equal((await write(h,p,game.exportSnapshot())).save.state.hero.troops,before.save.state.hero.troops);
 });

 await scope('a new campaign carries the trained character without carrying its former troop stock',async h=>{
  const p=await player(h,'編成部隊の引継ぎ',{startCastle:'kiyosu'});await mutate(h,p,g=>g.trainHero());await transfer(h,p,await transferBody(h,p,{troops:1200}));await mutate(h,p,g=>g.deployHero('field','inuyama'));
  const before=save(h,p),request={deviceId:p.deviceId,revision:row(h,p).revision,requestId:crypto.randomUUID(),castleId:'himeji',mode:'lord',clan:'織田家',difficulty:'normal'};
  const result=(await h.api('/castles/residency/start',post(p,request))).data;
  assert.notEqual(result.save.state.walking.campaignId,before.state.walking.campaignId);
  assert.deepEqual(result.save.state.hero,{...before.state.hero,deployment:null,troops:0});
  assert.equal(result.save.state.troops,3400);assert.equal(result.save.state.home,'himeji');
  const repeated=(await h.api('/castles/residency/start',post(p,request))).data;assert(repeated.admission.idempotent);assert.equal(repeated.save.state.hero.troops,0);
 });

 await scope('competing formation requests and failed writes preserve every stock and receipt atomically',async h=>{
  const p=await player(h,'競合する部隊'),request=await transferBody(h,p),other={...request,requestId:crypto.randomUUID(),troops:2000};
  h.beforeBatch=async statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;await transfer(h,p,other);};
  await transfer(h,p,request,409);assert.equal(save(h,p).state.hero.troops,2000);assert.equal(save(h,p).state.troops,8000);assert.equal(receipts(h,p).length,1);
  const next=await transferBody(h,p,{troops:1000}),before=stable(h,p);
  h.beforeBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_hero_troop_fixture SET value=1'));};
  await transfer(h,p,next,500);assert.deepEqual(stable(h,p),before);
  await transfer(h,p,next);assert.equal(save(h,p).state.hero.troops,3000);assert.equal(total(save(h,p).state),10000);
 });
}finally{globalThis.fetch=network;}
console.log(JSON.stringify({ok:true,scenarios,calls,externalRequests:0}));
