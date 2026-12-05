/* Personal retainer: a small deterministic model shared by browser and Worker. */
(function(root){
  'use strict';
  const slots=Object.freeze(['weapon','head','upper','lower','feet']);
  const slotLabels=Object.freeze({weapon:'武器',head:'頭',upper:'上半身',lower:'下半身',feet:'足'});
  const palettes=Object.freeze(['crimson','indigo','jade','ivory']);
  const roleLabels=Object.freeze({samurai:'武士',tokugawa:'武士',nabeshima:'武士',court:'公家',joko:'上皇',hoo:'法皇'});
  const MAX_LEVEL=100,MAX_UPGRADE=30,MAX_XP=60*MAX_LEVEL*(MAX_LEVEL-1),MAX_PATROL_SECONDS=600,MAX_TROOPS=100000000;
  const VITALITY_PER_LEVEL=35;
  const rarityNames=['初陣','良品','名品','業物','逸品','国宝','神宝','天極'];
  const catalog=[],byId=Object.create(null);
  function add(item,listed=true){const value=Object.freeze({...item,rarity:rarityNames[item.tier-1]});if(listed)catalog.push(value);byId[value.id]=value;}
  const weaponRows=[
    ['稽古刀','sword',1,1,0,'初陣を支える、扱いやすい一振り。'],
    ['白檀の笏','fan',1,1,300,'公家の威儀を伝える白檀の笏。'],
    ['足軽の槍','spear',2,3,600,'穂先と柄の釣り合いを整えた槍。'],
    ['山伏の錫杖','staff',2,5,1000,'澄んだ音で心身を整える錫杖。'],
    ['梓の長弓','bow',3,7,1800,'しなやかな梓材を用いた長弓。'],
    ['朱塗の薙刀','naginata',3,9,2800,'朱漆の柄に流麗な刃を備える。'],
    ['銀月の太刀','sword',4,12,4500,'月光を映す、研ぎ澄まされた太刀。'],
    ['金箔の軍扇','fan',4,15,7500,'軍勢の指揮を象徴する金の軍扇。'],
    ['蜻蛉の大槍','spear',5,18,12000,'蜻蛉の羽を思わせる薄刃の大槍。'],
    ['鳳凰の宝杖','staff',5,22,20000,'鳳凰の飾りを戴く宝珠の杖。'],
    ['蒼天の重藤弓','bow',6,28,36000,'幾重もの藤で締めた蒼き弓。'],
    ['紅蓮の大薙刀','naginata',6,35,60000,'紅蓮の意匠を刻んだ大薙刀。'],
    ['天照の御太刀','sword',7,45,110000,'日輪の鍔を備えた光輝く御太刀。'],
    ['紫宸の御扇','fan',7,60,200000,'紫の絹と金糸を重ねた御扇。'],
    ['八雲の宝剣','sword',8,75,360000,'八雲を彫り込んだ至高の宝剣。']
  ];
  weaponRows.forEach((row,i)=>add({id:'weapon_'+String(i+1).padStart(2,'0'),slot:'weapon',name:row[0],weaponType:row[1],tier:row[2],unlockLevel:row[3],gold:row[4],description:row[5],attack:12+row[2]*13+(i%2)*5,defense:row[1]==='fan'||row[1]==='staff'?row[2]*4:0,vitality:row[2]*4,agility:row[1]==='bow'?row[2]*3:row[2]}));
  add({id:'kusanagi',slot:'weapon',name:'草薙の剣',weaponType:'sword',tier:8,unlockLevel:1,gold:0,exclusiveRole:'joko',description:'上皇に自動で授けられる専用の神剣。上皇の在位中に装備できます。',attack:160,defense:30,vitality:60,agility:20});
  add({id:'muramasa',slot:'weapon',name:'村正',weaponType:'sword',tier:8,unlockLevel:1,gold:0,exclusiveRole:'tokugawa',description:'波打つ刃文が光を返す、冴えた切れ味の一振り。',attack:160,defense:30,vitality:60,agility:20},false);
  add({id:'kyonezu',slot:'weapon',name:'京念珠',weaponType:'beads',tier:1,unlockLevel:1,gold:0,exclusiveRole:'hoo',description:'法皇に授けられる秘密武器。紫の珠を金糸で繋いだ念珠。在位中に所持・装備できます。',attack:30,defense:4,vitality:4,agility:1},false);
  const exclusiveWeapons=[byId.kusanagi,byId.muramasa,byId.kyonezu];
  const armorNames={
    head:['初陣の鉢巻','黒漆の烏帽子','鉄鉢の兜','白銀の冠','朱雀の兜','紫宸の冠','鳳凰の前立','日輪の宝冠'],
    upper:['旅立ちの小袖','紺糸の胴丸','白綾の狩衣','朱漆の大鎧','紫紺の束帯','金箔の当世具足','鳳凰の御衣','天極の玉衣'],
    lower:['旅立ちの袴','浅葱の差袴','黒漆の草摺','白銀の佩楯','紫紺の大口袴','金糸の腰鎧','鳳凰の表袴','天極の宝袴'],
    feet:['旅立ちの草鞋','革紐の足袋','黒漆の脛当','白銀の沓','朱雀の戦靴','金糸の御沓','鳳凰の脚甲','天極の宝沓']
  };
  const armorPrices=[0,500,1600,4500,14000,42000,125000,340000],armorLevels=[1,3,7,12,20,35,55,75];
  for(const slot of slots.slice(1))armorNames[slot].forEach((name,i)=>{const tier=i+1,scale=slot==='upper'?1.5:slot==='lower'?1.2:1;add({id:slot+'_'+String(i+1).padStart(2,'0'),slot,name,tier,unlockLevel:armorLevels[i],gold:armorPrices[i],description:slotLabels[slot]+'を守る'+rarityNames[i]+'の装備。鍛錬でさらに能力が高まります。',attack:slot==='head'?tier:0,defense:Math.round((5+tier*8)*scale),vitality:Math.round((10+tier*16)*scale),agility:slot==='feet'?3+tier*2:tier});});
  Object.freeze(catalog);Object.freeze(byId);
  const isObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
  const number=(value,max=1000000000)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
  const clone=value=>JSON.parse(JSON.stringify(value));
  function roleFor(roles,identity=roles){
    if(roles?.isAdmin===true)return 'tokugawa';
    if(roles?.isSecondaryOperator===true&&!roles.isAdmin)return 'joko';
    if(roles?.isSento===true&&!roles.isAdmin)return roles.isCloisteredEmperor===true?'hoo':'court';
    if(roles?.isNabeshima===true)return 'nabeshima';
    const lineage=identity?.courtLineage?.class;
    if(roles?.isStaff===true&&!roles.isAdmin||identity?.isCourtNoble===true||identity?.courtMember===true||lineage==='kuge'||lineage==='imperial')return 'court';
    return 'samurai';
  }
  function modelKind(role){
    if(role==='tokugawa'||role==='nabeshima')return role;
    if(role==='joko')return 'retired-emperor';
    if(role==='hoo')return 'cloistered-emperor';
    return role==='court'?'court':'samurai';
  }
  function cleanName(value){if(typeof value!=='string')return null;const name=value.trim().normalize('NFC');return name&&Array.from(name).length<=24&&!/[\u0000-\u001f\u007f<>]/u.test(name)?name:null;}
  function elapsed(state){return Math.max(0,Math.round((state?.turn||0)*60000+(state?.realtime?.elapsed||0)*1000));}
  function getItem(id){return typeof id==='string'?byId[id]||null:null;}
  function levelInfo(hero){const xp=hero?.xp||0,level=Math.min(MAX_LEVEL,Math.floor((1+Math.sqrt(1+xp/15))/2)),base=60*level*(level-1),nextXp=level>=MAX_LEVEL?MAX_XP:60*level*(level+1);return{level,maxLevel:MAX_LEVEL,xp,nextXp,xpInLevel:xp-base,xpForLevel:nextXp-base,progress:level>=MAX_LEVEL?1:(xp-base)/(nextXp-base)};}
  function applyRole(hero,role){
    if(!hero)return hero;
    let changed=false;
    for(const weapon of exclusiveWeapons){
      const owned=Object.hasOwn(hero.inventory,weapon.id);
      if(role===weapon.exclusiveRole&&!owned){
        hero.inventory[weapon.id]=0;
        hero.equipment.weapon=weapon.id;
        changed=true;
      }else if(role!==weapon.exclusiveRole&&owned){
        delete hero.inventory[weapon.id];
        if(hero.equipment.weapon===weapon.id){
          hero.equipment.weapon=role==='hoo'&&Object.hasOwn(hero.inventory,'weapon_02')?'weapon_02':'weapon_01';
          if(!Object.hasOwn(hero.inventory,hero.equipment.weapon))hero.inventory[hero.equipment.weapon]=0;
        }
        changed=true;
      }
    }
    hero.hp=health(hero,role).current;
    if(changed)hero.revision=Math.min(1000000000,hero.revision+1);
    return hero;
  }
  function normalize(raw,{state,role='samurai',strictRole=false}={}){
    if(raw===undefined)return undefined;
    const invalid=()=>{throw Error('育成キャラクターの保存情報が正しくありません。');};
    if(!isObject(raw)||raw.version!==1||cleanName(raw.name)!==raw.name||!palettes.includes(raw.palette)||!number(raw.face,3)||!number(raw.xp,MAX_XP)||!number(raw.bond,100)||!number(raw.stamina,100)||!number(raw.revision)||!number(raw.sorties)||!number(raw.training)||!number(raw.cared)||!number(raw.patrolSeconds)||!isObject(raw.inventory)||!isObject(raw.equipment))invalid();
    const ids=Object.keys(raw.inventory);if(ids.length<5||ids.some(id=>!getItem(id)||!number(raw.inventory[id],MAX_UPGRADE)))invalid();
    if(Object.keys(raw.equipment).length!==slots.length||slots.some(slot=>!getItem(raw.equipment[slot])||getItem(raw.equipment[slot]).slot!==slot||!Object.hasOwn(raw.inventory,raw.equipment[slot])))invalid();
    if(strictRole&&exclusiveWeapons.some(weapon=>weapon.exclusiveRole!==role&&Object.hasOwn(raw.inventory,weapon.id)))invalid();
    let deployment=null;
    if(raw.deployment!==null){const d=raw.deployment;if(!isObject(d)||!['map','field'].includes(d.surface)||typeof d.castleId!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(d.castleId)||state&&!Object.hasOwn(state.castles||{},d.castleId)||!number(d.startedElapsedMs,Number.MAX_SAFE_INTEGER)||state&&d.startedElapsedMs>elapsed(state))invalid();deployment={surface:d.surface,castleId:d.castleId,startedElapsedMs:d.startedElapsedMs};}
    const hero={version:1,name:raw.name,palette:raw.palette,face:raw.face,xp:raw.xp,bond:raw.bond,stamina:raw.stamina,revision:raw.revision,sorties:raw.sorties,training:raw.training,cared:raw.cared,patrolSeconds:raw.patrolSeconds,inventory:Object.fromEntries(ids.map(id=>[id,raw.inventory[id]])),equipment:Object.fromEntries(slots.map(slot=>[slot,raw.equipment[slot]])),deployment};
    if(raw.hp!==undefined){
      // A reassignment can remove an equipped exclusive weapon. Validate HP
      // against the saved loadout before applying the incoming role's maximum.
      const savedRole=getItem(hero.equipment.weapon).exclusiveRole||role;
      if(!number(raw.hp,stats(hero,savedRole).vitality))invalid();
      hero.hp=raw.hp;
    }
    if(raw.troops!==undefined&&!number(raw.troops,MAX_TROOPS))invalid();
    hero.troops=raw.troops??0;
    if(raw.healingSequence!==undefined){if(!number(raw.healingSequence))invalid();hero.healingSequence=raw.healingSequence;}
    return applyRole(hero,role);
  }
  function create(options={},role='samurai'){
    const name=cleanName(options.name),palette=options.palette??(role==='joko'?'ivory':role==='hoo'?'indigo':'crimson'),face=options.face??0;
    if(!name||!palettes.includes(palette)||!number(face,3))return{ok:false,message:'名前は1〜24文字で入力し、テーマカラーを選んでください。'};
    const equipment={weapon:role==='joko'||role==='hoo'?'weapon_02':'weapon_01',head:'head_01',upper:'upper_01',lower:'lower_01',feet:'feet_01'},inventory=Object.fromEntries(Object.values(equipment).map(id=>[id,0]));
    // The ordinary practice blade remains available when an imperial title ends.
    inventory.weapon_01=0;
    const hero=applyRole({version:1,name,palette,face,xp:0,bond:0,stamina:100,revision:0,sorties:0,training:0,cared:0,patrolSeconds:0,inventory,equipment,deployment:null,troops:0},role);
    return{ok:true,hero};
  }
  function stats(hero,role='samurai'){
    if(!hero)return{attack:0,defense:0,vitality:0,agility:0,power:0};
    const {level}=levelInfo(hero),out={attack:30+level*8,defense:25+level*7,vitality:180+level*VITALITY_PER_LEVEL,agility:20+level*3};
    for(const slot of slots){const item=getItem(hero.equipment[slot]);if(!item||item.exclusiveRole&&item.exclusiveRole!==role)continue;const scale=1+(hero.inventory[item.id]||0)*.08;for(const key of ['attack','defense','vitality','agility'])out[key]+=Math.floor(item[key]*scale);}
    for(const key of ['attack','defense','vitality','agility'])out[key]=Math.floor(out[key]*(1+hero.bond/1000));
    out.power=out.attack*4+out.defense*3+out.vitality+out.agility*2;return out;
  }
  function health(hero,role){
    const max=stats(hero,role).vitality;
    return{current:Math.min(hero?.hp??max,max),max};
  }
  function levelHealthGain(previousLevel,level){
    return Math.max(0,level-previousLevel)*VITALITY_PER_LEVEL;
  }
  function gainExperience(hero,amount,role){
    const previousLevel=levelInfo(hero).level;
    const previousHp=hero.hp??health(hero,role).current;
    hero.xp=Math.min(MAX_XP,hero.xp+amount);
    const level=levelInfo(hero).level,levelUp=level>previousLevel;
    if(levelUp)hero.hp=Math.min(stats(hero,role).vitality,previousHp+levelHealthGain(previousLevel,level));
    return{level,levelUp};
  }
  function spendMuramasaHealth(hero,role){
    if(role!=='tokugawa')return{ok:false,code:'EDO_LORD_REQUIRED',message:'江戸城の領主だけが村正の呪いを使えます。'};
    if(!hero)return{ok:false,code:'HERO_REQUIRED',message:'育成キャラクターを作成してください。'};
    const {current,max}=health(hero,role);
    if(current<=0)return{ok:false,code:'HERO_HP_EMPTY',message:'育成キャラクターの体力が尽きています。'};
    const hp=Math.floor(current/2);
    hero.hp=hp;hero.revision=Math.min(1000000000,hero.revision+1);
    return{ok:true,previousHp:current,hp,maxHp:max,hpCost:current-hp};
  }
  const canPay=(state,cost)=>Object.entries(cost).every(([key,value])=>Number.isSafeInteger(state?.resources?.[key])&&state.resources[key]>=value);
  function atHome(hero){return !hero?{ok:false,message:'まず専用キャラクターを作成してください。'}:hero.deployment?{ok:false,message:'出陣中です。帰還してから育成・装備を変更できます。'}:null;}
  function trainingQuote(hero,state){
    const blocked=atHome(hero),level=levelInfo(hero).level,cost={gold:120+level*35,rice:80+level*20},xp=Math.floor((80+level*12+Math.floor((hero?.bond||0)/2))*(1+(root.SengokuInfrastructureRuntime?.forState(state).heroExperience||0))),staminaCost=10;
    let reason=blocked?.message||'';if(!reason&&level>=MAX_LEVEL)reason='キャラクターは最高レベルです。';if(!reason&&hero.stamina<staminaCost)reason='気力が足りません。世話で回復してください。';if(!reason&&!canPay(state,cost))reason='鍛錬に必要な金銭・兵糧が足りません。';
    return{ok:!reason,message:reason,cost,xp,staminaCost};
  }
  function careQuote(hero,state){
    const blocked=atHome(hero),level=levelInfo(hero).level,cost={gold:30+level*5,rice:100+level*10},staminaGain=Math.min(40,100-(hero?.stamina||0)),bondGain=Math.min(3,100-(hero?.bond||0));
    let reason=blocked?.message||'';if(!reason&&!staminaGain&&!bondGain)reason='気力と絆は十分です。鍛錬や出陣に進めます。';if(!reason&&!canPay(state,cost))reason='世話に必要な金銭・兵糧が足りません。';return{ok:!reason,message:reason,cost,staminaGain,bondGain};
  }
  function healingQuote(hero,state,role='samurai'){
    const {current,max}=health(hero,role),hpGain=max-current,cost={rice:Math.ceil(hpGain*(1-(root.SengokuInfrastructureRuntime?.forState(state).healingReduction||0)))};
    let code='',message='';
    if(!hero){code='HERO_REQUIRED';message='まず専用キャラクターを作成してください。';}
    else if(state?.gameOver){code='HERO_HOME_REQUIRED';message='本拠を整えてから体力を回復できます。';}
    else if(hero.deployment){code='HERO_DEPLOYED';message='出陣中です。帰還してから体力を回復してください。';}
    else if(!hpGain){code='HERO_HP_FULL';message='体力は満タンです。';}
    else if((hero.healingSequence||0)>=1000000000){code='HERO_HEAL_LIMIT';message='回復の記録が上限に達しています。';}
    else if(!canPay(state,cost)){code='HERO_HEAL_RICE_REQUIRED';message='全回復に必要な兵糧が足りません。';}
    return{ok:!code,code,message,cost,current,max,hpGain};
  }
  function buyQuote(hero,id,state,role='samurai'){
    const blocked=atHome(hero),item=getItem(id),cost={gold:Math.ceil((item?.gold||0)*(1-(root.SengokuInfrastructureRuntime?.forState(state).equipmentReduction||0)))};let reason=blocked?.message||'';
    if(!reason&&!item)reason='装備が見つかりません。';if(!reason&&['muramasa','kyonezu'].includes(item.id))reason='この装備は販売していません。';if(!reason&&item.exclusiveRole&&item.exclusiveRole!==role)reason=(roleLabels[item.exclusiveRole]||'特定の役職')+'専用の装備です。';if(!reason&&Object.hasOwn(hero.inventory,id))reason='この装備は所持しています。';if(!reason&&item.exclusiveRole)reason=item.name+'は'+(roleLabels[item.exclusiveRole]||'役職')+'への就任時に自動授与されます。';if(!reason&&levelInfo(hero).level<item.unlockLevel)reason='キャラクターLv.'+item.unlockLevel+'で購入できます。';if(!reason&&!canPay(state,cost))reason='購入に必要な金銭が足りません。';return{ok:!reason,message:reason,cost,item};
  }
  function upgradeQuote(hero,slot,state,role='samurai'){
    const blocked=atHome(hero),item=getItem(hero?.equipment?.[slot]),upgrade=item?hero.inventory[item.id]:0;
    const cost={gold:Math.round((120+(item?.gold||2000)*.13)*(upgrade+1)**1.35),wood:Math.round((20+(item?.tier||1)*8)*(upgrade+1)**1.2),stone:Math.round((15+(item?.tier||1)*10)*(upgrade+1)**1.2)};
    const infrastructureDiscount=root.SengokuInfrastructureRuntime?.forState(state).equipmentReduction||0;for(const key of Object.keys(cost))cost[key]=Math.ceil(cost[key]*(1-infrastructureDiscount));
    let reason=blocked?.message||'';if(!reason&&(!slots.includes(slot)||!item))reason='強化する装備部位を選んでください。';if(!reason&&item.exclusiveRole&&item.exclusiveRole!==role)reason='この装備は利用できません。';if(!reason&&upgrade>=MAX_UPGRADE)reason='この装備は最大強化です。';if(!reason&&!canPay(state,cost))reason='強化に必要な金銭・木材・石材が足りません。';return{ok:!reason,message:reason,cost,upgrade,nextUpgrade:Math.min(MAX_UPGRADE,upgrade+1),maxUpgrade:MAX_UPGRADE,item};
  }
  function patrolRate(hero,role='samurai'){const level=levelInfo(hero).level,power=stats(hero,role).power;return{intervalSeconds:15,maxPatrolSeconds:MAX_PATROL_SECONDS,xpPerInterval:Math.min(500,12+level*2+Math.floor(power/160)),powerBonus:Math.floor(power/160)};}
  function formationStatus(hero,state){
    const troops=hero?.troops||0,availableTroops=state?.troops||0,maxTroops=Math.min(MAX_TROOPS,troops+availableTroops);
    const reason=!hero?'育成キャラクターを作成してください。':hero.deployment?'出陣中です。帰還してから兵士を編成してください。':state?.gameOver?'本拠を整えてから兵士を編成してください。':(state?.command??0)<1?'編成には指示1回が必要です。指示の回復をお待ちください。':(state?.troopTransferSequence||0)>=1000000000?'兵の移動記録が上限に達しました。':'';
    return{troops,availableTroops,maxTroops,canEdit:!reason,reason,commandCost:1};
  }
  function deploymentView(hero,state,castles=[],role='samurai'){
    if(!hero?.deployment)return null;const d=hero.deployment,elapsedSeconds=Math.max(0,Math.floor((elapsed(state)-d.startedElapsedMs)/1000)),counted=Math.min(MAX_PATROL_SECONDS,elapsedSeconds),rate=patrolRate(hero,role),units=Math.floor(counted/rate.intervalSeconds),earned=root.SengokuInfrastructureRuntime?.patrolExperience(state,d.castleId,d.startedElapsedMs,units,rate.intervalSeconds*1000,rate.xpPerInterval)??units*rate.xpPerInterval,xpReady=Math.min(MAX_XP-hero.xp,earned);
    return{...d,troops:hero.troops||0,castleName:castles.find(c=>c.id===d.castleId)?.name||d.castleId,elapsedSeconds,xpReady,...rate};
  }
  function status(hero,state,roles={},castles=[]){
    const role=typeof roles==='string'?roles:roleFor(roles),info=levelInfo(hero);
    const personalWeapons=exclusiveWeapons.filter(item=>!catalog.includes(item)&&item.exclusiveRole===role&&hero&&Object.hasOwn(hero.inventory,item.id));
    const shownItems=personalWeapons.length?[...catalog,...personalWeapons]:catalog;
    return{created:!!hero,hero:hero?clone(hero):null,role,roleLabel:roleLabels[role],...info,stats:stats(hero,role),health:health(hero,role),formation:formationStatus(hero,state),maxUpgrade:MAX_UPGRADE,
      equipment:slots.map(slot=>({slot,label:slotLabels[slot],item:getItem(hero?.equipment?.[slot]),upgrade:hero?hero.inventory[hero.equipment[slot]]:0,upgradeQuote:upgradeQuote(hero,slot,state,role)})),
      shop:shownItems.map(item=>{const quote=buyQuote(hero,item.id,state,role);return{...item,owned:!!hero&&Object.hasOwn(hero.inventory,item.id),equipped:hero?.equipment[item.slot]===item.id,upgrade:hero?.inventory[item.id]??0,canBuy:quote.ok,reason:quote.message,buyQuote:quote};}),training:trainingQuote(hero,state),care:careQuote(hero,state),healing:healingQuote(hero,state,role),patrol:patrolRate(hero,role),deployment:deploymentView(hero,state,castles,role)};
  }
  function publicSummary(hero,roles={},state){
    if(!hero)return null;const role=typeof roles==='string'?roles:roleFor(roles);let h;try{h=normalize(hero,{state,role});}catch{return null;}
    return{name:h.name,role:role==='tokugawa'||role==='nabeshima'?'samurai':role,...(role==='tokugawa'||role==='nabeshima'?{modelKind:role}:{}),palette:h.palette,face:h.face,level:levelInfo(h).level,equipment:{...h.equipment},upgrades:Object.fromEntries(slots.map(slot=>[slot,h.inventory[h.equipment[slot]]])),troops:h.troops,deployment:h.deployment?{surface:h.deployment.surface,castleId:h.deployment.castleId,troops:h.troops}:null};
  }
  const api={catalog,items:catalog,slots,slotLabels,palettes,roleLabels,MAX_LEVEL,MAX_UPGRADE,MAX_XP,MAX_PATROL_SECONDS,MAX_TROOPS,getItem,roleFor,modelKind,cleanName,elapsed,levelInfo,levelHealthGain,gainExperience,applyRole,normalize,create,stats,health,spendMuramasaHealth,trainingQuote,careQuote,healingQuote,buyQuote,upgradeQuote,patrolRate,formationStatus,deploymentView,status,publicSummary};
  root.SengokuHero=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
