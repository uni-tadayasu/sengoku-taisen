// Muromachi authority is an operator appointment, never a client-supplied title.
// Every action and transfer commits once under the exact current appointment.
import {GameEngine} from './game-runtime.js';
import {settleMuromachiProduction,muromachiProductionStatus} from './muromachi-production.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=result=>result?.results||[];
const KEYS=['gold','rice','wood','stone'],DURATION=600000;
const BASE={id:'muromachi_dono',name:'室町殿'};
const GATE='EXISTS(SELECT 1 FROM muromachi_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const ACTIVE=`NOT EXISTS(SELECT 1 FROM player_bans mb WHERE mb.user_id=u.id AND mb.active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions me WHERE me.user_id=u.id AND me.pending=1)`;
const COURT=`(EXISTS(SELECT 1 FROM staff_members WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM court_retained_memberships WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM court_lineages WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM court_office_appointments WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM court_regent WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM court_vassals cv JOIN court_lineages cl ON cl.user_id=cv.lord_id WHERE cv.vassal_id=u.id) OR EXISTS(SELECT 1 FROM castle_residents WHERE user_id=u.id AND castle_id='kyoto_gosho'))`;
const WARRIOR=`NOT ${COURT}`;
const holder=db=>S(db,'SELECT so.*,u.name FROM secondary_operator_state so LEFT JOIN users u ON u.id=so.user_id WHERE so.id=1').first();
const authority=(user,term)=>({sql:'EXISTS(SELECT 1 FROM secondary_operator_state WHERE id=1 AND user_id=? AND term_id=?)',args:[user.id,term]});
const combine=(a,b)=>({sql:'('+a.sql+') AND ('+b.sql+')',args:[...a.args,...b.args]});
const status=(effect,now,multiplier)=>({active:!!effect&&effect.expires_at>now,multiplier,startedAt:effect?.started_at??null,expiresAt:effect?.expires_at??null,nextAvailableAt:effect?.expires_at??0,availableAt:effect?.expires_at??0});
export async function muromachiStatus(ctx){
 const {db,user,now,helpers:h}=ctx,role=await holder(db),available=role?.user_id===user.id&&!user.ban_active&&!user.expulsion_pending;
 const result={version:1,available,reason:available?null:'室町殿の上皇として任命されているサブサブ運営専用です。',holder:role?.user_id?{id:role.user_id,name:role.name,title:'上皇'}:null,revision:Number(role?.revision||0),termId:available?role.term_id:null,base:BASE,rank:'正一位',title:'上皇',serverNow:now,ritual:status(null,now,1.5),suppression:status(null,now,.5),subjects:[],targets:[],facilities:[],history:[]};
 if(!available)return result;
 try{await settleMuromachiProduction(ctx);}catch{console.warn('Muromachi production settlement deferred');}
 const q=(ctx.url?.searchParams.get('q')||'').trim();if(q.length>80)h.fail(400,'INVALID_INPUT','検索語は80文字以内にしてください。');
 const pattern='%'+q.replace(/[\\%_]/g,'\\$&')+'%';
 const batches=await db.batch([
  S(db,"SELECT * FROM muromachi_effects WHERE actor_id=? AND term_id=? AND id IN (SELECT id FROM muromachi_effects WHERE actor_id=? AND term_id=? GROUP BY kind HAVING started_at=MAX(started_at))",user.id,role.term_id,user.id,role.term_id),
  S(db,'SELECT u.id,u.name,s.created_at FROM muromachi_subjects s JOIN users u ON u.id=s.target_id WHERE s.lord_id=? AND s.term_id=? ORDER BY s.created_at DESC LIMIT 100',user.id,role.term_id),
  S(db,`SELECT u.id,u.name,${COURT} AS court_related,${WARRIOR} AS warrior,json_extract(ps.save_json,'$.state.home') AS home FROM users u JOIN player_saves ps ON ps.user_id=u.id WHERE u.id<>? AND ${ACTIVE} AND ps.save_json IS NOT NULL AND (u.name LIKE ? ESCAPE '\\' OR u.id LIKE ? ESCAPE '\\') ORDER BY u.name,u.id LIMIT 51`,user.id,pattern,pattern),
  S(db,'SELECT result_json FROM muromachi_requests WHERE actor_id=? ORDER BY created_at DESC,request_id DESC LIMIT 20',user.id),
  S(db,'SELECT save_json FROM player_saves WHERE user_id=?',user.id)
 ]);
 const effects=R(batches[0]),save=JSON.parse(R(batches[4])[0]?.save_json||'null');
 const {muromachiBuildings,muromachiRules}=globalThis.SENGOKU_DATA;
 const facilities=muromachiBuildings.map(item=>({id:item.id,name:item.name,level:Math.min(muromachiRules.limit,save?.state?.muromachiDevelopment?.buildings?.[item.id]||1),maxLevel:muromachiRules.limit}));
 const productionSharing=await muromachiProductionStatus(ctx,role,save);
 const targets=R(batches[2]);return{...result,productionSharing,ritual:status(effects.find(e=>e.kind==='ritual'),now,1.5),suppression:status(effects.find(e=>e.kind==='suppression'),now,.5),subjects:R(batches[1]).map(row=>({id:row.id,name:row.name,title:'院司',createdAt:row.created_at})),targets:targets.slice(0,50).map(row=>({id:row.id,name:row.name,courtRelated:!!row.court_related,warrior:!!row.warrior,eligible:!!row.court_related,homeCastleId:row.home})),hasMore:targets.length>50,facilities,history:R(batches[3]).map(row=>JSON.parse(row.result_json))};
}
function input(raw,h){
 const allowed=['action','requestId','termId','confirmed','targetPlayerId','amounts','deviceId','expectedRevision'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||!['ritual','suppress','subjugate','ninja'].includes(raw.action)||raw.confirmed!==true)h.fail(400,'INVALID_INPUT','室町殿の命令内容を確認してください。');
 const body={...raw,requestId:h.idField(raw.requestId,'操作番号'),termId:h.idField(raw.termId,'任命期間')};
 if(['subjugate','ninja'].includes(raw.action))body.targetPlayerId=h.idField(raw.targetPlayerId,'対象の領主');
 else if(raw.targetPlayerId!==undefined||raw.amounts!==undefined)h.fail(400,'INVALID_INPUT','この儀式には対象・資源量を指定できません。');
 if(raw.action==='ninja'){
  if(!raw.amounts||Array.isArray(raw.amounts)||Object.keys(raw.amounts).sort().join(',')!==[...KEYS].sort().join(',')||!KEYS.every(key=>Number.isSafeInteger(raw.amounts[key])&&raw.amounts[key]>=0&&raw.amounts[key]<=GameEngine.ASSET_CAP)||!KEYS.some(key=>raw.amounts[key]>0))h.fail(400,'INVALID_INPUT','奪取量は各資源0〜1億の整数で指定し、1種類以上を1以上にしてください。');
  body.amounts=Object.fromEntries(KEYS.map(key=>[key,raw.amounts[key]]));
 }else if(raw.amounts!==undefined)h.fail(400,'INVALID_INPUT','資源量は忍者の命令だけに指定できます。');
 if(raw.deviceId!==undefined)body.deviceId=h.idField(raw.deviceId,'端末識別子');
 return body;
}
const validResources=save=>save?.game==='sengoku-tento'&&save.version===2&&save.state?.version===2&&KEYS.every(key=>Number.isSafeInteger(save.state.resources?.[key])&&save.state.resources[key]>=0&&save.state.resources[key]<=GameEngine.ASSET_CAP);
async function ninjaReceipt(ctx,body,digest){
 const {db,user,helpers:h}=ctx,record=await S(db,'SELECT * FROM muromachi_requests WHERE actor_id=? AND request_id=?',user.id,body.requestId).first();
 if(record&&record.request_hash!==digest){
  // Older versions hashed the input's property order. The immutable receipt
  // supplies the same semantic identity without accepting a changed command.
  const receipt=JSON.parse(record.result_json);
  if(record.action!=='ninja'||receipt.action!=='ninja'||receipt.termId!==body.termId||receipt.target?.id!==body.targetPlayerId||!KEYS.every(key=>receipt.amounts?.[key]===body.amounts[key]))h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の命令に使われています。');
 }
 return record;
}
async function ninjaResult(ctx,record,deviceId,idempotent){
 const {db,helpers:h}=ctx;h.markNinjaCommitted?.();
 const user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 const now=Date.now(),snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now);
 return{...snapshot,muromachi:await muromachiStatus({...ctx,user,now}),receipt:JSON.parse(record.result_json),idempotent};
}
function ninjaDebit(db,targetId,amounts,text,now,gateArgs){
 const changes=KEYS.map(()=>`?,json_extract(p.save_json,?)-CAST(? AS INTEGER)`).join(','),parameters=KEYS.flatMap(key=>['$.state.resources.'+key,'$.state.resources.'+key,amounts[key]]);
 const log=`(SELECT json_group_array(json(entry)) FROM (SELECT json_object('turn',COALESCE(json_extract(p.save_json,'$.state.turn'),0),'text',?,'kind','court') AS entry,-1 AS position UNION ALL SELECT value AS entry,key AS position FROM json_each(CASE WHEN json_type(p.save_json,'$.state.log')='array' THEN json_extract(p.save_json,'$.state.log') ELSE '[]' END) WHERE key<199 ORDER BY position))`;
 // Match the onmyoji transfer: another player's clock, marches, buildings and
 // independent ledgers are never advanced or replaced by resource seizure.
 return S(db,`UPDATE player_saves AS p SET save_json=json_set(p.save_json,${changes},'$.state.log',json(${log}),'$.savedAt',?),revision=revision+1,updated_at=? WHERE p.user_id=? AND ${GATE}`,...parameters,text,new Date(now).toISOString(),now,targetId,...gateArgs);
}
async function seizeNinja(ctx,body){
 const {db,user,helpers:h}=ctx,digest=await h.hash(JSON.stringify(['muromachi-v1',body.action,body.termId,body.targetPlayerId,body.amounts]));
 const prior=await ninjaReceipt(ctx,body,digest);if(prior)return ninjaResult(ctx,prior,body.deviceId,true);
 const role=await holder(db);
 if(!user.is_secondary_operator||role?.user_id!==user.id)h.fail(403,'MUROMACHI_REQUIRED','この命令は室町殿の上皇専用です。');
 if(role.term_id!==body.termId)h.fail(409,'MUROMACHI_TERM_CHANGED','上皇の任命期間が変わりました。最新の情報を確認してください。');
 // A legacy pending command may only recover an existing receipt. Do not
 // attach a new save revision to an uncommitted instruction from an old game.
 if(body.deviceId===undefined||body.expectedRevision===undefined)h.fail(409,'MUROMACHI_NINJA_REVIEW_REQUIRED','この命令はまだ受理されていません。最新の保存に同期し、対象と奪取量を確認し直してください。');
 if(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)h.fail(400,'INVALID_INPUT','忍者への命令の保存番号を確認してください。');
 if(body.targetPlayerId===user.id)h.fail(400,'INVALID_TARGET','自分以外の領主を選んでください。');
 const saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now),clock=await h.getWorldClock(db,ctx.now),now=Date.now();
 const target=await h.getUser(db,body.targetPlayerId);if(!target||target.ban_active||target.expulsion_pending)h.fail(404,'PLAYER_NOT_FOUND','対象の領主が見つかりません。');
 const targetSaved=await h.getSyncRow(db,target.id);let other;try{other=JSON.parse(targetSaved?.save_json||'null');}catch{}
 if(!validResources(other))h.fail(409,'MUROMACHI_SAVE_REQUIRED','対象の領主の保存済み資源を確認できません。対象を確認し直してください。');
 const own=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock});
 if(!validResources(own))h.fail(409,'MUROMACHI_SAVE_REQUIRED','最新の保存に資源を同期してからお試しください。');
 if(KEYS.some(key=>other.state.resources[key]<body.amounts[key]||own.state.resources[key]+body.amounts[key]>GameEngine.ASSET_CAP))h.fail(409,'MUROMACHI_RESOURCE_SHORTAGE','対象の資源不足、または受取上限を超えています。奪取量を確認してください。資源は移動していません。');
 for(const key of KEYS)own.state.resources[key]+=body.amounts[key];
 own.savedAt=new Date(now).toISOString();own.state.log.unshift({turn:own.state.turn,text:'室町殿の忍者が指定した資源を奪取しました。',kind:'court'});own.state.log=own.state.log.slice(0,200);
 const next=h.normalizeGameSave(own,user,now,{clock}),nonce=crypto.randomUUID(),gateArgs=[user.id,body.requestId,nonce],actorGuard=h.roleCommitGuard(user),targetGuard=h.accountCommitGuard(target);
 const receipt={id:body.requestId,requestId:body.requestId,action:'ninja',name:'忍者の資源奪取',at:now,termId:body.termId,target:{id:target.id,name:target.name},amounts:body.amounts};
 await h.budget(db,'muromachi:'+user.id,60,60000,now);
 // Keep this condition shallow: nesting both players' progression guards
 // exceeded D1's expression-depth limit before any transfer could commit.
 const statements=[
  S(db,`INSERT INTO muromachi_requests(actor_id,request_id,term_id,action,request_hash,commit_token,result_json,created_at)
   SELECT ?,?,?,'ninja',?,?,?,? WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
   AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND save_json=?)
   AND EXISTS(SELECT 1 FROM secondary_operator_state WHERE id=1 AND user_id=? AND term_id=?)
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${actorGuard.sql} AND ${targetGuard.sql}
   ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,body.termId,digest,nonce,JSON.stringify(receipt),now,user.id,body.expectedRevision,body.deviceId,now,target.id,targetSaved.revision,targetSaved.save_json,user.id,body.termId,h.worldClockId,clock.revision,...actorGuard.args,...targetGuard.args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(next),now,now+h.syncLease,user.id,...gateArgs),
  ninjaDebit(db,target.id,body.amounts,'室町殿の忍者に資源を奪取されました。',now,gateArgs)
 ];
 const executed=await db.batch(statements),accepted=R(executed[0])[0]||await ninjaReceipt(ctx,body,digest);
 if(!accepted){await h.requireAccountAccess(db,user);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'MUROMACHI_CHANGED','任命・対象・資源の状態が更新されました。最新の状態で確認してください。');}
 return ninjaResult(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
async function act(ctx){
 const {db,user,now,helpers:h}=ctx,body=input(await h.readBody(ctx.request),h);
 if(body.action==='ninja')return seizeNinja(ctx,body);
 const role=await holder(db);
 if(!user.is_secondary_operator||role?.user_id!==user.id)h.fail(403,'MUROMACHI_REQUIRED','この命令は室町殿の上皇専用です。');
 if(role.term_id!==body.termId)h.fail(409,'MUROMACHI_TERM_CHANGED','上皇の任命期間が変わりました。最新の情報を確認してください。');
 await h.requireAccountAccess(db,user);
 const digest=await h.hash(JSON.stringify(['muromachi-v1',body.action,body.termId,body.targetPlayerId||null,body.amounts||null]));
 const previous=async()=>{const record=await S(db,'SELECT * FROM muromachi_requests WHERE actor_id=? AND request_id=?',user.id,body.requestId).first();if(record&&record.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の命令に使われています。');return record;};
 const respond=async(record,idempotent)=>({...(body.deviceId?await h.syncSnapshot(db,await h.getSyncRow(db,user.id),await h.getUser(db,user.id),body.deviceId,now):{ok:true}),muromachi:await muromachiStatus(ctx),receipt:JSON.parse(record.result_json),idempotent});
 const prior=await previous();if(prior)return respond(prior,true);
 if(body.targetPlayerId===user.id)h.fail(400,'INVALID_TARGET','自分以外の領主を選んでください。');
 const kind=body.action==='suppress'?'suppression':body.action,clock=await h.getWorldClock(db,now),guard=combine(combine(h.roleCommitGuard(user),authority(user,body.termId)),{sql:"EXISTS(SELECT 1 FROM world_clock WHERE id='world-v1' AND revision=?)",args:[clock.revision]});
 let condition='1=1',params=[],target=null;
 if(['ritual','suppress'].includes(body.action)){
  condition='NOT EXISTS(SELECT 1 FROM muromachi_effects WHERE actor_id=? AND term_id=? AND kind=? AND expires_at>?)';params=[user.id,body.termId,kind,now];
  if(await S(db,'SELECT 1 AS found WHERE NOT('+condition+')',...params).first())h.fail(409,'MUROMACHI_COOLDOWN','効果は10分間続きます。終了後に再び発動できます。');
 }else{
  target=await h.getUser(db,body.targetPlayerId);if(!target||target.ban_active||target.expulsion_pending)h.fail(404,'PLAYER_NOT_FOUND','対象の領主が見つかりません。');
  if(target.is_admin||target.is_secondary_operator)h.fail(403,'MUROMACHI_TARGET_PROTECTED','運営本人は支配下にできません。');
  condition=`EXISTS(SELECT 1 FROM users u WHERE u.id=? AND ${COURT} AND ${ACTIVE} AND u.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),''))`;params=[target.id];
  if(!await S(db,'SELECT 1 AS found WHERE '+condition,...params).first())h.fail(409,'MUROMACHI_COURT_TARGET_REQUIRED','京都御所の正式加入者・任命官職者・皇族など朝廷に関わる領主を選んでください。');
 }
 await h.budget(db,'muromachi:'+user.id,60,60000,now);
 const nonce=crypto.randomUUID(),gateArgs=[user.id,body.requestId,nonce],receipt={id:body.requestId,requestId:body.requestId,action:body.action,name:{ritual:'豊穣の儀式',suppress:'武家抑制の院宣',subjugate:'朝廷領主の支配',ninja:'忍者の資源奪取'}[body.action],at:now,termId:body.termId,...(target?{target:{id:target.id,name:target.name}}:{}),...(['ritual','suppress'].includes(body.action)?{startedAt:now,expiresAt:now+DURATION,multiplier:body.action==='ritual'?1.5:.5}:{}),...(body.amounts?{amounts:body.amounts}:{})};
 const statements=[S(db,`INSERT INTO muromachi_requests(actor_id,request_id,term_id,action,request_hash,commit_token,result_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE ${guard.sql} AND ${condition} ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,body.termId,body.action,digest,nonce,JSON.stringify(receipt),now,...guard.args,...params)];
 if(['ritual','suppress'].includes(body.action)){
  statements.push(S(db,`INSERT INTO muromachi_effects(id,actor_id,term_id,kind,started_at,expires_at,start_elapsed_ms,end_elapsed_ms,running,speed) SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${GATE}`,nonce,user.id,body.termId,kind,now,now+DURATION,Math.floor(clock.elapsedMs),Math.floor(clock.elapsedMs+(clock.running?DURATION*clock.speed:0)),clock.running?1:0,clock.speed,...gateArgs));
  statements.push(body.action==='ritual'?S(db,`INSERT INTO muromachi_effect_targets(effect_id,user_id) SELECT ?,? WHERE ${GATE}`,nonce,user.id,...gateArgs):S(db,`INSERT INTO muromachi_effect_targets(effect_id,user_id) SELECT ?,u.id FROM users u JOIN player_saves ps ON ps.user_id=u.id WHERE ps.save_json IS NOT NULL AND u.id<>? AND ${ACTIVE} AND ${WARRIOR} AND ${GATE}`,nonce,user.id,...gateArgs));
 }else if(body.action==='subjugate')statements.push(S(db,`DELETE FROM court_vassals WHERE vassal_id=? AND ${GATE}`,target.id,...gateArgs),S(db,`INSERT INTO muromachi_subjects(target_id,lord_id,term_id,created_at,request_token) SELECT ?,?,?,?,? WHERE ${GATE} ON CONFLICT(target_id) DO UPDATE SET lord_id=excluded.lord_id,term_id=excluded.term_id,created_at=excluded.created_at,request_token=excluded.request_token`,target.id,user.id,body.termId,now,nonce,...gateArgs));
 const executed=await db.batch(statements),accepted=R(executed[0])[0]||await previous();
 if(!accepted)h.fail(409,'MUROMACHI_CHANGED','任命・対象・資源・儀式の状態が更新されました。最新の状態で確認してください。');
 return respond(accepted,!R(executed[0]).length);
}
export async function handleMuromachi(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 if(ctx.path==='/muromachi'&&ctx.method==='GET')return{ok:true,muromachi:await muromachiStatus(ctx)};
 if(ctx.path==='/muromachi/action'&&ctx.method==='POST')return act(ctx);
 ctx.helpers.fail(404,'NOT_FOUND','この室町殿の操作は見つかりません。');
}

