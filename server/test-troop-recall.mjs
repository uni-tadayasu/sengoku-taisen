// Exercise the actual Worker and atomic SQLite ledger; no production I/O.
import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';

const reports=[],failures=[],clone=value=>structuredClone(value);
const ledger=(h,p)=>h.sql.prepare('SELECT * FROM branch_states WHERE actor_id=? AND campaign_id=?').get(p.user.id,save(h,p).state.walking.campaignId);
const movement=(h,p)=>h.sql.prepare('SELECT * FROM troop_transfer_states WHERE actor_id=? AND campaign_id=?').get(p.user.id,save(h,p).state.walking.campaignId);
const receipts=(h,p)=>h.sql.prepare('SELECT * FROM branch_deployment_requests WHERE actor_id=? ORDER BY request_id').all(p.user.id);
const stable=(h,p)=>clone({save:row(h,p),ledger:ledger(h,p),movement:movement(h,p),receipts:receipts(h,p)});
const body=async(h,p,extra={})=>{const current=await status(h,p);return{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,campaignId:save(h,p).state.walking.campaignId,sequence:ledger(h,p)?.sequence||0,homeCastleId:save(h,p).state.home,confirmationKey:current.troopRecall?.confirmationKey,...extra};};
const recall=async(h,p,request,expected=200)=>h.api('/branches/recall-all-troops',post(p,request||await body(h,p),expected));
const status=async(h,p)=>(await h.api('/branches?deviceId='+p.deviceId,{token:p.token})).data;
const total=value=>value.state.troops+Object.values(value.state.castles).filter(c=>c.owner===value.state.clan).reduce((n,c)=>n+c.troops,0)+value.state.branches.reduce((n,b)=>n+(b.stationedTroops||0),0);
const put=(h,p,value,expected=200)=>h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:value},expected});
function seed(h,p){
 const branches=[
  {id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:300},
  {id:'osaka_north',parentCastleId:'osaka',direction:'north',level:2,fallen:true,stationedTroops:400},
  {id:'nagoya_north',parentCastleId:'nagoya',direction:'north',level:2,fallen:true,retreating:true,stationedTroops:500}
 ];
 updateSave(h,p,s=>{s.castles.nijo.owner=s.castles.osaka.owner=s.clan;s.castles.nagoya.owner='在地衆';s.castles[s.home].troops=1200;s.castles.nijo.troops=2300;s.castles.osaka.troops=3400;s.branches=clone(branches);s.jobs=[];s.troops=4000;s.command=5;});
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,1,?,?,?)').run(p.user.id,save(h,p).state.walking.campaignId,JSON.stringify({branches,jobs:[]}),save(h,p).state.worldClock.elapsedMs,h.now);
}
async function scope(name,run){
 const h=harness(),batch=h.db.batch.bind(h.db);let maxBindings=0;
 h.db.batch=statements=>{for(const statement of statements){maxBindings=Math.max(maxBindings,statement.params.length);assert(statement.params.length<=100,'D1 binding limit exceeded');}return batch(statements);};
 try{await run(h);reports.push({name,calls:h.calls,maxBindings});console.log('PASS '+name);}catch(error){failures.push(name);console.error('FAIL '+name+'\n'+error.stack);}finally{h.close();}
}

