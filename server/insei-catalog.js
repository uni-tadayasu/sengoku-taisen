// Pure Insei catalog and accounting. Nothing here reads a clock, grants a role,
// changes a save or performs I/O; the route commits this quote atomically.
const CORE=['gold','rice','wood','stone'];
const MAX=Number.MAX_SAFE_INTEGER;
const BPS=10000;
const POLICY_ACTIVATION=500;
const POLICY_MAINTENANCE=100;
const clone=value=>JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const fail=(code,message)=>{const error=new Error(message);error.code=code;throw error;};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const day=value=>value===null||typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
function safe(value){if(value<0n||value>BigInt(MAX))fail('INSEI_PROGRESS_OVERFLOW','院政の数値を安全に処理できる範囲を超えます。数量を減らしてください。');return Number(value);}
const add=(left,right)=>safe(BigInt(left)+BigInt(right));
const multiply=(value,count)=>safe(BigInt(value)*BigInt(count));
const scale=(value,numerator,denominator=BPS,ceil=false)=>safe((BigInt(value)*BigInt(numerator)+(ceil?BigInt(denominator)-1n:0n))/BigInt(denominator));
const amounts=(value,count=1)=>Object.fromEntries(Object.entries(value).filter(([,n])=>n>0).map(([key,n])=>[key,multiply(n,count)]));
const overlaps=(left,right)=>left.some(value=>right.includes(value));
const STAT_KEYS=['actions','duties','decrees','investments','policyChanges'];
const initialStats=()=>Object.fromEntries(STAT_KEYS.map(key=>[key,0]));

export const INSEI_POLICIES=freeze([
 {id:'balanced',name:'融和の院政',category:'administration',tags:['all'],description:'すべての政務・院宣・事業投資で得る院威を10%増やします。',effects:{authorityBps:1000}},
 {id:'agriculture',name:'農政振興',category:'agriculture',tags:['agriculture'],description:'農政に関わる行動の事業進捗を20%、資源の返礼を10%増やします。',effects:{progressBps:2000,rewardBps:1000}},
 {id:'commerce',name:'商業振興',category:'commerce',tags:['commerce'],description:'商業に関わる行動の事業進捗を20%、資源の返礼を10%増やします。',effects:{progressBps:2000,rewardBps:1000}},
 {id:'culture',name:'寺社・文化振興',category:'culture',tags:['culture'],description:'寺社・文化に関わる行動の事業進捗を20%、院威を10%増やします。',effects:{progressBps:2000,authorityBps:1000}},
 {id:'relief',name:'救済と備蓄',category:'relief',tags:['relief'],description:'救済・備蓄に関わる行動の事業進捗を20%、院威を10%増やします。',effects:{progressBps:2000,authorityBps:1000}},
 {id:'learning',name:'学芸奨励',category:'learning',tags:['learning'],description:'学問・記録に関わる行動の事業進捗を20%、院威を10%増やします。',effects:{progressBps:2000,authorityBps:1000}},
 {id:'roads',name:'街道と普請',category:'construction',tags:['construction'],description:'普請に関わる行動の事業進捗を20%、資源の返礼を10%増やします。',effects:{progressBps:2000,rewardBps:1000}},
 {id:'diplomacy',name:'諸国融和',category:'diplomacy',tags:['diplomacy'],description:'評定・外交に関わる行動の事業進捗を20%、院威を10%増やします。',effects:{progressBps:2000,authorityBps:1000}}
].map(row=>({...row,activationCost:{gold:POLICY_ACTIVATION},maintenanceCost:{gold:POLICY_MAINTENANCE},effect:row.description+' 施行には金銭500、施行中は行動1回ごとに金銭100を使います。停止は無料です。'})));

