import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {canOperate,operationGuard} from './operator-access.js';
import {isNabeshima} from './nabeshima.js';
import {totsukaExpirySql} from './totsuka.js';
import {applyBranchProgress} from './branches.js';
import {shogunateExpiresAt} from './shogunate-term.js';
import {withCourtEstateGuard} from './court-estate-guard.js';
import {allSql} from './sql-conditions.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=value=>value?.results||[];
const NAME='天下分け目の合戦',GOVERNMENT='天下分け目幕府';
const STATE='(SELECT revision FROM tenka_battle_state WHERE id=1)';
const GATE='EXISTS(SELECT 1 FROM tenka_battle_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const CASTLES=new Map(globalThis.SENGOKU_DATA.castles.map(c=>[c.id,c.name]));
const ACTIVE="u.id NOT GLOB 'system:deleted-player*' AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)";

// The inventory is read in one database snapshot. No per-player clock advance,
// save, upkeep charge or troop transfer is performed by a tournament read.
const INVENTORY=`SELECT u.id,u.name,u.clan,p.save_json,p.revision AS save_revision,p.updated_at AS save_updated_at,
 json_extract(p.save_json,'$.state.walking.campaignId') AS campaign_id,
 CASE WHEN u.id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'') THEN 1 ELSE 0 END AS is_admin,
 EXISTS(SELECT 1 FROM staff_members a WHERE a.user_id=u.id) AS is_staff,
 EXISTS(SELECT 1 FROM deputy_operator_state a WHERE a.user_id=u.id) AS is_deputy,
 EXISTS(SELECT 1 FROM secondary_operator_state a WHERE a.user_id=u.id) AS is_secondary_operator,
 EXISTS(SELECT 1 FROM court_retirement_holders a WHERE a.user_id=u.id AND a.source<>'secondary') AS is_sento,
 EXISTS(SELECT 1 FROM court_retirement_holders a WHERE a.user_id=u.id AND a.source<>'secondary' AND a.kind='cloistered-emperor') AS is_cloistered_emperor,
 EXISTS(SELECT 1 FROM muromachi_military_officers a WHERE a.user_id=u.id AND a.active=1) AS is_military_officer,
 ${totsukaExpirySql('u.id')} AS totsuka_expires_ms,
 COALESCE(x.vacant_troops,0) AS vacant_troops,COALESCE(x.trade_troops,0) AS trade_troops,COALESCE(x.alliance_troops,0) AS alliance_troops,
 (SELECT state_json FROM branch_states b WHERE b.actor_id=u.id AND b.campaign_id=json_extract(p.save_json,'$.state.walking.campaignId')) AS branch_json,
 (SELECT state_json FROM covert_states b WHERE b.actor_id=u.id AND b.campaign_id=json_extract(p.save_json,'$.state.walking.campaignId')) AS covert_json,
 (SELECT json_group_array(json_array(id,campaign_id,kind,troops,revision)) FROM
   (SELECT id,campaign_id,kind,troops,revision FROM battle_marches b WHERE b.actor_id=u.id AND b.status='marching' ORDER BY id)) AS marches_json
 FROM users u JOIN player_saves p ON p.user_id=u.id LEFT JOIN external_troop_current_counts x ON x.user_id=u.id WHERE ${ACTIVE}`;
const SIGNATURE_FIELDS=['id','name','clan','save_revision','save_updated_at','campaign_id','is_admin','is_staff','is_deputy','is_secondary_operator','is_sento','is_cloistered_emperor','is_military_officer','totsuka_expires_ms','vacant_troops','trade_troops','alliance_troops','branch_json','covert_json','marches_json'];
const SNAPSHOT=`SELECT inventory.*,json_array(${SIGNATURE_FIELDS.join(',')}) AS signature_json FROM (${INVENTORY}) inventory`;
const SIGNATURE=`(SELECT json_group_array(json(signature_json)) FROM (${SNAPSHOT} ORDER BY id))`;
const roles=row=>({isAdmin:!!row.is_admin,isStaff:!!row.is_staff,isDeputy:!!row.is_deputy,isSecondaryOperator:!!row.is_secondary_operator,isSento:!!row.is_sento,isCloisteredEmperor:!!row.is_cloistered_emperor,isMilitaryOfficer:!!row.is_military_officer,isNabeshima:isNabeshima(row),totsukaExpiresElapsedMs:row.totsuka_expires_ms==null?null:Number(row.totsuka_expires_ms)});
const byMilitaryPower=(a,b)=>b.militaryPower-a.militaryPower||(a.playerId<b.playerId?-1:a.playerId>b.playerId?1:0);

