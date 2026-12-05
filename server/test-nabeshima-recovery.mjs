import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {post,row,save,fixture} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {NABESHIMA_PLAYER_ID,ensureNabeshimaSagaRecovery} from './nabeshima.js';

const MIGRATION=readFileSync(new URL('./drizzle/0092_nabeshima_saga_recovery.sql',import.meta.url),'utf8');
const ID=NABESHIMA_PLAYER_ID,CAMPAIGN='c1b8051d-b379-4aac-9ccd-23817e6db215';
const EVENT='cpu:cpu-home:'+CAMPAIGN+':28:19332:tachibana:saga';
const REPAIR='nabeshima-saga-cpu-20261204',FALL_AT=1796373633202,FALL_ELAPSED=1160564920;
const RECOVER_ELAPSED=FALL_ELAPSED+30000;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Recovery tests must never contact production');};
let passed=0;
const copy=value=>structuredClone(value);
const seat=h=>h.sql.prepare("SELECT * FROM castle_seats WHERE castle_id='saga'").get();
const member=h=>h.sql.prepare('SELECT * FROM castle_residents WHERE user_id=?').get(ID);
const receipts=h=>h.sql.prepare('SELECT * FROM nabeshima_saga_recovery_receipts').all();
const history=h=>h.sql.prepare("SELECT * FROM castle_successions WHERE castle_id='saga'").all();
const snapshot=h=>JSON.stringify({save:h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(ID),seat:seat(h),member:member(h),history:history(h)});
async function scope(name,run){const h=harness({throughMigration:91});h.sql.exec(MIGRATION);for(const {tag} of JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.filter(entry=>entry.idx>92))h.sql.exec(readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8'));try{await run(h);passed++;console.log('PASS '+name);}finally{h.close();}}

async function fallen(h){
  h.now=FALL_AT+30000;
  const random=crypto.randomUUID;let first=true;
  crypto.randomUUID=()=>first?(first=false,'44b23bb6-2a20-4502-a4cc-5a3e58f37e30'):random.call(crypto);
  let p;try{p=await h.session('鍋島','島津家');}finally{crypto.randomUUID=random;}
  assert.equal(p.user.id,ID);p.deviceId='nabeshima-recovery-device';
  const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
  const game=new GameEngine({officers:GAME_OFFICERS,clan:'島津家',startCastle:'saga',seed:912,isNabeshima:true});
  game.applyWorldClock(lease.clock);game.state.resources.gold=123456;game.state.troops=24680;
  game.state.castles.saga.troops=3210;game.state.castles.saga.level=7;game.state.castles.saga.wall=6;
  game.state.hero.xp=240;game.state.hero.hp=97;game.state.hero.inventory.head_01=2;
  await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:lease.revision,save:game.exportSnapshot()}});
  const stored=save(h,p),source=JSON.parse(JSON.stringify(stored).replaceAll(stored.state.walking.campaignId,CAMPAIGN)),s=source.state;
  s.walking.campaignId=CAMPAIGN;s.cycle.index=28;s.cycle.home='saga';
  s.worldClock={id:'world-v1',elapsedMs:FALL_ELAPSED};s.turn=Math.floor(FALL_ELAPSED/60000);
  s.realtime.elapsed=FALL_ELAPSED%60000/1000;s.upkeep.settledTurn=s.turn;s.repair.settledTurn=s.turn;
  s.castles.saga.owner='島津家';s.castles.saga.troops=98765;s.gameOver=true;s.realtime.running=false;
  GameEngine.fromSave(source,GAME_OFFICERS,{isNabeshima:true});
  assert.equal(s.nabeshimaProfileVersion,1);assert(!Object.values(s.castles).some(c=>c.owner==='鍋島家'));
  h.sql.prepare('UPDATE player_saves SET save_json=?,revision=41,updated_at=?,cycle_index=28,cycle_home=\'saga\' WHERE user_id=?').run(JSON.stringify(source),h.now,ID);
  h.sql.prepare("UPDATE world_clock SET base_elapsed_ms=?,anchor_real_ms=?,running=0,revision=revision+1 WHERE id='world-v1'").run(RECOVER_ELAPSED,h.now);
  h.sql.prepare("UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=2,lord_since_elapsed_ms=?,revision=2 WHERE castle_id='saga'").run(FALL_ELAPSED);
  h.sql.prepare("UPDATE castle_residents SET join_order=36,joined_at=?,revision=2 WHERE user_id=?").run(FALL_AT,ID);
  h.sql.exec('UPDATE castle_residency_meta SET sequence=36 WHERE id=1');
  h.sql.prepare('INSERT INTO castle_successions(event_id,castle_id,previous_lord_id,lord_user_id,lord_epoch,kind,result_json,commit_token,created_at) VALUES(?,\'saga\',?,NULL,2,\'cpu\',?,\'recorded-cpu-loss\',?)')
    .run(EVENT,ID,JSON.stringify({castleId:'saga',castleName:'佐賀城',previousLordPlayerId:ID,previousLordName:'鍋島',lordPlayerId:null,lordName:null,lordEpoch:2,reason:'cpu',vacant:true}),FALL_AT);
  h.sql.prepare('INSERT INTO castle_residency_cpu_cursors(user_id,campaign_id,resolved_elapsed_ms) VALUES(?,?,?) ON CONFLICT(user_id,campaign_id) DO UPDATE SET resolved_elapsed_ms=excluded.resolved_elapsed_ms').run(ID,CAMPAIGN,FALL_ELAPSED);
  return p;
}
function context(h,p){
  const user=h.sql.prepare('SELECT * FROM users WHERE id=?').get(p.user.id),clock=h.sql.prepare("SELECT * FROM world_clock WHERE id='world-v1'").get();
  return {user,row:row(h,p),clock:{id:'world-v1',elapsedMs:clock.base_elapsed_ms,running:!!clock.running,revision:clock.revision},helpers:{
    // Direct helper race tests use the same moderation/account predicates. The
    // end-to-end test below exercises index.js's complete live role guard.
    roleCommitGuard:u=>({sql:'EXISTS(SELECT 1 FROM users WHERE id=?) AND NOT EXISTS(SELECT 1 FROM player_bans WHERE user_id=? AND active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions WHERE user_id=? AND pending=1)',args:[u.id,u.id,u.id]}),
    getSyncRow:async(db,id)=>db.prepare('SELECT * FROM player_saves WHERE user_id=?').bind(id).first()
  }};
}
async function recover(h,p,c=context(h,p)){return ensureNabeshimaSagaRecovery(h.db,c.user,c.row,h.now,c.clock,c.helpers);}

