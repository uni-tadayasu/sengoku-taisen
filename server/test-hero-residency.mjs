import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const H=globalThis.SengokuHero;
const current=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const startBody=(h,p,castleId='himeji')=>({deviceId:p.deviceId,revision:row(h,p).revision,requestId:crypto.randomUUID(),castleId,mode:'lord',clan:'織田家',difficulty:'normal'});
const start=async(h,p,body,expected=200)=>(await h.api('/castles/residency/start',post(p,body,expected))).data;
function engine(snapshot){return GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isAdmin:snapshot.user.isAdmin,isSecondaryOperator:snapshot.user.isSecondaryOperator,isSento:snapshot.user.isSento,isStaff:snapshot.user.isStaff,isDeputy:snapshot.user.isDeputy,staffBase:snapshot.staffBase,maintenanceAuthority:snapshot.maintenanceAuthority,courtEstateProjection:snapshot.courtEstateProjection});}
async function mutate(h,p,run){const snapshot=await current(h,p),game=engine(snapshot);run(game);return(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snapshot.revision,save:game.exportSnapshot()}})).data;}
async function trainedHero(h,p,surface='field'){
 return mutate(h,p,g=>{
  assert(g.createHero({name:'千代の守人',palette:'jade',face:3}).ok);
  assert(g.trainHero().ok);assert(g.careHero().ok);
  assert(g.buyHeroEquipment('weapon_02').ok);assert(g.equipHeroEquipment('weapon_02').ok);
  for(const slot of H.slots)assert(g.upgradeHeroEquipment(slot).ok);
  assert(g.deployHero(surface,'inuyama').ok);
 });
}
const returned=hero=>({...structuredClone(hero),deployment:null});
let scenarios=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Hero residency tests must not contact production');};
try{
 await scope('a registered new campaign preserves the single trained hero and all gear while cancelling the old deployment',async h=>{
  const p=await fixture(h,'育成を引き継ぐ領主',{startCastle:'kiyosu'}),before=await trainedHero(h,p),request=startBody(h,p);
  const results=await Promise.all([start(h,p,request),start(h,p,request)]);
  assert.deepEqual(results.map(r=>r.admission.idempotent).sort(),[false,true]);
  for(const result of results){
   assert.deepEqual(result.save.state.hero,returned(before.save.state.hero));
   assert.notEqual(result.save.state.walking.campaignId,before.save.state.walking.campaignId);
   assert.equal(result.save.state.home,'himeji');
   assert.equal(engine(result).createHero({name:'二人目'}).code,'HERO_ALREADY_CREATED');
  }
  assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM castle_residency_requests WHERE actor_id=?').get(p.user.id).n,1);
  const latest=await mutate(h,p,g=>assert(g.trainHero().ok));
  const replay=await start(h,p,request);assert(replay.admission.idempotent);assert.deepEqual(replay.save.state.hero,latest.save.state.hero);
  assert.equal(row(h,p).revision,latest.revision);
 });
 await scope('legacy accounts stay optional and request fields cannot replace a hero or forge an imperial role',async h=>{
  const p=await fixture(h,'未作成の領主',{startCastle:'kiyosu'});
  const initial=await start(h,p,startBody(h,p));assert.equal(initial.save.state.hero,undefined);
  await trainedHero(h,p,'map');const before=row(h,p).save_json,request=startBody(h,p,'inuyama');
  for(const extra of [{hero:H.create({name:'偽の分身'},'joko').hero},{role:'joko'},{isSecondaryOperator:true},{save:{state:{hero:H.create({name:'上書き'},'joko').hero}}}]){
   assert.equal((await start(h,p,{...request,...extra},400)).error.code,'INVALID_INPUT');assert.equal(row(h,p).save_json,before);
  }
  assert.equal((await start(h,p,{...request,revision:request.revision-1},409)).error.code,'REVISION_CONFLICT');assert.equal(row(h,p).save_json,before);
 });
 await scope('a former imperial hero is reconciled to the authenticated role and current imperial accounts cannot restart normally',async h=>{
  const admin=await fixture(h,'再入城を管理する運営',{admin:true}),p=await fixture(h,'元上皇の領主',{startCastle:'kiyosu'});
  await trainedHero(h,p);
  updateSave(h,p,s=>{s.hero.inventory.kusanagi=7;s.hero.equipment.weapon='kusanagi';s.hero.role='joko';s.isSecondaryOperator=true;});
  const previous=save(h,p).state.hero,result=await start(h,p,startBody(h,p));
  const expected=H.applyRole(returned(previous),'samurai');delete expected.role;
  assert.deepEqual(result.save.state.hero,expected);assert.equal(engine(result).getHeroStatus().role,'samurai');assert(!Object.hasOwn(result.save.state.hero.inventory,'kusanagi'));
  const directory=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
  await h.api('/admin/secondary-operator',post(admin,{targetPlayerId:p.user.id,action:'appoint',requestId:crypto.randomUUID(),expectedRevision:directory.revision}));
  const appointed=await current(h,p),stored=row(h,p).save_json;
  assert.equal(engine(appointed).getHeroStatus().role,'joko');
  assert.equal((await start(h,p,startBody(h,p,'inuyama'),403)).error.code,'RESIDENCY_PROTECTED');assert.equal(row(h,p).save_json,stored);
 });
 await scope('expelled-account readmission preserves the archived hero but cannot resume or collect its old patrol',async h=>{
  const admin=await fixture(h,'帰参を管理する運営',{admin:true}),p=await fixture(h,'帰参する領主',{startCastle:'kiyosu'}),before=await trainedHero(h,p,'map');
  const details=(await h.api('/admin/moderation/target?playerId='+p.user.id,{token:admin.token})).data;
  await h.api('/admin/moderation/expel',post(admin,{targetPlayerId:p.user.id,requestId:crypto.randomUUID(),reason:'再入城時の育成引継ぎを検証する',expectedRevision:details.expulsion.revision,expectedCastleId:details.expulsion.castleId,expectedLordEpoch:details.expulsion.lordEpoch}));
  assert.equal(row(h,p).save_json,null);
  await current(h,p);const request=startBody(h,p),result=await start(h,p,request);
  assert.deepEqual(result.save.state.hero,returned(before.save.state.hero));assert.equal(result.expulsion.pending,false);
  assert.equal(engine(result).recallHero().ok,false);assert.equal(engine(result).createHero({name:'新しい分身'}).code,'HERO_ALREADY_CREATED');
  assert.equal(h.sql.prepare('SELECT source_save_json FROM player_expulsions WHERE user_id=?').get(p.user.id).source_save_json,null);
  assert.deepEqual((await start(h,p,request)).save.state.hero,result.save.state.hero);
 });
}finally{globalThis.fetch=originalFetch;}
console.log(JSON.stringify({ok:true,scenarios,calls,externalRequests:0}));