function heldDurability(game){
 // Use the same remaining HP as the game. A read never pays for pending
 // repairs, advances the world clock or changes anyone's saved defenses.
 const owned=new Set(game.ownedCastleIds().filter(id=>id!=='kyoto_gosho'));
 let total=0;
 for(const id of owned)total+=game.castle(id).durability.current;
 const elapsedMs=game.state.worldClock?.elapsedMs??game.state.turn*60000+(game.state.realtime?.elapsed||0)*1000;
 for(const branch of game.state.branches){
  if(!owned.has(branch.parentCastleId)||branch.level<=0||branch.fallen||branch.retreating)continue;
  total+=GameEngine.durabilityView(branch.durability,{castleId:branch.parentCastleId,level:branch.level,branch:true,elapsedMs,recoveryMode:'paid'}).current;
 }
 return total;
}

function participant(row,diagnostic=null){
 const stage=value=>{if(diagnostic)diagnostic.stage=value;};
 const reject=reason=>{if(diagnostic)diagnostic.reason=reason;return null;};
 // Current operations staff administer the tournament but never enter it.
 // These flags come from the authoritative role tables, not the saved game.
 stage('roles');
 if(row.is_admin||row.is_deputy||row.is_secondary_operator||row.is_staff)return reject('operator_role');
 stage('parse_save');const save=JSON.parse(row.save_json);
 stage('campaign');const campaign=save.state.walking.campaignId,role=roles(row);
 const elapsed=Math.max(0,Math.floor(save.state.worldClock?.elapsedMs??save.state.turn*60000+(save.state.realtime?.elapsed||0)*1000));
 stage('branch_state');
 applyBranchProgress(save,row.branch_json?JSON.parse(row.branch_json):{branches:[],jobs:[]},{elapsedMs:elapsed},role);
 stage('covert_state');
 save.state.covert=GameEngine.normalizeCovertState(row.covert_json?JSON.parse(row.covert_json):undefined,campaign);
 stage('load_game');
 const game=GameEngine.fromSave(save,GAME_OFFICERS,role);
 stage('game_state');if(game.state.gameOver)return reject('game_over');
 stage('parse_marches');
 const marches=JSON.parse(row.marches_json||'[]');
 // An old campaign's pending march must be synchronized before this owner can
 // enter. Rally markers describe everyone's army, so only own escrow counts.
 stage('march_campaign');if(marches.some(m=>m[1]!==campaign))return reject('old_campaign_march');
 stage('troop_total');
 const ids=new Set(marches.map(m=>m[0])),local=GameEngine.activeMarches(game.state).filter(m=>m.authority!=='server'&&m.kind!=='rally'&&!ids.has(m.id)).reduce((n,m)=>n+m.troops,0);
 const canonical=marches.filter(m=>m[2]!=='rally').reduce((n,m)=>n+Number(m[3]),0);
 const totalTroops=game.maintenance().totalTroops-game.reservedTroops()+local+canonical+Number(row.vacant_troops)+Number(row.trade_troops)+Number(row.alliance_troops);
 if(diagnostic&&Number.isFinite(totalTroops))diagnostic.totalTroops=totalTroops;
 if(!Number.isSafeInteger(totalTroops)||totalTroops<0)return reject('invalid_total');
 stage('durability_total');
 const totalDurability=heldDurability(game),militaryPower=totalTroops+totalDurability;
 if(diagnostic){if(Number.isFinite(totalDurability))diagnostic.totalDurability=totalDurability;if(Number.isFinite(militaryPower))diagnostic.militaryPower=militaryPower;}
 if(!Number.isSafeInteger(totalDurability)||totalDurability<0||!Number.isSafeInteger(militaryPower)||militaryPower<=0)return reject('invalid_total');
 stage('home');
 const baseId=game.state.home,baseName=CASTLES.get(baseId);
 if(!baseName)return reject('unknown_home');
 if(diagnostic){diagnostic.status='eligible';delete diagnostic.stage;}
 return{playerId:row.id,name:row.name,totalTroops,totalDurability,militaryPower,baseId,baseName,game,row};
}

