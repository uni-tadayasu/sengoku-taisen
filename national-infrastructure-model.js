/* 全国の天下普請。Browser/Worker share this pure, deterministic catalogue and
 * quote model. Effect values are FRACTIONS: 0.0025 means 0.25 percent.
 * Ownership, accepted time intervals and payments are server-authoritative. */
(function (root) {
  'use strict';
  const DAY = 86400000, HISTORY_WINDOW_MS = 2 * DAY, MAX_HISTORY = 128;
  const MAX_LEVEL = 20, ASSET_CAP = 100000000, MAX_LEASE_DAYS = 31;
  const RESOURCE_KEYS = ['gold', 'rice', 'wood', 'stone'];
  const REGIONS = ['東北', '関東', '甲信越', '北陸', '東海', '近畿', '中国', '四国', '九州'];
  const CATEGORIES = [
    {id:'roads',name:'街道・交通',description:'進軍と帰還を支える道を整える。'},
    {id:'waterways',name:'港湾・水運',description:'地域の移動と産業を支える水運設備。'},
    {id:'agriculture',name:'治水・農業',description:'兵糧の生産と地域の普請を支える。'},
    {id:'industry',name:'資源・産業',description:'資材の生産、建設、武具の整備を支える。'},
    {id:'logistics',name:'交易・物流',description:'地域の収入、補給、資材の活用を支える。'},
    {id:'relief',name:'生活・救護',description:'育成キャラクターの回復と拠点の修繕を支える。'},
    {id:'culture',name:'学問・文化',description:'育成と交流のために全国へ出資する。'},
    {id:'communications',name:'伝令・復旧',description:'移動、巡察、施設の修繕を支える。'}
  ];
  const EFFECTS = {
    marchReduction:{name:'進軍・帰還時間',label:'進軍・帰還時間短縮',cap:.20,direction:'decrease',unit:'fraction'},
    goldProduction:{name:'金銭生産',label:'金銭生産',cap:.10,direction:'increase',unit:'fraction'},
    riceProduction:{name:'兵糧生産',label:'兵糧生産',cap:.10,direction:'increase',unit:'fraction'},
    woodProduction:{name:'木材生産',label:'木材生産',cap:.10,direction:'increase',unit:'fraction'},
    stoneProduction:{name:'石材生産',label:'石材生産',cap:.10,direction:'increase',unit:'fraction'},
    constructionReduction:{name:'天下普請の工期',label:'天下普請の工期短縮',cap:.20,direction:'decrease',unit:'fraction'},
    repairBonus:{name:'城郭修繕量',label:'城郭修繕量',cap:.20,direction:'increase',unit:'fraction'},
    heroExperience:{name:'育成経験値',label:'育成経験値',cap:.20,direction:'increase',unit:'fraction'},
    healingReduction:{name:'体力回復の兵糧',label:'体力回復の兵糧軽減',cap:.20,direction:'decrease',unit:'fraction'},
    equipmentReduction:{name:'武具購入・強化費',label:'武具購入・強化費軽減',cap:.15,direction:'decrease',unit:'fraction'}
  };
  const CATEGORY_COSTS = {
    roads:[12,5,10,14], waterways:[16,5,18,16], agriculture:[10,7,12,16], industry:[14,5,12,12],
    logistics:[12,8,12,10], relief:[10,14,8,10], culture:[16,10,10,10], communications:[12,6,10,12]
  };
  // Every catalogue entry has actual regional bonuses. Descriptions deliberately
  // avoid promising separate ship inventories, new disasters, or free grants.
  const ROWS = [
    ['highway','幹線街道','roads','主要道を整え、地域を発つ部隊の移動時間を短縮する。',{marchReduction:.003},2],
    ['branch_road','支線街道','roads','城下と主要道を結び、移動と普請を支援する。',{marchReduction:.002,constructionReduction:.001},0],
    ['great_bridge','大橋','roads','川を越える往来を整え、移動と地域の商業を支える。',{marchReduction:.0025,goldProduction:.0005},2],
    ['mountain_pass','峠道','roads','山道を整備し、移動と城郭への資材供給を支える。',{marchReduction:.0025,repairBonus:.0005},1],
    ['cliff_path','桟道','roads','険しい経路を整え、移動と普請作業を支える。',{marchReduction:.002,constructionReduction:.001},1],
    ['post_town','宿場町','roads','休息と補給の拠点を整え、移動と体力回復を支える。',{marchReduction:.001,healingReduction:.002},0],
    ['relay_stable','伝馬所','roads','継ぎ馬の拠点に出資し、移動と兵糧の流通を支える。',{marchReduction:.0025,riceProduction:.0005},0],
    ['waymarks','道標・里程標','roads','道の案内を整え、移動と巡察による育成を支える。',{marchReduction:.002,heroExperience:.001},0],
    ['trading_port','交易港','waterways','地域の港へ出資し、移動と金銭生産を支える。',{marchReduction:.002,goldProduction:.001},1],
    ['river_landing','河岸・船着場','waterways','河岸の荷扱いを整え、移動と木材供給を支える。',{marchReduction:.002,woodProduction:.001},0],
    ['river_route','河川水運路','waterways','水運の整備に出資し、移動と兵糧供給を支える。',{marchReduction:.002,riceProduction:.001},1],
    ['canal','運河','waterways','大規模な水路を普請し、移動と地域の建設を支える。',{marchReduction:.003,constructionReduction:.001},2],
    ['shipyard','造船所','waterways','船大工の工房を整え、木材生産と普請を支える。',{woodProduction:.001,constructionReduction:.002},1],
    ['dry_dock','船渠・修船所','waterways','修船技術に出資し、城郭修繕と移動を支える。',{repairBonus:.002,marchReduction:.001},1],
    ['beacon','灯明台','waterways','航路を案内する灯を整え、移動と商業を支える。',{marchReduction:.002,goldProduction:.0005},0],
    ['breakwater','防波堤','waterways','港の外周を普請し、地域の修繕と石材生産を支える。',{repairBonus:.002,stoneProduction:.001},2],
    ['levee','堤防','agriculture','河川沿いの普請へ出資し、兵糧生産と修繕を支える。',{riceProduction:.001,repairBonus:.002},2],
    ['sluice','水門・堰','agriculture','水の配分設備を整え、兵糧生産と普請を支える。',{riceProduction:.001,constructionReduction:.001},1],
    ['irrigation','用水路','agriculture','農地の用水を整え、地域の兵糧生産を高める。',{riceProduction:.002},1],
    ['reservoir','ため池・貯水池','agriculture','地域の水利へ出資し、兵糧生産と回復支援を整える。',{riceProduction:.001,healingReduction:.001},1],
    ['drainage','排水路','agriculture','用地の整備へ出資し、兵糧生産と普請を支える。',{riceProduction:.001,constructionReduction:.0015},0],
    ['common_fields','共同農地・新田','agriculture','共同農地の整備へ出資し、地域の兵糧生産を高める。',{riceProduction:.0025},1],
    ['seed_store','種籾蔵・苗代','agriculture','種苗の準備を支援し、地域の兵糧生産を高める。',{riceProduction:.0015},0],
    ['watermill','水車小屋','agriculture','水車による加工を支援し、兵糧と木材の生産を高める。',{riceProduction:.001,woodProduction:.001},0],
    ['logging_camp','共同伐採場','industry','共同伐採の事業へ出資し、地域の木材生産を高める。',{woodProduction:.0025},0],
    ['sawmill','製材所','industry','木材の加工を支援し、木材生産と普請を支える。',{woodProduction:.0015,constructionReduction:.0015},0],
    ['quarry','共同採石場','industry','共同採石の事業へ出資し、地域の石材生産を高める。',{stoneProduction:.0025},1],
    ['stonemason','石工場','industry','石工の加工場を整え、石材生産と普請を支える。',{stoneProduction:.0015,constructionReduction:.0015},0],
    ['ironworks','製鉄炉・たたら場','industry','金属加工を支援し、武具の費用と城郭修繕を支える。',{equipmentReduction:.002,repairBonus:.001},1],
    ['charcoal_kiln','炭焼窯','industry','燃料を準備する工房へ出資し、武具整備と木材生産を支える。',{equipmentReduction:.001,woodProduction:.001},0],
    ['public_smithy','共同鍛冶場','industry','地域の鍛冶に出資し、武具の購入・強化費を軽減する。',{equipmentReduction:.003},1],
    ['builders_lodge','普請職人詰所','industry','職人の活動費を負担し、普請時間を短縮する。',{constructionReduction:.003},0],
    ['central_market','中央市場','logistics','地域の商いへ出資し、金銭生産を高める。',{goldProduction:.0025},1],
    ['trade_house','交易会所','logistics','交易の拠点を整え、金銭生産と移動を支える。',{goldProduction:.0015,marchReduction:.001},0],
    ['transshipment','荷継場','logistics','物資の中継設備を整え、移動と普請を支える。',{marchReduction:.0015,constructionReduction:.0015},0],
    ['public_warehouse','公共倉庫','logistics','普請資材の取り扱いを整え、木材と石材の生産を支える。',{woodProduction:.001,stoneProduction:.001},1],
    ['relief_granary','義倉','logistics','救済の備蓄へ出資し、兵糧生産と体力回復を支える。',{riceProduction:.001,healingReduction:.002},0],
    ['supply_depot','兵站所','logistics','補給の拠点を整え、移動と兵糧生産を支える。',{marchReduction:.0015,riceProduction:.001},1],
    ['cargo_yard','荷役場','logistics','積み降ろしの作業場を整え、移動と金銭生産を支える。',{marchReduction:.0015,goldProduction:.001},0],
    ['weights_office','度量衡所','logistics','取引の整備へ出資し、金銭生産と武具の費用を支える。',{goldProduction:.001,equipmentReduction:.0015},0],
    ['public_well','共同井戸','relief','暮らしの水源を整え、体力回復と兵糧生産を支える。',{healingReduction:.0015,riceProduction:.0005},0],
    ['waterworks','上水路','relief','生活施設の給水を整え、体力回復と普請を支える。',{healingReduction:.002,constructionReduction:.001},2],
    ['infirmary','施薬院・救護所','relief','救護の運営費を負担し、体力回復の兵糧を軽減する。',{healingReduction:.003},1],
    ['herb_garden','薬草園','relief','薬草の栽培を支援し、体力回復の兵糧を軽減する。',{healingReduction:.002},0],
    ['soup_kitchen','炊き出し所','relief','炊き出しの活動へ出資し、回復と育成を支える。',{healingReduction:.0015,heroExperience:.001},0],
    ['public_bath','共同浴場','relief','休養の場を整え、体力回復と育成を支える。',{healingReduction:.001,heroExperience:.0015},0],
    ['recovery_hall','避難・復興支援所','relief','復興支援の活動費を負担し、修繕と普請を支える。',{repairBonus:.002,constructionReduction:.001},1],
    ['fire_watch','消防組詰所','relief','点検と修繕に出資し、城郭修繕量を高める。',{repairBonus:.003},0],
    ['academy','学問所','culture','学びの活動へ出資し、育成と普請の技術を支える。',{heroExperience:.002,constructionReduction:.001},1],
    ['village_school','寺子屋','culture','学びの場を整え、育成キャラクターの獲得経験値を高める。',{heroExperience:.002},0],
    ['library','書庫・文庫','culture','書物を収蔵し、育成と武具の整備技術を支える。',{heroExperience:.0015,equipmentReduction:.001},0],
    ['training_ground','共同訓練場','culture','演習の運営費を負担し、育成経験値を高める。',{heroExperience:.003},1],
    ['tournament_ground','御前試合場','culture','武芸の場へ出資し、育成と武具の費用を支える。',{heroExperience:.002,equipmentReduction:.001},2],
    ['tea_house','茶会所','culture','交流の場を整え、育成経験値と金銭生産を高める。',{heroExperience:.0015,goldProduction:.001},1],
    ['festival_ground','能舞台・祭礼広場','culture','芸能と祭礼の場へ出資し、育成経験値を高める。',{heroExperience:.003},2],
    ['shrine_grove','寺社・鎮守の杜','culture','境内の整備へ出資し、育成と体力回復を支える。',{heroExperience:.0015,healingReduction:.001},1],
    ['courier_station','飛脚所','communications','伝令の拠点を整え、移動と金銭生産を支える。',{marchReduction:.002,goldProduction:.0005},0],
    ['signal_tower','狼煙台','communications','伝達設備へ出資し、移動と城郭修繕を支える。',{marchReduction:.0015,repairBonus:.001},0],
    ['watchtower','見張櫓','communications','見回りの拠点を整え、城郭修繕と育成を支える。',{repairBonus:.0015,heroExperience:.001},0],
    ['cartography','地図編纂所','communications','地図の編纂に出資し、移動と育成を支える。',{marchReduction:.0015,heroExperience:.001},0],
    ['patrol_post','巡察詰所','communications','巡察の活動費を負担し、育成経験値を高める。',{heroExperience:.0025},0],
    ['relief_muster','救援集結所','communications','救援の準備拠点を整え、移動と体力回復を支える。',{marchReduction:.0015,healingReduction:.0015},1],
    ['repair_yard','公共修繕所','communications','公共の修繕活動へ出資し、修繕量と普請を支える。',{repairBonus:.0025,constructionReduction:.001},1],
    ['emergency_store','防災備蓄所','communications','修繕用の備えを整え、城郭修繕と石材生産を支える。',{repairBonus:.002,stoneProduction:.001},1]
  ];
  const STARTER_PLANS = [
    {id:'travel',name:'往来を整える',description:'街道・橋・港の三事業で移動を支援。',facilityIds:['highway','great_bridge','trading_port']},
    {id:'relief',name:'暮らしを支える',description:'井戸・義倉・救護所で兵糧と回復を支援。',facilityIds:['public_well','relief_granary','infirmary']},
    {id:'culture',name:'育成を支える',description:'訓練場・試合場・祭礼広場で育成に出資。',facilityIds:['training_ground','tournament_ground','festival_ground']}
  ];
  const recommended = new Set(STARTER_PLANS.flatMap(p=>p.facilityIds));
  const FACILITIES = ROWS.map(([id,name,category,description,effects,size],index)=>{
    const base = CATEGORY_COSTS[category],factor = size===2?1.1:size===1?1:.9;
    return {id,name,category,description,effects,number:index+1,recommended:recommended.has(id),
      baseCost:Object.fromEntries(RESOURCE_KEYS.map((key,i)=>[key,Math.round(base[i]*factor)*1000000])),baseMinutes:5+size*2};
  });
  const BY_ID = Object.fromEntries(FACILITIES.map(item=>[item.id,item]));
  const EFFECT_KEYS = Object.keys(EFFECTS), MAX_PROJECTS = REGIONS.length * FACILITIES.length;
  const RENOWN_TITLES = [
    {at:0,name:'普請の始まり'},{at:100,name:'街づくりの主'},{at:1000,name:'領国普請の主'},
    {at:5000,name:'大普請の主'},{at:20000,name:'天下造営の主'},{at:100000,name:'天下普請の大成者'}
  ];
  function object(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
  function integer(v,min=0,max=Number.MAX_SAFE_INTEGER){return Number.isSafeInteger(v)&&v>=min&&v<=max;}
  function finiteTime(v){return integer(v);}
  function facility(id){return typeof id==='string'&&Object.hasOwn(BY_ID,id)?BY_ID[id]:null;}
  function emptyEffects(){return Object.fromEntries(EFFECT_KEYS.map(key=>[key,0]));}
  function normalizeEffects(raw){
    return Object.fromEntries(EFFECT_KEYS.map(key=>[key,object(raw)&&Number.isFinite(raw[key])?Math.max(0,Math.min(EFFECTS[key].cap,raw[key])):0]));
  }
  function assetAmounts(raw){return Object.fromEntries(RESOURCE_KEYS.map(key=>[key,integer(raw?.[key])?raw[key]:0]));}
  function buildQuote(facilityId,currentLevel,regional={}){
    const item=facility(facilityId);
    if(!item||!integer(currentLevel,0,MAX_LEVEL))return{ok:false,code:'INVALID_FACILITY',message:'一覧から設備を選んでください。'};
    if(currentLevel>=MAX_LEVEL)return{ok:false,code:'MAX_LEVEL',facilityId,level:currentLevel,message:'この設備は最高レベルです。'};
    const targetLevel=currentLevel+1,scale=1+(targetLevel-1)*.075,cost=Object.fromEntries(RESOURCE_KEYS.map(key=>[key,Math.round(item.baseCost[key]*scale)]));
    const effect=normalizeEffects(regional),durationMs=Math.ceil((item.baseMinutes*60000+(targetLevel-1)*30000)*(1-effect.constructionReduction)/1000)*1000;
    return{ok:true,facilityId,level:currentLevel,targetLevel,cost,durationMs,initialMaintenanceMs:DAY,renown:targetLevel*20,message:''};
  }
  function maintenanceQuote(facilityId,level,days){
    const item=facility(facilityId);
    if(!item||!integer(level,1,MAX_LEVEL)||![1,3,7].includes(days))return{ok:false,code:'INVALID_MAINTENANCE',message:'完成した設備と、1日・3日・7日の維持期間を選んでください。'};
    const cost=Object.fromEntries(RESOURCE_KEYS.map(key=>[key,Math.round(item.baseCost[key]/50)*level*days]));
    return{ok:true,facilityId,level,days,cost,durationMs:days*DAY,message:''};
  }
  function normalizeProject(raw){
    if(!object(raw)||!REGIONS.includes(raw.region)||!facility(raw.facilityId)||!integer(raw.level,0,MAX_LEVEL))return null;
    const targetLevel=raw.targetLevel==null?0:raw.targetLevel;
    if(!integer(targetLevel,0,MAX_LEVEL)||(targetLevel&&targetLevel!==raw.level+1)||!targetLevel&&!raw.level)return null;
    const startedAt=raw.startedAt??0,completesAt=raw.completesAt??0,maintenanceUntil=raw.maintenanceUntil??0;
    const createdAt=raw.createdAt??0,activeFrom=raw.activeFrom??createdAt,previousMaintenanceUntil=raw.previousMaintenanceUntil??maintenanceUntil;
    if(![startedAt,completesAt,maintenanceUntil,createdAt,activeFrom,previousMaintenanceUntil].every(finiteTime)||activeFrom<createdAt||targetLevel&&(completesAt<startedAt||completesAt<createdAt))return null;
    if(raw.history!==undefined&&(!Array.isArray(raw.history)||raw.history.length>MAX_HISTORY))return null;
    const history=[];let end=0;
    for(const row of raw.history||[]){
      if(!object(row)||!integer(row.level,1,MAX_LEVEL)||!finiteTime(row.from)||!finiteTime(row.until)||row.until<=row.from||row.from<end||row.until>activeFrom)return null;
      history.push({level:row.level,from:row.from,until:row.until});end=row.until;
    }
    return{region:raw.region,facilityId:raw.facilityId,level:raw.level,targetLevel,startedAt,completesAt,maintenanceUntil,createdAt,activeFrom,previousMaintenanceUntil,history,
      investment:assetAmounts(raw.investment),renown:integer(raw.renown)?raw.renown:0};
  }
  function appendInterval(out,level,from,until){
    if(!level||until<=from)return;
    const last=out[out.length-1];
    if(last&&last.level===level&&last.until===from)last.until=until;
    else out.push({level,from,until});
  }
  function intervalsFor(project,from,to){
    const out=[];
    const append=(level,start,end)=>appendInterval(out,level,Math.max(from,start,project.createdAt),Math.min(to,end));
    for(const interval of project.history)append(interval.level,interval.from,interval.until);
    if(project.targetLevel){
      append(project.level,project.activeFrom,Math.min(project.previousMaintenanceUntil,project.completesAt));
      append(project.targetLevel,Math.max(project.activeFrom,project.completesAt),project.maintenanceUntil);
    }else append(project.level,project.activeFrom,project.maintenanceUntil);
    return out;
  }
  function projectIntervals(raw,from=0,to=Number.MAX_SAFE_INTEGER){
    const project=normalizeProject(raw);
    if(!project||!finiteTime(from)||!finiteTime(to)||to<=from)return[];
    return intervalsFor(project,from,to);
  }
  function historyThrough(raw,now){
    if(!finiteTime(now))return[];
    return projectIntervals(raw,Math.max(0,now-HISTORY_WINDOW_MS),now);
  }
  function projectView(raw,now=Date.now()){
    const project=normalizeProject(raw);
    if(!project||!finiteTime(now))return null;
    const building=project.targetLevel>0&&now<project.completesAt&&now>=project.startedAt;
    const effectiveLevel=now<project.createdAt?0:project.targetLevel&&now>=project.completesAt?project.targetLevel:project.level;
    const interval=intervalsFor(project,0,Number.MAX_SAFE_INTEGER).find(item=>item.from<=now&&now<item.until);
    const activeLevel=interval?.level||0,active=activeLevel>0;
    const total=Math.max(1,project.completesAt-project.startedAt),progress=project.targetLevel?Math.max(0,Math.min(1,(now-project.startedAt)/total)):1;
    const remainingMs=building?project.completesAt-now:0;
    const effects=emptyEffects();if(active)for(const [key,value]of Object.entries(facility(project.facilityId).effects))effects[key]=Math.min(EFFECTS[key].cap,Math.round(value*activeLevel*1000000)/1000000);
    return{...project,effectiveLevel,activeLevel,building,active,operational:active,progress,remainingMs,maintenanceRemainingMs:Math.max(0,project.maintenanceUntil-now),
      needsMaintenance:effectiveLevel>0&&!active,status:building?'building':effectiveLevel===0?'empty':active?'active':'paused',effects};
  }
  function projectList(value){return Array.isArray(value)?value:object(value)&&Array.isArray(value.projects)?value.projects:[];}
  function regionalEffects(value,region,now=Date.now()){
    const effects=emptyEffects();if(!REGIONS.includes(region)||!finiteTime(now))return effects;
    const seen=new Set();
    for(const raw of projectList(value).slice(0,MAX_PROJECTS)){
      if(raw?.region!==region)continue;
      const project=projectView(raw,now);if(!project)continue;
      if(seen.has(project.facilityId))continue;seen.add(project.facilityId);
      if(!project.active)continue;
      for(const key of EFFECT_KEYS)effects[key]=Math.min(EFFECTS[key].cap,Math.round((effects[key]+project.effects[key])*1000000)/1000000);
    }
    return effects;
  }
  function percent(value){return (Math.round(value*10000)/100).toLocaleString('ja-JP',{maximumFractionDigits:2})+'%';}
  function describeEffects(raw){
    const values=normalizeEffects(raw);
    return EFFECT_KEYS.filter(key=>values[key]>0).map(key=>({key,name:EFFECTS[key].name,value:values[key],cap:EFFECTS[key].cap,unit:'fraction',
      label:EFFECTS[key].name+' '+(EFFECTS[key].direction==='decrease'?'−':'+')+percent(values[key])}));
  }
  function renownStatus(value){
    const points=integer(value)?value:0;let index=0;for(let i=1;i<RENOWN_TITLES.length;i++)if(points>=RENOWN_TITLES[i].at)index=i;
    return{points,level:index+1,name:RENOWN_TITLES[index].name,nextAt:RENOWN_TITLES[index+1]?.at??null};
  }
  function summary(value,now=Date.now()){
    const all=[],seen=new Set();
    for(const raw of projectList(value).slice(0,MAX_PROJECTS)){
      const view=projectView(raw,now);if(!view)continue;const key=view.region+':'+view.facilityId;if(seen.has(key))continue;seen.add(key);all.push(view);
    }
    const counts=list=>({built:list.filter(p=>p.effectiveLevel>0).length,active:list.filter(p=>p.active).length,building:list.filter(p=>p.building).length,
      paused:list.filter(p=>p.effectiveLevel>0&&!p.active&&!p.building).length,totalLevels:list.reduce((sum,p)=>sum+p.effectiveLevel,0)});
    const totalInvestment=object(value)&&object(value.totalInvestment)?assetAmounts(value.totalInvestment):RESOURCE_KEYS.reduce((out,key)=>({...out,[key]:all.reduce((sum,p)=>sum+p.investment[key],0)}),{});
    const renown=object(value)&&integer(value.renown)?value.renown:all.reduce((sum,p)=>sum+p.renown,0);
    return{...counts(all),totalInvestment,renown,title:renownStatus(renown),totalProjects:all.length,maxProjects:MAX_PROJECTS,facilityCount:FACILITIES.length,
      regions:REGIONS.map(region=>({region,...counts(all.filter(p=>p.region===region)),effects:regionalEffects(all,region,now)}))};
  }
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;}
  const api=freeze({version:1,DAY,HISTORY_WINDOW_MS,MAX_HISTORY,MAX_LEVEL,ASSET_CAP,MAX_LEASE_DAYS,MAX_PROJECTS,RESOURCE_KEYS,REGIONS,CATEGORIES,FACILITIES,EFFECTS,EFFECT_KEYS,STARTER_PLANS,RENOWN_TITLES,
    facility,emptyEffects,normalizeEffects,assetAmounts,buildQuote,maintenanceQuote,normalizeProject,projectIntervals,historyThrough,projectView,regionalEffects,describeEffects,renownStatus,summary});
  root.SengokuInfrastructure=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