export const INSEI_PROJECTS=freeze([
 {id:'irrigation',name:'治水・用水網',category:'agriculture',tags:['agriculture','construction'],description:'水路と堤を広げ、農政と救済を支える恒久事業です。',baseCost:{gold:1800,rice:400,wood:1000,stone:1000},effect:'農政・救済に関わる政務の兵糧返礼が増えます。',effectKind:'rice',effectTags:['agriculture','relief']},
 {id:'roads',name:'街道・交易網',category:'commerce',tags:['commerce','construction'],description:'市と街道を結び、諸国の商いと普請を支えます。',baseCost:{gold:1600,rice:400,wood:1200,stone:800},effect:'商業・普請に関わる政務の金銭返礼が増えます。',effectKind:'gold',effectTags:['commerce','construction']},
 {id:'temples',name:'寺社・文化院',category:'culture',tags:['culture','construction'],description:'寺社の修繕と文化の保護を積み重ねます。',baseCost:{gold:1600,rice:400,wood:1000,stone:1000},effect:'寺社・文化に関わる政務・院宣・投資で得る院威が増えます。',effectKind:'authority',effectTags:['culture']},
 {id:'academy',name:'院学・学芸所',category:'learning',tags:['learning'],description:'知識と技術を蓄え、院政のあらゆる事業を進めやすくします。',baseCost:{gold:2400,rice:400,wood:800,stone:400},effect:'すべての政務・院宣・投資で得る事業進捗が増えます。',effectKind:'progress',effectTags:['all']},
 {id:'granaries',name:'義倉・救済網',category:'relief',tags:['relief','construction'],description:'備蓄と救済の拠点を増やし、領民の暮らしを支えます。',baseCost:{gold:1200,rice:1000,wood:1200,stone:600},effect:'救済・備蓄に関わる政務・院宣・投資で得る院威が増えます。',effectKind:'authority',effectTags:['relief']},
 {id:'archives',name:'院庁・記録所',category:'diplomacy',tags:['learning','diplomacy'],description:'政務の記録と諸国の知見を、次の院政へ受け継ぎます。',baseCost:{gold:2000,rice:400,wood:1000,stone:600},effect:'評定・外交・記録に関わる政務・院宣・投資で得る院威が増えます。',effectKind:'authority',effectTags:['diplomacy','records']}
].map(row=>({...row,baseProgress:50,authority:25,effectDescription:row.effect+' 効果はLv.に応じて伸び、高段階では緩やかに成長します。',investmentDescription:'1口の基礎進捗は50。必要進捗は100＋現在Lv.×20、投資費用は現在Lv.ごとに基礎額の15%ずつ増えます。完成後の効果は次の行動から適用されます。'})));

