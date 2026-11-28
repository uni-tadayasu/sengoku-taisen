import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,appoint} from './test-court-support.mjs';

const BASE=Date.UTC(2026,10,29,3),TTL=90000;
const SILENT={active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null};
const run=(h,sql,...args)=>h.sql.prepare(sql).run(...args);
const one=(h,sql,...args)=>h.sql.prepare(sql).get(...args);
const read=async h=>(await h.api('/music')).data.cloisteredMusic;
const presence=(h,p,online=true,deviceId='music-device')=>h.api('/presence',post(p,{online,deviceId,deviceName:'非公開の端末名'}));
let checks=0,calls=0,networkCalls=0,maxBindings=0;
const network=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('Music tests cannot contact real services');};
async function scope(name,fn){const h=harness();h.now=BASE;const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function retire(h){
 const p=await h.session('試験の法皇'),successor=await h.session('試験の後継者'),term=crypto.randomUUID();
 run(h,'INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)',p.user.id,crypto.randomUUID(),successor.user.id,'isolated-music-fixture',term,crypto.randomUUID(),'{}',h.now);
 run(h,'INSERT INTO court_retired_emperors VALUES(?,?,?,?)',p.user.id,term,successor.user.id,h.now);p.term=term;return p;
}
async function ordain(h,p){
 const d=(await h.api('/court/retirement',{token:p.token})).data.retirement;
 await h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:d.revision,successionId:d.successionId,confirmed:true}));return p;
}
async function active(h){const p=await retire(h);await ordain(h,p);await presence(h,p);assert.equal((await read(h)).active,true);return p;}
const expected=(h,p,started=BASE)=>({active:true,trackId:'cloistered-emperor',title:'法皇院政',holder:{id:p.user.id,name:p.user.name},startedAt:new Date(started).toISOString(),expiresAt:new Date(h.now+TTL).toISOString()});

