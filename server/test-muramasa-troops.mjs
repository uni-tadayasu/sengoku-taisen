import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,save,updateSave} from './test-court-support.mjs';
import {prepareMuramasaTroopLoss} from './muramasa-troops.js';
import {marchRecord,insertMarch,cancelBattleMarch} from './marches.js';
import {rallyMarchCancellation} from './alliance.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const h=harness();
try{
 const p=await fixture(h,'呪いの対象'),other=await fixture(h,'別の領主',{startCastle:'inuyama'}),id=p.user.id;
 const clock=(await h.api('/world-clock')).data.clock,campaign=save(h,p).state.walking.campaignId;
 const prepare=async()=>{
  const value=save(h,p);
  const result=await prepareMuramasaTroopLoss({db:h.db,user:{id},save:value,clock,now:h.now,helpers:{fail(_status,code,message){throw Error(code+' '+message);}}});
  return{value,result};
 };
 async function apply(expected){
  const {value,result}=await prepare();
  assert.deepEqual([result.before,result.removed,result.after],expected);
  const guard=h.db.prepare('SELECT 1 AS ok WHERE '+result.guard.sql).bind(...result.guard.args);
  assert((await guard.first())?.ok);
  await h.db.batch([h.db.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').bind(JSON.stringify(value),id),...result.statements('1=1',[])]);
  GameEngine.fromSave(value,GAME_OFFICERS);
  const reread=await prepare();assert.equal(reread.result.before,expected[2]);
 }
 function empty(){
  updateSave(h,p,s=>{s.troops=0;for(const c of Object.values(s.castles))if(c.owner===s.clan)c.troops=0;});
 }
 const withTroops=(table,stock)=>h.sql.prepare('SELECT '+stock+' AS n FROM '+table+' ORDER BY rowid DESC LIMIT 1').get()?.n;
 empty();
 updateSave(h,p,s=>{s.troops=1;s.castles[s.home].troops=3;s.castles.nijo.owner=s.clan;s.castles.nijo.troops=0;});
 const branch={id:'nijo_north',parentCastleId:'nijo',direction:'north',level:1,fallen:false,stationedTroops:24};
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,1,?,?,?)').run(id,campaign,JSON.stringify({branches:[branch],jobs:[]}),clock.elapsedMs,h.now);
 await apply([28,7,21]);
 assert.equal(save(h,p).state.branches[0].stationedTroops,21);
 assert.equal(JSON.parse(withTroops('branch_states','state_json')).branches[0].stationedTroops,21);
 assert.equal(save(h,p).state.troopTransferSequence,withTroops('troop_transfer_states','sequence'));
 h.sql.prepare('DELETE FROM branch_states WHERE actor_id=?').run(id);
 h.sql.prepare('INSERT INTO vacant_garrisons(actor_id,campaign_id,castle_id,troops,sequence,updated_at) VALUES(?,?,?,?,1,?)').run(id,campaign,'himeji',81,h.now);
 const stale=await prepare();h.sql.exec('UPDATE vacant_garrisons SET troops=80,sequence=sequence+1');
 assert.equal(await h.db.prepare('SELECT 1 AS ok WHERE '+stale.result.guard.sql).bind(...stale.result.guard.args).first(),null);
 // A fully depleted retreating branch must be removed before save validation.
 const retreat={...branch,level:1,fallen:true,retreating:true,stationedTroops:1};
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,2,?,?,?)').run(id,campaign,JSON.stringify({branches:[retreat],jobs:[]}),clock.elapsedMs,h.now);
 await apply([81,20,61]);assert.equal(save(h,p).state.branches.length,0);
 assert.equal(withTroops('vacant_garrisons','troops'),61);
 assert.equal(h.sql.prepare('SELECT vacant_troops FROM external_troop_accounts WHERE user_id=?').get(id).vacant_troops,61);
 h.sql.exec('DELETE FROM vacant_garrisons');
 const saved=save(h,p),travel=globalThis.SengokuTravel.plan({sourceCastleId:saved.state.home,targetCastleId:'inuyama'});
 const march=marchRecord({user:{id},requestId:'march-cursed',kind:'field',save:saved,travel,targetName:'犬山城',troops:1000,tactic:'balanced',foodCost:50,clock,now:h.now,digest:'cursed',payload:{body:{troops:1000}}});
 await h.db.batch([insertMarch(h.db,march,'1=1',[])]);
 await apply([1000,250,750]);
 const m=h.sql.prepare('SELECT * FROM battle_marches WHERE id=?').get(march.id),payload=JSON.parse(m.payload_json);
 assert.deepEqual([m.troops,payload.marker.troops,payload.body.troops,save(h,p).state.march.troops],[750,750,750,750]);
 assert.equal(await cancelBattleMarch({db:h.db,user:{id},now:h.now,helpers:{}},march,'古い兵数で取り消し'),false);
 h.sql.prepare("UPDATE battle_marches SET status='cancelled' WHERE id=?").run(march.id);
 const covertGame=GameEngine.fromSave(save(h,p),GAME_OFFICERS);
 covertGame.state.castles.nijo.owner=covertGame.state.clan;covertGame.state.castles.nijo.troops=0;
 covertGame.state.covert.reserves.nijo=80;
 const outbound=covertGame.departCovertDispatch('nijo',{kind:'castle',castleId:'himeji'},80,'scout',{requestId:'covert-curse-test'});
 assert(outbound.ok,outbound.message);
 const covert=covertGame.state.covert;covert.dispatches[0].authority='server';
 h.sql.prepare('INSERT INTO covert_states(actor_id,campaign_id,sequence,state_json,updated_at) VALUES(?,?,?,?,?)').run(id,campaign,covert.sequence,JSON.stringify(covert),h.now);
 const [d]=covert.dispatches;
 h.sql.prepare('INSERT INTO covert_requests(actor_id,request_id,campaign_id,sequence,action,request_hash,commit_token,result_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,d.requestId,campaign,d.sequence,'dispatch','hash','once',JSON.stringify(covert.history.find(v=>v.requestId===d.requestId)),h.now);
 await apply([80,20,60]);
 const privateDispatch=save(h,p).state.covert.dispatches[0],receipt=JSON.parse(withTroops('covert_requests','result_json'));
 assert.deepEqual([privateDispatch.troops,privateDispatch.count,receipt.count,receipt.march.troops],[60,60,60,60]);
 h.sql.exec('DELETE FROM covert_states');
 const offer={troops:44,rice:137,gold:28,wood:0,stone:0,magatama:0};
 h.sql.prepare("INSERT INTO trades(id,sender_id,recipient_id,sender_name,recipient_name,offer_json,want_json,status,created_at,updated_at) VALUES('tx',?,?,?,?,?,?,'pending',?,?)").run(id,other.user.id,'送り主','買い手',JSON.stringify(offer),'{}',h.now,h.now);
 await apply([44,11,33]);
 assert.equal(h.sql.prepare("SELECT status FROM trades WHERE id='tx'").get().status,'cancelled');
 assert.deepEqual(JSON.parse(h.sql.prepare("SELECT assets_json FROM trade_deliveries WHERE trade_id='tx'").get().assets_json),{...offer,troops:33});
 await apply([33,8,25]);assert.deepEqual(JSON.parse(h.sql.prepare("SELECT assets_json FROM trade_deliveries WHERE trade_id='tx'").get().assets_json),{...offer,troops:25});
 h.sql.prepare("UPDATE trade_deliveries SET claimed_at=? WHERE trade_id='tx'").run(h.now);
 function rallyUnit(owner,key,count){
  h.sql.prepare("INSERT INTO alliance_units(id,guild_id,owner_id,owner_epoch,castle_id,kind,state,troops,sent,expires_at,created_at,home_castle_id,travel_phase,march_id) VALUES(?,'g',?,0,'inuyama','rally','stationed',?,?,?,?, 'kiyosu','outbound','ally-rally')").run(key,owner,count,count,h.now+600000,h.now);
 }
 rallyUnit(id,'cursed-member',80);rallyUnit(other.user.id,'other-member',110);
 await apply([80,20,60]);
 await h.db.batch(rallyMarchCancellation(h.db,{id:'ally-rally'},'1=1',[]));
 assert.deepEqual(h.sql.prepare('SELECT troops,state FROM alliance_units ORDER BY id').all().map(u=>[u.troops,u.state]),[[60,'returning'],[110,'returning']]);
 console.log('Muramasa troop totals, escrow guards, verified garrisons, march strength, trade refunds and independent rally casualties passed.');
}finally{h.close();}
