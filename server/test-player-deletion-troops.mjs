import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {harness,syncFieldWriter} from './test-support.mjs';
import {fixture,post,row} from './test-court-support.mjs';
import {playerDeletionTroopStatements} from './player-deletion-troops.js';

const statements=new Map();let cases=0,calls=0;
const unit=(h,id)=>h.sql.prepare('SELECT * FROM alliance_units WHERE id=?').get(id);
const status=async(h,p)=>(await h.api('/alliance',{token:p.token})).data;
const body=(h,p,extra={})=>({requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...extra});
const command=async(h,p,path,extra={})=>(await h.api('/alliance/'+path,post(p,body(h,p,extra)))).data;
async function setup(h){
 const target=await fixture(h,'削除する集結主将',{startCastle:'kiyosu'}),peer=await fixture(h,'兵を取り戻す同盟員',{startCastle:'inuyama'}),other=await fixture(h,'別の同盟員',{startCastle:'okazaki'});
 const guild=(await h.api('/guild',post(target,{name:'削除時の兵保全同盟'}))).data.guild.id;
 for(const p of [peer,other])await h.api('/guild/join',post(p,{guildId:guild}));
 h.sql.prepare("INSERT INTO settings(key,value,updated_at) VALUES('deletion-test-gate','accepted',?)").run(h.now);
 return{target,peer,other,guild};
}
const plan=async(h,target,gate=true)=>{
 const found=await playerDeletionTroopStatements({db:h.db,now:h.now},{targetId:target.user.id,gateSql:"EXISTS(SELECT 1 FROM settings WHERE key='deletion-test-gate' AND value=?)",gateArgs:[gate?'accepted':'not-accepted']});
 for(const statement of found){assert(statement.params.length<=100);statements.set(statement.sql,{sql:statement.sql,params:statement.params});}
 return found;
};
async function claim(h,peer,id,count){
 const current=await status(h,peer);let view=current.units.find(item=>item.id===id);assert(view);
 h.now+=Math.ceil(view.remainingMs/current.clock.speed);
 view=(await status(h,peer)).units.find(item=>item.id===id);assert.equal(view.canClaim,true);
 await syncFieldWriter(h,peer);
 const request=body(h,peer,{unitId:id}),accepted=(await h.api('/alliance/units/claim',post(peer,request))).data;
 assert.equal(accepted.result.receivedTroops,count);assert.equal(unit(h,id).troops,0);assert.equal(unit(h,id).state,'claimed');
 const after=row(h,peer);assert.equal((await h.api('/alliance/units/claim',post(peer,request))).data.idempotent,true);assert.deepEqual(row(h,peer),after);
}

{
 const h=harness();
 try{
  const {target,peer,other}=await setup(h),enemy=await fixture(h,'中止作戦の攻撃先',{startCastle:'himeji'});
  const op=(await command(h,target,'operations/create',{kind:'attack',title:'主将削除時の集結',targetPlayerId:enemy.user.id,castleId:'himeji',startsAt:h.now,expiresAt:h.now+3600000})).result.operationId;
  const contributed=await command(h,peer,'rally/join',{operationId:op,troops:400}),id=contributed.result.unitId;
  const unrelated=await command(h,peer,'reinforcements/send',{targetPlayerId:other.user.id,castleId:'okazaki',troops:200,hours:1});
  const before=row(h,peer),untouched=unit(h,unrelated.result.unitId),escrow=unit(h,id);
  await h.db.batch(await plan(h,target,false));assert.deepEqual(unit(h,id),escrow,'A failed deletion receipt cannot start returns');
  const pending=await plan(h,target);
  await assert.rejects(h.db.batch([...pending,h.db.prepare('UPDATE nonexistent_deletion_troop_fixture SET n=1')]));
  assert.deepEqual(unit(h,id),escrow,'A later deletion error rolls the return back');assert.deepEqual(row(h,peer),before);
  await h.db.batch(pending);
  assert.equal(unit(h,id).state,'returning');assert.equal(unit(h,id).troops,400);assert.equal(unit(h,id).travel_phase,'returning');
  assert.equal(h.sql.prepare('SELECT status FROM alliance_operations WHERE id=?').get(op).status,'cancelled');
  assert.deepEqual(unit(h,unrelated.result.unitId),untouched,'Other destinations and their troop escrow are unchanged');
  assert.deepEqual(row(h,peer),before,'Deletion does not overwrite a peer save');
  const started=unit(h,id);h.now+=500;await h.db.batch(await plan(h,target));assert.deepEqual(unit(h,id),started,'Repeating deletion preparation cannot restart a return');
  await claim(h,peer,id,400);cases++;console.log('PASS cancelled unlaunched operations preserve peer escrow, gates, rollback and one-time claim');
 }finally{calls+=h.calls;h.close();}
}