const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Troop recall tests must not contact production');};
try{
 await scope('authentication, strict inputs and confirmed home prevent forged recall requests',async h=>{
  await h.api('/branches/recall-all-troops',{method:'POST',body:{},expected:401});
  const p=await fixture(h,'全軍撤収の入力',{holdings:['nijo','osaka']});seed(h,p);const before=stable(h,p);
  for(const extra of [{homeCastleId:undefined},{homeCastleId:5},{homeCastleId:'__proto__'},{homeCastleId:'../kiyosu'},{confirmationKey:undefined},{confirmationKey:''},{confirmationKey:5},{confirmationKey:'x'.repeat(16001)},{troops:1},{sources:[]},{to:'castle:osaka'},{commandCost:0}])await recall(h,p,await body(h,p,extra),400);
  const changed=await recall(h,p,await body(h,p,{homeCastleId:'nijo'}),409);assert.equal(changed.data.error.code,'TROOP_HOME_CHANGED');
  await recall(h,p,await body(h,p,{campaignId:'another-campaign'}),409);await recall(h,p,await body(h,p,{sequence:0}),409);await recall(h,p,await body(h,p,{deviceId:'other-device'}),409);
  assert.deepEqual(stable(h,p),before);const quote=(await status(h,p)).troopRecall;
  assert(quote.ok);assert.equal(quote.homeCastleId,save(h,p).state.home);assert.equal(quote.totalTroops,8100);assert.equal(quote.sourceCount,6);assert(!quote.sources.some(source=>source.id==='castle:nagoya'));
  assert.equal((await h.api('/health')).data.features.bulkTroopRecall,true);
 });

 await scope('all castle and branch stocks move atomically to the main army and remain exact after sync',async h=>{
  const p=await fixture(h,'全領土の撤収',{holdings:['nijo','osaka']});seed(h,p);const before=save(h,p),enemy=clone(before.state.castles.nagoya),result=(await recall(h,p)).data,after=save(h,p);
  assert.equal(result.idempotent,false);assert.equal(result.result.totalTroops,8100);assert.equal(after.state.troops,12100);assert.equal(total(after),total(before));
  assert.equal(after.state.command,before.state.command-1);assert.equal(after.state.troopTransferSequence,1);assert.equal(movement(h,p).sequence,1);assert.equal(receipts(h,p).length,1);assert.equal(receipts(h,p)[0].action,'transfer-troops');
  for(const id of [before.state.home,'nijo','osaka'])assert.equal(after.state.castles[id].troops,0);
  assert.deepEqual(after.state.castles.nagoya,enemy);assert(!after.state.branches.some(branch=>branch.id==='nagoya_north'));assert(after.state.branches.every(branch=>branch.stationedTroops===0));
  assert(JSON.parse(ledger(h,p).state_json).branches.every(branch=>branch.stationedTroops===0));
  for(const field of ['resources','army','governors','buildings','tech','officers'])assert.deepEqual(after.state[field],before.state[field],field);
  const fresh=(await h.api('/sync?deviceId='+p.deviceId,{token:p.token})).data;assert.equal(total(fresh.save),total(before));assert.equal(fresh.save.state.troops,12100);
  const committed=stable(h,p),empty=await recall(h,p,await body(h,p),409);assert.equal(empty.data.error.code,'NO_TROOPS_TO_RECALL');assert.deepEqual(stable(h,p),committed);
  assert.equal((await status(h,p)).troopRecall.totalTroops,0);
 });

 await scope('transport ownership cap and command exhaustion reject the entire recall without any partial debit',async h=>{
  const p=await fixture(h,'全軍撤収の上限',{holdings:['nijo','osaka']});seed(h,p);
  updateSave(h,p,s=>{s.troops=GameEngine.ASSET_CAP-500;});let before=stable(h,p),denied=await recall(h,p,await body(h,p),409);assert.equal(denied.data.error.code,'TROOP_CAPACITY');assert.deepEqual(stable(h,p),before);
  updateSave(h,p,s=>{s.troops=1000000;s.command=0;});before=stable(h,p);denied=await recall(h,p,await body(h,p),409);assert.equal(denied.data.error.code,'TROOP_RECALL_UNAVAILABLE');assert.deepEqual(stable(h,p),before);
  updateSave(h,p,s=>{s.command=5;});const quote=(await status(h,p)).troopRecall;assert(quote.ok);const accepted=(await recall(h,p)).data;assert.equal(accepted.save.state.troops,1008100);assert(accepted.save.state.troops>GameEngine.fromSave(accepted.save,GAME_OFFICERS).troopCapacity(),'recall uses ownership capacity, not the recruitment limit');
 });

 await scope('ordinary castle-only holdings need no branch ledger and still acquire an authoritative troop marker',async h=>{
  const p=await fixture(h,'城だけの全軍撤収',{holdings:['himeji','matsumoto']}),before=save(h,p),quote=(await status(h,p)).troopRecall;
  assert(quote.ok);assert.equal(quote.branchCount,0);assert.equal(quote.castleCount,3);assert.equal(ledger(h,p),undefined);
  const result=(await recall(h,p)).data;assert.equal(result.save.state.troops,before.state.troops+quote.totalTroops);assert.equal(total(result.save),total(before));assert.equal(ledger(h,p),undefined);assert.equal(movement(h,p).sequence,1);
  assert.equal(result.save.state.command,before.state.command-1);assert.equal(receipts(h,p).length,1);assert.equal(result.sequence,0);
 });

 await scope('immutable receipts serialize duplicate calls and recover a lost response without recalling again',async h=>{
  const p=await fixture(h,'全軍撤収の再送',{holdings:['nijo','osaka']});seed(h,p);const request=await body(h,p);let inner;
  h.beforeBatch=async statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;inner=(await recall(h,p,request)).data;};
  const outer=(await recall(h,p,request)).data;assert.equal(inner.idempotent,false);assert.equal(outer.idempotent,true);assert.deepEqual(outer.result,inner.result);assert.equal(save(h,p).state.troops,12100);assert.equal(receipts(h,p).length,1);
  const committed=stable(h,p),retry=(await recall(h,p,{...request,deviceId:'reader-device',expectedRevision:0})).data;assert(retry.idempotent);assert.deepEqual(stable(h,p),committed);
  assert.equal((await recall(h,p,{...request,homeCastleId:'nijo'},409)).data.error.code,'REQUEST_ID_REUSED');
  const{homeCastleId,confirmationKey,...common}=request;assert.equal((await h.api('/branches/transfer-troops',post(p,{...common,from:'army',to:'castle:nijo',troops:1},409))).data.error.code,'REQUEST_ID_REUSED');assert.deepEqual(stable(h,p),committed);
  updateSave(h,p,s=>{s.castles.nijo.troops=100;s.command=5;});const lost=await body(h,p);
  h.afterBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.afterBatch=null;throw Error('Local recall response lost');};
  await recall(h,p,lost,500);const accepted=stable(h,p);assert.equal(save(h,p).state.troops,12200);assert((await recall(h,p,lost)).data.idempotent);assert.deepEqual(stable(h,p),accepted);
  const historic=(await recall(h,p,request)).data;assert(historic.idempotent);assert.deepEqual(historic.result,inner.result);assert.deepEqual(stable(h,p),accepted,'an accepted receipt replays before comparing its old confirmation to newer state');
  assert.equal((await recall(h,p,{...request,confirmationKey:lost.confirmationKey},409)).data.error.code,'REQUEST_ID_REUSED');assert.deepEqual(stable(h,p),accepted);
 });

 await scope('confirmed source, army and movement state must still match when the first request is sent',async h=>{
  for(const kind of ['castle','branch','army','movement']){
   h.resetRates();const p=await fixture(h,'撤収確認後の変更'+kind,{holdings:['nijo','osaka']});seed(h,p);const request=await body(h,p);
   if(kind==='castle')updateSave(h,p,s=>{s.castles.nijo.troops+=100;});
   if(kind==='army')updateSave(h,p,s=>{s.troops+=100;});
   if(kind==='branch'){
    const entry=ledger(h,p),state=JSON.parse(entry.state_json);state.branches[0].stationedTroops+=100;
    h.sql.prepare('UPDATE branch_states SET state_json=?,sequence=sequence+1 WHERE actor_id=? AND campaign_id=?').run(JSON.stringify(state),p.user.id,request.campaignId);
    updateSave(h,p,s=>{s.branches=clone(state.branches);});
   }
   if(kind==='movement'){
    updateSave(h,p,s=>{s.troopTransferSequence=1;});
    h.sql.prepare('INSERT INTO troop_transfer_states(actor_id,campaign_id,sequence,updated_at) VALUES(?,?,1,?)').run(p.user.id,request.campaignId,h.now);
   }
   // A GET, world-clock refresh or flush may advance request revisions, but
   // the user-approved quantity and sources still belong to the earlier plan.
   const refreshed={...request,expectedRevision:row(h,p).revision,sequence:ledger(h,p).sequence},before=stable(h,p),denied=await recall(h,p,refreshed,409);
   assert.equal(denied.data.error.code,'TROOP_RECALL_CHANGED',kind);assert.deepEqual(stable(h,p),before,kind);assert.equal(receipts(h,p).length,0);
   const confirmed=await body(h,p);assert.notEqual(confirmed.confirmationKey,request.confirmationKey);assert.equal((await recall(h,p,confirmed)).data.idempotent,false);
  }
 });

 await scope('competing requests and stale client saves cannot reuse already withdrawn soldiers',async h=>{
  const p=await fixture(h,'全軍撤収の競合',{holdings:['nijo','osaka']});seed(h,p);const old=save(h,p),first=await body(h,p),second={...first,requestId:crypto.randomUUID()};
  h.beforeBatch=async statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;await recall(h,p,second);};
  await recall(h,p,first,409);assert.equal(receipts(h,p).length,1);assert.equal(movement(h,p).sequence,1);assert.equal(save(h,p).state.troops,12100);assert.equal(save(h,p).state.command,old.state.command-1);
  const committed=stable(h,p),rejected=await put(h,p,old,409);assert.equal(rejected.data.error.code,'TROOP_STATE_CHANGED');assert.deepEqual(stable(h,p),committed);
 });

 await scope('commit-time writer, revision, ownership, branch, troop, clock, role and campaign guards protect every source',async h=>{
  for(const kind of ['writer','revision','ownership','branch','troop','clock','operator','campaign']){
   h.resetRates();const p=await fixture(h,'全軍撤収条件'+kind,{admin:kind==='operator',holdings:['nijo','osaka']});seed(h,p);const request=await body(h,p);let expected;
   h.beforeBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;
    if(kind==='writer')h.sql.prepare('UPDATE player_saves SET writer_device_id=? WHERE user_id=?').run('different-device',p.user.id);
    if(kind==='revision')h.sql.prepare('UPDATE player_saves SET revision=revision+1 WHERE user_id=?').run(p.user.id);
    if(kind==='ownership')updateSave(h,p,s=>{s.castles.nijo.owner='在地衆';});
    if(kind==='branch')h.sql.prepare('UPDATE branch_states SET sequence=sequence+1 WHERE actor_id=?').run(p.user.id);
    if(kind==='troop')h.sql.prepare('INSERT INTO troop_transfer_states(actor_id,campaign_id,sequence,updated_at) VALUES(?,?,1,?)').run(p.user.id,request.campaignId,h.now);
    if(kind==='clock')h.sql.exec('UPDATE world_clock SET revision=revision+1');
    if(kind==='operator')h.sql.prepare("UPDATE settings SET value='replacement-operator' WHERE key='adminUserId'").run();
    if(kind==='campaign')updateSave(h,p,s=>{s.walking.campaignId+='-replaced';});
    expected=stable(h,p);
   };
   await recall(h,p,request,409);assert(expected,kind);assert.deepEqual(stable(h,p),expected,kind);assert.equal(receipts(h,p).length,0);
  }
 });

 await scope('database failure rolls back all territorial debits, army credit, command and receipt together',async h=>{
  const p=await fixture(h,'全軍撤収の保存失敗',{holdings:['nijo','osaka']});seed(h,p);const request=await body(h,p),before=stable(h,p);
  h.sql.exec("CREATE TEMP TRIGGER stop_recall_marker BEFORE INSERT ON troop_transfer_states BEGIN SELECT RAISE(ABORT,'local recall rollback'); END");
  await recall(h,p,request,500);h.sql.exec('DROP TRIGGER stop_recall_marker');assert.deepEqual(stable(h,p),before);
  await recall(h,p,request);assert.equal(save(h,p).state.troops,12100);assert.equal(receipts(h,p).length,1);
 });

 await scope('shared Kyoto troops stay separate and personal-home debits survive staff dismissal',async h=>{
  await fixture(h,'全軍撤収の運営',{admin:true});const p=await fixture(h,'全軍撤収の公家',{staff:true,holdings:['nijo'],startCastle:'himeji'});
  const before=save(h,p),quote=(await status(h,p)).troopRecall,personalHome='himeji';assert(quote.ok);assert.equal(quote.homeCastleId,'kyoto_gosho');assert(!quote.sources.some(source=>source.id==='castle:kyoto_gosho'));assert(quote.sources.some(source=>source.id==='castle:'+personalHome));
  const result=(await recall(h,p)).data;assert.equal(result.save.state.troops,before.state.troops+quote.totalTroops);assert.equal(result.save.state.castles.kyoto_gosho.troops,before.state.castles.kyoto_gosho.troops);assert.equal(result.save.state.castles[personalHome].troops,0);assert.equal(result.staffBase.personalHomeCastle.troops,0);
  const backup=()=>JSON.parse(h.sql.prepare('SELECT save_json FROM staff_campaign_backups WHERE user_id=?').get(p.user.id).save_json);assert.equal(backup().state.castles[personalHome].troops,0);
  const refreshed=(await h.api('/sync?deviceId='+p.deviceId,{token:p.token})).data;assert.equal(refreshed.save.state.castles[personalHome].troops,0);
  await h.api('/admin/staff',post(h.operator,{targetPlayerId:p.user.id,action:'dismiss',requestId:crypto.randomUUID()}));
  const dismissed=(await h.api('/sync?deviceId='+p.deviceId,{token:p.token})).data;assert.equal(dismissed.save.state.home,personalHome);assert.equal(dismissed.save.state.castles[personalHome].troops,0);assert.equal(dismissed.save.state.troops,before.state.troops+quote.totalTroops);
 });
}finally{globalThis.fetch=originalFetch;}
console.log(JSON.stringify({ok:failures.length===0,groups:reports.length,failed:failures,calls:reports.reduce((n,r)=>n+r.calls,0),maxBindings:Math.max(0,...reports.map(r=>r.maxBindings)),productionRequests:0},null,2));
if(failures.length)process.exitCode=1;
