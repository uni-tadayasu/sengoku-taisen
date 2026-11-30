// Public Sento activity is derived from accepted state transitions and immutable
// receipts. Never copy private logs, free-written drafts, balances or tax payers.
import './game-runtime.js';
import {INSEI_POLICIES,INSEI_DUTIES,INSEI_DECREES,INSEI_PROJECTS} from './insei-catalog.js';

const BASE='sento_gosho',BASE_NAME='仙洞御所';
const CATALOG={policy:INSEI_POLICIES,duty:INSEI_DUTIES,decree:INSEI_DECREES,project:INSEI_PROJECTS};
const ASSET_NAMES={all:'全資産',gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材',magatama:'勾玉'};
const event=(key,kind,targetId,targetName,value,title,detail='')=>({key,kind,targetId,targetName,value,title,detail});
const validLevel=value=>Number.isSafeInteger(value)&&value>=1;

export function sentoSaveAchievements(before,after){
 const old=before?.state,next=after?.state,campaignId=next?.walking?.campaignId;
 // Initial migration, imports into a new campaign and unchanged reads do not
 // announce historic work. Later completed levels have no milestone ceiling.
 if(!old||!next||!campaignId||campaignId!==old.walking?.campaignId||!old.sentoDevelopment||!next.sentoDevelopment)return[];
 const result=[],definitions=new Map(globalThis.SENGOKU_DATA.buildings.map(item=>[item.id,item]));
 for(const id of globalThis.SENGOKU_DATA.sentoRules.facilityIds){
  const from=old.sentoDevelopment.buildings[id],to=next.sentoDevelopment.buildings[id],definition=definitions.get(id);
  if(definition&&validLevel(from)&&validLevel(to)&&to>from)result.push(event(`sento-building:${campaignId}:${id}:${to}`,'sento-building',id,definition.name,to,`${BASE_NAME}の${definition.name} Lv.${to}の普請を達成`,'仙洞御所の施設育成へ成長が反映されました。'));
 }
 const from=old.castles?.[BASE]?.level,to=next.castles?.[BASE]?.level;
 if(validLevel(from)&&validLevel(to)&&to>from&&(old.home===BASE||next.home===BASE))result.push(event(`sento-castle:${campaignId}:${to}`,'sento-castle',BASE,BASE_NAME,to,`${BASE_NAME}の城郭 Lv.${to}の強化を達成`,'仙洞御所の城郭へ成長が反映されました。'));
 return result;
}

export function inseiActionAchievement(receipt){
 const entry=CATALOG[receipt.kind]?.find(item=>item.id===receipt.targetId);
 if(!entry)throw Error('Unknown committed Insei action');
 const quantity=Number.isSafeInteger(receipt.quantity)&&receipt.quantity>=1?receipt.quantity:1;
 let title,detail;
 if(receipt.kind==='policy'){
  title=`${BASE_NAME}で施策「${entry.name}」を${receipt.enabled?'実施':'停止'}`;
  detail=receipt.enabled?'院政庁で施策を有効にしました。':'院政庁で施策を停止しました。';
 }else if(receipt.kind==='duty'){
  title=`${BASE_NAME}で政務「${entry.name}」を完了${quantity>1?'（'+quantity+'回）':''}`;
  detail='院政庁で政務を執り行いました。';
 }else if(receipt.kind==='decree'){
  title=`${BASE_NAME}から院宣「${entry.name}」を発布`;
  // Decree text is a public, fixed catalogue entry; arbitrary AI prose never
  // enters this path, even if an unrelated receipt contains a text property.
  detail=entry.text;
 }else{
  title=`${BASE_NAME}で事業「${entry.name}」に投資${quantity>1?'（'+quantity+'口）':''}`;
  const progress=receipt.projectChanges?.find(change=>change.id===entry.id);
  detail=Number.isSafeInteger(progress?.level)&&progress.level>=0?`事業「${entry.name}」の整備を進めました（Lv.${progress.level}）。`:'院政庁で事業の整備を進めました。';
 }
 return event(`insei:${receipt.kind}:${receipt.id}`,'insei-'+receipt.kind,entry.id,entry.name,quantity,title,String(detail||'').slice(0,300));
}

export function inseiTaxAchievement(receipt,{muromachi=false}={}){
 if(!Number.isSafeInteger(receipt.ratePercent)||receipt.ratePercent<1||receipt.ratePercent>100||!Object.hasOwn(ASSET_NAMES,receipt.resource))throw Error('Invalid committed Insei tax');
 const base=muromachi?'muromachi_dono':BASE,name=muromachi?'室町殿':BASE_NAME;
 return event('insei-tax:'+receipt.id,'insei-tax',base,name,receipt.ratePercent,`${name}で全国徴税を実施`,`税率${receipt.ratePercent}%、対象資産：${ASSET_NAMES[receipt.resource]}。`);
}

export function inseiOnmyojiAchievement(receipt){
 if(receipt.kind!=='onmyoji'||!receipt.target?.castleId||!receipt.target?.castleName)throw Error('Invalid committed onmyoji transfer');
 return event('insei-onmyoji:'+receipt.id,'insei-onmyoji',BASE,BASE_NAME,1,`${BASE_NAME}から陰陽師に資源奪取を命令`,`${receipt.target.castleName}への命令を完了しました。`);
}

export function inseiWorldRuleAchievement(receipt){
 // Adopted summaries/effect labels are server-generated public rule data. The
 // private draft, interpretation receipt, sources and costs are not selected.
 const detail=typeof receipt.summary==='string'?receipt.summary:Array.isArray(receipt.effectLabels)?receipt.effectLabels.join('。'):'全領主の全拠点に共通するルールを更新しました。';
 if(receipt.scope==='player'){
  if(!receipt.target||typeof receipt.target.id!=='string'||typeof receipt.target.name!=='string'||!Array.isArray(receipt.overrideFields))throw Error('Invalid committed player rule');
  const title=receipt.clearOverrides?`${BASE_NAME}から${receipt.target.name}の個別天下令を解除`:`${BASE_NAME}から${receipt.target.name}への個別天下令を施行`;
  return event('insei-world-rule:'+receipt.id,'insei-world-rule',BASE,BASE_NAME,receipt.revision,title,`${receipt.target.name}の全拠点：${detail}`.slice(0,300));
 }
 const effects=receipt.effects,neutral=receipt.planId==='neutral'||effects&&['gold','rice','wood','stone'].every(key=>effects.production?.[key]===0)&&['constructionCostPercent','researchCostPercent','recruitCostPercent'].every(key=>effects[key]===0);
 return event('insei-world-rule:'+receipt.id,'insei-world-rule',BASE,BASE_NAME,receipt.revision,neutral?`${BASE_NAME}から天下令を解除`:`${BASE_NAME}から天下令を施行`,detail.slice(0,300));
}
