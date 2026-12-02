// One authoritative snapshot and one receipt-gated transaction cover every
// personal map deployment. No browser-supplied count becomes an inventory.
import {GameEngine} from './game-runtime.js';
import {serverMarchMarker,finishMarchStatement} from './marches.js';
import {rallyMarchCancellation} from './alliance.js';
import {externalTroopSnapshotStatements} from './maintenance.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=value=>value?.results||[];
const CASTLES=new Map(globalThis.SENGOKU_DATA.castles.map(c=>[c.id,c.name]));
const SEQUENCE_CAP=1000000000;
const clone=value=>JSON.parse(JSON.stringify(value));
const and=guards=>({sql:guards.map(g=>'('+g.sql+')').join(' AND '),args:guards.flatMap(g=>g.args)});

// The number of SQL bindings and expressions stays constant for a thousand
// deployments. A count check detects newly added rows; the JSON join verifies
// every original identity/revision/amount, including rows removed meanwhile.
export function exactRows(table,predicate,args,keys,fields,values){
 const snapshot=JSON.stringify(values.map(row=>Object.fromEntries([...keys,...fields].map(key=>[key,row[key]??null]))));
 const join=keys.map(key=>`t.${key} IS json_extract(s.value,'$.${key}')`).join(' AND ');
 const changed=fields.map(key=>`t.${key} IS NOT json_extract(s.value,'$.${key}')`).join(' OR ');
 return{sql:`(SELECT COUNT(*) FROM ${table} WHERE ${predicate})=? AND NOT EXISTS(SELECT 1 FROM json_each(?) s LEFT JOIN ${table} t ON ${join} WHERE t.${keys[0]} IS NULL OR ${changed})`,args:[...args,values.length,snapshot]};
}

export async function mapTroopRecallContext(db,userId,campaignId,save){
 // The confirmation describes one coherent inventory. D1's ordered atomic
 // batch also avoids three separate database requests for the same read.
 const inventory=await db.batch([
  S(db,"SELECT * FROM battle_marches WHERE actor_id=? AND status='marching' ORDER BY created_at,id",userId),
  S(db,'SELECT * FROM covert_states WHERE actor_id=? AND campaign_id=?',userId,campaignId),
  S(db,'SELECT * FROM vacant_garrisons WHERE actor_id=? AND campaign_id=? AND troops>0 ORDER BY castle_id',userId,campaignId),
  S(db,"SELECT * FROM alliance_units WHERE owner_id=? AND state<>'claimed' AND campaign_retired=0 AND troops>0 ORDER BY id",userId)
 ]);
 const marches=R(inventory[0]),covert=R(inventory[1])[0]||null,vacant=R(inventory[2]),alliance=R(inventory[3]);
 const current=GameEngine.activeMarches(save.state),markers=new Map(marches.map(row=>[row.id,serverMarchMarker(row)]));
 const restored=current.filter(m=>markers.has(m.id)).map(m=>{const marker=markers.get(m.id);markers.delete(m.id);return marker;});
 GameEngine.setActiveMarches(save.state,[...restored,...markers.values(),...current.filter(m=>m.authority!=='server'&&!marches.some(row=>row.id===m.id))]);
 save.state.covert=GameEngine.normalizeCovertState(covert?JSON.parse(covert.state_json):undefined,campaignId);
 const externalSources=[
  ...vacant.map(row=>({id:'vacant:'+row.castle_id,kind:'vacant',name:(CASTLES.get(row.castle_id)||row.castle_id)+'の配置兵',castleId:row.castle_id,troops:Number(row.troops),revision:String(row.sequence)})),
  ...alliance.map(row=>({id:'alliance:'+row.id,kind:'alliance',name:(CASTLES.get(row.castle_id)||row.castle_id)+(row.kind==='rally'?'への集結兵':'への援軍'),castleId:row.castle_id,troops:Number(row.troops),revision:JSON.stringify([row.revision,row.state,row.march_id,row.travel_phase])}))
 ];
 const guards=[
  exactRows('battle_marches',"actor_id=? AND status='marching'",[userId],['id'],['actor_id','campaign_id','status','revision','troops','payload_json'],marches),
  exactRows('vacant_garrisons','actor_id=? AND campaign_id=? AND troops>0',[userId,campaignId],['actor_id','campaign_id','castle_id'],['troops','sequence'],vacant),
  exactRows('alliance_units',"owner_id=? AND state<>'claimed' AND campaign_retired=0 AND troops>0",[userId],['id'],['owner_id','state','campaign_retired','troops','revision','march_id','travel_phase'],alliance),
  covert?{sql:'EXISTS(SELECT 1 FROM covert_states WHERE actor_id=? AND campaign_id=? AND sequence=? AND state_json=?)',args:[userId,campaignId,covert.sequence,covert.state_json]}:{sql:'NOT EXISTS(SELECT 1 FROM covert_states WHERE actor_id=? AND campaign_id=?)',args:[userId,campaignId]}
 ];
 return{userId,campaignId,marches,covert,vacant,alliance,externalSources,guard:and(guards),
  stamp:JSON.stringify([marches.map(row=>[row.id,row.campaign_id,row.revision,row.troops]),covert?[covert.sequence,covert.state_json]:null,externalSources.map(row=>[row.id,row.troops,row.revision])]),
  reason:marches.some(row=>row.campaign_id!==campaignId)?'以前の物語の進軍を同期してから、一括帰還の内容を更新してください。':vacant.some(row=>Number(row.sequence)>=SEQUENCE_CAP)?'兵の輸送記録が上限に達した拠点があります。配置兵はそのまま残っています。':''
 };
}