async function inventory(db,{diagnostics=false}={}){
 const [players,state]=await db.batch([S(db,SNAPSHOT+' ORDER BY id'),S(db,'SELECT '+STATE+' AS revision')]);
 const rows=R(players),signature=JSON.stringify(rows.map(row=>JSON.parse(row.signature_json))),ranking=[],details=diagnostics?[]:null;
 for(const row of rows){
  const diagnostic=details?{playerId:row.id,status:'excluded',rank:null}:null;if(details)details.push(diagnostic);
  // Legacy/corrupt saves are not silently used as armies. They remain in the
  // admission signature, so fixing one invalidates every prepared tournament.
  try{const p=participant(row,diagnostic);if(p){ranking.push(p);ranking.sort(byMilitaryPower);if(ranking.length>10)ranking.pop();}}catch(error){
   if(diagnostic){diagnostic.reason='invalid_save';diagnostic.errorType=['Error','TypeError','RangeError','SyntaxError','ReferenceError','URIError','EvalError'].includes(error?.name)?error.name:'UnknownError';}
  }
 }
 if(details)details.filter(row=>row.status==='eligible').sort(byMilitaryPower).forEach((row,index)=>{row.rank=index+1;row.status=row.rank<=10?'ranked':'outside_top10';});
 return{signature,revision:Number(R(state)[0].revision),ranking,...(details?{diagnostics:details}:{})};
}
// The reviewed token contains only visible ranking content. A normal resource
// sync does not invalidate it; the admission CAS below still checks the exact
// newly read save revisions and every authority source at commit time.
const tokenFor=(h,snapshot)=>h.hash(JSON.stringify(['tenka-battle-v2',snapshot.revision,snapshot.ranking.map(p=>[p.playerId,p.name,p.totalTroops,p.totalDurability,p.militaryPower,p.baseId])]));
const rankingDto=ranking=>ranking.map(({game,row,...person},index)=>({rank:index+1,...person}));

async function view(ctx,{registerGuard=true}={}){
 const {db,user,helpers:h}=ctx,current=await h.getUser(db,user.id),canManage=canOperate(current),now=Date.now();
 const history=R(await S(db,'SELECT result_json FROM tenka_battle_events ORDER BY created_at DESC,rowid DESC LIMIT 10').all()).map(r=>JSON.parse(r.result_json));
 let ranking=[],rankingToken=null;
 if(canManage){
  const diagnostics=registerGuard&&ctx.method==='GET'&&ctx.path==='/tenka-battle',snapshot=await inventory(db,{diagnostics});
  ranking=rankingDto(snapshot.ranking);rankingToken=await tokenFor(h,snapshot);
  if(registerGuard)h.registerResponseGuard?.({...operationGuard(current),code:'OPERATOR_REQUIRED',message:'運営権限が変わりました。画面を更新してください。'});
  // Private operational logs contain fixed diagnostic fields, never names,
  // saved gameplay, credentials or arbitrary exception text. Logging cannot
  // change admission or prevent a successful read if the sink is unavailable.
  if(diagnostics)try{console.info(JSON.stringify({event:'tenka-ranking-diagnostics',revision:snapshot.revision,players:snapshot.diagnostics}));}catch{}
 }
 return{version:2,serverNow:now,canManage,rankingToken,ranking,latest:history[0]||null,history};
}

async function prior(db,actorId,requestId,digest,h){
 const row=await S(db,'SELECT * FROM tenka_battle_requests WHERE actor_id=? AND request_id=?',actorId,requestId).first();
 if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の合戦に使用されています。');
 return row;
}
async function response(ctx,row,idempotent){
 const event=await S(ctx.db,'SELECT result_json FROM tenka_battle_events WHERE id=?',row.event_id).first();
 return{ok:true,idempotent,receipt:JSON.parse(row.result_json),event:event?JSON.parse(event.result_json):null,tenkaBattle:await view(ctx,{registerGuard:false})};
}

