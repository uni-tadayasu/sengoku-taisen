import assert from 'node:assert/strict';
import {createPublicEvaluationCache,readPublicEvaluation} from './public-evaluation-cache.js';
import {harness} from './test-support.mjs';
import {fixture,post,row,save} from './test-court-support.mjs';
import {GameEngine} from './game-runtime.js';

let checked=0;
async function test(name,run){await run();checked++;console.log('PASS '+name);}
const projected=score=>({evaluation:{version:1,score},commander:{officerId:'of_fixture',rank:'U'},home:{homeCastleId:'kiyosu',homeCastleOwnerId:'u_fixture'}});

await test('exact inputs, independent responses, bounded memory and database isolation',()=>{
 const cache=createPublicEvaluationCache({maxEntries:2,maxBytes:8192});let calls=0;
 const base={id:'u_fixture',save_json:'original',revision:1,role:0},build=()=>{calls++;return projected(calls);};
 const first=cache.read(base,['cycle',0],build);first.evaluation.score=999;first.commander.rank='D';first.home.homeCastleId='edo';
 assert.deepEqual(cache.read({...base},['cycle',0],build),projected(1));assert.equal(calls,1);
 cache.read({...base,save_json:'changed'},['cycle',0],build);assert.equal(calls,2,'Unchanged revision cannot reuse changed save bytes');
 cache.read({...base,role:1},['cycle',0],build);assert.equal(calls,3);
 cache.read({...base,role:1},['cycle',1],build);assert.equal(calls,4);
 assert.throws(()=>cache.read({...base,save_json:'invalid'},['cycle',1],()=>{throw Error('invalid');}));
 assert.deepEqual(cache.read({...base,role:1},['cycle',1],build),projected(4));
 cache.read({...base,id:'u_second'},[],build);cache.read({...base,id:'u_third'},[],build);
 assert.equal(cache.size,2);assert(cache.bytes<=8192);
 cache.read({...base,id:'u_oversize',save_json:'x'.repeat(10000)},[],build);
 assert.equal(cache.size,2,'Oversize inputs are computed without retaining them');assert(cache.bytes<=8192);
 const tight=createPublicEvaluationCache({maxEntries:128,maxBytes:3000});
 for(let i=0;i<12;i++)tight.read({id:'u_'+i,save_json:'x'.repeat(200)},[],()=>projected(i));
 assert(tight.bytes<=3000&&tight.size<12,'Byte budget is independent of the entry limit');
 const left={},right={};assert.equal(readPublicEvaluation(left,base,[],()=>projected(11)).evaluation.score,11);
 assert.equal(readPublicEvaluation(right,base,[],()=>projected(22)).evaluation.score,22);
});

await test('repeated public reads reuse calculation while querying current data and detecting repaired saves',async()=>{
 const h=harness(),original=GameEngine.publicEvaluation;
 try{
  const p=await fixture(h,'公開評価の再利用');
  await h.api('/presence',post(p,{deviceId:p.deviceId,online:true}));
  const current=async()=>(await h.api('/online')).data.players.find(value=>value.id===p.user.id);
  const first=await current(),durable=row(h,p);let calculations=0,queries=0;
  GameEngine.publicEvaluation=(state,options)=>{if(state)calculations++;return original(state,options);};
  h.beforeBatch=statements=>{queries+=statements.filter(statement=>statement.sql.includes('/* player-evaluation */')).length;};
  for(let i=0;i<10;i++){h.now++;assert.deepEqual((await current()).evaluation,first.evaluation);}
  assert.equal(calculations,0);assert.equal(queries,10,'A cache hit still rereads all current projection inputs');
  const changed=save(h,p);changed.state.prestige+=2000;
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(JSON.stringify(changed),p.user.id);
  const updated=await current();assert.equal(calculations,1);assert(updated.evaluation.score>first.evaluation.score);assert.equal(row(h,p).revision,durable.revision);
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run('{invalid',p.user.id);
  assert.equal((await current()).evaluation,null,'An old successful projection cannot hide malformed replacement data');
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(durable.save_json,p.user.id);
  assert.deepEqual((await current()).evaluation,first.evaluation);assert.equal(row(h,p).save_json,durable.save_json);
  await h.api('/admin/claim',post(p,{key:h.env.SENGOKU_ADMIN_KEY}));
  assert.equal((await current()).evaluation.rankName,'正一位','Role changes immediately invalidate the rank');
 }finally{GameEngine.publicEvaluation=original;h.close();}
});

await test('clock rollover and backwards correction invalidate unchanged saves at the exact boundary',async()=>{
 const h=harness();
 try{
  const p=await fixture(h,'周回境界の再計算',{holdings:['nijo','osaka']});
  const current=async()=>(await h.api('/me',{token:p.token})).data.user.evaluation;
  const start=h.now,cycle=672*60000,base=await current(),durable=row(h,p).save_json;
  h.now=start+cycle-1;assert.deepEqual(await current(),base);
  h.now++;const rolled=await current();assert(rolled.score<base.score);
  h.now=start+cycle-1;assert.deepEqual(await current(),base,'A backwards clock correction must not retain the post-cycle projection');
  assert.equal(row(h,p).save_json,durable,'Public evaluation never settles a cycle or writes a save');
 }finally{h.close();}
});

await test('shared construction completion and role dismissal invalidate without a TTL delay',async()=>{
 const h=harness();
 try{
  const admin=await fixture(h,'評価管理',{admin:true}),p=await fixture(h,'共同施設評価',{staff:true});
  const sharedRow=h.sql.prepare("SELECT state_json FROM staff_base WHERE id='kyoto_gosho'").get(),shared=JSON.parse(sharedRow.state_json),start=h.now;
  shared.jobs=[{jobId:'exact-boundary',kind:'building',id:'keep',targetLevel:shared.buildings.keep+1,completesElapsedMs:60001}];
  const serialized=JSON.stringify(shared);h.sql.prepare("UPDATE staff_base SET state_json=? WHERE id='kyoto_gosho'").run(serialized);
  const current=async()=>(await h.api('/me',{token:p.token})).data.user.evaluation;
  const initial=await current();h.now=start+60000;assert.deepEqual(await current(),initial);
  h.now++;const completed=await current();assert(completed.score>initial.score,'The first millisecond at the deadline refreshes the projection');
  assert.equal(h.sql.prepare("SELECT state_json FROM staff_base WHERE id='kyoto_gosho'").get().state_json,serialized);
  h.now=start+60000;assert.deepEqual(await current(),initial);
  await h.api('/admin/staff',post(admin,{targetPlayerId:p.user.id,action:'dismiss',requestId:crypto.randomUUID()}));
  assert.notDeepEqual(await current(),completed,'Dismissal restores the current personal projection');
 }finally{h.close();}
});

console.log(JSON.stringify({passed:checked,productionRequests:0}));
