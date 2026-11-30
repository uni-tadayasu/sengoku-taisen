/* A provisional throne has no player privileges; retirement is server-certified. */
(function (global) {
  'use strict';
  const PATH = '/court/interim-abdication';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const copy = value => JSON.parse(JSON.stringify(value));
  const token = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,150}$/.test(value);
  const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,90}$/.test(value);
  const name = value => typeof value === 'string' && value.length > 0 && value.length <= 160;
  const time = value => Number.isSafeInteger(value) && value >= 0 && Number.isFinite(new Date(value).getTime());
  const titles = {'retired-emperor':'上皇', imperial:'皇族'};
  const person = value => value && id(value.id) && name(value.name) ? {id:value.id, name:value.name} : null;
  function cleanAI(value) {
    if(value==null)return null;
    if(value.kind!=='provisional-emperor'||value.name!=='AI天皇'||typeof value.active!=='boolean'||typeof value.policy!=='string'||value.policy.length>300||value.reviewDelayMs!==60000||!Number.isSafeInteger(value.pendingCount)||value.pendingCount<0||value.nextReviewAt!==null&&!time(value.nextReviewAt)||!Array.isArray(value.decisions)||value.decisions.length>20)throw Error('AI天皇の審査状況を確認できませんでした。');
    const decisions=value.decisions.map(row=>{if(!row||!id(row.rightId)||!name(row.governmentName)||!person(row.applicant)||row.status!=='approved'||row.reasonCode!=='QUALIFIED_SHOGUNATE_RIGHT'||typeof row.reason!=='string'||row.reason.length>1000||!time(row.decidedAt))throw Error('AI天皇の対応記録を確認できませんでした。');return{rightId:row.rightId,governmentName:row.governmentName,applicant:person(row.applicant),status:'approved',reason:row.reason,decidedAt:row.decidedAt};});
    return{kind:'provisional-emperor',name:'AI天皇',active:value.active,policy:value.policy,reviewDelayMs:60000,pendingCount:value.pendingCount,nextReviewAt:value.nextReviewAt,decisions};
  }
  function cleanProvisional(value) {
    if (value == null) return null;
    if (value.active !== true || value.title !== '仮の天皇' || !time(value.since) || value.regent != null && !person(value.regent)) throw Error('仮の天皇と摂政の在位状況を確認できません。');
    return {active:true, title:'仮の天皇', since:value.since, regent:person(value.regent), ai:cleanAI(value.ai)};
  }
  function cleanData(result, owner) {
    const v = result?.interimAbdication;
    if (result?.ok !== true || !v || v.version !== 1 || typeof v.canAbdicate !== 'boolean' || typeof v.reason !== 'string' || v.reason.length > 1500 || !['READY','COURT_EMPEROR_REQUIRED','COURT_REGENT_REQUIRED'].includes(v.reasonCode) || v.sourceAppointmentToken !== null && !token(v.sourceAppointmentToken) || v.regent !== null && (!person(v.regent) || v.regent.appointmentToken !== null && !token(v.regent.appointmentToken)) || !Object.hasOwn(titles,v.retirementPreview?.kind) || v.retirementPreview.title !== titles[v.retirementPreview.kind]) throw Error('譲位の条件を確認できませんでした。最新情報を取得してください。');
    if (v.canAbdicate && (v.reasonCode !== 'READY' || !v.sourceAppointmentToken || !v.regent?.appointmentToken || v.regent.id === owner || v.provisional != null)) throw Error('天皇と摂政の在任情報が一致しません。');
    return {version:1, canAbdicate:v.canAbdicate, reason:v.reason, reasonCode:v.reasonCode, sourceAppointmentToken:v.sourceAppointmentToken, regent:v.regent ? {...person(v.regent), appointmentToken:v.regent.appointmentToken} : null, retirementPreview:{kind:v.retirementPreview.kind,title:v.retirementPreview.title}, provisional:cleanProvisional(v.provisional)};
  }
  const pendingKey = owner => 'sengoku-interim-abdication-v1:' + encodeURIComponent(owner);
  function cleanPending(value, owner) {
    const body = value?.data;
    return value?.owner === owner && body?.confirmed === true && id(body.requestId) && token(body.sourceAppointmentToken) && token(body.regentAppointmentToken) && id(value.regentId) && value.regentId !== owner && Object.hasOwn(titles,body.expectedRetirementKind) ? {owner, regentId:value.regentId, data:{requestId:body.requestId, sourceAppointmentToken:body.sourceAppointmentToken, regentAppointmentToken:body.regentAppointmentToken, expectedRetirementKind:body.expectedRetirementKind, confirmed:true}} : null;
  }
  function cleanReceipt(result, pending) {
    const r = result?.receipt;
    if (result?.ok !== true || result.needsSync !== true || typeof result.idempotent !== 'boolean' || !r || r.requestId !== pending.data.requestId || r.action !== 'interim-abdicate' || r.actorId !== pending.owner || r.regentId !== pending.regentId || !name(r.regentName) || !time(r.retiredAt) || !token(r.successionId) || !Object.hasOwn(titles,r.retirement?.kind) || r.retirement.title !== titles[r.retirement.kind] || r.retirement.kind !== pending.data.expectedRetirementKind || r.provisionalTitle !== '仮の天皇') throw Error('譲位の受付記録が確認した内容と一致しません。同じ受付番号で結果を確認してください。');
    return copy(r);
  }
  function createController(options = {}) {
    const context = options.getContext || (() => global.SengokuSocial?.getCourtContext?.() || {});
    const request = options.request || ((route,args) => global.SengokuSocial.courtRequest(route,args));
    const storage = options.storage || global.localStorage, uuid = options.uuid || (() => global.crypto.randomUUID());
    const sync = options.sync || global.SengokuCloudSync;
    const refreshRoles = options.refreshRoles || (() => global.SengokuSocial?.refresh?.());
    const blank = () => ({data:null,loading:false,busy:false,pending:null,confirmation:null,error:'',message:'',receiptMissing:false});
    let state = blank(), owner = '', stamp = '', generation = 0, sequence = 0, disposed = false;
    const authorized = c => id(c.playerId) && c.user?.id === c.playerId && !c.pending && !c.banned && !c.user.isBanned;
    const stampOf = c => JSON.stringify([c.playerId||'',c.epoch??null,c.accountEpoch??null,c.privilegeEpoch??null,!!c.user,!!c.pending,!!c.banned]);
    const readPending = account => {try{return cleanPending(JSON.parse(storage?.getItem(pendingKey(account))||'null'),account);}catch{return null;}};
    function identity() {
      const c = context(), next = stampOf(c);
      if (next !== stamp) {stamp = next; owner = String(c.playerId||''); generation++; sequence++; state = blank(); state.pending = authorized(c) ? readPending(owner) : null;}
      return c;
    }
    const current = (g,key) => !disposed && identity() && generation === g && stamp === key && authorized(context());
    const snapshot = () => {identity(); return {...copy(state),authenticated:authorized(context())};};
    const emit = () => {if(!disposed)options.onChange?.(snapshot());};
    function clearPending(record) {
      if (readPending(record.owner)?.data.requestId === record.data.requestId) storage?.removeItem(pendingKey(record.owner));
      if (state.pending?.data.requestId === record.data.requestId) state.pending = null;
    }
    async function refresh() {
      const c = identity(); if (!authorized(c) || state.busy) {emit();return false;}
      const g = generation, key = stamp, serial = ++sequence;
      state.loading = true; state.confirmation = null; emit();
      try {const result = await request(PATH,{method:'GET'});if(!current(g,key)||serial!==sequence)return false;state.data = cleanData(result,owner);return true;}
      catch(error){if(current(g,key)&&serial===sequence)state.error = error.message||'譲位の条件を取得できませんでした。';return false;}
      finally{if(current(g,key)&&serial===sequence){state.loading=false;emit();}}
    }
    function prepare() {
      identity();const v = state.data;
      if (!authorized(context()) || state.busy || state.loading || state.pending || !v?.canAbdicate) return false;
      state.confirmation = {sourceAppointmentToken:v.sourceAppointmentToken,regentAppointmentToken:v.regent.appointmentToken,regentId:v.regent.id,regentName:v.regent.name,kind:v.retirementPreview.kind,title:v.retirementPreview.title};state.error='';emit();return true;
    }
    function cancel(){identity();if(!state.busy){state.confirmation=null;emit();}}
    async function submit(lookup = false) {
      const c = identity(); if (!authorized(c) || state.busy || state.loading) return false;
      if (!lookup) {
        const review=state.confirmation,v=state.data;
        if(state.pending||!review||!v?.canAbdicate||v.sourceAppointmentToken!==review.sourceAppointmentToken||v.regent?.appointmentToken!==review.regentAppointmentToken||v.regent.id!==review.regentId)return false;
        const record={owner,regentId:review.regentId,data:{requestId:uuid(),sourceAppointmentToken:review.sourceAppointmentToken,regentAppointmentToken:review.regentAppointmentToken,expectedRetirementKind:review.kind,confirmed:true}};
        try {const encoded=JSON.stringify(record);storage.setItem(pendingKey(owner),encoded);if(storage.getItem(pendingKey(owner))!==encoded)throw Error('storage');state.pending=record;}
        catch{state.error='受付番号を保存できません。端末の保存設定を確認してください。';emit();return false;}
      }
      const record=state.pending;if(!record)return false;
      const actor=owner,g=generation,key=stamp;let sent=false;
      state.busy=true;state.confirmation=null;state.error='';state.message='';state.receiptMissing=false;sequence++;emit();
      try {
        if(!lookup&&sync?.getStatus?.().writable){const saved=await sync.flush();if(!current(g,key))return false;if(!saved?.ok)throw Error('最新の進行を保存してから譲位してください。');}
        if(!current(g,key))return false;sent=true;
        const result=await request(PATH+(lookup?'?receipt=1':''),{method:'POST',data:copy(record.data)});
        if(!current(g,key))return false;
        const receipt=cleanReceipt(result,record),next=cleanData(result,actor);
        clearPending(record);state.data=next;
        let warning=false;
        try{await refreshRoles();}catch{warning=true;}
        if(!authorized(context())||context().playerId!==actor)return false;
        try{const updated=await sync?.refresh?.();if(updated?.ok===false)warning=true;}catch{warning=true;}
        if(!authorized(context())||context().playerId!==actor)return false;
        identity();state.pending=null;state.confirmation=null;state.busy=false;state.data=next;state.error='';
        state.message=(result.idempotent?'譲位が成立した受付記録を確認しました。':'摂政 '+receipt.regentName+' に政務を託して譲位しました。')+' 退位時の身分：'+receipt.retirement.title+'。現在の身分・本拠は最新情報に同期します。'+(warning?' 接続が戻ったら身分と本拠を再確認してください。':'');
        options.onComplete?.(state.message,result);emit();void refresh();return true;
      } catch(error) {
        if(current(g,key)) {
          if(lookup&&error.code==='COURT_INTERIM_RECEIPT_PENDING')state.receiptMissing=true;
          else if(!lookup&&(!sent||!error.retryable&&['INVALID_INPUT','REQUEST_ID_REUSED','COURT_EMPEROR_REQUIRED','COURT_REGENT_REQUIRED','COURT_INTERIM_CHANGED','COURT_INTERIM_ACCESS_CHANGED','ACCOUNT_BANNED'].includes(error.code)))clearPending(record);
          state.error=error.message||'譲位の結果を確認できません。同じ受付番号で結果を確認してください。';
        }return false;
      } finally {if(current(g,key)){state.busy=false;emit();}}
    }
    function restart(){identity();if(state.busy||!state.receiptMissing||!state.pending)return false;clearPending(state.pending);state.receiptMissing=false;state.error='';state.message='未成立の受付を終了しました。現在の摂政と譲位条件を確認し直してください。';void refresh();return true;}
    identity();return {snapshot,refresh,prepare,cancel,submit,retry:()=>submit(true),restart,refreshAccess(){identity();emit();},dispose(){disposed=true;generation++;}};
  }
  function markup(s) {
    const v=s.data,locked=s.busy||s.loading||!!s.pending,c=s.confirmation;
    let html='<header class="interim-header"><div><span class="eyebrow">京都御所 · 皇位と摂政</span><h2 id="interim-title">'+(v?.provisional?'AI天皇と幕府の対応':'摂政に政務を託して譲位')+'</h2></div><button class="button small" data-interim="close" aria-label="譲位の画面を閉じる">閉じる</button></header><div class="interim-body">';
    html+='<p class="interim-intro">別の領主が摂政に在任していれば、後継者を指定せずに天皇を退位できます。正式な即位まで、仮のAI天皇が幕府開設申請に対応します。</p>';
    if(s.error||s.message)html+=`<p class="interim-feedback${s.error?' is-error':''}" role="status">${esc(s.error||s.message)}</p>`;
    if(!s.authenticated)return html+'<p class="interim-empty">領主登録・ログイン後に、現在の皇位と摂政を確認できます。</p></div>';
    if(!v)html+=`<p class="interim-empty"${s.loading?' aria-busy="true"':''}>${s.loading?'現在の天皇・摂政と譲位条件を確認しています。':'最新の在位状況を取得してください。'}</p>`;
    else{
      if(v.provisional){const ai=v.provisional.ai;html+=`<section class="interim-provisional"><span class="interim-seal" aria-hidden="true">御</span><div><span class="eyebrow">正式な即位まで朝廷を支えます</span><h3>仮の天皇 <small>AI</small></h3><p>${v.provisional.regent?'政務を担う摂政：'+esc(v.provisional.regent.name):'現在は摂政が不在です。AI天皇が幕府開設申請への対応を続けます。'}</p><p>ゲーム内AIが資格と申請状況を審査します。プレイヤーのアカウントや資産は持ちません。</p></div></section>`;
        if(ai){html+=`<section class="interim-ai"><div class="interim-ai-heading"><h3>AI天皇の幕府対応</h3><span>${ai.active?'審査を担当中':'審査を停止中'}</span></div><p>${esc(ai.policy)}</p><p>申請とAI天皇の就任から1分経過後、次の審査処理で条件を満たす申請を承認します。摂政の手動承認も可能です。</p><p class="interim-ai-count">審査待ち <b>${ai.pendingCount}</b> 件</p>${ai.decisions.length?'<ol class="interim-ai-decisions">'+ai.decisions.map(row=>`<li><div><strong>${esc(row.governmentName)}</strong><span>承認</span></div><p>申請者：${esc(row.applicant.name)}</p><p>${esc(row.reason)}</p><time>${esc(new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(row.decidedAt)))} JST</time></li>`).join('')+'</ol>':'<p class="interim-empty">AI天皇の対応記録はまだありません。</p>'}</section>`;}
      }
      if(!v.provisional){html+=`<dl class="interim-summary"><div><dt>現在の摂政</dt><dd>${esc(v.regent?.name||'不在')}</dd></div><div><dt>退位時の身分</dt><dd>${esc(v.retirementPreview.title)}</dd></div><div><dt>譲位後の皇位</dt><dd>仮の天皇</dd></div></dl><p class="interim-reason">${esc(v.reason)}</p>`;
      html+='<section class="interim-rules"><h3>譲位によって変わること</h3><ul><li>本人は天皇の権限を手放し、摂政が天皇に代わる政務を引き続き担当します。仮のAI天皇も幕府開設申請を審査します。</li><li>上皇の一人枠が空いている場合は上皇となり、仙洞御所を本拠とします。上皇の枠が埋まっている場合は皇族へ戻ります。法皇の一人枠は別に設けられています。</li><li>正式な天皇が即位すると、AI天皇の審査は停止します。皇族による即位の条件は従来と同じです。</li></ul></section>';
      if(!c&&!s.pending)html+=`<button class="button gold interim-primary" data-interim="prepare"${locked||!v.canAbdicate?' disabled':''}>摂政に政務を託す内容を確認</button>`;}
    }
    if(s.pending)html+=`<section class="interim-confirm"><h3>譲位の受付結果を確認</h3><p>通信が途切れた場合も、同じ受付番号で成立済みかを確認します。</p><button class="button gold" data-interim="retry"${s.busy?' disabled':''}>${s.busy?'結果を確認中…':'同じ譲位の結果を確認'}</button>${s.receiptMissing?'<p>成立した記録がまだありません。新しい譲位は、最新の条件を確認してから改めて確定します。</p><button class="button" data-interim="restart">未成立の受付を終了して確認し直す</button>':''}</section>`;
    if(c)html+=`<section class="interim-confirm" tabindex="-1" aria-label="譲位の最終確認"><span class="eyebrow">最終確認</span><h3>天皇を退位しますか？</h3><p>摂政 <strong>${esc(c.regentName)}</strong> に政務を託します。本人は <strong>${esc(c.title)}</strong> となり、皇位は仮の天皇の表示に変わります。</p><p>譲位すると天皇の権限を失います。確定時に摂政と上皇の在位状況を再確認します。</p><div class="interim-actions"><button class="button" data-interim="cancel">戻る</button><button class="button gold" data-interim="commit"${locked?' disabled':''}>摂政に政務を託して譲位する</button></div></section>`;
    return html+`<footer class="interim-footer"><button class="button small" data-interim="refresh"${s.busy||s.loading?' disabled':''}>最新情報を取得</button><span>確認した天皇・摂政の在任が変わった場合、譲位は成立しません。</span></footer></div>`;
  }
  let dialog=null,controller=null,focus=null,timer=null;
  function close(){if(timer){global.clearInterval(timer);timer=null;}if(dialog){dialog.close();dialog.remove();dialog=null;}controller?.dispose();controller=null;if(focus?.isConnected)focus.focus({preventScroll:true});focus=null;}
  function render(state){if(!dialog)return;const content=markup(state);if(global.SengokuStableDOM?.patch)global.SengokuStableDOM.patch(dialog,content);else dialog.innerHTML=content;}
  async function open(){
    close();focus=global.document.activeElement;dialog=global.document.createElement('dialog');dialog.className='interim-dialog';dialog.setAttribute('aria-labelledby','interim-title');
    controller=createController({onChange:render,onComplete:message=>global.SengokuBridge?.toast?.(message)});
    dialog.addEventListener('click',event=>{const action=event.target.closest('[data-interim]')?.dataset.interim;if(!action)return;if(action==='close')close();else if(action==='commit')void controller?.submit();else if(action==='prepare'){controller?.prepare();dialog?.querySelector('.interim-confirm')?.focus();}else if(['refresh','cancel','retry','restart'].includes(action))void controller?.[action]();});
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});global.document.body.append(dialog);render(controller.snapshot());dialog.showModal();timer=global.setInterval(()=>controller?.refreshAccess(),1000);await controller.refresh();
  }
  global.SengokuInterimAbdication=Object.freeze({open,close,refreshAccess:()=>controller?.refreshAccess(),createController,cleanData,cleanReceipt,markup});
})(window);