try{
  await scope('schema installation does not backfill and authenticated reload restores only the recorded vacant Saga campaign',async h=>{
    const p=await fallen(h),other=await fixture(h,'別の城の領主',{startCastle:'inuyama'});
    const before=row(h,p),prior=JSON.parse(before.save_json),otherBefore=row(h,other).save_json,oldHistory=JSON.stringify(history(h));
    h.sql.exec(MIGRATION);assert.equal(row(h,p).save_json,before.save_json);assert.equal(receipts(h).length,0);
    const snap=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
    assert.equal(snap.residency.role,'lord');assert.equal(snap.residency.castleId,'saga');
    assert.equal(snap.save.state.home,'saga');assert.equal(snap.save.state.gameOver,false);
    const after=save(h,p),expected=copy(prior.state);
    expected.castles.saga.owner='鍋島家';expected.castles.saga.troops=0;expected.gameOver=false;expected.won=false;expected.realtime.running=false;delete expected.retainerSupport;
    assert.deepEqual(after.state,expected);assert.equal(row(h,p).revision,before.revision+1);
    assert.equal(after.state.hero.xp,240);assert.equal(after.state.hero.hp,97);assert.equal(after.state.troops,24680);
    assert.equal(otherBefore,row(h,other).save_json);assert.equal(JSON.stringify(history(h)),oldHistory);
    const receipt=receipts(h)[0];assert.equal(receipts(h).length,1);assert.equal(receipt.source_save_json,before.save_json);
    assert.equal(receipt.source_save_revision,41);assert.equal(receipt.source_event_id,EVENT);assert.equal(receipt.campaign_id,CAMPAIGN);
    assert.equal(seat(h).lord_user_id,ID);assert.equal(seat(h).lord_epoch,3);assert.equal(seat(h).revision,3);
    assert.equal(seat(h).lord_since_elapsed_ms,RECOVER_ELAPSED);assert.equal(member(h).join_order,36);assert.equal(member(h).revision,3);
    assert.equal(h.sql.prepare('SELECT resolved_elapsed_ms FROM castle_residency_cpu_cursors WHERE user_id=? AND campaign_id=?').get(ID,CAMPAIGN).resolved_elapsed_ms,RECOVER_ELAPSED);
    const stale=(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:before.revision,save:prior},expected:409})).data;
    assert.equal(stale.error.code,'REVISION_CONFLICT');assert.equal(save(h,p).state.gameOver,false);
    const repeated=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
    assert.equal(repeated.revision,snap.revision);assert.equal(receipts(h).length,1);assert.deepEqual(repeated.save,snap.save);
    // The repair preserves its original time anchor. Normal engine progress
    // then accounts for income, repairs and upkeep through the shared clock.
    const game=GameEngine.fromSave(repeated.save,GAME_OFFICERS,{isNabeshima:true,maintenanceAuthority:repeated.maintenanceAuthority,courtEstateProjection:repeated.courtEstateProjection,branchAuthority:{resolvedElapsedMs:repeated.branchResolvedElapsedMs}});
    const advanced=game.applyWorldClock(repeated.clock,{maxSeconds:86400,deferCycleSettlement:true});
    assert(advanced.ok&&!advanced.pending&&!advanced.settlementRequired);assert.equal(game.state.worldClock.elapsedMs,RECOVER_ELAPSED);
    assert.equal(game.state.gameOver,false);assert(!game.takeHomeDefenseLosses().some(event=>event.castleId==='saga'));
    const written=(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:repeated.revision,save:game.exportSnapshot()}})).data;
    assert.equal(written.residency.role,'lord');assert.equal(written.save.state.castles.saga.owner,'鍋島家');
    assert.equal(written.save.state.worldClock.elapsedMs,RECOVER_ELAPSED);assert.equal(written.save.state.hero.xp,240);
    assert.equal(JSON.stringify(history(h)),oldHistory);assert.equal(receipts(h).length,1);
  });

  await scope('one receipt cannot revive a later legitimate defeat or repeat the repair',async h=>{
    const p=await fallen(h);await recover(h,p);const recovered=snapshot(h);
    await recover(h,p);h.sql.exec(MIGRATION);assert.equal(snapshot(h),recovered);assert.equal(receipts(h).length,1);
    const later=save(h,p);later.state.castles.saga.owner='龍造寺家';later.state.castles.saga.troops=333;later.state.gameOver=true;later.state.realtime.running=false;
    h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(later),ID);
    h.sql.exec("UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=4,revision=4 WHERE castle_id='saga'");
    const before=snapshot(h);await recover(h,p);assert.equal(snapshot(h),before);assert.equal(receipts(h).length,1);
  });

  await scope('a newer lord, residence, campaign or battle record is never overwritten',async h=>{
    const p=await fallen(h),other=await fixture(h,'継承を守る領主',{startCastle:'inuyama'}),base=context(h,p);
    h.sql.prepare('UPDATE castle_seats SET lord_user_id=NULL WHERE lord_user_id=?').run(other.user.id);
    const originalSave=row(h,p),originalSeat=copy(seat(h)),originalMember=copy(member(h)),originalHistory=copy(history(h)[0]);
    const cases=[
      ['another lord',()=>h.sql.prepare("UPDATE castle_seats SET lord_user_id=?,lord_epoch=3,revision=3 WHERE castle_id='saga'").run(other.user.id)],
      ['new vacant term',()=>h.sql.exec("UPDATE castle_seats SET lord_epoch=3,revision=3 WHERE castle_id='saga'")],
      ['moved residence',()=>h.sql.prepare("UPDATE castle_residents SET castle_id='hirado',revision=3 WHERE user_id=?").run(ID)],
      ['new campaign',()=>h.sql.prepare("UPDATE player_saves SET save_json=json_set(save_json,'$.state.walking.campaignId','a-new-campaign'),revision=revision+1 WHERE user_id=?").run(ID)],
      ['different source kind',()=>h.sql.prepare("UPDATE castle_successions SET kind='field' WHERE event_id=?").run(EVENT)],
      ['later succession',()=>h.sql.prepare("UPDATE castle_successions SET created_at=created_at+1 WHERE event_id=?").run(EVENT)],
      ['another retainer',()=>h.sql.prepare("UPDATE castle_residents SET castle_id='saga',revision=revision+1 WHERE user_id=?").run(other.user.id)],
      ['healthy private save',()=>h.sql.prepare("UPDATE player_saves SET save_json=json_set(save_json,'$.state.gameOver',json('false')),revision=revision+1 WHERE user_id=?").run(ID)]
    ];
    for(const [name,mutate] of cases){
      h.sql.prepare('UPDATE player_saves SET save_json=?,revision=? WHERE user_id=?').run(originalSave.save_json,originalSave.revision,ID);
      h.sql.prepare("UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=?,revision=?,lord_since_elapsed_ms=? WHERE castle_id='saga'").run(originalSeat.lord_epoch,originalSeat.revision,originalSeat.lord_since_elapsed_ms);
      h.sql.prepare('UPDATE castle_residents SET castle_id=?,revision=? WHERE user_id=?').run(originalMember.castle_id,originalMember.revision,ID);
      h.sql.prepare("UPDATE castle_successions SET kind='cpu',created_at=? WHERE event_id=?").run(originalHistory.created_at,EVENT);
      h.sql.prepare("UPDATE castle_residents SET castle_id='inuyama' WHERE user_id=?").run(other.user.id);
      mutate();const before=snapshot(h);await recover(h,p);assert.equal(snapshot(h),before,name);assert.equal(receipts(h).length,0,name);
    }
    // A similarly named or flagged account cannot ask this internal helper to
    // restore the fixed owner's row; its immutable identity is checked first.
    const before=snapshot(h);await ensureNabeshimaSagaRecovery(h.db,{...base.user,id:other.user.id},base.row,h.now,base.clock,base.helpers);
    assert.equal(snapshot(h),before);assert.equal(receipts(h).length,0);
  });

  await scope('moderation and expulsion block recovery during authenticated synchronization',async h=>{
    const p=await fallen(h),source=row(h,p).save_json;
    h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,\'test\',?,?,?)').run(ID,ID,h.now,h.now);
    const blocked=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId},403))).data;
    assert.equal(blocked.error.code,'ACCOUNT_BANNED');assert.equal(receipts(h).length,0);assert.equal(row(h,p).save_json,source);
    await recover(h,p);assert.equal(receipts(h).length,0);assert.equal(row(h,p).save_json,source);
    h.sql.exec('UPDATE player_bans SET active=0,revision=revision+1');
    const moderator=await h.session('追放試験の管理者');
    h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'saga',2,'retainer',?,'test',?,?)").run(ID,source,moderator.user.id,h.now);
    const expelled=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
    assert.equal(expelled.expulsion.pending,true);assert.equal(receipts(h).length,0);assert.equal(row(h,p).save_json,source);
    h.sql.prepare('UPDATE player_expulsions SET pending=0,source_save_json=NULL,resumed_at=? WHERE user_id=?').run(h.now,ID);
    h.sql.prepare('INSERT INTO expelled_campaigns(user_id,campaign_id,expulsion_revision,created_at) VALUES(?,?,1,?)').run(ID,CAMPAIGN,h.now);
    await h.api('/sync/lease',post(p,{deviceId:p.deviceId}));
    assert.equal(receipts(h).length,0);assert.equal(row(h,p).save_json,source);
  });

  await scope('a concurrent save or seat claim defeats the recovery CAS without a partial repair',async h=>{
    const p=await fallen(h),other=await fixture(h,'先に就任する領主',{startCastle:'inuyama'});
    h.sql.prepare('UPDATE castle_seats SET lord_user_id=NULL WHERE lord_user_id=?').run(other.user.id);
    const original=row(h,p),c=context(h,p);let injected=false;
    h.beforeBatch=statements=>{if(!injected&&statements[0]?.sql.includes('INSERT INTO nabeshima_saga_recovery_receipts')){injected=true;h.sql.prepare("UPDATE player_saves SET save_json=json_set(save_json,'$.state.resources.gold',123457),revision=revision+1 WHERE user_id=?").run(ID);}};
    const latest=await recover(h,p,c);h.beforeBatch=null;assert(injected);assert.equal(latest.revision,original.revision+1);
    assert.equal(JSON.parse(latest.save_json).state.resources.gold,123457);assert.equal(JSON.parse(latest.save_json).state.gameOver,true);
    assert.equal(receipts(h).length,0);assert.equal(seat(h).lord_user_id,null);
    const next=context(h,p);injected=false;
    h.beforeBatch=statements=>{if(!injected&&statements[0]?.sql.includes('INSERT INTO nabeshima_saga_recovery_receipts')){injected=true;h.sql.prepare("UPDATE castle_seats SET lord_user_id=?,lord_epoch=3,revision=3 WHERE castle_id='saga'").run(other.user.id);}};
    const before=row(h,p).save_json;await recover(h,p,next);h.beforeBatch=null;
    assert(injected);assert.equal(row(h,p).save_json,before);assert.equal(seat(h).lord_user_id,other.user.id);assert.equal(receipts(h).length,0);
  });

  await scope('failed batches roll back the receipt and successful concurrent reloads repair once',async h=>{
    const p=await fallen(h),before=snapshot(h),c=context(h,p);
    h.sql.exec("CREATE TRIGGER recovery_test_failure BEFORE UPDATE ON player_saves WHEN NEW.cycle_commit='nabeshima-saga-cpu-20261204' BEGIN SELECT RAISE(ABORT,'forced recovery failure'); END;");
    await assert.rejects(()=>recover(h,p,c),/forced recovery failure/);assert.equal(snapshot(h),before);assert.equal(receipts(h).length,0);
    h.sql.exec('DROP TRIGGER recovery_test_failure');
    const result=await Promise.all([recover(h,p,c),recover(h,p,c)]);
    assert.equal(receipts(h).length,1);assert.equal(row(h,p).revision,c.row.revision+1);assert.equal(seat(h).lord_epoch,3);
    for(const item of result)assert.equal(item.revision,c.row.revision+1);
  });
}finally{globalThis.fetch=originalFetch;}
console.log('PASS Nabeshima recovery: '+passed+' scenarios');