export async function mapTroopRecallQuote(ctx,game,context){
 const quote=game.mapTroopRecallQuote({authoritative:true,externalSources:context.externalSources});
 const confirmationKey=await ctx.helpers.hash(JSON.stringify(['map-troop-recall-v1',context.userId,context.campaignId,quote.confirmationKey,context.stamp]));
 return{...quote,confirmationKey,...(context.reason?{ok:false,code:'MAP_TROOP_STATE_CHANGED',reason:context.reason,message:context.reason}:{}),
  allianceCount:context.alliance.length,vacantCount:context.vacant.length,
  rallyWithdrawal:context.alliance.some(row=>row.march_id)||context.marches.some(row=>row.kind==='rally')};
}

export async function recallAllMapTroops(ctx,game,context,body){
 const current=await mapTroopRecallQuote(ctx,game,context),h=ctx.helpers;
 if(body.homeCastleId!==game.state.home)h.fail(409,'TROOP_HOME_CHANGED','本拠が変更されました。一括帰還の内容を更新してください。');
 if(body.confirmationKey!==current.confirmationKey)h.fail(409,'MAP_TROOP_RECALL_CHANGED','兵の配置・進軍・派遣が確認時から変わりました。「内容を更新」で帰還する兵を確認してください。');
 if(!current.ok)h.fail(409,current.code||'MAP_TROOP_RECALL_UNAVAILABLE',current.message||current.reason);
 const result=game.recallAllMapTroops({homeCastleId:body.homeCastleId,authoritative:true,externalSources:context.externalSources});
 return{...result,confirmationKey:current.confirmationKey,allianceCount:context.alliance.length,vacantCount:context.vacant.length,rallyWithdrawal:current.rallyWithdrawal};
}

export function mapTroopRecallStatements(db,context,next,result,clock,now,gate,args){
 const{userId,campaignId,marches,vacant,alliance}=context,statements=[];
 for(const march of marches){
  const returnedTroops=march.kind==='rally'?0:Number(march.troops);
  statements.push(finishMarchStatement(db,march,'cancelled',{battle:null,recalled:true,returnedTroops,refund:{troops:returnedTroops,rice:0,command:0},message:'一括帰還により進軍を中止しました。出陣時の兵糧・指令は戻りません。'},now,gate,args));
  if(march.kind==='rally')statements.push(...rallyMarchCancellation(db,march,gate,args));
 }
 if(vacant.length)statements.push(S(db,`UPDATE vacant_garrisons SET troops=0,sequence=sequence+1,updated_at=? WHERE actor_id=? AND campaign_id=? AND troops>0 AND ${gate}`,now,userId,campaignId,...args));
 if(alliance.length)statements.push(S(db,`UPDATE alliance_units SET troops=0,state='claimed',march_id=NULL,travel_phase='arrived',revision=revision+1 WHERE owner_id=? AND id IN (SELECT value FROM json_each(?)) AND ${gate}`,userId,JSON.stringify(alliance.map(row=>row.id)),...args));
 // Special dispatches return to their own source reserves, not the main army.
 // Persist the canonical ledger before a later sync can restore old stations.
 if(result.specialTroops>0)statements.push(S(db,`INSERT INTO covert_states(actor_id,campaign_id,sequence,state_json,updated_at) SELECT ?,?,?,?,? WHERE ${gate} ON CONFLICT(actor_id,campaign_id) DO UPDATE SET sequence=excluded.sequence,state_json=excluded.state_json,updated_at=excluded.updated_at`,userId,campaignId,next.state.covert.sequence,JSON.stringify(next.state.covert),now,...args));
 const completed=result.completedDispatches||[];
 if(completed.length)statements.push(S(db,`WITH completed AS (SELECT json_extract(value,'$.requestId') AS request_id,json_extract(value,'$.receipt') AS receipt FROM json_each(?)) UPDATE covert_requests SET result_json=json_patch(result_json,(SELECT json_set(receipt,'$.foodCost',COALESCE(json_extract(covert_requests.result_json,'$.foodCost'),json_extract(receipt,'$.foodCost')),'$.commandCost',COALESCE(json_extract(covert_requests.result_json,'$.commandCost'),json_extract(receipt,'$.commandCost')),'$.createdElapsedMs',COALESCE(json_extract(covert_requests.result_json,'$.createdElapsedMs'),json_extract(receipt,'$.createdElapsedMs'))) FROM completed WHERE request_id=covert_requests.request_id)) WHERE actor_id=? AND campaign_id=? AND request_id IN (SELECT request_id FROM completed) AND ${gate}`,JSON.stringify(completed.map(receipt=>({requestId:receipt.requestId,receipt:clone(receipt)}))),userId,campaignId,...args));
 // Any foreign rally retaining a withdrawn contribution will fail its existing
 // frozen-roster guard before combat and return the remaining owners' troops.
 // Their units are never added to this actor's army or modified here.
 statements.push(...externalTroopSnapshotStatements(db,[userId],clock,gate,args));
 return statements;
}
