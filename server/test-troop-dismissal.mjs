import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const clone=value=>structuredClone(value),route='/branches/dismiss-troops';
const status=async(h,p)=>(await h.api('/branches?deviceId='+p.deviceId,{token:p.token})).data;
const engine=s=>GameEngine.fromSave(s.save,GAME_OFFICERS,{isAdmin:s.user.isAdmin,isStaff:s.user.isStaff,isDeputy:s.user.isDeputy,isSecondaryOperator:s.user.isSecondaryOperator,isSento:s.user.isSento,staffBase:s.staffBase,maintenanceAuthority:s.maintenanceAuthority,courtEstateProjection:s.courtEstateProjection});
const receipts=(h,p)=>h.sql.prepare('SELECT * FROM branch_deployment_requests WHERE actor_id=? ORDER BY request_id').all(p.user.id);
const movement=(h,p)=>h.sql.prepare('SELECT * FROM troop_transfer_states WHERE actor_id=? AND campaign_id=?').get(p.user.id,save(h,p).state.walking.campaignId);
const stable=(h,p)=>clone({save:row(h,p),movement:movement(h,p),receipts:receipts(h,p)});
const write=async(h,p,value,expected=200)=>(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:value},expected})).data;
async function body(h,p,troops=1250){
 const s=await status(h,p),quote=engine(s).troopDismissalQuote(troops);
 return{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:s.revision,campaignId:s.campaignId,sequence:s.sequence,troops,confirmationKey:quote.confirmationKey};
}
const dismiss=async(h,p,request,expected=200)=>(await h.api(route,post(p,request||await body(h,p),expected))).data;
async function formedPlayer(h,name){
 const p=await fixture(h,name,{startCastle:'kiyosu'}),s=await status(h,p),g=engine(s);
 assert(g.createHero({name:'兵を残す分身'}).ok);await write(h,p,g.exportSnapshot());
 const current=await status(h,p);
 await h.api('/branches/transfer-troops',post(p,{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:current.revision,campaignId:current.campaignId,sequence:current.sequence,from:'army',to:'hero',troops:800,expectedHeroTroops:0}));
 return p;
}
let scenarios=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Troop dismissal checks must stay local');};
try{
 await scope('dismissal refunds the reviewed current rate and only removes main-reserve troops',async h=>{
  const p=await formedPlayer(h,'兵を解雇する領主'),request=await body(h,p),before=save(h,p),beforeReceipts=receipts(h,p).length;
  const accepted=await dismiss(h,p,request),state=accepted.save.state;
  assert.equal(state.troops,before.state.troops-1250);
  assert.deepEqual(accepted.result.refund,{gold:400,rice:562,wood:0,stone:0});
  assert.equal(state.resources.gold,before.state.resources.gold+400);assert.equal(state.resources.rice,before.state.resources.rice+562);
  assert.equal(state.resources.wood,before.state.resources.wood);assert.equal(state.resources.stone,before.state.resources.stone);
  assert.equal(state.command,before.state.command-1);
  for(const key of ['hero','castles','branches','march','marchQueue'])assert.deepEqual(state[key],before.state[key],key);
  assert.equal(state.troopTransferSequence,before.state.troopTransferSequence+1);
  assert.equal(movement(h,p).sequence,state.troopTransferSequence);assert.equal(receipts(h,p).length,beforeReceipts+1);
  const receipt=receipts(h,p).find(item=>item.request_id===request.requestId);
  assert.equal(receipt.action,'transfer-troops');assert.deepEqual(JSON.parse(receipt.result_json).refund,accepted.result.refund);
  const loaded=await status(h,p);assert.equal(loaded.save.state.troops,state.troops);assert.deepEqual(loaded.save.state.resources,state.resources);
 });

 await scope('lost-response replay returns one refund and rejects changed intent or a stale review',async h=>{
  const p=await fixture(h,'解雇の再送確認'),request=await body(h,p),first=await dismiss(h,p,request),committed=stable(h,p);
  const retry=await dismiss(h,p,{...request,deviceId:'old-device',expectedRevision:0});
  assert.equal(retry.idempotent,true);assert.deepEqual(stable(h,p),committed);
  assert.deepEqual(retry.result.refund,first.result.refund);
  assert.equal((await dismiss(h,p,{...request,troops:1000},409)).error.code,'REQUEST_ID_REUSED');assert.deepEqual(stable(h,p),committed);
  const fresh=await body(h,p);
  assert.equal((await dismiss(h,p,{...fresh,confirmationKey:request.confirmationKey},409)).error.code,'TROOP_DISMISSAL_CHANGED');assert.deepEqual(stable(h,p),committed);
  await dismiss(h,p,await body(h,p,500));const afterSecond=stable(h,p);
  const late=await dismiss(h,p,request);assert(late.idempotent);assert.equal(late.save.state.troops,8250);assert.equal(late.result.troops,1250);assert.deepEqual(stable(h,p),afterSecond);
 });

 await scope('invalid input, forged refunds and stale writers never change troop or resource stocks',async h=>{
  const p=await fixture(h,'解雇入力の検証'),request=await body(h,p),before=stable(h,p);
  for(const extra of [{troops:0},{troops:-1},{troops:1.5},{troops:100000001},{troops:Number.MAX_SAFE_INTEGER+1},{troops:'1250'},{troops:null},{confirmationKey:''},{confirmationKey:null},{confirmationKey:'x'.repeat(2001)},{refund:{gold:99999999,rice:99999999}},{expectedRevision:1.5}])await dismiss(h,p,{...request,...extra},400);
  for(const extra of [{deviceId:'unowned-device'},{expectedRevision:request.expectedRevision-1},{campaignId:'another-campaign'},{sequence:request.sequence+1}])await dismiss(h,p,{...request,...extra},409);
  assert.equal((await dismiss(h,p,await body(h,p,10001),409)).error.code,'INSUFFICIENT_TROOPS');assert.deepEqual(stable(h,p),before);
 });

 await scope('full and near-full resource reserves reject loss but accept an exact-fitting refund',async h=>{
  const p=await fixture(h,'返還資源の上限');
  updateSave(h,p,s=>{s.resources.gold=GameEngine.ASSET_CAP;s.resources.rice=GameEngine.ASSET_CAP;});
  let request=await body(h,p,100),before=stable(h,p);
  assert.equal((await dismiss(h,p,request,409)).error.code,'TROOP_REFUND_CAPACITY');assert.deepEqual(stable(h,p),before);
  updateSave(h,p,s=>{s.resources.gold=GameEngine.ASSET_CAP-32;s.resources.rice=GameEngine.ASSET_CAP-44;});
  request=await body(h,p,100);before=stable(h,p);
  assert.equal((await dismiss(h,p,request,409)).error.code,'TROOP_REFUND_CAPACITY');assert.deepEqual(stable(h,p),before);
  updateSave(h,p,s=>{s.resources.rice=GameEngine.ASSET_CAP-45;});
  const exact=await dismiss(h,p,await body(h,p,100));assert.equal(exact.save.state.troops,9900);
  assert.equal(exact.save.state.resources.gold,GameEngine.ASSET_CAP);assert.equal(exact.save.state.resources.rice,GameEngine.ASSET_CAP);assert.equal(receipts(h,p).length,1);
 });

 await scope('old saves cannot resurrect dismissed soldiers while keeping their returned resources',async h=>{
  const p=await fixture(h,'解雇後の旧保存'),old=save(h,p);await dismiss(h,p,await body(h,p));
  const committed=stable(h,p),error=await write(h,p,old,409);
  assert.equal(error.error.code,'TROOP_STATE_CHANGED');assert.deepEqual(stable(h,p),committed);
  const legacy=clone(old);delete legacy.state.troopTransferSequence;
  assert.equal((await write(h,p,legacy,409)).error.code,'TROOP_STATE_CHANGED');assert.deepEqual(stable(h,p),committed);
  const current=save(h,p),accepted=await write(h,p,current);assert.equal(accepted.save.state.troops,8750);assert.deepEqual(accepted.save.state.resources,current.state.resources);
 });

 await scope('competing dismissals commit once and failed D1 writes roll back refund and receipt together',async h=>{
  const p=await fixture(h,'解雇の競合確認'),first=await body(h,p,1250),other=await body(h,p,2000);
  h.beforeBatch=async statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;await dismiss(h,p,other);};
  await dismiss(h,p,first,409);assert.equal(save(h,p).state.troops,8000);assert.equal(save(h,p).state.resources.gold,900640);assert.equal(save(h,p).state.resources.rice,900900);assert.equal(receipts(h,p).length,1);assert.equal(movement(h,p).sequence,1);
  const next=await body(h,p,1000),before=stable(h,p);
  h.beforeBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_troop_dismissal_fixture SET value=1'));};
  await dismiss(h,p,next,500);assert.deepEqual(stable(h,p),before);
  const accepted=await dismiss(h,p,next);assert.equal(accepted.save.state.troops,7000);assert.equal(accepted.save.state.resources.gold,900960);assert.equal(accepted.save.state.resources.rice,901350);assert.equal(receipts(h,p).length,2);assert.equal(movement(h,p).sequence,2);
 });
}finally{globalThis.fetch=network;}
console.log(JSON.stringify({ok:true,scenarios,calls,externalRequests:0}));
