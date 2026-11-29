// Names locate a player once. Every accepted instruction is then bound to the
// immutable account ID and the reviewed identity, never to a reusable name.
import {playerNameKey} from './player-names.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const ACTIVE=`NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)`;
const SELECT=`SELECT u.id,u.name,u.name_key,
 COALESCE((SELECT revision FROM player_bans b WHERE b.user_id=u.id),0) AS moderation_revision,
 COALESCE((SELECT revision FROM player_expulsions e WHERE e.user_id=u.id),0) AS expulsion_revision,(${ACTIVE}) AS available
 FROM users u`;
export const ruleTargetDto=target=>target?{id:target.id,name:target.name}:null;
export const ruleScope=target=>({scope:target?'player':'all-bases',target:ruleTargetDto(target),scopeLabel:target?target.name+'の全拠点':'全領主の全拠点'});
export async function resolveRuleTarget(db,id,name,h){
 if(!id&&!name)return null;
 const target=await S(db,SELECT+' WHERE '+(id?'u.id=?':'u.name_key=?')+' AND '+ACTIVE,id||playerNameKey(name)).first();
 if(!target)h.fail(409,'INSEI_TARGET_UNAVAILABLE','対象のプレイヤーを確認できません。現在の領主名で検索し、相手を選び直してください。');
 if(name&&playerNameKey(name)!==playerNameKey(target.name))h.fail(409,'INSEI_TARGET_CHANGED','選んだプレイヤーと文章で指定した領主名が一致しません。対象と文章を確認してください。');
 return target;
}
export async function requireReviewedRuleTarget(db,target,h){
 if(!target)return null;
 const current=await resolveRuleTarget(db,target.id,null,h);
 if(current.name!==target.name)h.fail(409,'INSEI_TARGET_CHANGED','対象の領主名が変更されました。最新の相手を確認して院政AIで要約し直してください。');
 return current;
}
export async function receiptRuleTarget(db,target){
 // Receipt recovery remains possible after moderation. This read authorizes
 // no new instruction, and exposes only the account's public name and ID.
 return await S(db,SELECT+' WHERE u.id=?',target.id).first()||{...target,available:0};
}
export function ruleTargetGuard(target){
 if(!target)return{sql:'1=1',args:[]};
 return{sql:`EXISTS(SELECT 1 FROM users u WHERE u.id=? AND u.name=? AND u.name_key=? AND ${ACTIVE}
 AND COALESCE((SELECT revision FROM player_bans b WHERE b.user_id=u.id),0)=?
 AND COALESCE((SELECT revision FROM player_expulsions e WHERE e.user_id=u.id),0)=?)`,args:[target.id,target.name,target.name_key,Number(target.moderation_revision),Number(target.expulsion_revision)]};
}
export async function searchRuleTargets(db,value,h){
 if(typeof value!=='string'||[...value].length>98||/[\u0000-\u001f\u007f]/.test(value))h.fail(400,'INVALID_INPUT','検索には98文字以内の領主名または領主IDを入力してください。');
 const query=value.trim(),escape=text=>'%'+text.replaceAll('\\','\\\\').replaceAll('%','\\%').replaceAll('_','\\_')+'%',pattern=escape(query),normalizedPattern=escape(playerNameKey(query));
 const result=await S(db,SELECT+` WHERE ${ACTIVE} AND (?='' OR u.name LIKE ? ESCAPE '\\' OR u.name_key LIKE ? ESCAPE '\\' OR u.id=?) ORDER BY u.last_seen DESC,u.name,u.id LIMIT 31`,query,pattern,normalizedPattern,query).all();
 const found=result?.results||[];
 return{version:1,query,players:found.slice(0,30).map(ruleTargetDto),hasMore:found.length>30};
}
