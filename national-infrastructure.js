/* 天下普請: public regional works, paid through the authoritative save bridge. */
(function (global) {
  'use strict';
  const ASSETS = {gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材',magatama:'勾玉'};
  const TABS = [['recommended','おすすめ'],['catalog','設備一覧'],['built','建設・維持'],['history','全国の記録']];
  const ROUTE = '/infrastructure', MAX_SELECTION = 3, DAY = 86400000;
  const DEFINITIVE = new Set(['INFRASTRUCTURE_EDO_REQUIRED','INFRASTRUCTURE_CHANGED','INFRASTRUCTURE_BUILDING','INFRASTRUCTURE_MAX_LEVEL','INFRASTRUCTURE_NOT_BUILT','INFRASTRUCTURE_MAINTENANCE_LIMIT','INFRASTRUCTURE_SHORTAGE','INFRASTRUCTURE_LIMIT','LEASE_REQUIRED','REVISION_CONFLICT','INFRA_REQUIRED','INFRA_FORBIDDEN','INFRA_MANAGER_REQUIRED','INFRA_REVISION','INFRA_CHANGED','INFRA_SHORTAGE','INFRA_CONSTRUCTION_PENDING','INFRA_BUILDING','INFRA_MAX_LEVEL','INFRA_NOT_BUILT','INFRA_MAINTENANCE_LIMIT','INFRA_INVALID_REGION','INFRA_INVALID_FACILITY','INFRA_INVALID_ACTION','REQUEST_ID_REUSED','INVALID_INPUT']);
  const model = () => global.SengokuInfrastructure;
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const integer = (v, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= 0 && v <= max;
  const identifier = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(v);
  const validRegion = region => model()?.REGIONS?.includes(region) === true;
  const validFacility = value => identifier(value) && Boolean(model()?.facility?.(value));
  const validTime = value => integer(value) && Number.isFinite(new Date(value).getTime());
  const listOfFacilities = value => Array.isArray(value) && value.length > 0 && value.length <= MAX_SELECTION && value.every(validFacility) && new Set(value).size === value.length;
  const now = () => global.performance?.now?.() ?? Date.now();
  const context = () => global.SengokuBridge?.getExpansionAccess?.() || global.SengokuSocial?.getExpansionContext?.() || {};
  const stampOf = c => JSON.stringify([c.playerId || '',c.epoch ?? null,c.accountEpoch ?? null,c.privilegeEpoch ?? null,Boolean(c.user),Boolean(c.user?.isAdmin),Boolean(c.pending),Boolean(c.banned),Boolean(c.user?.isBanned)]);
  const allowed = c => identifier(c.playerId) && c.user?.id === c.playerId && !c.pending && !c.banned && !c.user.isBanned;
  const writable = c => allowed(c) && c.writable !== false && c.gameWritable !== false && c.connected !== false;
  const compactNumber = value => new Intl.NumberFormat('ja-JP',{notation:Math.abs(value) >= 10000?'compact':'standard',maximumFractionDigits:1}).format(Number(value) || 0);
  const clockLabel = value => new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
  function cleanAssets(value, max = 100000000) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !Object.hasOwn(ASSETS,key) || !integer(value[key],max))) return null;
    return Object.fromEntries(Object.keys(ASSETS).filter(key => Object.hasOwn(value,key)).map(key => [key,value[key]]));
  }
  function cleanProject(value) {
    if (!value || !cleanAssets(value.investment,Number.MAX_SAFE_INTEGER) || !integer(value.renown)) return null;
    return model().normalizeProject(value);
  }
  function cleanReceipt(value) {
    if (!value || !identifier(value.id) || !['build','renew'].includes(value.action) || !validRegion(value.region) || !listOfFacilities(value.facilityIds) || !cleanAssets(value.cost) || !validTime(value.at) || value.action === 'renew' && ![1,3,7].includes(value.days)) return null;
    return {id:value.id,action:value.action,region:value.region,facilityIds:[...value.facilityIds],cost:cleanAssets(value.cost),at:value.at,...(value.action === 'renew'?{days:value.days}:{}),...(typeof value.name === 'string'?{name:value.name.slice(0,160)}:{})};
  }
  function cleanData(value) {
    if (!model() || !value || value.version !== 1 || !integer(value.revision) || !validTime(value.serverNow) || typeof value.canManage !== 'boolean' || !Array.isArray(value.projects) || value.projects.length > model().REGIONS.length * model().FACILITIES.length || !Array.isArray(value.history) || value.history.length > 50 || value.canManage && !cleanAssets(value.resources)) return null;
    const projects = value.projects.map(cleanProject), history = value.history.map(cleanReceipt);
    if (projects.some(row => !row) || history.some(row => !row) || new Set(projects.map(row => row.region + ':' + row.facilityId)).size !== projects.length || new Set(history.map(row => row.id)).size !== history.length) return null;
    if (value.running!==undefined&&typeof value.running!=='boolean'||value.clockCoverageFrom!==undefined&&(!integer(value.clockCoverageFrom)||value.clockCoverageFrom>value.serverNow)||value.clockEvents!==undefined&&(!Array.isArray(value.clockEvents)||value.clockEvents.length>1024||value.clockEvents.some((event,index,events)=>!event||typeof event!=='object'||!integer(event.realMs)||event.realMs>value.serverNow||!integer(event.elapsedMs)||typeof event.running!=='boolean'||![1,2,4].includes(event.speed)||index>0&&(event.realMs<=events[index-1].realMs||event.elapsedMs<events[index-1].elapsedMs)))) return null;
    return {version:1,revision:value.revision,serverNow:value.serverNow,...(integer(value.elapsedMs)?{elapsedMs:value.elapsedMs}:{}),...(typeof value.speed==='number' && Number.isFinite(value.speed) && value.speed>0 && value.speed<=60?{speed:value.speed}:{}),...(typeof value.running==='boolean'?{running:value.running}:{}),...(Array.isArray(value.clockEvents)?{clockEvents:value.clockEvents.map(event=>({realMs:event.realMs,elapsedMs:event.elapsedMs,running:event.running,speed:event.speed}))}:{}),...(integer(value.clockCoverageFrom)?{clockCoverageFrom:value.clockCoverageFrom}:{}),canManage:value.canManage,resources:value.canManage?cleanAssets(value.resources):null,projects,history};
  }
  const pendingKey = owner => 'sengoku-infrastructure-pending-v1:' + encodeURIComponent(owner);
  function cleanPending(value) {
    if (!value || !['build','renew'].includes(value.action) || !validRegion(value.region) || !listOfFacilities(value.facilityIds) || !integer(value.infrastructureRevision) || !identifier(value.requestId) || value.action === 'renew' && ![1,3,7].includes(value.days)) return null;
    return {action:value.action,region:value.region,facilityIds:[...value.facilityIds],infrastructureRevision:value.infrastructureRevision,requestId:value.requestId,...(value.action === 'renew'?{days:value.days}:{})};
  }
  const readPending = owner => {try{return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(owner)) || 'null'));}catch(_){return null;}};
  let dialog = null, focus = null, data = null, busy = false, error = '', message = '', pending = null, confirmation = null, identityKey = '', ownerId = '', generation = 0, receivedAt = 0, readFlight = null, timer = null, nextPoll = 0, nextBoundary = Infinity;
  let region = '', tab = 'recommended', query = '', category = 'all', stateFilter = 'all', days = 1, selected = new Set(), renderedHTML = '', renderedView = '', lastWritable = null, calculationFrame = null;
  const serverTime = () => calculationFrame?.at ?? Math.floor(data ? data.serverNow + Math.max(0,now() - receivedAt) : Date.now());
  function localRegion() {
    const home = global.SengokuBridge?.getState?.()?.home;
    const current = global.SENGOKU_DATA?.castles?.find(item => item.id === home)?.region;
    return validRegion(current)?current:model()?.REGIONS?.[0] || '';
  }
  function identity() {
    const c = context(), stamp = stampOf(c);
    if (stamp !== identityKey) {
      identityKey = stamp; ownerId = String(c.playerId || ''); generation++; readFlight = null; data = null; busy = false; error = ''; message = ''; confirmation = null; region = localRegion(); tab = 'recommended'; query = ''; category = 'all'; stateFilter = 'all'; selected.clear(); nextBoundary = Infinity; nextPoll = 0; pending = allowed(c)?readPending(ownerId):null;
      if (dialog) close();
    }
    return c;
  }
  const isCurrent = (stamp, gen) => {const c=identity();return allowed(c) && stamp === identityKey && gen === generation;};
  const canManage = () => Boolean(data?.canManage && context().user?.isAdmin === true);
  const canAct = () => canManage() && writable(context()) && !busy && !pending;
  const projectFor = (facilityId, targetRegion = region) => (calculationFrame?calculationFrame.projects.get(targetRegion+':'+facilityId):data?.projects.find(project => project.region === targetRegion && project.facilityId === facilityId)) || {region:targetRegion,facilityId,level:0,targetLevel:0,startedAt:0,completesAt:0,maintenanceUntil:0,investment:{},renown:0};
  function projectView(project, at = serverTime()) {
    const key=project.region+':'+project.facilityId;
    if(calculationFrame?.views.has(key))return calculationFrame.views.get(key);
    const view=model().projectView(project,at) || {...project,effectiveLevel:0,activeLevel:0,status:'empty',active:false,building:false,progress:0,remainingMs:0,needsMaintenance:false};
    calculationFrame?.views.set(key,view);return view;
  }
  const viewFor = (facilityId, targetRegion = region) => projectView(projectFor(facilityId,targetRegion));
  function effectsFor(targetRegion) {
    if(calculationFrame?.effects.has(targetRegion))return calculationFrame.effects.get(targetRegion);
    const effects=model().regionalEffects(data?.projects || [],targetRegion,serverTime());
    calculationFrame?.effects.set(targetRegion,effects);return effects;
  }
  const describe = effects => model().describeEffects(effects) || [];
  const effectiveLevel = view => view?.effectiveLevel ?? view?.level ?? 0;
  function setBoundary() {
    const current = serverTime(); nextBoundary = Infinity;
    for (const project of data?.projects || []) for (const at of [project.completesAt,project.maintenanceUntil]) if (at > current && at < nextBoundary) nextBoundary = at;
  }
  function adopt(view) {
    data = view; receivedAt = now(); nextPoll = now() + 10000; setBoundary();
    global.SengokuBridge?.applyNationalInfrastructure?.(copy(view));
  }
  function clearPending(record) {
    if (readPending(ownerId)?.requestId === record.requestId) try {global.localStorage?.removeItem(pendingKey(ownerId));}catch(_){}
    pending = null;
  }
  function amountLabel(values) {
    return Object.entries(ASSETS).filter(([key]) => values?.[key] > 0).map(([key,label]) => label + ' ' + values[key].toLocaleString('ja-JP')).join('・') || 'なし';
  }
  function assetMarkup(values, {zero=false,balance=null}={}) {
    const rows = Object.entries(ASSETS).filter(([key]) => zero && Object.hasOwn(values || {},key) || values?.[key] > 0);
    return rows.length?`<span class="infra-assets">${rows.map(([key,label]) => `<span class="infra-asset infra-asset-${key}${balance && (values[key] || 0) > (balance[key] || 0)?' is-short':''}"><span>${label}</span><b>${Number(values[key] || 0).toLocaleString('ja-JP')}</b></span>`).join('')}</span>`:'<span class="infra-muted">なし</span>';
  }
  function effectMarkup(effects) {
    const items = describe(effects).filter(item => item.value > 0);
    return `<div class="infra-effects">${items.length?items.map(item => `<span class="infra-effect">${esc(item.label || item.name || item.key)}</span>`).join(''):'<span class="infra-effect is-muted">稼働中の設備はまだありません</span>'}</div>`;
  }
  function remainingLabel(ms) {
    if (ms <= 0) return 'まもなく反映';
    if (ms >= DAY) return Math.ceil(ms / DAY) + '日';
    if (ms >= 3600000) return Math.ceil(ms / 3600000) + '時間';
    return Math.max(1,Math.ceil(ms / 60000)) + '分';
  }
  function counts(targetRegion = null) {
    const rows = (data?.projects || []).filter(project => !targetRegion || project.region === targetRegion), views = rows.map(project => projectView(project));
    return {built:views.filter(view => effectiveLevel(view) > 0).length,active:views.filter(view => view.active).length,building:views.filter(view => view.status === 'building').length,paused:views.filter(view => view.status === 'paused').length,renown:rows.reduce((sum,row)=>sum+row.renown,0)};
  }
  function totalInvestment() {
    const total = {};
    for (const project of data?.projects || []) for (const [key,value] of Object.entries(project.investment)) total[key] = Math.min(Number.MAX_SAFE_INTEGER,(total[key] || 0) + value);
    return total;
  }
  function quote(action, facilityIds, options = {}) {
    const targetRegion = options.region || region, period = options.days || days;
    if (!data || !validRegion(targetRegion) || !listOfFacilities(facilityIds)) return {ok:false,message:'設備を1〜3種類選んでください。'};
    const current = serverTime(), effects = effectsFor(targetRegion), cost = {}, items = [];
    for (const facilityId of facilityIds) {
      const facility = model().facility(facilityId), project = projectFor(facilityId,targetRegion), view = projectView(project,current), level = action === 'renew'?Math.max(effectiveLevel(view),project.targetLevel || 0):effectiveLevel(view);
      if (action === 'build' && view.status === 'building') return {ok:false,message:facility.name + 'は工事中です。完成後に増築できます。'};
      if (action === 'renew' && !level) return {ok:false,message:facility.name + 'の着工後に維持期間を延長できます。'};
      if (action === 'renew' && Math.max(current,project.maintenanceUntil) + period * DAY > Math.max(current,project.completesAt || 0) + 31 * DAY) return {ok:false,message:facility.name + 'の維持期間は31日先までです。'};
      const item = action === 'build'?model().buildQuote(facilityId,level,effects):model().maintenanceQuote(facilityId,level,period);
      if (!item?.ok) return {ok:false,message:item?.message || 'この設備には現在投資できません。'};
      items.push({...item,facilityId,name:facility.name,level,targetLevel:item.targetLevel ?? level,building:view.building,maintenanceUntil:action === 'renew'?Math.max(current,project.maintenanceUntil) + period * DAY:Math.max(project.maintenanceUntil,current + item.durationMs) + DAY});
      for (const [key,value] of Object.entries(item.cost)) cost[key] = (cost[key] || 0) + value;
    }
    const affordable = data.resources && Object.entries(cost).every(([key,value]) => value <= (data.resources[key] || 0));
    return {ok:true,action,region:targetRegion,facilityIds:[...facilityIds],days:period,items,cost,affordable:Boolean(affordable),durationMs:Math.max(...items.map(item=>item.durationMs || 0)),message:affordable?'':'必要な資源が足りません。設備を減らすか、備蓄を確認してください。'};
  }
  function summaryMarkup() {
    const all = counts(), invested = totalInvestment(), total = Object.values(invested).reduce((sum,value)=>sum+value,0);
    return `<section class="infra-summary" aria-label="全国の普請状況"><div class="infra-stat"><span>完成した設備</span><strong>${all.built}</strong><small>全国${model().REGIONS.length}地域</small></div><div class="infra-stat"><span>稼働中</span><strong>${all.active}</strong><small>各地域で効果を共有</small></div><div class="infra-stat"><span>工事中</span><strong>${all.building}</strong><small>完成後に効果を適用</small></div><div class="infra-stat"><span>累計の資源投入</span><strong>${esc(compactNumber(total))}</strong><small>金銭・資材などの合計</small></div></section>`;
  }
  function regionMarkup() {
    const current = counts(region);
    return `<section class="infra-region-panel"><label class="infra-field" for="infra-region">地域を選ぶ<select id="infra-region" data-infra-field="region">${model().REGIONS.map(name => `<option value="${esc(name)}"${name === region?' selected':''}>${esc(name)}</option>`).join('')}</select></label><div class="infra-region-copy"><h3>${esc(region)}の設備</h3><p>稼働 ${current.active}・工事中 ${current.building}・維持待ち ${current.paused}</p>${effectMarkup(effectsFor(region))}</div></section>`;
  }
  function selectedControls(action = 'build') {
    if (!canManage() || !selected.size) return '';
    const chosen = [...selected], plan = quote(action,chosen,{days});
    return `<section class="infra-selection" aria-label="選択した設備"><div><p><strong>${chosen.length}種類を選択</strong> / ${MAX_SELECTION}種類まで</p>${plan.ok?assetMarkup(plan.cost,{balance:data.resources}):`<p class="infra-warn">${esc(plan.message)}</p>`}</div><div class="infra-selection-actions"><button class="button" data-infra="clear-selection"${busy || pending?' disabled':''}>選び直す</button><button class="button gold" data-infra="review-selection" data-action="${action}"${!canAct() || !plan.ok?' disabled':''}>費用を確認</button></div></section>`;
  }
  function statusLabel(view) {
    if (view.status === 'building') return '工事中';
    if (view.active) return '稼働中';
    if (effectiveLevel(view)) return '維持待ち';
    return '未整備';
  }
  function facilityCard(facility, maintenance = false) {
    const view = viewFor(facility.id), project = projectFor(facility.id), level = effectiveLevel(view), action = maintenance?'renew':'build', review = quote(action,[facility.id],{days});
    const selectedNow = selected.has(facility.id), selectable = canAct() && review.ok && (selectedNow || selected.size < MAX_SELECTION);
    const nextEffects = describe(facility.effects).map(item=>item.label || item.name).join('・');
    let meta = '';
    if (view.status === 'building') meta += `<span>Lv.${project.targetLevel}まで <b data-infra-deadline="${project.completesAt}">${remainingLabel(project.completesAt-serverTime())}</b></span><progress value="${Math.max(0,Math.min(100,Number(view.progress) * (Number(view.progress)<=1?100:1)))}" max="100" aria-label="${esc(facility.name)}の工事進捗"></progress>`;
    if (level && project.maintenanceUntil > serverTime()) meta += `<span>維持期限 ${esc(clockLabel(project.maintenanceUntil))}（日本時間）</span>`;
    else if (level) meta += '<span>維持費を支払うと効果を再開します。</span>';
    if (!level && view.status !== 'building') meta += '<span>完成から24時間の維持を含みます。</span>';
    const operationLabel = selectedNow?'選択済み':maintenance?'維持する':level?'増築する':'建てる';
    return `<article class="infra-card ${selectedNow?'is-selected ':''}is-${view.active?'operating':view.status}" data-stable-key="facility:${esc(region)}:${facility.id}" data-infra-facility="${facility.id}"><div class="infra-card-heading"><h3>${esc(facility.name)}</h3><span class="infra-badge is-${view.active?'operating':view.status}">${statusLabel(view)}${level?' · Lv.'+level:''}</span></div><p>${esc(facility.description)}</p>${nextEffects?`<p class="infra-card-effect">1レベルの効果：${esc(nextEffects)}</p>`:''}<div class="infra-card-meta">${meta}</div>${canManage()?`<div class="infra-card-footer">${review.ok?assetMarkup(review.cost,{balance:data.resources}):`<span class="infra-muted">${esc(review.message)}</span>`}<button class="button ${selectedNow || selectable?'gold':''}" data-infra="select" data-target="${facility.id}" data-action="${action}" aria-pressed="${selectedNow}"${!selectable?' disabled':''}>${operationLabel}</button></div>`:''}</article>`;
  }
  function recommendedMarkup() {
    const plans = Array.isArray(model().STARTER_PLANS)?model().STARTER_PLANS:[];
    return `<p class="infra-intro">地域を選び、目的に合う事業から始めましょう。最大3種類をまとめて着工でき、支払い前に費用と残高を確認できます。</p><div class="infra-grid">${plans.map(plan=>{
      const ids=(plan.facilityIds || plan.facilities || []).filter(validFacility), usable=ids.filter(id=>viewFor(id).status !== 'building' && effectiveLevel(viewFor(id)) < model().MAX_LEVEL), review=usable.length?quote('build',usable):null;
      return `<article class="infra-card infra-plan" data-stable-key="plan:${esc(plan.id)}"><p class="infra-plan-kicker">${esc(plan.subtitle || 'おすすめの一括普請')}</p><h3>${esc(plan.name)}</h3><p>${esc(plan.description || '')}</p><ul class="infra-plan-members">${ids.map(id=>`<li>${esc(model().facility(id).name)}</li>`).join('')}</ul>${review?.ok?assetMarkup(review.cost,{balance:canManage()?data.resources:null}):'<p class="infra-muted">この事業の設備は工事中、または最大レベルです。</p>'}<div class="infra-card-footer"><button class="button ${canManage()?'gold':''}" data-infra="plan" data-plan="${esc(plan.id)}"${canManage() && (!canAct() || !review?.ok)?' disabled':''}>${canManage()?'事業の費用を確認':'設備を詳しく見る'}</button></div></article>`;
    }).join('')}</div><p class="infra-footnote">${canManage()?'建設・増築には資源を使います。維持費は1日・3日・7日から前払いでき、期限が切れても設備とレベルは残ります。':'建設費と維持費は江戸城が負担します。所属や同盟に関係なく、該当地域の稼働中の設備から効果を受けられます。'}</p>`;
  }
  function filtersMarkup() {
    return `<div class="infra-filters"><label class="infra-field" for="infra-search">設備を探す<input id="infra-search" data-infra-field="query" type="search" maxlength="80" value="${esc(query)}" placeholder="街道・港・訓練など"></label><label class="infra-field" for="infra-category">分野<select id="infra-category" data-infra-field="category"><option value="all"${category === 'all'?' selected':''}>すべての分野</option>${model().CATEGORIES.map(item=>`<option value="${esc(item.id)}"${item.id === category?' selected':''}>${esc(item.name)}</option>`).join('')}</select></label><label class="infra-field" for="infra-filter">整備状況<select id="infra-filter" data-infra-field="state"><option value="all"${stateFilter === 'all'?' selected':''}>すべて</option><option value="empty"${stateFilter === 'empty'?' selected':''}>未整備</option><option value="active"${stateFilter === 'active'?' selected':''}>稼働中</option><option value="building"${stateFilter === 'building'?' selected':''}>工事中</option><option value="paused"${stateFilter === 'paused'?' selected':''}>維持待ち</option></select></label></div>`;
  }
  function catalogMarkup() {
    const needle=query.trim().toLocaleLowerCase('ja-JP'), rows=model().FACILITIES.filter(item=>(category === 'all' || item.category === category) && (!needle || (item.name+' '+item.description).toLocaleLowerCase('ja-JP').includes(needle)) && (stateFilter === 'all' || viewFor(item.id).status === stateFilter));
    return `${filtersMarkup()}<p class="infra-count">${rows.length} / ${model().FACILITIES.length}種類${canManage()?' · 一度に3種類まで選べます':''}</p>${rows.length?`<div class="infra-grid">${rows.map(item=>facilityCard(item)).join('')}</div>`:'<div class="infra-empty"><h3>該当する設備がありません</h3><p>設備名や分野を変えて探してください。</p><button class="button" data-infra="reset-filters">検索条件を戻す</button></div>'}${selectedControls()}`;
  }
  function builtMarkup() {
    const rows=model().FACILITIES.filter(item=>{const view=viewFor(item.id);return effectiveLevel(view)>0 || view.status === 'building';});
    return `${canManage()?`<section class="infra-maintenance-tools"><label class="infra-field" for="infra-days">維持する期間<select id="infra-days" data-infra-field="days">${[1,3,7].map(value=>`<option value="${value}"${days === value?' selected':''}>${value}日分を前払い</option>`).join('')}</select></label><p>期限が切れた設備も、維持費を支払うと再稼働します。維持期間は31日先まで延長できます。</p></section>`:'<p class="infra-intro">この地域に建設された設備です。工事完了と維持期限に合わせて、効果が切り替わります。</p>'}${rows.length?`<div class="infra-grid">${rows.map(item=>facilityCard(item,true)).join('')}</div>`:'<div class="infra-empty"><h3>この地域の普請を始めましょう</h3><p>設備が完成すると、ここで稼働状況と維持期限を確認できます。</p><button class="button gold" data-infra="tab" data-tab="recommended">おすすめ事業を見る</button></div>'}${selectedControls('renew')}`;
  }
  function historyMarkup() {
    const invested=totalInvestment();
    return `<h3>全国の整備状況</h3><div class="infra-region-grid">${model().REGIONS.map(name=>{const n=counts(name);return `<section class="infra-region-tile${name === region?' is-current':''}" data-stable-key="region:${esc(name)}"><h3>${esc(name)}</h3><p>稼働 ${n.active}・工事 ${n.building}・維持待ち ${n.paused}</p><button class="button" data-infra="region" data-region="${esc(name)}">この地域を見る</button></section>`;}).join('')}</div><details class="infra-balance"><summary>全国への累計投入資源</summary>${assetMarkup(invested)}</details><h3>最近の普請</h3>${data.history.length?`<ol class="infra-history">${data.history.map(item=>`<li data-stable-key="receipt:${esc(item.id)}"><div class="infra-history-heading"><strong>${esc(item.region)} · ${item.action === 'build'?'建設・増築':item.days+'日分の維持'}</strong><time datetime="${new Date(item.at).toISOString()}">${esc(clockLabel(item.at))}（日本時間）</time></div><p>${item.facilityIds.map(id=>esc(model().facility(id).name)).join('・')}</p>${assetMarkup(item.cost)}</li>`).join('')}</ol>`:'<div class="infra-empty"><p>最初の普請を行うと、実際に使った資源と設備の記録が残ります。</p></div>'}`;
  }
  function confirmationMarkup() {
    if (!confirmation) return '';
    const review=confirmation.review, after=Object.fromEntries(Object.keys(ASSETS).filter(key=>data.resources && Object.hasOwn(data.resources,key)).map(key=>[key,Math.max(0,data.resources[key]-(review.cost[key] || 0))]));
    return `<section class="infra-confirm" aria-labelledby="infra-confirm-title"><h3 id="infra-confirm-title" tabindex="-1">${review.action === 'build'?'この内容で普請を始めますか？':'維持期間を延長しますか？'}</h3><p><strong>${esc(review.region)}</strong> · ${review.items.length}種類${review.action === 'renew'?' · '+review.days+'日分の維持':''}</p><ul>${review.items.map(item=>`<li>${esc(item.name)}${review.action === 'build'?'：Lv.'+item.level+' から Lv.'+item.targetLevel:'：Lv.'+item.level}</li>`).join('')}</ul><div class="infra-review-grid"><div class="infra-review-cell"><strong>今回使う資源</strong>${assetMarkup(review.cost,{balance:data.resources})}</div><div class="infra-review-cell"><strong>支払い後の残高</strong>${assetMarkup(after,{zero:true})}</div></div><p>${review.action === 'build'?'完成まで最長 '+remainingLabel(review.durationMs)+'。完成後24時間の維持費を含みます。':'現在の維持期限、または現在時刻から、選んだ日数分を延長します。'}</p>${review.action === 'renew' && review.items.some(item=>item.building)?'<p>工事中の設備は、完成予定のレベルで維持費を計算します。</p>':''}${!review.affordable?`<p class="infra-warn">${esc(review.message)}</p>`:''}<div class="infra-confirm-actions"><button class="button" data-infra="cancel"${busy?' disabled':''}>戻る</button><button class="button gold" data-infra="confirm"${!canAct() || !review.affordable?' disabled':''}>${review.action === 'build'?'資源を使って着工':'維持費を支払う'}</button></div></section>`;
  }
  function render() {
    if (!dialog) return;
    const host=dialog,c=context(),stamp=identityKey,gen=generation,body=host.querySelector('.infra-content');
    const view=JSON.stringify([stamp,tab,region,canManage()]);
    if (global.SengokuInteractionGuard?.defer?.(host,render,{force:!host.open || renderedView !== view || lastWritable === true && !writable(c),current:()=>dialog===host && host.open && identityKey===stamp && generation===gen && stampOf(context())===stamp})) return;
    let content='';
    calculationFrame={at:serverTime(),projects:new Map((data?.projects || []).map(project=>[project.region+':'+project.facilityId,project])),views:new Map(),effects:new Map()};
    try {
    content=`<p class="infra-status${error?' is-error':''}" role="${error?'alert':'status'}">${esc(error || message)}</p>`;
    if (pending) content+=`<section class="infra-pending"><p>前の普請の結果を確認しています。結果が確定するまで、次の支払いは行いません。</p><button class="button gold" data-infra="retry"${busy || !writable(c)?' disabled':''}>前の操作結果を確認</button></section>`;
    if (!data) content+=`<div class="infra-empty"><h3>${busy?'全国の設備を確認しています':'全国の設備を読み込む'}</h3><p>各地域の工事と稼働状況を確認します。</p></div>`;
    else {
      if (canManage() && !writable(c)) content+=`<p class="infra-readonly">${esc(c.reason || 'この端末の同期を確認してから、普請を続けてください。現在は閲覧できます。')}</p>`;
      content+=summaryMarkup()+regionMarkup();
      if (canManage()) content+=`<details class="infra-balance"><summary>江戸城の備蓄を確認</summary>${assetMarkup(data.resources,{zero:true})}</details>`;
      content+=confirmationMarkup();
      content+=`<nav class="infra-tabs" aria-label="天下普請の項目">${TABS.map(([key,label])=>`<button class="button${tab===key?' is-active':''}" data-infra="tab" data-tab="${key}" data-stable-key="tab:${key}" aria-current="${tab===key?'page':'false'}">${label}</button>`).join('')}</nav><section class="infra-tab-content" aria-label="${TABS.find(item=>item[0]===tab)?.[1] || ''}">${tab==='catalog'?catalogMarkup():tab==='built'?builtMarkup():tab==='history'?historyMarkup():recommendedMarkup()}</section>`;
    }
    } finally {calculationFrame=null;}
    if (renderedHTML !== content) {
      if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(body,content,{key:stamp});
      else {const top=body.scrollTop;body.innerHTML=content;body.scrollTop=top;}
      renderedHTML=content;
    }
    host.querySelector('[data-infra="reload"]').disabled=busy; lastWritable=writable(c); renderedView=view;
  }
  async function request(route, options = {method:'GET'}) {
    if (global.SengokuBridge?.requestExpansion) return global.SengokuBridge.requestExpansion(route,options);
    if (options.method === 'POST') throw Error('進行の同期を確認してから、普請をやり直してください。');
    return global.SengokuSocial.expansionRequest(route,options);
  }
  async function load({background=false}={}) {
    const c=identity(); if (!allowed(c) || busy) return false;
    if (readFlight) {if(!background){busy=true;error='';render();}return readFlight.promise;}
    const stamp=identityKey,gen=generation,flight={promise:null},valid=()=>isCurrent(stamp,gen) && readFlight===flight;
    readFlight=flight;
    if (!background || !data) {busy=true;error='';render();}
    flight.promise=(async()=>{
      try {
        if (!background && writable(c)) {const flushed=await global.SengokuCloudSync?.flush?.();if(flushed && flushed.ok===false)throw Error('進行の同期を確認してから、もう一度更新してください。');}
        if (!valid()) return false;
        const response=await request(ROUTE,{method:'GET'});
        if (!valid()) return false;
        const view=response?.ok===true?cleanData(response.infrastructure):null;
        if (!view) throw Error('設備の情報を確認できませんでした。ゲームを更新してから、もう一度お試しください。');
        if (data && view.revision < data.revision) return false;
        const changed=confirmation && confirmation.revision!==view.revision;
        adopt(view);error='';if(changed){confirmation=null;message='全国の設備が更新されました。費用をもう一度確認してください。';}return true;
      } catch(e) {if(valid())error=e.message || '全国の設備を読み込めませんでした。';return false;}
      finally {if(valid()){readFlight=null;busy=false;nextPoll=now()+10000;render();}}
    })();
    return flight.promise;
  }
  function prepare(action, facilityIds, options={}) {
    identity();if(!canAct() || !['build','renew'].includes(action))return false;
    const review=quote(action,facilityIds,options);
    if(!review.ok){error=review.message;render();return false;}
    confirmation={review,revision:data.revision};error='';message='';render();
    const title=dialog?.querySelector('#infra-confirm-title');title?.focus?.({preventScroll:true});title?.scrollIntoView?.({block:'nearest',behavior:'auto'});return true;
  }
  async function execute(retry=false) {
    const c=identity();if(!allowed(c) || !writable(c) || busy || retry && !pending || !retry && (pending || !confirmation || !canAct()))return false;
    const stamp=identityKey,gen=generation;error='';message='';
    if(!pending){
      const original=confirmation,review=quote(original.review.action,original.review.facilityIds,{region:original.review.region,days:original.review.days});
      if(original.revision!==data.revision || !review.ok || !review.affordable || JSON.stringify(review.cost)!==JSON.stringify(original.review.cost)){confirmation=null;error='費用または備蓄が変わりました。内容をもう一度確認してください。';render();return false;}
      try{
        const record=cleanPending({action:review.action,region:review.region,facilityIds:review.facilityIds,...(review.action==='renew'?{days:review.days}:{}),infrastructureRevision:data.revision,requestId:global.crypto?.randomUUID?.()});
        if(!record)throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded=JSON.stringify(record);global.localStorage.setItem(pendingKey(ownerId),encoded);
        if(global.localStorage.getItem(pendingKey(ownerId))!==encoded)throw Error('操作の確認情報を保存できません。端末の保存設定を確認してください。');
        pending=record;
      }catch(e){error=e.message || '操作の確認情報を保存できませんでした。';render();return false;}
    }
    const record=copy(pending);confirmation=null;readFlight=null;busy=true;render();let refresh=false;
    try{
      const result=await request(ROUTE+'/action',{method:'POST',data:record});
      if(!isCurrent(stamp,gen))return false;
      const view=result?.ok===true?cleanData(result.infrastructure):null,receipt=cleanReceipt(result?.receipt),effectiveId=result?.effectiveRequestId==null?record.requestId:identifier(result.effectiveRequestId)?result.effectiveRequestId:null;
      if(!view || !receipt || receipt.id!==effectiveId || receipt.action!==record.action || receipt.region!==record.region || JSON.stringify([...receipt.facilityIds].sort())!==JSON.stringify([...record.facilityIds].sort()) || receipt.action==='renew' && receipt.days!==record.days)throw Error('普請の結果を確認できませんでした。同じ操作結果を再確認してください。');
      adopt(view);clearPending(record);selected.clear();tab='built';region=receipt.region;
      const names=receipt.facilityIds.map(id=>model().facility(id).name).join('・');
      message=result.idempotent?names+'の実行済み記録を確認しました。':names+(receipt.action==='build'?'の普請を始めました。':'の維持期間を延長しました。');
      message+=' 消費：'+amountLabel(receipt.cost)+'。';
      global.SengokuBridge?.playInterfaceSound?.(result.idempotent?'tap':'reward');return true;
    }catch(e){
      if(!isCurrent(stamp,gen))return false;
      error=e.message || '接続を確認して、前の操作結果を確認してください。';
      if(e.retryable!==true && (DEFINITIVE.has(e.code) || [400,404].includes(Number(e.status)))){clearPending(record);refresh=true;}
      return false;
    }finally{
      if(isCurrent(stamp,gen)){busy=false;render();if(refresh){const previous=error;await load();if(isCurrent(stamp,gen)){error=previous;render();}}}
    }
  }
  function setRegion(value) {
    if(!validRegion(value))return false;region=value;selected.clear();confirmation=null;query='';category='all';stateFilter='all';render();return true;
  }
  function setTab(value) {
    if(!TABS.some(([key])=>key===value))return false;tab=value;selected.clear();confirmation=null;render();return true;
  }
  function toggle(facilityId, action) {
    if(!canAct() || !validFacility(facilityId))return false;
    if(selected.has(facilityId))selected.delete(facilityId);
    else if(selected.size<MAX_SELECTION && quote(action,[facilityId],{days}).ok)selected.add(facilityId);
    else return false;
    confirmation=null;render();return true;
  }
  function tick() {
    identity();if(!dialog || global.document.hidden)return;
    const current=serverTime();
    if(lastWritable!==writable(context()))render();
    if(data && current>=nextBoundary){confirmation=null;setBoundary();render();}
    for(const node of dialog.querySelectorAll('[data-infra-deadline]')){const text=remainingLabel(Number(node.getAttribute('data-infra-deadline'))-current);if(node.textContent!==text)node.textContent=text;}
    if(data && !busy && !pending && !readFlight && now()>=nextPoll){nextPoll=now()+10000;void load({background:true});}
  }
  function refreshAccess() {const c=identity();if(dialog && lastWritable!==writable(c))render();return c;}
  function close() {
    if(timer!=null){global.clearInterval?.(timer);timer=null;}
    if(!dialog)return;
    const old=dialog,target=focus;global.SengokuInteractionGuard?.cancel?.(old);dialog=null;focus=null;confirmation=null;renderedHTML='';renderedView='';lastWritable=null;old.close?.();old.remove();if(target?.isConnected)target.focus?.({preventScroll:true});
  }
  function open(options={}) {
    const c=identity();
    if(!allowed(c)){global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、全国の設備を確認できます。',true);return Promise.resolve(false);}
    if(!model()?.FACILITIES?.length){global.SengokuBridge?.toast?.('設備の情報を読み込めませんでした。ゲームを更新してください。',true);return Promise.resolve(false);}
    const targetRegion=typeof options==='string'?options:options.region;if(validRegion(targetRegion) && targetRegion!==region){region=targetRegion;confirmation=null;}
    if(dialog){selected.clear();render();return Promise.resolve(true);}
    focus=global.document.activeElement;dialog=global.document.createElement('dialog');dialog.className='infra-dialog';dialog.setAttribute('aria-labelledby','infra-title');
    dialog.innerHTML='<header class="infra-header"><div><h2 id="infra-title">天下普請</h2><small>全国の街道・港・暮らしを整える</small></div><button class="button" data-infra="close" aria-label="天下普請を閉じる">閉じる</button></header><div class="infra-content"></div><footer class="infra-footer"><p>8分野・64種類の設備を全国で共有</p><button class="button" data-infra="reload">最新の状況を確認</button></footer>';
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.addEventListener('click',event=>{
      const button=event.target?.closest?.('[data-infra]');if(!button || button.disabled || !dialog?.contains(button))return;event.preventDefault();
      switch(button.getAttribute('data-infra')){
        case 'close':close();break;
        case 'reload':void load();break;
        case 'tab':setTab(button.getAttribute('data-tab'));break;
        case 'region':setRegion(button.getAttribute('data-region'));setTab('built');break;
        case 'select':toggle(button.getAttribute('data-target'),button.getAttribute('data-action'));break;
        case 'clear-selection':selected.clear();render();break;
        case 'review-selection':prepare(button.getAttribute('data-action'),[...selected],{days});break;
        case 'plan':{
          const plan=model().STARTER_PLANS?.find(item=>item.id===button.getAttribute('data-plan'));if(!plan)break;
          const ids=(plan.facilityIds || plan.facilities || []).filter(validFacility);
          if(canManage())prepare('build',ids.filter(id=>viewFor(id).status!=='building' && effectiveLevel(viewFor(id))<model().MAX_LEVEL));
          else{category=model().facility(ids[0])?.category || 'all';setTab('catalog');}
          break;
        }
        case 'reset-filters':query='';category='all';stateFilter='all';render();break;
        case 'cancel':if(!busy){confirmation=null;render();}break;
        case 'confirm':void execute();break;
        case 'retry':void execute(true);break;
      }
    });
    const input=event=>{
      const field=event.target?.getAttribute?.('data-infra-field');if(!field)return;
      if(field==='query'){query=String(event.target.value || '').slice(0,80);render();}
      else if(event.type==='change'){
        if(field==='region')setRegion(event.target.value);
        if(field==='category'){category=model().CATEGORIES.some(item=>item.id===event.target.value)?event.target.value:'all';render();}
        if(field==='state'){stateFilter=['all','empty','active','building','paused'].includes(event.target.value)?event.target.value:'all';render();}
        if(field==='days'){days=[1,3,7].includes(Number(event.target.value))?Number(event.target.value):1;confirmation=null;render();}
      }
    };
    dialog.addEventListener('input',input);dialog.addEventListener('change',input);
    global.document.body.appendChild(dialog);render();dialog.showModal();timer=global.setInterval?.(tick,1000) ?? null;
    return load();
  }
  global.SengokuNationalInfrastructure={open,close,refresh:load,refreshAccess,isOpen:()=>Boolean(dialog),prepare,confirm:()=>execute(),retry:()=>execute(true),setRegion,setTab,cleanData,quote,getState:()=>{identity();return{loaded:Boolean(data),data:copy(data),busy,owner:ownerId,region,tab,query,category,stateFilter,selected:[...selected],days,hasPending:Boolean(pending),pending:copy(pending),hasConfirmation:Boolean(confirmation),error,message};}};
})(typeof window !== 'undefined'?window:globalThis);