{
 const h=harness();
 try{
  const {target,peer}=await setup(h),sent=await command(h,peer,'reinforcements/send',{targetPlayerId:target.user.id,castleId:'kiyosu',troops:350,hours:1}),id=sent.result.unitId;
  h.now+=5000;const before=row(h,peer);
  await h.db.batch(await plan(h,target));
  const returned=unit(h,id);assert.equal(returned.state,'returning');assert.equal(returned.troops,350);
  assert.equal(JSON.parse(returned.travel_json).durationMs,5000,'A midway reinforcement travels only its elapsed distance back');
  assert.equal(returned.arrives_elapsed_ms-returned.departed_elapsed_ms,5000);assert.deepEqual(row(h,peer),before);
  await claim(h,peer,id,350);cases++;console.log('PASS reinforcements to a deleted target keep all soldiers and the established partial return route');
 }finally{calls+=h.calls;h.close();}
}

{
 const h=harness();
 try{
  const {target,peer}=await setup(h),enemy=await fixture(h,'同盟軍の攻撃先',{startCastle:'himeji'});
  const op=(await command(h,target,'operations/create',{kind:'attack',title:'進軍中に主将を削除',targetPlayerId:enemy.user.id,castleId:'himeji',tactic:'balanced',startsAt:h.now,expiresAt:h.now+3600000})).result.operationId;
  const contributed=await command(h,peer,'rally/join',{operationId:op,troops:500}),id=contributed.result.unitId;
  h.now+=contributed.result.travel.durationMs;await status(h,peer);await syncFieldWriter(h,target);
  const launched=await command(h,target,'rally/launch',{operationId:op});assert(launched.marching);assert.equal(unit(h,id).march_id,launched.march.id);
  const before=row(h,peer),pending=await plan(h,target);assert(pending.length>=4,'Owned active rallies must use the established cancellation statements');
  await h.db.batch([...pending,h.db.prepare('DELETE FROM battle_marches WHERE actor_id=?').bind(target.user.id)]);
  assert.equal(unit(h,id).march_id,null);assert.equal(unit(h,id).state,'returning');assert.equal(unit(h,id).troops,500);
  assert.deepEqual(row(h,peer),before);assert.equal(h.sql.prepare('SELECT march_id,status FROM alliance_operations WHERE id=?').get(op).status,'cancelled');
  assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM battle_marches WHERE actor_id=?').get(target.user.id).n,0);
  await claim(h,peer,id,500);cases++;console.log('PASS removing a rally commander cannot orphan another player\'s marching soldiers');
 }finally{calls+=h.calls;h.close();}
}

