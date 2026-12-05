// The primary operator may reconnect the one current cloistered Emperor.
// This issues a normal one-use pairing code; it never moves a title or save.
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const R=result=>result?.results||[];
const KIND='cloistered-emperor';
const LIFETIME=10*60*1000;
const ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CHANGED='法皇または運営の登録状態が変わりました。復帰画面を開き直してください。';
const EXPIRED='この復帰コードは使用済みか、有効期限が切れています。主運営の画面で新しく発行してください。';
const encoder=new TextEncoder();

function primaryGuard(user,h){
 const access=h.accountCommitGuard(user);
 return{sql:`${access.sql} AND EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=?) AND NOT EXISTS(SELECT 1 FROM player_expulsions WHERE user_id=? AND pending=1)`,args:[...access.args,user.id,user.id]};
}
async function requirePrimary(ctx){
 const{db,user,helpers:h}=ctx;
 if(!user?.is_admin)h.fail(403,'PRIMARY_OPERATOR_REQUIRED','法皇の復帰コードは江戸城の主運営だけが発行できます。');
 const guard=primaryGuard(user,h);
 if(!await S(db,'SELECT 1 AS allowed WHERE '+guard.sql,...guard.args).first())h.fail(403,'PRIMARY_OPERATOR_REQUIRED','主運営の現在の登録状態を確認してください。');
 return guard;
}
function targetDto(row){return row?{id:row.user_id,name:row.name,title:'法皇',homeCastleName:'仙洞御所',hasCloudSave:!!row.has_cloud_save}:null;}
async function currentTarget(ctx){
 const{db}=ctx;
 // Never choose the first of ambiguous seats. The canonical view is shared
 // with retirement/ordination and covers both certified and interim reigns.
 const found=R(await S(db,`SELECT r.*,COALESCE(b.active,0) AS ban_active,COALESCE(b.revision,0) AS moderation_epoch,
  COALESCE(e.pending,0) AS expulsion_pending,COALESCE(e.revision,0) AS expulsion_epoch,
  EXISTS(SELECT 1 FROM player_saves p WHERE p.user_id=r.user_id AND p.save_json IS NOT NULL) AS has_cloud_save
  FROM court_retirement_holders r LEFT JOIN player_bans b ON b.user_id=r.user_id LEFT JOIN player_expulsions e ON e.user_id=r.user_id
  WHERE r.kind=? LIMIT 2`,KIND).all());
 if(found.length!==1)return null;
 const target=found[0],now=Date.now();
 return !target.ban_active&&!target.expulsion_pending&&target.retired_at<=now&&Number.isSafeInteger(target.ordained_at)&&target.ordained_at<=now&&['succession','interim'].includes(target.source)?target:null;
}
// All columns referenced below are server-owned immutable receipt fields. The
// same predicate gates issuance, retries and redemption, including BAN/unBAN
// and expulsion/readmission generations between those operations.
function receiptAuthoritySql(alias){
 return `EXISTS(SELECT 1 FROM settings s JOIN users a ON a.id=s.value WHERE s.key='adminUserId' AND a.id=${alias}.actor_id AND s.updated_at=${alias}.actor_admin_updated_at)
  AND EXISTS(SELECT 1 FROM users t WHERE t.id=${alias}.target_id)
  AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id IN (${alias}.actor_id,${alias}.target_id) AND b.active=1)
  AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id IN (${alias}.actor_id,${alias}.target_id) AND e.pending=1)
  AND COALESCE((SELECT revision FROM player_bans WHERE user_id=${alias}.actor_id),0)=${alias}.actor_moderation_epoch
  AND COALESCE((SELECT revision FROM player_expulsions WHERE user_id=${alias}.actor_id),0)=${alias}.actor_expulsion_epoch
  AND COALESCE((SELECT revision FROM player_bans WHERE user_id=${alias}.target_id),0)=${alias}.target_moderation_epoch
  AND COALESCE((SELECT revision FROM player_expulsions WHERE user_id=${alias}.target_id),0)=${alias}.target_expulsion_epoch
  AND (SELECT COUNT(*) FROM court_retirement_holders WHERE kind='cloistered-emperor')=1
  AND EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=${alias}.target_id AND r.kind='cloistered-emperor'
   AND r.succession_id=${alias}.succession_id AND r.source=${alias}.holder_source AND r.ordained_at=${alias}.ordained_at)`;
}
export function cloisteredRecoveryPairGuard(alias='pairing_codes'){
 return `(NOT EXISTS(SELECT 1 FROM cloistered_recovery_requests q WHERE q.code_hash=${alias}.code_hash)
  OR EXISTS(SELECT 1 FROM cloistered_recovery_requests q WHERE q.code_hash=${alias}.code_hash AND q.target_id=${alias}.user_id
   AND q.created_at=${alias}.created_at AND q.expires_at=${alias}.expires_at AND q.redeemed_at IS NULL AND ${receiptAuthoritySql('q')}))`;
}
export function cloisteredRecoveryRedemptionStatement(db,codeHash,tokenHash,now){
 // Only a session created by this exact redemption can mark its audit receipt.
 // The preceding insert and code deletion are in the same D1 transaction.
 return S(db,`UPDATE cloistered_recovery_requests SET redeemed_at=? WHERE code_hash=? AND redeemed_at IS NULL
  AND EXISTS(SELECT 1 FROM user_sessions s WHERE s.token_hash=? AND s.user_id=cloistered_recovery_requests.target_id AND s.created_at=?)`,now,codeHash,tokenHash,now);
}
async function recoveryCode(secret,receipt){
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const input=JSON.stringify(['sengoku:cloistered-recovery:v1',receipt.actor_id,receipt.request_id,receipt.target_id,receipt.succession_id,receipt.holder_source,receipt.ordained_at,receipt.actor_admin_updated_at,receipt.actor_moderation_epoch,receipt.actor_expulsion_epoch,receipt.target_moderation_epoch,receipt.target_expulsion_epoch]);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(input)));
 return Array.from(bytes.slice(0,12),value=>ALPHABET[value&31]).join('');
}
function input(raw,h){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!['requestId','confirmedPlayerId','confirmed'].includes(key))||raw.confirmed!==true||typeof raw.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw.requestId))h.fail(400,'INVALID_INPUT','表示された法皇を確認し、復帰コードの発行を選んでください。');
 return{requestId:raw.requestId.toLowerCase(),targetId:h.idField(raw.confirmedPlayerId,'確認した法皇の領主ID')};
}
async function result(ctx,receipt,target,idempotent){
 const{db,env,helpers:h}=ctx,now=Date.now();
 if(receipt.redeemed_at!==null||receipt.expires_at<=now)h.fail(410,'CLOISTERED_RECOVERY_EXPIRED',EXPIRED);
 const code=await recoveryCode(env.SENGOKU_ADMIN_KEY,receipt);
 if(await h.hash('pair:v1:'+code)!==receipt.code_hash)h.fail(410,'CLOISTERED_RECOVERY_EXPIRED',EXPIRED);
 const guard={sql:`EXISTS(SELECT 1 FROM cloistered_recovery_requests q JOIN pairing_codes p ON p.code_hash=q.code_hash
  WHERE q.actor_id=? AND q.request_id=? AND q.target_id=? AND q.redeemed_at IS NULL AND q.expires_at>? AND p.user_id=q.target_id
   AND p.created_at=q.created_at AND p.expires_at=q.expires_at AND ${receiptAuthoritySql('q')})`,args:[receipt.actor_id,receipt.request_id,receipt.target_id,now],code:'CLOISTERED_RECOVERY_CHANGED',message:CHANGED};
 if(!await S(db,'SELECT 1 AS allowed WHERE '+guard.sql,...guard.args).first()){
  const pair=await S(db,'SELECT 1 AS active FROM pairing_codes WHERE code_hash=? AND user_id=? AND expires_at>?',receipt.code_hash,receipt.target_id,now).first();
  h.fail(pair?409:410,pair?'CLOISTERED_RECOVERY_CHANGED':'CLOISTERED_RECOVERY_EXPIRED',pair?CHANGED:EXPIRED);
 }
 h.registerResponseGuard(guard);
 return{ok:true,target:targetDto(target),code,expiresAt:new Date(receipt.expires_at).toISOString(),serverNow:new Date(now).toISOString(),idempotent};
}
export async function handleCloisteredRecovery(ctx){
 const{db,env,user,request,method,url,helpers:h}=ctx;
 const primary=await requirePrimary(ctx);h.registerResponseGuard({...primary,code:'PRIMARY_OPERATOR_REQUIRED',message:'主運営の現在の登録状態を確認してください。'});
 if([...url.searchParams.keys()].length)h.fail(400,'INVALID_INPUT','法皇の復帰画面から操作してください。');
 if(!['GET','POST'].includes(method))h.fail(405,'METHOD_NOT_ALLOWED','この操作方法には対応していません。');
 const target=await currentTarget(ctx),secretReady=typeof env.SENGOKU_ADMIN_KEY==='string'&&env.SENGOKU_ADMIN_KEY.length>0;
 if(method==='GET')return{ok:true,target:targetDto(target),available:!!target&&secretReady,serverNow:new Date(Date.now()).toISOString()};
 const body=input(await h.readBody(request),h);
 if(!target||body.targetId!==target.user_id)h.fail(409,'CLOISTERED_RECOVERY_CHANGED',CHANGED);
 if(!secretReady)h.fail(503,'CLOISTERED_RECOVERY_UNAVAILABLE','法皇の復帰コードを現在発行できません。');
 await h.budget(db,'cloistered-recovery:'+user.id,5,LIFETIME,Date.now());
 const old=await S(db,'SELECT * FROM cloistered_recovery_requests WHERE actor_id=? AND request_id=?',user.id,body.requestId).first();
 if(old){if(old.target_id!==body.targetId)h.fail(409,'REQUEST_ID_REUSED','この受付番号は別の法皇の復帰に使用されています。');return result(ctx,old,target,true);}
 const admin=await S(db,"SELECT updated_at FROM settings WHERE key='adminUserId' AND value=?",user.id).first();
 if(!admin)h.fail(403,'PRIMARY_OPERATOR_REQUIRED','主運営の現在の登録状態を確認してください。');
 const now=Date.now(),nonce=crypto.randomUUID(),record={actor_id:user.id,request_id:body.requestId,target_id:target.user_id,
  succession_id:target.succession_id,holder_source:target.source,ordained_at:target.ordained_at,actor_admin_updated_at:admin.updated_at,
  actor_moderation_epoch:Number(user.moderation_epoch||0),actor_expulsion_epoch:Number(user.expulsion_epoch||0),
  target_moderation_epoch:Number(target.moderation_epoch||0),target_expulsion_epoch:Number(target.expulsion_epoch||0),
  created_at:now,expires_at:now+LIFETIME,commit_token:nonce};
 record.code_hash=await h.hash('pair:v1:'+await recoveryCode(env.SENGOKU_ADMIN_KEY,record));
 const columns=Object.keys(record),values=columns.map(key=>record[key]),candidate=columns.map(key=>'? AS '+key).join(','),gate='EXISTS(SELECT 1 FROM cloistered_recovery_requests q WHERE q.actor_id=? AND q.request_id=? AND q.commit_token=?)',gateArgs=[user.id,body.requestId,nonce];
 const committed=await db.batch([
  S(db,`INSERT INTO cloistered_recovery_requests(${columns.join(',')}) SELECT ${columns.map(key=>'q.'+key).join(',')} FROM (SELECT ${candidate}) q
   WHERE ${receiptAuthoritySql('q')} ON CONFLICT(actor_id,request_id) DO NOTHING`,...values),
  S(db,'DELETE FROM pairing_codes WHERE user_id=? AND '+gate,target.user_id,...gateArgs),
  S(db,`INSERT INTO pairing_codes(code_hash,user_id,created_at,expires_at) SELECT code_hash,target_id,created_at,expires_at FROM cloistered_recovery_requests
   WHERE actor_id=? AND request_id=? AND commit_token=?`,...gateArgs),
  S(db,'SELECT * FROM cloistered_recovery_requests WHERE actor_id=? AND request_id=?',user.id,body.requestId),
 ]);
 const receipt=R(committed[3])[0];
 if(!receipt)h.fail(409,'CLOISTERED_RECOVERY_CHANGED',CHANGED);
 if(receipt.target_id!==body.targetId)h.fail(409,'REQUEST_ID_REUSED','この受付番号は別の法皇の復帰に使用されています。');
 return result(ctx,receipt,target,receipt.commit_token!==nonce);
}
