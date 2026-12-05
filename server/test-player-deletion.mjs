import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {deletionSchema} from './player-deletion-schema.js';

let cases=0,calls=0;const statements=new Map();
const rows=(h,table)=>h.sql.prepare('SELECT * FROM '+table).all();
const body=(target,revision=1)=>({targetPlayerId:target.user.id,confirmPlayerId:target.user.id,expectedRevision:revision,requestId:crypto.randomUUID()});
const ban=async(h,admin,target)=>h.api('/admin/moderation',post(admin,{targetPlayerId:target.user.id,action:'ban',requestId:crypto.randomUUID(),expectedRevision:0,reason:'消去の試験'}));
const remove=(h,admin,target,raw=body(target),expected=200)=>h.api('/admin/moderation/delete',post(admin,raw,expected));
async function setup(h,{withSaves=false}={}){
 const admin=await h.session('完全削除の運営');await h.api('/admin/claim',post(admin,{key:h.env.SENGOKU_ADMIN_KEY}));
 const target=withSaves?await fixture(h,'消去する領主',{startCastle:'kiyosu'}):await h.session('消去する領主');
 const peer=withSaves?await fixture(h,'残す領主',{startCastle:'inuyama'}):await h.session('残す領主');
 return{admin,target,peer};
}
function intercept(h,fn){let hit=false;h.beforeBatch=async ss=>{if(hit||!ss.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests')))return;hit=true;h.beforeBatch=null;await fn();};return()=>assert(hit,'The deletion commit fence was exercised');}
function noOriginalReferences(h,id){
 assert.equal(h.sql.prepare('SELECT * FROM users WHERE id=?').get(id),undefined);
 for(const table of deletionSchema)for(const fk of table.fks)if(fk.table==='users')for(const field of fk.from)assert.equal(h.sql.prepare(`SELECT COUNT(*) n FROM "${table.name}" WHERE "${field}"=?`).get(id).n,0,table.name+'.'+field);
 assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.equal(rows(h,'player_deletion_rows').length,0,'No temporary deletion marks survive a committed transaction');
}
async function scope(name,test){const h=harness();try{await test(h);cases++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Deletion regressions must never contact production');};
try{
await scope('schema inventory covers every existing table and foreign-key relationship',async h=>{
 const actual=h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'player_deletion_%' AND name<>'users' ORDER BY name").all().map(r=>r.name);
 assert.deepEqual(deletionSchema.map(t=>t.name),actual);
 for(const table of deletionSchema){
  assert.deepEqual(table.columns,h.sql.prepare('PRAGMA table_info('+table.name+')').all().map(c=>c.name));
  const found=h.sql.prepare('PRAGMA foreign_key_list('+table.name+')').all();
  assert.equal(table.fks.reduce((n,fk)=>n+fk.from.length,0),found.length,table.name);
 }
});
await scope('deletion removes original identity, every device, save, name, presence and private data atomically',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true});
 const code=(await h.api('/devices/pair-code',post(target,{}))).data;
 const linked=(await h.api('/devices/link',{method:'POST',body:{code:code.code,deviceName:'削除される別端末'}})).data;
 await h.api('/presence',post(target,{deviceId:target.deviceId,online:true}));
 const peerBefore=row(h,peer);await ban(h,admin,target);const request=body(target);
 const detail=(await h.api('/admin/moderation/target?playerId='+target.user.id,{token:admin.token})).data;assert.equal(detail.canDelete,true);
 h.beforeBatch=ss=>{if(ss.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests')))for(const s of ss){assert(s.params.length<=100);assert(Buffer.byteLength(s.sql)<=100000);statements.set(s.sql,{sql:s.sql,params:s.params});}};
 const first=(await remove(h,admin,target,request)).data;assert.equal(first.deleted,true);assert.equal(first.idempotent,false);assert.equal(first.cleanupPendingObjects,0);assert.equal(first.receipt.actorPlayerId,admin.user.id);assert.equal(first.receipt.targetPlayerId,target.user.id);assert(!JSON.stringify(first).includes(target.user.name));
 noOriginalReferences(h,target.user.id);assert.deepEqual(row(h,peer),peerBefore);
 const anonymous=h.sql.prepare("SELECT * FROM users WHERE id GLOB 'system:deleted-player:*'").all();assert.equal(anonymous.length,1);assert.equal(anonymous[0].name,'削除済みの領主');assert.equal(anonymous[0].clan,'');assert(!/^[a-f0-9]{64}$/.test(anonymous[0].token_hash));assert.equal(row(h,{user:anonymous[0]}),undefined);
 for(const token of [target.token,linked.token])for(const path of ['/me','/sync','/devices/pair-code']){const r=await h.api(path,{token,method:path==='/devices/pair-code'?'POST':'GET',...(path==='/devices/pair-code'?{body:{}}:{}),expected:null});assert([401,403].includes(r.response.status));}
 assert.deepEqual((await h.api('/admin/moderation/bans',{token:admin.token})).data.bans,[]);
 assert.deepEqual((await h.api('/admin/moderation/players?q='+encodeURIComponent('削除済み'),{token:admin.token})).data.players,[]);
 const replay=(await remove(h,admin,target,request)).data;assert.equal(replay.idempotent,true);assert.deepEqual(replay.receipt,first.receipt);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM users WHERE id GLOB 'system:deleted-player:*'").get().n,1);
 const restoredName=await h.session(target.user.name);assert.notEqual(restoredName.user.id,target.user.id,'A newly created identity is never restoration of deleted credentials');
});
await scope('deleting a banned player removes their exact recovery backup while preserving another player\'s receipt',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true});
 const insert=h.sql.prepare('INSERT INTO nabeshima_saga_recovery_receipts(id,user_id,campaign_id,source_event_id,source_save_revision,source_save_json,source_seat_epoch,source_seat_revision,source_resident_revision,recovered_elapsed_ms,recovered_running,recovered_at,commit_token) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
 for(const owner of [target,peer]){const prior=row(h,owner);insert.run('recovery-'+owner.user.id,owner.user.id,save(h,owner).state.walking.campaignId,'cpu-recovery-'+owner.user.id,prior.revision,prior.save_json,2,2,2,60000,0,h.now,crypto.randomUUID());}
 const peerBefore=row(h,peer),peerReceipt=h.sql.prepare('SELECT * FROM nabeshima_saga_recovery_receipts WHERE user_id=?').get(peer.user.id);
 assert.equal(rows(h,'nabeshima_saga_recovery_receipts').length,2);
 await ban(h,admin,target);
 assert.equal(rows(h,'nabeshima_saga_recovery_receipts').length,2,'BAN alone retains the exact recovery backups');
 const deleted=(await remove(h,admin,target)).data;assert.equal(deleted.deleted,true);
 noOriginalReferences(h,target.user.id);
 assert.deepEqual(rows(h,'nabeshima_saga_recovery_receipts'),[peerReceipt],'The private backup must be erased, not reassigned to an anonymous identity');
 assert.deepEqual(row(h,peer),peerBefore);
});
await scope('tournament history survives winner and organizer deletion without reviving their government',async h=>{
 const{admin,target,peer}=await setup(h),third=await h.session('大会第三位'),fourth=await h.session('大会第四位');
 const people=[target,peer,third,fourth],eventId='tb_'+crypto.randomUUID().replaceAll('-',''),governmentId='sg_'+crypto.randomUUID().replaceAll('-','');
 const result={id:eventId,name:'天下分け目の合戦',createdAt:h.now,governmentId,governmentName:'天下分け目幕府',expiresAt:h.now+15*86400000,winnerId:target.user.id,
  participants:people.map((p,i)=>({seed:i+1,playerId:p.user.id,name:p.user.name,totalTroops:4000-i*1000,militaryPower:4000-i*1000,combatPower:5000-i*1000})),
  matches:[{id:'semi-1',round:'semifinal',aId:target.user.id,bId:fourth.user.id,winnerId:target.user.id,aPower:5000,bPower:2000},{id:'semi-2',round:'semifinal',aId:peer.user.id,bId:third.user.id,winnerId:peer.user.id,aPower:4000,bPower:3000},{id:'final',round:'final',aId:peer.user.id,bId:target.user.id,winnerId:target.user.id,aPower:4000,bPower:5000},{id:'third',round:'third',aId:third.user.id,bId:fourth.user.id,winnerId:third.user.id,aPower:3000,bPower:2000}],
  standings:people.map((p,i)=>({rank:i+1,playerId:p.user.id,name:p.user.name}))};
 h.sql.prepare("INSERT INTO shogunate_rights(id,user_id,source_type,source_id,title,earned_at,opened_at,government_name) VALUES(?,?,'event',?,'天下分け目の合戦',?,?,'天下分け目幕府')").run(governmentId,target.user.id,eventId,h.now,h.now);
 h.sql.prepare('INSERT INTO tenka_battle_events(id,creator_id,government_id,created_at,result_json) VALUES(?,?,?,?,?)').run(eventId,target.user.id,governmentId,h.now,JSON.stringify(result));
 for(const [i,p]of people.entries())h.sql.prepare('INSERT INTO tenka_battle_participants(event_id,user_id,seed,rank) VALUES(?,?,?,?)').run(eventId,p.user.id,i+1,i+1);
 for(const p of [target,peer])h.sql.prepare('INSERT INTO tenka_battle_requests(actor_id,request_id,event_id,request_hash,commit_token,result_json,created_at) VALUES(?,?,?,?,?,?,?)').run(p.user.id,'start-'+p.user.id,eventId,'hash','token',JSON.stringify({eventId,requestId:'start-'+p.user.id,winnerId:target.user.id,governmentId}),h.now);
 await ban(h,admin,target);await remove(h,admin,target);noOriginalReferences(h,target.user.id);
 assert.equal(rows(h,'tenka_battle_events').length,1);assert.equal(rows(h,'tenka_battle_participants').length,4);
 assert.equal(h.sql.prepare('SELECT * FROM shogunate_rights WHERE id=?').get(governmentId),undefined,'Deleted winner loses the government; shared event never recreates it');
 const event=rows(h,'tenka_battle_events')[0],redacted=JSON.parse(event.result_json),alias=event.creator_id;
 assert(alias.startsWith('system:deleted-player:'));assert.equal(redacted.winnerId,alias);assert.equal(redacted.participants[0].name,'削除済みの領主');assert.equal(redacted.standings[0].playerId,alias);
 assert.deepEqual(redacted.participants.slice(1),result.participants.slice(1));assert.deepEqual(redacted.standings.slice(1),result.standings.slice(1));
 assert.deepEqual(redacted.matches.map(m=>[m.id,m.round,m.aPower,m.bPower]),result.matches.map(m=>[m.id,m.round,m.aPower,m.bPower]));
 assert(!event.result_json.includes(target.user.id));assert(!event.result_json.includes(target.user.name));assert.equal(redacted.governmentName,'天下分け目幕府');
 const requests=rows(h,'tenka_battle_requests');assert.equal(requests.length,1);assert.equal(requests[0].actor_id,peer.user.id);assert.equal(JSON.parse(requests[0].result_json).winnerId,alias);
 assert.equal(h.sql.prepare('SELECT user_id FROM tenka_battle_participants WHERE event_id=? AND rank=1').get(eventId).user_id,alias);
 await ban(h,admin,peer);await remove(h,admin,peer);noOriginalReferences(h,peer.user.id);
 assert.equal(rows(h,'tenka_battle_events').length,1);assert.equal(rows(h,'tenka_battle_participants').length,4);assert.equal(rows(h,'tenka_battle_requests').length,0);
 const finalResult=JSON.parse(rows(h,'tenka_battle_events')[0].result_json);assert.equal(finalResult.standings[0].playerId,alias);assert.notEqual(finalResult.standings[1].playerId,alias);assert.equal(finalResult.standings[1].name,'削除済みの領主');
});
await scope('authorization, current BAN, revision and exact typed ID are mandatory',async h=>{
 const{admin,target,peer}=await setup(h);
 await remove(h,peer,target,body(target),403);await remove(h,admin,target,body(target),409);
 await ban(h,admin,target);
 await remove(h,admin,target,{...body(target),confirmPlayerId:peer.user.id},400);
 const missing=body(target);delete missing.confirmPlayerId;await remove(h,admin,target,missing,400);
 await remove(h,admin,target,body(target,2),409);
 await remove(h,admin,admin,body(admin),400);
 assert(h.sql.prepare('SELECT 1 FROM users WHERE id=?').get(target.user.id));assert.equal(rows(h,'player_deletion_requests').length,0);
 const before=rows(h,'users');const check=intercept(h,async()=>{await h.api('/admin/moderation',post(admin,{targetPlayerId:target.user.id,action:'unban',requestId:crypto.randomUUID(),expectedRevision:1}));});
 await remove(h,admin,target,body(target),409);check();assert.equal(rows(h,'player_deletion_requests').length,0);assert.equal(rows(h,'users').length,before.length);assert.equal((await h.api('/me',{token:target.token})).data.user.id,target.user.id);
});
await scope('operator changes and partial failures cannot leave a receipt or partially erased account',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true});await ban(h,admin,target);const before=row(h,target),request=body(target);
 h.sql.exec(`CREATE TRIGGER deletion_failure BEFORE DELETE ON player_saves WHEN OLD.user_id='${target.user.id}' BEGIN SELECT RAISE(ABORT,'test atomic deletion failure'); END`);
 await remove(h,admin,target,request,500);assert.deepEqual(row(h,target),before);assert.equal(rows(h,'player_deletion_requests').length,0);assert.equal(rows(h,'player_deletion_rows').length,0);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM users WHERE id GLOB 'system:deleted-player:*'").get().n,0);
 h.sql.exec('DROP TRIGGER deletion_failure');
 const check=intercept(h,async()=>h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(peer.user.id));
 await remove(h,admin,target,request,403);check();assert.deepEqual(row(h,target),before);assert.equal(rows(h,'player_deletion_requests').length,0);
});
await scope('lost committed replies and concurrent duplicate requests cannot repeat deletion',async h=>{
 const{admin,target}=await setup(h);await ban(h,admin,target);const request=body(target);
 h.afterBatch=ss=>{if(ss.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests'))){h.afterBatch=null;throw Error('test lost deletion response');}};
 await remove(h,admin,target,request,500);noOriginalReferences(h,target.user.id);
 assert.equal((await remove(h,admin,target,request)).data.idempotent,true);
 const changed={...request,expectedRevision:2};await remove(h,admin,target,changed,409);
 const other=await h.session('重複消去の領主');await ban(h,admin,other);const twice=body(other);let count=0,release;const waiting=new Promise(resolve=>release=resolve);
 h.beforeBatch=async ss=>{if(!ss.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests')))return;if(++count===2){h.beforeBatch=null;release();}await waiting;};
 const both=await Promise.all([remove(h,admin,other,twice),remove(h,admin,other,twice)]);assert.deepEqual(both.map(r=>r.data.idempotent).sort(),[false,true]);assert.equal(rows(h,'player_deletion_requests').length,2);noOriginalReferences(h,other.user.id);
});
await scope('the surviving participants keep letters for either pair ordering and after sequential deletions',async h=>{
 const{admin,target,peer}=await setup(h),other=await h.session('別の書状の送り主');const all=[target,peer,other].sort((a,b)=>a.user.id.localeCompare(b.user.id)),middle=all[1],left=all[0],right=all[2];
 const send=(from,to,text)=>h.api('/letters',post(from,{targetPlayerId:to.user.id,destination:'player',text,requestId:crypto.randomUUID()}));
 const a=(await send(middle,left,'削除する本人の書状')).data.thread,b=(await send(middle,right,'本人からの書状')).data.thread;
 await h.api('/letters/'+a.id+'/messages',post(left,{text:'左の領主が書いた文章は残す',requestId:crypto.randomUUID()}));await h.api('/letters/'+b.id+'/messages',post(right,{text:'右の領主が書いた文章は残す',requestId:crypto.randomUUID()}));
 await ban(h,admin,middle);await remove(h,admin,middle);noOriginalReferences(h,middle.user.id);
 for(const [owner,thread]of[[left,a],[right,b]]){const after=(await h.api('/letters/'+thread.id,{token:owner.token})).data;assert.equal(after.thread.peer.name,'削除済みの領主');assert.equal(after.messages.length,1);assert(after.messages[0].text.includes('文章は残す'));}
 await ban(h,admin,left);await remove(h,admin,left);noOriginalReferences(h,left.user.id);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);
 const pair=h.sql.prepare('SELECT user_a,user_b FROM base_letter_threads WHERE id=?').get(a.id);assert(pair.user_a<pair.user_b);assert.notEqual(pair.user_a,pair.user_b);
});
await scope('guild leadership and treasury transfer while other players\' trade refunds remain claimable',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true});
 const guild=(await h.api('/guild',post(target,{name:'残る同盟'}))).data.guild.id;await h.api('/guild/join',post(peer,{guildId:guild}));
 h.sql.prepare('UPDATE guild_treasuries SET gold=1234,rice=5678 WHERE guild_id=?').run(guild);
 const treasury=h.sql.prepare('SELECT * FROM guild_treasuries WHERE guild_id=?').get(guild);
 const proposal=(await h.api('/trades',post(peer,{targetPlayerId:target.user.id,offer:{gold:321},want:{rice:1},requestId:crypto.randomUUID(),deviceId:peer.deviceId,expectedRevision:row(h,peer).revision}))).data;
 await ban(h,admin,target);const delivery=h.sql.prepare('SELECT * FROM trade_deliveries WHERE recipient_id=?').get(peer.user.id);assert(delivery);const peerBefore=row(h,peer);
 await remove(h,admin,target);noOriginalReferences(h,target.user.id);assert.deepEqual(row(h,peer),peerBefore);assert.deepEqual(h.sql.prepare('SELECT * FROM guild_treasuries WHERE guild_id=?').get(guild),treasury);assert.equal(h.sql.prepare('SELECT owner_id FROM guilds WHERE id=?').get(guild).owner_id,peer.user.id);assert.deepEqual(h.sql.prepare('SELECT * FROM trade_deliveries WHERE recipient_id=?').get(peer.user.id),delivery);
 const trade=h.sql.prepare('SELECT * FROM trades WHERE id=?').get(delivery.trade_id);assert.equal(trade.recipient_name,'削除済みの領主');
 const claimed=(await h.api('/trades/'+delivery.trade_id+'/claim',post(peer,{requestId:crypto.randomUUID(),deviceId:peer.deviceId,expectedRevision:row(h,peer).revision}))).data;assert(claimed);assert.equal(h.sql.prepare('SELECT claimed_at FROM trade_deliveries WHERE trade_id=?').get(delivery.trade_id).claimed_at,h.now);
});
await scope('retired administrative provenance survives without retaining the original role or personal save',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true});
 h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id,appointed_elapsed_ms) VALUES(?,?,?,?,?)').run(peer.user.id,target.user.id,h.now,'existing-staff-term',0);
 h.sql.prepare('INSERT INTO secondary_operator_state(id,user_id,term_id,revision,appointed_by,appointed_at,updated_at) VALUES(1,?,?,1,?,?,?)').run(target.user.id,'deleted-secondary-term',admin.user.id,h.now,h.now);
 await ban(h,admin,target);const peerSave=row(h,peer);await remove(h,admin,target);noOriginalReferences(h,target.user.id);
 assert.equal(h.sql.prepare('SELECT user_id FROM secondary_operator_state WHERE id=1').get().user_id,null);
 const remaining=h.sql.prepare('SELECT * FROM staff_members WHERE user_id=?').get(peer.user.id);assert(remaining.appointed_by.startsWith('system:deleted-player:'));assert.deepEqual(row(h,peer),peerSave);
});
await scope('deleting a former successor preserves a cloistered emperor alongside the separate secondary emperor',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true}),secondary=await h.session('残る室町殿の上皇');
 const term=crypto.randomUUID();h.sql.prepare('INSERT INTO court_succession_requests(actor_id,request_id,target_id,request_hash,commit_token,source_appointment_token,result_json,created_at) VALUES(?,?,?,?,?,?,?,?)').run(peer.user.id,crypto.randomUUID(),target.user.id,'hash',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors(user_id,succession_id,successor_id,retired_at) VALUES(?,?,?,?)').run(peer.user.id,term,target.user.id,h.now);
 h.sql.prepare('INSERT INTO court_cloistered_emperors(user_id,succession_id,ordained_at,revision) VALUES(?,?,?,1)').run(peer.user.id,term,h.now);
 h.sql.prepare('INSERT INTO secondary_operator_state(id,user_id,term_id,revision,appointed_by,appointed_at,updated_at) VALUES(1,?,?,1,?,?,?)').run(secondary.user.id,'remaining-secondary-term',admin.user.id,h.now,h.now);
 await ban(h,admin,target);const prior=row(h,peer);await remove(h,admin,target);noOriginalReferences(h,target.user.id);
 assert.equal(h.sql.prepare('SELECT kind FROM court_retirement_holders WHERE user_id=?').get(peer.user.id).kind,'cloistered-emperor');assert.deepEqual(row(h,peer),prior);
 assert.equal(h.sql.prepare('SELECT user_id FROM secondary_operator_state WHERE id=1').get().user_id,secondary.user.id);
 assert.equal((await h.api('/me',{token:peer.token})).data.user.isSento,true);
});
await scope('paid shared construction survives deletion and an in-flight stale completion safely rereads attribution',async h=>{
 const{admin,target,peer}=await setup(h,{withSaves:true});
 await h.api('/admin/staff',post(admin,{targetPlayerId:target.user.id,action:'appoint',requestId:crypto.randomUUID()}));
 await h.api('/sync?deviceId='+target.deviceId,{token:target.token});
 const before=(await h.api('/staff/base',{token:admin.token})).data.staffBase;
 const started=(await h.api('/staff/base/upgrade',post(target,{kind:'building',id:'farm',deviceId:target.deviceId,expectedRevision:row(h,target).revision,baseRevision:before.revision,requestId:crypto.randomUUID()}))).data;
 await ban(h,admin,target);const peerBefore=row(h,peer);let deleted=false;
 h.sql.prepare("UPDATE world_clock SET base_elapsed_ms=?,anchor_real_ms=?,running=1,speed=1,revision=revision+1 WHERE id='world-v1'").run(started.receipt.completesElapsedMs+1,h.now);
 h.beforeBatch=async ss=>{if(deleted||!ss[0]?.sql.startsWith('UPDATE staff_base SET state_json='))return;h.beforeBatch=null;deleted=true;await remove(h,admin,target);};
 const complete=(await h.api('/staff/base',{token:admin.token})).data.staffBase;assert(deleted,'Deletion must intersect the actual old construction completion snapshot');
 noOriginalReferences(h,target.user.id);assert.equal(complete.buildings.farm,started.receipt.targetLevel);assert.equal(complete.jobs.length,0);assert.deepEqual(row(h,peer),peerBefore);
 const credit=h.sql.prepare('SELECT actor_id,target_level FROM court_contributions WHERE job_id=?').get(started.receipt.jobId);assert(credit.actor_id.startsWith('system:deleted-player:'));assert.equal(credit.target_level,started.receipt.targetLevel);
 const shared=JSON.parse(h.sql.prepare("SELECT state_json FROM staff_base WHERE id='kyoto_gosho'").get().state_json);assert(!JSON.stringify(shared).includes(target.user.id));assert.equal(shared.history.at(-1).startedBy.name,'削除済みの領主');
});
await scope('deleting a former Edo sponsor removes personal receipts while preserving paid national works and other players',async h=>{
 const target=await fixture(h,'削除する元江戸城領主',{admin:true}),peer=await fixture(h,'天下普請を利用する領主',{startCastle:'inuyama'}),admin=await h.session('後任の江戸城領主');
 updateSave(h,target,state=>{state.resources={gold:90000000,rice:90000000,wood:90000000,stone:90000000};});
 const model=globalThis.SengokuInfrastructure,view=(await h.api('/infrastructure',{token:target.token})).data.infrastructure;
 const built=(await h.api('/infrastructure/action',post(target,{action:'build',region:model.REGIONS[0],facilityIds:['highway'],requestId:crypto.randomUUID(),deviceId:target.deviceId,expectedRevision:row(h,target).revision,infrastructureRevision:view.revision}))).data;
 assert.equal(rows(h,'national_infrastructure_requests').length,1);
 const publicBefore=(await h.api('/infrastructure',{token:peer.token})).data.infrastructure;assert.equal(publicBefore.history[0].actorName,target.user.name);
 const shared=rows(h,'national_infrastructure_state'),peerBefore=row(h,peer);
 h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(admin.user.id);
 await ban(h,admin,target);await remove(h,admin,target);noOriginalReferences(h,target.user.id);
 assert.equal(rows(h,'national_infrastructure_requests').length,0);
 assert.deepEqual(rows(h,'national_infrastructure_state'),shared);assert.deepEqual(row(h,peer),peerBefore);
 h.now=built.infrastructure.projects[0].completesAt+1;
 const publicAfter=(await h.api('/infrastructure',{token:peer.token})).data.infrastructure;
 assert.equal(publicAfter.history.length,0);assert.equal(publicAfter.summary.active,1);
 assert.deepEqual(publicAfter.projects,publicBefore.projects);assert.deepEqual(publicAfter.summary.totalInvestment,publicBefore.summary.totalInvestment);
 assert(!JSON.stringify(publicAfter).includes(target.user.id));assert(!JSON.stringify(publicAfter).includes(target.user.name));
 assert.deepEqual(row(h,peer),peerBefore);
});
await scope('same-name survivors and unrelated text are preserved, and avatar cleanup retries durably',async h=>{
 const{admin,target,peer}=await setup(h);await ban(h,admin,target);const same=await h.session(target.user.name);
 h.sql.prepare("INSERT INTO messages(room_key,channel,user_id,body,created_at) VALUES('world','world',?,?,?)").run(peer.user.id,target.user.name+'について他の人が書いた文',h.now);
 const objectKey='avatars/'+target.user.id+'/'+crypto.randomUUID()+'.jpg';await h.bucket.put(objectKey,new Uint8Array([1,2,3]));h.sql.prepare("INSERT INTO user_avatars(user_id,version,object_key,content_type,byte_length,updated_at) VALUES(?,?,?,'image/jpeg',3,?)").run(target.user.id,'a'.repeat(64),objectKey,h.now);
 const request=body(target);h.bucket.beforeDelete=()=>{throw Error('R2 transient test failure');};
 const first=(await remove(h,admin,target,request)).data;assert.equal(first.cleanupPendingObjects,1);assert.equal(rows(h,'player_deletion_objects').length,1);noOriginalReferences(h,target.user.id);assert.equal(h.sql.prepare('SELECT name FROM users WHERE id=?').get(same.user.id).name,target.user.name);assert.equal(rows(h,'messages')[0].body,target.user.name+'について他の人が書いた文');
 h.bucket.beforeDelete=null;await h.api('/admin/moderation/bans',{token:admin.token});assert.equal(rows(h,'player_deletion_objects').length,0,'A later BAN-list refresh retries durable cleanup without a stored client request');const replay=(await remove(h,admin,target,request)).data;assert.equal(replay.idempotent,true);assert.equal(replay.cleanupPendingObjects,0);assert.equal(rows(h,'player_deletion_objects').length,0);assert(!h.bucket.objects.has(objectKey));
});
await scope('a realistic retained history anonymizes identities without changing counterpart outcomes',async h=>{
 const{admin,target,peer}=await setup(h);const incoming=h.sql.prepare('INSERT INTO field_battles(id,attacker_id,defender_id,occurred_elapsed_ms,result_json,created_at) VALUES(?,?,?,?,?,?)');
 for(let i=0;i<1000;i++)incoming.run('fb_deletion_history_'+i,target.user.id,peer.user.id,i*60000,JSON.stringify({attacker:{id:target.user.id,name:target.user.name,avatarVersion:'private-avatar'},defender:{id:peer.user.id,name:peer.user.name},loot:{gold:i,rice:17},won:i%2===0}),h.now+i);
 await ban(h,admin,target);let statementCount=0,batchMs=0;const original=h.db.batch;
 h.db.batch=async ss=>{if(!ss.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests')))return original(ss);statementCount=ss.length;const started=performance.now();try{return await original(ss);}finally{batchMs=performance.now()-started;}};
 await remove(h,admin,target);noOriginalReferences(h,target.user.id);const retained=rows(h,'field_battles');assert.equal(retained.length,1000);
 for(const battle of retained){const result=JSON.parse(battle.result_json);assert.equal(result.attacker.name,'削除済みの領主');assert.equal(result.attacker.avatarVersion,null);assert.equal(result.defender.name,peer.user.name);assert.equal(result.loot.rice,17);assert(!battle.result_json.includes(target.user.id));}
 assert(batchMs<30000,'Deletion batch must finish within the runtime query deadline');console.log(JSON.stringify({seededSharedHistoryRows:1000,deletionBatchStatements:statementCount,localBatchMs:Math.round(batchMs)}));
});
}finally{globalThis.fetch=network;}

const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const compiled=spawnSync('python3',['-c',`
import json,sqlite3,sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in payload['migrations']:db.executescript(migration)
for name,limit in [('SQLITE_LIMIT_EXPR_DEPTH',100),('SQLITE_LIMIT_VARIABLE_NUMBER',100),('SQLITE_LIMIT_SQL_LENGTH',100000),('SQLITE_LIMIT_COMPOUND_SELECT',5),('SQLITE_LIMIT_FUNCTION_ARG',32),('SQLITE_LIMIT_COLUMN',100),('SQLITE_LIMIT_TRIGGER_DEPTH',10)]:db.setlimit(getattr(sqlite3,name),limit)
for i,s in enumerate(payload['statements']):
 try:db.execute('EXPLAIN '+s['sql'],s['params']).fetchall()
 except Exception as error:raise AssertionError(str(i)+' '+s['sql'][:100]+' '+str(error)) from error
print(json.dumps({'preparedStatements':len(payload['statements']),'expressionDepthLimit':100,'maximumBindings':max(len(s['params']) for s in payload['statements'])}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()]}),encoding:'utf8',maxBuffer:8*1024*1024});
assert.equal(compiled.status,0,compiled.error?.message||compiled.stderr);console.log('PASS all deletion statements compile within D1 limits '+compiled.stdout.trim());
console.log(JSON.stringify({ok:true,cases,localHttpRequests:calls,productionRequests:0}));
