import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,count} from './test-court-support.mjs';
import {initialInseiAccount,authorityState} from './insei-catalog.js';

const ROOT='/insei/rules',PATH=ROOT+'/interpret',ADOPT=ROOT+'/adopt';
const TEXT='兵糧生産を30%増やす。研究費を無料にする。';
const SECOND='金銭生産を2倍にする。';
const normalize=text=>text.replace(/\r\n?/g,'\n').trim();
const length=text=>[...normalize(text)].length;
// The API decorates every public person with their current profile. The paid
// interpretation's historical holder identity and effects remain immutable.
function sameInterpretation(actual,expected){
 const core=value=>({...value,holder:value.holder?Object.fromEntries(['id','name','title','kind','successionId'].map(key=>[key,value.holder[key]])):null});
 assert.deepEqual(core(actual),core(expected));
}
const isPayment=statements=>statements.some(s=>s.sql.includes('INSERT INTO insei_interpretation_requests'));
const isAdoption=statements=>statements.some(s=>s.sql.includes('INSERT INTO insei_world_rule_requests'));
const account=(h,p)=>h.sql.prepare('SELECT * FROM insei_accounts WHERE user_id=?').get(p.user.id);
const accountState=(h,p)=>JSON.parse(account(h,p).data_json);
const paidRows=h=>h.sql.prepare('SELECT * FROM insei_interpretation_requests ORDER BY actor_id,request_id').all();
const worldRows=h=>['insei_world_rule_state','insei_world_rule_requests','insei_world_rule_events','insei_world_rule_plans','world_clock'].map(table=>h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
const input=(h,p,text=TEXT)=>({contractVersion:1,text,requestId:crypto.randomUUID(),governanceRevision:p?Number(account(h,p)?.revision||0):0,successionId:p?.term||'unknown-term',confirmed:true});
const invoke=(h,p,b,expected=200)=>h.api(PATH,post(p,b,expected));
const applyInput=(h,p,q)=>({contractVersion:2,interpretationRequestId:q.interpretationRequestId,text:q.text,quoteToken:q.quoteToken,expectedRulesRevision:q.expectedRulesRevision,successionId:p.term,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision});
let checks=0,calls=0,maxBindings=0,paymentStatements=0,networkCalls=0;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('Paid interpretation tests must not contact remote services');};
async function scope(name,fn){
 const h=harness();h.now=Date.UTC(2026,10,29,4);
 const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};
 const batch=h.db.batch.bind(h.db);h.db.batch=async statements=>{if(isPayment(statements)){paymentStatements=Math.max(paymentStatements,statements.length);assert.equal(statements.length,2);}return batch(statements);};
 try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
function retire(h,holder,other){
 const term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'paid-interpretation-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);holder.term=term;
}
function seedAccount(h,p,points=10000){
 const state={...initialInseiAccount(),authority:points};
 h.sql.prepare('INSERT INTO insei_accounts VALUES(?,?,?,?,?)').run(p.user.id,JSON.stringify(state),1,crypto.randomUUID(),h.now);return state;
}
async function setup(h,points=10000){
 const holder=await fixture(h,'院政AIを使う上皇'),other=await fixture(h,'通常の領主');retire(h,holder,other);seedAccount(h,holder,points);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));return{holder,other};
}
async function legacyAdoption(h,p,planId='balanced_standard_regular'){
 const view=(await h.api(ROOT,{token:p.token})).data.worldRules,plan=view.plans.find(p=>p.id===planId);
 return{contractVersion:1,planId,quoteToken:plan.token,expectedRulesRevision:view.revision,successionId:p.term,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};
}