export const INSEI_DUTIES=freeze([
 {id:'audience',name:'院庁評定',category:'diplomacy',tags:['diplomacy','records'],description:'評定の運営に資源を充て、院庁の記録と院威を積み重ねます。',cost:{gold:1200,rice:800,wood:400,stone:400},reward:{gold:300,rice:200,wood:100,stone:100},authority:20,projectId:'archives',progress:20},
 {id:'relief',name:'領民救済',category:'relief',tags:['relief'],description:'兵糧を救済へ届け、義倉・救済網の整備を進めます。',cost:{rice:2000},reward:{rice:400},authority:25,projectId:'granaries',progress:30},
 {id:'temples',name:'寺社整備',category:'culture',tags:['culture','construction'],description:'木材と石材で寺社を修繕し、文化院の整備を進めます。',cost:{wood:1000,stone:1000},reward:{wood:200,stone:200},authority:25,projectId:'temples',progress:30},
 {id:'waterworks',name:'水路普請',category:'agriculture',tags:['agriculture','construction'],description:'水路の普請を支え、治水・用水網を広げます。',cost:{gold:800,rice:800,wood:600,stone:600},reward:{rice:300,wood:100,stone:100},authority:20,projectId:'irrigation',progress:30},
 {id:'market_audit',name:'市の整備',category:'commerce',tags:['commerce'],description:'市の設備と取引記録を整え、街道・交易網を育てます。',cost:{gold:1600,rice:400},reward:{gold:600,rice:100},authority:20,projectId:'roads',progress:25},
 {id:'roadworks',name:'街道修復',category:'construction',tags:['construction','commerce'],description:'街道の普請に資金と資材を投じ、交易網を修復します。',cost:{gold:1200,wood:700,stone:500},reward:{gold:300,wood:150,stone:100},authority:20,projectId:'roads',progress:30},
 {id:'scholarship',name:'学芸振興',category:'learning',tags:['learning'],description:'学びの場を支え、院学・学芸所の知見を蓄えます。',cost:{gold:1500,rice:500},reward:{gold:300,rice:100},authority:25,projectId:'academy',progress:30},
 {id:'archives',name:'記録編纂',category:'learning',tags:['learning','records'],description:'政務と諸国の記録を編纂し、院庁・記録所へ受け継ぎます。',cost:{gold:1000,wood:500},reward:{gold:200,wood:100},authority:25,projectId:'archives',progress:30},
 {id:'seed_distribution',name:'種籾配布',category:'agriculture',tags:['agriculture','relief'],description:'種籾を届け、用水の整備と農政を進めます。',cost:{gold:600,rice:1200},reward:{gold:100,rice:400},authority:20,projectId:'irrigation',progress:25},
 {id:'storekeeping',name:'備蓄点検',category:'relief',tags:['relief','learning'],description:'備蓄と帳簿を点検し、義倉・救済網を充実させます。',cost:{gold:500,rice:1200,wood:500},reward:{rice:400,wood:100},authority:20,projectId:'granaries',progress:25},
 {id:'festival',name:'文化奉納',category:'culture',tags:['culture','learning'],description:'文化と学芸の催しを支え、寺社・文化院の知見を積み重ねます。',cost:{gold:1000,rice:1000,wood:400},reward:{gold:200,rice:200,wood:100},authority:30,projectId:'temples',progress:25},
 {id:'mediation',name:'諸国調停',category:'diplomacy',tags:['diplomacy','relief'],description:'諸国の意見を集めて調停し、院庁の経験と院威を高めます。',cost:{gold:1200,rice:600},reward:{gold:200,rice:100},authority:30,projectId:'archives',progress:30}
].map(row=>({...row,effect:`院威の基礎値 +${row.authority}・対応事業の基礎進捗 +${row.progress}。施策と事業の効果が加わります。`} )));

