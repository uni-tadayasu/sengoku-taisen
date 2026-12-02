import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {fixture,post,row} from './test-court-support.mjs';
import {militaryRankFields} from './military-ranks.js';
import {resolvePublicCourtOffices} from './public-court.js';

const PATH='/muromachi/military';
const role=(h,p)=>h.sql.prepare('SELECT * FROM muromachi_military_officers WHERE user_id=?').get(p.user.id);
const count=h=>h.sql.prepare('SELECT COUNT(*) AS n FROM muromachi_military_requests').get().n;
const ranks=[['konoe_shoso','近衛将曹'],['konoe_shogen','近衛将監'],['konoe_shosho','近衛少将'],['konoe_chujo','近衛中将'],['konoe_taisho','近衛大将']];
async function setup(h){
 const admin=await fixture(h,'階級試験の運営',{admin:true}),emperor=await fixture(h,'階級試験の上皇',{startCastle:'himeji'}),target=await fixture(h,'階級試験の領主',{startCastle:'inuyama'});
 const registry=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{action:'appoint',targetPlayerId:emperor.user.id,expectedRevision:registry.revision,requestId:crypto.randomUUID()}));
 return{admin,emperor,target};
}
async function body(h,emperor,target,rankId,action='appoint'){
 const list=(await h.api(PATH+'?q='+target.user.id,{token:emperor.token})).data.military;
 const item=list.targets.find(item=>item.id===target.user.id);
 return{action,targetPlayerId:target.user.id,termId:list.termId,expectedRevision:item.revision,requestId:crypto.randomUUID(),confirmed:true,...(rankId===undefined?{}:{rankId})};
}
const apply=async(h,e,t,rankId,action='appoint')=>h.api(PATH,post(e,await body(h,e,t,rankId,action)));
const expectRank=(value,index)=>{
 assert.equal(value.militaryRank,index===null?null:ranks[index][0]);assert.equal(value.militaryRankName,index===null?null:ranks[index][1]);assert.equal(value.militaryRankLevel,index===null?0:index+1);
};
let checks=0,calls=0;
async function scope(name,run,options){const h=harness(options);try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Military rank tests must not contact production');};
try{
 await scope('migration preserves appointments, revisions and historical receipts while filling only active legacy ranks',async h=>{
  const people=['u_rank_actor','u_rank_active','u_rank_inactive'];
  for(const id of people)h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)').run(id,id,id,'織田家',id+'hash',h.now,h.now);
  h.sql.prepare('INSERT INTO muromachi_military_officers VALUES(?,1,7,?,?,?,?)').run(people[1],people[0],'old-term',h.now-1000,h.now);
  h.sql.prepare('INSERT INTO muromachi_military_officers VALUES(?,0,4,?,?,?,?)').run(people[2],people[0],'old-term',h.now-1000,h.now);
  const receipt=JSON.stringify({id:'old-request',roleName:'武官'});
  h.sql.prepare('INSERT INTO muromachi_military_requests VALUES(?,?,?,?,?,?,?,?,?)').run(people[0],'old-request',people[1],'old-term','appoint','old-digest',receipt,'commit-token',h.now);
  const before=h.sql.prepare('SELECT * FROM muromachi_military_officers ORDER BY user_id').all();
  await h.api('/health',{expected:503});
  h.sql.exec(readFileSync(new URL('./drizzle/0085_muromachi_military_ranks.sql',import.meta.url),'utf8'));
  const after=h.sql.prepare('SELECT * FROM muromachi_military_officers ORDER BY user_id').all();
  for(let i=0;i<after.length;i++){const {rank_id,...unchanged}=after[i];assert.deepEqual(unchanged,{...before[i]});assert.equal(rank_id,after[i].active?'konoe_shoso':null);}
  assert.equal(h.sql.prepare('SELECT result_json FROM muromachi_military_requests').get().result_json,receipt);
  assert.throws(()=>h.sql.prepare('UPDATE muromachi_military_officers SET rank_id=?').run('forged-rank'),/CHECK/);
  await h.api('/health',{expected:503});
  const journal=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8'));
  for(const {tag} of journal.entries.filter(entry=>entry.idx>85)){
    h.sql.exec(readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  assert.equal((await h.api('/health')).data.features.muromachiMilitaryRanks,true);
 },{throughMigration:84});
 await scope('all five ranks can be appointed, promoted and demoted without changing strength, court identity or saves',async h=>{
  const {emperor,target}=await setup(h),before=row(h,target).save_json,clan=target.user.clan;
  const list=(await h.api(PATH,{token:emperor.token})).data.military;
  assert.deepEqual(list.ranks,ranks.map(([id,name],i)=>({id,name,level:i+1})));assert.equal(list.defaultRank,'konoe_shoso');
  expectRank(list.targets.find(t=>t.id===target.user.id),null);
  const field=async()=>(await h.api('/field?limit=100')).data.players.find(p=>p.playerId===target.user.id);
  const baseline=await field();let initialPower,appointedAt;
  for(const i of [0,1,2,3,4,2,0]){
   const beforeRank=role(h,target),res=(await apply(h,emperor,target,ranks[i][0])).data;
   expectRank(res.receipt,i);expectRank(res.military.targets.find(t=>t.id===target.user.id),i);
   assert.equal(res.receipt.rankChange,!beforeRank?'appointed':i+1>militaryRankFields(true,beforeRank.rank_id).militaryRankLevel?'promoted':'demoted');
   const me=(await h.api('/me',{token:target.token})).data.user;expectRank(me,i);assert.equal(me.militaryTitle,'武官');assert.equal(me.militaryStrengthMultiplier,1.5);assert.equal(me.clan,clan);
   const current=await field();expectRank(current,i);assert.equal(current.defenseTroops,baseline.defenseTroops);
   if(initialPower===undefined){initialPower=current.defensePower;appointedAt=role(h,target).appointed_at;assert(Math.abs(initialPower-baseline.defensePower*1.5)<=1);}else assert.equal(current.defensePower,initialPower);
   assert.equal(role(h,target).appointed_at,appointedAt,'Promotion keeps the original appointment time');h.now+=1;
  }
  assert.equal(row(h,target).save_json,before);
  const dismissed=(await apply(h,emperor,target,undefined,'dismiss')).data;expectRank(dismissed.receipt,null);assert.equal(dismissed.receipt.rankChange,'dismissed');assert.equal(role(h,target).rank_id,null);
  expectRank((await h.api('/me',{token:target.token})).data.user,null);assert.equal((await field()).defensePower,baseline.defensePower);
  const reappointed=(await apply(h,emperor,target,'konoe_chujo')).data;expectRank(reappointed.receipt,3);assert.equal(reappointed.receipt.rankChange,'appointed');
 });
 await scope('explicit rank validation, stale revisions and reused requests cannot change a different appointment',async h=>{
  const {emperor,target}=await setup(h);await apply(h,emperor,target,'konoe_shoso');const current=await body(h,emperor,target,'konoe_taisho');
  for(const rankId of [null,'',0,{},'武官','konoe_fake'])await h.api(PATH,post(emperor,{...current,rankId},400));
  await h.api(PATH,post(emperor,{...current,action:'dismiss'},400));assert.equal(count(h),1);expectRank((await h.api('/me',{token:target.token})).data.user,0);
  const accepted=(await h.api(PATH,post(emperor,current))).data;expectRank(accepted.receipt,4);
  await h.api(PATH,post(emperor,{...current,rankId:'konoe_shoso'},409));
  await h.api(PATH,post(emperor,{...current,rankId:'konoe_chujo',requestId:crypto.randomUUID()},409));
  assert.equal(role(h,target).rank_id,'konoe_taisho');assert.equal(role(h,target).revision,2);assert.equal(count(h),2);
  const replay=(await h.api(PATH,post(emperor,current))).data;assert.equal(replay.idempotent,true);assert.deepEqual(replay.receipt,accepted.receipt);
 });
 await scope('lost promotion reply recovers the same rank receipt even after a later demotion',async h=>{
  const {emperor,target}=await setup(h);await apply(h,emperor,target,'konoe_shoso');const promotion=await body(h,emperor,target,'konoe_taisho');
  h.afterBatch=items=>{if(items.some(item=>item.sql.startsWith('INSERT INTO muromachi_military_requests'))){h.afterBatch=null;throw Error('Lost committed promotion reply');}};
  await h.api(PATH,post(emperor,promotion,500));assert.equal(role(h,target).rank_id,'konoe_taisho');assert.equal(role(h,target).revision,2);
  await apply(h,emperor,target,'konoe_shogen');const replay=(await h.api(PATH,post(emperor,promotion))).data;
  assert.equal(replay.idempotent,true);expectRank(replay.receipt,4);expectRank(replay.military.targets.find(t=>t.id===target.user.id),1);assert.equal(role(h,target).revision,3);assert.equal(count(h),3);
 });
 await scope('legacy callers preserve an active higher rank and old receipts remain recoverable unchanged',async h=>{
  const {emperor,target}=await setup(h);const legacy=await body(h,emperor,target);const accepted=(await h.api(PATH,post(emperor,legacy))).data;expectRank(accepted.receipt,0);
  const oldReceipt=JSON.parse(h.sql.prepare('SELECT result_json FROM muromachi_military_requests WHERE actor_id=? AND request_id=?').get(emperor.user.id,legacy.requestId).result_json);for(const key of ['militaryRank','militaryRankName','militaryRankLevel','previousMilitaryRank','rankChange'])delete oldReceipt[key];
  h.sql.prepare('UPDATE muromachi_military_requests SET result_json=? WHERE actor_id=? AND request_id=?').run(JSON.stringify(oldReceipt),emperor.user.id,legacy.requestId);
  await apply(h,emperor,target,'konoe_taisho');const promotedRevision=role(h,target).revision;
  const retry=(await h.api(PATH,post(emperor,legacy))).data;assert.equal(retry.idempotent,true);assert.deepEqual({...retry.receipt,target:{id:retry.receipt.target.id,name:retry.receipt.target.name}},oldReceipt);assert.equal(role(h,target).revision,promotedRevision);
  assert.equal(h.sql.prepare('SELECT result_json FROM muromachi_military_requests WHERE actor_id=? AND request_id=?').get(emperor.user.id,legacy.requestId).result_json,JSON.stringify(oldReceipt));
  const oldClientNewRequest=(await apply(h,emperor,target)).data;expectRank(oldClientNewRequest.receipt,4);assert.equal(oldClientNewRequest.receipt.rankChange,'unchanged');
 });
 await scope('concurrent promotion fences the whole transaction and rank fields propagate to every public identity',async h=>{
  const {emperor,target}=await setup(h);await apply(h,emperor,target,'konoe_shoso');const pending=await body(h,emperor,target,'konoe_taisho');
  h.beforeBatch=items=>{if(items.some(item=>item.sql.startsWith('INSERT INTO muromachi_military_requests'))){h.beforeBatch=null;h.sql.prepare('UPDATE muromachi_military_officers SET rank_id=?,revision=revision+1 WHERE user_id=?').run('konoe_chujo',target.user.id);}};
  await h.api(PATH,post(emperor,pending,409));assert.equal(count(h),1);assert.equal(role(h,target).rank_id,'konoe_chujo');
  const payload={user:{id:target.user.id,name:target.user.name},battle:{attackerPlayerId:target.user.id,attackerName:target.user.name},guild:{ownerId:target.user.id,ownerName:target.user.name},save:{id:target.user.id,name:target.user.name}};
  await resolvePublicCourtOffices(h.db,payload,h.now);expectRank(payload.user,3);assert.equal(payload.battle.attackerMilitaryRank,'konoe_chujo');assert.equal(payload.guild.ownerMilitaryRankName,'近衛中将');assert(!Object.hasOwn(payload.save,'militaryRank'));
  const posted=(await h.api('/chat',post(target,{channel:'world',text:'近衛の階級試験です。'}))).data.message;expectRank(posted,3);
  const messages=(await h.api('/chat?channel=world',{token:emperor.token})).data.messages;expectRank(messages.find(m=>m.userId===target.user.id),3);
  const search=(await h.api('/players?q='+encodeURIComponent(target.user.name),{token:emperor.token})).data.players;expectRank(search.find(p=>p.id===target.user.id),3);
  await h.api('/presence',post(target,{deviceId:target.deviceId,online:true}));const online=(await h.api('/online')).data.players;expectRank(online.find(p=>p.id===target.user.id),3);
  const profile=(await h.api('/players/'+target.user.id+'/profile',{token:emperor.token})).data;assert(JSON.stringify(profile).includes('"militaryRank":"konoe_chujo"'));
 });
 console.log('PASS military rank server: '+checks+' scenarios, '+calls+' API calls');
}finally{globalThis.fetch=originalFetch;}