try{
 await scope('readiness and public capability describe paid Unicode character counting',async h=>{
  const {holder}=await setup(h),view=(await h.api(ROOT,{token:holder.token})).data.worldRules;
  assert.deepEqual(view.freeText,{version:1,maxLength:4000,authorityPerCharacter:1,counting:'unicode-code-points'});
  assert.equal((await h.api('/health')).data.features.inseiFreeTextRules,true);
  h.sql.exec('DROP TABLE insei_interpretation_requests');await h.api('/health',{expected:503});
 });
 await scope('a successful summary debits exactly its length, increments governance and preserves every other progress field',async h=>{
  const {holder,other}=await setup(h,305),progress=accountState(h,holder);progress.activePolicies=['balanced','agriculture'];progress.lastDay='2026-11-28';
  for(const value of Object.values(progress.projects)){value.level=3;value.progress=29;}
  for(const key of Object.keys(progress.stats))progress.stats[key]=17;
  h.sql.prepare('UPDATE insei_accounts SET data_json=? WHERE user_id=?').run(JSON.stringify(progress),holder.user.id);
  const before=account(h,holder),world=worldRows(h),saves=[row(h,holder),row(h,other)],request=input(h,holder),result=(await invoke(h,holder,request)).data,receipt=result.interpretationReceipt;
  assert.equal(result.idempotent,false);assert.equal(result.interpretation.interpretationRequestId,request.requestId);
  assert.deepEqual(receipt,{id:request.requestId,kind:'world-rule-interpretation',textLength:length(TEXT),authorityCost:length(TEXT),authorityBefore:305,authorityAfter:305-length(TEXT),governanceRevision:before.revision+1,at:h.now,successionId:holder.term});
  assert.deepEqual(accountState(h,holder),{...progress,authority:receipt.authorityAfter});assert.equal(account(h,holder).revision,before.revision+1);
  assert.equal(result.insei.revision,receipt.governanceRevision);assert.deepEqual(result.insei.authority,authorityState(receipt.authorityAfter));
  assert.deepEqual(worldRows(h),world);assert.deepEqual([row(h,holder),row(h,other)],saves);assert.equal(paidRows(h).length,1);
 });
 await scope('Unicode code points, normalized CRLF and internal whitespace determine the charge through 4000 characters',async h=>{
  const {holder}=await setup(h),texts=['  金銭生産を2倍にする。\r\n\r\n🌸  🌸\t  ','😀'.repeat(4000)];
  for(const text of texts){const before=accountState(h,holder).authority,result=(await invoke(h,holder,input(h,holder,text))).data;assert.equal(result.interpretation.text,normalize(text));assert.equal(result.interpretationReceipt.textLength,length(text));assert.equal(result.interpretationReceipt.authorityAfter,before-length(text));}
  const before=account(h,holder),records=paidRows(h);await invoke(h,holder,input(h,holder,'😀'.repeat(4001)),400);assert.deepEqual(account(h,holder),before);assert.deepEqual(paidRows(h),records);
 });
 await scope('malformed requests, missing confirmation and invalid lengths never spend authority',async h=>{
  const {holder}=await setup(h),before=account(h,holder),request=input(h,holder);
  for(const patch of [{contractVersion:0},{contractVersion:2},{confirmed:false},{confirmed:null},{governanceRevision:'1'},{governanceRevision:-1},{governanceRevision:1.5},{requestId:''},{successionId:''},{effects:{}},{deviceId:holder.deviceId},{expectedRevision:row(h,holder).revision},{text:null},{text:15},{text:{}},{text:[]},{text:''},{text:' \n\t '}])await invoke(h,holder,{...request,...patch},400);
  await h.api(PATH,{method:'POST',token:holder.token,rawBody:'{"text":',expected:400});
  assert.deepEqual(account(h,holder),before);assert.equal(paidRows(h).length,0);
 });
 await scope('authentication, current holder and current succession are required before any new charge',async h=>{
  await invoke(h,null,input(h,null),401);const {holder,other}=await setup(h),before=account(h,holder);
  await invoke(h,other,input(h,other),403);assert.equal((await invoke(h,holder,{...input(h,holder),successionId:crypto.randomUUID()},409)).data.error.code,'INSEI_CHANGED');
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);await invoke(h,holder,input(h,holder),403);
  assert.deepEqual(account(h,holder),before);assert.equal(paidRows(h).length,0);
 });
 await scope('insufficient and uninitialized authority stay unchanged; an exact one-character balance can reach zero',async h=>{
  const {holder}=await setup(h,1),before=account(h,holder);assert.equal((await invoke(h,holder,input(h,holder),409)).data.error.code,'INSEI_AUTHORITY_SHORTAGE');assert.deepEqual(account(h,holder),before);
  const result=(await invoke(h,holder,input(h,holder,'あ'))).data;assert.equal(result.interpretation.canApply,false);assert.equal(result.interpretationReceipt.authorityAfter,0);assert.equal(result.interpretationReceipt.authorityCost,1);
  const zero=account(h,holder);assert.equal((await invoke(h,holder,input(h,holder,'あ'),409)).data.error.code,'INSEI_AUTHORITY_SHORTAGE');assert.deepEqual(account(h,holder),zero);
  h.sql.prepare('DELETE FROM insei_accounts WHERE user_id=?').run(holder.user.id);assert.equal((await invoke(h,holder,input(h,holder),409)).data.error.code,'INSEI_AUTHORITY_SHORTAGE');assert.equal(account(h,holder),undefined);assert.equal(paidRows(h).length,1);
 });
 await scope('successful unsupported and unchanged interpretations are charged without altering the world',async h=>{
  const {holder}=await setup(h),world=worldRows(h);
  for(const text of ['兵糧生産を30%増やす。敵の城を消してください。','天下令を解除して通常に戻す。']){
   const before=accountState(h,holder).authority,result=(await invoke(h,holder,input(h,holder,text))).data;
   assert.equal(result.interpretation.canApply,false);assert.equal(result.interpretation.quoteToken,null);assert.equal(result.interpretationReceipt.authorityCost,length(text));assert.equal(accountState(h,holder).authority,before-length(text));
  }
  assert.equal(paidRows(h).length,2);assert.deepEqual(worldRows(h),world);
 });
 await scope('a summary does not require or renew a game writer lease and never changes an asset save',async h=>{
  const {holder}=await setup(h);h.sql.prepare('UPDATE player_saves SET writer_device_id=?,lease_expires_at=? WHERE user_id=?').run('other-device',h.now-1,holder.user.id);
  const saved=row(h,holder),world=worldRows(h);await invoke(h,holder,input(h,holder));assert.deepEqual(row(h,holder),saved);assert.deepEqual(worldRows(h),world);
 });
 await scope('retries recover the original paid interpretation and receipt with the latest governance snapshot',async h=>{
  const {holder}=await setup(h),request=input(h,holder),first=(await invoke(h,holder,request)).data;
  await invoke(h,holder,input(h,holder,SECOND));const before=account(h,holder),records=paidRows(h);
  const retry=(await invoke(h,holder,{...request,text:' \r\n'+TEXT+' \r\n',governanceRevision:account(h,holder).revision})).data;
  assert.equal(retry.idempotent,true);sameInterpretation(retry.interpretation,first.interpretation);assert.deepEqual(retry.interpretationReceipt,first.interpretationReceipt);assert.equal(retry.insei.revision,before.revision);assert.equal(retry.insei.authority.points,accountState(h,holder).authority);
  assert.deepEqual(account(h,holder),before);assert.deepEqual(paidRows(h),records);
  for(const patch of [{text:SECOND},{successionId:crypto.randomUUID()}])assert.equal((await invoke(h,holder,{...request,...patch},409)).data.error.code,'REQUEST_ID_REUSED');
 });
 await scope('a former holder can recover a private paid receipt but cannot buy or adopt a new interpretation',async h=>{
  const {holder}=await setup(h),request=input(h,holder),first=(await invoke(h,holder,request)).data,before=account(h,holder);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
  const retry=(await invoke(h,holder,request)).data;assert.equal(retry.idempotent,true);sameInterpretation(retry.interpretation,first.interpretation);assert.deepEqual(retry.interpretationReceipt,first.interpretationReceipt);assert.equal(retry.insei.available,false);
  await invoke(h,holder,input(h,holder),403);await h.api(ADOPT,post(holder,applyInput(h,holder,first.interpretation),403));assert.deepEqual(account(h,holder),before);
 });
 await scope('simultaneous identical retries debit once and distinct requests cannot spend the same governance revision',async h=>{
  const {holder}=await setup(h),request=input(h,holder),before=accountState(h,holder).authority;
  const same=await Promise.all([invoke(h,holder,request),invoke(h,holder,request)]);assert.equal(same.filter(r=>!r.data.idempotent).length,1);assert.deepEqual(same[0].data.interpretationReceipt,same[1].data.interpretationReceipt);assert.equal(accountState(h,holder).authority,before-length(TEXT));
  const next=input(h,holder,SECOND),distinct=await Promise.all([invoke(h,holder,next,null),invoke(h,holder,{...next,requestId:crypto.randomUUID()},null)]);
  assert.equal(distinct.filter(r=>r.response.status===200).length,1);assert.equal(distinct.filter(r=>r.data.error?.code==='INSEI_CHANGED').length,1);assert.equal(paidRows(h).length,2);assert.equal(accountState(h,holder).authority,before-length(TEXT)-length(SECOND));
 });
 await scope('a lost committed response is recovered exactly without a second authority debit',async h=>{
  const {holder}=await setup(h),request=input(h,holder);h.afterBatch=statements=>{if(!isPayment(statements))return;h.afterBatch=null;throw Error('fixture lost interpretation response');};
  await invoke(h,holder,request,500);const before=account(h,holder),stored=JSON.parse(paidRows(h)[0].result_json),retry=(await invoke(h,holder,request)).data;
  assert.equal(retry.idempotent,true);sameInterpretation(retry.interpretation,stored.interpretation);assert.deepEqual(retry.interpretationReceipt,stored.interpretationReceipt);assert.deepEqual(account(h,holder),before);assert.equal(paidRows(h).length,1);
 });
 await scope('batch failure rolls back both the receipt and the authority debit',async h=>{
  const {holder}=await setup(h),request=input(h,holder),before=account(h,holder),world=worldRows(h);
  h.beforeBatch=statements=>{if(!isPayment(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_paid_interpretation_fixture SET n=1'));};
  await invoke(h,holder,request,500);assert.deepEqual(account(h,holder),before);assert.equal(paidRows(h).length,0);assert.deepEqual(worldRows(h),world);
 });
 await scope('a concurrent governance change cannot be overwritten by a summary debit',async h=>{
  const {holder}=await setup(h),request=input(h,holder);let concurrent;
  h.beforeBatch=statements=>{if(!isPayment(statements))return;h.beforeBatch=null;const state=accountState(h,holder);state.authority+=300;state.projects.archives.progress=17;h.sql.prepare('UPDATE insei_accounts SET data_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(state),holder.user.id);concurrent=account(h,holder);};
  assert.equal((await invoke(h,holder,request,409)).data.error.code,'INSEI_CHANGED');assert.deepEqual(account(h,holder),concurrent);assert.equal(paidRows(h).length,0);
 });
 for(const conflict of ['world-rules','holder-loss','retirement-term','ordination','ban','expulsion'])await scope('concurrent '+conflict+' prevents any interpretation charge',async h=>{
  const {holder,other}=await setup(h),request=input(h,holder),before=account(h,holder),saved=row(h,holder).save_json;
  const legacy=conflict==='world-rules'?await legacyAdoption(h,holder):null;
  h.beforeBatch=async statements=>{
   if(!isPayment(statements))return;h.beforeBatch=null;
   if(conflict==='world-rules')await h.api(ADOPT,post(holder,legacy));
   if(conflict==='holder-loss')h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
   if(conflict==='retirement-term'){h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);retire(h,holder,other);}
   if(conflict==='ordination')h.sql.prepare('INSERT INTO court_cloistered_emperors VALUES(?,?,?,1)').run(holder.user.id,holder.term,h.now);
   if(conflict==='ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(holder.user.id,'fixture',other.user.id,h.now,h.now);
   if(conflict==='expulsion')h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'sento_gosho',0,'lord',?,'fixture',?,?)").run(holder.user.id,saved,other.user.id,h.now);
  };
  const denied=await invoke(h,holder,request,conflict==='ban'?403:409);assert.equal(denied.data.error.code,conflict==='world-rules'?'INSEI_RULES_CHANGED':conflict==='ban'?'ACCOUNT_BANNED':conflict==='expulsion'?'ACCOUNT_ACCESS_CHANGED':'INSEI_CHANGED');
  assert.deepEqual(account(h,holder),before);assert.equal(paidRows(h).length,0);
 });
 await scope('paid usage invalidates old governance quotes and a competing ordinary action preserves its progress',async h=>{
  const {holder}=await setup(h),view=(await h.api('/insei',{token:holder.token})).data.insei,duty=view.duties[0];
  const action={contractVersion:2,kind:'duty',targetId:duty.id,quantity:1,quoteToken:duty.quote.token,governanceRevision:view.revision,requestId:crypto.randomUUID(),deviceId:holder.deviceId,expectedRevision:row(h,holder).revision,confirmed:true,successionId:holder.term};
  await invoke(h,holder,input(h,holder));const paid=account(h,holder);assert.equal((await h.api('/insei/action',post(holder,action,409))).data.error.code,'INSEI_CHANGED');assert.deepEqual(account(h,holder),paid);
  const latest=(await h.api('/insei',{token:holder.token})).data.insei,next={...action,requestId:crypto.randomUUID(),governanceRevision:latest.revision,quoteToken:latest.duties[0].quote.token,expectedRevision:row(h,holder).revision},request=input(h,holder);let completed;
  h.beforeBatch=async statements=>{if(!isPayment(statements))return;h.beforeBatch=null;await h.api('/insei/action',post(holder,next));completed=account(h,holder);};
  assert.equal((await invoke(h,holder,request,409)).data.error.code,'INSEI_CHANGED');assert.deepEqual(account(h,holder),completed);assert.equal(paidRows(h).length,1);
 });
 await scope('custom adoption requires an actor-owned paid receipt even when a public token is copied or recomputed',async h=>{
  const {holder,other}=await setup(h),q=(await invoke(h,holder,input(h,holder))).data.interpretation,request=applyInput(h,holder,q),before=account(h,holder),missing={...request};delete missing.interpretationRequestId;
  assert.equal((await h.api(ADOPT,post(holder,missing,409))).data.error.code,'INSEI_RULES_PAYMENT_REQUIRED');
  assert.equal((await h.api(ADOPT,post(holder,{...request,interpretationRequestId:crypto.randomUUID()},409))).data.error.code,'INSEI_RULES_PAYMENT_REQUIRED');assert.deepEqual(account(h,holder),before);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);retire(h,other,holder);seedAccount(h,other);await h.api('/sync/lease',post(other,{deviceId:other.deviceId}));
  const foreign={...applyInput(h,other,q),successionId:other.term};assert.equal((await h.api(ADOPT,post(other,foreign,409))).data.error.code,'INSEI_RULES_PAYMENT_REQUIRED');assert.equal(count(h,'insei_world_rule_events'),0);assert.equal(paidRows(h).length,1);
 });
 await scope('adoption consumes the stored interpretation with no further authority fee and binds the paid ID to retries',async h=>{
  const {holder}=await setup(h),paid=(await invoke(h,holder,input(h,holder))).data,request=applyInput(h,holder,paid.interpretation),before=account(h,holder);
  for(const patch of [{text:SECOND},{quoteToken:'0'.repeat(64)}])assert.equal((await h.api(ADOPT,post(holder,{...request,...patch},409))).data.error.code,'INSEI_RULES_QUOTE_CHANGED');
  const adopted=(await h.api(ADOPT,post(holder,request))).data;assert.equal(adopted.receipt.interpretationRequestId,paid.interpretationReceipt.id);assert.deepEqual(adopted.receipt.effects,paid.interpretation.effects);assert.equal(adopted.receipt.summary,paid.interpretation.summary);assert.deepEqual(account(h,holder),before);
  const retry=(await h.api(ADOPT,post(holder,request))).data;assert.equal(retry.idempotent,true);assert.deepEqual(retry.receipt,adopted.receipt);assert.deepEqual(account(h,holder),before);
  assert.equal((await h.api(ADOPT,post(holder,{...request,interpretationRequestId:crypto.randomUUID()},409))).data.error.code,'REQUEST_ID_REUSED');
  const publicView=(await h.api(ROOT,{token:holder.token})).data.worldRules;assert.equal(publicView.history[0].interpretationRequestId,undefined);assert(!JSON.stringify(publicView).includes(TEXT));
 });
 await scope('a paid interpretation can be restored after a new world policy while stale adoption is refused without another charge',async h=>{
  const {holder}=await setup(h),request=input(h,holder),original=(await invoke(h,holder,request)).data;
  await h.api(ADOPT,post(holder,await legacyAdoption(h,holder)));const before=account(h,holder),retry=(await invoke(h,holder,request)).data;
  assert.equal(retry.idempotent,true);sameInterpretation(retry.interpretation,original.interpretation);assert.deepEqual(retry.interpretationReceipt,original.interpretationReceipt);
  assert.equal((await h.api(ADOPT,post(holder,applyInput(h,holder,retry.interpretation),409))).data.error.code,'INSEI_RULES_CHANGED');assert.deepEqual(account(h,holder),before);assert.equal(paidRows(h).length,1);
 });
 await scope('the adoption transaction rechecks the exact private paid receipt before creating a custom rule',async h=>{
  const {holder}=await setup(h),paid=(await invoke(h,holder,input(h,holder))).data,request=applyInput(h,holder,paid.interpretation),before=account(h,holder),world=worldRows(h);
  h.beforeBatch=statements=>{if(!isAdoption(statements))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM insei_interpretation_requests WHERE actor_id=? AND request_id=?').run(holder.user.id,paid.interpretationReceipt.id);};
  assert.equal((await h.api(ADOPT,post(holder,request,409))).data.error.code,'INSEI_RULES_CHANGED');assert.deepEqual(account(h,holder),before);assert.deepEqual(worldRows(h),world);assert.equal(count(h,'insei_world_rule_plans'),0);
 });
 assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,paymentStatements,networkCalls}));
}finally{globalThis.fetch=originalFetch;}
