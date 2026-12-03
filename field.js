/* Shared player bases: presentation only. Every action uses the app's guarded
 * request facade and the server's result; battles are never simulated here. */
(function(global){
'use strict';
const caches=new Map(),mounted=new WeakMap();
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const affiliationText=player=>global.SengokuPublicCourt?.affiliationText?.(player)||player?.clan||'';
const affiliationMarkup=player=>global.SengokuPublicCourt?.affiliationMarkup?.(player)||esc(affiliationText(player));
const number=value=>Number.isFinite(Number(value))?Number(value):0;
const integer=value=>Math.max(0,Math.floor(number(value)));
const num=value=>integer(value).toLocaleString('ja-JP');
const playerName=(name,evaluation,appearance=null,playerId='',avatarVersion,showAvatar=true)=>`<span class="player-evaluation-person">${showAvatar&&playerId?global.SengokuAvatar?.markup?.({id:playerId,name,avatarVersion},'inline')||'':''}${global.SengokuCityHonors?.slot?.(playerId)||''}<span class="player-evaluation-name" data-premium-player="${esc(playerId)}" data-premium-player-name="${esc(name)}">${global.SengokuPremiumRuntime?.nameMarkup?.(name,appearance)||esc(name)}</span>${global.SengokuEvaluationUI?.badge?.(evaluation)||''}${global.SengokuPublicCourt?.slot?.(playerId)||''}</span>`;
const playerText=(name,evaluation,appearance=null,playerId='')=>{const label=global.SengokuEvaluationUI?.label?.(evaluation),owned=global.SengokuPremiumRuntime?.ownershipLabel?.(appearance);return String(name||'領主')+(global.SengokuCityHonors?.text?.(playerId)?`［${global.SengokuCityHonors.text(playerId)}］`:'')+(label?`（${label}）`:'')+(owned?`［${owned}］`:'')+(global.SengokuPublicCourt?.text?.(playerId)?`［${global.SengokuPublicCourt.text(playerId)}］`:'');};
const STAFF_BASE_ID=global.SENGOKU_DATA?.staffBaseId||'kyoto_gosho';
const RETIRED_BASE_ID=global.SENGOKU_DATA?.retiredBaseId||'sento_gosho';
const MUROMACHI_BASE_ID=global.SENGOKU_DATA?.muromachiBaseId||'muromachi_dono';
const castleLevelLimit=id=>global.SENGOKU_DATA?.castleLevelLimit?.(id)??(id==='edo'?256:[RETIRED_BASE_ID,MUROMACHI_BASE_ID].includes(id)?200:id===STAFF_BASE_ID?128:['nijo','osaka','nagoya'].includes(id)?48:32);
const REWARD_CASTLES=['edo',STAFF_BASE_ID,RETIRED_BASE_ID,MUROMACHI_BASE_ID,global.SENGOKU_DATA?.deputyBaseId||'kagoshima'],CAPTURE_CASTLES=['nijo','osaka','nagoya'];
const isCourtArmy=player=>player?.unitType==='kuge'&&player?.unitName==='公家';
const HALF_LOOT_POLICY='half-resources-v1';
const HALF_LOOT_DESCRIPTION='勝利報酬は、決着時点の相手の金銭・兵糧・木材・石材の各50%です（端数切り捨て）。各資源の所持上限1億まで受け取り、入らない分は相手に残ります。';
const REGION_ATTACK_NOTICE='出陣条件を満たせば攻撃できます。',REGION_OWNERSHIP_NOTICE='合戦に勝利しても占領は移りません。',REGION_CAPTURE_NOTICE='この領地は統一地域ですが、勝利すると占領できます。';
const halfResourceLoot=value=>value?.lootPolicy===HALF_LOOT_POLICY&&value?.lootFraction===.5;
const targetCastleId=player=>player?.targetCastleId||player?.homeCastleId||'';
const targetCastleName=player=>{if(player?.targetBranchId&&typeof player?.targetBranchName==='string')return player.targetBranchName;const id=targetCastleId(player);return(typeof player?.targetCastleName==='string'&&player.targetCastleName)||(id===player?.homeCastleId&&typeof player?.homeCastleName==='string'&&player.homeCastleName)||global.SENGOKU_DATA?.castles?.find(c=>c.id===id)?.name||id;};
const targetKey=player=>String(player?.playerId||'')+':'+targetCastleId(player);
const isHomeTarget=player=>!player?.targetBranchId&&targetCastleId(player)===player?.homeCastleId;
const isCourtEstate=player=>targetCastleId(player)===STAFF_BASE_ID&&player?.holdingKind==='court-estate';
const holdingLabel=player=>targetCastleId(player)===MUROMACHI_BASE_ID?'上皇専用拠点':targetCastleId(player)===RETIRED_BASE_ID?'独立拠点':isCourtEstate(player)?'共同領地':player?.holdingKind==='territory'?'占領領地':isHomeTarget(player)?'本拠':'所領';
const protectedRegionName=player=>player?.regionProtected===true&&typeof player.protectedRegion==='string'?player.protectedRegion.trim().slice(0,40):'';
const regionProtectionLabel=(player,mode)=>{const region=protectedRegionName(player);return mode==='capture'?(region?region+'の':'')+'統一地域 · 占領可':region?region+'の地域保護':'地域保護';};
function normalizeDurability(raw){
 if(!raw||!Number.isFinite(raw.current)||!Number.isFinite(raw.max)||raw.max<0||raw.current<0||raw.current>raw.max)return null;
 return{current:raw.current,max:raw.max,ratio:raw.max?raw.current/raw.max:0,recoveryPerMonth:Number.isFinite(raw.recoveryPerMonth)?Math.max(0,raw.recoveryPerMonth):0};
}
function durabilityMarkup(raw,options={}){return global.SengokuDurabilityUI?.markup(raw,options)||'';}
function palaceControl(player){
 if(player?.shogunateIndependent===true)return null;
 const value=player?.palaceControl;
 if(targetCastleId(player)!==STAFF_BASE_ID||!value||value.castleId!==STAFF_BASE_ID||typeof value.governmentName!=='string'||!value.governmentName||value.governmentName.length>160||typeof value.controller?.id!=='string'||typeof value.controller?.name!=='string'||!Number.isSafeInteger(value.controlledAt)||value.controlledAt<0)return null;
 return value;
}
function normalizeBranches(rows,parentId){const names={north:'北',east:'東',south:'南',west:'西'},seen=new Set(),limit=global.SENGOKU_DATA?.branchRules?.parents?.find(row=>row.id===parentId)?.maxLevel||(parentId==='edo'?8:24);return(Array.isArray(rows)?rows:[]).flatMap(row=>{if(!row||!['edo','nijo','osaka','nagoya'].includes(parentId)||!Object.hasOwn(names,row.direction)||row.id!==parentId+'_'+row.direction||row.parentCastleId!==parentId||seen.has(row.id))return[];seen.add(row.id);const level=Math.min(limit,integer(row.level));return[{id:row.id,parentCastleId:parentId,direction:row.direction,name:typeof row.name==='string'?row.name:names[row.direction]+'支拠点',level,durability:normalizeDurability(row.durability),fallen:row.fallen===true,building:row.building===true,attackable:row.attackable===true&&level>0&&row.fallen!==true,attackReason:typeof row.attackReason==='string'?row.attackReason:'',sourceIndependentAttackable:typeof row.sourceIndependentAttackable==='boolean'?row.sourceIndependentAttackable&&level>0&&row.fallen!==true:undefined,sourceIndependentAttackReason:typeof row.sourceIndependentAttackReason==='string'?row.sourceIndependentAttackReason:'',defenseTroops:integer(row.defenseTroops),defensePower:Math.max(0,number(row.defensePower))}];});}
function branchTarget(player,branchId){const branch=player?.branches?.find(row=>row.id===branchId);return branch?{...player,targetBranchId:branch.id,targetBranchName:branch.name,durability:branch.durability,level:branch.level,keepLevel:Math.max(1,branch.level),keepLevelKnown:true,attackable:branch.attackable,attackReason:branch.attackReason,sourceIndependentAttackable:branch.sourceIndependentAttackable,sourceIndependentAttackReason:branch.sourceIndependentAttackReason,capturable:false,battleMode:'branch',defenseTroops:branch.defenseTroops,defensePower:branch.defensePower,armySummary:null}:player;}
const modePolicy=(mode,label,description,tag=label)=>({mode,label,tag,description});
const unavailablePolicy=(subject,description,place='')=>modePolicy('protected','出陣不可',description||place+subject+'を確認できません。共有フィールドを更新してください。',subject+'を確認中');
function battlePolicy(player,rules={}){
  if(player?.displayOnly===true)return modePolicy('protected','領地を見る',isCourtEstate(player)?'本拠を保ちながら育てる、京都御所の共同領地です。':targetCastleId(player)===MUROMACHI_BASE_ID?'室町殿は上皇専用の独立拠点です。':`${targetCastleName(player)}は、この領主が占領した領地です。`,holdingLabel(player));
  const id=targetCastleId(player),modern=rules.targetCastles===true,lootRule=halfResourceLoot(rules)?HALF_LOOT_DESCRIPTION:'',home=isHomeTarget(player),special=REWARD_CASTLES.includes(id),major=CAPTURE_CASTLES.includes(id),territory=player?.holdingKind==='territory';
  if(player?.targetBranchId)return modern&&rules.branchBattles===true&&player.battleMode==='branch'&&player.capturable===false?modePolicy('branch','支拠点戦',lootRule+'勝利すると支拠点が陥落します。すべて落とすと本城へ進軍できます。','支拠点を攻略'):unavailablePolicy('支拠点戦');
  const reward=modern&&rules.specialBaseBattles===true&&player?.battleMode==='reward'&&player?.capturable===false,rewardText=(lootRule||'勝利すると報酬を獲得します。')+'出陣前に兵力と兵糧を確認してください。';
  const territoryCapture=rules.occupiedTerritoryBattles===true&&territory&&!home&&!special;
  const capture=modern&&(major||territoryCapture)&&player?.battleMode==='capture'&&player?.capturable===true;
  const regionalCapture=player?.regionProtected===true&&rules.nobleUnifiedRegionCapture===true&&rules.occupiedTerritoryBattles===true&&!home&&!special&&capture;
  if(player?.regionProtected===true&&!regionalCapture)return reward?modePolicy('reward','合戦',REGION_ATTACK_NOTICE+REGION_OWNERSHIP_NOTICE+rewardText,'地域保護 · 攻撃可・占領不可'):unavailablePolicy('地域保護');
  if(reward&&special)return modePolicy('reward','合戦',rewardText);
  if(player?.battleMode==='reward')return unavailablePolicy('合戦条件');
  if(capture)return modePolicy('capture','占領戦',(regionalCapture?REGION_CAPTURE_NOTICE:'')+lootRule+'勝利した城を所領に加えます。'+(home?'あなたの本拠は変わりません。':'双方の本拠は変わりません。')+'新たな所領には帰還兵の15%を駐屯させます。'+(home?'相手は通常の城へ移ります。':''),regionalCapture?'統一地域への占領戦':territoryCapture?'占領領地への占領戦':'占領戦');
  if(player?.battleMode==='capture')return unavailablePolicy('占領条件');
  const raidText=(lootRule||'勝利すると相手の資源を獲得します。')+'戦闘後も、出陣条件を満たす相手から続けて攻撃を受けます。';
  if(modern&&rules.occupiedTerritoryBattles===true&&(territory||major)&&!special&&player?.battleMode==='raid'&&player?.capturable===false)return modePolicy('raid','襲撃',raidText,territory?'占領領地への襲撃':'資源をめぐる合戦');
  if(special||modern&&major||player?.isAdmin||player?.isStaff||!home)return unavailablePolicy('出陣条件',player?.attackReason,(id==='edo'?'江戸城':id===STAFF_BASE_ID?'京都御所':targetCastleName(player))+'の');
  return modePolicy('raid','襲撃',raidText,'資源をめぐる合戦');
}
function keepLevelInfo(player){
  const value=player?.keepLevel,level=typeof value==='number'||typeof value==='string'&&value.trim()?Number(value):NaN;
  const known=player?.keepLevelKnown!==false&&Number.isFinite(level)&&Number.isInteger(level)&&level>=1;
  const castleId=targetCastleId(player);
  const limit=global.SENGOKU_DATA?.homeBuildingLimit?.(castleId)??(castleId==='edo'?256:[RETIRED_BASE_ID,MUROMACHI_BASE_ID].includes(castleId)?200:32);
  return{level:known?Math.min(limit,level):1,known};
}
const keepLabel=player=>{if(player?.targetBranchId)return`支拠点 Lv.${integer(player.level)}`;if(!isHomeTarget(player))return`城郭 Lv.${Math.max(1,integer(player.level))}`;const keep=keepLevelInfo(player);return keep.known?`天守 Lv.${keep.level}`:'天守 未取得';};
function castleAppearance(player,{marker=false}={}){
  const keep=keepLevelInfo(player),className=marker?'field-map-castle-art':'field-castle-art',kagoshima=targetCastleId(player)==='kagoshima';
  const growth=global.SengokuArt?.castleGrowthInfo?.(targetCastleId(player),{castleLevel:player.level,keepLevel:keep.known?keep.level:undefined,home:isHomeTarget(player)&&!player.targetBranchId});
  const art=global.SengokuArt?.castle?.(targetCastleId(player),className,growth?.level??keep.level,player.appearance||null)||`<span class="field-castle-fallback">${icon('castle')}</span>`;
  const label=kagoshima?(marker?'鶴丸城':'鹿児島城<br>特別絵巻'):marker?(player.targetBranchId?`Lv.${integer(player.level)}`:growth?growth.source+growth.level:keep.known?`Lv.${isHomeTarget(player)?keep.level:Math.max(1,integer(player.level))}`:'Lv.?'):keepLabel(player);
  return`<span class="field-castle-visual ${kagoshima?'is-kagoshima':''} ${isHomeTarget(player)&&player.appearance?.town==='moonlit-castle'?'is-moonlit':''} ${marker?'field-map-castle':''}" data-field-keep-level="${keep.level}" data-field-keep-known="${keep.known}" data-appearance-level="${growth?.level??keep.level}" role="img" aria-label="${esc(targetCastleName(player))}・${kagoshima?'鶴丸城・特別絵巻・':''}${esc(player.targetBranchId?keepLabel(player):growth?.summary||keepLabel(player))}">${art}<span class="field-castle-level" aria-hidden="true">${label}</span>${marker&&player.playerId?`<span class="field-map-owner-identity"><span class="field-map-owner-avatar">${global.SengokuAvatar?.markup?.({id:player.playerId,name:player.name,avatarVersion:player.avatarVersion},'inline')||''}</span>${global.SengokuCityHonors?.slot?.(player.playerId,{cityId:targetCastleId(player),compact:true})||''}</span><span class="public-court-map-tag">${global.SengokuPublicCourt?.slot?.(player.playerId)||''}</span>`:''}</span>`;
}
function markerAppearance(marker){
  if(marker?.branch)return global.SengokuBranches?.mapAppearance?.(marker)||null;
  const player=marker.players?.find(p=>targetKey(p)===marker.displayTargetId);if(!player)return null;
  return{html:castleAppearance(player,{marker:true}),label:`${marker.name} ${marker.ownerLabel||ownershipFor(player).mapLabel} · ${targetCastleId(player)===STAFF_BASE_ID&&!isCourtEstate(player)?'駐在領主：':''}${playerText(player.name,player.evaluation,player.appearance,player.playerId)}の${holdingLabel(player)} ${keepLabel(player)}${isHomeTarget(player)?' 城郭 Lv.'+player.level:''}${marker.players.length>1?'・'+marker.players.length+'人の領主':''}`};
}
const DEFAULT_RULES={minTroops:300,maxTroops:100000000,commandCost:1,foodBase:150,foodPerTroop:.3,attackCooldownMs:60000,defenderProtectionMs:0,allianceDurationMs:360000,tactics:[{id:'balanced',name:'正攻法',food:1,modifier:1,loss:1},{id:'assault',name:'総攻撃',food:1.25,modifier:1.18,loss:1.35},{id:'siege',name:'包囲戦',food:1.65,modifier:.97,loss:.8},{id:'ambush',name:'伏兵',food:1.1,modifier:1.06,loss:.95}]};
const icons={refresh:'M20 8a9 9 0 1 0 1 7M20 3v5h-5',search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14m5-2 6 6',castle:'M3 20h18M5 20V10l7-5 7 5v10M3 10h18M9 5l3-3 3 3M10 20v-5h4v5',swords:'m4 3 7 7-3 3-7-7 3-3Zm9 10 7 7M15 18l3-3M20 3l-7 7 3 3 7-7-3-3ZM11 13l-7 7M9 18l-3-3',flag:'M4 22V3m0 1c6-5 10 5 16 0v10c-6 5-10-5-16 0',check:'m4 12 5 5L20 6',shield:'m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4ZM8 12l3 3 5-6',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v6l4 2',users:'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-3c0-3 3-5 7-5s7 2 7 5v3M17 4c5-1 6 7 1 8m1 2c3 1 4 3 4 7',close:'m6 6 12 12M6 18 18 6'};
const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]||icons.castle}"/></svg>`;
function normalizePlayers(payload){
  global.SengokuPublicCourt?.update?.(payload);const input=Array.isArray(payload)?payload:Array.isArray(payload?.targets)?payload.targets:payload?.players;if(!Array.isArray(input))return[];
  const seen=new Set();return input.flatMap(player=>{
    if(!player||typeof player.playerId!=='string'||!player.playerId||typeof player.name!=='string'||typeof player.homeCastleId!=='string'||!player.homeCastleId||player.targetCastleId!==undefined&&(typeof player.targetCastleId!=='string'||!player.targetCastleId))return[];
    const key=targetKey(player);if(seen.has(key))return[];
    const keep=keepLevelInfo(player),castleId=targetCastleId(player),displayOnly=player.displayOnly===true;
    seen.add(key);return[{...player,...(player.hero!==undefined?{hero:global.SengokuHeroMap?.normalize(player.hero)||null}:{}),targetCastleId:castleId,targetCastleName:targetCastleName(player),isHome:castleId===player.homeCastleId,displayOnly,holdingKind:player.holdingKind==='court-estate'&&castleId===STAFF_BASE_ID?'court-estate':player.holdingKind==='territory'?'territory':null,canDevelopCourtEstate:castleId===STAFF_BASE_ID&&player.canDevelopCourtEstate===true,regionProtected:player.regionProtected===true,protectedRegion:protectedRegionName(player)||null,homeOwnershipProtected:player.homeOwnershipProtected===true,level:Math.max(1,Math.min(castleLevelLimit(castleId),integer(player.level)||1)),durability:normalizeDurability(player.durability),branches:displayOnly?[]:normalizeBranches(player.branches,castleId),keepLevel:keep.level,keepLevelKnown:keep.known,defenseTroops:integer(player.defenseTroops),defensePower:Math.max(0,number(player.defensePower)),isAdmin:player.isAdmin===true,isStaff:player.isStaff===true&&player.isAdmin!==true,self:player.self===true,online:player.online===true,attackable:!displayOnly&&player.attackable===true,capturable:displayOnly?false:typeof player.capturable==='boolean'?player.capturable:null,battleMode:!displayOnly&&['reward','capture','raid'].includes(player.battleMode)?player.battleMode:null}];
  });
}
function normalizeHeroes(payload){
  const source=Array.isArray(payload?.heroes)?payload.heroes:(Array.isArray(payload?.players)?payload.players:[]).filter(player=>player?.hero).map(player=>({playerId:player.playerId,name:player.name,hero:player.hero})),seen=new Set();
  return source.flatMap(row=>{if(!row||typeof row.playerId!=='string'||!row.playerId||typeof row.name!=='string'||seen.has(row.playerId))return[];const hero=global.SengokuHeroMap?.normalize?.(row.hero);if(!hero?.deployment)return[];seen.add(row.playerId);return[{...hero,playerId:row.playerId.slice(0,100),playerName:row.name.slice(0,48)}];});
}
function rulesFor(rules){return{...DEFAULT_RULES,...rules,tactics:Array.isArray(rules?.tactics)&&rules.tactics.length?rules.tactics:DEFAULT_RULES.tactics};}
function attackTroopBounds(me,state={},rules){
  const r=rulesFor(rules),attack=me?.attack||{},minimum=Math.max(1,integer(attack.minTroops)||integer(r.minTroops));
  const declaredMax=attack.maxTroops===undefined?integer(r.maxTroops):integer(attack.maxTroops);
  const maximum=Math.min(declaredMax,integer(r.maxTroops),integer(attack.availableTroops),state.troops===undefined?Infinity:integer(state.troops));
  return{minimum,maximum};
}
function foodCost(troops,tactic,rules){const r=rulesFor(rules),choice=r.tactics.find(t=>t.id===tactic);return choice?Math.ceil(integer(troops)*number(r.foodPerTroop)*number(choice.food))+integer(r.foodBase):null;}
function remainingLabel(milliseconds){const value=Math.max(0,number(milliseconds));return value>=60000?Math.ceil(value/60000)+'か月':Math.ceil(value/1000)+'秒';}
function relationshipFor(player,me,identity){
  if(player?.self||player?.playerId===identity?.id)return'self';
  return me?.relationships?.find(item=>item.targetPlayerId===player?.playerId)?.status||player?.relationship||'neutral';
}
function ownershipFor(player,{identity,relationship=player?.relationship}={}){
  if(targetCastleId(player)===STAFF_BASE_ID){
    const control=palaceControl(player);
    return{relation:'shared',badge:'共同領地',lordLabel:isCourtEstate(player)?'共同領地':'駐在領主',title:control?`${control.governmentName}の支配下`:'朝廷の共同領地',detail:control?`支配者 ${control.controller.name}`:'役職者で共有する京都御所',mapLabel:control?`支配者 ${control.controller.name}`:'朝廷の共同領地'};
  }
  const relation=player?.self||player?.playerId===identity?.id?'self':relationship==='allied'?'ally':'other',name=String(player?.name||'領主');
  if(targetCastleId(player)===MUROMACHI_BASE_ID)return{relation,badge:'上皇専用拠点',lordLabel:'領主',title:`${name}の室町殿`,detail:'上皇が治める独立拠点 · 占領不可',mapLabel:`領主 ${name} · 上皇専用拠点`};
  if(targetCastleId(player)===RETIRED_BASE_ID)return{relation,badge:'独立拠点',lordLabel:'領主',title:`${name}の独立拠点`,detail:'上皇・法皇本人が育てる仙洞御所',mapLabel:`領主 ${name} · 独立拠点`};
  return{relation,badge:relation==='self'?'自領':relation==='ally'?'同盟領':'他領',lordLabel:'領主',title:`${name}の領地`,detail:'',mapLabel:`領主 ${name}`};
}
function ownershipBanner(player,options){
  const owner=ownershipFor(player,options);
  return`<div class="field-ownership-banner is-${owner.relation}" aria-label="拠点の領有"><span class="field-owner-relation is-${owner.relation}">${owner.badge}</span><div><strong>${esc(owner.title)}</strong>${owner.detail?`<span>${esc(owner.detail)}</span>`:''}</div></div>`;
}
function groupBases(players,coordinates={},castles=[],identity,selectedTargetId='',rules={}){
  const defs=new Map(castles.map(c=>[c.id,c])),groups=new Map();
  for(const player of players){const id=targetCastleId(player),point=coordinates[id];if(!point||!Number.isFinite(Number(point.lon))||!Number.isFinite(Number(point.lat)))continue;
    if(!groups.has(id)){const def=defs.get(id)||{};groups.set(id,{id,name:targetCastleName(player)||def.name||id,region:def.region||'',geo:point,players:[],level:1,troops:0,neighbors:[]});}
    const group=groups.get(id);group.players.push(player);group.level=Math.max(group.level,player.level);group.troops+=player.defenseTroops;
  }
  return[...groups.values()].map(group=>{
    const own=group.players.some(p=>p.self||p.playerId===identity?.id),allied=group.players.some(p=>p.relationship==='allied');
    const representative=group.players.find(p=>targetKey(p)===selectedTargetId||p.playerId===selectedTargetId)||group.players.find(p=>p.self||p.playerId===identity?.id)||group.players.reduce((best,player)=>!best||keepLevelInfo(player).level>keepLevelInfo(best).level||keepLevelInfo(player).level===keepLevelInfo(best).level&&player.playerId.localeCompare(best.playerId)<0?player:best,null);
    const keep=keepLevelInfo(representative),ownership=ownershipFor(representative,{identity}),shared=group.id===STAFF_BASE_ID||group.players.length>1;
    const ownerLabel=ownership.mapLabel+(group.id!==STAFF_BASE_ID&&group.players.length>1?` ほか${group.players.length-1}名`:''),ownerRelation=shared?'shared':ownership.relation;
    return{...group,name:group.name+(group.players.length>1?` · ${group.players.length}領主`:''),owner:own?'あなたの領地':allied?'同盟の領地':`${group.players.length}領主の領地`,ownerLabel,ownerRelation,reachable:group.players.some(p=>p.attackable&&battlePolicy(p,rules).mode!=='protected'),own,keepLevel:keep.level,keepLevelKnown:keep.known,isHome:isHomeTarget(representative),homeCastleId:representative.homeCastleId,targetCastleId:targetCastleId(representative),displayPlayerId:representative.playerId,displayTargetId:targetKey(representative),displayPlayerName:representative.name,displayPlayerEvaluation:representative.evaluation,displayPlayerAppearance:representative.appearance,displayPlayerAvatarVersion:representative.avatarVersion,displayLevelLabel:keepLabel(representative)+(isHomeTarget(representative)?' · 城郭 Lv.'+representative.level:''),durability:representative.durability};
  });
}
function armyMarches(state={}){return global.SengokuEngine?.activeMarches?.(state)||[state.march,...(Array.isArray(state.marchQueue)?state.marchQueue:[])].filter(Boolean);}
function targetMarchStatus({player,state={},marches=[],identity,clock={}}={}){
  if(!player?.playerId||!targetCastleId(player))return null;
  const rows=[...new Map([...armyMarches(state),...marches].filter(Boolean).map((march,index)=>[march.id||'pending-'+index,march])).values()],target={kind:'field',targetPlayerId:player.playerId,targetCastleId:targetCastleId(player),targetBranchId:player.targetBranchId||'',actorPlayerId:identity?.id,campaignId:state.walking?.campaignId},time=clock.clock||clock;
  if(global.SengokuTravelUI?.targetStatus)return global.SengokuTravelUI.targetStatus(rows,target,time);
  // The guarded request path still works while the optional travel panel loads.
  const active=rows.filter(m=>['field','rally'].includes(m.kind)&&(!m.status||m.status==='marching')&&m.phase!=='returning'&&(!m.actorPlayerId||m.actorPlayerId===identity?.id)&&(!m.campaignId||!target.campaignId||m.campaignId===target.campaignId)&&m.targetPlayerId===target.targetPlayerId&&(m.targetCastleId||m.travel?.targetCastleId)===target.targetCastleId&&(m.targetBranchId||'')===target.targetBranchId);
  if(!active.length)return null;
  const remaining=active.map(m=>{const arrives=m.arrivesElapsedMs??m.arrivesAtMs,now=m.timeBasis==='real'?time.realNowMs:time.elapsedMs??time.confirmedElapsedMs;return Number.isFinite(arrives)&&Number.isFinite(now)?Math.max(0,arrives-now):Number.isFinite(m.remainingMs)?Math.max(0,m.remainingMs):null;}),arrived=remaining.some(value=>value===0);
  return{marches:active,count:active.length,label:arrived?'到着確認中':'進軍中',remainingMs:remaining.every(value=>value===null)?null:Math.min(...remaining.filter(value=>value!==null)),message:arrived?'この拠点への自軍の到着・戦果を確認中です。確定をお待ちください。':'この拠点にはすでに自軍が進軍中です。到着・戦果の確定をお待ちください。'};
}
function marchStatusMarkup(status){return status?`<span class="field-march-status${status.label==='到着確認中'?' is-arrived':''}" data-field-target-march>${esc(status.label)}</span>`:'';}
function attackSourceCastles(game,state={},homeCastleId=''){
  const home=state.home||homeCastleId,definitions=global.SENGOKU_DATA?.castles||[],known=new Map(definitions.map(c=>[c.id,c]));
  const owned=typeof game?.ownedCastles==='function'?game.ownedCastles():definitions.filter(c=>state.clan&&state.castles?.[c.id]?.owner===state.clan);
  const choices=(Array.isArray(owned)?owned:[]).filter(c=>c&&known.has(c.id)),rows=choices.length||state.castles?choices:home?[known.get(home)||{id:home,name:home}]:[];
  return[...new Map(rows.map(c=>[c.id,{id:c.id,name:c.name||known.get(c.id)?.name||c.id,home:c.id===home,region:c.region||known.get(c.id)?.region||''}])).values()].sort((a,b)=>Number(b.home)-Number(a.home)||a.region.localeCompare(b.region,'ja')||a.name.localeCompare(b.name,'ja'));
}
function attackValidation({player,me,identity,access={},state={},troops,tactic,rules,clock,sourceCastleId,marches=[]}){
  if(!identity?.id)return{ok:false,message:'領主登録・ログインが必要です。'};
  const pending=targetMarchStatus({player,state,marches,identity,clock});
  if(pending)return{ok:false,code:'MARCH_TARGET_ACTIVE',message:pending.label+'：この拠点への自軍の進軍が完了してから出陣できます。',marchStatus:pending};
  const active=armyMarches(state),limit=global.SengokuEngine?.maxConcurrentMarches||3;
  if(active.length>=limit)return{ok:false,code:'MARCH_ACTIVE',message:`同時に進軍できるのは${limit}部隊までです。いずれかの部隊の到着をお待ちください。`};
  const traveling=new Set(active.flatMap(m=>m.army||m.profile?.army||[]));
  if((state.army||[]).some(id=>traveling.has(id)))return{ok:false,code:'OFFICER_MARCHING',message:'編成中の武将が進軍中です。軍団編成で待機中の武将に入れ替えると、別部隊を出陣できます。'};
  if(access.fieldPending)return{ok:false,message:'前の采配を反映しています。'};
  if(!access.writable)return{ok:false,message:'この端末を操作端末にすると出陣できます。'};
  if(clock&&(!clock.ready||clock.clock?.running===false))return{ok:false,message:clock.ready?'共通時間が停止しています。':'共通時刻の確認を待っています。'};
  if(!player)return{ok:false,message:'相手の領主を選んでください。'};
  if(player.self||player.playerId===identity.id)return{ok:false,message:'自分の領地には出陣できません。'};
  if(me?.residency?.castleId&&player.householdCastleId===me.residency.castleId)return{ok:false,message:'同じ城の領主・家臣には出陣できません。'};
  const policy=battlePolicy(player,rules);if(policy.mode==='protected')return{ok:false,message:policy.description};
  if(relationshipFor(player,me,identity)==='allied')return{ok:false,message:'同盟中の領主には出陣できません。'};
  const source=sourceCastleId||me?.self?.homeCastleId||state.home;
  if(sourceCastleId&&(typeof sourceCastleId!=='string'||!state.clan||state.castles?.[sourceCastleId]?.owner!==state.clan))return{ok:false,code:'MARCH_SOURCE_CHANGED',message:'選んだ出発拠点を現在所有していません。自分の本拠または占領領地を選び直してください。'};
  if(source===STAFF_BASE_ID&&targetCastleId(player)==='edo'&&me.attack?.canAttackEdoFromKyoto!==true)return{ok:false,message:player.attackReason||'京都御所から江戸城へ出陣できるのは、在任中の天皇または摂政です。'};
  if(!player.targetBranchId&&rules?.branchBattles===true&&player.branches?.some(branch=>branch.level>0&&!branch.fallen))return{ok:false,message:player.attackReason||'本城へ攻める前に、防衛中の支拠点をすべて陥落させてください。'};
  const independent=source!==STAFF_BASE_ID&&typeof player.sourceIndependentAttackable==='boolean',attackable=independent?player.sourceIndependentAttackable:player.attackable,attackReason=independent?player.sourceIndependentAttackReason:player.attackReason;
  if(!attackable)return{ok:false,message:attackReason||'この拠点は現在保護されています。'};
  if(!me?.attack?.ready)return{ok:false,message:me?.attack?.reason||'本拠と出陣の準備を確認しています。'};
  const r=rulesFor(rules),amount=Number(troops),{minimum:min,maximum:max}=attackTroopBounds(me,state,r);
  if(!Number.isSafeInteger(amount)||amount<min||amount>max)return{ok:false,message:`出陣兵数は${num(min)}〜${num(max)}人で指定してください。`};
  const cost=foodCost(amount,tactic,r);if(cost===null)return{ok:false,message:'戦法を選んでください。'};
  if(integer(state.command??me.attack.command)<integer(r.commandCost))return{ok:false,message:'出陣に必要な指令がありません。'};
  if(integer(state.resources?.rice??me.attack.rice)<cost)return{ok:false,message:`兵糧が${num(cost)}必要です。`};
  const payload={targetPlayerId:player.playerId,troops:amount,tactic};if(r.targetCastles===true)payload.targetCastleId=targetCastleId(player);if(player.targetBranchId&&r.branchBattles===true)payload.targetBranchId=player.targetBranchId;if(sourceCastleId)payload.sourceCastleId=sourceCastleId;
  return{ok:true,foodCost:cost,battleMode:policy.mode,payload};
}
function armyPower(state={}){
  const ranks=global.SENGOKU_DATA?.ranks||['D','C','B','A','S','SS','SSS','U'],powers=[.9,.95,1,1.08,1.16,1.25,1.35,1.5],variants=new Set(state.officerVariants||[]),army=Array.isArray(state.army)?state.army:[];
  return army.length?Math.round(army.reduce((sum,id)=>sum+(Math.max(...ranks.map((rank,i)=>variants.has(id+':'+rank)?powers[i]||1:0))||1)*(global.SengokuEngine?.officerCombatFactor?.(state,id)??1),0)/army.length*1000)/1000:.75;
}
function estimateBattle({player,state={},troops,tactic,rules,combatEffects={},attackMultiplier=1,totsukaMultiplier=1,militaryStrengthMultiplier=1}={},readArmyPower=null){
  const r=rulesFor(rules),choice=r.tactics.find(t=>t.id===tactic),fallback=DEFAULT_RULES.tactics.find(t=>t.id===tactic),amount=Number(troops),defensePower=Number(player?.defensePower);
  if(!choice||!fallback||!Number.isSafeInteger(amount)||amount<r.minTroops||amount>r.maxTroops||!Number.isFinite(defensePower)||defensePower<=0)return{ok:false,message:'公開されている守備戦力と出陣兵数を確認してください。'};
  const unitMultiplier=attackMultiplier===2?2:1,militaryBonus=Math.max(0,number(combatEffects?.military)),modifier=Number(choice.modifier??fallback.modifier),loss=Number(choice.loss??fallback.loss),morale=Math.max(0,Math.min(100,number(state.morale))),attackPower=Math.max(1,Math.round(amount*(.7+.5*morale/100)*(1+integer(state.tech?.discipline)*.06+integer(state.tech?.gunnery)*.05)*(readArmyPower?readArmyPower():armyPower(state))*modifier*(1+militaryBonus)*unitMultiplier*(totsukaMultiplier===2?2:1)*(militaryStrengthMultiplier===1.5?1.5:1))),ratio=attackPower/defensePower,chance=Math.max(.05,Math.min(.95,.5+Math.log(ratio)*.6));
  const casualties=won=>Math.min(amount,Math.max(1,Math.floor(amount*Math.min(.35,(won?.08+.06/Math.max(.3,ratio):.2+.06/Math.max(.3,ratio))*loss))));
  const cost=foodCost(amount,tactic,r),availableTroops=state.troops===undefined?null:integer(state.troops),reserveAfter={troops:availableTroops===null?null:Math.max(0,availableTroops-amount),rice:state.resources?.rice===undefined?null:Math.max(0,integer(state.resources.rice)-cost)};
  return{ok:true,tactic,tacticName:choice.name,troops:amount,winChance:Math.round(chance*100),estimatedLoss:Math.round(chance*casualties(true)+(1-chance)*casualties(false)),foodCost:cost,attackPower,defensePower,militaryBonus,attackMultiplier:unitMultiplier,availableTroops,allTroops:availableTroops!==null&&amount===availableTroops,reserveAfter,approximate:true,reasons:[`公開守備${num(player.defenseTroops)}人・守備戦力${num(defensePower)}を基準にした推定です。`,`軍団の階級・体力・士気・研究を反映し、${choice.name}で${num(amount)}人の出陣を比較しました。`,...(unitMultiplier===2?['上皇の公家部隊による攻撃威力2倍を反映しています。']:[]),...(totsukaMultiplier===2?['十束剣による一般兵士の威力2倍を反映しています。']:[]),...(militaryBonus>0?[`朝廷施設の軍事補正 +${Math.round(militaryBonus*100)}%を反映しています。`]:[]),'敵の援軍や戦況の変化、包囲・攻城研究による守備力の低下はこの推定に含みません。']};
}
function battleAdvice(context={}){
  const advisor=global.SengokuBattleAdvisor;if(!advisor)return null;
  const {player,me,state={},combatEffects={},style='balanced'}=context,attackMultiplier=isCourtArmy(me?.attack)&&me.attack.attackMultiplier===2?2:1,totsukaMultiplier=attackMultiplier===1?context.totsukaMultiplier:1,militaryStrengthMultiplier=context.militaryStrengthMultiplier,r=rulesFor(context.rules),{minimum,maximum}=attackTroopBounds(me,state,r),rice=integer(state.resources?.rice??me?.attack?.rice),candidates=[];
  // Troop/tactic candidates share one army snapshot during this synchronous read.
  // Recompute on every new advice request so rank, health and army edits stay fresh.
  let strength;const readArmyPower=()=>strength??(strength=armyPower(state));
  const initial=attackValidation({...context,troops:minimum,tactic:r.tactics[0]?.id});
  for(const tactic of r.tactics){const max=Math.min(maximum,Math.floor((rice-r.foodBase)/(r.foodPerTroop*tactic.food)));if(max<minimum)continue;const counts=new Set([minimum,max,Number(context.troops)]);
    for(let i=1;i<24;i++)counts.add(Math.floor(minimum+(max-minimum)*i/24));
    const sample=estimateBattle({player,state,troops:minimum,tactic:tactic.id,rules:r,combatEffects,attackMultiplier,totsukaMultiplier,militaryStrengthMultiplier},readArmyPower);if(sample.ok)for(const goal of [.5,.65,.75,.85,.9,.95])counts.add(Math.ceil(minimum*sample.defensePower*Math.exp((goal-.5)/.6)/sample.attackPower));
    for(const troops of counts){if(!Number.isInteger(troops)||troops<minimum||troops>max)continue;const check=attackValidation({...context,troops,tactic:tactic.id,rules:r});if(!check.ok)continue;const estimate=estimateBattle({player,state,troops,tactic:tactic.id,rules:r,combatEffects,attackMultiplier,totsukaMultiplier,militaryStrengthMultiplier},readArmyPower);if(estimate.ok)candidates.push(estimate);}
  }
  return advisor.compare(candidates,{style,targetName:targetCastleName(player),currentPlan:{troops:Number(context.troops),tactic:context.tactic},fullForceTroops:maximum,fullForceUnavailableMessage:attackValidation({...context,troops:maximum,tactic:context.tactic||r.tactics[0]?.id}).message,targetDescription:battlePolicy(player,r).description,emptyMessage:initial.ok?'公開守備戦力を再取得してください。':initial.message});
}
function playerPhoto(player){const user={...player,id:player.playerId};return global.SengokuAvatar?.markup?.(user,'small')||'';}
function publicRow(player,{selectedId='',identity,relationship=player.relationship,rules={},marchStatus=null}={}){
  const own=player.self||player.playerId===identity?.id,label=own?'あなた':relationship==='allied'?'同盟':relationship==='incoming'?'申請あり':relationship==='outgoing'?'申請中':player.online?'接続中':'領主';
  const photo=playerPhoto(player),selected=selectedId===targetKey(player),policy=battlePolicy(player,rules),ownership=ownershipFor(player,{identity,relationship});
  const house=global.SengokuPublicCourt?.clanName?.(player)||player.clan||'',crest=!photo&&global.SengokuKamon?.url?.(house);
  const crestArt=typeof crest==='string'&&/^(data:image\/|assets\/)/.test(crest)?`<img src="${esc(crest)}" alt="">`:icon('flag');
  return`<button type="button" class="field-player-row ${selected?'is-selected':''} ${own?'is-self':''}" data-field-action="select-player" data-stable-key="${esc(targetKey(player))}" data-player-id="${esc(player.playerId)}" data-target-id="${esc(targetKey(player))}" aria-pressed="${selected}">${photo?`<span class="field-player-mon field-player-photo">${photo}</span>`:`<span class="field-player-mon" data-field-crest="${esc(house)}">${crestArt}</span>`}<span class="field-player-copy"><strong class="field-owner-name"><span class="field-owner-caption">${ownership.lordLabel}</span>${playerName(player.name,player.evaluation,player.appearance,player.playerId,player.avatarVersion,false)}</strong><small class="field-owner-location"><span class="field-owner-relation is-${ownership.relation}">${ownership.badge}</span>${esc(targetCastleName(player))} · ${holdingLabel(player)}</small><small>${affiliationMarkup(player)}${['reward','capture'].includes(policy.mode)?' · '+policy.tag:''}</small>${player.regionProtected===true&&!player.targetBranchId?`<small class="field-region-protection-label">${esc(regionProtectionLabel(player,policy.mode))}</small>`:''}${palaceControl(player)?`<small class="field-palace-label">${esc(palaceControl(player).governmentName)}の支配下</small>`:''}</span><span class="field-player-meta">${marchStatusMarkup(marchStatus)}<span class="field-player-tag ${player.online?'is-online':''}">${esc(label)}</span><small>${keepLabel(player)}${isHomeTarget(player)?' · 城郭 Lv.'+player.level:''}</small>${player.displayOnly?`<small>${isCourtEstate(player)?'共同普請':targetCastleId(player)===MUROMACHI_BASE_ID?'上皇専用拠点':'占領領地'}</small>`:`<small>${isCourtArmy(player)?'公家 ':''}${num(player.defenseTroops)}${isCourtArmy(player)?'人':'兵'}</small>`}${player.durability?`<small>${esc(global.SengokuDurabilityUI?.summary(player.durability)||'')}</small>`:''}</span></button>`;
}
function battleSummary(battle={},viewerId){
  const attacker=Boolean(viewerId&&battle.attackerPlayerId===viewerId),defender=Boolean(viewerId&&battle.defenderPlayerId===viewerId),confirmed=typeof battle.won==='boolean',won=battle.won===true;
  const mode=['reward','capture','raid','branch'].includes(battle.battleMode)?battle.battleMode:'raid';
  const territoryCapture=battle.capture?.kind==='territory'&&typeof battle.castleId==='string'&&battle.castleId.length>0&&!REWARD_CASTLES.includes(battle.castleId)&&typeof battle.capture.defenderHomeCastleId==='string'&&battle.capture.defenderHomeCastleId.length>0&&battle.capture.defenderHomeCastleId!==battle.castleId;
  const captured=confirmed&&won&&mode==='capture'&&battle.capture?.captured===true&&(CAPTURE_CASTLES.includes(battle.castleId)||territoryCapture)&&battle.capture.castleId===battle.castleId;
  const positive=confirmed&&(attacker?won:defender?!won:false),loss=attacker?integer(battle.attackerLost):defender?integer(battle.defenderLost?.troops)+integer(battle.defenderLost?.garrison):0;
  let title='合戦結果を確認中',effect='勝敗が確定した記録を読み込み直してください。';
  if(confirmed){
    if(mode==='branch'){
      title=attacker?(won?'支拠点戦に勝利':'支拠点から撤退'):defender?(won?'支拠点が陥落':'支拠点を防衛'):(won?'攻撃側の勝利':'守備側の勝利');effect=won&&battle.branchFallen===true?'支拠点が陥落しました。残る支拠点をすべて落とすと本城へ進軍できます。':won?'支拠点の陥落状態を最新の報告で確認してください。':'支拠点の守りは維持されています。';
    }else if(mode==='reward'){
      title=attacker?(won?'合戦に勝利':'合戦から撤退'):defender?(won?'合戦で敗北':'城を守り抜きました'):(won?'攻撃側の勝利':'守備側の勝利');
      effect=attacker?(won?'勝利報酬を獲得しました。':'勝利報酬はありません。'):'合戦の結果と兵の損失を確認できます。';
    }else if(mode==='capture'){
      title=attacker?(won?(captured?(battle.capture.newlyOwned===false?'城の支配を確保':'城を占領'):'合戦に勝利'):'占領できず撤退'):defender?(won?(captured?'城を奪われました':'合戦で敗北'):'城を守り抜きました'):(won?'攻撃側の勝利':'守備側の勝利');
      effect=captured?(attacker?'この城はあなたの所領です。あなたの本拠は変わりません。':'この城は攻撃側の所領になりました。'):won?'占領の確定情報を確認できません。合戦の記録を更新してください。':'城の所有は変わりません。';
    }else{
      title=attacker?(won?'襲撃に成功':'軍を撤退'):defender?(won?'襲撃を受けました':'本拠を防衛'):(won?'攻撃側の勝利':'守備側の勝利');
      effect=battle.succession?.lordPlayerId?'襲撃の戦利品と兵の損失を反映しました。城の領主は家臣へ引き継がれます。':'合戦の戦利品と兵の損失を反映しました。';
    }
  }
  if(confirmed&&halfResourceLoot(battle)){
    const transfer=won?(attacker?'相手の資源を勝利報酬として移転しました。':defender?'攻撃側への資源の移転を反映しました。':'勝利報酬の資源移転を反映しました。'):'勝利報酬による資源の移転はありません。';
    effect=mode==='reward'?transfer:effect+transfer;
  }
  return{attacker,defender,confirmed,positive,mode,captured,title,effect,loss};
}
function battleReportHtml(battle,viewerId){
  const summary=battleSummary(battle,viewerId),when=global.SengokuWorldClock?.calendar?.(battle.occurredElapsedMs),loot=battle.loot||{},rewards=battle.rewards||{},halfResources=halfResourceLoot(battle);
  const values=[['gold','金銭'],['rice','兵糧'],['wood','木材'],['stone','石材']],rewardValues=[...values,...(rewards.magatama!==undefined?[['magatama','勾玉']]:[])];
  const resourceBox=(heading,assets,fields,kind)=>`<div class="field-loot" data-field-reward-kind="${kind}"><span>${heading}</span><div>${fields.map(([key,label])=>`<small>${label}<b>${num(assets[key])}</b></small>`).join('')}</div></div>`;
  const lootBox=halfResources||summary.mode!=='branch'&&(summary.mode!=='reward'||values.some(([key])=>integer(loot[key])>0))?resourceBox(summary.attacker?(halfResources?'勝利報酬・奪った資源':'獲得した戦利品'):summary.defender?'失った資源':'移動した資源',loot,values,'loot'):'';
  const rewardBox=!halfResources&&summary.mode!=='branch'&&(summary.mode==='reward'||rewardValues.some(([key])=>integer(rewards[key])>0))?resourceBox(summary.attacker?'勝利報酬':'攻撃側の勝利報酬',rewards,rewardValues,'reward'):'';
  const lootNote=halfResources?`<p class="field-caption" data-field-loot-policy="${HALF_LOOT_POLICY}">決着時点の守備側の資源を各50%移転します（端数切り捨て、攻撃側の所持上限は各1億）。表示額は実際の移転量です。${battle.lootCapacityLimited===true?'受取上限により、残りは守備側に残っています。':''}</p>`:'';
  const lootAnalysis=halfResources?'<dt>勝利時の資源移転率</dt><dd>各50% · 端数切り捨て</dd>':Number.isFinite(Number(battle.analysis?.lootScale))?`<dt>当時の戦力差による戦利品係数</dt><dd>${Number(battle.analysis.lootScale)*100}%</dd>`:'';
  const succession=battle.succession,successionHtml=succession?`<div class="residency-succession"><strong>領主の継承</strong><p>${succession.lordPlayerId?`${esc(succession.castleName||battle.castleName)}は、先に仕えた家臣 ${global.SengokuCityHonors?.slot?.(succession.lordPlayerId)||''}${esc(succession.lordName||'プレイヤー')}${global.SengokuPublicCourt?.slot?.(succession.lordPlayerId)||''} が領主を引き継ぎました。前の領主 ${global.SengokuCityHonors?.slot?.(succession.previousLordPlayerId)||''}${esc(succession.previousLordName||'プレイヤー')}${global.SengokuPublicCourt?.slot?.(succession.previousLordPlayerId)||''} は家臣の最後尾に移ります。`:`${esc(succession.castleName||battle.castleName)}の領主の席は空席になりました。`}</p><button type="button" class="field-button" data-residency-open="${esc(succession.castleId||'')}">城の領主と家臣</button></div>`:'';
  const relocated=summary.captured&&battle.capture?.defenderHomeCastleName?`<p>守備側の本拠：${esc(battle.capture.defenderHomeCastleName)}</p>`:'';
  const garrison=summary.captured&&battle.capture?.newlyOwned!==false&&integer(battle.capture?.garrison)>0?`<p>${summary.attacker?'帰還兵から':'攻撃側の帰還兵から'}${num(battle.capture.garrison)}人を、この城の守備兵として配置しました。</p>`:'';
  return`<article class="field-battle-report ${summary.positive?'is-victory':''}" data-field-battle-mode="${summary.mode}"><span class="field-eyebrow">${summary.attacker?'出陣の記録':summary.defender?'拠点の防衛':'合戦の記録'} · ${summary.mode==='reward'?'合戦':summary.mode==='capture'?'占領戦':summary.mode==='branch'?'支拠点戦':'襲撃'}</span><h3>${summary.title}</h3><p>${playerName(battle.attackerName,battle.attackerEvaluation,battle.attackerAppearance,battle.attackerPlayerId,battle.attackerAvatarVersion)} → ${playerName(battle.defenderName,battle.defenderEvaluation,battle.defenderAppearance,battle.defenderPlayerId,battle.defenderAvatarVersion)}</p><strong>${esc(battle.branchName||battle.castleName||'')}</strong><p class="field-battle-effect">${summary.effect}</p>${relocated}${garrison}${successionHtml}${global.SengokuDurabilityUI?.battleMarkup(battle.durability)||''}<div class="field-report-stats"><div><span>出陣</span><b>${num(battle.troops)}人</b></div><div><span>${summary.attacker||summary.defender?'自軍の損失':'攻撃側の損失'}</span><b>${num(summary.attacker||summary.defender?summary.loss:battle.attackerLost)}人</b></div></div>${lootBox}${rewardBox}${lootNote}${battle.analysis?`<details class="field-battle-analysis"><summary>勝敗の理由と補正を見る</summary><p>${esc(battle.analysis.explanation)}</p><dl><dt>攻撃戦力 / 防衛戦力</dt><dd>${num(battle.analysis.attackPower)} / ${num(battle.analysis.defensePower)}</dd><dt>事前の攻撃側勝率</dt><dd>${num(battle.analysis.winChance)}%（確定ではありません）</dd><dt>出陣時の士気 / 戦法</dt><dd>${num(battle.analysis.morale)} / ${esc(battle.analysis.tactic)}</dd><dt>防衛援軍</dt><dd>${num(battle.analysis.reinforcementTroops)}人</dd>${lootAnalysis}</dl></details>`:''}<small class="field-report-date">${when?`${when.year}年${when.month}月`:'共通時間の合戦記録'}</small></article>`;
}
function regionalAttackRegions(castles=global.SENGOKU_DATA?.castles||[]){return[...new Set(castles.map(c=>c.region).filter(region=>typeof region==='string'&&region))];}
function regionalAttackTargets(players,castles=global.SENGOKU_DATA?.castles||[]){
  const definitions=new Map(castles.map(c=>[c.id,c])),regions=regionalAttackRegions(castles),rank=region=>regions.includes(region)?regions.indexOf(region):regions.length;
  return(Array.isArray(players)?players:[]).flatMap(player=>{
    const castle=definitions.get(targetCastleId(player)),region=castle?.region||'地域未確認',province=castle?.province||'';
    return[player,...(player.branches||[]).filter(branch=>branch.level>0&&!branch.fallen).map(branch=>branchTarget(player,branch.id))].map(target=>({target,targetId:targetKey(player),branchId:target.targetBranchId||'',region,province,castleName:castle?.name||targetCastleName(player)}));
  }).sort((a,b)=>rank(a.region)-rank(b.region)||a.castleName.localeCompare(b.castleName,'ja')||String(a.target.name).localeCompare(String(b.target.name),'ja')||a.targetId.localeCompare(b.targetId)||a.branchId.localeCompare(b.branchId));
}
function makeCache(ownerId=''){return{ownerId,players:[],heroes:[],playersRevision:0,total:0,nextCursor:null,loadedPages:0,me:null,rules:rulesFor(),clock:null,lastFetched:0,loading:false,promise:null,readGeneration:0,busy:false,error:'',selectedId:'',selectedBranchId:'',castleFilter:'',query:'',filter:'all',page:1,regionalOpen:false,attackRegion:'all',attackQuery:'',attackPage:1,tab:'base',relationshipPage:1,battlePage:1,troops:'',tactic:'balanced',sourceCastleId:'',advisorStyle:'balanced',confirm:null,lastBattle:null,watchers:new Set()};}
function retainDirectorySnapshot(target){
  // Keep only the last accepted, normalized directory. A new HTTP response
  // still updates the clock, private army, permissions, errors and pagination;
  // identical public values need not invalidate every search/map index.
  // Compare exact JSON rather than server revisions or mutable DTO identity,
  // so nested troop, branch, portrait and rule changes are never hidden.
  const signature=JSON.stringify([target.players,target.heroes,target.rules]),previous=target.directorySnapshot;
  if(previous?.signature===signature){
    target.players=previous.players;target.heroes=previous.heroes;target.rules=previous.rules;return;
  }
  target.directorySnapshot={signature,players:target.players,heroes:target.heroes,rules:target.rules};target.playersRevision++;
}
function invalidateTroopState(ownerId){
  if(typeof ownerId!=='string'||!ownerId)return false;
  let changed=false;
  for(const cache of caches.values())if(cache.ownerId===ownerId){
    // A completed transfer can happen while the field is unmounted. Retire
    // pre-command reads and require a fresh view on the next visit as well.
    cache.readGeneration++;cache.promise=null;cache.loading=false;cache.lastFetched=0;changed=true;
  }
  return changed;
}
function mount(container,options={}){
  if(!container?.querySelector)return null;if(mounted.has(container)){const existing=mounted.get(container);existing.update(options);return existing;}
  let opts={stateKey:'shared-field',...options},key='',cache=null,map=null,destroyed=false,timer=null,detailHost=null,detailMarkup=null,detailArmySignature=null,homeSelectionPending=true,lastPaintScope='',pendingPaint=null;
  let marches=[],marchClock={},marchUnsubscribe=null,marchGeneration=0,marchFocus=null,marchSignature='';
  let playerReads=null,groupReads=null,mapInputs=null,heroReads=null;
  const listeners=[],doc=container.ownerDocument||global.document;
  const getKey=()=>opts.stateKey+':'+(opts.identity?.id||'guest');
  const clockSnapshot=()=>global.SengokuWorldClock?.snapshot?.()||{ready:true,clock:cache.clock};
  const elapsed=()=>clockSnapshot().clock?.confirmedElapsedMs??clockSnapshot().clock?.elapsedMs??cache.clock?.elapsedMs??0;
  // The public directory belongs to an accepted response, not the live game
  // clock. Index it once until a new page or relationship snapshot arrives.
  // Mutable troops, commands, travel clocks and attack validation stay live.
  function directoryReads(){
    const definitions=global.SENGOKU_DATA?.castles;
    if(playerReads?.source===cache.players&&playerReads.revision===cache.playersRevision&&playerReads.definitions===definitions)return playerReads;
    const byTarget=new Map(),byCastle=new Map(),playerIds=new Set(),search=new Map();
    for(const player of cache.players){const id=targetCastleId(player);byTarget.set(targetKey(player),player);if(!byCastle.has(id))byCastle.set(id,[]);byCastle.get(id).push(player);playerIds.add(player.playerId);search.set(player,[player.name,targetCastleName(player),affiliationText(player)].map(value=>String(value||'').normalize('NFKC').toLocaleLowerCase('ja-JP')));}
    playerReads={source:cache.players,revision:cache.playersRevision,definitions,byTarget,byCastle,playerCount:playerIds.size,search,regional:null};groupReads=null;return playerReads;
  }
  function regionalReads(){
    const read=directoryReads();
    if(!read.regional)read.regional=regionalAttackTargets(cache.players).map(row=>({...row,search:[row.castleName,targetCastleName(row.target),row.target.name,affiliationText(row.target),row.region,row.province].map(value=>String(value||'').normalize('NFKC').toLocaleLowerCase('ja-JP'))}));
    return read.regional;
  }
  function mapGroups(geography){
    const read=directoryReads(),coordinates=geography?.castles,owner=opts.identity?.id;
    if(groupReads?.read===read&&groupReads.coordinates===coordinates&&groupReads.owner===owner&&groupReads.selected===cache.selectedId&&groupReads.rules===cache.rules)return groupReads.groups;
    const groups=groupBases(cache.players,coordinates||{},read.definitions||[],opts.identity,cache.selectedId,cache.rules);
    groupReads={read,coordinates,owner,selected:cache.selectedId,rules:cache.rules,groups};return groups;
  }
  const parentCurrent=()=>directoryReads().byTarget.get(cache.selectedId)||null;
  const current=()=>branchTarget(parentCurrent(),cache.selectedBranchId);
  const access=()=>opts.getSyncStatus?.()||{};
  const state=()=>opts.getState?.()||{};
  const homeId=()=>state().home||cache.me?.self?.homeCastleId||cache.players.find(p=>p.playerId===opts.identity?.id&&isHomeTarget(p))?.homeCastleId;
  const canAct=()=>Boolean(opts.identity?.id&&access().writable&&!access().fieldPending&&!cache.busy);
  const sourceId=()=>cache.sourceCastleId||cache.me?.self?.homeCastleId||homeId();
  const sourceCastles=()=>attackSourceCastles(opts.getGame?.()||global.SengokuBridge?.getGame?.(),state(),homeId());
  const pendingTarget=player=>targetMarchStatus({player,state:state(),marches,identity:opts.identity,clock:{...clockSnapshot().clock,...marchClock}});
  function fieldHeroes(){
    const game=opts.getGame?.(),hero=game?.state?.hero,roles=game?global.SengokuHeroMap?.localRole(game):'',identity=opts.identity?.id||'';
    if(heroReads?.source===cache.heroes&&heroReads.local===hero&&heroReads.revision===hero?.revision&&heroReads.troops===hero?.troops&&heroReads.role===roles&&heroReads.identity===identity)return heroReads.rows;
    const local=global.SengokuHeroMap?.fromGame(game,'field'),remote=(cache.heroes||[]).filter(row=>row.playerId!==identity&&row.deployment?.surface==='field'),rows=local?[{...local,playerId:identity||'self'},...remote]:remote;
    heroReads={source:cache.heroes,local:hero,revision:hero?.revision,troops:hero?.troops,role:roles,identity,rows};return rows;
  }
  function heroDetail(player){
    const local=state().hero,hero=player.hero,castleId=targetCastleId(player),deployed=local?.deployment,portrait=hero?global.SengokuHeroMap?.badge(hero)||'':'';
    const publicCharacter=hero?`<div class="field-hero-label">${portrait}<span>${esc(hero.name)} · Lv.${hero.level}<small>${hero.deployment?'キャラクター出陣中':'育成キャラクター'} · 兵士 ${num(hero.troops)}人</small></span></div>`:'';
    if(player.targetBranchId)return publicCharacter;
    const action=local?(deployed?`<button type="button" class="field-button is-full" data-action="hero-recall">育成キャラクターを帰還</button>`:`<button type="button" class="field-button is-full" data-action="hero-deploy" data-surface="field" data-castle="${esc(castleId)}">${esc(local.name)}をこの城へ出陣</button>`):'<button type="button" class="field-button is-full" data-view="hero">育成キャラクターを作成</button>';
    return publicCharacter+`<section class="field-hero-actions" aria-label="育成キャラクター">${action}${local?'<small>編成兵士 '+num(local.troops)+'人</small>':''}${local&&!deployed?'<small>出陣費用：兵糧 '+num(80+(global.SengokuHero?.levelInfo(local)?.level||1)*20)+'・気力 10</small>':''}</section>`;
  }
  function sourceOptions(){
    const choices=sourceCastles(),home=cache.me?.self?.homeCastleId||homeId(),current=sourceId(),name=id=>global.SENGOKU_DATA?.castles?.find(c=>c.id===id)?.name||id||'確認中';
    return`<option value=""${!cache.sourceCastleId?' selected':''}>本拠：${esc(name(home))}</option>${choices.filter(c=>c.id!==home||cache.sourceCastleId===home).map(c=>`<option value="${esc(c.id)}"${cache.sourceCastleId===c.id?' selected':''}>${esc(c.name)}${c.home?'（本拠）':'（占領領地）'}</option>`).join('')}${cache.sourceCastleId&&!choices.some(c=>c.id===current)?`<option value="${esc(current)}" selected disabled>${esc(name(current))}（所有を確認できません）</option>`:''}`;
  }
  function sourceSelector(id){return`<label class="field-source-label" for="${id}">出発拠点<select id="${id}" data-field-input="source"${cache.busy?' disabled':''}>${sourceOptions()}</select></label>`;}
  function syncSourceSelectors(){for(const select of container.querySelectorAll('[data-field-input="source"]'))if(select.value!==cache.sourceCastleId)select.value=cache.sourceCastleId;}
  const notify=()=>{for(const callback of cache.watchers)callback();};
  const message=(text,error=false)=>opts.onMessage?.(text,error);
  function bindCache(){const next=getKey();if(next===key)return;cache?.watchers.delete(render);key=next;if(!caches.has(key))caches.set(key,makeCache(opts.identity?.id||''));cache=caches.get(key);cache.selectedId='';cache.selectedBranchId='';cache.castleFilter='';cache.tab='base';cache.confirm=null;homeSelectionPending=true;cache.watchers.add(render);}
  function bindMarches(){
    const generation=++marchGeneration,playerId=opts.identity?.id;
    marchUnsubscribe?.();marchUnsubscribe=null;marches=[];marchClock={};marchSignature='';map?.updateMarches?.([],{});paintMarchFocus();
    if(!playerId)return;
    // Travel owns the scoped state and synchronized clock. Reuse its snapshot
    // instead of polling, exporting saves or rebuilding the field every frame.
    marchUnsubscribe=global.SengokuTravelUI?.subscribe?.((data,clock)=>{
      if(destroyed||generation!==marchGeneration||playerId!==opts.identity?.id)return;
      marches=(Array.isArray(data?.active)?data.active:[]).filter(m=>['field','rally'].includes(m?.kind)&&m.status==='marching'&&(!m.actorPlayerId||m.actorPlayerId===playerId));
      marchClock={...clock};map?.updateMarches?.(marches,marchClock);paintMarchFocus();
      const signature=JSON.stringify(marches.map(m=>[m.id,m.targetPlayerId,m.targetCastleId,m.targetBranchId||'',m.arrivesAtMs<=(m.timeBasis==='real'?marchClock.realNowMs:marchClock.elapsedMs)]));
      if(signature!==marchSignature){marchSignature=signature;render({mapChanged:false});}
    })||null;
  }
  function paintMarchFocus(){
    if(!marchFocus)return;marchFocus.hidden=!marches.length;
    const label='進軍を見る · '+marches.length+'隊';if(marchFocus.textContent!==label)marchFocus.textContent=label;
  }
  function listen(node,type,fn){node.addEventListener(type,fn);listeners.push(()=>node.removeEventListener(type,fn));}
  function regionalAttackStructure(){
    return`<section class="field-regional-attacks" data-field-regional-attacks aria-label="地域別の攻撃先一覧" hidden><header class="field-regional-heading"><div><h2>地域から出陣</h2><p>出発拠点と攻撃先を選び、部隊・兵数・戦法を確認して出陣します。</p></div><button type="button" class="field-button" data-field-action="close-regional-attacks">閉じる</button></header><div class="field-regional-filters"><div data-field-regional-source>${sourceSelector('field-regional-source')}</div><label>地域<select data-field-input="attack-region" aria-label="攻撃先の地域"><option value="all">すべての地域</option>${regionalAttackRegions().map(region=>`<option value="${esc(region)}">${esc(region)}</option>`).join('')}</select></label><label>城・領主を探す<input type="search" data-field-input="attack-search" aria-label="地域の拠点を検索" placeholder="城名・領主名・国名" maxlength="120"></label></div><p class="field-regional-summary" data-field-regional-summary role="status"></p><div data-field-regional-results></div><div class="field-regional-pagination" data-field-regional-pagination></div></section>`;
  }
  function paintRegionalAttacks(){
    const panel=container.querySelector('[data-field-regional-attacks]'),trigger=container.querySelector('[data-field-action="regional-attacks"]');
    if(!panel)return;panel.hidden=!cache.regionalOpen;trigger?.setAttribute('aria-expanded',String(cache.regionalOpen));if(!cache.regionalOpen)return;
    patchRegion('[data-field-regional-source]',sourceSelector('field-regional-source'));syncSourceSelectors();
    const region=panel.querySelector('[data-field-input="attack-region"]'),search=panel.querySelector('[data-field-input="attack-search"]');
    if(region.value!==cache.attackRegion)region.value=cache.attackRegion;if(search.value!==cache.attackQuery)search.value=cache.attackQuery;
    const query=cache.attackQuery.normalize('NFKC').toLocaleLowerCase('ja-JP').trim(),rows=regionalReads().filter(row=>(cache.attackRegion==='all'||row.region===cache.attackRegion)&&(!query||row.search.some(value=>value.includes(query))));
    const pageSize=12,pages=Math.max(1,Math.ceil(rows.length/pageSize));cache.attackPage=Math.max(1,Math.min(cache.attackPage,pages));
    const summary=panel.querySelector('[data-field-regional-summary]'),summaryText=`${rows.length}拠点${cache.nextCursor?' · 読み込み済みの領主を表示しています。続きは下の「さらに領主を読み込む」から確認できます。':''}`;
    if(summary.textContent!==summaryText)summary.textContent=summaryText;
    const {minimum,maximum}=attackTroopBounds(cache.me,state(),cache.rules),troops=cache.troops===''?Math.min(Math.max(minimum,1000),Math.max(minimum,maximum)):cache.troops,groups=new Map();
    for(const row of rows.slice((cache.attackPage-1)*pageSize,cache.attackPage*pageSize)){
      if(!groups.has(row.region))groups.set(row.region,[]);
      const player=row.target,pending=pendingTarget(player),check=attackValidation({player,me:cache.me,identity:opts.identity,access:access(),state:state(),troops,tactic:cache.tactic,rules:cache.rules,clock:clockSnapshot(),sourceCastleId:cache.sourceCastleId||undefined,marches}),title=row.branchId?row.castleName+' · '+targetCastleName(player):targetCastleName(player);
      groups.get(row.region).push(`<button type="button" class="field-regional-target${check.ok?'':' is-unavailable'}" data-field-action="regional-target" data-target-id="${esc(row.targetId)}" data-branch-id="${esc(row.branchId)}" data-stable-key="regional-${esc(row.targetId)}-${esc(row.branchId)}"${pending?' disabled aria-disabled="true"':''}><span class="field-regional-target-copy"><strong>${esc(title)}</strong><span>領主 ${esc(player.name)}${row.province?' · '+esc(row.province)+'国':''} · ${row.branchId?'支拠点':holdingLabel(player)}</span><small>${isCourtArmy(player)?'守備公家':'守備兵'} ${num(player.defenseTroops)}人 · ${esc(battlePolicy(player,cache.rules).tag)}</small>${marchStatusMarkup(pending)}</span><span class="field-regional-target-action">${pending?esc(pending.label):check.ok?'部隊を選ぶ':'条件を確認'}</span><small class="field-regional-target-reason">${esc(check.ok?'部隊・兵数・戦法を選んで出陣準備へ。':check.message)}</small></button>`);
    }
    patchRegion('[data-field-regional-results]',[...groups].map(([region,items])=>`<section class="field-regional-group"><h3>${esc(region)}</h3><div class="field-regional-grid">${items.join('')}</div></section>`).join('')||`<div class="field-list-empty">${cache.loading?'拠点の情報を読み込んでいます…':'条件に合う拠点がありません。地域・検索条件を変更してください。'}</div>`);
    patchRegion('[data-field-regional-pagination]',`${pages>1?pagination('regional-page',cache.attackPage,pages):''}${cache.nextCursor?`<button type="button" class="field-button" data-field-action="load-more"${cache.loading?' disabled':''}>さらに領主を読み込む</button>`:''}`);
  }
  function openRegionalAttacks(region='all'){
    if(destroyed)return false;cache.regionalOpen=true;cache.attackRegion=regionalAttackRegions().includes(region)?region:'all';cache.attackQuery='';cache.attackPage=1;
    render({mapChanged:false,detailChanged:false});const panel=container.querySelector('[data-field-regional-attacks]');panel?.scrollIntoView?.({block:'start',behavior:'instant'});panel?.querySelector('[data-field-input="attack-region"]')?.focus?.({preventScroll:true});return true;
  }
  function selectRegionalTarget(targetId,branchId=''){
    const parent=cache.players.find(player=>targetKey(player)===targetId);if(!parent||branchId&&!parent.branches?.some(branch=>branch.id===branchId&&branch.level>0&&!branch.fallen)){message('拠点の情報が変わりました。一覧を更新して選び直してください。',true);return;}
    const pending=pendingTarget(branchTarget(parent,branchId));if(pending){message(pending.label+'：この拠点への自軍の進軍が完了してから選べます。',true);paintRegionalAttacks();return;}
    homeSelectionPending=false;cache.selectedId=targetKey(parent);cache.selectedBranchId=branchId;cache.tab='base';cache.confirm=null;cache.troops='';cache.regionalOpen=false;render();
    const detail=container.querySelector('.field-attack-box')||container.querySelector('[data-field-detail]');detail?.setAttribute('tabindex','-1');detail?.focus?.({preventScroll:true});detail?.scrollIntoView?.({block:'start',behavior:'instant'});
  }
  function structure(){
    map?.destroy();map=null;
    container.innerHTML=`<div class="sengoku-field"><div class="field-toolbar"><div class="field-world-count"><span>SHARED WORLD</span><strong data-field-summary>領主の拠点を確認中</strong></div><label class="field-search">${icon('search')}<input type="search" data-field-input="search" aria-label="領主・城・勢力を検索" placeholder="領主・城・勢力を検索"></label><button type="button" class="field-button input-list-button" data-field-action="search-list" aria-label="領主・城・勢力の一覧から選ぶ">一覧</button><select data-field-input="filter" class="field-filter" aria-label="表示する領主"><option value="all">すべての拠点</option><option value="own">自分の領地</option><option value="territories">占領領地</option><option value="court-estate">京都御所</option><option value="online">接続中</option><option value="allied">同盟中</option></select><button type="button" class="field-button is-gold field-regional-open" data-field-action="regional-attacks" aria-expanded="false">地域から出陣</button><button type="button" class="field-button field-march-focus" data-field-action="marches" aria-label="進軍中の自軍を地図に表示" hidden>進軍を見る</button><button type="button" class="field-button is-gold field-recall-open" data-field-action="recall-all" data-action="review-map-troop-recall" aria-haspopup="dialog">全軍を帰還</button><button type="button" class="field-icon-button" data-field-action="refresh" aria-label="共有フィールドを更新" title="更新">${icon('refresh')}</button></div><div class="field-feedback" data-field-feedback role="status" hidden></div>${regionalAttackStructure()}<div class="field-workspace"><section class="field-map-column"><div class="geographic-map-panel field-map-panel"><div class="geographic-map-host" data-field-map></div></div><div class="field-list-heading"><h2>領主の本拠と所領</h2><button type="button" class="field-inline-button" data-field-action="own-court" hidden>京都御所を見る</button><span data-field-filter-label></span></div><div class="field-player-grid" data-field-players></div><div class="field-pagination" data-field-pagination></div></section><aside class="field-sidebar"><nav class="field-tabs" role="tablist" aria-label="共有フィールドの情報"><button type="button" data-field-action="tab" data-tab="base" role="tab">本拠</button><button type="button" data-field-action="tab" data-tab="diplomacy" role="tab">外交<span data-field-incoming></span></button><button type="button" data-field-action="tab" data-tab="reports" role="tab">合戦報告</button></nav><div class="field-detail" data-field-detail role="tabpanel"></div></aside></div><p class="field-footnote">本拠・所領を城跡に表示し、同じ城も領主ごとに選べます。進軍中の自軍は旗を掲げた兵として表示され、移動時間に沿って最短経路を進みます。京都御所は共同普請の権限がある領主に共同領地として表示します。鹿児島城の絵は鶴丸城、ほかの本拠は天守、所領は城郭の成長に連動します。家臣と継承順は「城の領主と家臣」、現在の公職は名前・位階の横で確認できます。</p></div>`;
  }
  function selectedRelation(){return cache.me?.relationships?.find(r=>r.targetPlayerId===current()?.playerId);}
  function validation(troops=cache.troops,tactic=cache.tactic){return attackValidation({player:current(),me:cache.me,identity:opts.identity,access:access(),state:state(),troops,tactic,rules:cache.rules,clock:clockSnapshot(),sourceCastleId:cache.sourceCastleId||undefined,marches});}
  function advice(){const game=opts.getGame?.(),combatEffects=game?.courtEstateCombatEffects?.()||{};return battleAdvice({combatEffects,totsukaMultiplier:game?.totsukaTroopMultiplier?.(),militaryStrengthMultiplier:game?.militaryStrengthMultiplier?.(),player:current(),me:cache.me,identity:opts.identity,access:access(),state:state(),troops:cache.troops,tactic:cache.tactic,rules:cache.rules,clock:clockSnapshot(),sourceCastleId:cache.sourceCastleId||undefined,marches,style:cache.advisorStyle});}
  function applyAdvice(choice='recommended'){if(!canAct())return false;const fresh=advice(),proposed=choice==='full-force'?fresh?.fullForce:fresh;if(!proposed?.ok){message(proposed?.message||'出陣条件を確認してください。',true);return false;}const check=validation(proposed.troops,proposed.tactic);if(!check.ok){message(check.message,true);return false;}cache.troops=String(proposed.troops);cache.tactic=proposed.tactic;cache.confirm=null;renderDetail({syncInputs:true});message('軍師の案を反映しました。出陣内容を確認してください。');return true;}
  function selectArmy(choice){
    if(!canAct()||typeof opts.onArmySelect!=='function'){renderDetail({syncInputs:true});message('この端末の操作権と部隊選択の準備を確認してください。',true);return false;}
    let result;try{result=opts.onArmySelect({...choice,tactic:cache.tactic});}catch(error){result={ok:false,message:error.message};}
    if(result?.ok&&result.changed)cache.confirm=null;
    renderDetail({syncInputs:true});
    if(result?.changed||!result?.ok)message(result?.message||'部隊を選択できませんでした。',!result?.ok);
    return result?.ok===true;
  }
  function confirmationKey(player=current()){return JSON.stringify([targetKey(player),player?.targetBranchId||'',battlePolicy(player,cache.rules).mode,player?.regionProtected===true,protectedRegionName(player),String(cache.troops),cache.tactic,sourceId(),state().army||[]]);}
  function diplomacyControls(player){
    const relation=relationshipFor(player,cache.me,opts.identity),disabled=!canAct()?' disabled':'';
    if(relation==='self')return'';
    if(relation==='allied'){const record=selectedRelation(),left=record?Math.max(0,record.expiresElapsedMs-elapsed()):0;return`<div class="field-relationship is-allied">${icon('check')}<span>同盟中${record?` · あと${remainingLabel(left)}`:''}<small>同盟が続く間は互いに襲撃できません。</small></span></div>`;}
    if(relation==='incoming')return`<div class="field-relationship"><span>この領主から同盟の申し出が届いています。</span></div><div class="field-actions"><button class="field-button is-gold" data-field-action="diplomacy" data-operation="accept" data-player-id="${esc(player.playerId)}"${disabled}>同盟を承諾</button><button class="field-button" data-field-action="diplomacy" data-operation="reject" data-player-id="${esc(player.playerId)}"${disabled}>辞退</button></div>`;
    if(relation==='outgoing')return`<div class="field-relationship"><span>同盟の返答を待っています。</span></div><button class="field-button is-subtle" data-field-action="diplomacy" data-operation="cancel" data-player-id="${esc(player.playerId)}"${disabled}>申し出を取り消す</button>`;
    return`<button class="field-button is-gold is-full" data-field-action="diplomacy" data-operation="propose" data-player-id="${esc(player.playerId)}"${disabled}>${icon('flag')}同盟を申し込む</button><p class="field-caption">相手の承諾で6か月間の同盟が成立します。</p>`;
  }
  function baseDetail(){
    const player=current();
    if(!player)return`<div class="field-empty"><span>${icon('castle')}</span><h3>${cache.loading?'拠点を確認しています':'領主の拠点を選んでください'}</h3><p>${cache.players.length?'地図の拠点か、下の領主一覧から選べます。':'クラウドへ保存された本拠と所領が、ここに表示されます。'}</p>${!opts.identity?'<button class="field-button is-gold" data-field-action="register">領主登録・ログイン</button>':''}</div>`;
    const relation=relationshipFor(player,cache.me,opts.identity),own=relation==='self',home=isHomeTarget(player),castleId=targetCastleId(player),castleName=targetCastleName(player),policy=battlePolicy(player,cache.rules),art=castleAppearance(player);
    const coLocated=cache.players.filter(p=>targetCastleId(p)===castleId).length;
    let result=`${ownershipBanner(player,{identity:opts.identity,relationship:relation})}<div class="field-base-heading">${art}<div><span class="field-eyebrow">${esc(castleName)} · ${player.targetBranchId?'支拠点':'城郭'} Lv.${player.level}</span><h3 class="field-lord-heading">${playerPhoto(player)}${playerName(player.name,player.evaluation,player.appearance,player.playerId,player.avatarVersion,false)}</h3><p>${affiliationMarkup(player)} · ${own?'あなたの':''}${player.targetBranchId?'支拠点':holdingLabel(player)}</p>${global.SengokuLordProfile?.profileButton?.({id:player.playerId,name:player.name},'領主プロフィール')||''}<span class="field-online ${player.online?'is-online':''}">${player.online?'接続中':'現在は不在'}</span></div></div>${player.displayOnly?`<p class="field-holding-summary field-caption">${esc(policy.description)}</p>`:`<div class="field-base-stats"><div><span>${isCourtArmy(player)?'守備公家':'守備兵'}</span><b>${num(player.defenseTroops)}</b></div><div><span>防衛力</span><b>${num(Math.round(player.defensePower))}</b></div><div><span>軍団</span><b>${num(player.armySummary?.officerCount)}<small>名</small></b></div></div>`}`;
    result+=heroDetail(player);
    result+=`<div class="field-base-durability">${durabilityMarkup(player.durability,{kind:player.targetBranchId?'branch':'castle',id:player.targetBranchId||castleId})}</div>`;
    if(!player.targetBranchId&&castleLevelLimit(castleId)>32)result+=`<div class="major-city-badge">${icon('castle')}${castleId===MUROMACHI_BASE_ID?'室町殿':castleId===RETIRED_BASE_ID?'仙洞御所':'大都市拠点'} · 城郭上限 Lv.${castleLevelLimit(castleId)}</div>`;
    if(['reward','capture','branch'].includes(policy.mode))result+=`<div class="field-battle-mode is-${policy.mode}" data-field-battle-mode="${policy.mode}">${icon('flag')}<strong>${policy.tag}</strong></div>`;
    if(player.regionProtected===true&&!player.targetBranchId)result+=`<div class="field-notice" data-field-region-protected>${icon('shield')}<div><strong>${esc(regionProtectionLabel(player,policy.mode))}</strong><p>${policy.mode==='capture'?REGION_CAPTURE_NOTICE:policy.mode==='reward'?REGION_ATTACK_NOTICE+REGION_OWNERSHIP_NOTICE:'出陣・占領条件を確認するため、共有フィールドを更新してください。'}</p></div></div>`;
    if(!home&&!player.targetBranchId)result+=`<p class="field-caption">領主の本拠：${esc(player.homeCastleName||player.homeCastleId)}。${isCourtEstate(player)?'京都御所は共同普請できる領地です。':player.holdingKind==='territory'?'この城は占領領地です。':'この城は所領です。'}</p>`;
    if(home&&!player.targetBranchId&&!REWARD_CASTLES.includes(castleId)&&global.SENGOKU_DATA?.castles?.some(c=>c.id===castleId&&!c.majorCity))result+=`<div class="residency-field-entry"><button type="button" class="field-button is-full" data-residency-open="${esc(castleId)}">城の領主と家臣</button><p class="field-caption">家臣 ${num(player.retainerCount)}人 · ${player.regionProtected===true||player.homeOwnershipProtected===true?'この本拠は、合戦に敗れても現在の領主を維持します。':'本拠の防衛戦に敗れると、先に仕えた家臣から領主を継承します。'}</p></div>`;
    if(coLocated>1)result+=`<p class="field-caption">この城には${coLocated}人分の領地が表示されています。一覧で領主ごとの領地を選べます。</p>`;
    if(castleId===STAFF_BASE_ID){
      const control=palaceControl(player);
      result+=control?`<section class="field-palace-control" aria-label="京都御所の支配"><strong>${esc(control.governmentName)}の支配下</strong><span>支配者：${esc(control.controller.name)}</span><p>天皇による幕府開設の承認期限（申請から72時間）が過ぎたため、京都御所はこの幕府の支配下にあります。</p></section>`:'<p class="field-caption">京都御所は朝廷が治めています。幕府開設の申請を天皇が72時間以内に承認しないと、申請した幕府の支配下になります。</p>';
      result+='<p class="field-caption">京都御所は共同普請で成長する拠点です。</p>';
      if(own&&player.canDevelopCourtEstate)result+='<button type="button" class="field-button is-gold is-full" data-field-action="court-estate">京都御所を共同普請</button>';
    }
    if(player.branches?.length){const parent=parentCurrent(),intact=player.branches.filter(branch=>branch.level>0&&!branch.fallen);result+=`<section class="field-branches"><h4>本城と支拠点</h4><p class="field-caption">${intact.length?'本城への出陣には、残る支拠点 '+intact.length+'か所の攻略が必要です。':'防衛中の支拠点はありません。'}</p><div class="field-branch-list"><button class="field-branch-choice" data-field-action="select-branch" data-branch-id="" aria-pressed="${!player.targetBranchId}"><span>${esc(targetCastleName(parent))} · 本城</span><small>${intact.length?'支拠点を先に攻略':'本城を選ぶ'}</small>${marchStatusMarkup(pendingTarget(parent))}</button>${player.branches.map(branch=>`<button class="field-branch-choice" data-field-action="select-branch" data-branch-id="${esc(branch.id)}" data-stable-key="field-branch-${esc(branch.id)}" aria-pressed="${player.targetBranchId===branch.id}"><span>${esc(branch.name)} · ${branch.level?'Lv.'+num(branch.level):'建設中'}</span><small>${branch.fallen?'陥落':branch.level<1?'未完成':branch.building?'増築中・防衛中':'防衛中'}</small>${marchStatusMarkup(pendingTarget(branchTarget(parent,branch.id)))}${durabilityMarkup(branch.durability,{compact:true,kind:'branch',id:branch.id})}</button>`).join('')}</div></section>`;}
    if(!opts.identity?.id)return result+'<div class="field-notice">出陣・外交・書状・交易は、領主登録後に利用できます。</div><button class="field-button is-gold is-full" data-field-action="register">領主登録・ログイン</button>';
    if(!canAct()&&!cache.busy)result+=`<div class="field-notice">${esc(access().fieldPending?'前の采配を反映しています。':'操作端末と共通時刻を確認すると采配できます。')}<button class="field-inline-button" data-field-action="sync">端末同期を確認</button></div>`;
    if(own){const cooldown=Math.max(0,number(cache.me?.attack?.cooldownUntilElapsedMs)-elapsed());return result+`<div class="field-self-note">${icon('shield')}<div><strong>あなたの旗が、この城に掲がっています。</strong><p>ほかの領主の拠点を選ぶと、出陣や同盟の申し出ができます。</p></div></div><div class="field-key-value"><span>出陣できる${isCourtArmy(cache.me?.attack)?'公家':'兵'}</span><b>${num(state().troops??cache.me?.attack?.availableTroops)}人</b></div>${cooldown?`<div class="field-key-value"><span>出陣の再準備</span><b>あと${remainingLabel(cooldown)}</b></div>`:''}`;}
    result+=`<section class="field-letter-box"><h4>領主へ書状を届ける</h4><div class="field-letter-actions"><button type="button" class="field-button" data-field-action="letter-player" data-player-id="${esc(player.playerId)}">領主に書状</button><button type="button" class="field-button" data-field-action="letter-guild" data-player-id="${esc(player.playerId)}">所属同盟に書状</button></div><p class="field-caption">本人への便りか、所属同盟への連絡を選べます。</p></section>`;
    result+='<section class="field-trade-box"><h4>資産を輸出・輸入する</h4><button type="button" class="field-button" data-field-action="trade-player" data-player-id="'+esc(player.playerId)+'">この領主に交易を申し出る</button><p class="field-caption">資産を預け、相手の承認で交換します。無償での提供もできます。</p></section>';
    result+=`<section class="field-diplomacy-box"><h4>外交</h4>${diplomacyControls(player)}</section>`;
    const attack=cache.me?.attack||{},r=cache.rules,{minimum:min,maximum:max}=attackTroopBounds(cache.me,state(),r),marches=armyMarches(state()),marchLimit=global.SengokuEngine?.maxConcurrentMarches||3,freeMarchSlots=Math.max(0,marchLimit-marches.length);
    if(cache.troops==='')cache.troops=String(Math.min(Math.max(r.minTroops,1000),Math.max(r.minTroops,max)));
    result+=!player.displayOnly&&global.SengokuBattleAdvisor?.markup(advice(),{action:'field-apply',disabled:!canAct(),showStyles:true,note:'公開情報からの推定です。案を反映したあと、出陣内容を確認してください。'})||'';
    if(policy.mode==='protected')return result+`<div class="field-notice">${icon('shield')}${esc(policy.description)}</div>`;
    if(relation==='allied')return result;
    const remainingTroops=Math.max(0,integer(state().troops??attack.availableTroops)-integer(cache.troops)),valid=validation(),cost=foodCost(cache.troops,cache.tactic,r),confirm=cache.confirm?.signature===confirmationKey(player),actionLabel=policy.mode==='raid'?'この内容で襲撃':policy.label+'に出陣';
    const route=global.SengokuTravel?.plan({sourceCastleId:sourceId(),targetCastleId:castleId,...(player.targetBranchId?{branchDirection:player.branches?.find(b=>b.id===player.targetBranchId)?.direction}:{})}),travel=(opts.getGame?.()?.infrastructureTravel?.(route)??global.SengokuBridge?.infrastructureTravel?.(route))||route;
    result+=`<section class="field-attack-source">${sourceSelector('field-source')}${isCourtArmy(attack)&&attack.attackMultiplier===2?'<p class="field-caption">上皇の公家部隊 · 通常兵の2倍の攻撃威力</p>':''}<p class="field-caption">本拠・占領領地から出発できます。選んだ拠点からの距離で進軍時間が決まります。</p></section>${global.SengokuTravelUI?.preview(travel)||''}<section class="field-attack-box">${marchStatusMarkup(pendingTarget(player))}${global.SengokuAttackArmy?.markup(opts.getGame?.()||global.SengokuBridge?.getGame?.(),{tactic:cache.tactic,disabled:!canAct()||typeof opts.onArmySelect!=='function',actionAttribute:'data-field-action',actionPrefix:'army-'})||''}${global.SengokuOfficerHealthUI?.armyMarkup(opts.getGame?.()||global.SengokuBridge?.getGame?.(),{deferred:true})||''}<h4>${icon('swords')}${policy.mode==='raid'?'拠点への襲撃':policy.label+'へ出陣'}</h4><p class="field-caption" data-field-march-capacity>進軍中 ${marches.length} / ${marchLimit}部隊 · ${marches.length<marchLimit?'残りの兵と待機中の武将で追加出陣できます。':'いずれかの部隊の到着と戦果の確定をお待ちください。'}</p><div class="field-form-row"><label for="field-troops">${isCourtArmy(attack)?'出陣する公家':'出陣兵数'}<small>最大${num(max)}人</small></label><input id="field-troops" data-field-input="troops" type="number" min="${min}" max="${max}" step="1" value="${esc(cache.troops)}" inputmode="numeric"></div><div class="field-troop-tools"><button type="button" class="field-button is-gold" data-field-action="all-troops"${!canAct()||max<min?' disabled':''}>全兵投入</button>${freeMarchSlots>1?`<button type="button" class="field-button" data-field-action="split-troops"${!canAct()||Math.floor(max/freeMarchSlots)<min?' disabled':''}>兵を${freeMarchSlots}等分</button>`:''}<span>本隊残留 <b data-field-reserve>${num(remainingTroops)}</b>人</span></div><p class="field-caption field-troop-note">全兵投入は本隊全兵を選びます。等分は今回の兵数を調整し、次の部隊の兵を本隊に残します。進軍・駐屯・派遣中の兵は含みません。</p><div class="field-form-row"><label for="field-tactic">戦法</label><select id="field-tactic" data-field-input="tactic">${r.tactics.map(t=>`<option value="${esc(t.id)}"${cache.tactic===t.id?' selected':''}>${esc(t.name)}</option>`).join('')}</select></div><div class="field-expense"><span>指令${num(r.commandCost)}</span><span>兵糧 <b data-field-food>${num(cost)}</b></span></div><p class="field-action-reason" data-field-attack-reason>${valid.ok?'兵数と戦法を確認して出陣します。':esc(valid.message)}</p>${confirm?`<div class="field-confirm" role="alert"><strong>${esc(castleName)}へ出陣しますか？</strong><p>守備する領主：${playerName(player.name,player.evaluation,player.appearance,player.playerId,player.avatarVersion)} · ${policy.tag}</p><p>出発：${esc(travel?.sourceName||sourceId())}</p><p>${num(cache.troops)}人 · ${esc(r.tactics.find(t=>t.id===cache.tactic)?.name||'')} · 兵糧${num(cost)}</p><p>武将：${(state().army||[]).map(id=>esc(opts.getGame?.()?.officer?.(id)?.name||id)).join('・')||'未編成'}</p><p>${policy.description}</p><div class="field-actions"><button class="field-button" data-field-action="cancel-attack">戻る</button><button class="field-button is-danger" data-field-action="attack"${!valid.ok||cache.busy?' disabled':''}>${actionLabel}</button></div></div>`:`<button class="field-button is-danger is-full" data-field-action="confirm-attack"${!valid.ok||cache.busy?' disabled':''}>${icon('swords')}出陣を確認</button><p class="field-caption">${policy.description}</p>`}</section>`;
    return result;
  }
  function diplomacyDetail(){
    if(!opts.identity?.id)return'<div class="field-empty"><h3>外交の使者を送る</h3><p>領主登録後、ほかの領主と同盟を結べます。</p><button class="field-button is-gold" data-field-action="register">領主登録・ログイン</button></div>';
    const order={incoming:0,outgoing:1,allied:2},all=[...(cache.me?.relationships||[])].sort((a,b)=>(order[a.status]??9)-(order[b.status]??9)),pages=Math.max(1,Math.ceil(all.length/4));cache.relationshipPage=Math.min(cache.relationshipPage,pages);
    return`<div class="field-section-title"><h3>外交の往来</h3><p>同盟は双方の承諾で成立します。</p></div>${all.slice((cache.relationshipPage-1)*4,cache.relationshipPage*4).map(rel=>{const label={incoming:'同盟の申し出',outgoing:'返答待ち',allied:'同盟中'}[rel.status]||'',left=Math.max(0,number(rel.expiresElapsedMs)-elapsed()),operations=rel.status==='incoming'?[['accept','承諾'],['reject','辞退']]:rel.status==='outgoing'?[['cancel','取消']]:[];return`<div class="field-diplomacy-row"><div><span class="field-eyebrow">${label}</span><strong>${playerName(rel.targetName,rel.targetEvaluation,rel.targetAppearance,rel.targetPlayerId,rel.targetAvatarVersion)}</strong><small>あと${remainingLabel(left)} · 共通時間</small></div><div class="field-actions">${operations.map(([action,name])=>`<button class="field-button ${action==='accept'?'is-gold':''}" data-field-action="diplomacy" data-operation="${action}" data-player-id="${esc(rel.targetPlayerId)}"${!canAct()?' disabled':''}>${name}</button>`).join('')}</div></div>`;}).join('')||'<div class="field-empty is-small"><span>'+icon('flag')+'</span><p>現在、同盟や返答待ちの申し出はありません。<br>本拠から相手の領主を選んでください。</p></div>'}${pages>1?pagination('relationship-page',cache.relationshipPage,pages):''}`;
  }
  function reportsDetail(){
    const all=[...(cache.me?.battles||[])];if(cache.lastBattle&&!all.some(b=>b.id===cache.lastBattle.id))all.unshift(cache.lastBattle);
    const pages=Math.max(1,Math.ceil(all.length/4));cache.battlePage=Math.min(cache.battlePage,pages);
    const selected=cache.lastBattle||all[0];return`<div class="field-section-title"><h3>合戦の報せ</h3><p>確定した合戦の記録です。</p></div>${selected?battleReportHtml(selected,opts.identity?.id):'<div class="field-empty is-small"><span>'+icon('swords')+'</span><p>まだ合戦の記録はありません。</p></div>'}${all.length>1?`<div class="field-report-list">${all.slice((cache.battlePage-1)*4,cache.battlePage*4).map(b=>`<button class="field-report-row" data-field-action="report" data-battle-id="${esc(b.id)}"><span>${esc(b.castleName||'本拠')}</span><small>${playerName(b.attackerName,b.attackerEvaluation,b.attackerAppearance,b.attackerPlayerId,b.attackerAvatarVersion)} → ${playerName(b.defenderName,b.defenderEvaluation,b.defenderAppearance,b.defenderPlayerId,b.defenderAvatarVersion)}</small></button>`).join('')}</div>${pages>1?pagination('battle-page',cache.battlePage,pages):''}`:''}`;
  }
  function pagination(action,page,pages){return`<div class="field-pager"><button class="field-button" data-field-action="${action}" data-delta="-1"${page<=1?' disabled':''}>前へ</button><span>${page} / ${pages}</span><button class="field-button" data-field-action="${action}" data-delta="1"${page>=pages?' disabled':''}>次へ</button></div>`;}
  function patchRegion(selector,html){
    const node=container.querySelector(selector);
    if(global.SengokuStableDOM)global.SengokuStableDOM.patch(node,html,{key});
    else if(node.innerHTML!==html)node.innerHTML=html;
  }
  function renderDetail({syncInputs=false}={}){
    const host=container.querySelector('[data-field-detail]');if(!host)return;
    const army=state().army||[],armySignature=JSON.stringify([key,army]);
    const markup=cache.tab==='diplomacy'?diplomacyDetail():cache.tab==='reports'?reportsDetail():baseDetail();
    // Loaded artwork mutates its own DOM. Keep that DOM and any focused input
    // when the underlying detail has not changed during a shared refresh.
    if(host!==detailHost||markup!==detailMarkup||syncInputs){
      const focused=doc.activeElement,focusedKind=container.contains(focused)?focused?.dataset?.fieldInput:null,selection=focusedKind==='troops'?[focused.selectionStart,focused.selectionEnd]:null;
      if(global.SengokuStableDOM){const changed=global.SengokuStableDOM.patch(host,markup,{key:['field-detail',key,cache.tab,cache.selectedId,cache.selectedBranchId],preserveInputs:!syncInputs});if(changed.artwork)global.SengokuArt?.schedule?.(host);}else host.innerHTML=markup;detailHost=host;detailMarkup=markup;
      if(focusedKind==='troops'||focusedKind==='tactic'){const next=host.querySelector(`[data-field-input="${focusedKind}"]`);if(!global.SengokuStableDOM||next!==focused)next?.focus({preventScroll:true});if((!global.SengokuStableDOM||next!==focused)&&selection?.[0]!=null)try{next?.setSelectionRange(...selection);}catch(_){}}
    }
    // Preserve an open native picker during unchanged ticks, but reconcile its
    // values when another view or a cloud snapshot actually changes the army.
    // Troop and tactic drafts keep their own existing preservation behavior.
    if(syncInputs||armySignature!==detailArmySignature){
      for(const select of host.querySelectorAll?.('[data-attack-army-slot]')||[]){const value=army[Number(select.dataset.attackArmySlot)]||'';if(select.value!==value)select.value=value;}
      detailArmySignature=armySignature;
    }
    syncSourceSelectors();
    global.SengokuOfficerHealthUI?.refresh(host,opts.getGame?.()||global.SengokuBridge?.getGame?.());
    for(const button of container.querySelectorAll('[data-tab]'))button.setAttribute('aria-selected',String(button.dataset.tab===cache.tab));
  }
  function matchesFieldFilter(player){
    return (!cache.castleFilter||targetCastleId(player)===cache.castleFilter)&&
      (cache.filter==='all'||cache.filter==='own'&&(player.self||player.playerId===opts.identity?.id)||cache.filter==='territories'&&!isHomeTarget(player)&&!isCourtEstate(player)||cache.filter==='court-estate'&&targetCastleId(player)===STAFF_BASE_ID||cache.filter==='online'&&player.online||cache.filter==='allied'&&relationshipFor(player,cache.me,opts.identity)==='allied');
  }
  function openFieldList(trigger){
    const candidates=new Map(),openedKey=key;
    for(const player of cache.players.filter(matchesFieldFilter)){
      for(const [value,detail] of [[player.name,'領主'],[targetCastleName(player),'城'],[affiliationText(player),'所属・家柄']]){
        if(value&&!candidates.has(value))candidates.set(value,{value,label:value,detail});
      }
    }
    global.SengokuInputList?.open({trigger,title:'領主・城・勢力の一覧',
      options:[...candidates.values()].sort((a,b)=>a.label.localeCompare(b.label,'ja')),
      hint:cache.nextCursor?'現在読み込み済みの領主を表示します。さらに探す場合は「さらに領主を読み込む」を押してください。':'',
      emptyText:'表示条件に合う領主・城・勢力がありません。',
      valid:()=>!destroyed&&key===openedKey,
      onSelect(option){cache.query=option.value;cache.page=1;render({mapChanged:false,detailChanged:false});}
    });
  }
  function paintScope(){const gate=access();return JSON.stringify([key,state().walking?.campaignId||'',opts.identity?.isAdmin===true,opts.identity?.isStaff===true,opts.identity?.isDeputy===true,opts.identity?.isSecondaryOperator===true,gate.linked===true,gate.ready===true,gate.writable===true,gate.fieldPending===true,gate.banned===true,gate.rolePending===true,cache.me?.attack?.ready===true]);}
  function render({mapChanged=true,detailChanged=true}={}){
    if(destroyed)return;const scope=paintScope(),scopeChanged=scope!==lastPaintScope,queued=pendingPaint?.scope===scope?pendingPaint:null;
    // Coalesce notifications before building rows or touching the map. Keep
    // every requested region when a later notification only changes a list.
    mapChanged=scopeChanged||mapChanged||queued?.mapChanged||false;detailChanged=scopeChanged||detailChanged||queued?.detailChanged||false;
    pendingPaint={scope,mapChanged,detailChanged};
    if(global.SengokuInteractionGuard?.defer?.(container,()=>render({mapChanged:false,detailChanged:false}),{force:scopeChanged,current:()=>!destroyed&&paintScope()===scope}))return;
    pendingPaint=null;lastPaintScope=scope;if(!container.querySelector('.sengoku-field'))structure();
    // Entering the field starts at this lord's home. A mounted field keeps its
    // current target through later syncs, including a selection outside page one.
    if(homeSelectionPending){const home=homeId(),own=cache.players.find(p=>p.playerId===opts.identity?.id&&isHomeTarget(p)&&(!home||p.homeCastleId===home));cache.selectedId=own?targetKey(own):opts.identity?.id&&home?opts.identity.id+':'+home:'';if(own||!opts.identity?.id)homeSelectionPending=false;}
    if(!current()&&!homeSelectionPending){mapChanged=detailChanged=true;cache.selectedId=cache.players.length?targetKey(cache.players.find(p=>p.playerId===opts.identity?.id&&isHomeTarget(p))||cache.players[0]):'';cache.confirm=null;}
    if(cache.confirm&&cache.confirm.signature!==confirmationKey()){cache.confirm=null;detailChanged=true;}
    const search=container.querySelector('[data-field-input="search"]');if(search.value!==cache.query)search.value=cache.query;const filter=container.querySelector('[data-field-input="filter"]');if(filter.value!==cache.filter)filter.value=cache.filter;
    const summary=container.querySelector('[data-field-summary]'),summaryText=cache.total?`${num(cache.total)}人の領主が、同じ山河に。`:cache.loading?'領主の拠点を確認中':'最初の旗を、この山河へ。';if(summary.textContent!==summaryText)summary.textContent=summaryText;
    const ownCourt=cache.players.find(p=>p.playerId===opts.identity?.id&&targetCastleId(p)===STAFF_BASE_ID&&p.canDevelopCourtEstate),courtShortcut=container.querySelector('[data-field-action="own-court"]');if(courtShortcut)courtShortcut.hidden=!ownCourt;
    const error=container.querySelector('[data-field-feedback]');error.hidden=!cache.error&&!cache.busy;const feedback=cache.busy?'采配を反映しています…':cache.error;if(error.textContent!==feedback)error.textContent=feedback;
    container.querySelector('[data-field-action="refresh"]').disabled=cache.loading||cache.busy;
    const recall=container.querySelector('[data-field-action="recall-all"]');if(recall)recall.disabled=!canAct()||typeof opts.onRecallAll!=='function';
    paintRegionalAttacks();
    const q=cache.query.normalize('NFKC').toLocaleLowerCase('ja-JP');
    const read=directoryReads(),filtered=cache.players.filter(p=>matchesFieldFilter(p)&&(!q||read.search.get(p).some(value=>value.includes(q))));
    const pages=Math.max(1,Math.ceil(filtered.length/4));cache.page=Math.min(Math.max(1,cache.page),pages);
    const castleName=targetCastleName(cache.players.find(p=>targetCastleId(p)===cache.castleFilter));
    patchRegion('[data-field-filter-label]',`${cache.castleFilter?`<button class="field-inline-button" data-field-action="clear-castle">${esc(castleName||'本拠')}の領主 ${icon('close')}</button>`:`${num(filtered.length)}拠点${read.playerCount<cache.total?` · ${num(read.playerCount)} / ${num(cache.total)}領主を読込済み`:''}`}`);
    patchRegion('[data-field-players]',filtered.slice((cache.page-1)*4,cache.page*4).map(p=>publicRow(p,{selectedId:cache.selectedId,identity:opts.identity,relationship:relationshipFor(p,cache.me,opts.identity),rules:cache.rules,marchStatus:pendingTarget(p)})).join('')||`<div class="field-list-empty">${cache.loading?'本拠の情報を読み込んでいます…':cache.players.length?'条件に合う領主はいません。':'まだ公開された本拠はありません。領主登録後にクラウド保存すると、あなたの本拠が表示されます。'}</div>`);
    patchRegion('[data-field-pagination]',`${pages>1?pagination('page',cache.page,pages):''}${cache.nextCursor?`<button class="field-inline-button" data-field-action="load-more"${cache.loading?' disabled':''}>さらに領主を読み込む</button>`:''}`);
    const incoming=cache.me?.relationships?.filter(r=>r.status==='incoming').length||0;const badge=container.querySelector('[data-field-incoming]'),count=incoming?' '+incoming:'';if(badge.textContent!==count)badge.textContent=count;
    if(detailChanged)renderDetail();
    map?.updateHeroes?.(fieldHeroes(),opts.onHeroSelect);
    if(!mapChanged){global.SengokuDesktopFit?.refresh?.();return;}
    const mapElement=container.querySelector('[data-field-map]');
    if(!opts.geography&&global.SengokuWorldMap?.prepareGeography?.(mapElement,render)===false)return;
    const geography=opts.geography||global.SENGOKU_GEOGRAPHY,groups=mapGroups(geography),ownHomeId=homeId();
    // A signed-in caller without local home data waits for the first response
    // before mounting; later home metadata must never recenter a map in use.
    if(!map&&opts.identity?.id&&!ownHomeId&&!cache.lastFetched)return;
    const selectedId=targetCastleId(current())||(homeSelectionPending?ownHomeId:undefined),parent=parentCurrent(),inputs=[groups,geography,selectedId,ownHomeId,key,scope,opts.identity?.isAdmin===true,parent?.branches,parent?.playerId===opts.identity?.id];
    // Travel paints independently through updateMarches. A local clock/save
    // update must not rebuild every map point when its public data is unchanged.
    if(map&&mapInputs&&inputs.every((value,index)=>value===mapInputs[index])){global.SengokuDesktopFit?.refresh?.();return;}
    const mapOptions={heroes:fieldHeroes(),onHeroSelect:opts.onHeroSelect,stateKey:opts.stateKey+':map:'+String(opts.identity?.id||'guest'),initialView:'home',restoreView:false,castles:groups,selectedId:targetCastleId(current())||(homeSelectionPending?ownHomeId:undefined),homeId:ownHomeId,clan:'あなたの領地',treaties:{'同盟の領地':1},turn:0,isAdmin:opts.identity?.isAdmin===true,allowRestrictedSelection:true,region:'all',geography,title:'群雄の領地',eyebrow:'SHARED FIELD · JAPAN',countUnit:'拠点',hideRoutes:true,showMarches:true,marches,marchClock,cacheMarkerPresentation:true,markerSize:48,branches:(parentCurrent()?.branches||[]).map(branch=>({...branch,own:parentCurrent()?.playerId===opts.identity?.id})),onBranchSelect:(_parentId,branchId)=>{homeSelectionPending=false;cache.selectedBranchId=branchId;cache.tab='base';cache.confirm=null;render();},markerAppearance,legend:{own:'あなた',ally:'同盟',reachable:'出陣可能',other:'ほかの領主'},markerTooltip:marker=>marker.branch?{title:marker.name,description:`支拠点 Lv.${marker.level} · ${marker.fallen?'陥落':marker.building?'普請中':'防衛中'} · ${global.SengokuDurabilityUI?.summary(marker.durability)||''}`,detail:'本城の方位を示す配置です。史実の所在地・距離ではありません。'}:({title:marker.name,description:`${marker.ownerLabel||''} · 表示中：${playerText(marker.displayPlayerName,marker.displayPlayerEvaluation,marker.displayPlayerAppearance,marker.displayPlayerId)} · ${marker.displayLevelLabel||keepLabel(marker)}${marker.durability?' · '+(global.SengokuDurabilityUI?.summary(marker.durability)||''):''}`,detail:marker.players?.slice(0,5).map(p=>`${playerText(p.name,p.evaluation,p.appearance,p.playerId)}（${keepLabel(p)}）`).join('・')}),onSelect:castleId=>{homeSelectionPending=false;cache.castleFilter=castleId;cache.selectedBranchId='';cache.query='';cache.filter='all';cache.page=1;cache.tab='base';cache.confirm=null;const occupants=cache.players.filter(p=>targetCastleId(p)===castleId);if(!occupants.some(p=>targetKey(p)===cache.selectedId))cache.selectedId=occupants[0]?targetKey(occupants[0]):'';render();}};
    if(map)map.update(mapOptions);else map=global.SengokuWorldMap?.mount?.(container.querySelector('[data-field-map]'),mapOptions)||null;mapInputs=inputs;
    global.SengokuDesktopFit?.refresh?.();
  }
  async function refresh({append=false,background=false,force=false}={}){
    if(destroyed)return;if(cache.promise&&!force)return cache.promise;if(typeof opts.request!=='function'){cache.error='共有フィールドへ接続できません。ページを再読み込みしてください。';notify();return;}
    const target=cache,identity=opts.identity,request=opts.request,cursor=append?target.nextCursor:null;if(append&&!cursor)return;
    // A committed command must not join a read started before the command.
    // Keep the last visible pages while retiring every older read's writes.
    const generation=++target.readGeneration,currentRead=()=>target.readGeneration===generation;
    const showLoading=!background||!target.lastFetched;
    if(showLoading){target.loading=true;target.error='';notify();}
    const applyMe=value=>{
      target.me=value;if(Number.isSafeInteger(value.residencyRevision))global.SengokuResidency?.observe?.(value,{playerId:String(identity?.id||''),revision:value.residencyRevision});
      if(target.lastBattle)target.lastBattle=value.battles?.find(b=>b.id===target.lastBattle.id)||target.lastBattle;
      target.rules=rulesFor(value.rules||target.rules);target.clock=value.clock||target.clock;
    };
    const updateOwnBase=()=>{
      const self=normalizePlayers([target.me?.self]).find(player=>player.playerId===identity?.id);
      if(self)target.players=target.players.map(player=>targetKey(player)===targetKey(self)?normalizePlayers([{...player,...target.me.self}])[0]:player);
    };
    const readPlayers=async()=>{
      // A background refresh must cover the pages the player has already
      // opened. Replacing them with page one reset their selected lord, page
      // and detail pane every fifteen seconds. Re-read the loaded range using
      // fresh cursors so departed lords and lost holdings are removed as well.
      const wanted=append?1:Math.max(1,target.loadedPages),seen=new Set(),players=[],heroes=[];
      let next=cursor,pages=0,payload;
      do{
        if(next&&seen.has(next))throw Error('本拠一覧の続きを確認できませんでした。もう一度更新してください。');
        if(next)seen.add(next);
        payload=await request('/field?limit=25'+(next?'&cursor='+encodeURIComponent(next):''),{method:'GET'});
        if(!currentRead())return null;
        if(!Array.isArray(payload?.players)&&!Array.isArray(payload?.targets))throw Error('本拠一覧の応答を確認できませんでした。');
        players.push(...normalizePlayers(payload));heroes.push(...normalizeHeroes(payload));pages++;next=payload.nextCursor??null;
      }while(next&&pages<wanted);
      return{payload,players:[...new Map(players.map(p=>[targetKey(p),p])).values()],heroes:[...new Map(heroes.map(hero=>[hero.playerId,hero])).values()],pages,nextCursor:next};
    };
    const promise=Promise.resolve().then(async()=>{
      if(!currentRead())return;
      const readMe=async()=>{
        const value=!append&&identity?.id?await request('/field/me',{method:'GET'}):null;
        // Following a command, show the authoritative private army and home
        // immediately, without waiting for every previously opened public page.
        if(force&&value&&currentRead()){applyMe(value);updateOwnBase();retainDirectorySnapshot(target);for(const callback of target.watchers)callback();}
        return value;
      };
      const results=await Promise.allSettled([readPlayers(),readMe()]);
      if(!currentRead())return;
      // Commit once the entire requested range is available. A later-page
      // failure must not temporarily shrink the list to the completed prefix.
      if(results[0].status==='fulfilled'){const {payload,players:fresh,heroes:freshHeroes,pages,nextCursor}=results[0].value;target.heroes=append?[...new Map([...(target.heroes||[]),...freshHeroes].map(hero=>[hero.playerId,hero])).values()]:freshHeroes;target.players=append?[...new Map([...target.players,...fresh].map(p=>[targetKey(p),p])).values()]:fresh;target.loadedPages=append?target.loadedPages+pages:pages;target.total=Math.max(new Set(target.players.map(p=>p.playerId)).size,integer(payload.total));target.nextCursor=nextCursor;target.rules=rulesFor(payload.rules);target.clock=payload.clock||target.clock;target.lastFetched=Date.now();target.error='';}
      else target.error=results[0].reason?.message||'本拠を取得できませんでした。「更新」から再接続できます。';
      if(results[1].status==='fulfilled'&&results[1].value){if(!force)applyMe(results[1].value);else{target.rules=rulesFor(target.me.rules||target.rules);target.clock=target.me.clock||target.clock;updateOwnBase();}}
      else if(results[1].status==='rejected'){target.me=null;target.error=results[1].reason?.message||'あなたの出陣準備を確認できませんでした。';}
      const relationships=new Map((target.me?.relationships||[]).map(rel=>[rel.targetPlayerId,rel]));
      for(const player of target.players){const rel=relationships.get(player.playerId);if(rel)player.relationship=rel.status;}
      retainDirectorySnapshot(target);
    }).catch(error=>{if(currentRead())target.error=error.message||'共有フィールドへ再接続してください。';}).finally(()=>{if(!currentRead())return;target.loading=false;target.promise=null;for(const callback of target.watchers)callback();});
    target.promise=promise;return promise;
  }
  function schedule(){if(timer!==null)global.clearTimeout(timer);timer=null;if(!destroyed&&!doc.hidden)timer=global.setTimeout(async()=>{timer=null;await refresh({background:true});schedule();},15000);}
  async function mutate(route,data){
    if(cache.busy)return;const target=cache,request=opts.request,onMutation=opts.onMutation;if(!canAct()){message('この端末の操作権と共通時刻を確認してください。',true);return;}
    target.busy=true;target.error='';target.confirm=null;notify();
    try{const result=await request(route,{method:'POST',data});if(result?.ok===false)throw Error(result.error?.message||'采配を完了できませんでした。');const march=global.SengokuTravelUI?.commandMarch(result);if(route==='/field/attack'&&!march&&(!result?.battle||typeof result.battle.won!=='boolean'||typeof result.battle.id!=='string'))throw Error('出陣の受付を確認できませんでした。同じ出陣を再確認してください。');if(march)global.SengokuTravelUI?.record(march);if(result?.battle){target.lastBattle=result.battle;target.tab='reports';target.battlePage=1;}await onMutation?.(result);target.lastFetched=0;message(march?.status==='marching'?'出陣しました。到着までの時間は画面下の進軍状況から確認できます。':march?.status==='cancelled'?march.message||'出陣が取り消されました。部隊と費用の返還を確認できます。':route==='/field/attack'?'合戦の報せが届きました。':'外交の状況を更新しました。');}
    catch(error){target.error=error.message||'通信を確認して、もう一度お試しください。';message(target.error,true);}
    finally{target.busy=false;for(const callback of target.watchers)callback();if(!destroyed)await refresh();}
  }
  async function click(event){
    const button=event.target.closest?.('[data-field-action],[data-battle-advisor-action]');if(!button||!container.contains(button)||button.disabled)return;event.stopPropagation();if(button.dataset.battleAdvisorAction==='field-apply'){event.preventDefault();applyAdvice(button.dataset.battleAdvisorChoice);return;}const action=button.dataset.fieldAction;
    if(action==='regional-attacks'){openRegionalAttacks(cache.attackRegion);return;}
    if(action==='close-regional-attacks'){cache.regionalOpen=false;paintRegionalAttacks();container.querySelector('[data-field-action="regional-attacks"]')?.focus?.({preventScroll:true});return;}
    if(action==='regional-target'){selectRegionalTarget(button.dataset.targetId,button.dataset.branchId);return;}
    if(action==='regional-page'){cache.attackPage+=Number(button.dataset.delta)||0;paintRegionalAttacks();return;}
    if(action==='search-list'){openFieldList(button);return;}
    if(action==='refresh'){await refresh();return;}if(action==='load-more'){await refresh({append:true});return;}
    if(action==='letter-player'||action==='letter-guild'){if(!opts.identity?.id){opts.onRegister?.();return;}if(global.SengokuLetters?.openCompose)await global.SengokuLetters.openCompose({playerId:button.dataset.playerId,destination:action==='letter-guild'?'guild':'player'});else message('書状を読み込めませんでした。画面を再読み込みしてください。',true);return;}
    if(action==='trade-player'){if(!opts.identity?.id){opts.onRegister?.();return;}if(global.SengokuTrade?.openCompose)await global.SengokuTrade.openCompose({playerId:button.dataset.playerId});else message('交易を読み込めませんでした。画面を再読み込みしてください。',true);return;}
    if(action==='marches'){map?.fit?.('marches');return;}
    if(action==='recall-all'){if(!opts.identity?.id){opts.onRegister?.();return;}if(canAct()&&typeof opts.onRecallAll==='function')await opts.onRecallAll();return;}
    if(action==='own-court'){const ownCourt=cache.players.find(p=>p.playerId===opts.identity?.id&&targetCastleId(p)===STAFF_BASE_ID&&p.canDevelopCourtEstate);if(!ownCourt)return;homeSelectionPending=false;cache.selectedId=targetKey(ownCourt);cache.castleFilter=STAFF_BASE_ID;cache.selectedBranchId='';cache.query='';cache.filter='all';cache.page=1;cache.tab='base';cache.confirm=null;render();return;}
    if(action==='court-estate'){const selected=current();if(selected?.playerId===opts.identity?.id&&targetCastleId(selected)===STAFF_BASE_ID&&selected.canDevelopCourtEstate===true)await global.SengokuCourtEstate?.open?.({tab:'castle'});return;}
    if(action==='register'){opts.onRegister?.();return;}if(action==='sync'){(opts.onSync||opts.onRegister)?.();return;}
    if(action==='select-player'){const selected=cache.players.find(p=>button.dataset.targetId?targetKey(p)===button.dataset.targetId:p.playerId===button.dataset.playerId&&isHomeTarget(p));if(!selected)return;homeSelectionPending=false;cache.selectedId=targetKey(selected);cache.selectedBranchId='';cache.tab='base';cache.confirm=null;cache.troops='';render();return;}
    if(action==='select-branch'){const id=button.dataset.branchId;if(id&&!parentCurrent()?.branches?.some(branch=>branch.id===id))return;homeSelectionPending=false;cache.selectedBranchId=id||'';cache.confirm=null;cache.lastBattle=null;renderDetail();return;}
    if(action==='clear-castle'){cache.castleFilter='';cache.page=1;render();return;}
    if(action==='tab'){cache.tab=button.dataset.tab;cache.confirm=null;renderDetail();global.SengokuDesktopFit?.refresh?.();return;}
    if(action==='page'||action==='relationship-page'||action==='battle-page'){const key=action==='page'?'page':action==='relationship-page'?'relationshipPage':'battlePage';cache[key]+=Number(button.dataset.delta)||0;if(action==='page')render({mapChanged:false,detailChanged:false});else renderDetail();return;}
    if(action==='report'){cache.lastBattle=cache.me?.battles?.find(b=>String(b.id)===button.dataset.battleId)||cache.lastBattle;renderDetail();return;}
    if(action==='army-auto'){selectArmy({kind:'auto'});return;}
    if(action==='army-preset'){selectArmy({kind:'preset',slot:Number(button.dataset.armyPreset)});return;}
    if(action==='split-troops'){if(!canAct())return;const {minimum,maximum}=attackTroopBounds(cache.me,state(),cache.rules),slots=Math.max(1,(global.SengokuEngine?.maxConcurrentMarches||3)-armyMarches(state()).length),amount=Math.floor(maximum/slots);if(amount<minimum){message('各部隊に必要な兵が足りません。',true);return;}cache.troops=String(amount);cache.confirm=null;renderDetail({syncInputs:true});return;}
    if(action==='all-troops'){if(!canAct())return;const {minimum,maximum}=attackTroopBounds(cache.me,state(),cache.rules);if(maximum<minimum){message('出陣に必要な本隊の兵が足りません。',true);return;}cache.troops=String(maximum);cache.confirm=null;renderDetail({syncInputs:true});return;}
    if(action==='cancel-attack'){cache.confirm=null;renderDetail();return;}
    if(action==='confirm-attack'){const check=validation();if(!check.ok){message(check.message,true);return;}cache.confirm={signature:confirmationKey()};renderDetail();global.SengokuDesktopFit?.refresh?.();return;}
    if(action==='attack'){const check=validation();if(!check.ok){message(check.message,true);return;}if(cache.confirm?.signature!==confirmationKey())return;await mutate('/field/attack',check.payload);return;}
    if(action==='diplomacy'){const operation=button.dataset.operation;if(!['propose','accept','reject','cancel'].includes(operation))return;await mutate('/field/diplomacy',{targetPlayerId:button.dataset.playerId,action:operation});}
  }
  function input(event){if(event.target.hasAttribute?.('data-attack-army-slot')){if(event.type==='change')selectArmy({kind:'officer',slot:Number(event.target.dataset.attackArmySlot),id:event.target.value});return;}if(event.target.matches?.('[data-battle-advisor-style]')){if(!cache.busy&&global.SengokuBattleAdvisor?.styles[event.target.value]){cache.advisorStyle=event.target.value;cache.confirm=null;renderDetail();}return;}const kind=event.target.dataset.fieldInput;if(!kind)return;
    if(kind==='source'){if(cache.busy){syncSourceSelectors();return;}const value=String(event.target.value||'');if(value&&!sourceCastles().some(c=>c.id===value)){message('現在所有している出発拠点を選んでください。',true);syncSourceSelectors();return;}if(cache.sourceCastleId===value)return;cache.sourceCastleId=value;cache.confirm=null;render({mapChanged:false});syncSourceSelectors();return;}
    if(kind==='attack-region'){cache.attackRegion=regionalAttackRegions().includes(event.target.value)?event.target.value:'all';cache.attackPage=1;paintRegionalAttacks();return;}
    if(kind==='attack-search'){cache.attackQuery=String(event.target.value||'').slice(0,120);cache.attackPage=1;paintRegionalAttacks();return;}
    if(kind==='search'){cache.query=event.target.value;cache.page=1;render({mapChanged:false,detailChanged:false});}
    else if(kind==='filter'){cache.filter=event.target.value;cache.page=1;render({mapChanged:false,detailChanged:false});}
    else if(kind==='troops'||kind==='tactic'){cache[kind]=event.target.value;cache.confirm=null;const cost=container.querySelector('[data-field-food]');if(cost)cost.textContent=num(foodCost(cache.troops,cache.tactic,cache.rules));const check=validation(),reason=container.querySelector('[data-field-attack-reason]');if(reason)reason.textContent=check.ok?'兵数と戦法を確認して出陣します。':check.message;const confirm=container.querySelector('[data-field-action="confirm-attack"]');if(confirm)confirm.disabled=!check.ok||cache.busy;renderDetail();}
  }
  bindCache();structure();marchFocus=container.querySelector('[data-field-action="marches"]');bindMarches();listen(container,'click',click);listen(container,'input',input);listen(container,'change',event=>{if(event.target.tagName==='SELECT')input(event);});listen(doc,'visibilitychange',()=>{if(!doc.hidden)refresh();schedule();});
  const controller={refresh,applyAdvice,openRegionalAttacks,update(next={}){if(destroyed)return;const old=key;opts={...opts,...next};bindCache();if(old!==key){map?.destroy();map=null;bindMarches();}render();if(old!==key||Date.now()-cache.lastFetched>15000)refresh({background:old===key});},destroy(){if(destroyed)return;destroyed=true;global.SengokuInteractionGuard?.cancel?.(container);pendingPaint=null;++marchGeneration;marchUnsubscribe?.();marchUnsubscribe=null;if(timer!==null)global.clearTimeout(timer);timer=null;map?.destroy();cache.watchers.delete(render);for(const remove of listeners)remove();mounted.delete(container);}};
  mounted.set(container,controller);render();if(Date.now()-cache.lastFetched>15000||!cache.lastFetched)refresh();schedule();return controller;
}
const api={mount,invalidateTroopState,normalizePlayers,normalizeHeroes,normalizeBranches,branchTarget,groupBases,targetKey,targetCastleId,targetCastleName,isHomeTarget,isCourtEstate,holdingLabel,battlePolicy,battleSummary,battleReportHtml,keepLevelInfo,castleAppearance,markerAppearance,foodCost,remainingLabel,relationshipFor,ownershipFor,ownershipBanner,attackTroopBounds,attackValidation,targetMarchStatus,attackSourceCastles,estimateBattle,battleAdvice,publicRow,regionalAttackRegions,regionalAttackTargets};global.SengokuField=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