export function resolveTenkaTournament(participants,random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296){
 if(participants.length!==4||new Set(participants.map(p=>p.playerId)).size!==4)throw Error('Four distinct participants are required');
 const matches=[];
 const fight=(id,round,a,b)=>{
  const aRoll=random(),bRoll=random();
  if(![aRoll,bRoll].every(n=>Number.isFinite(n)&&n>=0&&n<1))throw Error('Invalid tournament roll');
  const aPower=Math.max(1,Math.round(a.combatPower*(.85+.30*aRoll))),bPower=Math.max(1,Math.round(b.combatPower*(.85+.30*bRoll)));
  const winner=aPower>bPower||aPower===bPower&&a.seed<b.seed?a:b,loser=winner===a?b:a;
  matches.push({id,round,aId:a.playerId,bId:b.playerId,winnerId:winner.playerId,aPower,bPower});return{winner,loser};
 };
 const first=fight('semi-1','semifinal',participants[0],participants[3]),second=fight('semi-2','semifinal',participants[1],participants[2]);
 const final=fight('final','final',first.winner,second.winner),third=fight('third','third',first.loser,second.loser);
 const standings=[final.winner,final.loser,third.winner,third.loser].map((p,i)=>({rank:i+1,playerId:p.playerId,name:p.name,baseId:p.baseId,baseName:p.baseName}));
 return{matches,standings};
}

