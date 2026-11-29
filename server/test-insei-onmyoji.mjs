import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,updateSave} from './test-court-support.mjs';

const ROOT='/insei/onmyoji',KEYS=['gold','rice','wood','stone'],CAP=100000000;
const transferBatch=statements=>statements.some(s=>s.sql.includes('INSERT INTO insei_onmyoji_requests'));
const assets=(h,p)=>({...save(h,p).state.resources});
const setAssets=(h,p,values)=>updateSave(h,p,s=>Object.assign(s.resources,values));
let checks=0,calls=0,maxBindings=0;
async function scope(name,fn){const h=harness();h.now=Date.UTC(2026,10,29,1);const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h,{cloistered=false}={}){
 const holder=await fixture(h,'陰陽師を率いる院',{startCastle:'kawagoe'}),other=await fixture(h,'資源を守る領主',{startCastle:'kiyosu'}),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'onmyoji-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));h.sql.prepare('UPDATE world_clock SET running=0').run();
 if(cloistered){const retirement=(await h.api('/court/retirement',{token:holder.token})).data.retirement;await h.api('/court/retirement/ordain',post(holder,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));}
 setAssets(h,holder,{gold:1000,rice:1000,wood:1000,stone:1000});setAssets(h,other,{gold:12000,rice:23000,wood:34000,stone:45000});
 return{holder,other,term};
}
async function read(h,p,query=''){return(await h.api(ROOT+query,{token:p.token})).data.onmyoji;}
async function body(h,p,target,extra={}){const status=await read(h,p);return{contractVersion:1,targetPlayerId:target.user.id,targetCastleId:save(h,target).state.home,amounts:{gold:100,rice:200,wood:300,stone:400},successionId:status.holder?.successionId||'none',requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,confirmed:true,...extra};}
const invoke=(h,p,b,expected=200)=>h.api(ROOT,post(p,b,expected));

