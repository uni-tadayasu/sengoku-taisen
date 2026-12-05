import {activeShogunateSql,shogunateExpiresAt} from './shogunate-term.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {isNabeshima} from './nabeshima.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=value=>value?.results||[];
export const GOSANKE_HOUSES=Object.freeze({owari:'尾張徳川家',kii:'紀伊徳川家',mito:'水戸徳川家'});
const rightId=value=>typeof value==='string'&&/^sg_[a-f0-9]{32}$/.test(value);
const activePlayer=alias=>`${alias}.id NOT GLOB 'system:deleted-player*' AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=${alias}.id AND b.active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=${alias}.id AND e.pending=1)`;
const latest=alias=>`NOT EXISTS(SELECT 1 FROM shogunate_rights newer WHERE newer.user_id=${alias}.user_id AND (newer.opened_at>${alias}.opened_at OR (newer.opened_at=${alias}.opened_at AND newer.id>${alias}.id)))`;
const activeGovernment=alias=>`${activeShogunateSql(alias)} AND ${latest(alias)} AND EXISTS(SELECT 1 FROM users owner WHERE owner.id=${alias}.user_id AND ${activePlayer('owner')})`;
const revisionSql='COALESCE((SELECT revision FROM shogunate_gosanke_rosters WHERE government_id=?),0)';
const receiptGate='EXISTS(SELECT 1 FROM shogunate_gosanke_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const castleNames=new Map(globalThis.SENGOKU_DATA.castles.map(c=>[c.id,c.name]));
const eventEligibility=target=>`(NOT EXISTS(SELECT 1 FROM tenka_battle_events e WHERE e.government_id=?) OR EXISTS(SELECT 1 FROM tenka_battle_events e JOIN tenka_battle_participants p ON p.event_id=e.id WHERE e.government_id=? AND p.user_id=${target} AND p.rank BETWEEN 2 AND 4))`;

async function playerBase(ctx,playerId){
 const {db,helpers:h}=ctx,[user,row]=await Promise.all([h.getUser(db,playerId),S(db,'SELECT save_json FROM player_saves WHERE user_id=?',playerId).first()]);
 let baseId=null;
 if(user&&row)try{
  const game=GameEngine.fromSave(JSON.parse(row.save_json),GAME_OFFICERS,{isAdmin:!!user.is_admin,isStaff:!!user.is_staff,isDeputy:!!user.is_deputy,isSecondaryOperator:!!user.is_secondary_operator,isSento:!!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor,isNabeshima:isNabeshima(user)});
  baseId=game.state.home;
 }catch{}
 const baseName=castleNames.get(baseId)||'本拠未登録';
 return{baseId:castleNames.has(baseId)?baseId:null,baseName,title:'御三家・'+baseName};
}

export function gosankeGovernmentDto(row){
  return row?{id:row.id,name:row.government_name,ownerId:row.user_id,ownerName:row.owner_name,openedAt:Number(row.opened_at),expiresAt:shogunateExpiresAt(row.opened_at)}:null;
}

export async function accessibleShogunates(db,userId,now){
  return rows(await S(db,`SELECT r.*,owner.name AS owner_name,m.house,m.term_id FROM shogunate_rights r
    JOIN users owner ON owner.id=r.user_id
    LEFT JOIN shogunate_gosanke_members m ON m.government_id=r.id AND m.user_id=?
    WHERE (r.user_id=? OR m.user_id IS NOT NULL) AND ${activeGovernment('r')}
    ORDER BY CASE WHEN r.user_id=? THEN 0 ELSE 1 END,r.opened_at DESC,r.id DESC LIMIT 3`,userId,userId,now,now,userId).all());
}

export async function readShogunateAccess(ctx,governmentId=null){
  const {db,user,now,helpers:h}=ctx;
  if(governmentId!=null&&!rightId(governmentId))h.fail(400,'INVALID_INPUT','幕府の識別子を確認してください。');
  const governments=await accessibleShogunates(db,user.id,now),government=governmentId?governments.find(g=>g.id===governmentId):governments[0];
  if(!government)return null;
  const event=await S(db,'SELECT id FROM tenka_battle_events WHERE government_id=?',government.id).first(),shogun=government.user_id===user.id;
  const details=!shogun&&event?await playerBase(ctx,user.id):{title:shogun?'征夷大将軍':'御三家・'+GOSANKE_HOUSES[government.house]};
  return{government,governments,role:shogun?'shogun':'gosanke',house:shogun?null:government.house,membershipTerm:shogun?null:government.term_id,eligibilityEventId:event?.id||null,...details};
}

