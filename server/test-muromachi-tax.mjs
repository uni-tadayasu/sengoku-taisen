import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,updateSave} from './test-court-support.mjs';

const ROOT='/insei/tax',KEYS=['gold','rice','wood','stone','magatama'],CAP=100000000;
const taxBatch=statements=>statements.some(statement=>statement.sql.includes('INSERT INTO insei_tax_requests'));
const assets=(h,p)=>Object.fromEntries(KEYS.map(key=>[key,key==='magatama'?save(h,p).state.magatama:save(h,p).state.resources[key]]));
const equalAssets=value=>Object.fromEntries(KEYS.map(key=>[key,value]));
const setAssets=(h,p,values)=>updateSave(h,p,state=>{for(const[key,value]of Object.entries(values)){if(key==='magatama')state.magatama=value;else state.resources[key]=value;}});
const sumAssets=(h,players)=>Object.fromEntries(KEYS.map(key=>[key,players.reduce((sum,p)=>sum+assets(h,p)[key],0)]));
const receipts=h=>h.sql.prepare('SELECT * FROM insei_tax_requests ORDER BY rowid').all();
const invoke=(h,p,body,expected=200)=>h.api(ROOT,post(p,body,expected));
const read=(h,p,ratePercent=10,resource='all')=>h.api(`${ROOT}?ratePercent=${ratePercent}&resource=${resource}`,{token:p.token}).then(result=>result.data.tax);
let checks=0,calls=0,maxBindings=0,networkCalls=0;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('Muromachi tax tests must stay local');};
async function scope(name,run){
 const h=harness();h.now=Date.UTC(2026,10,30,1);const statement=h.db.statement.bind(h.db);
 h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
async function secondaryRole(h,admin,holder,action='appoint'){
 const status=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 return h.api('/admin/secondary-operator',post(admin,{targetPlayerId:holder.user.id,action,requestId:crypto.randomUUID(),expectedRevision:status.revision}));
}
async function setup(h,{withCloistered=false}={}){
 const admin=await fixture(h,'室町徴税の運営',{admin:true}),holder=await fixture(h,'全国徴税の室町上皇'),other=await fixture(h,'室町徴税を納める領主');
 h.sql.prepare('UPDATE world_clock SET running=0').run();
 let cloistered=null;
 if(withCloistered){
  cloistered=await fixture(h,'同時在位する全国徴税の法皇');const term=crypto.randomUUID();
  h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(cloistered.user.id,crypto.randomUUID(),other.user.id,'muromachi-tax-fixture',term,crypto.randomUUID(),'{}',h.now);
  h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(cloistered.user.id,term,other.user.id,h.now);
  await h.api('/sync/lease',post(cloistered,{deviceId:cloistered.deviceId}));
  const retirement=(await h.api('/court/retirement',{token:cloistered.token})).data.retirement;
  await h.api('/court/retirement/ordain',post(cloistered,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:term,confirmed:true}));
 }
 await secondaryRole(h,admin,holder);await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));
 for(const p of [admin,other,...(cloistered?[cloistered]:[])])setAssets(h,p,equalAssets(1000));
 setAssets(h,holder,equalAssets(10000));
 return{admin,holder,other,cloistered};
}
async function body(h,p,{ratePercent=10,resource='all',...extra}={}){
 const tax=await read(h,p,ratePercent,resource);
 return{contractVersion:1,ratePercent,resource,quoteToken:tax.quoteToken||'0'.repeat(64),successionId:tax.holder?.successionId||'none',confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...extra};
}
function addOffline(h,template,id,value=100){
 h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)').run(id,'全国の領主'+id,id,'織田家','hash-'+id,h.now,0);
 const original=row(h,template),next=save(h,template);next.state.resources={gold:value,rice:value,wood:value,stone:value};next.state.magatama=value;
 h.sql.prepare('INSERT INTO player_saves(user_id,save_json,revision,updated_at,writer_device_id,lease_expires_at,cycle_index,cycle_home) VALUES(?,?,?,?,?,?,?,?)').run(id,JSON.stringify(next),1,h.now,'offline-'+id,0,original.cycle_index,original.cycle_home);
 return{user:{id}};
}
function dismissRaw(h){h.sql.prepare('UPDATE secondary_operator_state SET user_id=NULL,term_id=NULL,revision=revision+1,appointed_by=NULL,appointed_at=NULL WHERE id=1').run();}