export const INSEI_DECREES=freeze([
 {id:'peace',name:'天下安寧の院宣',category:'diplomacy',tags:['diplomacy'],text:'諸国の融和を願い、領民の安寧と穏やかな世の実現に努めるべし。',cost:{gold:1000,rice:500},projectId:'archives'},
 {id:'harvest',name:'五穀豊穣の院宣',category:'agriculture',tags:['agriculture'],text:'田畑と水利を守り、耕作を励まし、豊かな実りを領民と分かち合うべし。',cost:{gold:500,rice:1000},projectId:'irrigation'},
 {id:'commerce',name:'商業繁栄の院宣',category:'commerce',tags:['commerce'],text:'街道と市の秩序を整え、諸国の往来と公正なる商いを育むべし。',cost:{gold:1200,wood:300},projectId:'roads'},
 {id:'culture',name:'文化興隆の院宣',category:'culture',tags:['culture'],text:'学問と芸能を尊び、先人の知恵を伝え、諸国の文化を育てるべし。',cost:{gold:800,wood:400},projectId:'temples'},
 {id:'relief',name:'領民救恤の院宣',category:'relief',tags:['relief'],text:'困窮する領民に心を寄せ、備蓄を生かし、互いの暮らしを支えるべし。',cost:{rice:1500},projectId:'granaries'},
 {id:'temples',name:'寺社護持の院宣',category:'culture',tags:['culture','construction'],text:'寺社と里の営みを守り、普請を進め、安らかな祈りの場を整えるべし。',cost:{wood:800,stone:800},projectId:'temples'},
 {id:'learning',name:'学問奨励の院宣',category:'learning',tags:['learning'],text:'学びの門を広く開き、知識と技術を伝え、次の世代を育むべし。',cost:{gold:1200,wood:300},projectId:'academy'},
 {id:'roads',name:'街道修復の院宣',category:'construction',tags:['construction','commerce'],text:'橋と街道を修め、旅人と荷の往来を守り、諸国の結びつきを強めるべし。',cost:{wood:700,stone:700},projectId:'roads'},
 {id:'justice',name:'公正裁許の院宣',category:'diplomacy',tags:['diplomacy','records'],text:'訴えをよく聞き、記録を確かめ、公正な裁許によって民の信を守るべし。',cost:{gold:1500},projectId:'archives'},
 {id:'diplomacy',name:'諸国和睦の院宣',category:'diplomacy',tags:['diplomacy','relief'],text:'互いの言葉に耳を傾け、争いを鎮め、諸国の協力によって暮らしを支えるべし。',cost:{gold:1000,rice:500},projectId:'archives'},
 {id:'waterworks',name:'治水勧農の院宣',category:'agriculture',tags:['agriculture','construction'],text:'堤と水路を守り、雨水を生かし、田畑と里の実りを長く育むべし。',cost:{gold:500,wood:500,stone:500},projectId:'irrigation'},
 {id:'succession',name:'後世継承の院宣',category:'learning',tags:['learning','records'],text:'政務の知恵と諸国の記録を次代へ伝え、積み重ねた営みを絶やさぬよう努めるべし。',cost:{gold:1200,wood:300},projectId:'academy'}
].map(row=>({...row,description:'文面を公開し、院威と対応する事業の進捗を得ます。各地の収入・建設ルールは、この院宣では変更しません。',effect:'文面を公開し、院威の基礎値 +20・対応事業の基礎進捗 +10。施策と事業の効果が加わります。',reward:{},authority:20,progress:10})));

const POLICIES=new Map(INSEI_POLICIES.map(row=>[row.id,row]));
const PROJECTS=new Map(INSEI_PROJECTS.map(row=>[row.id,row]));
const CATALOGS={policy:INSEI_POLICIES,duty:INSEI_DUTIES,decree:INSEI_DECREES,project:INSEI_PROJECTS};
export function initialInseiAccount(){return{version:2,activePolicies:['balanced'],authority:0,projects:Object.fromEntries(INSEI_PROJECTS.map(row=>[row.id,{level:0,progress:0}])),stats:initialStats(),lastDay:null};}
export function projectRequiredProgress(level){if(!integer(level))fail('INVALID_INPUT','事業の段階が正しくありません。');return safe(100n+20n*BigInt(level));}
// This approaches 30% without introducing a maximum project level.
export function projectEffectBps(level){if(!integer(level))fail('INVALID_INPUT','事業の段階が正しくありません。');return Number(3000n*BigInt(level)/(BigInt(level)+10n));}
export function normalizeInseiAccount(raw){
 if(raw===null||raw===undefined)return initialInseiAccount();
 if(!object(raw)||![1,2].includes(raw.version)||!integer(raw.authority))fail('INSEI_ACCOUNT_INVALID','院政の育成記録が正しくありません。');
 if(raw.version===1){
  if(Object.keys(raw).some(key=>!['version','policyId','policyChangedDay','authority','lastDay'].includes(key))||!POLICIES.has(raw.policyId)||!day(raw.lastDay??null)||!day(raw.policyChangedDay??null))fail('INSEI_ACCOUNT_INVALID','院政の育成記録が正しくありません。');
  return{...initialInseiAccount(),activePolicies:[raw.policyId],authority:raw.authority,lastDay:raw.lastDay??null};
 }
 if(Object.keys(raw).some(key=>!['version','activePolicies','authority','projects','stats','lastDay'].includes(key))||!Array.isArray(raw.activePolicies)||raw.activePolicies.length>INSEI_POLICIES.length||new Set(raw.activePolicies).size!==raw.activePolicies.length||raw.activePolicies.some(id=>!POLICIES.has(id))||!object(raw.projects)||Object.keys(raw.projects).length!==INSEI_PROJECTS.length||Object.keys(raw.projects).some(id=>!PROJECTS.has(id))||!day(raw.lastDay??null))fail('INSEI_ACCOUNT_INVALID','院政の育成記録が正しくありません。');
 const stats=raw.stats===undefined?initialStats():raw.stats;if(!object(stats)||Object.keys(stats).length!==STAT_KEYS.length||!STAT_KEYS.every(key=>integer(stats[key])))fail('INSEI_ACCOUNT_INVALID','院政の活動記録が正しくありません。');
 const projects={};
 for(const {id} of INSEI_PROJECTS){const row=raw.projects[id];if(!object(row)||Object.keys(row).length!==2||!integer(row.level)||!integer(row.progress))fail('INSEI_ACCOUNT_INVALID','院政の事業進捗が正しくありません。');const required=projectRequiredProgress(row.level);if(row.progress>=required)fail('INSEI_ACCOUNT_INVALID','院政の事業進捗が正しくありません。');projects[id]={level:row.level,progress:row.progress};}
 return{version:2,activePolicies:INSEI_POLICIES.filter(row=>raw.activePolicies.includes(row.id)).map(row=>row.id),authority:raw.authority,projects,stats:clone(stats),lastDay:raw.lastDay??null};
}

