import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {GameEngine} from './game-runtime.js';
import {inseiCalendar} from './insei.js';
import {fixture,post,row,save,count,appoint,nominateSuccessor,certifySuccessor,updateSave} from './test-court-support.mjs';

// Isolated SQLite only. No production accounts, network or notifications.
const ROOT='/insei',ACTION='/insei/action',DAY=86400000,CAP=GameEngine.ASSET_CAP;
const TABLES=['insei_accounts','insei_requests'];
const actionBatch=statements=>statements.some(s=>s.sql.includes('INSERT INTO insei_requests'));
const ledger=h=>TABLES.map(t=>h.sql.prepare('SELECT * FROM '+t+' ORDER BY rowid').all());
const assets=(h,p)=>({...save(h,p).state.resources,magatama:save(h,p).state.magatama});
const freeze=h=>h.sql.prepare('UPDATE world_clock SET running=0').run();
const lease=(h,p)=>h.api('/sync/lease',post(p,{deviceId:p.deviceId}));
let checks=0,calls=0,maxBindings=0,networkCalls=0;
const nativeFetch=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('Insei tests cannot contact remote services');};
async function scope(name,fn){const h=harness();h.now=Date.UTC(2026,10,28,3);const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');assert((sql.match(/\bUNION\b/gi)||[]).length<=4,'D1 compound SELECT limit');return statement(sql,params);};try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
function certifyFixture(h,p,successor,term=crypto.randomUUID()){
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(p.user.id,crypto.randomUUID(),successor.user.id,'isolated-retirement-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(p.user.id,term,successor.user.id,h.now);return term;
}
async function retired(h,{cloistered=false,name='院政を行う上皇'}={}){const p=await fixture(h,name),other=await fixture(h,'別の領主');p.other=other;p.term=certifyFixture(h,p,other);await lease(h,p);freeze(h);if(cloistered)await ordain(h,p);return p;}
async function ordain(h,p){const retirement=(await h.api('/court/retirement',{token:p.token})).data.retirement;return h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));}
function contract(i){
 assert.equal(i.version,1);assert.equal(typeof i.available,'boolean');assert(Number.isSafeInteger(i.serverNow));assert(Number.isSafeInteger(i.revision));
 assert.equal(i.calendar.resetHour,5);assert.equal(i.calendar.timeZone,'Asia/Tokyo');assert(Number.isSafeInteger(i.calendar.nextResetAt));
 assert.deepEqual(i.policies.map(v=>v.id),['balanced','agriculture','commerce','culture']);assert.deepEqual(i.duties.map(v=>v.id),['audience','relief','temples']);assert.equal(i.decrees.length,6);
 assert.equal(i.authority.cap,1500);assert.equal(i.authority.totalLevels,5);assert.equal(i.authority.level,[0,100,300,700,1500].filter(v=>v<=i.authority.points).length);
 assert(i.history.length<=30);assert(i.proclamations.length<=20);assert.equal(i.policies.filter(v=>v.selected).length,1);
 if(i.available){assert(i.holder?.successionId);assert(['上皇','法皇'].includes(i.holder.title));}else{assert.deepEqual(i.history,[]);assert(Object.values(i.resources).every(v=>v===0));assert(i.policies.every(v=>!v.canSelect));assert(i.duties.every(v=>!v.canComplete));assert(i.decrees.every(v=>!v.canIssue));}
 return i;
}
async function read(h,p){return contract((await h.api(ROOT,{token:p.token})).data.insei);}
async function body(h,p,kind,targetId,extra={}){const i=await read(h,p);return{kind,targetId,day:i.calendar.day,governanceRevision:i.revision,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,confirmed:true,successionId:i.holder?.successionId||'missing',...extra};}
async function invoke(h,p,b,expected=200){const r=await h.api(ACTION,post(p,b,expected));if(r.response.status===200){assert.equal(r.data.ok,true);assert(r.data.save&&r.data.clock);contract(r.data.insei);assert(r.data.receipt.successionId);}return r;}
async function action(h,p,kind,targetId,expected=200,extra={}){const b=await body(h,p,kind,targetId,extra);return{...await invoke(h,p,b,expected),body:b};}
function delta(before,after,receipt){for(const key of ['gold','rice','wood','stone','magatama'])assert.equal(after[key],before[key]-(receipt.cost[key]||0)+(receipt.reward[key]||0),'atomic '+key);}
function setAuthority(h,p,points){const r=h.sql.prepare('SELECT * FROM insei_accounts WHERE user_id=?').get(p.user.id),state=JSON.parse(r.data_json);state.authority=points;h.sql.prepare('UPDATE insei_accounts SET data_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(state),p.user.id);}
try{
 await scope('health requires the insei schema before advertising availability',async h=>{assert.equal((await h.api('/health')).data.features.insei,true);h.sql.exec('DROP TABLE insei_requests');await h.api('/health',{expected:503});});
 await scope('authentication, ordinary players, confirmed intent and forged grants are rejected',async h=>{
  await h.api(ROOT,{expected:401});await h.api(ACTION,{method:'POST',body:{},expected:401});const p=await retired(h),visitor=p.other;
  const i=await read(h,visitor);assert.equal(i.available,false);assert.equal(i.holder.id,p.user.id);const b=await body(h,p,'duty','audience'),before=ledger(h),balance=assets(h,p);
  assert.equal((await invoke(h,visitor,{...b,deviceId:visitor.deviceId,expectedRevision:row(h,visitor).revision},403)).data.error.code,'INSEI_HOLDER_REQUIRED');
  for(const patch of [{confirmed:false},{confirmed:1},{amount:999999},{authority:1500},{isAdmin:true},{targetPlayerId:visitor.user.id},{kind:'appoint'},{targetId:'__proto__'},{day:'2026-11-40'},{governanceRevision:-1},{expectedRevision:-1},{successionId:''},{text:'任意の院宣'}])await invoke(h,p,{...b,...patch},400);
  await h.api(ROOT+'?actorId='+p.user.id,{token:p.token,expected:400});assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),balance);
 });
 await scope('real certified abdication and ordination both authorize without a shogunate',async h=>{
  const admin=await fixture(h,'認証者',{admin:true}),a=await fixture(h,'院政の天皇',{staff:true}),b=await fixture(h,'皇位を継ぐ皇族',{staff:true});await appoint(h,a);const n=await nominateSuccessor(h,a,b);await certifySuccessor(h,admin,n.nomination);await lease(h,a);freeze(h);
  assert.equal((await read(h,a)).holder.title,'上皇');const first=await action(h,a,'duty','audience'),term=first.data.insei.holder.successionId;assert.equal(first.data.insei.authority.points,10);await ordain(h,a);
  const second=await action(h,a,'duty','relief');assert.equal(second.data.insei.holder.title,'法皇');assert.equal(second.data.insei.holder.successionId,term);assert.equal(second.data.insei.authority.points,25);assert.equal(save(h,a).state.home,'sento_gosho');assert.equal(count(h,'shogunate_rights'),0);assert.equal((await read(h,b)).available,false);
 });
 await scope('policy changes resource distribution and is limited to one per Japanese day',async h=>{
  const p=await retired(h),start=await read(h,p);const chosen=await action(h,p,'policy','agriculture');assert.equal(chosen.data.insei.policyId,'agriculture');assert(chosen.data.insei.policyChangedToday);assert(chosen.data.insei.dailyReward.rice>start.dailyReward.rice);
  assert.equal((await action(h,p,'policy','commerce',409)).data.error.code,'INSEI_POLICY_LIMIT');assert.equal((await action(h,p,'policy','agriculture',409)).data.error.code,'INSEI_POLICY_SELECTED');
  const balance=assets(h,p),reward=await action(h,p,'duty','audience');delta(balance,assets(h,p),reward.data.receipt);assert.deepEqual(reward.data.receipt.offeredReward,chosen.data.insei.dailyReward);
  h.now=start.calendar.nextResetAt;await lease(h,p);const tomorrow=await action(h,p,'policy','culture');assert.equal(tomorrow.data.insei.policyId,'culture');assert(tomorrow.data.insei.dailyReward.wood>start.dailyReward.wood);
 });
 await scope('three daily duties apply actual economic deltas and exactly one authority gain each',async h=>{
  const p=await retired(h);let i=await read(h,p);for(const id of ['audience','relief','temples']){const offer=i.duties.find(d=>d.id===id),before=assets(h,p),r=await action(h,p,'duty',id);delta(before,assets(h,p),r.data.receipt);assert.deepEqual(r.data.receipt.cost,offer.cost);assert.equal(r.data.receipt.authorityGained,id==='audience'?10:15);assert(r.data.insei.duties.find(d=>d.id===id).claimed);i=r.data.insei;
   const stable=assets(h,p),replay=await invoke(h,p,r.body);assert(replay.data.idempotent);assert.deepEqual(replay.data.receipt,r.data.receipt);assert.deepEqual(assets(h,p),stable);assert.equal((await action(h,p,'duty',id,409)).data.error.code,'INSEI_CLAIMED');}
  assert.equal(i.authority.points,40);assert.equal(count(h,'insei_requests'),3);
 });
 await scope('shortages and full caps do not consume paid duty slots or resources',async h=>{
  const p=await retired(h);updateSave(h,p,s=>{s.resources.rice=0;s.resources.wood=0;s.resources.stone=0;});for(const id of ['relief','temples'])assert.equal((await action(h,p,'duty',id,409)).data.error.code,'INSEI_SHORTAGE');assert.equal(count(h,'insei_requests'),0);
  await action(h,p,'policy','commerce');setAuthority(h,p,1500);updateSave(h,p,s=>{s.resources={gold:CAP,rice:CAP,wood:CAP,stone:CAP};s.magatama=CAP;});const original=assets(h,p),before=ledger(h);
  assert.equal((await action(h,p,'duty','audience',409)).data.error.code,'INSEI_REWARD_CAP');for(const id of ['relief','temples'])assert.equal((await action(h,p,'duty',id,409)).data.error.code,'INSEI_AUTHORITY_CAP');assert.deepEqual(assets(h,p),original);assert.deepEqual(ledger(h),before);
  updateSave(h,p,s=>{s.magatama=CAP-2;});const granted=await action(h,p,'duty','audience');assert.equal(granted.data.receipt.reward.magatama,2);assert.equal(granted.data.receipt.authorityGained,0);assert.equal(assets(h,p).magatama,CAP);
 });
 await scope('authority tiers modestly increase daily magatama and cap at 1500',async h=>{
  const p=await retired(h);await action(h,p,'policy','culture');for(const [points,level,magatama] of [[0,1,20],[100,2,25],[300,3,30],[700,4,35],[1500,5,40]]){setAuthority(h,p,points);const i=await read(h,p);assert.equal(i.authority.level,level);assert.equal(i.dailyReward.magatama,magatama);}setAuthority(h,p,1498);const r=await action(h,p,'duty','relief');assert.equal(r.data.receipt.authorityGained,2);assert.equal(r.data.insei.authority.points,1500);
 });
 await scope('decrees are preset, public, once daily and do not expose private account fields',async h=>{
  const p=await retired(h,{cloistered:true});h.sql.prepare('UPDATE users SET name=? WHERE id=?').run('<img src=x onerror=alert(1)>',p.user.id);const before=assets(h,p),r=await action(h,p,'decree','peace');delta(before,assets(h,p),r.data.receipt);assert.equal(r.data.receipt.authorityGained,5);assert.equal(r.data.receipt.proclamation.actorTitle,'法皇');
  const visitor=await read(h,p.other);assert.equal(visitor.proclamations.length,1);assert.deepEqual(Object.keys(visitor.proclamations[0]).sort(),['actorId','actorName','actorTitle','at','day','id','templateId','text','title']);assert.equal(visitor.proclamations[0].actorName,'<img src=x onerror=alert(1)>');assert.equal(visitor.proclamations[0].text,r.data.insei.decrees.find(d=>d.id==='peace').text);
  assert.equal((await action(h,p,'decree','culture',409)).data.error.code,'INSEI_CLAIMED');h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);const old=await read(h,p.other);assert.equal(old.holder,null);assert.equal(old.proclamations.length,1);assert.equal((await invoke(h,p,r.body)).data.insei.available,false);
 });
 await scope('public declarations are bounded to the latest twenty without background work',async h=>{
  const p=await retired(h);for(let n=0;n<23;n++){h.now+=DAY;await lease(h,p);await action(h,p,'decree',['peace','harvest','commerce','culture','relief','temples'][n%6]);}const records=(await read(h,p.other)).proclamations;assert.equal(records.length,20);assert(records.every((p,i)=>!i||p.at<records[i-1].at));assert.equal(count(h,'insei_requests'),23);assert.equal((await read(h,p)).authority.points,115);
 });
 await scope('retries and concurrent claims cannot double credit or reuse another semantic request',async h=>{
  const p=await retired(h),b=await body(h,p,'duty','audience'),before=assets(h,p),responses=await Promise.all([invoke(h,p,b,null),invoke(h,p,b,null)]);assert(responses.some(r=>r.response.status===200));assert(responses.every(r=>[200,409].includes(r.response.status)));assert.equal(count(h,'insei_requests'),1);const accepted=responses.find(r=>r.response.status===200).data;delta(before,assets(h,p),accepted.receipt);
  const stable=assets(h,p),retry=await invoke(h,p,{...b,deviceId:'another-reader',expectedRevision:0,governanceRevision:0});assert(retry.data.idempotent);assert.deepEqual(retry.data.receipt,accepted.receipt);assert.deepEqual(assets(h,p),stable);
  for(const patch of [{targetId:'relief'},{successionId:'another-term'},{day:'2026-11-27'},{kind:'decree',targetId:'peace'}])assert.equal((await invoke(h,p,{...b,...patch},409)).data.error.code,'REQUEST_ID_REUSED');
  const next=await body(h,p,'duty','temples'),race=await Promise.all([invoke(h,p,next,null),invoke(h,p,{...next,requestId:crypto.randomUUID()},null)]);assert.equal(race.filter(r=>r.response.status===200).length,1);assert.equal(count(h,'insei_requests'),2);assert.equal((await read(h,p)).authority.points,25);
 });
 await scope('writer, revision, term and day preconditions reject stale state',async h=>{
  const p=await retired(h),b=await body(h,p,'duty','audience'),before=ledger(h),balance=assets(h,p);for(const [patch,code] of [[{deviceId:'not-writer'},'LEASE_REQUIRED'],[{expectedRevision:b.expectedRevision-1},'REVISION_CONFLICT'],[{governanceRevision:999},'INSEI_CHANGED'],[{successionId:'wrong-retirement'},'INSEI_CHANGED'],[{day:'2026-11-27'},'INSEI_DAY_CHANGED']])assert.equal((await invoke(h,p,{...b,...patch},409)).data.error.code,code);assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),balance);
 });
 await scope('failed batches roll back cost, reward, progression and publication together',async h=>{
  const p=await retired(h),b=await body(h,p,'decree','peace'),before=ledger(h),saved=row(h,p).save_json;h.beforeBatch=statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_insei_fixture SET n=1'));};await invoke(h,p,b,500);assert.deepEqual(ledger(h),before);assert.equal(row(h,p).save_json,saved);assert.equal((await read(h,p.other)).proclamations.length,0);
  h.afterBatch=statements=>{if(!actionBatch(statements))return;h.afterBatch=null;throw Error('fixture lost committed response');};await invoke(h,p,b,500);const committed=JSON.parse(h.sql.prepare('SELECT result_json FROM insei_requests').get().result_json),balance=assets(h,p),retry=await invoke(h,p,b);assert(retry.data.idempotent);assert.deepEqual(retry.data.receipt,committed);assert.deepEqual(assets(h,p),balance);assert.equal(count(h,'insei_requests'),1);assert.equal(retry.data.insei.proclamations.length,1);
 });
 for(const conflict of ['term','title-loss','ban','expulsion','world-clock'])await scope('atomic commit blocks concurrent '+conflict,async h=>{
  const p=await retired(h),b=await body(h,p,'duty','relief'),before=ledger(h),saved=row(h,p).save_json;h.beforeBatch=statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;
   if(conflict==='title-loss')h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);
   else if(conflict==='term'){h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);certifyFixture(h,p,p.other);}
   else if(conflict==='ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(p.user.id,'fixture',p.other.user.id,h.now,h.now);
   else if(conflict==='expulsion')h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'sento_gosho',0,'lord',?,'fixture',?,?)").run(p.user.id,saved,p.other.user.id,h.now);
   else h.sql.prepare('UPDATE world_clock SET revision=revision+1').run();};const r=await invoke(h,p,b,null);assert([403,409].includes(r.response.status));assert.deepEqual(ledger(h),before);assert.equal(row(h,p).save_json,saved);
 });
 await scope('re-coronation revokes access and a new retirement never replays daily economic rewards',async h=>{
  const admin=await fixture(h,'復位を認証する大臣',{admin:true}),p=await retired(h),r=await action(h,p,'duty','audience'),oldTerm=r.data.insei.holder.successionId,balance=assets(h,p);await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:p.user.id,requestId:crypto.randomUUID()}));await appoint(h,p);assert.equal((await read(h,p)).available,false);const replay=await invoke(h,p,r.body);assert(replay.data.idempotent);assert.equal(replay.data.insei.available,false);assert.equal(count(h,'insei_requests'),1);
  await h.api('/admin/court/leader',post(admin,{targetPlayerId:null,requestId:crypto.randomUUID()}));h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(p.user.id);const newTerm=certifyFixture(h,p,p.other);assert.notEqual(newTerm,oldTerm);await lease(h,p);const current=await read(h,p);assert.equal(current.available,true);assert.equal(current.authority.points,10);assert(current.duties.find(d=>d.id==='audience').claimed);
  const forged=await body(h,p,'duty','relief',{successionId:oldTerm});assert.equal((await invoke(h,p,forged,409)).data.error.code,'INSEI_CHANGED');assert.equal((await action(h,p,'duty','audience',409)).data.error.code,'INSEI_CLAIMED');await action(h,p,'duty','relief');assert.equal((await read(h,p)).authority.points,25);assert(balance.rice>=0);
 });
 await scope('response fence rejects mid-read title loss for owners and public readers',async h=>{
  const p=await retired(h);h.beforeStatement=query=>{if(!query.includes('SELECT 1 AS allowed WHERE')||!query.includes('json_array(r.user_id'))return;h.beforeStatement=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);};assert.equal((await h.api(ROOT,{token:p.token,expected:409})).data.error.code,'INSEI_CHANGED');
  certifyFixture(h,p,p.other);h.beforeStatement=query=>{if(!query.includes('SELECT 1 AS allowed WHERE')||!query.includes('json_array(r.user_id'))return;h.beforeStatement=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);};assert.equal((await h.api(ROOT,{token:p.other.token,expected:409})).data.error.code,'INSEI_CHANGED');assert.equal(count(h,'insei_requests'),0);
 });
 await scope('JST 05:00 boundary and clock rollback retain daily uniqueness',async h=>{
  const boundary=Date.UTC(2026,10,28,20);assert.equal(inseiCalendar(boundary-1).day,'2026-11-28');assert.equal(inseiCalendar(boundary).day,'2026-11-29');assert.equal(inseiCalendar(boundary).nextResetAt,boundary+DAY);assert.equal(inseiCalendar(boundary-1,'2026-11-29').day,'2026-11-29');
  const p=await retired(h);h.now=boundary-1;await lease(h,p);const r=await action(h,p,'duty','audience');h.now=boundary;await lease(h,p);assert.equal((await invoke(h,p,{...r.body,requestId:crypto.randomUUID(),expectedRevision:row(h,p).revision,governanceRevision:r.data.insei.revision},409)).data.error.code,'INSEI_DAY_CHANGED');await action(h,p,'duty','audience');h.now=boundary-1;assert.equal((await action(h,p,'duty','audience',409)).data.error.code,'INSEI_CLAIMED');assert.equal(count(h,'insei_requests'),2);
 });
}finally{globalThis.fetch=nativeFetch;}
assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:networkCalls}));
