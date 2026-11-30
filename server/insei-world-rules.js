// The Insei adviser scores explicit, inspectable game rules. No generated text
// can become executable code, and no player save can grant world authority.
import {interpretInseiRuleText,extractInseiRuleTarget,INSEI_RULE_TEXT_FIELDS} from './insei-rule-text.js';
import {resolveRuleTarget,requireReviewedRuleTarget,receiptRuleTarget,ruleTargetGuard,ruleTargetDto,ruleScope,searchRuleTargets} from './insei-rule-targets.js';
import {normalizeInseiAccount} from './insei-catalog.js';
import {readInseiSnapshot} from './insei.js';
import {inseiWorldRuleAchievement} from './sento-achievements.js';
const S = (db, sql, ...args) => db.prepare(sql).bind(...args);
const rows = result => result?.results || [];
const copy = value => JSON.parse(JSON.stringify(value));
const RESOURCES = ['gold', 'rice', 'wood', 'stone'];
const LABELS = {gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'};
const zero = () => ({production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,recruitCostPercent:0});
const CHANGED = '全拠点の天下令・身分・保存が更新されました。最新の案を確認してください。';
const ACCESS = '天下令を決められるのは、現在の上皇・法皇本人だけです。';
const HOLDER = `SELECT r.* FROM court_retirement_holders r WHERE r.source<>'secondary' AND r.retired_at<=?
 AND (r.ordained_at IS NULL OR r.ordained_at<=?)
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)
 ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1`;

export const WORLD_RULE_CATEGORIES = [
 {id:'economy',name:'生産方針',options:[
  {id:'balanced',name:'均衡発展',description:'金銭・兵糧・木材・石材の生産 +10%。',production:{gold:10,rice:10,wood:10,stone:10}},
  {id:'harvest',name:'農本振興',description:'兵糧生産 +30%、金銭生産 −10%。',production:{gold:-10,rice:30}},
  {id:'commerce',name:'交易繁栄',description:'金銭生産 +30%、兵糧生産 −10%。',production:{gold:30,rice:-10}},
  {id:'materials',name:'山林開発',description:'木材生産 +30%、石材生産 +20%、金銭生産 −5%。',production:{gold:-5,wood:30,stone:20}}
 ]},
 {id:'works',name:'普請・研究方針',options:[
  {id:'standard',name:'通常の普請',description:'普請・研究費を通常どおりにします。'},
  {id:'rebuild',name:'復興支援',description:'普請・研究の資源費 −20%、金銭生産 −10%。',production:{gold:-10},constructionCostPercent:-20},
  {id:'industry',name:'工房奨励',description:'木材・石材生産 +25%、普請・研究の資源費 +10%。',production:{wood:25,stone:25},constructionCostPercent:10}
 ]},
 {id:'military',name:'募兵方針',options:[
  {id:'regular',name:'通常の募兵',description:'募兵費を通常どおりにします。'},
  {id:'volunteers',name:'志願兵奨励',description:'募兵の資源費 −15%、金銭生産 −5%。',production:{gold:-5},recruitCostPercent:-15},
  {id:'demobilize',name:'帰農奨励',description:'兵糧生産 +20%、募兵の資源費 +10%。',production:{rice:20},recruitCostPercent:10}
 ]}
];
export const WORLD_RULE_GOALS = [
 {id:'balanced',name:'天下の均衡',description:'資源不足と育成状況を総合して比較します。'},
 {id:'livelihood',name:'領民の暮らし',description:'兵糧と不足資源の安定供給を重視します。'},
 {id:'development',name:'拠点の発展',description:'普請・研究の負担と木材・石材を重視します。'},
 {id:'readiness',name:'軍備の充実',description:'募兵の負担と兵糧を重視します。'}
];
function effectLabels(effects) {
 const signed = n => (n > 0 ? '+' : '−') + Math.abs(n) + '%';
 return [
  ...RESOURCES.filter(key => effects.production[key]).map(key => LABELS[key] + '生産 ' + signed(effects.production[key])),
  ...(effects.constructionCostPercent ? ['普請・研究費 ' + signed(effects.constructionCostPercent)] : []),
  ...(effects.recruitCostPercent ? ['募兵費 ' + signed(effects.recruitCostPercent)] : [])
 ];
}
function plans() {
 const result = [];
 for (const economy of WORLD_RULE_CATEGORIES[0].options) for (const works of WORLD_RULE_CATEGORIES[1].options) for (const military of WORLD_RULE_CATEGORIES[2].options) {
  const effects = zero();
  for (const option of [economy, works, military]) {
   for (const key of RESOURCES) effects.production[key] += option.production?.[key] || 0;
   effects.constructionCostPercent += option.constructionCostPercent || 0;
   effects.recruitCostPercent += option.recruitCostPercent || 0;
  }
  result.push({id:[economy.id,works.id,military.id].join('_'),name:[economy.name,works.name,military.name].join('・'),rules:{economy:economy.id,works:works.id,military:military.id},effects,effectLabels:effectLabels(effects)});
 }
 result.push({id:'neutral',name:'天下令を解除して通常のルールへ',rules:{economy:'neutral',works:'standard',military:'regular'},effects:zero(),effectLabels:['天下令による補正なし']});
 return result;
}
export const WORLD_RULE_PLANS = plans();
const BY_ID = new Map(WORLD_RULE_PLANS.map(plan => [plan.id, plan]));
const defaultState = () => ({revision:0,plan_id:'neutral',effective_elapsed_ms:0,sealed_elapsed_ms:0,actor_id:null,actor_name:'',actor_title:'',updated_at:0});
const stateRow = async db => await S(db,'SELECT * FROM insei_world_rule_state WHERE id=1').first() || defaultState();
const stateGuard = revision => ({sql:'COALESCE((SELECT revision FROM insei_world_rule_state WHERE id=1),0)=?',args:[revision]});
const holderDto = holder => holder ? {id:holder.user_id,name:holder.name,title:holder.kind==='cloistered-emperor'?'法皇':'上皇',kind:holder.kind,successionId:holder.succession_id} : null;
const combine = (a,b) => ({...a,sql:'('+a.sql+') AND ('+b.sql+')',args:[...a.args,...b.args]});

const customEffects=effects=>({...copy(effects),researchCostPercent:effects.researchCostPercent??effects.constructionCostPercent});
const fieldValue=(effects,field)=>field.startsWith('production.')?effects.production[field.slice(11)]:effects[field];
const setField=(effects,field,value)=>{if(field.startsWith('production.'))effects.production[field.slice(11)]=value;else effects[field]=value;};
const allEffectLabels=effects=>{
 const names={'production.gold':'金銭生産','production.rice':'兵糧生産','production.wood':'木材生産','production.stone':'石材生産',constructionCostPercent:'建設・普請費',researchCostPercent:'研究費',recruitCostPercent:'募兵費'};
 return INSEI_RULE_TEXT_FIELDS.map(field=>names[field]+' '+(fieldValue(effects,field)>0?'+':fieldValue(effects,field)<0?'−':'')+Math.abs(fieldValue(effects,field))+'%');
};
const overrideEffects=(globalPlan,playerPlan)=>{
 const effects=customEffects(globalPlan.effects);
 for(const field of playerPlan?.overrideFields||[])setField(effects,field,fieldValue(playerPlan.effects,field));
 return effects;
};
const targetIdInput=(value,h)=>value===undefined||value===null?null:h.idField(value,'対象の領主');
const targetStateRow=(db,id)=>S(db,'SELECT * FROM insei_player_rule_state WHERE target_user_id=?',id).first();
function savedCustomPlan(raw,id){
 const plan=raw?JSON.parse(raw):null,percent=n=>Number.isInteger(n)&&n>=-100&&n<=10000,effects=plan?.effects;
 if(!plan||plan.id!==id||!/^custom_[a-f0-9]{64}$/.test(id)||typeof plan.text!=='string'||typeof plan.summary!=='string'||!effects||Object.keys(effects).length!==4||!effects.production||Object.keys(effects.production).length!==4||!RESOURCES.every(key=>percent(effects.production[key]))||!['constructionCostPercent','researchCostPercent','recruitCostPercent'].every(key=>percent(effects[key]))||!Array.isArray(plan.effectLabels))throw Error('Custom world-rule record invalid');
 if(plan.scope==='player'&&(!plan.target||typeof plan.target.id!=='string'||typeof plan.target.name!=='string'||!Array.isArray(plan.overrideFields)||new Set(plan.overrideFields).size!==plan.overrideFields.length||plan.overrideFields.some(field=>!INSEI_RULE_TEXT_FIELDS.includes(field))))throw Error('Custom player-rule record invalid');
 if(plan.scope!==undefined&&plan.scope!=='player'&&plan.scope!=='all-bases')throw Error('Custom rule scope invalid');
 return plan;
}
async function readPlan(db,id){
 if(BY_ID.has(id))return BY_ID.get(id);
 const row=await S(db,'SELECT plan_json FROM insei_world_rule_plans WHERE plan_id=?',id).first();
 return savedCustomPlan(row?.plan_json,id);
}
function publicPlan(plan){const {text,normalizedText,changes,requestedTargetPlayerId,...visible}=plan;return copy(visible);}
function publicReceipt(receipt){
 if(receipt.contractVersion!==2)return receipt;
 const {text,normalizedText,changes,interpretationRequestId,...visible}=receipt;return visible;
}
async function scopedPlans(db,state,target){
 const globalPlan=await readPlan(db,state.plan_id);
 if(!target)return{globalPlan,playerPlan:null,playerState:null,current:globalPlan};
 const playerState=await targetStateRow(db,target.id),playerPlan=playerState?await readPlan(db,playerState.plan_id):null;
 if(playerPlan&&(playerPlan.scope!=='player'||playerPlan.target.id!==target.id))throw Error('Player-rule target mismatch');
 const effects=overrideEffects(globalPlan,playerPlan);
 return{globalPlan,playerPlan,playerState,current:{...(playerPlan||globalPlan),...ruleScope(target),name:playerPlan?.overrideFields.length?'個別の天下令':'全体の天下令を適用',effects,effectLabels:allEffectLabels(effects),overrideFields:copy(playerPlan?.overrideFields||[])}};
}
async function currentDto(db,state,target=null) {
 const {current,playerState}=await scopedPlans(db,state,target);
 const globalEvent=target?null:await S(db,`SELECT e.effective_elapsed_ms FROM insei_world_rule_events e LEFT JOIN insei_player_rule_events t ON t.revision=e.revision WHERE t.revision IS NULL ORDER BY e.revision DESC LIMIT 1`).first();
 const metadata=target?(playerState||defaultState()):state;
 return {...publicPlan(current),revision:Number(state.revision),effectiveElapsedMs:Number(target?playerState?.effective_elapsed_ms||0:globalEvent?.effective_elapsed_ms||0),adoptedAt:Number(metadata.updated_at),actorName:metadata.actor_name||'',actorTitle:metadata.actor_title||''};
}
async function analysis(db) {
 const stats = await S(db,`SELECT COUNT(*) AS players,
  COUNT(DISTINCT json_extract(p.save_json,'$.state.home')) AS bases,
  COALESCE(AVG(CASE WHEN COALESCE(json_extract(p.save_json,'$.state.resources.rice'),0)<2000 THEN 1.0 ELSE 0 END),0) AS food_shortage,
  COALESCE(AVG(CASE WHEN MIN(COALESCE(json_extract(p.save_json,'$.state.resources.wood'),0),COALESCE(json_extract(p.save_json,'$.state.resources.stone'),0))<1500 THEN 1.0 ELSE 0 END),0) AS material_shortage,
  COALESCE(AVG(CASE WHEN COALESCE(json_extract(p.save_json,'$.state.resources.gold'),0)<2000 THEN 1.0 ELSE 0 END),0) AS gold_shortage,
  COALESCE(AVG(MIN(20,COALESCE(json_extract(p.save_json,'$.state.sentoDevelopment.buildings.keep'),json_extract(p.save_json,'$.state.buildings.keep'),1))/20.0),0) AS development
 FROM player_saves p JOIN users u ON u.id=p.user_id
 WHERE NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)`).first();
 const observedPlayers=Number(stats.players||0),observedBases=Number(stats.bases||0),foodShortagePercent=Math.round(100*Number(stats.food_shortage||0)),materialShortagePercent=Math.round(100*Number(stats.material_shortage||0)),goldShortagePercent=Math.round(100*Number(stats.gold_shortage||0)),developmentPercent=Math.round(100*Number(stats.development||0));
 return {baseCount:129,observedPlayers,observedBases,foodShortagePercent,materialShortagePercent,goldShortagePercent,developmentPercent,
  summary:observedPlayers ? `${observedPlayers}領主・${observedBases}種類の本拠の保存済み状況を集計。兵糧が少ない領主 ${foodShortagePercent}%、資材が少ない領主 ${materialShortagePercent}%。` : '集計できる領主データがないため、選んだ目標に沿って標準的な案を比較しています。'};
}
export function proposeWorldRules(stats, goal='balanced') {
 const food=Number(stats.foodShortagePercent||0)/100,materials=Number(stats.materialShortagePercent||0)/100,gold=Number(stats.goldShortagePercent||0)/100,development=Number(stats.developmentPercent||0)/100;
 const weight={gold:1+gold*2,rice:1+food*2,wood:.65+materials,stone:.65+materials,works:.5+(1-development),recruit:.5};
 if(goal==='livelihood'){weight.rice+=3;weight.gold+=.5;}
 if(goal==='development'){weight.wood+=1.8;weight.stone+=1.8;weight.works+=3;}
 if(goal==='readiness'){weight.rice+=1.5;weight.gold+=.5;weight.recruit+=4;}
 const goalName=WORLD_RULE_GOALS.find(item=>item.id===goal)?.name||'天下の均衡';
 return WORLD_RULE_PLANS.filter(plan=>plan.id!=='neutral').map(plan=>{
  const e=plan.effects,score=Math.round((RESOURCES.reduce((sum,key)=>sum+e.production[key]*weight[key],0)-e.constructionCostPercent*weight.works-e.recruitCostPercent*weight.recruit)*10)/10;
  const reasons=[`${goalName}を目標に、36通りの生産・普請・募兵方針を比較しました。`];
  if(food>=.25&&e.production.rice>0)reasons.push(`兵糧が少ない領主 ${stats.foodShortagePercent}% に対し、兵糧生産を ${e.production.rice}% 高めます。`);
  if(materials>=.25&&(e.production.wood>0||e.production.stone>0))reasons.push(`資材が少ない領主 ${stats.materialShortagePercent}% の発展を、木材・石材の増産で支えます。`);
  if(e.constructionCostPercent<0)reasons.push(`普請・研究費を ${-e.constructionCostPercent}% 下げ、拠点の育成を進めやすくします。`);
  if(e.recruitCostPercent<0)reasons.push(`募兵費を ${-e.recruitCostPercent}% 下げ、兵力の補充を支えます。`);
  const tradeoffs=[...RESOURCES.filter(key=>e.production[key]<0).map(key=>LABELS[key]+'生産 '+e.production[key]+'%'),...(e.constructionCostPercent>0?['普請・研究費 +'+e.constructionCostPercent+'%']:[]),...(e.recruitCostPercent>0?['募兵費 +'+e.recruitCostPercent+'%']:[])];
  if(tradeoffs.length)reasons.push('配分の代わりに '+tradeoffs.join('、')+' となります。');
  if(reasons.length===1)reasons.push('四つの資源を広く支える配分です。');
  return {planId:plan.id,score,reasons};
 }).sort((a,b)=>b.score-a.score||a.planId.localeCompare(b.planId)).slice(0,3);
}
const quoteToken = (h,user,holder,revision,plan) => h.hash(JSON.stringify(['insei-world-rule-v1',user.id,holder?.succession_id||'',revision,plan.id,plan.effects]));
function inputText(value,h){
 if(typeof value!=='string')h.fail(400,'INVALID_INPUT','施行したい天下令を文章で入力してください。');
 const text=value.replace(/\r\n?/g,'\n').trim();
 if(!text||[...text].length>4000)h.fail(400,'INVALID_INPUT','天下令は1〜4,000文字で入力してください。');
 return text;
}
async function interpretPlan(text,current,h,{target=null,globalPlan=current,playerPlan=null,requestedTargetPlayerId=null}={}){
 const parsed=interpretInseiRuleText(text,customEffects(current.effects),target?{target:ruleTargetDto(target),allowUnchanged:true}:undefined);
 const plan={id:'',name:'自由記述の天下令',rules:{economy:'custom',works:'custom',military:'custom'},text,summary:parsed.summary,effects:copy(parsed.effects),effectLabels:copy(parsed.effectLabels),changes:copy(parsed.changes)};
 if(target){
  const oldFields=playerPlan?.overrideFields||[],overrideFields=parsed.clearOverrides?[]:INSEI_RULE_TEXT_FIELDS.filter(field=>oldFields.includes(field)||(parsed.specifiedFields||[]).includes(field));
  if(parsed.clearOverrides){
   plan.effects=customEffects(globalPlan.effects);plan.effectLabels=allEffectLabels(plan.effects);
   plan.changes=INSEI_RULE_TEXT_FIELDS.filter(field=>fieldValue(plan.effects,field)!==fieldValue(current.effects,field)).map(field=>({field,from:fieldValue(current.effects,field),to:fieldValue(plan.effects,field),label:allEffectLabels(plan.effects)[INSEI_RULE_TEXT_FIELDS.indexOf(field)].split(' ')[0],source:text}));
   plan.summary='個別指定を解除し、全体の天下令に従います。';
  }else{
   const labels=allEffectLabels(plan.effects);
   plan.summary=(parsed.specifiedFields||[]).map(field=>labels[INSEI_RULE_TEXT_FIELDS.indexOf(field)]).join('。')+'。指定していない項目は全体の天下令または既存の個別指定を引き継ぎます。';
  }
  const different=JSON.stringify(oldFields)!==JSON.stringify(overrideFields)||overrideFields.some(field=>!playerPlan||fieldValue(playerPlan.effects,field)!==fieldValue(plan.effects,field));
  if(parsed.canApply&&!different){parsed.canApply=false;parsed.unresolved=['指定された内容は現在の個別指定と同じです。'];}
  Object.assign(plan,{...ruleScope(target),name:parsed.clearOverrides?'個別指定を解除':'自由記述の個別天下令',overrideFields,specifiedFields:copy(parsed.specifiedFields||[]),clearOverrides:parsed.clearOverrides===true,requestedTargetPlayerId});
 }
 plan.id='custom_'+await h.hash(JSON.stringify(['insei-custom-plan-v1',text,plan.summary,plan.effects,plan.changes,...(target?[plan.target,plan.overrideFields,plan.clearOverrides]:[])]));
 return{parsed,plan};
}
const textQuoteToken=(h,user,holder,revision,plan)=>h.hash(JSON.stringify(['insei-world-rule-v2',user.id,holder.succession_id,holder.kind,revision,plan.id,plan.text,plan.summary,plan.effects,plan.changes,...(plan.scope==='player'?[plan.target,plan.overrideFields,plan.clearOverrides]:[])]));
const interpretationDigest=(h,user,body,targetId)=>h.hash(JSON.stringify(['insei-interpretation-v1',user.id,body.successionId,body.text,true,...(targetId||body.targetPlayerId?[body.targetPlayerId,targetId||null]:[])]));
async function findInterpretationReceipt(db,userId,requestId,digest,h){
 const row=await S(db,'SELECT * FROM insei_interpretation_requests WHERE actor_id=? AND request_id=?',userId,requestId).first();
 if(row&&digest&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の院政AIの要約に使用されています。');
 return row;
}
async function interpretationResult(ctx,row,idempotent){
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 return{ok:true,...JSON.parse(row.result_json),insei:await readInseiSnapshot({...ctx,user,now:Date.now()}),idempotent};
}
async function interpret(ctx){
 const {db,user,helpers:h}=ctx,raw=await h.readBody(ctx.request,32*1024),allowed=['contractVersion','text','requestId','governanceRevision','successionId','confirmed','targetPlayerId'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||raw.contractVersion!==1||raw.confirmed!==true||!Number.isSafeInteger(raw.governanceRevision)||raw.governanceRevision<0)h.fail(400,'INVALID_INPUT','天下令の文章・院威の消費・確認内容を更新してください。');
 const body={...raw,targetPlayerId:targetIdInput(raw.targetPlayerId,h),text:inputText(raw.text,h),requestId:h.idField(raw.requestId,'要約の操作番号'),successionId:h.idField(raw.successionId,'退位の記録')};
 const prior=await findInterpretationReceipt(db,user.id,body.requestId,null,h);
 if(prior){const old=JSON.parse(prior.plan_json),digest=await interpretationDigest(h,user,body,old.scope==='player'?old.target.id:null);if(prior.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の院政AIの要約に使用されています。');return interpretationResult(ctx,prior,true);}
 const now=Date.now(),[state,holder,account]=await Promise.all([stateRow(db),S(db,HOLDER,now,now).first(),S(db,'SELECT * FROM insei_accounts WHERE user_id=?',user.id).first()]);
 if(!holder||holder.user_id!==user.id||user.expulsion_pending)h.fail(403,'INSEI_HOLDER_REQUIRED',ACCESS);
 const extracted=extractInseiRuleTarget(body.text);
 if(extracted.unresolved.length)h.fail(400,'INVALID_TARGET',extracted.unresolved.join(' '));
 const target=await resolveRuleTarget(db,body.targetPlayerId,extracted.targetName,h),targetGuard=ruleTargetGuard(target),digest=await interpretationDigest(h,user,body,target?.id);
 const accountRevision=Number(account?.revision||0),next=normalizeInseiAccount(account?JSON.parse(account.data_json):null),cost=[...body.text].length;
 if(holder.succession_id!==body.successionId||accountRevision!==body.governanceRevision||accountRevision>=Number.MAX_SAFE_INTEGER)h.fail(409,'INSEI_CHANGED','院政・退位の状態が変わりました。最新の院威と内容を確認してください。');
 if(next.authority<cost)h.fail(409,'INSEI_AUTHORITY_SHORTAGE','要約に必要な院威が足りません。1文字につき院威1を消費します。');
 const {current,globalPlan,playerPlan}=await scopedPlans(db,state,target),{parsed,plan}=await interpretPlan(body.text,current,h,{target,globalPlan,playerPlan,requestedTargetPlayerId:body.targetPlayerId});
 const targetDetails=target?{...ruleScope(target),overrideFields:copy(plan.overrideFields),specifiedFields:copy(plan.specifiedFields),clearOverrides:plan.clearOverrides}:{};
 const interpretation={version:1,interpretationRequestId:body.requestId,text:body.text,summary:plan.summary,changes:plan.changes,effects:plan.effects,effectLabels:plan.effectLabels,...targetDetails,unresolved:copy(parsed.unresolved),canApply:parsed.canApply,reason:parsed.canApply?null:parsed.unresolved.length?'適用できない内容があります。表示された箇所を書き直して、もう一度要約してください。':'指定された内容は現在の天下令と同じです。',quoteToken:parsed.canApply?await textQuoteToken(h,user,holder,Number(state.revision),plan):null,expectedRulesRevision:Number(state.revision),successionId:holder.succession_id,holder:holderDto(holder),planId:parsed.canApply?plan.id:null};
 const at=Date.now(),nonce=crypto.randomUUID(),receipt={id:body.requestId,kind:'world-rule-interpretation',textLength:cost,authorityCost:cost,authorityBefore:next.authority,authorityAfter:next.authority-cost,governanceRevision:accountRevision+1,at,successionId:holder.succession_id,...targetDetails};
 next.authority=receipt.authorityAfter;
 const role=h.roleCommitGuard(user),world=stateGuard(Number(state.revision)),gate='EXISTS(SELECT 1 FROM insei_interpretation_requests WHERE actor_id=? AND request_id=? AND commit_token=?)',args=[user.id,body.requestId,nonce];
 // Interpretation only changes account-owned authority. No writer lease, game
 // save, world clock or economic resource is advanced by this transaction.
 await db.batch([
  S(db,`INSERT INTO insei_interpretation_requests(actor_id,request_id,succession_id,request_hash,result_json,plan_json,authority_cost,commit_token,created_at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM insei_accounts WHERE user_id=? AND revision=? AND data_json=?)
   AND ${world.sql} AND COALESCE((SELECT json_array(user_id,succession_id,kind) FROM (${HOLDER})), '')=? AND ${role.sql} AND ${targetGuard.sql}
   ON CONFLICT DO NOTHING`,user.id,body.requestId,holder.succession_id,digest,JSON.stringify({interpretation,interpretationReceipt:receipt}),JSON.stringify(plan),cost,nonce,at,user.id,accountRevision,account.data_json,...world.args,at,at,JSON.stringify([holder.user_id,holder.succession_id,holder.kind]),...role.args,...targetGuard.args),
  S(db,`UPDATE insei_accounts SET data_json=?,revision=revision+1,commit_token=?,updated_at=? WHERE user_id=? AND ${gate}`,JSON.stringify(next),nonce,at,user.id,...args)
 ]);
 const accepted=await findInterpretationReceipt(db,user.id,body.requestId,digest,h);
 if(!accepted){await h.requireAccountAccess(db,user);await requireReviewedRuleTarget(db,target,h);if(Number((await stateRow(db)).revision)!==Number(state.revision))h.fail(409,'INSEI_RULES_CHANGED',CHANGED);h.fail(409,'INSEI_CHANGED','院政・退位の状態が変わりました。院威は消費されていません。最新の内容を確認してください。');}
 return interpretationResult(ctx,accepted,accepted.commit_token!==nonce);
}
async function display(ctx, goal='balanced',targetId=null,receiptTarget=null) {
 const {db,user,helpers:h,now}=ctx;
 const target=receiptTarget?await receiptRuleTarget(db,receiptTarget):await resolveRuleTarget(db,targetId,null,h);
 const [state,holder,stats,history]=await Promise.all([stateRow(db),S(db,HOLDER,now,now).first(),analysis(db),S(db,`SELECT e.result_json FROM insei_world_rule_events e LEFT JOIN insei_player_rule_events t ON t.revision=e.revision WHERE t.revision IS NULL OR t.target_user_id=? ORDER BY e.revision DESC LIMIT 20`,target?.id||'').all()]);
 const available=holder?.user_id===user.id&&!user.expulsion_pending&&target?.available!==0;
 const catalog=target?[]:await Promise.all(WORLD_RULE_PLANS.map(async plan=>({...copy(plan),token:available?await quoteToken(h,user,holder,Number(state.revision),plan):'',canAdopt:available&&plan.id!==state.plan_id,reason:!available?ACCESS:plan.id===state.plan_id?'現在の天下令です。':null})));
 let guard=combine(combine(h.roleCommitGuard(user),stateGuard(Number(state.revision))),ruleTargetGuard(receiptTarget?null:target));
 guard=combine(guard,{sql:`COALESCE((SELECT json_array(user_id,succession_id,kind) FROM (${HOLDER})), '')=?`,args:[now,now,holder?JSON.stringify([holder.user_id,holder.succession_id,holder.kind]):'']});
 h.registerResponseGuard?.({...guard,code:'INSEI_RULES_CHANGED',message:CHANGED});
 return {version:1,freeText:{version:1,maxLength:4000,authorityPerCharacter:1,counting:'unicode-code-points'},playerTargets:true,available,reason:available?null:target?.available===0?'現在このプレイヤーへの個別指示は利用できません。確定済みの結果を表示しています。':ACCESS,holder:holderDto(holder),revision:Number(state.revision),serverNow:now,goal,...ruleScope(target),analysis:stats,goals:copy(WORLD_RULE_GOALS),categories:WORLD_RULE_CATEGORIES.map(category=>({id:category.id,name:category.name,options:category.options.map(({id,name,description})=>({id,name,description}))})),current:await currentDto(db,state,target),plans:catalog,proposals:target?[]:proposeWorldRules(stats,goal),history:rows(history).map(row=>publicReceipt(JSON.parse(row.result_json)))};
}

// Add a verified world-rule timeline to the existing temporal economy proof.
// Empty accessWindows deliberately grant no Kyoto ownership or appointment.
export async function attachWorldRulesContext(db,user,save,clock,context,h) {
 if(!save?.state?.walking?.campaignId){const state=await stateRow(db);return {...context,guard:combine(context.guard,stateGuard(Number(state.revision)))}};
 const elapsed=Math.max(0,Math.floor(clock.elapsedMs)),anchor=Math.max(0,Math.floor(save.state.worldClock?.elapsedMs||0));
 const result=await db.batch([
  // Seal neutral time too: the very first adoption must not precede an
  // ordinary player's already confirmed income interval.
  S(db,`INSERT INTO insei_world_rule_state(id,sealed_elapsed_ms) VALUES(1,?)
   ON CONFLICT(id) DO UPDATE SET sealed_elapsed_ms=MAX(sealed_elapsed_ms,excluded.sealed_elapsed_ms)
   WHERE excluded.sealed_elapsed_ms>sealed_elapsed_ms`,elapsed),
  S(db,'SELECT * FROM insei_world_rule_state WHERE id=1'),
  S(db,`SELECT e.revision,e.plan_id,e.effective_elapsed_ms,p.plan_json,t.target_user_id
   FROM insei_world_rule_events e LEFT JOIN insei_world_rule_plans p ON p.plan_id=e.plan_id LEFT JOIN insei_player_rule_events t ON t.revision=e.revision
   WHERE (t.revision IS NULL OR t.target_user_id=?) AND e.effective_elapsed_ms<=?
   AND (e.effective_elapsed_ms>? OR e.revision=COALESCE((SELECT MAX(g.revision) FROM insei_world_rule_events g WHERE g.effective_elapsed_ms<=? AND NOT EXISTS(SELECT 1 FROM insei_player_rule_events gt WHERE gt.revision=g.revision)),0)
    OR e.revision=COALESCE((SELECT MAX(pt.revision) FROM insei_player_rule_events pt JOIN insei_world_rule_events pe ON pe.revision=pt.revision WHERE pt.target_user_id=? AND pe.effective_elapsed_ms<=?),0))
   ORDER BY e.effective_elapsed_ms LIMIT 516`,user.id,elapsed,anchor,anchor,user.id,anchor)
 ]);
 const state=rows(result[1])[0];
 if(!state.revision)return {...context,guard:combine(context.guard,stateGuard(0))};
 // Compose only this account's override mask. The two carry-in records retain
 // both streams before an offline save's anchor; unrelated player events never
 // enter the timeline or affect its paging budget.
 const records=rows(result[2]);let globalPlan=BY_ID.get('neutral'),playerPlan=null;
 let points=records.map(row=>{
  const plan=BY_ID.get(row.plan_id)||savedCustomPlan(row.plan_json,row.plan_id);
  if(row.target_user_id){if(plan.scope!=='player'||plan.target.id!==user.id)throw Error('Player-rule timeline target mismatch');playerPlan=plan;}
  else{if(plan.scope==='player')throw Error('Player rule in global timeline');globalPlan=plan;}
  return{revision:Number(row.revision),effectiveElapsedMs:Number(row.effective_elapsed_ms),planId:row.plan_id,effects:overrideEffects(globalPlan,playerPlan)};
 });
 const carry=points.filter(point=>point.effectiveElapsedMs<=anchor).length;if(carry>1)points=points.slice(carry-1);
 if(!points.length||points[0].effectiveElapsedMs>anchor)points.unshift({revision:0,effectiveElapsedMs:0,planId:'neutral',effects:zero()});
 const truncated=points.length>513;if(truncated)points.length=513;
 const through=truncated?points.at(-1).effectiveElapsedMs:elapsed;
 const campaignId=save.state.walking.campaignId,old=context.projection;
 const projection=old?copy(old):{version:1,campaignId,revision:0,proof:'',asOfElapsedMs:through,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]}};
 projection.asOfElapsedMs=Math.min(projection.asOfElapsedMs,through);
 const clip=windows=>windows.filter(window=>window.fromElapsedMs<=projection.asOfElapsedMs).map(window=>({...window,toElapsedMs:window.toElapsedMs===null||window.toElapsedMs>projection.asOfElapsedMs?null:window.toElapsedMs}));
 projection.accessWindows=clip(projection.accessWindows);
 if(projection.enhancementWindows)projection.enhancementWindows=clip(projection.enhancementWindows);
 projection.base.createdElapsedMs=Math.min(projection.base.createdElapsedMs,projection.asOfElapsedMs);
 const version=state.plan_id.startsWith('custom_')||records.some(row=>row.plan_id.startsWith('custom_'))?2:1;
 projection.worldRules={version,revision:Number(state.revision),points:points.filter(point=>point.effectiveElapsedMs<=projection.asOfElapsedMs).map(point=>{if(version===2)return{...point,effects:customEffects(point.effects)};const {researchCostPercent,...effects}=point.effects;return{...point,effects};})};
 if(!projection.worldRules.points.length)projection.worldRules.points=[{revision:0,effectiveElapsedMs:0,planId:'neutral',effects:version===2?customEffects(zero()):zero()}];
 if(truncated)projection.hasMore=true;
 projection.proof=await h.hash(JSON.stringify(['insei-world-projection-v'+version,user.id,campaignId,old?.proof||'',Number(state.revision)]));
 return {projection,guard:combine(context.guard,stateGuard(Number(state.revision)))};
}

async function findReceipt(db,userId,requestId,digest,h) {
 const row=await S(db,'SELECT * FROM insei_world_rule_requests WHERE actor_id=? AND request_id=?',userId,requestId).first();
 if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の天下令に使用されています。');
 return row;
}
async function result(ctx,row,deviceId,idempotent) {
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 const now=Date.now(),receipt=JSON.parse(row.result_json);
 return {...await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now),worldRules:await display({...ctx,user,now},'balanced',null,receipt.scope==='player'?receipt.target:null),receipt,idempotent};
}
async function adopt(ctx) {
 const {db,user,helpers:h}=ctx,raw=await h.readBody(ctx.request,32*1024);
 const custom=raw?.contractVersion===2,allowed=['contractVersion',custom?'text':'planId','quoteToken','expectedRulesRevision','successionId','confirmed','requestId','deviceId','expectedRevision',...(custom?['interpretationRequestId','targetPlayerId']:[])];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||![1,2].includes(raw.contractVersion)||raw.confirmed!==true||!Number.isSafeInteger(raw.expectedRulesRevision)||raw.expectedRulesRevision<0||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0||typeof raw.quoteToken!=='string'||!/^[a-f0-9]{64}$/.test(raw.quoteToken))h.fail(400,'INVALID_INPUT','天下令の案と確認内容を更新してください。');
 if(custom&&!Object.hasOwn(raw,'interpretationRequestId'))h.fail(409,'INSEI_RULES_PAYMENT_REQUIRED','院威を使って院政AIに要約させた内容を確認してください。');
 const body={...raw,...(custom?{text:inputText(raw.text,h),targetPlayerId:targetIdInput(raw.targetPlayerId,h),interpretationRequestId:h.idField(raw.interpretationRequestId,'要約の操作番号')}:{planId:h.idField(raw.planId,'天下令')}),requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),successionId:h.idField(raw.successionId,'退位の記録')};
 let plan=custom?null:BY_ID.get(body.planId);if(!custom&&!plan)h.fail(400,'INVALID_INPUT','一覧にある天下令を選んでください。');
 const digest=await h.hash(JSON.stringify(['insei-world-rule-request-v'+body.contractVersion,user.id,custom?body.text:body.planId,body.quoteToken,body.expectedRulesRevision,body.successionId,true,...(custom?[body.interpretationRequestId]:[]),...(body.targetPlayerId?[body.targetPlayerId]:[])]));
 const prior=await findReceipt(db,user.id,body.requestId,digest,h);if(prior)return result(ctx,prior,body.deviceId,true);
 const now=Date.now(),holder=await S(db,HOLDER,now,now).first();
 if(!holder||holder.user_id!==user.id||user.expulsion_pending)h.fail(403,'INSEI_HOLDER_REQUIRED',ACCESS);
 if(holder.succession_id!==body.successionId)h.fail(409,'INSEI_RULES_CHANGED',CHANGED);
 let paid=null,target=null;
 if(custom){
  paid=await findInterpretationReceipt(db,user.id,body.interpretationRequestId,null,h);
  if(!paid)h.fail(409,'INSEI_RULES_PAYMENT_REQUIRED','院威を使って院政AIに要約させた内容を確認してください。');
  const interpretation=JSON.parse(paid.result_json).interpretation;
  if((interpretation.scope==='player'?interpretation.target?.id:null)!==body.targetPlayerId)h.fail(409,'INSEI_TARGET_CHANGED','院政AIで要約した対象プレイヤーが変更されています。相手と内容を確認してください。');
  if(!interpretation.canApply)h.fail(409,'INSEI_RULES_UNRESOLVED','適用できない内容が含まれています。文章を要約し直して確認してください。');
  if(interpretation.text!==body.text||interpretation.quoteToken!==body.quoteToken||interpretation.successionId!==body.successionId||interpretation.expectedRulesRevision!==body.expectedRulesRevision)h.fail(409,'INSEI_RULES_QUOTE_CHANGED','院政AIに要約させた原文と効果を確認してください。');
  // Apply the immutable, paid interpretation. A public hash alone can never
  // authorize a custom plan, and a retry never invokes the parser again.
  plan=savedCustomPlan(paid.plan_json,interpretation.planId);
  if(plan.text!==interpretation.text||plan.summary!==interpretation.summary||JSON.stringify(plan.effects)!==JSON.stringify(interpretation.effects)||JSON.stringify(plan.changes)!==JSON.stringify(interpretation.changes))throw Error('Paid world-rule interpretation invalid');
  if(plan.scope==='player'){
   if(plan.target.id!==body.targetPlayerId||JSON.stringify(plan.target)!==JSON.stringify(interpretation.target)||JSON.stringify(plan.overrideFields)!==JSON.stringify(interpretation.overrideFields))throw Error('Paid player-rule target invalid');
   target=await requireReviewedRuleTarget(db,plan.target,h);
  }
 }
 await h.budget(db,'insei-world-rules:'+user.id,90,60000,now);
 await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,now);
 const clock=await h.getWorldClock(db,Date.now()),state=await stateRow(db);
 if(Number(state.revision)!==body.expectedRulesRevision)h.fail(409,'INSEI_RULES_CHANGED',CHANGED);
 if(body.quoteToken!==await (custom?textQuoteToken:quoteToken)(h,user,holder,Number(state.revision),plan))h.fail(409,'INSEI_RULES_QUOTE_CHANGED','天下令の効果が更新されました。新しい案を確認してください。');
 const selected=target?(await targetStateRow(db,target.id))?.plan_id:state.plan_id;
 if(selected===plan.id)h.fail(409,'INSEI_RULES_SELECTED','すでに同じ天下令が施行されています。');
 if(state.revision>=Number.MAX_SAFE_INTEGER-1)h.fail(409,'INSEI_RULES_CHANGED',CHANGED);
 // Initialization is harmless; authority is tested in the receipt transaction.
 await S(db,'INSERT INTO insei_world_rule_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING').run();
 const nonce=crypto.randomUUID(),role=h.roleCommitGuard(user),targetGuard=ruleTargetGuard(target),revision=Number(state.revision)+1,at=Date.now();
 const receipt={id:body.requestId,kind:'world-rule',actorId:user.id,successionId:holder.succession_id,planId:plan.id,name:plan.name,revision,effectiveElapsedMs:0,at,actorName:holder.name,actorTitle:holderDto(holder).title,effectLabels:copy(plan.effectLabels),...(custom?{contractVersion:2,interpretationRequestId:body.interpretationRequestId,text:body.text,summary:plan.summary,effects:copy(plan.effects),changes:copy(plan.changes)}:{}),...(target?{...ruleScope(target),overrideFields:copy(plan.overrideFields),specifiedFields:copy(plan.specifiedFields),clearOverrides:plan.clearOverrides}:{})};
 const gate='EXISTS(SELECT 1 FROM insei_world_rule_requests WHERE actor_id=? AND request_id=? AND commit_token=?)',args=[user.id,body.requestId,nonce];
 const holderGuard=`COALESCE((SELECT json_array(user_id,succession_id,kind) FROM (${HOLDER})), '')=?`;
 const paidGuard=custom?{sql:'EXISTS(SELECT 1 FROM insei_interpretation_requests WHERE actor_id=? AND request_id=? AND commit_token=?)',args:[user.id,body.interpretationRequestId,paid.commit_token]}:{sql:'1=1',args:[]};
 await db.batch([
  S(db,`INSERT INTO insei_world_rule_requests(actor_id,request_id,request_hash,result_json,commit_token,created_at)
   SELECT ?,?,?,json_set(?,'$.effectiveElapsedMs',MAX(sealed_elapsed_ms,effective_elapsed_ms,?)+1),?,?
   FROM insei_world_rule_state WHERE id=1 AND revision=?
   AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${holderGuard} AND ${role.sql} AND ${paidGuard.sql} AND ${targetGuard.sql}
   ON CONFLICT DO NOTHING`,user.id,body.requestId,digest,JSON.stringify(receipt),clock.elapsedMs,nonce,at,body.expectedRulesRevision,user.id,body.expectedRevision,body.deviceId,at,h.worldClockId,clock.revision,at,at,JSON.stringify([holder.user_id,holder.succession_id,holder.kind]),...role.args,...paidGuard.args,...targetGuard.args),
  ...(custom?[S(db,`INSERT INTO insei_world_rule_plans(plan_id,plan_json,created_at) SELECT ?,?,? WHERE ${gate} ON CONFLICT(plan_id) DO NOTHING`,plan.id,JSON.stringify(plan),at,...args)]:[]),
  target?S(db,`UPDATE insei_world_rule_state SET revision=?,effective_elapsed_ms=(SELECT json_extract(result_json,'$.effectiveElapsedMs') FROM insei_world_rule_requests WHERE actor_id=? AND request_id=?) WHERE id=1 AND ${gate}`,revision,user.id,body.requestId,...args)
   :S(db,`UPDATE insei_world_rule_state SET revision=?,plan_id=?,effective_elapsed_ms=(SELECT json_extract(result_json,'$.effectiveElapsedMs') FROM insei_world_rule_requests WHERE actor_id=? AND request_id=?),actor_id=?,actor_name=?,actor_title=?,updated_at=? WHERE id=1 AND ${gate}`,revision,plan.id,user.id,body.requestId,user.id,holder.name,holderDto(holder).title,at,...args),
  S(db,`INSERT INTO insei_world_rule_events(revision,plan_id,effective_elapsed_ms,result_json,created_at)
   SELECT ?,?,json_extract(result_json,'$.effectiveElapsedMs'),result_json,created_at FROM insei_world_rule_requests WHERE actor_id=? AND request_id=? AND commit_token=?`,revision,plan.id,...args),
  ...(target?[
   S(db,`INSERT INTO insei_player_rule_events(revision,target_user_id) SELECT ?,? WHERE ${gate}`,revision,target.id,...args),
   S(db,`INSERT INTO insei_player_rule_state(target_user_id,plan_id,revision,effective_elapsed_ms,actor_id,actor_name,actor_title,updated_at)
    SELECT ?,?,?,json_extract(result_json,'$.effectiveElapsedMs'),?,?,?,? FROM insei_world_rule_requests WHERE actor_id=? AND request_id=? AND commit_token=?
    ON CONFLICT(target_user_id) DO UPDATE SET plan_id=excluded.plan_id,revision=excluded.revision,effective_elapsed_ms=excluded.effective_elapsed_ms,actor_id=excluded.actor_id,actor_name=excluded.actor_name,actor_title=excluded.actor_title,updated_at=excluded.updated_at`,target.id,plan.id,revision,user.id,holder.name,holderDto(holder).title,at,...args)
  ]:[]),
  h.achievementStatement(db,user.id,inseiWorldRuleAchievement(receipt),at,gate,args)
 ]);
 const accepted=await findReceipt(db,user.id,body.requestId,digest,h);
 if(!accepted){await h.requireAccountAccess(db,user);await requireReviewedRuleTarget(db,target,h);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'INSEI_RULES_CHANGED',CHANGED);}
 return result(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
export async function handleInseiWorldRules(ctx) {
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 if(ctx.method==='GET'&&ctx.path==='/insei/rules') {
  const keys=[...ctx.url.searchParams.keys()],goal=ctx.url.searchParams.get('goal')||'balanced';
  if(keys.includes('playerQuery')){
   if(keys.length!==1)ctx.helpers.fail(400,'INVALID_INPUT','プレイヤー検索の条件を確認してください。');
   const holder=await S(ctx.db,HOLDER,ctx.now,ctx.now).first();if(holder?.user_id!==ctx.user.id||ctx.user.expulsion_pending)ctx.helpers.fail(403,'INSEI_HOLDER_REQUIRED',ACCESS);
   const guard=combine(ctx.helpers.roleCommitGuard(ctx.user),{sql:`COALESCE((SELECT json_array(user_id,succession_id,kind) FROM (${HOLDER})), '')=?`,args:[ctx.now,ctx.now,JSON.stringify([holder.user_id,holder.succession_id,holder.kind])]});
   ctx.helpers.registerResponseGuard?.({...guard,code:'INSEI_RULES_CHANGED',message:CHANGED});
   return{ok:true,targets:await searchRuleTargets(ctx.db,ctx.url.searchParams.get('playerQuery'),ctx.helpers)};
  }
  if(keys.length>2||new Set(keys).size!==keys.length||keys.some(key=>!['goal','targetPlayerId'].includes(key))||!WORLD_RULE_GOALS.some(item=>item.id===goal))ctx.helpers.fail(400,'INVALID_INPUT','院政AIの目標と対象を選んでください。');
  return {ok:true,worldRules:await display(ctx,goal,ctx.url.searchParams.has('targetPlayerId')?ctx.helpers.idField(ctx.url.searchParams.get('targetPlayerId'),'対象の領主'):null)};
 }
 if(ctx.method==='POST'&&ctx.path==='/insei/rules/adopt'&&![...ctx.url.searchParams].length)return adopt(ctx);
 if(ctx.method==='POST'&&ctx.path==='/insei/rules/interpret'&&![...ctx.url.searchParams].length)return interpret(ctx);
 ctx.helpers.fail(404,'NOT_FOUND','天下令の操作が見つかりません。');
}