await scope('schema health exposes capability only with its immutable receipt ledger',async h=>{
 assert.equal((await h.api('/health')).data.features.inseiOnmyoji,true);h.sql.exec('DROP TABLE insei_onmyoji_requests');await h.api('/health',{expected:503});
});
for(const cloistered of [false,true])await scope((cloistered?'法皇':'上皇')+' can seize exact quantities from an offline owner',async h=>{
 const {holder,other}=await setup(h,{cloistered}),status=await read(h,holder);assert(status.available);assert.equal(status.holder.title,cloistered?'法皇':'上皇');assert(status.targets.some(t=>t.playerId===other.user.id&&t.castleId==='kiyosu'));
 h.sql.prepare('UPDATE player_saves SET lease_expires_at=0 WHERE user_id=?').run(other.user.id);
 const request=await body(h,holder,other,{amounts:{gold:12000,rice:0,wood:17,stone:29}}),beforeA=save(h,holder),beforeD=save(h,other),oldRevision=row(h,other).revision,mails=count(h,'mail_campaigns');
 const result=(await invoke(h,holder,request)).data;
 assert.equal(result.receipt.kind,'onmyoji');assert.deepEqual(result.receipt.amounts,request.amounts);assert.equal(result.receipt.target.playerId,other.user.id);assert.equal(result.receipt.target.castleId,'kiyosu');
 for(const key of KEYS){assert.equal(assets(h,holder)[key],beforeA.state.resources[key]+request.amounts[key]);assert.equal(assets(h,other)[key],beforeD.state.resources[key]-request.amounts[key]);}
 const afterD=save(h,other);assert.deepEqual(afterD.state.worldClock,beforeD.state.worldClock);assert.deepEqual(afterD.state.castles,beforeD.state.castles);assert.equal(afterD.state.magatama,beforeD.state.magatama);assert.equal(save(h,holder).state.magatama,beforeA.state.magatama);assert.equal(row(h,other).revision,oldRevision+1);assert.equal(count(h,'insei_onmyoji_requests'),1);assert.equal(count(h,'mail_campaigns'),mails+1);assert(afterD.state.log[0].text.includes('陰陽師'));assert.equal(result.onmyoji.history[0].id,request.requestId);
});
await scope('ordinary players cannot use commands or view target directory/history',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other);await h.api(ROOT,{expected:401});
 const status=await read(h,other);assert(!status.available);assert.deepEqual(status.targets,[]);assert.deepEqual(status.history,[]);assert.deepEqual(status.resources,{gold:0,rice:0,wood:0,stone:0});
 await invoke(h,other,{...b,deviceId:other.deviceId,expectedRevision:row(h,other).revision},403);assert.equal(count(h,'insei_onmyoji_requests'),0);
});
await scope('strict quantities reject malformed requests, self-targets and false castle ownership',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other),actorBefore=row(h,holder).save_json,targetBefore=row(h,other).save_json;
 const invalid=[{...b,confirmed:false},{...b,contractVersion:2},{...b,expectedRevision:-1},{...b,targetPlayerId:holder.user.id},{...b,amounts:{gold:1,rice:2,wood:3,stone:4,magatama:1}},...[-1,1.5,'1',null,CAP+1].map(gold=>({...b,amounts:{...b.amounts,gold}})),{...b,amounts:{gold:0,rice:0,wood:0,stone:0}},{...b,amounts:{gold:1}}];
 for(const request of invalid)await invoke(h,holder,request,400);
 for(const targetCastleId of ['missing','edo','nijo','sento_gosho'])await invoke(h,holder,{...b,targetCastleId},409);
 assert.equal(row(h,holder).save_json,actorBefore);assert.equal(row(h,other).save_json,targetBefore);assert.equal(count(h,'insei_onmyoji_requests'),0);
});
await scope('shortage and recipient capacity reject all resources together',async h=>{
 const {holder,other}=await setup(h);let b=await body(h,holder,other,{amounts:{gold:100,rice:23001,wood:30,stone:40}});const beforeA=assets(h,holder),beforeD=assets(h,other);
 assert.equal((await invoke(h,holder,b,409)).data.error.code,'INSEI_ONMYOJI_SHORTAGE');assert.deepEqual(assets(h,holder),beforeA);assert.deepEqual(assets(h,other),beforeD);
 setAssets(h,holder,{gold:CAP-99});b=await body(h,holder,other);assert.equal((await invoke(h,holder,b,409)).data.error.code,'INSEI_ONMYOJI_CAP');assert.equal(assets(h,holder).gold,CAP-99);assert.deepEqual(assets(h,other),beforeD);assert.equal(count(h,'insei_onmyoji_requests'),0);
});
await scope('retries credit once, semantic changes reject, separate commands have no daily quota',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other),first=(await invoke(h,holder,b)).data,before=assets(h,other),mails=count(h,'mail_campaigns');
 const replay=(await invoke(h,holder,{...b,amounts:{stone:400,wood:300,rice:200,gold:100}})).data;assert(replay.idempotent);assert.deepEqual(replay.receipt,first.receipt);assert.deepEqual(assets(h,other),before);assert.equal(count(h,'mail_campaigns'),mails);
 assert.equal((await invoke(h,holder,{...b,amounts:{...b.amounts,gold:101}},409)).data.error.code,'REQUEST_ID_REUSED');
 for(let n=0;n<3;n++)await invoke(h,holder,await body(h,holder,other));assert.equal(count(h,'insei_onmyoji_requests'),4);
 h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);const ended=(await invoke(h,holder,b)).data;assert(ended.idempotent);assert(!ended.onmyoji.available);assert.equal(count(h,'insei_onmyoji_requests'),4);
});
await scope('commit-time target revision, household lordship, sovereign, clock and writer races cannot transfer',async h=>{
 const {holder,other}=await setup(h);const originalSeat=h.sql.prepare('SELECT * FROM castle_seats WHERE castle_id=?').get('kiyosu');
 for(const change of ['target','lord','holder','clock','writer']){
  const b=await body(h,holder,other),beforeA=assets(h,holder),beforeD=assets(h,other),holderRow=h.sql.prepare('SELECT * FROM court_retired_emperors WHERE user_id=?').get(holder.user.id);
  h.beforeBatch=statements=>{if(!transferBatch(statements))return;h.beforeBatch=null;
   if(change==='target')h.sql.prepare('UPDATE player_saves SET revision=revision+1 WHERE user_id=?').run(other.user.id);
   if(change==='lord')h.sql.prepare('UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=lord_epoch+1 WHERE castle_id=?').run('kiyosu');
   if(change==='holder')h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
   if(change==='clock')h.sql.exec('UPDATE world_clock SET revision=revision+1');
   if(change==='writer')h.sql.prepare('UPDATE player_saves SET writer_device_id=? WHERE user_id=?').run('other-device',holder.user.id);
  };
  await invoke(h,holder,b,409);assert.deepEqual(assets(h,holder),beforeA);assert.deepEqual(assets(h,other),beforeD);assert.equal(count(h,'insei_onmyoji_requests'),0);
  if(change==='lord')h.sql.prepare('UPDATE castle_seats SET lord_user_id=?,lord_epoch=? WHERE castle_id=?').run(originalSeat.lord_user_id,originalSeat.lord_epoch,'kiyosu');
  if(change==='holder')h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holderRow.user_id,holderRow.succession_id,holderRow.successor_id,holderRow.retired_at);
  if(change==='writer')h.sql.prepare('UPDATE player_saves SET writer_device_id=? WHERE user_id=?').run(holder.deviceId,holder.user.id);
 }
});
await scope('transaction failure rolls back receipt, both balances, target mail and public achievement',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other),beforeA=row(h,holder).save_json,beforeD=row(h,other).save_json,mails=count(h,'mail_campaigns');
 h.beforeBatch=statements=>{if(!transferBatch(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE nonexistent_onmyoji_table SET value=1'));};
 await invoke(h,holder,b,500);assert.equal(row(h,holder).save_json,beforeA);assert.equal(row(h,other).save_json,beforeD);assert.equal(count(h,'insei_onmyoji_requests'),0);assert.equal(count(h,'mail_campaigns'),mails);
 await invoke(h,holder,b);assert.equal(count(h,'insei_onmyoji_requests'),1);
});
await scope('concurrent distinct and identical requests preserve conservation and idempotency',async h=>{
 const {holder,other}=await setup(h);let b=await body(h,holder,other),entered=0,release;let barrier=new Promise(r=>release=r);
 h.beforeBatch=async statements=>{if(!transferBatch(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
 const pair=await Promise.all([invoke(h,holder,b,null),invoke(h,holder,{...b,requestId:crypto.randomUUID()},null)]);assert.deepEqual(pair.map(r=>r.response.status).sort(),[200,409]);assert.equal(count(h,'insei_onmyoji_requests'),1);
 b=await body(h,holder,other);entered=0;barrier=new Promise(r=>release=r);h.beforeBatch=async statements=>{if(!transferBatch(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
 const identical=await Promise.all([invoke(h,holder,b),invoke(h,holder,b)]);assert.deepEqual(identical.map(r=>r.data.idempotent).sort(),[false,true]);assert.equal(count(h,'insei_onmyoji_requests'),2);assert.equal(assets(h,other).gold,11800);
});
await scope('target stale autosave cannot restore transferred resources',async h=>{
 const {holder,other}=await setup(h),stale=save(h,other),revision=row(h,other).revision;await invoke(h,holder,await body(h,holder,other));
 const changed=assets(h,other);await h.api('/sync',{method:'PUT',token:other.token,body:{deviceId:other.deviceId,revision,save:stale},expected:409});assert.deepEqual(assets(h,other),changed);
});
await scope('directory includes occupied territory and protected Edo, searches owner/base without private balances',async h=>{
 const {holder,other}=await setup(h),admin=await fixture(h,'江戸の領主',{admin:true});updateSave(h,other,s=>s.castles.uchijo.owner=s.clan);
 const status=await read(h,holder);assert(status.targets.some(t=>t.playerId===other.user.id&&t.castleId==='uchijo'));assert(status.targets.some(t=>t.playerId===admin.user.id&&t.castleId==='edo'));
 const byOwner=await read(h,holder,'?q='+encodeURIComponent('資源を守る'));assert(byOwner.targets.length>=2);assert(byOwner.targets.every(t=>t.playerId===other.user.id));
 const byCastle=await read(h,holder,'?q='+encodeURIComponent('江戸'));assert(byCastle.targets.some(t=>t.playerId===admin.user.id&&t.castleId==='edo'));assert(byCastle.targets.every(t=>t.castleName.includes('江戸')));
 const variants=await fixture(h,'ＡＢＣｶｻｲ',{startCastle:'uchijo'}),byNormalizedName=await read(h,holder,'?q='+encodeURIComponent('abcカサイ'));assert(byNormalizedName.targets.some(t=>t.playerId===variants.user.id));
 for(const key of ['token_hash','is_admin','isAdmin','isStaff','writerDeviceId','deviceId','resources','capacity','save_revision'])assert(!JSON.stringify(status.targets).includes('\"'+key+'\"'),key);
 const b=await body(h,holder,admin);await invoke(h,holder,b);assert.equal(count(h,'insei_onmyoji_requests'),1);
});
await scope('base pages keep player/castle pairs unique and provide all owned territories',async h=>{
 const {holder,other}=await setup(h),second=await fixture(h,'別領主の領地',{startCastle:'uchijo'});
 for(const p of [other,second])updateSave(h,p,s=>{for(const id of Object.keys(s.castles))if(!['edo','kyoto_gosho','kagoshima','sento_gosho'].includes(id))s.castles[id].owner=s.clan;});
 const targets=[];let cursor='',pages=0;do{const status=await read(h,holder,cursor?'?cursor='+encodeURIComponent(cursor):'');assert(status.targets.length<=100);targets.push(...status.targets);cursor=status.nextCursor||'';assert(++pages<10);}while(cursor);
 assert(targets.length>200);assert.equal(new Set(targets.map(t=>t.playerId+':'+t.castleId)).size,targets.length);assert(targets.some(t=>t.playerId===other.user.id&&t.castleId==='uchijo'));assert(targets.some(t=>t.playerId===second.user.id&&t.castleId==='uchijo'));
});
await scope('role change after commit still returns receipt and cannot masquerade as rejected command',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other);h.afterBatch=statements=>{if(!transferBatch(statements))return;h.afterBatch=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);};
 const result=(await invoke(h,holder,b)).data;assert.equal(result.receipt.id,b.requestId);assert(!result.onmyoji.available);assert.equal(assets(h,other).gold,11900);assert((await invoke(h,holder,b)).data.idempotent);
});
await scope('invalid and incomplete target saves cannot poison the directory or participate in transfers',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other),original=save(h,other),badResource=structuredClone(original);badResource.state.resources.rice=-1;
 for(const invalid of ['{',JSON.stringify({}),JSON.stringify(badResource)]){
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(invalid,other.user.id);
  assert(!(await read(h,holder)).targets.some(t=>t.playerId===other.user.id));await invoke(h,holder,b,409);
 }
 assert.equal(count(h,'insei_onmyoji_requests'),0);
});
for(const timing of ['snapshot','final-response'])await scope('postcommit '+timing+' access changes return retryable pending and preserve original receipt',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder,other);let ready=timing==='snapshot';
 h.afterBatch=statements=>{if(!transferBatch(statements))return;h.afterBatch=null;h.beforeStatement=query=>{
  if(query.includes('SELECT result_json FROM insei_onmyoji_requests'))ready=true;
  if(ready&&query.startsWith('SELECT 1 AS allowed WHERE ')){h.beforeStatement=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);}
 };};
 const pending=await invoke(h,holder,b,503);assert.equal(pending.data.error.code,'INSEI_ONMYOJI_RESULT_PENDING');assert.equal(count(h,'insei_onmyoji_requests'),1);assert.equal(assets(h,other).gold,11900);
 const replay=(await invoke(h,holder,b)).data;assert(replay.idempotent);assert.equal(replay.receipt.id,b.requestId);assert.equal(assets(h,other).gold,11900);
});
console.log(checks+' onmyoji transaction scenarios passed ('+calls+' local API requests; max '+maxBindings+' SQL bindings).');