// The exact opening and appointment term are checked inside every write batch.
// Reappointment cannot revive an older request that was prepared before dismissal.
export function shogunateAccessGuard(access,actorId,now){
  const g=access.government;
  const sql=`EXISTS(SELECT 1 FROM shogunate_rights r WHERE r.id=? AND r.user_id=? AND r.opened_at=? AND ${activeGovernment('r')})`;
  const args=[g.id,g.user_id,Number(g.opened_at),now,now];
  if(access.role==='shogun')return{sql:sql+' AND ?=?',args:[...args,actorId,g.user_id]};
  return{sql:sql+' AND EXISTS(SELECT 1 FROM shogunate_gosanke_members m WHERE m.government_id=? AND m.user_id=? AND m.house=? AND m.term_id=?)',args:[...args,g.id,actorId,access.house,access.membershipTerm]};
}

export function gosankeCanAct(access,kind,targetId){
  return access?.role==='shogun'||access?.role==='gosanke'&&(kind==='project'||kind==='duty'&&['relief','inspection'].includes(targetId));
}

const unavailable=(now,governments=[])=>({version:1,available:false,reason:'現実時間で15日間の開府中に、将軍または任命された御三家が利用できます。',serverNow:now,government:null,governments,role:null,house:null,revision:0,members:[],candidates:[],nextCursor:null});

async function view(ctx,{governmentId=null,query='',cursor='',registerGuard=true}={}){
  const {db,user,helpers:h,now}=ctx,access=await readShogunateAccess(ctx,governmentId);
  if(!access)return unavailable(now,(await accessibleShogunates(db,user.id,now)).map(gosankeGovernmentDto));
  const g=access.government,statements=[
    S(db,'SELECT '+revisionSql+' AS revision',g.id),
    S(db,`SELECT m.house,m.user_id AS playerId,u.name,m.appointed_at AS appointedAt FROM shogunate_gosanke_members m JOIN users u ON u.id=m.user_id WHERE m.government_id=? AND ${activePlayer('u')} ORDER BY CASE m.house WHEN 'owari' THEN 0 WHEN 'kii' THEN 1 ELSE 2 END`,g.id)
  ];
  if(access.role==='shogun')statements.push(S(db,`SELECT u.id,u.name FROM users u WHERE u.id<>? AND u.id>? AND ${activePlayer('u')}
    AND (instr(lower(u.name),lower(?))>0 OR instr(lower(u.id),lower(?))>0)
    AND NOT EXISTS(SELECT 1 FROM shogunate_gosanke_members m JOIN shogunate_rights r ON r.id=m.government_id WHERE m.user_id=u.id AND ${activeGovernment('r')})
    AND ${eventEligibility('u.id')}
    ORDER BY u.id LIMIT 51`,user.id,cursor,query,query,now,now,g.id,g.id));
  const [state,members,candidates]=await db.batch(statements),found=rows(candidates),page=found.slice(0,50);
  const memberRows=rows(members).map(m=>({...m,title:GOSANKE_HOUSES[m.house]}));
  if(access.eligibilityEventId){
    for(const person of memberRows)Object.assign(person,await playerBase(ctx,person.playerId));
    for(const person of page)Object.assign(person,await playerBase(ctx,person.id));
  }
  if(registerGuard){const guard=shogunateAccessGuard(access,user.id,now);h.registerResponseGuard?.({...guard,code:'GOSANKE_CHANGED',message:'幕府または御三家の資格が変わりました。最新の名簿を確認してください。'});}
  return{version:1,available:true,reason:null,serverNow:now,government:gosankeGovernmentDto(g),governments:access.governments.map(gosankeGovernmentDto),role:access.role,house:access.house,title:access.title,candidateSource:access.eligibilityEventId?'tenka-battle':'players',eligibilityEventId:access.eligibilityEventId,revision:Number(rows(state)[0].revision),members:memberRows,candidates:page,nextCursor:found.length>50?page.at(-1).id:null};
}