const LEVELS=[{at:0,name:'院政の始まり'},{at:100,name:'院庁整備'},{at:300,name:'領民安堵'},{at:700,name:'文治興隆'},{at:1500,name:'院徳隆盛'}];
export function authorityState(points){
 if(!integer(points))fail('INSEI_ACCOUNT_INVALID','院威の値が正しくありません。');
 if(points<1500){let index=0;for(let i=1;i<LEVELS.length;i++)if(points>=LEVELS[i].at)index=i;return{points,level:index+1,name:LEVELS[index].name,levelStart:LEVELS[index].at,nextLevelAt:LEVELS[index+1].at,totalLevels:null,cap:null};}
 const tier=Number((BigInt(points)-1500n)/1000n),start=safe(1500n+BigInt(tier)*1000n);
 return{points,level:5+tier,name:tier===0?'院徳隆盛':'院徳継承 '+tier,levelStart:start,nextLevelAt:start<=MAX-1000?start+1000:null,totalLevels:null,cap:null};
}

function actionEffects(state,entry){
 let authorityBps=0,progressBps=0,rewardBps=0;
 const matchedPolicies=[],matchedProjects=[],resources=Object.fromEntries(CORE.map(key=>[key,0]));
 for(const id of state.activePolicies){const policy=POLICIES.get(id);if(!policy.tags.includes('all')&&!overlaps(policy.tags,entry.tags))continue;matchedPolicies.push(id);authorityBps+=policy.effects.authorityBps||0;progressBps+=policy.effects.progressBps||0;rewardBps+=policy.effects.rewardBps||0;}
 for(const project of INSEI_PROJECTS){const value=projectEffectBps(state.projects[project.id].level);if(!value||!project.effectTags.includes('all')&&!overlaps(project.effectTags,entry.tags))continue;matchedProjects.push(project.id);if(project.effectKind==='authority')authorityBps+=value;else if(project.effectKind==='progress')progressBps+=value;else resources[project.effectKind]+=value;}
 for(const key of CORE)resources[key]+=rewardBps;
 return{authorityBps,progressBps,rewardBps:resources,matchedPolicies,matchedProjects,maintenanceCost:{gold:POLICY_MAINTENANCE*state.activePolicies.length}};
}
function advanceProject(state,id,gained){
 const from=state.projects[id],row={...from};let remaining=add(row.progress,gained),levelsGained=0;
 while(remaining>=projectRequiredProgress(row.level)){remaining-=projectRequiredProgress(row.level);row.level=add(row.level,1);levelsGained++;}
 row.progress=remaining;state.projects[id]=row;
 return{id,fromLevel:from.level,fromProgress:from.progress,level:row.level,progress:row.progress,requiredProgress:projectRequiredProgress(row.level),progressGained:gained,levelsGained};
}

