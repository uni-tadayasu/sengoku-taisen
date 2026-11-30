// An accepted Muromachi appointment is the permanent receipt. The personal
// backup is a second server-owned proof, retained after dismissal even if the
// appointing account's historical requests are later removed by moderation.
// No client flag, current title string, or imported character grants ownership.
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
export const SECONDARY_REWARD=Object.freeze({officerId:'special_gotoba_joko',name:'後鳥羽上皇',rank:'U'});
const PAIR=SECONDARY_REWARD.officerId+':'+SECONDARY_REWARD.rank;

export async function readSecondaryReward(db,userId){
 const row=await S(db,`SELECT MIN(earned_at) AS earned_at FROM (
  SELECT created_at AS earned_at FROM secondary_role_requests WHERE target_id=? AND action='appoint'
  UNION ALL SELECT appointed_at AS earned_at FROM secondary_operator_state WHERE user_id=?
  UNION ALL SELECT updated_at AS earned_at FROM secondary_campaign_backups WHERE user_id=? AND length(term_id)>0
 )`,userId,userId,userId).first();
 const earnedAt=row?.earned_at==null?null:Number(row.earned_at);
 return{...SECONDARY_REWARD,earned:Number.isSafeInteger(earnedAt)&&earnedAt>=0,earnedAt};
}
export function applySecondaryReward(save,reward,fail){
 const state=save?.state;if(!state)return save;
 const id=SECONDARY_REWARD.officerId,owned=reward?.earned===true;
 if((state.officers.includes(id)||state.officerVariants.some(pair=>pair.split(':')[0]===id))&&!owned||state.officerVariants.some(pair=>pair.split(':')[0]===id&&pair!==PAIR)||state.gachaHistory.some(result=>result.officerId===id)){
  fail(409,'SECONDARY_REWARD_REQUIRED','後鳥羽上皇は室町殿の上皇への任命が確定した領主だけが獲得できます。最新のクラウド保存を読み込んでください。');
 }
 if(owned){
  if(!state.officers.includes(id))state.officers.push(id);
  if(!state.officerVariants.includes(PAIR))state.officerVariants.push(PAIR);
  if(state.officerHealth?.values&&!Object.hasOwn(state.officerHealth.values,id))state.officerHealth.values[id]=100;
 }
 return save;
}
export async function reconcileSecondaryReward(db,userId,save,fail){
 return applySecondaryReward(save,await readSecondaryReward(db,userId),fail);
}
