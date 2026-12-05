import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';

const PATH='/admin/cloistered-recovery',MIGRATION=readFileSync(new URL('./drizzle/0093_cloistered_account_recovery.sql',import.meta.url),'utf8');
const post=(p,body,expected=200)=>({method:'POST',token:p?.token,body,expected});
const count=(h,table)=>h.sql.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
const request=target=>({requestId:crypto.randomUUID(),confirmedPlayerId:target.user.id,confirmed:true});
const receipts=h=>h.sql.prepare('SELECT * FROM cloistered_recovery_requests ORDER BY actor_id,request_id').all();
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Recovery tests must never contact production');};
let checks=0,calls=0,maxBindings=0;
async function scenario(name,run,{throughMigration=Infinity}={}){
 const h=harness({throughMigration}),batch=h.db.batch.bind(h.db);
 h.db.batch=statements=>{for(const statement of statements){maxBindings=Math.max(maxBindings,statement.params.length);assert(statement.params.length<=100,'D1 binding limit');}return batch(statements);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
async function setup(h,{save=true,interim=false}={}){
 const admin=await h.session('復帰担当の主運営'),target=await h.session('既存の法皇'),peer=await h.session('別の領主');
 await h.api('/admin/claim',post(admin,{key:h.env.SENGOKU_ADMIN_KEY}));
 const succession=crypto.randomUUID();
 if(interim){
  h.sql.prepare('INSERT INTO court_interim_abdication_requests VALUES(?,?,?,?,?,?,?,?,?)').run(target.user.id,crypto.randomUUID(),peer.user.id,crypto.randomUUID(),'fixture',succession,crypto.randomUUID(),'{}',h.now);
  h.sql.prepare('INSERT INTO court_interim_retirements VALUES(?,?,?)').run(target.user.id,succession,h.now);
  h.sql.prepare('INSERT INTO court_interim_ordination_requests VALUES(?,?,?,?,?,?,?)').run(target.user.id,crypto.randomUUID(),succession,'fixture',crypto.randomUUID(),'{}',h.now);
 }else{
  h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(target.user.id,crypto.randomUUID(),peer.user.id,'fixture',succession,crypto.randomUUID(),'{}',h.now);
  h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(target.user.id,succession,peer.user.id,h.now);
  h.sql.prepare('INSERT INTO court_cloistered_emperors(user_id,succession_id,ordained_at) VALUES(?,?,?)').run(target.user.id,succession,h.now);
 }
 if(save){const game=h.fresh();game.state.home='sento_gosho';game.state.resources.gold=456789;h.sql.prepare('INSERT INTO player_saves(user_id,save_json,revision,updated_at) VALUES(?,?,17,?)').run(target.user.id,JSON.stringify(game),h.now);}
 assert.equal(h.sql.prepare("SELECT user_id FROM court_retirement_holders WHERE kind='cloistered-emperor'").get().user_id,target.user.id);
 return{admin,target,peer};
}
function preserved(h){return JSON.stringify(Object.fromEntries(['users','settings','player_saves','court_retired_emperors','court_cloistered_emperors','court_succession_requests','staff_members','deputy_operator_state','court_interim_retirements','court_interim_ordination_requests'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()])));}
const issue=async(h,admin,body,expected=200)=>(await h.api(PATH,post(admin,body,expected))).data;
const redeem=async(h,code,expected=200)=>(await h.api('/devices/link',post(null,{code,deviceName:'復帰用端末'},expected))).data;
const targetBanEpoch=(h,admin,target)=>h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,updated_at) VALUES(?,0,2,?,?)').run(target.user.id,admin.user.id,h.now);