export function quoteInseiAction(account,input){
 const state=normalizeInseiAccount(account),nextState=clone(state);
 if(!object(input)||!Object.hasOwn(CATALOGS,input.kind)||typeof input.targetId!=='string')fail('INVALID_INPUT','一覧にある院政の行動を選んでください。');
 const {kind,targetId}=input,quantity=input.quantity===undefined?1:input.quantity,entry=CATALOGS[kind].find(row=>row.id===targetId);
 if(!entry||!Number.isSafeInteger(quantity)||quantity<1||quantity>100||['policy','decree'].includes(kind)&&quantity!==1||kind!=='policy'&&input.enabled!==undefined)fail('INVALID_INPUT','院政の対象と数量を確認してください。');
 const identity={kind,targetId,quantity,name:entry.name,category:entry.category,tags:[...entry.tags]};
 nextState.stats.actions=add(nextState.stats.actions,1);
 const countKey={policy:'policyChanges',duty:'duties',decree:'decrees',project:'investments'}[kind];nextState.stats[countKey]=add(nextState.stats[countKey],quantity);
 if(kind==='policy'){
  if(typeof input.enabled!=='boolean')fail('INVALID_INPUT','施策を施行するか停止するかを指定してください。');
  const selected=state.activePolicies.includes(targetId);if(selected===input.enabled)fail('INSEI_POLICY_SELECTED',selected?'すでに施行中の施策です。':'すでに停止中の施策です。');
  nextState.activePolicies=INSEI_POLICIES.filter(row=>row.id===targetId?input.enabled:state.activePolicies.includes(row.id)).map(row=>row.id);
  const cost=input.enabled?{gold:POLICY_ACTIVATION}:{};
  return{...identity,enabled:input.enabled,nextState,cost,reward:{},authorityGained:0,authorityOffered:0,projectChanges:[],completedProjects:[],unit:{cost:{...cost},reward:{},authorityGained:0,authorityOffered:0,progressGained:0},effects:null};
 }
 const effects=actionEffects(state,entry),unitCost=kind==='project'?Object.fromEntries(Object.entries(entry.baseCost).map(([key,value])=>[key,scale(value,add(100,multiply(state.projects[targetId].level,15)),100,true)])):{...entry.cost};
 unitCost.gold=add(unitCost.gold||0,effects.maintenanceCost.gold);if(!unitCost.gold)delete unitCost.gold;
 const unitReward={};
 for(const [key,value] of Object.entries(entry.reward||{})){
  // Every refundable resource was paid in this same action. Policy/project
  // combinations can never turn repeated actions into a source of that asset.
  if(!CORE.includes(key))fail('INVALID_INPUT','院政の返礼資源が正しくありません。');
  const offered=scale(value,BPS+effects.rewardBps[key]);
  const refundable=Math.min(offered,scale(unitCost[key]||0,8000));if(refundable>0)unitReward[key]=refundable;
 }
 const authority=scale(entry.authority,BPS+effects.authorityBps),progress=scale(kind==='project'?entry.baseProgress:entry.progress,BPS+effects.progressBps),authorityGained=multiply(authority,quantity),progressGained=multiply(progress,quantity),projectId=kind==='project'?targetId:entry.projectId;
 nextState.authority=add(state.authority,authorityGained);
 const change=advanceProject(nextState,projectId,progressGained),completedProjects=change.levelsGained?[{id:projectId,levelsGained:change.levelsGained,level:change.level}]:[];
 return{...identity,nextState,cost:amounts(unitCost,quantity),reward:amounts(unitReward,quantity),authorityGained,authorityOffered:authorityGained,projectChanges:[change],completedProjects,unit:{cost:amounts(unitCost),reward:amounts(unitReward),authorityGained:authority,authorityOffered:authority,progressGained:progress},effects};
}
