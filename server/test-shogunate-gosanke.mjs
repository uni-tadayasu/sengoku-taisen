import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {harness} from './test-support.mjs';
import {SHOGUNATE_TERM_MS} from './shogunate-term.js';

// Isolated real API/SQLite checks. No live players, messages or network access.
const ROOT='/shogunate/gosanke',GOV='/shogunate/governance';
const post=(p,body,expected=200)=>({method:'POST',token:p.token,body,expected});
const uid=prefix=>prefix+crypto.randomUUID().replaceAll('-','');
const row=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const assets=(h,p)=>{const s=JSON.parse(row(h,p).save_json).state;return{...s.resources,magatama:s.magatama};};
const count=(h,table)=>h.sql.prepare('SELECT COUNT(*) n FROM '+table).get().n;
const frontend={};
for(const file of ['shogunate-governance.js','shogunate-gosanke.js'])runInNewContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{window:frontend});
const assertGovernanceDto=value=>assert(frontend.SengokuShogunateGovernance.cleanData(value),'Actual API governance DTO passes the browser contract');
const assertGosankeDto=value=>assert(frontend.SengokuGosanke.cleanData(value),'Actual API gosanke DTO passes the browser contract');
let passed=0,calls=0,maxBindings=0;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Gosanke tests cannot contact remote services');};
async function scenario(name,test,options={}){
 const h=harness(options);h.now=Date.UTC(2026,11,4,3);
 const original=h.db.statement.bind(h.db);
 h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 parameter limit');return original(sql,params);};
 try{await test(h);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);passed++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
async function player(h,name){
 const p=await h.session(name);p.deviceId=uid('device-');
 const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data,s=h.fresh();
 s.state.worldClock={id:lease.clock.id,elapsedMs:lease.clock.elapsedMs};s.state.turn=Math.floor(lease.clock.elapsedMs/60000);s.state.realtime.elapsed=lease.clock.elapsedMs%60000/1000;
 Object.assign(s.state.resources,{gold:1000000,rice:1000000,wood:1000000,stone:1000000});s.state.magatama=10000;
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:lease.revision,save:s}});
 h.sql.prepare('UPDATE world_clock SET running=0').run();return p;
}
function grant(h,p,openedAt=h.now-1000){const id=uid('sg_');h.sql.prepare("INSERT INTO shogunate_rights(id,user_id,source_type,source_id,title,earned_at,opened_at,government_name) VALUES(?,?,'event',?,'御三家検証',?,?,?)").run(id,p.user.id,uid('event-'),openedAt,openedAt,p.user.name+'幕府');p.rightId=id;return id;}
async function founder(h,name){const p=await player(h,name);grant(h,p);return p;}
async function read(h,p,governmentId=p.rightId,query=''){return(await h.api(ROOT+(governmentId?'?governmentId='+governmentId+(query?'&q='+encodeURIComponent(query):''):''),{token:p.token})).data.gosanke;}
async function appointment(h,p,house,target,action='appoint',expected=200,extra={}){
 const g=await read(h,p),body={governmentId:p.rightId,house,targetPlayerId:target.user.id,expectedRevision:g.revision,requestId:crypto.randomUUID(),...extra};
 return{body,...await h.api(ROOT+'/'+action,post(p,body,expected))};
}
async function governance(h,p,governmentId){return(await h.api(GOV+(governmentId?'?governmentId='+governmentId:''),{token:p.token})).data.governance;}
async function actionBody(h,p,owner,kind,targetId){const g=await governance(h,p,owner.rightId);return{governmentId:owner.rightId,...(g.membershipTerm?{membershipTerm:g.membershipTerm}:{}),kind,targetId,day:g.calendar.day,governanceRevision:g.revision,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};}
async function act(h,p,owner,kind,targetId,expected=200){const body=await actionBody(h,p,owner,kind,targetId);return{body,...await h.api(GOV+'/action',post(p,body,expected))};}

