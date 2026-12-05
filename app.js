/* 戦国VS — browser interface, offline persistence and original procedural audio. */
(() => {
  'use strict';
  const $ = s => /^#[A-Za-z_][\w-]*$/.test(s)?document.getElementById(s.slice(1)):document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = v => Math.floor(Number(v)||0).toLocaleString('ja-JP');
  function patchHTML(host,html,options={}){if(!host)return;if(window.SengokuStableDOM){const result=window.SengokuStableDOM.patch(host,html,options);if(result.artwork)window.SengokuArt?.schedule?.(host);return result;}if(host.innerHTML!==html)host.innerHTML=html;}
  const paths = {
    castle:'M3 21h18M5 21V10l3-2 4-5 4 5 3 2v11M3 10h18M7 14h10M10 21v-5h4v5M9 7h6',
    map:'m3 5 6-2 6 3 6-2v16l-6 2-6-3-6 2V5Zm6-2v16M15 6v16',
    users:'M15 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M16 3a4 4 0 0 1 0 8M23 21v-2a4 4 0 0 0-3-3.9',
    swords:'m4 3 14 14M3 7l4-4M3 3l1 4 13 13 3-3L7 4 3 3Zm17 0-1 4-4 4M21 7l-4-4M7 15l-4 5 2 2 5-4M17 17l4 4M3 21l4-4',
    book:'M4 3h13a3 3 0 0 1 3 3v15H6a3 3 0 0 1 0-6h14M4 3v15M8 7h8M8 11h6',
    scroll:'M6 3h12v17H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 0v5H3m15 12h1a3 3 0 0 0 3-3v-2h-4M9 7h6M9 11h6M9 15h4',
    settings:'m12 3 2 3 3-1 1 3 3 2-1 3 1 3-3 1-1 3-3-1-2 2-2-2-3 1-1-3-3-1 1-3-1-3 3-1 1-3 3 1 2-3Zm0 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
    help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9 8a3 3 0 1 1 5 2c-2 1-2 1-2 4M12 18h.01',
    magatama:'M17.5 3.5C11-1 3 4 3 11c0 7 6 11 12 10-5-2-5-6-2-8 6 1 9-5 4.5-9.5ZM12.5 5.8a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z',
    coins:'M20 6c0 2-4 4-8 4S4 8 4 6s4-4 8-4 8 2 8 4ZM4 6v6c0 2 4 4 8 4s8-2 8-4V6M4 12v6c0 2 4 4 8 4s8-2 8-4v-6',
    wheat:'M12 22V3M12 7C5 7 5 3 5 2c6 0 7 5 7 5Zm0 5c-7 0-7-4-7-5 6 0 7 5 7 5Zm0 5c-7 0-7-4-7-5 6 0 7 5 7 5Zm0-7c7 0 7-4 7-5-6 0-7 5-7 5Zm0 5c7 0 7-4 7-5-6 0-7 5-7 5',
    tree:'M12 2 5 10h3l-5 7h7v5h4v-5h7l-5-7h3l-7-8Z',
    mountain:'m2 20 7-14 5 8 3-5 5 11H2Zm5-10 2 2 2-2M16 11l2 3',
    shield:'m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4ZM12 7v10M7 12h10',
    target:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 10v4M10 12h4',
    flag:'M4 22V3m0 1c6-5 10 5 16 0v10c-6 5-10-5-16 0',
    chevron:'m9 5 7 7-7 7',
    calendar:'M4 5h16v16H4V5ZM7 2v6M17 2v6M4 11h16M8 15h2M14 15h2',
    walking:'M14 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 21l3-6-2-5 3-4 3 5 5 1M5 11l4-1M11 15l5 2 1 5',
    close:'m6 6 12 12M6 18 18 6',
    check:'m4 12 5 5L20 6',
    download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    upload:'M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4',
    sound:'m11 4-6 4H2v8h3l6 4V4Zm4 3c3 3 3 7 0 10m3-13c5 5 5 11 0 16',
    mute:'m11 4-6 4H2v8h3l6 4V4Zm5 5 6 6m0-6-6 6',
    expand:'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',
    search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14m5-2 6 6',
    eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
    handshake:'m2 8 5-4 5 2 5-2 5 4-6 10-4 2-4-2-6-10Zm5-4-2 8 5 5m2-11-3 5 3 2 4-4 4 4M8 18l2-3m2 5 2-4',
    crown:'m2 6 5 4 5-7 5 7 5-4-3 14H5L2 6Zm4 10h12',
    lightning:'m13 2-9 12h7l-1 8 10-13h-8l1-7',
    refresh:'M20 8a9 9 0 1 0 1 7M20 3v5h-5',
    leaf:'M20 3c-12-2-18 8-12 14 6 6 15 0 12-14ZM4 21l12-12',
    sun:'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M20 4l-2 2M6 18l-2 2',
    plus:'M12 4v16M4 12h16',
    minus:'M4 12h16',
    pause:'M7 4v16M17 4v16',
    play:'m7 4 14 8-14 8V4Z',
    save:'M3 3h15l3 3v15H3V3ZM7 3v7h10V3M7 21v-7h10v7',
    bell:'M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4Zm5 3a2 2 0 0 0 4 0',
    lock:'M5 10h14v12H5V10Zm3 0V6a4 4 0 0 1 8 0v4M12 15v3'
  };
  function icon(name,cls=''){return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.flag}"/></svg>`;}
  const resNames={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'};
  const resIcons={gold:'coins',rice:'wheat',wood:'tree',stone:'mountain'};
  const skillNames={commander:'総大将',cavalry:'騎馬戦法',infantry:'槍働き',ranged:'弓鉄砲',strategist:'軍略',administrator:'内政手腕',farmer:'農政',merchant:'商才',engineer:'普請巧者',medic:'救護'};
  const skillDescriptions={commander:'軍団に編成すると攻撃力が4%上昇します。',cavalry:'総攻撃を選んだ合戦で、軍団の攻撃力が6%上昇します。',infantry:'正攻法を選んだ合戦で、軍団の攻撃力が5%上昇します。',ranged:'軍団に編成すると攻撃力が4%上昇します。',strategist:'伏兵を選んだ合戦で、軍団の攻撃力が8%上昇します。',administrator:'奉行に任命すると、政治力による施設補正に5%分を追加します。',farmer:'兵糧カテゴリの施設の奉行に任命すると、政治力による兵糧生産補正に10%分を追加します。',merchant:'商業カテゴリの施設の奉行に任命すると、政治力による金銭生産補正に10%分を追加します。',engineer:'木材・石材・防衛・研究カテゴリの施設の奉行に任命すると、政治力による施設補正に10%分を追加します。',medic:'軍団に編成すると、合戦で失う自軍の兵数を10%軽減します。'};
  const governorHelp={keep:'政治力に応じて武将の登用費用を軽減します。',farm:'政治力に応じて毎月の兵糧生産量を増やします。',market:'政治力に応じて毎月の金銭収入を増やします。',lumber:'政治力に応じて毎月の木材生産量を増やします。',quarry:'政治力に応じて毎月の石材生産量を増やします。',barracks:'政治力に応じて出陣兵の上限を増やし、募兵費用を軽減します。',wall:'政治力に応じて本拠の防衛力を高めます。',academy:'政治力に応じて研究に必要な金銭・木材・石材を軽減します。'};
  const skillIcons={commander:'flag',cavalry:'swords',infantry:'shield',ranged:'target',strategist:'book',administrator:'scroll',farmer:'wheat',merchant:'coins',engineer:'castle',medic:'plus'};
  const saveKey='sengoku-tento-save-v2', settingsKey='sengoku-tento-settings-v1', backupKey='sengoku-cloud-backups-v1';
  let linkedAtStart=false;try{linkedAtStart=!!JSON.parse(localStorage.getItem('sengoku-online-identity-v1')||'null')?.token;}catch(_){}
  let syncAccess={linked:linkedAtStart,ready:!linkedAtStart,writable:!linkedAtStart,rolePending:linkedAtStart,reason:linkedAtStart?'pending':'local',message:linkedAtStart?'クラウドの最新データを確認しています。':'この端末に保存しています。'};
  let pendingRoleSave=null;
  let evaluationOwnerId='';
  const mutationActions=new Set(['toggle-time','upgrade','upgrade-castle','build-branch','upgrade-branch','repair-branch','build-branch-facility','upgrade-branch-facility','assign-branch-commander','remove-branch-commander','auto-assign-branch-commanders','confirm-troop-recall','confirm-map-troop-recall','attack-branch','claim-quest','draw-officers','recruit-officer','scout','diplomacy','attack','assign-army','army-plan-apply','remove-army','assign-governor','remove-governor','auto-governors','recruit-troops','train','research','confirm-import','restore-admin-assets','restore-deputy-assets','deploy-deputy-officer','hero-deploy','hero-recall']);
  const roster=window.SENGOKU_OFFICERS||[], data=window.SENGOKU_DATA;
  const staffBaseId=data.staffBaseId||'kyoto_gosho';
  let worldCatchingUp=false,worldCatchupTimer=null,worldClockStatusKey='',fieldActionPending=false,walkingActionPending=false,strategyActionPending=false,startPending=false,interactionEpoch=0,worldSettlementPending=false,worldSettlementRetryAt=0,maintenanceCatchupPending=false,renderedNavigation='',staffBaseReady=false,roleEpoch=0,localWalkingContext=null,strategyEpoch=0,strategyRun=null;
  const interactionRestores=new WeakMap();
  for(const type of ['pointerdown','wheel','touchstart','touchmove','keydown'])document.addEventListener(type,()=>{interactionEpoch++;},{capture:true,passive:true});
  document.addEventListener('pointermove',event=>{if(event.buttons)interactionEpoch++;},{capture:true,passive:true});
  let relocationView=null,relocationBusy=false;
  let branchBookingPending=false,mapRecallLoading=false,mapRecallLoadSequence=0;
  let heroActionPending=false,lastTotsukaNotice='';
  let edoContributionBusy=false,edoMuramasaBusy=false;
  let newStartName='',newResidencyMode='lord',newResidencyDirectory=null,newResidencyLoading=false,newResidencyError='',residencyStartPending=false,newGameGeneration=0;
  let newStartCastle='',game,saveEnabled=true,saveWarning='',currentView='town',filter={q:'',clan:'all',ownership:'all',sort:'lead',direction:'desc',rank:'all',skill:'all',assignment:'all',page:1},selectedCastle='',toastTimer,activeModal='',activeModalContext=null,battleTarget='',battleBranchTarget='',battleSourceCastleId='',battleTactic='balanced',battleTroops=0,newClan='織田家',mapZoom=1,mapRegion='all',mapQuery='',facilityCategory='all',facilityQuery='',officerSection='archive',gachaOddsRank='D',gachaOddsPage=1,facilityPage=1,territoryPage=1,questPage=1,logPage=1,gachaHistoryPage=1,choicePage=1,choiceMode='army',choiceTarget='',musicPage=1,crestPage=1,crestQuery='';
  let facilityState='all',territoryState='all',questState='all';
  let facilitySort='default',facilityLayout='cards',officerComparison=[];
  try{const prefs=window.SengokuManagement.readPreferences(localStorage,[...new Set(data.buildings.map(row=>row.category))]);facilityQuery=prefs.query;facilityCategory=prefs.category;facilityState=prefs.state;facilitySort=prefs.sort;facilityLayout=prefs.layout;}catch(_){}
  let townSection='town-overview';
  let courtNoblesView=null,courtNoblesSerial=0;
  const townSections=['town-overview','town-facilities-section','town-reports-section'];
  const officerPreferencesKey='sengoku-officer-filters-v1';
  let choiceFilters={army:officerFilterDefaults('army'),governor:officerFilterDefaults('governor')},gachaPresentation=null,gachaDrawing=false;
  try{const saved=JSON.parse(localStorage.getItem(officerPreferencesKey)||'{}');filter=normalizeOfficerFilter(saved.archive,'archive');choiceFilters.army=normalizeOfficerFilter(saved.army,'army');choiceFilters.governor=normalizeOfficerFilter(saved.governor,'governor');}catch(_){}
  let musicBroadcastState=null,musicBroadcastNow=null,musicBroadcastReceivedAt=0,cloisteredMusicState=null,cloisteredMusicNow=null,cloisteredMusicReceivedAt=0;
  let music=null,voiceAudioActive=false,musicStarted=false,musicStarting=false,musicWaitingForGesture=false,musicFailure=false,musicRequest=0,musicRequestedId='',musicGestureAvailable=true,musicVolumeRetryPending=false,soundEffects=null;
  let settings={sound:true,volume:10,tips:true,townFacilitiesExpanded:false,townLegendExpanded:false,musicMode:'auto',track:''};
  try{settings={...settings,...JSON.parse(localStorage.getItem(settingsKey)||'{}')};}catch(_){}
  // A title mute must survive handoff even when this browser blocks storage.
  Object.assign(settings,window.SengokuEntry?.getAudioPreference?.()||{});
  const storedVolume=settings.volume;
  settings.volume=(typeof storedVolume==='number'||typeof storedVolume==='string'&&storedVolume.trim()!=='')&&Number.isFinite(Number(storedVolume))?Math.round(Math.max(0,Math.min(100,Number(storedVolume)))):10;
  if(settings.musicMode!=='manual'||!(window.SENGOKU_MUSIC_TRACKS||[]).some(track=>track.id===settings.track))settings.musicMode='auto';
  if(!(Number(settings.audioPreferenceVersion)>=1)){
    settings.sound=true;if(settings.volume===0)settings.volume=10;
    settings.audioPreferenceVersion=1;safeSettings();
  }else settings.sound=settings.sound!==false;
  const storedEffectsVolume=settings.effectsVolume,effectsDefault=settings.sound&&settings.volume>0?settings.volume:0;
  settings.effectsVolume=(typeof storedEffectsVolume==='number'||typeof storedEffectsVolume==='string'&&storedEffectsVolume.trim()!=='')&&Number.isFinite(Number(storedEffectsVolume))?Math.round(Math.max(0,Math.min(100,Number(storedEffectsVolume)))):effectsDefault;
  try{const raw=localStorage.getItem(saveKey);startPending=raw===null;if(linkedAtStart&&raw!==null)pendingRoleSave=raw;game=raw!==null?SengokuEngine.fromSave(raw,roster,{retainerSupport:null}):new SengokuEngine({clan:'織田家',officers:roster});}catch(e){game=new SengokuEngine({clan:'織田家',officers:roster});saveWarning='保存を読み込めなかったため、自動保存を止めて仮プレイを開始しました。既存の保存データは上書きしていません。新しい物語やセーブ読込を確定すると置き換わります。';saveEnabled=false;}
  if(!game?.state){$('#main').innerHTML='<div class="loading-screen">ゲームの読み込みに失敗しました。再読み込みしてください。</div>';return;}
  const state=()=>game.state;
  function clanInfo(){return game.isAdmin?data.adminClan:game.isStaff?data.staffClan:data.nabeshimaClan?.name===state().clan?data.nabeshimaClan:data.clans.find(c=>c.name===state().clan)||data.clans[0];}
  function date(turn){if(turn===undefined)turn=window.SengokuWorldClock?.snapshot().clock?.calendar?.turn??state().turn;const calendar=game.calendar(turn);return {...calendar,season:['冬','春','春','春','夏','夏','夏','秋','秋','秋','冬','冬'][turn%12]};}
  function shortDate(turn=state().turn){const d=date(turn);return `${d.year}年${d.month}月`;}
  function constructionJobs(){return game.constructionJobs?.()||state().jobs;}
  function currentJob(kind,id,scope,targetLevel,jobs=constructionJobs()){const shared=scope?scope==='shared':game.isStaff&&(kind==='building'||kind==='castle'&&id===staffBaseId);return jobs.filter(j=>j.kind===kind&&j.id===id&&Boolean(j.shared)===Boolean(shared)&&(!targetLevel||j.targetLevel===Number(targetLevel))).sort((a,b)=>a.targetLevel-b.targetLevel)[0];}
  function constructionCount(shared=false){if(!shared&&game.canManageRetainedDomestic?.())return game.constructionChains();return new Set(constructionJobs().filter(j=>j.kind!=='research'&&Boolean(j.shared)===shared).map(j=>`${j.kind}:${j.id}`)).size;}
  function buildingChain(id,jobs=constructionJobs()){return jobs.filter(j=>j.kind==='building'&&j.id===id&&Boolean(j.shared)===Boolean(game.isStaff)).sort((a,b)=>a.targetLevel-b.targetLevel);}
  function buildingTailLevel(id){return Math.max(game.buildingLevel?.(id)??state().buildings[id]??0,...buildingChain(id).map(j=>j.targetLevel));}
  function jobKey(job){return `${job.kind}:${job.id}:${job.shared?'shared':'personal'}:${job.targetLevel}${job.kind==='branch'&&job.facilityId?':'+job.facilityId:''}`;}
  function castleLevelLimit(id){return game.castleLevelLimit?.(id)??data.castleLevelLimit(id);}
  function staffConstructionReady(){return game.isStaff&&staffBaseReady&&Boolean(game.getStaffBase?.());}
  function safeSettings(){try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch(_){}}
  function confirmedWorldClock(){const shared=window.SengokuWorldClock?.snapshot();if(!shared?.ready||!shared.clock)return null;const authority=game?.getMaintenanceStatus?.(),estate=game?.getCourtEstateStatus?.(),campaignId=game.state.walking?.campaignId;let confirmed=shared.clock.confirmedElapsedMs??shared.clock.elapsedMs;if(authority&&authority.campaignId===campaignId)confirmed=Math.min(confirmed,authority.asOfElapsedMs);if(estate&&estate.campaignId===campaignId)confirmed=Math.min(confirmed,estate.asOfElapsedMs);return{...shared.clock,elapsedMs:confirmed};}
  function clockIsApplied(){if(!window.SengokuWorldClock)return true;const clock=confirmedWorldClock(),anchor=game?.state?.worldClock;return Boolean(clock&&anchor?.id===clock.id&&anchor.elapsedMs>=clock.elapsedMs&&anchor.elapsedMs<=clock.elapsedMs+5000);}
  function queueWorldProgress(){if(worldCatchupTimer===null)worldCatchupTimer=setTimeout(processWorldClock,0);}
  function canMutate(ignoreClock=false,allowSetup=false,allowStrategy=false,allowReleaseSwitch=false){const lease=!syncAccess.linked||(syncAccess.ready&&syncAccess.writable&&(!syncAccess.leaseExpiresAt||Date.parse(syncAccess.leaseExpiresAt)>Date.now()+1000));return (!canMutate.releasePending||allowReleaseSwitch)&&!syncAccess.banned&&lease&&!syncAccess.rolePending&&!fieldActionPending&&!walkingActionPending&&(!strategyActionPending||allowStrategy)&&!worldSettlementPending&&(allowSetup||!startPending)&&(ignoreClock||!game.getMaintenanceStatus?.()?.hasMore&&!game.getCourtEstateStatus?.()?.hasMore&&!worldCatchingUp&&clockIsApplied());}
  function canStartNew(){return canMutate(true,true)&&!worldCatchingUp&&(!game.isStaff||staffConstructionReady())&&(!window.SengokuWorldClock||Boolean(confirmedWorldClock()));}
  let saveChangedInAnotherTab=false,lastLocalSaveRaw=null,lastLocalSaveGame=null,localCampaignRefreshPending=false;
  function changedLocalCampaign(){
    if(startPending||syncAccess.linked||syncAccess.rolePending||game.isAdmin||game.isSecondaryOperator||game.isStaff||game.isDeputy)return false;
    const raw=localStorage.getItem(saveKey);if(!raw||raw===lastLocalSaveRaw&&game===lastLocalSaveGame)return false;
    const savedId=JSON.parse(raw)?.state?.walking?.campaignId;
    if(!savedId||savedId===state().walking?.campaignId){lastLocalSaveRaw=raw;lastLocalSaveGame=game;return false;}
    if(!localCampaignRefreshPending){
      localCampaignRefreshPending=true;
      Promise.resolve().then(()=>{
        localCampaignRefreshPending=false;
        if(syncAccess.linked||syncAccess.rolePending||game.isAdmin||game.isSecondaryOperator||game.isStaff||game.isDeputy)return;
        const latest=localStorage.getItem(saveKey);if(!latest)return;
        const next=SengokuEngine.fromSave(latest,roster,{retainerSupport:null});
        if(next.state.walking.campaignId===state().walking.campaignId)return;
        game=next;lastLocalSaveRaw=latest;lastLocalSaveGame=game;selectedCastle='';lastRealtime=performance.now();saveCounter=0;
        retireLocalWalkingContext();closeModal();render();
        toast(`別のタブで戦役が更新されました。現在の本拠は${relocationName(state().home)}です。`);
      }).catch(()=>toast('別のタブの進行を確認するため、画面を再読み込みしてください。',true));
    }
    return true;
  }
  window.addEventListener('storage',event=>{
    if(event.key!==saveKey&&event.key!==null)return;
    saveChangedInAnotherTab=true;
    try{changedLocalCampaign();}catch(_){/* An unreadable external save is handled by the next durable save check. */}
  });
  function releaseSaveScope(){
    return JSON.stringify([syncAccess.linked===true,window.SengokuCloudSync?.getDevice?.().id||'',window.SengokuSocial?.getUser?.()?.id||'',roleEpoch,startPending?'':state().walking?.campaignId||'']);
  }
  function releaseSaveAvailable(){
    if(!saveEnabled||syncAccess.banned||syncAccess.rolePending||fieldActionPending||walkingActionPending||strategyActionPending||worldSettlementPending||branchBookingPending||relocationBusy||residencyStartPending||maintenanceCatchupPending||heroActionPending||gachaDrawing||castleReleasePending)return false;
    if(!syncAccess.linked)return true;
    return window.navigator?.onLine!==false&&syncAccess.ready&&(syncAccess.writable&&(!syncAccess.leaseExpiresAt||Date.parse(syncAccess.leaseExpiresAt)>Date.now()+1000)||syncAccess.reason==='follower');
  }
  async function prepareReleaseSwitch({preview=false}={}){
    const scope=releaseSaveScope();
    if(canMutate.releasePending||!releaseSaveAvailable())return {ok:false,retryable:saveEnabled&&!syncAccess.banned,message:'操作と保存の同期が完了するまでお待ちください。'};
    if(startPending)return {ok:true};
    const sync=window.SengokuCloudSync,fingerprint=sync?.fingerprint||(record=>JSON.stringify(record?.state));
    const matches=()=>{const current=getGameSave(),stored=getStoredSave();return !!current?.state&&!!stored?.state&&fingerprint(current)===fingerprint(stored);};
    const durable=()=>{
      if(matches()){saveChangedInAnotherTab=false;return true;}
      return !saveChangedInAnotherTab&&canMutate(true,false,false,true)&&save({allowClockCatchup:true,allowReleaseSwitch:true})&&matches();
    };
    let resumePolling=null,keepHold=false,released=false;
    const release=()=>{if(preview||released)return;released=true;canMutate.releasePending=false;resumePolling?.();refreshLiveControls();queueWorldProgress();};
    try{
      if(!preview){
        canMutate.releasePending=true;
        refreshLiveControls();
        resumePolling=sync?.pausePolling?.()||null;
      }
      if(!durable())return {ok:false,message:'端末への保存を確認できませんでした。「保存・設定」で進行状況をご確認ください。'};
      if(syncAccess.linked){
        if(preview){
          // Verify a durable checkpoint without holding input while the network
          // responds. The actual click saves all progress made since that point.
          if(!sync?.isCheckpointConfirmed?.(getStoredSave()))await sync?.flush?.();
          if(!sync?.isCheckpointConfirmed?.(getStoredSave()))return {ok:false};
        }else{
          const result=await sync?.flushConfirmed?.();
          if(!result?.ok||result.confirmed!==true)return {ok:false,retryable:result?.retryable===true||result?.pending===true,message:result?.message||'クラウドへの保存を確認できませんでした。'};
        }
      }
      if(scope!==releaseSaveScope())return {ok:false,message:'操作中の領主または戦役が変わりました。'};
      if(!releaseSaveAvailable())return {ok:false,retryable:true,message:'進行の変更を同期しています。'};
      if((!preview||saveChangedInAnotherTab)&&(!durable()||syncAccess.linked&&sync?.isSaveConfirmed?.()!==true))return {ok:false,retryable:true,message:'最新の進行を保存しています。'};
      keepHold=!preview;
      return preview?{ok:true}:{ok:true,release};
    }catch{/* Keep the campaign open if storage or its acknowledgment is unreadable. */}
    finally{if(!keepHold)release();}
    return {ok:false,message:'保存状態を確認できませんでした。「保存・設定」で進行状況をご確認ください。'};
  }
  function syncMessage(){if(game.getCourtEstateStatus?.()?.hasMore&&!syncAccess.banned&&!syncAccess.rolePending)return'京都御所の領有期間と収支を現在の時刻まで反映しています。';if(game.getMaintenanceStatus?.()?.hasMore&&!syncAccess.banned&&!syncAccess.rolePending)return'外部に預けた兵の維持費を現在の時刻まで反映しています。';return syncAccess.banned?(syncAccess.message||'この領主は利用を停止されています。'):syncAccess.rolePending?'領主の権限を確認しています。確認が終わるまで操作と保存を待機しています。':worldSettlementPending?'占領した拠点の集計と報酬を同期しています。':syncAccess.message||(syncAccess.writable?'この端末で進行中 · 自動同期しています。':'他端末の進行を表示中です。「端末同期」から操作端末を切り替えられます。');}
  function requireWritable(){
    if(syncAccess.banned){toast(syncMessage(),true);return false;}
    // A clock sample can arrive between pointer-down and click. Settle only
    // that accepted sample before rechecking the unchanged mutation guards.
    if(!canMutate()&&!document.hidden&&canMutate(true)&&!worldCatchingUp&&!game.getMaintenanceStatus?.()?.hasMore&&!game.getCourtEstateStatus?.()?.hasMore){
      const clock=confirmedWorldClock(),anchor=game.state.worldClock;
      if(clock&&anchor?.id===clock.id&&clock.elapsedMs>anchor.elapsedMs&&clock.elapsedMs-anchor.elapsedMs<=600000)processWorldClock();
    }
    if(canMutate())return true;
    toast(worldSettlementPending?'占領した拠点の集計と報酬を同期しています。':startPending?'はじめに本拠の城を一つ選んでください。以前の進行がある場合は、引き継ぎ・復元から再接続できます。':fieldActionPending?'共通フィールド・資産・共同普請の結果を同期しています。':worldCatchingUp||window.SengokuWorldClock?.snapshot().ready&&!clockIsApplied()?'共通時刻までの進行を反映しています。':window.SengokuWorldClock&&!window.SengokuWorldClock.snapshot().ready?window.SengokuWorldClock.snapshot().message:syncMessage(),true);return false;
  }
  function save({allowClockCatchup=false,allowStrategy=false,replaceCampaign=false,allowReleaseSwitch=false}={}){
    if(startPending||!canMutate(allowClockCatchup,false,allowStrategy,allowReleaseSwitch)||!saveEnabled)return false;
    try{
      if(!syncAccess.linked&&!replaceCampaign&&changedLocalCampaign())return false;
      const raw=game.exportSave({compact:true});localStorage.setItem(saveKey,raw);
      if(!syncAccess.linked){lastLocalSaveRaw=raw;lastLocalSaveGame=game;}
      window.dispatchEvent(new CustomEvent('sengoku:game-saved'));return true;
    }catch(e){
      saveEnabled=false;saveWarning='このブラウザでは保存領域を利用できません。「保存・設定」でセーブを書き出してください。';
      toast(saveWarning,true);return false;
    }
  }
  function getGameSave(){if(startPending)return null;if(!saveEnabled)throw Error('元のセーブを読み込み・保存できないため、仮の進行は同期しません。');if(syncAccess.rolePending&&pendingRoleSave)return JSON.parse(pendingRoleSave);return game.exportSnapshot?.()||JSON.parse(game.exportSave());}
  function beginUpkeepSync(){
    const original=game,epoch=roleEpoch,finish=game.beginUpkeepTracking();let result;
    return()=>result||(result={...finish(),current:game===original&&roleEpoch===epoch});
  }
  function getStoredSave(){const raw=localStorage.getItem(saveKey);return raw===null?null:JSON.parse(raw);}
  function getHints(){
    const unavailable={status:'blocked',title:'次の一手を確認しています',summary:'ヒントを読み込めない場合は、画面を再読み込みするか「遊び方」をご覧ください。',items:[]};
    if(!window.SengokuHints?.build||!game?.state)return unavailable;
    const shared=window.SengokuWorldClock?.snapshot(),busy=worldSettlementPending?'占領した拠点の集計と報酬を同期しています。':fieldActionPending||walkingActionPending||strategyActionPending?'実行中の操作の結果を確認しています。完了後にヒントを更新します。':'';
    const model=window.SengokuHints.build(game,{started:!startPending,writable:canMutate(),banned:syncAccess.banned===true,rolePending:syncAccess.rolePending===true,syncLinked:syncAccess.linked===true,syncReady:syncAccess.ready===true,syncReason:syncAccess.reason,syncMessage:busy||syncMessage(),staffReady:!game.isStaff||staffConstructionReady(),clockReady:!window.SengokuWorldClock||Boolean(shared?.ready&&clockIsApplied()&&!worldCatchingUp),saveEnabled});
    return {...model,scope:[window.SengokuSocial?.getUser?.()?.id||'local',roleEpoch,startPending?'start':'playing',state().home].join(':')};
  }
  function followHint(id){
    const item=getHints().items.find(item=>item.id===id),action=item?.action;
    if(!action)return{ok:false,message:'状況が変わりました。更新されたヒントをご確認ください。'};
    const views=['town','facilities','map','field','hero','roaming','covert','court','officers','crests','army','research','council'];let open;
    switch(action.kind){
      case 'view':if(views.includes(action.view))open=()=>go(action.view);break;
      case 'building':if((game.buildingCatalog?.()||data.buildings).some(building=>building.id===action.id))open=()=>buildingModal(action.id);break;
      case 'castle':{const castle=game.castle(action.id);if(castle&&game.canOwnCastle?.(castle.id)!==false)open=()=>{if(castle.owner===state().clan)castleUpgradeModal(castle.id);else go('map',{castleId:castle.id});};break;}
      case 'level-guide':open=()=>levelGuideModal(state().home);break;
      case 'sync':if(window.SengokuSocial?.open)open=()=>window.SengokuSocial.open('sync');break;
      case 'new':if(startPending||state().gameOver)open=newGameModal;break;
      case 'settings':open=settingsModal;break;
      case 'gacha':open=()=>{officerSection='gacha';go('officers');};break;
      case 'army-slot':{const slot=Number(action.id);if(Number.isInteger(slot)&&slot>=0&&slot<3)open=()=>pickOfficer('army',slot);break;}
    }
    if(!open)return{ok:false,message:'案内先を確認できませんでした。「遊び方」から手順をご確認ください。'};
    window.SengokuHintsUI?.close?.();closeModal();open();return{ok:true};
  }
  function openHintHelp(){window.SengokuHintsUI?.close?.();closeModal();helpModal();}
  function backupCurrentSave(reason='cloud',runtime=false){const raw=runtime&&!startPending?game.exportSave():localStorage.getItem(saveKey)||(startPending?null:game.exportSave());if(!raw)return;const entries=JSON.parse(localStorage.getItem(backupKey)||'[]');const list=Array.isArray(entries)?entries:[];if(list[0]?.save===raw)return;list.unshift({savedAt:new Date().toISOString(),reason,save:raw});localStorage.setItem(backupKey,JSON.stringify(list.slice(0,5)));}
  function exportSyncBackup(){try{const list=JSON.parse(localStorage.getItem(backupKey)||'[]');if(!list.length){toast('同期前のバックアップはまだありません。');return;}downloadBlob(new Blob([list[0].save],{type:'application/json'}),'sengoku-vs-before-sync.json');toast('直近の同期・読込前のセーブを書き出しました。「セーブデータを読み込む」から復元できます。');}catch(_){toast('バックアップを読み出せませんでした。',true);}}
  function toast(message,error=false){message=window.SengokuSyncNotices?.visibleText?.(message)??message;if(!message)return;clearTimeout(toastTimer);const el=$('#toast'),display=`toast show${error?' error':''}`;if(el.textContent!==message)el.textContent=message;if(el.className!==display)el.className=display;toastTimer=setTimeout(()=>el.classList.remove('show'),5200);}
  function closeModal(){window.SengokuGovernment?.cancel?.();window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.();clearGachaPresentation();const m=$('#modal');if(m.open)m.close();activeModal='';activeModalContext=null;syncMusic();}
  function modal(title,subtitle,body,footer='',kind='',context=null){window.SengokuGovernment?.cancel?.();if(kind!=='settings'||activeModal!=='settings')window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.();const previousFocus=document.activeElement,restoreModalFocus=$('#modal').contains?.(previousFocus);if(kind!=='gacha-animation'&&kind!=='gacha-result')clearGachaPresentation();activeModal=kind;activeModalContext=context;$('#modal').setAttribute('aria-labelledby','modal-title');if(subtitle)$('#modal').setAttribute('aria-describedby','modal-description');else $('#modal').removeAttribute('aria-describedby');$('#modal').classList.toggle('gacha-modal',kind==='gacha-result'||kind==='gacha-odds'||kind==='gacha-animation'||kind==='gacha-choice');$('#modal').classList.toggle('start-castle-modal',kind==='new');$('#modal').classList.toggle('level-guide-modal',kind==='level-guide');$('#modal').classList.toggle('officer-comparison-modal',kind==='officer-comparison');$('#modal').classList.toggle('army-planner-modal',kind==='army-planner');$('#modal').classList.toggle('player-evaluation-modal',kind==='player-evaluation');$('#modal').classList.toggle('court-nobles-modal',kind==='court-nobles');if(!$('#modal').open)window.SengokuStableDOM?.forget($('#modal-content'));patchHTML($('#modal-content'),`<header class="modal-header"><div><h2 id="modal-title">${esc(title)}</h2>${subtitle?`<p id="modal-description">${esc(subtitle)}</p>`:''}</div><button class="icon-button" data-action="close" aria-label="閉じる">${icon('close')}</button></header><div class="modal-body">${body}</div>${footer?`<footer class="modal-footer">${footer}</footer>`:''}`,{key:[kind,context?.id,context?.mode,context?.target,context?.rank,context?.kind,context?.domesticBaseId]});if(!$('#modal').open)$('#modal').showModal();refreshLiveControls();refreshJobTimers();if(restoreModalFocus&&!previousFocus?.isConnected)$('#modal .modal-header [data-action="close"]')?.focus?.({preventScroll:true});}
  function perform(result,{close=true,quiet=false,sound='success'}={}){if(!result?.ok){playNote('error');toast(result?.message||'実行できませんでした。',true);return false;}if(close)closeModal();const saved=save();render();if(sound)playNote(saved===false?'error':sound);if(!quiet)toast(result.message);return true;}
  function hasResources(cost){return Object.keys(resNames).every(k=>state().resources[k]>=(cost?.[k]||0));}
  function costHtml(cost){
    const budget=state(),amounts={...budget.resources,magatama:budget.magatama};
    const items=Object.entries({...resNames,magatama:'勾玉'}).filter(([key])=>cost?.[key]>0).map(([key,name])=>{
      const amount=cost[key],missing=Math.max(0,amount-amounts[key]),overCap=amount>100000000;
      return `<span data-cost-resource="${key}" data-cost-amount="${amount}" class="${key==='magatama'?'magatama-cost ':''}${missing?'insufficient':''}">${icon(key==='magatama'?'magatama':resIcons[key])}${name} ${overCap?'上限超過':num(amount)}<small data-cost-shortage>${overCap?'（所持上限1億）':missing?`（あと${num(missing)}）`:''}</small></span>`;
    });
    if(cost?.turns)items.push(`<span>${icon('calendar')}${cost.seconds||cost.turns*60}秒（1倍速）</span>`);
    const multiplier=cost?.turns?(game.upgradeCostMultiplier?.()||1):1,castles=game.upgradeCastleCount?.()||1;
    const multiplierText=num(multiplier);
    return `<div class="cost">${items.join('')}</div>${multiplier>1?`<p class="upgrade-cost-note">領有${num(castles)}城 · 強化資産 ${multiplierText}倍（上限16倍）。施設維持費は変わりません。</p>`:''}`;
  }
  const navSections = [
    ['城と内政', [['town','castle','城下町'], ['facilities','castle','城下普請帳'], ['national-infrastructure','castle','天下普請','dialog'], ['resource-planner','coins','資源計画','dialog'], ['defense-ledger','shield','修復・守備台帳','dialog'], ['research','book','技術研究'], ['court','scroll','京都御所']]],
    ['合戦と天下', [['map','map','天下地図'], ['field','flag','共通フィールド'], ['roaming','swords','野良兵戦'], ['covert','eye','派遣部隊']]],
    ['武将と軍団', [['hero','crown','育成キャラクター'], ['officers','users','武将名鑑'], ['army','swords','軍団編成'], ['crests','flag','家紋帳']]],
    ['軍議と記録', [['command-activity','calendar','行動予定表','dialog'], ['campaign-records','scroll','戦記検索','dialog'], ['council','scroll','軍議'], ['progress','book','成長手帳','dialog'], ['shogunate','scroll','幕府の記録','dialog'], ['tenka-battle','swords','天下分け目の合戦','dialog'], ['shogunate-governance','castle','幕府政庁','dialog'], ['insei','crown','院政庁','dialog']]],
    ['同盟と合戦', [['events','calendar','期間限定合戦','dialog'], ['alliance-strategy','flag','同盟作戦','dialog'], ['conquest','castle','共有天下統一','dialog']]]
  ];
  function nav(){
    const markup=navSections.map(([title,items],index)=>{
      const links=items.map(([id,symbol,label,kind])=>{
        const target=kind==='dialog'?`data-action="${id}" aria-haspopup="dialog"`:`data-view="${id}"`;
        const active=kind!=='dialog' && currentView===id && !startPending;
        let count='';
        if(id==='officers')count=`<span class="nav-count">${state().officers.length}</span>`;
        if(id==='events')count='<span class="nav-count" data-events-status hidden></span>';
        return `<button class="nav-item${active?' active':''}" ${target}${active?' aria-current="page"':''}>${icon(symbol)}<span>${label}</span>${count}</button>`;
      }).join('');
      return `<section class="nav-chapter" aria-labelledby="nav-chapter-${index}"><h2 class="nav-section-name" id="nav-chapter-${index}">${title}</h2>${links}</section>`;
    }).join('');
    if(markup!==renderedNavigation){
      // The menu always lists the same entries; only the current item and the
      // officer count change in place. Its rail keeps its scroll offset, so a
      // scroll snapshot (hit testing two dozen points) is not needed here.
      const host=$('#navigation'),draw=()=>patchHTML(host,markup);
      if(host&&window.SengokuStableDOM?.withScrollSnapshot)window.SengokuStableDOM.withScrollSnapshot({host,entries:[]},draw);else draw();
      renderedNavigation=markup;
    }
  }
  function clanCrest(name,size=36){return window.SengokuKamon?.render(name,{size,className:'clan-kamon'})||`<span class="mon" title="${esc(name)}">${esc(window.SengokuVariants?.firstGrapheme?.(name)||Array.from(String(name||''))[0]||'')}</span>`;}
  function officerCrest(o){if(!o)return `<span class="avatar officer-kamon is-empty" role="img" aria-label="武将未任命">${icon('plus')}</span>`;const rank=data.ranks.includes(o.rank)?o.rank:'D';const crest=window.SengokuKamon?.render(o.clan,{size:48,className:'officer-house-kamon'})||'<img src="assets/kamon/unaffiliated.svg" alt="" width="48" height="48">';return `<span class="avatar officer-kamon" data-rank="${rank}" role="img" aria-label="${esc(o.name)}・${esc(o.clan)}の家紋・${rank}ランク" title="${esc(o.name)} · ${esc(o.clan)} · ${esc(o.rank)}"><span aria-hidden="true">${crest}</span><b class="portrait-rank-badge" aria-hidden="true">${rank}</b></span>`;}
  function pageControls(action,page,pages,label=''){return `<div class="pagination"><button class="button small" data-action="${action}" data-delta="-1" ${page<=1?'disabled':''}>前の頁</button><span>${label?`${esc(label)} · `:''}${page} / ${pages}</span><button class="button small" data-action="${action}" data-delta="1" ${page>=pages?'disabled':''}>次の頁</button></div>`;}
  function catalogMatches(value,query){if(!query)return true;const normalize=text=>String(text??'').normalize('NFKC').replace(/德/g,'徳').toLocaleLowerCase('ja'),haystack=normalize(value).replace(/\s+/g,'');return normalize(query).trim().split(/\s+/).filter(Boolean).every(term=>haystack.includes(term));}
  function catalogChips(kind,active,options){return `<div class="catalog-filter-chips" role="group" aria-label="${kind==='quest'?'任務の進捗':kind==='facility'?'施設の状態':'拠点の状態'}で絞り込む">${options.map(([id,label])=>`<button type="button" class="${active===id?'active':''}" data-action="catalog-state" data-kind="${kind}" data-id="${id}" aria-pressed="${active===id}">${label}</button>`).join('')}</div>`;}
  function resetCatalogFilters(kind){
    const resetFocused=document.activeElement?.getAttribute?.('data-action')==='catalog-reset';
    if(kind==='facility'){facilityQuery='';facilityCategory='all';facilityState='all';facilityPage=1;saveFacilityPreferences();const search=$('#facility-search'),category=$('#facility-category');if(search)search.value='';if(category)category.value='all';patchHTML($('#facility-results'),facilitiesResults());}
    else if(kind==='territory'){mapQuery='';mapRegion='all';territoryState='all';territoryPage=1;const search=$('#castle-search'),region=$('#map-region');if(search)search.value='';if(region)region.value='all';patchHTML($('#territory-results'),territoryResults());syncWorldMap();}
    else if(kind==='crest'){crestQuery='';crestPage=1;const search=$('#crest-search');if(search)search.value='';patchHTML($('#crest-results'),crestResults());}
    else if(kind==='quest'){questState='all';questPage=1;patchHTML($('#quest-results'),questResults());}
    const inputId={facility:'facility-search',territory:'castle-search',crest:'crest-search'}[kind];
    if(inputId&&resetFocused)$('#'+inputId)?.focus({preventScroll:true});
    refreshLiveControls();window.SengokuDesktopFit?.refresh();
  }
  function openCatalogInputList(trigger){
    const input=document.getElementById(trigger.dataset.inputId);
    if(!input)return;
    const kind=trigger.dataset.kind;
    let options;
    if(kind==='crest'){
      options=(window.SengokuKamon?.entries?.()||[]).map(crest=>({value:crest.clan,label:crest.clan,detail:crest.name||crest.crestName||crest.motif}));
    }else if(kind==='territory'){
      const reachable=new Set(game.attackTargetIds());
      options=territoryRows('',reachable,state()).map(castle=>({value:castle.name,label:castle.name,detail:[castle.province,castle.owner].filter(Boolean).join('・'),keywords:castle.region}));
    }else if(kind==='facility'){
      const model=window.SengokuManagement;
      const rows=model.filterFacilities(model.facilityRows(game,game.buildingCatalog?.()||data.buildings),{category:facilityCategory,state:facilityState,sort:facilitySort},catalogMatches,categoryNames);
      options=rows.map(({building,level})=>({value:building.name,label:building.name,detail:(categoryNames[building.category]||building.category)+'・Lv.'+level,keywords:[building.description,building.effectText,building.output].filter(Boolean).join(' ')}));
    }else{
      const context=input.dataset.officerContext;
      const rows=context==='archive'?filteredOfficers({...filter,q:''}):officerChoiceRows({...choiceFilters[context],q:''});
      options=rows.map(officer=>({value:officer.name,label:officer.name,detail:officer.rank+'・'+officer.clan,keywords:[officer.region,skillNames[officer.skill]].filter(Boolean).join(' ')}));
    }
    window.SengokuInputList?.open({trigger,title:{crest:'家紋一覧',territory:'城一覧',facility:'施設一覧',officer:'武将一覧'}[kind],options,
      onSelect(option){input.value=option.value;input.dispatchEvent(new Event('input',{bubbles:true}));}});
  }
  function updateCatalogSearch(target){
    if(target?.dataset?.officerFilter==='q'){
      const context=target.dataset.officerContext,previous=context==='archive'?filter:choiceFilters[context];
      if(previous&&previous.q!==target.value)updateOfficerFilter(context,'q',target.value);
      return true;
    }
    const value=String(target?.value??'').trim();
    if(target?.id==='crest-search'){if(crestQuery!==value){crestQuery=value;crestPage=1;patchHTML($('#crest-results'),crestResults());}return true;}
    if(target?.id==='castle-search'){if(mapQuery!==value){mapQuery=value;territoryPage=1;patchHTML($('#territory-results'),territoryResults());}return true;}
    if(target?.id==='facility-search'){if(facilityQuery!==value){facilityQuery=value.slice(0,80);facilityPage=1;saveFacilityPreferences();patchHTML($('#facility-results'),facilitiesResults());}return true;}
    return false;
  }
  function crestResults(){const all=window.SengokuKamon?.entries()||[],list=all.filter(c=>catalogMatches([c.clan,c.name,c.motif,c.crestName].filter(Boolean).join(' '),crestQuery)),pages=Math.max(1,Math.ceil(list.length/20));crestPage=Math.max(1,Math.min(crestPage,pages));return `<div class="catalog-result-summary"><p role="status"><strong>${list.length}</strong> / ${all.length}勢力の家紋・群章</p><button type="button" class="text-link" data-action="catalog-reset" data-kind="crest"${crestQuery?'':' disabled'}>検索をクリア</button></div><div class="kamon-catalog">${list.slice((crestPage-1)*20,crestPage*20).map(c=>`<button class="kamon-entry" data-action="crest-detail" data-id="${esc(c.clan)}">${clanCrest(c.clan,62)}<b>${esc(c.clan)}</b><small>${esc(c.name||c.crestName||c.motif||'勢力の紋')}</small></button>`).join('')||'<div class="empty catalog-empty"><p>条件に合う家紋はありません。</p><button type="button" class="button" data-action="catalog-reset" data-kind="crest">すべての家紋を表示</button></div>'}</div>${pageControls('crest-page',crestPage,pages)}`;}
  function renderCrests(){return heading('諸家の家紋帳','諸家の記録','城と武将、それぞれの家を表す紋をたどる。')+`<div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="crest-search" type="search" value="${esc(crestQuery)}" placeholder="家名・紋の名前を検索" aria-label="家紋を検索"><button type="button" class="button input-list-button" data-action="catalog-input-list" data-kind="crest" data-input-id="crest-search" aria-label="家紋一覧から検索候補を選ぶ">一覧</button></div><button class="button" data-view="officers">${icon('users')}武将名鑑へ</button></div><div id="crest-results">${crestResults()}</div><p class="notice">家紋には時代・分家による異形があります。ここでは各家の代表的な意匠をゲーム用に整理しています。「諸家」「在地衆」などは集合勢力の群章です。各紋を押すと採用理由・出典を確認できます。</p>`;}
  function crestModal(clan){const c=(window.SengokuKamon?.entries()||[]).find(x=>x.clan===clan);if(!c)return;modal(`${clan}の紋`,c.name||c.crestName||c.motif||'勢力の意匠',`<div class="crest-detail-art">${clanCrest(clan,176)}</div><p>${esc(c.note||c.description||'同家の代表的な意匠を、画面上で識別しやすい形に描き起こしています。')}</p>${c.status?`<div class="notice">${esc(c.kind==='group'?'複数家を表す創作群章':({documented:'資料に基づく代表家紋',traditional:'伝承意匠を基にしたゲーム用の図案',unverified:'系統の同定が難しいため識別章を採用'})[c.status]||c.status)}</div>`:''}<p class="subtitle">家紋は時代や分家により細部が異なります。ゲームにおける家名と人物の所属も、複数年代を合わせた設定です。</p><ul class="about-links">${(window.SengokuKamon?.getSources?.()||[]).filter(source=>(c.sourceIds||[]).includes(source.id)).map(source=>`<li><a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.title)}</a></li>`).join('')}</ul><p class="subtitle">詳しい出典と図案の整理は <a href="SOURCES-KAMON.md" target="_blank" rel="noopener">家紋の出典資料</a> に記載しています。</p>`,`<button class="button primary" data-action="close">家紋帳へ戻る</button>`,'crest');}
  function refreshTouchHeaderStatus(){
    const summary=$('#touch-header-status');if(!summary)return;
    if(summary.hidden!==startPending)summary.hidden=startPending;
    // #app.touch-status-shown replaces a document-wide :has() on this element.
    {const app=$('#app'),shown=!summary.hidden;if(app?.classList&&app.classList.contains('touch-status-shown')!==shown)app.classList.toggle('touch-status-shown',shown);}
    if(startPending)return;
    const s=state(),maximum=game.commandMax();
    const write=(selector,value)=>{const node=$(selector),text=String(value);if(node&&node.textContent!==text)node.textContent=text;};
    const label=(selector,value)=>{const node=$(selector);if(node&&node.getAttribute('aria-label')!==value)node.setAttribute('aria-label',value);};
    write('#touch-command-count',num(s.command));write('#touch-command-limit',num(maximum));
    write('#touch-magatama-balance',num(s.magatama));
    label('#touch-command-info',`指令 ${num(s.command)} / ${num(maximum)}。共通時間を確認`);
    label('#touch-magatama-info',`勾玉 ${num(s.magatama)}。武将招集を開く`);
  }
  function getEvaluation(){
    if(startPending||syncAccess.rolePending||!game.evaluation)return null;
    // A changed account name may arrive before its campaign. Only the ready
    // cloud session that confirmed this owner may label the current game.
    if(syncAccess.linked){const owner=String(window.SengokuSocial?.getUser?.()?.id||'');if(!syncAccess.ready||!owner||owner!==evaluationOwnerId)return null;}
    return game.evaluation();
  }
  function currentAffiliationPlayer(){
    if(!syncAccess.linked||!syncAccess.ready||syncAccess.rolePending||syncAccess.banned)return null;
    const user=window.SengokuSocial?.getUser?.();
    return user&&!user.isBanned&&String(user.id)===evaluationOwnerId?user:null;
  }
  function playerClanName(){
    const user=currentAffiliationPlayer();
    return user&&window.SengokuPublicCourt?.clanName?.(user)||(game.isSecondaryOperator?'天皇家':state().clan);
  }
  function playerAffiliationText(){
    const user=currentAffiliationPlayer();
    return user&&window.SengokuPublicCourt?.affiliationText?.(user)||(game.isSecondaryOperator?'天皇家 · 九条家':state().clan);
  }
  function isCurrentHoou(){
    const user=currentAffiliationPlayer();
    return Boolean(user&&window.SengokuPublicCourt?.selfOffice?.(user.id)?.kind==='cloistered-emperor');
  }
  function visibleEvaluation(evaluation){return evaluation&&isCurrentHoou()?{...evaluation,rankName:'？？？',nextRank:null}:evaluation;}
  function evaluationCourtPlayer(evaluation){const user=evaluation&&syncAccess.linked&&syncAccess.ready?window.SengokuSocial?.getUser?.():null;return user&&!user.isBanned&&String(user.id)===evaluationOwnerId?String(user.id):'';}
  function evaluationCourtSlot(evaluation){const id=evaluationCourtPlayer(evaluation);return id?window.SengokuPublicCourt?.selfSlot?.(id)||'':'';}
  function evaluationDescription(evaluation){evaluation=visibleEvaluation(evaluation);const label=window.SengokuEvaluationUI?.label(evaluation),office=window.SengokuPublicCourt?.selfText?.(evaluationCourtPlayer(evaluation));return label?`総合評価を見る。${label}${office?`。役職 ${office}`:''}`:'総合評価を確認';}
  function evaluationEntryContent(evaluation){evaluation=visibleEvaluation(evaluation);const rank=window.SengokuEvaluationUI?.badge(evaluation);return `<span class="player-evaluation-entry-label">総合評価</span>${rank?`<span class="player-evaluation-current">${rank}${evaluationCourtSlot(evaluation)}</span>`:'<span class="player-evaluation-entry-pending">確認中</span>'}`;}
  function evaluationEntry(evaluation=getEvaluation()){if(startPending)return '';return `<button class="player-evaluation-entry" data-action="player-evaluation" data-player-evaluation-self aria-label="${esc(evaluationDescription(evaluation))}">${evaluationEntryContent(evaluation)}</button>`;}
  function evaluationModalKey(evaluation){evaluation=visibleEvaluation(evaluation);const user=syncAccess.linked&&evaluation?window.SengokuSocial?.getUser?.():null;return JSON.stringify([evaluation,user?.id||'',user?.name||'',syncAccess.linked,startPending,window.SengokuPublicCourt?.selfText?.(evaluationCourtPlayer(evaluation))||'',playerAffiliationText()]);}
  function refreshEvaluationUI(evaluation=getEvaluation()){
    const markup=evaluationEntryContent(evaluation),description=evaluationDescription(evaluation);
    document.querySelectorAll('[data-player-evaluation-self]').forEach(node=>{patchHTML(node,markup);if(node.getAttribute('aria-label')!==description)node.setAttribute('aria-label',description);node.hidden=startPending;});
    if(activeModal==='player-evaluation'&&$('#modal')?.open&&activeModalContext?.key!==evaluationModalKey(evaluation))preserveInteraction($('#modal-content'),showEvaluation);
  }
  function showEvaluation(){
    const evaluation=visibleEvaluation(getEvaluation()),key=evaluationModalKey(evaluation),expanded=activeModal==='player-evaluation'&&Boolean($('#player-evaluation-ranks')?.open),user=syncAccess.linked&&evaluation?window.SengokuSocial?.getUser?.():null;
    let body,subtitle='現在の進行から、あなたの位階を評価します。';
    if(!evaluation){subtitle=startPending?'本拠を選ぶと評価が始まります。':'領主と最新の進行を確認しています。';body=`<div class="player-evaluation-body player-evaluation-pending"><p>${startPending?'物語を始めると、領国・内政・武将など7項目の成長に応じて位階が付きます。':'同期が完了すると、現在の領主の総合評価と位階を表示します。'}</p></div>`;}
    else{
      subtitle=`${user?.name?user.name+' · ':''}${playerAffiliationText()}の現在の評価`;
      const percent=Math.max(0,Math.min(100,Number(evaluation.progressPercent)||0)),next=evaluation.nextRank,rankRiceBonus=game.income().rankRiceBonus;
      const highestRankNote=isCurrentHoou()?'法皇の位階は「？？？」です。':evaluation.appointmentRank?'位階は正一位に固定されています。':'最高位の正一位に到達しています。';
      const rankBadge=`<span class="player-evaluation-current">${window.SengokuEvaluationUI?.badge(evaluation)||`<b>${esc(evaluation.rankName)}</b>`}${evaluationCourtSlot(evaluation)}</span>`,identityMarkup=user?`<span class="player-evaluation-person">${window.SengokuAvatar?.markup?.(user,'inline')||''}${window.SengokuCityHonors?.slot?.(user.id)||''}<span class="player-evaluation-name" data-premium-player="${esc(user.id)}" data-premium-player-name="${esc(user.name)}">${window.SengokuPremiumRuntime?.nameMarkup?.(user.name,user.appearance)||esc(user.name)}</span>${rankBadge}</span>`:rankBadge;
      body=`<div class="player-evaluation-body"><section class="player-evaluation-summary" aria-label="現在の位階と総合評価"><div class="player-evaluation-summary-top">${identityMarkup}<div class="player-evaluation-score">${num(evaluation.score)}<small> / ${num(evaluation.maxScore)} 点</small></div></div><p class="player-evaluation-next">${next?`次の位階 <strong>${esc(next.name)}</strong> まで、あと <strong>${num(evaluation.toNext)}点</strong>`:highestRankNote}</p><div class="player-evaluation-meter" role="progressbar" aria-label="次の位階までの進捗" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-valuetext="${esc(next?`${next.name}まであと${num(evaluation.toNext)}点`:highestRankNote)}"><i style="width:${percent}%"></i></div><div class="player-evaluation-rice"><span>兵糧の加算率 <strong data-rank-rice-bonus="percent">+${num(rankRiceBonus.percent)}%</strong></span><span>毎月の追加 <strong data-rank-rice-bonus="amount">${economyNumber(rankRiceBonus.amount,'gross')}</strong></span>${next?`<small>${esc(next.name)}で兵糧 +${num(next.riceBonusPercent)}%</small>`:''}</div></section><p class="player-evaluation-notice">兵糧生産に、維持費と余剰生産の調整を行う前に加算します。備蓄や報酬は増えません。${evaluation.appointmentRank?'':'昇格・降格すると加算率も変わります。'}</p><p class="player-evaluation-notice">${evaluation.appointmentRank?'総合評価の点数は、現在の領国・施設・武将・編成など7項目から算出します。':'位階は、現在の領国・施設・武将・編成などを7項目で総合した称号です。領地や軍団・奉行が変わると評価も変わり、位階は上がることも下がることもあります。'}所持資源・残兵・消費額・発言数は点数に含めません。</p><div class="player-evaluation-breakdown">${evaluation.breakdown.map(item=>`<section class="player-evaluation-category" data-evaluation-category="${esc(item.id)}"><h3>${esc(item.name)}</h3><div class="player-evaluation-category-score"><b>${num(item.score)}</b><small> / ${num(item.maxScore)} 点</small></div><div class="player-evaluation-meter" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,item.score/Math.max(1,item.maxScore)*100))}%"></i></div><p>${esc(item.description)}</p></section>`).join('')}</div><details id="player-evaluation-ranks" class="player-evaluation-ranks"${expanded?' open':''}><summary>全17段階の位階・必要点・兵糧加算</summary><ol class="player-evaluation-rank-list">${(data.evaluationRanks||[]).map(rank=>`<li${rank.id===evaluation.rankId&&!isCurrentHoou()?' aria-current="step"':''}><b>${esc(rank.name)}${rank.id===evaluation.rankId&&!isCurrentHoou()?' · 現在':''}</b><span>${num(rank.minScore)} 点〜</span><small class="player-evaluation-rank-bonus">兵糧 +${num(rank.riceBonusPercent)}%</small></li>`).join('')}</ol></details>${syncAccess.linked?'<p class="player-evaluation-notice">他の領主に表示される位階は、最新の保存を同期した後に更新されます。</p>':''}</div>`;
    }
    modal('総合評価・位階',subtitle,body,'<button class="button" data-view="court">京都御所へ出向く</button><button class="button primary" data-action="close">ゲームへ戻る</button>','player-evaluation',{key});
  }
  function renderHeader(clockOnly=false){
    if(window.SENGOKU_AT_TITLE===true)return;
    if(window.SengokuInteractionGuard&&deferGameplayRefresh(document.body,()=>preserveInteraction(document.body,()=>renderHeader(false)),{key:renderHeader}))return;
    const paintHeader=()=>{
      const s=state(),shared=window.SengokuWorldClock?.snapshot(),clock=shared?.clock,d=date(clock?.calendar?.turn);
      if(startPending){
        patchHTML($('#calendar'),`<b>${d.year}年 ${d.month}月</b><span>全員共通の暦</span>`);
        if(clockOnly)return;
        refreshTouchHeaderStatus();refreshEvaluationUI();
        patchHTML($('#resources'),'<span class="start-campaign-status">本拠を選んで、新たな物語へ</span>');
        patchHTML($('#clan-panel'),'<div class="clan-line">'+icon('flag')+'<div><b>出陣の準備</b><small>本拠はまだ確定していません</small></div></div>');
        {const app=$('#app'),shown=Boolean($('#clan-panel .player-evaluation-entry'));if(app?.classList&&app.classList.contains('evaluation-entry-shown')!==shown)app.classList.toggle('evaluation-entry-shown',shown);}
        patchHTML($('#sound-button'),icon(settings.sound?'sound':'mute'));return;
      }
      const clockLabel=shared?.mode==='offline'?'オフライン版':shared?.ready?(clock?.running?'共通時間':'共通時間は停止中'):'時刻を確認中';
      patchHTML($('#calendar'),`<b>${d.year}年 ${d.month}月<span class="season-symbol">${d.season}</span></b><span>${clockLabel} · <i id="month-countdown" style="font-style:normal"></i>秒</span>`);
      const countdown=$('#month-countdown'),seconds=String(Math.ceil((60-(clock?.calendar?.elapsed??s.realtime?.elapsed??0))/(clock?.speed||1)));
      if(countdown&&countdown.textContent!==seconds)countdown.textContent=seconds;

      // Deltas own these text nodes. Keep the ledger and its illustrated controls
      // mounted across ordinary clock samples and authoritative balance changes.
      const ledger=$('#resources'),keys=Object.keys(resNames);
      if(ledger&&!$('#header-balance-gold')){
        patchHTML(ledger,keys.map(k=>`<button type="button" class="resource resource-inspect" id="header-resource-${k}" data-action="economy-details" data-resource="${k}" aria-haspopup="dialog"><span>${icon(resIcons[k],k)}</span><div><div class="resource-label">${resNames[k]}</div><div class="resource-amount"><span id="header-balance-${k}"></span><small class="resource-gain" id="header-gain-${k}"></small></div></div></button>`).join(''));
      }
      const income=game.income();
      for(const k of keys){
        const amount=$('#header-balance-'+k),gain=$('#header-gain-'+k),card=$('#header-resource-'+k);
        const balance=num(s.resources[k]),delta=economyNumber(income[k]),title=economyBalanceTitle(k,income);
        if(amount&&amount.textContent!==balance)amount.textContent=balance;
        if(gain&&gain.textContent!==delta)gain.textContent=delta;
        if(gain)gain.classList.toggle('is-negative',income[k]<0);
        if(card&&card.title!==title)card.title=title;
        const label=`${resNames[k]} ${balance}。毎月の差引 ${delta}。収支の内訳を開く`;
        if(card?.getAttribute?.('aria-label')!==label)card?.setAttribute?.('aria-label',label);
      }
      refreshEconomyPanels(income);
      window.SengokuCommandCenter?.refresh?.(game,{income,quests:data.quests});
      // Shared construction may complete between personal job events. Staff
      // keep their verified projected rank and castle display on those ticks.
      if(clockOnly&&!game.isStaff&&activeModal!=='player-evaluation')return;
      const evaluation=getEvaluation(),owned=game.ownedCastleIds?.().length??game.ownedCastles().length,target=game.unificationTarget?.()||data.castles.length,leader=clanInfo().leader;
      const player=currentAffiliationPlayer(),court=window.SengokuPublicCourt,lineage=typeof court?.currentLineage==='function'?court.currentLineage(player):court?.lineage?.(player),office=player&&court?.office?.(String(player.id));
      const visibleClan=playerClanName(),royal=['emperor','retired-emperor','cloistered-emperor'].includes(office?.kind),clanCaption=game.isSecondaryOperator?'上皇 · 九条家 · 室町殿':royal?[office.title,lineage?.houseName].filter(Boolean).join(' · '):lineage?lineage.className+(lineage.imperialHouseName?' · '+lineage.houseName:game.isStaff?' · 京都御所':''):leader+' の治世';
      if(!clockOnly)refreshTouchHeaderStatus();
      refreshEvaluationUI(evaluation);
      patchHTML($('#clan-panel'),`<div class="clan-line">${clanCrest(visibleClan,42)}<div><b>${esc(visibleClan)}</b><small>${esc(clanCaption)}</small></div></div><div class="clan-progress"><i style="width:${owned/target*100}%"></i></div><div class="clan-progress-label"><span>天下統一</span><span>${owned} / ${target} 城</span></div>${evaluationEntry(evaluation)}`);
      // #app.evaluation-entry-shown replaces a document-wide :has() on the panel.
      {const app=$('#app'),shown=Boolean($('#clan-panel .player-evaluation-entry'));if(app?.classList&&app.classList.contains('evaluation-entry-shown')!==shown)app.classList.toggle('evaluation-entry-shown',shown);}
      const sound=$('#sound-button'),label=settings.sound?'BGMを停止':'BGMを再生';
      patchHTML(sound,icon(settings.sound?'sound':'mute'));if(sound&&sound.getAttribute?.('aria-label')!==label)sound.setAttribute('aria-label',label);
    };
    return typeof game.withReadSnapshot==='function'?game.withReadSnapshot(paintHeader):paintHeader();
  }
  function commandPips(available,capacity){
    if(capacity>12)return '/ '+num(capacity);
    return Array.from({length:capacity},(_,i)=>`<i class="${i<available?'filled':''}"></i>`).join('');
  }
  function heading(title,en,subtitle,castleId=''){
    const s=state(),shared=window.SengokuWorldClock?.snapshot(),clock=shared?.clock;
    const rt=clock?{running:clock.running,speed:clock.speed,elapsed:clock.calendar.elapsed}:s.realtime;
    const view=typeof currentView==='string'?currentView:'town';
    const symbols={town:'castle',facilities:'castle',map:'map',field:'flag',hero:'crown',officers:'users',crests:'flag',army:'swords',research:'book',council:'scroll'};
    const tools={army:['army','5編成の保存・比較'],officers:['officers','武将の熟練・確定交換'],council:['missions','日次・週次任務']}[view];
    const copy=`<div class="eyebrow"><span class="chapter-symbol" aria-hidden="true">${icon(symbols[view]||'castle')}</span>${en}</div><h1>${title}</h1><p class="subtitle">${subtitle}</p>`;
    const upgrade=castleId?homeCastleUpgrade(castleId):null;
    const chapterCopy=upgrade
      ? `<div class="town-castle-heading"><div class="town-castle-heading-row"><div class="town-castle-heading-copy">${copy}</div>${upgrade.action}</div>${upgrade.detail}</div>`
      : `<div class="chapter-copy">${copy}</div>`;
    const pips=commandPips(s.command,game.commandMax());
    const actions=`<div class="page-heading-actions">${evaluationEntry()}<div class="commands">指令 <span id="command-count">${s.command}</span><div class="command-pips" id="command-pips">${pips}</div></div><button class="button gold" data-action="world-clock-info">${icon('calendar')}${shared?.mode==='offline'?'オフライン時間':'共通時間'}${(game.canAdminAll||game.isDeputy)?'・管理':''}</button></div>`;
    const chapter=`<header class="page-heading">${chapterCopy}${actions}${upgrade?'':'<div class="chapter-plate" aria-hidden="true"></div>'}</header>`;
    const ledger=`<div class="realtime-strip"><button class="currency-chip" data-action="open-gacha" aria-label="勾玉を確認して武将招集へ">${icon('magatama')}<span>勾玉</span><b data-magatama-balance>${num(s.magatama)}</b></button><div class="time-track"><i id="month-progress" style="width:${(rt.elapsed||0)/60*100}%"></i></div><span class="shared-time-speed">${rt.speed||1}倍 · 1560〜1615年を周回</span></div>`;
    const related=tools?`<div data-login-rewards>${window.SengokuRewards?.loginMarkup?.()||''}</div><div class="expansion-entry"><button class="button gold" data-action="progress" data-tab="${tools[0]}">${tools[1]}</button><button class="button" data-action="progress" data-tab="analysis">合戦の試算・分析</button></div>`:'';
    return chapter+ledger+related;
  }
  function worldClockModal(){const shared=window.SengokuWorldClock?.snapshot(),clock=shared?.clock,d=date(),retainedRegions=game.protectedRegions?.()||[];modal('全プレイヤー共通の時間',`${d.year}年${d.month}月`, `<div class="world-clock-summary"><span>${icon('calendar')}</span><strong>1560年1月 → 1615年12月 → 1560年1月</strong><p>年月は全員共通で、1倍速では実時間60秒が1か月です。地域内の占領可能な城をすべて領有すると統一となり、保持する領土・城郭・城壁・耐久・守備兵・普請・支拠点を次の周回へ引き継ぎます。江戸城・京都御所・鹿児島城・仙洞御所は統一条件から除きます。未統一地域は本拠以外を初期配置へ戻し、本拠の成長・武将・施設・研究・資源を引き継ぎます。</p><p>閉じている間の生産・普請・研究・月次処理も、再接続時に反映します。周回の区切りごとに本拠以外の保有城1つ（継承城も含む）につき勾玉100・金銭1,000・兵糧1,000を一度獲得。同盟・偵察は終了し、未統一地域の本拠以外の城郭・守備兵・未完了普請をリセットします。</p><div class="notice cycle-retained-regions"><strong>占領を保護する地域: ${retainedRegions.length?retainedRegions.map(esc).join('・'):'なし'}</strong><p>統一地域は以後も通常の武家・CPUの占領から保護されますが、他プレイヤーは攻撃できます。公家・皇族・天皇・上皇・法皇は、本拠以外の領地を統一地域でも占領できます。失地・手放した城だけを保護・周回継承から外し、残りは保護します。失地は保存・同期・周回・退任で復活しません。京都御所への正式加入では江戸城・鹿児島城・大都市と有効な任命官職者の本拠を保持し、ほかの領地と地域保護を手放します。</p></div>${state().cycle?.latestReward?`<div class="notice cycle-reward-summary"><strong>前回の占領報酬</strong><p>対象 ${num(state().cycle.latestReward.captured)}城 · 勾玉 ${num(state().cycle.latestReward.magatama)} · 金銭 ${num(state().cycle.latestReward.gold)} · 兵糧 ${num(state().cycle.latestReward.rice)}</p></div>`:''}<div class="notice">${esc(shared?.message||'共通時刻を確認しています。')}${shared?.mode==='offline'?' このローカル環境では端末内の時間で進行します。':''}</div>${(game.canAdminAll||game.isDeputy)&&shared?.mode!=='offline'?`<hr class="divider"><h3>共通時間の管理</h3><p>変更は全プレイヤーに反映されます。</p><div class="form-row"><label for="world-clock-speed">全体の速度</label><select id="world-clock-speed" class="select">${[1,2,4].map(speed=>`<option value="${speed}" ${clock?.speed===speed?'selected':''}>${speed}倍速</option>`).join('')}</select></div><div class="form-row"><label for="world-clock-running">全体の進行</label><select id="world-clock-running" class="select"><option value="true" ${clock?.running?'selected':''}>全員の時間を進める</option><option value="false" ${clock&&!clock.running?'selected':''}>全員の時間を停止する</option></select></div>`:''}</div>`,`<button class="button" data-action="close">戻る</button>${(game.canAdminAll||game.isDeputy)&&shared?.mode!=='offline'?`<button class="button primary" data-action="world-clock-apply" ${!shared?.ready?'disabled':''}>全プレイヤーへ反映</button>`:''}`,'world-clock');}
  async function updateWorldClock(node){if(!game.canAdminAll&&!game.isDeputy)return;const clock=window.SengokuWorldClock?.snapshot().clock;if(!clock)return;node.disabled=true;try{const result=await window.SengokuSocial?.setWorldClock?.({speed:Number($('#world-clock-speed').value),running:$('#world-clock-running').value==='true',revision:clock.revision});if(!result?.clock)throw Error('共通時刻を更新できませんでした。');window.SengokuWorldClock.accept(result.clock);closeModal();render();toast('全プレイヤー共通の時間設定を更新しました。');}catch(error){toast(error.message||'共通時刻の更新に失敗しました。',true);window.SengokuWorldClock?.refresh();node.disabled=false;}}


  function replaceMainContents(html){
    // The same scene, portrait nodes and mounted map stay attached while
    // resources and jobs change. The map owns its subtree and camera state.
    patchHTML($('#main'),html,{key:currentView,preserveSelectors:['#world-map']});
  }

  function render(){if(window.SENGOKU_AT_TITLE===true){destroyHeroRoom();window.SengokuTitle?.refresh?.();return;}syncDomesticResidence();const syncPaint=refreshLiveControls.syncPaint;if(syncPaint){syncPaint.main=true;return;}if(window.SengokuInteractionGuard&&deferGameplayRefresh($('#main'),()=>preserveInteraction($('#main'),render),{force:$('#main')?.dataset.view!==(startPending?'start':currentView)}))return;renderHeader();nav();Promise.resolve().then(()=>{window.SengokuProgress?.refresh?.();window.SengokuRewards?.prime?.();});
    if(startPending){destroyHeroRoom();destroyWorldMap();if(courtController){courtController.dispose();courtController=null;}if(fieldController){fieldController.destroy();fieldController=null;}if(roamingController){roamingController.dispose();roamingController=null;}if(covertController){covertController.dispose();covertController=null;}$('#main').dataset.view='start';{const body=globalThis.document?.body;if(body?.dataset&&body.dataset.mainView!=='start')body.dataset.mainView='start';}patchHTML($('#main'),renderStartSelection(),{key:'start'});refreshLiveControls({refreshHints:false});window.SengokuDesktopFit?.refresh();window.SengokuHintsUI?.refresh?.();return;}
    if(currentView==='hero'&&heroController&&$('#hero-room')){heroController.update(heroOptions());refreshLiveControls({refreshHints:false});refreshJobTimers();window.SengokuDesktopFit?.refresh();window.SengokuHintsUI?.refresh?.();return;}
    if(currentView!=='hero')destroyHeroRoom();
    if(currentView==='field'&&fieldController&&$('#shared-field')){refreshHeroSortieControls();fieldController.update(fieldOptions());refreshLiveControls({refreshHints:false});refreshJobTimers();window.SengokuDesktopFit?.refresh();window.SengokuHintsUI?.refresh?.();return;}
    if(currentView==='roaming'&&roamingController&&$('#roaming-field')){refreshLiveControls({refreshHints:false});window.SengokuDesktopFit?.refresh();window.SengokuHintsUI?.refresh?.();return;}
    if(currentView==='covert'&&covertController&&$('#covert-field')){refreshLiveControls({refreshHints:false});window.SengokuDesktopFit?.refresh();window.SengokuHintsUI?.refresh?.();return;}
    if(currentView==='court'&&courtController&&$('#court-field')){refreshLiveControls();window.SengokuDesktopFit?.refresh();return;}
    if(courtController){courtController.dispose();courtController=null;}
    if(fieldController){fieldController.destroy();fieldController=null;}
    if(roamingController){roamingController.dispose();roamingController=null;}if(covertController){covertController.dispose();covertController=null;}
    const renderers={town:renderTown,facilities:renderFacilities,map:renderMap,field:renderField,hero:renderHero,roaming:renderRoaming,covert:renderCovert,court:renderCourt,officers:renderOfficers,army:renderArmy,research:renderResearch,council:renderCouncil,crests:renderCrests};$('#main').dataset.view=currentView;{const body=globalThis.document?.body;if(body?.dataset&&body.dataset.mainView!==currentView)body.dataset.mainView=currentView;}replaceMainContents((saveWarning?`<div class="notice">${esc(saveWarning)}</div>`:'')+(state().gameOver?`<div class="banner"><div><h2>落城 — 再起の時</h2><p>領国を失いました。新たな勢力と難易度で再び天下へ。</p></div><button class="button primary" data-action="new-game">新たに始める</button></div>`:state().won?`<div class="banner"><div><h2>天下統一</h2><p>統一対象の${game.unificationTarget?.()||data.castles.length}城が、あなたの旗の下に集いました。</p></div><button class="button gold" data-action="shogunate">幕府を開く</button><button class="button" data-action="export-save">戦記を保存</button></div>`:'')+(typeof game.withReadSnapshot==='function'?game.withReadSnapshot(renderers[currentView]):renderers[currentView]()));document.querySelectorAll('[data-icon]').forEach(el=>patchHTML(el,icon(el.dataset.icon)));refreshLiveControls({refreshHints:false});refreshJobTimers();syncWorldMap();if(currentView==='hero'&&window.SengokuHeroRoom){destroyHeroRoom();heroController=window.SengokuHeroRoom.mount($('#hero-room'),heroOptions());}if(currentView==='field'&&window.SengokuField)fieldController=window.SengokuField.mount($('#shared-field'),fieldOptions());if(currentView==='roaming'&&window.SengokuRoaming)roamingController=window.SengokuRoaming.mount($('#roaming-field'),roamingOptions());if(currentView==='covert'&&window.SengokuCovert)covertController=window.SengokuCovert.mount($('#covert-field'),covertOptions());if(currentView==='court'&&window.SengokuCourt){courtController=window.SengokuCourt.mount($('#court-field'),courtOptions());courtManagementRequested=false;courtNotificationRequested='';courtNegotiationTarget='';}window.SengokuDesktopFit?.refresh();window.SengokuHintsUI?.refresh?.();}
  function destroyHeroRoom(){if(heroController){heroController.dispose();heroController=null;}}
  function renderHero(){return heading('育成キャラクター','鍛錬・装備・出陣','鍛錬と装備で育てたキャラクターを、天下地図や共通フィールドへ出陣させます。')+'<div id="hero-room"><p class="notice" role="status">キャラクターの育成画面を開いています。</p></div>';}
  function heroWritable(){return saveEnabled&&!startPending&&!heroActionPending&&!maintenanceCatchupPending&&window.SENGOKU_AT_TITLE!==true&&canMutate();}
  function heroOptions(){return{getStatus:heroRoomStatus,canRecoverHealing:heroHealingRecoverable,getDeployment:()=>window.SengokuHero.deploymentView(state().hero,state(),data.castles,window.SengokuHero.roleFor(game)),getCastles:()=>data.castles,getSelectedCastle:surface=>surface==='map'&&game.castle(selectedCastle)?selectedCastle:state().home,canMutate:heroWritable,mutate:applyHeroAction,navigate:(surface,castleId)=>go(surface,{castleId})};}
  function heroActionScope(){return JSON.stringify([String(window.SengokuSocial?.getUser?.()?.id||''),roleEpoch,state().walking?.campaignId||'',syncAccess.linked===true]);}
  function refreshHeroSortieControls(){
    const map=$('#hero-map-sortie'),field=$('#hero-field-sortie');
    if(map)patchHTML(map,heroSortieMarkup('map',selectedCastle||state().home),{key:'hero-map-sortie'});
    if(field)patchHTML(field,heroSortieMarkup('field',state().home),{key:'hero-field-sortie'});
  }
  function refreshHeroSurfaces({shared=false}={}){
    if(window.SENGOKU_AT_TITLE===true){destroyHeroRoom();return;}
    renderHeader();heroController?.update(heroOptions());refreshHeroSortieControls();
    if(currentView==='map')syncWorldMap();
    if(currentView==='field'){fieldController?.update(fieldOptions());if(shared)Promise.resolve(fieldController?.refresh?.({background:true,force:true})).catch(()=>{});}
    refreshLiveControls({refreshHints:false});refreshJobTimers();
  }
  function heroHealingKey(owner,campaignId){
    return 'sengoku-hero-heal-v1:'+encodeURIComponent(owner)+':'+encodeURIComponent(campaignId);
  }
  function pendingHeroHealing(owner,campaignId){
    // Resolve method defaults here so production minification preserves the receiver.
    if(owner===undefined)owner=window.SengokuSocial?.getUser?.()?.id;
    if(campaignId===undefined)campaignId=state().walking?.campaignId;
    if(!owner||!campaignId)return null;
    try{
      const row=JSON.parse(localStorage.getItem(heroHealingKey(owner,campaignId))||'null');
      if(row?.playerId===String(owner)&&row.campaignId===campaignId&&typeof row.requestId==='string'&&/^[A-Za-z0-9_-]{8,120}$/.test(row.requestId)&&typeof row.deviceId==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(row.deviceId)&&Number.isSafeInteger(row.expectedRevision)&&row.expectedRevision>=0)return row;
    }catch(_){}
    return null;
  }
  function heroHealingRecoverable(){
    return syncAccess.linked&&syncAccess.ready&&!syncAccess.rolePending&&!syncAccess.banned&&!startPending&&!heroActionPending&&!fieldActionPending&&!walkingActionPending&&!strategyActionPending&&!worldSettlementPending&&!maintenanceCatchupPending&&window.SENGOKU_AT_TITLE!==true&&!!pendingHeroHealing();
  }
  function heroRoomStatus(){
    const view=window.SengokuHero.status(state().hero,state(),window.SengokuHeroMap.localRole(game),data.castles);
    if(syncAccess.linked&&pendingHeroHealing())view.healing={...view.healing,ok:true,pending:true,message:'前回の回復の受付を確認してください。'};
    return view;
  }
  async function requestHeroHealing(){
    const social=window.SengokuSocial,sync=window.SengokuCloudSync,owner=String(social?.getUser?.()?.id||''),campaignId=state().walking?.campaignId,epoch=roleEpoch;
    if(!owner||!campaignId||!social?.heroRequest||!sync?.getStatus?.().linked)throw Error('領主の接続と端末同期を確認してから回復してください。');
    if(fieldActionPending)throw Error('実行中の操作結果を確認してから回復してください。');
    const verify=()=>{if(String(social.getUser?.()?.id||'')!==owner||roleEpoch!==epoch||state().walking?.campaignId!==campaignId)throw Object.assign(Error('領主または物語が変わったため、以前の回復結果の反映を停止しました。'),{code:'STALE_IDENTITY'});};
    const key=heroHealingKey(owner,campaignId);let operation=pendingHeroHealing(owner,campaignId),received=false,sent=false,resumePolling;
    const recovering=!!operation;
    const clear=()=>{try{if(pendingHeroHealing(owner,campaignId)?.requestId===operation?.requestId)localStorage.removeItem(key);}catch(_){};};
    verify();
    if(!recovering){
      await (window.SengokuWorldClock?.ensureFresh?.({maxAgeMs:5000})??window.SengokuWorldClock?.refresh());verify();processWorldClock();
      if(!requireWritable())throw Error('共通時刻と端末同期が整ってから回復してください。');
      if(!save())throw Error('端末へ進行を保存できなかったため、回復を見送りました。');
    }
    fieldActionPending=true;refreshLiveControls();
    try{
      resumePolling=sync.pausePolling?.();
      if(!recovering){
        const flushed=await sync.flushConfirmed();verify();
        if(!flushed?.ok||!sync.getStatus().writable)throw Error('最新の体力と兵糧を同期できませんでした。もう一度お試しください。');
        const quote=window.SengokuHero.healingQuote(state().hero,state(),window.SengokuHero.roleFor(game));if(!quote.ok)throw Object.assign(Error(quote.message),{code:quote.code});
        operation={playerId:owner,campaignId,requestId:crypto.randomUUID(),deviceId:sync.getDevice().id,expectedRevision:sync.getStatus().revision};
        const stored=JSON.stringify(operation);localStorage.setItem(key,stored);
        if(localStorage.getItem(key)!==stored)throw Error('回復の受付番号を保存できません。端末の保存設定を確認してください。');
      }
      verify();sent=true;
      const response=await social.heroRequest('/hero/heal',{method:'POST',recovery:recovering,data:{requestId:operation.requestId,deviceId:operation.deviceId,expectedRevision:operation.expectedRevision}});verify();
      const receipt=response?.healing;
      if(response?.ok!==true||String(response.user?.id||'')!==owner||response.save?.state?.walking?.campaignId!==campaignId||!Number.isSafeInteger(response.revision)||response.revision<0||receipt?.requestId!==operation.requestId||typeof receipt.idempotent!=='boolean'||!['hpBefore','hpAfter','recoveredHp','riceCost'].every(name=>Number.isSafeInteger(receipt[name])&&receipt[name]>=0)||receipt.recoveredHp<=0||receipt.hpAfter-receipt.hpBefore!==receipt.recoveredHp||receipt.riceCost!==receipt.recoveredHp)throw Object.assign(Error('回復の受付内容を確認できませんでした。前回の回復結果を確認してください。'),{code:'HERO_HEAL_RECEIPT_INVALID'});
      received=true;operation={...operation,committed:true};localStorage.setItem(key,JSON.stringify(operation));
      if(response.clock)window.SengokuWorldClock?.accept(response.clock);
      let adopted=await sync.acceptSnapshot(response,{reason:'hero-heal'});verify();
      if(!adopted?.ok){const refreshed=await sync.refresh();verify();adopted={ok:refreshed?.ok===true&&Number.isSafeInteger(sync.getStatus().revision)&&sync.getStatus().revision>=response.revision};}
      if(!adopted?.ok)throw Object.assign(Error('回復の結果を同期しています。前回の回復結果を確認してください。'),{code:'HERO_HEAL_RECONCILE_PENDING'});
      clear();
      return{ok:true,saved:'cloud',remotePending:false,healing:receipt,message:receipt.idempotent?'前回の体力回復と兵糧の消費を確認しました。':'体力を全回復しました。兵糧 '+num(receipt.riceCost)+' を消費しました。'};
    }catch(error){
      if(!received&&!operation?.committed&&['HERO_HP_FULL','HERO_HEAL_RICE_REQUIRED','HERO_DEPLOYED','HERO_REQUIRED','HERO_HOME_REQUIRED','HERO_HEAL_LIMIT','BASE_EXPELLED','HERO_HEAL_CHANGED','REVISION_CONFLICT','INVALID_INPUT','REQUEST_ID_REUSED'].includes(error.code))clear();
      if(sent&&owner===String(social.getUser?.()?.id||'')&&roleEpoch===epoch&&campaignId===state().walking?.campaignId)try{await sync.refresh();}catch(_){}
      throw error;
    }finally{resumePolling?.();fieldActionPending=false;refreshLiveControls();queueWorldProgress();}
  }
  async function applyHeroAction(action,payload={}){
    const methods={create:'createHero',rename:'customizeHero',train:'trainHero',care:'careHero',heal:'healHero',buy:'buyHeroEquipment',equip:'equipHeroEquipment',upgrade:'upgradeHeroEquipment',formation:'setHeroTroops',deploy:'deployHero',recall:'recallHero'};
    if(!Object.hasOwn(methods,action)||typeof game[methods[action]]!=='function')return{ok:false,message:'キャラクターの操作を確認できませんでした。'};
    if(!heroWritable()&&!(action==='heal'&&heroHealingRecoverable()))return{ok:false,message:!saveEnabled?'保存領域を確認してからキャラクターを育成してください。':startPending?'本拠を選び、物語を開始してください。':heroActionPending?'キャラクターの進行を保存しています。':worldCatchingUp||maintenanceCatchupPending||!clockIsApplied()?'共通時刻までの進行を確認しています。':fieldActionPending||strategyActionPending||worldSettlementPending?'実行中の操作と同期が完了してからお試しください。':syncMessage()};
    if(action==='heal'&&syncAccess.linked){
      heroActionPending=true;let confirmed=false;
      try{const result=await requestHeroHealing();confirmed=result?.ok===true;return result;}
      catch(error){return{ok:false,remotePending:!!pendingHeroHealing(),message:error.message||'回復の結果を確認できませんでした。前回の回復結果を確認してください。'};}
      finally{heroActionPending=false;refreshHeroSurfaces({shared:confirmed});}
    }
    // Online soldiers move through the same authoritative receipt as other
    // troop transfers. Do not debit a local copy before the server commits.
    if(action==='formation'&&syncAccess.linked){
      const quote=game.heroFormationQuote(payload?.troops);
      if(!quote.ok||!quote.changed)return quote;
      heroActionPending=true;let confirmed=false;
      try{
        const response=await requestBranches('/branches/transfer-troops',{method:'POST',data:{from:quote.from,to:quote.to,troops:quote.troops,expectedHeroTroops:quote.previousAssignedTroops}}),result=response?.result||response;
        confirmed=result?.ok===true;
        return{...result,saved:confirmed?'cloud':undefined,remotePending:false};
      }catch(error){return{ok:false,message:error.message||'兵士編成の結果を確認できませんでした。同じ編成で再確認してください。'};}
      finally{heroActionPending=false;refreshHeroSurfaces({shared:confirmed});}
    }
    const actor=game,before=JSON.parse(JSON.stringify(state())),scope=heroActionScope(),sharedAction=action==='deploy'||action==='recall';
    let saved=false,remoteConfirmed=false;heroActionPending=true;
    try{
      const input=payload&&typeof payload==='object'?payload:{},appearance={};
      for(const key of ['name','palette','face'])if(Object.hasOwn(input,key))appearance[key]=input[key];
      const args=action==='create'||action==='rename'?[appearance]:action==='buy'||action==='equip'?[input.id]:action==='upgrade'?[input.slot]:action==='formation'?[input.troops]:action==='deploy'?[input.surface,input.castleId]:[];
      const result=actor[methods[action]](...args);
      if(!result?.ok){actor.state=before;return result||{ok:false,message:'キャラクターの操作を完了できませんでした。'};}
      if(!save()){if(game===actor)actor.state=before;return{ok:false,message:'端末への保存に失敗したため、キャラクターの操作と資源の消費を取り消しました。'};}
      saved=true;
      // Local success is durable before contacting the shared world. A failed
      // upload stays queued; repeating the action must not spend resources again.
      if(sharedAction&&syncAccess.linked){
        refreshHeroSurfaces();
        const sync=window.SengokuCloudSync;let flushed;
        try{flushed=await (sync?.flushConfirmed?sync.flushConfirmed():sync?.flush?.());}catch(_){flushed=null;}
        if(scope!==heroActionScope())return{ok:true,saved:'local',remotePending:true,message:'操作時の端末保存は完了しました。領主または物語が切り替わったため、共有先の反映は端末同期で確認してください。'};
        remoteConfirmed=Boolean(flushed?.ok&&(flushed.confirmed===true||sync?.isSaveConfirmed?.()===true));
        return{...result,saved:remoteConfirmed?'cloud':'local',remotePending:!remoteConfirmed,message:result.message+(remoteConfirmed?' 共有先への保存を確認しました。':' この端末に保存しました。共有先への反映は通信回復後の同期を待っています。')};
      }
      return{...result,saved:'local',remotePending:syncAccess.linked===true};
    }catch(error){
      if(!saved&&game===actor)actor.state=before;
      return{ok:saved,saved:saved?'local':undefined,remotePending:saved&&syncAccess.linked===true,message:saved?'この端末に保存しました。共有先への反映は端末同期で確認してください。':'キャラクターの操作を完了できなかったため、変更と資源の消費を取り消しました。'};
    }finally{heroActionPending=false;refreshHeroSurfaces({shared:remoteConfirmed});}
  }
  function heroSortieMarkup(surface,targetId){
    const hero=window.SengokuHeroMap?.fromGame?.(game),target=data.castles.find(c=>c.id===targetId),writable=heroWritable();
    if(!hero)return '<section class="hero-sortie-strip" aria-label="育成キャラクターの出陣"><div class="hero-sortie-copy"><strong>あなたのキャラクターと、天下へ。</strong><small>一人の分身を作成し、装備を整えて出陣できます。</small></div><div class="hero-sortie-actions"><button type="button" class="button gold" data-view="hero">キャラクターを作成</button></div></section>';
    const deployment=hero.deployment,destination=deployment&&data.castles.find(c=>c.id===deployment.castleId),role=window.SengokuHero?.roleLabels?.[hero.role]||'武将',rice=80+hero.level*20;
    const description=deployment?(deployment.surface==='map'?'天下地図':'共通フィールド')+' · '+(destination?.name||deployment.castleId)+'を巡察中。経験値は帰還時に受け取ります。':(target?.name||'本拠')+'へ出陣 · 兵糧 '+num(rice)+'・気力 10';
    const action=deployment?'<button type="button" class="button gold" data-action="hero-recall" '+(!writable?'disabled':'')+'>帰還・経験値を受取</button>':'<button type="button" class="button gold" data-action="hero-deploy" data-surface="'+esc(surface)+'" data-castle="'+esc(target?.id||'')+'" '+(!writable||!target||state().gameOver||state().hero.stamina<10||state().resources.rice<rice?'disabled':'')+'>ここへ出陣</button>';
    return '<section class="hero-sortie-strip" aria-label="育成キャラクターの出陣">'+(window.SengokuHeroMap?.badge?.(hero)||'')+'<div class="hero-sortie-copy"><strong>'+esc(hero.name)+' · Lv.'+hero.level+' · '+esc(role)+'</strong><small>配属兵 '+num(hero.troops||0)+'人</small><small>'+esc(description)+'</small></div><div class="hero-sortie-actions"><button type="button" class="button" data-view="hero">育成・兵士編成</button>'+action+'</div></section>';
  }
  function showFieldHero(raw){
    if(raw?.isSelf===true||String(raw?.playerId||raw?.key||'')===String(window.SengokuSocial?.getUser?.()?.id||'')&&raw?.playerId){go('hero');return;}
    const hero=window.SengokuHeroMap?.normalize?.(raw);if(!hero)return;
    const weapon=window.SengokuHero?.getItem?.(hero.equipment.weapon),role=window.SengokuHero?.roleLabels?.[hero.role]||'武将',castle=hero.deployment&&data.castles.find(c=>c.id===hero.deployment.castleId);
    modal(hero.name,String(raw.playerName||'領主').slice(0,48)+'の育成キャラクター','<div class="hero-sortie-strip">'+(window.SengokuHeroMap?.badge?.(hero)||'')+'<div class="hero-sortie-copy"><strong>'+esc(role)+' · Lv.'+hero.level+'</strong><small>武器: '+esc(weapon?.name||'装備なし')+(weapon?' +'+num(hero.upgrades.weapon):'')+'</small><small>配属兵 '+num(hero.troops||0)+'人</small><small>'+esc(castle?castle.name+'を巡察中':'帰還中')+'</small></div></div>','<button type="button" class="button primary" data-action="close">閉じる</button>','field-hero');
  }
  function renderField(){return heading('共通フィールド','領主の勢力図','領主の拠点を確認し、進軍や外交の相手を選びます。')+'<div id="hero-field-sortie">'+heroSortieMarkup('field',state().home)+'</div><div id="shared-field" class="shared-field"><div class="notice">領主たちの拠点を読み込んでいます。</div></div>';}
  function fieldOptions(){return{stateKey:'shared-field',identity:window.SengokuSocial?.getUser?.()||null,request:requestField,getState:()=>state(),getGame:()=>game,getSyncStatus:()=>({...window.SengokuCloudSync?.getStatus?.(),writable:canMutate(),fieldPending:fieldActionPending,deviceId:window.SengokuCloudSync?.getDevice?.().id}),onRegister:()=>window.SengokuSocial?.open('profile'),onSync:()=>window.SengokuSocial?.open('sync'),onMutation:async()=>{},onArmySelect:applyAttackArmy,onRecallAll:openMapTroopRecall,onHeroSelect:hero=>showFieldHero(hero),onMessage:toast};}
  function applyAttackArmy(choice){
    if(!saveEnabled||startPending||!canMutate())return{ok:false,message:'保存状態とこの端末の操作権を確認してから部隊を選んでください。'};
    if(!window.SengokuAttackArmy?.apply)return{ok:false,message:'部隊選択を読み込めませんでした。画面を再読み込みしてください。'};
    const before=JSON.parse(JSON.stringify(state()));let result;
    try{
      result=window.SengokuAttackArmy.apply(game,choice);
      if(!result?.ok||!result.changed)return result;
      if(!save()){game.state=before;return{ok:false,message:'編成を保存できなかったため、元の部隊に戻しました。保存状態を確認してください。'};}
    }catch(error){game.state=before;return{ok:false,message:error.message||'編成を変更できなかったため、元の部隊に戻しました。'};}
    renderHeader();playNote('assign');return result;
  }
  function renderRoaming(){return '<div id="roaming-field" class="roaming-field"><div class="notice">野良兵士の部隊を確認しています。</div></div>';}
  function getRoamingAccess(){
    const clock=window.SengokuWorldClock?.snapshot();
    const writable=Boolean(saveEnabled&&!startPending&&canMutate());
    const reason=startPending?'はじめに本拠を選んでください。':!saveEnabled?'端末に進行を保存できる状態を確認してください。':fieldActionPending?'出陣結果を確認しています。':!writable?(clock&&!clock.ready?'共通時刻を確認しています。':syncMessage()):'';
    const ownerId=String(window.SengokuSocial?.getUser?.()?.id||'local');
    return{writable,reason,ownerId,linked:syncAccess.linked===true,online:navigator.onLine!==false,stamp:[ownerId,roleEpoch,state().roaming?.campaignId||state().campaignId||state().home].join(':')};
  }
  function roamingOptions(){return{getGame:()=>game,getStatus:getRoamingAccess,request:(route,options)=>window.SengokuSocial.roamingRequest(route,options),mountManagement:host=>window.SengokuRoamingManagement?.mount(host,{getContext:()=>window.SengokuSocial?.getEventContext?.()||{},request:(route,options)=>window.SengokuSocial.roamingRequest(route,options),onDeploymentChanged:()=>roamingController?.controller?.loadDeployment?.()}),battle:requestRoamingBattle,onResult:result=>{renderHeader();refreshLiveControls({refreshHints:false});window.SengokuHintsUI?.refresh?.();if(!result.idempotent){if(result.marching)playNote('dispatch');else if(!result.march&&typeof result.battle?.won==='boolean')playNote(result.battle.won?'victory':'defeat');}}};}
  async function requestRoamingBattle(payload){
    if(syncAccess.linked)return requestField('/roaming/battle',{method:'POST',data:payload});
    const access=getRoamingAccess();if(!access.writable)throw Error(access.reason||'出陣の準備を確認してください。');
    const options={requestId:payload.requestId,campaignId:payload.campaignId,sequence:payload.sequence,...(payload.unitId?{unitId:payload.unitId,castleId:payload.castleId,deploymentRevision:payload.deploymentRevision}:{})};
    // Recover a saved local result before consulting a deployment that may have
    // since been replaced. Re-reading a receipt never spends another command.
    if((game.getMarchStatuses?.()||[state().march,...(state().marchQueue||[])].filter(Boolean)).some(m=>(m.requestId||m.options?.requestId)===payload.requestId)||state().roaming.history.some(b=>b.requestId===payload.requestId)||state().marchHistory?.some(m=>m.kind==='roaming'&&(m.requestId||m.options?.requestId)===payload.requestId))return game.departRoamingBattle(payload.encounterId,payload.tactic,payload.troops,options);
    if(!payload.unitId||!data.castles.some(c=>c.id===payload.castleId)||!Number.isSafeInteger(payload.deploymentRevision))throw Object.assign(Error('地図で戦う野良兵を選んでください。'),{status:400,code:'ROAMING_MAP_REQUIRED'});
    const currentGame=game,epoch=roleEpoch,owner=access.ownerId;
    let map;
    if(window.SENGOKU_OFFLINE===true){const deployment=SengokuEngine.roamingDeploymentDefaults();map={ok:true,deployment,units:SengokuEngine.roamingDeploymentUnits(deployment,payload.castleId),serverNow:Date.now()};}
    else{if(!window.SengokuSocial?.roamingRequest)throw Error('全国の配置を確認できません。接続を確認してください。');map=await window.SengokuSocial.roamingRequest('/roaming/map?castleId='+encodeURIComponent(payload.castleId),{method:'GET'});}
    if(game!==currentGame||roleEpoch!==epoch||getRoamingAccess().ownerId!==owner||syncAccess.linked)throw Object.assign(Error('領主または物語が切り替わりました。画面を確認してください。'),{code:'STALE_IDENTITY',retryable:true});
    if(!getRoamingAccess().writable)throw Object.assign(Error(getRoamingAccess().reason||'本拠の保存状態を確認してください。'),{retryable:true});
    const unit=map?.units?.find(u=>u.unitId===payload.unitId&&u.castleId===payload.castleId&&u.encounterId===payload.encounterId);
    if(!unit||map.deployment?.revision!==payload.deploymentRevision)throw Object.assign(Error('全国の配置が変わりました。地図を更新して部隊を選び直してください。'),{status:409,code:'ROAMING_DEPLOYMENT_CHANGED'});
    const now=Date.now(),cooldown=state().roaming.history.some(b=>b.unitId===unit.unitId&&b.won&&b.respawnAt>now);
    if(unit.available===false||cooldown)throw Object.assign(Error('この部隊は再出現を待っています。別の部隊を選んでください。'),{status:409,code:'ROAMING_UNIT_UNAVAILABLE'});
    const before=JSON.parse(JSON.stringify(state())),result=game.departRoamingBattle(payload.encounterId,payload.tactic,payload.troops,{...options,deploymentUnit:unit,respawnSeconds:map.deployment.respawnSeconds});
    if(!result.ok)return result;
    if(!save()){game.state=before;throw Error('合戦結果を保存できなかったため、出陣前の状態に戻しました。');}
    return result;
  }
  function renderCourt(){return '<div id="court-field" class="court-field"><div class="notice" role="status">京都御所への参内資格を確認しています。</div></div>';}
  function courtOptions(){return{onRetirementRelocation:openRetirementRelocation,getContext:()=>window.SengokuSocial?.getCourtContext?.()||{},request:(route,options)=>window.SengokuSocial.courtRequest(route,options),negotiationRequest:requestCourtNegotiation,targetPlayerId:courtNegotiationTarget,initialSection:courtNotificationRequested==='courtNegotiations'?'negotiations':courtNotificationRequested==='courtChat'?'chat':courtNotificationRequested==='courtAudiences'?'audiences':courtManagementRequested?'management':'overview',onRegister:()=>window.SengokuSocial?.open('profile')};}
  function openCourt({management=false,notification='',targetPlayerId=''}={}){courtManagementRequested=management;courtNegotiationTarget=/^u_[A-Za-z0-9_]{1,96}$/.test(targetPlayerId)?targetPlayerId:'';courtNotificationRequested=['courtChat','courtAudiences','courtNegotiations','courtReaccession'].includes(notification)?notification:'';if(currentView==='court'&&courtController){const accepted=courtNotificationRequested==='courtNegotiations'?courtController.controller.openNegotiations?.(courtNegotiationTarget||undefined)===true:courtNotificationRequested?courtController.controller.openNotification(courtNotificationRequested):(courtController.controller.selectSection(management?'management':'overview'),true);courtManagementRequested=false;courtNotificationRequested='';courtNegotiationTarget='';closeModal();return accepted;}go('court');return true;}
  function openCourtNegotiations(targetPlayerId=''){return openCourt({notification:'courtNegotiations',targetPlayerId});}
  function formalCourtMember(){
    const user=window.SengokuSocial?.getUser?.();
    return Boolean(!startPending&&syncAccess.linked&&syncAccess.ready&&!syncAccess.rolePending&&!syncAccess.banned&&user?.courtMember===true);
  }
  function townCourtShortcut(){
    const recovery=!game.isSecondaryOperator&&window.SengokuMuromachi?.hasPendingNinja?.()?'<section class="town-court-entry" data-stable-key="muromachi-ninja-recovery" aria-label="忍者の未確認結果"><div><strong>忍者の未確認結果</strong><p>未確認の命令結果を確認します。</p></div><button type="button" class="button" data-action="muromachi">忍者の結果を確認</button></section>':'';
    if(game.isSecondaryOperator)return '<section class="town-court-entry muromachi-town-entry" aria-label="室町殿の院政への案内"><span class="town-court-seal" aria-hidden="true">'+icon('crown')+'</span><div><small>九条家 · 正一位 · 上皇</small><strong>室町殿</strong><p>院政・10分間の儀式・武士への院令・忍者による資源奪取</p></div><button type="button" class="button gold" data-action="muromachi">室町殿の院政を開く</button></section>';

    if(game.isSento&&(game.domesticBaseId?.()||state().home)==='kagoshima')return recovery+retainedResidenceMarkup('kagoshima');
    if(game.isSento&&isCurrentHoou())return recovery+retainedResidenceMarkup('sento_gosho')+'<section class="town-court-entry" aria-label="法皇の院政庁"><span class="town-court-seal" aria-hidden="true">'+icon('crown')+'</span><div><small>仙洞御所 · 法皇 · 位階 ？？？</small><strong>院政庁</strong><p>枯国の呪詛で生産を反転し、軍勢半滅で兵を半減する</p></div><button type="button" class="button gold" data-action="insei">法皇の四悪行を開く</button></section><section class="town-court-entry" data-stable-key="sento-negotiation-entry" aria-label="布教・徴税への案内"><span class="town-court-seal" aria-hidden="true">'+icon('scroll')+'</span><div><small>法皇の仏罰徴税</small><strong>布教・徴税</strong><p>納税を求め、期限までに納めなければ領土を一つ落城させる</p></div><button type="button" class="button gold" data-action="insei-tithes">布教・徴税を開く</button></section><section class="town-court-entry" data-stable-key="sento-covert-entry" aria-label="陰陽師派遣への案内"><span class="town-court-seal" aria-hidden="true">'+icon('eye')+'</span><div><small>法皇の陰陽奪財</small><strong>陰陽師派遣</strong><p>対象と資源量を指定し、陰陽師に資源を奪わせる</p></div><button type="button" class="button gold" data-action="insei-onmyoji">陰陽師派遣を開く</button></section>';
    if(game.isSento)return recovery+retainedResidenceMarkup('sento_gosho')+'<section class="town-court-entry" aria-label="院政庁への案内"><span class="town-court-seal" aria-hidden="true">'+icon('crown')+'</span><div><small>仙洞御所</small><strong>院政庁</strong><p>政務・施策・院政AI・陰陽師の資源奪取を命じる</p></div><button type="button" class="button gold" data-action="insei">院政庁を開く</button></section><section class="town-court-entry" data-stable-key="sento-negotiation-entry" aria-label="主従交渉への案内"><span class="town-court-seal" aria-hidden="true">'+icon('scroll')+'</span><div><small>仙洞御所 · 法皇・上皇</small><strong>主従交渉</strong><p>他拠点の領主へ対価を示し、支配下入りを交渉する</p></div><button type="button" class="button gold" data-action="court-negotiations">支配下入りを交渉</button></section><section class="town-court-entry" data-stable-key="sento-covert-entry" aria-label="公家派遣への案内"><span class="town-court-seal" aria-hidden="true">'+icon('eye')+'</span><div><small>仙洞御所</small><strong>公家派遣</strong><p>公家を雇用し、各地の調査・常駐・反撃へ</p></div><button type="button" class="button gold" data-view="covert">公家を派遣する</button></section>';
    if(!formalCourtMember())return recovery;
    const lineage=window.SengokuPublicCourt?.lineage?.(window.SengokuSocial?.getUser?.()),house=lineage?.imperialHouseName||lineage?.houseName||'京都御所の正式所属';
    return recovery+`<section class="town-court-entry" aria-label="京都御所への移動"><span class="town-court-seal" aria-hidden="true">${icon('crown')}</span><div><small>${esc(house)}</small><strong>京都御所</strong><p>御所の案内・公家の勾玉交換へ</p></div><button type="button" class="button gold" data-action="town-court">京都御所へ移動</button></section>`;
  }
  function retainedResidenceAvailable(){
    return Boolean(!startPending&&!syncAccess.rolePending&&!syncAccess.banned&&game.isSento&&game.isDeputy&&['sento_gosho','kagoshima'].every(id=>game.canOwnCastle(id)&&state().castles[id]?.owner===state().clan));
  }
  function syncDomesticResidence(){
    const residence=renderTown.retainedResidence,s=state();
    const retained=Boolean(residence?.id==='kagoshima'&&residence.owner===String(window.SengokuSocial?.getUser?.()?.id||'')&&residence.campaign===s.walking?.campaignId&&residence.epoch===roleEpoch&&retainedResidenceAvailable());
    if(residence&&!retained)renderTown.retainedResidence=null;
    const id=retained?'kagoshima':s.home;
    game.setDomesticBase?.(id);
    return game.domesticBaseId?.()||id;
  }
  function retainedResidenceMarkup(currentId){
    if(!retainedResidenceAvailable()||!['sento_gosho','kagoshima'].includes(currentId))return '';
    const palace=currentId==='sento_gosho',target=palace?'kagoshima':'sento_gosho';
    return `<section class="town-court-entry retained-residence-entry" data-stable-key="retained-residence-${currentId}" aria-label="仙洞御所と鹿児島城の移動"><span class="town-court-seal" aria-hidden="true">${icon('castle')}</span><div><small>保持している拠点</small><strong>仙洞御所・鹿児島城</strong><p>両拠点で施設を育成できます。資源・指令は共通で、施設レベルと工事は拠点ごとに保持します。</p></div><button type="button" class="button gold" data-action="visit-retained-residence" data-id="${target}">${palace?'鹿児島城下町へ移動':'仙洞御所へ戻る'}</button></section>`;
  }
  function visitRetainedResidence(id){
    if(!retainedResidenceAvailable()||!['sento_gosho','kagoshima'].includes(id))return false;
    renderTown.retainedResidence=id==='kagoshima'?{id,owner:String(window.SengokuSocial?.getUser?.()?.id||''),campaign:state().walking?.campaignId,epoch:roleEpoch}:null;
    game.setDomesticBase?.(id);townSection='town-overview';go('town');
    return true;
  }
  function retainedDomesticPanel(id){
    if(id!=='kagoshima'||!retainedResidenceAvailable())return '';
    return `<section class="panel retained-domestic-panel" aria-label="鹿児島城の内政"><div class="panel-heading"><h2>${icon('castle')}鹿児島城の内政</h2></div><p>全64施設をLv.32まで育成できます。仙洞御所と京都御所からの強化を含め、施設の効果は高い方を領国へ適用します。</p><div class="expansion-entry"><button type="button" class="button gold" data-view="facilities">施設の建設・増築</button><button type="button" class="button" data-view="research">技術研究</button><button type="button" class="button" data-view="army">募兵・訓練</button></div></section>${window.SengokuBranches?.renderTroopTransfer?.(game,id,branchDeploymentHelpers('map'))||''}`;
  }
  function courtNoblesScope(){
    const user=window.SengokuSocial?.getUser?.();
    return user&&syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned?[user.id,roleEpoch,state().walking?.campaignId||''].join(':'):'';
  }
  function courtNoblesCurrent(){return Boolean(courtNoblesView&&courtNoblesView.scope&&courtNoblesView.scope===courtNoblesScope());}
  function courtNobleCatalog(){return data.courtNobles||roster.filter(row=>row.courtNoble===true);}
  function cleanCourtNobles(result){
    const source=result?.nobles||result,known=courtNobleCatalog(),seen=new Set();
    if(!source||!Array.isArray(source.catalog)||source.catalog.length!==24||known.length!==24||typeof source.eligible!=='boolean'||!Number.isSafeInteger(source.balance)||source.balance<0||source.balance>100000000)return null;
    const catalog=[];
    for(const value of source.catalog){const row=known.find(item=>item.id===value?.id);if(!row||seen.has(row.id)||typeof value.owned!=='boolean'||value.cost!==row.cost||value.rank!==row.rank)return null;seen.add(row.id);catalog.push({...row,owned:value.owned});}
    return{catalog,balance:source.balance,eligible:source.eligible,reason:typeof source.reason==='string'?source.reason.slice(0,400):'',ownedCount:catalog.filter(row=>row.owned).length};
  }
  function courtNoblesPending(){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||'');if(!owner)return null;
    const prefix='sengoku-expansion-pending-v1:'+encodeURIComponent(owner)+':',records=[];
    try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(prefix))continue;const value=JSON.parse(localStorage.getItem(key)||'null');if(value?.playerId!==owner||typeof value.requestId!=='string')continue;const operation=JSON.parse(value.signature||'null'),officerId=value.payload?.officerId||operation?.payload?.officerId;if(operation?.route==='/court/nobles/exchange'&&courtNobleCatalog().some(row=>row.id===officerId))records.push({officerId,requestId:value.requestId,createdAt:value.createdAt||0});}}catch(_){}
    return records.sort((a,b)=>a.createdAt-b.createdAt)[0]||null;
  }
  function requestCourtNobles(route,options={}){
    const method=options.method||'GET';
    if(!(route==='/court/nobles'&&method==='GET'||route==='/court/nobles/exchange'&&method==='POST'))throw Error('公家の交換内容を確認してください。');
    if(!window.SengokuSocial?.courtNobleRequest)throw Error('公家の交換所に接続できません。');
    return method==='POST'?requestField(route,options):window.SengokuSocial.courtNobleRequest(route,{method:'GET'});
  }
  async function openCourtNobles(){
    const scope=courtNoblesScope();if(!scope){toast('領主登録と京都御所への接続を確認してください。',true);return false;}
    const previous=courtNoblesView;
    courtNoblesView={scope,serial:++courtNoblesSerial,catalog:[],balance:0,eligible:false,reason:'',ownedCount:0,filter:'all',loading:false,busy:false,error:'',confirmation:null,reward:null,pending:courtNoblesPending()};
    if(previous?.busy&&previous.scope===scope){courtNoblesView=previous;drawCourtNobles();return true;}
    drawCourtNobles();return loadCourtNobles();
  }
  async function loadCourtNobles(){
    if(!courtNoblesCurrent()||courtNoblesView.loading||courtNoblesView.busy)return false;
    const view=courtNoblesView;view.loading=true;view.error='';drawCourtNobles();
    try{
      if(getExpansionAccess().writable){const flushed=await window.SengokuCloudSync?.flush?.();if(flushed&&!flushed.ok)throw Error('勾玉と武将の同期を確認してから、もう一度お試しください。');}
      if(view!==courtNoblesView||!courtNoblesCurrent())return false;
      const result=await requestCourtNobles('/court/nobles'),clean=cleanCourtNobles(result);
      if(view!==courtNoblesView||!courtNoblesCurrent())return false;
      if(!clean)throw Error('公家名鑑の情報を確認できませんでした。再取得してください。');
      Object.assign(view,clean,{confirmation:null,pending:courtNoblesPending()});return true;
    }catch(error){if(view===courtNoblesView&&courtNoblesCurrent())view.error=error.message||'公家名鑑を読み込めませんでした。';return false;}
    finally{if(view===courtNoblesView){view.loading=false;if(activeModal==='court-nobles'&&courtNoblesCurrent())drawCourtNobles();}}
  }
  function courtNobleStats(row){row=game.officer(row.id,row.rank)||row;return `<dl class="court-noble-stats">${[['lead','統率'],['valor','武勇'],['intellect','知略'],['politics','政治']].map(([key,label])=>`<div><dt>${label}</dt><dd>${num(row[key])}</dd></div>`).join('')}</dl>`;}
  function courtNoblePortrait(row,featured=false){
    const src=/^assets\/court-nobles\/[a-z0-9_-]+\.webp$/.test(row.portrait||'')?row.portrait:'';
    return `<div class="court-noble-portrait" data-noble-rank="${esc(row.rank)}">${src?`<img src="${esc(src)}" alt="${esc(row.name)}の創作肖像" width="480" height="640" loading="${featured?'eager':'lazy'}" decoding="async" draggable="false">`:icon('crown')}<span class="court-noble-rank" aria-label="ランク ${esc(row.rank)}">${esc(row.rank)}</span><span class="court-noble-portrait-shine" aria-hidden="true"></span></div>`;
  }
  function courtNobleCard(row){
    const view=courtNoblesView,owned=row.owned||state().officers.includes(row.id),missing=Math.max(0,row.cost-Math.min(view.balance,state().magatama)),blocked=owned||missing>0||!view.eligible||view.busy||view.loading||!!view.pending||!getExpansionAccess().writable;
    return `<article class="court-noble-card${owned?' is-owned':''}" data-stable-key="court-noble-${esc(row.id)}" data-noble-rank="${esc(row.rank)}">${courtNoblePortrait(row)}<div class="court-noble-card-content"><div class="court-noble-house">${esc(row.house||row.clan)}<span>${owned?'登用済み':'京都御所限定'}</span></div><h3>${esc(row.name)}</h3><p class="court-noble-title">${esc(row.title||'朝廷を支える公家')}</p>${courtNobleStats(row)}<div class="court-noble-skill"><strong>${icon(skillIcons[row.skill]||'scroll')}${esc(row.skillName||skillNames[row.skill])}</strong><p>${esc(row.skillDescription||skillDescriptions[row.skill])}</p></div><div class="court-noble-card-footer"><span class="court-noble-price">${icon('magatama')}<b>${num(row.cost)}</b><small>勾玉</small></span><button type="button" class="button ${owned?'':'gold'}" data-action="court-noble-review" data-id="${esc(row.id)}" aria-label="${esc(row.name)}${owned?'は登用済み':'の交換内容を確認'}" ${blocked?'disabled':''}>${owned?'登用済み':'交換する'}</button></div>${!owned&&missing?`<p class="court-noble-shortage">あと勾玉 ${num(missing)}</p>`:''}</div></article>`;
  }
  function drawCourtNobles(){
    if(!courtNoblesCurrent())return;
    const view=courtNoblesView,row=view.catalog.find(item=>item.id===view.confirmation),reward=view.reward,owned=view.catalog.filter(item=>item.owned||state().officers.includes(item.id)).length;
    const status=view.error?`<p class="court-nobles-feedback is-error" role="alert">${esc(view.error)}</p>`:'';
    const pending=view.pending?`<section class="court-nobles-pending" role="status"><strong>${view.busy?'交換結果を確認しています':'前の交換を確認できます'}</strong><p>${esc(courtNobleCatalog().find(item=>item.id===view.pending.officerId)?.name||'公家')}の受付番号を保持しています。同じ交換の結果を確認します。</p><button type="button" class="button gold" data-action="court-noble-retry" ${view.busy?'disabled':''}>前の交換結果を確認</button></section>`:'';
    let body,footer;
    if(reward){
      body=`${status}<section class="court-noble-welcome" aria-labelledby="court-noble-welcome-title">${courtNoblePortrait(reward,true)}<div><span class="eyebrow">朝廷の縁、新たな力</span><h3 id="court-noble-welcome-title">${esc(reward.name)}を迎えました</h3><p>${esc(reward.house||reward.clan)} · ${esc(reward.title)}</p>${courtNobleStats(reward)}<div class="court-noble-skill"><strong>${esc(reward.skillName||skillNames[reward.skill])}</strong><p>${esc(reward.skillDescription||skillDescriptions[reward.skill])}</p></div><p>武将一覧から軍団・奉行に配置できます。</p><p class="court-noble-result-price">交換勾玉 <b>${num(reward.cost)}</b> · 現在の勾玉 <b data-magatama-balance>${num(state().magatama)}</b></p></div></section>`;
      footer='<button type="button" class="button" data-action="court-noble-back">公家名鑑へ</button><button type="button" class="button gold" data-view="officers">武将一覧で確認</button>';
    }else if(row){
      const balance=Math.min(view.balance,state().magatama);
      body=`${status}${pending}<section class="court-noble-confirm" aria-labelledby="court-noble-confirm-title">${courtNoblePortrait(row,true)}<div><span class="eyebrow">公家の登用</span><h3 id="court-noble-confirm-title">${esc(row.name)}を迎えますか？</h3><p>${esc(row.house||row.clan)} · ${esc(row.title)}</p><p>${esc(row.description)}</p>${courtNobleStats(row)}<div class="court-noble-skill"><strong>${esc(row.skillName||skillNames[row.skill])}</strong><p>${esc(row.skillDescription||skillDescriptions[row.skill])}</p></div><dl class="court-noble-confirm-price"><div><dt>交換に使う勾玉</dt><dd>${num(row.cost)}</dd></div><div><dt>現在の勾玉</dt><dd>${num(balance)}</dd></div><div><dt>交換後の勾玉</dt><dd>${num(Math.max(0,balance-row.cost))}</dd></div></dl><p class="court-noble-note">選んだ公家を確定で登用します。各人物の交換は一度だけです。</p></div></section>`;
      footer=`<button type="button" class="button" data-action="court-noble-back" ${view.busy?'disabled':''}>名鑑へ戻る</button><button type="button" class="button gold" data-action="court-noble-confirm" ${!courtNobleCanConfirm()?'disabled':''}>${view.busy?'交換を確認中…':'勾玉 '+num(row.cost)+' で迎える'}</button>`;
    }else{
      const visible=view.catalog.filter(item=>view.filter==='all'||view.filter==='owned'&&(item.owned||state().officers.includes(item.id))||view.filter==='available'&&!item.owned&&!state().officers.includes(item.id));
      body=`<section class="court-nobles-hero"><span class="court-nobles-hero-seal" aria-hidden="true">${icon('crown')}</span><div><span class="eyebrow">雅の才、二十四の出会い</span><h3>公家名鑑</h3><p>勾玉を贈り、朝廷の才人を領国へ。<br>内政・軍略に秀でた公家を選んで迎えられます。</p></div><dl><div><dt>登用した公家</dt><dd>${num(owned)} <small>/ 24人</small></dd></div><div><dt>所持勾玉</dt><dd data-magatama-balance>${num(state().magatama)}</dd></div></dl></section>${status}${pending}${!view.eligible&&!view.loading&&view.catalog.length?`<p class="court-nobles-access" role="status">${esc(view.reason||'京都御所への参内資格を満たすと交換できます。')}</p>`:''}<div class="court-nobles-tools"><nav aria-label="公家の表示">${[['all','すべて'],['available','未登用'],['owned','登用済み']].map(([id,label])=>`<button type="button" class="button small" data-action="court-noble-filter" data-id="${id}" aria-pressed="${view.filter===id}">${label}</button>`).join('')}</nav><span>${num(visible.length)}人を表示</span><button type="button" class="button small" data-action="court-noble-refresh" ${view.loading||view.busy?'disabled':''}>${view.loading?'確認中…':'最新の状態に更新'}</button></div>${view.catalog.length?`<div class="court-nobles-grid">${visible.map(courtNobleCard).join('')}</div>${visible.length?'':'<p class="court-nobles-empty">この条件に合う公家はいません。</p>'}`:`<div class="court-nobles-empty" role="status" ${view.loading?'aria-busy="true"':''}>${view.loading?'京都御所の公家名鑑を開いています。':'名鑑を読み込むには「最新の状態に更新」を押してください。'}</div>`}<p class="court-noble-note">能力・特技・肖像はゲーム用の創作です。交換した人物は武将一覧に加わります。</p>`;
      footer='<button type="button" class="button" data-action="close">京都御所へ戻る</button>';
    }
    modal('公家名鑑・勾玉交換','京都御所 · 二十四人の才人',body,footer,'court-nobles',{id:view.confirmation||reward?.id||'catalog',scope:view.scope});
  }
  function courtNobleCanConfirm(){
    if(!courtNoblesCurrent())return false;
    const view=courtNoblesView,row=view.catalog.find(item=>item.id===view.confirmation);
    return Boolean(row&&!row.owned&&!state().officers.includes(row.id)&&view.eligible&&!view.loading&&!view.busy&&!view.pending&&getExpansionAccess().writable&&saveEnabled&&Math.min(view.balance,state().magatama)>=row.cost);
  }
  function courtNobleOfficerModal(o){
    const owned=state().officers.includes(o.id),duty=officerDuty(o.id);
    modal(o.name,`${o.clan} · 京都御所の公家 · ${o.rank}専用絵巻`,`<div class="officer-detail-top illustrated-officer" data-rank="${esc(o.rank)}"><div class="officer-detail-portrait">${portrait(o)}</div><div><span class="eyebrow">${esc(o.rank)} · ${owned?'所持する絵巻':'京都御所の勾玉交換'}</span><h3>${esc(o.name)}</h3><p class="subtitle">${esc(o.title)}</p><span class="skill-tag">${icon(skillIcons[o.skill]||'scroll')}${esc(o.skillName||skillNames[o.skill])}</span></div></div>${courtNobleStats(o)}<p>${esc(o.description)}</p><div class="notice"><strong>${esc(o.skillName||skillNames[o.skill])}</strong><br>${esc(o.skillDescription||skillDescriptions[o.skill])}</div>${owned?`<p style="margin-top:16px">${esc(duty.kind==='idle'?'軍団・奉行に配置できます。':duty.label)}</p>`:`<section class="court-noble-officer-offer"><h3>京都御所で迎える</h3><p>勾玉 ${num(o.cost)} と交換すると、この ${esc(o.rank)} 絵巻を確定で獲得できます。</p></section>`}`,`<button class="button" data-action="close">閉じる</button><button class="button gold" data-action="court-nobles-visit">京都御所の交換所へ</button>${owned?'<button class="button primary" data-view="army">軍団を編成</button>':''}`,'officer',{id:o.id,rank:o.rank});
  }
  function reviewCourtNoble(id){
    if(!courtNoblesCurrent())return false;
    courtNoblesView.confirmation=id;
    if(!courtNobleCanConfirm()){courtNoblesView.confirmation=null;return false;}
    courtNoblesView.error='';courtNoblesView.reward=null;drawCourtNobles();$('#modal .modal-header [data-action="close"]')?.focus?.({preventScroll:true});return true;
  }
  async function exchangeCourtNoble(retry=false){
    if(!courtNoblesCurrent()||courtNoblesView.busy||!getExpansionAccess().writable)return false;
    const view=courtNoblesView;
    if(retry?!view.pending:!courtNobleCanConfirm())return false;
    const operation=retry?view.pending:{officerId:view.confirmation,requestId:crypto.randomUUID()},row=courtNobleCatalog().find(item=>item.id===operation.officerId);
    if(!row)return false;
    view.busy=true;view.error='';view.pending=operation;drawCourtNobles();
    try{
      const result=await requestCourtNobles('/court/nobles/exchange',{method:'POST',data:{officerId:operation.officerId,requestId:operation.requestId}});
      if(view!==courtNoblesView||!courtNoblesCurrent())return false;
      const clean=cleanCourtNobles(result);
      if(!clean||result.receipt?.officerId!==row.id||result.receipt?.cost!==row.cost||result.receipt?.rank!==row.rank||!clean.catalog.some(item=>item.id===row.id&&item.owned))throw Error('交換結果の表示を確認できませんでした。最新の状態を確認してください。');
      Object.assign(view,clean,{pending:null,confirmation:null,reward:row});renderHeader();if(!result.idempotent)playNote('reward');return true;
    }catch(error){if(view===courtNoblesView&&courtNoblesCurrent()){view.pending=courtNoblesPending();view.error=error.message||'交換の結果を確認できませんでした。';if(!view.pending)view.confirmation=null;}return false;}
    finally{if(view===courtNoblesView){view.busy=false;if(activeModal==='court-nobles'&&courtNoblesCurrent())drawCourtNobles();}}
  }
  function renderCovert(){return '<div id="covert-field" class="covert-field"><div class="notice" role="status">派遣元の拠点と部隊を確認しています。</div></div>';}
  function getCovertAccess(){
    const access=getRoamingAccess(),user=window.SengokuSocial?.getUser?.();
    return {...access,readable:!access.linked||Boolean(user&&syncAccess.ready&&!syncAccess.rolePending&&!syncAccess.banned),stamp:[access.ownerId,roleEpoch,state().walking?.campaignId||state().home,access.linked].join(':')};
  }
  function covertOptions(){return{getGame:()=>game,getStatus:getCovertAccess,load:cursor=>requestCovert('/covert'+(cursor?'?cursor='+encodeURIComponent(cursor)+'&limit=100':''),{method:'GET'}),mutate:(action,payload)=>requestCovert('/covert/'+action,{method:'POST',data:payload}),onResult:result=>{renderHeader();refreshLiveControls({refreshHints:false});window.SengokuHintsUI?.refresh?.();if(!result.idempotent)playNote(result.result?.accepted?'dispatch':'success');}};}
  async function requestCovert(route,{method='GET',data:payload}={}){
    const action=route.slice('/covert/'.length);
    if(!(method==='GET'&&/^\/covert(?:\?cursor=[A-Za-z0-9_%-]+&limit=100)?$/.test(route)||method==='POST'&&['hire','dispatch','recall','retaliate'].includes(action)&&route==='/covert/'+action))throw Error('派遣部隊の操作を確認してください。');
    if(syncAccess.linked){
      if(method==='GET'){if(!window.SengokuSocial?.covertRequest)throw Error('派遣部隊に接続できません。');return window.SengokuSocial.covertRequest(route,{method});}
      return requestField(route,{method,data:payload});
    }
    if(method==='GET')return{ok:true,covert:game.covertStatus()};
    const access=getCovertAccess();if(!access.writable)throw Error(access.reason||'本拠の保存状態を確認してください。');
    const before=JSON.parse(JSON.stringify(state())),options={requestId:payload?.requestId,campaignId:payload?.campaignId,sequence:payload?.sequence};
    const result=action==='hire'?game.hireCovert(payload.sourceCastleId,payload.count,options):action==='dispatch'?game.departCovertDispatch(payload.sourceCastleId,payload.target,payload.count,payload.mode,options):action==='recall'?game.recallCovert(payload.stationId,options):game.retaliateCovert(payload.stationId,payload.incidentId,options);
    if(!result.ok)return result;
    if(!save()){game.state=before;throw Error('派遣の結果を保存できなかったため、操作前の状態に戻しました。');}
    return {...result,covert:game.covertStatus()};
  }
  async function requestBranches(route,{method='GET',data:payload}={}){
    const action=route.slice('/branches/'.length);if(!(method==='GET'&&route==='/branches'||method==='POST'&&['build','upgrade','repair','build-facility','upgrade-facility','transfer-troops','dismiss-troops','recall-all-troops','recall-all-map-troops','assign-commander','remove-commander','auto-assign-commanders','auto-assign-officers'].includes(action)&&route==='/branches/'+action))throw Error('支拠点の操作を確認してください。');
    if(syncAccess.linked){
      const api=window.SengokuSocial?.branchRequest;if(!api)throw Error('支拠点に接続できません。');if(method==='GET')return api(route,{method});
      const actor=String(window.SengokuSocial?.getUser?.()?.id||''),epoch=roleEpoch,campaign=state().walking?.campaignId;
      // The all-map review already read this exact branch sequence. Preserve
      // it with the confirmed troop plan; the server rejects any later change.
      const reviewed=action==='recall-all-map-troops'&&payload?.campaignId===campaign&&Number.isSafeInteger(payload?.sequence)&&payload.sequence>=0;
      const pending=action==='dismiss-troops'?pendingTroopDismissal():null;
      const current=pending?{campaignId:pending.branchCampaignId,sequence:pending.branchSequence}:reviewed?payload:await api('/branches',{method:'GET'});
      if(actor!==String(window.SengokuSocial?.getUser?.()?.id||'')||epoch!==roleEpoch||campaign!==state().walking?.campaignId)throw Object.assign(Error('領主の進行が変わったため支拠点の操作を取り消しました。'),{code:'STALE_IDENTITY'});
      if(typeof current.campaignId!=='string'||!Number.isSafeInteger(current.sequence))throw Error('支拠点の最新情報を確認できませんでした。');
      return requestField(route,{method,data:{...payload,campaignId:current.campaignId,sequence:current.sequence}});
    }
    if(method==='GET')return{ok:true,campaignId:state().walking?.campaignId,mapTroopRecall:game.mapTroopRecallQuote?.(),branchState:{branches:state().branches||[]}};
    if(['transfer-troops','dismiss-troops','recall-all-troops','recall-all-map-troops','assign-commander','remove-commander','auto-assign-commanders','auto-assign-officers'].includes(action)){
      if(!canMutate()||!saveEnabled)throw Error(syncMessage());
      const previous=game,candidate=SengokuEngine.fromSave(game.exportSave(),roster,{isAdmin:game.isAdmin,isStaff:game.isStaff,isDeputy:game.isDeputy,isSecondaryOperator:game.isSecondaryOperator,isNabeshima:game.isNabeshima,isMilitaryOfficer:game.isMilitaryOfficer,isSento:game.isSento,isCloisteredEmperor:game.isCloisteredEmperor===true,isCourtProtected:game.isCourtProtected,staffBase:game.getStaffBase?.(),infrastructureProjection:syncAccess.linked?game.getNationalInfrastructureProjection?.()||null:null,branchAuthority:{resolvedElapsedMs:game.branchResolvedElapsedMs},maintenanceAuthority:game.getMaintenanceAuthority?.()});
      if(action==='auto-assign-officers'&&payload.domesticBaseId!==undefined){const selected=candidate.setDomesticBase?.(payload.domesticBaseId);if(!selected?.ok)throw Error(selected?.message||'内政する拠点を確認してください。');}
      const result=action==='dismiss-troops'?candidate.dismissTroops(payload.troops,{confirmationKey:payload.confirmationKey}):action==='auto-assign-officers'?candidate.autoAssignGovernors():action==='recall-all-map-troops'?candidate.recallAllMapTroops({homeCastleId:payload.homeCastleId,confirmationKey:payload.confirmationKey}):action==='recall-all-troops'?candidate.recallAllTroops({homeCastleId:payload.homeCastleId,confirmationKey:payload.confirmationKey}):action==='transfer-troops'?candidate.transferTroops(payload.from,payload.to,payload.troops):action==='auto-assign-commanders'?candidate.autoAssignBranchCommanders(payload.branchId):action==='assign-commander'?candidate.assignBranchCommander(payload.branchId,payload.officerId):candidate.removeBranchCommander(payload.branchId,payload.officerId);
      if(!result.ok)return result;
      window.SengokuBranches?.transferSelection?.(previous,candidate);game=candidate;
      if(!save()){game=previous;renderHeader();refreshLiveControls();throw Error(action==='dismiss-troops'?'保存できなかったため、解雇を取り消し兵数・資源・指令を元に戻しました。':'保存できなかったため、兵と武将の配置を操作前に戻しました。');}
      return result;
    }
    if(!canMutate()||!saveEnabled)throw Error(syncMessage());const before=JSON.parse(JSON.stringify(state())),result=action==='build'?game.buildBranch(payload.parentCastleId,payload.direction):action==='upgrade'?game.upgradeBranch(payload.branchId):action==='build-facility'?game.buildBranchFacility(payload.branchId,payload.facilityId):action==='upgrade-facility'?game.upgradeBranchFacility(payload.branchId,payload.facilityId):action==='transfer-troops'?game.transferTroops(payload.from,payload.to,payload.troops):game.repairBranch(payload.branchId);if(!result.ok)return result;
    if(!save()){game.state=before;renderHeader();refreshLiveControls();throw Error('保存できなかったため、支拠点の手配を取り消しました。資源と指令は元に戻しています。');}return result;
  }
  function getTroopGarrisonAccess(){
    const user=window.SengokuSocial?.getUser?.(),readable=Boolean(user&&syncAccess.linked&&syncAccess.ready&&!syncAccess.rolePending&&!syncAccess.banned);
    return{readable,writable:readable&&saveEnabled&&canMutate(),campaignId:state().walking?.campaignId||'',reason:!readable?'交流で領主登録と端末同期を確認してください。':!saveEnabled?'兵の配置を変更する前に保存状態を確認してください。':syncMessage()};
  }
  async function requestTroopGarrisons(route,{method='GET',data:payload}={}){
    if(!(method==='GET'&&route==='/troop-garrisons'||method==='POST'&&['/troop-garrisons/send','/troop-garrisons/recall'].includes(route)))throw Error('空城への兵の配置を確認してください。');
    const social=window.SengokuSocial,sync=window.SengokuCloudSync,api=social?.troopGarrisonRequest;
    if(!api||!syncAccess.linked)throw Error('空城への兵の配置には領主登録と端末同期が必要です。');
    if(method==='GET')return api(route,{method});
    const actor=String(social.getUser?.()?.id||''),epoch=roleEpoch,campaign=state().walking?.campaignId;
    const verify=()=>{if(!actor||String(social.getUser?.()?.id||'')!==actor||roleEpoch!==epoch||state().walking?.campaignId!==campaign)throw Object.assign(Error('領主または戦役が切り替わったため、以前の操作を停止しました。'),{code:'STALE_IDENTITY',retryable:true});};
    if(fieldActionPending)throw Object.assign(Error('前の兵や資産の操作結果を確認しています。'),{retryable:true});
    if(!payload?.requestId||!payload?.campaignId)throw Error('兵の配置の受付番号と戦役を確認してください。');
    verify();await (window.SengokuWorldClock?.ensureFresh?.({maxAgeMs:5000})??window.SengokuWorldClock?.refresh());verify();processWorldClock();
    if(!getTroopGarrisonAccess().writable||!requireWritable())throw Object.assign(Error(getTroopGarrisonAccess().reason||'端末同期が整ってから操作してください。'),{retryable:true});
    if(!save())throw Error('保存できなかったため、兵の移動を見送りました。');
    fieldActionPending=true;refreshLiveControls();let sent=false,acknowledged=false;
    try{
      const flushed=await sync.flush();verify();if(!flushed?.ok||!sync.getStatus().writable)throw Object.assign(Error('最新の兵数を同期できませんでした。同じ操作の結果を再確認してください。'),{retryable:true});
      sent=true;const result=await api(route,{method,data:{...payload,deviceId:sync.getDevice().id,expectedRevision:sync.getStatus().revision}});acknowledged=result?.ok===true;verify();
      if(result.clock)window.SengokuWorldClock?.accept(result.clock);
      const needsSync=()=>!Number.isSafeInteger(result.revision)||!Number.isSafeInteger(sync.getStatus().revision)||sync.getStatus().revision<result.revision;
      let reconciled=await sync.refresh();verify();if(needsSync()){reconciled=await sync.refresh();verify();}
      if(!reconciled?.ok||needsSync())throw Object.assign(Error('兵の移動結果を保存先に確認しています。同じ操作の結果を再確認してください。'),{code:'TROOP_GARRISON_RECONCILE_PENDING',retryable:true});
      return result;
    }catch(error){if(acknowledged)error.retryable=true;if(sent&&String(social.getUser?.()?.id||'')===actor&&roleEpoch===epoch&&state().walking?.campaignId===campaign)try{await sync.refresh();}catch(_){}throw error;}
    finally{fieldActionPending=false;refreshLiveControls();queueWorldProgress();}
  }
  function validCourtNegotiationAcceptance(result,payload,negotiationId){
    const receipt=result?.receipt,offer=receipt?.offer;
    return result?.ok===true&&Number.isSafeInteger(result.revision)&&result.revision>=0&&typeof result.idempotent==='boolean'&&receipt?.requestId===payload?.requestId&&receipt?.negotiationId===negotiationId&&receipt?.action==='accept'&&receipt?.revision===payload?.proposalRevision+1&&[receipt?.lordId,receipt?.warriorId].includes(String(window.SengokuSocial?.getUser?.()?.id||''))&&offer&&typeof offer==='object'&&!Array.isArray(offer)&&Object.keys(offer).sort().join(',')==='gold,rice,stone,wood'&&Object.values(offer).every(value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000)&&Object.values(offer).some(value=>value>0);
  }
  async function requestCourtNegotiation(route,options={}){
    const method=options.method||'GET',match=typeof route==='string'&&route.match(/^\/court\/negotiations\/(cn_[a-f0-9]{32})\/accept(\?receipt=1)?$/),social=window.SengokuSocial;
    if(method==='POST'&&match&&!match[2])return requestField(route,options);
    if(!(method==='POST'&&match?.[2]))return social.courtNegotiationRequest(route,options);
    const sync=window.SengokuCloudSync,actor=String(social?.getUser?.()?.id||''),epoch=roleEpoch,campaign=state().walking?.campaignId;
    const verify=()=>{if(!actor||String(social?.getUser?.()?.id||'')!==actor||epoch!==roleEpoch||campaign!==state().walking?.campaignId)throw Object.assign(Error('領主または戦役が切り替わりました。現在の領主で受付を確認してください。'),{code:'STALE_IDENTITY'});};
    if(fieldActionPending)throw Object.assign(Error('前の資産操作の結果を確認しています。'),{retryable:true});
    verify();const body={...options.data,deviceId:sync?.getDevice?.().id,expectedRevision:sync?.getStatus?.().revision};
    fieldActionPending=true;refreshLiveControls();
    try{
      const result=await social.courtNegotiationRequest(route,{method:'POST',data:body});verify();
      if(!validCourtNegotiationAcceptance(result,body,match[1]))throw Object.assign(Error('主従交渉の受付内容を確認できませんでした。'),{code:'COURT_NEGOTIATION_RECEIPT_INVALID'});
      if(result.clock)window.SengokuWorldClock?.accept(result.clock);
      const stale=()=>!Number.isSafeInteger(sync?.getStatus?.().revision)||sync.getStatus().revision<result.revision;
      let reflected=await sync.refresh();verify();if(stale()){reflected=await sync.refresh();verify();}
      if(!reflected?.ok||stale())throw Object.assign(Error('交渉の成立と対価を同期しています。同じ受付番号で結果を再確認してください。'),{code:'COURT_NEGOTIATION_RECONCILE_PENDING',retryable:true});
      const prefix='sengoku-court-negotiation-accept-pending-v1:'+encodeURIComponent(actor)+':',keys=[];
      try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(prefix))keys.push(key);}for(const key of keys){const record=JSON.parse(localStorage.getItem(key)||'null'),operation=JSON.parse(record?.signature||'null');if(record?.playerId===actor&&record.requestId===body.requestId&&operation?.route===route.split('?')[0]&&operation.payload?.proposalRevision===body.proposalRevision)localStorage.removeItem(key);}}catch(_){}
      return{...result,effectiveRequestId:body.requestId};
    }finally{fieldActionPending=false;refreshLiveControls();queueWorldProgress();}
  }
  function getPendingCastleRelease(castleId){
    const playerId=String(window.SengokuSocial?.getUser?.()?.id||'');if(!playerId)return null;
    const prefix='sengoku-castle-release-pending-v1:'+encodeURIComponent(playerId)+':',records=[];
    try{for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key?.startsWith(prefix))continue;
      try{const record=JSON.parse(localStorage.getItem(key)||'null'),operation=JSON.parse(record?.signature||'null'),id=record?.payload?.castleId;
        if(record?.playerId!==playerId||typeof record.requestId!=='string'||!record.requestId||operation?.route!=='/field/release'||record.payload?.confirmed!==true||typeof id!=='string'||operation.payload?.castleId!==id||castleId&&id!==castleId)continue;
        records.push({castleId:id,requestId:record.requestId,campaignId:record.releaseCampaignId||null,pending:true,createdAt:Number(record.createdAt)||0});
      }catch(_){}
    }}catch(_){}
    return records.sort((a,b)=>a.createdAt-b.createdAt)[0]||null;
  }
  async function requestField(route,{method='GET',data:payload,allowStrategy=false,muromachiRecovery=false,muramasaTargetName='',muramasaReviewedHp}={}){
    const isTroopDismissal=method==='POST'&&route==='/branches/dismiss-troops',priorDismissal=isTroopDismissal?pendingTroopDismissal():null;
    if(priorDismissal&&(priorDismissal.payload.troops!==payload?.troops||priorDismissal.payload.confirmationKey!==payload?.confirmationKey))throw Error('先に前回の解雇結果を確認してください。');
    const isEdoContribution=method==='POST'&&route==='/edo/contributions';
    const isMuramasa=method==='POST'&&route==='/edo/muramasa',isEdoCommand=isEdoContribution||isMuramasa;
    const isMuromachiNinja=method==='POST'&&route==='/muromachi/action'&&payload?.action==='ninja';
    if(isMuromachiNinja&&!/^[A-Za-z0-9:_-]{1,150}$/.test(String(payload.requestId||'')))throw Object.assign(Error('忍者の受付番号を確認してください。'),{status:400,code:'INVALID_INPUT'});
    const isHoouCommand=method==='POST'&&route==='/insei/evil';
    const isInfrastructure=method==='POST'&&route==='/infrastructure/action';
    const isCourtNoble=method==='POST'&&route==='/court/nobles/exchange',isCourtNegotiation=method==='POST'&&/^\/court\/negotiations\/cn_[a-f0-9]{32}\/accept$/.test(route),isCourtEstate=method==='POST'&&route==='/court/estate/upgrade',isGovernance=isInfrastructure||isMuromachiNinja||method==='POST'&&['/shogunate/governance/action','/insei/action','/insei/rules/adopt','/insei/tax','/insei/onmyoji','/insei/evil'].includes(route),isRewards=isEdoCommand||method==='POST'&&/^\/(?:rewards\/login|gacha\/(?:draw|reroll|choose))$/.test(route),isCampaign=method==='POST'&&route==='/marches/campaign',isExpansion=isEdoCommand||isMuromachiNinja||method==='POST'&&/^\/(?:rewards\/login|gacha\/(?:draw|reroll|choose)|progress\/(?:claim|exchange)|shogunate\/governance\/action|infrastructure\/action|insei\/(?:action|rules\/adopt|tax|onmyoji|evil)|court\/(?:estate\/upgrade|nobles\/exchange)|alliance\/(?:rally\/(?:join|launch)|reinforcements\/send|units\/claim|treasury\/claim))$/.test(route),isBranch=method==='POST'&&/^\/branches\/(?:build|upgrade|repair|build-facility|upgrade-facility|transfer-troops|dismiss-troops|recall-all-troops|recall-all-map-troops|assign-commander|remove-commander|auto-assign-commanders|auto-assign-officers)$/.test(route),isGuild=route==='/guild/treasury/transfer'&&method==='POST',isStaff=route==='/staff/base/upgrade'&&method==='POST',isAttack=route==='/field/attack'&&method==='POST',isRelease=route==='/field/release'&&method==='POST',isTrade=method==='POST'&&/^\/trades(?:\/tr_[a-f0-9]{32}\/(?:accept|cancel|reject|claim))?$/.test(route),isEvent=method==='POST'&&/^\/events\/ev_[a-f0-9]{32}\/battle$/.test(route),isRoaming=method==='POST'&&route==='/roaming/battle',isCovert=method==='POST'&&/^\/covert\/(?:hire|dispatch|recall|retaliate)$/.test(route);
    if(!isCourtNegotiation&&!isCampaign&&!isExpansion&&!isBranch&&!isGuild&&!isStaff&&!isTrade&&!isEvent&&!isRoaming&&!isCovert&&(!/^\/field(?:\/me|\/attack|\/diplomacy|\/release)?(?:\?[^#]*)?$/.test(route)||!['GET','POST'].includes(method)))throw Error('合戦・資産・交易・共同普請の操作を確認してください。');
    const social=window.SengokuSocial,sync=window.SengokuCloudSync,send=isMuromachiNinja?social?.muromachiRequest:isCourtNoble?social?.courtNobleRequest:isCourtNegotiation?social?.courtNegotiationRequest:isCampaign?social?.marchRequest:isExpansion?social?.expansionRequest:isBranch?social?.branchRequest:isStaff?social?.staffRequest:isGuild?social?.guildRequest:isTrade?social?.tradeRequest:isEvent?social?.eventRequest:isRoaming?social?.roamingRequest:isCovert?social?.covertRequest:social?.fieldRequest;if(!send)throw Error(isEdoContribution?'江戸城の備蓄に接続できません。':'合戦・資産・交易・共同普請に接続できません。');
    if(method==='GET'){if(route.split('?')[0]==='/field/me'){const [path,query='']=route.split('?'),params=new URLSearchParams(query);params.set('deviceId',sync?.getDevice?.().id||'');route=path+'?'+params;}return social.fieldRequest(route,{method});}
    if(isAttack||isCovert&&route==='/covert/retaliate'||isExpansion&&route==='/alliance/rally/launch')await window.SengokuBridge?.confirmProtectionExit?.();
    const user=social.getUser?.();if(!user)throw Error('交流から領主を登録すると参加できます。');if(!sync?.getStatus?.().linked)throw Error('端末同期を確認してください。');if(fieldActionPending)throw Error(isEdoContribution?'前の資産操作の完了を待っています。':'前の共通フィールド・資産・交易・共同普請の操作を確認しています。');
    if(isEdoContribution&&(!game.isEdoDomestic?.()||user.isAdmin!==true||payload?.campaignId!==state().walking?.campaignId))throw Error('江戸城の本拠と現在の領主を確認してください。');
    if(isMuramasa&&(!game.isEdoDomestic?.()||user.isAdmin!==true||currentView!=='town'||!payload?.targetPlayerId||payload.targetPlayerId===user.id))throw Error('江戸城下町で対象の領主を選んでください。');
    const infrastructurePendingKey=isInfrastructure?'sengoku-national-infrastructure-command-pending-v1:'+encodeURIComponent(String(user.id))+':'+encodeURIComponent(String(payload?.requestId||'')):null;
    let priorInfrastructure=null;try{if(infrastructurePendingKey){const saved=JSON.parse(localStorage.getItem(infrastructurePendingKey)||'null');if(saved?.playerId===String(user.id)&&saved.requestId===payload?.requestId&&JSON.parse(saved.signature||'null')?.route==='/infrastructure/action')priorInfrastructure=saved;}}catch(_){}
    const priorMuramasa=isMuramasa?pendingEdoMuramasa(user.id,state().walking.campaignId):null;
    if(priorMuramasa&&priorMuramasa.payload.targetPlayerId!==payload.targetPlayerId)throw Error('先に前回の発動結果を確認してください。');
    const priorContribution=isEdoContribution?pendingEdoContribution(user.id,payload.campaignId):null;
    if(priorContribution&&(priorContribution.payload.mode!==payload.mode||priorContribution.payload.resource!==payload.resource||priorContribution.payload.amount!==payload.amount))throw Error('先に前回の受取結果を確認してください。');
    const ninjaPendingKey=isMuromachiNinja?'sengoku-muromachi-ninja-pending-v1:'+encodeURIComponent(String(user.id))+':'+encodeURIComponent(payload.requestId):null;
    let priorNinja=null;try{if(ninjaPendingKey)priorNinja=JSON.parse(localStorage.getItem(ninjaPendingKey)||'null');}catch(_){}
    const recoveringNinja=isMuromachiNinja&&(muromachiRecovery===true||priorNinja?.playerId===String(user.id)&&priorNinja?.requestId===payload.requestId);
    const staffEpoch=isStaff?roleEpoch:null,covertEpoch=isCourtNegotiation||isRelease||isCovert||isBranch||isCampaign||isRewards||isGovernance||isCourtEstate||isCourtNoble?roleEpoch:null,branchCampaign=isCourtNegotiation||isRelease||isBranch||isCampaign||isRewards||isGovernance||isCourtEstate||isCourtNoble?state().walking?.campaignId:null;
    const verifyIdentity=()=>{if(String(social.getUser?.()?.id)!==String(user.id)||(isCourtNegotiation||isRelease||isCovert||isBranch||isCampaign||isRewards||isGovernance||isCourtEstate||isCourtNoble)&&covertEpoch!==roleEpoch||(isCourtNegotiation||isRelease||isBranch||isCampaign||isRewards||isGovernance||isCourtEstate||isCourtNoble)&&branchCampaign!==state().walking?.campaignId){const error=Error('接続中の領主が変わったため、以前の結果の反映を取り消しました。');error.code='STALE_IDENTITY';throw error;}};
    const verifyGuild=()=>{if(isGuild&&(!payload?.guildId||String(social.getUser?.()?.guildId)!==String(payload.guildId))){const error=Error('所属する同盟が変わりました。同盟画面を更新して確認してください。');error.code='STALE_GUILD';throw error;}};
    const verifyStaff=()=>{if(isStaff&&(staffEpoch!==roleEpoch||!game.isStaff||social.getUser?.()?.isStaff!==true||social.getUser?.()?.isAdmin===true||!staffConstructionReady())){const error=Error('スタッフ権限と共同拠点の接続を確認してください。');error.code='STALE_STAFF';throw error;}};
    verifyGuild();verifyStaff();
    // An uncertain ninja command must resolve its receipt before any local
    // progress is saved. In particular, old clients have no reviewed revision.
    if(!recoveringNinja&&!priorInfrastructure&&!priorContribution&&!priorMuramasa&&!priorDismissal){await (window.SengokuWorldClock?.ensureFresh?.({maxAgeMs:5000})??window.SengokuWorldClock?.refresh());verifyIdentity();verifyGuild();verifyStaff();processWorldClock(allowStrategy);if(!(allowStrategy?canMutate(false,false,true):requireWritable()))throw Error('共通時刻と端末同期が整ってから操作してください。');if(!save({allowStrategy}))throw Error('セーブを保存できなかったため、操作を見送りました。');}
    fieldActionPending=true;refreshLiveControls();
    const fieldPayload=value=>Object.fromEntries(Object.entries(value||{}).filter(([key])=>!['requestId','deviceId','expectedRevision'].includes(key)).sort(([a],[b])=>a.localeCompare(b)));
    const tradePayload=value=>{const body=fieldPayload(value);for(const key of ['offer','want'])if(body[key]&&typeof body[key]==='object'&&!Array.isArray(body[key]))body[key]=Object.fromEntries(Object.entries(body[key]).filter(([name,amount])=>name!=='troops'||amount!==0).sort(([a],[b])=>a.localeCompare(b)));return body;};
    const operationFor=(path,value)=>({route:path,payload:path.startsWith('/branches/')?Object.fromEntries(Object.entries(value||{}).filter(([key])=>!['requestId','deviceId','expectedRevision','sequence'].includes(key)).sort(([a],[b])=>a.localeCompare(b))):path==='/guild/treasury/transfer'?{guildId:value.guildId,direction:value.direction,resource:value.resource,amount:value.amount}:path==='/staff/base/upgrade'?{kind:value.kind,id:value.id}:path.startsWith('/trades')?tradePayload(value):(path==='/insei/onmyoji'||isMuromachiNinja)?{...fieldPayload(value),amounts:Object.fromEntries(Object.entries(value.amounts||{}).sort(([a],[b])=>a.localeCompare(b)))}:fieldPayload(value)});
    const operation=operationFor(route,payload),signature=JSON.stringify(operation),fieldPrefix=(isCampaign?'sengoku-campaign-march-pending-v1:':isBranch?'sengoku-branch-command-pending-v1:':'sengoku-field-pending-v1:')+encodeURIComponent(String(user.id))+':';
    const keyFor=value=>isInfrastructure?infrastructurePendingKey:isMuramasa?edoMuramasaKey(user.id,branchCampaign):isEdoContribution?edoContributionKey(user.id,value.payload.campaignId):isMuromachiNinja?ninjaPendingKey:(/^\/court\/negotiations\/cn_[a-f0-9]{32}\/accept$/.test(value.route)?'sengoku-court-negotiation-accept-pending-v1:':value.route==='/field/release'?'sengoku-castle-release-pending-v1:':value.route==='/marches/campaign'?'sengoku-campaign-march-pending-v1:':/^\/(?:progress|alliance|rewards|gacha|shogunate|court|insei)\//.test(value.route)?'sengoku-expansion-pending-v1:':value.route.startsWith('/branches/')?'sengoku-branch-command-pending-v1:':value.route==='/staff/base/upgrade'?'sengoku-staff-upgrade-pending-v1:':value.route==='/guild/treasury/transfer'?'sengoku-guild-transfer-pending-v1:':value.route.startsWith('/trades')?'sengoku-trade-pending-v1:':value.route.startsWith('/events/')?'sengoku-event-command-pending-v1:':value.route==='/roaming/battle'?'sengoku-roaming-command-pending-v1:':value.route.startsWith('/covert/')?'sengoku-covert-command-pending-v1:':'sengoku-field-pending-v1:')+encodeURIComponent(String(user.id))+':'+encodeURIComponent(JSON.stringify(value));
    const savedOperation=stored=>{if(stored?.playerId!==String(user.id)||typeof stored.requestId!=='string')return null;try{const old=JSON.parse(stored.signature);return operationFor(old.route,stored.payload??old.payload);}catch(_){return null;}};
    const readPending=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch(_){return null;}};
    async function performOperation(value,requestedId){
      const expectedSignature=JSON.stringify(value),pendingKey=keyFor(value),legacyKey=value.route.startsWith('/field')&&value.route!=='/field/release'?'sengoku-field-pending-v1':null;
      const matchesPending=stored=>{const saved=savedOperation(stored);return saved&&JSON.stringify(saved)===expectedSignature&&(!isMuromachiNinja||stored.requestId===requestedId);};
      let pendingRecord,sent=false,received=false,recovered=false;
      const clearPending=()=>{for(const key of [pendingKey,legacyKey].filter(Boolean))try{const stored=readPending(key);if(pendingRecord&&matchesPending(stored)&&stored.requestId===pendingRecord.requestId)localStorage.removeItem(key);}catch(_){}};
      try{
        verifyIdentity();verifyGuild();verifyStaff();
        for(const key of [pendingKey,legacyKey].filter(Boolean)){const old=readPending(key);if(matchesPending(old)){pendingRecord={...old,signature:expectedSignature,payload:savedOperation(old).payload};recovered=true;break;}}
        if(!pendingRecord)pendingRecord={playerId:String(user.id),signature:expectedSignature,payload:JSON.parse(JSON.stringify(value.payload)),requestId:requestedId||crypto.randomUUID(),createdAt:Date.now(),...(isEdoCommand?{expectedRevision:sync.getStatus().revision}:{}),...(isMuramasa?{targetName:String(muramasaTargetName).slice(0,80)}:{}),...(isMuromachiNinja&&!recoveringNinja?{ninjaRevision:sync.getStatus().revision,ninjaCampaignId:branchCampaign}:{}),...(isRelease?{releaseCampaignId:branchCampaign}:{}),...(isCourtNegotiation?{negotiationCampaignId:branchCampaign}:{}),...(isStaff?{baseRevision:game.getStaffBase().revision}:{}),...(isBranch?{branchCampaignId:payload.campaignId,branchSequence:payload.sequence}:{})};
        localStorage.setItem(pendingKey,JSON.stringify(pendingRecord));
        if((isInfrastructure||isEdoCommand||isMuromachiNinja||isCourtNoble||isTroopDismissal||isHoouCommand||value.route==='/insei/onmyoji')&&localStorage.getItem(pendingKey)!==JSON.stringify(pendingRecord))throw Error('操作の受付番号を保存できません。端末の保存設定を確認してください。');
        if(legacyKey)try{const old=readPending(legacyKey);if(matchesPending(old)&&old.requestId===pendingRecord.requestId)localStorage.removeItem(legacyKey);}catch(_){}
        // Reuse the saved semantic body, including whether targetCastleId was
        // absent. Ninja retries retain the original revision, and become receipt-
        // only reads after a campaign change or unacknowledged local progress.
        const body={...pendingRecord.payload,requestId:pendingRecord.requestId,...(isMuromachiNinja&&!user.isSecondaryOperator?{}:{deviceId:sync.getDevice().id}),...(isMuromachiNinja?(user.isSecondaryOperator===true&&Number.isSafeInteger(pendingRecord.ninjaRevision)&&(!recoveringNinja||pendingRecord.ninjaCampaignId===branchCampaign&&sync.isSaveConfirmed?.()===true)?{expectedRevision:pendingRecord.ninjaRevision}:{}):{expectedRevision:isEdoCommand?pendingRecord.expectedRevision:sync.getStatus().revision}),...(isStaff?{baseRevision:pendingRecord.baseRevision}:{}),...(isBranch?{campaignId:pendingRecord.branchCampaignId,sequence:pendingRecord.branchSequence}:{})};
        let result;
        if((isRelease||isCourtNegotiation)&&recovered){
          // A previous confirmation belongs to its original campaign. Receipt
          // lookup may recover a committed release, but must never release a
          // newly acquired holding after a campaign or membership transition.
          sent=true;
          try{result=await send(value.route+'?receipt=1',{method:'POST',data:body});received=true;}
          catch(error){
            verifyIdentity();
            if(error.status!==404||error.code!==(isRelease?'FIELD_RELEASE_RECEIPT_PENDING':'COURT_NEGOTIATION_RECEIPT_PENDING'))throw error;
            if(pendingRecord.committed){error.retryable=true;throw error;}
            const confirmedCampaign=isRelease?pendingRecord.releaseCampaignId:pendingRecord.negotiationCampaignId;
            if(!confirmedCampaign||confirmedCampaign!==branchCampaign){clearPending();throw Object.assign(Error(isRelease?'戦役が変わったため、以前の返還確認は終了しました。現在の城を確認し、改めて手放す操作を選んでください。':'戦役が変わったため、以前の承諾確認は終了しました。現在の交渉条件を確認し、改めて承諾してください。'),{code:isRelease?'FIELD_RELEASE_CONFIRMATION_EXPIRED':'COURT_NEGOTIATION_CONFIRMATION_EXPIRED',status:409});}
          }
        }
        if(!received){verifyIdentity();verifyGuild();verifyStaff();sent=true;result=await send(value.route,{method:'POST',data:body,...(isTroopDismissal&&recovered?{recovery:true}:{})});received=true;}
        if(isRelease&&(result?.ok!==true||result.release?.requestId!==pendingRecord.requestId||result.release?.castleId!==value.payload.castleId||!Number.isSafeInteger(result.release?.removedBranchCount)||result.release.removedBranchCount<0||typeof result.release?.idempotent!=='boolean'||!Number.isSafeInteger(result.revision))){const error=Error('城を手放す受付内容を確認できませんでした。同じ操作の結果を再確認してください。');error.code='FIELD_RELEASE_RECEIPT_INVALID';throw error;}
        if(isMuramasa){
          const r=result?.muramasa,integer=n=>Number.isSafeInteger(n)&&n>=0;
          if(result?.ok!==true||r?.requestId!==pendingRecord.requestId||r?.targetPlayerId!==body.targetPlayerId||!integer(r.hpBefore)||r.hpBefore===0||r.hpAfter!==Math.floor(r.hpBefore/2)||!integer(r.troopsBefore)||r.removedTroops!==Math.floor(r.troopsBefore/4)||r.troopsAfter!==r.troopsBefore-r.removedTroops||!integer(result.revision)||String(result.user?.id)!==String(user.id)||result.save?.state?.walking?.campaignId!==branchCampaign)throw Error('発動の記録を確認できませんでした。同じ受付番号で結果を確認してください。');
        }
        if(isEdoContribution){
          const receipt=result?.receipt,keys=['gold','rice','wood','stone','magatama'];
          const valid=body.mode==='all'?receipt?.kind==='edo_contribution'&&receipt.mode==='all'&&receipt.cap===data.assetCap&&keys.every(key=>Number.isSafeInteger(receipt.amounts?.[key])&&receipt.amounts[key]>=0&&receipt.amounts[key]<=data.assetCap&&receipt.balances?.[key]===data.assetCap)&&keys.some(key=>receipt.amounts[key]>0):receipt?.mode===undefined&&receipt?.resource===body.resource&&receipt?.amount===body.amount&&Number.isSafeInteger(receipt.balance)&&receipt.balance>=body.amount&&receipt.remaining===data.assetCap-receipt.balance&&receipt.remaining>=0;
          if(result?.ok!==true||receipt?.requestId!==pendingRecord.requestId||!valid||!Number.isSafeInteger(result.revision)||String(result.user?.id)!==String(user.id)||result.save?.state?.walking?.campaignId!==body.campaignId)throw Error('受取の記録を確認できませんでした。同じ受取結果を再確認してください。');
        }
        if(isInfrastructure){
          const receipt=result?.receipt,keys=['gold','rice','wood','stone'];
          if(result?.ok!==true||receipt?.id!==pendingRecord.requestId||receipt?.action!==body.action||receipt?.region!==body.region||!Array.isArray(receipt.facilityIds)||JSON.stringify([...receipt.facilityIds].sort())!==JSON.stringify([...body.facilityIds].sort())||body.action==='renew'&&receipt.days!==body.days||!keys.every(key=>Number.isSafeInteger(receipt.cost?.[key])&&receipt.cost[key]>=0&&receipt.cost[key]<=100000000)||!Number.isSafeInteger(result.revision)||typeof result.idempotent!=='boolean'||String(result.user?.id)!==String(user.id)||result.save?.state?.walking?.campaignId!==branchCampaign)throw Object.assign(Error('天下普請の受付内容を確認できませんでした。同じ受付番号で結果を再確認してください。'),{code:'INFRASTRUCTURE_RECEIPT_INVALID',retryable:true});
        }
        if(value.route==='/shogunate/governance/action'&&body.governmentId){
          // Shared government progress still belongs to the acting player's
          // save. Match the reviewed government and appointment before
          // accepting completion or clearing a recoverable request.
          const receipt=result?.receipt;
          if(result?.ok!==true||receipt?.id!==pendingRecord.requestId||receipt?.kind!==body.kind||receipt?.targetId!==body.targetId||receipt?.day!==body.day||receipt?.governmentId!==body.governmentId||String(receipt?.actorId)!==String(user.id)||receipt?.membershipTerm!==(body.membershipTerm||null)||!Number.isSafeInteger(result.revision)||result.revision<0||typeof result.idempotent!=='boolean'||String(result.user?.id)!==String(user.id)||result.save?.state?.walking?.campaignId!==branchCampaign)throw Object.assign(Error('政務の受付内容を確認できませんでした。同じ受付番号で結果を再確認してください。'),{code:'SHOGUNATE_GOVERNANCE_RECEIPT_INVALID',retryable:true});
        }
        if(isCourtNoble){const noble=courtNobleCatalog().find(row=>row.id===value.payload.officerId),catalog=cleanCourtNobles(result);if(result?.ok!==true||!noble||!catalog||result.receipt?.kind!=='court_noble'||result.receipt?.officerId!==noble.id||result.receipt?.cost!==noble.cost||result.receipt?.rank!==noble.rank||!Number.isSafeInteger(result.receipt?.balance)||result.receipt.balance<0||result.receipt.balance>100000000||!catalog.catalog.some(row=>row.id===noble.id&&row.owned)||!Number.isSafeInteger(result.revision)||typeof result.idempotent!=='boolean')throw Object.assign(Error('公家の交換結果を確認できませんでした。同じ受付番号で再確認してください。'),{code:'COURT_NOBLE_RECEIPT_INVALID'});}
        if(isHoouCommand){
          const r=result?.receipt,integer=n=>Number.isSafeInteger(n)&&n>=0,keys=['gold','rice','wood','stone'];
          const amount=v=>v&&Object.keys(v).length===4&&keys.every(key=>integer(v[key])&&v[key]<=100000000);
          const common=result?.ok===true&&r?.id===pendingRecord.requestId&&r.action===body.action&&integer(result.revision)&&typeof result.idempotent==='boolean'&&String(result.user?.id)===String(user.id)&&result.save?.state?.walking?.campaignId===branchCampaign&&(body.action==='pay'?typeof r.target?.id==='string'&&r.target.id!==user.id:r.target?.id===body.targetPlayerId);
          const valid=body.action==='curse'?integer(r?.startElapsedMs)&&integer(r?.endElapsedMs)&&r.endElapsedMs>r.startElapsedMs:body.action==='halve'?integer(r?.troopsBefore)&&r.removedTroops===Math.floor(r.troopsBefore/2)&&r.troopsAfter===r.troopsBefore-r.removedTroops:body.action==='tax'?r?.tax?.targetId===body.targetPlayerId&&r.tax.actorId===user.id&&amount(r.tax.amounts)&&integer(r.tax.createdAt)&&integer(r.tax.dueAt)&&r.tax.dueAt>r.tax.createdAt:body.action==='pay'?r?.taxId===body.taxId&&amount(r.amounts)&&amount(r.paidAmounts??r.amounts)&&keys.every(key=>(r.paidAmounts??r.amounts)[key]<=r.amounts[key]):false;
          if(!common||!valid)throw Object.assign(Error('法皇の命令・納税結果を確認できませんでした。同じ受付番号で結果を再確認してください。'),{code:'INSEI_EVIL_RECEIPT_INVALID',retryable:true});
        }
        if(value.route==='/insei/onmyoji'){
          const receipt=result?.receipt,keys=['gold','rice','wood','stone'],amounts=value.payload.amounts;
          if(result?.ok!==true||receipt?.contractVersion!==1||receipt?.id!==pendingRecord.requestId||receipt?.kind!=='onmyoji'||receipt?.successionId!==value.payload.successionId||receipt?.target?.playerId!==value.payload.targetPlayerId||receipt?.target?.castleId!==value.payload.targetCastleId||!amounts||!keys.some(key=>amounts[key]>0)||!keys.every(key=>Number.isSafeInteger(receipt?.amounts?.[key])&&receipt.amounts[key]>=0&&receipt.amounts[key]<=100000000&&receipt.amounts[key]===amounts[key])||(!Number.isSafeInteger(result.revision)||result.revision<0)||typeof result.idempotent!=='boolean')throw Object.assign(Error('陰陽師の奪取結果を確認できませんでした。同じ受付番号で結果を再確認してください。'),{code:'INSEI_ONMYOJI_RECEIPT_INVALID'});
        }
        if(isMuromachiNinja){
          const receipt=result?.receipt,keys=['gold','rice','wood','stone'],amounts=value.payload.amounts;
          if(result?.ok!==true||(receipt?.requestId??receipt?.id)!==pendingRecord.requestId||receipt?.action!=='ninja'||receipt?.termId!==value.payload.termId||receipt?.target?.id!==value.payload.targetPlayerId||!amounts||Object.keys(receipt?.amounts||{}).sort().join(',')!=='gold,rice,stone,wood'||!keys.some(key=>amounts[key]>0)||!keys.every(key=>Number.isSafeInteger(receipt.amounts[key])&&receipt.amounts[key]>=0&&receipt.amounts[key]<=100000000&&receipt.amounts[key]===amounts[key])||!Number.isSafeInteger(result.revision)||result.revision<0||typeof result.idempotent!=='boolean')throw Object.assign(Error('忍者の奪取結果を確認できませんでした。同じ受付番号で再確認してください。'),{code:'MUROMACHI_NINJA_RECEIPT_INVALID',retryable:true});
        }
        if(isCourtNegotiation&&!validCourtNegotiationAcceptance(result,body,value.route.split('/')[3]))throw Object.assign(Error('主従交渉の成立内容を確認できませんでした。同じ受付番号で結果を再確認してください。'),{code:'COURT_NEGOTIATION_RECEIPT_INVALID'});
        verifyIdentity();verifyStaff();if((isCampaign||isAttack||isRoaming||isExpansion&&value.route==='/alliance/rally/launch')&&(result.accepted===true||result.march)&&!window.SengokuTravelUI?.commandMarch(result,pendingRecord.requestId))throw Error('出陣の受付内容を確認できませんでした。同じ操作を再確認してください。');if(result.clock)window.SengokuWorldClock?.accept(result.clock);
        if(isCourtNegotiation||isRelease||isCampaign||isExpansion||isAttack||isTrade||isEvent||isRoaming||isCovert||isBranch){pendingRecord={...pendingRecord,committed:true,...(Number.isSafeInteger(result.revision)?{committedRevision:result.revision}:{})};localStorage.setItem(pendingKey,JSON.stringify(pendingRecord));}
        if(isCourtNoble){const adopted=await sync.acceptSnapshot?.(result,{reason:'court-noble-exchange'});verifyIdentity();if(!adopted?.ok)throw Object.assign(Error('公家の交換結果を同期しています。同じ受付番号で再確認してください。'),{code:'COURT_NOBLE_RECONCILE_PENDING',retryable:true});}
        const needsReconcile=()=>(isCourtNegotiation||isRelease||isCampaign||isExpansion||isAttack||isTrade||isEvent||isRoaming||isCovert||isBranch)&&!Number.isSafeInteger(result.revision)||Number.isSafeInteger(result.revision)&&(!Number.isSafeInteger(sync.getStatus().revision)||sync.getStatus().revision<result.revision)||isStaff&&(!Number.isSafeInteger(result.staffBase?.revision)||!staffConstructionReady()||game.getStaffBase().revision<result.staffBase.revision);
        let reconciled;
        // A successful map recall returns the complete committed save. Apply
        // that authoritative result now instead of waiting for another GET.
        // Older servers and incomplete replies retain the normal sync path.
        if((isInfrastructure||isEdoCommand||isMuromachiNinja||value.route==='/branches/recall-all-map-troops'||value.route==='/branches/dismiss-troops'||value.route==='/branches/transfer-troops')&&result?.ok===true&&result.save?.state?.walking?.campaignId===branchCampaign&&String(result.user?.id||'')===String(user.id)&&Number.isSafeInteger(result.revision)&&typeof sync.acceptSnapshot==='function'){
          reconciled=await sync.acceptSnapshot(result,{reason:isInfrastructure?'national-infrastructure':isMuramasa?'edo-muramasa':isEdoContribution?'edo-contribution':isMuromachiNinja?'muromachi-ninja':value.route==='/branches/dismiss-troops'?'troop-dismissal':value.route==='/branches/transfer-troops'?(value.payload.from==='hero'||value.payload.to==='hero'?'hero-formation':'troop-transfer'):'map-troop-recall'});verifyIdentity();verifyStaff();
        }
        if(!reconciled?.ok||needsReconcile()){reconciled=await sync.refresh();verifyIdentity();verifyStaff();}
        if((isGuild||isStaff||isCourtNegotiation||isRelease||isCampaign||isExpansion||isAttack||isTrade||isEvent||isRoaming||isCovert||isBranch)&&needsReconcile()){reconciled=await sync.refresh();verifyIdentity();verifyStaff();}
        if((isGuild||isStaff||isCourtNegotiation||isRelease||isCampaign||isExpansion||isAttack||isTrade||isEvent||isRoaming||isCovert||isBranch)&&(!reconciled?.ok||needsReconcile())){const error=Error(isInfrastructure?'天下普請の支払い結果を同期しています。「前回の結果を確認」から同じ受付番号で確認してください。':isMuramasa?'村正の呪いの結果を同期しています。「前回の結果を確認」から同じ受付番号で確認できます。':isEdoContribution?'備蓄の受取結果を同期しています。「前回の受取結果を確認」を押してください。':isCourtNoble?'公家の交換結果を同期しています。「前の交換結果を確認」から同じ受付番号で再確認してください。':isCourtNegotiation?'交渉の成立と対価を同期しています。同じ受付番号で結果を再確認してください。':isRelease?'城を手放した結果を同期しています。同じ受付番号で結果を再確認してください。':isCourtEstate?'京都御所の共同普請を同期しています。同じ受付番号で結果を再確認してください。':isGovernance?'政務の結果を同期しています。「結果を確認」から同じ操作を再確認できます。':isRewards?'招集・報酬の結果を同期しています。「前の操作の結果を確認」から同じ受付番号で再確認できます。':isBranch?'支拠点の結果を同期しています。同じ操作を再確認すると元の受付番号で確認します。':isCovert?'派遣部隊の結果を同期しています。通信回復後に同じ操作を再確認してください。兵と資源を二重には消費しません。':isStaff?'共同普請の結果を確認しています。通信回復後に同じ操作を再試行してください。二重には支払いません。':isTrade?'交易の結果を保存先に確認しています。通信回復後に同じ操作を再試行してください。資産を二重には移動しません。':isGuild?'資産の操作結果を保存先に確認しています。通信回復後に同じ操作を再試行してください。二重には移動しません。':(isEvent||isRoaming)?'合戦結果と指令の残数を同期しています。通信回復後に同じ出陣を再確認してください。指令を二重には消費しません。':'前の合戦の結果を保存先に確認しています。通信回復後に出陣を再試行してください。結果の反映を確認してから次の出陣へ進みます。');error.code=isInfrastructure?'INFRASTRUCTURE_RECONCILE_PENDING':isCourtNoble?'COURT_NOBLE_RECONCILE_PENDING':isCourtNegotiation?'COURT_NEGOTIATION_RECONCILE_PENDING':isRelease?'FIELD_RELEASE_RECONCILE_PENDING':isCourtEstate?'COURT_ESTATE_RECONCILE_PENDING':isGovernance?'GOVERNANCE_RECONCILE_PENDING':isRewards?'REWARDS_RECONCILE_PENDING':isBranch?'BRANCH_RECONCILE_PENDING':isStaff?'STAFF_RECONCILE_PENDING':isTrade?'TRADE_RECONCILE_PENDING':isGuild?'GUILD_RECONCILE_PENDING':isEvent?'EVENT_RECONCILE_PENDING':isRoaming?'ROAMING_RECONCILE_PENDING':isCovert?'COVERT_RECONCILE_PENDING':'FIELD_RECONCILE_PENDING';throw error;}
        clearPending();verifyGuild();verifyStaff();const march=window.SengokuTravelUI?.commandMarch(result,pendingRecord.requestId);if(march)window.SengokuTravelUI?.record(march);return isCourtNoble||isCourtNegotiation||isRelease||isRoaming||isCovert||isGovernance||isCourtEstate?{...result,effectiveRequestId:pendingRecord.requestId}:result;
      }catch(error){
        if(isInfrastructure){
          if(received||pendingRecord?.committed)error.retryable=true;
          else if(error.retryable!==true&&['INVALID_INPUT','INFRASTRUCTURE_EDO_REQUIRED','INFRASTRUCTURE_CHANGED','INFRASTRUCTURE_BUILDING','INFRASTRUCTURE_MAX_LEVEL','INFRASTRUCTURE_NOT_BUILT','INFRASTRUCTURE_MAINTENANCE_LIMIT','INFRASTRUCTURE_SHORTAGE','INFRASTRUCTURE_LIMIT','REQUEST_ID_REUSED','LEASE_REQUIRED','REVISION_CONFLICT'].includes(error.code))clearPending();
        }
        if(isHoouCommand){if(received||pendingRecord?.committed)error.retryable=true;else if(error.retryable!==true&&['CLOISTERED_REQUIRED','CLOISTERED_CHANGED','CLOISTERED_NO_TROOPS','CLOISTERED_TAX_EMPTY','CLOISTERED_TAX_PENDING','CLOISTERED_TAX_NOT_FOUND','CLOISTERED_TAX_CLOSED','CLOISTERED_TAX_CHANGED','INSUFFICIENT_ASSETS','PLAYER_NOT_FOUND','INVALID_TARGET','INVALID_INPUT','REQUEST_ID_REUSED'].includes(error.code))clearPending();}
        if(isMuromachiNinja){
          // Once accepted, any later failure is only a reconciliation failure.
          // Retain the original command even if a downstream read reports 4xx.
          if(received||pendingRecord?.committed)error.retryable=true;
          else if(error.retryable!==true&&['INVALID_INPUT','INVALID_TARGET','REQUEST_ID_REUSED','MUROMACHI_REQUIRED','MUROMACHI_TERM_CHANGED','PLAYER_NOT_FOUND','MUROMACHI_TARGET_PROTECTED','MUROMACHI_COURT_TARGET_REQUIRED','MUROMACHI_SAVE_REQUIRED','MUROMACHI_RESOURCE_SHORTAGE','MUROMACHI_CHANGED','MUROMACHI_NINJA_REVIEW_REQUIRED','REVISION_CONFLICT','LEASE_REQUIRED'].includes(error.code))clearPending();
        }
        if(isGovernance&&!received&&!pendingRecord?.committed&&['SHOGUNATE_REQUIRED','GOSANKE_CHANGED','GOVERNANCE_SHOGUN_REQUIRED','INSEI_ONMYOJI_HOLDER_REQUIRED','INSEI_ONMYOJI_CHANGED','INSEI_ONMYOJI_TARGET_CHANGED','INSEI_ONMYOJI_SHORTAGE','INSEI_ONMYOJI_CAP','INSEI_TAX_HOLDER_REQUIRED','INSEI_TAX_CHANGED','INSEI_TAX_QUOTE_CHANGED','INSEI_TAX_CAP','INSEI_TAX_EMPTY','INSEI_HOLDER_REQUIRED','INSEI_CHANGED','INSEI_REFRESH_REQUIRED','INSEI_QUOTE_CHANGED','INSEI_PROGRESS_OVERFLOW','INSEI_RULES_CHANGED','INSEI_RULES_QUOTE_CHANGED','INSEI_RULES_SELECTED','INSEI_RULES_UNRESOLVED','INSEI_DAY_CHANGED','INSEI_POLICY_SELECTED','INSEI_POLICY_LIMIT','INSEI_SHORTAGE','INSEI_CLAIMED','INSEI_REWARD_CAP','INSEI_AUTHORITY_CAP'].includes(error.code)&&error.retryable!==true)clearPending();if(isCourtNoble&&!received&&!pendingRecord?.committed&&['COURT_NOBLE_ACCESS_REQUIRED','COURT_NOBLE_OWNED','COURT_NOBLE_SHORTAGE','COURT_NOBLE_MEMBER_REQUIRED','COURT_NOBLE_ACCESS_CHANGED','COURT_NOBLE_ALREADY_OWNED','COURT_MEMBERSHIP_REQUIRED'].includes(error.code)&&error.retryable!==true)clearPending();if(isCourtEstate&&!received&&!pendingRecord?.committed&&['COURT_ESTATE_REQUIRED','COURT_ESTATE_ACCESS_CHANGED'].includes(error.code)&&error.retryable!==true)clearPending();if(!isMuromachiNinja&&!received&&!pendingRecord?.committed&&(value.route!=='/insei/onmyoji'||['INVALID_INPUT','REQUEST_ID_REUSED'].includes(error.code))&&error.status&&error.status<500&&(!(isCovert||isRoaming||isCourtNegotiation||isRelease||isBranch||isCampaign||isRewards||isGovernance||isCourtEstate||isCourtNoble)||![401,403,408,429].includes(Number(error.status))&&error.retryable!==true&&!['COURT_NEGOTIATION_SYNC_REQUIRED','COURT_NEGOTIATION_IDENTITY_REQUIRED','MARCH_SYNC_REQUIRED','MARCH_IDENTITY_REQUIRED','MARCH_CAMPAIGN_REQUIRED','BRANCH_SYNC_REQUIRED','BRANCH_IDENTITY_REQUIRED','BRANCH_CAMPAIGN_REQUIRED','COVERT_SYNC_REQUIRED','COVERT_IDENTITY_REQUIRED','COVERT_CAMPAIGN_REQUIRED','ROAMING_SYNC_REQUIRED','ROAMING_IDENTITY_REQUIRED','ROAMING_CAMPAIGN_REQUIRED','STALE_IDENTITY'].includes(error.code)))clearPending();if(sent&&String(social.getUser?.()?.id)===String(user.id))try{await sync.refresh();}catch(_){}throw error;}
    }
    let resumePolling;
    try{
      // Drain an existing sync before sending, then keep periodic reads from
      // entering the queue ahead of the recall's already committed response.
      if(isInfrastructure||isEdoCommand||isMuromachiNinja||isTroopDismissal||route==='/branches/recall-all-map-troops'||route==='/branches/transfer-troops')resumePolling=sync.pausePolling?.();
      if(!recoveringNinja&&!priorInfrastructure&&!priorContribution&&!priorMuramasa&&!priorDismissal){const flushed=isEdoCommand?await sync.flushConfirmed():await sync.flush();if(!flushed?.ok||!sync.getStatus().writable)throw Error('最新の進行を同期できませんでした。もう一度お試しください。');}
      verifyIdentity();verifyGuild();verifyStaff();
      if(isAttack||isBranch||isCampaign){
        // Finish older, uncertain attacks before allowing a changed target or
        // force. A different player never replays this identity's operations.
        const keys=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(fieldPrefix))keys.push(key);}if(isAttack)keys.push('sengoku-field-pending-v1');
        const seen=new Set(),pending=keys.map(readPending).filter(record=>{const value=savedOperation(record);if((isCampaign?value?.route!=='/marches/campaign'||value?.payload?.campaignId!==payload?.campaignId:isBranch?!value?.route?.startsWith('/branches/')||value?.payload?.campaignId!==payload?.campaignId:value?.route!=='/field/attack')||JSON.stringify(value)===signature||seen.has(record.requestId))return false;seen.add(record.requestId);return true;}).sort((a,b)=>a.createdAt-b.createdAt);
        for(const record of pending){await performOperation(savedOperation(record),record.requestId);verifyIdentity();}
      }
      if(isMuramasa&&!priorMuramasa&&(!state().hero||window.SengokuHero.health(state().hero,'tokugawa').current!==muramasaReviewedHp))throw Error('育成キャラクターの体力が変わりました。発動内容を確認し直してください。');
      return await performOperation(operation,payload?.requestId);
    }finally{resumePolling?.();fieldActionPending=false;refreshLiveControls();window.SengokuTravelUI?.refresh();queueWorldProgress();}
  }
  async function departCampaign(kind,targetId,tactic,troops,{allowStrategy=false,requestId,sourceCastleId}={}){
    if(!['castle','branch'].includes(kind))return{ok:false,message:'出陣先を確認してください。'};
    if(syncAccess.linked)return requestField('/marches/campaign',{method:'POST',allowStrategy,data:{kind,targetId,tactic,troops,campaignId:state().walking?.campaignId,...(requestId?{requestId}:{}),...(sourceCastleId?{sourceCastleId}:{})}});
    const before=JSON.parse(JSON.stringify(state()));
    const result=kind==='branch'?game.departBranchAttack(targetId,tactic,troops,sourceCastleId):game.departAttack(targetId,tactic,troops,sourceCastleId);
    if(!result.ok)return result;
    if(!save({allowStrategy})){game.state=before;return{ok:false,message:'出陣を保存できなかったため、出発前の状態に戻しました。'};}
    return result;
  }
  let marchStatusPending=false;
  function localMarches(){const covert=state().covert;return[...(game.getMarchStatuses?.()||[game.getMarchStatus?.()].filter(Boolean)),...(state().marchHistory||[]),...(covert?.dispatches||[]),...(covert?.history||[]).filter(r=>r.march&&['resolved','cancelled'].includes(r.status)).map(r=>({...r.march,status:r.status,receipt:r,message:r.status==='cancelled'?(r.message||'派遣を取りやめ、部隊と出陣費用を戻しました。'):r.mode==='station'?'部隊が到着し、常駐を開始しました。':'調査が完了し、部隊は帰還しました。'}))].filter(Boolean);}
  async function requestMarchStatus(){
    if(fieldActionPending||walkingActionPending||strategyActionPending||marchStatusPending)return{ok:false};
    const sync=window.SengokuCloudSync,social=window.SengokuSocial,owner=String(social?.getUser?.()?.id||''),campaign=state().walking?.campaignId;
    if(!syncAccess.linked||!syncAccess.ready||!owner)return{ok:false};
    const result=await social.marchRequest('/marches?deviceId='+encodeURIComponent(sync?.getDevice?.().id||''));
    const current=()=>String(social?.getUser?.()?.id||'')===owner&&state().walking?.campaignId===campaign;
    if(!current())throw Object.assign(Error('領主の進行が切り替わりました。'),{code:'STALE_IDENTITY'});
    if(result.clock)window.SengokuWorldClock?.accept(result.clock);
    if(Number.isSafeInteger(result.revision)&&result.revision>(sync?.getStatus?.().revision??-1)){
      marchStatusPending=true;window.SengokuStrategy?.refreshAccess?.();
      try{const reflected=await sync.refresh();if(!reflected?.ok||!current()||sync.getStatus().revision<result.revision)throw Error('到着結果を同期しています。');}
      finally{marchStatusPending=false;window.SengokuStrategy?.refreshAccess?.();}
    }
    return result;
  }
  function configureTravel(){window.SengokuTravelUI?.configure({
    getContext:()=>({scope:[window.SengokuSocial?.getUser?.()?.id||'local',state().walking?.campaignId||'',roleEpoch].join(':'),started:!startPending,linked:syncAccess.linked,ready:syncAccess.ready&&!syncAccess.rolePending&&!syncAccess.banned}),
    getLocal:localMarches,getElapsedMs:()=>state().worldClock?.elapsedMs??(state().turn*60000+(state().realtime?.elapsed||0)*1000),request:requestMarchStatus,
    onArrival:(march,wasMarching)=>{if(wasMarching&&march.status==='resolved'&&march.battle)playNote(march.battle.won?'victory':'defeat');toast(window.SengokuTravelUI.arrivalMessage(march));renderHeader();refreshLiveControls();window.SengokuStrategy?.refreshAccess?.();},
    onReport:march=>{if(march.kind==='covert'){go('covert');return true;}if(!march.battle)return false;if(march.kind==='castle'){battleResult(march.battle,false,march.occupationReward);return true;}if(march.kind==='branch'){branchBattleResult(march.battle);return true;}if(march.kind==='roaming'&&window.SengokuRoaming?.reportMarkup){modal('野良兵戦の戦果',march.targetName,window.SengokuRoaming.reportMarkup(march.battle),`<button class="button primary" data-action="close">閉じる</button>`,'march-result');return true;}if(['field','rally'].includes(march.kind)&&window.SengokuField?.battleReportHtml){modal('到着後の合戦結果',march.targetName,occupationRewardNotice(march.occupationReward)+window.SengokuField.battleReportHtml(march.battle,String(window.SengokuSocial?.getUser?.()?.id||'')),`<button class="button primary" data-action="close">閉じる</button>`,'march-result');return true;}return false;}
  });}
  function confirmDialog(title,text,confirmLabel){return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='expansion-confirm';dialog.innerHTML=`<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="expansion-actions"><button class="button" value="cancel">戻る</button><button class="button gold" value="confirm">${esc(confirmLabel)}</button></div></form>`;document.body.appendChild(dialog);
    dialog.addEventListener('close',()=>{const accepted=dialog.returnValue==='confirm';dialog.remove();resolve(accepted);},{once:true});dialog.showModal();
  });}
  async function confirmProtectionExit(){
    const social=window.SengokuSocial,initial=social?.getExpansionContext?.();if(!initial?.user)return;
    const protection=await social.expansionRequest('/protection');if(!protection.beginnerActive)return;
    if(!await confirmDialog('初心者保護を解除して出陣しますか？','登録から24時間の初心者保護が終了し、ほかの領主からも攻撃を受けるようになります。解除は取り消せません。','保護を解除して出陣'))throw Error('出陣を見送りました。初心者保護は継続しています。');
    const current=social.getExpansionContext();if(current.playerId!==initial.playerId||current.epoch!==initial.epoch)throw Error('領主が変わりました。もう一度確認してください。');
    await social.expansionRequest('/protection/end',{method:'POST',data:{confirm:true}});
  }
  function getExpansionAccess(){
    const writable=!startPending&&saveEnabled&&canMutate();let reason=syncMessage();
    if(!writable&&!syncAccess.banned&&!syncAccess.rolePending){
      if(!saveEnabled)reason=saveWarning||'保存状態を確認できるまで操作を待機しています。';
      else if(startPending)reason='本拠と保存済みの進行を確認してください。';
      else if(fieldActionPending||walkingActionPending||strategyActionPending)reason='進行中の操作結果を同期しています。完了するまでお待ちください。';
      else if(syncAccess.ready&&syncAccess.writable&&!worldSettlementPending&&!game.getMaintenanceStatus?.()?.hasMore&&!game.getCourtEstateStatus?.()?.hasMore){
        const clock=window.SengokuWorldClock?.snapshot();
        if(syncAccess.linked&&syncAccess.leaseExpiresAt&&Date.parse(syncAccess.leaseExpiresAt)<=Date.now()+1000)reason='この端末の操作権の有効期限を確認しています。端末同期を更新してください。';
        else if(clock&&!clock.ready)reason=clock.message||'共通時刻へ再接続しています。';
        else if(worldCatchingUp||!clockIsApplied())reason='共通時刻までの進行を反映しています。同期後に操作を続けられます。';
      }
    }
    return{...window.SengokuSocial?.getExpansionContext?.(),writable,gameWritable:writable,reason};
  }
  function prepareExpansionAccess(){
    // A successful save can deliver a newer clock before its queued catch-up
    // runs. Settle that accepted sample through the normal guarded path.
    if(saveEnabled&&!startPending&&!document.hidden&&canMutate(true))processWorldClock();
    return getExpansionAccess();
  }
  function requestExpansion(route,options={}){
    const mutation=(options.method||'GET')==='POST'&&(route==='/muromachi/action'&&options.data?.action==='ninja'||/^\/(?:rewards\/login|gacha\/(?:draw|reroll|choose)|progress\/(?:claim|exchange)|shogunate\/governance\/action|infrastructure\/action|insei\/(?:action|rules\/adopt|tax|onmyoji|evil)|court\/(?:estate\/upgrade|nobles\/exchange)|alliance\/(?:rally\/(?:join|launch)|reinforcements\/send|units\/claim|treasury\/claim))$/.test(route));
    return mutation?requestField(route,options):window.SengokuSocial.expansionRequest(route,options);
  }
  function configureProgress(){window.SengokuProgress?.configure({getGame:()=>game,getContext:getExpansionAccess,api:requestExpansion,mutate:fn=>{if(!requireWritable())return{ok:false,message:syncMessage()};const result=fn(game);perform(result,{close:false,quiet:true,sound:null});return result;},navigate:go,notify:toast,openMail:()=>window.SengokuSocial?.open('mail')});}
  function configureRewards(){window.SengokuRewards?.configure({getGame:()=>game,getContext:getExpansionAccess,api:requestExpansion,notify:toast,onReward:()=>playNote('reward')});}
  function refreshRewardsSurfaces(){
    const rewards=window.SengokuRewards;if(!rewards)return;
    for(const node of document.querySelectorAll('[data-login-rewards]'))patchHTML(node,rewards.loginMarkup());
    for(const node of document.querySelectorAll('[data-gacha-pass]'))patchHTML(node,rewards.passMarkup());
    if(activeModal==='gacha-choice'){
      if(activeModalContext?.scope!==gachaScope())closeModal();
      else if(rewards.getState().rewards?.pending)showPendingGacha();
      else closeModal();
    }
    renderHeader();refreshLiveControls();
  }
  function showPendingGacha(){
    const snapshot=window.SengokuRewards?.getState?.(),pending=snapshot?.rewards?.pending,pass=snapshot?.rewards?.rerollPass;
    if(!pending){toast('未確定の招集はありません。');return;}
    const original=game.officer(pending.original.officerId,pending.original.rank),rerolled=pending.rerolled&&game.officer(pending.rerolled.officerId,pending.rerolled.rank);
    if(!original){toast('招集した武将の情報を読み込めませんでした。画面を再読み込みしてください。',true);return;}
    const busy=snapshot.busy||Boolean(snapshot.pendingOperation)||!getExpansionAccess().writable,canReroll=pending.canReroll===true&&!rerolled&&pass?.active&&pass.remainingToday>0;
    const choose=(choice,label,disabled=false)=>`<button class="button ${choice==='original'?'primary':'gold'}" data-action="gacha-choose" data-draw-id="${esc(pending.id)}" data-choice="${choice}" ${busy||disabled?'disabled':''}>${label}</button>`;
    const originalCard=`<section class="gacha-choice-card"><h3>最初の招集</h3>${officerCard(original)}${choose('original','この武将に決める')}</section>`;
    const candidate=rerolled?`<section class="gacha-choice-card"><h3>引き直した招集</h3>${officerCard(rerolled)}${choose('rerolled','こちらの武将に決める',pending.rerolledAvailable===false)}${pending.rerolledAvailable===false?'<p class="rewards-error">購入権利の確認により、この候補は選択できません。最初の武将を選べます。</p>':''}</section>`:`<section class="gacha-choice-card gacha-choice-empty"><b aria-hidden="true">縁</b><h3>もう一度、英傑との出会いを</h3><p class="subtitle">同じ提供割合で1枚を抽選し、最初の武将と比べて選べます。</p><button class="button gold" data-action="gacha-reroll" data-draw-id="${esc(pending.id)}" ${busy||!canReroll?'disabled':''}>${canReroll?'1回引き直す · 追加の勾玉なし':'現在は引き直せません'}</button></section>`;
    modal('招集する武将を選ぶ',`勾玉${num(pending.cost||300)}は支払い済み · 引き直しは本日あと${Number(pass?.remainingToday)||0}回`,`<div class="gacha-choice-grid">${originalCard}${candidate}</div><p class="gacha-choice-disclosure">選んだ1枚だけを獲得します。同一絵巻の勾玉還元も、選択を確定したときに1回だけ行います。引き直しで同じ武将や低いランクが出る場合もあります。確定後は変更できません。</p>${snapshot.error?`<p class="rewards-error" role="status">${esc(snapshot.error)}</p>`:''}`,`<div class="gacha-choice-footer"><p>画面を閉じても結果は残ります。招集画面の「結果を選ぶ」から再開できます。</p>${snapshot.pendingOperation?'<button class="button gold" data-action="rewards-retry">前の操作を確認</button>':''}<button class="button" data-action="close">あとで選ぶ</button></div>`,'gacha-choice',{id:pending.id,scope:gachaScope()});
  }
  function handleRewardResult(result,{cost}={}){
    const receipt=result?.receipt||{};
    if(receipt.kind==='login'||receipt.kind==='login-bonus'||receipt.kind==='login_bonus'||receipt.amount!==undefined&&!receipt.results){
      if(!result.idempotent){playNote('reward');toast(`ログインボーナス：勾玉${num(receipt.amount||0)}を受け取りました。`);}
      return;
    }
    if(result?.rewards?.pending){showPendingGacha();return;}
    if(receipt.results?.length){
      const rows=receipt.results;beginGachaPresentation({ok:true,...receipt,cost:cost??receipt.cost??0,newCount:receipt.newCount??rows.filter(v=>v.isNew).length,newOfficerCount:receipt.newOfficerCount??rows.filter(v=>v.isNewOfficer).length,refund:receipt.refund??rows.reduce((sum,v)=>sum+(Number(v.duplicateRefund)||0),0)});
    }
    window.SengokuPremiumRuntime?.refresh?.();
  }
  async function runRewardAction(action,drawId,choice){
    configureRewards();const controller=window.SengokuRewards;
    if(!controller?.getState().linked){window.SengokuSocial?.open?.('profile');return;}
    if(gachaDrawing||controller.getState().busy)return;
    const pending=controller.getState().rewards?.pending;
    if(['reroll','choose'].includes(action)&&(!pending||pending.id!==drawId)){await controller.refresh({force:true});showPendingGacha();return;}
    if(!getExpansionAccess().writable){toast(syncMessage(),true);return;}
    gachaDrawing=true;refreshLiveControls();
    try{
      if(action==='login'){await controller.refresh({force:true});if(controller.getState().rewards?.login?.claimed){toast('この時間帯のログインボーナスは受取済みです。');return;}}
      const result=await(action==='reroll'?controller.reroll(drawId):action==='choose'?controller.choose(drawId,choice):action==='retry'?controller.retry():controller.claimLogin());
      handleRewardResult(result,{cost:result?.receipt?.kind==='choose'?(pending?.cost||300):undefined});
    }catch(error){playNote('error');toast(error.message||'結果を確認できませんでした。',true);await controller.refresh({force:true});}
    finally{gachaDrawing=false;refreshLiveControls();}
  }
  let primedProgressOwner='',progressPrimePending=false,noticeRecapPending=false,noticeDestination='recap';
  try{noticeRecapPending=['1','mail','letters','world','guild','friends','trade','admin','news','notifications','courtChat','courtAudiences','courtNegotiations','courtReaccession'].includes(new URLSearchParams(window.location.search).get('notice'));if(noticeRecapPending)noticeDestination=new URLSearchParams(window.location.search).get('notice')==='1'?'recap':new URLSearchParams(window.location.search).get('notice');}catch(_){}
  function openPendingRecap(){
    if(!noticeRecapPending||startPending||!syncAccess.ready||syncAccess.rolePending||syncAccess.banned||!getExpansionAccess().user)return;
    const courtNotice=['courtChat','courtAudiences','courtNegotiations','courtReaccession'].includes(noticeDestination);
    if(courtNotice?typeof window.SengokuCourt?.mount!=='function':!['recap','notifications'].includes(noticeDestination)&&typeof window.SengokuSocial?.open!=='function')return;
    if(openExpansion(courtNotice?'court':noticeDestination==='recap'?'progress':noticeDestination==='notifications'?'notifications':'social',noticeDestination)===false)return;
    noticeRecapPending=false;noticeDestination='recap';
    try{const url=new URL(window.location.href);url.searchParams.delete('notice');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}catch(_){}
  }
  async function primeProgress(){
    openPendingRecap();
    const access=getExpansionAccess(),owner=String(access.playerId||'')+':'+(state().walking?.campaignId||'');
    if(!access.user||!access.writable||primedProgressOwner===owner||progressPrimePending)return;
    progressPrimePending=true;configureProgress();try{await window.SengokuProgress?.prime();if(window.SengokuProgress?.getState?.().loaded)primedProgressOwner=owner;}finally{progressPrimePending=false;}
  }
  function openExpansion(kind,tab){closeModal();configureProgress();if(startPending){toast('はじめに本拠を選んでください。',true);return;}
    if(kind==='progress')window.SengokuProgress?.open(tab||'missions');
    if(kind==='tutorial')window.SengokuProgress?.startTutorial();
    if(kind==='alliance')window.SengokuAlliance?.open({tab,getContext:getExpansionAccess,request:(...args)=>window.SengokuSocial.expansionRequest(...args),mutate:(route,data)=>requestExpansion(route,{method:'POST',data}),readField:()=>window.SengokuSocial.fieldRequest('/field?limit=100'),getGame:()=>game,onMessage:toast});
    if(kind==='conquest')window.SengokuConquest?.open({getContext:getExpansionAccess,request:requestExpansion,notify:toast});
    if(kind==='notifications')window.SengokuNotifications?.open({getContext:getExpansionAccess,request:requestExpansion,notify:toast});
    if(kind==='court')return openCourt({notification:tab});
    if(kind==='social'){const social=window.SengokuSocial;if(social?.openNotification)social.openNotification(tab);else social?.open(tab);}
  }
  function spendableAssets(){const s=state();return {gold:s.resources.gold,rice:s.resources.rice,wood:s.resources.wood,stone:s.resources.stone,magatama:s.magatama||0,troops:s.troops||0};}
  function troopTransportCapacity(){return game.troopTransportCapacity();}
  function getEventAccess(){
    const ready=Boolean(!startPending&&saveEnabled&&syncAccess.linked&&syncAccess.ready&&!syncAccess.banned&&!syncAccess.rolePending),writable=ready&&canMutate();
    const message=startPending?'はじめに本拠を選んでください。':!saveEnabled?'端末に進行を保存できる状態を確認してください。':!syncAccess.linked?'交流から領主を登録し、端末同期を確認してください。':fieldActionPending?'合戦と指令の結果を同期しています。':!ready||!writable?syncMessage():state().command<1?'指令不足です。通常の指令回復をお待ちください。':'出陣に指令を1消費します。';
    return {current:state().command,max:game.commandMax(),cost:1,ready,writable,message};
  }
  async function requestEventBattle(route,{method='POST',data:payload}={}){
    if(method!=='POST'||!/^\/events\/ev_[a-f0-9]{32}\/battle$/.test(route))throw Error('期間限定合戦の出陣操作を確認してください。');
    return requestField(route,{method,data:payload});
  }
  async function requestTrade(route,{method='POST',data:payload}={}){
    if(method!=='POST'||!/^\/trades(?:\/tr_[a-f0-9]{32}\/(?:accept|cancel|reject|claim))?$/.test(route))throw Error('交易の操作を確認してください。');
    return requestField(route,{method,data:payload});
  }
  async function upgradeSharedBase(kind,id){
    try{const result=await requestField('/staff/base/upgrade',{method:'POST',data:{kind,id}});if(!result?.idempotent)playNote('build');toast(result.receipt?.queued?`Lv.${result.receipt.targetLevel}への共同増築を予約しました。先の工事から順番に進みます。`:'共同普請の結果を反映しました。共同拠点に自動で共有されます。');}
    catch(error){playNote('error');toast(error.message||'共同普請を確認できませんでした。',true);}
  }
  function getLocalCommander(){const officer=!startPending&&game.officer(state().army[0]);return officer?{officerId:officer.id,name:officer.name,rank:officer.rank,...(officer.deputyExclusive===true?{deputyExclusive:true}:{})}:null;}
  function go(view,{reveal=true,castleId=null}={}){
    if(!['town','facilities','map','field','hero','roaming','covert','court','officers','crests','army','research','council'].includes(view))return;
    interactionEpoch++;closeModal();currentView=view;syncMusic();
    if(view==='map'){selectedCastle=castleId&&game.castle(castleId)?castleId:state().home;mapRegion='all';}
    history.replaceState(history.state,'','#'+view);
    const main=$('#main'),desktop=Boolean(main&&reveal&&document.documentElement.classList.contains('sengoku-desktop-fit'));
    // Reset the existing pane before replacing its content. On desktop, doing
    // this after render forced the browser to lay out the entire new screen
    // synchronously inside the click handler.
    if(main&&reveal&&desktop){main.scrollTop=0;main.scrollLeft=0;window.scrollTo({top:0,left:0,behavior:'instant'});}
    // The pane's content is replaced and its scroll position is reset here or
    // revealed below. Nested patches inside it (icons, live controls, timers)
    // need no scroll anchors of their own; capturing them made every patched
    // icon force a style and layout pass over the whole new screen.
    if(main&&window.SengokuStableDOM?.withScrollSnapshot)window.SengokuStableDOM.withScrollSnapshot({host:main,entries:[]},render);else render();
    if(view==='map')worldMapController?.fit?.(castleId?'selected':'home',false);
    if(!main||!reveal||desktop)return;
    main.scrollTop=0;main.scrollLeft=0;
    if(window.SengokuNavigation?.revealView)window.SengokuNavigation.revealView(view);
    else main.scrollIntoView?.({block:'start',behavior:'instant'});
  }
  function buildingOutput(id){return game.buildingSummary?game.buildingSummary(id):'';}
  function economyNumber(value,kind='net'){
    const amount=Number(value)||0;if(!amount)return '0';
    return (kind==='troopUpkeep'||kind==='facilityUpkeep'||kind==='governorSalary'||kind==='surplusAdjustment'||kind==='repairUpkeep'||amount<0?'−':'+')+num(Math.abs(amount));
  }
  function economyBalanceTitle(key,income){
    return `${resNames[key]}：毎月の差引（見込） ${economyNumber(income[key])}（生産 ${economyNumber(income.gross[key],'gross')}${key==='rice'&&income.rankRiceBonus?`［うち位階 ${income.rankRiceBonus.rankName} +${num(income.rankRiceBonus.percent)}%・${economyNumber(income.rankRiceBonus.amount,'gross')}］`:''}、兵の維持費 ${economyNumber(income.troopUpkeep[key],'troopUpkeep')}、施設・城の維持費 ${economyNumber(income.facilityUpkeep[key],'facilityUpkeep')}、奉行の給与 ${economyNumber(income.governorSalary[key],'governorSalary')}、余剰生産の調整 ${economyNumber(income.surplusAdjustment[key],'surplusAdjustment')}、拠点の修復費見込 ${economyNumber(income.repairUpkeep?.[key],'repairUpkeep')}）`;
  }
  function economyPanel(scope='ledger'){
    const income=game.income(),troops=[['field','本隊'],['hero','育成キャラクターの部隊'],['marching','出陣中'],['castleGarrisons','本拠・所領の守備兵'],['branchGarrisons','支拠点の配置兵'],['retreating','帰還待機'],['covert','忍者・足軽・公家'],['external','外部に配置・預けている兵']],levels=[['townLevels','城下の施設'],['castleLevels','所有する城郭'],['branchLevels','稼働中の支拠点'],['branchFacilityLevels','支拠点の施設']];
    const worldEffects=game.getWorldRuleEffects?.(),worldRevision=game.getCourtEstateStatus?.()?.worldRulesRevision||0;
    const ruleLabels=worldEffects?[...Object.entries(resNames).filter(([key])=>worldEffects.production[key]).map(([key,label])=>`${label}生産 ${worldEffects.production[key]>0?'+':''}${worldEffects.production[key]}%`),...(worldEffects.constructionCostPercent?[`普請・研究費 ${worldEffects.constructionCostPercent>0?'+':''}${worldEffects.constructionCostPercent}%`]:[]),...(worldEffects.recruitCostPercent?[`募兵費 ${worldEffects.recruitCostPercent>0?'+':''}${worldEffects.recruitCostPercent}%`]:[])]:[];
    const worldNotice=worldRevision?`<div class="notice economy-world-rules"><strong>院政の法令 · 自分の全拠点</strong><p>${esc(ruleLabels.join(' ／ ')||'現在、天下令による補正はありません。')}</p><button type="button" class="text-link" data-action="insei-rules">院政AIで法令を確認</button></div>`:'';
    return `<section class="panel economy-panel ${scope==='army'?'economy-panel-compact':''}" data-economy-panel="${scope}" aria-labelledby="economy-title-${scope}"><div class="panel-heading"><h2 id="economy-title-${scope}">毎月の収支</h2>${icon('scroll')}</div>${worldNotice}<p class="economy-note" data-muromachi-production ${income.muromachiProductionMultiplier===1?'hidden':''}>${income.muromachiProductionMultiplier===1.5?'室町殿の儀式：室町殿の生産量1.5倍':income.muromachiProductionMultiplier===.5?'上皇の院令：武士の生産量50%':''}</p><div class="economy-total"><span>維持費の対象となる兵</span><strong><span data-economy-total>${num(income.totalTroops)}</span><small>人</small></strong></div><div class="economy-resources">${Object.entries(resNames).map(([key,label])=>`<article class="economy-resource" data-stable-key="economy-${scope}-${key}"${scope==='details'?` id="economy-resource-${key}" data-economy-resource-panel="${key}" role="tabpanel" aria-labelledby="economy-tab-${key}" tabindex="0"`:''}><h3>${icon(resIcons[key],key)}${label}</h3><dl>${[['gross','生産'],['troopUpkeep','兵の維持費'],['facilityUpkeep','施設・城の維持費'],['governorSalary','奉行の給与'],['surplusAdjustment','余剰生産の調整'],['repairUpkeep','拠点の修復費（見込）'],['net','差引（見込）']].map(([kind,title])=>`<div class="economy-row ${kind==='net'?'economy-net':''}"><dt>${title}</dt><dd data-economy-rate="${kind}" data-economy-resource="${key}" class="${kind==='net'&&income.net[key]<0?'is-negative':''}">${economyNumber(income[kind][key],kind)}</dd></div>${key==='rice'&&kind==='gross'?`<div class="economy-row economy-rank-rice"><dt>うち位階加算 <span data-rank-rice-bonus="percent">+${num(income.rankRiceBonus.percent)}%</span></dt><dd data-rank-rice-bonus="amount">${economyNumber(income.rankRiceBonus.amount,'gross')}</dd></div>`:''}`).join('')}</dl></article>`).join('')}</div><details class="economy-details"><summary>位階加算・維持費・給与の内訳</summary><h3>位階と兵糧</h3><p><span data-rank-rice-bonus="rankName">${esc(income.rankRiceBonus.rankName)}</span>では施設などの兵糧生産に<span data-rank-rice-bonus="percent">+${num(income.rankRiceBonus.percent)}%</span>を加算。上の「生産」に含まれている、維持費と余剰生産の調整前の値です。位階に追従し、備蓄・報酬には加算しません。</p><h3>奉行の給与</h3><dl class="economy-breakdown"><div><dt>任命中の奉行</dt><dd><span data-economy-governors>${num(income.governorCount)}</span>人</dd></div><div><dt>1人の月給</dt><dd>金銭 ${num(data.maintenance.governorMonthlyGold)}</dd></div></dl><p>建設済み施設の奉行に、在任時間に応じて金銭を支払います。解除・軍団への異動後は、その武将の給与はかかりません。</p><h3>現在の兵数</h3><dl class="economy-breakdown">${troops.map(([key,label])=>`<div><dt>${label}</dt><dd><span data-economy-troops="${key}">${num(income.troopBreakdown[key])}</span>人</dd></div>`).join('')}</dl><h3>維持している完成レベル</h3><dl class="economy-breakdown">${levels.map(([key,label])=>`<div><dt>${label}</dt><dd>計 <span data-economy-levels="${key}">${num(income.facilityLevels[key])}</span></dd></div>`).join('')}<div><dt>完成レベルの合計</dt><dd><span data-economy-levels="totalLevels">${num(income.facilityLevels.totalLevels)}</span></dd></div></dl><p>施設・城の完成レベルと所有する城の数に応じた維持費です。未完成の普請・予約分は含みません。</p></details>${scope==='details'?'<details class="economy-rules"><summary>収支・自動減兵・修復の仕組み</summary>':''}<p class="economy-note">維持費・給与を引いた後の余剰が大きいほど、増える資産を緩やかに調整します。増産分の少なくとも${num(game.constructor.economyRules.surplusMarginalRetention*100)}%を残す計算により、大きな領国でも施設強化の効果が続きます（端数切り捨て）。少額の収入・赤字・現在の備蓄・報酬は、この調整で減りません。差引は現在の生産・維持費と、次回の修復費を含めた見込みです。</p><p class="economy-note">所持兵糧が残っている間は、兵糧収支が赤字でも備蓄を消費して兵を維持します。ゲーム内の月替わりに1回、所持兵糧が0で兵糧収支が赤字の場合、または金銭収支が赤字の場合に、手持ちの兵、育成キャラクターの配属兵、本拠を優先した城の守備兵、支拠点の兵の順で必要な人数だけ減らします。画面を閉じていた間も各月の残高で判定します。月の途中では自動減兵せず、施設維持費は変わりません。</p><p class="economy-note">自領の城と稼働中の支拠点は、月替わりに最大耐久の10%まで修復します。回復100につき木材5・石材4を使い、修復した分だけ支払います。月途中の損傷は経過時間で按分し、資材が不足する場合は各拠点の必要量に応じて回復を配分します。満タン・未完成・陥落中の拠点には日常の修復費はかかりません。陥落した支拠点の復旧工事は、開始時の見積額で精算します。</p><p class="economy-note">1倍速では60秒で1か月。生産・維持費・奉行の給与は経過時間に応じて反映し、残高は0未満になりません。勾玉・威信は維持費の対象外です。</p>${scope==='details'?'</details>':''}</section>`;
  }
  function refreshEconomyPanels(income){
    const nodes=selector=>window.SengokuLiveDOM?.nodes?.(selector)||document.querySelectorAll(selector);
    for(const node of nodes('[data-rank-rice-bonus]')){
      if(node.closest?.('[hidden],[inert],dialog:not([open])'))continue;
      const field=node.dataset.rankRiceBonus,bonus=income.rankRiceBonus,value=bonus?.[field],text=field==='percent'?`+${num(value)}%`:field==='amount'?economyNumber(value,'gross'):String(value||'無位');
      if(node.textContent!==text)node.textContent=text;
    }
    const panels=nodes('[data-economy-panel]');if(!panels.length)return;
    for(const panel of panels){
      if(panel.closest?.('[hidden],[inert],dialog:not([open])'))continue;
      for(const node of panel.querySelectorAll('[data-muromachi-production]')){
        const factor=income.muromachiProductionMultiplier??1,text=factor===1.5?'室町殿の儀式：室町殿の生産量1.5倍':factor===.5?'上皇の院令：武士の生産量50%':'';
        if(node.textContent!==text)node.textContent=text;
        node.hidden=!text;
      }
      for(const node of panel.querySelectorAll('[data-economy-rate]')){
        const kind=node.dataset.economyRate,value=income[kind][node.dataset.economyResource],text=economyNumber(value,kind);
        if(node.textContent!==text)node.textContent=text;
        node.classList.toggle('is-negative',kind==='net'&&value<0);
      }
      for(const node of panel.querySelectorAll('[data-economy-total],[data-economy-governors],[data-economy-troops],[data-economy-levels]')){
        const value=node.hasAttribute('data-economy-total')?income.totalTroops:node.hasAttribute('data-economy-governors')?income.governorCount:node.hasAttribute('data-economy-troops')?income.troopBreakdown[node.dataset.economyTroops]:income.facilityLevels[node.dataset.economyLevels],text=num(value);
        if(node.textContent!==text)node.textContent=text;
      }
    }
  }
  function economyDetailsModal(resource='gold'){
    const key=Object.hasOwn(resNames,resource)?resource:'gold';
    const tabs=`<nav class="economy-resource-tabs" role="tablist" aria-label="資源ごとの収支">${Object.entries(resNames).map(([id,label])=>`<button type="button" role="tab" id="economy-tab-${id}" data-action="economy-resource" data-economy-resource-tab="${id}" data-resource="${id}" aria-selected="${key===id}" aria-controls="economy-resource-${id}" tabindex="${key===id?'0':'-1'}">${icon(resIcons[id])}<span>${label}</span></button>`).join('')}</nav>`;
    modal('毎月の収支','生産・兵の維持費・奉行の給与・修復費をまとめて確認。',`<div class="economy-details-view" data-resource="${key}"><div class="economy-details-intro"><span>${icon('scroll')}</span><p>資源を選ぶと、その内訳を確認できます。<br>数値は現在の編成・施設から計算した見込みです。</p></div>${tabs}${economyPanel('details')}</div>`,`<button class="button" data-view="facilities">${icon('castle')}生産施設を見直す</button><button class="button" data-view="army">${icon('users')}軍団を見直す</button><button class="button primary" data-action="close">閉じる</button>`,'economy-details',{resource:key});
    selectEconomyResource(key);
  }
  function selectEconomyResource(resource,focus=false){
    if(activeModal!=='economy-details'||!Object.hasOwn(resNames,resource))return;
    const view=$('#modal .economy-details-view');if(!view)return;
    view.dataset.resource=resource;activeModalContext.resource=resource;
    for(const tab of view.querySelectorAll('[data-economy-resource-tab]')){
      const selected=tab.dataset.economyResourceTab===resource;
      tab.setAttribute('aria-selected',String(selected));tab.setAttribute('tabindex',selected?'0':'-1');
      if(selected&&focus)tab.focus({preventScroll:true});
    }
    for(const panel of view.querySelectorAll('[data-economy-resource-panel]')){
      const selected=panel.dataset.economyResourcePanel===resource;
      panel.hidden=!selected;if(selected)panel.removeAttribute('inert');else panel.setAttribute('inert','');
    }
  }
  function economyResourceKeydown(event){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    const tab=event.target.closest?.('[data-economy-resource-tab]');if(!tab)return;
    const keys=Object.keys(resNames),index=keys.indexOf(tab.dataset.economyResourceTab);
    const next=event.key==='ArrowRight'?keys[(index+1)%keys.length]:event.key==='ArrowLeft'?keys[(index+keys.length-1)%keys.length]:event.key==='Home'?keys[0]:event.key==='End'?keys.at(-1):null;
    if(!next)return;event.preventDefault();selectEconomyResource(next,true);
  }

  function facilityMaintenanceHtml(id,level,nextLevel=null){
    const current=game.facilityUpkeep(id,level),next=nextLevel===null?null:game.facilityUpkeep(id,nextLevel);
    return `<section class="facility-maintenance" aria-label="施設の毎月の維持費"><h3>毎月の維持費</h3><table><thead><tr><th scope="col">資源</th><th scope="col">現在 Lv.${level}</th>${next?`<th scope="col">Lv.${nextLevel}完成後</th>`:''}</tr></thead><tbody>${Object.entries(resNames).map(([key,label])=>`<tr data-maintenance-resource="${key}"><th scope="row">${label}</th><td data-maintenance-current>${num(current[key])}</td>${next?`<td data-maintenance-next>${num(next[key])}</td>`:''}</tr>`).join('')}</tbody></table><p>維持費は完成した段階にだけかかります。${next?'右列は次に手配する段階が完成したときの月額です。':''}普請の着手時に支払う資源とは別に、経過時間に応じて差し引きます。</p></section>`;
  }
  function buildingCard(b,view){
    const lv=view?.levels?.[b.id]??game.buildingLevel?.(b.id)??state().buildings[b.id]??0,job=currentJob('building',b.id,undefined,undefined,view?.jobs),max=game.buildingMax(b.id),unlock=game.buildingUnlock?.(b.id)||{ok:true};
    return `<button class="building-card ${!unlock.ok?'locked-building':''}" data-category="${esc(b.category)}" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">${window.SengokuArt?.facility(b.id,'building-art',lv||1)||''}${job?`<span class="job-label">${job.shared?'共同普請':'普請中'}</span>`:''}<div class="building-top"><span class="building-symbol">${icon(b.icon)}</span><span class="building-level">${lv?`Lv.${lv}${Number.isFinite(max)?'/'+max:' · 上限なし'}`:'未建設'}</span></div><h3>${esc(b.name)}</h3><p>${!unlock.ok?`天守 Lv.${unlock.requiredLevel}で解放`:esc(buildingOutput(b.id))}</p>${facilityGovernorLabel(b.id,lv)}${window.SengokuFacilityRadar?.fromGame(game,b,{level:lv,maximum:max,job,jobKey})||''}${job?`<small class="building-job-clock" data-job-clock="${jobKey(job)}">${esc(jobClockText(job))}</small>`:''}</button>`;
  }
  const categoryNames={gold:'商業',rice:'農業・兵糧',wood:'林業・木材',stone:'鉱業・石材',military:'軍備',defense:'城郭・防衛',research:'学問・技術',diplomacy:'統治・外交'};
  function governorAssignmentStatus(buildings=game.buildingCatalog?.()||data.buildings,levels){
    const s=state(),reserved=(s.branches||[]).filter(branch=>branch.level<1||branch.fallen||branch.retreating||!game.canOwnCastle(branch.parentCastleId)||s.castles[branch.parentCastleId]?.owner!==s.clan),army=new Set([...s.army,...reserved.flatMap(branch=>branch.commanders||[])]),facilities=buildings.filter(b=>(levels?.[b.id]??game.buildingLevel?.(b.id)??s.buildings[b.id]??0)>0);
    return{facilityCount:facilities.length,candidateCount:new Set(s.officers.filter(id=>!army.has(id))).size,assignedCount:facilities.filter(b=>Boolean(s.governors[b.id])).length};
  }
  function governorAssignmentEntry(view){
    const status=governorAssignmentStatus(view?.buildings,view?.levels),payroll=game.governorPayroll(),unavailable=branchBookingPending||!saveEnabled||!status.facilityCount||!status.candidateCount||game.isStaff&&!staffConstructionReady();
    const hint=!status.facilityCount?'施設を建設すると奉行を配置できます。':!status.candidateCount?'本隊以外に配置できる家臣を迎えると利用できます。':game.isStaff&&!staffConstructionReady()?'共同拠点の成長を確認しています。':'本隊を維持し、配置済みの支拠点軍団も見直してから奉行を配置します。';
    return `<section class="governor-assignment-panel" aria-label="奉行のお任せ配置"><div class="governor-assignment-copy"><h3>${icon('users')}奉行のお任せ配置</h3><p>支拠点の軍団を優先して再編成し、残った武将を政治と特技に応じて配置します。給与後の金銭収支を見て、任命する人数を調整します。</p><small>${esc(hint)}</small></div><div class="governor-assignment-actions"><span>奉行 <b>${status.assignedCount} / ${status.facilityCount}</b>施設 · 候補 ${status.candidateCount}名</span><span>給与：金銭 <b>${num(payroll.gold)}</b> / 月（1人 ${num(payroll.perOfficer)}）</span><button type="button" class="button gold" data-action="auto-governors" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" ${unavailable?'disabled':''}>${icon('users')}奉行をお任せ配置</button></div></section>`;
  }
  function facilityGovernorLabel(id,level=game.buildingLevel?.(id)??state().buildings[id]??0){
    if(!(level>0))return '';
    const officer=game.officer(state().governors[id]);
    return `<small class="facility-governor">${icon('users')}<span>奉行：${officer?`${esc(officer.name)} <b class="rank-${esc(officer.rank)}">${esc(officer.rank)}</b>`:'未任命'}</span></small>`;
  }
  function governorAssignmentResult(result){
    const percent=bonus=>Number(((Number(bonus||1)-1)*100).toFixed(2)).toLocaleString('ja-JP');
    const rows=result.assignments.map(item=>{
      const building=data.buildings.find(b=>b.id===item.buildingId),officer=game.officer(item.officerId),previous=game.officer(item.previousOfficerId),changed=item.officerId!==item.previousOfficerId;
      if(!building)return '';
      return `<li class="governor-result-row ${changed?'is-changed':''}"><div><b>${esc(building.name)}</b><small>Lv.${game.buildingLevel?.(building.id)??state().buildings[building.id]??0} · ${esc(categoryNames[building.category]||'城下町')}</small></div><div>${officer?`<strong><span class="rank-${esc(officer.rank)}">${esc(officer.rank)}</span> ${esc(officer.name)}</strong><small>政治 ${officer.politics} · 奉行補正 +${percent(item.bonus)}%</small>`:'<strong class="governor-vacant">未任命</strong>'}${changed&&previous?`<small>前の奉行：${esc(previous.name)}</small>`:''}</div></li>`;
    }).join('');
    modal(result.changed||result.changedCount||result.branchAssignedCount?'武将をお任せ配置しました':'現在の配置を維持しました','本隊を維持し、支拠点の軍団、施設の奉行の順に配置',`<div class="governor-result-summary"><div><span>配置</span><b>${result.assignedCount} / ${result.facilityCount}<small>施設</small></b></div><div><span>変更</span><b>${result.changedCount}<small>施設</small></b></div><div><span>未任命</span><b>${result.vacantCount}<small>施設</small></b></div></div><p class="subtitle">所持する最高ランクの政治・特技による補正を比較し、給与後の金銭収支も考慮しています。同じ効果なら現在の配置を優先します。任命時の指令・金銭は不要です。任命中は1人につき月額${num(data.maintenance.governorMonthlyGold)}の金銭を在任時間に応じて支払います。現在の給与総額は金銭${num(game.governorPayroll().gold)}／月です。</p>${result.budgetLimitedCount?`<p class="notice">給与による赤字を抑えるため、${num(result.budgetLimitedCount)}施設は任命を見送りました。配置後の金銭差引は${economyNumber(result.projectedNetGold)}／月です。各施設から手動で任命することもできます。</p>`:''}${(result.staffingVacantCount??result.vacantCount)?'<p class="notice">家臣が足りない施設は未任命です。登用・招集後に、もう一度お任せ配置できます。</p>':''}${(result.branchChangedCount??result.branchAssignedCount)?`<p class="notice">支拠点の軍団を見直し、${num(result.branchChangedCount??result.branchAssignedCount)}枠を変更しました。${result.branchReplacedCount?`うち${num(result.branchReplacedCount)}名は配置済みの武将との入れ替えです。`:""}奉行から異動した武将は元の施設の配置を解除しています。</p>`:''}<ul class="governor-result-list">${rows}</ul>`,`<button class="button" data-view="facilities">全施設を確認</button><button class="button gold" data-action="close">閉じる</button>`,'governor-result');
  }
  async function autoAssignGovernors(){
    if(branchBookingPending||!requireWritable())return;
    if(!saveEnabled){toast('保存できる状態を確認してから武将を配置してください。',true);return;}
    if(game.isStaff&&!staffConstructionReady()){toast('共同拠点の最新の成長を確認してから配置してください。',true);return;}
    branchBookingPending=true;refreshLiveControls();
    try{
      const response=await requestBranches('/branches/auto-assign-officers',{method:'POST',data:{branchId:'all',...(game.canManageRetainedDomestic?.()?{domesticBaseId:game.domesticBaseId()}: {})}}),result=response?.result||response;
      if(!response?.ok||!result?.ok)throw Error(result?.message||response?.message||'武将を配置できませんでした。');
      preserveInteraction($('#main'),render);refreshActiveModal();if(!response.idempotent)playNote(result.changed||result.changedCount||result.branchAssignedCount?'assign':'confirm');governorAssignmentResult(result);
    }catch(error){playNote('error');toast(error.message||'武将の配置結果を確認してください。',true);}
    finally{branchBookingPending=false;refreshLiveControls();}
  }
  function saveFacilityPreferences(){try{window.SengokuManagement.savePreferences(localStorage,{query:facilityQuery,category:facilityCategory,state:facilityState,sort:facilitySort,layout:facilityLayout},Object.keys(categoryNames));}catch(_){/* Display preferences never block play when storage access is denied. */}}
  function facilityPlannerTools(){
    const buildings=game.buildingCatalog?.()||data.buildings;
    const jobs=constructionJobs().filter(job=>job.kind!=='research'&&Boolean(job.shared)===Boolean(game.isStaff)),active=constructionCount(Boolean(game.isStaff));
    return `<section class="facility-planner" aria-label="普請の計画"><div class="facility-planner-overview"><div><span>${game.isStaff?'共同普請':'普請'}の使用枠</span><strong>${active}<small> / ${game.constructionSlots()} 件</small></strong></div><div><span>建設済み</span><strong>${buildings.filter(b=>(game.buildingLevel?.(b.id)??state().buildings[b.id]??0)>0).length}<small> / ${buildings.length} 施設</small></strong></div><button type="button" class="button" data-action="command-activity" data-filter="construction">${icon('calendar')}行動予定表</button></div><div class="facility-planner-tools"><label for="facility-sort">並べ替え<select id="facility-sort" class="select">${[['default','標準の順'],['level-asc','レベルが低い順'],['level-desc','レベルが高い順'],['cost','必要金銭が少ない順'],['name','名前順']].map(([key,label])=>`<option value="${key}"${facilitySort===key?' selected':''}>${label}</option>`).join('')}</select></label><div class="facility-layout-switch" role="group" aria-label="施設一覧の表示形式">${[['cards','絵札'],['list','一覧']].map(([key,label])=>`<button type="button" class="button${facilityLayout===key?' active':''}" data-action="facility-layout" data-id="${key}" aria-pressed="${facilityLayout===key}">${icon(key==='cards'?'castle':'scroll')}${label}</button>`).join('')}</div><span class="facility-planner-note">表示と検索条件をこの端末に保存</span></div></section>`;
  }
  function facilitiesResults(){
    const buildings=game.buildingCatalog?.()||data.buildings;
    const filtered=facilityCategory!=='all'||facilityQuery||facilityState!=='all';
    const model=window.SengokuManagement,rows=model.facilityRows(game,game.buildingCatalog?.()||data.buildings),list=model.filterFacilities(rows,{query:facilityQuery,category:facilityCategory,state:facilityState,sort:facilitySort,layout:facilityLayout},catalogMatches,categoryNames);
    const pageSize=facilityLayout==='list'?16:6,pages=Math.max(1,Math.ceil(list.length/pageSize));facilityPage=Math.max(1,Math.min(facilityPage,pages));
    const notes={available:'天守の条件を満たした、普請中以外の施設です。資源・指令・空き枠は詳細で確認できます。',affordable:'普請中を除き、表示時点で次の増築に必要な資源が揃った施設です。指令・普請の空き枠は詳細で確認します。',vacant:'建設済みで奉行を任命していない施設です。奉行の給与は1人につき金銭50／月です。'};
    return `${catalogChips('facility',facilityState,[['all','すべて'],['available','強化候補'],['affordable','資源充足'],['unbuilt','未建設'],['working','普請中'],['vacant','奉行未任命'],['complete','完成']])}<div class="catalog-result-summary"><p role="status"><strong>${list.length}</strong> / ${buildings.length}施設 · ${facilityPage} / ${pages}頁</p><button type="button" class="text-link" data-action="catalog-reset" data-kind="facility"${filtered?'':' disabled'}>条件をリセット</button></div>${notes[facilityState]?`<p class="catalog-filter-note">${notes[facilityState]}${facilityState==='affordable'?'<button type="button" class="text-link" data-action="facility-refresh">最新の資源で更新</button>':''}</p>`:''}<div class="facility-catalog${facilityLayout==='list'?' facility-catalog-list':''}">${list.slice((facilityPage-1)*pageSize,facilityPage*pageSize).map(row=>{
      const {building:b,level,maximum,job:j,unlock:u,cost,status}=row;
      const statusLabel={complete:'最高段階',working:'普請中',locked:'解放待ち',shortage:'資源不足',funded:'資源充足'}[status];
      return `<section class="facility-entry" data-stable-key="facility-${esc(b.id)}" data-category="${esc(b.category)}" data-facility-entry="${b.id}">${window.SengokuArt?.facility(b.id,'facility-art',level||1)||''}<div class="facility-entry-heading"><span class="building-symbol">${icon(b.icon)}</span><div><small>${categoryNames[b.category]||'城下町'}</small><h3>${esc(b.name)}</h3></div><span class="facility-seal">${level?`<b>${level}</b><small>${Number.isFinite(maximum)?'/ '+maximum:'上限なし'}</small>`:'<small>未建設</small>'}</span></div>${window.SengokuFacilityRadar?.fromGame(game,b,{level,maximum,job:j,jobKey,layout:'ledger'})||''}<p class="facility-description">${esc(b.description)}</p><div class="facility-effect">${esc(level>0&&(game.isEdoDomestic?.()||game.isImperialDomestic?.())?game.buildingSummary(b.id):b.effectText||b.output)}</div><div class="facility-management-meta">${facilityGovernorLabel(b.id,level)}<span class="facility-readiness" data-facility-status="${status}"${status==='shortage'||status==='funded'?' data-facility-funding':''}>${statusLabel}</span></div>${j?`<div class="notice">Lv.${j.targetLevel}へ${j.shared?'共同普請':'普請'}中 · <span data-job-clock="${jobKey(j)}">${esc(jobClockText(j))}</span>${sharedJobAttribution(j)}</div><div class="progress"><i data-job-progress="${jobKey(j)}" style="width:${j.queued?0:game.constructionProgress(j)}%"></i></div><button class="button gold full" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">${buildingTailLevel(b.id)<maximum?'次の増築を予約':'増築の予定を確認'}</button>`:level>=maximum?`<div class="notice">最高段階に到達</div><button class="button full" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">施設・奉行を確認</button>`:`${costHtml(cost)}<button class="button ${u.ok?'gold':''} full" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">${u.ok?(level?'増築・奉行を管理':'建設する'):esc(u.reason||`天守Lv.${u.requiredLevel}で解放`)}</button>`}</section>`;
    }).join('')||'<div class="empty catalog-empty"><p>条件に合う施設はありません。</p><button type="button" class="button" data-action="catalog-reset" data-kind="facility">すべての施設を表示</button></div>'}</div>${pageControls('facility-page',facilityPage,pages)}`;
  }
  function renderFacilities(){
    syncDomesticResidence();
    const sento=game.isSentoDomestic?.()??game.isSento,muromachi=game.isSecondaryOperator===true,retained=game.isSento&&!sento;
    const buildings=game.buildingCatalog?.()||data.buildings,maximum=game.buildingMax(),edo=game.isEdoDomestic?.();
    if(facilityCategory!=='all'&&!buildings.some(row=>row.category===facilityCategory))facilityCategory='all';
    return heading(muromachi?'室町殿の普請帳':sento?'仙洞御所の普請帳':retained?'鹿児島城の普請帳':'城下普請帳',muromachi?'室町殿の施設':sento?'仙洞御所の施設':'内政・普請',edo?`天守を含む全${buildings.length}施設がLv.${maximum}（MAX）です。施設を選ぶと、現在の生産量・効果と奉行を確認できます。`:`${buildings.length}種類の施設を、各Lv.${maximum}まで育てられます。`)+`${retainedResidenceMarkup(game.domesticBaseId?.()||state().home)}${retained?'<div class="notice retained-domestic-note"><strong>鹿児島城の内政</strong><p>64施設の育成と普請を行えます。仙洞御所の12施設は別に育ち、施設の効果は高い方を領国に適用します。</p></div>':''}${sento?'<div class="notice sento-development-note"><strong>本人専用の独立拠点・仙洞御所</strong><p>十二の施設と城郭はすべてMAXのLv.200まで整備されています。施設と育成記録は本人専用です。京都御所から継承する強化は別の特典として、領国の能力に引き続き適用します。</p></div>':''}${game.isStaff?`<div class="notice staff-base-note"><span role="status">${staffConstructionReady()?'京都御所の共同普請。着手者の資源・指令1回を使用。':'京都御所の共同拠点を確認中です。確認後に共同普請できます。'}</span> <button type="button" class="text-link" data-action="staff-base-detail">共同拠点の詳細</button></div>`:''}<div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="facility-search" type="search" maxlength="80" autocomplete="off" placeholder="施設名・効果を検索" value="${esc(facilityQuery)}" aria-label="施設を検索"><button type="button" class="button input-list-button" data-action="catalog-input-list" data-kind="facility" data-input-id="facility-search" aria-label="施設一覧から検索候補を選ぶ">一覧</button></div><select id="facility-category" class="select" aria-label="施設の分類"><option value="all">すべての施設</option>${Object.entries(categoryNames).filter(([k])=>buildings.some(row=>row.category===k)).map(([k,n])=>`<option value="${k}" ${facilityCategory===k?'selected':''}>${n}</option>`).join('')}</select><button type="button" class="button" data-action="level-guide" data-id="${game.domesticBaseId?.()||state().home}">${icon('book')}レベル上げガイド</button><button class="button" data-view="town">${icon('castle')}城下町に戻る</button></div>${facilityPlannerTools()}<div id="facility-results">${facilitiesResults()}</div><section class="facility-ledger-support" aria-label="普請を支える領国情報"><details id="facility-economy-support" class="economy-details facility-support-details"><summary>毎月の収支・維持費を確認</summary>${economyPanel('facilities')}</details><details id="facility-governor-support" class="economy-details facility-support-details"><summary>奉行をまとめて配置</summary>${governorAssignmentEntry()}</details><details id="facility-rules-support" class="economy-details facility-support-details"><summary>普請の上限・共同拠点のルール</summary>${staffBaseNotice()}<div class="notice">施設と城郭を合わせて同時に${game.constructionSlots()}件まで普請できます。全施設の上限はLv.${maximum}です。奉行に任命した家臣の能力・特技も効果に影響します。</div></details></section>`;
  }

  function logText(text){
    // Match complete legacy system records; keep saves and unrelated text intact.
    const value=String(text??'').replace(/第[0-9０-９]+周[\s·・]*/g,'')
      .replace(/^(鹿児島城への攻撃に勝利。)城は占領せず、(金銭\d+・兵糧\d+を受け取りました。)$/,'$1$2')
      .replace(/^((?:江戸城|二条城|大坂城|名古屋城)・[北東南西]支拠点が.+の攻撃を(?:受けて陥落|撃退)しました。)親拠点の領有・守備兵・資源は維持しています。$/,'$1')
      .replace(/^(.+の襲撃を受け、兵\d+人を失いました。)(?:本拠|拠点)の領有は継続しています。$/,'$1');
    const clash=/^(.+)(?:(が(?:江戸城|京都御所|鹿児島城)へ侵攻。)城の領有と守備資産を維持しました。|(の攻撃で(?:江戸城|二条城|大坂城|名古屋城)・[北東南西]支拠点が陥落)。親拠点の領有と守備資産は維持しました。)$/.exec(value);
    if(clash&&(['在地衆',data.adminClan?.name,data.staffClan?.name].includes(clash[1])||data.clans.some(clan=>clan.name===clash[1])||data.castles.some(castle=>castle.clan===clash[1])))return clash[1]+(clash[2]?clash[2]+'守備隊が応戦しました。':clash[3]+'しました。');
    return value;
  }
  function logItems(count=3){return state().log.slice(0,count).map(l=>`<div class="activity-item"><i class="dot ${l.kind==='battle'?'battle':l.kind==='build'?'building':''}"></i><div><p>${esc(logText(l.text))}</p><small>${shortDate(l.turn)}</small></div></div>`).join('');}
  function toggleTownFacilities(node,legend=false){
    const buildings=game.buildingCatalog?.()||data.buildings;
    const prefix=legend?'town-legend':'town-facilities',preference=legend?'townLegendExpanded':'townFacilitiesExpanded';
    const grid=$(legend?'#town-legend-grid':'#town-buildings-grid');if(currentView!=='town'||!grid||buildings.length<=8)return;
    interactionEpoch++;
    const expanded=settings[preference]!==true,collapsedCount=Math.min(8,buildings.length);
    settings[preference]=expanded;safeSettings();
    const jobs=constructionJobs(),levels=Object.fromEntries(buildings.map(b=>[b.id,game.buildingLevel?.(b.id)??state().buildings[b.id]??0])),view={buildings,levels,jobs};
    patchHTML(grid,(expanded?buildings:buildings.slice(0,collapsedCount)).map(legend?b=>`<button class="town-facility-button" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">${icon(b.icon)}<span>${esc(b.name)}</span><small>Lv.${levels[b.id]}</small>${window.SengokuFacilityRadar?.fromGame(game,b,{level:levels[b.id],job:currentJob('building',b.id,undefined,undefined,jobs),jobKey,layout:'compact'})||''}</button>`:b=>buildingCard(b,view)).join(''));
    const count=$(legend?'#town-legend-count':'#town-facility-count');if(count)count.textContent=`${expanded?buildings.length:collapsedCount} / ${buildings.length}施設を表示中`;
    for(const button of document.querySelectorAll(`[data-action="${legend?'toggle-town-legend':'toggle-town-facilities'}"]`)){
      button.setAttribute('aria-expanded',String(expanded));
      patchHTML(button,icon(expanded?'minus':'plus')+`<span>${expanded?`折りたたむ（${collapsedCount}施設表示）`:`すべて表示（全${buildings.length}施設）`}</span>`);
      button.hidden=button.id===prefix+'-toggle-bottom'&&!expanded;
    }
    refreshLiveControls();refreshJobTimers();window.SengokuDesktopFit?.refresh();
    if(!expanded&&node.id===prefix+'-toggle-bottom'){
      const top=$('#'+prefix+'-toggle');top?.focus({preventScroll:true});top?.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
  function homeCastleUpgradeHint(id){
    const s=state(),c=game.castle(id),shared=game.isStaff&&id===staffBaseId;
    if(!c||c.owner!==s.clan||game.canOwnCastle?.(id)===false)return '自分の城郭を強化できます。';
    if(shared&&!staffConstructionReady())return '共同拠点の成長を確認中です。';
    if(!canMutate()&&!window.SengokuSyncNotices?.isTransientStatus?.(syncAccess))return '同期・共通時刻の確認後に強化できます。';
    if(!saveEnabled)return 'セーブの保存状態を確認してください。';
    if(s.gameOver)return '新しい物語を始めてください。';
    if(s.command<1)return '指令が1回必要です。回復をお待ちください。';
    if(constructionCount(shared)>=game.constructionSlots())return '普請枠が満員です。完成をお待ちください。';
    if(!hasResources(game.castleUpgradeCost(id)))return '必要な資源が不足しています。';
    return '押すと普請を開始します。完成後にLv.が上がります。';
  }
  function homeCastleUpgrade(id){
    const c=game.castle(id);if(!c)return null;
    const limit=castleLevelLimit(id),shared=game.isStaff&&id===staffBaseId,ready=!shared||staffConstructionReady(),job=ready?currentJob('castle',id):null;
    if(!ready)return {action:'<span class="town-castle-upgrade-state"><b>確認中</b><small>共同拠点</small></span>',detail:'<p class="town-castle-upgrade-note">共同拠点の成長を確認中です。</p>'};
    if(job)return {action:`<span class="town-castle-upgrade-state is-building"><b>普請中</b><small>Lv.${job.targetLevel}へ</small></span>`,detail:`<div class="town-castle-upgrade-detail"><p class="town-castle-upgrade-note" data-job-clock="${jobKey(job)}">${esc(jobClockText(job))}</p><div class="progress"><i data-job-progress="${jobKey(job)}" style="width:${game.constructionProgress(job)}%"></i></div></div>`};
    if(c.level>=limit)return {action:`<span class="town-castle-upgrade-state is-max"><b>MAX</b><small>Lv.${limit}</small></span>`,detail:'<p class="town-castle-upgrade-note">城郭は最高レベルです。</p>'};
    const cost=game.castleUpgradeCost(id);
    return {action:`<button type="button" class="button gold town-castle-level-up" id="home-castle-level-up" data-action="upgrade-castle" data-id="${esc(id)}" data-home-upgrade="true" aria-label="${esc(c.name)}の城郭をLv.${c.level+1}へ強化する" aria-describedby="home-castle-upgrade-cost home-castle-upgrade-hint">${icon('plus')}<span>レベルUP<small>Lv.${c.level+1}へ</small></span></button>`,detail:`<div class="town-castle-upgrade-detail" id="home-castle-upgrade-cost"><small class="town-castle-upgrade-label">城郭の${shared?'共同普請':'強化'}費用 · 指令1回</small>${costHtml(cost)}<p class="town-castle-upgrade-note" id="home-castle-upgrade-hint">${esc(homeCastleUpgradeHint(id))}</p></div>`};
  }
  function homeCastleAppearance(){
    const home=typeof state==='function'?state().home:null,member=window.SengokuResidency?.self?.();
    if(member?.role==='retainer'&&member.castleId===home)return member.lord?.appearance||null;
    return window.SengokuPremiumRuntime?.getAppearance?.()||null;
  }
  function campaignCastleOwnerAppearance(c){
    const s=state();
    if(!c||c.owner!==s.clan||game.canOwnCastle?.(c.id)===false)return null;
    return c.id===s.home?homeCastleAppearance():window.SengokuPremiumRuntime?.getAppearance?.()||null;
  }
  let castleScenerySignature='';
  function townSceneArt(daypart,castleId){
    daypart=daypart||window.SengokuMusic?.daypart?.()||'night';
    const appearance=homeCastleAppearance(),townState=typeof state==='function'?state():null,targetId=castleId||townState?.home;
    const nabeshimaHome=targetId==='saga'&&typeof game!=='undefined'&&game.isNabeshima===true&&townState?.home===targetId&&townState.castles?.[targetId]?.owner===townState.clan;
    const special=window.SengokuArt?.castleScene?.(targetId,daypart,appearance,{nabeshimaHome});
    if(special)return special;
    const id=appearance?.town;
    const selection=window.SengokuPremiumCatalog?.getProduct?.(id);
    const product=selection?.slot==='town'&&id!=='castle-heritage'?selection:null;
    const theme=product?.id||'castle-town-raden';
    const original={ 'castle-town-raden':'night', 'moonlit-castle':'night', 'sakura-town':'day', 'snow-town':'morning' }[theme];
    const stem=daypart===original?theme:theme+'-'+daypart;
    const path='assets/responsive/'+stem+'-';
    const src=(daypart===original&&product?.art?.src)||path+'1536.webp';
    const label={morning:'朝',day:'昼',night:'夜'}[daypart];
    const description=daypart===original
      ?product?.art?.alt||'翡翠色に光る屋根と橋、朱提灯の商家を見渡す城下町'
      :product?.name||'橋の向こうに城郭を望む城下町';
    return {daypart,label,src,width:1536,height:1024,alt:label+'の風景。'+description,
      srcset:[400,720,1080,1536].map(width=>path+width+'.webp '+width+'w').join(', ')};
  }
  function refreshTownArt(force=false){
    if(document.hidden||window.SENGOKU_AT_TITLE===true||currentView!=='town')return;
    const scene=$('.town-scene');
    if(!scene)return;
    const daypart=window.SengokuMusic?.daypart?.()||'night';
    if(!force&&scene.dataset.townDaypart===daypart)return;
    const art=townSceneArt(daypart,scene.dataset.townCastle);
    for(const img of scene.querySelectorAll('.town-scene-image,.town-scene-backdrop')){
      if(img.getAttribute('src')!==art.src){
        img.setAttribute('srcset',art.srcset);
        img.setAttribute('src',art.src);
      }
      if(img.classList.contains('town-scene-image'))img.alt=art.alt;
      img.setAttribute('width',String(art.width));img.setAttribute('height',String(art.height));
    }
    scene.dataset.townDaypart=daypart;
    scene.dataset.townScenery=art.scenery||'standard';
    const kind=$('[data-town-scene-type]');
    if(kind)kind.textContent=scene.dataset.townCastle==='sento_gosho'||scene.dataset.townCastle==='muromachi_dono'&&game.isSecondaryOperator?'独立拠点':art.special?'特別城下町':game.isStaff?'共同拠点':'城下町';
    const title=$('[data-town-caption-title]');
    if(title)title.textContent=art.special?art.name:game.isStaff?'京都御所 · 共同の城下':playerClanName()+'の城下';
    const description=$('[data-town-caption-description]');
    if(description)description.textContent=art.special?art.description:game.isStaff?'共同普請が、この城下町を育てます。':'人を集め、地を耕し、次の一手を。';
    const label=$('[data-town-phase-label]');
    if(label)label.textContent=art.label;
  }
  function premiumTownBanner(){const id=window.SengokuPremiumRuntime?.getAppearance?.().nameplate,product=window.SengokuPremiumCatalog?.getProduct?.(id);return product?.slot==='nameplate'?'<img src="'+esc(product.art.src)+'" alt="'+esc(product.name)+'" width="'+product.art.width+'" height="'+product.art.height+'" decoding="async" draggable="false">':'';}
  function premiumLord(){const user=window.SengokuSocial?.getUser?.();return user&&!user.isBanned?`<span class="town-lord-identity"><span class="town-lord-label">${window.SengokuResidency?.self?.()?.role==='retainer'?'家臣':'領主'}</span>${window.SengokuAvatar?.markup?.(user,'inline')||''}${window.SengokuCityHonors?.slot?.(user.id)||''}<span class="player-evaluation-name" data-premium-player="${esc(user.id)}" data-premium-player-name="${esc(user.name)}">${window.SengokuPremiumRuntime?.nameMarkup?.(user.name,window.SengokuPremiumRuntime.getAppearance())||esc(user.name)}</span>${window.SengokuEvaluationUI?.badge?.(user.evaluation)||''}${window.SengokuPublicCourt?.selfSlot?.(user.id)||''}</span>`:'<span class="town-lord-label">あなたの一城を彩る</span>';}
  function refreshPremiumAppearance(){
    if(window.SENGOKU_AT_TITLE!==true){
      refreshTownArt(true);
      const banner=$('[data-town-premium-banner]');if(banner){const html=premiumTownBanner();patchHTML(banner,html);}
      const lord=$('[data-town-premium-lord]');if(lord){const html=premiumLord();patchHTML(lord,html);}
    }
    const user=window.SengokuSocial?.getUser?.(),appearance=window.SengokuPremiumRuntime?.getAppearance?.();
    if(user)for(const node of document.querySelectorAll('[data-premium-player]'))if(node.dataset.premiumPlayer===String(user.id))patchHTML(node,window.SengokuPremiumRuntime?.nameMarkup?.(node.dataset.premiumPlayerName,appearance)||esc(node.dataset.premiumPlayerName));
    const home=homeCastleAppearance(),signature=JSON.stringify([state().home,home?.town,home?.ownedProducts?.includes('castle-heritage')===true,appearance?.town,appearance?.ownedProducts?.includes('castle-heritage')===true]);
    if(castleScenerySignature!==signature){
      castleScenerySignature=signature;
      if(window.SENGOKU_AT_TITLE!==true&&currentView==='map')preserveInteraction($('#main'),render);
      if(['castle-upgrade','castle-scene','art-preview','battle'].includes(activeModal))refreshActiveModal();
    }
  }
  function edoContributionKey(owner,campaignId){return 'sengoku-edo-contribution-v1:'+encodeURIComponent(owner)+':'+encodeURIComponent(campaignId);}
  function pendingEdoContribution(owner,campaignId){
    if(!owner||!campaignId)return null;
    try{
      const record=JSON.parse(localStorage.getItem(edoContributionKey(owner,campaignId))||'null');
      const payload=record?.payload;
      const valid=payload?.mode==='all'?payload.resource===undefined&&payload.amount===undefined:payload?.mode===undefined&&Number.isSafeInteger(payload?.amount)&&payload.amount>0&&(Object.hasOwn(resNames,payload.resource)||payload.resource==='magatama');
      return record?.playerId===String(owner)&&payload?.campaignId===campaignId&&typeof record.requestId==='string'&&Number.isSafeInteger(record.expectedRevision)&&valid?record:null;
    }catch(_){return null;}
  }
  function openEdoContribution(){
    if(currentView!=='town'||!game.isEdoDomestic?.())return;
    const owner=window.SengokuSocial?.getUser?.()?.id,campaignId=state().walking.campaignId,pending=pendingEdoContribution(owner,campaignId);
    const form=`<form id="edo-contribution-form" class="edo-contribution-form" novalidate><p class="subtitle">金銭・兵糧・木材・石材・勾玉を、それぞれ上限の1億までまとめて補充できます。</p><button type="button" class="button gold full" id="edo-contribution-all" data-action="edo-contribution-all" aria-describedby="edo-contribution-all-hint">全資源をMAXまで一括受取</button><p class="subtitle" id="edo-contribution-all-hint"></p><label for="edo-contribution-resource">個別に受け取る資産</label><select class="select" id="edo-contribution-resource">${Object.entries({...resNames,magatama:'勾玉'}).map(([id,label])=>`<option value="${id}"${pending?.payload.resource===id?' selected':''}>${label}</option>`).join('')}</select><p class="subtitle" id="edo-contribution-space"></p><label for="edo-contribution-amount">受け取る数量</label><input class="input" type="number" id="edo-contribution-amount" value="${pending?.payload.amount||''}" inputmode="numeric" step="1" min="1" required aria-describedby="edo-contribution-space edo-contribution-hint"><p class="subtitle" id="edo-contribution-hint"></p><button type="submit" class="button full" id="edo-contribution-submit">備蓄を受け取る</button><p role="status" id="edo-contribution-result"></p></form>`;
    modal('民から備蓄を受け取る','江戸城の城下町',form,'<button type="button" class="button" data-action="close">閉じる</button>','edo-contribution',{owner,campaignId,pending});
    refreshEdoContribution();
  }
  function refreshEdoContribution(){
    const form=$('#edo-contribution-form'),context=activeModalContext;if(activeModal!=='edo-contribution'||!form||!context)return;
    if(currentView!=='town'||!game.isEdoDomestic?.()||context.owner!==window.SengokuSocial?.getUser?.()?.id||context.campaignId!==state().walking?.campaignId){closeModal();return;}
    const select=$('#edo-contribution-resource'),input=$('#edo-contribution-amount'),button=$('#edo-contribution-submit'),allButton=$('#edo-contribution-all');
    const pending=context.pending,allPending=pending?.payload.mode==='all',amount=input.valueAsNumber,quote=game.edoContributionQuote(select.value,amount),allQuote=game.edoContributionAllQuote(),locked=edoContributionBusy||!!pending;
    select.disabled=locked;input.disabled=locked;
    const balance=select.value==='magatama'?state().magatama:state().resources[select.value],remaining=data.assetCap-balance;
    const space='現在の備蓄 '+num(balance)+' ／ 受取可能 '+num(remaining);
    const label=pending&&!allPending?'前回の受取結果を確認':'備蓄を受け取る';
    const hint=pending?'同じ受付番号で受取結果を確認します。':quote.ok?'受取後の備蓄 '+num(balance+amount):input.value?quote.message:remaining===0?'この資産の備蓄は上限に達しています。':'1以上の整数を入力してください。';
    const spaceNode=$('#edo-contribution-space'),hintNode=$('#edo-contribution-hint');
    if(spaceNode.textContent!==space)spaceNode.textContent=space;if(hintNode.textContent!==hint)hintNode.textContent=hint;
    if(button.textContent!==label)button.textContent=label;
    const blocked=edoContributionBusy||!saveEnabled||!canMutate();
    button.disabled=blocked||allPending||(!pending&&!quote.ok);
    const allLabel=allPending?'前回の一括受取結果を確認':'全資源をMAXまで一括受取';
    if(allButton.textContent!==allLabel)allButton.textContent=allLabel;
    allButton.disabled=blocked||!!pending&&!allPending||!pending&&!allQuote.ok;
    const allHint=pending?(allPending?'同じ受付番号で一括受取の結果を確認します。':'先に前回の受取結果を確認してください。'):allQuote.ok?'数量の入力なしで、5種類の資源をMAXまで補充します。':allQuote.message;
    const allHintNode=$('#edo-contribution-all-hint');if(allHintNode.textContent!==allHint)allHintNode.textContent=allHint;
    form.setAttribute('aria-busy',String(edoContributionBusy));
  }
  async function applyEdoContribution(resource,amount,mode){
    if(edoContributionBusy||!saveEnabled||!canMutate()||currentView!=='town'||!game.isEdoDomestic?.())return{ok:false,message:'江戸城の本拠と、この端末の操作・保存状態を確認してください。'};
    const actor=game,campaignId=state().walking.campaignId,owner=window.SengokuSocial?.getUser?.()?.id;
    const pending=syncAccess.linked?pendingEdoContribution(owner,campaignId):null;
    if(pending&&(pending.payload.mode!==mode||pending.payload.resource!==resource||pending.payload.amount!==amount))return{ok:false,message:'前回の受取結果を確認してください。'};
    const all=mode==='all',quote=all?actor.edoContributionAllQuote():actor.edoContributionQuote(resource,amount);if(!pending&&!quote.ok)return quote;
    edoContributionBusy=true;
    try{
      if(syncAccess.linked){
        const response=await requestField('/edo/contributions',{method:'POST',data:all?{mode:'all',campaignId}:{resource,amount,campaignId}});
        return{ok:true,receipt:response.receipt,message:all?'全資源をMAX（各1億）まで受け取りました。':(resNames[resource]||'勾玉')+'を'+num(amount)+'受け取りました。'};
      }
      const originalState=actor.state,before=JSON.parse(JSON.stringify(originalState));
      try{
        const result=all?actor.receiveAllEdoContributions():actor.receiveEdoContribution(resource,amount);if(!result.ok)return result;
        if(save())return result;
      }catch(_){}
      if(game===actor&&actor.state===originalState)actor.state=before;
      return{ok:false,message:'端末に保存できなかったため、受取を取り消しました。'};
    }catch(error){return{ok:false,message:error.message||'受取結果を確認できませんでした。'};}
    finally{edoContributionBusy=false;}
  }
  async function submitEdoContribution(mode){
    const context=activeModalContext;if(activeModal!=='edo-contribution'||!context||edoContributionBusy)return;
    const select=$('#edo-contribution-resource'),input=$('#edo-contribution-amount');
    const operation=mode==='all'?applyEdoContribution(undefined,undefined,'all'):applyEdoContribution(select.value,input.valueAsNumber);refreshEdoContribution();
    const result=await operation;renderHeader();
    if(activeModalContext!==context||activeModal!=='edo-contribution')return;
    context.pending=pendingEdoContribution(context.owner,context.campaignId);
    if(context.pending&&context.pending.payload.mode!=='all'){select.value=context.pending.payload.resource;input.value=String(context.pending.payload.amount);}
    $('#edo-contribution-result').textContent=result.message;refreshEdoContribution();
  }
  function edoMuramasaKey(owner,campaignId){
    return 'sengoku-edo-muramasa-v1:'+encodeURIComponent(owner)+':'+encodeURIComponent(campaignId);
  }
  function pendingEdoMuramasa(owner,campaignId){
    try{
      const row=JSON.parse(localStorage.getItem(edoMuramasaKey(owner,campaignId))||'null');
      if(row?.playerId===String(owner)&&row.requestId&&Number.isSafeInteger(row.expectedRevision)&&row.payload?.targetPlayerId&&JSON.parse(row.signature).route==='/edo/muramasa')return row;
    }catch(_){}
    return null;
  }
  function canManageEdoShitenno(owner){
    const user=window.SengokuSocial?.getUser?.();
    return currentView==='town'&&game.isEdoDomestic?.()&&syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned&&user?.isAdmin===true&&user.id===owner;
  }
  function openEdoShitenno(){
    const owner=window.SengokuSocial?.getUser?.()?.id;
    if(!canManageEdoShitenno(owner))return;
    const context={owner};
    void window.SengokuEdoShitenno?.open({
      owner,isCurrent:()=>canManageEdoShitenno(owner),
      isOpen:()=>activeModal==='edo-shitenno'&&activeModalContext===context&&$('#modal').open,
      show:body=>modal('德川四天王','江戸城下町',body,'<button type="button" class="button" data-action="close">閉じる</button>','edo-shitenno',context)
    });
  }
  function openEdoMuramasa(){
    const user=window.SengokuSocial?.getUser?.();
    if(currentView!=='town'||user?.isAdmin!==true||!game.isEdoDomestic?.()||!syncAccess.linked||syncAccess.rolePending||syncAccess.banned)return;
    const campaignId=state().walking.campaignId,pending=pendingEdoMuramasa(user.id,campaignId);
    const target=pending?{id:pending.payload.targetPlayerId,name:pending.targetName||pending.payload.targetPlayerId}:null;
    const context={owner:user.id,campaignId,pending,target,review:null,targets:[],query:'',cursor:null,sequence:0,loading:false,message:''};
    const body=`<p>使うたびに、育成キャラクターの発動直前の残り体力が半分になります。選んだ領主の兵士総数を4分の1減らします。発動後の残り体力と減少する兵数の端数は切り捨てます。</p><p class="notice" id="muramasa-health"></p>
      <form id="muramasa-search-form"><label for="muramasa-query">対象の領主を探す</label><div class="search-box"><input class="input" type="search" maxlength="48" id="muramasa-query" placeholder="領主名を入力"><button type="submit" class="button small" id="muramasa-search">検索</button></div></form>
      <label for="muramasa-target">対象の領主</label><select class="select" id="muramasa-target"><option value="">領主を選択</option></select>
      <button type="button" class="button small" data-action="muramasa-more" id="muramasa-more" hidden>続きを表示</button>
      <p id="muramasa-status" role="status"></p><button type="button" class="button gold" data-action="muramasa-review" id="muramasa-review">発動内容を確認</button>
      <section class="notice" id="muramasa-confirmation" hidden><p id="muramasa-summary"></p><button type="button" class="button" data-action="muramasa-back" id="muramasa-back">選び直す</button> <button type="button" class="button gold" data-action="muramasa-apply" id="muramasa-apply">村正の呪いを発動</button></section>`;
    modal('村正の呪い','江戸城下町',body,'<button type="button" class="button" data-action="close">閉じる</button>','edo-muramasa',context);
    refreshEdoMuramasa();
    if(!pending)void loadMuramasaTargets(context,false);
  }
  function refreshEdoMuramasa(){
    if(activeModal!=='edo-muramasa'||!$('#muramasa-status'))return;
    const c=activeModalContext,user=window.SengokuSocial?.getUser?.();
    if(user?.isAdmin!==true||user.id!==c.owner||currentView!=='town'||!game.isEdoDomestic?.()||!syncAccess.linked||syncAccess.rolePending||syncAccess.banned||c.campaignId!==state().walking?.campaignId){closeModal();return;}
    const hp=state().hero?window.SengokuHero?.health?.(state().hero,'tokugawa'):null;
    const remaining=Math.floor((hp?.current||0)/2),locked=!!c.pending||!!c.review||edoMuramasaBusy;
    const setText=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value;};
    setText('#muramasa-health',hp?'育成キャラクターの体力 '+num(hp.current)+' / '+num(hp.max)+'　次の発動：'+num(hp.current)+' → '+num(remaining)+'（'+num(hp.current-remaining)+' 消費）':'育成メニューでキャラクターを作成すると使用できます。');
    const select=$('#muramasa-target');
    if(c.painted!==c.targets||c.pinnedId!==(c.target?.id||'')){
      const choices=c.target&&!c.targets.some(row=>row.id===c.target.id)?[c.target,...c.targets]:c.targets;
      const names=new Set(),duplicates=new Set();
      for(const row of choices){if(names.has(row.name))duplicates.add(row.name);names.add(row.name);}
      select.innerHTML='<option value="">領主を選択</option>'+choices.map(row=>'<option value="'+esc(row.id)+'">'+esc(row.name)+(duplicates.has(row.name)?' · '+esc(row.id):'')+'</option>').join('');
      select.value=c.target?.id||'';c.painted=c.targets;c.pinnedId=c.target?.id||'';
    }
    select.disabled=locked;$('#muramasa-query').disabled=locked;$('#muramasa-search').disabled=locked;
    $('#muramasa-more').hidden=!c.cursor||locked;$('#muramasa-more').disabled=c.loading;
    setText('#muramasa-status',c.message||(c.loading?'領主を検索中…':!c.pending&&!c.targets.length?'条件に合う領主がいません。':''));
    const review=$('#muramasa-review');review.hidden=!!c.review;review.disabled=edoMuramasaBusy||!saveEnabled||(!c.pending&&(!hp?.current||!c.target||!canMutate()));
    setText('#muramasa-review',c.pending?'前回の結果を確認':'発動内容を確認');
    $('#muramasa-confirmation').hidden=!c.review;$('#muramasa-back').disabled=edoMuramasaBusy;
    $('#muramasa-apply').disabled=edoMuramasaBusy||!c.review||hp?.current!==c.review.hp||!saveEnabled||!canMutate();
    if(c.review)setText('#muramasa-summary',c.review.name+' の兵士総数を4分の1減らします。育成キャラクターの体力は '+num(c.review.hp)+' から '+num(Math.floor(c.review.hp/2))+' になります。');
  }
  async function loadMuramasaTargets(context,more=false){
    if(activeModalContext!==context||context.pending||context.review||edoMuramasaBusy||more&&(!context.cursor||context.loading))return;
    const query=more?context.query:$('#muramasa-query').value.trim(),cursor=more?context.cursor:null;
    const sequence=++context.sequence,params=new URLSearchParams();
    if(query)params.set('q',query);if(cursor)params.set('cursor',cursor);
    if(!more){context.query=query;context.cursor=null;}
    context.loading=true;context.message='';refreshEdoMuramasa();
    try{
      const result=await window.SengokuSocial.expansionRequest('/edo/muramasa'+(params.size?'?'+params.toString():''),{method:'GET'});
      if(activeModalContext!==context||sequence!==context.sequence)return;
      if(!Array.isArray(result?.targets))throw Error('対象の領主を取得できませんでした。');
      const targets=new Map((more?context.targets:[]).map(row=>[row.id,row]));
      for(const row of result.targets)if(typeof row?.id==='string'&&typeof row.name==='string'&&row.id!==context.owner)targets.set(row.id,{id:row.id,name:row.name});
      context.targets=[...targets.values()];context.cursor=result.nextCursor||null;
    }catch(error){if(activeModalContext===context&&sequence===context.sequence)context.message=error.message||'対象の領主を取得できませんでした。';}
    finally{if(activeModalContext===context&&sequence===context.sequence){context.loading=false;refreshEdoMuramasa();}}
  }
  function reviewEdoMuramasa(){
    const c=activeModalContext;if(activeModal!=='edo-muramasa'||!c||edoMuramasaBusy)return;
    if(c.pending){void submitEdoMuramasa();return;}
    const hp=state().hero&&window.SengokuHero.health(state().hero,'tokugawa').current;
    if(!c.target||!hp||!saveEnabled||!canMutate())return;
    c.review={id:c.target.id,name:c.target.name,hp};c.message='';refreshEdoMuramasa();
  }
  async function submitEdoMuramasa(){
    const c=activeModalContext;if(activeModal!=='edo-muramasa'||!c||edoMuramasaBusy||!c.target)return;
    const hp=state().hero&&window.SengokuHero.health(state().hero,'tokugawa').current;
    if(!c.pending&&(!c.review||c.review.id!==c.target.id||!hp||c.review.hp!==hp||!canMutate()))return;
    const target=c.target;edoMuramasaBusy=true;c.message='結果を確認中…';refreshEdoMuramasa();
    try{
      const response=await requestField('/edo/muramasa',{method:'POST',data:{targetPlayerId:target.id},muramasaTargetName:target.name,muramasaReviewedHp:c.review?.hp});
      const r=response.muramasa;
      c.message=target.name+' の兵士 '+num(r.troopsBefore)+' → '+num(r.troopsAfter)+'（'+num(r.removedTroops)+'人減少）。育成キャラクターの体力 '+num(r.hpBefore)+' → '+num(r.hpAfter)+'。';
      c.target=null;
    }catch(error){c.message=error.message||'通信結果を確認できませんでした。';}
    finally{
      edoMuramasaBusy=false;c.review=null;c.pending=pendingEdoMuramasa(c.owner,c.campaignId);
      if(activeModal==='edo-muramasa'){
        if(activeModalContext!==c&&activeModalContext.owner===c.owner&&activeModalContext.campaignId===c.campaignId){activeModalContext.pending=c.pending;activeModalContext.target=c.target;activeModalContext.message=c.message;}
        refreshEdoMuramasa();
      }
    }
  }
  function townPanelAttributes(id){return `role="tabpanel" aria-labelledby="${id}-tab" tabindex="0"${townSection===id?'':' hidden inert'}`;}
  function townTabMarkup(){return townSections.map((id,index)=>`<button type="button" id="${id}-tab" role="tab" data-action="town-section" data-id="${id}" aria-controls="${id}" aria-selected="${townSection===id}" tabindex="${townSection===id?'0':'-1'}">${icon(index===2?'scroll':'castle')}${['本拠','施設','報告'][index]}</button>`).join('');}
  function syncTownSections(){
    const pane=$('#town-console');if(!pane)return;
    for(const id of townSections){
      const panel=$('#'+id),tab=$('#'+id+'-tab'),selected=townSection===id;
      if(panel){if(selected){panel.removeAttribute('hidden');panel.removeAttribute('inert');}else{panel.setAttribute('hidden','');panel.setAttribute('inert','');}}
      if(tab){tab.setAttribute('aria-selected',String(selected));tab.setAttribute('tabindex',selected?'0':'-1');}
    }
  }
  function jumpTownSection(id,{focus=false,scroll=true}={}){
    if(currentView!=='town'||!townSections.includes(id))return;
    const pane=$('#town-console'),target=$('#'+id);if(!pane||!target||!pane.contains(target))return;
    const previous=$('#'+townSection),restoreFocus=Boolean(previous&&previous.contains(document.activeElement));
    townSection=id;syncTownSections();interactionEpoch++;
    if(focus||restoreFocus)$('#'+id+'-tab')?.focus({preventScroll:true});
    refreshLiveControls({refreshHints:false});refreshJobTimers();window.SengokuDesktopFit?.refresh();window.SengokuTownFit?.refresh();
    if(!scroll)return;
    const nav=pane.querySelector('.town-console-nav');if(!nav)return;
    if(document.documentElement.classList.contains('sengoku-desktop-fit')){pane.scrollTo({top:0,left:pane.scrollLeft,behavior:'instant'});return;}
    let scroller=pane.parentElement;
    while(scroller&&scroller!==document.scrollingElement){
      const style=window.getComputedStyle(scroller);
      if(scroller.scrollHeight>scroller.clientHeight+1&&/auto|scroll/.test(style.overflowY))break;
      scroller=scroller.parentElement;
    }
    scroller=scroller||document.scrollingElement;if(!scroller)return;
    const overlay=scroller===document.scrollingElement?[$('.topbar'),$('#announcement-bar')].filter(node=>node&&/sticky|fixed/.test(window.getComputedStyle(node).position)).reduce((height,node)=>height+node.getBoundingClientRect().height,0):0;
    const origin=scroller===document.scrollingElement?0:scroller.getBoundingClientRect().top;
    const top=Math.max(0,scroller.scrollTop+nav.getBoundingClientRect().top-origin-overlay-12);
    scroller.scrollTo({top,left:scroller.scrollLeft,behavior:'instant'});
  }
  function townSectionKeydown(event){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    const tab=event.target.closest?.('.town-console-nav [role="tab"]');if(!tab)return;
    const index=townSections.indexOf(tab.dataset.id);if(index<0)return;
    const destination=event.key==='ArrowRight'?townSections[(index+1)%townSections.length]:event.key==='ArrowLeft'?townSections[(index+townSections.length-1)%townSections.length]:event.key==='Home'?townSections[0]:event.key==='End'?townSections.at(-1):null;
    if(!destination)return;event.preventDefault();jumpTownSection(destination,{focus:true,scroll:false});
  }
  function nationalInfrastructureEntry(region='',className='button full',label=''){
    const access=window.SengokuSocial?.getExpansionContext?.();
    if(!access?.user||access.pending||access.banned||syncAccess.banned||syncAccess.rolePending)return '';
    const selected=window.SengokuInfrastructure?.REGIONS?.includes(region)?region:game.castle(state().home)?.region||'';
    const title=label||(game.isAdmin&&state().home==='edo'?'天下普請を行う':'全国の設備を見る');
    return `<button type="button" class="${esc(className)}" data-action="national-infrastructure" data-region="${esc(selected)}" aria-haspopup="dialog">${icon('castle')}${esc(title)}</button>`;
  }
  function nationalInfrastructureMapNotice(){
    const region=mapRegion!=='all'?mapRegion:game.castle(selectedCastle)?.region||game.castle(state().home)?.region;
    const entry=nationalInfrastructureEntry(region,'button small','この地方の設備を見る');if(!entry)return '';
    const projection=game.getNationalInfrastructureProjection?.(),model=window.SengokuInfrastructure;
    const summary=projection&&model?model.summary(projection.projects,projection.serverNow).regions.find(row=>row.region===region):null;
    const effects=summary?model.describeEffects(summary.effects).map(row=>row.label).join(' ／ '):'';
    return `<section class="notice" data-national-infrastructure-map><strong>${esc(region)}の天下普請</strong><p>${summary?`稼働 ${num(summary.active)}件 · 工事中 ${num(summary.building)}件${effects?' · '+esc(effects):''}`:'全国で共有する設備と、この地方の効果を確認できます。'}</p>${entry}</section>`;
  }
  function renderTown(){
    const homeId=syncDomesticResidence(),retained=homeId==='kagoshima'&&game.isSento,sento=homeId==='sento_gosho',muromachi=homeId==='muromachi_dono'&&game.isSecondaryOperator;
    const buildings=game.buildingCatalog?.()||data.buildings,s=state(),home=game.castle(homeId),army=game.officer(s.army[0]),unclaimed=data.quests.find(q=>{const status=game.questStatus(q.id);return status.complete&&!status.claimed;})||data.quests.find(q=>!s.claimedQuests.includes(q.id))||data.quests.at(-1),qs=game.questStatus(unclaimed.id);const points=homeId==='kagoshima'?{keep:[53,37],farm:[88,83],market:[26,85],lumber:[90,19],quarry:[89,58],barracks:[8,43],wall:[16,59],academy:[25,34]}:{keep:[39,27],farm:[24,76],market:[51,62],lumber:[87,41],quarry:[86,79],barracks:[17,44],wall:[68,43],academy:[57,27]};
    // Reuse this synchronous read only; the next render always sees fresh roles, levels and queues.
    const jobs=constructionJobs(),levels=Object.fromEntries(buildings.map(b=>[b.id,game.buildingLevel?.(b.id)??s.buildings[b.id]??0])),view={buildings,levels,jobs};
    const art=townSceneArt(undefined,homeId);
    const expanded=settings.townFacilitiesExpanded===true,legendExpanded=settings.townLegendExpanded===true,collapsedCount=Math.min(8,buildings.length),visibleBuildings=expanded?buildings:buildings.slice(0,collapsedCount);
    const legendBuildings=legendExpanded?buildings:buildings.slice(0,collapsedCount);
    const facilityToggle=(position,legend=false)=>{
      const open=legend?legendExpanded:expanded,prefix=legend?'town-legend':'town-facilities';
      return buildings.length>collapsedCount?`<button type="button" id="${prefix}-toggle${position==='bottom'?'-bottom':''}" class="button gold full town-facilities-toggle" data-action="${legend?'toggle-town-legend':'toggle-town-facilities'}" aria-expanded="${open}" aria-controls="${legend?'town-legend-grid':'town-buildings-grid'}"${position==='bottom'&&!open?' hidden':''}>${icon(open?'minus':'plus')}<span>${open?`折りたたむ（${collapsedCount}施設表示）`:`すべて表示（全${buildings.length}施設）`}</span></button>`:'';
    };
    return `<div class="dashboard-grid town-workspace${retained?' retained-town-workspace':''}"><div class="left-column town-visual"><section class="town-panel" aria-label="城下町の施設。施設名を押すと現在の効果を確認できます"><div class="town-scene-heading"><div class="scene-label"><i></i><strong class="town-scene-name">${esc(home.name)}</strong><span data-town-scene-type>${sento||muromachi?'独立拠点':art.special?'特別城下町':game.isStaff?'共同拠点':'城下町'}</span></div><div class="scene-topright"><button class="icon-button" data-action="help" aria-label="遊び方">${icon('help')}</button><button class="icon-button" data-action="fullscreen" aria-label="全画面表示">${icon('expand')}</button></div></div><div class="town-scene" data-town-daypart="${art.daypart}" data-town-scenery="${art.scenery||'standard'}" data-town-castle="${esc(homeId)}"><img class="town-scene-backdrop" src="${art.src}" srcset="${art.srcset}" sizes="(max-width: 760px) 96vw, (max-width: 1050px) 80vw, 55vw" alt="" aria-hidden="true" width="${art.width}" height="${art.height}" decoding="async" draggable="false"><div class="town-scene-board"><img class="town-scene-image" src="${art.src}" srcset="${art.srcset}" sizes="(max-width: 760px) 96vw, (max-width: 1050px) 80vw, 55vw" alt="${esc(art.alt)}" width="${art.width}" height="${art.height}" decoding="async" draggable="false"><span class="town-scene-light" aria-hidden="true"></span><span class="town-premium-banner" data-town-premium-banner>${premiumTownBanner()}</span>${buildings.slice(0,8).map(b=>`<button class="hotspot ${currentJob('building',b.id,undefined,undefined,jobs)?'has-job':''}" style="--town-marker-x:${points[b.id][0]}%;--town-marker-y:${points[b.id][1]}%" data-town-x="${points[b.id][0]}" data-town-y="${points[b.id][1]}" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}" aria-label="${esc(b.name)} レベル${levels[b.id]}の詳細"><span class="pin">${icon(b.icon)}<span class="town-pin-name" aria-hidden="true">${esc(b.name)}</span></span><span class="label">${esc(b.name)}<i>Lv.${levels[b.id]}</i></span></button>`).join('')}</div><div class="town-scene-fallback" role="group" aria-label="城下町の主要施設">${buildings.slice(0,8).map(b=>`<button type="button" class="town-facility-button" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">${icon(b.icon)}<span>${esc(b.name)}</span><small>Lv.${levels[b.id]}</small>${window.SengokuFacilityRadar?.fromGame(game,b,{level:levels[b.id],job:currentJob('building',b.id,undefined,undefined,jobs),jobKey,layout:'compact'})||''}</button>`).join('')}</div></div><nav class="town-command-shortcuts" aria-label="城下町からの指令"><button type="button" data-view="facilities">${icon('castle')}<span>施設管理</span></button><button type="button" data-view="army">${icon('users')}<span>軍団編成</span></button><button type="button" data-view="map">${icon('flag')}<span>天下地図</span></button><button type="button" data-action="progress">${icon('book')}<span>任務</span></button></nav><details class="town-scene-legend" data-stable-key="town-facility-directory"><summary>城下町の施設一覧 <small>全${buildings.length}施設</small></summary><div class="town-facility-controls"><small id="town-legend-count" class="town-facility-count" role="status" aria-live="polite">${legendBuildings.length} / ${buildings.length}施設を表示中</small>${facilityToggle('top',true)}</div><div class="town-legend-grid" id="town-legend-grid">${legendBuildings.map(b=>`<button class="town-facility-button" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${b.id}">${icon(b.icon)}<span>${esc(b.name)}</span><small>Lv.${levels[b.id]}</small>${window.SengokuFacilityRadar?.fromGame(game,b,{level:levels[b.id],job:currentJob('building',b.id,undefined,undefined,jobs),jobKey,layout:'compact'})||''}</button>`).join('')}</div>${facilityToggle('bottom',true)}</details><div class="town-premium-lord"><span data-town-premium-lord>${premiumLord()}</span><button type="button" class="text-link" data-action="premium">外観を変更</button></div><div class="scene-caption"><div><strong data-town-caption-title>${art.special?esc(art.name):game.isStaff?'京都御所 · 共同の城下':esc(playerClanName())+'の城下'}</strong><small data-town-caption-description>${art.special?esc(art.description):game.isStaff?'共同普請が、この城下町を育てます。':'人を集め、地を耕し、次の一手を。'}</small></div><span class="weather">${date().season}の<span data-town-phase-label>${art.label}</span></span></div></section></div><aside class="right-column town-console" id="town-console"><nav class="town-console-nav" role="tablist" aria-label="城下町の操作場所">${townTabMarkup()}</nav><div class="town-overview" id="town-overview" ${townPanelAttributes('town-overview')}>${heading(esc(home.name),'領国の本拠',`${esc(home.province)}国 · ${muromachi?'天皇家 · 上皇専用の独立拠点':sento?esc(playerAffiliationText())+' · 本人専用の独立拠点':game.isStaff?esc(playerAffiliationText())+' · 共同拠点':retained?esc(playerAffiliationText())+' · 保持している城下町':esc(playerAffiliationText())+'の本拠'} · 城郭 Lv.${home.level} / ${castleLevelLimit(home.id)}`,home.id)}${homeId==='edo'&&game.isEdoDomestic?.()?`<button type="button" class="button gold full" data-action="edo-contribution" aria-haspopup="dialog">${icon('coins')}民から備蓄を受け取る</button>${window.SengokuSocial?.getUser?.()?.isAdmin===true&&syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned?'<button type="button" class="button full" data-action="edo-muramasa" aria-haspopup="dialog">村正の呪い</button><button type="button" class="button full" data-action="edo-shitenno" aria-haspopup="dialog">德川四天王</button>':''}`:''}${nationalInfrastructureEntry(home.region,'button gold full')}${edoSalvoEntry('button gold full')}${window.SengokuBranches?.renderHomeReinforcementEntry?.(game,branchDeploymentHelpers('town'))||''}${window.SengokuBranches?.renderReinforcementEntry?.(game,branchDeploymentHelpers('town'))||''}<div data-town-court-shortcut>${townCourtShortcut()}</div>${window.SengokuCommandCenter?.markup?.(game,{quests:data.quests,marches:window.SengokuTravelUI?.snapshot?.()?.active||[],icon})||''}${durabilityMarkup(home,'castle',{label:retained?'鹿児島城の耐久':'本拠の耐久'})}${retainedDomesticPanel(homeId)}${window.SengokuResidency?.compact?.()||''}<div class="expansion-entry"><button class="button gold" data-action="tutorial">${icon('flag')}初陣ガイド</button><button class="button" data-action="progress">${icon('book')}今日の任務</button><button class="button" data-action="progress" data-tab="recap">留守中の報告</button></div><section class="hint-entry" data-hint-entry aria-label="次の一手のヒント"><div class="hint-entry-copy"><span class="eyebrow">次の一手</span><strong data-hint-title>次にできること</strong><p data-hint-reason>資源や兵力から、取りかかれる行動を確認します。</p></div><button type="button" class="button gold" data-action="hints">${icon('help')}ヒントを見る</button></section><button type="button" class="button level-guide-entry full" data-action="level-guide" data-id="${homeId}">${icon('book')}レベル上げガイド</button></div><div class="town-facility-console" id="town-facilities-section" ${townPanelAttributes('town-facilities-section')}><div class="section-heading"><h2>${icon('castle')}施設の発展</h2><button class="text-link" data-view="facilities">全${buildings.length}施設を管理</button></div><div class="town-facility-controls"><small id="town-facility-count" class="town-facility-count" role="status" aria-live="polite">${visibleBuildings.length} / ${buildings.length}施設を表示中</small>${facilityToggle('top')}</div><div class="buildings-grid" id="town-buildings-grid">${visibleBuildings.map(b=>buildingCard(b,view)).join('')}</div>${facilityToggle('bottom')}<details class="network-governors economy-details" data-stable-key="town-governors"><summary>奉行の配置・給与を管理</summary>${governorAssignmentEntry(view)}</details>${settings.tips?`<div class="tip-bar">${icon('help')}<span>田畑・商家を育てて国力を蓄えましょう。資源と普請は実時間で進み、指令は1倍速で20秒ごとに回復します。</span><button data-action="dismiss-tip" aria-label="ヒントを閉じる">${icon('close')}</button></div>`:''}</div><div class="town-status-panels" id="town-reports-section" ${townPanelAttributes('town-reports-section')}>${walkingEntry()}${staffBaseNotice()}<section class="panel objective"><div class="eyebrow">次の任務</div><h3>${esc(unclaimed.name)}</h3><p>${esc(unclaimed.description)}</p><div class="progress-meta"><span>達成状況</span><span>${qs.progress} / ${qs.target}</span></div><div class="progress"><i style="width:${Math.min(100,qs.progress/qs.target*100)}%"></i></div><button class="button ${qs.complete&&!qs.claimed?'gold':'ghost'} full" data-action="${qs.complete&&!qs.claimed?'claim-quest':'council'}" ${qs.complete&&!qs.claimed?`data-id="${unclaimed.id}"`:''}>${qs.complete&&!qs.claimed?'達成報酬を受け取る':'任務を確認'}</button></section><section class="panel"><div class="panel-heading"><h2>領国の状況</h2>${icon('flag')}</div><div class="stat-row"><span>${icon('castle')}領有拠点</span><b>${game.ownedCastleIds().length}<small> / ${game.unificationTarget()} 城</small></b></div><div class="stat-row"><span>${icon('users')}所持武将</span><b>${s.officers.length}<small> 名</small></b></div><div class="stat-row"><span>${icon('swords')}兵数</span><b>${num(s.troops)}<small> 人</small></b></div><div class="stat-row"><span>${icon('flag')}士気</span><b>${s.morale}<small> / 100</small></b></div><div class="army-summary">${officerCrest(army)}<div><strong>${army?esc(army.name):'総大将未任命'}</strong><small>${army?esc(army.rank)+' · ':''}出陣軍団 · ${s.army.length}名</small></div><button class="icon-button" data-view="army" aria-label="軍団を編成">${icon('chevron')}</button></div></section><section class="panel"><div class="panel-heading"><h2>${jobs.length?'進行中の普請・研究':'城下の便り'}</h2><small>${jobs.length?'あと少し':'RECENT'}</small></div>${jobs.length?jobsHtml(jobs):logItems(3)}</section></div></aside></div>`;
  }
  function sharedJobAttribution(job){if(!job?.shared)return '';const raw=job.startedBy||{},user={...raw,id:/^u_[A-Za-z0-9_]{1,96}$/.test(String(raw.id||''))?String(raw.id):''},name=window.SengokuPremiumRuntime?.nameMarkup?.(user.name||'領主',user.appearance)||esc(user.name||'領主'),badge=window.SengokuEvaluationUI?.badge(user.evaluation)||'',photo=user.id?window.SengokuAvatar?.markup?.(user,'inline')||'':'';return `<small class="staff-base-job-owner">共同普請 · <span class="player-evaluation-person">${photo}<span class="player-evaluation-name" data-premium-player="${esc(user.id||'')}" data-premium-player-name="${esc(user.name||'領主')}">${name}</span>${badge}${window.SengokuPublicCourt?.slot?.(user.id)||''}</span>が${job.queued?'予約':'着手'}</small>`;}
  function strategyEntry(){return `<section class="panel strategy-entry"><div><span class="eyebrow">作戦</span><h2>${icon('book')}軍師AIと作戦を練る</h2><p>作戦文と現在の戦況を評価し、天下地図の全国の城への攻め方を決めます。</p><span data-strategy-status>${strategyRun?.active?'自動進軍 実行中':'作戦を確かめてから、自動進軍を開始できます。'}</span></div><div class="strategy-entry-actions"><button class="button gold" data-action="strategy">軍師AIを開く</button><button class="button" data-action="strategy-stop" data-strategy-stop ${strategyRun?.active?'':'hidden'}>自動進軍を停止</button></div></section>`;}
  function walkingEntry(){return `<section class="panel walking-entry"><div><span class="eyebrow">WALKING</span><h2>${icon('walking')}ウォーキング</h2><p>1歩ごとに、金銭・兵糧・木材・石材・勾玉が各2増えます。</p><small data-walking-summary>端末を持って歩いて、領国を育てる</small></div><button class="button gold" data-action="walking">歩行画面を開く${icon('chevron')}</button></section>`;}
  function staffBaseNotice(){
    if(!game.isStaff)return '';
    const ready=staffConstructionReady(),home=game.castle(staffBaseId);
    return `<section class="panel staff-base-notice"><div class="panel-heading"><h2>${icon('users')}共同拠点</h2><span>共同普請</span></div><p>徳川家の共同本拠、京都御所の城郭・城下町を仲間と共に育てます。</p><div class="stat-row"><span>京都御所の城郭</span><b>Lv.${home.level} / ${castleLevelLimit(staffBaseId)}</b></div><div class="stat-row"><span>共同普請</span><b>${constructionCount(true)} / ${game.constructionSlots()} 件</b></div><p class="staff-base-note">着手した領主が自分の資源と指令1回を支払います。武将・研究・資源・奉行は個人ごとに保持します。</p>${ready?'':'<p class="notice" role="status">共同拠点の最新の成長を確認しています。確認後に共同普請できます。</p>'}<button class="button gold full staff-base-upgrade" data-action="staff-base-detail">${icon('castle')}京都御所の共同普請を開く</button></section>`;
  }
  function staffBaseModal(){modal('京都御所の共同普請','徳川家 · 共同本拠 · 仲間と成長を共有',game.isStaff?castleDetail(staffBaseId):'<div class="notice">スタッフ権限が変更されました。現在の役職を交流画面で確認してください。</div>',`<button class="button" data-action="close">閉じる</button>`,'staff-base',{id:staffBaseId});}
  function jobsHtml(jobs=constructionJobs()){return `<div class="jobs-list${game.isStaff?' staff-base-jobs':''}">${jobs.map(j=>{const info=j.kind==='branch'?{name:j.name||window.SengokuBranches?.jobName?.(game,j)||window.SengokuBranches?.name?.(game,j.id)||'支拠点'}:(j.kind==='building'?data.buildings:j.kind==='castle'?data.castles:data.techs).find(b=>b.id===j.id),key=jobKey(j);return `<div class="job-item${j.shared?' staff-base-job':''}" data-stable-key="job-${esc(key)}"><div class="job-top"><span>${esc(info?.name)} Lv.${j.targetLevel}${j.queued?' · 予約':''}${game.isStaff&&!j.shared?' · 個人':''}</span><small data-job-clock="${key}">${esc(jobClockText(j))}</small></div>${sharedJobAttribution(j)}<div class="progress"><i data-job-progress="${key}" style="width:${j.queued?0:game.constructionProgress(j)}%"></i></div></div>`;}).join('')}</div>`;}

  function buildingQueueHtml(id,chain=buildingChain(id)){
    if(!chain.length)return '';
    return `<section class="construction-queue"><h3>${icon('castle')}連続増築 <small>Lv.${chain[chain.length-1].targetLevel}まで手配済み</small></h3><div class="jobs-list">${chain.map(job=>`<div class="job-item${job.shared?' staff-base-job':''}" data-stable-key="job-${esc(jobKey(job))}"><div class="job-top"><span>Lv.${job.targetLevel}へ · ${job.queued?'予約済み':'普請中'}</span><small data-job-clock="${jobKey(job)}">${esc(jobClockText(job))}</small></div>${sharedJobAttribution(job)}<div class="progress"><i data-job-progress="${jobKey(job)}" style="width:${job.queued?0:game.constructionProgress(job)}%"></i></div></div>`).join('')}</div><p class="subtitle">前の工事が終わると、次の段階へ順番に着工します。</p></section>`;
  }
  function buildingAvailability(id,{cost,chain,usedSlots,writable=canMutate()}={}){
    const s=state(),building=(game.buildingCatalog?.()||data.buildings).find(row=>row.id===id);
    if(!building)return{ok:false,state:'waiting',reason:'施設が見つかりません。'};
    if(game.isStaff&&!staffConstructionReady())return{ok:false,state:'waiting',reason:''};
    const queue=chain||buildingChain(id),level=game.buildingLevel?.(id)??s.buildings[id]??0,tail=Math.max(level,...queue.map(job=>job.targetLevel)),maximum=game.buildingMax(id);
    if(tail>=maximum)return{ok:false,state:'complete',reason:queue.length?`Lv.${maximum}まで予約済みです。完成をお待ちください。`:'最高レベルに達しています。'};
    if(s.gameOver)return{ok:false,state:'waiting',reason:'本拠を失いました。新しい物語を始めると普請できます。'};
    const unlock=game.buildingUnlock(id);
    if(!unlock.ok)return{ok:false,state:'locked',reason:unlock.reason||`天守をLv.${unlock.requiredLevel}以上にすると建設・増築できます。`};
    if(!saveEnabled)return{ok:false,state:'waiting',reason:'現在の進行を保存できる状態にしてから普請できます。'};
    if(!writable&&!window.SengokuSyncNotices?.isTransientStatus?.(syncAccess))return{ok:false,state:'waiting',reason:'この端末で最新の進行を確認してから普請できます。'};
    if(s.command<1)return{ok:false,state:'command',reason:'指令が1回必要です。1倍速では20秒ごとに1回復します。'};
    const occupied=usedSlots??constructionCount(Boolean(game.isStaff)),slots=game.constructionSlots();
    if(!queue.length&&occupied>=slots)return{ok:false,state:'slots',reason:`普請枠は${occupied} / ${slots}件を使用中です。施設・城郭・支拠点のいずれかの完成をお待ちください。`};
    const price=(typeof cost==='function'?cost(id):cost)||game.costs(id),missing=Object.keys(resNames).filter(key=>s.resources[key]<(price?.[key]||0));
    if(missing.length)return{ok:false,state:'resources',reason:`${missing.map(key=>resNames[key]).join('・')}が不足しています。上の費用欄で不足量を確認できます。`};
    return{ok:writable,state:'available',reason:queue.length?'指令1回と表示の資源を支払い、前の工事に続く1段階を予約します。追加の普請枠は使いません。':'指令1回と表示の資源を支払い、普請1枠を使って建設・増築します。'};
  }
  function buildingModal(id){
    const domesticBaseId=game.domesticBaseId?.()||state().home,sento=game.isSentoDomestic?.()??game.isSento,muromachi=game.isSecondaryOperator===true;
    const b=(game.buildingCatalog?.()||data.buildings).find(b=>b.id===id);if(!b)return;
    const s=state(),lv=game.buildingLevel?.(id)??s.buildings[id]??0,chain=buildingChain(id),tail=Math.max(lv,...chain.map(job=>job.targetLevel)),max=game.buildingMax(id),canQueue=tail<max,cost=canQueue?game.costs(id):null,governor=game.officer(s.governors[id]),canGov=lv>0,availability=buildingAvailability(id,{cost,chain});
    modal(`${b.name}　${lv?`Lv.${lv} / ${Number.isFinite(max)?max:'上限なし'}`:'未建設'}`,game.isStaff?'共同普請 · 京都御所':muromachi?'上皇専用・室町殿 · 八つの施設':sento?'独立拠点・仙洞御所 · 十二の施設':game.isSento?'鹿児島城 · 六十四の施設':'城下町の発展',`${window.SengokuArt?.facility(id,'facility-modal-art',lv||1)||''}${window.SengokuFacilityRadar?.fromGame(game,b,{level:lv,maximum:max,job:chain[0],jobKey,layout:'detail'})||''}${game.isStaff?'<p class="notice staff-base-note">共同の城下町で成長を共有します。予約した領主が自分の資源と指令1回を支払います。奉行はあなた個人の任命です。</p>':''}${sento?'<p class="notice sento-development-note">仙洞御所は本人専用の独立拠点です。十二の施設と城郭はLv.200が上限で、最大まで整備されています。京都御所から受ける強化は別の特典として領国の能力に反映します。</p>':''}${id==='keep'?`<button type="button" class="button small full level-guide-entry" data-action="level-guide" data-id="${domesticBaseId}">${icon('book')}レベル上げガイド</button>`:''}<p>${esc(b.description)}</p><div class="stat-row"><span>${sento?'仙洞御所での育成':'現在の効果'} · Lv.${lv}</span><b>${buildingOutput(id)}</b></div>${facilityMaintenanceHtml(id,lv,canQueue?tail+1:null)}<button class="button small full" style="margin:13px 0" data-action="preview-art" data-kind="facility" data-id="${id}">${icon('eye')}${Math.min(max,32)}段階の姿を見る</button>${buildingQueueHtml(id,chain)}${canQueue?`<h3>${chain.length?`次の増築を予約 · Lv.${tail+1}へ`:lv?`Lv.${lv+1}へ増築`:'Lv.1を建設'}</h3><p>1回の操作で1段階を手配し、その資源と指令1回を今支払います。同じ施設の予約はまとめて普請1枠を使います（同時${game.constructionSlots()}枠）。</p>${costHtml(cost)}<div class="facility-order-status" data-building-availability="${id}" data-building-state="${availability.state}"${availability.reason?'':' hidden'}><p id="building-order-reason-${id}" data-building-order-reason aria-live="polite">${esc(availability.reason)}</p><button type="button" class="button small" data-building-next-step="slots" data-action="command-activity" data-filter="construction"${availability.state==='slots'?'':' hidden'}>${icon('calendar')}普請の完成予定を見る</button><button type="button" class="button small" data-building-next-step="locked" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="keep"${availability.state==='locked'&&id!=='keep'?'':' hidden'}>${icon('castle')}天守を確認・増築</button></div><button type="button" class="button small" data-action="resource-planner" data-kind="building" data-id="${esc(id)}">${icon('coins')}資源が揃う目安</button><p class="subtitle">施設の効果と表示レベルは、各段階の完成時に上がります。予約の取り消しはできません。</p>`:`<div class="notice">${chain.length?`Lv.${max}まで予約済みです。完成をお待ちください。`:'最高レベルに達しています。'}</div>`}${canGov?`<hr class="divider"><div class="stat-row"><span>奉行</span><b>${governor?esc(governor.name):'未任命'}</b></div><p>${esc(game.governorDescription?.(id)||governorHelp[id]||b.description)}軍団との兼任はできません。任命時の指令・金銭は不要です。任命中は金銭${num(data.maintenance.governorMonthlyGold)}／月を在任時間に応じて支払います。</p><button class="button small gold" style="margin-top:14px" data-action="pick-governor" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${id}">${icon('users')}奉行を選ぶ</button>`:''}`,`<button class="button" data-action="close">閉じる</button>${canQueue?`<button class="button primary" data-action="upgrade" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="${id}" aria-describedby="building-order-reason-${id}" ${availability.ok?'':'disabled'}>${icon('castle')}${chain.length?'次の増築を予約':game.isStaff?'共同普請する':lv?'増築する':'建設する'}</button>`:''}`,'building',{id,domesticBaseId});
  }

  let worldMapController=null,worldMapElement=null,worldMapMarchUnsubscribe=null,worldMapMarchGeneration=0,fieldController=null,heroController=null,roamingController=null,covertController=null,courtController=null,courtManagementRequested=false,courtNotificationRequested='',courtNegotiationTarget='';
  let regionalAttackRegion='all',regionalAttackQuery='',regionalAttackSourceCastleId='',regionalAttackSignature='';
  function campaignOwnerInfo(c){
    const info=window.SengokuTerritoryOwners?.read?.(c?.id)||window.SengokuTerritoryOwners?.describe?.(c?.id);
    if(info)return info;
    return c?.id===staffBaseId?{status:'shared',label:'朝廷の共同領地',relation:'shared',owners:[],detail:'京都御所は朝廷の共同拠点です。'}:{status:'unknown',label:'領主情報を確認中',relation:'unknown',owners:[],detail:'公開されている領主の情報を確認しています。'};
  }
  function campaignCastleOwnership(c){const info=campaignOwnerInfo(c);return{...c,ownerLabel:info.label+(info.stale?'（前回確認）':''),ownerRelation:info.stale?'unknown':info.relation};}
  function campaignOwnerMarkup(c,compact=false){
    const info=campaignOwnerInfo(c),relation=['self','ally','other','shared','vacant','unknown'].includes(info.relation)?info.relation:'unknown',owners=Array.isArray(info.owners)?info.owners:[],shared=c?.id===staffBaseId;
    const relationText={self:'あなたの領地',ally:'同盟の領地',other:'他の領主',shared:'共同領地',vacant:'空き拠点',unknown:'未確認'}[relation];
    const named=shared?[]:compact?owners.slice(0,1):owners;
    const people=named.map(person=>`<span class="territory-owner-person">${window.SengokuAvatar?.markup?.({id:person.playerId,name:person.name,avatarVersion:person.avatarVersion},'inline')||''}${window.SengokuCityHonors?.slot?.(person.playerId,{cityId:c.id,compact:true})||''}<span class="territory-owner-name">${esc(person.name)}</span></span>`).join('');
    const title=[info.label,owners.map(person=>person.name).join('、'),info.detail].filter(Boolean).join(' · ');
    return `<span class="territory-owner ${compact?'is-compact':''} is-${relation}${info.stale?' is-stale':''}" data-territory-owner="${esc(c?.id||'')}" title="${esc(title)}"><span class="territory-owner-caption">公開領主</span><span class="territory-owner-people">${people||`<span class="territory-owner-name">${esc(info.label)}</span>`}${compact&&owners.length>1&&!shared?`<span class="territory-owner-more">ほか${owners.length-1}名</span>`:''}</span><span class="territory-owner-relation">${esc(info.stale?'前回確認':relationText)}</span>${!compact&&info.detail?`<small class="territory-owner-detail">${esc(info.detail)}</small>`:''}</span>`;
  }
  function territoryOwnerGuide(){return `<div class="territory-owner-guide"><p><strong>拠点名の下に、現在の領主を表示</strong><span>公開領主は共有フィールドの持ち主です。戦役の勢力・自領は、あなたの進行を表します。</span></p><button type="button" class="button small" data-action="refresh-territory-owners">${icon('refresh')}領主情報を更新</button></div>`;}
  function refreshTerritoryOwnerSurfaces(){if(currentView==='map')preserveInteraction($('#main'),render);refreshActiveModal();}
  function courtEstateHolding(){return window.SengokuCourtEstate?.holding?.()||null;}
  function courtEstateInheritanceMarkup(estate){return estate?.effects?.enhancements?.active===true&&estate.effects.enhancements.mode==='maximum'?'<p class="estate-inheritance-note"><strong>京都御所の強化を継承</strong> · 仙洞御所と京都御所で高い方の城郭・施設レベルを能力計算に適用します。</p>':'';}
  function courtEstateCastle(c){if(c?.id!==staffBaseId)return c;const estate=courtEstateHolding();return estate?{...c,owner:state().clan,level:estate.castleLevel,courtShared:true,reachable:false,sharedKeepLevel:estate.buildings.keep}:c;}
  function courtEstateMapNotice(){const estate=courtEstateHolding();return estate?`<section class="estate-map-notice"><div><h3>京都御所 · あなたの共同領地</h3><p>${esc(estate.home.name)}の本拠と共に、${esc(estate.role.title)}として城郭・施設を育てられます。</p>${courtEstateInheritanceMarkup(estate)}</div><button class="button gold" data-action="court-estate">共同領地を強化</button></section>`:'';}
  function courtEstateDetail(){const estate=courtEstateHolding();if(!estate)return '';return `<div class="estate-map-detail"><div class="castle-banner">${window.SengokuArt?.castle(staffBaseId,'castle-detail-art',Math.max(estate.castleLevel,estate.buildings.keep||1))||''}</div><div class="castle-info"><div class="eyebrow">山城 · 朝廷の領地</div><h2>京都御所</h2>${campaignOwnerMarkup({id:staffBaseId})}<span class="estate-shared-mark">自領 · 共同領地</span><p>本拠は${esc(estate.home.name)}。京都御所は役職者で共有するあなたの領地です。</p>${courtEstateInheritanceMarkup(estate)}<div class="stat-row"><span>城郭</span><b>Lv.${estate.castleLevel} / 128</b></div><div class="stat-row"><span>天守</span><b>Lv.${estate.buildings.keep||0} / 32</b></div><div class="stat-row"><span>共同普請</span><b>${estate.jobs}件</b></div></div>${estate.effects?.active?`<section class="estate-map-effects"><h3>一般拠点と同じ領地効果</h3><p>城郭の基礎収入 / 月：${Object.entries({gold:"金銭",rice:"兵糧",wood:"木材",stone:"石材"}).map(([key,label])=>`${label} ${num(estate.effects.baseIncome[key])}`).join("・")}</p><p>兵数上限の基礎加算 +${num(estate.effects.baseTroopCapacity)}人</p><small>収入は個人補正前。維持費と領有城数も一般拠点と同じ規則で合算します。</small></section>`:""}<p>京都御所の強化は全役職者へ反映されます。あなたの本拠と個人の城下町はそのまま育てられます。</p><button class="button gold full" data-action="court-estate">城郭・施設を強化</button><button class="button small full" data-view="court">京都御所の業務へ</button></div>`;}
  function refreshCourtEstateSurfaces(){if(currentView!=='map')return;if(selectedCastle===staffBaseId&&!game.isStaff&&!courtEstateHolding())selectedCastle=state().home;preserveInteraction($('#main'),render);}
  function campaignCastleGrowth(c){
    if(c.courtShared){const keep=Number(c.sharedKeepLevel)||0;return window.SengokuArt?.castleGrowthInfo?.(c.id,{castleLevel:c.level,keepLevel:keep,home:true})||{castleLevel:c.level,keepLevel:keep,level:Math.max(c.level,keep),source:'城郭',summary:`天守 Lv.${keep} · 城郭 Lv.${c.level}`};}
    const s=state(),retained=c.id==='kagoshima'&&game.canManageRetainedDomestic?.(),home=(c.id===s.home||retained)&&c.owner===s.clan,keep=home&&(!game.isStaff||c.id!==staffBaseId||staffConstructionReady())?(retained?s.buildings.keep:game.isSento?s.sentoDevelopment?.buildings.keep??1:game.buildingLevel?.('keep')??s.buildings.keep):undefined;
    return window.SengokuArt?.castleGrowthInfo?.(c.id,{castleLevel:c.level,keepLevel:keep,home})||{castleLevel:Number(c.level)||1,keepLevel:keep??null,level:Number(c.level)||1,source:'城郭',summary:(home?(keep===undefined?'天守 未取得':`天守 Lv.${keep}`)+' · ':'')+`城郭 Lv.${Number(c.level)||1}`};
  }
  function campaignCastleAppearance(marker){
    if(!marker||marker.cluster)return null;
    if(marker.branch)return window.SengokuBranches?.mapAppearance?.(marker)||null;
    const growth=campaignCastleGrowth(marker),appearance=campaignCastleOwnerAppearance(marker),tile=window.SengokuArt?.tileInfo?.('castle',marker.id,growth.level,appearance);if(!tile)return null;
    const art=window.SengokuArt?.castle?.(marker.id,'campaign-map-castle-art',growth.level,appearance);if(!art)return null;
    return{html:`<span class="campaign-map-castle" data-castle-level="${growth.castleLevel}" data-keep-level="${growth.keepLevel??''}" data-appearance-level="${tile.level}" data-castle-expanded="${tile.finalStage===true}">${art}<span class="campaign-map-castle-level" aria-hidden="true">${growth.source}${tile.level}</span>${marker.home?'<span class="campaign-map-home-mark" aria-hidden="true">本拠</span>':marker.courtShared?'<span class="campaign-map-shared-mark" aria-hidden="true">共同領地</span>':''}</span>`,label:[marker.name||tile.name,growth.summary,marker.courtShared?'共同領地':marker.owner,marker.home?'本拠':'',marker.restrictedLabel||(marker.disabled?'専用拠点':''),marker.reachable?'進軍候補':''].filter(Boolean).join(' ')};
  }
  function campaignCastleTooltip(marker){
    if(!marker||marker.cluster)return null;
    if(marker.branch)return{title:marker.name,description:`Lv.${marker.level} · ${marker.fallen?'陥落':marker.building?'普請中':'防衛中'}`,detail:[window.SengokuDurabilityUI?.summary(game.branch?.(marker.id)?.durability),'本城の方位を示す配置です。史実の所在地・距離ではありません。'].filter(Boolean).join(' · ')};
    const growth=campaignCastleGrowth(marker);
    const location=Number.isFinite(marker.lat)&&Number.isFinite(marker.lon)?`${marker.lat.toFixed(4)}°N ${marker.lon.toFixed(4)}°E`:'';
    return{title:marker.name,description:[campaignOwnerInfo(marker).label,marker.courtShared?'自領 · 共同領地':'戦役勢力 '+marker.owner,growth.summary,marker.home?'本拠':'',marker.restrictedLabel||(marker.disabled?'専用拠点':''),marker.reachable?'進軍候補':''].filter(Boolean).join(' · '),detail:[marker.courtShared?'役職者が共有する京都御所':`${Number(marker.troops||0).toLocaleString('ja-JP')}兵`,!marker.courtShared&&window.SengokuDurabilityUI?.summary(game.castle(marker.id)?.durability),location].filter(Boolean).join(' · ')};
  }
  function destroyWorldMap(){
    worldMapMarchGeneration++;
    worldMapMarchUnsubscribe?.();worldMapMarchUnsubscribe=null;
    worldMapController?.destroy();worldMapController=null;worldMapElement=null;
  }
  function subscribeWorldMapMarches(controller){
    const generation=++worldMapMarchGeneration;
    // Travel already combines local and online journeys with the same clock
    // used by the shared field. Only update the overlay, never the camera.
    worldMapMarchUnsubscribe=window.SengokuTravelUI?.subscribe?.((data,clock)=>{
      if(generation!==worldMapMarchGeneration||worldMapController!==controller||currentView!=='map'||startPending)return;
      const playerId=window.SengokuSocial?.getUser?.()?.id;
      const marches=(Array.isArray(data?.active)?data.active:[]).filter(m=>['castle','branch','field'].includes(m?.kind)&&m.status==='marching'&&(!m.actorPlayerId||m.actorPlayerId===playerId));
      controller.updateMarches?.(marches,{...clock});
      if(typeof activeModal!=='undefined'&&activeModal==='regional-attacks')refreshRegionalAttackProgress(data,clock);
    })||null;
  }
  function syncWorldMap(){
    if(currentView==='map'){window.SengokuCourtEstate?.ensure?.();window.SengokuTerritoryOwners?.ensure?.();}
    const container=$('#world-map');
    if(currentView!=='map'||startPending||!container){destroyWorldMap();return;}
    if(!window.SengokuWorldMap){container.innerHTML='<p class="notice">地図を読み込めませんでした。再読み込みしてください。</p>';return;}
    if(window.SengokuWorldMap.prepareGeography?.(container,syncWorldMap)===false)return;
    const s=state(),reachable=new Set(game.attackTargetIds()),options={stateKey:'campaign-map',initialView:'home',restoreView:false,castles:data.castles.map(c=>campaignCastleOwnership(courtEstateCastle({...c,...s.castles[c.id],reachable:reachable.has(c.id)}))),selectedId:selectedCastle,region:mapRegion,clan:s.clan,isAdmin:game.isAdmin,isStaff:game.isStaff,isSento:Boolean(game.isSento),isSecondaryOperator:game.isSecondaryOperator===true,isNabeshima:game.isNabeshima===true,isMilitaryOfficer:game.isMilitaryOfficer===true,canAccessCourtEstate:Boolean(courtEstateHolding()),homeId:s.home,treaties:s.treaties,turn:s.turn,showMarches:true,markerSize:56,heroes:[window.SengokuHeroMap?.fromGame?.(game,'map')].filter(Boolean),onHeroSelect:hero=>showFieldHero(hero),branches:window.SengokuBranches?.mapBranches?.(game)||[],onBranchSelect:(parentId,branchId)=>{selectedCastle=parentId;const parent=game.castle(parentId),branch=state().branches?.find(row=>row.id===branchId);if(parent?.owner===state().clan||!branch?.level||branch.fallen)castleUpgradeModal(parentId);else battleModal(parentId,false,branchId);},markerAppearance:campaignCastleAppearance,cacheMarkerPresentation:true,markerTooltip:campaignCastleTooltip,crestFor:name=>window.SengokuKamon?.url(name),onSelect:id=>{if(id==='edo'&&!game.isAdmin||id===staffBaseId&&!game.isStaff&&!courtEstateHolding()||id==='sento_gosho'&&!game.isSento||id==='muromachi_dono'&&!game.isSecondaryOperator)return;selectedCastle=id;preserveInteraction($('#main'),render);}};
    if(worldMapController&&worldMapElement===container)worldMapController.update(options);
    else{
      destroyWorldMap();worldMapElement=container;
      worldMapController=window.SengokuWorldMap.mount(container,options);
      if(worldMapController)subscribeWorldMapMarches(worldMapController);
    }
  }
  function renderMap(){if(!selectedCastle||selectedCastle==='edo'&&!game.isAdmin)selectedCastle=game.attackTargets().sort((a,b)=>a.troops-b.troops)[0]?.id||state().home;const owned=game.ownedCastleIds(),estate=courtEstateHolding(),ownedCount=owned.length+(estate&&!owned.includes(staffBaseId)?1:0),reachable=new Set(game.attackTargetIds());return heading('天下地図','城と領土','城を選んで戦況を確認し、進軍先を決めます。本拠の絵姿は天守と城郭の高い方のレベルに連動します。')+'<div id="hero-map-sortie">'+heroSortieMarkup('map',selectedCastle)+'</div>'+`<div class="toolbar map-toolbar"><div class="search-box">${icon('search')}<input id="castle-search" class="input" type="search" value="${esc(mapQuery)}" placeholder="城名・領主名・勢力・国名で探す" aria-label="城を検索"><button type="button" class="button input-list-button" data-action="catalog-input-list" data-kind="territory" data-input-id="castle-search" aria-label="城一覧から検索候補を選ぶ">一覧</button></div><select id="map-region" class="select" aria-label="地図の地方"><option value="all">全国${data.castles.length}城</option>${[...new Set(data.castles.map(c=>c.region))].map(r=>`<option ${mapRegion===r?'selected':''}>${r}</option>`).join('')}</select><button class="button small strategy-map-open" data-action="strategy">${icon('book')}軍師AI<span data-strategy-status>${strategyRun?.active?'実行中':'作戦を考える'}</span></button><button class="button small" data-action="strategy-stop" data-strategy-stop ${strategyRun?.active?'':'hidden'}>自動進軍を停止</button><button class="button small" data-view="covert">${icon('eye')}派遣部隊</button><button class="button small" data-view="court">${icon('scroll')}京都御所</button>${edoSalvoEntry('button small gold')}<button class="button small primary" data-action="regional-attack-open">${icon('swords')}地域から出陣</button><button class="button small" data-action="map-marches">${icon('flag')}進軍を見る</button><button type="button" class="button small gold map-troop-recall-open" data-action="review-map-troop-recall" aria-haspopup="dialog">${icon('users')}全軍を帰還</button><button class="button small" data-action="map-home">${icon('castle')}本拠へ</button><button class="button small" data-action="map-fit">${icon('expand')}列島全景</button></div>${territoryOwnerGuide()}${courtEstateMapNotice()}${nationalInfrastructureMapNotice()}<div class="world-layout world-layout-real"><section class="geographic-map-panel" aria-label="日本列島の地理に基づく天下地図"><div id="world-map" class="geographic-map-host"></div></section><aside id="castle-detail" class="panel castle-detail">${castleDetail(selectedCastle)}</aside></div><div class="section-heading"><h2>${icon('flag')}拠点一覧</h2><small>自領 ${ownedCount}城${estate?'（京都御所の共同領地を含む）':''} · 全国の進軍候補 ${reachable.size}城</small></div><div id="territory-results">${territoryResults(reachable)}</div><p class="notice map-data-note">海岸線は現代の地理データ、城は城跡・施設の代表地点に基づきます。戦国期の海岸線や国境を測量復元したものではありません。勢力配置・進軍経路はゲーム設定です。</p>`;}
  function campaignAttackSources(){
    const owned=new Set(game.ownedCastleIds()),home=state().home;
    return data.castles.filter(c=>owned.has(c.id)).map(c=>({id:c.id,name:c.name,home:c.id===home}));
  }
  function campaignSourceOptions(selected=''){
    const sources=campaignAttackSources();
    return '<option value=""'+(!selected?' selected':'')+'>自動（最寄りの領地）</option>'+sources.map(c=>`<option value="${esc(c.id)}"${c.id===selected?' selected':''}>${esc(c.name)} · ${c.home?'本拠':'占領領地'}</option>`).join('')+(selected&&!sources.some(c=>c.id===selected)?`<option value="${esc(selected)}" selected disabled>出発拠点を選び直してください</option>`:'');
  }
  function campaignMarchContext(snapshot,clock){
    const s=state(),travel=snapshot||window.SengokuTravelUI?.snapshot?.()||{},world=clock||window.SengokuWorldClock?.snapshot?.()?.clock||{};
    return{marches:[...(game.getMarchStatuses?.()||[s.march,...(s.marchQueue||[])].filter(Boolean)),...(travel.active||[]),...(travel.history||[])],clock:{...world,elapsedMs:world.elapsedMs??s.turn*60000+(s.realtime?.elapsed||0)*1000},actorPlayerId:String(window.SengokuSocial?.getUser?.()?.id||''),campaignId:s.walking?.campaignId||''};
  }
  function campaignTargetMarchStatus(castleId,branchId='',context=campaignMarchContext()){
    return window.SengokuTravelUI?.targetStatus?.(context.marches,{kind:branchId?'branch':'castle',targetCastleId:castleId,targetBranchId:branchId,actorPlayerId:context.actorPlayerId,campaignId:context.campaignId},context.clock)||null;
  }
  function regionalAttackRows(context=campaignMarchContext()){
    const s=state(),reachable=new Set(game.attackTargetIds()),rows=[],sourceIds=game.ownedCastleIds(),sourceReason=regionalAttackSourceCastleId&&!sourceIds.includes(regionalAttackSourceCastleId)?'出発拠点を領有していません。選び直してください。':'';
    for(const base of data.castles){
      const record=s.castles[base.id];if(!record)continue;
      const c={...base,...record},branches=game.activeBranches?.(c.id)||[],source=regionalAttackSourceCastleId||window.SengokuTravel?.nearest?.(sourceIds,c.id)?.sourceCastleId||s.home,court=game.courtAttackPermission?.(source,c.id);
      const reason=s.gameOver?'本拠を失っています。':sourceReason?sourceReason:c.owner===s.clan?'自領の拠点です。':game.canOwnCastle?.(c.id)===false?'共通フィールドで出陣条件を確認できます。':court?.ok===false?court.message:!reachable.has(c.id)?'この拠点への出陣条件を満たしていません。':(s.treaties[c.owner]||0)>s.turn?'同盟期間中の勢力です。':'';
      const common={id:c.id,region:c.region||base.region,province:c.province||base.province,owner:c.owner},march=campaignTargetMarchStatus(c.id,'',context);
      const parentReason=march?.message||sourceReason||reason||(branches.length?'残っている支拠点を先に攻略してください。':'');
      rows.push({...common,branchId:'',name:c.name,troops:c.troops,level:c.level,selectable:!parentReason,reason:parentReason,march,marchClock:context.clock});
      for(const branch of branches){
        const direction=({north:'北',east:'東',south:'南',west:'西'})[branch.direction]||'',march=campaignTargetMarchStatus(c.id,branch.id,context),branchReason=march?.message||sourceReason||reason;
        rows.push({...common,branchId:branch.id,name:window.SengokuBranches?.name?.(game,branch.id)||c.name+'・'+direction+'支拠点',troops:game.branchDefense?.(branch.id)?.force,level:branch.level,selectable:!branchReason,reason:branchReason,march,marchClock:context.clock});
      }
    }
    return rows;
  }
  function regionalAttackShape(rows){return JSON.stringify([regionalAttackRegion,regionalAttackQuery,regionalAttackSourceCastleId,campaignAttackSources(),rows.map(row=>[row.id,row.branchId,row.name,row.owner,row.troops,row.level,row.selectable,row.reason,row.march?.label,row.march?.marches.map(m=>[m.id,m.arrivesAtMs??m.arrivesElapsedMs])])]);}
  function regionalAttackResults(all=regionalAttackRows()){
    regionalAttackSignature=regionalAttackShape(all);
    const rows=all.filter(row=>(regionalAttackRegion==='all'||row.region===regionalAttackRegion)&&catalogMatches([row.name,row.owner,row.province,row.region].join(' '),regionalAttackQuery));
    const regions=[...new Set(data.castles.map(c=>c.region))],available=rows.filter(row=>row.selectable).length;
    return `<p class="regional-attack-count" role="status">${rows.length}拠点 · 部隊を選べる拠点 ${available}</p>`+regions.map(region=>{
      const matches=rows.filter(row=>row.region===region).sort((a,b)=>Number(b.selectable)-Number(a.selectable));if(!matches.length)return '';
      return `<section class="regional-attack-group" aria-label="${esc(region)}の攻撃先"><h3>${esc(region)}<small>${matches.length}拠点</small></h3><div class="regional-attack-list">${matches.map(row=>`<button type="button" class="regional-attack-target${row.march?' is-marching':''}" data-action="regional-attack-target" data-id="${esc(row.id)}" data-branch-id="${esc(row.branchId)}" data-stable-key="regional-attack-${esc(row.id)}-${esc(row.branchId)}"${row.selectable?'':' disabled'}><span class="regional-attack-target-copy"><strong>${esc(row.name)}</strong><span>${esc(row.owner)} · ${esc(row.province)}国</span><small>${row.branchId?'支拠点':'城郭'} Lv.${Number(row.level)||1}${Number.isFinite(row.troops)?' · 守備兵 '+num(row.troops)+'人':''}</small>${row.march?`<small>${row.march.count}部隊が出陣済み · ${window.SengokuTravelUI?.countdownMarkup?.(row.march.marches[0],row.marchClock)||esc(row.march.label)}</small>`:''}</span><span class="regional-attack-target-state">${row.march?esc(row.march.label):row.selectable?'部隊を選ぶ':esc(row.reason)}</span></button>`).join('')}</div></section>`;
    }).join('')+(rows.length?'':'<p class="notice">この条件に合う拠点はありません。地域や検索語を変更してください。</p>');
  }
  function refreshRegionalAttackProgress(snapshot,clock){
    if(activeModal!=='regional-attacks'||!$('#regional-attack-results'))return;
    const source=$('#regional-attack-source'),options=campaignSourceOptions(regionalAttackSourceCastleId);
    if(source&&source._sourceMarkup!==options){patchHTML(source,options);source._sourceMarkup=options;}
    const rows=regionalAttackRows(campaignMarchContext(snapshot,clock));
    if(regionalAttackShape(rows)===regionalAttackSignature)return;
    patchHTML($('#regional-attack-results'),regionalAttackResults(rows));
  }
  function regionalAttackModal(){
    const regions=[...new Set(data.castles.map(c=>c.region))];
    if(regionalAttackRegion!=='all'&&!regions.includes(regionalAttackRegion))regionalAttackRegion='all';
    modal('地域から出陣','出発拠点と攻撃先を選び、部隊を決めて出陣',`<section class="regional-attack-picker"><p>本拠・占領領地から、全国の城・支拠点へ出陣できます。選んだ出発拠点からの距離に応じて進軍時間が変わります。進軍中の攻撃先は、到着と戦果が確定するまで追加出陣できません。</p><div class="regional-attack-controls"><label class="regional-attack-origin" for="regional-attack-source">出発拠点<select id="regional-attack-source" class="select">${campaignSourceOptions(regionalAttackSourceCastleId)}</select></label><label for="regional-attack-region">地域<select id="regional-attack-region" class="select"><option value="all">全国</option>${regions.map(region=>`<option value="${esc(region)}"${region===regionalAttackRegion?' selected':''}>${esc(region)}</option>`).join('')}</select></label><label for="regional-attack-search">城・勢力で探す<input id="regional-attack-search" class="input" type="search" value="${esc(regionalAttackQuery)}" placeholder="城名・勢力・国名"></label></div><button type="button" class="button full" data-action="regional-field-attacks">共通フィールドの領主を選ぶ</button><div id="regional-attack-results">${regionalAttackResults()}</div></section>`,`<button type="button" class="button" data-action="regional-attack-refresh">一覧を更新</button><button type="button" class="button" data-action="close">地図へ戻る</button>`,'regional-attacks');
  }
  function updateRegionalAttackFilter(node){
    if(activeModal!=='regional-attacks'||!node)return false;
    if(node.id==='regional-attack-region')regionalAttackRegion=[...new Set(data.castles.map(c=>c.region))].includes(node.value)?node.value:'all';
    else if(node.id==='regional-attack-search')regionalAttackQuery=String(node.value||'').slice(0,120);
    else if(node.id==='regional-attack-source')regionalAttackSourceCastleId=String(node.value||'');
    else return false;
    patchHTML($('#regional-attack-results'),regionalAttackResults());return true;
  }
  function selectRegionalAttackTarget(id,branchId=''){
    const row=regionalAttackRows().find(row=>row.id===id&&row.branchId===branchId);
    if(!row?.selectable){toast(row?.reason||'拠点の状況が変わりました。攻撃先を選び直してください。');patchHTML($('#regional-attack-results'),regionalAttackResults());return;}
    battleModal(id,false,branchId,regionalAttackSourceCastleId);
    const picker=$('#battle-army-picker');picker?.scrollIntoView?.({block:'start',behavior:'instant'});picker?.querySelector?.('button:not([disabled]),select:not([disabled])')?.focus?.({preventScroll:true});
  }
  function territoryRows(query,reachable,s){
    const targets=[],owned=[],others=[];
    for(const base of data.castles){
      if(mapRegion!=='all'&&base.region!==mapRegion)continue;
      const c=courtEstateCastle({id:base.id,name:base.name,province:base.province,region:base.region,owner:s.castles[base.id].owner});
      if(territoryState==='own'&&c.owner!==s.clan||territoryState==='reachable'&&!reachable.has(c.id))continue;
      if(territoryState==='damaged'){
        if(c.courtShared||c.owner!==s.clan)continue;
        const repair=game.castle(c.id)?.durability;
        if(!repair||repair.current>=repair.max)continue;
      }
      if(query){
        const info=campaignOwnerInfo(c),names=(info.owners||[]).map(person=>person.name);
        if(!catalogMatches([c.name,c.owner,c.province,c.region,info.label,...names].join(' '),query))continue;
      }
      if(reachable.has(c.id))targets.push(c);
      else if(c.owner===s.clan)owned.push(c);
      else others.push(c);
    }
    return [...targets,...owned,...others];
  }
  function territoryResults(reachable=new Set(game.attackTargetIds())){
    const s=state(),filtered=mapRegion!=='all'||mapQuery||territoryState!=='all';
    const list=territoryRows(mapQuery,reachable,s),pages=Math.max(1,Math.ceil(list.length/4));territoryPage=Math.max(1,Math.min(territoryPage,pages));return `${catalogChips('territory',territoryState,[['all','すべて'],['own','自領'],['reachable','進軍候補'],['damaged','自領の修復中']])}<div class="catalog-result-summary"><p role="status"><strong>${list.length}</strong> / ${data.castles.length}城</p><button type="button" class="text-link" data-action="catalog-reset" data-kind="territory"${filtered?'':' disabled'}>条件をリセット</button></div><div class="territory-list all-territories">${list.slice((territoryPage-1)*4,territoryPage*4).map(row=>{const c=courtEstateCastle(game.castle(row.id)),growth=campaignCastleGrowth(c);return `<button class="territory-row ${selectedCastle===c.id?'active':''}" data-action="select-castle" data-id="${c.id}" ${c.id==='edo'&&!game.isAdmin?'disabled title="選択不可"':c.id===staffBaseId&&!game.isStaff&&!c.courtShared?'disabled title="選択不可"':''}>${window.SengokuArt?.castle(c.id,'territory-art',growth.level,campaignCastleOwnerAppearance(c))||''}<div class="territory-name">${clanCrest(c.owner,23)}${esc(c.name)}${campaignOwnerMarkup(c,true)}<small>${c.courtShared?'自領 · 共同領地':'戦役勢力 '+esc(c.owner)} · ${esc(c.province)}</small><br><small>${growth.summary}</small></div><div class="territory-numbers"><small>${c.courtShared?'朝廷の共有':num(c.troops)+'兵'}</small>${c.courtShared?'':durabilityMarkup(c,'castle',{compact:true})}<span class="territory-label ${c.owner===s.clan?'own':reachable.has(c.id)?'reachable':''}">${c.id==='edo'&&!game.isAdmin?'選択不可':c.id===staffBaseId&&!game.isStaff&&!c.courtShared?'選択不可':c.courtShared?'共同領地':c.owner===s.clan?'自領':reachable.has(c.id)?'進軍候補':'出陣条件あり'}</span></div></button>`;}).join('')||'<div class="empty catalog-empty"><p>条件に合う拠点はありません。</p><button type="button" class="button" data-action="catalog-reset" data-kind="territory">すべての拠点を表示</button></div>'}</div>${pageControls('territory-page',territoryPage,pages,`${list.length}城`)}`;
  }

  let edoSalvoBusy=false;
  function edoSalvoPendingKey(owner,campaignId){return 'sengoku-edo-salvo-v1:'+encodeURIComponent(owner)+':'+encodeURIComponent(campaignId);}
  function pendingEdoSalvo(){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||''),campaignId=state().walking?.campaignId;if(!owner||!campaignId)return null;
    try{const row=JSON.parse(localStorage.getItem(edoSalvoPendingKey(owner,campaignId))||'null'),p=row?.payload,q=row?.review,integer=n=>Number.isSafeInteger(n)&&n>=0;
      if(row?.playerId!==owner||row.campaignId!==campaignId||typeof row.requestId!=='string'||!/^[A-Za-z0-9_-]{8,90}$/.test(row.requestId)||!integer(row.expectedRevision)||!Array.isArray(p?.targets)||!p.targets.length||p.targets.length>35||p.targets.some(t=>!['castle','branch'].includes(t?.kind)||typeof t.targetId!=='string')||!integer(p.troops)||p.troops<300||typeof p.confirmationKey!=='string'||!p.confirmationKey||typeof p.tactic!=='string')return null;
      if(q?.ok!==true||q.confirmationKey!==p.confirmationKey||JSON.stringify(q.targets)!==JSON.stringify(p.targets)||q.troops!==p.troops||q.tactic!==p.tactic||q.commandCost!==p.targets.length||!integer(q.foodCost)||!Array.isArray(q.allocations)||q.allocations.length!==p.targets.length||q.allocations.some((a,i)=>a?.kind!==p.targets[i].kind||a.targetId!==p.targets[i].targetId||!integer(a.troops)||a.troops<300||!integer(a.foodCost)||!Array.isArray(a.army)||a.army.some(id=>typeof id!=='string'))||q.allocations.reduce((n,a)=>n+a.troops,0)!==p.troops||q.allocations.reduce((n,a)=>n+a.foodCost,0)!==q.foodCost)return null;
      return row;
    }catch(_){}
    return null;
  }
  function edoSalvoEntry(className='button gold'){
    const pending=pendingEdoSalvo();if(!pending&&!window.SengokuEdoSalvoUI?.eligible?.(game))return '';
    return `<button type="button" class="${esc(className)}" data-action="open-edo-salvo" aria-haspopup="dialog">${icon('swords')}${pending?'一斉攻撃の結果を確認':'江戸城の一斉攻撃'}</button>`;
  }
  function edoSalvoHelpers(){return{linked:syncAccess.linked,writable:!edoSalvoBusy,writableReason:'一斉攻撃の受付を確認しています。'};}
  function edoSalvoReviewReason(context){
    if(!context||context.scope!==armyPlanScope())return '領主や進行が変わりました。一斉攻撃を開き直してください。';
    if(edoSalvoBusy||fieldActionPending)return '一斉攻撃の結果を確認しています。';
    if(!syncAccess.linked||!window.SengokuSocial?.getUser?.())return '接続・保存を確認してから一斉攻撃できます。';
    const pending=pendingEdoSalvo();if(pending&&context.review?.confirmationKey===pending.payload.confirmationKey)return '';
    if(context.error)return context.error;
    if(!context.review)return '出陣内容を確認してください。';
    if(!saveEnabled||!canMutate())return !saveEnabled?'進行を保存できる状態にしてください。':syncMessage();
    const q=game.edoSalvoQuote(context.review.targets,{troops:context.review.troops,tactic:context.review.tactic});
    if(q.confirmationKey!==context.review.confirmationKey)return '兵数・武将・攻撃先が変わりました。「選択へ戻る」で確認し直してください。';
    return q.ok?'':q.message;
  }
  function drawEdoSalvo(){
    const c=activeModalContext,ui=window.SengokuEdoSalvoUI;if(!ui||!c||c.scope!==armyPlanScope()){closeModal();return;}
    const pending=pendingEdoSalvo(),review=c.review,helpers=edoSalvoHelpers();
    const body=review?ui.renderReview(game,review,{...helpers,reason:pending?'前回の一斉攻撃の受付を確認します。部隊や費用は重複しません。':edoSalvoReviewReason(c)}):ui.render(game,c.draft,helpers);
    const footer=review?`<button type="button" class="button" data-action="close">閉じる</button><button type="button" class="button" data-action="edo-salvo-back"${pending?' disabled':''}>選択へ戻る</button><button type="button" class="button gold" data-action="confirm-edo-salvo">${pending?'前回の出陣結果を確認':'選んだ拠点へ一斉出陣'}</button>`:'<button type="button" class="button" data-action="close">閉じる</button>';
    modal('江戸城の一斉攻撃','残り指令回数まで、天下地図の攻撃先を選べます。',body,footer,'edo-salvo',c);
    if(!review){const selected=new Set(c.draft.targets.map(t=>t.kind+':'+t.targetId));for(const node of $('#modal-content').querySelectorAll('[data-edo-salvo-target]'))node.checked=selected.has(node.dataset.edoSalvoKind+':'+node.dataset.edoSalvoTarget);}
  }
  function openEdoSalvo(){
    if(edoSalvoBusy)return;
    const ui=window.SengokuEdoSalvoUI,pending=pendingEdoSalvo();if(!ui||!pending&&!ui.eligible(game)){toast('江戸城領主の一斉攻撃を開いてください。',true);return;}
    const draft=ui.createDraft(game),review=pending?.review||null;
    activeModalContext={scope:armyPlanScope(),draft,review,error:''};activeModal='edo-salvo';drawEdoSalvo();
  }
  function updateEdoSalvoInput(node){
    if(activeModal!=='edo-salvo'||!node?.dataset||(!node.dataset.edoSalvoField&&!node.dataset.edoSalvoTarget))return false;
    const c=activeModalContext;if(!c||c.review||edoSalvoBusy)return true;
    const patch=node.dataset.edoSalvoTarget?{target:{kind:node.dataset.edoSalvoKind,targetId:node.dataset.edoSalvoTarget},selected:node.checked}:{[node.dataset.edoSalvoField]:node.value},result=window.SengokuEdoSalvoUI.updateDraft(game,c.draft,patch);
    if(!result.ok)toast(result.message,true);if(node.dataset.edoSalvoTarget)drawEdoSalvo();else preserveInteraction($('#modal-content'),drawEdoSalvo);return true;
  }
  function reviewEdoSalvo(){
    const c=activeModalContext;if(activeModal!=='edo-salvo'||!c||edoSalvoBusy)return;
    const q=window.SengokuEdoSalvoUI.quote(game,c.draft);if(!q.ok){toast(q.message,true);return;}c.review=JSON.parse(JSON.stringify(q));c.error='';drawEdoSalvo();
  }
  async function requestEdoSalvo(review){
    const social=window.SengokuSocial,sync=window.SengokuCloudSync,owner=String(social?.getUser?.()?.id||''),campaignId=state().walking?.campaignId,epoch=roleEpoch;
    if(!owner||!campaignId||!social?.edoSalvoRequest||!sync?.getStatus?.().linked)throw Error('接続・保存を確認してから一斉攻撃できます。');
    if(fieldActionPending)throw Error('実行中の操作結果を確認してから出陣してください。');
    const verify=()=>{if(String(social.getUser?.()?.id||'')!==owner||roleEpoch!==epoch||state().walking?.campaignId!==campaignId)throw Object.assign(Error('領主や物語が変わったため、以前の一斉攻撃の反映を停止しました。'),{code:'STALE_IDENTITY'});};
    const key=edoSalvoPendingKey(owner,campaignId);let operation=pendingEdoSalvo(),sent=false,received=false,resumePolling;const recovering=!!operation;
    const clear=()=>{try{if(pendingEdoSalvo()?.requestId===operation?.requestId)localStorage.removeItem(key);}catch(_){};};
    if(!recovering){
      await(window.SengokuWorldClock?.ensureFresh?.({maxAgeMs:5000})??window.SengokuWorldClock?.refresh());verify();processWorldClock();
      if(!requireWritable()||!save())throw Error('最新の兵数と指令を保存してから出陣してください。');
    }else if(review.confirmationKey!==operation.payload.confirmationKey)throw Error('先に前回の一斉攻撃の結果を確認してください。');
    fieldActionPending=true;refreshLiveControls();
    try{
      resumePolling=sync.pausePolling?.();
      if(!recovering){
        const flushed=await sync.flushConfirmed();verify();if(!flushed?.ok||!sync.getStatus().writable)throw Error('最新の兵数と指令を同期できませんでした。');
        const q=game.edoSalvoQuote(review.targets,{troops:review.troops,tactic:review.tactic});if(!q.ok||q.confirmationKey!==review.confirmationKey)throw Object.assign(Error(q.ok?'兵数・武将・攻撃先が変わりました。内容を確認し直してください。':q.message),{code:'EDO_SALVO_CHANGED'});
        const payload={campaignId,targets:review.targets.map(({kind,targetId})=>({kind,targetId})),troops:review.troops,tactic:review.tactic,confirmationKey:review.confirmationKey};
        operation={playerId:owner,campaignId,requestId:crypto.randomUUID(),deviceId:sync.getDevice().id,expectedRevision:sync.getStatus().revision,payload,review};const stored=JSON.stringify(operation);localStorage.setItem(key,stored);if(localStorage.getItem(key)!==stored)throw Error('出陣の受付番号を保存できません。');
      }
      verify();sent=true;const response=await social.edoSalvoRequest('/edo/salvo',{method:'POST',recovery:recovering,data:{...operation.payload,requestId:operation.requestId,deviceId:sync.getDevice().id,expectedRevision:operation.expectedRevision}});verify();
      const r=response?.salvo,p=operation.payload,integer=n=>Number.isSafeInteger(n)&&n>=0,allocations=r?.allocations,planned=operation.review.allocations;
      if(response?.ok!==true||String(response.user?.id||'')!==owner||response.save?.state?.walking?.campaignId!==campaignId||!integer(response.revision)||typeof response.idempotent!=='boolean'||r?.requestId!==operation.requestId||r?.campaignId!==campaignId||r?.troops!==p.troops||r?.commandCost!==p.targets.length||JSON.stringify(r?.targets)!==JSON.stringify(p.targets)||!integer(r.foodCost)||r.foodCost!==operation.review.foodCost||!Array.isArray(r.marchIds)||r.marchIds.length!==p.targets.length||new Set(r.marchIds).size!==r.marchIds.length||!Array.isArray(allocations)||allocations.length!==p.targets.length||allocations.some((a,i)=>a?.kind!==p.targets[i].kind||a.targetId!==p.targets[i].targetId||a.marchId!==r.marchIds[i]||!integer(a.troops)||a.troops!==planned[i].troops||!integer(a.foodCost)||a.foodCost!==planned[i].foodCost||JSON.stringify(a.army)!==JSON.stringify(planned[i].army))||allocations.reduce((n,a)=>n+a.troops,0)!==p.troops||allocations.reduce((n,a)=>n+a.foodCost,0)!==r.foodCost)throw Object.assign(Error('一斉攻撃の受付内容を確認できませんでした。前回の結果を確認してください。'),{code:'EDO_SALVO_RECEIPT_INVALID'});
      received=true;operation={...operation,committed:true};localStorage.setItem(key,JSON.stringify(operation));if(response.clock)window.SengokuWorldClock?.accept(response.clock);
      let adopted=await sync.acceptSnapshot(response,{reason:'edo-salvo'});verify();if(!adopted?.ok){const refreshed=await sync.refresh();verify();adopted={ok:refreshed?.ok===true&&Number.isSafeInteger(sync.getStatus().revision)&&sync.getStatus().revision>=response.revision};}
      if(!adopted?.ok)throw Object.assign(Error('一斉攻撃の結果を同期しています。前回の結果を確認してください。'),{code:'EDO_SALVO_RECONCILE_PENDING'});
      for(const march of response.marches||[])window.SengokuTravelUI?.record?.(march);clear();return response;
    }catch(error){
      if(!received&&!operation?.committed&&error.status>=400&&error.status<500&&![401,408,429].includes(Number(error.status))&&error.retryable!==true&&!['STALE_IDENTITY','EDO_SALVO_SYNC_REQUIRED'].includes(error.code))clear();
      if(sent&&owner===String(social.getUser?.()?.id||'')&&epoch===roleEpoch&&campaignId===state().walking?.campaignId)try{await sync.refresh();}catch(_){}throw error;
    }finally{resumePolling?.();fieldActionPending=false;refreshLiveControls();window.SengokuTravelUI?.refresh?.();queueWorldProgress();}
  }
  async function confirmEdoSalvo(){
    const context=activeModalContext,reason=edoSalvoReviewReason(context);if(activeModal!=='edo-salvo'||reason){if(reason)toast(reason,true);return;}
    edoSalvoBusy=true;refreshLiveControls();
    try{const response=await requestEdoSalvo(context.review);if(context.scope!==armyPlanScope())return;if(activeModal==='edo-salvo'&&activeModalContext===context)closeModal();preserveInteraction($('#main'),render);toast(response.salvo?.message||'選んだ拠点へ一斉に出陣しました。');}
    catch(error){if(context.scope!==armyPlanScope())return;if(!pendingEdoSalvo())context.error=(error.message||'出陣条件が変わりました。')+'「選択へ戻る」で確認してください。';toast(error.message||'前回の一斉攻撃の結果を確認してください。',true);}
    finally{edoSalvoBusy=false;refreshLiveControls();}
  }
  function refreshEdoSalvo(){
    if(activeModal!=='edo-salvo'||!activeModalContext)return;const c=activeModalContext;if(c.scope!==armyPlanScope()){closeModal();return;}
    if(c.review){const node=$('[data-edo-salvo-review-status]'),reason=edoSalvoReviewReason(c);if(node){node.textContent=reason;node.hidden=!reason;}}
  }
  function branchDeploymentHelpers(surface='map'){
    return{surface,writable:canMutate()&&saveEnabled&&!branchBookingPending,writableReason:branchBookingPending?'拠点の操作を確認しています。':!saveEnabled?'保存状態を確認してから兵と武将を配置してください。':syncMessage()};
  }
  let troopDismissalDraft=null;
  function pendingTroopDismissal(){
    const playerId=String(window.SengokuSocial?.getUser?.()?.id||''),campaignId=state().walking?.campaignId;if(!playerId||!campaignId)return null;
    const prefix='sengoku-branch-command-pending-v1:'+encodeURIComponent(playerId)+':',records=[];
    try{for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key?.startsWith(prefix))continue;
      try{const record=JSON.parse(localStorage.getItem(key)||'null'),operation=JSON.parse(record?.signature||'null'),payload=record?.payload;
        if(record?.playerId!==playerId||operation?.route!=='/branches/dismiss-troops'||record.branchCampaignId!==campaignId||payload?.campaignId!==campaignId||!Number.isSafeInteger(record.branchSequence)||typeof record.requestId!=='string'||!record.requestId||!Number.isSafeInteger(payload.troops)||payload.troops<1||typeof payload.confirmationKey!=='string'||!payload.confirmationKey||operation.payload?.troops!==payload.troops||operation.payload?.confirmationKey!==payload.confirmationKey)continue;
        records.push({...record,key});
      }catch(_){}
    }}catch(_){}
    return records.sort((a,b)=>(Number(a.createdAt)||0)-(Number(b.createdAt)||0))[0]||null;
  }
  function troopDismissalAmount(){return Number($('#dismiss-troop-amount')?.value??troopDismissalDraft??Math.max(1,Math.min(1000,state().troops)));}
  function troopDismissalReason(quote){
    if(branchBookingPending)return '兵の操作結果を確認しています。';
    if(!saveEnabled)return '保存できる状態を確認してから解雇してください。';
    if(!canMutate())return syncMessage();
    if(state().gameOver)return '新しい時代を始めてから操作してください。';
    if(state().command<1)return '解雇には指令1回が必要です。';
    return quote?.ok?'':quote?.message||'解雇する人数を1人以上の整数で指定してください。';
  }
  function troopDismissalPreview(quote){
    const q=quote||{},refund=q.refund||{};
    return `<dl class="troop-recall-summary" aria-label="解雇時の返還と兵数"><div><dt>戻る金銭</dt><dd>+${num(refund.gold||0)}</dd></div><div><dt>戻る兵糧</dt><dd>+${num(refund.rice||0)}</dd></div><div><dt>解雇後の本隊</dt><dd>${num(q.remainingTroops??state().troops)}<small>人</small></dd></div><div><dt>返還可能な最大人数</dt><dd>${num(q.maxTroops||0)}<small>人</small></dd></div></dl>`;
  }
  function renderTroopDismissal(){
    if(!game.troopDismissalQuote)return '';
    const amount=troopDismissalDraft??Math.max(1,Math.min(1000,state().troops)),quote=game.troopDismissalQuote(Number(amount)),pending=pendingTroopDismissal(),reason=troopDismissalReason(quote);
    return `<section class="panel" data-troop-dismissal-panel aria-labelledby="troop-dismissal-title"><div class="panel-heading"><h2 id="troop-dismissal-title">兵士を解雇・資源返還</h2>${icon('users')}</div><p class="subtitle">本隊の待機兵 ${num(state().troops)}人から、不要な兵士を解雇できます。金銭・兵糧が戻り、維持費も減ります。</p><div class="enlist-form"><label for="dismiss-troop-amount">解雇する人数</label><div class="recruit-amount-controls"><input id="dismiss-troop-amount" class="input" type="number" inputmode="numeric" min="1" max="${state().troops}" step="1" value="${esc(amount)}" aria-describedby="dismiss-troop-reason dismiss-troop-policy"><button type="button" class="button" data-action="dismiss-troop-max" aria-controls="dismiss-troop-amount"${quote.maxTroops>0&&!pending?'':' disabled'}>最大</button></div><button type="button" class="button gold" data-action="review-troop-dismissal" aria-haspopup="dialog"${reason&&!pending?' disabled':''}>${pending?'前回の解雇結果を確認':'返還内容を確認する'}</button></div><div id="dismiss-troop-preview">${troopDismissalPreview(quote)}</div><p id="dismiss-troop-reason" class="notice" role="status"${reason&&!pending?'':' hidden'}>${esc(reason)}</p><p id="dismiss-troop-policy" class="subtitle">返還額は現在の募兵単価で計算します（端数切り捨て）。指令1回。返還分が資産上限を超える場合は実行しません。出陣・駐留・育成キャラクターに編成中の兵は、先に本隊へ戻してください。</p></section>`;
  }
  function troopDismissalReviewReason(review){
    if(!review||review.scope!==armyPlanScope())return '領主や進行が変わりました。解雇内容を確認し直してください。';
    if(branchBookingPending)return '解雇と資源返還の結果を確認しています。';
    const pending=pendingTroopDismissal();
    if(review.attempted&&pending?.payload.confirmationKey===review.key&&pending.payload.troops===review.troops)return '';
    if(review.error)return review.error;
    const quote=game.troopDismissalQuote(review.troops);
    if(quote.confirmationKey!==review.key)return '兵数や返還単価が変わりました。「内容を更新」で確認し直してください。';
    return troopDismissalReason(quote);
  }
  function refreshTroopDismissal(){
    const input=$('#dismiss-troop-amount');
    if(input){const quote=game.troopDismissalQuote(troopDismissalAmount()),preview=$('#dismiss-troop-preview'),status=$('#dismiss-troop-reason'),pending=pendingTroopDismissal(),reason=troopDismissalReason(quote);input.max=String(state().troops);if(preview)patchHTML(preview,troopDismissalPreview(quote));if(status){status.textContent=reason;status.hidden=!reason||!!pending;}const button=$('[data-action="review-troop-dismissal"]');if(button)button.textContent=pending?'前回の解雇結果を確認':'返還内容を確認する';}
    if(activeModal==='troop-dismissal'){const status=$('[data-troop-dismissal-status]'),reason=troopDismissalReviewReason(activeModalContext);if(status){status.textContent=reason;status.hidden=!reason;}}
  }
  function openTroopDismissal(){
    if(branchBookingPending)return;
    const pending=pendingTroopDismissal(),amount=pending?.payload.troops??troopDismissalAmount(),quote=game.troopDismissalQuote(amount),reason=troopDismissalReason(quote);
    if(!pending&&reason){toast(reason,true);return;}
    const review={scope:armyPlanScope(),troops:amount,key:pending?.payload.confirmationKey||quote.confirmationKey,attempted:!!pending};
    const body=pending?`<p>前回確認した <strong>${num(amount)}人</strong>の解雇・資源返還の結果を確認します。</p><p class="notice">同じ受付を確認するため、兵士の解雇や返還が二重になることはありません。</p>`:`<p>本隊の待機兵 <strong>${num(amount)}人</strong>を解雇します。</p>${troopDismissalPreview(quote)}<p>金銭・兵糧は上記の金額を返還します。指令1回を消費します。</p>`;
    modal('兵士の解雇と資源返還','人数と戻る資源を確認してください。',body+'<p class="notice" data-troop-dismissal-status role="status" hidden></p>',`<button type="button" class="button" data-action="close">閉じる</button><button type="button" class="button" data-action="review-troop-dismissal">内容を更新</button><button type="button" class="button gold" data-action="confirm-troop-dismissal">${pending?'前回の結果を確認する':'解雇して資源を受け取る'}</button>`,'troop-dismissal',review);
  }
  async function confirmTroopDismissal(){
    const review=activeModalContext,reason=troopDismissalReviewReason(review);
    if(activeModal!=='troop-dismissal'||reason){if(reason)toast(reason,true);return;}
    review.attempted=true;branchBookingPending=true;refreshLiveControls();
    try{
      const result=await requestBranches('/branches/dismiss-troops',{method:'POST',data:{troops:review.troops,confirmationKey:review.key}});
      if(!result?.ok)throw Error(result?.message||'解雇と資源返還を確認できませんでした。');
      if(review.scope!==armyPlanScope())return;
      if(activeModal==='troop-dismissal'&&activeModalContext===review)closeModal();
      troopDismissalDraft=null;preserveInteraction($('#main'),render);refreshActiveModal();toast(result.result?.message||result.message||'兵士を解雇し、資源を返還しました。');
    }catch(error){
      if(review.scope!==armyPlanScope())return;
      if(!pendingTroopDismissal()){review.attempted=false;review.error=(error.message||'解雇の条件が変わりました。')+'「内容を更新」で確認してください。';}
      toast(error.message||'解雇の結果を確認してください。同じ画面から再試行できます。',true);
    }finally{branchBookingPending=false;refreshLiveControls();}
  }
  function openHomeReinforcement(){
    if(branchBookingPending)return;
    const ui=window.SengokuBranches,reason=ui?.homeReinforcementReason?.(game,branchDeploymentHelpers());
    if(reason||!ui?.prepareHomeReinforcement?.(game)){toast(reason||'本拠と本隊の兵数を確認してください。',true);return;}
    const context={id:state().home,scope:armyPlanScope()};
    modal('本拠へ兵を送る','本隊から本拠の守備兵へ、人数を選んで送れます。',ui.renderHomeReinforcement(game,branchDeploymentHelpers('modal')),'','home-reinforcement',context);
  }
  function openBranchReinforcement(parentId,branchId){
    if(branchBookingPending)return;
    const ui=window.SengokuBranches,prepared=ui?.prepareQuickReinforcement?.(game,parentId,branchId);
    if(!prepared){toast('兵を送ることができる自領の支拠点を確認してください。',true);return;}
    const context={id:parentId,scope:armyPlanScope()};
    modal('支拠点へ兵を送る','送り先と人数を選んで、本隊から送兵できます。',ui.renderQuickReinforcement(game,parentId,branchDeploymentHelpers('modal')),'','branch-reinforcement',context);
  }
  function refreshBranchDeploymentPanels(){
    const ui=window.SengokuBranches;if(!ui||!game?.state)return;
    const stationed=document.querySelectorAll('[data-branch-stationed],[data-castle-stationed],[data-home-army]');
    if(stationed.length){
      const troops=new Map((game.troopTransferStatus?.()?.endpoints||[]).map(row=>[row.id,row.troops]));
      for(const host of stationed){const id=host.hasAttribute('data-home-army')?'army':host.hasAttribute('data-castle-stationed')?'castle:'+host.dataset.castleStationed:'branch:'+host.dataset.branchStationed,count=troops.get(id);if(Number.isSafeInteger(count))patchHTML(host,`${num(count)}<small>人</small>`);}
    }
    for(const host of document.querySelectorAll('[data-branch-troop-panel],[data-branch-commander-panel]')){
      const troop=host.hasAttribute('data-branch-troop-panel'),id=troop?host.dataset.branchTroopPanel:host.dataset.branchCommanderPanel,surface=troop?host.dataset.branchTroopSurface:host.dataset.branchCommanderSurface;
      const html=troop?(host.dataset.branchTroopMode==='home'?(id===state().home?ui.renderHomeReinforcement?.(game,branchDeploymentHelpers(surface)):''):host.dataset.branchTroopMode==='quick'?ui.renderQuickReinforcement?.(game,id,branchDeploymentHelpers(surface)):ui.renderTroopTransfer?.(game,id,branchDeploymentHelpers(surface))):ui.renderCommanders?.(game,game.branch?.(id)||(state().branches||[]).find(row=>row.id===id),branchDeploymentHelpers(surface));
      const template=document.createElement('template');template.innerHTML=html||'';const next=template.content.firstElementChild;
      host.hidden=!next;patchHTML(host,next?.innerHTML||'');
      if(troop){const draft=ui.troopTransferSelection?.(game,id);for(const node of host.querySelectorAll('[data-branch-troop-field]')){const value=draft?.[node.dataset.branchTroopField];if(value!==undefined&&node.value!==value)node.value=value;}}
      else{const node=host.querySelector('[data-branch-commander-choice]'),value=ui.commanderSelection?.(game,id)||'';if(node&&node.value!==value)node.value=value;window.SengokuOfficerHealthUI?.refresh(host,game);}
    }
    for(const host of document.querySelectorAll('[data-branch-auto-panel]')){
      const html=ui.renderAutoCommanders?.(game,host.dataset.branchAutoPanel,branchDeploymentHelpers(host.dataset.branchAutoSurface));
      const template=document.createElement('template');template.innerHTML=html||'';patchHTML(host,template.content.firstElementChild?.innerHTML||'');
    }
    for(const host of document.querySelectorAll('[data-troop-recall-panel]')){
      if(host.closest('[data-branch-troop-panel]'))continue;
      const html=ui.renderTroopRecall?.(game,host.dataset.troopRecallPanel,branchDeploymentHelpers(host.dataset.troopRecallSurface));
      const template=document.createElement('template');template.innerHTML=html||'';patchHTML(host,template.content.firstElementChild?.innerHTML||'');
    }
    if(activeModal==='map-troop-recall'){
      const status=$('[data-map-troop-recall-status]'),reason=mapTroopRecallReason(activeModalContext);
      if(status){if(status.textContent!==reason)status.textContent=reason;status.hidden=!reason;}
    }
    if(activeModal==='troop-recall'){
      const status=$('[data-troop-recall-status]'),current=troopRecallCurrent(activeModalContext),reason=branchBookingPending?'撤収の結果を確認しています。':!current?'兵の配置や本拠が変わりました。「内容を更新」で確認し直してください。':ui.troopRecallReason?.(game,branchDeploymentHelpers())||'';
      if(status){if(status.textContent!==reason)status.textContent=reason;status.hidden=!reason;}
    }
  }
  function troopRecallCurrent(review){
    return Boolean(review&&review.scope===armyPlanScope()&&review.key===window.SengokuBranches?.troopRecallKey?.(game.troopRecallQuote?.()));
  }
  function openTroopRecall(){
    if(branchBookingPending||!requireWritable())return;
    const ui=window.SengokuBranches,quote=game.troopRecallQuote?.(),reason=ui?.troopRecallReason?.(game,branchDeploymentHelpers(),quote);
    if(!quote?.ok||reason){toast(reason||'撤収できる兵を確認してください。',true);return;}
    const review={scope:armyPlanScope(),key:ui.troopRecallKey(quote),homeCastleId:quote.homeCastleId};
    modal('全領土から本拠点へ撤収','撤収する兵と本拠の兵数をご確認ください。',ui.renderTroopRecallReview(quote)+'<p class="notice" data-troop-recall-status role="status" hidden></p>',`<button type="button" class="button" data-action="close">やめる</button><button type="button" class="button" data-action="review-troop-recall">内容を更新</button><button type="button" class="button gold" data-action="confirm-troop-recall">全員を本拠へ撤収する</button>`,'troop-recall',review);
  }
  async function confirmTroopRecall(){
    if(branchBookingPending||!requireWritable())return;
    const review=activeModalContext,ui=window.SengokuBranches,quote=game.troopRecallQuote?.(),reason=ui?.troopRecallReason?.(game,branchDeploymentHelpers(),quote);
    if(activeModal!=='troop-recall'||!troopRecallCurrent(review)||!quote?.ok||reason){toast(reason||'兵の配置や本拠が変わりました。内容を更新して確認し直してください。',true);refreshLiveControls();return;}
    branchBookingPending=true;refreshLiveControls();
    try{
      const result=await requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:review.homeCastleId,confirmationKey:review.key}});
      if(!result?.ok)throw Error(result?.message||'一括撤収を確定できませんでした。');
      if(activeModal==='troop-recall'&&activeModalContext===review)closeModal();
      preserveInteraction($('#main'),render);refreshActiveModal();toast(result.result?.message||result.message||'全領土の兵を本拠の本隊へ撤収しました。');
    }catch(error){toast(error.message||'撤収の結果を確認してください。',true);}
    finally{branchBookingPending=false;refreshLiveControls();}
  }
  function mapTroopRecallCurrent(review){
    if(!review||review.scope!==armyPlanScope()||review.homeCastleId!==state().home)return false;
    // An attempted order retains its exact receipt key even if the first reply
    // was lost after the server applied it. The server validates every fresh
    // command; retries must be able to recover that original receipt.
    return review.attempted===true||review.localKey===game.mapTroopRecallQuote?.()?.confirmationKey;
  }
  function mapTroopRecallReason(review){
    if(branchBookingPending)return '全軍の帰還結果を確認しています。';
    if(mapRecallLoading)return '最新の部隊と帰還先を確認しています。';
    if(!mapTroopRecallCurrent(review))return '部隊や本拠が変わりました。「内容を更新」で確認し直してください。';
    if(!saveEnabled||!canMutate())return !saveEnabled?'保存状態を確認してから帰還できます。':syncMessage();
    if(review.error)return review.error;
    return review.quote?.ok?'':review.quote?.reason||review.quote?.message||'帰還できる部隊を確認してください。';
  }
  async function openMapTroopRecall(){
    if(branchBookingPending||mapRecallLoading||!requireWritable())return;
    const scope=armyPlanScope(),view=currentView,previousModal=activeModal,serial=++mapRecallLoadSequence;
    mapRecallLoading=true;refreshLiveControls();
    try{
      if(syncAccess.linked){
        if(!save())throw Error('保存できなかったため、部隊の確認を見送りました。');
        const flushed=await window.SengokuCloudSync?.flush?.();
        if(flushed?.ok===false)throw Error('最新の部隊を同期してから、もう一度お試しください。');
      }
      if(scope!==armyPlanScope()||view!==currentView||previousModal!==activeModal||serial!==mapRecallLoadSequence)return;
      const response=await requestBranches('/branches',{method:'GET'}),quote=response?.mapTroopRecall;
      if(scope!==armyPlanScope()||view!==currentView||previousModal!==activeModal||serial!==mapRecallLoadSequence)return;
      if(!quote||typeof quote.ok!=='boolean'||typeof quote.confirmationKey!=='string'||!quote.confirmationKey||quote.homeCastleId!==state().home||!Array.isArray(quote.sources)||quote.commandCost!==1||![quote.totalTroops,quote.specialTroops,quote.totalReturnedTroops,quote.destinationBefore,quote.destinationAfter].every(value=>Number.isSafeInteger(value)&&value>=0))throw Error('全軍の帰還内容を確認できませんでした。最新の進行を同期してからお試しください。');
      const branchMeta=syncAccess.linked&&response.campaignId===state().walking?.campaignId&&Number.isSafeInteger(response.sequence)&&response.sequence>=0?{campaignId:response.campaignId,sequence:response.sequence}:null;
      const review={scope,key:quote.confirmationKey,homeCastleId:quote.homeCastleId,localKey:game.mapTroopRecallQuote?.()?.confirmationKey,quote,branchMeta,attempted:false,error:''};
      mapRecallLoading=false;
      modal('マップ上の全軍を帰還','自分の部隊の人数と帰還先をご確認ください。',window.SengokuBranches.renderMapTroopRecallReview(quote)+'<p class="notice" data-map-troop-recall-status role="status" hidden></p>',`<button type="button" class="button" data-action="close">やめる</button><button type="button" class="button" data-action="review-map-troop-recall">内容を更新</button><button type="button" class="button gold" data-action="confirm-map-troop-recall">全軍を帰還させる</button>`,'map-troop-recall',review);
    }catch(error){if(scope===armyPlanScope()&&serial===mapRecallLoadSequence)toast(error.message||'部隊の確認に失敗しました。',true);}
    finally{if(serial===mapRecallLoadSequence){mapRecallLoading=false;refreshLiveControls();}}
  }
  async function confirmMapTroopRecall(){
    if(branchBookingPending||mapRecallLoading||!requireWritable())return;
    const review=activeModalContext,reason=mapTroopRecallReason(review);
    if(activeModal!=='map-troop-recall'||reason){toast(reason||'帰還する部隊を確認してください。',true);refreshLiveControls();return;}
    stopStrategy();branchBookingPending=true;review.attempted=true;review.error='';refreshLiveControls();
    try{
      const result=await requestBranches('/branches/recall-all-map-troops',{method:'POST',data:{homeCastleId:review.homeCastleId,confirmationKey:review.key,...review.branchMeta}});
      if(!result?.ok)throw Object.assign(Error(result?.message||'全軍の帰還を確定できませんでした。'),{code:result?.code,status:400});
      if(review.scope!==armyPlanScope())return;
      window.SengokuTravelUI?.recordCompletions?.(result.result||result);
      if(activeModal==='map-troop-recall'&&activeModalContext===review)closeModal();
      preserveInteraction($('#main'),render);refreshActiveModal();window.SengokuTravelUI?.refresh?.();
      if(currentView==='field')Promise.resolve(fieldController?.refresh?.({background:true,force:true})).catch(()=>{});
      window.SengokuTroopGarrisons?.refreshIdentity?.();
      toast(result.result?.message||result.message||'マップ上の自分の部隊を帰還させました。');
    }catch(error){
      if(review.scope!==armyPlanScope())return;
      if(error.status>=400&&error.status<500&&error.retryable!==true&&error.code!=='BRANCH_RECONCILE_PENDING'){review.attempted=false;review.error=(error.message||'部隊の配置が変わりました。')+'「内容を更新」で確認し直してください。';}
      toast(error.message||'帰還の結果を確認してください。同じ確認画面から再試行できます。',true);
    }finally{branchBookingPending=false;refreshLiveControls();}
  }
  function updateBranchTroopDraft(node){
    if(!node?.dataset?.branchTroopField)return false;
    const changed=window.SengokuBranches?.setTroopTransferSelection?.(game,node.dataset.branchTroopParent,{[node.dataset.branchTroopField]:node.value});
    if(changed)refreshBranchDeploymentPanels();return true;
  }
  function refreshBranchTroopResult(){
    // A completed player command must show its committed counts immediately,
    // even while background paints are waiting for a touch/select gesture.
    const inBatch=deferGameplayRefresh.inBatch;deferGameplayRefresh.inBatch=true;
    try{
      window.SengokuField?.invalidateTroopState?.(String(window.SengokuSocial?.getUser?.()?.id||''));
      if(currentView==='field')Promise.resolve(fieldController?.refresh?.({background:true,force:true})).catch(()=>{});
      const paint=refreshLiveControls.syncPaint||setSyncAccess.pendingPaint;
      if(paint?.current?.()){
        paint.main=true;paint.modal=true;
        if(refreshLiveControls.syncPaint===paint)paint.flush();else paint.present();
      }else{preserveInteraction($('#main'),render);refreshActiveModal();}
      refreshBranchDeploymentPanels();
    }finally{deferGameplayRefresh.inBatch=inBatch;}
  }
  async function submitBranchTroops(form){
    if(branchBookingPending||!requireWritable())return;
    const parentId=form.dataset.branchTroopParent,ui=window.SengokuBranches,draft={};
    for(const node of form.querySelectorAll('[data-branch-troop-field]'))draft[node.dataset.branchTroopField]=node.value;
    if(form.closest?.('[data-branch-troop-mode="home"]')&&(activeModal!=='home-reinforcement'||activeModalContext?.scope!==armyPlanScope()||activeModalContext?.id!==parentId||parentId!==state().home||draft.from!=='army'||draft.to!=='castle:'+state().home)){
      toast('本拠や兵の配置が変わりました。本拠への送兵画面を開き直してください。',true);
      if(activeModal==='home-reinforcement')closeModal();return;
    }
    if(!ui?.setTroopTransferSelection?.(game,parentId,draft))return;
    const quote=ui.troopTransferQuote(game,parentId),reason=ui.troopTransferReason(game,parentId,branchDeploymentHelpers(),quote);
    if(reason||!quote?.ok){toast(reason||'移動する兵と拠点を確認してください。',true);refreshBranchDeploymentPanels();return;}
    branchBookingPending=true;refreshLiveControls();
    try{
      const result=await requestBranches('/branches/transfer-troops',{method:'POST',data:{from:draft.from,to:draft.to,troops:quote.troops}});
      if(!result?.ok)throw Error(result?.message||'兵の移動を確定できませんでした。');
      branchBookingPending=false;
      refreshBranchTroopResult();toast(result.result?.message||result.message||'兵を移動し、配置を保存しました。');
    }catch(error){toast(error.message||'兵の移動結果を確認してください。',true);}
    finally{branchBookingPending=false;refreshLiveControls();}
  }
  function durabilityMarkup(record,kind='castle',options={}){return window.SengokuDurabilityUI?.markup(record?.durability,{kind,id:record?.id,live:true,...options})||'';}
  function durabilityHelp(){return window.SengokuDurabilityUI?`<details class="durability-help"><summary>耐久の減少・修復について</summary><p>${esc(window.SengokuDurabilityUI.explanation())}</p></details>`:'';}
  function castleDetail(id,surface='map'){
    window.SengokuTerritoryOwners?.ensure?.();
    if(id===staffBaseId&&courtEstateHolding())return courtEstateDetail();
    const c=game.castle(id);if(!c)return '';
    const s=state(),allowed=game.canOwnCastle?.(id)!==false,own=c.owner===s.clan&&allowed,shared=game.isStaff&&id===staffBaseId,adj=game.adjacentTargets().some(t=>t.id===id),reachable=game.attackTargetIds().includes(id),ally=(s.treaties[c.owner]||0)>s.turn,scouted=(s.scouted[id]||0)>s.turn,job=currentJob('castle',id),benefit=game.castleBenefits(id),cost=game.castleUpgradeCost(id),limit=castleLevelLimit(id),branchesBlock=game.parentAttackPermission?.(id)?.ok===false;
    const sento=id===(data.retiredBaseId||'sento_gosho'),defenseLevel=sento?(game.effectiveCastleLevel?.(id)??c.level):c.level;
    const growth=campaignCastleGrowth(c),supportTroops=game.constructor.retainerDefenseTroops?.(s,id)||0,row=(label,value)=>`<div class="stat-row"><span>${label}</span><b>${value}</b></div>`;
    return retainedResidenceMarkup(id)+`<div class="castle-banner">${window.SengokuArt?.castle(id,'castle-detail-art',growth.level,campaignCastleOwnerAppearance(c))||''}${icon('castle')}</div><div class="castle-info"><div class="eyebrow">${esc(c.region)} · ${esc(c.province)}国</div><h2>${esc(c.name)}</h2>${campaignOwnerMarkup(c)}${id==='kagoshima'?'<p class="special-castle-note">鶴丸城 · 御楼門と城下町の特別絵巻</p>':''}${c.majorCity?`<span class="major-city-badge">${icon('castle')}大都市拠点${id===staffBaseId?' · 共同拠点':''}</span>`:''}<span class="castle-status ${own?'':'enemy'}">${clanCrest(c.owner,25)}戦役 ${own?'自領':ally?'同盟勢力':'他勢力'} · ${esc(c.owner)}</span>${durabilityMarkup(c)}${durabilityHelp()}${growth.keepLevel!==null?row('天守レベル',`Lv.${growth.keepLevel} / ${sento?data.sentoRules.limit:id==='muromachi_dono'?data.muromachiRules.limit:id===s.home?game.buildingMax('keep'):data.buildingLimit}`):''}${row('城郭レベル',`Lv.${c.level} / ${limit}`)}${row('守備兵',num(c.troops+supportTroops)+' 人')}${supportTroops?row('うち家臣による守備兵力',num(supportTroops)+' 人'):''}${row('城壁',`Lv.${c.wall}`)}${row('街道',c.neighbors.length+' 城に接続')}${scouted?row('偵察効果','攻撃力 +10%'):''}</div><button type="button" class="button small full level-guide-entry" data-action="level-guide" data-id="${id}">${icon('book')}レベル上げガイド</button><button class="button small full" data-action="preview-art" data-kind="castle" data-id="${id}">${icon('eye')}${window.SengokuArt?.castleScene?.(id,'day',campaignCastleOwnerAppearance(c))?'朝・昼・夜の城郭絵巻を見る':'32段階の城郭を見る'}</button>${c.level>32?'<p class="subtitle">城郭は最終形態の姿で、さらに強化されています。</p>':''}${own?`<div class="castle-expansion"><h3>${icon('castle')}${shared?'京都御所の共同普請':'城郭の拡張'}</h3>${shared?'<p class="notice staff-base-note">城郭の成長は共同です。普請を指示するあなたが資源と指令1回を支払います。</p>':''}${sento?`<p>防衛に適用する城郭 Lv.${defenseLevel} · 防衛補正 +${(defenseLevel-1)*4}%</p><p class="notice">仙洞御所の城郭はLv.${limit}（MAX）です。京都御所の強化を継承している場合、防衛には高い方の城郭レベルを適用します。天守など12施設はLv.${data.sentoRules.limit}まで強化できます。</p>`:`<p>城郭による防衛補正 +${benefit.defensePercent}%<br>領地の基礎収入：金銭${num(benefit.gold)}・兵糧${num(benefit.rice)}・木材${num(benefit.wood)}・石材${num(benefit.stone)} /月</p>`}${job?`<div class="notice">Lv.${job.targetLevel}へ${shared?'共同普請':'拡張'}中 · <span data-job-clock="${jobKey(job)}">${esc(jobClockText(job))}</span>${sharedJobAttribution(job)}</div><div class="progress"><i data-job-progress="${jobKey(job)}" style="width:${game.constructionProgress(job)}%"></i></div>`:c.level>=limit?`<div class="notice">城郭は最高のLv.${limit}です。</div>`:`${costHtml(cost)}<button class="button gold full${shared?' staff-base-upgrade':''}" data-action="upgrade-castle" data-id="${id}" ${shared&&!staffConstructionReady()?'disabled':''}>Lv.${c.level+1}へ${shared?'共同普請する':'拡張する'}</button>`}<small>${shared?'共同の':'個人の'}施設・城郭の普請枠を使用します。城郭レベルは天守などの施設レベルとは別に育ちます。</small></div><div class="notice">${id===s.home?'あなたの本拠です。城下町から施設も増築できます。':'この城から距離に関係なく全国の城へ進軍できます。領地収入は時間経過に応じて自動で加算されます。'}</div><button class="button gold full" ${retainedResidenceAvailable()&&['kagoshima','sento_gosho'].includes(id)?`data-action="visit-retained-residence" data-id="${id}"`:'data-view="town"'}>${icon('castle')}城下町へ</button>`:!allowed?`<div class="notice">共通フィールドで、この拠点の情報と出陣条件を確認できます。</div>${id===staffBaseId?'<button class="button gold full" data-view="court">京都御所へ出向く</button>':''}`:`<div><button class="button primary full" data-action="prepare-battle" data-id="${id}" ${!reachable||ally||s.gameOver||branchesBlock?'disabled':''}>${icon('swords')}${branchesBlock?'支拠点を先に攻略':ally?'同盟期間中':reachable?'この城へ出陣':'出陣条件を確認'}</button><button class="button full" data-action="scout" data-id="${id}" ${!adj||s.command<1||scouted||s.gameOver?'disabled':''}>${icon('eye')}${scouted?'偵察済み':`偵察　金銭${game.scoutCost().gold}`}</button><button class="button ghost full" data-action="diplomacy-info" data-id="${id}" ${ally||s.gameOver?'disabled':''}>${icon('handshake')}${ally?`同盟あと${s.treaties[c.owner]-s.turn}か月`:'この勢力と同盟'}</button></div>`}${own&&id===s.home?window.SengokuBranches?.renderHomeReinforcementEntry?.(game,branchDeploymentHelpers(surface))||'':''}${window.SengokuBranches?.render?.(game,id,{surface,writable:canMutate()&&saveEnabled&&!branchBookingPending,writableReason:branchBookingPending?'拠点の操作を確認しています。':!saveEnabled?'保存状態を確認してから普請してください。':syncMessage(),costHtml,jobKey,jobClockText})||''}`+castleReleaseAction(id);
  }

  function levelGuideCastle(id){const s=state(),chosen=game.castle(id);return chosen&&chosen.owner===s.clan&&game.canOwnCastle?.(chosen.id)!==false?chosen:game.castle(s.home);}
  function defenseLedgerContext(){
    const access=getExpansionAccess();
    return {...access,roleEpoch,banned:syncAccess.banned===true||access.banned===true,rolePending:syncAccess.rolePending===true||access.rolePending===true};
  }
  function openDefenseBase({kind,id,parentCastleId}={}){
    const parent=game.castle(parentCastleId),branch=kind==='branch'?game.branch?.(id):null;
    if(startPending||syncAccess.banned||syncAccess.rolePending||!parent||parent.owner!==state().clan||game.canOwnCastle?.(parentCastleId)===false||
      !['castle','branch'].includes(kind)||kind==='castle'&&id!==parentCastleId||kind==='branch'&&branch?.parentCastleId!==parentCastleId)return false;
    castleUpgradeModal(parentCastleId);
    if(kind==='branch'){
      const card=Array.from($('#modal-content').querySelectorAll('.branch-card')).find(node=>node.getAttribute('data-stable-key')==='branch-'+id);
      const target=card?.querySelector('h4')||card;
      if(target){target.setAttribute('tabindex','-1');target.focus({preventScroll:true});card.scrollIntoView({block:'start',behavior:'instant'});}
    }
    return true;
  }
  function openDefenseLedger(){
    if(startPending){toast('はじめに本拠を選んでください。',true);return false;}
    return window.SengokuDefenseLedger?.open?.({getGame:()=>game,catalog:data,getContext:defenseLedgerContext,
      getClock:confirmedWorldClock,staffReady:staffConstructionReady,
      subscribe:listener=>window.SengokuTravelUI?.subscribe?.(listener),openBase:openDefenseBase})===true;
  }
  function openCommandOperation(target={}){
    if(!target||typeof target.id!=='string'||startPending||syncAccess.banned||syncAccess.rolePending)return false;
    if(target.kind==='building'){
      if(target.shared!==(game.isStaff===true)||!data.buildings.some(item=>item.id===target.id))return false;
      buildingModal(target.id);return true;
    }
    if(target.kind==='research'){
      if(target.shared||!data.techs.some(item=>item.id===target.id))return false;
      go('research',{reveal:false});
      const card=Array.from($('#main').querySelectorAll('[data-research-card]')).find(node=>node.dataset.researchCard===target.id);
      const heading=card?.querySelector('h3');
      if(heading){card.setAttribute('data-command-target','');heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});heading.scrollIntoView({block:'center',behavior:'instant'});}
      return true;
    }
    if(target.kind==='castle'||target.kind==='branch')return openDefenseBase(target);
    return false;
  }
  function castleUpgradeModal(id){
    const c=levelGuideCastle(id);if(!c)return;
    if(game.isStaff&&c.id===staffBaseId){staffBaseModal();return;}
    modal(`${c.name}の城郭`,'現在の城郭と、次の拡張に必要な費用を確認',castleDetail(c.id,'modal'),`<button class="button" data-action="close">閉じる</button>`,'castle-upgrade',{id:c.id});
  }
  let castleReleasePending=false;
  function castleReleaseScope(){
    const social=window.SengokuSocial,context=social?.getCourtContext?.()||{},user=social?.getUser?.(),s=state();
    return JSON.stringify([Boolean(syncAccess.linked),String(context.playerId||user?.id||''),context.epoch||0,context.accountEpoch||0,context.privilegeEpoch||0,roleEpoch,Boolean(syncAccess.banned),Boolean(syncAccess.rolePending),s.walking?.campaignId||'',s.home,s.clan,currentView]);
  }
  function castleReleaseCurrent(review){
    return Boolean(review&&activeModal==='castle-release'&&activeModalContext===review&&$('#modal')?.open&&review.scope===castleReleaseScope());
  }
  function castleReleaseAction(id){
    const pending=syncAccess.linked?getPendingCastleRelease(id):null;
    if(!pending&&game.canReleaseCastle?.(id)!==true)return '';
    return `<div class="castle-release-entry"><hr class="divider"><button type="button" class="button ${pending?'gold':'ghost'} full" data-action="release-castle" data-id="${esc(id)}"${castleReleasePending?' disabled':''}>${pending?'城を手放す受付の結果を確認':'この城を手放す'}</button><p class="subtitle">${pending?'未確認の返還手続きがあります。同じ受付の結果を確認できます。':'本拠・江戸城・京都御所・鹿児島城は手放せません。確認後、この城だけを返還します。'}</p></div>`;
  }
  function drawCastleRelease(review){
    const waiting=review.busy,canRetry=review.recovery&&getPendingCastleRelease(review.id)?.requestId===review.requestId,valid=review.scope===castleReleaseScope(),disabled=waiting||castleReleasePending||!saveEnabled||!canMutate()||!valid||(review.recovery?!canRetry:game.canReleaseCastle?.(review.id)!==true),body=review.recovery?
      `<p>「${esc(review.name)}」を手放す手続きの結果を確認します。同じ受付を使い、現在の領地へ結果を反映します。</p><p class="notice">以前の周回で受け付けられていない手続きは失効します。新しい周回の領地を、以前の確認だけで手放すことはありません。</p>`:
      `<p>「<strong>${esc(review.name)}</strong>」を自分の領地から外します。大都市拠点・保護地域の城も、この操作で返還できます。</p><div class="notice"><strong>手放すもの</strong><p>この城の城郭・城壁・守備兵と、配下の支拠点・施設・兵・進行中の普請、この城に待機中の未派遣の足軽を失います。支払った資源は返金されず、返還による報酬もありません。</p></div><div class="stat-row"><span>現在の城郭</span><b>Lv.${num(review.level)}</b></div><div class="stat-row"><span>現在の守備兵</span><b>${num(review.troops)}人</b></div><div class="stat-row"><span>配下の支拠点</span><b>${num(review.branches)}拠点</b></div><div class="stat-row"><span>取り消す普請</span><b>${num(review.jobs)}件</b></div><p class="notice">手放した城だけを占領保護から除外します。他の保護城は維持されます。この城は同期や次の周回で自動復活せず、再び所有するには攻略し直す必要があります。</p><p>進軍・派遣・同盟への駐留部隊が残っている場合は、帰還・回収後に手放してください。</p>`;
    modal(review.recovery?'城の返還結果を確認':review.name+'を手放しますか',review.recovery?'前の手続きと同じ受付を確認':'領地・守備兵・育成の返還を確定する前に確認',body+(review.error?`<p class="notice" role="alert">${esc(review.error)}</p>`:'')+(!valid?'<p class="notice" role="alert">領主・本拠・周回または画面が変わりました。城の詳細から確認し直してください。</p>':!canMutate()||!saveEnabled?`<p class="notice" role="status">${esc(!saveEnabled?'保存できる状態を確認してから操作してください。':syncMessage())}</p>`:''),`<button type="button" class="button" data-action="close">${waiting||review.recovery?'閉じる':'やめる'}</button>${review.expired?'':`<button type="button" class="button ${review.recovery?'gold':'danger'}" data-action="confirm-release-castle"${disabled?' disabled':''}>${waiting?'受付を確認中…':review.recovery?'同じ手続きの結果を確認':'この城を手放すことを確定'}</button>`}`,'castle-release',review);
  }
  function castleReleaseModal(id){
    if(castleReleasePending)return false;
    const c=game.castle(id),pending=syncAccess.linked?getPendingCastleRelease(id):null;
    if(!c||!pending&&game.canReleaseCastle?.(id)!==true){toast('現在の本拠・特別拠点・他勢力の城は手放せません。',true);return false;}
    const branches=(state().branches||[]).filter(row=>row.parentCastleId===id),branchIds=new Set(branches.map(row=>row.id)),jobs=(state().jobs||[]).filter(row=>row.kind==='castle'&&row.id===id||row.kind==='branch'&&branchIds.has(row.id));
    drawCastleRelease({id,name:c.name,scope:castleReleaseScope(),level:c.level,troops:c.troops,branches:branches.length,jobs:jobs.length,recovery:!!pending,requestId:pending?.requestId||null,busy:false,error:'',expired:false});return true;
  }
  async function confirmCastleRelease(){
    const review=activeModalContext;if(castleReleasePending||!castleReleaseCurrent(review)||review.expired||!saveEnabled||!requireWritable())return false;
    if(review.recovery){if(getPendingCastleRelease(review.id)?.requestId!==review.requestId){review.expired=true;review.error='前の受付は終了または失効しました。現在の城の詳細から確認し直してください。';drawCastleRelease(review);return false;}}
    else if(game.canReleaseCastle?.(review.id)!==true){review.expired=true;review.error='この城の所属が変わりました。現在の城の詳細から確認し直してください。';drawCastleRelease(review);return false;}
    castleReleasePending=true;review.busy=true;review.error='';drawCastleRelease(review);
    try{
      let result;
      if(syncAccess.linked)result=await requestField('/field/release',{method:'POST',data:{castleId:review.id,confirmed:true}});
      else{
        const before=JSON.parse(JSON.stringify(state()));
        try{result=game.releaseCastle(review.id);if(!result?.ok)throw Error(result?.message||'この城を手放せません。');if(!save())throw Error('保存できなかったため、領地・守備兵・支拠点を操作前に戻しました。');}
        catch(error){game.state=before;throw error;}
      }
      if(!result?.ok)throw Error(result?.message||'城を手放す結果を確認できませんでした。');
      if(!castleReleaseCurrent(review))return false;
      closeModal();preserveInteraction($('#main'),render);window.SengokuTerritoryOwners?.reset?.();void window.SengokuTerritoryOwners?.ensure?.({force:true});
      playNote('success');toast(result.message||review.name+'を手放し、領地の表示を更新しました。');return true;
    }catch(error){
      if(castleReleaseCurrent(review)){
        const pending=syncAccess.linked?getPendingCastleRelease(review.id):null;review.recovery=!!pending;review.requestId=pending?.requestId||null;review.expired=error.code==='FIELD_RELEASE_CONFIRMATION_EXPIRED'||syncAccess.linked&&!pending;review.error=error.message||'城を手放す結果を確認できませんでした。';
        playNote('error');toast(review.error,true);
      }
      return false;
    }finally{
      castleReleasePending=false;review.busy=false;if(castleReleaseCurrent(review))drawCastleRelease(review);refreshLiveControls();
    }
  }
  function levelGuideModal(id){
    const openSections=activeModal==='level-guide'?[...document.querySelectorAll('#modal-content [data-level-guide-section][open]')].map(node=>node.dataset.levelGuideSection):[];
    const s=state(),c=levelGuideCastle(id);if(!c)return;
    const staff=game.isStaff&&!game.isAdmin,sento=(game.isSentoDomestic?.()??game.isSento)===true,muromachi=game.isSecondaryOperator===true,sharedCastle=staff&&c.id===staffBaseId,ready=!staff||staffConstructionReady(),keep=game.buildingLevel?.('keep')??s.buildings.keep,facilityMax=game.buildingMax('keep'),limit=castleLevelLimit(c.id),slots=ready?game.constructionSlots():null;
    const keepLevel=ready?`Lv.${keep} / ${Number.isFinite(facilityMax)?facilityMax:'上限なし'}`:'共同拠点を確認中',castleLevel=sharedCastle&&!ready?'共同拠点を確認中':`Lv.${c.level} / ${limit}`;
    const castleMax=c.level>=limit,castleAction=`Lv.${c.level+1}へ${sharedCastle?'共同普請する':'拡張する'}`;
    const edo=game.isEdoDomestic?.();
    const roleText=muromachi?'室町殿は上皇専用の拠点です。城郭はLv.200（MAX）で、8施設はLv.200まで強化できます。':staff?'共同拠点では、城郭と城下町の全施設を共有します。着手・予約した人が自分の資源と指令を払い、完成後は共同拠点へ反映されます。京都御所の城郭はLv.128まで成長します。京都御所以外の自領の城郭は個人で拡張します。':sento?'仙洞御所の城郭はLv.200（MAX）です。天守など12種類の施設はLv.200まで育てられます。京都御所の強化を継承している場合、防衛には高い方の城郭レベルを適用します。':game.isAdmin?'あなたの本拠は江戸城です。城郭と天守を含む64施設はLv.256（MAX）です。城郭のレベルは防衛と領地収入に、施設のレベルは生産量と各施設の効果に反映されます。':'一般の領主は、自分が領有する城を拡張できます。最初は通常城から始め、二条・大坂・名古屋は領有後にLv.48まで育てられます。共通フィールドでは、各拠点の様子と出陣条件を確認できます。';
    modal('本拠・城郭のレベル上げ',`${c.name}の城郭と、${staff?'京都御所の共同':'本拠の'}天守を案内`,
      `<div class="level-guide-body"><p class="level-guide-intro"><strong>本拠</strong>は、現在の拠点となる城です。育てる場所は<strong>天守（城下町の施設）</strong>と<strong>城郭（城そのもの）</strong>の2つ。それぞれ別のレベルを持ちます。</p>${staff&&!ready?'<p class="level-guide-pending" role="status">共同拠点の最新情報を確認しています。説明は読めますが、共同普請は確認完了後に行ってください。</p>':''}<div class="level-guide-choices"><section class="level-guide-card"><span class="level-guide-label">${sento?'普請枠と施設の能力を高める':'施設を解放・普請枠を増やす'}</span><h3>${icon('castle')}${edo?'天守の効果を確認する':'天守を育てる'}</h3><p class="level-guide-current">${esc(keepLevel)}</p>${edo?'<p>城下町の「天守」を開くと、最高レベルでの指令上限や奉行の配置を確認できます。</p>':`<ol class="level-guide-steps"><li>城下町の<strong>「天守」</strong>を押します。</li><li>費用と工期を確認し、<strong>「${staff?'共同普請する':'増築する'}」</strong>を押します。</li><li>工事が完成するとLv.が1上がります。${muromachi||sento?`施設はLv.${facilityMax}まで育てられます。`:'新しい施設の解放条件も満たせます。'}</li></ol>`}<button type="button" class="button gold full" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="keep">天守を開く${icon('chevron')}</button></section><section class="level-guide-card"><span class="level-guide-label">${c.id===(data.retiredBaseId||'sento_gosho')?'仙洞御所の防衛を確認':'城の守り・領地収入を確認'}</span><h3>${icon('shield')}${castleMax?'城郭の効果を確認する':'城郭を育てる'}</h3><p class="level-guide-current">${esc(c.name)} · ${esc(castleLevel)}${castleMax?'（MAX）':''}</p>${castleMax?'<p>最高レベルに達しています。城郭の詳細で現在の防衛補正を確認できます。</p>':`<ol class="level-guide-steps"><li>${sharedCastle?'城下町の<strong>「京都御所の共同普請を開く」</strong>を押します。':'<strong>「天下地図」</strong>で自分の城を選び、<strong>「城郭の拡張」</strong>を開きます。'}</li><li>費用と工期を確認し、<strong>「${esc(castleAction)}」</strong>を押します。</li><li>完成したら次の段階へ。城郭を育てても、天守のLv.は変わりません。</li></ol>`}<button type="button" class="button gold full" data-action="level-guide-castle" data-id="${c.id}">${esc(c.name)}の城郭を開く${icon('chevron')}</button></section></div><section class="level-guide-basics"><h3>着手する前に</h3><ul><li><strong>資源と指令1回</strong>が必要です。金銭・木材・石材の必要量は、各詳細画面に表示されます。</li><li>強化時の資源は<strong>領有1城で1倍、2城で2倍、3城で4倍、4城で8倍、5城以降は16倍</strong>です。支拠点は城数に重複して数えず、施設維持費の単価は変わりません。</li><li>工期は1段階につき<strong>1倍速で60・120・180秒</strong>。天守は120秒、Lv.16以降からの増築は180秒です。完成するまでLv.や効果は変わりません。</li><li>指令は<strong>1倍速で20秒ごとに1回復</strong>します。時間停止中は回復・工事とも進みません。</li><li>施設と城郭は合わせて<strong>${slots?`現在${slots}枠`:'2〜6枠'}</strong>。天守8レベルにつき普請枠が1つ増えます。研究は別枠です。</li></ul></section>${edo?'<p>城郭は連続予約できないため、拡張が完成してから次の段階を選びます。着工後の取り消しはできません。</p>':`<details class="level-guide-details" data-level-guide-section="queue"><summary>工事中に、次のLv.を予約したい</summary><p><strong>施設</strong>は詳細を開いたまま<strong>「次の増築を予約」</strong>で1段階ずつ連続予約できます。予約するたびに、その段階の資源と指令1回を先払いし、前の工事が終わると順番に着工します。同じ施設の予約はまとめて普請1枠です。</p><p>予約はLv.${facilityMax}までです。取り消しはできません。<strong>城郭は連続予約できないため、拡張の完成後に次の段階を選びます。</strong></p></details>`}<details class="level-guide-details" data-level-guide-section="blocked"><summary>ボタンを押せないときは？</summary><p>資源・指令が足りるか、普請枠が空いているか、上限に達していないかを確認してください。城郭は同じ城の工事中に重ねて着工できません。未解放の施設は、詳細に表示された天守Lv.が必要です。</p><p>端末同期・共通時刻の反映中や、別端末が操作中のときも強化を待ちます。共同普請は、最新の共同拠点情報と、共通時間が進行中であることを確認してから行います。</p></details><details class="level-guide-details" data-level-guide-section="limits"><summary>レベルの上限・拠点ごとの違い</summary><dl class="level-guide-limits"><div><dt>${muromachi?'室町殿の天守・8施設':sento?'仙洞御所の天守・12施設':'天守・全64施設'}</dt><dd>${Number.isFinite(facilityMax)?'Lv.'+facilityMax:'上限なし'}</dd></div><div><dt>通常城の城郭</dt><dd>Lv.32</dd></div><div><dt>二条・大坂・名古屋の城郭</dt><dd>Lv.48</dd></div><div><dt>江戸城の城郭</dt><dd>Lv.${castleLevelLimit('edo')}</dd></div><div><dt>京都御所の城郭</dt><dd>Lv.128</dd></div><div><dt>仙洞御所の城郭</dt><dd>Lv.${castleLevelLimit('sento_gosho')}</dd></div><div><dt>室町殿の城郭</dt><dd>Lv.${castleLevelLimit('muromachi_dono')}</dd></div></dl><p>${esc(roleText)}</p><p>「32段階の姿を見る」「32段階の城郭を見る」は見本の閲覧です。見本を切り替えても実際のレベルは上がりません。城郭Lv.33以降も絵は最終形態のまま、能力が育ちます。</p></details><p class="level-guide-more"><a href="guide/#castle-upgrades" target="_blank" rel="noopener">詳しい遊び方を別の画面で読む</a></p></div>`,
      `<button type="button" class="button" data-action="close">閉じる</button>`,'level-guide',{id:c.id,domesticBaseId:game.domesticBaseId?.()||state().home});
    document.querySelectorAll('#modal-content [data-level-guide-section]').forEach(node=>{node.open=openSections.includes(node.dataset.levelGuideSection);});
  }

  function artPreviewModal(kind,id,level){const isCastle=kind==='castle',info=isCastle?game.castle(id):(game.buildingCatalog?.()||data.buildings).find(b=>b.id===id);if(!info)return;const appearance=isCastle?campaignCastleOwnerAppearance(info):null,scene=isCastle&&window.SengokuArt?.castleScene?.(id,'day',appearance);if(scene&&window.SengokuArt?.castlePanorama){modal(scene.name+' · 城郭絵巻',`城郭の現在レベル：Lv.${info.level}`,`<p class="special-castle-note">${esc(scene.description)} 城の能力は現在のレベルに従います。</p>${['morning','day','night'].map(phase=>window.SengokuArt.castlePanorama(id,'castle-scene-gallery',phase,appearance)).join('')}`,`<button class="button primary" data-action="close">閉じる</button>`,'castle-scene',{kind,id});return;}const maximum=isCastle?32:Math.min(32,game.buildingMax(id)),actual=isCastle?info.level:(game.buildingLevel?.(id)??state().buildings[id]??0),chosen=Math.max(1,Math.min(maximum,Number.isInteger(level)?level:actual||1));modal(`${info.name} · ${maximum}段階の絵巻`,`${isCastle?'城郭':'施設'}の現在レベル：${actual?`Lv.${actual}`:'未建設'}`,`<div class="art-preview-stage" id="level-art-preview">${(isCastle?window.SengokuArt?.castle(id,'level-preview-art',chosen,appearance):window.SengokuArt?.facility(id,'level-preview-art',chosen))||icon('castle')}</div><div class="art-level-controls"><button class="button small" data-action="art-level-step" data-delta="-1" ${chosen===1?'disabled':''}>前の姿</button><strong id="art-preview-caption">Lv.${chosen} / ${maximum}</strong><button class="button small" data-action="art-level-step" data-delta="1" ${chosen===maximum?'disabled':''}>次の姿</button></div><label for="art-preview-level">見たいレベルを選ぶ</label><input class="range" id="art-preview-level" type="range" min="1" max="${maximum}" step="1" value="${chosen}"><p class="subtitle">${maximum}段階の完成イラストを閲覧できます。表示する姿を変えても、実際のレベル・資源・進行状態は変わりません。</p>`,`<button class="button primary" data-action="close">閉じる</button>`,'art-preview',{kind,id,level:chosen});}
  function updateArtPreview(level){if(activeModal!=='art-preview'||!activeModalContext)return;const c=activeModalContext,maximum=c.kind==='castle'?32:Math.min(32,game.buildingMax(c.id)),chosen=Math.max(1,Math.min(maximum,Math.floor(Number(level)||1)));c.level=chosen;const art=c.kind==='castle'?window.SengokuArt?.castle(c.id,'level-preview-art',chosen,campaignCastleOwnerAppearance(game.castle(c.id))):window.SengokuArt?.facility(c.id,'level-preview-art',chosen);patchHTML($('#level-art-preview'),art||icon('castle'));$('#art-preview-caption').textContent=`Lv.${chosen} / ${maximum}`;$('#art-preview-level').value=chosen;document.querySelectorAll('[data-action="art-level-step"]').forEach(el=>el.disabled=Number(el.dataset.delta)<0?chosen===1:chosen===maximum);}
  function portrait(o){if(window.SengokuArt?.portrait)return window.SengokuArt.portrait(o);const n=o.name.split('').reduce((a,c)=>a+c.charCodeAt(0),0),horn=n%3;const rank=data.ranks.includes(o.rank)?o.rank:'D';return `<span class="portrait-frame" data-rank="${rank}" role="img" aria-label="${esc(o.name)} ${rank}ランクの肖像"><svg class="portrait" viewBox="0 0 120 130" aria-hidden="true"><defs><linearGradient id="armor-${o.id}" x2="1" y2="1"><stop stop-color="#b59b6d" stop-opacity=".6"/><stop offset="1" stop-color="#242c2c"/></linearGradient></defs><path d="M6 130q3-36 30-40l24-5 24 5q27 4 30 40" fill="url(#armor-${o.id})" stroke="currentColor" stroke-width="1"/><path d="m29 97-7 27m69-27 7 27M33 106h54M29 115h62M38 94l22 19 22-19M60 113v17" fill="none" stroke="currentColor" opacity=".7"/><path d="M40 55v22q3 17 20 18 17-1 20-18V55Z" fill="#b4a58b"/><path d="M32 60q0-35 28-35t28 35l-9 9-3-17H44l-4 17Z" fill="#2c3434" stroke="currentColor"/><path d="m27 58 13-6h40l13 6-5 8H32Z" fill="#3a3b30" stroke="currentColor"/><path d="m40 27-13-17 7 28m46-11 13-17-7 28" fill="none" stroke="currentColor" stroke-width="3"/>${horn===0?'<path d="m60 8-6 15 6 7 6-7Z" fill="currentColor"/>':horn===1?'<circle cx="60" cy="22" r="8" fill="none" stroke="currentColor" stroke-width="2"/>':'<path d="M45 16q15 18 30 0" fill="none" stroke="currentColor" stroke-width="3"/>'}<path d="m47 65 7 1m12 0 7-1m-13 4-2 9h5m-11 6q8 4 16 0" fill="none" stroke="#3d3932" stroke-width="1.5"/><path d="m40 72-8 10v11l12-4M80 72l8 10v11l-12-4" fill="#303833" stroke="currentColor" opacity=".7"/></svg><b class="portrait-rank-badge" aria-hidden="true">${rank}</b></span>`;}
  function officerFilterDefaults(context='archive'){return{q:'',clan:'all',ownership:'all',sort:context==='governor'?'politics':'lead',direction:'desc',rank:'all',skill:'all',assignment:'all',page:1};}
  function normalizeOfficerFilter(value,context='archive'){
    const base=officerFilterDefaults(context),input=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    base.q=typeof input.q==='string'?input.q.slice(0,80):'';
    if(input.clan==='all'||roster.some(o=>o.clan===input.clan)||input.clan==='德川家')base.clan=input.clan;
    if(['all','owned','free'].includes(input.ownership))base.ownership=input.ownership;
    if(['lead','valor','intellect','politics','total','rarity','name'].includes(input.sort))base.sort=input.sort;
    if(['asc','desc'].includes(input.direction))base.direction=input.direction;
    if(input.rank==='all'||data.ranks.includes(input.rank))base.rank=input.rank;
    if(input.skill==='all'||Object.hasOwn(skillNames,input.skill))base.skill=input.skill;
    if(['all','idle','army','governor','branch'].includes(input.assignment))base.assignment=input.assignment;
    return base;
  }
  function saveOfficerPreferences(){try{localStorage.setItem(officerPreferencesKey,JSON.stringify({archive:normalizeOfficerFilter(filter),army:normalizeOfficerFilter(choiceFilters.army,'army'),governor:normalizeOfficerFilter(choiceFilters.governor,'governor')}));}catch(_){} }
  function filterOfficerList(list,options,{rankMatches=false}={}){
    const normalize=value=>String(value??'').normalize('NFKC').replace(/德/g,'徳').replace(/\s+/g,'').toLocaleLowerCase('ja'),query=normalize(options.q),s=state(),ranks={D:0,C:1,B:2,A:3,S:4,SS:5,SSS:6,U:7},assigned=new Set(Object.values(s.governors)),army=new Set(s.army),stationed=new Set((s.branches||[]).flatMap(branch=>branch.commanders||[])),owned=new Set(s.officers),clan=options.clan&&options.clan!=='all'?normalize(options.clan):'',direction=options.direction==='asc'?1:-1;
    // Cache text only, never ownership, abilities or assignments. A returned
    // officer view is new on every read; validate its source fields so changed
    // ranks, role-specific names/skills and catalog edits remain immediate.
    const index=filterOfficerList.searchIndex||(filterOfficerList.searchIndex=new Map());
    const metadata=o=>{
      const label=skillNames[o.skill]||'',skillName=o.skillName||'',key=String(o.id);
      let row=index.get(key);
      if(!row||row.name!==o.name||row.clan!==o.clan||row.region!==o.region||row.skillName!==skillName||row.label!==label){
        row={name:o.name,clan:o.clan,region:o.region,skillName,label,text:normalize([o.name,o.clan,o.region,skillName,label].join(' ')),clanText:normalize(o.clan)};
        if(index.size>=512&&!index.has(key))index.delete(index.keys().next().value);
        index.set(key,row);
      }
      return row;
    };
    const result=list.filter(o=>o&&(!query||metadata(o).text.includes(query))&&(!clan||metadata(o).clanText===clan)&&(!rankMatches||!options.rank||options.rank==='all'||o.rank===options.rank)&&(!options.skill||options.skill==='all'||o.skill===options.skill)&&(!options.assignment||options.assignment==='all'||options.assignment==='army'&&army.has(o.id)||options.assignment==='governor'&&assigned.has(o.id)||options.assignment==='branch'&&stationed.has(o.id)||options.assignment==='idle'&&owned.has(o.id)&&!army.has(o.id)&&!assigned.has(o.id)&&!stationed.has(o.id))&&(!options.ownership||options.ownership==='all'||(options.ownership==='owned')===(o.variantOwned??game.ownsVariant(o.id,o.rank))));
    const value=o=>options.sort==='rarity'?ranks[o.rank]??0:options.sort==='total'?o.lead+o.valor+o.intellect+o.politics:Number(o[options.sort])||0;
    const compare=filterOfficerList.compare||(filterOfficerList.compare=new Intl.Collator('ja').compare);
    return result.sort((a,b)=>(options.sort==='name'?compare(a.name,b.name):(value(a)-value(b)))*direction||compare(a.name,b.name)||String(a.id).localeCompare(String(b.id)));
  }
  function officerFilterToolbar(context,options){
    const archive=context==='archive',prefix=archive?'officer':'choice',clans=[...new Set(roster.map(o=>o.clan))].sort((a,b)=>a.localeCompare(b,'ja'));
    const defaults=officerFilterDefaults(context);
    const hasConditions=['clan','rank','skill','assignment','sort','direction'].some(key=>options[key]!==defaults[key]);
    const select=(key,label,values)=>`<label class="officer-filter-field" for="${prefix}-${key}"><span>${label}</span><select class="select" id="${prefix}-${key}" data-officer-filter="${key}" data-officer-context="${context}">${values.map(([value,text])=>`<option value="${esc(value)}" ${options[key]===value?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
    return `<section class="officer-filter-bar" aria-label="武将の並び替えと絞り込み"><div class="officer-filter-heading"><b>${icon('search')}並び替え・絞り込み</b><button type="button" class="text-link" data-action="officer-reset" data-context="${context}">条件をリセット</button></div><div class="officer-filter-fields officer-list-search"><label class="officer-filter-field officer-filter-search" for="${prefix}-search"><span>武将を検索</span><input class="input" id="${prefix}-search" type="search" maxlength="80" value="${esc(options.q)}" placeholder="武将名・勢力・地方・特技" data-officer-filter="q" data-officer-context="${context}" autocomplete="off"></label><button type="button" class="button input-list-button" data-action="catalog-input-list" data-kind="officer" data-input-id="${prefix}-search" aria-label="武将一覧から検索候補を選ぶ">一覧</button></div><details class="officer-filter-drawer"${hasConditions?' open':''}><summary>勢力・能力で絞り込む／並べ替える</summary><div class="officer-filter-fields">${select('clan','勢力',[['all','すべての勢力'],...clans.map(clan=>[clan,clan])])}${select('rank',archive?'表示するランク':'最高所持ランク',[['all',archive?'最高所持・基本ランク':'すべてのランク'],...data.ranks.slice().reverse().map(rank=>[rank,rank+'ランク'])])}${select('skill','特技',[['all','すべての特技'],...Object.entries(skillNames)])}${select('assignment','任命状況',[['all','すべて'],['idle','待機中'],['army','軍団に編成中'],['governor','奉行に任命中'],['branch','支拠点に配置中']])}${select('sort','並び替え',[['lead','統率'],['valor','武勇'],['intellect','知略'],['politics','政治'],['total','総合能力'],['rarity','ランク'],['name','名前']])}${select('direction','並び順',[['desc','降順'],['asc','昇順']])}</div></details>${archive?`<div class="tabs officer-ownership-tabs" role="group" aria-label="絵巻の所持状況">${[['all','すべて'],['owned','絵巻所持'],['free','未所持']].map(([value,label])=>`<button type="button" class="${options.ownership===value?'active':''}" data-action="officer-filter" data-id="${value}" aria-pressed="${options.ownership===value}">${label}</button>`).join('')}</div>`:'<p class="officer-filter-hint">所持する最高ランクの能力で比較します。</p>'}</section>`;
  }
  function updateOfficerFilter(context,key,value){
    if(!['archive','army','governor'].includes(context)||!['q','clan','rank','skill','assignment','sort','direction'].includes(key))return;
    const previous=context==='archive'?filter:choiceFilters[context],next=normalizeOfficerFilter({...previous,[key]:value},context);
    if(context==='archive')filter=next;else choiceFilters[context]=next;
    choicePage=1;saveOfficerPreferences();
    if(context==='archive'){const target=$('#officer-results');if(target)patchHTML(target,officersResults());}
    else if(activeModal==='officer-select'&&choiceMode===context){const target=$('#officer-choice-results');if(target)patchHTML(target,officerChoiceResults());}
    refreshLiveControls();window.SengokuDesktopFit?.refresh();
  }
  function resetOfficerFilters(context){
    if(context==='archive'){filter=officerFilterDefaults();saveOfficerPreferences();render();}
    else if(['army','governor'].includes(context)){choiceFilters[context]=officerFilterDefaults(context);saveOfficerPreferences();pickOfficer(choiceMode,choiceTarget,1);}
    // An explicit reset replaces the user's draft; background refreshes do not.
    const defaults=context==='archive'?filter:choiceFilters[context];
    if(defaults)document.querySelectorAll('[data-officer-filter]').forEach(node=>{if(node.dataset.officerContext===context){const value=defaults[node.dataset.officerFilter];if(value!==undefined&&node.value!==String(value))node.value=String(value);}});
  }
  function filteredOfficers(options=filter){
    const selected=options.rank==='all'?undefined:options.rank,ids=roster.filter(base=>!(base.courtNoble||base.cloisteredReward||base.secondaryReward)||selected===undefined||selected===(base.rank||base.rarity)).map(base=>base.id);
    const list=game.officerViews?game.officerViews(ids,selected):ids.map(id=>game.officer(id,selected));
    return filterOfficerList(list,options);
  }
  function officerDuty(id){
    const s=state(),branch=(s.branches||[]).find(row=>(row.commanders||[]).includes(id));
    if(branch){const parent=game.castle?.(branch.parentCastleId),direction=({north:'北',east:'東',south:'南',west:'西'})[branch.direction]||'';return{kind:'branch',label:window.SengokuBranches?.name?.(game,branch.id)||`${parent?.name||'本城'} ${direction}支拠点`,unavailable:'支拠点の配置を解除すると任命できます。'};}
    if((game.constructor?.activeMarches?.(s)||[s.march,...(s.marchQueue||[])].filter(Boolean)).some(m=>(m.army||m.profile?.army||[]).includes(id)))return{kind:'marching',label:'進軍中',unavailable:'部隊の到着と戦果の確定後に任命できます。'};
    const slot=s.army.indexOf(id);if(slot>=0)return{kind:'army',label:`本隊・${['総大将','副将一','副将二'][slot]||'軍団'}`};
    const assigned=Object.entries(s.governors).find(([,officer])=>officer===id);if(assigned)return{kind:'governor',label:`${data.buildings.find(b=>b.id===assigned[0])?.name||'施設'}の奉行`};
    return s.officers.includes(id)?{kind:'idle',label:'待機中'}:{kind:'unowned',label:'未登用'};
  }
  function officerCard(o,archive=false){
    const duty=officerDuty(o.id);
    const identity=`<small>${esc(o.clan)} · ${esc(o.region)}</small><h3>${esc(o.name)}</h3>`;
    return `<button class="officer-card" data-rank="${o.rank}" data-action="officer" data-id="${o.id}">${archive?`<div class="officer-card-heading">${identity}</div>`:''}<div class="officer-art"><span class="clan-script clan-script-kamon">${clanCrest(o.clan,30)}</span>${portrait(o)}${game.ownsVariant(o.id,o.rank)?'<span class="owned-tag">絵巻所持</span>':'<span class="owned-tag unowned-variant">未所持</span>'}</div><div class="officer-content">${archive?'':identity}${o.deputyExclusive?'<span class="deputy-officer-badge">サブ運営専用 · レリーフ</span>':''}${duty.kind!=='unowned'?`<span class="officer-duty-badge" data-duty="${duty.kind}">${esc(duty.label)}</span>`:''}${window.SengokuOfficerHealthUI?.markup(game,o.id,{compact:true})||''}<div class="mini-stats">${[['lead','統率'],['valor','武勇'],['intellect','知略'],['politics','政治']].map(([k,n])=>`<span>${n}<b>${o[k]}</b></span>`).join('')}</div><div class="skill-tag">${icon(skillIcons[o.skill]||'flag')}${esc(o.skillName||skillNames[o.skill]||o.skill)}</div></div></button>`;
  }
  function officerComparisonSelected(o){return officerComparison.some(row=>row.id===o.id&&row.rank===o.rank);}
  function officerCompareCard(o){
    const selected=officerComparisonSelected(o);
    return `<article class="officer-comparison-card${selected?' is-comparing':''}" data-compare-card="${o.id}">${officerCard(o,true)}<button type="button" class="officer-compare-toggle" data-action="officer-compare-toggle" data-id="${o.id}" data-rank="${o.rank}" aria-pressed="${selected}" aria-label="${esc(o.name)} ${o.rank}ランクを${selected?'比較から外す':'比較に追加'}">${icon(selected?'check':'plus')}<span>${selected?'比較から外す':'比較に追加'}</span></button></article>`;
  }
  function officerComparisonTray(){
    const rows=window.SengokuManagement.compareOfficers(game,officerComparison).rows;
    if(!rows.length)return `<p class="officer-compare-prompt" id="officer-compare-count" role="status">絵巻の「比較に追加」で2〜3名を選択</p><button type="button" class="button small" id="officer-compare-open" data-action="officer-compare-open" aria-haspopup="dialog" disabled>比較する</button>`;
    return `<div class="officer-compare-intro"><b>${icon('users')}武将を見比べる</b><small id="officer-compare-count" role="status">${rows.length} / 3名を選択</small></div><div class="officer-compare-picks">${rows.map(o=>`<button type="button" class="officer-compare-pick" data-action="officer-compare-toggle" data-id="${o.id}" data-rank="${o.rank}" aria-label="${esc(o.name)} ${o.rank}ランクを比較から外す"><span>${esc(o.name)}<small class="rank-${o.rank}">${o.rank}</small></span>${icon('close')}</button>`).join('')}</div><div class="officer-compare-actions"><button type="button" class="button gold" id="officer-compare-open" data-action="officer-compare-open" aria-haspopup="dialog"${rows.length<2?' disabled':''}>${icon('users')}比較する${rows.length?'（'+rows.length+'名）':''}</button>${rows.length?'<button type="button" class="text-link" data-action="officer-compare-clear">選択を解除</button>':''}</div>`;
  }
  function refreshOfficerComparisonSelection(){
    const focused=document.activeElement;
    const tray=$('#officer-compare-tray');if(tray)patchHTML(tray,officerComparisonTray());
    document.querySelectorAll('[data-action="officer-compare-toggle"]').forEach(node=>{
      if(!node.classList.contains('officer-compare-toggle'))return;
      const selected=officerComparison.some(row=>row.id===node.dataset.id&&row.rank===node.dataset.rank),o=game.officer(node.dataset.id,node.dataset.rank);
      node.setAttribute('aria-pressed',String(selected));node.setAttribute('aria-label',`${o?.name||'武将'} ${node.dataset.rank}ランクを${selected?'比較から外す':'比較に追加'}`);
      patchHTML(node,icon(selected?'check':'plus')+`<span>${selected?'比較から外す':'比較に追加'}</span>`);
      node.closest('.officer-comparison-card')?.classList.toggle('is-comparing',selected);
    });
    document.querySelectorAll('[data-officer-compare-shortcut]').forEach(node=>{node.hidden=officerComparison.length<2;const label=`比較表へ（${officerComparison.length}名）`;if(node.textContent!==label)node.textContent=label;});
    if(focused&&!focused.isConnected){const next=$('#officer-compare-tray .officer-compare-pick')||Array.from(document.querySelectorAll('#officer-results .officer-compare-toggle')).find(node=>!node.disabled&&!node.closest('[hidden],[inert]'))||$('#officer-search');next?.focus({preventScroll:true});}
  }
  function toggleOfficerComparison(id,rank){
    const result=window.SengokuManagement.toggleComparison(officerComparison,{id,rank},roster.map(o=>o.id),data.ranks);
    if(result.reason==='full'){toast('比較は3名までです。選択した武将を外してから追加してください。');return;}
    if(result.reason==='invalid')return;
    officerComparison=result.selection;refreshOfficerComparisonSelection();
  }
  function officerComparisonModal(){
    const comparison=window.SengokuManagement.compareOfficers(game,officerComparison),rows=comparison.rows;
    if(rows.length<2){toast('比較する武将を2名以上選んでください。');return;}
    const names={lead:'統率',valor:'武勇',intellect:'知略',politics:'政治'};
    const cards=rows.map(o=>{const duty=officerDuty(o.id),owned=game.ownsVariant(o.id,o.rank),highest=game.highestOwnedRank(o.id);return `<section class="comparison-person" data-rank="${o.rank}"><div class="comparison-person-art">${portrait(o)}</div><div><span class="eyebrow">${esc(o.rank)} · ${owned?'絵巻所持':'未所持の絵巻'}</span><h3>${esc(o.name)}</h3><p>${esc(o.clan)}</p><span class="officer-duty-badge" data-duty="${duty.kind}">${esc(duty.label)}</span><small class="comparison-highest">最高所持：${highest||'未登用'}</small><button type="button" class="text-link" data-action="officer" data-id="${o.id}" data-rank="${o.rank}" aria-label="${esc(o.name)}の詳細">詳細</button></div></section>`;}).join('');
    const table=`<table class="officer-comparison-table"><caption>選んだ絵巻の能力。最大値には「最高」を表示します。</caption><thead><tr><th scope="col">能力</th>${rows.map(o=>`<th scope="col">${esc(o.name)}<small>${esc(o.rank)}ランク</small></th>`).join('')}</tr></thead><tbody>${Object.entries(names).map(([key,label])=>`<tr><th scope="row">${label}</th>${rows.map(o=>{const best=o[key]===comparison.maxima[key];return `<td${best?' class="comparison-best"':''}><strong>${o[key]}</strong><span class="comparison-stat-track" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,Number(o[key])||0))}%"></i></span><small>${best?'最高':'　'}</small></td>`;}).join('')}</tr>`).join('')}</tbody></table>`;
    const skills=`<div class="comparison-skills" style="--comparison-count:${rows.length}">${rows.map(o=>`<section><h4>${esc(o.name)}</h4><b>${icon(skillIcons[o.skill]||'flag')}${esc(o.skillName||skillNames[o.skill]||o.skill)}</b><p>${esc(skillDescriptions[o.skill]||'能力と任命先に応じて軍団・施設を支えます。')}</p></section>`).join('')}</div>`;
    modal('武将比較','選んだ絵巻の能力・特技・任命状況を確認',`<div class="officer-comparison"><p class="comparison-explanation">比較は選択したランクの値です。軍団・奉行では、所持する最高ランクが使われます。</p><div class="comparison-people" style="--comparison-count:${rows.length}">${cards}</div>${table}${skills}<p class="comparison-explanation">同じ特技は軍団内で重複しません。任命先と役割も見ながら選びましょう。</p></div>`,`<button type="button" class="button" data-action="close">比較を閉じる</button><button type="button" class="button gold" data-view="army">${icon('swords')}軍団編成へ</button>`,'officer-comparison',{});
  }
  function officersResults(){
    const paint=()=>{const list=filteredOfficers(),pages=Math.max(1,Math.ceil(list.length/8));filter.page=Math.max(1,Math.min(filter.page,pages));return `<div class="section-heading" style="margin-top:0"><small role="status">${num(list.length)} / ${num(roster.length)}名 · ${filter.rank==='all'?'最高所持・基本ランク':`${filter.rank}ランクの絵巻`} · ${filter.page} / ${pages}頁</small><small>ゲーム用の創作肖像</small></div><div class="officers-grid">${list.slice((filter.page-1)*8,filter.page*8).map(officerCompareCard).join('')||`<div class="empty">${icon('search')}<p>条件に合う絵巻が見つかりません。</p><button type="button" class="button" data-action="officer-reset" data-context="archive">条件をリセット</button></div>`}</div><div class="pagination"><button class="button small" data-action="officer-page" data-delta="-1" ${filter.page<=1?'disabled':''}>前の頁</button><span>${filter.page} / ${pages}</span><button class="button small" data-action="officer-page" data-delta="1" ${filter.page>=pages?'disabled':''}>次の頁</button></div>`;};
    return typeof game.withReadSnapshot==='function'?game.withReadSnapshot(paint):paint();
  }
  function renderOfficers(){if(officerSection==='gacha')return heading('武将招集','新たな家臣を迎える','勾玉を使って武将の絵巻を招集します。')+officerTabs()+renderGacha();return heading('武将名鑑','家臣・絵巻',`武将${num(roster.filter(o=>!o.courtNoble&&!o.cloisteredReward&&!o.secondaryReward).length)}名と公家${num(courtNobleCatalog().length)}名・上皇と法皇の特別絵巻 · 所持対象 ${num(game.collection().totalVariants)}種の絵巻。`)+officerTabs()+`${officerFilterToolbar('archive',filter)}<section id="officer-compare-tray" class="officer-compare-tray" aria-label="武将比較の選択">${officerComparisonTray()}</section><div id="officer-results">${officersResults()}</div><div class="notice">登場年代を越えた「群雄集結」シナリオです。能力・特技・格付けはゲーム用の創作で、歴史上の評価ではありません。通常武将256名は D・C・B・A・S・SS・SSS・U の8種類、公家24名は人物ごとに決まったランクの専用絵巻です。公家は京都御所の交換所で迎えられます。上皇と法皇の特別キャラクターは、それぞれ室町殿の上皇への任命・法皇就任時にUランクの絵巻で加わります。ランクを選ぶと、そのランクの人物を閲覧できます。軍団・奉行には所持する最高ランクの能力が反映されます。</div>`;}
  function officerTabs(){const collection=game.collection();return `<div class="officer-subnav"><div class="tabs" role="group" aria-label="武将の画面"><button class="${officerSection==='archive'?'active':''}" data-action="officer-section" data-id="archive" aria-pressed="${officerSection==='archive'}">${icon('users')}武将名鑑</button><button class="${officerSection==='gacha'?'active':''}" data-action="officer-section" data-id="gacha" aria-pressed="${officerSection==='gacha'}">${icon('magatama')}武将招集</button></div><span class="collection-count">家臣 ${collection.officers} / ${roster.length}名<br>絵巻 ${num(collection.variants)} / ${num(collection.totalVariants)}種</span></div>`;}
  function renderGacha(){const s=state(),g=data.gacha,odds=game.gachaOdds(),history=s.gachaHistory.slice(0,48),pages=Math.max(1,Math.ceil(history.length/4));gachaHistoryPage=Math.max(1,Math.min(gachaHistoryPage,pages));const recent=history.slice((gachaHistoryPage-1)*4,gachaHistoryPage*4);return `<div data-login-rewards>${window.SengokuRewards?.loginMarkup?.()||''}</div><section class="gacha-sanctuary"><div class="gacha-sanctuary-art" aria-hidden="true">${icon('magatama')}<span>縁</span></div><div class="gacha-hero-copy"><div class="eyebrow">武将の絵巻</div><h2>次なる英傑と、天下へ。</h2><p>通常武将${roster.filter(o=>!o.courtNoble&&!o.cloisteredReward&&!o.secondaryReward).length}名・8ランク、${num(data.ranks.reduce((sum,rank)=>sum+game.gachaPool(rank).length,0))}種の絵巻が招集対象。<br>同じ武将でも、ランクごとに姿と能力が異なります。</p><div class="gacha-balance"><span>${icon('magatama')}所持勾玉</span><b data-magatama-balance>${num(s.magatama)}</b></div><div class="gacha-actions"><button class="button gold" data-action="draw-officers" data-count="1">1回招集 <span>${icon('magatama')}${num(g.singleCost)}</span></button><button class="button primary" data-action="draw-officers" data-count="10">10回招集 <span>${icon('magatama')}${num(g.tenCost)}</span></button></div><p class="gacha-smallprint">指令の消費なし · 10回招集は勾玉${num(g.singleCost*10-g.tenCost)}お得</p></div></section><div data-gacha-pass>${window.SengokuRewards?.passMarkup?.()||''}</div><div class="gacha-details-grid"><section class="panel"><div class="panel-heading"><h2>${icon('crown')}招集の提供割合</h2><button class="text-link" data-action="gacha-odds">全武将の割合を見る</button></div><div class="gacha-rates">${odds.map(r=>`<div><span class="gacha-rank rank-${r.rank}">${r.rank}</span><b>${r.rate}<small>%</small></b><small>${r.count}名</small></div>`).join('')}</div><p class="subtitle">ランク内の対象武将から等確率で抽選。一部の特別な絵巻は抽選対象外です。1回・10回とも同じ割合で1枠ずつ抽選します。確定枠や天井はありません。</p><div class="notice">同じ武将でも別ランクなら新規絵巻です。同じ武将・同じランクの重複だけが勾玉${g.duplicateRefund}に変換されます。戦力には最高所持ランクを反映します。</div></section><section class="panel"><div class="panel-heading"><h2>${icon('magatama')}勾玉を集める</h2><small>プレイで獲得</small></div><div class="gacha-source"><span>${icon('calendar')}月次褒賞</span><b>+${g.monthlyReward}<small> / ゲーム内1か月</small></b></div><div class="gacha-source"><span>${icon('castle')}城の初攻略</span><b>+${g.firstCaptureReward}<small> / 1城につき1度</small></b></div><div class="gacha-source"><span>${icon('scroll')}領主の任務</span><b>+100〜1,000<small> / 任務</small></b></div><p class="subtitle">新しい物語は勾玉${num(g.initial)}で開始します。勾玉そのものは購入できません。任意の有料再抽選パスは、単発招集で獲得する武将の結果に影響します。</p><button class="button full" data-view="council" style="margin-top:17px">${icon('target')}任務と報酬を確認する</button></section></div><div class="section-heading"><h2>${icon('scroll')}最近の招集</h2><small>累計 ${num(s.stats.gachaDraws)}回 · 最新48枚</small></div>${recent.length?`<div class="gacha-history">${recent.map(item=>{const o=game.officer(item.officerId,item.rank);return `<button data-action="officer" data-id="${o.id}" data-rank="${item.rank}" class="gacha-history-row"><span class="gacha-history-rank rank-${item.rank}">${item.rank}</span><span><b>${esc(o.name)}</b><small>${esc(o.clan)} · ${shortDate(item.turn)}</small></span><small class="${item.isNew?'new-officer':''}">${item.isNew?(item.isNewOfficer?'新家臣・新絵巻':item.upgraded?'新絵巻・能力上昇':'新たな絵巻'):`同一絵巻 · 勾玉+${item.duplicateRefund}`}</small></button>`;}).join('')}</div>${pageControls('gacha-history-page',gachaHistoryPage,pages)}`:'<div class="panel empty"><p>招集した武将の記録が、ここに残ります。</p><p class="subtitle">上の招集ボタンから武将を迎えられます。</p></div>'}`;}
  function gachaOfficerOddsRows(rank,page){const odds=game.gachaOdds().find(r=>r.rank===rank);if(!odds)return'';const all=(game.officerViews?game.officerViews(game.gachaPool(rank).map(o=>o.id),rank):game.gachaPool(rank).map(o=>game.officer(o.id,rank))).sort((a,b)=>a.name.localeCompare(b.name,'ja')),list=page===undefined?all:all.slice((page-1)*10,page*10);return list.map(o=>`<tr><th>${esc(o.name)}<small>${esc(o.clan)}</small></th><td class="rank-${rank}">${rank}</td><td>${odds.perOfficerRate.toFixed(4)}%</td></tr>`).join('');}
  function individualOddsPage(){const pages=Math.max(1,Math.ceil(game.gachaPool(gachaOddsRank).length/10));gachaOddsPage=Math.max(1,Math.min(gachaOddsPage,pages));return `<div class="gacha-odds-table-wrap"><table class="gacha-odds-table"><thead><tr><th>武将</th><th>ランク</th><th>提供割合</th></tr></thead><tbody id="gacha-individual-odds">${gachaOfficerOddsRows(gachaOddsRank,gachaOddsPage)}</tbody></table></div>${pageControls('gacha-odds-page',gachaOddsPage,pages)}`;}

  function gachaOddsModal(){const odds=game.gachaOdds();modal('武将招集の提供割合',`${roster.length}名・8ランク · 招集対象 ${num(game.collection().totalVariants)}種 · 1回と10回の各枠は同じ確率です。`,`<div class="notice">先にランクを抽選し、そのランクの対象武将から等確率で1名を選びます。対象の人数と各絵巻の割合は、この一覧で確認できます。所持状況・天守レベルは抽選割合に影響しません。確定枠・天井・期間限定武将はありません。</div><div class="gacha-odds-table-wrap"><table class="gacha-odds-table"><thead><tr><th>ランク</th><th>ランク合計</th><th>人数</th><th>武将1名あたり</th></tr></thead><tbody>${odds.map(r=>`<tr><th class="rank-${r.rank}">${r.rank}</th><td>${r.rate}%</td><td>${r.count}名</td><td>${r.perOfficerRate.toFixed(4)}%</td></tr>`).join('')}</tbody></table></div><p class="subtitle">表示は小数第4位まで。厳密な個別割合は「ランク合計 ÷ そのランクの対象人数」です。同じ武将・同じランクの重複だけが勾玉${data.gacha.duplicateRefund}に変換されます。</p><details class="gacha-all-officers"><summary>ランク別・対象武将の個別提供割合</summary><label for="gacha-odds-rank" style="margin-top:17px">確認するランク</label><select id="gacha-odds-rank" class="select">${data.ranks.map(rank=>`<option value="${rank}" ${rank===gachaOddsRank?'selected':''}>${rank}ランク · ${game.gachaPool(rank).length}名</option>`).join('')}</select><div id="gacha-individual-list">${individualOddsPage()}</div></details>`,`<button class="button primary" data-action="close">招集画面へ戻る</button>`,'gacha-odds');}
  function gachaResult(result){modal(result.results.length===10?'十連招集の結果':'武将招集の結果',`新規絵巻 ${result.newCount}枚 · 新たな家臣 ${result.newOfficerCount}名 · 重複変換 勾玉${num(result.refund)}`,`<div class="gacha-result-summary"><span>消費 ${icon('magatama')}${num(result.cost)}</span><span>現在の勾玉 <b data-magatama-balance>${num(state().magatama)}</b></span></div><div class="gacha-result-grid ${result.results.length===1?'single-draw':''}">${result.results.map(item=>`<div class="gacha-draw-result" data-rank="${item.rank}"><div class="gacha-result-label ${item.isNew?'new-officer':''}">${item.isNew?(item.isNewOfficer?'NEW · 新家臣・新絵巻':item.upgraded?'NEW · 上位絵巻':'NEW · 新たな絵巻'):`同一絵巻 · 勾玉+${item.duplicateRefund}`}</div>${officerCard(game.officer(item.officerId,item.rank))}</div>`).join('')}</div><p class="subtitle">絵巻を押すとそのランクの姿・能力・特技を確認できます。上位ランクを獲得すると軍団・奉行の能力が自動で向上します。下位ランクの新規獲得で能力が下がることはありません。</p>`,`<button class="button" data-action="close">招集画面へ</button><button class="button gold" data-view="army">${icon('swords')}軍団を編成</button>`,'gacha-result');}
  function gachaScope(){return JSON.stringify([window.SengokuSocial?.getUser?.()?.id||'',state().walking?.campaignId||'',state().clan,state().home,roleEpoch]);}
  function clearGachaPresentation(){const previous=gachaPresentation;if(previous?.timer)clearTimeout(previous.timer);gachaPresentation=null;if(previous)refreshLiveControls();}
  function finishGachaPresentation(){
    const presentation=gachaPresentation;if(!presentation||presentation.phase!=='playing')return;
    if(presentation.scope!==gachaScope()){closeModal();return;}
    clearTimeout(presentation.timer);presentation.timer=null;presentation.phase='results';playNote('recruit');gachaResult(presentation.result);
  }
  function beginGachaPresentation(result){
    clearGachaPresentation();
    const highest=result.results.reduce((rank,item)=>data.ranks.indexOf(item.rank)>data.ranks.indexOf(rank)?item.rank:rank,'D');
    gachaPresentation={phase:'playing',result,scope:gachaScope(),timer:null};
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||window.SengokuPresentation?.getEffectiveMotion?.()==='quiet'){finishGachaPresentation();return;}
    modal(result.results.length===10?'十の縁、英傑招来':'英傑招来','新たな絵巻との出会い。',`<section class="gacha-reveal-stage" data-rank="${highest}"><div class="gacha-reveal-halo" aria-hidden="true"></div><img class="gacha-reveal-emblem" src="assets/emblem.webp" alt=""><div class="gacha-reveal-cards ${result.results.length===1?'single-draw':''}" aria-hidden="true">${result.results.map((item,index)=>`<span class="gacha-sealed-scroll" data-rank="${item.rank}" style="--reveal-index:${index}"><i>縁</i><b>${item.rank}</b></span>`).join('')}</div><h3 class="gacha-reveal-title">群雄、ここに集う。</h3><p role="status">${result.results.length}枚の絵巻を開いています…</p><div class="gacha-reveal-progress" aria-hidden="true"><span></span></div></section>`,`<button type="button" class="button gold" data-action="gacha-skip">演出をスキップ</button>`,'gacha-animation');
    const presentation=gachaPresentation;
    presentation.timer=setTimeout(()=>{if(gachaPresentation===presentation)finishGachaPresentation();},3200);
  }
  async function summonOfficers(count){
    if(gachaDrawing||gachaPresentation)return;
    if(syncAccess.linked&&window.SengokuRewards?.getState?.().rewards?.pending){showPendingGacha();return;}
    gachaDrawing=true;refreshLiveControls();
    try{
      if(syncAccess.linked){configureRewards();const result=await window.SengokuRewards.draw(count);handleRewardResult(result);}
      else{const result=drawDurableOfficers(count);if(result.ok)beginGachaPresentation(result);else{playNote('error');toast(result.message,true);}}
    }catch(error){playNote('error');toast(error.message||'招集結果を確認できませんでした。',true);await window.SengokuRewards?.refresh?.({force:true});if(window.SengokuRewards?.getState?.().rewards?.pending)showPendingGacha();}
    finally{gachaDrawing=false;refreshLiveControls();}
  }
  function drawDurableOfficers(count){
    if(syncAccess.linked)return{ok:false,message:'接続中の招集はサーバーで結果を確定します。'};
    if(gachaPresentation)return{ok:false,message:'招集結果を確認してから次の招集へ進んでください。'};
    if(!canMutate())return{ok:false,message:syncMessage()};
    if(!saveEnabled)return{ok:false,message:'自動保存が停止中です。「保存・設定」で保存状態を確認してから招集してください。'};
    const before=JSON.parse(JSON.stringify(state())),result=game.drawOfficers(count);
    if(!result.ok)return result;
    if(!save()){game.state=before;renderHeader();refreshLiveControls();return{ok:false,retryable:true,message:'保存できなかったため、招集と勾玉の消費を取り消しました。保存状態を確認してから再度お試しください。'};}
    preserveInteraction($('#main'),render);return result;
  }
  function cloisteredOfficerModal(o){
    const owned=game.ownsVariant(o.id,'U'),title=o.secondaryReward?'室町殿の上皇':'法皇',condition=o.secondaryReward?'室町殿の上皇に任命される':'法皇に就任する';
    modal(o.name+' · U',title+'就任の特別キャラクター',`<div class="officer-detail-top illustrated-officer" data-rank="U"><div class="officer-detail-portrait">${portrait(o)}</div><div><span class="eyebrow">U · ${owned?'所持する絵巻':title+'就任の褒賞'}</span><h3>${esc(o.name)}</h3><span class="skill-tag">${icon(skillIcons[o.skill]||'flag')}${esc(o.skillName||skillNames[o.skill]||o.skill)}</span><p>${esc(o.description||'法皇の治世を支える特別な人物。')}</p></div></div><div class="stats-bars">${[['lead','統率'],['valor','武勇'],['intellect','知略'],['politics','政治']].map(([key,label])=>`<div class="stat-bar"><label>${label}<b>${o[key]}</b></label><div class="progress"><i style="width:${o[key]}%"></i></div></div>`).join('')}</div><p class="notice">統率・武勇・知略・政治はすべて上限の100です。${owned?'獲得した絵巻は、軍団・奉行へ編成できます。':condition+'と、このUランクの絵巻を迎えられます。'}</p>${owned&&window.SengokuOfficerHealthUI?`<div class="officer-health-detail">${window.SengokuOfficerHealthUI.markup(game,o.id)}<p>${window.SengokuOfficerHealthUI.explanation(game)}</p></div>`:''}`,`<button class="button primary" data-action="close">閉じる</button>`,'officer',{id:o.id,rank:'U'});
  }
  function officerModal(id,rank){const o=game.officer(id,rank);if(!o)return;if(o.courtNoble)return courtNobleOfficerModal(game.officer(id,o.baseRank));if(o.cloisteredReward||o.secondaryReward)return cloisteredOfficerModal(game.officer(id,'U'));const owned=state().officers.includes(id),variantOwned=game.ownsVariant(id,o.rank),highest=game.highestOwnedRank(id),can=game.canRecruitOfficer(id),ranks=game.ownedRanks(id),recruitRank=game.canOwnOfficerVariant(id,o.baseRank)?o.baseRank:'SSS';modal(o.name,`${o.clan} · ${o.region} · 絵巻 ${ranks.length} / 8種`,`<div class="variant-tabs" role="group" aria-label="絵巻のランクを選ぶ">${data.ranks.map(r=>`<button data-action="officer-rank-detail" data-id="${id}" data-rank="${r}" class="${r===o.rank?'active':''} ${game.ownsVariant(id,r)?'variant-owned':''}" aria-pressed="${r===o.rank}"><b class="rank-${r}">${r}</b><small>${game.ownsVariant(id,r)?'所持':'未所持'}</small></button>`).join('')}</div><div class="officer-detail-top illustrated-officer" data-rank="${o.rank}"><div class="officer-detail-portrait">${portrait(o)}</div><div><span class="eyebrow">${esc(o.rank)} · ${variantOwned?'所持する絵巻':'未所持の絵巻'}</span><h3>${esc(o.name)}</h3><span class="skill-tag" style="border:0;padding:0;margin:0">${icon(skillIcons[o.skill]||'flag')}${esc(o.skillName||skillNames[o.skill]||o.skill)}</span><p class="subtitle">最高所持ランク：${highest||'未登用'}</p></div></div><div class="officer-detail-comparison"><button type="button" class="button officer-compare-toggle" data-action="officer-compare-toggle" data-id="${id}" data-rank="${o.rank}" aria-pressed="${officerComparisonSelected(o)}">${icon(officerComparisonSelected(o)?'check':'plus')}<span>${officerComparisonSelected(o)?'比較から外す':'比較に追加'}</span></button><button type="button" class="button" data-action="officer-compare-open" data-officer-compare-shortcut aria-haspopup="dialog"${officerComparison.length<2?' hidden':''}>比較表へ（${officerComparison.length}名）</button></div>${window.SengokuOfficerHealthUI?`<div class="officer-health-detail">${window.SengokuOfficerHealthUI.markup(game,id)}<p>${window.SengokuOfficerHealthUI.explanation(game)}</p></div>`:''}<div class="stats-bars">${[['lead','統率'],['valor','武勇'],['intellect','知略'],['politics','政治']].map(([k,n])=>`<div class="stat-bar"><label>${n}<b>${o[k]}</b></label><div class="progress"><i style="width:${o[k]}%"></i></div></div>`).join('')}</div><p class="subtitle">${o.deputyExclusive?'サブ運営専用のレリーフ絵巻。統率・武勇・知略・政治はすべて100です。':o.id===data.adminAssets.officerId&&o.rank===data.adminAssets.rank?'U絵巻の統率・武勇・知略・政治はすべて100です。':`${o.rank}絵巻の能力：基礎能力に各 +${o.rankBonus}（上限100）。`}軍団・奉行には所持する最高ランクの能力が自動で反映されます。</p><p>${esc(o.description||`${o.clan}にゆかりのある人物。`)}</p><div class="notice"><strong>${esc(o.skillName||skillNames[o.skill]||o.skill)}</strong><br>${esc(skillDescriptions[o.skill]||'能力と任命先に応じて軍団・施設を支えます。')}<br>軍団内で同じ特技は重複しません。同一人物を別ランクで重複編成することもできません。</div>${!variantOwned?`<p class="subtitle">${game.canOwnOfficerVariant(id,o.rank)?`この${o.rank}絵巻は未所持です。同じ人物の別ランクも新規獲得になります。`:'このUランクの絵巻は通常の抽選・登用の対象外です。SSS以下の絵巻を選べます。'}</p>`:''}${!owned?`<h3>${recruitRank}絵巻で直接登用</h3><p>直接登用では ${recruitRank} 絵巻を獲得します。天守 Lv.${can.requiredLevel}以上 · 指示1回</p>${costHtml({gold:can.cost})}<p data-recruit-reason="${id}" style="color:var(--gold)">${!can.ok?esc(can.reason):''}</p>`:`<p style="margin-top:16px">${state().army.includes(id)?'出陣軍団に所属しています。':Object.values(state().governors).includes(id)?'施設の奉行を務めています。':'軍団への編成、または奉行への任命ができます。'}</p>`}`,`<button class="button" data-action="close">閉じる</button><button class="button gold" data-action="open-gacha">${icon('magatama')}武将招集</button>${owned?'<button class="button primary" data-view="army">軍団を編成</button>':`<button class="button primary" data-action="recruit-officer" data-id="${id}" ${!can.ok?'disabled':''}>${recruitRank}で登用</button>`}`,'officer',{id,rank:o.rank});}
  function maximumRecruitAmount(){
    const s=state(),limit=Math.max(0,Math.min(20000,Math.floor((game.availableTroopCapacity?.()??game.troopCapacity())-s.troops)));
    if(s.gameOver||!Number.isFinite(limit)||limit<100||!hasResources(game.recruitTroopCost(100)))return 0;
    let low=100,high=limit;
    while(low<high){const amount=Math.ceil((low+high)/2);if(hasResources(game.recruitTroopCost(amount)))low=amount;else high=amount-1;}
    return low;
  }
  function recruitLimitText(maximum){
    const s=state(),space=Math.max(0,Math.floor((game.availableTroopCapacity?.()??game.troopCapacity())-s.troops));
    if(s.gameOver)return 'この戦記は終了しています。';
    if(space<100)return space===0?'兵数が収容上限に達しています。兵舎を増築してください。':`収容上限まで残り${num(space)}人のため、最低100人を募兵できません。兵舎を増築してください。`;
    if(maximum<100)return '最低100人分の金銭・兵糧が足りません。';
    return `資産・収容枠での最大：${num(maximum)}人（1回100〜20,000人）。${s.command<1?'指令の回復後に募兵できます。':'「最大」で人数を設定し、「募兵する」で実行します。'}`;
  }
  function selectMaximumRecruitment(){
    const input=$('#recruit-amount'),maximum=maximumRecruitAmount();
    if(!input||maximum<100){refreshLiveControls();return;}
    input.value=String(maximum);
    const cost=$('#recruit-cost');if(cost)patchHTML(cost,costHtml(game.recruitTroopCost(maximum)));
    refreshLiveControls();
  }
  function recruitmentPreviewHtml(amount,income,budget){
    const preview=game.previewRecruitment(amount,income),recommended=budget.recommendedMax>=100?budget.recommendedMax:0;
    return `<div class="recruit-preview"><div class="recruit-recommendation"><p id="recruit-recommendation">収支内の目安：<strong><span data-recruit-recommended>${num(recommended)}</span>人</strong></p><button type="button" class="button" data-action="recruit-balanced" aria-controls="recruit-amount" aria-describedby="recruit-recommendation" ${state().gameOver||recommended<100?'disabled':''}>収支内で入力</button></div><table aria-label="募兵後の金銭と兵糧"><thead><tr><th scope="col">募兵後</th><th scope="col">金銭</th><th scope="col">兵糧</th></tr></thead><tbody>${[['balances','支払い後'],['net','毎月の差引']].map(([kind,label])=>`<tr><th scope="row">${label}</th>${['gold','rice'].map(key=>`<td data-recruit-preview="${kind}" data-recruit-resource="${key}" class="${preview?.[kind][key]<0?'is-negative':''}">${preview?(kind==='net'?economyNumber(preview.net[key]):num(preview.balances[key])):'—'}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="recruit-preview-note">目安は金銭・兵糧の赤字を出さず、募兵後の維持費2か月分（金銭は最低500、兵糧は最低1,000）を残す人数です。最低100人に届かない場合は0人と表示します。人数は自由に入力できます。</p></div>`;
  }
  function refreshRecruitmentPreview(income,budget){
    const input=$('#recruit-amount');if(!input)return;
    const raw=Number(input.value),amount=Math.floor(raw),preview=Number.isFinite(raw)&&amount>=100&&amount<=20000?game.previewRecruitment(amount,income):null;
    for(const node of document.querySelectorAll('[data-recruit-preview]')){
      const kind=node.dataset.recruitPreview,key=node.dataset.recruitResource,value=preview?.[kind][key],text=preview?(kind==='net'?economyNumber(value):num(value)):'—';
      if(node.textContent!==text)node.textContent=text;
      node.classList.toggle('is-negative',Boolean(preview&&value<0));
    }
    const recommendation=$('[data-recruit-recommended]'),text=num(budget.recommendedMax>=100?budget.recommendedMax:0);
    if(recommendation&&recommendation.textContent!==text)recommendation.textContent=text;
  }
  function selectRecommendedRecruitment(){
    const input=$('#recruit-amount'),income=game.income(),budget=game.recruitmentBudget(income),amount=budget.recommendedMax;
    if(!input||state().gameOver||amount<100){refreshLiveControls();return;}
    input.value=String(amount);
    const cost=$('#recruit-cost');if(cost)patchHTML(cost,costHtml(game.recruitTroopCost(amount)));
    refreshLiveControls();
  }
  function renderArmy(){const s=state(),stats=game.armyStats(),income=game.income(),budget=game.recruitmentBudget(income),maximum=s.gameOver?0:budget.affordableMax,amount=budget.recommendedMax>=100?Math.min(1000,budget.recommendedMax):100;return heading('軍団編成','出陣の支度','三名の将を選び、次の合戦に備える。')+(window.SengokuDeputyOfficer?.markup(game,{compact:true})||'')+`<div class="army-briefing"><section class="army-muster-overview" aria-label="出陣前の軍団状況"><div><span>編成した将</span><strong>${stats.count}<small> / 3名</small></strong></div><div><span>本隊の兵力</span><strong>${num(s.troops)}<small>人</small></strong></div><div><span>軍団の士気</span><strong>${s.morale}<small> / 100</small></strong></div></section><section class="army-planner-entry"><div><h2>軍師の編成提案</h2><p>体力・特技・戦法から、次の軍団を選ぶ。</p></div><button type="button" class="button gold" data-action="army-planner" aria-haspopup="dialog">${icon('book')}編成案を比較する</button></section></div><div class="army-layout"><div class="left-column"><div class="army-slots">${[0,1,2].map((slot)=>{const o=game.officer(s.army[slot]),role=['総大将','副将・一','副将・二'][slot];return `<section class="army-slot army-illustrated-slot${o?'':' is-vacant'}" data-rank="${o?esc(o.rank):'none'}"><div class="army-slot-heading"><div><span class="slot-label">${role}</span><h3>${o?`<span class="officer-rank-label rank-${o.rank}">${esc(o.rank)}</span> ${esc(o.name)}`:'未任命'}</h3></div><button type="button" class="button small ${slot===0?'gold':''}" data-action="pick-army" data-slot="${slot}" aria-label="${role}の武将を${o?'変更':'任命'}">${o?'変更':'任命'}</button></div>${o?`<button type="button" class="army-portrait" data-action="officer" data-id="${esc(o.id)}" aria-label="${esc(o.name)}・${esc(o.rank)}ランクの能力と絵巻を見る">${portrait(o)}</button>`:`<div class="army-portrait army-portrait-empty" aria-hidden="true">${icon('users')}<span>次の将を、ここに。</span></div>`}<div class="army-card-copy"><p class="army-officer-house">${o?esc(o.clan):'家臣から武将を選択'}</p>${o?`${window.SengokuOfficerHealthUI?.markup(game,o.id,{compact:true})||''}<div class="army-abilities" aria-label="${esc(o.name)}の能力">${[['lead','統率'],['valor','武勇'],['intellect','知略']].map(([key,label])=>`<div class="army-ability"><span>${label}</span><b>${o[key]}</b><span class="army-ability-track" aria-hidden="true"><i style="width:${Math.min(100,Math.max(0,o[key]))}%"></i></span></div>`).join('')}</div><p class="army-officer-skill">${icon('flag')}${esc(o.skillName||skillNames[o.skill]||o.skill)}</p>`:'<p class="army-vacancy-copy">三名の将の能力を組み合わせ、次の合戦に備えましょう。</p>'}</div></section>`;}).join('')}</div><section class="panel"><div class="panel-heading"><h2>兵を集める</h2>${icon('swords')}</div><p class="subtitle">本隊 ${num(s.troops)}人 · 募兵上限 ${num(game.troopCapacity())}人（兵舎の増築で増加）。交易の輸入・返還と空城からの帰還は、募兵上限とは別枠で受け入れます。</p><div class="enlist-form"><label for="recruit-amount" class="subtitle">人数</label><div class="recruit-amount-controls"><input id="recruit-amount" class="input" type="number" min="100" max="20000" step="1" value="${amount}" inputmode="numeric" aria-describedby="recruit-limit recruit-recommendation"><button type="button" class="button gold" data-action="recruit-max" aria-label="資産と収容枠で募兵できる最大人数を入力" aria-controls="recruit-amount" aria-describedby="recruit-limit" ${maximum<100?'disabled':''}>最大</button></div><button class="button primary" data-action="recruit-troops" ${s.command<1||s.gameOver?'disabled':''}>${icon('users')}募兵する</button></div><div id="recruit-cost">${costHtml(game.recruitTroopCost(amount))}</div>${recruitmentPreviewHtml(amount,income,budget)}<p id="recruit-limit" class="subtitle recruit-limit" role="status">${esc(recruitLimitText(maximum))}</p><p class="subtitle">募兵・訓練はそれぞれ指令1回。指令は1倍速で20秒ごとに1回復します。</p><hr class="divider"><div class="stat-row"><span>士気</span><b>${s.morale} / 100</b></div><div class="progress"><i style="width:${s.morale}%"></i></div>${costHtml(game.trainingCost?game.trainingCost():{gold:180,rice:250})}<button class="button full" data-action="train" ${s.morale>=100||s.command<1||s.gameOver?'disabled':''}>${icon('flag')}軍団を訓練する</button></section>${renderTroopDismissal()}<div class="section-heading"><h2>${icon('swords')}合戦の戦法</h2><small>出陣ごとに選択できます</small></div><div class="tactics-grid">${data.tactics.map(t=>`<div class="tactic-card" data-tactic="${esc(t.id)}"><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p></div>`).join('')}</div></div><aside><section class="panel"><div class="panel-heading"><h2>軍団の平均能力</h2>${icon('flag')}</div><p class="subtitle">現在の体力を反映した、戦闘時の能力です。</p>${[['lead','統率'],['valor','武勇'],['intellect','知略']].map(([k,n])=>`<div class="army-average-stat"><div class="stat-row"><span>${n}</span><b><span data-army-health-stat="${k}">${stats[k]}</span><small> / 100</small></b></div><div class="army-ability-track" aria-hidden="true"><i data-army-health-stat-bar="${k}" style="width:${Math.min(100,Math.max(0,stats[k]))}%"></i></div></div>`).join('')}${window.SengokuOfficerHealthUI?`<p class="army-health-explanation">${window.SengokuOfficerHealthUI.explanation(game)}</p>`:''}<div class="notice">軍団には同じ武将を重複して編成できません。奉行に任命すると軍団から外れます。</div><button class="button primary full" data-view="map" style="margin-top:18px">${icon('map')}天下地図から出陣</button><button class="button full" data-view="roaming" style="margin-top:10px">${icon('swords')}野良兵士と戦う</button><button class="button full" data-view="covert" style="margin-top:10px">${icon('eye')}派遣部隊を管理</button><button class="button gold full" data-action="troop-trade" style="margin-top:10px">${icon('handshake')}兵士を輸出入</button></section>${edoSalvoEntry('button gold full')}${window.SengokuBranches?.renderHomeReinforcementEntry?.(game,branchDeploymentHelpers('army'))||''}${window.SengokuBranches?.renderReinforcementEntry?.(game,branchDeploymentHelpers('army'))||''}${window.SengokuBranches?.renderMapTroopRecall?.(branchDeploymentHelpers())||''}${window.SengokuBranches?.renderTroopRecall?.(game,'army',branchDeploymentHelpers())||''}${economyPanel('army')}</aside></div>`;}
  function armyPlanScope(){return [roleEpoch,startPending?'start':'playing',state().walking?.campaignId,state().clan,state().home,window.SengokuSocial?.getUser?.()?.id||'local'].join(':');}
  function armyPlanReviewKey(plan){return JSON.stringify([plan.current.ids,plan.ids,plan.rows?.map(row=>[row.id,row.rank]),plan.displaced,plan.current.stats,plan.stats,Math.round((plan.delta||0)*10)]);}
  function armyPlannerModal(options={}){
    const api=window.SengokuArmyPlanner;if(!api)return;
    const prior=activeModal==='army-planner'&&activeModalContext?.scope===armyPlanScope()?activeModalContext:null;
    const config={tactic:options.tactic??prior?.config.tactic??'balanced',locked:options.locked??prior?.config.locked??[],includeGovernors:options.includeGovernors??prior?.config.includeGovernors??false};
    const plan=api.build(game,config),tacticName=data.tactics.find(row=>row.id===plan.tactic)?.name||'正攻法',delta=plan.ok?(Math.abs(plan.delta)<.05?'±0.0':`${plan.delta>0?'+':''}${plan.delta.toFixed(1)}`):'—';
    const lockButtons=state().army.map(id=>{const o=game.officer(id),locked=config.locked.includes(id);return `<button type="button" class="button small" data-action="army-plan-lock" data-id="${esc(id)}" aria-pressed="${locked}">${icon(locked?'shield':'users')}${esc(o?.name||id)} · ${locked?'固定中':'固定する'}</button>`;}).join('');
    const body=`<div class="army-plan"><div class="army-plan-banner"><div><span class="eyebrow">編成の助言</span><h3>戦法から選ぶ、次の三将。</h3><p>現在の体力と、重複しない特技の効果で組み合わせを比較します。</p></div><div class="army-plan-count"><strong>${plan.candidateCount}</strong>名が候補</div></div><div class="army-plan-tactics" role="group" aria-label="編成を提案する戦法">${data.tactics.map(t=>`<button type="button" class="button" data-action="army-plan-tactic" data-id="${esc(t.id)}" aria-pressed="${config.tactic===t.id}">${esc(t.name)}</button>`).join('')}</div><section class="army-plan-options"><h4>今の軍団で残したい武将を固定</h4><div class="army-plan-locks">${lockButtons||'<p class="army-plan-note">現在、軍団の任命はありません。</p>'}</div><div class="army-plan-governors"><button type="button" class="button small" data-action="army-plan-governors" aria-pressed="${config.includeGovernors}">${config.includeGovernors?'奉行も候補に含める：ON':'奉行も候補に含める：OFF'}</button><small>進軍中・支拠点に任命中の武将は候補外です。</small></div></section>${plan.ok?`<div class="army-plan-summary"><h3>${esc(tacticName)}の編成案</h3><div class="army-plan-change${plan.delta<-.05?' is-negative':''}"><strong>${delta}%</strong><small>現在編成比 · 編成由来の戦力目安</small></div></div><div class="army-plan-cards">${plan.rows.map((o,index)=>`<article class="army-plan-card"><div class="army-plan-portrait">${portrait(o)}<span class="army-plan-position">${['総大将','副将・一','副将・二'][index]}</span></div><div class="army-plan-card-copy"><h4><span class="officer-rank-label rank-${esc(o.rank)}">${esc(o.rank)}</span> ${esc(o.name)}</h4><span class="army-plan-tag${plan.current.ids.includes(o.id)?'':' is-new'}">${plan.current.ids.includes(o.id)?'現在の軍団':'入れ替え候補'}</span><p>${esc(o.skillName||skillNames[o.skill]||o.skill)} · 体力 ${Math.floor(o.health.current)} / 100</p><p>${esc(officerDuty(o.id).label)}</p></div></article>`).join('')}</div><table class="army-plan-table"><caption>体力を反映した平均能力</caption><thead><tr><th scope="col">能力</th><th scope="col">現在</th><th scope="col">提案</th><th scope="col">増減</th></tr></thead><tbody>${[['lead','統率'],['valor','武勇'],['intellect','知略']].map(([key,label])=>{const diff=plan.stats[key]-plan.current.stats[key];return `<tr><th scope="row">${label}</th><td>${plan.current.stats[key]}</td><td>${plan.stats[key]}</td><td class="${diff>0?'is-positive':diff<0?'is-negative':''}">${diff>0?'+':diff<0?'':'±'}${diff}</td></tr>`;}).join('')}</tbody></table>${plan.displaced.length?`<div class="army-plan-warning"><p>採用すると、次の施設が奉行未任命になります。生産・費用補正と給与が変わります。</p><ul>${plan.displaced.map(row=>`<li>${esc(data.buildings.find(b=>b.id===row.building)?.name||row.building)}：${esc(row.name)}</li>`).join('')}</ul></div>`:''}${plan.rows.some(row=>row.health.marching)?'<p class="army-plan-warning">行軍中の武将が含まれています。出発済みの部隊は出発時点の編成で進行します。</p>':''}<p class="army-plan-note">${plan.medic?'救護の特技を含みます。合戦で失う兵を軽減します。 ':''}${plan.unchanged?'現在の軍団が、この条件の提案と一致しています。 ':''}表示はこの画面を開いた時点の比較です。体力の回復・所持武将・任命が変わったら「再計算」を押してください。</p>`:`<div class="army-plan-empty" role="status">${esc(plan.message)}</div>`}<p class="army-plan-note">同じ兵数・士気・研究・相手で比較した、通常のCPU攻城戦の編成効果です。勝率や勝利の保証ではありません。最大3名を選び、編成効果が同じなら救護の特技、現在の武将を多く残す案の順で優先します。採用するまで軍団・資源・指令は変わりません。</p></div>`;
    modal('軍師の編成提案','武将を固定し、戦法に合わせた軍団を比較',body,`<button type="button" class="button" data-action="army-plan-refresh">再計算</button><button type="button" class="button" data-action="close">閉じる</button><button type="button" class="button primary" data-action="army-plan-apply"${!plan.ok||plan.unchanged||!saveEnabled?' disabled':''}>${plan.unchanged?'現在の編成と一致':'この編成を採用'}</button>`,'army-planner',{scope:armyPlanScope(),config,plan,reviewKey:plan.ok?armyPlanReviewKey(plan):''});
  }
  function applyArmyPlan(){
    const context=activeModal==='army-planner'?activeModalContext:null;
    if(!context?.plan?.ok||context.scope!==armyPlanScope()){toast('戦役または領主が変わりました。編成提案を開き直してください。',true);return;}
    if(!saveEnabled||!requireWritable())return;
    const check=window.SengokuArmyPlanner.validity(game,context.plan.ids,context.config);
    if(!check.ok){armyPlannerModal(context.config);toast(check.message,true);return;}
    const fresh=window.SengokuArmyPlanner.build(game,{...context.config,locked:context.plan.ids});
    if(!fresh.ok||armyPlanReviewKey(fresh)!==context.reviewKey){armyPlannerModal(context.config);toast('武将や任命が更新されました。新しい提案を確認してから採用してください。',true);return;}
    perform(game.assignArmy(context.plan.ids),{sound:'assign'});
  }
  function officerChoiceRows(options){
    const ids=state().officers;
    const officers=game.officerViews?game.officerViews(ids):ids.map(id=>game.officer(id));
    return filterOfficerList(officers,{...options,ownership:'owned'},{rankMatches:true});
  }
  function officerChoiceResults(){
    const paint=()=>{
    const s=state(),list=officerChoiceRows(choiceFilters[choiceMode]),pages=Math.max(1,Math.ceil(list.length/8));choicePage=Math.max(1,Math.min(choicePage,pages));
    const rows=list.slice((choicePage-1)*8,choicePage*8).map(o=>{const duty=officerDuty(o.id);return `<button class="officer-choice" data-action="${choiceMode==='army'?'assign-army':'assign-governor'}" data-id="${o.id}" data-target="${choiceTarget}"${duty.unavailable?` disabled title="${esc(duty.unavailable)}"`:''}>${officerCrest(o)}<span class="officer-choice-description"><b><span class="officer-rank-label rank-${o.rank}">${esc(o.rank)}</span> ${esc(o.name)}</b><small>統率 ${o.lead} · 武勇 ${o.valor} · 知略 ${o.intellect} · 政治 ${o.politics}</small><small>${esc(o.skillName||skillNames[o.skill]||o.skill)}</small>${duty.unavailable?`<small class="officer-choice-unavailable">${esc(duty.unavailable)}</small>`:''}</span><small class="officer-choice-duty" data-duty="${duty.kind}">${esc(duty.label)}</small>${window.SengokuOfficerHealthUI?.markup(game,o.id,{compact:true})||''}</button>`;}).join('');
    return `<div class="officer-choice-count" role="status">${list.length} / ${s.officers.length}名 · ${choicePage} / ${pages}頁</div><div class="officer-choice-list">${rows||'<div class="empty catalog-empty"><p>条件に合う家臣がいません。</p><button type="button" class="button" data-action="officer-reset" data-context="'+choiceMode+'">条件をリセット</button></div>'}</div>${pageControls('choice-page',choicePage,pages)}`;
    };
    return typeof game.withReadSnapshot==='function'?game.withReadSnapshot(paint):paint();
  }

  function pickOfficer(mode,target,page=1){
    choiceMode=mode==='army'?'army':'governor';choiceTarget=target;choicePage=page;
    modal(choiceMode==='army'?'出陣する将を選ぶ':'奉行を任命する',choiceMode==='army'?'編成には指示を使いません。':`${game.governorDescription?.(target)||governorHelp[target]||'施設の働きを高めます。'}任命時の指令・金銭は不要です。任命中の給与は金銭${num(data.maintenance.governorMonthlyGold)}／月。在任時間に応じて支払います。`,officerFilterToolbar(choiceMode,choiceFilters[choiceMode])+`<div id="officer-choice-results">${officerChoiceResults()}</div>`,`<button class="button ghost" data-action="${choiceMode==='army'?'remove-army':'remove-governor'}" data-target="${target}">任命を解除</button><button class="button" data-action="close">閉じる</button>`,'officer-select',{mode:choiceMode,target,...(choiceMode==='governor'?{domesticBaseId:game.domesticBaseId?.()||state().home}:{})});
  }
  function researchAvailability(id,{cost,writable=canMutate()}={}){
    const s=state(),tech=data.techs.find(t=>t.id===id),level=s.tech[id]||0;
    if(!tech)return{ok:false,state:'waiting',label:'研究を確認',reason:'技術が見つかりません。'};
    if(level>=tech.max)return{ok:false,state:'completed',label:'修得完了',reason:'この技術はすべての段階を修得しています。'};
    const active=s.jobs.find(job=>job.kind==='research');
    if(active?.id===id)return{ok:false,state:'running',label:'研究中',reason:'この技術を研究しています。完成までの時間を確認できます。'};
    if(s.gameOver)return{ok:false,state:'waiting',label:'戦役が終了しています',reason:'本拠を失いました。新しい物語を始めると研究できます。'};
    if(game.isStaff&&!staffConstructionReady())return{ok:false,state:'waiting',label:'共同拠点を確認',reason:'京都御所の共同拠点を確認してから研究できます。'};
    if(level>=(game.domesticCapabilityLevel?.('academy')??game.buildingLevel?.('academy')??s.buildings.academy))return{ok:false,state:'locked',label:'学問所の増築が必要',reason:`学問所をLv.${level+1}以上にすると、次の段階を研究できます。`};
    if(active){const name=data.techs.find(t=>t.id===active.id)?.name||'現在の研究';return{ok:false,state:'waiting',label:'ほかの技術を研究中',reason:`「${name}」の完成後に開始できます。研究は同時に1つまでです。`};}
    if(!saveEnabled)return{ok:false,state:'waiting',label:'保存状態の確認が必要',reason:'現在の進行を保存できる状態にしてから研究できます。'};
    if(!writable&&!window.SengokuSyncNotices?.isTransientStatus?.(syncAccess))return{ok:false,state:'waiting',label:'操作できる端末を確認',reason:'この端末で最新の進行を確認してから研究できます。'};
    if(s.command<1)return{ok:false,state:'waiting',label:'指令の回復待ち',reason:'指令が1回必要です。1倍速では20秒ごとに1回復します。'};
    const price=cost||game.researchCost(id),missing=Object.keys(resNames).filter(key=>s.resources[key]<(price?.[key]||0));
    if(missing.length)return{ok:false,state:'waiting',label:'資源が不足',reason:`${missing.map(key=>resNames[key]).join('・')}が不足しています。上の費用欄で不足量を確認できます。`};
    return{ok:writable,state:'available',label:'研究を始める',reason:'指令1回を使い、表示された工期で研究します。'};
  }
  function renderResearch(){
    const s=state(),totalLevels=data.techs.reduce((sum,t)=>sum+t.max,0),learnedLevels=data.techs.reduce((sum,t)=>sum+Math.min(t.max,s.tech[t.id]||0),0),completed=data.techs.filter(t=>(s.tech[t.id]||0)>=t.max).length,active=data.techs.find(t=>currentJob('research',t.id));
    const illustrations={cultivation:'irrigation',commerce:'market',forestry:'sawmill',masonry:'stoneworks',conscription:'barracks',discipline:'war_school',gunnery:'gunsmith',siege:'engineering_shop'};
    return heading('技術研究','内政・軍事','学問所を整え、生産と軍団を強化します。')+`<section class="research-overview" aria-label="技術研究の進捗"><div class="research-overview-copy"><span class="eyebrow">研究の進み具合</span><h2>領国の技術を磨く</h2><p>技術レベルは学問所のレベルまで。研究は同時に1つ、各技術は最大Lv.5です。</p><button class="button gold" data-action="building" data-domestic-base="${esc(game.domesticBaseId?.()||state().home)}" data-id="academy">${icon('book')}学問所を確認・増築</button></div><div class="research-overview-metrics"><div><span>修得した段階</span><strong>${learnedLevels}<small> / ${totalLevels}</small></strong><div class="progress" aria-hidden="true"><i style="width:${totalLevels?learnedLevels/totalLevels*100:0}%"></i></div></div><div><span>極めた技術</span><strong>${completed}<small> / ${data.techs.length}</small></strong></div><div><span>学問所</span><strong><small>Lv.</small>${game.domesticCapabilityLevel?.('academy')??game.buildingLevel?.('academy')??s.buildings.academy}</strong></div><div class="research-current"><span>現在の研究</span><b>${active?esc(active.name):'研究待ち'}</b></div></div></section><div class="research-grid">${data.techs.map(t=>{const lv=s.tech[t.id]||0,job=currentJob('research',t.id),cost=game.researchCost(t.id),max=lv>=t.max,artId=illustrations[t.id]||'academy',availability=researchAvailability(t.id,{cost}),status=availability.state;return `<section class="research-card research-illustrated-card" data-research-state="${status}" data-research-card="${t.id}" data-art-theme="research"><div class="research-visual" aria-hidden="true">${window.SengokuArt?.facility(artId,'research-art',Math.max(1,s.buildings[artId]||1))||icon(t.icon)}<span class="research-state" data-research-state-label>${esc(availability.state==='available'?'次の研究へ':availability.label)}</span></div><div class="research-card-copy"><div class="research-card-heading">${icon(t.icon)}<h3>${esc(t.name)}</h3></div><p>${esc(t.description)}</p><div class="stat-row"><span>研究レベル</span><b>Lv.${lv} / ${t.max}</b></div><div class="research-levels" role="img" aria-label="研究レベル${lv}、最大${t.max}">${Array.from({length:t.max},(_,level)=>`<span class="${level<lv?'is-learned':''}" aria-hidden="true">${level+1}</span>`).join('')}</div>${max?'<p class="notice research-completed">すべての段階を修得しました。</p>':job?`<div class="notice">研究中 · <span data-job-clock="${jobKey(job)}">${esc(jobClockText(job))}</span>${sharedJobAttribution(job)}</div><div class="progress"><i data-job-progress="${jobKey(job)}" style="width:${game.constructionProgress(job)}%"></i></div>`:`${costHtml(cost)}<button class="button ${availability.state==='available'?'gold':''} full" data-action="research" data-id="${t.id}" aria-describedby="research-reason-${t.id}"${availability.ok?'':' disabled'}>${esc(availability.label)}</button><p class="research-action-reason" id="research-reason-${t.id}">${esc(availability.reason)}</p><button type="button" class="button small full" data-action="resource-planner" data-kind="research" data-id="${esc(t.id)}">${icon('coins')}資源が揃う目安</button>`}</div></section>`;}).join('')}</div>`;
  }
  function questResults(){
    const all=data.quests.map((quest,index)=>{const status=game.questStatus(quest.id);return{quest,index,status,kind:status.claimed?'claimed':status.complete?'ready':'progress'};}),counts={all:all.length,ready:0,progress:0,claimed:0};
    for(const row of all)counts[row.kind]++;
    const priority={ready:0,progress:1,claimed:2},list=all.filter(row=>questState==='all'||row.kind===questState).sort((a,b)=>priority[a.kind]-priority[b.kind]||a.index-b.index),pages=Math.max(1,Math.ceil(list.length/4));
    questPage=Math.max(1,Math.min(questPage,pages));
    const empty=questState==='ready'?'受け取れる報酬はまだありません。':questState==='claimed'?'受け取った報酬はまだありません。':'挑戦中の任務はありません。';
    const rows=list.slice((questPage-1)*4,questPage*4).map(({quest:q,status:a,kind})=>`<section class="quest-row" data-stable-key="quest-${q.id}" data-quest-state="${kind}"><div class="quest-emblem">${icon(a.claimed?'check':a.complete?'crown':'flag')}</div><div class="quest-content"><span class="quest-progress-label">${kind==='ready'?'達成・報酬未受取':kind==='claimed'?'達成・受取済み':'挑戦中'}</span><h3>${esc(q.name)}</h3><p>${esc(q.description)} ${a.progress} / ${a.target}</p><div class="progress"><i style="width:${a.target>0?Math.min(100,a.progress/a.target*100):0}%"></i></div></div><div class="quest-reward">${Object.keys(q.reward).map(k=>`${k==='magatama'?'勾玉':resNames[k]} +${num(q.reward[k])}`).join('<br>')}</div><button class="button small ${kind==='ready'?'gold':''}" data-action="claim-quest" data-id="${q.id}"${kind==='ready'?'':' disabled'}>${a.claimed?'受取済み':a.complete?'報酬を受け取る':'挑戦中'}</button></section>`).join('');
    return `<div class="section-heading" style="margin-top:0"><h2>${icon('target')}領主の任務</h2><small>受取可能 ${counts.ready}件 · 受取済み ${counts.claimed} / ${counts.all}件</small></div>${catalogChips('quest',questState,[['all',`すべて ${counts.all}`],['ready',`受取可能 ${counts.ready}`],['progress',`挑戦中 ${counts.progress}`],['claimed',`受取済み ${counts.claimed}`]])}<div class="quest-list">${rows||`<div class="empty catalog-empty"><p>${empty}</p><button type="button" class="button" data-action="catalog-reset" data-kind="quest">すべての任務を表示</button></div>`}</div>${pageControls('quest-page',questPage,pages,`${list.length}件`)}`;
  }
  function renderCouncil(){
    const s=state(),logPages=Math.max(1,Math.ceil(s.log.length/5));logPage=Math.max(1,Math.min(logPage,logPages));
    return heading('軍議','任務・戦記','功績を重ね、天下への歩みを記す。')+strategyEntry()+`<div class="council-grid"><section id="quest-results">${questResults()}</section><section><div class="section-heading"><h2>${icon('scroll')}領国の戦記</h2><button class="text-link" data-action="export-save">この戦記を保存</button></div><section class="panel log-panel">${s.log.slice((logPage-1)*5,logPage*5).map(l=>`<div class="activity-item"><small>${shortDate(l.turn)}</small><p>${esc(logText(l.text))}</p></div>`).join('')}</section>${pageControls('log-page',logPage,logPages)}</section></div>`;
  }


  let battleAdviceStyle='balanced',battleAdviceBinding=null;
  let battleAdviceReserves={reserveTroops:0,reserveRice:0};
  function currentBattleAdvice(){
    return game.adviseBattle({mode:battleBranchTarget?'branch':'castle',targetId:battleBranchTarget||battleTarget,style:battleAdviceStyle,sourceCastleId:battleSourceCastleId||undefined,...battleAdviceReserves});
  }
  function renderBattleAdvisor(){
    const host=$('#battle-advisor-slot');
    if(!host||!window.SengokuBattleAdvisor)return;
    const reserves={...battleAdviceReserves,troops:game.state.troops,rice:game.state.resources.rice,assetCap:game.data.assetCap};
    window.SengokuBattleAdvisor.render(host,currentBattleAdvice(),{action:'battle-apply',reserves});
  }
  function mountBattleAdvisor(){
    battleAdviceBinding?.dispose();battleAdviceBinding=null;const host=$('#battle-advisor-slot'),advisor=window.SengokuBattleAdvisor;if(!host||!advisor)return;
    renderBattleAdvisor();battleAdviceBinding=advisor.bind(host,{action:'battle-apply',getAdvice:()=>activeModal==='battle'?currentBattleAdvice():null,onApply(advice){if(activeModal!=='battle')return;battleTactic=advice.tactic;battleTroops=advice.troops;const tactic=$('#battle-tactic');if(tactic)tactic.value=battleTactic;updateBattlePreview();toast('軍師の案を反映しました。出陣内容を確認してください。');},onReserveChange(reserves){
      if(activeModal!=='battle')return;
      battleAdviceReserves=reserves;
      renderBattleAdvisor();
      toast('兵と兵糧を残す条件で再提案しました。軍師の案を確認してください。');
    },onStyleChange(style){battleAdviceStyle=style;renderBattleAdvisor();},onUnavailable(advice){renderBattleAdvisor();if(advice?.message)toast(advice.message);}});
  }
  function battleTroopTools(){
    const free=Math.max(0,(SengokuEngine.maxConcurrentMarches||3)-(game.getMarchStatuses?.().length||0)),available=state().troops,disabled=!saveEnabled||!canMutate();
    return `<button type="button" class="field-button" data-action="attack-troops-all"${disabled||available<300?' disabled':''}>全兵投入</button>${free>1?`<button type="button" class="field-button" data-action="attack-troops-split"${disabled||Math.floor(available/free)<300?' disabled':''}>兵を${free}等分</button>`:''}<span>本隊に残す兵 <b>${num(Math.max(0,available-battleTroops))}</b>人</span>`;
  }
  function selectBattleTroops(split=false){
    if(activeModal!=='battle'||!canMutate())return;
    const free=Math.max(1,(SengokuEngine.maxConcurrentMarches||3)-(game.getMarchStatuses?.().length||0)),amount=split?Math.floor(state().troops/free):state().troops;
    if(amount<300){toast('各部隊に必要な兵が足りません。',true);return;}
    battleTroops=amount;updateBattlePreview();
  }
  function renderBattleArmy({syncInputs=false}={}){
    const tools=$('#battle-troop-tools');if(tools)patchHTML(tools,battleTroopTools(),{key:'battle-troop-tools'});
    const host=$('#battle-army-picker');if(!host||!window.SengokuAttackArmy)return;
    const markup=window.SengokuAttackArmy.markup(game,{tactic:battleTactic,disabled:!saveEnabled||!canMutate()});
    // Clock ticks must not reset an open select or repeatedly parse every option.
    if(syncInputs||renderBattleArmy.host!==host||renderBattleArmy.markup!==markup){
      patchHTML(host,markup,{key:'battle-army-picker',preserveInputs:false});renderBattleArmy.host=host;renderBattleArmy.markup=markup;
    }
    const names=$('#battle-army-names');if(names)names.textContent=state().army.map(id=>game.officer(id)?.name||id).join('・')||'武将未任命';
    const health=$('#battle-army-health');if(health)patchHTML(health,window.SengokuOfficerHealthUI?.armyMarkup(game)||'',{key:'battle-army-health'});
  }
  function selectBattleArmy(choice){
    if(activeModal!=='battle')return{ok:false,message:'攻撃画面から部隊を選んでください。'};
    const result=applyAttackArmy({...choice,tactic:battleTactic});
    updateBattlePreview({syncArmyInputs:true});toast(result?.message||'部隊を選択できませんでした。',!result?.ok);return result;
  }
  function currentBattlePreview(){
    const p=battleBranchTarget?game.previewBranchBattle(battleBranchTarget,battleTactic,battleTroops,battleSourceCastleId||undefined):game.previewBattle(battleTarget,battleTactic,battleTroops,battleSourceCastleId||undefined),march=campaignTargetMarchStatus(battleTarget,battleBranchTarget);
    return march?{...p,ok:false,code:'TARGET_MARCHING',message:march.message}:p;
  }
  function refreshBattleSource(){
    const select=$('#battle-source');if(!select)return;
    const markup=campaignSourceOptions(battleSourceCastleId);
    if(select._sourceMarkup!==markup){patchHTML(select,markup);select._sourceMarkup=markup;}
    if(select.value!==battleSourceCastleId)select.value=battleSourceCastleId;
  }
  function selectBattleSource(node){
    if(activeModal!=='battle'||node?.id!=='battle-source')return false;
    battleSourceCastleId=String(node.value||'');updateBattlePreview();return true;
  }
  function battleModal(id,preserve=false,branchId='',sourceCastleId=''){syncMusic('battle');const c=game.castle(id);if(!c)return;battleTarget=id;battleBranchTarget=branchId;if(!preserve){battleSourceCastleId=sourceCastleId;battleTactic='balanced';battleTroops=state().troops;battleAdviceReserves={reserveTroops:0,reserveRice:0};}const p=currentBattlePreview(),targetName=branchId?window.SengokuBranches?.name?.(game,branchId)||'支拠点':c.name;modal(`${targetName}への出陣`,`${c.owner} · ${c.province}国`,`${branchId?'':window.SengokuArt?.castlePanorama?.(id,'battle-castle-panorama',window.SengokuMusic?.daypart?.()||'day',campaignCastleOwnerAppearance(c))||''}<div class="stat-comparison"><div><small>出陣する兵</small><b id="battle-troop-count" class="large-stat">${num(battleTroops)}</b><small id="battle-army-names">${state().army.map(i=>esc(game.officer(i)?.name)).join('・')||'武将未任命'}</small></div><span class="versus">対</span><div><small>${branchId?'支拠点を守る兵':'城を守る兵'}</small><b id="battle-enemy-count" class="large-stat">${num(branchId?p.enemyTroops:c.troops)}</b><small id="battle-enemy-wall">${branchId?'支拠点 Lv.'+(p.branchLevel||0):'城郭 Lv.'+c.level+' · 城壁 Lv.'+c.wall}</small></div></div>${durabilityMarkup(branchId?game.branch(branchId):c,branchId?'branch':'castle',{label:'相手拠点の耐久'})}<div class="form-row"><label for="battle-source">出発拠点</label><select id="battle-source" class="select">${campaignSourceOptions(battleSourceCastleId)}</select></div><p class="field-caption">本拠または占領領地から出陣します。出発拠点に応じた距離と移動時間を下に表示します。</p><div id="battle-army-picker">${window.SengokuAttackArmy?.markup(game,{tactic:battleTactic,disabled:!saveEnabled||!canMutate()})||''}</div><div id="battle-army-health">${window.SengokuOfficerHealthUI?.armyMarkup(game)||''}</div><div class="form-row"><label for="battle-troops" class="inline-label"><span>出陣兵数</span><span>${num(battleTroops)} / ${num(state().troops)}人</span></label><input id="battle-troops" class="range" type="range" min="${Math.min(300,state().troops)}" max="${state().troops}" step="1" value="${battleTroops}"></div><div id="battle-troop-tools" class="field-troop-tools">${battleTroopTools()}</div><p class="field-caption">等分は今回の兵数を調整し、次の部隊の兵を本隊に残します。</p><label for="battle-tactic">戦法を選ぶ</label><select id="battle-tactic" class="select">${data.tactics.map(t=>`<option value="${t.id}" ${battleTactic===t.id?'selected':''}>${esc(t.name)} — ${esc(t.description)}</option>`).join('')}</select><div id="battle-advisor-slot"></div><div style="margin:18px 0" id="battle-preview">${battlePreview(p)}</div>${branchId?'<p class="branch-battle-note">支拠点を落としてから本城へ進軍します。</p>':''}<div class="notice">出陣は指示1回を使います。合戦では兵を失うことがあります。勝率は戦力差による予測で、勝利の保証ではありません。</div>`,`<button class="button" data-action="close">再考する</button><button id="attack-confirm" class="button primary" data-action="${branchId?'attack-branch':'attack'}" ${!p.ok?'disabled':''}>${icon('swords')}出陣する</button>`,'battle');mountBattleAdvisor();}
  function battlePreview(p){return `<p class="subtitle" data-battle-march-capacity>進軍中 ${game.getMarchStatuses?.().length??(state().march?1:0)} / ${SengokuEngine.maxConcurrentMarches||3}部隊 · 進軍中の兵と武将は別部隊に使えません。</p>${window.SengokuTravelUI?.preview(p.travel)||''}<div class="battle-chance">予想勝率 <b>${p.winChance}%</b></div><div class="stat-row"><span>自軍戦力 / 敵軍戦力</span><b>${num(p.attackPower)} / ${num(p.defensePower)}</b></div><div class="cost"><span>${icon('wheat')}兵糧 ${num(p.foodCost)}</span>${p.scouted?`<span>${icon('eye')}偵察補正 +10%</span>`:''}</div>${!p.ok?`<p style="color:#e7a194;font-size:13px">${esc(p.message)}</p>`:''}`;}
  function updateBattlePreview({syncArmyInputs=false}={}){if(!$('#battle-preview'))return;refreshBattleSource();renderBattleArmy({syncInputs:syncArmyInputs});const c=game.castle(battleTarget),s=state(),slider=$('#battle-troops');battleTroops=Math.max(0,Math.min(battleTroops,s.troops));if(slider){slider.min=Math.min(300,s.troops);slider.max=s.troops;if(Number(slider.value)!==battleTroops)slider.value=battleTroops;}const p=currentBattlePreview();patchHTML($('#battle-preview'),battlePreview(p));$('#battle-troop-count').textContent=num(battleTroops);$('#attack-confirm').disabled=!p.ok;if(c){$('#battle-enemy-count').textContent=num(battleBranchTarget?p.enemyTroops:c.troops);$('#battle-enemy-wall').textContent=battleBranchTarget?`支拠点 Lv.${p.branchLevel||0}`:`城郭 Lv.${c.level} · 城壁 Lv.${c.wall}`;const subtitle=$('#modal .modal-header p');if(subtitle)subtitle.textContent=`${c.owner} · ${c.province}国`;}const label=$('label[for="battle-troops"]');if(label)patchHTML(label,`<span>出陣兵数</span><span>${num(battleTroops)} / ${num(s.troops)}人</span>`);renderBattleAdvisor();}
  function branchBattleResult(b){battleResult(b,true);}
  function occupationRewardNotice(reward){
    return reward==='totsuka'?'<div class="notice"><strong>占領報酬 · 十束剣を入手</strong><p>獲得からゲーム内時間一周期のあいだ、一般兵士の威力が2倍になります。</p></div>':'';
  }
  function battleResult(b,branch=false,occupationReward){
    const rewardResult=b.battleMode==='reward'||b.captured===false,captured=b.won&&!rewardResult;
    const row=(label,value)=>`<div class="stat-row"><span>${label}</span><b>${value}</b></div>`,retreat='兵を立て直し、次の機会をうかがいましょう。';
    const phases=(b.phases||[]).map(phase=>{const legacy=!branch&&rewardResult&&phase.title==='勝利報酬';return `<div class="battle-phase"><b>${esc(legacy?'戦果':phase.title)}</b><p>${esc(legacy?b.won?`${b.castleName}に勝利しました。`:'軍を立て直し、次の機会をうかがいます。':phase.text)}</p></div>`;}).join('');
    syncMusic(b.won?'victory':'defeat');
    modal(branch?b.won?'支拠点陥落の報せ':'支拠点から撤退':b.won?'戦勝の報せ':'撤退の報せ',`${shortDate()} · ${b.castleName}`,`<div class="battle-result ${b.won?'':'lost'}">${branch?'':`<div class="eyebrow">${b.won?'VICTORY':'RETREAT'}</div>`}<h2>${b.won?branch?'支拠点を突破':'勝鬨':'退却'}</h2><p${branch?'':' class="subtitle"'}>${!b.won?retreat:branch?'残る支拠点をすべて落とすと、本城へ出陣できます。':`${esc(b.castleName)}${captured?'があなたの領国に加わりました。':'との合戦に勝利しました。'}`}</p></div>${occupationRewardNotice(occupationReward)}${branch?row('出陣兵数',num(b.ourBefore)+'人')+row('自軍の損失',num(b.ourLost)+'人')+row('帰還兵',num(Math.max(0,b.ourBefore-b.ourLost))+'人'):`<div class="stat-comparison"><div><small>自軍の損失</small><b class="large-stat">${num(b.ourLost)}</b><small>出陣 ${num(b.ourBefore)}人</small></div><span class="versus">/</span><div><small>敵軍の損失</small><b class="large-stat">${num(b.enemyLost)}</b><small>守備 ${num(b.enemyBefore)}人</small></div></div>${captured?row('城の守備隊へ配置',num(b.garrison||0)+' 人'):''}${row('出陣軍から帰還',num(Math.max(0,b.ourBefore-b.ourLost-(b.garrison||0)))+' 人')}<p class="subtitle">帰還兵は待機兵に戻ります。${captured?'新領地の守備兵は、出陣できる兵数と別に管理します。':''}</p>`}${window.SengokuDurabilityUI?.battleMarkup(b.durability)||''}<div class="battle-phases">${phases}</div>${branch?'':`${b.rewards?.gold||b.rewards?.rice?`<h3>戦利品</h3>${costHtml(b.rewards)}`:''}${b.capturedOfficer?`<div class="notice">${esc(typeof b.capturedOfficer==='string'?(game.officer(b.capturedOfficer)?.name||b.capturedOfficer):b.capturedOfficer.name)}が家臣に加わりました。</div>`:''}`}`,`<button class="button primary" data-action="close">${branch?'地図':'領国'}へ戻る</button>`,'result');
  }
  function settingsModal(){
    const settingAction=(action,name,description,symbol,extra='')=>`<button class="button settings-action" data-action="${action}" ${extra}>${icon(symbol)}<span><strong>${name}</strong><small>${description}</small></span></button>`;
    const compact = window.matchMedia?.('(max-width: 600px)')?.matches === true;
    const previousHub = document.querySelector('#modal[open] .settings-hub');
    const group=(id,name,description,symbol,body,open=false)=>`<details class="settings-group" id="settings-${id}" ${(previousHub ? previousHub.querySelector('#settings-'+id)?.open : open) ? 'open' : ''}><summary>${icon(symbol)}<span><strong>${name}</strong><small>${description}</small></span><span class="settings-disclosure" aria-hidden="true"></span></summary><div class="settings-group-body">${body}</div></details>`;
    const musicVolume=`<div class="settings-row settings-volume"><label for="volume">BGM音量</label><input id="volume" type="range" min="0" max="100" step="1" value="${settings.volume}" aria-label="BGM音量"><output for="volume" id="settings-volume-value">${settings.volume}%</output></div>`;
    const effectsVolume=`<div class="settings-row settings-volume"><label for="effects-volume">効果音量</label><input id="effects-volume" type="range" min="0" max="100" step="1" value="${settings.effectsVolume}" aria-label="サウンド（効果音）の音量" aria-describedby="effects-volume-help"><output for="effects-volume" id="settings-effects-volume-value">${settings.effectsVolume}%${settings.effectsVolume===0?'・消音':''}</output></div>`;
    const previewType=previousHub?.querySelector('#effects-preview-type')?.value || 'confirm';
    const effectOptions=(window.SengokuSoundEffects?.catalog || [['confirm','操作を確定する']])
      .map(([key,label])=>`<option value="${esc(key)}"${key===previewType?' selected':''}>${esc(label)}</option>`).join('');
    const audition=`<div class="settings-effects-preview" data-ui-sound="off"><label for="effects-preview-type">試聴する場面</label><select id="effects-preview-type" class="select">${effectOptions}</select><button type="button" class="button small" data-sound-preview${settings.effectsVolume===0?' disabled':''}>音を試す</button></div>`;
    const sound=`${compact?`<div class="settings-quick-volume">${musicVolume}${effectsVolume}</div>`: ''}<div class="settings-sound-controls"><div class="settings-music"><div class="settings-row settings-audio-row"><div><strong>BGM</strong><small>通常20曲・全体BGM配信にも対応</small></div><button class="button ${settings.sound?'':'gold'} small" data-action="sound-settings">${musicStatusText()} · ${settings.sound?'停止':'再生'}</button></div>${compact?'':musicVolume}<button class="button small" data-action="music-resume" ${settings.sound&&(musicWaitingForGesture||musicFailure)?'':'hidden'}>BGMを再生</button><button class="button full" data-action="music">${icon('sound')}音楽帳で曲を選ぶ</button><p class="settings-explanation">起動時にBGMの再生を試みます。ブラウザの許可待ちでは、画面を操作すると再生を試みます。停止・音量の設定は次回も保持します。</p></div><section class="settings-effects" aria-labelledby="effects-volume-label"><div class="settings-row settings-audio-row"><div><strong id="effects-volume-label">サウンド（効果音）</strong><small>琴・拍子木・太鼓・鈴で鳴る、操作や合戦の音</small></div></div>${compact?'':effectsVolume}${audition}<p id="effects-volume-help" class="settings-explanation">BGMとは別に調整できます。0%で効果音を消音します。この端末の設定は次回も保持します。通話中・別タブでは一時停止します。</p><p class="settings-effects-feedback" data-sound-feedback role="status" aria-live="polite"></p></section></div>${window.SengokuPresentation?.settingsMarkup?.()||''}<div class="settings-row"><label for="tips">城下町のヒント</label><select id="tips" class="select"><option value="on" ${settings.tips?'selected':''}>表示する</option><option value="off" ${settings.tips?'':'selected'}>表示しない</option></select></div>`;
    const saves=`<p class="settings-explanation">${syncAccess.linked?'領主の進行を、連携した端末間で引き継ぎます。同時に操作できる端末は1台です。':'このブラウザに進行を自動保存します。端末を変える前に、バックアップを書き出してください。'}</p><div class="settings-stack">${settingAction('export-complete-backup','領主と進行をまとめて書き出す','ログイン情報とセーブを一つのバックアップへ。','save')}${settingAction('open-recovery','引き継ぎ・データ復元','機種やドメインが変わった後、元の領主と進行へ。','upload')}${settingAction('open-sync','端末同期・引き継ぎ','端末の接続と引き継ぎを管理。','refresh')}</div><details class="settings-secondary"><summary>セーブファイルの個別操作</summary><div class="settings-stack">${settingAction('export-save','セーブデータを書き出す','現在の戦役をJSONファイルで保存。','download')}${settingAction('import-save','セーブデータを読み込む','内容を確認してから現在の進行へ反映。','upload')}${settingAction('export-sync-backup','同期・読込前のセーブを取り出す','置き換え前のバックアップを書き出す。','download')}</div></details><p class="settings-explanation">通信が切れても世界の時間は進み、再接続時に共通時刻へ追いつきます。接続の確認中は操作が待機します。</p>`;
    const convenience=`<div class="settings-stack">${settingAction('notifications','通知設定','メッセージをPC・スマホ・タブレットへ。端末ごとの許可・受信確認。','bell')}${settingAction('progress','成長手帳・留守中の報告','任務、編成セット、武将育成、歴代記録を確認。','book','data-tab="recap"')}${settingAction('walking','ウォーキング','歩数に応じて、5つの資産が増えます。','walking')}${settingAction('open-gacha','武将招集・勾玉',`所持 ${num(state().magatama)} · プレイで集める専用通貨。`,'magatama')}${settingAction('premium','有料版・支援','外観を見比べ、購入した装いを管理。','flag','aria-haspopup="dialog"')}${settingAction('install','ホーム画面に追加','スマホからアプリのように起動。','plus')}</div>`;
    const campaign=`<div class="settings-row"><span>現在の難易度</span><strong>${({easy:'初陣',normal:'戦国',hard:'修羅'})[state().difficulty]}</strong></div><p class="settings-explanation">各資産の所有上限は100,000,000です。施設の収容量と1回の出陣人数には別の上限があります。</p>${game.isAdmin?`<div class="notice admin-fixed-base">${icon('castle')}<strong>本拠：江戸城（固定）</strong><br>武将・施設・資源は連携した端末へ引き継ぎます。</div>${settingAction('restore-admin-assets','通常武将の全ランクを復元','資格を確認済み。重複して付与されません。','crown')}`:''}<div data-deputy-officer-settings>${window.SengokuDeputyOfficer?.markup(game)||''}</div><div class="settings-new-campaign"><p>新しい勢力・難易度で始める場合は、次の画面で内容を確認できます。</p><button class="button danger full" data-action="new-game">${icon('refresh')}新しい物語を始める</button></div>`;
    const updatePanel=`<section id="settings-release-update" class="settings-group-body settings-stack" aria-labelledby="settings-release-heading"><div><h3 id="settings-release-heading">ゲームの更新</h3><button type="button" id="settings-release-version" class="settings-release-version" data-action="settings-version"></button></div><div class="settings-stack"><button type="button" id="settings-release-check" class="button small" disabled>更新を確認</button><button type="button" id="settings-release-open" class="button primary small" hidden>保存してタイトルへ</button></div><p id="settings-release-status" role="status"></p></section>`;
    modal('保存・設定','音・表示、引き継ぎ、便利な機能をまとめて管理。',`${saveWarning?`<div class="notice" role="alert">${esc(saveWarning)}</div>`:''}<div class="settings-hub">${compact?'':updatePanel}${group('appearance','音・表示','BGM・効果音・演出・城下町のヒント','sound',sound,!compact)}${compact ? group('updates','ゲームの更新','更新確認・新版を開く','refresh',updatePanel) : ''}${group('save','保存・引き継ぎ','バックアップ・端末同期・データ復元','save',saves)}${group('features','便利な機能','通知・成長手帳・ウォーキング・外観','flag',convenience)}${group('campaign','戦役の設定','難易度の確認・新しい物語','castle',campaign)}</div>`,`<button class="button" data-action="help">遊び方</button><button class="button primary" data-action="close">ゲームへ戻る</button>`,'settings');
    window.SengokuUpdates?.renderSettings();
  }
  function helpModal(){modal('天下への道しるべ','月を重ね、城を育て、将とともに天下へ。',`<div class="help-steps">${[['城下を育てる','田畑は兵糧、商家は金銭を生みます。施設を選んで増築すると表示された秒数で完成。木材と石材も計画的に確保しましょう。強化時の資源は、領有1城で1倍、2城で2倍、3城で4倍、4城で8倍、5城以降は16倍です。施設維持費の単価は変わりません。'],['武将を迎える','名鑑から武将を登用するほか、勾玉で武将招集ができます。勾玉は毎月・任務・城の初攻略で集まります。軍団に最大3名を編成。政治の高い家臣は各施設の奉行に任命し、生産・登用・募兵・防衛・研究を支えます。奉行の給与は1人あたり月額50の金銭で、在任時間に応じて支払います。'],['時を味方にする','資源は毎秒、普請・研究は実時間で進みます。1倍速では20秒で指令1回復、60秒で1か月経過。年月・速度・停止は全員共通で1560〜1615年を周回し、閉じていた間も再接続時に反映します。統一と周回の詳細は「共通時間」で確認できます。'],['拠点の耐久を守る','すべての城・大都市・支拠点に耐久があります。攻城戦で損傷すると城壁などの防御効果が弱まり、自領の城と稼働中の支拠点は、月替わりに最大耐久の10%まで修復します。回復100につき木材5・石材4を消費し、資材不足時は回復量を抑えます。占領直後は25%から復旧し、陥落した支拠点は修復工事が必要です。'],['軍備を整える','募兵と訓練で兵数と士気を確保します。現在保有する兵には金銭・兵糧の維持費がかかります。完成した施設・城の維持費は金銭・兵糧・木材・石材から差し引かれます。兵糧収支が赤字でも、所持兵糧が残っている間は備蓄を消費して兵を維持します。ゲーム内の月替わりに1回、所持兵糧が0で兵糧収支が赤字の場合、または金銭収支が赤字の場合に、手持ち・本拠を優先した城の守備兵・支拠点の順に必要な兵数を自動調整します。月の途中では自動減兵しません。軍団や城下普請帳の「毎月の収支」で内訳を確認できます。'],['兵士を輸出入する','交流の交易で、兵士の人数と対価を指定して他の領主と輸出入できます。無償の移送も可能です。輸出兵は提案時に預け、相手の承認で移動します。取消・拒否の兵士は受取待ちに戻ります。輸入・返還は募兵上限とは別枠で受け入れ、本隊と出陣中の兵を合わせた保有上限を確認します。'],['野良兵士と戦う','野良兵戦でCPU部隊を選び、出陣兵数と戦法を決めます。指令1と兵糧を消費し、勝利すると資源や勾玉を獲得します。戦闘では兵の損失が発生します。勝敗と兵の損失は任務の記録で確認できます。'],['天下を切り拓く','進軍は同時に3部隊まで。先に出陣した兵と武将を除く待機部隊で、追加の出陣を行えます。いずれかの部隊が到着して戦果が確定すると枠が空きます。天下地図で距離に関係なく全国の城を選び、出陣兵数と戦法を決定。進軍時間は距離に応じて変わります。偵察や6か月の同盟も活用して領国を広げます。自分の役職で領有できる城の数は画面に表示されます。'],['領主と向き合う','共通フィールドで他プレイヤーの本拠・所領を選び、襲撃できます。勝利時は資源を奪い、二条・大坂・名古屋は「占領戦」の相手なら領有できます。公家・皇族・天皇・上皇・法皇は、他の領主の本拠以外の所領を統一地域でも占領できます。任命官職だけではこの資格を得られません。役職で保護される本拠は占領できず、江戸城・京都御所・鹿児島城・仙洞御所との合戦では占領せず戦勝報酬を得ます。外交成立後6か月間は相互攻撃できません。天下地図にも本拠・占領領主を表示します。'],['画面を切り替える','スマホ・タブレットの画面下部には、自由に選べる3つのショートカットと、固定の「共通フィールド」「メニュー」「交流」を一列に表示します。「メニュー」でほかの機能を探し、ショートカットを変更できます。'],['戦記を守る','端末を連携すると進行を自動同期します。連携前の自動保存や、設定からのセーブ書き出しも利用できます。同じ領主IDを連携した端末へ引き継げます。']].map(([t,p])=>`<div class="help-step"><div><h3>${t}</h3><p>${p}</p></div></div>`).join('')}</div><div class="notice">天下地図はCPU勢力との戦役です。共通フィールドでは他プレイヤーの拠点を選び、襲撃や合意に基づく外交ができます。年月・接続状況・交流も全員で共有します。実在の人物・城を題材に、年代・能力・外交・合戦をゲーム向けに再構成しています。</div>`,`<button class="button primary" data-action="close">城下町へ</button>`,'help');}
  function aboutModal(){const sourceInfo=window.SENGOKU_ROSTER_META;modal('ゲーム概要・収録情報','戦国VS · KASAI SOLUTIONS',`<h3>城下町を育て、武将を編成する戦国ブラウザゲーム</h3><p>「戦国VS」は、KASAI SOLUTIONSによる戦国ブラウザゲームです。はじまりの城を選び、城下町の施設を連続増築し、武将を編成して領国を発展させます。PC・スマートフォン・タブレットで遊べます。</p><p>全員共通の年月のもと、天下地図でのCPU勢力の城攻略、共通フィールドでの外交、同盟の資産共有、領主や所属同盟への書状を楽しめます。軍師AIの自動進軍、対応端末でのウォーキング報酬、領主を連携した端末間の自動同期にも対応しています。</p><p class="subtitle"><a href="about/" target="_blank" rel="noopener">詳しいゲーム概要・制作方針</a> · <a href="guide/" target="_blank" rel="noopener">遊び方と各機能の条件</a></p><h3>収録人物</h3><p>戦国から織豊期を中心に${num(roster.length)}名、${new Set(roster.map(o=>o.clan)).size}勢力の人物を収録しています。史料に残る武将を一人残らず網羅した名簿ではありません。人物の改名は原則として同一人物にまとめています。</p><h3>歴史とゲームの関係</h3><p>本作は通常武将256名と公家24名・法皇の特別キャラクター1名・${data.castles.length}城・64施設が登場する「群雄集結」です。通常城と64施設は最大Lv.32、二条・大坂・名古屋の城郭はLv.48、京都御所の城郭はLv.128まで育成できます。江戸城の城郭と64施設はLv.256（MAX）です。室町殿・仙洞御所の城郭はLv.200（MAX）で、室町殿の8施設と仙洞御所の12施設はLv.200まで強化できます。仙洞御所では京都御所で完成済みの強化も引き継ぎます。城の姿は32段階で、Lv.33以降も最終形態を使用します。城郭${num(data.castles.length*32)}種・施設2,048種の段階別イラストがあります。武将絵巻と合わせて全${num(window.SengokuArt?.totalIllustrations||8224)}種を収録し、支度・朝活・昼活・夜活の4曲と、従来のオリジナルBGM16曲を収録しています。異なる年代の人物と城が同時に登場します。能力値・格付け・特技・城の勢力配置・施設効果はすべてゲーム用の創作です。通常武将1名につき8ランクの絵巻と、公家24名・法皇の特別キャラクターの専用肖像を閲覧・収集できます。肖像は実際の容姿を示すものではありません。</p><h3>資料</h3><ul class="about-links">${(sourceInfo?.sources||[]).map(x=>`<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a></li>`).join('')}</ul><p class="subtitle"><a href="SOURCES.md" target="_blank" rel="noopener">人物資料</a>・<a href="SOURCES-MAP.md" target="_blank" rel="noopener">地図の出典</a>・<a href="SOURCES-KAMON.md" target="_blank" rel="noopener">家紋の出典</a>を確認できます。</p><hr class="divider"><p class="subtitle">ゲーム内城下町：オリジナル生成イラスト<br>音楽：トップメニュー・時間帯別の提供音源4曲と、本作のために作曲・編曲した16曲<br>著作権：© KASAI SOLUTIONS</p>`,`<button class="button primary" data-action="close">閉じる</button>`,'about');}
  function expulsionNoticeMarkup(){return syncAccess.expulsion?.pending?`<div class="notice" role="status"><strong>管理操作により${esc(syncAccess.expulsion.castleName||'以前の拠点')}から追放されました。</strong><p>同じ公開IDの領主で、新しい拠点を選んで再開できます。以前の領主名は他のプレイヤーが使えるようになりました。再入城時は空いている名前を選んでください。再入城時の資産は現在残高と開始時の額の少ない方になり、施設・研究・戦役を初期化します。武将の所持・育成と購入済み特典を引き継ぎます。以前のセーブから追放前の所属に戻すことはできません。</p></div>`:'';}
  function renderStartSelection(){return `<section class="start-campaign-welcome">${expulsionNoticeMarkup()}<div class="start-campaign-emblem" aria-hidden="true">${icon('castle')}</div><div class="eyebrow">${game.isSecondaryOperator?'独立拠点':'はじまりの城'}</div><h1>${game.isSecondaryOperator?'独立拠点「室町殿」から、<br>天下へ。':syncAccess.expulsion?.pending?'新たな拠点で、<br>再び天下へ。':'天下への一歩を、<br>あなたの城から。'}</h1><p>${game.isAdmin?'家は徳川家、本拠は江戸城です。難易度を決めて出陣しましょう。':game.isSecondaryOperator?'上皇の独立拠点「室町殿」から始めます。家名を引き継ぎ、専用の拠点を育てましょう。':game.isStaff?'家は徳川家、共同本拠は京都御所です。難易度を決めて、共有の城下町から出陣しましょう。':game.isDeputy?'サブ運営の本拠は鹿児島城です。家名を引き継ぎ、専用の拠点から出陣します。':`全国${data.castles.filter(c=>!c.majorCity&&!c.imperialResidence&&!['kagoshima','sento_gosho'].includes(c.id)).length}城の領主として入城するか、ほかのプレイヤーの家臣として参加できます。領主の城がすべて埋まっていても、家臣として始められます。`}<br>選択を確定するまで、新しい進行は保存されません。</p><div class="start-campaign-actions"><button class="button primary" data-action="new-game">${icon('castle')}${game.isAdmin?'江戸城で開始設定':game.isSecondaryOperator?'室町殿から始める':game.isStaff?'京都御所で開始設定':game.isDeputy?'鹿児島城で開始設定':syncAccess.expulsion?.pending?'本拠を選び直す':'はじまりの城を選ぶ'}</button>${syncAccess.expulsion?.pending?'':'<button class="button" data-action="open-recovery">'+icon('upload')+'以前の領主を復元</button>'}</div><small>${syncAccess.expulsion?.pending?'領主登録・購入済み特典・チャット・書状はそのまま利用できます。':'以前の進行がある方は、引き継ぎ・データ復元からお戻りください。'}</small></section>`;}
  function openStartSelection(){if(startPending&&!$('#modal').open&&!document.querySelector('.social-dialog[open]'))newGameModal();}
  function fixedStartCastle(){return game.isAdmin?'edo':game.isSecondaryOperator?'muromachi_dono':game.isStaff?staffBaseId:game.isSento?'sento_gosho':game.isDeputy?'kagoshima':'';}
  function newGameModal(){stopStrategy();const fixed=fixedStartCastle();newStartName=window.SengokuSocial?.getUser?.()?.name||'';newClan=game.isAdmin?data.adminClan.name:game.isStaff?data.staffClan.name:game.isNabeshima?data.nabeshimaClan.name:startPending&&!syncAccess.expulsion?.pending&&!fixed?'':state().clan;newStartCastle=fixed;newResidencyMode='lord';newResidencyDirectory=null;newResidencyError='';newResidencyLoading=!fixed;newGameGeneration++;drawNewGame();if(newResidencyLoading)loadAdmissionChoices();}
  async function loadAdmissionChoices(){const generation=newGameGeneration;if(fixedStartCastle())return;newResidencyLoading=true;newResidencyError='';refreshLiveControls();try{const directory=await window.SengokuResidency?.loadDirectory?.({force:true});if(generation!==newGameGeneration||activeModal!=='new')return;if(!directory)throw Error('城の入城状況を確認できませんでした。');newResidencyDirectory=directory;if(newResidencyMode!=='local')newResidencyMode=window.SengokuResidency.choiceMode(directory,newResidencyMode);}catch(error){if(generation===newGameGeneration)newResidencyError=error.message||'入城状況を読み込めませんでした。';}finally{if(generation===newGameGeneration){newResidencyLoading=false;if(activeModal==='new'&&!residencyStartPending)preserveInteraction($('#modal-content'),drawNewGame);refreshLiveControls();}}}
  function admissionRow(){return newResidencyDirectory?.castles?.find(row=>row.castleId===newStartCastle)||null;}
  function admissionCastleAllowed(id){const fixed=fixedStartCastle();if(fixed)return id===fixed;if(['kagoshima','sento_gosho'].includes(id))return false;if(newResidencyMode==='local')return !syncAccess.linked&&data.castles.some(c=>c.id===id&&!c.majorCity&&!c.imperialResidence&&!['kagoshima','sento_gosho'].includes(c.id));const row=newResidencyDirectory?.castles?.find(c=>c.castleId===id);return Boolean(row&&(newResidencyMode==='lord'?row.available:!row.available&&row.lord));}
  function startCastlePreview(){const chosen=data.castles.find(c=>c.id===newStartCastle),row=newResidencyMode==='local'?null:admissionRow(),level=chosen&&chosen.id===fixedStartCastle()&&['edo','sento_gosho','muromachi_dono'].includes(chosen.id)?castleLevelLimit(chosen.id):game.isStaff&&chosen?.id===staffBaseId?(game.getStaffBase?.()?.castleLevel||1):1;return chosen?`<div class="start-castle-portrait">${window.SengokuArt?.castle(chosen.id,'start-castle-art',level,newResidencyMode==='retainer'?row?.lord?.appearance||null:window.SengokuPremiumRuntime?.getAppearance?.()||null)||icon('castle')}</div><div><span class="start-castle-location">${esc(chosen.region)} · ${esc(chosen.province)}国</span><h3>${esc(chosen.name)}</h3><p>${newResidencyMode==='retainer'&&!fixedStartCastle()?'この城に仕えるプレイヤー家臣として参加します。':newResidencyMode==='local'?'この端末の個人の戦役として開始します。':newClan?`${esc(newClan)}の本拠として、この一城から開始します。`:'仕える家も選ぶと、この城から開始できます。'}</p>${row&&!row.available?`<div class="residency-start-lord"><span>現在の領主</span>${window.SengokuResidency?.personHtml?.(row.lord)||esc(row.lord?.name||'確認中')}</div><span class="residency-start-order">入城時の継承順の目安：${num(row.retainerCount+1)}番目</span>`:`<div class="start-castle-facts"><span>城郭 Lv.${level} / ${castleLevelLimit(chosen.id)}</span><span>守備兵 1,200人</span></div>`}${game.isAdmin?'<strong class="start-castle-admin">本拠 · 江戸城固定</strong>':game.isSecondaryOperator?'<strong class="start-castle-admin">上皇専用本拠 · 室町殿固定</strong>':game.isStaff?'<strong class="start-castle-admin">共同本拠 · 京都御所固定</strong>':game.isDeputy?'<strong class="start-castle-admin">サブ運営本拠 · 鹿児島城固定</strong>':game.isSento?'<strong class="start-castle-admin">上皇・法皇の本拠 · 仙洞御所固定</strong>':''}</div>`:`<div class="start-castle-empty">${icon('map')}<strong>${newResidencyMode==='retainer'?'仕える城を選んでください':'あなたの本拠を選んでください'}</strong><span>${newResidencyMode==='retainer'?'領主と家臣の人数を見て、参加する城を選べます。':'城を選ぶと所在地と開始時の守備兵を確認できます。'}</span></div>`;}
  function drawNewGame(){
    const special=fixedStartCastle();
    if(special)newClan=game.isAdmin?data.adminClan.name:game.isStaff?data.staffClan.name:state().clan;
    const expelled=syncAccess.expulsion?.pending===true,houses=game.isAdmin?[data.adminClan]:game.isStaff?[data.staffClan]:game.isNabeshima?[data.nabeshimaClan]:(game.isSecondaryOperator||game.isDeputy||game.isSento)?[data.clans.find(c=>c.name===state().clan)||{name:state().clan,leader:'現在の家',bonus:'現在の家の特性を引き継ぎます。'}]:data.clans,difficulty=$('#new-difficulty')?.value||state().difficulty,clan=houses.find(c=>c.name===newClan)||null,linked=syncAccess.linked;
    if(special)newStartCastle=special;else if(['edo',staffBaseId,'kagoshima','sento_gosho','muromachi_dono'].includes(newStartCastle))newStartCastle='';if(linked&&newResidencyMode==='local')newResidencyMode=window.SengokuResidency?.choiceMode?.(newResidencyDirectory)||'lord';
    const eligible=data.castles.filter(c=>!c.majorCity&&!c.imperialResidence&&!['kagoshima','sento_gosho'].includes(c.id)),rows=newResidencyMode==='local'?eligible.map(c=>({...c,castleId:c.id,castleName:c.name,available:true})):(window.SengokuResidency?.choices?.(newResidencyDirectory,newResidencyMode)||[]).filter(row=>!['kagoshima','sento_gosho'].includes(row.castleId)),regions=[...new Set(rows.map(c=>c.region))],retainer=newResidencyMode==='retainer',local=newResidencyMode==='local',status=newResidencyError||(newResidencyLoading?'城の領主と空きを確認しています。':newResidencyDirectory?.full?'領主の空き城はありません。家臣として仕える城を選ぶと参加できます。':newResidencyDirectory?`領主の空き城 ${num(newResidencyDirectory.capacity-newResidencyDirectory.occupied)} / ${num(newResidencyDirectory.capacity)}城。領主がいる城には家臣として参加できます。`:''),label=game.isSecondaryOperator?'室町殿から始める':retainer?'この城の家臣として始める':local?'端末だけで始める':'この城から始める';
    if(!special&&newResidencyDirectory&&!rows.some(row=>row.castleId===newStartCastle))newStartCastle='';
    modal(game.isSecondaryOperator?'室町殿から始める':expelled?'本拠を選び直す':startPending?'はじまりの城を選ぶ':'新しい物語',game.isAdmin?'出発点は、江戸城に固定されています。':game.isSecondaryOperator?'本拠は上皇専用の独立拠点「室町殿」です。正一位として8施設を育てられます。':game.isStaff?'徳川家として、共同本拠の京都御所から出発します。':game.isSento?(game.isDeputy?'本拠は仙洞御所です。鹿児島城も保持し、行き来できます。':'上皇・法皇の本拠は仙洞御所に固定されています。'):game.isDeputy?'サブ運営の本拠は鹿児島城です。':expelled?'追放前の家名・難易度と武将を引き継ぎ、入城する城を選びます。':'領主として旗を掲げるか、家臣として城を支える。',`${startPending&&!expelled?`<div class="start-recovery-row"><span>以前のプレイを続ける方はこちら</span><button class="button small" data-action="open-recovery">${icon('upload')}以前の領主を復元</button></div>`:''}<div class="new-campaign-layout${expelled?' is-expulsion':''}"><section class="new-campaign-house"${expelled?' hidden':''}><h3>仕える家</h3><p class="new-campaign-help">${game.isSecondaryOperator||game.isDeputy||game.isSento?'現在の家名を引き継ぎます。':special?'家は徳川家に固定されています。':'個人の武将と家の特性を選びます。プレイヤーの家臣として入城しても、自分の武将・資源を育てます。'}</p><div class="clan-select-grid">${houses.map(c=>`<button class="clan-choice ${newClan===c.name?'active':''}" data-action="choose-clan" data-id="${c.name}" aria-pressed="${newClan===c.name}">${clanCrest(c.name,38)}<span><b>${esc(c.name)}</b><small>${esc(c.leader)}</small></span></button>`).join('')}</div><div class="start-clan-bonus" role="status">${clan?`${clanCrest(clan.name,25)}<strong>${esc(clan.bonus)}</strong>`:'<strong>仕える家を選んでください。選んだ家の最初の武将と特性で始めます。</strong>'}</div><div class="form-row"><label for="new-difficulty">難易度</label><select id="new-difficulty" class="select">${[['easy','初陣 — 初めての領主へ'],['normal','戦国 — ほどよい緊張感'],['hard','修羅 — 手強い群雄との戦い']].map(([v,n])=>`<option value="${v}" ${difficulty===v?'selected':''}>${n}</option>`).join('')}</select></div></section><section class="new-campaign-castle">${expelled?`<div class="form-row"><label for="new-start-name">再入城する領主名（1〜24文字）</label><input id="new-start-name" class="input" type="text" autocomplete="nickname" minlength="1" value="${esc(newStartName)}" aria-describedby="new-start-name-help" required${residencyStartPending?' disabled':''}></div><p id="new-start-name-help" class="new-campaign-help">以前の名前が使われている場合は、新しい名前を入力してください。名前は再入城の確定時に確保されます。異体字の指定・結合文字も文字数に含まれます。</p>`:''}<h3>${game.isSecondaryOperator?'独立拠点':retainer&&!special?'家臣として仕える城を選ぶ':'はじまりの城'}</h3>${special?`<p class="new-campaign-help">${game.isAdmin?'本拠は江戸城です。':game.isSecondaryOperator?'本拠は室町殿です。上皇だけの専用拠点で、家臣は参加できません。':game.isDeputy?'本拠は鹿児島城です。プレイヤー家臣は参加できません。':game.isSento?'本拠は仙洞御所です。上皇・法皇の専用拠点で、家臣は参加できません。':'本拠は京都御所です。共同で城郭・城下町を育てます。'}</p>`:`<div class="residency-choice-modes" aria-label="城への参加方法"><button type="button" class="button" data-action="choose-residency-mode" data-id="lord" aria-pressed="${newResidencyMode==='lord'}" ${newResidencyDirectory?.full?'disabled':''}>領主として入城</button><button type="button" class="button" data-action="choose-residency-mode" data-id="retainer" aria-pressed="${retainer}">家臣として参加</button>${linked?'':'<button type="button" class="button" data-action="choose-residency-mode" data-id="local" aria-pressed="'+local+'">端末だけで遊ぶ</button>'}</div><p id="residency-start-status" class="residency-start-status ${!local&&newResidencyError?'is-error':''}" role="status">${esc(local?'この端末の個人の戦役です。共有フィールドの領主の席は確保しません。':status)}</p>${newResidencyError&&!local?'<button type="button" class="button small" data-action="residency-retry">入城状況を再確認</button>':''}<label for="new-start-castle" class="new-campaign-help">${retainer?'仕える城':'本拠にする城'}を一つ選択 · ${rows.length}城</label><select id="new-start-castle" class="select" required aria-describedby="start-castle-rule"><option value="" ${!rows.some(c=>c.castleId===newStartCastle)?'selected':''} disabled>城を選んでください</option>${regions.map(region=>`<optgroup label="${esc(region)}">${rows.filter(c=>c.region===region).map(c=>`<option value="${c.castleId}" ${newStartCastle===c.castleId?'selected':''}>${esc(c.castleName)}（${esc(c.province)}国）${retainer?' · '+esc(c.lord?.name||'領主')+' · 家臣'+num(c.retainerCount)+'人':''}</option>`).join('')}</optgroup>`).join('')}</select>`}<div id="start-castle-preview" class="start-castle-preview" aria-live="polite">${startCastlePreview()}</div><p id="start-castle-rule" class="new-campaign-help">${game.isAdmin?'徳川家康 U の特別イラストを所持して開始します。':game.isSecondaryOperator?'室町殿の8施設はLv.200まで強化できます。正一位・上皇の院政と公家軍を利用できます。':game.isStaff?'徳川家の京都御所と施設は、共同普請の現在の成長を引き継ぎます。武将・資源・研究は個人ごとに育ちます。':game.isDeputy?'鹿児島城との合戦では、勝利すると報酬を獲得できます。家臣の受入はできません。':game.isSento?'仙洞御所は幕府の支配を受けません。京都御所の強化を継承し、両御所で高い方の城郭・施設レベルが能力計算に適用されます。':retainer?'この城が本拠の防衛戦で敗れると、先に仕えた家臣から順に領主を引き継ぎます。順番は入城確定時に決まります。前の領主は家臣の最後尾へ移ります。登用した武将とは別の、プレイヤー同士の所属です。':local?'未登録の進行はこの端末に保存します。共有フィールドへの入城は、領主登録時に空き城と家臣の順番を確認して決まります。':'一つの城に領主は一人です。江戸・京都御所・仙洞御所・室町殿・二条（京）・大坂・名古屋・鹿児島は、通常の開始城として選べません。'}</p>${!special&&!local&&!linked?'<p class="residency-start-help">共有の城で始めるには、まず「領主登録へ」で名前を登録してください。入城する城は登録後に確定します。</p>':''}</section></div>${expulsionNoticeMarkup()}<p class="start-save-notice">${startPending?special||expelled?'入城の確定が終わるまで、本拠と進行は保存されません。':'領主名の登録だけでは、本拠と最初の武将は決まりません。仕える家と城を選び、入城を確定してください。':'確定すると現在の進行を新しい物語に置き換えます。今のセーブは置き換え前のバックアップにも残します。'}</p><p id="start-campaign-sync" class="start-campaign-sync" role="status"></p>`,`<button class="button" data-action="close">${startPending?'あとで選ぶ':'やめる'}</button>${startPending?'':'<button class="button" data-action="export-save">今のセーブを保存</button>'}<button class="button primary" data-action="${!special&&!local&&!linked?'open-lord-registration':'start-new'}">${!special&&!local&&!linked?'領主登録へ':label}</button>`,'new');
    refreshLiveControls();
  }
  function canShowRelocation(){
    return !startPending&&!game.isAdmin&&!game.isSecondaryOperator&&!game.isStaff&&!game.isDeputy&&!game.isSento&&!syncAccess.banned&&!syncAccess.rolePending&&window.SENGOKU_AT_TITLE!==true;
  }
  function sameRelocationPlayer(view){
    const user=window.SengokuSocial?.getUser?.();
    return canShowRelocation()&&roleEpoch===view.epoch&&Boolean(syncAccess.linked)===view.linked&&String(user?.id||'')===view.owner;
  }
  function sameRelocationCampaign(view,saveState=state()){
    return saveState?.home===view.source&&saveState?.walking?.campaignId===view.campaign;
  }
  function relocationName(id){return data.castles.find(castle=>castle.id===id)?.name||id;}
  function relocationCommand(view){
    const sync=window.SengokuCloudSync,social=window.SengokuSocial;
    function verify(){if(!sameRelocationPlayer(view))throw Object.assign(Error('領主または操作権限が変わりました。本拠をもう一度確認してください。'),{code:'STALE_IDENTITY'});}
    return window.SengokuResidency.createRelocation({
      playerId:view.owner,storage:localStorage,uuid:()=>crypto.randomUUID(),
      writer:()=>({deviceId:sync.getDevice().id,revision:sync.getStatus().revision}),
      send:async (payload,receipt)=>{verify();const route='/castles/residency/relocate'+(receipt?'?receipt=1':'');const result=await social.residencyRequest(route,{method:'POST',data:payload});verify();return result;},
      accept:async result=>{verify();const accepted=await sync.acceptSnapshot(result,{reason:'residency-relocation'});verify();return accepted;}
    });
  }
  function relocationRole(view,row){
    if(!view.linked)return 'この端末の個人の戦役で本拠を移します。共有フィールドの所属には参加しません。';
    if(!row)return '移転確定時に空き城なら領主に、領主がいる城なら家臣になります。';
    return row.available?'現在は空き城です。確定時も空いていれば、あなたが領主になります。':`現在の領主は${row.lord?.name||'ほかのプレイヤー'}です。確定時に領主がいれば、継承順の最後尾に家臣として加わります。`;
  }
  function relocationBlock(view){
    if(!sameRelocationPlayer(view))return '領主の接続状態が変わりました。画面を閉じ、本拠を確認し直してください。';
    if(!saveEnabled)return '端末の保存領域を確認してから移転してください。';
    if(relocationBusy)return '移転の受付結果を確認しています。';
    if(fieldActionPending||walkingActionPending||strategyActionPending||worldSettlementPending)return '進行中の操作が完了すると移転を確認できます。';
    if(view.pending&&!view.resend)return syncAccess.ready?'':'端末の同期が完了すると受付結果を確認できます。';
    if(!sameRelocationCampaign(view))return '本拠が更新されました。画面を閉じ、移転元を確認し直してください。';
    if(!canMutate())return view.linked&&!syncAccess.writable?'移転の確定には操作端末が必要です。「端末同期」で操作権を確認してください。':'現在の進行を同期しています。完了すると移転できます。';
    return '';
  }
  async function loadRelocationDirectory(view,notice=''){
    view.loading=true;view.error=notice;drawRelocation(view);
    try{
      const directory=await window.SengokuResidency.loadDirectory({force:true});
      if(!directory)throw Error('城の入城状況を確認できませんでした。');
      const allowed=new Set(data.castles.filter(castle=>!castle.majorCity&&!castle.imperialResidence&&!['kagoshima','sento_gosho'].includes(castle.id)&&castle.id!==view.source).map(castle=>castle.id));
      view.rows=directory.castles.filter(row=>allowed.has(row.castleId));
    }catch(error){view.rows=[];view.error=error.message||'移転先を取得できませんでした。';}
    finally{view.loading=false;if(relocationView===view&&activeModal==='relocate'&&sameRelocationPlayer(view))drawRelocation(view);}
  }
  async function openRetirementRelocation(){
    const social=window.SengokuSocial,sync=window.SengokuCloudSync,initial=social?.getCourtContext?.(),owner=initial?.playerId;
    if(!owner||!initial.user||initial.pending||initial.banned)throw Error('退位した皇族の領主として接続してください。');
    const retirement=await social.courtRequest('/court/retirement',{method:'GET'});
    if(retirement?.ok!==true||retirement.retirement?.isReturnedImperial!==true||retirement.retirement?.isRetiredEmperor===true||retirement.retirement.canRelocate!==true)throw Error(retirement?.retirement?.reason||'現在の身分では本拠を移転できません。');
    await social.refresh();
    await sync?.refresh?.();
    const current=social.getCourtContext();
    if(current.playerId!==owner||current.epoch!==initial.epoch||current.accountEpoch!==initial.accountEpoch||!current.user||current.pending||current.banned)throw Error('接続中の領主が変わりました。最新の身分と本拠を確認してください。');
    if(!canShowRelocation())throw Error('退位後の本拠を同期しています。同期後にもう一度移転先を選んでください。');
    return openRelocation();
  }
  function openRelocation(){
    if(!canShowRelocation()||relocationBusy)return;
    const view={source:state().home,campaign:state().walking?.campaignId,epoch:roleEpoch,linked:Boolean(syncAccess.linked),owner:String(window.SengokuSocial?.getUser?.()?.id||''),rows:[],target:'',loading:false,error:'',pending:null};
    if(view.linked&&!view.owner||!view.linked&&view.owner){toast('領主と端末の同期を確認してから移転先を選んでください。',true);return;}
    relocationView=view;
    if(view.linked){
      try{view.command=relocationCommand(view);view.pending=view.command.pending();}
      catch(error){toast(error.message||'前回の移転記録を読み込めませんでした。',true);return;}
      if(view.pending){view.target=view.pending.castleId;drawRelocationConfirm(view);return;}
      return loadRelocationDirectory(view);
    }
    view.rows=data.castles.filter(castle=>!castle.majorCity&&!castle.imperialResidence&&!['kagoshima','sento_gosho'].includes(castle.id)&&castle.id!==view.source).map(castle=>({castleId:castle.id,castleName:castle.name,region:castle.region,province:castle.province}));
    drawRelocation(view);
  }
  function drawRelocation(view){
    const row=view.rows.find(c=>c.castleId===view.target),groups=[...new Set(view.rows.map(c=>c.region))];
    const options=groups.map(region=>`<optgroup label="${esc(region)}">${view.rows.filter(c=>c.region===region).map(c=>`<option value="${esc(c.castleId)}" ${c.castleId===view.target?'selected':''}>${esc(c.castleName)}（${esc(c.province)}国）${view.linked?(c.available?' · 空き城':' · 領主在城'):''}</option>`).join('')}</optgroup>`).join('');
    const body=`<p>現在の本拠は<strong>${esc(relocationName(view.source))}</strong>です。移転回数に制限はありません。</p><div class="form-row"><label for="relocate-castle-select">移転先の城</label><select class="select" id="relocate-castle-select" aria-describedby="relocate-destination" ${view.loading||!view.rows.length?'disabled':''}><option value="">城を選んでください</option>${options}</select></div><p id="relocate-destination" aria-live="polite">${esc(relocationRole(view,row))}</p><p role="status">${esc(view.loading?'各城の入城状況を確認しています。':view.error)}</p>${view.error?'<button type="button" class="button small" data-action="relocate-retry">移転先を再取得</button>':''}`;
    modal('本拠を移す','移転先を選ぶ',body,`<button type="button" class="button" data-action="close">やめる</button><button type="button" class="button primary" data-action="relocate-review" ${row?'':'disabled'}>移転内容を確認</button>`,'relocate');
  }
  function drawRelocationConfirm(view){
    const row=view.rows.find(c=>c.castleId===view.target),pending=Boolean(view.pending)&&!view.resend;
    const details=`<div class="stat-row"><span>移転元</span><strong>${esc(relocationName(view.source))}</strong></div><div class="stat-row"><span>移転先</span><strong>${esc(relocationName(view.target))}</strong></div><p>${esc(relocationRole(view,row))}</p>${view.linked?'<p>移転元で領主の場合、継承資格のある家臣が順に領主を引き継ぎます。</p>':''}<h3>引き継ぐもの</h3><p>領主名・購入済みの品、所持武将・獲得ランク・武将の育成、軍団編成と編成セットを引き継ぎます。</p><h3>新しい城で初期化するもの</h3><p>資産（金銭・兵糧・木材・石材）、兵数、勾玉は、現在の残高と開始時の額のうち少ない方になります。移転で残高は増えません。</p><p>施設・研究・領地・支拠点・戦役の進捗は初期化され、奉行の任命、進行中の工事・研究・部隊派遣が解除されます。受領済みの贈物や報酬は再支給されません。</p>`;
    const body=(pending?`<p><strong>${esc(relocationName(view.target))}</strong>への移転の受付結果を確認します。前回の受付番号で最新の本拠を取得します。</p>`:details)+`<p class="residency-start-status is-error" role="alert">${esc(view.error)}</p><p id="relocate-sync-status" role="status"></p>`;
    modal(pending?'移転結果を再確認':'移転内容を確認',pending?'送信済みの移転':`${relocationName(view.source)} → ${relocationName(view.target)}`,body,`<button type="button" class="button" data-action="close" id="relocate-dismiss">${pending?'閉じる':'やめる'}</button>${view.resend?'<button type="button" class="button" data-action="relocate-receipt">受付結果だけ再確認</button>':view.pending?'':'<button type="button" class="button" data-action="relocate-back">移転先を選び直す</button>'}<button type="button" class="button primary" data-action="relocate-confirm">${pending?'移転結果を再確認':view.resend?'同じ移転を再送する':'この城へ本拠を移す'}</button>`,'relocate-confirm');
  }
  async function commitRelocation(){
    const view=relocationView;if(!view||activeModal!=='relocate-confirm'||relocationBusy)return;
    const block=relocationBlock(view);if(block){toast(block,true);return;}
    if(!view.pending&&!view.rows.some(c=>c.castleId===view.target))return;
    let fieldLocked=false;const earlierCampaign=state().walking?.campaignId;
    try{
      let message;
      if(view.linked){
        const sync=window.SengokuCloudSync;
        const journal=view.command.pending();
        if((journal?.requestId||null)!==(view.pending?.requestId||null))throw Error('移転の受付記録が更新されました。画面を閉じて本拠を確認してください。');
        if(!view.pending&&!save({allowClockCatchup:true}))throw Error('現在の進行を保存してから移転してください。');
        relocationBusy=true;fieldActionPending=true;fieldLocked=true;refreshLiveControls();
        if(!view.pending){
          const flushed=await sync.flush();
          if(!flushed?.ok||!sync.getStatus().writable||!sameRelocationPlayer(view)||!sameRelocationCampaign(view))throw Error('最新の本拠と操作端末を確認してから移転してください。');
        }
        const {result,superseded}=await view.command.run(view.target,view.pending?.requestId||null,{resend:view.resend===true});
        if(!sameRelocationPlayer(view))return;
        const membership=window.SengokuResidency.self?.()||result.residency;
        const role=membership?.castleId===state().home?membership.role:state().home===view.target&&!superseded?result.admission.mode:null;
        message=(state().home===view.target&&!superseded?`${relocationName(view.target)}に本拠を移しました。`:`最新の本拠は${relocationName(state().home)}です。`)+(role?`現在の所属は${role==='lord'?'領主':'家臣'}です。`:'');
        void window.SengokuResidency.loadDirectory({force:true}).catch(()=>{});
      }else{
        const stored=JSON.parse(localStorage.getItem(saveKey)||'null');
        if(!sameRelocationCampaign(view,stored?.state))throw Error('この端末の本拠が更新されました。ゲームを開き直してください。');
        const candidate=SengokuEngine.fromSave(game.exportSave(),roster,{isNabeshima:game.isNabeshima===true,retainerSupport:null});
        const result=candidate.relocateResidence(view.target,{role:'lord',worldClock:confirmedWorldClock()||undefined});
        if(!result.ok)throw Error(result.message);
        backupCurrentSave('residency-relocation',true);
        localStorage.setItem(saveKey,candidate.exportSave());
        game=candidate;window.dispatchEvent(new CustomEvent('sengoku:game-saved'));
        message=`${relocationName(view.target)}に、この端末の本拠を移しました。`;
      }
      if(earlierCampaign!==state().walking?.campaignId){retireLocalWalkingContext();selectedCastle='';filter.page=1;lastRealtime=performance.now();saveCounter=0;}
      if(activeModal==='relocate-confirm'&&$('#modal').open&&relocationView===view){if(document.querySelector('.social-dialog[open]'))window.SengokuSocial?.close?.();go('town');}else render();
      toast(message);
    }catch(error){
      if(!sameRelocationPlayer(view))return;
      view.error=error.message||'移転結果を取得できませんでした。端末の同期状態を確認してください。';
      if(view.linked){try{view.pending=view.command.pending();if(view.pending)view.target=view.pending.castleId;}catch(_){}view.resend=Boolean(view.pending&&error.code==='RELOCATION_RECEIPT_PENDING');if(view.resend)view.error='まだ受付結果がありません。もう一度照会するか、移転内容を確認して同じ受付番号で再送できます。';}
      if(activeModal==='relocate-confirm'&&$('#modal').open&&relocationView===view){
        if(view.linked&&!view.pending&&Number(error.status)>=400&&Number(error.status)<500){
          view.target='';view.resend=false;await window.SengokuCloudSync.refresh().catch(()=>{});
          if(activeModal==='relocate-confirm'&&$('#modal').open&&sameRelocationPlayer(view)){
            view.source=state().home;view.campaign=state().walking?.campaignId;await loadRelocationDirectory(view,view.error);
          }
        }else drawRelocationConfirm(view);
      }else toast(view.error,true);
    }finally{
      relocationBusy=false;if(fieldLocked){fieldActionPending=false;queueWorldProgress();}refreshLiveControls();
    }
  }
  async function startRegisteredGame(choice){
    const social=window.SengokuSocial,sync=window.SengokuCloudSync,owner=String(social?.getUser?.()?.id||''),epoch=roleEpoch;if(!owner||!sync?.acceptSnapshot||!social?.residencyRequest)throw Error('領主登録と端末同期を確認してください。');
    const verify=()=>{if(owner!==String(social.getUser?.()?.id||'')||epoch!==roleEpoch)throw Object.assign(Error('接続するプレイヤーが変わったため、以前の入城結果を反映していません。'),{code:'STALE_IDENTITY'});};
    if(!startPending&&!save({allowClockCatchup:true}))throw Error('現在の進行を保存してから入城してください。');
    residencyStartPending=true;fieldActionPending=true;refreshLiveControls();
    try{
      const flushed=await sync.flush();verify();if(!flushed?.ok||!sync.getStatus().writable)throw Error('最新の進行を同期できませんでした。端末同期を確認して再度お試しください。');
      const admission=window.SengokuResidency.createAdmission({playerId:owner,storage:localStorage,expulsionRevision:syncAccess.expulsion?.revision||0,uuid:()=>crypto.randomUUID(),writer:()=>({deviceId:sync.getDevice().id,revision:sync.getStatus().revision}),onPending:record=>{newStartCastle=record.choice.castleId;newResidencyMode=record.choice.mode;newClan=record.choice.clan;if(Object.hasOwn(record.choice,'name')){newStartName=record.choice.name;const input=$('#new-start-name');if(input)input.value=newStartName;}const status=$('#start-campaign-sync');if(status)status.textContent='入城の受付と最新の保存を確認しています。';},send:async payload=>{verify();const result=await social.residencyRequest('/castles/residency/start',{method:'POST',data:payload});verify();return result;},accept:async result=>{verify();const accepted=await sync.acceptSnapshot(result);verify();return accepted;}});
      const result=await admission.run(choice);verify();retireLocalWalkingContext();selectedCastle='';filter.page=1;currentView='town';closeModal();history.replaceState(null,'','#town');render();$('#main').scrollTop=0;$('#main').scrollLeft=0;toast(result.effectiveChoice.mode==='retainer'?`${result.residency?.castleName||'選んだ城'}の家臣として参加しました。`:`${result.residency?.castleName||'選んだ城'}の領主として入城しました。`);return true;
    }catch(error){if(owner===String(social.getUser?.()?.id||'')){try{await sync.refresh();}catch(_){}newResidencyError=error.message||'入城の結果を確認できませんでした。同じ内容で再確認してください。';if(activeModal==='new'){try{newResidencyDirectory=await window.SengokuResidency.loadDirectory({force:true});}catch(_){}preserveInteraction($('#modal-content'),drawNewGame);}}toast(error.message||'入城の結果を確認できませんでした。',true);return false;}
    finally{residencyStartPending=false;fieldActionPending=false;refreshLiveControls();queueWorldProgress();}
  }
  async function startNewGame(){
    if(!canStartNew()||residencyStartPending){toast('端末同期と共通時刻を確認しています。確認が終わってから開始してください。',true);return false;}
    const special=fixedStartCastle();if(!special&&newResidencyMode!=='local'&&!syncAccess.linked){closeModal();window.SengokuSocial?.open?.('profile');return false;}
    if(!special&&!syncAccess.expulsion?.pending&&!data.clans.some(clan=>clan.name===newClan)&&!(game.isNabeshima&&data.nabeshimaClan?.name===newClan)){toast('仕える家を一つ選んでください。最初の武将は選んだ家に応じて決まります。',true);$('#modal-content')?.querySelector?.('[data-action="choose-clan"]')?.focus?.();return false;}
    const castleId=special||($('#new-start-castle')?.value??newStartCastle);if(!admissionCastleAllowed(castleId)){toast('入城状況を確認し、開始する城を一つ選んでください。',true);$('#new-start-castle')?.focus();return false;}
    const difficulty=$('#new-difficulty')?.value||state().difficulty;if(!special&&syncAccess.linked){let name;try{if(syncAccess.expulsion?.pending){name=window.SengokuResidency.normalizeAdmissionName($('#new-start-name')?.value??newStartName);newStartName=name;}}catch(error){toast(error.message,true);$('#new-start-name')?.focus();return false;}return startRegisteredGame({castleId,mode:newResidencyMode,clan:newClan,difficulty,...(name!==undefined?{name}:{})});}
    let candidate;try{candidate=new SengokuEngine({clan:newClan,difficulty,officers:roster,isAdmin:game.isAdmin,isStaff:game.isStaff,isDeputy:game.isDeputy,isSecondaryOperator:game.isSecondaryOperator,isNabeshima:game.isNabeshima,isMilitaryOfficer:game.isMilitaryOfficer,isSento:game.isSento,isCloisteredEmperor:game.isCloisteredEmperor===true,isCourtProtected:game.isCourtProtected,staffBase:game.getStaffBase?.(),startCastle:castleId});const clock=confirmedWorldClock();if(clock)candidate.applyWorldClock(clock);if(state().hero)candidate.state.hero=window.SengokuHero.normalize({...JSON.parse(JSON.stringify(state().hero)),troops:0,deployment:null},{state:candidate.state,role:window.SengokuHero.roleFor(candidate)});backupCurrentSave('new-game');localStorage.setItem(saveKey,candidate.exportSave());}catch(error){toast('新しい物語を保存できませんでした。これまでの進行は変更していません。端末の保存領域を確認してください。',true);return false;}
    game=candidate;startPending=false;retireLocalWalkingContext();worldCatchingUp=false;lastRealtime=performance.now();saveCounter=0;newStartCastle=castleId;selectedCastle='';filter.page=1;saveEnabled=true;saveWarning='';currentView='town';closeModal();history.replaceState(null,'','#town');render();$('#main').scrollTop=0;$('#main').scrollLeft=0;window.dispatchEvent(new CustomEvent('sengoku:game-saved'));toast(`${newClan}の新たな物語が、${data.castles.find(c=>c.id===castleId).name}から始まりました。`);return true;
  }
  function downloadBlob(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
  function exportSave(){if(startPending){toast('本拠を決めて物語を開始すると、セーブを書き出せます。');return;}downloadBlob(new Blob([game.exportSave()],{type:'application/json'}),`sengoku-vs-save-${date().year}-${date().month}.json`);toast('セーブデータを書き出しました。ダウンロード先を確認してください。');}
  let importedGame=null,importedScope=null,importReadGeneration=0;
  function fileImportScope(){const context=window.SengokuSocial?.getCourtContext?.();return JSON.stringify([syncAccess.linked===true,String(window.SengokuSocial?.getUser?.()?.id||''),roleEpoch,game.isAdmin===true,game.isStaff===true,game.isDeputy===true,game.isNabeshima===true,state().walking?.campaignId||'',context?.epoch??null,context?.accountEpoch??null,context?.privilegeEpoch??null]);}
  function fileImportFailure(message){return Object.assign(Error(message),{code:'SAVE_IMPORT_BLOCKED'});}
  function fileImportMessage(error){return error?.code==='SAVE_IMPORT_BLOCKED'?error.message:'このセーブは読み込めません。形式・バージョン・武将データを確認してください。';}
  function prepareFileImport(raw,scope,{advance=false}={}){
    if(!scope||scope!==fileImportScope())throw fileImportFailure('領主・役職・物語が切り替わりました。現在の進行は変更していません。同期を確認してから、もう一度ファイルを選んでください。');
    if(!canMutate())throw fileImportFailure('端末同期と共通時刻の確認が終わってから、もう一度読み込んでください。現在の進行は変更していません。');
    const candidate=SengokuEngine.fromSave(raw,roster,{isAdmin:game.isAdmin,isStaff:game.isStaff,isDeputy:game.isDeputy,isSecondaryOperator:game.isSecondaryOperator,isNabeshima:game.isNabeshima,isMilitaryOfficer:game.isMilitaryOfficer,isSento:game.isSento,isCloisteredEmperor:game.isCloisteredEmperor===true,isCourtProtected:game.isCourtProtected,courtEstateProjection:syncAccess.linked?game.getCourtEstateProjection?.()||null:null,infrastructureProjection:syncAccess.linked?game.getNationalInfrastructureProjection?.()||null:null,staffBase:game.getStaffBase?.(),retainerSupport:syncAccess.linked?window.SengokuResidency?.support?.()||null:null});
    if(syncAccess.linked){
      const owner=String(window.SengokuSocial?.getUser?.()?.id||''),context=window.SengokuSocial?.getCourtContext?.();
      if(!owner||context&&(!context.user||context.pending||context.banned||String(context.playerId)!==owner))throw fileImportFailure('接続中の領主を確認できません。現在の進行は変更していません。同期を確認してから、もう一度読み込んでください。');
      if(candidate.state.walking?.campaignId!==state().walking?.campaignId)throw fileImportFailure('現在の物語とは異なるセーブです。現在の進行は変更していません。「引き継ぎ・復元」から復元する領主を確認してください。');
      // File data never supplies private ownership history. Recheck the current
      // authenticated engine at both preview and commit before advancing time.
      const authority=game.getMaintenanceAuthority?.();
      if(!authority||authority.campaignId!==candidate.state.walking.campaignId)throw fileImportFailure('兵の維持費を同期してから、もう一度ファイルを読み込んでください。現在の進行は変更していません。');
      const accepted=candidate.setMaintenanceAuthority?.(authority);
      if(!accepted?.ok)throw fileImportFailure('このセーブの時点を確認できる維持費の履歴がありません。現在の進行は変更していません。最新データを同期してから再度読み込むか、「引き継ぎ・復元」を利用してください。');
    }
    const clock=confirmedWorldClock();
    if(!clock)throw fileImportFailure('共通時計を確認してから、もう一度読み込んでください。現在の進行は変更していません。');
    if(candidate.state.worldClock?.id===clock.id&&candidate.state.worldClock.elapsedMs>clock.elapsedMs)throw fileImportFailure('現在の共通時計より未来のセーブは読み込めません。現在の進行は変更していません。');
    const progress=advance?candidate.applyWorldClock(clock,{deferCycleSettlement:syncAccess.linked}):null;
    if(progress?.ok===false)throw fileImportFailure('共通時計と維持費の履歴を同期してから、もう一度読み込んでください。現在の進行は変更していません。');
    return{candidate,pending:Boolean(progress?.pending)};
  }
  function saveComparisonMarkup(current,candidate,record,fileName){
    const currentId=current.state.walking?.campaignId;
    const fileId=(record.state||record).walking?.campaignId;
    const identified=currentId&&fileId&&currentId!=='legacy_v1'&&fileId!=='legacy_v1';
    const monthDiff=candidate.state.turn-current.state.turn;
    const relation=!identified?'戦役の識別情報がないため、本拠と進行を確認してください。':
      fileId!==currentId?'別の戦役のセーブです。':
      monthDiff===0?'同じ戦役・同じ進行月です。':
      '同じ戦役の、現在より'+Math.abs(monthDiff).toLocaleString('ja-JP')+'か月'+(monthDiff<0?'前':'先')+'の記録です。';
    const timestamp=typeof record.savedAt==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(record.savedAt)?new Date(record.savedAt):null;
    const savedAt=timestamp&&Number.isFinite(timestamp.getTime())?timestamp.toLocaleString('ja-JP',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}):'記録なし';
    function comparisonTable(caption,fields){
      const rows=fields.map(([label,read])=>{
        const before=read(current),after=read(candidate);
        return `<tr><th scope="row">${label}</th><td>${esc(before)}</td><td${before===after?'':' class="save-value-changed"'}>${esc(after)}</td></tr>`;
      }).join('');
      return `<table class="save-comparison-table" aria-label="${caption}"><colgroup><col><col><col></colgroup><thead><tr><th scope="col">項目</th><th scope="col">現在の戦役</th><th scope="col">読み込むセーブ</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
    const progress=comparisonTable('戦役の比較',[
      ['勢力',g=>g.state.clan],['本拠',g=>g.data.castles.find(c=>c.id===g.state.home)?.name||g.state.home],
      ['進行年月',g=>{const d=g.calendar();return `第${d.cycle}周 · ${d.year}年${d.month}月`;}],
      ['家臣',g=>g.state.officers.length.toLocaleString('ja-JP')+'名'],
      ['領有拠点',g=>g.ownedCastleIds().length.toLocaleString('ja-JP')+'城'],
      ['手持ち兵',g=>g.state.troops.toLocaleString('ja-JP')+'人']
    ]);
    const resources=comparisonTable('資源の比較',[
      ['金銭',g=>g.state.resources.gold.toLocaleString('ja-JP')],['兵糧',g=>g.state.resources.rice.toLocaleString('ja-JP')],
      ['木材',g=>g.state.resources.wood.toLocaleString('ja-JP')],['石材',g=>g.state.resources.stone.toLocaleString('ja-JP')],
      ['勾玉',g=>g.state.magatama.toLocaleString('ja-JP')]
    ]);
    return `<section class="save-comparison" aria-label="読み込み前の確認"><p class="save-comparison-file"><b>${esc(fileName||'選択したファイル')}</b><small>ファイル内の保存日時　${esc(savedAt)}</small></p><p class="save-comparison-relation">${esc(relation)}</p>${progress}<details><summary>資源も比較する</summary>${resources}</details><p class="save-comparison-note">確認画面を開いた時点の比較です。読み込み後は共通時刻まで進行を反映します。</p></section>`;
  }
  function confirmFileImport(){
    if(activeModal!=='import'||!importedGame)return false;
    let prepared;try{prepared=prepareFileImport(importedGame.exportSave(),importedScope,{advance:true});}catch(error){importedGame=null;importedScope=null;importReadGeneration++;closeModal();toast(fileImportMessage(error),true);return false;}
    try{backupCurrentSave('manual-import');}catch(_){toast('バックアップを保存できませんでした。先にセーブを書き出してください。',true);return false;}
    lastRealtime=performance.now();game=prepared.candidate;worldCatchingUp=prepared.pending;importedGame=null;importedScope=null;importReadGeneration++;saveEnabled=true;saveWarning='';selectedCastle='';retireLocalWalkingContext();closeModal();save({replaceCampaign:true});render();toast(worldCatchingUp?'セーブを読み込み、共通時刻までの進行を反映しています。':'セーブデータを読み込みました。');queueWorldProgress();return true;
  }
  $('#save-import').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const generation=++importReadGeneration;importedGame=null;importedScope=null;
    if(!requireWritable())return;
    if(file.size>2*1024*1024){toast('セーブファイルが大きすぎます。2MB以下のJSONを選んでください。',true);return;}
    const scope=fileImportScope();
    try{
      const [raw]=await Promise.all([file.text(),window.SengokuWorldClock?.refresh()]);if(generation!==importReadGeneration)return;
      importedGame=prepareFileImport(raw,scope).candidate;importedScope=scope;
      modal('セーブを読み込みますか？','現在のプレイは読み込んだ内容に置き換わります。',saveComparisonMarkup(game,importedGame,JSON.parse(raw),file.name),`<button class="button" data-action="close">やめる</button><button class="button primary" data-action="confirm-import">読み込む</button>`,'import');
    }catch(error){if(generation!==importReadGeneration)return;importedGame=null;importedScope=null;toast(fileImportMessage(error),true);}
  });

  let installPrompt=null;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
  async function install(){if(installPrompt){await installPrompt.prompt();installPrompt=null;return;}modal('ホーム画面に追加','ブラウザのメニューから登録できます。',`<div class="help-steps"><div class="help-step"><div><h3>iPhone・iPad</h3><p>Safariで公開版を開き、「共有」から「ホーム画面に追加」を選んでください。</p></div></div><div class="help-step"><div><h3>Android</h3><p>Chromeで公開版を開き、メニューから「ホーム画面に追加」または「アプリをインストール」を選んでください。</p></div></div></div><div class="notice">初回は通信が必要です。ホーム追加やオフライン動作の対応はブラウザにより異なります。</div>`,`<button class="button primary" data-action="close">わかりました</button>`,'install');}
  function setVoiceActive(value){voiceAudioActive=value===true;soundEffects?.setVoiceActive?.(voiceAudioActive);music?.setVoiceActive?.(voiceAudioActive)?.finally?.(refreshMusicPlayback);refreshMusicPlayback();}
  function musicScene(){return window.SENGOKU_AT_TITLE===true||startPending?'title':'game';}
  function musicStatusText(){
    if(!settings.sound)return '停止中';
    if(!settings.volume)return '音量0';
    if(musicWaitingForGesture||music?.resuming&&!music?.audible)return '再生待機';
    if(musicFailure)return '読込失敗';
    if(voiceAudioActive)return '通話中・一時停止';
    if(music?.audible)return '再生中';
    return musicStarting||music?.playing?'読込中':'再生待機';
  }
  function removeMusicGesture(){
    for(const type of ['click','keydown'])document.removeEventListener(type,trustedGestureMusic,true);
    musicGestureAvailable=false;
  }
  function broadcastMusicNotice(){const active=music?.broadcast?.source==='cloistered-emperor'?musicBroadcastState:music?.broadcast||musicBroadcastState;return active?.enabled?'全体BGMの配信中です（'+(active.mode==='continuous'?'連続再生':'ループ再生')+'）。曲の選択は配信終了後に戻ります。停止・音量はいつでも変更できます。':'';}
  function refreshMusicPlayback(){
    const status=musicStatusText(),toggle=settings.sound?'停止':'再生';
    if(music?.audible&&settings.sound)removeMusicGesture();
    for(const node of document.querySelectorAll('[data-audio-toggle]')){
      const text=settings.sound?`BGM ${status} · 停止`:'BGMを再生';
      if(node.textContent!==text)node.textContent=text;
      node.setAttribute('aria-label',settings.sound?'BGMを停止':'BGMを再生');
    }
    for(const node of document.querySelectorAll('[data-audio-status]')){
      const text=musicWaitingForGesture?'ブラウザの許可待ちです。画面を操作すると再生を試みます。':musicFailure?'音源を読み込めませんでした。再生ボタンでお試しください。':`BGM: ${music?.broadcast?.enabled?'全体配信 · '+(music.currentTrack?.name||'00004')+' · ':''}${status}`;
      if(node.textContent!==text)node.textContent=text;
    }
    for(const node of document.querySelectorAll('[data-action="sound-settings"]'))node.textContent=`${status} · ${toggle}`;
    for(const node of document.querySelectorAll('[data-action="music-resume"]'))node.hidden=!(settings.sound&&settings.volume>0&&(musicWaitingForGesture||musicFailure));
    const sound=$('#sound-button');if(sound)sound.setAttribute('aria-label',`${settings.sound?'BGMを停止':'BGMを再生'}（${status}）`);
    for(const node of document.querySelectorAll('[data-music-broadcast-notice]')){const text=broadcastMusicNotice();node.hidden=!text;if(node.textContent!==text)node.textContent=text;}
    if(activeModal!=='music')return;
    for(const node of document.querySelectorAll('.music-track')){
      const selected=Boolean(settings.sound&&node.dataset.id===music?.currentId),playing=selected&&music.audible;
      node.classList.toggle('playing',playing);
      const label=node.querySelector('.track-state');if(label)label.textContent=playing?'演奏中':selected&&music?.playing?'読込中':'聴く';
    }
  }
  function musicPlaybackBlocked(){
    ++musicRequest;musicStarting=false;musicWaitingForGesture=true;musicFailure=false;
    refreshMusicPlayback();
  }
  function musicPlaybackFailed(error){
    if(error?.name==='NotAllowedError'){musicPlaybackBlocked();return;}
    ++musicRequest;musicStarting=false;musicWaitingForGesture=false;musicFailure=true;
    if(music?.playing)music.pause();refreshMusicPlayback();
    toast(error?.message||'音源を再生できませんでした。再生ボタンでお試しください。',true);
  }
  function applyCloisteredMusic(value,serverNow){
    const stopped={active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null};
    cloisteredMusicState=null;cloisteredMusicNow=null;cloisteredMusicReceivedAt=0;
    if(music)Promise.resolve(music.setCloisteredMusic?.(stopped,new Date(Math.max(Date.now(),Date.parse(serverNow)||0)).toISOString())).then(refreshMusicPlayback).catch(musicPlaybackFailed);
    else refreshMusicPlayback();return false;
  }
  function applyMusicBroadcast(value,serverNow){
    const next=window.SengokuMusicBroadcast?.clean?.(value);
    if(!next||!Number.isFinite(Date.parse(serverNow))||musicBroadcastState&&next.revision<musicBroadcastState.revision)return;
    musicBroadcastState=next;musicBroadcastNow=serverNow;musicBroadcastReceivedAt=Date.now();
    if(music)Promise.resolve(music.setBroadcast?.(next,serverNow)).then(refreshMusicPlayback).catch(musicPlaybackFailed);
  }
  function ensureAudio(){
    if(!music){const callbacks={onTrackChange:refreshMusicPlayback,onStateChange:refreshMusicPlayback,onPlaybackError:musicPlaybackFailed,onPlaybackBlocked:musicPlaybackBlocked};music=window.SengokuEntry?.takeMusic?.(callbacks)||new SengokuMusic({volume:settings.volume,scene:musicScene(),...callbacks});music.setVolume(settings.volume);music.setVoiceActive?.(voiceAudioActive);if(musicBroadcastState)void music.setBroadcast?.(musicBroadcastState,new Date(Date.parse(musicBroadcastNow)+Math.max(0,Date.now()-musicBroadcastReceivedAt)).toISOString());}
    music.setAuto(settings.musicMode!=='manual');music.setScene(musicScene());return music;
  }
  function sceneTrack(){const tracks=window.SENGOKU_MUSIC_TRACKS||[];if(settings.musicMode==='manual'&&tracks.some(t=>t.id===settings.track))return settings.track;return SengokuMusic.automaticTrackId(musicScene());}
  async function requestMusicPlayback(){
    if(!settings.sound||!settings.volume)return;
    const request=++musicRequest;musicStarting=true;musicWaitingForGesture=false;musicFailure=false;
    try{
      const player=ensureAudio();musicRequestedId=sceneTrack();refreshMusicPlayback();
      const outcome=await player.attemptPlayback(musicRequestedId);
      if(request!==musicRequest)return;
      musicStarting=false;
      if(outcome==='waiting')musicWaitingForGesture=true;
      refreshMusicPlayback();
    }catch(error){if(request===musicRequest)musicPlaybackFailed(error);}
  }
  function trustedGestureMusic(event){
    if(event.isTrusted!==true||!musicGestureAvailable||!settings.sound||!settings.volume||voiceAudioActive||document.hidden)return;
    if(!musicWaitingForGesture&&!musicStarting&&!music?.resuming)return;
    if(event.type==='keydown'&&(event.repeat||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||['Shift','Control','Alt','Meta','Escape'].includes(event.key)))return;
    if(event.target?.closest?.('[data-action="sound"],[data-action="sound-settings"],[data-action="music-stop"],[data-action="play-track"],[data-action="music-auto"],[data-action="music-resume"],[data-sound-preview],.settings-effects-preview,#volume,input[type="range"]'))return;
    removeMusicGesture();void requestMusicPlayback();
  }
  function applyMusicVolume(value){
    settings.volume=Math.max(0,Math.min(100,Number(value)||0));
    if(!settings.volume&&musicStarting){++musicRequest;musicStarting=false;musicWaitingForGesture=false;music?.pause();}
    if(!settings.volume)musicVolumeRetryPending=false;
    music?.setVolume(settings.volume);
    const output=$('#settings-volume-value');if(output)output.textContent=settings.volume+'%';
    safeSettings();refreshMusicPlayback();
    if(settings.sound&&settings.volume>0&&!musicStarting&&!musicVolumeRetryPending&&(musicWaitingForGesture||musicFailure||!music?.playing)){
      musicVolumeRetryPending=true;void requestMusicPlayback();
    }
  }
  function startMusic(){
    if(musicStarted)return;musicStarted=true;refreshMusicPlayback();
    if(!settings.sound||!settings.volume)return;
    // A completed click or key press starts blocked BGM. Updating the BGM
    // controls during a mouse press could move the title's start button out
    // from under the pointer on short windows, so that first click was lost.
    for(const type of ['click','keydown'])document.addEventListener(type,trustedGestureMusic,true);
    return requestMusicPlayback();
  }
  function syncMusic(){
    if(!settings.sound)return;
    try{
      const player=ensureAudio(),id=sceneTrack();
      if(player.broadcast?.enabled)return;
      if(musicWaitingForGesture||musicFailure)return;
      if(musicStarting){if(id!==musicRequestedId)void requestMusicPlayback();return;}
      if(player.playing&&id!==player.currentId)void requestMusicPlayback();
    }catch(error){musicPlaybackFailed(error);}
  }
  function applyEffectsVolume(value){
    settings.effectsVolume=Math.round(Math.max(0,Math.min(100,Number(value)||0)));soundEffects?.setVolume(settings.effectsVolume);
    const output=$('#settings-effects-volume-value');if(output)output.textContent=settings.effectsVolume+'%'+(settings.effectsVolume===0?'・消音':'');
    for(const button of document.querySelectorAll('[data-sound-preview]'))button.disabled=settings.effectsVolume===0;
    const feedback=$('[data-sound-feedback]');if(feedback)feedback.textContent='';safeSettings();
  }
  function playNote(type='confirm'){
    if(!(settings.effectsVolume>0)||voiceAudioActive||document.hidden||!window.SengokuSoundEffects)return Promise.resolve(false);
    try{if(!soundEffects)soundEffects=new window.SengokuSoundEffects({volume:settings.effectsVolume});soundEffects.setVolume(settings.effectsVolume);return soundEffects.play(typeof type==='string'?type:'confirm');}catch(_){return Promise.resolve(false);}
  }
  async function previewSoundEffect(){
    const key=$('#effects-preview-type')?.value;
    const [type,label]=window.SengokuSoundEffects?.catalog?.find(([id])=>id===key) || ['confirm','操作を確定する'];
    const feedback=$('[data-sound-feedback]'),played=await playNote(type);
    if(!feedback || feedback.isConnected===false)return;
    if(played)feedback.textContent=`「${label}」の音を再生しました。`;
    else if(voiceAudioActive)feedback.textContent='通話中は効果音を一時停止しています。';
    else if(settings.effectsVolume===0)feedback.textContent='効果音は消音中です。';
    else if(document.hidden)feedback.textContent='別タブを表示中は効果音を一時停止します。この画面に戻ってから試してください。';
    else feedback.textContent='音を再生できませんでした。もう一度「音を試す」を押してください。';
  }
  function stopMusic(){
    settings.sound=false;++musicRequest;musicStarting=false;musicWaitingForGesture=false;musicFailure=false;
    music?.pause();safeSettings();renderHeader();refreshMusicPlayback();
  }
  async function toggleSound(){
    if(settings.sound){stopMusic();return;}
    settings.sound=true;safeSettings();await requestMusicPlayback();renderHeader();refreshMusicPlayback();
  }
  function musicModal(){const tracks=window.SENGOKU_MUSIC_TRACKS||[],now=music?.currentId,pages=Math.max(1,Math.ceil(tracks.length/8));musicPage=Math.max(1,Math.min(musicPage,pages));modal('戦国の音楽帳','支度・朝活・昼活・夜活と、従来の16曲。全20曲から選べます。',`<div class="notice" data-music-broadcast-notice ${broadcastMusicNotice()?'':'hidden'}>${esc(broadcastMusicNotice())}</div><p>自動モードでは、ゲーム開始前のトップメニューと本拠選択中に「支度」、ゲーム内では端末の時刻に合わせて「朝活」「昼活」「夜活」が流れます。同じ時間帯の画面移動では、曲を最初から再生し直しません。</p><p class="subtitle">朝 05:00〜11:59 · 昼 12:00〜17:59 · 夜 18:00〜翌04:59。ゲーム内の年月とは別に切り替わります。</p><div class="music-mode"><button class="button ${settings.musicMode==='auto'?'gold':''}" data-action="music-auto">時間帯に合わせて自動選曲</button><span>${settings.musicMode==='auto'?'トップは支度・ゲーム内は朝昼夜':'選んだ曲をループ'}</span></div><div class="music-list">${tracks.slice((musicPage-1)*8,musicPage*8).map((t,i)=>`<button class="music-track ${settings.sound&&music?.audible&&now===t.id?'playing':''}" data-action="play-track" data-id="${t.id}"><span class="track-number">${String((musicPage-1)*8+i+1).padStart(2,'0')}</span><span class="track-title"><b>${esc(t.name)}</b><small>${esc(t.description)}</small></span><span class="track-duration">${Math.floor((t.durationSeconds||t.duration)/60)}:${String(Math.round((t.durationSeconds||t.duration)%60)).padStart(2,'0')}</span><span class="track-state">${settings.sound&&music?.audible&&now===t.id?'演奏中':'聴く'}</span></button>`).join('')}</div>${pageControls('music-page',musicPage,pages)}<div class="notice">曲を選ぶと、その曲を時間帯に関係なく繰り返し再生します。自動に戻すとトップメニューは「支度」、ゲーム内は朝・昼・夜の曲へ切り替わります。初期音量は10です。</div>`,`<button class="button" data-action="music-stop">演奏を止める</button><button class="button primary" data-action="close">戻る</button>`,'music');}
  document.addEventListener('click',async event=>{if(!event.target.closest('#settings-release-version'))window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.();const preview=event.target.closest('[data-sound-preview]');if(preview){if(!preview.disabled)await previewSoundEffect();return;}const node=event.target.closest('[data-action],[data-view]:not(#main)');if(!node||node.disabled)return;if(node.dataset.view){if(node.dataset.view==='officers'&&node.closest('#navigation'))officerSection='archive';go(node.dataset.view);return;}const a=node.dataset.action,id=node.dataset.id;syncDomesticResidence();const domesticBaseId=node.dataset.domesticBase||(['upgrade','pick-governor','assign-governor','remove-governor'].includes(a)?activeModalContext?.domesticBaseId:null);if(domesticBaseId&&domesticBaseId!==(game.domesticBaseId?.()||state().home)){closeModal();toast('内政する拠点が変わりました。現在の城下町から操作してください。',true);return;}if(mutationActions.has(a)&&!requireWritable())return;switch(a){
    case 'close':if(activeModal==='gacha-animation')finishGachaPresentation();else closeModal();break;
    case 'gacha-skip':finishGachaPresentation();break;
    case 'hero-deploy':case 'hero-recall':{const result=await applyHeroAction(a==='hero-deploy'?'deploy':'recall',{surface:node.dataset.surface,castleId:node.dataset.castle||node.dataset.castleId});toast(result.message,!result.ok);break;}
    case 'edo-contribution':openEdoContribution();break;
    case 'edo-contribution-all':void submitEdoContribution('all');break;
    case 'edo-shitenno':openEdoShitenno();break;
    case 'edo-muramasa':openEdoMuramasa();break;
    case 'muramasa-more':if(activeModal==='edo-muramasa')void loadMuramasaTargets(activeModalContext,true);break;
    case 'muramasa-review':reviewEdoMuramasa();break;
    case 'muramasa-back':if(activeModal==='edo-muramasa'&&!edoMuramasaBusy){activeModalContext.review=null;refreshEdoMuramasa();}break;
    case 'muramasa-apply':void submitEdoMuramasa();break;
    case 'help':helpModal();break;
    case 'visit-retained-residence':visitRetainedResidence(id);break;
    case 'hints':closeModal();window.SengokuHintsUI?.open?.();break;
    case 'catalog-input-list':openCatalogInputList(node);break;
    case 'toggle-town-facilities':toggleTownFacilities(node);break;
    case 'toggle-town-legend':toggleTownFacilities(node,true);break;
    case 'level-guide':levelGuideModal(id);break;
    case 'level-guide-castle':castleUpgradeModal(id);break;
    case 'about':if(node.tagName==='A'&&(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button>0))return;if(node.tagName==='A')event.preventDefault?.();aboutModal();break;
    case 'settings':settingsModal();break;
    case 'settings-version':{
      if(event.isTrusted===false||activeModal!=='settings'||!$('#modal')?.open||document.hidden)break;
      if(!window.SengokuDomainRecovery?.tapOperatorRecoveryGesture?.())break;
      if(!window.SengokuSocial?.openOperatorRecovery){toast('復旧画面を読み込めませんでした。画面を再読み込みしてからお試しください。',true);break;}
      if(window.SengokuSocial.openOperatorRecovery()){stopStrategy();closeModal();}break;
    }
    case 'economy-details':economyDetailsModal(node.dataset.resource);break;
    case 'economy-resource':selectEconomyResource(node.dataset.resource);break;
    case 'command-marches':window.SengokuTravelUI?.open?.();break;
    case 'progress':openExpansion('progress',node.dataset.tab);break;
    case 'tutorial':openExpansion('tutorial');break;
    case 'alliance-strategy':openExpansion('alliance');break;
    case 'conquest':openExpansion('conquest');break;
    case 'shogunate':closeModal();window.SengokuShogunate?.open();break;
    case 'tenka-battle':closeModal();window.SengokuTenkaBattle?.open();break;
    case 'national-infrastructure':{const access=getExpansionAccess();if(!access.user||access.pending||access.banned){toast('交流で領主登録・接続を確認してください。',true);break;}closeModal();await window.SengokuNationalInfrastructure?.open?.({region:node.dataset.region||game.castle(state().home)?.region});break;}
    case 'shogunate-governance':closeModal();window.SengokuGovernment?.open('shogunate');break;
    case 'muromachi':closeModal();window.SengokuMuromachi?.open?.();break;
    case 'insei':closeModal();window.SengokuGovernment?.open('insei');break;
    case 'insei-tithes':closeModal();window.SengokuGovernment?.open('insei',{tab:'tithes'});break;
    case 'insei-onmyoji':closeModal();window.SengokuGovernment?.open('insei',{tab:'onmyoji'});break;
    case 'court-negotiations':closeModal();openCourtNegotiations();break;
    case 'insei-rules':closeModal();window.SengokuGovernment?.open('insei',{tab:'rules'});break;
    case 'interim-abdication':closeModal();window.SengokuGovernment?.open('interim');break;
    case 'town-court':if(formalCourtMember())openCourt();else toast('京都御所への正式所属を確認してください。',true);break;
    case 'court-nobles':await openCourtNobles();break;
    case 'court-nobles-visit':openCourt();await openCourtNobles();break;
    case 'court-noble-refresh':await loadCourtNobles();break;
    case 'court-noble-review':reviewCourtNoble(id);break;
    case 'court-noble-confirm':await exchangeCourtNoble();break;
    case 'court-noble-retry':await exchangeCourtNoble(true);break;
    case 'court-noble-back':if(courtNoblesView&&!courtNoblesView.busy){courtNoblesView.confirmation=null;courtNoblesView.reward=null;drawCourtNobles();}break;
    case 'court-noble-filter':if(courtNoblesView&&['all','available','owned'].includes(id)){courtNoblesView.filter=id;drawCourtNobles();}break;
    case 'court-estate':closeModal();window.SengokuCourtEstate?.open();break;
    case 'notifications':openExpansion('notifications');break;
    case 'premium':if(window.SengokuPremium?.open)window.SengokuPremium.open();else toast('有料版のご案内を読み込めませんでした。画面を再読み込みしてください。',true);break;
    case 'walking':closeModal();window.SengokuWalking?.open?.();break;
    case 'events':closeModal();window.SengokuEvents?.open?.();break;
    case 'troop-trade':closeModal();window.SengokuTrade?.openTroops?.();break;
    case 'strategy':closeModal();window.SengokuStrategy?.open?.();break;
    case 'strategy-stop':window.SengokuStrategy?.stop?.();break;
    case 'open-recovery':stopStrategy();closeModal();window.SengokuSocial?.open('recovery');break;
    case 'export-complete-backup':try{if(!window.SengokuSocial?.exportRecoveryBackup)throw Error('引き継ぎ機能を読み込めませんでした。画面を再読み込みしてください。');window.SengokuSocial.exportRecoveryBackup();}catch(error){toast(error.message||'統合バックアップを書き出せませんでした。',true);}break;
    case 'open-sync':closeModal();window.SengokuSocial?.open('sync');break;
    case 'export-sync-backup':exportSyncBackup();break;
    case 'restore-admin-assets':{const result=restoreAdminAssets();toast(result.message||'通常武将の全ランクを復元しました。',!result.ok);if(result.ok)settingsModal();break;}
    case 'restore-deputy-assets':case 'deploy-deputy-officer':{const result=restoreDeputyAssets({assignCommander:a==='deploy-deputy-officer'});toast(result.message,!result.ok);break;}
    case 'sound':await toggleSound();break;
    case 'music':musicModal();break;
    case 'music-page':musicPage+=Number(node.dataset.delta);musicModal();break;
    case 'music-auto':settings.musicMode='auto';music?.setAuto(true);safeSettings();if(settings.sound&&(musicWaitingForGesture||musicFailure))await requestMusicPlayback();else syncMusic();musicModal();break;
    case 'music-stop':stopMusic();musicModal();break;
    case 'music-resume':settings.sound=true;safeSettings();await requestMusicPlayback();refreshMusicPlayback();break;
    case 'play-track':settings.musicMode='manual';settings.track=id;settings.sound=true;safeSettings();await requestMusicPlayback();renderHeader();musicModal();break;
    case 'sound-settings':await toggleSound();settingsModal();break;
    case 'fullscreen':try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else toast('このブラウザでは全画面表示に対応していません。');}catch(_){toast('全画面表示を開始できませんでした。',true);}break;
    case 'world-clock-info':worldClockModal();break;
    case 'player-evaluation':showEvaluation();break;
    case 'world-clock-apply':updateWorldClock(node);break;
    case 'toggle-time':worldClockModal();break;
    case 'building':buildingModal(id);break;
    case 'staff-base-detail':staffBaseModal();break;
    case 'upgrade':if(game.isStaff)await upgradeSharedBase('building',id);else{const result=upgradeDurableBuilding(id,domesticBaseId);if(!result.ok)playNote('error');toast(result.message,!result.ok);}break;
    case 'upgrade-castle':if(game.isStaff&&id===staffBaseId)await upgradeSharedBase('castle',id);else perform(game.upgradeCastle(id),{sound:'build'});break;
    case 'release-castle':castleReleaseModal(id);break;
    case 'confirm-release-castle':await confirmCastleRelease();break;
    case 'review-map-troop-recall':await openMapTroopRecall();break;
    case 'confirm-map-troop-recall':await confirmMapTroopRecall();break;
    case 'review-troop-recall':openTroopRecall();break;
    case 'confirm-troop-recall':await confirmTroopRecall();break;
    case 'open-edo-salvo':openEdoSalvo();break;
    case 'edo-salvo-max':case 'edo-salvo-clear':{const c=activeModalContext;if(activeModal==='edo-salvo'&&!c.review&&!edoSalvoBusy){window.SengokuEdoSalvoUI.updateDraft(game,c.draft,a==='edo-salvo-max'?{max:true}:{clear:true});drawEdoSalvo();const input=$('#edo-salvo-troops');if(input)input.value=c.draft.troops;}break;}
    case 'review-edo-salvo':reviewEdoSalvo();break;
    case 'edo-salvo-back':if(activeModal==='edo-salvo'&&!edoSalvoBusy&&!pendingEdoSalvo()){activeModalContext.review=null;activeModalContext.error='';drawEdoSalvo();}break;
    case 'confirm-edo-salvo':await confirmEdoSalvo();break;
    case 'open-home-reinforcement':openHomeReinforcement();break;
    case 'open-branch-reinforcement':openBranchReinforcement(id,node.dataset.branch);break;
    case 'branch-troop-preset':if(!branchBookingPending&&window.SengokuBranches?.setTroopTransferPreset?.(game,id,node.dataset.preset))refreshBranchDeploymentPanels();break;
    case 'review-troop-dismissal':openTroopDismissal();break;
    case 'confirm-troop-dismissal':await confirmTroopDismissal();break;
    case 'dismiss-troop-max':{const q=game.troopDismissalQuote(1);if(!branchBookingPending&&!pendingTroopDismissal()&&q.maxTroops>0){troopDismissalDraft=String(q.maxTroops);const input=$('#dismiss-troop-amount');if(input)input.value=troopDismissalDraft;refreshLiveControls();}break;}
    case 'branch-troop-max':{const q=window.SengokuBranches?.troopTransferQuote?.(game,id);if(!branchBookingPending&&q?.maxTroops>0){window.SengokuBranches.setTroopTransferSelection(game,id,{troops:String(q.maxTroops)});refreshBranchDeploymentPanels();}break;}
    case 'build-branch':case 'upgrade-branch':case 'repair-branch':case 'build-branch-facility':case 'upgrade-branch-facility':case 'assign-branch-commander':case 'remove-branch-commander':case 'auto-assign-branch-commanders':{if(branchBookingPending)break;branchBookingPending=true;node.disabled=true;try{refreshLiveControls();const action=a.replace('-branch',''),commander=action.endsWith('-commander')||action==='auto-assign-commanders',payload=action==='auto-assign-commanders'?{branchId:id}:action==='build'?{parentCastleId:id,direction:node.dataset.direction}:action.endsWith('-facility')?{branchId:id,facilityId:node.dataset.facility}:commander?{branchId:id,officerId:node.dataset.officer}:{branchId:id},result=await requestBranches('/branches/'+action,{method:'POST',data:payload});if(!result?.ok)throw Error(result?.message||'支拠点の操作を確定できませんでした。');preserveInteraction($('#main'),render);refreshActiveModal();if(!result.idempotent)playNote(commander?'assign':'build');toast(result.result?.message||result.message||(commander?'武将の配置を保存しました。':'支拠点の普請を開始しました。'));}catch(error){playNote('error');toast(error.message||'支拠点の結果を確認してください。',true);}finally{branchBookingPending=false;refreshLiveControls();}break;}
    case 'preview-art':artPreviewModal(node.dataset.kind,id);break;
    case 'art-level-step':updateArtPreview((activeModalContext?.level||1)+Number(node.dataset.delta));break;
    case 'dismiss-tip':settings.tips=false;safeSettings();render();break;
    case 'council':go('council');break;
    case 'claim-quest':perform(game.claimQuest(id),{sound:'reward'});break;
    case 'officer':officerModal(id,node.dataset.rank);break;
    case 'officer-compare-toggle':toggleOfficerComparison(id,node.dataset.rank);break;
    case 'officer-compare-open':officerComparisonModal();break;
    case 'officer-compare-clear':officerComparison=[];refreshOfficerComparisonSelection();break;
    case 'officer-rank-detail':officerModal(id,node.dataset.rank);break;
    case 'officer-section':officerSection=id==='gacha'?'gacha':'archive';go('officers');break;
    case 'open-gacha':officerSection='gacha';go('officers');break;
    case 'gacha-odds':gachaOddsPage=1;gachaOddsModal();break;
    case 'gacha-odds-page':gachaOddsPage+=Number(node.dataset.delta);patchHTML($('#gacha-individual-list'),individualOddsPage());window.SengokuDesktopFit?.refresh();break;
    case 'draw-officers':summonOfficers(Number(node.dataset.count));break;
    case 'gacha-resume':showPendingGacha();break;
    case 'gacha-reroll':runRewardAction('reroll',node.dataset.drawId);break;
    case 'gacha-choose':runRewardAction('choose',node.dataset.drawId,node.dataset.choice);break;
    case 'login-bonus':runRewardAction('login');break;
    case 'rewards-retry':runRewardAction('retry');break;
    case 'officer-filter':if(!['all','owned','free'].includes(id))break;filter.ownership=id;filter.page=1;saveOfficerPreferences();render();break;
    case 'officer-reset':resetOfficerFilters(node.dataset.context);break;
    case 'town-section':jumpTownSection(id);break;
    case 'catalog-reset':resetCatalogFilters(node.dataset.kind);break;
    case 'catalog-state':{
      if(node.dataset.kind==='facility'&&['all','available','affordable','unbuilt','working','vacant','complete'].includes(id)){facilityState=id;facilityPage=1;saveFacilityPreferences();patchHTML($('#facility-results'),facilitiesResults());}
      else if(node.dataset.kind==='territory'&&['all','own','reachable','damaged'].includes(id)){territoryState=id;territoryPage=1;patchHTML($('#territory-results'),territoryResults());}
      else if(node.dataset.kind==='quest'&&['all','ready','progress','claimed'].includes(id)){questState=id;questPage=1;patchHTML($('#quest-results'),questResults());refreshLiveControls();}
      window.SengokuDesktopFit?.refresh();break;
    }
    case 'officer-page':filter.page+=Number(node.dataset.delta);patchHTML($('#officer-results'),officersResults());window.SengokuDesktopFit?.refresh();break;
    case 'command-activity':window.SengokuCommandCenter?.open?.({getGame:()=>game,navigate:go,openOperation:openCommandOperation,filter:node.dataset.filter});break;
    case 'resource-planner':window.SengokuCommandCenter?.openPlanner?.({getGame:()=>game,navigate:go,openOperation:openCommandOperation,kind:node.dataset.kind,id:node.dataset.id,staffReady:()=>staffConstructionReady()});break;
    case 'defense-ledger':openDefenseLedger();break;
    case 'campaign-records':window.SengokuCampaignRecords?.open?.({getGame:()=>game,formatDate:shortDate,formatText:logText});break;
    case 'facility-refresh':preserveInteraction($('#main'),()=>{patchHTML($('#facility-results'),facilitiesResults());refreshLiveControls();});break;
    case 'facility-layout':if(!['cards','list'].includes(id))break;facilityLayout=id;facilityPage=1;saveFacilityPreferences();preserveInteraction($('#main'),render);break;
    case 'facility-page':facilityPage+=Number(node.dataset.delta);patchHTML($('#facility-results'),facilitiesResults());window.SengokuDesktopFit?.refresh();break;
    case 'territory-page':territoryPage+=Number(node.dataset.delta);patchHTML($('#territory-results'),territoryResults());window.SengokuDesktopFit?.refresh();break;
    case 'quest-page':questPage+=Number(node.dataset.delta);patchHTML($('#quest-results'),questResults());refreshLiveControls();window.SengokuDesktopFit?.refresh();break;
    case 'log-page':logPage+=Number(node.dataset.delta);render();break;
    case 'gacha-history-page':gachaHistoryPage+=Number(node.dataset.delta);render();break;
    case 'choice-page':pickOfficer(choiceMode,choiceTarget,choicePage+Number(node.dataset.delta));break;
    case 'crests':go('crests');break;
    case 'crest-page':crestPage+=Number(node.dataset.delta);patchHTML($('#crest-results'),crestResults());window.SengokuDesktopFit?.refresh();break;
    case 'crest-detail':crestModal(id);break;
    case 'recruit-officer':perform(game.recruitOfficer(id),{sound:'recruit'});break;
    case 'refresh-territory-owners':window.SengokuTerritoryOwners?.ensure?.({force:true});break;
    case 'select-castle':if(!game.canOwnCastle?.(id)&&['edo',staffBaseId,'sento_gosho'].includes(id)&&!(id===staffBaseId&&courtEstateHolding())){toast('天下地図では、出陣条件を満たす城を選んでください。');break;}selectedCastle=id;render();break;
    case 'map-zoom':if(Number(node.dataset.delta)>0)worldMapController?.zoomIn();else worldMapController?.zoomOut();break;
    case 'regional-attack-open':regionalAttackRegion=mapRegion;regionalAttackQuery='';regionalAttackModal();break;
    case 'regional-attack-refresh':patchHTML($('#regional-attack-results'),regionalAttackResults());break;
    case 'regional-attack-target':selectRegionalAttackTarget(id,node.dataset.branchId||'');break;
    case 'regional-field-attacks':closeModal();go('field');fieldController?.openRegionalAttacks?.(regionalAttackRegion);break;
    case 'map-home':worldMapController?.fit('home');break;
    case 'map-marches':if(!worldMapController?.fit('marches'))toast('地図に表示できる進軍中の部隊はありません。');break;
    case 'map-fit':worldMapController?.fit('nation');break;
    case 'scout':perform(game.scout(id));break;
    case 'diplomacy-info':diplomacyModal(id);break;
    case 'diplomacy':perform(game.diplomacy(id));break;
    case 'prepare-battle':battleModal(id);break;
    case 'prepare-branch-battle':{const branch=game.branch?.(id);if(branch)battleModal(branch.parentCastleId,false,id);break;}
    case 'attack-branch':case 'attack':{node.disabled=true;try{const result=await departCampaign(a==='attack-branch'?'branch':'castle',a==='attack-branch'?battleBranchTarget:battleTarget,battleTactic,battleTroops,{sourceCastleId:battleSourceCastleId||undefined});if(!result.ok){playNote('error');toast(result.message,true);break;}if(result.marching&&!result.idempotent)playNote('dispatch');closeModal();render();window.SengokuTravelUI?.accept(result);toast(logText(result.message||result.march?.message||(result.marching?'出陣しました。到着までの時間は画面下の進軍状況から確認できます。':'到着結果を確認しました。画面下から戦果を確認できます。')));}catch(error){playNote('error');toast(error.message||'出陣を確認できませんでした。',true);}finally{node.disabled=false;refreshLiveControls();}break;}
    case 'attack-troops-all':selectBattleTroops();break;
    case 'attack-troops-split':selectBattleTroops(true);break;
    case 'attack-army-auto':selectBattleArmy({kind:'auto'});break;
    case 'attack-army-preset':selectBattleArmy({kind:'preset',slot:Number(node.dataset.armyPreset)});break;
    case 'army-planner':armyPlannerModal();break;
    case 'army-plan-tactic':armyPlannerModal({tactic:id});break;
    case 'army-plan-lock':{const locks=activeModalContext?.config?.locked||[];armyPlannerModal({locked:locks.includes(id)?locks.filter(value=>value!==id):[...locks,id].slice(0,3)});break;}
    case 'army-plan-governors':armyPlannerModal({includeGovernors:!activeModalContext?.config?.includeGovernors});break;
    case 'army-plan-refresh':armyPlannerModal();break;
    case 'army-plan-apply':applyArmyPlan();break;
    case 'pick-army':pickOfficer('army',node.dataset.slot);break;
    case 'assign-army':{const slot=Number(node.dataset.target),arr=[...state().army],old=arr[slot],existing=arr.indexOf(id);if(existing>=0){if(old)arr[existing]=old;else arr.splice(existing,1);}arr[slot]=id;perform(game.assignArmy(arr.filter(Boolean)),{sound:'assign'});break;}
    case 'remove-army':{const arr=[...state().army];arr.splice(Number(node.dataset.target),1);perform(game.assignArmy(arr),{sound:'assign'});break;}
    case 'pick-governor':pickOfficer('governor',id);break;
    case 'auto-governors':await autoAssignGovernors();break;
    case 'assign-governor':perform(game.assignGovernor(node.dataset.target,id),{sound:'assign'});break;
    case 'remove-governor':perform(game.assignGovernor(node.dataset.target,null),{sound:'assign'});break;
    case 'recruit-max':selectMaximumRecruitment();break;
      case 'recruit-balanced':selectRecommendedRecruitment();break;
    case 'recruit-troops':perform(game.recruitTroops(Number($('#recruit-amount').value)),{sound:'recruit'});break;
    case 'train':perform(game.train());break;
    case 'research':perform(game.research(id),{sound:'build'});break;
    case 'export-save':exportSave();break;
    case 'import-save':stopStrategy();$('#save-import').click();break;
    case 'confirm-import':confirmFileImport();break;
    case 'install':await install();break;
    case 'relocate-open':await openRelocation();break;
    case 'relocate-review':if(activeModal==='relocate'&&sameRelocationPlayer(relocationView)&&relocationView.rows.some(c=>c.castleId===relocationView.target)){relocationView.error='';drawRelocationConfirm(relocationView);}break;
    case 'relocate-back':if(activeModal==='relocate-confirm'&&!relocationBusy&&!relocationView.pending){relocationView.error='';drawRelocation(relocationView);}break;
    case 'relocate-retry':if(activeModal==='relocate'&&!relocationView.loading)await loadRelocationDirectory(relocationView);break;
    case 'relocate-receipt':if(activeModal==='relocate-confirm'&&relocationView?.pending&&!relocationBusy){relocationView.resend=false;drawRelocationConfirm(relocationView);await commitRelocation();}break;
    case 'relocate-confirm':await commitRelocation();break;
    case 'new-game':newGameModal();break;
    case 'choose-residency-mode':if(!residencyStartPending&&['lord','retainer','local'].includes(id)&&!(id==='local'&&syncAccess.linked)){newResidencyMode=id;newStartCastle='';drawNewGame();}break;
    case 'open-lord-registration':{
      const community=$('#community-modal');
      if(!community||!window.SengokuSocial?.open){toast('領主登録を開けませんでした。画面を再読み込みしてください。',true);break;}
      const firstStart=startPending,generation=newGameGeneration;
      closeModal();
      community.addEventListener('close',()=>{
        if(activeModal||generation!==newGameGeneration||(firstStart&&!startPending))return;
        drawNewGame();
        if(syncAccess.linked&&!fixedStartCastle())loadAdmissionChoices();
      },{once:true});
      window.SengokuSocial.open('profile');
      break;
    }
    case 'residency-retry':loadAdmissionChoices();break;
    case 'choose-clan':if(residencyStartPending)break;newStartCastle=$('#new-start-castle')?.value||'';if(!fixedStartCastle()&&data.clans.some(c=>c.name===id))newClan=id;drawNewGame();break;
    case 'start-new':startNewGame();break;
  }});
  document.addEventListener('submit',event=>{if(event.target.id==='muramasa-search-form'){event.preventDefault();if(activeModal==='edo-muramasa')void loadMuramasaTargets(activeModalContext);return;}if(event.target.id==='edo-contribution-form'){event.preventDefault();void submitEdoContribution();return;}const form=event.target.closest?.('[data-branch-troop-form]');if(!form)return;event.preventDefault();submitBranchTroops(form);});
  document.addEventListener('input',e=>{if(e.target.id==='edo-contribution-amount'){refreshEdoContribution();return;}if(e.target.id==='new-start-name'){newStartName=e.target.value;return;}if(e.isComposing)return;if(updateEdoSalvoInput(e.target))return;if((e.target.id==='regional-attack-region'||e.target.id==='regional-attack-search'||e.target.id==='regional-attack-source')&&updateRegionalAttackFilter(e.target))return;if(updateCatalogSearch(e.target)||updateBranchTroopDraft(e.target))return;if(e.target.id==='art-preview-level')updateArtPreview(Number(e.target.value));if(e.target.id==='battle-troops'){battleTroops=Number(e.target.value);updateBattlePreview();}if(e.target.id==='dismiss-troop-amount'){troopDismissalDraft=e.target.value;refreshLiveControls();}if(e.target.id==='recruit-amount'){patchHTML($('#recruit-cost'),costHtml(game.recruitTroopCost(Number(e.target.value))));refreshLiveControls();}if(e.target.id==='volume')applyMusicVolume(e.target.value);if(e.target.id==='effects-volume')applyEffectsVolume(e.target.value);});
  document.addEventListener('compositionend',e=>{if((e.target.id==='regional-attack-region'||e.target.id==='regional-attack-search'||e.target.id==='regional-attack-source')&&updateRegionalAttackFilter(e.target))return;updateCatalogSearch(e.target);});
  document.addEventListener('change',e=>{if(updateEdoSalvoInput(e.target))return;if(e.target.id==='muramasa-target'&&activeModal==='edo-muramasa'){const c=activeModalContext;if(!c.review&&!c.pending&&!edoMuramasaBusy){c.target=c.targets.find(row=>row.id===e.target.value)||null;c.message='';refreshEdoMuramasa();}return;}if(e.target.id==='edo-contribution-resource'){refreshEdoContribution();return;}if(e.target.id==='battle-source'&&selectBattleSource(e.target))return;if((e.target.id==='regional-attack-region'||e.target.id==='regional-attack-search'||e.target.id==='regional-attack-source')&&updateRegionalAttackFilter(e.target))return;if(activeModal==='battle'&&e.target.hasAttribute?.('data-attack-army-slot')&&$('#battle-army-picker')?.contains(e.target)){selectBattleArmy({kind:'officer',slot:Number(e.target.dataset.attackArmySlot),id:e.target.value});return;}if(e.target.id==='effects-volume'){applyEffectsVolume(e.target.value);return;}if(e.target.id==='volume'){musicVolumeRetryPending=false;return;}if(updateBranchTroopDraft(e.target))return;if(e.target.hasAttribute?.('data-branch-commander-choice')){window.SengokuBranches?.selectCommander?.(game,e.target.dataset.branchCommanderChoice,e.target.value);refreshBranchDeploymentPanels();return;}if(e.target.dataset?.branchParent){if(window.SengokuBranches?.selectDirection?.(game,e.target.dataset.branchParent,e.target.value)){preserveInteraction($('#main'),render);refreshActiveModal();}return;}if(e.target.dataset?.officerFilter){updateOfficerFilter(e.target.dataset.officerContext,e.target.dataset.officerFilter,e.target.value);return;}if(e.target.id==='relocate-castle-select'&&activeModal==='relocate'){const view=relocationView,row=view.rows.find(c=>c.castleId===e.target.value);view.target=row?.castleId||'';const preview=$('#relocate-destination');if(preview)preview.textContent=relocationRole(view,row);refreshLiveControls();return;}if(e.target.id==='new-start-castle'){newStartCastle=e.target.value;patchHTML($('#start-castle-preview'),startCastlePreview());refreshLiveControls();}if(e.target.id==='gacha-odds-rank'&&data.ranks.includes(e.target.value)){gachaOddsRank=e.target.value;gachaOddsPage=1;patchHTML($('#gacha-individual-list'),individualOddsPage());}if(e.target.id==='facility-category'){facilityCategory=e.target.value;facilityPage=1;saveFacilityPreferences();patchHTML($('#facility-results'),facilitiesResults());}if(e.target.id==='facility-sort'&&window.SengokuManagement.SORTS.includes(e.target.value)){facilitySort=e.target.value;facilityPage=1;saveFacilityPreferences();patchHTML($('#facility-results'),facilitiesResults());refreshLiveControls();}if(e.target.id==='map-region'){mapRegion=e.target.value;territoryPage=1;render();}if(e.target.id==='battle-tactic'){battleTactic=e.target.value;updateBattlePreview();}if(e.target.id==='tips'){settings.tips=e.target.value==='on';safeSettings();render();}});
  document.addEventListener('keydown',townSectionKeydown);
  document.addEventListener('keydown',economyResourceKeydown);
  document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.castle-node')){e.preventDefault();if(e.target.dataset.id==='edo'&&!game.isAdmin){toast('天下地図では、出陣条件を満たす城を選んでください。');return;}selectedCastle=e.target.dataset.id;render();}if(e.key==='Escape'){window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.();if(activeModal==='gacha-animation'){e.preventDefault();finishGachaPresentation();return;}clearGachaPresentation();activeModal='';activeModalContext=null;}});
  $('#modal').addEventListener('close',()=>window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.());
  $('#modal').addEventListener('cancel',event=>{window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.();if(activeModal==='relocate'||activeModal==='relocate-confirm'){event.preventDefault();closeModal();}else if(activeModal==='gacha-animation'){event.preventDefault();finishGachaPresentation();}else clearGachaPresentation();});
  $('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(activeModal==='gacha-animation')finishGachaPresentation();else closeModal();}}});
  window.addEventListener('hashchange',()=>{const view=location.hash.slice(1);if(['town','facilities','map','field','hero','roaming','covert','court','officers','crests','army','research','council'].includes(view)&&view!==currentView)go(view,{reveal:false});});
  if(['town','facilities','map','field','hero','roaming','covert','court','officers','crests','army','research','council'].includes(location.hash.slice(1)))currentView=location.hash.slice(1);
  function refreshLiveControls({refreshHints=true}={}){
    window.SengokuUpdates?.refreshReadiness?.();
    if(refreshLiveControls.suspended||window.SENGOKU_AT_TITLE===true&&!activeModal)return;
    const syncPaint=refreshLiveControls.syncPaint;if(syncPaint){syncPaint.controls=true;syncPaint.hints=syncPaint.hints||refreshHints;return;}
    if(window.SengokuInteractionGuard&&deferGameplayRefresh(document.body,()=>refreshLiveControls({refreshHints}),{key:refreshLiveControls}))return;
    refreshTouchHeaderStatus();
    window.SengokuMuromachiTax?.refreshAccess?.();
    if(!game?.state)return;
    syncDomesticResidence();
    const paintControls=()=>{
      if(activeModal==='edo-salvo')refreshEdoSalvo();
      if(currentView==='army'||activeModal==='troop-dismissal')refreshTroopDismissal();
      if(['branch-reinforcement','home-reinforcement'].includes(activeModal)&&activeModalContext?.scope!==armyPlanScope())closeModal();
      if(activeModal==='edo-contribution')refreshEdoContribution();
      if(activeModal==='edo-shitenno'&&!canManageEdoShitenno(activeModalContext?.owner))closeModal();
      if(activeModal==='edo-muramasa')refreshEdoMuramasa();
      if(currentView==='map')window.SengokuCourtEstate?.ensure?.();
      if(activeModal==='regional-attacks')refreshRegionalAttackProgress();
      // Closed dialogs retain their DOM for stable reopening. They must not run
      // battle, officer or construction checks during unrelated background ticks.
      const activeNodes=selector=>Array.from(window.SengokuLiveDOM?.nodes?.(selector)||document.querySelectorAll(selector)).filter(node=>{const dialog=node.closest?.('dialog');return node.isConnected!==false&&dialog?.open!==false&&!node.closest?.('[hidden],[inert]')&&!(window.SENGOKU_AT_TITLE===true&&node.closest?.('#app'));});
      const readmissionName=$('#new-start-name');if(readmissionName)readmissionName.disabled=residencyStartPending;
      const recruitCandidate=$('#recruit-amount'),recruitVisible=recruitCandidate&&recruitCandidate.isConnected!==false&&recruitCandidate.closest?.('dialog')?.open!==false&&!recruitCandidate.closest?.('[hidden],[inert]')&&!(window.SENGOKU_AT_TITLE===true&&recruitCandidate.closest?.('#app'));
      const s=state(),canCommand=s.command>0&&!s.gameOver,writable=canMutate(),recruitInput=recruitVisible?recruitCandidate:null,recruitIncome=recruitInput?game.income():null,recruitBudget=recruitInput?game.recruitmentBudget(recruitIncome):null;
      const actionNodes=activeNodes('[data-action]'),recruitReasons=activeNodes('[data-recruit-reason]');
      const officerChecks=new Map(),recruitIds=[...new Set([...actionNodes.filter(node=>node.dataset.action==='recruit-officer').map(node=>node.dataset.id),...recruitReasons.map(node=>node.dataset.recruitReason)])].filter(Boolean);
      // Quote only the mounted, visible recruitment choices, once per refresh.
      // A new tick gets fresh economy/role checks; no quote authorizes a click.
      if(recruitIds.length&&typeof game.canRecruitOfficers==='function'){
        const quotes=game.canRecruitOfficers(recruitIds);recruitIds.forEach((id,index)=>officerChecks.set(id,quotes[index]));
      }
      const recruitInfo=id=>{if(!officerChecks.has(id))officerChecks.set(id,game.canRecruitOfficer(id));return officerChecks.get(id);};
      // A facility page can show many upgrade controls. Share one fresh quote
      // batch for this paint; the next paint and the actual click recheck state.
      // Resolve lazily so locked/completed pages do not calculate unused prices.
      let buildingPrices;
      const buildingPrice=id=>{
        if(buildingPrices===undefined)buildingPrices=game.buildingCosts?.([...new Set(actionNodes.filter(node=>node.dataset.action==='upgrade').map(node=>node.dataset.id))])||null;
        return buildingPrices?.get(id);
      };
      let constructionView;
      const construction=()=>{
        if(constructionView)return constructionView;
        const jobs=constructionJobs(),chains=new Map(),counts=[new Set(),new Set()];
        for(const job of jobs){const shared=job.shared?1:0;if(job.kind!=='research')counts[shared].add(job.kind+':'+job.id);if(job.kind==='building'){const key=job.id+':'+shared;if(!chains.has(key))chains.set(key,[]);chains.get(key).push(job);}}
        return constructionView={jobs,chains,counts:counts.map((set,index)=>index===0&&game.canManageRetainedDomestic?.()?game.constructionChains():set.size)};
      };
      actionNodes.forEach(node=>{
        const id=node.dataset.id;let disabled;
        switch(node.dataset.action){
          case 'release-castle':disabled=castleReleasePending||game.canReleaseCastle?.(id)!==true&&!(syncAccess.linked&&getPendingCastleRelease(id));break;
          case 'confirm-release-castle':{const review=activeModalContext;disabled=castleReleasePending||!saveEnabled||!writable||!castleReleaseCurrent(review)||review?.expired||(review?.recovery?getPendingCastleRelease(review.id)?.requestId!==review.requestId:game.canReleaseCastle?.(review?.id)!==true);break;}
          case 'relocate-review':disabled=!relocationView?.target||relocationView.loading||!sameRelocationPlayer(relocationView);break;
          case 'relocate-back':disabled=relocationBusy;break;
          case 'relocate-confirm':{const reason=relocationBlock(relocationView),status=$('#relocate-sync-status'),dismiss=$('#relocate-dismiss'),dismissLabel=relocationBusy||relocationView.pending?'閉じる':'やめる';if(dismiss&&dismiss.textContent!==dismissLabel)dismiss.textContent=dismissLabel;const visible=window.SengokuSyncNotices?.visibleText?.(reason)??reason;if(status&&status.textContent!==visible)status.textContent=visible;disabled=Boolean(reason);break;}
          case 'start-new':{const fixed=fixedStartCastle();disabled=!canStartNew()||residencyStartPending||(!fixed&&!syncAccess.expulsion?.pending&&!data.clans.some(clan=>clan.name===newClan))||(!fixed&&newResidencyMode!=='local'&&syncAccess.linked&&newResidencyLoading)||!admissionCastleAllowed(fixed||($('#new-start-castle')?.value??newStartCastle));break;}
          case 'upgrade':{
            const view=construction(),shared=game.isStaff?1:0,availability=buildingAvailability(id,{cost:buildingPrice,chain:view.chains.get(id+':'+shared)||[],usedSlots:view.counts[shared],writable});disabled=!availability.ok;
            const reason=$('#building-order-reason-'+id),section=reason?.closest?.('[data-building-availability]');
            if(reason&&reason.textContent!==availability.reason)reason.textContent=availability.reason;
            if(section){
              if(section.hidden!==!availability.reason)section.hidden=!availability.reason;
              if(section.getAttribute('data-building-state')!==availability.state)section.setAttribute('data-building-state',availability.state);
              for(const next of section.querySelectorAll('[data-building-next-step]')){const hidden=next.dataset.buildingNextStep!==availability.state||availability.state==='locked'&&id==='keep';if(next.hidden!==hidden)next.hidden=hidden;}
            }
            break;
          }
          case 'upgrade-castle':{const c=game.castle(id);disabled=!saveEnabled||!canCommand||!c||c.owner!==s.clan||c.level>=castleLevelLimit(id)||!!currentJob('castle',id)||construction().counts[game.isStaff&&id===staffBaseId?1:0]>=game.constructionSlots()||game.isStaff&&id===staffBaseId&&!staffConstructionReady()||!hasResources(game.castleUpgradeCost(id));if(node.dataset.homeUpgrade==='true'){const hint=$('#home-castle-upgrade-hint');if(hint){const message=homeCastleUpgradeHint(id);if(hint.textContent!==message)hint.textContent=message;}}break;}
          case 'build-branch':case 'upgrade-branch':case 'repair-branch':case 'build-branch-facility':case 'upgrade-branch-facility':{const action=node.dataset.action.replace('-branch',''),quote=window.SengokuBranches?.quote?.(game,action,action==='build'?{parentCastleId:id,direction:node.dataset.direction}:action.endsWith('-facility')?{branchId:id,facilityId:node.dataset.facility}:{branchId:id});disabled=branchBookingPending||!saveEnabled||!canCommand||quote?.ok!==true||!hasResources(quote?.cost);
            const hint=node.nextElementSibling;
            if(hint?.hasAttribute?.('data-branch-order-reason')){
              const reason=!writable||!saveEnabled?(!saveEnabled?'保存状態を確認してから普請してください。':syncMessage()):quote?.reason||quote?.message||'';
              const guidance=window.SengokuSyncNotices?.isRoutine?.(reason)?quote?.reason||quote?.message||'':reason,visible=window.SengokuSyncNotices?.visibleText?.(guidance)??guidance;if(hint.textContent!==visible)hint.textContent=visible;if(hint.hidden!==!visible)hint.hidden=!visible;
            }
            break;}
          case 'review-map-troop-recall':disabled=branchBookingPending||mapRecallLoading||!saveEnabled||!writable;break;
          case 'confirm-map-troop-recall':disabled=Boolean(mapTroopRecallReason(activeModalContext));break;
          case 'review-troop-recall':disabled=branchBookingPending||!saveEnabled||!writable||game.troopRecallQuote?.()?.ok!==true;break;
          case 'confirm-troop-recall':disabled=branchBookingPending||!saveEnabled||!writable||!troopRecallCurrent(activeModalContext)||game.troopRecallQuote?.()?.ok!==true;break;
          case 'open-edo-salvo':disabled=edoSalvoBusy||fieldActionPending;break;
          case 'edo-salvo-max':disabled=edoSalvoBusy||!!activeModalContext?.review||state().troops<300;break;
          case 'edo-salvo-clear':disabled=edoSalvoBusy||!!activeModalContext?.review||!activeModalContext?.draft?.targets?.length;break;
          case 'edo-salvo-back':disabled=edoSalvoBusy||!!pendingEdoSalvo();break;
          case 'confirm-edo-salvo':disabled=Boolean(edoSalvoReviewReason(activeModalContext));break;
          case 'open-home-reinforcement':{const helpers=branchDeploymentHelpers(),reason=window.SengokuBranches?.homeReinforcementReason?.(game,helpers)||'';disabled=branchBookingPending||!!reason;const statusId=node.getAttribute('aria-describedby'),status=statusId&&document.getElementById(statusId);if(status){const visible=window.SengokuSyncNotices?.isRoutine?.(reason)?window.SengokuBranches?.homeReinforcementReason?.(game,{...helpers,writable:true})||'':reason;status.textContent=window.SengokuSyncNotices?.visibleText?.(visible)??visible;status.hidden=!status.textContent;}break;}
          case 'open-branch-reinforcement':{const helpers=branchDeploymentHelpers(),reason=window.SengokuBranches?.quickReinforcementReason?.(game,id,helpers,node.dataset.branch)||'';disabled=branchBookingPending||!!reason;const statusId=node.getAttribute('aria-describedby'),status=statusId&&document.getElementById(statusId);if(status){const visible=window.SengokuSyncNotices?.isRoutine?.(reason)?window.SengokuBranches?.quickReinforcementReason?.(game,id,{...helpers,writable:true},node.dataset.branch)||'':reason;status.textContent=window.SengokuSyncNotices?.visibleText?.(visible)??visible;status.hidden=!status.textContent;}break;}
          case 'branch-troop-preset':{const q=window.SengokuBranches?.troopTransferQuote?.(game,id),n=node.dataset.preset;disabled=branchBookingPending||!q?.maxTroops||(n==='1000'||n==='10000')&&q.maxTroops<Number(n);break;}
          case 'review-troop-dismissal':disabled=branchBookingPending||!pendingTroopDismissal()&&Boolean(troopDismissalReason(game.troopDismissalQuote(troopDismissalAmount())));break;
          case 'confirm-troop-dismissal':disabled=Boolean(troopDismissalReviewReason(activeModalContext));break;
          case 'dismiss-troop-max':disabled=branchBookingPending||!!pendingTroopDismissal()||game.troopDismissalQuote(1).maxTroops<1;break;
          case 'branch-troop-max':disabled=branchBookingPending||!(window.SengokuBranches?.troopTransferQuote?.(game,id)?.maxTroops>0);break;
          case 'auto-assign-branch-commanders':disabled=Boolean(window.SengokuBranches?.autoCommanderReason?.(game,id,branchDeploymentHelpers()));break;
          case 'assign-branch-commander':disabled=Boolean(window.SengokuBranches?.commanderReason?.(game,id,branchDeploymentHelpers()));break;
          case 'remove-branch-commander':disabled=branchBookingPending||!saveEnabled||!writable||!game.branchCommanderStatus?.(id)?.commanders?.some(row=>row.id===node.dataset.officer);break;
          case 'research':{
            const availability=researchAvailability(id,{writable});disabled=!availability.ok;
            if(node.textContent!==availability.label)node.textContent=availability.label;
            node.classList.toggle('gold',availability.state==='available');
            const reason=$('#research-reason-'+id);if(reason&&reason.textContent!==availability.reason)reason.textContent=availability.reason;
            const card=node.closest?.('[data-research-card]'),label=card?.querySelector('[data-research-state-label]'),text=availability.state==='available'?'次の研究へ':availability.label;
            if(card&&card.getAttribute('data-research-state')!==availability.state)card.setAttribute('data-research-state',availability.state);
            if(label&&label.textContent!==text)label.textContent=text;
            break;
          }
          case 'recruit-officer':disabled=!recruitInfo(id).ok;break;
          case 'army-plan-apply':disabled=!saveEnabled||!activeModalContext?.plan?.ok||activeModalContext?.plan?.unchanged;break;
          case 'assign-army':case 'assign-governor':disabled=!(s.officers||[]).includes(id)||!!(game.constructor?.activeMarches?.(s)||[s.march,...(s.marchQueue||[])].filter(Boolean)).some(m=>(m.army||m.profile?.army||[]).includes(id))||(s.branches||[]).some(branch=>(branch.commanders||[]).includes(id));break;
          case 'auto-governors':{const status=governorAssignmentStatus();disabled=branchBookingPending||!saveEnabled||!status.facilityCount||!status.candidateCount||game.isStaff&&!staffConstructionReady();break;}
          case 'court-noble-review':{const row=courtNoblesView?.catalog?.find(n=>n.id===id);disabled=!courtNoblesCurrent()||courtNoblesView.loading||courtNoblesView.busy||!!courtNoblesView.pending||!courtNoblesView.eligible||!writable||!saveEnabled||!row||row.owned||state().officers.includes(id)||Math.min(courtNoblesView.balance,state().magatama)<row.cost;break;}
          case 'court-noble-confirm':disabled=!courtNobleCanConfirm();break;
          case 'court-noble-retry':disabled=!courtNoblesCurrent()||courtNoblesView.busy||!courtNoblesView.pending||!writable;break;
          case 'court-noble-refresh':disabled=!courtNoblesCurrent()||courtNoblesView.busy||courtNoblesView.loading;break;
          case 'draw-officers':disabled=gachaDrawing||Boolean(gachaPresentation)||Boolean(syncAccess.linked&&(window.SengokuRewards?.getState?.().busy||window.SengokuRewards?.getState?.().pendingOperation||window.SengokuRewards?.getState?.().rewards?.pending))||!saveEnabled||!game.canDrawOfficers(Number(node.dataset.count)).ok;break;
          case 'recruit-max':{const maximum=s.gameOver?0:recruitBudget?.affordableMax??maximumRecruitAmount(),hint=$('#recruit-limit');disabled=maximum<100;if(hint){const text=recruitLimitText(maximum);if(hint.textContent!==text)hint.textContent=text;}break;}
          case 'recruit-balanced':disabled=s.gameOver||!recruitBudget||recruitBudget.recommendedMax<100;break;
          case 'recruit-troops':{const raw=Number($('#recruit-amount')?.value),amount=Math.floor(raw);disabled=!canCommand||!Number.isFinite(raw)||amount<100||amount>20000||s.troops+amount>(game.availableTroopCapacity?.()??game.troopCapacity())||!hasResources(game.recruitTroopCost(amount));break;}
          case 'train':disabled=!canCommand||s.morale>=100||!hasResources(game.trainingCost());break;
          case 'scout':{const c=game.castle(id);disabled=!canCommand||!c||c.owner===s.clan||!game.adjacentTargets().some(t=>t.id===id)||(s.scouted[id]||0)>s.turn||!hasResources(game.scoutCost(id));break;}
          case 'diplomacy':{const c=game.castle(id);disabled=!canCommand||!c||c.owner===s.clan||(s.treaties[c.owner]||0)>s.turn||Object.values(s.treaties).filter(t=>t>s.turn).length>=2||!hasResources(game.diplomacyCost(id));break;}
          case 'claim-quest':{const q=game.questStatus(id);disabled=!q.complete||q.claimed;break;}
          case 'attack':disabled=!currentBattlePreview().ok;break;
          case 'attack-branch':disabled=!currentBattlePreview().ok;break;
          case 'hero-deploy':{const target=node.dataset.castle||node.dataset.castleId,hero=s.hero,level=window.SengokuHero?.levelInfo?.(hero)?.level||1;disabled=!heroWritable()||!hero||!!hero.deployment||s.gameOver||hero.stamina<10||!data.castles.some(c=>c.id===target)||s.resources.rice<80+level*20;break;}
          case 'hero-recall':disabled=!heroWritable()||!s.hero?.deployment;break;
          case 'world-clock-apply':disabled=(!game.canAdminAll&&!game.isDeputy)||!window.SengokuWorldClock?.snapshot().ready;break;
          case 'restore-admin-assets':case 'confirm-admin-castle':disabled=!game.isAdmin;break;
          case 'restore-deputy-assets':disabled=!game.isDeputy||!saveEnabled;break;
          case 'deploy-deputy-officer':disabled=!game.isDeputy||!saveEnabled||s.army[0]===data.deputyAssets?.officerId&&game.ownsVariant(data.deputyAssets.officerId,'U');break;
        }
        if(mutationActions.has(node.dataset.action)&&!writable)disabled=true;
        else if(disabled===undefined&&mutationActions.has(node.dataset.action))disabled=false;
        if(node.dataset.domesticBase&&node.dataset.domesticBase!==(game.domesticBaseId?.()||state().home))disabled=true;
        if(disabled!==undefined&&node.disabled!==disabled)node.disabled=disabled;
      });
      const courtShortcut=$('[data-town-court-shortcut]');if(courtShortcut)patchHTML(courtShortcut,townCourtShortcut());
      if(activeModal==='court-nobles'&&courtNoblesView&&!courtNoblesCurrent())closeModal();
      if(recruitInput)refreshRecruitmentPreview(recruitIncome,recruitBudget);
      refreshBranchDeploymentPanels();
      // Choosing a compass direction edits only a local preference. Quiet clock
      // and sync catches must lock construction actions without blurring this field.
      activeNodes('[data-branch-parent]').forEach(node=>{const disabled=!game.branchStatus?.(node.dataset.branchParent)?.directions?.some(direction=>direction.available);if(node.disabled!==disabled)node.disabled=disabled;});
      const speedControl=$('#realtime-speed');if(speedControl)speedControl.disabled=!writable;
      for(const control of activeNodes('#new-start-castle,#new-difficulty,.clan-choice,[data-action="choose-residency-mode"],[data-action="residency-retry"]'))control.disabled=residencyStartPending||(control.dataset.id==='lord'&&control.dataset.action==='choose-residency-mode'&&newResidencyDirectory?.full===true);
      const startStatus=$('#start-campaign-sync');if(startStatus)startStatus.textContent=$('[data-action="open-lord-registration"]')?'':residencyStartPending?'入城の受付と最新の保存を確認しています。':canStartNew()?'':game.isStaff&&!staffConstructionReady()?'共同拠点の最新の成長を確認しています。':syncAccess.linked&&(!syncAccess.ready||!syncAccess.writable)?syncMessage():window.SengokuWorldClock?.snapshot().message||'同期の確認が終わると開始できます。';
      activeNodes('[data-magatama-balance]').forEach(el=>{const value=num(s.magatama);if(el.textContent!==value)el.textContent=value;});
      activeNodes('[data-cost-resource]').forEach(el=>{
        const key=el.dataset.costResource,balance=key==='magatama'?s.magatama:s.resources[key];
        const amount=Number(el.dataset.costAmount),missing=Math.max(0,amount-balance),detail=el.querySelector('[data-cost-shortage]');
        el.classList.toggle('insufficient',missing>0);
        if(detail){const message=amount>100000000?'（所持上限1億）':missing?`（あと${num(missing)}）`:'';if(detail.textContent!==message)detail.textContent=message;}
      });
      recruitReasons.forEach(el=>{const info=recruitInfo(el.dataset.recruitReason);const reason=info.ok?'':info.reason;if(el.textContent!==reason)el.textContent=reason;});
      for(const balance of activeNodes('[data-branch-commands]'))if(balance.textContent!==String(s.command))balance.textContent=String(s.command);
      window.SengokuOfficerHealthUI?.refresh(document,game);
      window.SengokuDurabilityUI?.refresh(document,game);
      if(currentView==='facilities')window.SengokuManagement?.refreshFunding?.($('#facility-results'),state().resources);
      const armyHealthStats=activeNodes('[data-army-health-stat]');
      if(armyHealthStats.length){const values=game.armyStats();for(const node of armyHealthStats){const value=String(values[node.dataset.armyHealthStat]);if(node.textContent!==value)node.textContent=value;}for(const node of activeNodes('[data-army-health-stat-bar]')){const width=Math.max(0,Math.min(100,values[node.dataset.armyHealthStatBar]))+'%';if(node.style.width!==width)node.style.width=width;}}
      if(refreshHints)window.SengokuHintsUI?.refresh?.({throttled:true});
    };
    if(typeof game.withReadSnapshot==='function')game.withReadSnapshot(paintControls);else paintControls();
    if(currentView==='roaming'&&roamingController)roamingController.refresh();
    if(currentView==='covert'&&covertController)covertController.refresh();
    if(currentView==='court'&&courtController)courtController.refresh();
  }
  function jobDuration(value){const seconds=Math.max(0,Math.floor(Number(value)||0)),minutes=Math.floor(seconds/60);return minutes?`${minutes}分${String(seconds%60).padStart(2,'0')}秒`:`${seconds}秒`;}
  function jobClockText(job){
    if(!job)return'完成';
    const rt=state().realtime||{},total=Math.max(0,Number(job.totalSeconds??job.total*60)||0),remaining=Math.min(total,Math.max(0,Number(job.remainingSeconds??job.remaining*60)||0)),elapsed=Math.max(0,total-remaining),speed=[1,2,4].includes(Number(rt.speed))?Number(rt.speed):1;
    const speedLabel=rt.running===false?'（停止中）':speed!==1?`（${speed}倍速）`:'';
    if(job.queued)return `着工まで ${jobDuration(Math.ceil(Math.max(0,Number(job.startsInSeconds)||0)/speed))} · 工期 ${jobDuration(total)}${speedLabel}`;
    return `経過 ${jobDuration(elapsed)} / ${jobDuration(total)} · あと ${jobDuration(Math.ceil(remaining/speed))}${speedLabel}`;
  }
  function refreshJobTimers(){
    if(refreshJobTimers.suspended||window.SENGOKU_AT_TITLE===true&&!activeModal)return;
    if(window.SengokuInteractionGuard&&deferGameplayRefresh(document.body,refreshJobTimers,{key:refreshJobTimers}))return;
    const active=node=>{const dialog=node.closest?.('dialog');return node.isConnected!==false&&dialog?.open!==false&&!node.closest?.('[hidden],[inert]')&&!(window.SENGOKU_AT_TITLE===true&&node.closest?.('#app'));};
    const nodes=selector=>window.SengokuLiveDOM?.nodes?.(selector)||document.querySelectorAll(selector);
    const clocks=Array.from(nodes('[data-job-clock]')).filter(active),bars=Array.from(nodes('[data-job-progress]')).filter(active);
    if(!clocks.length&&!bars.length)return;
    const jobs=new Map();
    for(const job of constructionJobs()){
      const group=job.kind+':'+job.id+':'+(job.shared?'shared':'personal'),exact=jobKey(job);
      if(!jobs.has(exact))jobs.set(exact,job);
      const first=jobs.get(group);if(!first||job.kind!=='branch'&&job.targetLevel<first.targetLevel)jobs.set(group,job);
    }
    function find(key){
      const [kind,id,scope,level,facility]=key.split(':');
      if(facility||jobs.has(key))return jobs.get(key);
      const shared=scope?scope==='shared':game.isStaff&&(kind==='building'||kind==='castle'&&id===staffBaseId);
      return jobs.get(kind+':'+id+':'+(shared?'shared':'personal')+(level?':'+Number(level):''));
    }
    for(const el of clocks){
      const job=find(el.dataset.jobClock),text=jobClockText(job);
      const title=job?.queued?'先の工事が終わると着工します。工期は1倍速換算、着工までは現在の速度です。停止中は進みません。':'経過・全体は1倍速換算の進行時間です。残り時間は現在の速度で表示します。停止中は進みません。';
      if(el.textContent!==text)el.textContent=text;if(el.title!==title)el.title=title;if(el.tabIndex!==0)el.tabIndex=0;
    }
    for(const el of bars){
      const job=find(el.dataset.jobProgress),progress=job?.queued?0:job?game.constructionProgress(job):100,width=Math.round(progress*1000)/1000+'%';
      if(el.dataset.facilityRadarJob!==undefined)window.SengokuFacilityRadar?.updateJob(el,job,progress);
      else if(el.style.width!==width)el.style.width=width;
    }
  }
  function interactionLocator(node,container){
    if(!node||!container)return null;
    if(node===container)return{root:true};
    if(!container.contains(node))return null;
    if(node.id)return{id:node.id};
    const keys=['action','id','facility','target','rank','count','slot','view','mapAction','mapMarker'];
    if(node.dataset&&(node.dataset.action||node.dataset.view||node.dataset.mapAction||node.dataset.mapMarker)){
      const data=Object.fromEntries(keys.filter(key=>node.dataset[key]!==undefined).map(key=>[key,node.dataset[key]])),matches=[...container.querySelectorAll(node.tagName)].filter(candidate=>Object.entries(data).every(([key,value])=>candidate.dataset?.[key]===value));
      return{tag:node.tagName,data,index:Math.max(0,matches.indexOf(node))};
    }
    const path=[];let part=node;
    while(part&&part!==container){const parent=part.parentElement;if(!parent)return null;path.unshift([...parent.children].indexOf(part));part=parent;}
    return part===container?{path}:null;
  }
  function locateInteraction(locator,container){
    if(!locator||!container)return null;if(locator.root)return container;
    if(locator.id){const node=document.getElementById(locator.id);return container.contains(node)?node:null;}
    if(locator.data){const matches=[...container.querySelectorAll(locator.tag||'*')].filter(node=>Object.entries(locator.data).every(([key,value])=>node.dataset?.[key]===value));return matches[locator.index||0]||matches[0]||null;}
    let node=container;for(const index of locator.path||[]){node=node?.children?.[index];if(!node)return null;}return node;
  }
  function deferGameplayRefresh(container,draw,{key=container,force=false}={}){
    const guard=window.SengokuInteractionGuard;if(typeof guard?.defer!=='function'||!container)return false;
    const view=currentView,epoch=roleEpoch,campaign=state().walking?.campaignId,started=!startPending;
    const inModal=container.id==='modal-content'||Boolean(container.closest?.('#modal')),kind=activeModal,context=activeModalContext;
    // Only a changed authority or scene needs to interrupt a gesture. A reader
    // that remains read-only must still be able to scroll and choose controls.
    const writable=saveEnabled&&canMutate(true,true),scope=JSON.stringify([view,epoch,campaign,started,saveEnabled,writable,inModal?[kind,context?.id,context?.mode,context?.target,context?.rank,context?.kind,context?.domesticBaseId]:null]);
    const scopes=deferGameplayRefresh.scopes||(deferGameplayRefresh.scopes=new WeakMap()),previous=scopes.get(key);
    const changed=previous?previous.scope!==scope:!writable,urgent=force||changed||previous?.force===true||deferGameplayRefresh.inBatch===true;
    const deferred=guard.defer(key,draw,{force:urgent,current:()=>container.isConnected!==false&&currentView===view&&roleEpoch===epoch&&state().walking?.campaignId===campaign&&(!startPending)===started&&(!inModal||$('#modal')?.open&&activeModal===kind&&activeModalContext===context)});
    if(!deferred&&(!previous||previous.scope!==scope||force)){
      const record={scope,force:force||changed};scopes.set(key,record);
      // A forced render can enter this gate again through preserveInteraction.
      // Keep the same synchronous paint together, not later background ticks.
      if(record.force)Promise.resolve().then(()=>{record.force=false;});
    }
    return deferred;
  }
  function preserveInteraction(container,draw){
    if(!container){draw();return;}
    if(window.SengokuInteractionGuard&&deferGameplayRefresh(container,()=>preserveInteraction(container,draw)))return;
    const epoch=interactionEpoch,view=currentView,previous=interactionRestores.get(container),token={anchor:previous?.anchor??container.style?.overflowAnchor??'',epoch,view,pending:true},focused=document.activeElement,focus=interactionLocator(focused,container),selection=focus?{start:focused.selectionStart,end:focused.selectionEnd,direction:focused.selectionDirection}:null;
    interactionRestores.set(container,token);
    const pendingScroll=previous?.pending&&previous.epoch===epoch&&previous.view===view&&previous.scrollSnapshot;
    const scrollSnapshot=pendingScroll&&window.SengokuStableDOM?.resumeScroll?.(pendingScroll)?pendingScroll:window.SengokuStableDOM?.captureScroll?.(container);
    token.scrollSnapshot=scrollSnapshot;
    const fields=[...container.querySelectorAll('input,select,textarea')].filter(el=>el.type!=='file').map(el=>({node:el,locator:interactionLocator(el,container),value:el.value,checked:el.checked}));
    // StableDOM already captured descendant and ancestor scroll containers.
    // The compatibility path is needed only when that module is unavailable.
    const scrollers=scrollSnapshot?[]:[container,...container.querySelectorAll('*')].filter(el=>el===container||el.id==='town-console'||el.scrollTop||el.scrollLeft).map(el=>({locator:interactionLocator(el,container),top:el.scrollTop,left:el.scrollLeft}));
    if(previous?.pending&&previous.epoch===epoch&&previous.view===view){
      const retained=previous.scrollers?.find(saved=>saved.locator?.id==='town-console'),current=scrollers.find(saved=>saved.locator?.id==='town-console');
      if(retained&&current){if(current.top===0&&retained.top>0)current.top=retained.top;if(current.left===0&&retained.left>0)current.left=retained.left;}
    }
    token.scrollers=scrollers;
    const dialog=$('#modal'),dialogScroll=scrollSnapshot?null:{top:dialog?.scrollTop||0,left:dialog?.scrollLeft||0},scrollX=window.scrollX,scrollY=window.scrollY;
    if(container.style)container.style.overflowAnchor='none';
    const finish=()=>{token.pending=false;if(interactionRestores.get(container)===token&&container.style)container.style.overflowAnchor=token.anchor;};
    const restore=()=>{
      if(interactionEpoch!==epoch||currentView!==view||interactionRestores.get(container)!==token)return false;
      if(scrollSnapshot&&window.SengokuStableDOM?.restoreScroll)return window.SengokuStableDOM.restoreScroll(scrollSnapshot);
      for(const saved of scrollers){const node=locateInteraction(saved.locator,container);if(node){if(node.scrollTop!==saved.top)node.scrollTop=saved.top;if(node.scrollLeft!==saved.left)node.scrollLeft=saved.left;}}
      if(dialog){if(dialog.scrollTop!==dialogScroll.top)dialog.scrollTop=dialogScroll.top;if(dialog.scrollLeft!==dialogScroll.left)dialog.scrollLeft=dialogScroll.left;}
      if(window.scrollX!==scrollX||window.scrollY!==scrollY)window.scrollTo({left:scrollX,top:scrollY,behavior:'instant'});
      return true;
    };
    const paint=()=>{
      // Delay control reads until retained values are restored. All nested DOM
      // patches share one scroll snapshot and one final position correction.
      const suspendedControls=refreshLiveControls.suspended,suspendedTimers=refreshJobTimers.suspended;
      refreshLiveControls.suspended=refreshJobTimers.suspended=true;
      try{draw();}finally{refreshLiveControls.suspended=suspendedControls;refreshJobTimers.suspended=suspendedTimers;}
      for(const field of fields){const el=container.contains(field.node)?field.node:locateInteraction(field.locator,container);if(!el)continue;if(el.value!==field.value)el.value=field.value;if(typeof field.checked==='boolean'&&el.checked!==field.checked)el.checked=field.checked;}
      const replacement=container.contains(focused)?focused:locateInteraction(focus,container);
      if(replacement){if(document.activeElement!==replacement)replacement.focus?.({preventScroll:true});if(typeof selection?.start==='number'&&replacement.setSelectionRange&&(replacement.selectionStart!==selection.start||replacement.selectionEnd!==selection.end||replacement.selectionDirection!==selection.direction)){try{replacement.setSelectionRange(selection.start,selection.end,selection.direction||'none');}catch(_){}}}
      const recruitAmount=$('#recruit-amount'),recruitCost=$('#recruit-cost');if(recruitAmount&&recruitCost)patchHTML(recruitCost,costHtml(game.recruitTroopCost(Number(recruitAmount.value))));
      refreshLiveControls();refreshJobTimers();
    };
    try{if(window.SengokuStableDOM?.withScrollSnapshot)window.SengokuStableDOM.withScrollSnapshot(scrollSnapshot,paint);else paint();}catch(error){finish();throw error;}
    restore();
    const scrolled=scrollSnapshot?scrollSnapshot.entries.some(entry=>entry.top||entry.left):scrollers.some(entry=>entry.top||entry.left)||dialogScroll.top||dialogScroll.left||scrollX||scrollY;
    if(scrolled&&window.requestAnimationFrame)window.requestAnimationFrame(()=>{if(!restore()){finish();return;}window.requestAnimationFrame(()=>{restore();finish();});});
    else finish();
  }
  function diplomacyModal(id){const c=game.castle(id);if(!c)return;modal(`${c.owner}と同盟を結ぶ`,'6か月間、互いの領地への攻撃を停止します。',`<p>同盟は最大2勢力まで。同盟期間が終わると再び攻撃の対象になります。</p>${costHtml(game.diplomacyCost(id))}<p>指示を1回使います。</p>`,`<button class="button" data-action="close">やめる</button><button class="button gold" data-action="diplomacy" data-id="${id}">同盟を結ぶ</button>`,'diplomacy',{id});}
  function refreshActiveModal(){
    const syncPaint=refreshLiveControls.syncPaint;if(syncPaint){syncPaint.modal=true;return;}
    if(window.SengokuInteractionGuard&&deferGameplayRefresh($('#modal-content'),refreshActiveModal))return;
    if((activeModal==='gacha-animation'||activeModal==='gacha-result')&&gachaPresentation&&gachaPresentation.scope!==gachaScope()){closeModal();return;}
    if($('#modal').open&&activeModal==='settings'){
      const panel=$('[data-deputy-officer-settings]');
      if(panel)preserveInteraction(panel,()=>patchHTML(panel,window.SengokuDeputyOfficer?.markup(game)||''));
      return;
    }
    if($('#modal').open&&activeModal==='regional-attacks'){refreshRegionalAttackProgress();return;}
    if(!$('#modal').open||!activeModalContext)return;
    const context={...activeModalContext},kind=activeModal;
    if(context.domesticBaseId&&context.domesticBaseId!==(game.domesticBaseId?.()||state().home)){closeModal();return;}
    if(kind==='edo-salvo'){if(context.scope!==armyPlanScope())closeModal();else if(context.review)refreshEdoSalvo();else preserveInteraction($('#modal-content'),drawEdoSalvo);}
    else if(kind==='branch-reinforcement'||kind==='home-reinforcement'){if(context.scope!==armyPlanScope())closeModal();else refreshBranchDeploymentPanels();}
    else if(kind==='troop-dismissal'){if(context.scope!==armyPlanScope())closeModal();else refreshTroopDismissal();}
    else if(kind==='court-nobles'){if(courtNoblesCurrent())preserveInteraction($('#modal-content'),drawCourtNobles);else closeModal();}
    else if(kind==='officer-select')preserveInteraction($('#modal-content'),()=>pickOfficer(context.mode,context.target,choicePage));
    else if(kind==='staff-base')preserveInteraction($('#modal-content'),staffBaseModal);
    else if(kind==='level-guide')preserveInteraction($('#modal-content'),()=>levelGuideModal(context.id));
    else if(kind==='player-evaluation')preserveInteraction($('#modal-content'),showEvaluation);
    else if(kind==='castle-upgrade')preserveInteraction($('#modal-content'),()=>castleUpgradeModal(context.id));
    else if(kind==='building')preserveInteraction($('#modal-content'),()=>buildingModal(context.id));
    else if(kind==='officer-comparison')preserveInteraction($('#modal-content'),officerComparisonModal);
    else if(kind==='officer')preserveInteraction($('#modal-content'),()=>officerModal(context.id,context.rank));
    else if(kind==='diplomacy')preserveInteraction($('#modal-content'),()=>diplomacyModal(context.id));
    else if(kind==='castle-scene')preserveInteraction($('#modal-content'),()=>artPreviewModal('castle',context.id));
    else if(kind==='art-preview')preserveInteraction($('#modal-content'),()=>artPreviewModal(context.kind,context.id,context.level));
  }
  function upgradeDurableBuilding(id,domesticBaseId=game.domesticBaseId?.()||state().home){
    if(domesticBaseId&&domesticBaseId!==(game.domesticBaseId?.()||state().home))return{ok:false,message:'内政する拠点が変わりました。施設を開き直してください。'};
    if(!canMutate()||!saveEnabled)return{ok:false,message:!saveEnabled?'保存できる状態を確認してから増築してください。':syncMessage()};
    const before=JSON.parse(JSON.stringify(state())),result=game.upgrade(id);if(!result.ok)return result;
    if(!save()){game.state=before;renderHeader();refreshLiveControls();return{ok:false,message:'保存できなかったため増築の手配を取り消しました。資源と指令は元に戻しています。'};}
    preserveInteraction($('#main'),render);refreshActiveModal();playNote('build');return result;
  }
  function applyDurableGift(gift,receiptId){
    if(!canMutate())return{ok:false,retryable:true,message:syncMessage()};
    if(!saveEnabled)return{ok:false,retryable:true,message:'自動保存が停止中のため、贈り物はまだ受け取っていません。保存できる状態にして再度お試しください。'};
    // Currency, ordinary resources, receipt ledger and log are one durable save.
    // On failure all four roll back together before the same receipt is retried.
    const before=JSON.parse(JSON.stringify(state())),result=game.applyGift(gift,receiptId);
    if(!result.ok||result.already)return result;
    if(!save()){game.state=before;renderHeader();refreshLiveControls();return{ok:false,retryable:true,message:'保存できなかったため受取を取り消しました。同じ贈り物をもう一度受け取れます。'};}
    preserveInteraction($('#main'),render);refreshActiveModal();return result;
  }
  function getWalkingAccess(){
    const walking=state().walking||{},campaignId=walking.campaignId||'',user=window.SengokuSocial?.getUser?.(),linked=syncAccess.linked,mode=linked?'remote':'local';
    let ownerId=linked?String(user?.id||''):'';
    if(!linked&&campaignId){
      try{
        if(localWalkingContext?.campaignId!==campaignId){const stored=JSON.parse(localStorage.getItem('sengoku-walking-local-context-v1')||'null');localWalkingContext=stored?.campaignId===campaignId&&typeof stored.id==='string'?stored:{campaignId,id:'local-'+(window.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))};localStorage.setItem('sengoku-walking-local-context-v1',JSON.stringify(localWalkingContext));}
        ownerId=localWalkingContext.id;
      }catch(_){return{started:!startPending,mode,ownerId:'',campaignId,canCount:false,canClaim:false,reason:'storage',message:'歩行記録の保存領域を利用できません。端末の保存設定を確認してください。'};}
    }
    const online=!linked||navigator.onLine!==false,applying=linked&&syncAccess.reason==='applying'&&syncAccess.ready&&!syncAccess.rolePending&&Boolean(syncAccess.leaseExpiresAt)&&Date.parse(syncAccess.leaseExpiresAt)>Date.now()+1000,lease=!linked||!syncAccess.rolePending&&syncAccess.ready&&(syncAccess.writable||applying)&&(!syncAccess.leaseExpiresAt||Date.parse(syncAccess.leaseExpiresAt)>Date.now()+1000),ready=!startPending&&saveEnabled&&Boolean(campaignId&&ownerId)&&online&&lease;
    const reason=startPending?'unstarted':!saveEnabled?'storage':!online?'offline':linked&&!ownerId?'identity':!lease?syncAccess.reason||'follower':'ready';
    const message=reason==='unstarted'?'はじめに本拠の城を選んでください。':reason==='storage'?'端末に保存できる状態にしてから開始してください。':reason==='offline'?'通信が戻ると、保管した歩行分を同期できます。':!ready?syncMessage():'';
    return{started:!startPending,mode,ownerId,campaignId,playerId:user?.id||null,canCount:ready,canClaim:ready&&canMutate(true),reason,message,totalSteps:(walking.localSteps||0)+(walking.serverSteps||0)};
  }
  function retireLocalWalkingContext(){
    stopStrategy();strategyEpoch++;window.SengokuWalking?.pause?.('identity');localWalkingContext=null;
    try{localStorage.removeItem('sengoku-walking-local-context-v1');}catch(_){}
    window.SengokuWalking?.invalidateCampaign?.();
  }
  function localWalkingOperation(kind,payload={}){
    const access=getWalkingAccess();if(access.mode!=='local'||!access.canClaim||payload.campaignId!==access.campaignId)return{ok:false,code:'WALKING_ACCESS',retryable:true,message:'現在の物語と操作端末を確認してから、歩行の報酬を保存します。'};
    const before=JSON.parse(JSON.stringify(state()));let result;
    try{
      if(kind==='begin'){
        const previous=state().walking.localSession;if(previous&&!previous.closed&&previous.id!==payload.sessionId)game.endLocalWalkingSession(previous.id);
        result=game.beginLocalWalkingSession(payload.sessionId);
      }else if(kind==='progress')result=game.applyLocalWalkingProgress(payload.sessionId,payload.totalSteps);
      else result=game.endLocalWalkingSession(payload.sessionId);
      if(!result?.ok){game.state=before;return result||{ok:false};}
      if((result.changed||JSON.stringify(before.walking)!==JSON.stringify(state().walking))&&!save({allowClockCatchup:true})){game.state=before;renderHeader();return{ok:false,code:'WALKING_SAVE',retryable:true,message:'歩行の報酬を保存できませんでした。同じ歩数で再試行できます。'};}
      renderHeader();refreshLiveControls();return result;
    }catch(error){game.state=before;return{ok:false,code:'WALKING_SAVE',retryable:true,message:'歩行の保存を確認できませんでした。同じ歩数で再試行してください。'};}
  }
  async function requestWalking(route,payload={}){
    if(!['/walking/start','/walking/claim'].includes(route))throw Error('ウォーキングの操作を確認してください。');
    const initial=getWalkingAccess(),social=window.SengokuSocial,sync=window.SengokuCloudSync;
    if(initial.mode!=='remote'||!initial.canClaim||!social?.walkingRequest||!sync?.flush)throw Object.assign(Error(initial.message||'端末同期を確認してから歩行を開始してください。'),{code:'WALKING_WAIT'});
    const verify=()=>{const current=getWalkingAccess();if(current.mode!=='remote'||current.ownerId!==initial.ownerId||current.campaignId!==initial.campaignId)throw Object.assign(Error('領主または物語が変わったため、以前の歩行結果は反映していません。'),{code:'STALE_IDENTITY'});};
    if(route==='/walking/start'&&payload.campaignId!==initial.campaignId)throw Object.assign(Error('物語が変わりました。歩行計測を開始し直してください。'),{code:'WALKING_CAMPAIGN_CHANGED'});
    if(!save({allowClockCatchup:true}))throw Object.assign(Error('歩行前の進行を保存できませんでした。'),{code:'WALKING_SAVE'});
    walkingActionPending=true;refreshLiveControls();let sent=false;
    try{
      const flushed=await sync.flush();verify();if(!flushed?.ok||!sync.getStatus().writable)throw Object.assign(Error('最新の進行を同期しています。歩行分は端末に保管しています。'),{code:'WALKING_WAIT'});
      const result=await social.walkingRequest(route,{method:'POST',data:{...payload,deviceId:sync.getDevice().id,expectedRevision:sync.getStatus().revision}});sent=true;verify();
      if(!Number.isSafeInteger(result.revision)||!result.walkingSession)throw Error('歩行の保存結果を確認できませんでした。');
      if(result.clock)window.SengokuWorldClock?.accept(result.clock);
      let refreshed=await sync.refresh();verify();if(sync.getStatus().revision<result.revision){refreshed=await sync.refresh();verify();}
      if(!refreshed?.ok||sync.getStatus().revision<result.revision)throw Object.assign(Error('歩行分の反映を確認しています。同じ記録で再試行できます。'),{code:'WALKING_RECONCILE_PENDING'});
      return result;
    }catch(error){
      if(sent||['REVISION_CONFLICT','LEASE_REQUIRED','WALKING_CHANGED'].includes(error?.code)){try{verify();await sync.refresh();verify();}catch(_){}}
      throw error;
    }finally{walkingActionPending=false;refreshLiveControls();window.SengokuWalking?.refreshAccess?.();queueWorldProgress();}
  }
  function strategyScope(){const a=getWalkingAccess();return JSON.stringify([a.mode,a.ownerId,a.campaignId,roleEpoch,strategyEpoch,state().cycle?.index||0,state().clan,state().home]);}
  function getStrategyAccess(){
    const base=getWalkingAccess(),shared=window.SengokuWorldClock?.snapshot(),clock=shared?.clock,hasClock=!window.SengokuWorldClock||shared?.ready&&Boolean(clock),running=window.SengokuWorldClock?clock?.running===true:state().realtime?.running!==false,applying=syncAccess.linked&&syncAccess.reason==='applying'&&syncAccess.ready&&(!syncAccess.leaseExpiresAt||Date.parse(syncAccess.leaseExpiresAt)>Date.now()+1000);
    const writable=base.canCount||applying,staffReady=!game.isStaff||staffConstructionReady(),hidden=document.hidden||window.SENGOKU_AT_TITLE===true;
    const fatal=!base.started||!saveEnabled||hidden||!writable||!hasClock||!running||worldSettlementPending||!staffReady||state().gameOver;
    const temporary=!fatal&&(applying||marchStatusPending||worldCatchingUp||!clockIsApplied()||fieldActionPending||walkingActionPending||strategyActionPending);
    const reason=!base.started?'unstarted':!saveEnabled?'storage':hidden?'hidden':!writable?base.reason:!hasClock?'clock':!running?'paused':worldSettlementPending?'cycle':!staffReady?'staff':state().gameOver?'defeat':applying?'applying':worldCatchingUp||!clockIsApplied()?'catchup':fieldActionPending||walkingActionPending||marchStatusPending?'busy':strategyActionPending?'strategy':'ready';
    const messages={unstarted:'はじめに本拠の城を選んでください。',storage:'保存できる状態を確認してから再開してください。',hidden:'画面が非表示のため自動進軍を停止しました。',clock:'共通時刻を確認してから開始してください。',paused:'共通時間が停止しているため、自動進軍も停止しています。',cycle:'新しい時代への切り替えを確認しています。作戦は再設定してください。',staff:'京都御所の共同拠点を確認してから開始してください。',defeat:'領国の状態を確認し、新しい物語から再開してください。',applying:'最新の進行を反映しています。',catchup:'共通時刻までの進行を反映しています。',busy:'他の操作の保存を待っています。',strategy:'出陣と保存を確認しています。',ready:'現在の戦況を評価して出陣できます。'};
    return{scopeId:strategyScope(),canRun:!fatal,canAct:!fatal&&!temporary,temporary,executionReady:!fatal&&!applying&&!marchStatusPending&&!worldCatchingUp&&clockIsApplied()&&!fieldActionPending&&!walkingActionPending,reason,message:messages[reason]||base.message,runId:strategyRun?.active?strategyRun.id:null,active:strategyRun?.active===true};
  }
  function strategyDecisionView(value={}){const result={};for(const key of ['ok','action','code','reason','castleId','castleName','tactic','tacticName','troops','foodCost','winChance','estimatedLoss','reserveAfter','progress','travel'])if(value[key]!==undefined)result[key]=JSON.parse(JSON.stringify(value[key]));if(Array.isArray(value.alternatives))result.alternatives=value.alternatives.slice(0,3).map(strategyDecisionView);return result;}
  function previewStrategy(text){
    if(typeof game.compileStrategy!=='function'||typeof game.planStrategy!=='function')return{ok:false,message:'軍師AIを読み込み直してください。'};
    const compiled=game.compileStrategy(text);if(!compiled.ok)return compiled;
    return{...compiled,decision:strategyDecisionView(game.planStrategy(compiled.policy))};
  }
  function beginStrategy(text){
    const access=getStrategyAccess();if(!access.canAct)return{ok:false,message:access.message};
    const preview=previewStrategy(text);if(!preview.ok||preview.decision?.action==='stop')return{...preview,ok:false,message:preview.decision?.reason||preview.message};
    if(strategyRun?.active)stopStrategy(strategyRun.id);
    const id='strategy-'+(window.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
    strategyRun={id,scopeId:access.scopeId,policy:JSON.parse(JSON.stringify(preview.policy)),active:true};
    return{ok:true,runId:id,scopeId:access.scopeId,...JSON.parse(JSON.stringify(preview))};
  }
  function stopStrategy(runId){const changed=strategyRun?.active&&(!runId||strategyRun.id===runId);if(changed){strategyRun.active=false;window.SengokuStrategy?.refreshAccess?.();}return{ok:true};}
  async function stepStrategy(runId){
    const run=strategyRun;if(!run?.active||run.id!==runId)return{ok:false,stop:true,message:'この作戦は終了しています。'};
    const current=()=>{const access=getStrategyAccess();if(strategyRun!==run||!run.active||run.scopeId!==access.scopeId)throw Object.assign(Error('作戦・領主・物語が変わったため、自動進軍を停止しました。'),{code:'STRATEGY_STOP'});if(!access.canRun)throw Object.assign(Error(access.message||'現在の戦況では自動進軍を続けられません。'),{code:'STRATEGY_STOP'});return access;};
    let access;try{access=current();}catch(error){run.active=false;return{ok:false,stop:true,message:error.message};}
    if(!access.canAct||strategyActionPending)return{ok:true,executed:false,waiting:true,message:access.message};
    run.pendingMarchIds=[...new Set([...(run.pendingMarchIds||[]),run.pendingMarchId].filter(Boolean))];
    if(run.pendingMarchIds.length){
      const all=window.SengokuTravelUI?.snapshot()||{},receipts=[...(state().marchHistory||[]),...(all.history||[])],receipt=receipts.find(m=>run.pendingMarchIds.includes(m.id));
      if(receipt){
        const marchId=receipt.id;run.pendingMarchIds=run.pendingMarchIds.filter(id=>id!==marchId);run.pendingMarchId=run.pendingMarchIds[0]||null;
        const next=game.planStrategy(run.policy),stop=receipt.status==='cancelled'||receipt.battle?.won===false||next.action==='stop';if(stop)run.active=false;
        return{ok:true,arrived:true,executed:false,confirmed:true,marchId,battle:receipt.battle||null,cancelled:receipt.status==='cancelled',stop,shouldStop:stop,nextDecision:strategyDecisionView(next),decision:strategyDecisionView(next),message:receipt.status==='cancelled'?receipt.message||'出陣が取り消されたため、自動進軍を停止しました。':receipt.battle?.won===false?'敗戦のため、自動進軍を停止しました。':stop?next.reason:'部隊が到着し、戦果を確認しました。空いた枠と待機部隊で次の出陣を判断します。'};
      }
      const active=game.getMarchStatuses?.()||[state().march,...(state().marchQueue||[])].filter(Boolean),limit=game.constructor?.maxConcurrentMarches||3;
      if(active.length>=limit||run.pendingMarchIds.length>=limit)return{ok:true,executed:false,waiting:true,marching:true,marchId:run.pendingMarchIds[0],message:`進軍中 ${active.length} / ${limit}部隊。到着と戦果の確定を待っています。`};
      // Waiting needs no repeated save; a departure still gets the fresh authoritative check below.
      const waiting=game.planStrategy(run.policy);
      if(waiting.action==='wait')return{ok:true,executed:false,waiting:true,marching:true,marchId:run.pendingMarchIds[0],decision:strategyDecisionView(waiting),message:waiting.reason};
    }
    if(!save()){run.active=false;return{ok:false,stop:true,message:'出陣前の進行を保存できませんでした。'};}
    strategyActionPending=true;refreshLiveControls();
    try{
      if(syncAccess.linked){const flushed=await window.SengokuCloudSync.flush();current();if(!flushed?.ok)throw Error('最新の進行を同期できなかったため、自動進軍を停止しました。');}
      const fresh=current();if(!fresh.executionReady)return{ok:true,executed:false,waiting:true,message:fresh.message};
      const decision=game.planStrategy(run.policy);if(decision.action==='stop'){run.active=false;return{ok:true,executed:false,stop:true,decision:strategyDecisionView(decision),message:decision.reason};}
      if(decision.action!=='attack')return{ok:true,executed:false,waiting:true,decision:strategyDecisionView(decision),message:decision.reason};
      // Both manual and AI marches use the same authoritative departure path.
      const result=await departCampaign('castle',decision.castleId,decision.tactic,decision.troops,{allowStrategy:true});
      const march=window.SengokuTravelUI?.commandMarch(result);
      if(!result.ok||!march){if(result.battle)return{ok:false,stop:true,message:'出陣の受付を再確認してください。'};return{...result,executed:false,waiting:true,decision:strategyDecisionView(decision),message:result.message||'戦況を確認して次の機会を待ちます。'};}
      window.SengokuTravelUI?.record(march);if(march.status!=='marching'){const stop=march.status==='cancelled'||march.battle?.won===false;if(stop)run.active=false;return{ok:true,arrived:true,executed:false,confirmed:true,marchId:march.id,battle:march.battle,cancelled:march.status==='cancelled',stop,message:logText(march.message||'到着済みの戦果を確認しました。')};}
      run.pendingMarchIds=[...new Set([...run.pendingMarchIds,march.id])];run.pendingMarchId=run.pendingMarchIds[0];
      preserveInteraction($('#main'),render);refreshActiveModal();
      return{...result,executed:true,confirmed:true,marchId:march.id,decision:strategyDecisionView(decision),nextDecision:strategyDecisionView(game.planStrategy(run.policy)),stop:false,message:result.message||'出陣しました。空き枠と待機部隊を確認して次の出陣を判断します。'};
    }catch(error){run.active=false;return{ok:false,stop:true,message:error.message||'自動進軍を停止しました。進軍状況を確認してください。'};}
    finally{strategyActionPending=false;refreshLiveControls();window.SengokuStrategy?.refreshAccess?.();queueWorldProgress();}
  }
  function setSyncAccess(access){
    Promise.resolve().then(()=>window.SengokuBridge?.primeProgress?.());
    const previous=syncAccess,wasWritable=canMutate(),wasReady=previous.linked&&previous.ready,previousOwner=evaluationOwnerId;
    // Replacing a known writer's save is one synchronous operation followed by
    // its clock catch-up. Paint its settled result once, instead of flashing
    // disabled controls and rebuilding an open facility dialog in between.
    // This changes presentation only: canMutate remains false while applying.
    if(!refreshLiveControls.syncPaint&&access.reason==='applying'&&previous.linked&&previous.ready&&previous.writable&&canMutate(true)&&!worldCatchingUp&&!game.getMaintenanceStatus?.()?.hasMore&&!game.getCourtEstateStatus?.()?.hasMore&&window.requestAnimationFrame){
      const owner=String(window.SengokuSocial?.getUser?.()?.id||''),campaign=game.state.walking?.campaignId,epoch=roleEpoch;
      if(owner&&campaign){
        const paint={main:false,modal:false,controls:true,hints:false,frame:null};
        paint.current=()=>owner===String(window.SengokuSocial?.getUser?.()?.id||'')&&campaign===game.state.walking?.campaignId&&epoch===roleEpoch;
        paint.present=()=>{
          if(setSyncAccess.pendingPaint!==paint)return;
          if(window.SengokuInteractionGuard&&deferGameplayRefresh(document.body,paint.present,{key:setSyncAccess}))return;
          delete setSyncAccess.pendingPaint;
          const controlsSuspended=refreshLiveControls.suspended,timersSuspended=refreshJobTimers.suspended,inBatch=deferGameplayRefresh.inBatch;
          refreshLiveControls.suspended=refreshJobTimers.suspended=true;deferGameplayRefresh.inBatch=true;
          try{
            if(paint.main)preserveInteraction($('#main'),render);
            if(paint.modal)refreshActiveModal();
          }finally{
            refreshLiveControls.suspended=controlsSuspended;refreshJobTimers.suspended=timersSuspended;
            try{if(!controlsSuspended)refreshLiveControls({refreshHints:paint.hints});if(!timersSuspended)refreshJobTimers();}
            finally{deferGameplayRefresh.inBatch=inBatch;}
          }
        };
        paint.flush=(settle=true)=>{
          if(refreshLiveControls.syncPaint!==paint)return;
          if(paint.frame!==null)window.cancelAnimationFrame?.(paint.frame);
          const timersSuspended=refreshJobTimers.suspended;refreshJobTimers.suspended=true;
          try{if(settle!==false&&paint.current()&&syncAccess.reason!=='applying'&&canMutate(true)&&!document.hidden)processWorldClock();}
          finally{
            refreshJobTimers.suspended=timersSuspended;delete refreshLiveControls.syncPaint;
            const pending=setSyncAccess.pendingPaint;
            if(pending&&pending.current()&&pending.view===currentView){paint.main=paint.main||pending.main;paint.modal=paint.modal||pending.modal;paint.hints=paint.hints||pending.hints;}
            paint.view=currentView;setSyncAccess.pendingPaint=paint;paint.present();
          }
        };
        refreshLiveControls.syncPaint=paint;paint.frame=window.requestAnimationFrame(()=>paint.flush());
      }
    }
    syncAccess={...previous,...access};
    globalThis.window?.SengokuDefenseLedger?.refreshAccess?.();window.SengokuInsei?.refreshAccess?.();window.SengokuMuromachiTax?.refreshAccess?.();window.SengokuInterimAbdication?.refreshAccess?.();
    if(!syncAccess.linked||syncAccess.banned||['initializing','auth','access-changed','offline'].includes(syncAccess.reason)){if(game.state)delete game.state.retainerSupport;game.setMilitaryOfficerAccess?.(false);game.setBranchAuthority?.({resolvedElapsedMs:0});game.setMaintenanceAuthority?.(null);game.setCourtProtection?.(false);game.setCourtEstateProjection?.(null);game.setNationalInfrastructureProjection?.(null);game.setSentoAccess?.(false);}
    if(!syncAccess.linked)evaluationOwnerId='';else if(!wasReady&&syncAccess.ready&&!syncAccess.rolePending)evaluationOwnerId=String(window.SengokuSocial?.getUser?.()?.id||'');
    const syncPaint=refreshLiveControls.syncPaint;
    // A different account, role, campaign, follower lease or real failure must
    // immediately replace the old writer's interactive presentation.
    if(syncPaint&&(!syncPaint.current()||!syncAccess.linked||!syncAccess.ready||syncAccess.banned||syncAccess.rolePending||!['applying','writer'].includes(syncAccess.reason)||syncAccess.reason==='writer'&&!syncAccess.writable||!syncAccess.leaseExpiresAt||Date.parse(syncAccess.leaseExpiresAt)<=Date.now()+1000))syncPaint.flush(false);
    const writableChanged=wasWritable!==canMutate(),accessChanged=['linked','ready','writable','banned','rolePending','reason'].some(key=>previous[key]!==syncAccess[key]);
    const noticeChanged=previous.message!==syncAccess.message&&(syncAccess.banned||['auth','error','offline','follower','lease-expired'].includes(syncAccess.reason));
    // Save acknowledgements and lease renewals update the live authority above,
    // but do not require another scan of every control, portrait and hint.
    if(!accessChanged&&!writableChanged&&!noticeChanged&&previousOwner===evaluationOwnerId)return;
    window.SengokuNationalInfrastructure?.refreshAccess?.();window.SengokuGosanke?.refreshAccess?.();window.SengokuTenkaBattle?.refreshAccess?.();
    window.SengokuTitle?.refresh?.();
    refreshEvaluationUI();if(writableChanged){lastRealtime=performance.now();saveCounter=0;}
    if(!refreshLiveControls.syncPaint)refreshLiveControls({refreshHints:false});if(syncAccess.ready&&syncAccess.writable&&(accessChanged||writableChanged))queueWorldProgress();
    window.SengokuStrategy?.refreshAccess?.();window.SengokuHintsUI?.refresh?.();
  }
  function resolveMilitaryProfile(user,meta={}){
    const id=String(meta.playerId||''),source=meta.source;
    // Only the authenticated account/recovery paths supply this authority.
    // Public labels and local save fields must never enter this registry.
    const owner=String(window.SengokuSocial?.getCourtContext?.()?.playerId||window.SengokuSocial?.getUser?.()?.id||'');
    if(!['cloud','social','recovery'].includes(source)||!id||String(user?.id||'')!==id||source!=='recovery'&&owner&&owner!==id)return null;
    const records=resolveMilitaryProfile.records||(resolveMilitaryProfile.records=new Map()),previous=records.get(id);
    const valid=Number.isSafeInteger(user.militaryRevision)&&user.militaryRevision>=0;
    const revision=valid?user.militaryRevision:0,active=valid&&revision>0&&user.isMilitaryOfficer===true;
    const ranks={konoe_shoso:['近衛将曹',1],konoe_shogen:['近衛将監',2],konoe_shosho:['近衛少将',3],konoe_chujo:['近衛中将',4],konoe_taisho:['近衛大将',5]};
    const rankKnown=active&&Object.hasOwn(ranks,user.militaryRank),rank=active?(rankKnown?user.militaryRank:'konoe_shoso'):null;
    let current=previous;
    // A normalized legacy fallback may pass through both cloud and social.
    // Repeating that fallback must not block later explicit rank metadata.
    if(!previous||valid&&revision>previous.militaryRevision||valid&&revision===previous.militaryRevision&&(!active||previous.isMilitaryOfficer&&rankKnown&&!previous.rankKnown&&rank!==previous.militaryRank)){
      current={id,militaryRevision:revision,isMilitaryOfficer:active,militaryRank:rank,rankKnown};records.set(id,current);
      if(records.size>32)records.delete(records.keys().next().value);
    }
    return{...user,isMilitaryOfficer:current.isMilitaryOfficer,militaryRevision:current.militaryRevision,militaryTitle:current.isMilitaryOfficer?'武官':null,militaryRank:current.militaryRank,militaryRankName:ranks[current.militaryRank]?.[0]||null,militaryRankLevel:ranks[current.militaryRank]?.[1]||0,militaryStrengthMultiplier:current.isMilitaryOfficer?1.5:1};
  }
  function trustedNabeshimaAccess(meta={}){
    const id=String(meta.playerId||''),owner=String(window.SengokuSocial?.getCourtContext?.()?.playerId||window.SengokuSocial?.getUser?.()?.id||'');
    return meta.isNabeshima===true&&meta.pending!==true&&meta.isBanned!==true&&Boolean(id)&&id===window.SENGOKU_DATA?.nabeshimaAssets?.playerId&&['cloud','social','recovery'].includes(meta.source)&&(meta.source==='recovery'||syncAccess.linked&&!syncAccess.banned&&Boolean(owner)&&owner===id);
  }
  function setRoleAccess({isAdmin=false,isStaff=false,isDeputy=false,isSento,isCloisteredEmperor,isSecondaryOperator=false,isNabeshima=false,isMilitaryOfficer=false,militaryRevision,militaryRank,playerId='',source,pending=false,entitlements,sentoGoshoCampaignId}={}){
    // Profile notifications may revoke an exclusive weapon, but only a cloud
    // entitlement bound to the current owner and campaign can grant it.
    const cloistered=source==='cloud'?isCloisteredEmperor===true&&trustedCloisteredAccess({isCloisteredEmperor,source,playerId,pending,entitlements,sentoGoshoCampaignId}):isCloisteredEmperor!==false&&game.isCloisteredEmperor===true;
    isNabeshima=isNabeshima===true&&trustedNabeshimaAccess({isNabeshima,playerId,source,pending});
    const military=!pending&&window.SengokuBridge?.resolveMilitaryProfile?.({id:playerId,isMilitaryOfficer,militaryRevision,militaryRank},{source,playerId});
    setRoleAccess.militaryProfile=military?{id:military.id,militaryRevision:military.militaryRevision,militaryRank:military.militaryRank,militaryRankName:military.militaryRankName,militaryRankLevel:military.militaryRankLevel}:null;isMilitaryOfficer=military?.isMilitaryOfficer===true;
    pending=pending===true;isMilitaryOfficer=!pending&&isMilitaryOfficer===true;isAdmin=!pending&&isAdmin===true;isSecondaryOperator=!pending&&!isAdmin&&isSecondaryOperator===true;isStaff=!pending&&isStaff===true&&!isAdmin&&!isSecondaryOperator;isDeputy=!pending&&isDeputy===true&&!isAdmin&&!isSecondaryOperator&&!isStaff;isSento=!pending&&!isAdmin&&!isSecondaryOperator&&!isStaff&&(isSento===undefined?game.isSento===true:isSento===true);isCloisteredEmperor=!pending&&isSento&&cloistered;
    const wasPending=syncAccess.rolePending===true;
    // Unknown authentication is a read-only view, not a confirmed demotion.
    // Preserve the exact campaign before removing privileged projections.
    if(pending&&!wasPending&&!startPending&&saveEnabled){try{pendingRoleSave=game.exportSave();}catch(_){pendingRoleSave=null;saveEnabled=false;saveWarning='元のセーブを保護するため保存を停止しました。クラウドの進行を確認してください。';}}
    syncAccess.rolePending=pending;if((pending||isAdmin||isSecondaryOperator||isStaff||isDeputy||isSento)&&game.state)delete game.state.retainerSupport;if(pending){game.setBranchAuthority?.({resolvedElapsedMs:0});game.setMaintenanceAuthority?.(null);game.setCourtProtection?.(false);game.setCourtEstateProjection?.(null);game.setNationalInfrastructureProjection?.(null);game.setSentoAccess?.(false);}
    const changed=Boolean(game.isMilitaryOfficer)!==isMilitaryOfficer||Boolean(game.isSecondaryOperator)!==isSecondaryOperator||Boolean(game.isNabeshima)!==isNabeshima||game.isAdmin!==isAdmin||Boolean(game.isStaff)!==isStaff||Boolean(game.isDeputy)!==isDeputy||Boolean(game.isSento)!==isSento||Boolean(game.isCloisteredEmperor)!==isCloisteredEmperor;
    if(changed||wasPending!==pending){globalThis.window?.SengokuGovernment?.cancel?.();roleEpoch++;staffBaseReady=false;stopStrategy();}
    globalThis.window?.SengokuDefenseLedger?.refreshAccess?.();globalThis.window?.SengokuInsei?.refreshAccess?.();globalThis.window?.SengokuMuromachi?.refreshAccess?.();globalThis.window?.SengokuInterimAbdication?.refreshAccess?.();
    if(!pending&&wasPending&&pendingRoleSave){
      try{game=SengokuEngine.fromSave(pendingRoleSave,roster,{isAdmin,isStaff,isDeputy,isSento,isCloisteredEmperor,isSecondaryOperator,isNabeshima,isMilitaryOfficer,retainerSupport:null});pendingRoleSave=null;}
      catch(_){syncAccess.rolePending=true;return{ok:false,message:'元のセーブを確認できるまで、操作と保存を待機しています。'};}
    }else if(!pending&&(isAdmin||isSecondaryOperator||isNabeshima||isStaff||isDeputy||isSento)&&changed&&syncAccess.linked&&!syncAccess.ready){try{const raw=localStorage.getItem(saveKey);if(raw)game=SengokuEngine.fromSave(raw,roster,{isAdmin,isStaff,isDeputy,isSento,isCloisteredEmperor,isSecondaryOperator,isNabeshima,isMilitaryOfficer,retainerSupport:null});}catch(_){}}
    const result=game.setRoleAccess?game.setRoleAccess({isAdmin,isStaff,isDeputy,isSento,isCloisteredEmperor,isSecondaryOperator,isNabeshima}):game.setAdminAccess(isAdmin);game.setMilitaryOfficerAccess?.(isMilitaryOfficer);
    if(changed||wasPending!==pending)refreshLiveControls.syncPaint?.flush(false);
    if(!changed&&!result.changed&&wasPending===pending)return result;
    window.SengokuNationalInfrastructure?.refreshAccess?.();window.SengokuGosanke?.refreshAccess?.();window.SengokuTenkaBattle?.refreshAccess?.();
    if(selectedCastle==='edo'&&!isAdmin||selectedCastle===staffBaseId&&!isStaff&&!courtEstateHolding()||selectedCastle==='kagoshima'&&!isDeputy||selectedCastle==='sento_gosho'&&!isSento||selectedCastle==='muromachi_dono'&&!isSecondaryOperator)selectedCastle='';
    preserveInteraction($('#main'),render);
    if(activeModal==='new'){newStartCastle=isAdmin?'edo':isSecondaryOperator?'muromachi_dono':isStaff?staffBaseId:isSento?'sento_gosho':isDeputy?'kagoshima':['edo',staffBaseId,'kagoshima','sento_gosho','muromachi_dono'].includes(newStartCastle)?'':newStartCastle;preserveInteraction($('#modal-content'),drawNewGame);}else refreshActiveModal();
    return {...result,changed:true};
  }
  function applyCourtAccess(value,meta={}){
    const context=window.SengokuSocial?.getCourtContext?.(),valid=Boolean(value&&context?.user&&!context.pending&&!context.banned&&!syncAccess.rolePending&&context.playerId===meta.playerId&&context.epoch===meta.epoch&&context.privilegeEpoch===meta.privilegeEpoch&&context.accountEpoch===meta.accountEpoch);
    game.setCourtAccess?.({isCourtEmperor:valid&&value.isCourtEmperor===true,isCourtRegent:valid&&value.isCourtRegent===true});return{ok:valid};
  }
  function trustedCourtProtection(meta={}){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||'');
    return meta.source==='cloud'&&syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned&&Boolean(owner)&&meta.playerId===owner&&meta.entitlements?.courtProtected===true;
  }
  function applyCourtProtection(meta={}){const result=game.setCourtProtection?.(trustedCourtProtection(meta))||{ok:true,changed:false};if(result.changed)roleEpoch++;const owner=String(window.SengokuSocial?.getUser?.()?.id||'');if(meta.source==='cloud'&&owner&&meta.playerId===owner&&typeof meta.entitlements?.courtEstate==='boolean')window.SengokuCourtEstate?.updateAccess?.(meta.entitlements.courtEstate);return result;}
  function trustedSentoAccess(meta={},candidate=game){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||''),campaignId=candidate?.state?.walking?.campaignId;
    return meta.source==='cloud'&&syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned&&Boolean(owner)&&meta.playerId===owner&&Boolean(campaignId)&&meta.sentoGoshoCampaignId===campaignId&&meta.entitlements?.sentoGosho===true;
  }
  function trustedCloisteredAccess(meta={},candidate=game){return meta.pending!==true&&meta.isCloisteredEmperor===true&&meta.entitlements?.cloisteredEmperor===true&&trustedSentoAccess(meta,candidate);}
  function trustedCourtEstateProjection(meta={},candidate=game){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||''),campaignId=candidate?.state?.walking?.campaignId;
    if(meta.source!=='cloud'||!syncAccess.linked||syncAccess.rolePending||syncAccess.banned||!owner||meta.playerId!==owner||!campaignId||meta.courtEstateCampaignId!==campaignId)return undefined;
    return meta.courtEstateProjection??null;
  }
  function applyCourtEstateProjection(meta={}){
    const projection=trustedCourtEstateProjection(meta);if(projection===undefined)return{ok:false,ignored:true};
    const before=JSON.stringify([game.courtEstateEffects?.(),game.getWorldRuleEffects?.(),game.getMuromachiProductionMultiplier?.()]),result=game.setCourtEstateProjection?.(projection)||{ok:true,changed:false};
    if(result.ok&&result.changed){if(before!==JSON.stringify([game.courtEstateEffects?.(),game.getWorldRuleEffects?.(),game.getMuromachiProductionMultiplier?.()])){preserveInteraction($('#main'),render);refreshActiveModal();}queueWorldProgress();}return result;
  }
  function applyNationalInfrastructure(view,meta={}){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||''),context=window.SengokuSocial?.getExpansionContext?.();
    if(!owner||!syncAccess.linked||syncAccess.rolePending||syncAccess.banned||syncAccess.reason==='offline'&&!meta.source||meta.source&&meta.source!=='cloud'||meta.playerId&&String(meta.playerId)!==owner||context&&(context.pending||context.banned||String(context.playerId||context.user?.id||'')!==owner))return{ok:false,ignored:true};
    const previous=game.getNationalInfrastructureProjection?.(),before=JSON.stringify(game.nationalInfrastructureEffects?.()||{});
    const projection=view?{version:view.version,revision:view.revision,serverNow:view.serverNow,elapsedMs:view.elapsedMs,speed:view.speed,...(typeof view.running==='boolean'?{running:view.running}:{}),...(Array.isArray(view.clockEvents)?{clockEvents:view.clockEvents}:{}),...(Number.isSafeInteger(view.clockCoverageFrom)?{clockCoverageFrom:view.clockCoverageFrom}:{}),projects:view.projects}:null;
    const result=game.setNationalInfrastructureProjection?.(projection)||{ok:false};
    if(result.ok&&!result.ignored){
      const next=game.getNationalInfrastructureProjection?.(),changed=JSON.stringify(previous)!==JSON.stringify(next);
      if(changed&&(before!==JSON.stringify(game.nationalInfrastructureEffects?.()||{})||currentView==='map'&&previous?.revision!==next?.revision)){preserveInteraction($('#main'),render);refreshActiveModal();}
      if(changed)queueWorldProgress();
    }
    return result;
  }
  function trustedBranchAuthority(meta={},candidate=game){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||''),campaignId=candidate?.state?.walking?.campaignId;
    if(meta.source!=='cloud'||!syncAccess.linked||syncAccess.rolePending||syncAccess.banned||!owner||meta.playerId!==owner||!campaignId||meta.branchCampaignId!==campaignId)return null;
    return{resolvedElapsedMs:Number.isSafeInteger(meta.branchResolvedElapsedMs)&&meta.branchResolvedElapsedMs>=0?meta.branchResolvedElapsedMs:0};
  }
  function applyBranchAuthority(meta={}){const authority=trustedBranchAuthority(meta);return authority?(game.setBranchAuthority?.(authority)||{ok:true,changed:false}):{ok:false,ignored:true};}
  function trustedMaintenanceAuthority(meta={},candidate=game){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||''),authority=meta.maintenanceAuthority,campaignId=candidate?.state?.walking?.campaignId;
    if(meta.source!=='cloud'||!syncAccess.linked||syncAccess.rolePending||syncAccess.banned||!owner||meta.playerId!==owner||!authority||!campaignId||authority.campaignId!==campaignId)return null;
    return authority;
  }
  function applyMaintenanceAuthority(meta={}){
    const authority=trustedMaintenanceAuthority(meta);if(!authority)return{ok:false,ignored:true};
    const result=game.setMaintenanceAuthority?.(authority)||{ok:true,changed:false};
    if(result.ok&&result.changed){renderHeader(true);queueWorldProgress();}return result;
  }
  function setAdminAccess(value){const military=setRoleAccess.militaryProfile;return setRoleAccess({isAdmin:value===true,isStaff:game.isStaff===true,isDeputy:game.isDeputy===true,isSecondaryOperator:game.isSecondaryOperator===true,isNabeshima:game.isNabeshima===true,isMilitaryOfficer:game.isMilitaryOfficer===true,militaryRevision:military?.militaryRevision,militaryRank:military?.militaryRank,playerId:military?.id||'',source:'cloud'});}
  function applyStaffBase(base,meta={}){
    if(!game.isStaff||meta.roleEpoch!==undefined&&meta.roleEpoch!==roleEpoch)return {ok:false,message:'スタッフ権限が変わったため共同拠点の更新を取り消しました。'};
    const wasReady=staffBaseReady;
    if(!base){staffBaseReady=false;if(wasReady){preserveInteraction($('#main'),render);refreshActiveModal();}return {ok:true,changed:wasReady};}
    const result=game.applyStaffBase?.(base)||{ok:false,message:'スタッフ共同拠点を読み込めませんでした。'};
    staffBaseReady=result.ok===true;
    if(result.changed||wasReady!==staffBaseReady){preserveInteraction($('#main'),render);if(activeModal==='new')preserveInteraction($('#modal-content'),drawNewGame);else refreshActiveModal();refreshJobTimers();if(!result.displayOnly)queueWorldProgress();}
    return result;
  }
  let expulsionContext='';
  function applyExpulsion(value,meta={}){
    const owner=String(window.SengokuSocial?.getUser?.()?.id||'');
    if(meta.source!=='cloud'||!owner||meta.playerId!==owner||!syncAccess.linked||value?.pending!==true||!Number.isSafeInteger(value.revision)||value.revision<1)return{ok:false,message:'追放後の所属を確認できませんでした。'};
    const key=owner+':'+value.revision;if(expulsionContext===key&&startPending)return{ok:true,unchanged:true};
    try{
      if(!startPending)backupCurrentSave('operator-expulsion',true);
      localStorage.removeItem(saveKey);
      const admissionKey='sengoku-residency-admission-v1:'+encodeURIComponent(owner);let admission=null;try{admission=JSON.parse(localStorage.getItem(admissionKey)||'null');}catch(_){}
      if(admission?.playerId!==owner||admission.expulsionRevision!==value.revision)localStorage.removeItem(admissionKey);
      localStorage.removeItem('sengoku-residency-relocation-v1:'+encodeURIComponent(owner));
    }catch(error){return{ok:false,message:'追放前の進行を退避できませんでした。端末の保存領域を確認してください。'};}
    stopStrategy();roleEpoch++;interactionEpoch++;newGameGeneration++;importReadGeneration++;game.setCourtEstateProjection?.(null);game.setNationalInfrastructureProjection?.(null);
    expulsionContext=key;pendingRoleSave=null;startPending=true;saveEnabled=true;saveWarning='';worldCatchingUp=false;worldSettlementPending=false;
    newStartCastle='';newResidencyDirectory=null;newResidencyMode='lord';newResidencyError='';importedGame=importedScope=null;selectedCastle='';
    lastRealtime=performance.now();saveCounter=0;closeModal();render();window.SengokuWalking?.refreshAccess?.();window.SengokuStrategy?.refreshAccess?.();
    return{ok:true};
  }
  function applyCloudSave(snapshot,meta={}){
    try{
      const source=typeof snapshot==='string'?JSON.parse(snapshot):snapshot;
      const owner=String(window.SengokuSocial?.getUser?.()?.id||'');
      let infrastructureProjection=null;
      if(meta.source==='cloud'&&syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned&&owner&&meta.playerId===owner){
        const previous=game.getNationalInfrastructureProjection?.();infrastructureProjection=meta.infrastructureProjection||previous||null;
        if(previous&&infrastructureProjection&&(previous.revision>infrastructureProjection.revision||previous.revision===infrastructureProjection.revision&&previous.serverNow>infrastructureProjection.serverNow))infrastructureProjection=previous;
      }
      const military=window.SengokuBridge?.resolveMilitaryProfile?.({id:meta.playerId,isMilitaryOfficer:meta.isMilitaryOfficer,militaryRevision:meta.militaryRevision,militaryRank:meta.militaryRank},meta);
      const candidate=SengokuEngine.fromSave(JSON.stringify(source),roster,{isAdmin:meta.isAdmin===true,isStaff:meta.isStaff===true,isDeputy:meta.isDeputy===true,isSecondaryOperator:meta.isSecondaryOperator===true,isNabeshima:meta.isNabeshima===true&&trustedNabeshimaAccess(meta),isMilitaryOfficer:military?.isMilitaryOfficer===true,isSento:trustedSentoAccess(meta,{state:source?.state}),isCloisteredEmperor:trustedCloisteredAccess(meta,{state:source?.state}),isCourtProtected:trustedCourtProtection(meta),courtEstateProjection:trustedCourtEstateProjection(meta,{state:source?.state})??null,infrastructureProjection,staffBase:meta.staffBase||null,retainerSupport:syncAccess.linked?window.SengokuResidency?.support?.()||null:null});
      candidate.setBranchAuthority?.(trustedBranchAuthority(meta,candidate)||{resolvedElapsedMs:0});
      const maintenance=trustedMaintenanceAuthority(meta,candidate);if(maintenance){const result=candidate.setMaintenanceAuthority?.(maintenance);if(result?.ok===false)throw Error(result.message||'維持費の台帳を確認できませんでした。');}
      if(meta.backup===true)backupCurrentSave(meta.reason||'cloud',meta.backupRuntime===true);
      localStorage.setItem(saveKey,candidate.exportSave({compact:true}));
      const wasPending=startPending;window.SengokuBranches?.transferSelection?.(game,candidate);game=candidate;staffBaseReady=game.isStaff===true&&Boolean(game.getStaffBase?.());pendingRoleSave=null;syncAccess.rolePending=false;startPending=false;expulsionContext='';saveEnabled=true;saveWarning='';lastRealtime=performance.now();saveCounter=0;
      if(selectedCastle==='edo'&&!game.isAdmin||selectedCastle===staffBaseId&&!game.isStaff&&!courtEstateHolding())selectedCastle='';
      if(meta.reason==='initial'||meta.reason==='conflict')importedGame=null;
      if(wasPending&&activeModal==='new'||activeModal==='import'&&!importedGame)closeModal();
      preserveInteraction($('#main'),render);refreshActiveModal();
      if(activeModal==='battle')updateBattlePreview();
      if(meta.reason==='domain-recovery'&&!syncAccess.linked)retireLocalWalkingContext();else window.SengokuWalking?.refreshAccess?.();window.SengokuStrategy?.refreshAccess?.();
      if(meta.reason==='court-estate-authority')toast('京都御所の領地効果を最新の進行に同期しました。直前の進行は同期前バックアップに保存しています。');
      queueWorldProgress();return{ok:true};
    }catch(error){return{ok:false,message:'同期データを安全に保存できませんでした。端末の空き容量とセーブ形式を確認してください。'};}
  }
  function prepareRecoverySave(snapshot,meta={}){
    try{
      const military=window.SengokuBridge?.resolveMilitaryProfile?.({id:meta.playerId,isMilitaryOfficer:meta.isMilitaryOfficer,militaryRevision:meta.militaryRevision,militaryRank:meta.militaryRank},meta);
      const candidate=SengokuEngine.fromSave(typeof snapshot==='string'?snapshot:JSON.stringify(snapshot),roster,{isAdmin:meta.isAdmin===true,isStaff:meta.isStaff===true,isDeputy:meta.isDeputy===true,isSecondaryOperator:meta.isSecondaryOperator===true,isNabeshima:meta.isNabeshima===true&&trustedNabeshimaAccess(meta),isMilitaryOfficer:military?.isMilitaryOfficer===true,staffBase:meta.staffBase||null,retainerSupport:null});
      return{ok:true,save:JSON.parse(candidate.exportSave()),summary:{clan:candidate.state.clan,home:candidate.state.home,turn:candidate.state.turn,officers:candidate.state.officers.length}};
    }catch(error){return{ok:false,message:'ゲームの保存形式を確認できませんでした。戦国VSのセーブデータを選んでください。'};}
  }
  function applyRecoverySave(snapshot,meta={}){
    return applyCloudSave(snapshot,{source:meta.source,playerId:meta.playerId,militaryRevision:meta.militaryRevision,militaryRank:meta.militaryRank,isAdmin:meta.isAdmin===true,isStaff:meta.isStaff===true,isDeputy:meta.isDeputy===true,isSecondaryOperator:meta.isSecondaryOperator===true,isNabeshima:meta.isNabeshima===true&&trustedNabeshimaAccess(meta),isMilitaryOfficer:meta.isMilitaryOfficer===true,staffBase:meta.staffBase||null,backup:true,reason:'domain-recovery'});
  }
  function prepareNewRecoverySave(meta={}){
    if(meta.isAdmin!==true)return{ok:false,message:'新しい物語は、はじめに本拠の城を選択してください。'};
    const military=window.SengokuBridge?.resolveMilitaryProfile?.({id:meta.playerId,isMilitaryOfficer:meta.isMilitaryOfficer,militaryRevision:meta.militaryRevision,militaryRank:meta.militaryRank},meta);
    const candidate=new SengokuEngine({clan:meta.clan||state().clan,officers:roster,isAdmin:true,isMilitaryOfficer:military?.isMilitaryOfficer===true,startCastle:'edo'}),clock=confirmedWorldClock();
    if(clock)candidate.applyWorldClock(clock);
    return{ok:true,save:JSON.parse(candidate.exportSave()),summary:{clan:candidate.state.clan,home:candidate.state.home,turn:candidate.state.turn,officers:candidate.state.officers.length}};
  }
  function restoreAdminAssets(){
    if(!canMutate())return{ok:false,message:syncMessage()};
    if(!game.isAdmin)return{ok:false,message:'運営アカウントの認証が必要です。'};
    const before=JSON.parse(JSON.stringify(state())),result=game.restoreAdminAssets();
    if(!result.ok)return result;
    if(!save()){game.state=before;return{ok:false,message:'保存できなかったため、復元を取り消しました。'};}
    preserveInteraction($('#main'),render);refreshActiveModal();return result;
  }
  function restoreDeputyAssets(options={}){
    if(!canMutate())return{ok:false,message:syncMessage()};
    if(!saveEnabled)return{ok:false,message:'保存状態を確認してから復元してください。'};
    if(!game.isDeputy)return{ok:false,message:'サブ運営アカウントの認証が必要です。'};
    const before=JSON.parse(JSON.stringify(state())),result=game.restoreDeputyAssets({assignCommander:options.assignCommander===true});
    if(!result.ok){game.state=before;return result;}
    if(!save()){game.state=before;return{ok:false,message:'保存できなかったため、復元と配備を取り消しました。'};}
    preserveInteraction($('#main'),render);refreshActiveModal();return result;
  }
  window.SengokuBridge={openInsei:(options={})=>{closeModal();return window.SengokuGovernment?.open('insei',options);},openMuromachiTown:()=>go('town'),openMuromachiArmy:()=>go('field'),openMuromachi:()=>window.SengokuMuromachi?.open?.(),openMuromachiFacilities:()=>{closeModal();go('facilities');},openMuromachiAttack:()=>{closeModal();go('field');},playInterfaceSound:(type='tap')=>playNote(type),troopGarrisons:requestTroopGarrisons,getTroopGarrisonAccess,canShowRelocation,openRetirementRelocation,releaseSaveScope,releaseSaveAvailable,prepareReleaseSwitch,getMarches:()=>window.SengokuTravelUI?.snapshot()||{active:[],history:[]},openMarches:()=>window.SengokuTravelUI?.open(),primeProgress,confirmProtectionExit,requestExpansion,getExpansionAccess,prepareExpansionAccess,refreshCourtEstateSurfaces,openProgress:tab=>openExpansion('progress',tab),startMusic,syncMusic:()=>{if(window.SENGOKU_AT_TITLE===true){destroyHeroRoom();window.SengokuTenkaBattle?.close?.();}syncMusic();},setVoiceActive,applyMusicBroadcast,applyCloisteredMusic,openCourt,openCourtNobles,requestCourtNobles,openCourtNegotiations,requestCourtNegotiation,openAlliance:tab=>openExpansion('alliance',tab),applyCourtAccess,applyCourtProtection,applyNationalInfrastructure,getNationalInfrastructureProjection:()=>game.getNationalInfrastructureProjection?.()||null,nationalInfrastructureEffects:(castleId)=>game.nationalInfrastructureEffects?.(castleId)||{},infrastructureTravel:route=>game.infrastructureTravel?.(route)||route,applyCourtEstateProjection,getCourtEstateProjection:()=>game.getCourtEstateProjection?.()||null,courtEstateProjectionRequiresReplay:(projection,options)=>game.courtEstateProjectionRequiresReplay?.(projection,options)??true,applyBranchAuthority,applyMaintenanceAuthority,getMaintenanceAuthority:()=>game.getMaintenanceAuthority?.()||null,getEventAccess,eventBattle:requestEventBattle,refreshPremiumAppearance,getHints,followHint,openHintHelp,getEvaluation,showEvaluation,getStrategyAccess,previewStrategy,beginStrategy,stepStrategy,stopStrategy,getState:()=>state(),getLocalCommander,hasStarted:()=>!startPending,getSave:getGameSave,getStoredSave,beginUpkeepSync,toast,canReceiveGifts:()=>saveEnabled&&canMutate(),applyGift:applyDurableGift,getWalkingAccess,beginLocalWalkingSession:payload=>localWalkingOperation('begin',payload),applyLocalWalkingProgress:payload=>localWalkingOperation('progress',payload),endLocalWalkingSession:payload=>localWalkingOperation('end',payload),startWalkingSession:payload=>requestWalking('/walking/start',payload),claimWalkingSteps:payload=>requestWalking('/walking/claim',payload),spendableAssets,troopCapacity:()=>game.troopCapacity(),troopTransportCapacity,tradeRequest:requestTrade,guildTransfer:payload=>requestField('/guild/treasury/transfer',{method:'POST',data:payload}),openSettings:settingsModal,renderGameplay:render,refreshAffiliation:()=>{if(window.SENGOKU_AT_TITLE!==true){renderHeader();if(currentView==='town')preserveInteraction($('#main'),render);}},openStartSelection,openCastleAdmission:newGameModal,setSyncAccess,setRoleAccess,setAdminAccess,resolveMilitaryProfile,getRoleAccess:()=>({playerId:setRoleAccess.militaryProfile?.id||'',militaryRevision:setRoleAccess.militaryProfile?.militaryRevision||0,militaryRank:setRoleAccess.militaryProfile?.militaryRank||null,militaryRankName:setRoleAccess.militaryProfile?.militaryRankName||null,militaryRankLevel:setRoleAccess.militaryProfile?.militaryRankLevel||0,isAdmin:game.isAdmin===true,isStaff:game.isStaff===true,isDeputy:game.isDeputy===true,isSecondaryOperator:game.isSecondaryOperator===true,isNabeshima:game.isNabeshima===true,isMilitaryOfficer:game.isMilitaryOfficer===true,canAdminAll:game.canAdminAll===true,isSento:game.isSento===true,isCloisteredEmperor:game.isCloisteredEmperor===true,isCourtProtected:game.isCourtProtected===true,pending:syncAccess.rolePending===true,epoch:roleEpoch}),applyStaffBase,getStaffBase:()=>staffConstructionReady()?game.getStaffBase():null,applyExpulsion,applyCloudSave,prepareRecoverySave,prepareNewRecoverySave,applyRecoverySave,restoreAdminAssets,restoreDeputyAssets};
  let lastRealtime=performance.now(),saveCounter=0;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)window.SengokuDomainRecovery?.resetOperatorRecoveryGesture?.();lastRealtime=performance.now();if(document.hidden)save();else{refreshTownArt();window.SengokuWorldClock?.refresh();processWorldClock();if(currentView==='map')window.SengokuTerritoryOwners?.ensure?.();}});
  function announceTotsukaSword(){
    const sword=window.SengokuSocial?.getTotsukaSword?.(),playerId=window.SengokuSocial?.getUser?.()?.id;
    if(!sword||!playerId||window.SENGOKU_AT_TITLE===true)return;
    const key=JSON.stringify([playerId,sword.acquiredElapsedMs,sword.expiresElapsedMs]);
    if(key===lastTotsukaNotice)return;
    lastTotsukaNotice=key;
    toast('占領報酬「十束剣」を所持しています。一般兵士の威力が2倍になります。');
  }
  window.addEventListener('sengoku:totsuka-sword',announceTotsukaSword);
  announceTotsukaSword();
  window.addEventListener('pageshow',()=>refreshTownArt());
  window.addEventListener('pagehide',()=>save());
  function settleWorldCycle(){
    const sync=window.SengokuCloudSync;
    if(!syncAccess.linked||worldSettlementPending||Date.now()<worldSettlementRetryAt||!sync?.flush||!sync?.refresh)return;
    // This is the last pre-boundary save. Persist and flush it before the
    // authoritative server counts occupation and grants the single receipt.
    if(!save({allowClockCatchup:true})){worldSettlementRetryAt=Date.now()+5000;return;}
    const previousCycle=state().cycle?.index??Math.floor(state().turn/672);
    worldSettlementPending=true;refreshLiveControls();
    return (async()=>{
      try{
        const flushed=await sync.flush();if(!flushed?.ok)throw Error('区切り直前の進行を保存しています。通信回復後に報酬を確認します。');
        const refreshed=await sync.refresh({settleCycle:true});if(!refreshed?.ok||(state().cycle?.index??Math.floor(state().turn/672))<=previousCycle)throw Error('占領報酬を確認しています。通信回復後に同期を再開します。');
        worldSettlementRetryAt=0;
      }catch(error){worldSettlementRetryAt=Date.now()+5000;toast(error.message||'占領報酬を確認できませんでした。通信回復後に再試行します。',true);}
      finally{worldSettlementPending=false;refreshLiveControls();queueWorldProgress();}
    })();
  }
  function processWorldClock(allowStrategy=false){
    allowStrategy=allowStrategy===true;
    if(worldCatchupTimer!==null){clearTimeout(worldCatchupTimer);worldCatchupTimer=null;}
    if(document.hidden)return;
    const shared=window.SengokuWorldClock?.snapshot();if(!shared)return;
    const p=$('#month-progress');if(p&&shared.clock){const width=shared.clock.calendar.elapsed/60*100+'%';if(p.style.width!==width)p.style.width=width;}
    if(!shared.ready||!shared.clock||!canMutate(true,false,allowStrategy)){renderHeader(true);refreshLiveControls();window.SengokuStrategy?.refreshAccess?.();return;}
    const wasCatchingUp=worldCatchingUp,result=game.applyWorldClock(confirmedWorldClock(),{maxSeconds:600,deferCycleSettlement:syncAccess.linked});
    worldCatchingUp=Boolean(result.pending||game.getMaintenanceStatus?.()?.hasMore||game.getCourtEstateStatus?.()?.hasMore);
    const clockKey=`${shared.ready}:${shared.clock.running}:${shared.clock.speed}:${shared.clock.calendar.cycle}:${JSON.stringify(game.getWorldRuleEffects?.()||null)}`;
    const redraw=result.ok&&!result.pending&&!result.settlementRequired&&(wasCatchingUp||result.monthChanged||result.completed?.length||result.marchResults?.length||result.covertResults?.length||clockKey!==worldClockStatusKey);
    // Long resumes yield between bounded simulation slices. Refresh controls
    // on entry and completion, with occasional progress while replay continues.
    const paintAt=window.performance?.now?.()??Date.now(),lastPaint=processWorldClock.lastCatchupPaint;
    if(!redraw&&(!result.pending||!wasCatchingUp||lastPaint===undefined||paintAt<lastPaint||paintAt-lastPaint>=100)){renderHeader(true);refreshLiveControls();refreshJobTimers();processWorldClock.lastCatchupPaint=paintAt;}
    window.SengokuStrategy?.refreshAccess?.();
    if(!result.ok)return;
    const pendingNotice=processWorldClock.pendingNotice,events=[...(pendingNotice?.game===game?pendingNotice.events:[]),...(result.events||[])].slice(0,2);
    processWorldClock.pendingNotice={game,events};
    if(result.pending){worldCatchupTimer=setTimeout(processWorldClock,0);return;}
    if(result.settlementRequired){settleWorldCycle();return;}
    if(game.getMaintenanceStatus?.()?.hasMore||game.getCourtEstateStatus?.()?.hasMore){
      if(!maintenanceCatchupPending&&save({allowClockCatchup:true,allowStrategy})){maintenanceCatchupPending=true;Promise.resolve(window.SengokuCloudSync?.flush?.()).then(result=>result?.ok?window.SengokuCloudSync?.refresh?.():null).catch(()=>null).finally(()=>{maintenanceCatchupPending=false;queueWorldProgress();});}return;
    }
    const s=state(),count=$('#command-count'),pips=$('#command-pips');if(count&&count.textContent!==String(s.command))count.textContent=String(s.command);if(pips)patchHTML(pips,commandPips(s.command,game.commandMax()));
    if(activeModal==='battle')updateBattlePreview();
    if(redraw){worldClockStatusKey=clockKey;preserveInteraction($('#main'),render);refreshActiveModal();syncMusic();}
    processWorldClock.pendingNotice=null;if(events.length)toast(events.join(' / '));
    window.SengokuTravelUI?.refresh();
    if(result.changed){saveCounter++;if(saveCounter>=10||wasCatchingUp||result.migrated||result.monthChanged||result.completed?.length||result.marchResults?.length||result.covertResults?.length){saveCounter=0;save({allowStrategy});}}
  }
  navigator.serviceWorker?.addEventListener?.('message',event=>{if(event.data?.type==='sengoku-open-recap'){noticeDestination='recap';noticeRecapPending=true;openPendingRecap();}else if(event.data?.type==='sengoku-open-notification'&&['mail','letters','world','guild','friends','trade','admin','news','notifications','courtChat','courtAudiences','courtNegotiations','courtReaccession'].includes(event.data.destination)){noticeDestination=event.data.destination;noticeRecapPending=true;openPendingRecap();}});
  function applyRetainerSupport(support){
    const s=state(),before=s.retainerSupport;
    const next=syncAccess.linked&&!syncAccess.rolePending&&!syncAccess.banned&&!game.isAdmin&&!game.isSecondaryOperator&&!game.isStaff&&!game.isDeputy&&!game.isSento&&support?.castleId===(s.cycle?.home||s.home)?support:null;
    if(before?.castleId===next?.castleId&&before?.count===next?.count)return;
    if(next)s.retainerSupport={castleId:next.castleId,count:next.count};else delete s.retainerSupport;
    preserveInteraction($('#main'),render);refreshActiveModal();
  }
  window.SengokuResidency?.configure?.({getContext:()=>window.SengokuSocial?.getCourtContext?.()||{playerId:'',user:null},request:(...args)=>window.SengokuSocial.residencyRequest(...args),homeCastleId:()=>state().home,onSupport:applyRetainerSupport,onChoose:newGameModal,onMessage:toast,onChange:change=>{if(change.before&&(change.before.role!==change.self?.role||change.before.castleId!==change.self?.castleId||change.before.lordEpoch!==change.self?.lordEpoch))stopStrategy();refreshPremiumAppearance();}});
  window.SengokuTerritoryOwners?.configure?.({getContext:()=>window.SengokuSocial?.getCourtContext?.()||{},loadDirectory:options=>window.SengokuResidency.loadDirectory(options),requestField:(route,options)=>window.SengokuSocial.fieldRequest(route,{...options,auth:Boolean(window.SengokuSocial.getUser?.()),background:true}),onChange:refreshTerritoryOwnerSurfaces});
  setInterval(()=>{if(!document.hidden&&currentView==='map')window.SengokuTerritoryOwners?.ensure?.();},30000);
  configureTravel();configureProgress();configureRewards();window.SengokuRewards?.subscribe?.(refreshRewardsSurfaces);setInterval(()=>{if(!document.hidden){primeProgress();window.SengokuRewards?.prime?.();}},10000);
  setInterval(()=>{refreshTownArt();processWorldClock();},1000);
  // Apply a new clock sample before repainting controls. The mutation guards
  // remain synchronous, without a disabled/enabled flash on every clock poll.
  render();refreshJobTimers();save();window.SengokuWorldClock?.subscribe(()=>{queueWorldProgress();});window.SengokuWorldClock?.start().then(processWorldClock);
})();
