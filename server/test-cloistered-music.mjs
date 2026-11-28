import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,appoint} from './test-court-support.mjs';
import {readCloisteredMusic} from './cloistered-music.js';
import worker from './index.js';

const BASE=Date.UTC(2026,10,29,3);
const SILENT={active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null};
const INITIAL={enabled:false,mode:'loop',revision:0,startedAt:null,updatedAt:null};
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
async function onlineHolder(h){const p=await retire(h);await ordain(h,p);await presence(h,p);assert.equal(one(h,'SELECT kind FROM court_retirement_holders WHERE user_id=?',p.user.id).kind,'cloistered-emperor');return p;}
async function owner(h){const p=await h.session('音楽を管理する領主');run(h,"INSERT INTO settings(key,value,updated_at) VALUES('adminUserId',?,?)",p.user.id,h.now);return p;}

try{
 await scope('retired music discovery explicitly stops legacy clients and retains the public response shape',async h=>{
  const config=(await h.api('/config')).data;
  assert.equal(config.features.cloisteredEmperorMusic,false);assert.equal(config.features.adminMusicBroadcast,true);
  assert.deepEqual(config.cloisteredMusic,SILENT);assert.deepEqual(config.musicBroadcast,INITIAL);assert.deepEqual(await read(h),SILENT);
  assert.deepEqual((await h.api('/music',{headers:{Authorization:'Bearer invalid-fixture'}})).data.cloisteredMusic,SILENT);
  await h.api('/music',{origin:'https://www.kasai-solutions-inc.com.attacker.invalid',expected:403});
  await h.api('/presence',{method:'POST',body:{online:true,deviceId:'forged-device'},expected:401});
 });
 await scope('existing and newly ordained online holders cannot activate the dedicated programme',async h=>{
  const p=await retire(h);await presence(h,p);assert.deepEqual(await read(h),SILENT);await ordain(h,p);
  for(const [advance,online,device]of [[0,true,'music-device'],[5000,true,'music-device'],[5000,true,'second-device'],[5000,false,'music-device'],[90000,true,'second-device']]){
   h.now+=advance;await presence(h,p,online,device);assert.deepEqual(await read(h),SILENT);
  }
  const config=(await h.api('/config')).data;assert.equal(config.features.cloisteredEmperorMusic,false);assert.deepEqual(config.cloisteredMusic,SILENT);
  assert.equal(one(h,'SELECT kind FROM court_retirement_holders WHERE user_id=?',p.user.id).kind,'cloistered-emperor');
  assert(one(h,'SELECT 1 AS n FROM court_ordination_requests WHERE actor_id=?',p.user.id));
  assert(one(h,'SELECT 1 AS n FROM player_presence WHERE user_id=? AND online=1',p.user.id));
  const text=JSON.stringify(config.cloisteredMusic);for(const privateValue of [p.user.id,p.user.name,p.token,p.term,'非公開の端末名','music-device',h.env.SENGOKU_ADMIN_KEY])assert(!text.includes(privateValue));
 });
 await scope('retirement and presence records are not needed to return an inactive compatibility state',async()=>{
  const unreadable=new Proxy({},{get(){assert.fail('Retired BGM must not inspect the database');}});
  for(const now of [BASE,BASE+90000,-1,NaN,Infinity,'invalid',null])assert.deepEqual(await readCloisteredMusic(unreadable,now),SILENT);
  const old=await readCloisteredMusic();old.active=true;old.holder={id:'old',name:'cached'};old.expiresAt=new Date(BASE+90000).toISOString();
  assert.deepEqual(await readCloisteredMusic(),SILENT,'a retained client object cannot poison later polls');
 });
 await scope('regent-backed abdication and real ordination still grant the title without starting music',async h=>{
  const admin=await fixture(h,'音楽試験の太政大臣',{admin:true}),p=await fixture(h,'摂政へ譲る天皇',{staff:true}),regent=await fixture(h,'音楽試験の摂政',{score:35000,startCastle:'inuyama'});await appoint(h,p);
  const d=(await h.api('/admin/court/regent',{token:admin.token})).data;await h.api('/admin/court/regent',post(admin,{requestId:crypto.randomUUID(),action:'appoint',targetPlayerId:regent.user.id,expectedRevision:d.revision}));
  const a=(await h.api('/court/interim-abdication',{token:p.token})).data.interimAbdication;await h.api('/court/interim-abdication',post(p,{requestId:crypto.randomUUID(),sourceAppointmentToken:a.sourceAppointmentToken,regentAppointmentToken:a.regent.appointmentToken,expectedRetirementKind:a.retirementPreview.kind,confirmed:true}));
  await ordain(h,p);await presence(h,p);assert.deepEqual(await read(h),SILENT);
  const holder=one(h,'SELECT kind,source FROM court_retirement_holders WHERE user_id=?',p.user.id);assert.equal(holder.kind,'cloistered-emperor');assert.equal(holder.source,'interim');
  await h.api('/admin/staff',post(admin,{requestId:crypto.randomUUID(),action:'appoint',targetPlayerId:p.user.id}));await appoint(h,p);assert.deepEqual(await read(h),SILENT);
 });
 await scope('normal operator broadcasts retain their transport and fallback state while the holder is active',async h=>{
  const p=await onlineHolder(h),admin=await owner(h);
  const change=async body=>(await h.api('/admin/music',post(admin,{requestId:crypto.randomUUID(),...body}))).data.musicBroadcast;
  const on=await change({enabled:true,mode:'loop',expectedRevision:0});
  h.now+=5000;await presence(h,p);let result=(await h.api('/music')).data;assert.deepEqual(result.musicBroadcast,on);assert.deepEqual(result.cloisteredMusic,SILENT);
  const continuous=await change({enabled:true,mode:'continuous',expectedRevision:1});
  await presence(h,p,false);result=(await h.api('/music')).data;assert.deepEqual(result.musicBroadcast,continuous);assert.deepEqual(result.cloisteredMusic,SILENT);
  const off=await change({enabled:false,mode:'continuous',expectedRevision:2});
  await presence(h,p);result=(await h.api('/music')).data;assert.deepEqual(result.musicBroadcast,off);assert.deepEqual(result.cloisteredMusic,SILENT);
  assert.equal(off.enabled,false);assert.equal(off.startedAt,null);assert.equal(off.revision,3);
 });
 await scope('legacy activation parameters cannot start the retired programme or change normal broadcast state',async h=>{
  const p=await onlineHolder(h),admin=await owner(h);
  const queried=(await h.api('/music?trackId=cloistered-emperor&active=true&enabled=true')).data;
  assert.deepEqual(queried.cloisteredMusic,SILENT);assert.deepEqual(queried.musicBroadcast,INITIAL);
  await h.api('/music',{...post(p,{active:true,trackId:'cloistered-emperor'}),expected:404});
  for(const extra of [{trackId:'cloistered-emperor'},{cloisteredMusic:{active:true}},{url:'assets/music/cloistered-emperor.mp3'}]){
   await h.api('/admin/music',{...post(admin,{enabled:true,mode:'loop',expectedRevision:0,requestId:crypto.randomUUID(),...extra}),expected:400});
  }
  const result=(await h.api('/music')).data;assert.deepEqual(result.cloisteredMusic,SILENT);assert.deepEqual(result.musicBroadcast,INITIAL);
  assert.equal(one(h,'SELECT COUNT(*) AS n FROM music_broadcast_requests').n,0);
 });
 await scope('the API has no public or authenticated stream for the retired recording',async h=>{
  const p=await onlineHolder(h);
  for(const suffix of ['/music/cloistered-emperor','/music/cloistered-emperor.mp3'])await h.api(suffix,{token:p.token,expected:404});
  for(const method of ['GET','HEAD']){
   const response=await worker.fetch(new Request('https://local.invalid/assets/music/cloistered-emperor.mp3?v=legacy',{method,headers:{Range:'bytes=0-99'}}),h.env,{});
   assert.equal(response.status,404);assert(!response.headers.get('content-type')?.startsWith('audio/'));
  }
  assert.deepEqual(await read(h),SILENT);
 });
 await scope('audience polls read only normal broadcast state and never modify holders, presence or progress',async h=>{
  await onlineHolder(h);
  const tables=h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all(),snapshot=()=>tables.map(({name})=>({name,rows:h.sql.prepare('SELECT * FROM "'+name+'"').all()})),before=snapshot();let selects=0;
  h.beforeStatement=(sql,params)=>{assert.match(sql,/^SELECT\b/);assert(!/court_|player_presence/.test(sql),'retired music does not look up a holder or online devices');assert.equal(params.length,0);selects++;};
  for(let i=0;i<12;i++)assert.deepEqual(await read(h),SILENT);
  h.beforeStatement=null;assert.equal(selects,12);assert.deepEqual(snapshot(),before);
 });
 assert.equal(networkCalls,0);
 console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:networkCalls}));
}finally{globalThis.fetch=network;}