try{
await scenario('schema-only migration preserves old receipts and makes their claims shared',async h=>{
 const owner=await h.session('既存の将軍'),member=await h.session('移行後の御三家'),requestId='legacy-request';
 const before={actor_id:owner.user.id,request_id:requestId,claim_key:'duty:2026-12-04:relief',kind:'duty',request_hash:'legacy-hash',result_json:'{"legacy":true}',commit_token:'legacy-token',created_at:h.now};
 h.sql.prepare('INSERT INTO shogunate_governance_requests VALUES(?,?,?,?,?,?,?,?)').run(...Object.values(before));
 const sql=readFileSync(new URL('./drizzle/0090_shogunate_gosanke.sql',import.meta.url),'utf8');
 for(const statement of sql.split('--> statement-breakpoint').filter(v=>v.trim()))h.sql.exec(statement);
 const migrated=h.sql.prepare('SELECT * FROM shogunate_governance_requests').get();
 assert.deepEqual(Object.fromEntries(Object.keys(before).map(k=>[k,migrated[k]])),before);assert.equal(migrated.owner_id,null);assert.equal(migrated.owner_claim_key,null);
 assert.throws(()=>h.sql.prepare('INSERT INTO shogunate_governance_requests(actor_id,request_id,claim_key,kind,request_hash,result_json,commit_token,created_at,owner_id,owner_claim_key) VALUES(?,?,?,?,?,?,?,?,?,?)').run(member.user.id,'new',owner.user.id+':'+before.claim_key,'duty','hash','{}','token',h.now,owner.user.id,before.claim_key),/UNIQUE/);
},{throughMigration:89});

await scenario('three distinct houses, candidate search and owner-only appointment permissions',async h=>{
 const owner=await founder(h,'将軍'),peers=[];for(const name of ['尾張候補','紀伊候補','水戸候補','補欠候補'])peers.push(await player(h,name));
 await h.api(ROOT,{expected:401});assert.equal((await read(h,peers[0])).available,false);
 const first=await read(h,owner,owner.rightId,'尾張');assertGosankeDto(first);assert.deepEqual(first.candidates.map(p=>p.id),[peers[0].user.id]);assert.equal(first.role,'shogun');assert.equal(first.government.expiresAt,h.now-1000+SHOGUNATE_TERM_MS);
 for(const [i,house] of ['owari','kii','mito'].entries())await appointment(h,owner,house,peers[i]);
 const roster=await read(h,owner);assert.equal(roster.members.length,3);assert.deepEqual(roster.members.map(m=>m.house),['owari','kii','mito']);assert.equal(roster.revision,3);
 const member=await read(h,peers[0]);assertGosankeDto(member);assert.equal(member.role,'gosanke');assert.equal(member.house,'owari');assert.equal(member.government.id,owner.rightId);assert.deepEqual(member.candidates,[]);
 const forbidden={governmentId:owner.rightId,house:'mito',targetPlayerId:peers[2].user.id,expectedRevision:member.revision,requestId:crypto.randomUUID()};
 await h.api(ROOT+'/dismiss',post(peers[0],forbidden,403));await appointment(h,owner,'owari',peers[3],'appoint',409);
 await appointment(h,owner,'owari',owner,'appoint',400);assert.equal(count(h,'shogunate_gosanke_members'),3);
});

await scenario('duplicate membership, stale rosters, retry replay and changed payloads are rejected safely',async h=>{
 const a=await founder(h,'第一将軍'),b=await founder(h,'第二将軍'),p=await player(h,'御三家候補'),q=await player(h,'別候補');
 const done=await appointment(h,a,'owari',p);const replay=await h.api(ROOT+'/appoint',post(a,done.body));assert(replay.data.idempotent);assert.deepEqual(replay.data.receipt,done.data.receipt);assert.equal(count(h,'shogunate_gosanke_members'),1);
 await h.api(ROOT+'/appoint',post(a,{...done.body,house:'kii'},409));await appointment(h,b,'kii',p,'appoint',409);
 await h.api(ROOT+'/appoint',post(a,{...done.body,targetPlayerId:q.user.id,requestId:crypto.randomUUID()},409));
 await appointment(h,a,'owari',p,'dismiss');await appointment(h,b,'kii',p);assert.equal((await read(h,p)).government.id,b.rightId);
 const noDuplicate=count(h,'shogunate_gosanke_requests');await h.api(ROOT+'/appoint',post(a,done.body));assert.equal(count(h,'shogunate_gosanke_requests'),noDuplicate);assert.equal((await read(h,p)).government.id,b.rightId);
});

await scenario('delegated works spend only the operator save and share development and daily slots',async h=>{
 const owner=await founder(h,'共同幕府'),p=await player(h,'尾張の領主'),q=await player(h,'紀伊の領主');
 await appointment(h,owner,'owari',p);await appointment(h,owner,'kii',q);
 const original=assets(h,owner),before=assets(h,p),project=await act(h,p,owner,'project','granary');
 assert.equal(project.data.receipt.ownerId,owner.user.id);assert.equal(project.data.receipt.actorId,p.user.id);assert.equal(project.data.receipt.house,'owari');assert.equal(project.data.receipt.membershipTerm,project.body.membershipTerm);
 assertGovernanceDto(project.data.governance);
 assert.equal(project.data.user.id,p.user.id);assert.equal(project.data.save.state.walking.campaignId,JSON.parse(row(h,p).save_json).state.walking.campaignId);
 assert.equal(assets(h,p).gold,before.gold-3000);assert.deepEqual(assets(h,owner),original);assert.equal(project.data.save.state.resources.gold,assets(h,p).gold);
 assert.equal((await governance(h,owner,owner.rightId)).projects.find(p=>p.id==='granary').level,1);assert.equal((await governance(h,q,owner.rightId)).projects.find(p=>p.id==='granary').level,1);
 assert.equal(count(h,'shogunate_governance_accounts'),1);assert.equal(h.sql.prepare('SELECT user_id FROM shogunate_governance_accounts').get().user_id,owner.user.id);
 const relief=await act(h,p,owner,'duty','relief');assert(relief.data.governance.duties.find(d=>d.id==='relief').claimed);
 assert.equal((await act(h,q,owner,'duty','relief',409)).data.error.code,'GOVERNANCE_CLAIMED');assert.equal((await act(h,owner,owner,'duty','relief',409)).data.error.code,'GOVERNANCE_CLAIMED');
 const pending=await h.api(GOV+'/action',post(p,relief.body));assert(pending.data.idempotent);assert.equal(count(h,'shogunate_governance_requests'),2);
});

await scenario('delegates cannot change policy or collect shogun rewards even with forged payloads',async h=>{
 const owner=await founder(h,'専権将軍'),p=await player(h,'委任された領主');await appointment(h,owner,'mito',p);
 const g=await governance(h,p,owner.rightId);assert(g.policies.every(p=>!p.canSelect));assert(g.milestones.every(p=>!p.canClaim));assert(!g.duties.find(d=>d.id==='audience').canComplete);
 const before=assets(h,p);
 for(const [kind,targetId] of [['policy','agriculture'],['duty','audience'],['milestone','first_work']])assert.equal((await act(h,p,owner,kind,targetId,403)).data.error.code,'GOVERNANCE_SHOGUN_REQUIRED');
 const body=await actionBody(h,p,owner,'project','roads');delete body.membershipTerm;assert.equal((await h.api(GOV+'/action',post(p,body,409))).data.error.code,'GOSANKE_CHANGED');
 const forgedOwner={...await actionBody(h,owner,owner,'project','roads'),membershipTerm:g.membershipTerm};assert.equal((await h.api(GOV+'/action',post(owner,forgedOwner,409))).data.error.code,'GOSANKE_CHANGED');
 assert.equal(count(h,'shogunate_governance_requests'),0);assert.deepEqual(assets(h,p),before);
});

await scenario('dismissal and reappointment invalidate pending authority but preserve committed replay',async h=>{
 const owner=await founder(h,'任免将軍'),p=await player(h,'再任される領主');await appointment(h,owner,'owari',p);
 const done=await act(h,p,owner,'project','roads'),pending=await actionBody(h,p,owner,'project','academy'),before=assets(h,p);
 await appointment(h,owner,'owari',p,'dismiss');assert.equal((await governance(h,p,owner.rightId)).available,false);
 const replay=await h.api(GOV+'/action',post(p,done.body));assertGovernanceDto(replay.data.governance);assert(replay.data.idempotent);assert.equal(replay.data.governance.available,false);assert.deepEqual(assets(h,p),before);
 await appointment(h,owner,'kii',p);const denied=await h.api(GOV+'/action',post(p,pending,409));assert.equal(denied.data.error.code,'GOSANKE_CHANGED');assert.deepEqual(assets(h,p),before);
 const current=await act(h,p,owner,'project','academy');assert.equal(current.data.receipt.house,'kii');
});

await scenario('concurrent officers share one claim and no payer is debited on a failed CAS',async h=>{
 const owner=await founder(h,'競合将軍'),p=await player(h,'競合尾張'),q=await player(h,'競合紀伊');await appointment(h,owner,'owari',p);await appointment(h,owner,'kii',q);
 const a=await actionBody(h,p,owner,'duty','inspection'),b=await actionBody(h,q,owner,'duty','inspection'),beforeP=assets(h,p),beforeQ=assets(h,q);
 const result=await Promise.all([h.api(GOV+'/action',post(p,a,null)),h.api(GOV+'/action',post(q,b,null))]);
 assert.equal(result.filter(r=>r.response.status===200).length,1);assert(result.every(r=>[200,409].includes(r.response.status)));assert.equal(count(h,'shogunate_governance_requests'),1);
 assert.equal(beforeP.gold+beforeQ.gold-assets(h,p).gold-assets(h,q).gold,2000);assert.equal((await governance(h,owner,owner.rightId)).renown.points,15);
});

await scenario('membership revocation inside the commit race prevents every debit and development change',async h=>{
 const owner=await founder(h,'確定将軍'),p=await player(h,'確定前解任');await appointment(h,owner,'owari',p);
 const body=await actionBody(h,p,owner,'project','roads'),before=assets(h,p);let fired=false;
 h.beforeBatch=statements=>{if(!fired&&statements.some(s=>s.sql.includes('INSERT INTO shogunate_governance_requests'))){fired=true;h.sql.prepare('DELETE FROM shogunate_gosanke_members WHERE user_id=?').run(p.user.id);}};
 await h.api(GOV+'/action',post(p,body,409));assert(fired);assert.deepEqual(assets(h,p),before);assert.equal(count(h,'shogunate_governance_requests'),0);assert.equal(count(h,'shogunate_governance_accounts'),0);
});

await scenario('expired or replaced governments revoke appointments and allow a fresh appointment elsewhere',async h=>{
 const owner=await founder(h,'期限将軍'),other=await founder(h,'次の将軍'),p=await player(h,'期限の御三家');await appointment(h,owner,'owari',p);
 const body=await actionBody(h,p,owner,'project','roads'),before=assets(h,p);h.now=Number(h.sql.prepare('SELECT opened_at FROM shogunate_rights WHERE id=?').get(owner.rightId).opened_at)+SHOGUNATE_TERM_MS;
 assert.equal((await governance(h,p,owner.rightId)).available,false);await h.api(GOV+'/action',post(p,body,409));assert.deepEqual(assets(h,p),before);
 grant(h,other,h.now);await appointment(h,other,'mito',p);assert.equal((await read(h,p)).government.id,other.rightId);
});

await scenario('a member can serve successive governments without resetting either shared daily claim',async h=>{
 const a=await founder(h,'日次第一'),b=await founder(h,'日次第二'),p=await player(h,'転任領主');
 await appointment(h,a,'owari',p);await act(h,p,a,'duty','relief');await appointment(h,a,'owari',p,'dismiss');await appointment(h,b,'kii',p);await act(h,p,b,'duty','relief');
 assert.equal(count(h,'shogunate_governance_requests'),2);assert.equal((await governance(h,a,a.rightId)).renown.points,15);assert.equal((await governance(h,b,b.rightId)).renown.points,15);
});

await scenario('a shogun serving another government must explicitly select that delegated account',async h=>{
 const a=await founder(h,'兼任将軍'),b=await founder(h,'委任する将軍');await appointment(h,b,'mito',a);
 const own=await read(h,a),delegated=await read(h,a,b.rightId);assert.equal(own.role,'shogun');assert.equal(own.government.id,a.rightId);assert.equal(own.governments.length,2);assert.equal(delegated.role,'gosanke');
 await act(h,a,b,'project','roads');assert.equal((await governance(h,a,a.rightId)).projects.find(p=>p.id==='roads').level,0);assert.equal((await governance(h,b,b.rightId)).projects.find(p=>p.id==='roads').level,1);
 const old=await actionBody(h,a,b,'project','academy');grant(h,b,h.now);await h.api(GOV+'/action',post(a,old,409));assert.equal((await read(h,a,b.rightId)).available,false);assert.equal((await governance(h,b,b.rightId)).projects.find(p=>p.id==='roads').level,1);
});

await scenario('BAN and permanent deletion release seats while preserving the surviving shared claims',async h=>{
 const admin=await h.session('削除運営');await h.api('/admin/claim',post(admin,{key:h.env.SENGOKU_ADMIN_KEY}));
 const owner=await founder(h,'履歴を残す将軍'),p=await player(h,'削除される御三家'),q=await player(h,'残る御三家');
 const original=await appointment(h,owner,'owari',p);await appointment(h,owner,'kii',q);await act(h,p,owner,'duty','relief');
 await h.api('/admin/moderation',post(admin,{targetPlayerId:p.user.id,action:'ban',requestId:crypto.randomUUID(),expectedRevision:0,reason:'ローカル試験'}));
 assert.equal((await read(h,owner)).members.some(m=>m.playerId===p.user.id),false);await appointment(h,owner,'owari',p,'appoint',404);
 await h.api('/admin/moderation/delete',post(admin,{targetPlayerId:p.user.id,confirmPlayerId:p.user.id,expectedRevision:1,requestId:crypto.randomUUID()}));
 const history=h.sql.prepare('SELECT * FROM shogunate_governance_requests WHERE owner_id=?').get(owner.user.id),entry=JSON.parse(history.result_json);
 assert.equal(history.owner_id,owner.user.id);assert(history.actor_id.startsWith('system:deleted-player:'));assert.equal(entry.actorName,'削除済みの領主');assert(!history.result_json.includes(p.user.id));assert(!history.result_json.includes(p.user.name));
 const appointReceipt=h.sql.prepare("SELECT result_json FROM shogunate_gosanke_requests WHERE json_extract(result_json,'$.house')='owari'").get();assert(!appointReceipt.result_json.includes(p.user.id));assert(!appointReceipt.result_json.includes(p.user.name));assert.equal(JSON.parse(appointReceipt.result_json).targetName,'削除済みの領主');
 const recovered=await h.api(ROOT+'/appoint',post(owner,original.body));assert(recovered.data.idempotent);assert.equal(recovered.data.receipt.targetPlayerId,p.user.id);assert.equal(recovered.data.receipt.name,'削除済みの領主');
 assert.equal((await act(h,owner,owner,'duty','relief',409)).data.error.code,'GOVERNANCE_CLAIMED');const shared=await governance(h,q,owner.rightId);assertGovernanceDto(shared);assert.equal(shared.renown.points,15);
 const peerSave=row(h,q);await h.api('/admin/moderation',post(admin,{targetPlayerId:owner.user.id,action:'ban',requestId:crypto.randomUUID(),expectedRevision:0,reason:'ローカル試験'}));
 assert.equal((await governance(h,q,owner.rightId)).available,false);
 await h.api('/admin/moderation/delete',post(admin,{targetPlayerId:owner.user.id,confirmPlayerId:owner.user.id,expectedRevision:1,requestId:crypto.randomUUID()}));
 assert.equal(count(h,'shogunate_gosanke_members'),0);assert.equal(count(h,'shogunate_gosanke_rosters'),0);assert.equal(count(h,'shogunate_gosanke_requests'),0);assert.equal(count(h,'shogunate_governance_requests'),0);assert.deepEqual(row(h,q),peerSave);
});

await scenario('atomic failure cannot leave an appointment, receipt or shared development behind',async h=>{
 const owner=await founder(h,'原子将軍'),p=await player(h,'原子領主');
 h.sql.exec("CREATE TRIGGER fail_gosanke BEFORE INSERT ON shogunate_gosanke_members BEGIN SELECT RAISE(ABORT,'fixture'); END;");
 await appointment(h,owner,'owari',p,'appoint',500);assert.equal(count(h,'shogunate_gosanke_members'),0);assert.equal(count(h,'shogunate_gosanke_requests'),0);assert.equal(count(h,'shogunate_gosanke_rosters'),0);
 h.sql.exec('DROP TRIGGER fail_gosanke');await appointment(h,owner,'owari',p);const before=assets(h,p);
 h.sql.exec("CREATE TRIGGER fail_governance BEFORE INSERT ON shogunate_governance_accounts BEGIN SELECT RAISE(ABORT,'fixture'); END;");
 await act(h,p,owner,'project','academy',500);assert.equal(count(h,'shogunate_governance_requests'),0);assert.deepEqual(assets(h,p),before);
});

console.log(`PASS ${passed} gosanke scenarios, ${calls} API calls, at most ${maxBindings} SQL parameters.`);
}finally{globalThis.fetch=originalFetch;}