try{
 await scope('anonymous initial music and feature discovery preserve the existing public contract',async h=>{
  const config=(await h.api('/config')).data;assert.equal(config.features.cloisteredEmperorMusic,true);assert.deepEqual(config.cloisteredMusic,SILENT);assert.deepEqual(await read(h),SILENT);
  assert.deepEqual((await h.api('/music',{headers:{Authorization:'Bearer invalid-fixture'}})).data.cloisteredMusic,SILENT);
  await h.api('/music',{origin:'https://www.kasai-solutions-inc.com.attacker.invalid',expected:403});
  await h.api('/presence',{method:'POST',body:{online:true,deviceId:'forged-device'},expected:401});
 });
 await scope('only a currently ordained holder with authenticated online presence activates the track',async h=>{
  const ordinary=await h.session('法皇と名乗る一般領主');await presence(h,ordinary);assert.deepEqual(await read(h),SILENT);
  const p=await retire(h);await presence(h,p);assert.deepEqual(await read(h),SILENT);await presence(h,p,false);await ordain(h,p);assert.deepEqual(await read(h),SILENT);
  await presence(h,p);const music=await read(h);assert.deepEqual(music,expected(h,p));assert.deepEqual((await h.api('/config')).data.cloisteredMusic,music);
  const text=JSON.stringify(music);for(const privateValue of [p.token,p.term,'非公開の端末名','music-device',h.env.SENGOKU_ADMIN_KEY])assert(!text.includes(privateValue));
 });
 await scope('heartbeat and reconnect extend expiry without restarting the shared playback phase',async h=>{
  const p=await active(h),first=await read(h);h.now+=5000;await presence(h,p);assert.deepEqual(await read(h),expected(h,p));assert.equal((await read(h)).startedAt,first.startedAt);
  h.now+=5000;await presence(h,p,false);assert.deepEqual(await read(h),SILENT);h.now+=5000;await presence(h,p);assert.deepEqual(await read(h),expected(h,p));
 });
 await scope('one online device keeps the holder active when another device leaves',async h=>{
  const p=await active(h);h.now+=1000;await presence(h,p,true,'second-device');h.now+=1000;await presence(h,p,false);const music=await read(h);assert.equal(music.active,true);assert.equal(Date.parse(music.expiresAt),h.now-1000+TTL);
  await presence(h,p,false,'second-device');assert.deepEqual(await read(h),SILENT);
 });
 await scope('presence expires exactly at ninety seconds despite unrelated authenticated API activity',async h=>{
  const p=await active(h);h.now+=TTL-1;assert.equal((await read(h)).active,true);h.now++;await h.api('/me',{token:p.token});assert.equal(one(h,'SELECT last_seen FROM users WHERE id=?',p.user.id).last_seen,h.now);assert.deepEqual(await read(h),SILENT);
 });
 await scope('future, malformed, fractional and stale presence cannot prolong the programme',async h=>{
  const p=await active(h);for(const time of [h.now+1,h.now+86400000,h.now-0.5,h.now-TTL,-1,'invalid']){run(h,'UPDATE player_presence SET last_seen=? WHERE user_id=?',time,p.user.id);assert.deepEqual(await read(h),SILENT,'presence '+time);}
  await presence(h,p);assert.equal((await read(h)).active,true);run(h,'DELETE FROM player_presence WHERE user_id=?',p.user.id);assert.deepEqual(await read(h),SILENT);
 });
 await scope('future or inconsistent retirement and ordination times stay inactive',async h=>{
  const p=await active(h);run(h,'UPDATE court_cloistered_emperors SET ordained_at=? WHERE user_id=?',h.now+1,p.user.id);assert.deepEqual(await read(h),SILENT);
  run(h,'UPDATE court_cloistered_emperors SET ordained_at=? WHERE user_id=?',h.now-1,p.user.id);assert.deepEqual(await read(h),SILENT);
  run(h,'UPDATE court_cloistered_emperors SET ordained_at=? WHERE user_id=?',h.now,p.user.id);run(h,'UPDATE court_retired_emperors SET retired_at=? WHERE user_id=?',h.now+1,p.user.id);assert.deepEqual(await read(h),SILENT);
 });
 await scope('revoked ordination and retired titles do not survive through old receipts or presence',async h=>{
  const p=await active(h);assert(one(h,'SELECT 1 AS n FROM court_ordination_requests WHERE actor_id=?',p.user.id));run(h,'DELETE FROM court_cloistered_emperors WHERE user_id=?',p.user.id);assert.deepEqual(await read(h),SILENT);
  run(h,'DELETE FROM court_retired_emperors WHERE user_id=?',p.user.id);assert.deepEqual(await read(h),SILENT);assert(one(h,'SELECT 1 AS n FROM player_presence WHERE user_id=? AND online=1',p.user.id));
 });
 await scope('ban and pending expulsion immediately suppress an otherwise active holder',async h=>{
  const p=await active(h);run(h,'INSERT INTO player_bans(user_id,active,revision,banned_by,updated_at) VALUES(?,1,1,?,?)',p.user.id,p.user.id,h.now);assert.deepEqual(await read(h),SILENT);run(h,'UPDATE player_bans SET active=0,revision=2');assert.equal((await read(h)).active,true);
  const other=await h.session('追放を行う領主');run(h,"INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord','{}',?,?)",p.user.id,other.user.id,h.now);assert.deepEqual(await read(h),SILENT);
 });
 await scope('regent-backed abdication and real ordination activate the same programme and coronation revokes it',async h=>{
  const admin=await fixture(h,'音楽試験の太政大臣',{admin:true}),p=await fixture(h,'摂政へ譲る天皇',{staff:true}),regent=await fixture(h,'音楽試験の摂政',{score:35000,startCastle:'inuyama'});await appoint(h,p);
  const d=(await h.api('/admin/court/regent',{token:admin.token})).data;await h.api('/admin/court/regent',post(admin,{requestId:crypto.randomUUID(),action:'appoint',targetPlayerId:regent.user.id,expectedRevision:d.revision}));
  const a=(await h.api('/court/interim-abdication',{token:p.token})).data.interimAbdication;await h.api('/court/interim-abdication',post(p,{requestId:crypto.randomUUID(),sourceAppointmentToken:a.sourceAppointmentToken,regentAppointmentToken:a.regent.appointmentToken,expectedRetirementKind:a.retirementPreview.kind,confirmed:true}));
  await ordain(h,p);await presence(h,p);assert.deepEqual(await read(h),expected(h,p));assert.equal(one(h,'SELECT source FROM court_retirement_holders WHERE user_id=?',p.user.id).source,'interim');
  await h.api('/admin/staff',post(admin,{requestId:crypto.randomUUID(),action:'appoint',targetPlayerId:p.user.id}));await appoint(h,p);assert.deepEqual(await read(h),SILENT);
 });
 await scope('automatic programme and operator broadcast coexist without modifying either authority',async h=>{
  const p=await active(h),admin=await h.session('音楽を管理する領主');run(h,"INSERT INTO settings(key,value,updated_at) VALUES('adminUserId',?,?)",admin.user.id,h.now);
  const on=(await h.api('/admin/music',post(admin,{enabled:true,mode:'continuous',expectedRevision:0,requestId:crypto.randomUUID()}))).data.musicBroadcast;
  let result=(await h.api('/music')).data;assert.deepEqual(result.musicBroadcast,on);assert.deepEqual(result.cloisteredMusic,expected(h,p));await presence(h,p,false);
  result=(await h.api('/music')).data;assert.deepEqual(result.musicBroadcast,on);assert.deepEqual(result.cloisteredMusic,SILENT);
  const off=(await h.api('/admin/music',post(admin,{enabled:false,mode:'continuous',expectedRevision:1,requestId:crypto.randomUUID()}))).data.musicBroadcast;await presence(h,p);result=(await h.api('/music')).data;assert.deepEqual(result.musicBroadcast,off);assert.equal(result.cloisteredMusic.active,true);
 });
 await scope('active anonymous audience polls make only bounded reads and never refresh activity or gameplay',async h=>{
  await active(h);const tables=h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all(),snapshot=()=>tables.map(({name})=>({name,rows:h.sql.prepare('SELECT * FROM "'+name+'"').all()})),before=snapshot();let selects=0;
  h.beforeStatement=(sql,params)=>{assert(/^SELECT\b/.test(sql),'public poll must be a SELECT');assert(params.length<=4,'bounded music query');selects++;};
  for(let i=0;i<12;i++)await read(h);h.beforeStatement=null;assert.equal(selects,24);assert.deepEqual(snapshot(),before);
 });
 assert.equal(networkCalls,0);
 console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:networkCalls}));
}finally{globalThis.fetch=network;}