async function receipt(db,actorId,requestId,digest,h){
  const row=await S(db,'SELECT * FROM shogunate_gosanke_requests WHERE actor_id=? AND request_id=?',actorId,requestId).first();
  if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の任免に使用されています。');
  return row;
}

async function response(ctx,row,idempotent,requestedTargetId){
  // Store the paired targetName field so account deletion can anonymize it.
  const {targetName,...result}=JSON.parse(row.result_json);result.name=targetName||'';
  // The persisted hash has already proved this exact request body. Echo its
  // known target ID to recover a pending reply after deletion, without storing
  // that original ID or reviving the target's anonymized display name.
  if(result.targetPlayerId?.startsWith('system:deleted-player:'))result.targetPlayerId=requestedTargetId;
  return{ok:true,idempotent,receipt:result,gosanke:await view({...ctx,now:Date.now()},{governmentId:result.governmentId,registerGuard:false})};
}

async function mutate(ctx,action){
  const {db,user,helpers:h}=ctx,raw=await h.readBody(ctx.request),keys=['governmentId','house','targetPlayerId','expectedRevision','requestId'];
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!keys.includes(k))||!rightId(raw.governmentId)||!Object.hasOwn(GOSANKE_HOUSES,raw.house)||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)h.fail(400,'INVALID_INPUT','幕府・御三家・名簿の更新番号を確認してください。');
  const governmentId=raw.governmentId,house=raw.house,targetId=h.idField(raw.targetPlayerId,'任免する領主'),requestId=h.idField(raw.requestId,'操作番号');
  const digest=await h.hash(JSON.stringify([action,governmentId,house,targetId,raw.expectedRevision]));
  const prior=await receipt(db,user.id,requestId,digest,h);if(prior)return response(ctx,prior,true,targetId);
  const now=Date.now(),access=await readShogunateAccess({...ctx,now},governmentId);
  if(!access)h.fail(409,'SHOGUNATE_REQUIRED','開府中の幕府を選んでください。');
  if(access.role!=='shogun')h.fail(403,'GOSANKE_REQUIRED','御三家を任命・解任できるのは、この幕府の将軍だけです。');
  if(targetId===user.id)h.fail(400,'INVALID_TARGET','将軍本人以外の領主を選んでください。');
  const [state,roster,target,existing]=await db.batch([
    S(db,'SELECT '+revisionSql+' AS revision',governmentId),
    S(db,'SELECT * FROM shogunate_gosanke_members WHERE government_id=?',governmentId),
    S(db,`SELECT u.id,u.name FROM users u WHERE u.id=? AND ${activePlayer('u')}`,targetId),
    S(db,`SELECT m.government_id FROM shogunate_gosanke_members m JOIN shogunate_rights r ON r.id=m.government_id WHERE m.user_id=? AND ${activeGovernment('r')}`,targetId,now,now)
  ]);
  if(Number(rows(state)[0].revision)!==raw.expectedRevision)h.fail(409,'GOSANKE_CHANGED','御三家の名簿が変わりました。最新の一覧を確認してください。');
  const current=rows(roster).find(m=>m.house===house),person=rows(target)[0];
  if(action==='appoint'){
    if(!person)h.fail(404,'PLAYER_NOT_FOUND','任命できる領主が見つかりません。');
    if(access.eligibilityEventId&&!await S(db,'SELECT 1 FROM tenka_battle_participants WHERE event_id=? AND user_id=? AND rank BETWEEN 2 AND 4',access.eligibilityEventId,targetId).first())h.fail(403,'TENKA_CANDIDATE_REQUIRED','この幕府の御三家は、天下分け目の合戦で2位・3位・4位になった領主から任命してください。');
    if(current)h.fail(409,'GOSANKE_OCCUPIED','この家は任命済みです。先に現在の領主を解任してください。');
    if(rows(existing).length)h.fail(409,'GOSANKE_ALREADY_APPOINTED','この領主は開府中の幕府で御三家に任命されています。');
  }else if(!current||current.user_id!==targetId)h.fail(409,'GOSANKE_CHANGED','解任する領主が変わりました。最新の一覧を確認してください。');
  await h.budget(db,'shogunate-gosanke:'+user.id,90,60000,now);
  const commitAt=Date.now(),guard=shogunateAccessGuard(access,user.id,commitAt),account=h.accountCommitGuard(user),token=crypto.randomUUID(),args=[user.id,requestId,token];
  const result={id:requestId,action,governmentId,house,targetPlayerId:targetId,targetName:person?.name||'',at:commitAt};
  const seat=action==='appoint'?'NOT EXISTS(SELECT 1 FROM shogunate_gosanke_members WHERE government_id=? AND house=?)':'EXISTS(SELECT 1 FROM shogunate_gosanke_members WHERE government_id=? AND house=? AND user_id=? AND term_id=?)';
  const extra=action==='appoint'?` AND EXISTS(SELECT 1 FROM users u WHERE u.id=? AND ${activePlayer('u')}) AND NOT EXISTS(SELECT 1 FROM shogunate_gosanke_members m JOIN shogunate_rights r ON r.id=m.government_id WHERE m.user_id=? AND ${activeGovernment('r')}) AND ${eventEligibility('?')}`:'';
  const statements=[S(db,`INSERT INTO shogunate_gosanke_requests(actor_id,request_id,government_id,action,request_hash,result_json,commit_token,created_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${account.sql} AND ${guard.sql} AND ${revisionSql}=? AND ${seat}${extra}
    ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING request_id`,user.id,requestId,governmentId,action,digest,JSON.stringify(result),token,commitAt,...account.args,...guard.args,governmentId,raw.expectedRevision,governmentId,house,...(action==='appoint'?[targetId,targetId,commitAt,commitAt,governmentId,governmentId,targetId]:[targetId,current.term_id]))];
  if(action==='appoint'){
    // An expired appointment stays as history until this exact, guarded new
    // appointment replaces it. Active memberships were excluded above.
    statements.push(S(db,`DELETE FROM shogunate_gosanke_members WHERE user_id=? AND ${receiptGate}`,targetId,...args));
    statements.push(S(db,`INSERT INTO shogunate_gosanke_members(government_id,house,user_id,appointed_at,term_id) SELECT ?,?,?,?,? WHERE ${receiptGate}`,governmentId,house,targetId,commitAt,crypto.randomUUID(),...args));
  }else statements.push(S(db,`DELETE FROM shogunate_gosanke_members WHERE government_id=? AND house=? AND user_id=? AND term_id=? AND ${receiptGate}`,governmentId,house,targetId,current.term_id,...args));
  await db.batch(statements);
  const accepted=await receipt(db,user.id,requestId,digest,h);if(!accepted)h.fail(409,'GOSANKE_CHANGED','幕府・名簿・対象領主の資格が変わりました。最新の一覧を確認してください。');
  return response(ctx,accepted,accepted.commit_token!==token,targetId);
}

export async function handleShogunateGosanke(ctx){
  const {db,user,path,method,url,helpers:h}=ctx;await h.requireAccountAccess(db,user);
  if(path==='/shogunate/gosanke'&&method==='GET'){
    const params=url.searchParams;
    if([...params.keys()].some(k=>!['governmentId','q','cursor'].includes(k)||params.getAll(k).length!==1))h.fail(400,'INVALID_INPUT','御三家の検索条件を確認してください。');
    const query=(params.get('q')||'').trim(),cursor=params.get('cursor')||'';
    if(query.length>80)h.fail(400,'INVALID_INPUT','検索語は80文字以内にしてください。');
    if(cursor)h.idField(cursor,'次の候補');
    return{ok:true,gosanke:await view(ctx,{governmentId:params.get('governmentId'),query,cursor})};
  }
  if(method==='POST'&&path==='/shogunate/gosanke/appoint')return mutate(ctx,'appoint');
  if(method==='POST'&&path==='/shogunate/gosanke/dismiss')return mutate(ctx,'dismiss');
  h.fail(404,'NOT_FOUND','御三家の操作が見つかりません。');
}