try{
 await scenario('schema only and health readiness require the cleanup trigger',async h=>{
  // Keep the schema under test absent while supplying the current Worker's
  // unrelated tables, including authenticated real-time tax settlement.
  for(const {tag} of JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.filter(entry=>entry.idx>93))h.sql.exec(readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const{admin,target}=await setup(h),before=preserved(h);
  await h.api('/health',{expected:503});h.sql.exec(MIGRATION);
  assert.equal(preserved(h),before);assert.equal(count(h,'cloistered_recovery_requests'),0);
  assert.equal((await h.api('/health')).data.features.cloisteredAccountRecovery,true);
  const status=(await h.api(PATH,{token:admin.token})).data;assert.equal(status.available,true);assert.deepEqual(status.target,{id:target.user.id,name:target.user.name,title:'法皇',homeCastleName:'仙洞御所',hasCloudSave:true});
  h.sql.exec('DROP TRIGGER cloistered_recovery_delete_code');await h.api('/health',{expected:503});
 },{throughMigration:92});

 await scenario('all former logins may be lost while the exact account, roles, and save survive recovery',async h=>{
  const{admin,target}=await setup(h);target.token=null;
  const before=preserved(h),body=request(target),created=await issue(h,admin,body);
  assert.match(created.code,/^[0-9A-HJKMNP-TV-Z]{12}$/);assert.equal(created.idempotent,false);assert.equal(Date.parse(created.expiresAt)-Date.parse(created.serverNow),600000);
  assert.equal(created.target.id,target.user.id);assert.equal(preserved(h),before);
  assert.equal(count(h,'user_sessions'),0);assert.equal(receipts(h).length,1);
  assert(!JSON.stringify(receipts(h)).includes(created.code));assert(!JSON.stringify(receipts(h)).includes(h.env.SENGOKU_ADMIN_KEY));
  const linked=await redeem(h,created.code.toLowerCase().replace(/(.{4})/g,'$1-'));
  assert.equal(linked.user.id,target.user.id);assert.equal(linked.user.isAdmin,false);assert.equal(linked.user.isSento,true);
  assert.equal(count(h,'user_sessions'),1);assert.equal(count(h,'pairing_codes'),0);assert.equal(receipts(h)[0].redeemed_at,h.now);
  assert.equal(preserved(h),before);assert(!JSON.stringify(receipts(h)).includes(linked.token));
  assert.equal((await h.api('/me',{token:linked.token})).data.user.id,target.user.id);
  assert.equal((await h.api('/me',{token:admin.token})).data.user.isAdmin,true);
 });

 await scenario('ordinary staff, deputy, secondary, target, and anonymous actors cannot issue or inspect',async h=>{
  const{admin,target,peer}=await setup(h);
  const staff=await h.session('通常スタッフ');h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at) VALUES(?,?,?)').run(staff.user.id,admin.user.id,h.now);
  const secondary=await h.session('上皇のサブサブ運営');h.sql.prepare('INSERT INTO secondary_operator_state(id,user_id,term_id,appointed_by,appointed_at,revision) VALUES(1,?,?,?,?,1)').run(secondary.user.id,crypto.randomUUID(),admin.user.id,h.now);
  const deputy=await h.session('鹿児島のサブ運営');h.sql.prepare('INSERT INTO deputy_operator_state(id,user_id,term_id,appointed_by,appointed_at,revision) VALUES(1,?,?,?,?,1)').run(deputy.user.id,crypto.randomUUID(),admin.user.id,h.now);
  for(const actor of [null,peer,target,staff,secondary,deputy]){
   const expected=actor?403:401;await h.api(PATH,{token:actor?.token,expected});await issue(h,actor,request(target),expected);
  }
  assert.equal(count(h,'pairing_codes'),0);assert.equal(receipts(h).length,0);
 });

 await scenario('strict confirmations and no holder or cloud save are reported accurately',async h=>{
  const{admin,target,peer}=await setup(h,{save:false});
  const status=(await h.api(PATH,{token:admin.token})).data;assert.equal(status.target.hasCloudSave,false);
  const base=request(target);
  for(const body of [{...base,confirmed:false},{...base,requestId:'not-uuid'},{...base,targetPlayerId:peer.user.id},{...base,key:'unused'},{...base,confirmedPlayerId:undefined}])await issue(h,admin,body,400);
  await issue(h,admin,{...base,confirmedPlayerId:peer.user.id},409);
  await h.api(PATH+'?targetPlayerId='+peer.user.id,{token:admin.token,expected:400});
  await h.api(PATH,{method:'DELETE',token:admin.token,expected:405});
  delete h.env.SENGOKU_ADMIN_KEY;assert.equal((await h.api(PATH,{token:admin.token})).data.available,false);await issue(h,admin,base,503);
  h.sql.prepare('DELETE FROM court_cloistered_emperors WHERE user_id=?').run(target.user.id);
  const absent=(await h.api(PATH,{token:admin.token})).data;assert.equal(absent.available,false);assert.equal(absent.target,null);
  assert.equal(receipts(h).length,0);
 });

 await scenario('lost responses and concurrent retries return the same still-unused code',async h=>{
  const{admin,target}=await setup(h,{interim:true}),body=request(target);
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO cloistered_recovery_requests')))return;h.afterBatch=null;throw Error('synthetic lost recovery response');};
  await issue(h,admin,body,500);assert.equal(receipts(h).length,1);
  const first=await issue(h,admin,body);assert.equal(first.idempotent,true);
  const repeated=await issue(h,admin,{...body,requestId:body.requestId.toUpperCase()});assert.equal(repeated.code,first.code);assert.equal(repeated.expiresAt,first.expiresAt);
  assert.equal(receipts(h).length,1);assert.equal(count(h,'pairing_codes'),1);
  h.resetRates();const fresh=request(target),both=await Promise.all([issue(h,admin,fresh),issue(h,admin,fresh)]);
  assert.equal(both[0].code,both[1].code);assert.equal(both.filter(x=>x.idempotent).length,1);assert.equal(count(h,'pairing_codes'),1);
 });

 await scenario('redemption is single use and consumed, expired, or superseded requests never regenerate a code',async h=>{
  const{admin,target}=await setup(h),body=request(target),created=await issue(h,admin,body);
  const both=await Promise.all([redeem(h,created.code,null),redeem(h,created.code,null)]);
  assert.equal(both.filter(x=>x.ok).length,1);assert.equal(both.find(x=>!x.ok).error.code,'PAIR_CODE_EXPIRED');
  await issue(h,admin,body,410);assert.equal(count(h,'user_sessions'),1);assert.equal(count(h,'pairing_codes'),0);
  const expiredBody=request(target),expired=await issue(h,admin,expiredBody);h.now+=600000;
  await issue(h,admin,expiredBody,410);await redeem(h,expired.code,410);
  h.resetRates();const oldBody=request(target),old=await issue(h,admin,oldBody),fresh=await issue(h,admin,request(target));
  assert.notEqual(old.code,fresh.code);await issue(h,admin,oldBody,410);await redeem(h,old.code,410);assert.equal(count(h,'pairing_codes'),1);
  assert.equal((await redeem(h,fresh.code)).user.id,target.user.id);
 });

 await scenario('role and account changes at commit cannot create a code',async h=>{
  const{admin,target,peer}=await setup(h),body=request(target);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO cloistered_recovery_requests')))return;h.beforeBatch=null;h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(peer.user.id);};
  await issue(h,admin,body,409);assert.equal(receipts(h).length,0);assert.equal(count(h,'pairing_codes'),0);
  h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(admin.user.id);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO cloistered_recovery_requests')))return;h.beforeBatch=null;targetBanEpoch(h,admin,target);};
  await issue(h,admin,request(target),409);assert.equal(receipts(h).length,0);assert.equal(count(h,'pairing_codes'),0);
 });

 await scenario('issuer demotion and target role or moderation changes invalidate issued codes and retries',async h=>{
  const{admin,target,peer}=await setup(h),body=request(target),created=await issue(h,admin,body);
  h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(peer.user.id);
  await redeem(h,created.code,410);await issue(h,admin,body,403);assert.equal(count(h,'user_sessions'),0);
  h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(admin.user.id);
  targetBanEpoch(h,admin,target);await redeem(h,created.code,410);await issue(h,admin,body,409);
  const newBody=request(target),fresh=await issue(h,admin,newBody);
  h.sql.prepare('UPDATE court_cloistered_emperors SET ordained_at=ordained_at+1 WHERE user_id=?').run(target.user.id);h.now++;
  await redeem(h,fresh.code,410);await issue(h,admin,newBody,409);assert.equal(count(h,'user_sessions'),0);
 });

 await scenario('transaction failure rolls back audit insertion and existing pairing replacement',async h=>{
  const{admin,target}=await setup(h),ordinary=(await h.api('/devices/pair-code',post(target,{}))).data,body=request(target);
  const prior=h.sql.prepare('SELECT * FROM pairing_codes').all();
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO cloistered_recovery_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_recovery_fixture SET value=1'));};
  await issue(h,admin,body,500);assert.equal(receipts(h).length,0);assert.deepEqual(h.sql.prepare('SELECT * FROM pairing_codes').all(),prior);
  assert.equal((await redeem(h,ordinary.code)).user.id,target.user.id);
  const after=await issue(h,admin,body);assert.equal(after.idempotent,false);assert.equal(receipts(h).length,1);
 });

 await scenario('the last response check withholds a code after the primary owner changes',async h=>{
  const{admin,target,peer}=await setup(h);let checks=0;
  h.beforeStatement=query=>{if(!query.startsWith('SELECT 1 AS allowed WHERE EXISTS(SELECT 1 FROM cloistered_recovery_requests q JOIN pairing_codes'))return;if(++checks!==2)return;h.beforeStatement=null;h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(peer.user.id);};
  const denied=await issue(h,admin,request(target),409);assert.equal(denied.error.code,'CLOISTERED_RECOVERY_CHANGED');assert(!Object.hasOwn(denied,'code'));
  assert.equal(receipts(h).length,1);assert.equal(count(h,'user_sessions'),0);
 });

 await scenario('ambiguous canonical holder data fails closed even for an already-issued code',async h=>{
  const{admin,target}=await setup(h),body=request(target),created=await issue(h,admin,body);
  const schema=h.sql.prepare("SELECT sql FROM sqlite_master WHERE type='view' AND name='court_retirement_holders'").get().sql;
  const select=schema.slice(schema.indexOf(' AS\n')+4);assert(select.startsWith('SELECT'));
  h.sql.exec('DROP VIEW court_retirement_holders');h.sql.exec('CREATE VIEW court_retirement_holders AS '+select+' UNION ALL '+select);
  const status=(await h.api(PATH,{token:admin.token})).data;assert.equal(status.target,null);assert.equal(status.available,false);
  await issue(h,admin,request(target),409);await redeem(h,created.code,410);assert.equal(count(h,'user_sessions'),0);
 });

 await scenario('issuer moderation and target readmission generations invalidate outstanding codes',async h=>{
  const{admin,target,peer}=await setup(h),created=await issue(h,admin,request(target));
  h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,expelled_by,expelled_at,resumed_at) VALUES(?,1,0,'sento_gosho',0,'lord',?,?,?)").run(target.user.id,admin.user.id,h.now,h.now);
  await redeem(h,created.code,410);
  const newer=await issue(h,admin,request(target));
  h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,updated_at) VALUES(?,0,2,?,?)').run(admin.user.id,peer.user.id,h.now);
  await redeem(h,newer.code,410);assert.equal(count(h,'user_sessions'),0);
 });

 await scenario('ordinary pairing remains independent; deleting recovery audit removes its capability',async h=>{
  const{admin,target,peer}=await setup(h),before=preserved(h),code=await issue(h,admin,request(target));
  h.sql.exec('DELETE FROM cloistered_recovery_requests');assert.equal(count(h,'pairing_codes'),0);await redeem(h,code.code,410);
  const ordinary=(await h.api('/devices/pair-code',post(peer,{}))).data;
  assert.equal((await redeem(h,ordinary.code)).user.id,peer.user.id);assert.equal(receipts(h).length,0);
  assert.equal((await h.api('/me',{token:target.token})).data.user.id,target.user.id);
  assert.equal(preserved(h),before);
 });

 await scenario('permanent account deletion removes the issued recovery receipt without preserving an orphan code',async h=>{
  const{admin,target,peer}=await setup(h),created=await issue(h,admin,request(target));
  await h.api('/admin/moderation',post(admin,{targetPlayerId:target.user.id,action:'ban',requestId:crypto.randomUUID(),expectedRevision:0,reason:'隔離した復帰削除試験'}));
  const deleted=(await h.api('/admin/moderation/delete',post(admin,{targetPlayerId:target.user.id,confirmedPlayerId:target.user.id,expectedRevision:1,requestId:crypto.randomUUID()}))).data;
  assert.equal(deleted.deleted,true);assert.equal(receipts(h).length,0);assert.equal(count(h,'pairing_codes'),0);
  await redeem(h,created.code,410);assert(h.sql.prepare('SELECT 1 FROM users WHERE id=?').get(peer.user.id));
  assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);
 });

 await scenario('pairing row tampering cannot detach a recovery code from its audit and rate limits bound issuance',async h=>{
  const{admin,target}=await setup(h),body=request(target),created=await issue(h,admin,body);
  h.sql.exec('UPDATE pairing_codes SET created_at=created_at+1');await redeem(h,created.code,410);
  for(let i=0;i<4;i++)await issue(h,admin,request(target));
  const limited=await h.api(PATH,post(admin,request(target),429));assert.equal(limited.data.error.code,'RATE_LIMITED');assert(Number(limited.response.headers.get('retry-after'))>0);
  assert.equal(receipts(h).length,5);assert.equal(count(h,'user_sessions'),0);
 });
 console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:0}));
}finally{globalThis.fetch=network;}