async function start(ctx){
 const {db,user,helpers:h}=ctx,raw=await h.readBody(ctx.request);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['requestId','rankingToken'].includes(k))||typeof raw.rankingToken!=='string'||!/^[a-f0-9]{64}$/.test(raw.rankingToken))h.fail(400,'INVALID_INPUT','最新の軍事力順位と操作番号を確認してください。');
 const requestId=h.idField(raw.requestId,'操作番号'),digest=await h.hash(JSON.stringify(['tenka-battle-start-v1',raw.rankingToken]));
 const previous=await prior(db,user.id,requestId,digest,h);if(previous)return response(ctx,previous,true);
 const current=await h.getUser(db,user.id);if(!canOperate(current))h.fail(403,'OPERATOR_REQUIRED','天下分け目の合戦を開催できるのは運営権限者だけです。');
 const snapshot=await inventory(db);
 if(raw.rankingToken!==await tokenFor(h,snapshot))h.fail(409,'TENKA_RANKING_CHANGED','軍事力順位または開催履歴が変わりました。最新の上位4名を確認してください。');
 if(snapshot.ranking.length<4)h.fail(409,'TENKA_PLAYERS_REQUIRED','合戦を開催するには、運営陣を除き、クラウドへ保存済みの兵または拠点耐久を持つ領主が4名必要です。');
 const now=Date.now(),clock=await h.getWorldClock(db,now),chosen=snapshot.ranking.slice(0,4),participants=[],guards=[];
 for(const [i,p]of chosen.entries()){
  let game=p.game;
  if(h.courtEstateContext){
   const owner=await h.getUser(db,p.playerId),save=JSON.parse(game.exportSave()),estate=await h.courtEstateContext(db,owner,save,clock,now);
   guards.push(estate.guard);
   game=GameEngine.fromSave(save,GAME_OFFICERS,{...roles(p.row),courtEstateProjection:estate.projection});
  }
  const profile={...game.state,officerHealth:GameEngine.projectOfficerHealth(game.state,clock.elapsedMs),kugeMultiplier:game.isSecondaryOperator?2:1,palaceCombatEffects:game.courtEstateCombatEffects(clock.elapsedMs)};
  const multiplier=(p.row.is_military_officer?1.5:1)*(game.isSecondaryOperator?1:game.totsukaTroopMultiplier(clock.elapsedMs));
  const troopPower=p.totalTroops===0?0:h.fieldAttackPower(p.totalTroops,profile,1,multiplier),combatPower=troopPower+p.totalDurability;
  if(!Number.isSafeInteger(combatPower)||combatPower<1)h.fail(409,'TENKA_RANKING_CHANGED','合戦に参加する軍勢を再確認してください。');
  participants.push({seed:i+1,playerId:p.playerId,name:p.name,totalTroops:p.totalTroops,totalDurability:p.totalDurability,militaryPower:p.militaryPower,combatPower,baseId:p.baseId,baseName:p.baseName});
 }
 await h.budget(db,'tenka-battle:'+user.id,12,60000,now);
 const id='tb_'+crypto.randomUUID().replaceAll('-',''),governmentId='sg_'+crypto.randomUUID().replaceAll('-',''),commitToken=crypto.randomUUID(),at=Date.now();
 const {matches,standings}=resolveTenkaTournament(participants),winnerId=standings[0].playerId;
 const event={id,name:NAME,scoringVersion:2,createdAt:at,winnerId,governmentId,governmentName:GOVERNMENT,expiresAt:shogunateExpiresAt(at),participants,matches,standings};
 const receipt={eventId:id,requestId,winnerId,governmentId},gateArgs=[user.id,requestId,commitToken],account=h.accountCommitGuard(current),operator=operationGuard(current);
 // Pack each independent court proof once. Nesting the entire previous guard
 // four times exceeds D1's expression-depth limit despite having few binds.
 const proofs=[account,operator,{sql:STATE+'=?',args:[snapshot.revision]},{sql:SIGNATURE+'=?',args:[snapshot.signature]},
  {sql:'EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)',args:[clock.id,clock.revision]},
  ...guards.map(contextGuard=>withCourtEstateGuard({sql:'1=1',args:[]},{guard:contextGuard}))];
 const guard={sql:allSql(proofs.map(proof=>proof.sql)),args:proofs.flatMap(proof=>proof.args)};
 const statements=[S(db,`INSERT INTO tenka_battle_requests(actor_id,request_id,event_id,request_hash,commit_token,result_json,created_at)
  SELECT ?,?,?,?,?,?,? WHERE ${guard.sql} ON CONFLICT(actor_id,request_id) DO NOTHING`,user.id,requestId,id,digest,commitToken,JSON.stringify(receipt),at,...guard.args),
  S(db,`UPDATE tenka_battle_state SET revision=revision+1 WHERE id=1 AND ${GATE}`,...gateArgs),
  S(db,`INSERT INTO tenka_battle_events(id,creator_id,government_id,created_at,result_json) SELECT ?,?,?,?,? WHERE ${GATE}`,id,user.id,governmentId,at,JSON.stringify(event),...gateArgs),
  S(db,`DELETE FROM shogunate_gosanke_members WHERE user_id IN(SELECT value FROM json_each(?)) AND ${GATE}`,JSON.stringify(chosen.map(p=>p.playerId)),...gateArgs),
  S(db,`INSERT INTO shogunate_rights(id,user_id,source_type,source_id,title,battle_id,earned_at,opened_at,government_name,opened_request_id)
   SELECT ?,?,'event',?,?,NULL,?,?,?,? WHERE ${GATE}`,governmentId,winnerId,id,NAME+' 優勝',at,at,GOVERNMENT,requestId,...gateArgs)];
 for(const p of participants)statements.push(S(db,`INSERT INTO tenka_battle_participants(event_id,user_id,seed,rank) SELECT ?,?,?,? WHERE ${GATE}`,id,p.playerId,p.seed,standings.find(s=>s.playerId===p.playerId).rank,...gateArgs));
 await db.batch(statements);
 const accepted=await prior(db,user.id,requestId,digest,h);
 if(!accepted)h.fail(409,'TENKA_RANKING_CHANGED','開催前に軍勢・運営権限・合戦履歴が変わりました。最新の順位を確認してください。');
 return response(ctx,accepted,accepted.commit_token!==commitToken);
}

export async function handleTenkaBattle(ctx){
 const {db,user,path,method,url,helpers:h}=ctx;await h.requireAccountAccess(db,user);
 if(url.searchParams.size)h.fail(400,'INVALID_INPUT','合戦の取得条件を確認してください。');
 if(path==='/tenka-battle'&&method==='GET')return{ok:true,tenkaBattle:await view(ctx)};
 if(path==='/tenka-battle/start'&&method==='POST')return start(ctx);
 h.fail(404,'NOT_FOUND','天下分け目の合戦の操作が見つかりません。');
}