{
 const h=harness();h.now=Date.parse('2026-11-21T03:00:00Z');
 try{
  const admin=await fixture(h,'同盟資産を保全する運営',{admin:true}),{target,peer,guild}=await setup(h);
  const readConquest=async()=>(await h.api('/conquest',{token:peer.token})).data;
  let view=await readConquest();
  for(const p of [target,peer])await h.api('/conquest/join',post(p,{seasonId:view.season.id,requestId:crypto.randomUUID()}));
  view=await readConquest();
  const launched=(await h.api('/conquest/action',post(target,{seasonId:view.season.id,requestId:crypto.randomUUID(),action:'attack',castleId:'inuyama',troops:2500,tactic:'balanced',expectedGuildRevision:view.guild.revision,expectedCastleRevision:view.castles.find(c=>c.id==='inuyama').revision}))).data;
  const march=()=>h.sql.prepare('SELECT * FROM conquest_marches WHERE id=?').get(launched.march.id),before=march();
  const old={...before,id:'cm_prior_escrow',request_id:crypto.randomUUID(),status:'cancelled',return_troops:200,return_supplies:60,settled_at:h.now-1};
  const keys=Object.keys(old);h.sql.prepare('INSERT INTO conquest_marches('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')').run(...keys.map(key=>old[key]));
  await h.db.batch(await plan(h,target,false));assert.deepEqual(march(),before);
  await assert.rejects(h.db.batch([...(await plan(h,target)),h.db.prepare('UPDATE nonexistent_deletion_troop_fixture SET n=1')]));assert.deepEqual(march(),before);
  const peerBefore=row(h,peer),castleBefore=h.sql.prepare('SELECT * FROM conquest_castles WHERE season_id=? AND castle_id=?').get(view.season.id,'inuyama');
  h.sql.prepare('UPDATE conquest_guilds SET troops=99999990,supplies=99999990,revision=revision+1 WHERE season_id=? AND guild_id=?').run(view.season.id,guild);
  const deletion={targetPlayerId:target.user.id,confirmPlayerId:target.user.id,expectedRevision:1,requestId:crypto.randomUUID()};
  // Prepare an actual arrival using the old actor, then delete before its commit.
  // The cancellation status/token must fence its castle and reward writes.
  let intercepted=false;h.now=launched.march.arrivesAtMs;
  h.beforeBatch=async pending=>{
   if(intercepted||!pending.some(s=>s.sql.startsWith('UPDATE conquest_marches SET status=?')))return;
   intercepted=true;h.beforeBatch=null;
   await h.api('/admin/moderation',post(admin,{targetPlayerId:target.user.id,action:'ban',requestId:crypto.randomUUID(),expectedRevision:0}));
   await h.api('/admin/moderation/delete',post(admin,deletion));
   assert.equal(h.sql.prepare('SELECT 1 FROM users WHERE id=?').get(target.user.id),undefined);
   assert.equal(march().status,'cancelled');assert(march().user_id.startsWith('system:deleted-player:'));
   assert.equal(march().return_troops,2500);assert.equal(march().return_supplies,550);
   assert.equal(h.sql.prepare('SELECT return_troops FROM conquest_marches WHERE id=?').get(old.id).return_troops,200);
  };
  view=await readConquest();assert(intercepted);
  assert.equal(view.guild.troops,100000000);assert.equal(view.guild.supplies,100000000);
  const remaining=()=>({...h.sql.prepare('SELECT SUM(return_troops) troops,SUM(return_supplies) supplies FROM conquest_marches WHERE guild_id=?').get(guild)});
  assert.deepEqual(remaining(),{troops:2690,supplies:600},'Capacity overflow remains in the anonymized shared escrow');
  assert.deepEqual(h.sql.prepare('SELECT * FROM conquest_castles WHERE season_id=? AND castle_id=?').get(view.season.id,'inuyama'),castleBefore);
  assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM conquest_captures').get().n,0);assert.deepEqual(row(h,peer),peerBefore);
  await readConquest();assert.deepEqual(remaining(),{troops:2690,supplies:600});
  h.sql.prepare('UPDATE conquest_guilds SET troops=troops-3000,supplies=supplies-1000,revision=revision+1 WHERE season_id=? AND guild_id=?').run(view.season.id,guild);
  view=await readConquest();assert.equal(view.guild.troops,99999690);assert.equal(view.guild.supplies,99999600);assert.deepEqual(remaining(),{troops:0,supplies:0});
  assert.equal((await h.api('/admin/moderation/delete',post(admin,deletion))).data.idempotent,true);
  assert.equal((await readConquest()).guild.troops,view.guild.troops);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);
  cases++;console.log('PASS deleted conquest commander keeps guild escrow, capacity overflow, arrival race fencing and exactly-once returns');
 }finally{calls+=h.calls;h.close();}
}

const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const compiled=spawnSync('python3',['-c',`
import json,sqlite3,sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in payload['migrations']:
    db.executescript(migration)
for name,limit in [('SQLITE_LIMIT_EXPR_DEPTH',100),('SQLITE_LIMIT_VARIABLE_NUMBER',100),('SQLITE_LIMIT_SQL_LENGTH',100000),('SQLITE_LIMIT_COMPOUND_SELECT',5),('SQLITE_LIMIT_FUNCTION_ARG',32),('SQLITE_LIMIT_COLUMN',100),('SQLITE_LIMIT_TRIGGER_DEPTH',10)]:
    db.setlimit(getattr(sqlite3,name),limit)
for statement in payload['statements']:
    db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
print(json.dumps({'preparedStatements':len(payload['statements']),'expressionDepthLimit':100}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()]}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(compiled.status,0,compiled.error?.message||compiled.stderr);
console.log('PASS deletion troop statements compile within D1 limits '+compiled.stdout.trim());
console.log(JSON.stringify({ok:true,cases,localHttpRequests:calls,productionRequests:0}));
