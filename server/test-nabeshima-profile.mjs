import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {post,row,save,fixture,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {NABESHIMA_PLAYER_ID} from './nabeshima.js';
const A=globalThis.SENGOKU_DATA.nabeshimaAssets,H=globalThis.SengokuHero;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Nabeshima tests must not contact production');};
const migration=readFileSync(new URL('./drizzle/0091_nabeshima_profile.sql',import.meta.url),'utf8');
let passed=0;
async function scope(name,run){const h=harness();try{await run(h);passed++;console.log('PASS '+name);}finally{h.close();}}
async function target(h,{hero=true}={}){
 const uuid=crypto.randomUUID;let first=true;crypto.randomUUID=()=>first?(first=false,'44b23bb6-2a20-4502-a4cc-5a3e58f37e30'):uuid.call(crypto);
 let p;try{p=await h.session('鍋島','島津家');}finally{crypto.randomUUID=uuid;}
 assert.equal(p.user.id,NABESHIMA_PLAYER_ID);p.deviceId='nabeshima-local-device';
 const snap=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
 const game=new GameEngine({officers:GAME_OFFICERS,clan:'島津家',startCastle:'saga',seed:912});game.applyWorldClock(snap.clock);
 game.state.resources.gold=123456;game.state.troops=24680;game.state.castles.saga.troops=3210;game.state.castles.hirado.owner=game.state.clan;
 if(hero){game.createHero({name:'元の育成武将',palette:'jade'});game.state.hero.xp=240;game.state.hero.hp=97;game.state.hero.inventory.head_01=2;}
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snap.revision,save:game.exportSnapshot()}});
 // The deployment encounters this same legacy campaign, not a fresh game.
 const legacy=game.exportSnapshot();h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(legacy),p.user.id);
 h.sql.prepare("UPDATE users SET clan='島津家' WHERE id=?").run(p.user.id);
 return{p,legacy};
}
async function snapshot(h,p){return(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;}
function engine(snap){return GameEngine.fromSave(snap.save,GAME_OFFICERS,{isNabeshima:snap.user.isNabeshima,isAdmin:snap.user.isAdmin,isStaff:snap.user.isStaff,isDeputy:snap.user.isDeputy,maintenanceAuthority:snap.maintenanceAuthority,courtEstateProjection:snap.courtEstateProjection});}
async function write(h,p,snap,value,expected=200){return(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snap.revision,save:value},expected})).data;}
try{
 await scope('deployment updates only the verified Saga account and immediately projects the requested public profile',async h=>{
  const {p,legacy}=await target(h),other=await fixture(h,'鍋島の知人',{startCastle:'inuyama'}),before=row(h,p).save_json,otherBefore=row(h,other).save_json;
  h.sql.exec(migration);assert.equal(h.sql.prepare('SELECT clan FROM users WHERE id=?').get(p.user.id).clan,'鍋島家');
  assert.equal(row(h,p).save_json,before);assert.equal(row(h,other).save_json,otherBefore);
  const profile=(await h.api('/players/'+p.user.id+'/profile')).data.player;
  assert.equal(profile.clan,'鍋島家');assert.equal(profile.homeCastleId,'saga');assert.equal(profile.homeCastleOwnerId,p.user.id);
  assert.deepEqual(profile.commander,{officerId:A.officerId,name:'鍋島直茂',rank:'U',nabeshimaExclusive:true});
  assert.deepEqual(profile.cityHonors.map(value=>value.id),['nabeshima']);assert(!profile.isAdmin&&!profile.isStaff);
  const directory=(await h.api('/players?q='+encodeURIComponent('鍋島'))).data.players;
  assert.equal(directory.find(r=>r.id===p.user.id).clan,'鍋島家');assert.deepEqual(directory.find(r=>r.id===p.user.id).cityHonors.map(value=>value.id),['nabeshima']);assert.deepEqual(directory.find(r=>r.id===other.user.id).cityHonors.map(value=>value.id),['castle_lord']);
  const snap=await snapshot(h,p);assert(snap.user.isNabeshima&&snap.entitlements.nabeshima);assert(!snap.user.canAdminAll&&!snap.user.isAdmin&&!snap.user.isStaff&&!snap.user.isDeputy);
  assert.deepEqual(snap.user.cityHonors.map(value=>value.id),['nabeshima']);
  assert.equal(snap.save.state.army[0],A.officerId);assert.equal(snap.save.state.nabeshimaProfileVersion,1);
  assert.deepEqual(snap.save.state.resources,legacy.state.resources);assert.equal(snap.save.state.troops,legacy.state.troops);
  assert.deepEqual(snap.save.state.hero,legacy.state.hero);assert.equal(snap.save.state.castles.saga.troops,3210);
  assert.equal(save(h,p).state.clan,'鍋島家');assert.equal(save(h,p).state.nabeshimaProfileVersion,1);
  const repeat=await snapshot(h,p);assert.equal(repeat.revision,snap.revision);assert.deepEqual(repeat.save,snap.save);
 });
 await scope('the personal crest replaces ordinary and metropolitan badges without changing other holders or saves',async h=>{
  const {p}=await target(h);await snapshot(h,p);
  const other=await fixture(h,'都市の紋章を保つ領主',{startCastle:'inuyama',holdings:['nagoya']});
  updateSave(h,p,state=>{state.castles.nagoya.owner=state.clan;});
  await h.api('/chat',post(p,{channel:'world',text:'佐賀城からの挨拶'}));
  const before=row(h,p).save_json,otherBefore=row(h,other).save_json;
  const profile=(await h.api('/players/'+p.user.id+'/profile')).data.player;
  assert.deepEqual(profile.cityHonors.map(value=>value.id),['nabeshima']);
  const peer=(await h.api('/players/'+other.user.id+'/profile')).data.player;
  assert.deepEqual(peer.cityHonors.map(value=>value.id),['nagoya','castle_lord']);
  const chat=(await h.api('/chat?channel=world',{token:other.token})).data.messages.find(message=>message.userId===p.user.id);
  assert(chat);assert.deepEqual(chat.cityHonors.map(value=>value.id),['nabeshima']);
  const targets=(await h.api('/field')).data.targets.filter(person=>person.playerId===p.user.id);
  assert(targets.length);for(const person of targets)assert.deepEqual(person.cityHonors.map(value=>value.id),['nabeshima']);
  assert.equal(row(h,p).save_json,before);assert.equal(row(h,other).save_json,otherBefore);
  assert.equal(save(h,p).state.castles.nagoya.owner,'鍋島家');
 });
 await scope('manual formations and growth persist while old clients cannot erase the companion or restore the old house',async h=>{
  const {p}=await target(h);let snap=await snapshot(h,p);const g=engine(snap);g.assignArmy(g.state.army.slice().reverse());
  snap=await write(h,p,snap,g.exportSnapshot());const formation=snap.save.state.army.slice(),companion=structuredClone(snap.save.state.hero);
  const current=await snapshot(h,p);assert.deepEqual(current.save.state.army,formation);
  const old=structuredClone(current.save);delete old.state.nabeshimaProfileVersion;delete old.state.hero;old.state.clan='島津家';for(const castle of Object.values(old.state.castles))if(castle.owner==='鍋島家')castle.owner='島津家';
  old.state.officerVariants=old.state.officerVariants.filter(v=>v!==A.officerId+':U');old.state.officerVariants.push(A.officerId+':SSS');
  const restored=await write(h,p,current,old);assert.equal(restored.save.state.clan,'鍋島家');assert.deepEqual(restored.save.state.army,formation);
  assert.deepEqual(restored.save.state.hero,companion);assert.equal(restored.save.state.officerVariants.filter(v=>v===A.officerId+':U').length,1);
  h.sql.prepare("UPDATE users SET name='鍋島改名',name_key='鍋島改名' WHERE id=?").run(p.user.id);
  assert((await snapshot(h,p)).user.isNabeshima);
 });
 await scope('a first companion appears once and public field avatars use the verified Nabeshima model',async h=>{
  const {p}=await target(h,{hero:false}),snap=await snapshot(h,p),g=engine(snap);
  assert.equal(g.state.hero.name,'鍋島直茂');assert.equal(g.getHeroStatus().role,'nabeshima');assert(g.deployHero('field','saga').ok);
  const deployed=await write(h,p,snap,g.exportSnapshot());assert.equal(deployed.save.state.hero.name,'鍋島直茂');
  for(const route of ['/field?limit=100','/field?view=owners&limit=100']){
   const result=(await h.api(route,{token:p.token})).data,hero=result.heroes.find(r=>r.playerId===p.user.id)?.hero;
   assert(hero);assert.equal(hero.role,'samurai');assert.equal(hero.modelKind,'nabeshima');assert(!Object.hasOwn(hero,'inventory'));
  }
  assert.deepEqual((await snapshot(h,p)).save.state.hero,deployed.save.state.hero);
 });
 await scope('the authenticated personal house can start a new campaign and keep growth without a fixed Saga residence',async h=>{
  const {p}=await target(h);let snap=await snapshot(h,p),hero=structuredClone(snap.save.state.hero);
  const body={deviceId:p.deviceId,revision:snap.revision,requestId:crypto.randomUUID(),castleId:'saga',mode:'lord',clan:'鍋島家',difficulty:'normal'};
  snap=(await h.api('/castles/residency/start',post(p,body))).data;
  assert.equal(snap.save.state.home,'saga');assert.equal(snap.save.state.clan,'鍋島家');assert.equal(snap.save.state.army[0],A.officerId);assert.deepEqual(snap.save.state.hero,hero);
  snap=(await h.api('/castles/residency/start',post(p,{...body,revision:snap.revision,requestId:crypto.randomUUID(),castleId:'inuyama'}))).data;
  assert.equal(snap.save.state.home,'inuyama');assert.equal(snap.save.state.cycle.home,'inuyama');assert.equal(snap.save.state.clan,'鍋島家');assert.deepEqual(snap.save.state.hero,hero);
  const other=await fixture(h,'家名を真似る領主',{startCastle:'saga'}),otherSnap=await snapshot(h,other);
  const denied=(await h.api('/castles/residency/start',post(other,{...body,deviceId:other.deviceId,revision:otherSnap.revision,requestId:crypto.randomUUID()},400))).data;
  assert.equal(denied.error.code,'INVALID_INPUT');
 });
 await scope('lookalike names and forged save flags cannot obtain the personal profile or new permissions',async h=>{
  const p=await fixture(h,'鍋島',{startCastle:'saga'}),snap=await snapshot(h,p),raw=structuredClone(snap.save);
  raw.state.isNabeshima=true;raw.state.nabeshimaProfileVersion=1;raw.state.hero=H.create({name:'偽の鍋島'},'samurai').hero;raw.state.hero.role='nabeshima';
  const result=await write(h,p,snap,raw);assert.equal(result.user.isNabeshima,false);assert.equal(result.entitlements.nabeshima,false);
  assert.equal(result.save.state.nabeshimaProfileVersion,undefined);assert(!result.user.cityHonors.some(r=>r.id==='nabeshima'));
  const special=structuredClone(result.save);special.state.clan='鍋島家';for(const castle of Object.values(special.state.castles))if(castle.owner===result.save.state.clan)castle.owner='鍋島家';
  assert.equal((await write(h,p,result,special,403)).error.code,'PERSONAL_HOUSE_REQUIRED');
  assert.equal((await h.api('/session',{method:'POST',body:{name:'別の鍋島',clan:'鍋島家'},expected:403})).data.error.code,'PERSONAL_HOUSE_REQUIRED');
  h.sql.exec(migration);assert.notEqual(h.sql.prepare('SELECT clan FROM users WHERE id=?').get(p.user.id).clan,'鍋島家');
 });
}finally{globalThis.fetch=originalFetch;}
console.log('PASS Nabeshima server: '+passed+' scenarios');
