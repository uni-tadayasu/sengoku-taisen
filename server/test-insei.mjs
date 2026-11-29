import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {inseiCalendar} from './insei.js';
import {fixture,post,row,save,count,appoint,nominateSuccessor,certifySuccessor,acceptReaccession,updateSave} from './test-court-support.mjs';

const ROOT='/insei',ACTION='/insei/action',DAY=86400000,TABLES=['insei_accounts','insei_requests'];
const GROUPS={policy:'policies',duty:'duties',decree:'decrees',project:'projects'};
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
async function ordain(h,p){const r=(await h.api('/court/retirement',{token:p.token})).data.retirement;return h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:r.revision,successionId:r.successionId,confirmed:true}));}
function contract(i){
 assert.equal(i.version,2);assert.equal(typeof i.available,'boolean');assert(Number.isSafeInteger(i.serverNow));assert(Number.isSafeInteger(i.revision));assert(i.quantity>=1&&i.quantity<=100);
 assert.equal(i.calendar.resetHour,5);assert.equal(i.calendar.timeZone,'Asia/Tokyo');assert(Number.isSafeInteger(i.calendar.nextResetAt));
 assert.equal(i.policies.length,8);assert.equal(i.duties.length,12);assert.equal(i.decrees.length,12);assert.equal(i.projects.length,6);assert.equal(i.authority.cap,null);assert.equal(i.authority.totalLevels,null);assert(Number.isSafeInteger(i.authority.points));
 assert(i.history.length<=30);assert(i.proclamations.length<=20);assert.deepEqual(i.policies.filter(p=>p.selected).map(p=>p.id),i.activePolicies);
 for(const [kind,key] of Object.entries(GROUPS))for(const item of i[key]){const q=item.quote;assert.equal(q.kind,kind);assert.equal(q.targetId,item.id);assert.match(q.token,/^[a-f0-9]{64}$/);assert.equal(q.quantity,['policy','decree'].includes(kind)?1:i.quantity);assert.equal(typeof item.effect,'string');assert(Array.isArray(q.projectChanges));assert(Array.isArray(q.completedProjects));}
 if(i.available){assert(i.holder?.successionId);assert(['上皇','法皇'].includes(i.holder.title));assert(Number.isSafeInteger(i.stats.actions));}else{assert.deepEqual(i.history,[]);assert.deepEqual(i.stats,{});assert(Object.values(i.resources).every(v=>v===0));assert(i.policies.every(v=>!v.canSelect));assert(i.duties.every(v=>!v.canComplete));assert(i.decrees.every(v=>!v.canIssue));assert(i.projects.every(v=>!v.canInvest));}
 return i;
}
async function read(h,p,quantity=1){return contract((await h.api(ROOT+'?quantity='+quantity,{token:p.token})).data.insei);}
async function body(h,p,kind,targetId,extra={}){const quantity=Number.isSafeInteger(extra.quantity)&&extra.quantity>=1&&extra.quantity<=100?extra.quantity:1,i=await read(h,p,quantity),q=i[GROUPS[kind]].find(v=>v.id===targetId).quote;return{contractVersion:2,kind,targetId,quantity:q.quantity,quoteToken:q.token,...(kind==='policy'?{enabled:q.enabled}:{}),governanceRevision:i.revision,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,confirmed:true,successionId:i.holder?.successionId||'missing',...extra};}
async function invoke(h,p,b,expected=200){const r=await h.api(ACTION,post(p,b,expected));if(r.response.status===200){assert.equal(r.data.ok,true);assert(r.data.save&&r.data.clock);contract(r.data.insei);assert(r.data.receipt.successionId);}return r;}
async function action(h,p,kind,targetId,expected=200,extra={}){const b=await body(h,p,kind,targetId,extra);return{...await invoke(h,p,b,expected),body:b};}
function delta(before,after,receipt){for(const key of ['gold','rice','wood','stone','magatama'])assert.equal(after[key],before[key]-(receipt.cost[key]||0)+(receipt.reward[key]||0),'atomic '+key);}
function setAuthority(h,p,points){const r=h.sql.prepare('SELECT * FROM insei_accounts WHERE user_id=?').get(p.user.id),state=JSON.parse(r.data_json);state.authority=points;h.sql.prepare('UPDATE insei_accounts SET data_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(state),p.user.id);}
try{
 await scope('health requires the v2 receipt schema before advertising availability',async h=>{assert.equal((await h.api('/health')).data.features.insei,true);h.sql.exec('ALTER TABLE insei_requests RENAME COLUMN protocol_version TO legacy_protocol_version');await h.api('/health',{expected:503});});
 await scope('authentication, ordinary players, explicit intent and forged prices are rejected',async h=>{
  await h.api(ROOT,{expected:401});await h.api(ACTION,{method:'POST',body:{},expected:401});const p=await retired(h),visitor=p.other,i=await read(h,visitor);assert.equal(i.available,false);assert.equal(i.holder.id,p.user.id);
  const b=await body(h,p,'duty','audience'),before=ledger(h),balance=assets(h,p);assert.equal((await invoke(h,visitor,{...b,deviceId:visitor.deviceId,expectedRevision:row(h,visitor).revision},403)).data.error.code,'INSEI_HOLDER_REQUIRED');
  for(const patch of [{confirmed:false},{confirmed:1},{amount:999999},{cost:{gold:0}},{authority:1500},{isAdmin:true},{targetPlayerId:visitor.user.id},{kind:'appoint'},{targetId:'__proto__'},{day:'2026-11-28'},{governanceRevision:-1},{expectedRevision:-1},{successionId:''},{text:'任意の院宣'},{quantity:0},{quantity:101},{quantity:1.5},{enabled:true},{quoteToken:'forged'},{contractVersion:3}])await invoke(h,p,{...b,...patch},400);
  for(const suffix of ['?actorId='+p.user.id,'?quantity=0','?quantity=101','?quantity=1&quantity=2'])await h.api(ROOT+suffix,{token:p.token,expected:400});assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),balance);
 });
 await scope('certified abdication and ordination preserve the same account and authorize all catalogs',async h=>{
  const admin=await fixture(h,'認証者',{admin:true}),a=await fixture(h,'院政の天皇',{staff:true}),b=await fixture(h,'皇位を継ぐ皇族',{staff:true});await appoint(h,a);const n=await nominateSuccessor(h,a,b);await certifySuccessor(h,admin,n.nomination);await lease(h,a);freeze(h);
  const initial=await read(h,a);assert.equal(initial.holder.title,'上皇');assert(initial.projects.every(p=>p.canInvest));const first=await action(h,a,'duty','audience'),term=first.data.insei.holder.successionId;await ordain(h,a);
  const second=await action(h,a,'duty','relief');assert.equal(second.data.insei.holder.title,'法皇');assert.equal(second.data.insei.holder.successionId,term);assert.equal(second.data.insei.authority.points,first.data.receipt.authorityGained+second.data.receipt.authorityGained);assert.equal(save(h,a).state.home,'sento_gosho');assert.equal(count(h,'shogunate_rights'),0);assert.equal((await read(h,b)).available,false);
 });
 await scope('multiple policies toggle repeatedly in one day with exact activation costs and free unrewarded stops',async h=>{
  const p=await retired(h),original=assets(h,p);const first=await action(h,p,'policy','agriculture');delta(original,assets(h,p),first.data.receipt);assert.deepEqual(first.data.receipt.cost,{gold:500});assert.deepEqual(first.data.insei.activePolicies,['balanced','agriculture']);
  await action(h,p,'policy','commerce');const mixed=await read(h,p);assert.deepEqual(mixed.activePolicies,['balanced','agriculture','commerce']);assert.equal(mixed.duties.find(d=>d.id==='relief').quote.effects.maintenanceCost.gold,300);
  const before=assets(h,p),stopped=await action(h,p,'policy','agriculture');assert.equal(stopped.data.receipt.enabled,false);assert.deepEqual(stopped.data.receipt.cost,{});assert.deepEqual(stopped.data.receipt.reward,{});assert.equal(stopped.data.receipt.authorityGained,0);assert.deepEqual(assets(h,p),before);assert.deepEqual(stopped.data.insei.activePolicies,['balanced','commerce']);
  await action(h,p,'policy','agriculture');const invalid=await body(h,p,'policy','agriculture',{enabled:true});assert.equal((await invoke(h,p,invalid,409)).data.error.code,'INSEI_POLICY_SELECTED');assert.equal(count(h,'insei_requests'),4);
 });
 await scope('all twelve duties can repeat and bulk quotes charge gross totals in a single transaction',async h=>{
  const p=await retired(h);let expectedAuthority=0;
  for(const item of (await read(h,p)).duties){const prior=assets(h,p),r=await action(h,p,'duty',item.id);delta(prior,assets(h,p),r.data.receipt);expectedAuthority+=r.data.receipt.authorityGained;assert(r.data.insei.duties.find(d=>d.id===item.id).canComplete);}
  const i=await read(h,p,5),q=i.duties.find(d=>d.id==='audience').quote,b=await body(h,p,'duty','audience',{quantity:5}),before=assets(h,p),revision=row(h,p).revision,bulk=await invoke(h,p,b);delta(before,assets(h,p),bulk.data.receipt);assert.deepEqual(bulk.data.receipt.cost,q.cost);assert.deepEqual(bulk.data.receipt.reward,q.reward);assert.deepEqual(bulk.data.receipt.projectChanges,q.projectChanges);assert.equal(row(h,p).revision,revision+1);assert.equal(bulk.data.insei.authority.points,expectedAuthority+q.authorityGained);assert.equal(count(h,'insei_requests'),13);assert.equal(bulk.data.insei.stats.duties,17);
  const stable=assets(h,p),retry=await invoke(h,p,b);assert(retry.data.idempotent);assert.deepEqual(retry.data.receipt,bulk.data.receipt);assert.deepEqual(assets(h,p),stable);
  const repeat=await action(h,p,'duty','audience');assert.equal(count(h,'insei_requests'),14);assert(repeat.data.insei.authority.points>bulk.data.insei.authority.points);
 });
 await scope('all six permanent projects accumulate investment immediately beyond the former stage limits',async h=>{
  const p=await retired(h),view=await read(h,p,100),quote=view.projects.find(p=>p.id==='academy').quote,before=assets(h,p),built=await action(h,p,'project','academy',200,{quantity:100});delta(before,assets(h,p),built.data.receipt);assert.deepEqual(built.data.receipt.cost,quote.cost);assert.deepEqual(built.data.receipt.projectChanges,quote.projectChanges);assert(built.data.insei.projects.find(p=>p.id==='academy').level>5);assert.equal(built.data.insei.projects.find(p=>p.id==='academy').maxLevel,null);assert(built.data.insei.duties.find(d=>d.id==='relief').quote.effects.matchedProjects.includes('academy'));
  for(const p2 of built.data.insei.projects.filter(p=>p.id!=='academy'))await action(h,p,'project',p2.id,200,{quantity:2});const current=await read(h,p);assert(current.projects.every(p=>p.level>0));assert.equal(current.stats.investments,110);assert.equal(count(h,'insei_requests'),6);
  const stored=ledger(h);await read(h,p);assert.deepEqual(ledger(h),stored);await ordain(h,p);assert.deepEqual((await read(h,p)).projects.map(p=>[p.id,p.level,p.progress]),current.projects.map(p=>[p.id,p.level,p.progress]));
 });
 await scope('shortages and altered quotes cannot partially consume a bulk request',async h=>{
  const p=await retired(h),b=await body(h,p,'duty','audience',{quantity:5}),before=ledger(h),balance=assets(h,p);
  for(const patch of [{quantity:6},{targetId:'relief'},{quoteToken:'0'.repeat(64)}])assert.equal((await invoke(h,p,{...b,...patch},409)).data.error.code,'INSEI_QUOTE_CHANGED');assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),balance);
  updateSave(h,p,s=>{s.resources={gold:100,rice:100,wood:100,stone:100};});const poor=assets(h,p),request=await body(h,p,'project','academy',{quantity:100});assert.equal((await invoke(h,p,request,409)).data.error.code,'INSEI_SHORTAGE');assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),poor);
 });
 await scope('authority continues past1500 and higher stages never lock duties, decrees or projects',async h=>{
  const p=await retired(h);await action(h,p,'policy','culture');setAuthority(h,p,1498);const first=await action(h,p,'duty','relief');assert(first.data.insei.authority.points>1500);assert.equal(first.data.insei.authority.cap,null);
  setAuthority(h,p,2500);const high=await action(h,p,'project','irrigation');assert(high.data.insei.authority.level>=6);assert(high.data.insei.authority.points>2500);await action(h,p,'decree','culture');assert((await read(h,p)).duties.every(d=>d.canComplete));
 });
 await scope('decrees are confirmed preset publications with no daily limit and no exposed private account fields',async h=>{
  const p=await retired(h,{cloistered:true});h.sql.prepare('UPDATE users SET name=? WHERE id=?').run('<img src=x onerror=alert(1)>',p.user.id);const before=assets(h,p),r=await action(h,p,'decree','peace');delta(before,assets(h,p),r.data.receipt);assert(r.data.receipt.cost.gold>0);assert.equal(r.data.receipt.proclamation.actorTitle,'法皇');
  const visitor=await read(h,p.other);assert.equal(visitor.proclamations.length,1);assert.deepEqual(Object.keys(visitor.proclamations[0]).sort(),['actorId','actorName','actorTitle','at','day','id','templateId','text','title']);assert.equal(visitor.proclamations[0].actorName,'<img src=x onerror=alert(1)>');assert.equal(visitor.proclamations[0].text,r.data.insei.decrees.find(d=>d.id==='peace').text);
  await action(h,p,'decree','culture');await action(h,p,'decree','peace');assert.equal((await read(h,p.other)).proclamations.length,3);const bulk=await body(h,p,'decree','peace',{quantity:2});await invoke(h,p,bulk,400);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);const old=await read(h,p.other);assert.equal(old.holder,null);assert.equal(old.proclamations.length,3);assert.equal((await invoke(h,p,r.body)).data.insei.available,false);
 });
 await scope('public declarations remain bounded to the latest twenty when many are issued on the same day',async h=>{
  const p=await retired(h);for(let n=0;n<23;n++){h.now++;await action(h,p,'decree',['peace','harvest','commerce','culture','relief','temples'][n%6]);}const records=(await read(h,p.other)).proclamations;assert.equal(records.length,20);assert(records.every((p,i)=>!i||p.at<records[i-1].at));assert.equal(count(h,'insei_requests'),23);assert.equal((await read(h,p)).stats.decrees,23);
 });
 await scope('retries and concurrent requests cannot double debit, credit or change a confirmed semantic action',async h=>{
  const p=await retired(h),b=await body(h,p,'duty','audience',{quantity:5}),before=assets(h,p),responses=await Promise.all([invoke(h,p,b,null),invoke(h,p,b,null)]);assert(responses.some(r=>r.response.status===200));assert(responses.every(r=>[200,409].includes(r.response.status)));assert.equal(count(h,'insei_requests'),1);const accepted=responses.find(r=>r.response.status===200).data;delta(before,assets(h,p),accepted.receipt);
  const stable=assets(h,p),retry=await invoke(h,p,{...b,deviceId:'another-reader',expectedRevision:0,governanceRevision:0});assert(retry.data.idempotent);assert.deepEqual(retry.data.receipt,accepted.receipt);assert.deepEqual(assets(h,p),stable);
  for(const patch of [{targetId:'relief'},{successionId:'another-term'},{quantity:4},{quoteToken:'0'.repeat(64)},{kind:'project',targetId:'academy'}])assert.equal((await invoke(h,p,{...b,...patch},409)).data.error.code,'REQUEST_ID_REUSED');
  const next=await body(h,p,'duty','temples'),race=await Promise.all([invoke(h,p,next,null),invoke(h,p,{...next,requestId:crypto.randomUUID()},null)]);assert.equal(race.filter(r=>r.response.status===200).length,1);assert.equal(count(h,'insei_requests'),2);
 });
 await scope('writer, save revision, account revision and retirement term still reject stale state',async h=>{
  const p=await retired(h),b=await body(h,p,'duty','audience'),before=ledger(h),balance=assets(h,p);for(const [patch,code] of [[{deviceId:'not-writer'},'LEASE_REQUIRED'],[{expectedRevision:b.expectedRevision-1},'REVISION_CONFLICT'],[{governanceRevision:999},'INSEI_CHANGED'],[{successionId:'wrong-retirement'},'INSEI_CHANGED']])assert.equal((await invoke(h,p,{...b,...patch},409)).data.error.code,code);assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),balance);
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
 await scope('re-coronation revokes access while a new retirement keeps development and permits a new paid action',async h=>{
  const admin=await fixture(h,'復位を認証する大臣',{admin:true}),p=await retired(h),r=await action(h,p,'duty','audience'),oldTerm=r.data.insei.holder.successionId;await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:p.user.id,requestId:crypto.randomUUID()}));await acceptReaccession(h,p,await appoint(h,p));assert.equal((await read(h,p)).available,false);const replay=await invoke(h,p,r.body);assert(replay.data.idempotent);assert.equal(replay.data.insei.available,false);assert.equal(count(h,'insei_requests'),1);
  await h.api('/admin/court/leader',post(admin,{targetPlayerId:null,requestId:crypto.randomUUID()}));h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(p.user.id);const newTerm=certifyFixture(h,p,p.other);assert.notEqual(newTerm,oldTerm);await lease(h,p);const current=await read(h,p);assert.equal(current.available,true);assert.equal(current.authority.points,r.data.insei.authority.points);assert(current.duties.find(d=>d.id==='audience').canComplete);
  const forged=await body(h,p,'duty','relief',{successionId:oldTerm});assert.equal((await invoke(h,p,forged,409)).data.error.code,'INSEI_CHANGED');const next=await action(h,p,'duty','audience');assert.equal(next.data.insei.authority.points,r.data.insei.authority.points+next.data.receipt.authorityGained);
 });
 await scope('response fence rejects mid-read title loss for owners and public readers',async h=>{
  const p=await retired(h);h.beforeStatement=query=>{if(!query.includes('SELECT 1 AS allowed WHERE')||!query.includes('json_array(r.user_id'))return;h.beforeStatement=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);};assert.equal((await h.api(ROOT,{token:p.token,expected:409})).data.error.code,'INSEI_CHANGED');
  certifyFixture(h,p,p.other);h.beforeStatement=query=>{if(!query.includes('SELECT 1 AS allowed WHERE')||!query.includes('json_array(r.user_id'))return;h.beforeStatement=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(p.user.id);};assert.equal((await h.api(ROOT,{token:p.other.token,expected:409})).data.error.code,'INSEI_CHANGED');assert.equal(count(h,'insei_requests'),0);
 });
 await scope('Japanese day rollover and clock rollback do not expire an accepted price or impose daily uniqueness',async h=>{
  const boundary=Date.UTC(2026,10,28,20);assert.equal(inseiCalendar(boundary-1).day,'2026-11-28');assert.equal(inseiCalendar(boundary).day,'2026-11-29');assert.equal(inseiCalendar(boundary).nextResetAt,boundary+DAY);
  const p=await retired(h);h.now=boundary-1;await lease(h,p);const pending=await body(h,p,'duty','audience');h.now=boundary;await lease(h,p);const accepted=await invoke(h,p,pending);assert.equal(accepted.data.receipt.day,'2026-11-29');
  await action(h,p,'duty','audience');h.now=boundary-1;const rollback=await action(h,p,'duty','audience');assert.equal(rollback.data.receipt.day,'2026-11-29');assert.equal(count(h,'insei_requests'),3);
 });
 await scope('legacy accounts migrate without a write on read and old confirmed receipts recover without new charges',async h=>{
  const p=await retired(h),legacy={version:1,policyId:'culture',policyChangedDay:'2026-11-28',authority:777,lastDay:'2026-11-28'};
  h.sql.prepare('INSERT INTO insei_accounts VALUES(?,?,4,?,?)').run(p.user.id,JSON.stringify(legacy),'legacy-account',h.now);
  const b={kind:'duty',targetId:'audience',day:'2026-11-28',governanceRevision:3,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,confirmed:true,successionId:p.term},digest=createHash('sha256').update(JSON.stringify(['insei-v1',p.user.id,p.term,b.kind,b.targetId,b.day,true])).digest('hex');
  const receipt={id:b.requestId,kind:b.kind,targetId:b.targetId,name:'評定',at:h.now,day:b.day,cost:{},reward:{gold:300,rice:300,wood:600,stone:600,magatama:35},offeredReward:{gold:300,rice:300,wood:600,stone:600,magatama:35},authorityGained:10,authorityOffered:10,successionId:p.term};
  h.sql.prepare('INSERT INTO insei_requests(actor_id,request_id,succession_id,claim_key,kind,request_hash,result_json,commit_token,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(p.user.id,b.requestId,p.term,'duty:'+b.day+':audience',b.kind,digest,JSON.stringify(receipt),'legacy-receipt',h.now);
  const before=ledger(h),balance=assets(h,p),view=await read(h,p);assert.deepEqual(view.activePolicies,['culture']);assert.equal(view.authority.points,777);assert.deepEqual(ledger(h),before);
  const replay=await invoke(h,p,b);assert.equal(replay.data.idempotent,true);assert.deepEqual(replay.data.receipt,receipt);assert.deepEqual(assets(h,p),balance);assert.deepEqual(ledger(h),before);
  assert.equal((await invoke(h,p,{...b,requestId:crypto.randomUUID()},409)).data.error.code,'INSEI_REFRESH_REQUIRED');assert.deepEqual(ledger(h),before);assert.deepEqual(assets(h,p),balance);
  const next=await action(h,p,'project','temples');assert.equal(next.data.insei.authority.points,777+next.data.receipt.authorityGained);assert.equal(JSON.parse(h.sql.prepare('SELECT data_json FROM insei_accounts WHERE user_id=?').get(p.user.id).data_json).version,2);assert.equal(h.sql.prepare('SELECT result_json FROM insei_requests WHERE actor_id=? AND request_id=?').get(p.user.id,b.requestId).result_json,JSON.stringify(receipt));
 });
}finally{globalThis.fetch=nativeFetch;}

