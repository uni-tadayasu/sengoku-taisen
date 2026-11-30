import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,updateSave} from './test-court-support.mjs';

const ROOT='/insei/tax',KEYS=['gold','rice','wood','stone','magatama'],CAP=100000000;
const actionBatch=statements=>statements.some(s=>s.sql.includes('INSERT INTO insei_tax_requests'));
const assets=(h,p)=>Object.fromEntries(KEYS.map(key=>[key,key==='magatama'?save(h,p).state.magatama:save(h,p).state.resources[key]]));
const setAssets=(h,p,values)=>updateSave(h,p,state=>{for(const [key,value] of Object.entries(values)){if(key==='magatama')state.magatama=value;else state.resources[key]=value;}});
const records=h=>h.sql.prepare('SELECT * FROM insei_tax_requests ORDER BY rowid').all();
let checks=0,calls=0,maxBindings=0,networkCalls=0;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('Tax tests must not call remote services');};
async function scope(name,fn){const h=harness();h.now=Date.UTC(2026,10,29,1);const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h,{cloistered=true}={}){
 const holder=await fixture(h,'全国徴税の法皇'),other=await fixture(h,'領国を守る領主'),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'tax-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));h.sql.prepare('UPDATE world_clock SET running=0').run();
 if(cloistered){const r=(await h.api('/court/retirement',{token:holder.token})).data.retirement;await h.api('/court/retirement/ordain',post(holder,{requestId:crypto.randomUUID(),expectedRevision:r.revision,successionId:r.successionId,confirmed:true}));}
 setAssets(h,holder,Object.fromEntries(KEYS.map(key=>[key,10000])));setAssets(h,other,{gold:12345,rice:23456,wood:34567,stone:45678,magatama:56789});
 return{holder,other,term};
}
async function read(h,p,ratePercent=10,resource='all'){
 const tax=(await h.api(ROOT+'?ratePercent='+ratePercent+'&resource='+resource,{token:p.token})).data.tax;
 assert.equal(tax.version,1);assert.equal(typeof tax.available,'boolean');assert.equal(typeof tax.canCollect,'boolean');assert.equal(tax.ratePercent,ratePercent);assert.equal(tax.resource,resource);
 assert.equal(Object.keys(tax.totals).sort().join(','),[...KEYS].sort().join(','));assert(Number.isSafeInteger(tax.targetCount));assert(Number.isSafeInteger(tax.chargedCount));assert(tax.history.length<=30);
 if(tax.available){assert.equal(tax.holder.kind,'cloistered-emperor');for(const key of KEYS)assert.equal(tax.resources[key]+tax.capacity[key],CAP);assert.match(tax.quoteToken,/^[a-f0-9]{64}$/);}
 else{assert.equal(tax.quoteToken,null);assert.equal(tax.targetCount,0);assert.deepEqual(tax.history,[]);assert(Object.values(tax.totals).every(value=>value===0));}
 return tax;
}
async function body(h,p,{ratePercent=10,resource='all',...extra}={}){const tax=await read(h,p,ratePercent,resource);return{contractVersion:1,ratePercent,resource,quoteToken:tax.quoteToken||'0'.repeat(64),successionId:tax.holder?.successionId||'none',confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...extra};}
const invoke=(h,p,b,expected=200)=>h.api(ROOT,post(p,b,expected));
function conserved(beforeActor,beforeOthers,afterActor,afterOthers,receipt){
 for(const key of KEYS){const taken=beforeOthers.reduce((sum,value,i)=>sum+value[key]-afterOthers[i][key],0);assert.equal(taken,receipt.totals[key],key+' debited total');assert.equal(afterActor[key]-beforeActor[key],taken,key+' conservation');assert(afterOthers.every(value=>value[key]>=0));}
}
function addRawTarget(h,template,id,values={}){
 h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)').run(id,'全国の領主'+id,id,'織田家','hash-'+id,h.now,h.now-9000000);
 const original=row(h,template),value=save(h,template);for(const [key,n] of Object.entries(values)){if(key==='magatama')value.state.magatama=n;else value.state.resources[key]=n;}
 h.sql.prepare('INSERT INTO player_saves(user_id,save_json,revision,updated_at,writer_device_id,lease_expires_at,cycle_index,cycle_home) VALUES(?,?,?,?,?,?,?,?)').run(id,JSON.stringify(value),1,h.now,'offline-'+id,0,original.cycle_index,original.cycle_home);
 return{user:{id},deviceId:'offline-'+id};
}
try{
 await scope('schema readiness gates the tax capability without migrating existing receipts or saves',async h=>{assert.equal((await h.api('/health')).data.features.inseiTax,true);h.sql.exec('DROP TABLE insei_tax_requests');await h.api('/health',{expected:503});});
 await scope('current法皇 authority still rejects other callers and forged prices or targets',async h=>{
  await h.api(ROOT,{expected:401});await h.api(ROOT,{method:'POST',body:{},expected:401});const {holder,other}=await setup(h),b=await body(h,holder),before=assets(h,other);
  await read(h,other);assert.equal((await invoke(h,other,{...b,deviceId:other.deviceId,expectedRevision:row(h,other).revision},403)).data.error.code,'INSEI_TAX_HOLDER_REQUIRED');
  for(const patch of [{confirmed:false},{confirmed:1},{contractVersion:2},{ratePercent:0},{ratePercent:101},{ratePercent:1.5},{ratePercent:'10'},{resource:'__proto__'},{resource:'troops'},{quoteToken:'forged'},{targetId:other.user.id},{totals:{gold:1}},{expectedRevision:-1},{requestId:''}])await invoke(h,holder,{...b,...patch},400);
  for(const suffix of ['?ratePercent=0','?ratePercent=101','?ratePercent=1.5','?resource=troops','?resource=gold&resource=rice','?ratePercent=10&ratePercent=20','?targetId='+other.user.id])await h.api(ROOT+suffix,{token:holder.token,expected:400});
  assert.deepEqual(assets(h,other),before);assert.equal(count(h,'insei_tax_requests'),0);
 });
 await scope('retired上皇 without a Muromachi appointment and former法皇 cannot initiate taxation',async h=>{
  const {holder,other}=await setup(h,{cloistered:false}),view=await read(h,holder);assert(!view.available);assert.equal(view.holder.title,'上皇');await invoke(h,holder,await body(h,holder),403);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);assert.equal((await read(h,other)).holder,null);await invoke(h,holder,await body(h,holder),403);
 });
 await scope('all five assets transfer exactly, preserve unrelated target progress, and publish aggregate-only receipts',async h=>{
  const {holder,other}=await setup(h),beforeActor=assets(h,holder),before=save(h,other),otherRevision=row(h,other).revision,view=await read(h,holder),b=await body(h,holder),r=await invoke(h,holder,b);
  assert.equal(r.data.ok,true);assert(r.data.save&&r.data.clock);assert.deepEqual(r.data.receipt.totals,view.totals);assert.equal(r.data.receipt.chargedCount,1);assert.equal(r.data.idempotent,false);
  conserved(beforeActor,[Object.fromEntries(KEYS.map(key=>[key,key==='magatama'?before.state.magatama:before.state.resources[key]]))],assets(h,holder),[assets(h,other)],r.data.receipt);
  const after=save(h,other);assert.equal(row(h,other).revision,otherRevision+1);assert.match(after.state.log[0].text,/全国徴税/);assert(after.state.log.length<=200);
  const remove=copy=>{delete copy.savedAt;delete copy.state.resources;delete copy.state.magatama;delete copy.state.log;return copy;};assert.deepEqual(remove(after),remove(before));
  const serialized=JSON.stringify(r.data.tax);assert(!serialized.includes(other.user.id));assert(!serialized.includes(other.user.name));assert(!serialized.includes('token_hash'));assert.equal(r.data.tax.history[0].id,b.requestId);
 });
 await scope('offline, admin, deputy and Kyoto players are taxed without role exemptions; empty and excluded accounts stay unchanged',async h=>{
  const {holder,other}=await setup(h),admin=await fixture(h,'江戸の領主',{admin:true}),staff=await fixture(h,'京都の領主',{staff:true}),deputy=await fixture(h,'鹿児島の領主'),zero=await fixture(h,'資産のない領主'),banned=await fixture(h,'停止中の領主'),expelled=await fixture(h,'再入城前の領主');
  const registry=(await h.api('/admin/deputy',{token:admin.token})).data;await h.api('/admin/deputy',post(admin,{targetPlayerId:deputy.user.id,action:'appoint',requestId:crypto.randomUUID(),expectedRevision:registry.revision}));
  for(const p of [admin,staff,deputy])setAssets(h,p,Object.fromEntries(KEYS.map(key=>[key,1000])));setAssets(h,zero,Object.fromEntries(KEYS.map(key=>[key,0])));
  h.sql.prepare('UPDATE player_saves SET lease_expires_at=0 WHERE user_id=?').run(other.user.id);h.sql.prepare('UPDATE users SET last_seen=0 WHERE id=?').run(other.user.id);
  h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(banned.user.id,'fixture',admin.user.id,h.now,h.now);
  h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(expelled.user.id,row(h,expelled).save_json,admin.user.id,h.now);
  await h.session('まだ拠点のない領主');const ignored=[zero,banned,expelled].map(p=>row(h,p)),targets=[other,admin,staff,deputy],before=targets.map(p=>assets(h,p)),actorBefore=assets(h,holder),preview=await read(h,holder);assert.equal(preview.targetCount,5);assert.equal(preview.chargedCount,4);
  const r=await invoke(h,holder,await body(h,holder));conserved(actorBefore,before,assets(h,holder),targets.map(p=>assets(h,p)),r.data.receipt);assert.deepEqual([zero,banned,expelled].map(p=>row(h,p)),ignored);
 });
 await scope('per-asset selection, 1% rounding and 100% cannot overdraw or tax the actor',async h=>{
  const {holder,other}=await setup(h);setAssets(h,other,{gold:99,rice:101,wood:999,stone:1,magatama:200});const before=assets(h,other),actorBefore=assets(h,holder),r=await invoke(h,holder,await body(h,holder,{ratePercent:1,resource:'rice'}));assert.deepEqual(r.data.receipt.totals,{gold:0,rice:1,wood:0,stone:0,magatama:0});assert.equal(assets(h,other).gold,before.gold);assert.equal(assets(h,holder).gold,actorBefore.gold);
  const emptied=await invoke(h,holder,await body(h,holder,{ratePercent:100}));assert(Object.values(assets(h,other)).every(value=>value===0));assert.equal(emptied.data.tax.canCollect,false);assert.equal((await invoke(h,holder,await body(h,holder,{ratePercent:100}),409)).data.error.code,'INSEI_TAX_EMPTY');
 });
 await scope('actor capacity rejects the whole transfer with no tax lost at the asset cap',async h=>{
  const {holder,other}=await setup(h);setAssets(h,holder,{gold:CAP-1});const preview=await read(h,holder);assert(!preview.canCollect);assert(preview.reason.includes('上限'));const before=assets(h,other),actorBefore=assets(h,holder);assert.equal((await invoke(h,holder,await body(h,holder),409)).data.error.code,'INSEI_TAX_CAP');assert.deepEqual(assets(h,other),before);assert.deepEqual(assets(h,holder),actorBefore);assert.equal(count(h,'insei_tax_requests'),0);
  const allowed=await invoke(h,holder,await body(h,holder,{resource:'rice'}));assert.equal(allowed.data.receipt.totals.gold,0);assert.equal(assets(h,holder).gold,CAP-1);
 });
 await scope('unlimited same-day operations and stable quote refresh do not impose a daily or per-minute quota',async h=>{
  const {holder,other}=await setup(h);setAssets(h,other,{gold:10000000});const first=await read(h,holder,1,'gold');assert.equal(first.quoteToken,(await read(h,holder,1,'gold')).quoteToken);
  for(let i=0;i<95;i++)await invoke(h,holder,await body(h,holder,{ratePercent:1,resource:'gold'}));assert.equal(count(h,'insei_tax_requests'),95);assert.equal((await read(h,holder,1,'gold')).history.length,30);assert(assets(h,other).gold>0);
 });
 await scope('confirmed percentage uses current target assets and population while permitting normal autosaves',async h=>{
  const {holder,other}=await setup(h),b=await body(h,holder);updateSave(h,holder,state=>{state.resources.gold-=100;});updateSave(h,other,state=>{state.morale=75;});await invoke(h,holder,{...b,expectedRevision:row(h,holder).revision});
  const next=await body(h,holder);setAssets(h,other,{gold:9000});const latest=await invoke(h,holder,next);assert.equal(latest.data.receipt.totals.gold,900);
  const added=await body(h,holder);addRawTarget(h,other,'late-account',{gold:0});const joined=await invoke(h,holder,added);assert.equal(joined.data.receipt.targetCount,2);
  const tampered=await body(h,holder);assert.equal((await invoke(h,holder,{...tampered,ratePercent:20},409)).data.error.code,'INSEI_TAX_QUOTE_CHANGED');assert.equal((await invoke(h,holder,{...tampered,resource:'gold'},409)).data.error.code,'INSEI_TAX_QUOTE_CHANGED');
 });
 await scope('receipt retries survive changed writer, authority loss and response loss without another transfer',async h=>{
  const {holder,other}=await setup(h),b=await body(h,holder);h.afterBatch=statements=>{if(!actionBatch(statements))return;h.afterBatch=null;throw Error('fixture lost response');};await invoke(h,holder,b,500);const before=assets(h,other),actorBefore=assets(h,holder),receipt=JSON.parse(records(h)[0].result_json);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);const retry=await invoke(h,holder,{...b,deviceId:'another-reader',expectedRevision:0});assert(retry.data.idempotent);assert.deepEqual(retry.data.receipt,receipt);assert(!retry.data.tax.available);assert.deepEqual(assets(h,other),before);assert.deepEqual(assets(h,holder),actorBefore);assert.equal(count(h,'insei_tax_requests'),1);
  for(const patch of [{ratePercent:20},{resource:'gold'},{successionId:'changed'},{quoteToken:'0'.repeat(64)}])assert.equal((await invoke(h,holder,{...b,...patch},409)).data.error.code,'REQUEST_ID_REUSED');
 });
 await scope('concurrent duplicate requests commit once and distinct requests at one actor revision cannot both collect',async h=>{
  const {holder,other}=await setup(h),b=await body(h,holder),before=assets(h,other),responses=await Promise.all([invoke(h,holder,b,null),invoke(h,holder,b,null)]);assert(responses.some(r=>r.response.status===200));assert(responses.every(r=>[200,409].includes(r.response.status)));assert.equal(count(h,'insei_tax_requests'),1);assert.equal(assets(h,other).gold,before.gold-Math.floor(before.gold/10));
  const next=await body(h,holder),race=await Promise.all([invoke(h,holder,next,null),invoke(h,holder,{...next,requestId:crypto.randomUUID()},null)]);assert.equal(race.filter(r=>r.response.status===200).length,1);assert.equal(count(h,'insei_tax_requests'),2);
 });
 for(const conflict of ['target-revision','target-new','target-ban','target-expulsion','actor-title','actor-term','actor-ban','world-clock'])await scope('atomic commit rejects concurrent '+conflict+' before any transfer',async h=>{
  const {holder,other}=await setup(h),b=await body(h,holder),actorBefore=assets(h,holder),before=assets(h,other);
  h.beforeBatch=statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;
   if(conflict==='target-revision')h.sql.prepare('UPDATE player_saves SET revision=revision+1 WHERE user_id=?').run(other.user.id);
   if(conflict==='target-new')addRawTarget(h,other,'concurrent-account');
   if(conflict==='target-ban'||conflict==='actor-ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(conflict==='actor-ban'?holder.user.id:other.user.id,'fixture',holder.user.id,h.now,h.now);
   if(conflict==='target-expulsion')h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(other.user.id,row(h,other).save_json,holder.user.id,h.now);
   if(conflict==='actor-title')h.sql.prepare('DELETE FROM court_cloistered_emperors WHERE user_id=?').run(holder.user.id);
   if(conflict==='actor-term'){const term=crypto.randomUUID();h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'changed-tax-term',term,crypto.randomUUID(),'{}',h.now);h.sql.prepare('UPDATE court_retired_emperors SET succession_id=? WHERE user_id=?').run(term,holder.user.id);h.sql.prepare('UPDATE court_cloistered_emperors SET succession_id=? WHERE user_id=?').run(term,holder.user.id);}
   if(conflict==='world-clock')h.sql.prepare('UPDATE world_clock SET revision=revision+1').run();
  };
  const response=await invoke(h,holder,b,null);assert([403,409].includes(response.response.status),JSON.stringify(response.data));assert.equal(count(h,'insei_tax_requests'),0);assert.deepEqual(assets(h,holder),actorBefore);assert.deepEqual(assets(h,other),before);
 });
 await scope('failed batches roll back receipt and all accounts together',async h=>{
  const {holder,other}=await setup(h),b=await body(h,holder),actorBefore=row(h,holder),before=row(h,other);h.beforeBatch=statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_tax_test SET n=1'));};await invoke(h,holder,b,500);assert.equal(count(h,'insei_tax_requests'),0);assert.deepEqual(row(h,holder),actorBefore);assert.deepEqual(row(h,other),before);
 });
 await scope('a taxed active writer cannot restore old assets with a stale upload',async h=>{
  const {holder,other}=await setup(h),snapshot=(await h.api('/sync?deviceId='+other.deviceId,{token:other.token})).data;await invoke(h,holder,await body(h,holder));const after=assets(h,other),r=await h.api('/sync',{method:'PUT',token:other.token,body:{deviceId:other.deviceId,revision:snapshot.revision,save:snapshot.save,worldRulesVersion:1},expected:409});assert.equal(r.data.error.code,'REVISION_CONFLICT');assert.deepEqual(assets(h,other),after);const current=(await h.api('/sync?deviceId='+other.deviceId,{token:other.token})).data;assert.equal(current.save.state.resources.gold,after.gold);
 });
 await scope('more than one hundred offline accounts fit a constant four-statement batch and preserve integer totals',async h=>{
  const {holder,other}=await setup(h);setAssets(h,other,Object.fromEntries(KEYS.map(key=>[key,100])));for(let i=0;i<150;i++)addRawTarget(h,other,'many-'+String(i).padStart(3,'0'));
  const b=await body(h,holder),tax=await read(h,holder),before=assets(h,holder);assert.equal(tax.targetCount,151);assert.equal(tax.chargedCount,151);let statements=0;h.beforeBatch=items=>{if(actionBatch(items))statements=items.length;};const r=await invoke(h,holder,b);assert.equal(statements,4);for(const key of KEYS){assert.equal(r.data.receipt.totals[key],1510);assert.equal(assets(h,holder)[key],before[key]+1510);}assert.equal(count(h,'insei_tax_requests'),1);
 });
 await scope('invalid or incomplete account saves cannot poison or enter a whole-world levy',async h=>{
  const {holder,other}=await setup(h),bad=addRawTarget(h,other,'invalid-json'),partial=addRawTarget(h,other,'partial-save'),fractional=addRawTarget(h,other,'fractional-assets'),negative=addRawTarget(h,other,'negative-assets');
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run('{bad json',bad.user.id);h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(JSON.stringify({state:{resources:{gold:500,rice:500,wood:500,stone:500},magatama:500}}),partial.user.id);
  setAssets(h,fractional,{gold:10.5});setAssets(h,negative,{rice:-1});const before=[bad,partial,fractional,negative].map(p=>row(h,p));const preview=await read(h,holder);assert.equal(preview.targetCount,1);const r=await invoke(h,holder,await body(h,holder));assert.equal(r.data.receipt.targetCount,1);assert.deepEqual([bad,partial,fractional,negative].map(p=>row(h,p)),before);
 });
 assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,networkCalls}));
}finally{globalThis.fetch=originalFetch;}
