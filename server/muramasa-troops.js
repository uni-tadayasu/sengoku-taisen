import {isNabeshima} from './nabeshima.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {mapTroopRecallContext,exactRows} from './map-troop-recall.js';
import {branchStateGuard,applyBranchProgress,branchProgressStatements,troopTransferGuard} from './branches.js';
import {externalTroopSnapshotStatements} from './maintenance.js';
import {finishMarchStatement} from './marches.js';

const statement=(db,sql,...args)=>db.prepare(sql).bind(...args);
const pendingOffers="sender_id=? AND status='pending' AND json_extract(offer_json,'$.troops')>0";
const claimable="recipient_id=? AND claimed_at IS NULL AND json_extract(assets_json,'$.troops')>0";

// A single rounding step on the complete personal inventory, including troops
// held outside the save. Idle troops take casualties before deployed troops.
export async function prepareMuramasaTroopLoss({db,user,save,clock,now,helpers,divisor=4,curseName='村正の呪い'}){
 if(![2,4].includes(divisor))throw Error('Invalid troop loss fraction');
 const state=save.state,campaign=state.walking.campaignId,id=user.id;
 const [map,branches,transfer,trades]=await Promise.all([
  mapTroopRecallContext(db,id,campaign,save),branchStateGuard(db,id,campaign),troopTransferGuard(db,id,campaign),
  db.batch([
   statement(db,'SELECT id,status,revision,offer_json FROM trades WHERE '+pendingOffers+' ORDER BY id',id),
   statement(db,'SELECT trade_id,assets_json FROM trade_deliveries WHERE '+claimable+' ORDER BY trade_id',id)
  ])
 ]);
 if(map.marches.some(m=>m.campaign_id!==campaign))helpers.fail(409,'MURAMASA_TROOPS_CHANGED','対象領主の進軍が更新されています。');
 const role={isNabeshima:isNabeshima(user),isAdmin:!!user.is_admin,isStaff:!!user.is_staff,isDeputy:!!user.is_deputy,isSecondaryOperator:!!user.is_secondary_operator,isSento:!!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor};
 applyBranchProgress(save,branches.state,clock,role);
 const game=GameEngine.fromSave(save,GAME_OFFICERS,role);
 const offers=trades[0].results,deliveries=trades[1].results;
 const guards=[map.guard,branches.guard,transfer.guard,
  exactRows('trades',pendingOffers,[id],['id'],['status','revision','offer_json'],offers),
  exactRows('trade_deliveries',claimable,[id],['trade_id'],['assets_json'],deliveries),
  {sql:'NOT EXISTS(SELECT 1 FROM external_troop_accounts WHERE user_id=? AND sealed_elapsed_ms>?)',args:[id,clock.elapsedMs]}
 ];
 const guard={sql:guards.map(g=>'('+g.sql+')').join(' AND '),args:guards.flatMap(g=>g.args)};
 const stocks=[];
 function stock(record,key,onChange,minimum=0){
  const count=record[key]??0;
  if(!Number.isSafeInteger(count)||count<0)helpers.fail(409,'MURAMASA_TROOPS_CHANGED','対象領主の兵数を確認できません。');
  if(count)stocks.push({record,key,count,onChange,minimum});
 }
 let branchesChanged=false,covertChanged=false,staffHomeChanged=false;
 stock(state,'troops');
 // Assigned soldiers remain their owner's inventory, including during patrol.
 // Record losses in the existing troop transaction so old saves cannot restore them.
 const heroStock=()=>{if(state.hero)stock(state.hero,'troops',()=>{state.hero.revision=Math.min(1000000000,state.hero.revision+1);});};
 if(!state.hero?.deployment)heroStock();
 for(const castleId of game.ownedCastleIds()){
  if(castleId==='kyoto_gosho')continue;
  stock(state.castles[castleId],'troops',remaining=>{
   if(state.staffService?.personalHome===castleId&&state.staffService.personalHomeCastle){
    state.staffService.personalHomeCastle.troops=remaining;staffHomeChanged=true;
   }
  });
 }
 for(const branch of state.branches)stock(branch,'stationedTroops',()=>{branchesChanged=true;});
 const covert=state.covert;
 for(const key of Object.keys(covert.reserves))stock(covert.reserves,key,()=>{covertChanged=true;});
 for(const station of covert.stations)stock(station,'count',()=>{covertChanged=true;});
 const vacant=[],allies=[],claimed=[],cancelled=[],changedMarches=[],dispatches=[];
 for(const row of map.vacant)stock(row,'troops',troops=>{vacant.push({id:row.castle_id,troops});});
 const allianceStock=row=>stock(row,'troops',troops=>{allies.push({id:row.id,troops});});
 for(const row of map.alliance)if(!row.march_id)allianceStock(row);
 for(const row of deliveries){
  const assets=JSON.parse(row.assets_json);
  stock(assets,'troops',troops=>{claimed.push({id:row.trade_id,troops,empty:!Object.values(assets).some(Boolean)});});
 }
 if(state.hero?.deployment)heroStock();
 for(const row of covert.dispatches){
  stock(row,'count',troops=>{
   row.troops=troops;covertChanged=true;
   const patch=troops?{count:troops,march:{...row}}:{count:0,status:'cancelled',accepted:false,march:null,resolvedElapsedMs:clock.elapsedMs,message:curseName+'により派遣部隊が失われました。'};
   const receipt=covert.history.find(entry=>entry.requestId===row.requestId);
   if(receipt){Object.assign(receipt,patch);if(!troops)delete receipt.march;}
   dispatches.push({id:row.requestId,patch});
  });
 }
 // Rally markers describe the entire alliance. Only this owner's actual
 // alliance_units above belong to them. The original Muramasa quarter keeps
 // a personal march non-empty; the half-army decree can destroy that army.
 const marching=GameEngine.activeMarches(state);
 for(const march of marching){
  if(march.kind==='rally')continue;
  const row=map.marches.find(item=>item.id===march.id),initial=march.troops;
  stock(march,'troops',troops=>{
   function resizeNative(native){
    native.troops=troops;
    if(native.profile)native.profile.attackPower=Math.max(1,Math.round(native.profile.attackPower*(troops/initial)));
   }
   if(!row){resizeNative(march);return;}
   const payload=JSON.parse(row.payload_json);
   payload.marker.troops=troops;
   if(payload.body)payload.body.troops=troops;
   if(payload.nativeMarch)resizeNative(payload.nativeMarch);
   changedMarches.push({id:row.id,row,troops,payload});
  },divisor===2?0:1);
 }
 // Pending terms must remain immutable to buyers. If other pools cannot
 // absorb the loss, cancel only the affected offers and return their survivors
 // plus every non-troop asset to the sender as normal refundable deliveries.
 for(const row of offers){
  const assets=JSON.parse(row.offer_json);
  stock(assets,'troops',()=>{cancelled.push({id:row.id,assets,empty:!Object.values(assets).some(Boolean)});});
 }

 // Preserve in-flight joint operations whenever another stock can absorb the
 // casualties. If the last stock is a frozen rally, its existing roster guard
 // cancels combat and returns each surviving member's own contribution.
 for(const row of map.alliance)if(row.march_id)allianceStock(row);

 const before=stocks.reduce((sum,part)=>sum+part.count,0),removed=Math.floor(before/divisor);
 let needed=removed;
 for(const {record,key,count,minimum,onChange} of stocks){
  if(!needed)break;
  const loss=Math.min(needed,count-minimum);
  if(!loss)continue;
  record[key]=count-loss;onChange?.(record[key]);needed-=loss;
 }
 if(needed)helpers.fail(409,'MURAMASA_TROOPS_CHANGED','対象領主の部隊を再確認してください。');
 const after=before-removed;
 if(!removed)return{before,after,removed,guard,statements:()=>[]};
 if(transfer.sequence>=1000000000||covertChanged&&covert.sequence>=10000000||vacant.some(v=>map.vacant.find(r=>r.castle_id===v.id).sequence>=1000000000))helpers.fail(409,'MURAMASA_TROOPS_CHANGED','対象領主の兵数の更新記録を確認してください。');
 if(branchesChanged)GameEngine.pruneBranchState(state,role);
 state.troopTransferSequence=transfer.sequence+1;
 GameEngine.setActiveMarches(state,marching.filter(m=>m.troops>0));
 if(covertChanged){
  covert.sequence++;
  covert.stations=covert.stations.filter(row=>row.count>0);
  covert.dispatches=covert.dispatches.filter(row=>row.count>0);
 }

 function statements(gate,args){
  const command=(sql,...values)=>statement(db,sql,...values,...args);
  const list=[command(`INSERT INTO troop_transfer_states(actor_id,campaign_id,sequence,updated_at) SELECT ?,?,?,? WHERE ${gate} ON CONFLICT(actor_id,campaign_id) DO UPDATE SET sequence=excluded.sequence,updated_at=excluded.updated_at`,id,campaign,state.troopTransferSequence,now)];
  if(branchesChanged)list.push(...branchProgressStatements(db,id,save,now,gate,args));
  if(staffHomeChanged)list.push(command(`UPDATE staff_campaign_backups SET save_json=json_set(save_json,'$.state.castles.'||json_extract(save_json,'$.state.home')||'.troops',?),updated_at=? WHERE user_id=? AND active=1 AND json_extract(save_json,'$.state.home')=? AND ${gate}`,state.staffService.personalHomeCastle.troops,now,id,state.staffService.personalHome));
  if(covertChanged)list.push(command(`INSERT INTO covert_states(actor_id,campaign_id,sequence,state_json,updated_at) SELECT ?,?,?,?,? WHERE ${gate} ON CONFLICT(actor_id,campaign_id) DO UPDATE SET sequence=excluded.sequence,state_json=excluded.state_json,updated_at=excluded.updated_at`,id,campaign,covert.sequence,JSON.stringify(covert),now));
  if(dispatches.length)list.push(command(`WITH changes AS (SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.patch') AS patch FROM json_each(?)) UPDATE covert_requests SET result_json=json_patch(result_json,(SELECT patch FROM changes WHERE id=request_id)) WHERE actor_id=? AND campaign_id=? AND request_id IN(SELECT id FROM changes) AND ${gate}`,JSON.stringify(dispatches),id,campaign));
  const changes="WITH changes AS (SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.troops') AS troops,json_extract(value,'$.empty') AS empty FROM json_each(?)) ";
  if(vacant.length)list.push(command(changes+`UPDATE vacant_garrisons SET troops=(SELECT troops FROM changes WHERE id=castle_id),sequence=sequence+1,updated_at=? WHERE actor_id=? AND campaign_id=? AND castle_id IN(SELECT id FROM changes) AND ${gate}`,JSON.stringify(vacant),now,id,campaign));
  if(allies.length)list.push(command(changes+`UPDATE alliance_units SET troops=changes.troops,state=CASE WHEN changes.troops=0 THEN 'claimed' ELSE state END,march_id=CASE WHEN changes.troops=0 THEN NULL ELSE march_id END,revision=revision+1 FROM changes WHERE owner_id=? AND changes.id=alliance_units.id AND ${gate}`,JSON.stringify(allies),id));
  if(claimed.length)list.push(command(changes+`UPDATE trade_deliveries SET assets_json=json_set(assets_json,'$.troops',changes.troops),claimed_at=CASE WHEN changes.empty THEN ? ELSE NULL END FROM changes WHERE recipient_id=? AND trade_id=changes.id AND ${gate}`,JSON.stringify(claimed),now,id));
  for(const m of changedMarches){
   if(m.troops)list.push(command(`UPDATE battle_marches SET troops=?,payload_json=?,revision=revision+1,updated_at=? WHERE id=? AND status='marching' AND ${gate}`,m.troops,JSON.stringify(m.payload),now,m.id));
   else list.push(finishMarchStatement(db,m.row,'cancelled',{battle:null,returnedTroops:0,refund:{troops:0,rice:0,command:0},message:curseName+'により進軍部隊が失われました。'},now,gate,args));
  }
  if(cancelled.length){
   list.push(command(`UPDATE trades SET status='cancelled',revision=revision+1,updated_at=? WHERE sender_id=? AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?)) AND ${gate}`,now,id,JSON.stringify(cancelled)));
   list.push(command(`INSERT INTO trade_deliveries(trade_id,recipient_id,kind,assets_json,created_at,claimed_at) SELECT json_extract(value,'$.id'),?,'refund',json_extract(value,'$.assets'),?,CASE WHEN json_extract(value,'$.empty') THEN ? ELSE NULL END FROM json_each(?) WHERE ${gate}`,id,now,now,JSON.stringify(cancelled)));
  }
  if(vacant.length||allies.length||claimed.length||cancelled.length)list.push(...externalTroopSnapshotStatements(db,[id],clock,gate,args));
  return list;
 }
 return{before,after,removed,guard,statements};
}