// The schema transition preserves existing accounts, saves and receipt bytes.
{
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');const entries=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries;
 const apply=tag=>{for(const sql of readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))db.exec(sql);};
 try{for(const entry of entries.filter(e=>e.idx<=68))apply(entry.tag);db.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,1,1)').run('migration-player','移行前の院政','移行前の院政','織田家','migration-hash');db.prepare('INSERT INTO player_saves(user_id,save_json,revision) VALUES(?,?,7)').run('migration-player','{"legacy":"preserved"}');db.prepare('INSERT INTO insei_accounts VALUES(?,?,3,?,1)').run('migration-player','{"version":1,"policyId":"commerce","authority":1500,"lastDay":"2026-11-28"}','legacy-token');
  for(const kind of ['policy','duty','decree'])db.prepare('INSERT INTO insei_requests VALUES(?,?,?,?,?,?,?,?,1)').run('migration-player','legacy-'+kind,'succession',kind+':day',kind,'hash-'+kind,JSON.stringify({kind,exact:'receipt'}),'receipt-'+kind);
  const preserved=['users','player_saves','insei_accounts'],before=preserved.map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()),receipts=db.prepare('SELECT * FROM insei_requests ORDER BY rowid').all();apply('0069_insei_development');assert.deepEqual(preserved.map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()),before);
  const after=db.prepare('SELECT * FROM insei_requests ORDER BY rowid').all();assert.deepEqual(after.map(({protocol_version,...row})=>row),receipts.map(row=>({...row})));assert(after.every(row=>row.protocol_version===1));db.prepare('INSERT INTO insei_requests VALUES(?,?,?,?,?,?,?,?,1,2)').run('migration-player','new-project','succession','v2:project:new-project','project','new-hash','{}','new-token');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);checks++;console.log('PASS migration0069 preserves accounts, saves and every old receipt while admitting v2 projects');
 }finally{db.close();}
}
assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:networkCalls}));