// Real-time ten-minute effects retain history for offline income. Clock changes
// are recorded at their exact world-time boundary, including pauses/speed changes.
export async function attachMuromachiEffects(db,user,save,clock,context,h,now=Date.now()){
 if(!save?.state?.walking?.campaignId)return context;
 const anchor=Math.max(0,Math.floor(save.state.worldClock?.elapsedMs||0)),elapsed=Math.floor(clock.elapsedMs);
 const selection=`FROM muromachi_effects e JOIN muromachi_effect_targets t ON t.effect_id=e.id WHERE t.user_id=? AND e.start_elapsed_ms<=? AND e.end_elapsed_ms>? ORDER BY e.start_elapsed_ms,e.started_at,e.id LIMIT 10002`,selectionArgs=[user.id,elapsed,anchor];
 const effectRows=R(await S(db,'SELECT e.* '+selection,...selectionArgs).all());
 const fingerprint=JSON.stringify(effectRows.map(e=>[e.id,e.expires_at,e.end_elapsed_ms]));
 const guard={sql:"COALESCE((SELECT json_group_array(json_array(id,expires_at,end_elapsed_ms)) FROM (SELECT e.id,e.expires_at,e.end_elapsed_ms "+selection+")),'[]')=? AND EXISTS(SELECT 1 FROM world_clock WHERE id='world-v1' AND revision=?)",args:[...selectionArgs,fingerprint,clock.revision]};
 if(!effectRows.length)return{...context,guard:combine(context.guard,guard)};
 const truncated=effectRows.length>10001,through=truncated?Number(effectRows[10001].start_elapsed_ms):elapsed;
 const intervals=effectRows.slice(0,10001).map(e=>({kind:e.kind,startedAt:new Date(Number(e.started_at)).toISOString(),expiresAt:new Date(Number(e.expires_at)).toISOString(),startElapsedMs:Number(e.start_elapsed_ms),endElapsedMs:Number(e.end_elapsed_ms),multiplier:e.kind==='ritual'?1.5:.5})).filter(e=>e.endElapsedMs>e.startElapsedMs);
 if(!intervals.length)return{...context,guard:combine(context.guard,guard)};
 const timeline={version:1,asOfElapsedMs:through,serverNow:new Date(now).toISOString(),intervals},old=context.projection;
 const projection=old?JSON.parse(JSON.stringify(old)):{version:1,campaignId:save.state.walking.campaignId,revision:0,proof:'',asOfElapsedMs:elapsed,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]}};
 projection.asOfElapsedMs=Math.min(projection.asOfElapsedMs,through);
 const clip=windows=>windows.filter(window=>window.fromElapsedMs<=projection.asOfElapsedMs).map(window=>({...window,toElapsedMs:window.toElapsedMs===null||window.toElapsedMs>projection.asOfElapsedMs?null:window.toElapsedMs}));
 projection.accessWindows=clip(projection.accessWindows);if(projection.enhancementWindows)projection.enhancementWindows=clip(projection.enhancementWindows);
 projection.base.createdElapsedMs=Math.min(projection.base.createdElapsedMs,projection.asOfElapsedMs);
 if(projection.worldRules)projection.worldRules.points=projection.worldRules.points.filter(point=>point.effectiveElapsedMs<=projection.asOfElapsedMs);
 if(truncated)projection.hasMore=true;
 projection.muromachiEffects=timeline;projection.proof=await h.hash(JSON.stringify(['muromachi-economy-v1',user.id,old?.proof||'',intervals]));
 return{projection,guard:combine(context.guard,guard)};
}
