// The NPC Emperor uses a transparent game rule: a currently eligible,
// unexpired, earned shogunate right is approved after one minute. Decisions
// have their own immutable provenance and never impersonate a human player.
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=r=>r?.results||[];
export const PROVISIONAL_AI_REVIEW_DELAY_MS=60000;
const ACTIVE=`FROM court_provisional_emperor p JOIN court_interim_abdication_requests i ON i.commit_token=p.abdication_id AND i.created_at=p.established_at
 WHERE p.id=1 AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id JOIN users u ON u.id=l.user_id
  WHERE l.id=1 AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at) AND length(l.appointment_token)>0
  AND l.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
  AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=l.user_id AND b.active=1))`;
const ELIGIBLE=alias=>`NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=${alias} AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=${alias} AND e.pending=1)`;
const REASON='天下統一による幕府開設権、申請者の利用資格、未開設・承認待ちの状態と承認期限を確認しました。朝廷との協調を認め、幕府の開設を承認します。';
const CODE='QUALIFIED_SHOGUNATE_RIGHT';
const PENDING=`FROM shogunate_approvals a JOIN shogunate_rights r ON r.id=a.right_id JOIN users u ON u.id=r.user_id
 WHERE a.status='pending' AND r.opened_at IS NULL AND r.government_name IS NOT NULL AND ${ELIGIBLE('r.user_id')}
 AND NOT EXISTS(SELECT 1 FROM court_provisional_shogunate_decisions d WHERE d.right_id=r.id)`;

export async function settleProvisionalEmperorAI(db,now=Date.now()){
 if(!Number.isSafeInteger(now)||now<0)throw Error('A server timestamp is required.');
 const throne=await S(db,`SELECT p.abdication_id,p.established_at ${ACTIVE}`).first();
 if(!throne)return{checked:0,approved:0};
 const due=rows(await S(db,`SELECT a.right_id ${PENDING} AND MAX(a.requested_at,?)+?<=? AND a.deadline_at>?
  ORDER BY a.requested_at,a.right_id LIMIT 24`,throne.established_at,PROVISIONAL_AI_REVIEW_DELAY_MS,now,now).all());
 let approved=0;
 for(const item of due){
  const nonce=crypto.randomUUID(),gate='EXISTS(SELECT 1 FROM court_provisional_shogunate_decisions WHERE right_id=? AND commit_token=?)';
  const accepted=await db.batch([
   S(db,`INSERT INTO court_provisional_shogunate_decisions(right_id,abdication_id,applicant_id,government_name,reason_code,reason,requested_at,deadline_at,decided_at,commit_token)
    SELECT r.id,?,r.user_id,r.government_name,?,?,a.requested_at,a.deadline_at,?,? ${PENDING} AND a.right_id=?
    AND MAX(a.requested_at,?)+?<=? AND a.deadline_at>?
    AND EXISTS(SELECT 1 ${ACTIVE} AND p.abdication_id=? AND p.established_at=?)
    ON CONFLICT(right_id) DO NOTHING RETURNING right_id`,throne.abdication_id,CODE,REASON,now,nonce,item.right_id,throne.established_at,PROVISIONAL_AI_REVIEW_DELAY_MS,now,now,throne.abdication_id,throne.established_at),
   S(db,`UPDATE shogunate_rights SET opened_at=? WHERE id=? AND opened_at IS NULL AND ${gate}`,now,item.right_id,item.right_id,nonce)
  ]);
  approved+=rows(accepted[0]).length;
 }
 return{checked:due.length,approved};
}

export async function readProvisionalEmperorAI(db,now=Date.now()){
 const result=await db.batch([
  S(db,`SELECT p.abdication_id,p.established_at ${ACTIVE}`),
  S(db,`SELECT COUNT(*) AS pending_count,MIN(MAX(a.requested_at,(SELECT p.established_at ${ACTIVE}))+?) AS next_at ${PENDING}
   AND a.deadline_at>? AND EXISTS(SELECT 1 ${ACTIVE})`,PROVISIONAL_AI_REVIEW_DELAY_MS,now),
  S(db,`SELECT d.right_id,d.government_name,d.applicant_id,u.name,d.reason_code,d.reason,d.decided_at
   FROM court_provisional_shogunate_decisions d JOIN users u ON u.id=d.applicant_id
   JOIN shogunate_approval_state a ON a.right_id=d.right_id AND a.status='approved' AND a.approval_source='provisional-emperor'
   WHERE NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=d.applicant_id AND b.active=1)
   ORDER BY d.decided_at DESC,d.right_id DESC LIMIT 20`)
 ]),active=!!rows(result[0])[0],pending=rows(result[1])[0];
 return{kind:'provisional-emperor',name:'AI天皇',active,policy:'資格確認による幕府開設承認',reviewDelayMs:PROVISIONAL_AI_REVIEW_DELAY_MS,
  pendingCount:active?Number(pending?.pending_count||0):0,nextReviewAt:active&&pending?.next_at!=null?Number(pending.next_at):null,
  decisions:rows(result[2]).map(d=>({rightId:d.right_id,governmentName:d.government_name,applicant:{id:d.applicant_id,name:d.name},status:'approved',reasonCode:d.reason_code,reason:d.reason,decidedAt:Number(d.decided_at)}))};
}