try{
 await scope('the current Muromachi appointment and simultaneous cloistered emperor each retain their own tax authority',async h=>{
  const {admin,holder,other,cloistered}=await setup(h,{withCloistered:true}),tax=await read(h,holder),law=await read(h,cloistered);
  assert(tax.available&&tax.canCollect);assert.equal(tax.holder.id,holder.user.id);assert.equal(tax.holder.kind,'retired-emperor');assert.equal(tax.holder.title,'上皇');assert.equal(tax.holder.successionId,h.sql.prepare('SELECT term_id FROM secondary_operator_state').get().term_id);
  assert(law.available&&law.canCollect);assert.equal(law.holder.id,cloistered.user.id);assert.equal(law.holder.kind,'cloistered-emperor');assert.equal(tax.targetCount,3);assert.equal(law.targetCount,3);
  assert(!(await read(h,other)).available);assert(!(await read(h,admin)).available);assert(!(await h.api('/insei',{token:holder.token})).data.insei.available,'tax does not grant other Insei capabilities');
  const denied=await invoke(h,other,{...await body(h,holder),deviceId:other.deviceId,expectedRevision:row(h,other).revision},403);assert.equal(denied.data.error.code,'INSEI_TAX_HOLDER_REQUIRED');
  await invoke(h,holder,{...await body(h,holder),isSecondaryOperator:true},400);assert.equal(count(h,'insei_tax_requests'),0);
 });
 await scope('Muromachi tax includes offline, operator, Kyoto, deputy and cloistered players while preserving every transferred asset',async h=>{
  const {admin,holder,other,cloistered}=await setup(h,{withCloistered:true}),kyoto=await fixture(h,'徴税対象の京都役職',{staff:true}),deputy=await fixture(h,'徴税対象の副運営');
  const deputyStatus=(await h.api('/admin/deputy',{token:admin.token})).data;
  await h.api('/admin/deputy',post(admin,{targetPlayerId:deputy.user.id,action:'appoint',requestId:crypto.randomUUID(),expectedRevision:deputyStatus.revision}));
  for(const p of [kyoto,deputy])setAssets(h,p,equalAssets(1000));
  h.sql.prepare('UPDATE player_saves SET lease_expires_at=0 WHERE user_id=?').run(other.user.id);h.sql.prepare('UPDATE users SET last_seen=0 WHERE id=?').run(other.user.id);
  const targets=[admin,other,cloistered,kyoto,deputy],players=[holder,...targets],before=sumAssets(h,players),actorBefore=assets(h,holder),targetBefore=targets.map(p=>save(h,p)),oldRevisions=targets.map(p=>row(h,p).revision),b=await body(h,holder),actorRevision=row(h,holder).revision;
  const result=(await invoke(h,holder,b)).data;assert.equal(result.receipt.targetCount,5);assert.equal(result.receipt.chargedCount,5);assert.deepEqual(result.receipt.totals,equalAssets(500));assert.deepEqual(sumAssets(h,players),before);
  assert.equal(result.save.state.home,'muromachi_dono');assert.equal(result.user.isSecondaryOperator,true);assert.equal(result.revision,actorRevision+1);assert.equal(result.writerDeviceId,holder.deviceId);assert(result.clock&&result.courtEstateProjection);
  for(const key of KEYS)assert.equal((key==='magatama'?result.save.state.magatama:result.save.state.resources[key]),actorBefore[key]+500);
  const withoutTax=source=>{const value=structuredClone(source);delete value.savedAt;delete value.state.resources;delete value.state.magatama;delete value.state.log;return value;};
  targets.forEach((p,i)=>{assert.equal(row(h,p).revision,oldRevisions[i]+1);assert.equal(assets(h,p).gold,900);assert.match(save(h,p).state.log[0].text,/上皇の全国徴税/);assert.deepEqual(withoutTax(save(h,p)),withoutTax(targetBefore[i]));});
  const event=h.sql.prepare("SELECT * FROM achievement_events WHERE user_id=? AND kind='insei-tax'").get(holder.user.id);assert.equal(event.target_id,'muromachi_dono');assert.equal(event.target_name,'室町殿');assert.match(event.title,/室町殿で全国徴税/);
  for(const p of targets){assert(!JSON.stringify(result.tax).includes(p.user.id));assert(!JSON.stringify(event).includes(p.user.id));}
  const law=(await invoke(h,cloistered,await body(h,cloistered,{resource:'gold'}))).data;assert.equal(law.tax.holder.kind,'cloistered-emperor');assert.match(save(h,holder).state.log[0].text,/法皇の全国徴税/);
  assert.equal(h.sql.prepare("SELECT target_id FROM achievement_events WHERE user_id=? AND kind='insei-tax'").get(cloistered.user.id).target_id,'sento_gosho');
 });
 await scope('Muromachi whole-transfer capacity, selected-asset rounding and 100 percent keep the existing tax semantics',async h=>{
  const {admin,holder,other}=await setup(h);setAssets(h,holder,{gold:CAP-1});setAssets(h,admin,equalAssets(0));setAssets(h,other,{gold:99,rice:101,wood:199,stone:1,magatama:1000});
  const before=[row(h,holder),row(h,admin),row(h,other)],preview=await read(h,holder);assert(!preview.canCollect);assert.match(preview.reason,/受取人の資産上限/);
  assert.equal((await invoke(h,holder,await body(h,holder),409)).data.error.code,'INSEI_TAX_CAP');assert.deepEqual([row(h,holder),row(h,admin),row(h,other)],before);assert.equal(receipts(h).length,0);
  const rice=(await invoke(h,holder,await body(h,holder,{ratePercent:1,resource:'rice'}))).data;assert.deepEqual(rice.receipt.totals,{gold:0,rice:1,wood:0,stone:0,magatama:0});assert.equal(assets(h,holder).gold,CAP-1);
  const magatama=(await invoke(h,holder,await body(h,holder,{ratePercent:100,resource:'magatama'}))).data;assert.equal(magatama.receipt.totals.magatama,1000);assert.equal(assets(h,other).magatama,0);assert.equal(magatama.tax.canCollect,false);
 });
 await scope('a lost-response retry after dismissal returns the original receipt and current snapshot without charging again',async h=>{
  const {admin,holder,other}=await setup(h),b=await body(h,holder);
  h.afterBatch=statements=>{if(!taxBatch(statements))return;h.afterBatch=null;throw Error('local lost tax response');};await invoke(h,holder,b,500);
  const accepted=JSON.parse(receipts(h)[0].result_json),before=sumAssets(h,[admin,holder,other]),otherBefore=row(h,other);
  await secondaryRole(h,admin,holder,'dismiss');const response=(await invoke(h,holder,{...b,deviceId:'receipt-reader',expectedRevision:0})).data;
  assert(response.idempotent);assert.deepEqual(response.receipt,accepted);assert(!response.tax.available);assert.equal(response.user.isSecondaryOperator,false);assert(response.save);assert.deepEqual(sumAssets(h,[admin,holder,other]),before);assert.deepEqual(row(h,other),otherBefore);assert.equal(receipts(h).length,1);
  assert.equal((await invoke(h,holder,{...b,ratePercent:20},409)).data.error.code,'REQUEST_ID_REUSED');await invoke(h,holder,{...b,requestId:crypto.randomUUID()},403);
 });
 for(const change of ['dismissal','new-term','appointment-revision','ban'])await scope('atomic Muromachi authority guard rejects concurrent '+change,async h=>{
  const {admin,holder,other}=await setup(h),b=await body(h,holder),before=[assets(h,holder),assets(h,admin),assets(h,other)];
  h.beforeBatch=statements=>{if(!taxBatch(statements))return;h.beforeBatch=null;
   if(change==='dismissal')dismissRaw(h);
   if(change==='new-term')h.sql.prepare('UPDATE secondary_operator_state SET term_id=?,revision=revision+1 WHERE id=1').run(crypto.randomUUID());
   if(change==='appointment-revision')h.sql.prepare('UPDATE secondary_operator_state SET revision=revision+1 WHERE id=1').run();
   if(change==='ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(holder.user.id,'local test',admin.user.id,h.now,h.now);
  };
  const response=await invoke(h,holder,b,null);assert([403,409].includes(response.response.status),JSON.stringify(response.data));assert.equal(receipts(h).length,0);assert.deepEqual([assets(h,holder),assets(h,admin),assets(h,other)],before);
 });
 await scope('revoked authority cannot disclose a tax preview that was calculated before dismissal',async h=>{
  const {holder}=await setup(h);let revoked=false;
  h.beforeStatement=sql=>{if(revoked||!sql.startsWith('SELECT p.user_id,p.revision,'))return;revoked=true;dismissRaw(h);};
  const result=await h.api(ROOT,{token:holder.token,expected:409});assert.equal(result.data.error.code,'INSEI_TAX_CHANGED');assert(!result.data.tax);assert.equal(receipts(h).length,0);
 });
 await scope('a former Muromachi term cannot authorize a new collection after reappointment',async h=>{
  const {admin,holder,other}=await setup(h),b=await body(h,holder);await secondaryRole(h,admin,holder,'dismiss');await secondaryRole(h,admin,holder);await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));
  const current=await read(h,holder);assert.notEqual(current.holder.successionId,b.successionId);assert.notEqual(current.quoteToken,b.quoteToken);const before=assets(h,other);
  assert.equal((await invoke(h,holder,{...b,expectedRevision:row(h,holder).revision},409)).data.error.code,'INSEI_TAX_CHANGED');assert.deepEqual(assets(h,other),before);assert.equal(receipts(h).length,0);
 });
 for(const committed of [false,true])await scope('an original revision after campaign change '+(committed?'recovers only the accepted receipt':'cannot execute an unaccepted confirmation'),async h=>{
  const {admin,holder,other}=await setup(h),b=await body(h,holder);let accepted=null;
  if(committed)accepted=(await invoke(h,holder,b)).data.receipt;
  const nextCampaign=crypto.randomUUID();updateSave(h,holder,state=>{for(const key of ['walking','roaming','covert'])if(state[key])state[key].campaignId=nextCampaign;});
  const before=[row(h,admin),row(h,holder),row(h,other)],response=await invoke(h,holder,b,committed?200:409);
  if(committed){assert(response.data.idempotent);assert.deepEqual(response.data.receipt,accepted);assert.equal(response.data.save.state.walking.campaignId,nextCampaign);}
  else assert.equal(response.data.error.code,'REVISION_CONFLICT');
  assert.deepEqual([row(h,admin),row(h,holder),row(h,other)],before);assert.equal(receipts(h).length,committed?1:0);
 });
 for(const collector of ['muromachi','cloistered'])await scope('a '+collector+' authority change at the final response guard keeps the accepted receipt pending',async h=>{
  const {admin,holder,other,cloistered}=await setup(h,{withCloistered:true}),actor=collector==='muromachi'?holder:cloistered,b=await body(h,actor),before=sumAssets(h,[admin,holder,other,cloistered]);let changed=false;
  h.afterBatch=statements=>{if(!taxBatch(statements))return;h.afterBatch=null;h.beforeStatement=query=>{
   if(!query.startsWith('SELECT 1 AS allowed WHERE '))return;h.beforeStatement=null;changed=true;
   if(collector==='muromachi')dismissRaw(h);else h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(actor.user.id);
  };};
  const pending=await invoke(h,actor,b,503);assert(changed);assert.equal(pending.data.error.code,'INSEI_TAX_RESULT_PENDING');assert(!pending.data.save);assert(!pending.data.tax);assert.equal(receipts(h).length,1);assert.equal(assets(h,other).gold,900);assert.deepEqual(sumAssets(h,[admin,holder,other,cloistered]),before);
  const accepted=JSON.parse(receipts(h)[0].result_json),retry=(await invoke(h,actor,b)).data;assert(retry.idempotent);assert.deepEqual(retry.receipt,accepted);assert(!retry.tax.available);assert.equal(assets(h,other).gold,900);assert.equal(receipts(h).length,1);
 });
 await scope('snapshot construction failure after receipt acceptance remains retryable without a second tax',async h=>{
  const {holder,other}=await setup(h),b=await body(h,holder);let committedSave=null;
  h.afterBatch=statements=>{if(!taxBatch(statements))return;h.afterBatch=null;committedSave=row(h,holder).save_json;h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run('{local malformed snapshot',holder.user.id);};
  const pending=await invoke(h,holder,b,503);assert.equal(pending.data.error.code,'INSEI_TAX_RESULT_PENDING');assert(!pending.data.save);assert.equal(receipts(h).length,1);assert.equal(assets(h,other).gold,900);
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(committedSave,holder.user.id);const accepted=JSON.parse(receipts(h)[0].result_json),retry=(await invoke(h,holder,b)).data;
  assert(retry.idempotent);assert.deepEqual(retry.receipt,accepted);assert.equal(retry.save.state.resources.gold,10200);assert.equal(assets(h,other).gold,900);assert.equal(receipts(h).length,1);
 });
 await scope('duplicate Muromachi requests and competing Muromachi versus cloistered levies cannot double-charge stale snapshots',async h=>{
  const {admin,holder,other,cloistered}=await setup(h,{withCloistered:true}),players=[admin,holder,other,cloistered],before=sumAssets(h,players),b=await body(h,holder);
  const repeated=await Promise.all([invoke(h,holder,b,null),invoke(h,holder,b,null)]);assert(repeated.some(result=>result.response.status===200));assert(repeated.every(result=>[200,409].includes(result.response.status)));assert.equal(receipts(h).length,1);assert.equal(assets(h,other).gold,900);assert.deepEqual(sumAssets(h,players),before);
  const upper=await body(h,holder),lower=await body(h,cloistered),results=await Promise.all([invoke(h,holder,upper,null),invoke(h,cloistered,lower,null)]);
  assert.equal(results.filter(result=>result.response.status===200).length,1);assert.equal(results.filter(result=>result.response.status===409).length,1);assert.equal(receipts(h).length,2);assert.deepEqual(sumAssets(h,players),before);
 });
 await scope('all offline targets beyond directory page limits are charged in one four-statement transaction',async h=>{
  const {admin,holder,other}=await setup(h);setAssets(h,admin,equalAssets(100));setAssets(h,other,equalAssets(100));const offline=[];
  for(let i=0;i<201;i++)offline.push(addOffline(h,other,'tax-offline-'+String(i).padStart(3,'0')));
  const b=await body(h,holder),preview=await read(h,holder),before=assets(h,holder);assert.equal(preview.targetCount,203);assert.equal(preview.chargedCount,203);let statements=0;
  h.beforeBatch=items=>{if(taxBatch(items))statements=items.length;};const result=(await invoke(h,holder,b)).data;assert.equal(statements,4);assert.equal(result.receipt.targetCount,203);assert.deepEqual(result.receipt.totals,equalAssets(2030));
  for(const key of KEYS)assert.equal(assets(h,holder)[key],before[key]+2030);for(const p of offline){assert.deepEqual(assets(h,p),equalAssets(90));assert.equal(row(h,p).revision,2);}
 });
 await scope('a failed Muromachi batch rolls back receipt, credits, every debit and public achievement',async h=>{
  const {admin,holder,other}=await setup(h),b=await body(h,holder),before=[row(h,admin),row(h,holder),row(h,other)];
  h.beforeBatch=statements=>{if(!taxBatch(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_muromachi_tax_test SET n=1'));};await invoke(h,holder,b,500);
  assert.deepEqual([row(h,admin),row(h,holder),row(h,other)],before);assert.equal(receipts(h).length,0);assert.equal(h.sql.prepare("SELECT COUNT(*) AS n FROM achievement_events WHERE kind='insei-tax'").get().n,0);
 });
 assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,networkCalls}));
}finally{globalThis.fetch=originalFetch;}
