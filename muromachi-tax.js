/* The appointed retired emperor's tax room. Uses the existing national levy contract. */
(function (global) {
  'use strict';
  const API = '/insei/tax', STORE = 'sengoku-muromachi-tax-pending-v1:', CAP = 100000000;
  const ASSETS = {gold:'金銭', rice:'兵糧', wood:'木材', stone:'石材', magatama:'勾玉'}, KEYS = Object.keys(ASSETS), RESOURCES = ['all', ...KEYS];
  const ID = /^[A-Za-z0-9:_-]{1,150}$/, TOKEN = /^[a-f0-9]{64}$/;
  const DEFINITIVE = new Set(['INSEI_TAX_HOLDER_REQUIRED', 'INSEI_TAX_CHANGED', 'INSEI_TAX_QUOTE_CHANGED', 'INSEI_TAX_CAP', 'INSEI_TAX_EMPTY', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const copy = value => JSON.parse(JSON.stringify(value));
  const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
  const text = (value, max = 160) => typeof value === 'string' && value.length > 0 && value.length <= max;
  const instant = value => integer(value) && Number.isFinite(new Date(value).getTime());
  const id = value => typeof value === 'string' && ID.test(value);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const number = value => Number(value).toLocaleString('ja-JP');
  const assetLabel = resource => resource === 'all' ? '全資産（金銭・兵糧・木材・石材・勾玉）' : ASSETS[resource];
  const date = value => new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).format(new Date(value));

  function amounts(value, max = Number.MAX_SAFE_INTEGER) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== [...KEYS].sort().join(',') || KEYS.some(key => !integer(value[key], 0, max))) return null;
    return Object.fromEntries(KEYS.map(key => [key, value[key]]));
  }
  function cleanReceipt(value) {
    if (!value || value.contractVersion !== 1 || value.kind !== 'tax' || !id(value.id) || !id(value.successionId) || !text(value.name) || !integer(value.ratePercent, 1, 100) || !RESOURCES.includes(value.resource) || !integer(value.targetCount, 1) || !integer(value.chargedCount, 1, value.targetCount) || !instant(value.at)) return null;
    const totals = amounts(value.totals, CAP);
    if (!totals || !Object.values(totals).some(Boolean) || value.resource !== 'all' && KEYS.some(key => key !== value.resource && totals[key])) return null;
    return {contractVersion:1, kind:'tax', id:value.id, successionId:value.successionId, name:value.name, ratePercent:value.ratePercent, resource:value.resource, targetCount:value.targetCount, chargedCount:value.chargedCount, totals, at:value.at};
  }
  function cleanTax(value) {
    if (!value || value.version !== 1 || typeof value.available !== 'boolean' || typeof value.canCollect !== 'boolean' || value.reason !== null && !text(value.reason, 1200) || !instant(value.serverNow) || !integer(value.ratePercent, 1, 100) || !RESOURCES.includes(value.resource) || !integer(value.targetCount) || !integer(value.chargedCount, 0, value.targetCount) || !Array.isArray(value.history) || value.history.length > 30 || value.quoteToken !== null && !TOKEN.test(value.quoteToken)) return null;
    const totals = amounts(value.totals), resources = amounts(value.resources, CAP), capacity = amounts(value.capacity, CAP), history = value.history.map(cleanReceipt);
    if (!totals || !resources || !capacity || history.some(row => !row) || new Set(history.map(row => row.id)).size !== history.length || Boolean(value.chargedCount) !== Object.values(totals).some(Boolean) || value.resource !== 'all' && KEYS.some(key => key !== value.resource && totals[key])) return null;
    let holder = null;
    if (value.holder !== null) {
      const h = value.holder;
      if (!h || !id(h.id) || !text(h.name) || !id(h.successionId) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'retired-emperor' ? '上皇' : '法皇')) return null;
      holder = {id:h.id, name:h.name, successionId:h.successionId, kind:h.kind, title:h.title};
    }
    if (value.available && (holder?.kind !== 'retired-emperor' || KEYS.some(key => resources[key] + capacity[key] !== CAP))) return null;
    if (value.canCollect && (!value.available || !TOKEN.test(value.quoteToken) || value.reason !== null || !value.chargedCount || KEYS.some(key => totals[key] > capacity[key]))) return null;
    if (!value.available && (value.canCollect || value.quoteToken !== null || value.targetCount || value.chargedCount || history.length || [totals, resources, capacity].some(set => Object.values(set).some(Boolean)))) return null;
    return {version:1, available:value.available, canCollect:value.canCollect, reason:value.reason, holder, serverNow:value.serverNow, ratePercent:value.ratePercent, resource:value.resource, targetCount:value.targetCount, chargedCount:value.chargedCount, totals, resources, capacity, quoteToken:value.quoteToken, history};
  }
  function cleanPending(value, owner) {
    const b = value?.body;
    if (value?.ownerId !== owner || !id(value.campaignId) || !integer(value.expectedRevision) || !b || b.contractVersion !== 1 || b.confirmed !== true || !integer(b.ratePercent, 1, 100) || !RESOURCES.includes(b.resource) || !TOKEN.test(b.quoteToken) || !id(b.successionId) || !id(b.requestId)) return null;
    return {ownerId:owner, campaignId:value.campaignId, expectedRevision:value.expectedRevision, committed:value.committed === true, body:{contractVersion:1, ratePercent:b.ratePercent, resource:b.resource, quoteToken:b.quoteToken, successionId:b.successionId, requestId:b.requestId, confirmed:true}};
  }

  function createController(options = {}) {
    const getContext = options.getContext || (() => global.SengokuBridge?.getExpansionAccess?.() || global.SengokuSocial?.getExpansionContext?.() || {});
    const getCampaign = options.getCampaign || (() => global.SengokuBridge?.getState?.()?.walking?.campaignId || '');
    const request = options.request || ((route, settings) => global.SengokuSocial.expansionRequest(route, settings));
    const sync = () => options.cloudSync || global.SengokuCloudSync;
    const prepareAccess = options.prepareAccess || (() => global.SengokuBridge?.prepareExpansionAccess?.());
    const uuid = options.uuid || (() => global.crypto.randomUUID());
    let storage = options.storage; try { storage ||= global.localStorage; } catch (_) {}
    let stamp = '', generation = 0, readSequence = 0, disposed = false, emittedAccess = null, recoveryTask = null;
    const empty = () => ({open:false, ownerId:'', authorized:false, writable:false, accessReason:'', canTakeOver:false, loading:false, sending:false, recovering:false, rate:'10', resource:'all', quote:null, confirmation:null, pending:null, receipt:null, error:'', message:''});
    let state = empty();
    const storageKey = owner => STORE + encodeURIComponent(owner);
    const saved = owner => { try { return cleanPending(JSON.parse(storage?.getItem(storageKey(owner)) || 'null'), owner); } catch (_) { return null; } };
    function persist(record) {
      try { const encoded = JSON.stringify(record); storage.setItem(storageKey(record.ownerId), encoded); return storage.getItem(storageKey(record.ownerId)) === encoded; } catch (_) { return false; }
    }
    function forget(record) { try { if (saved(record.ownerId)?.body.requestId === record.body.requestId) storage.removeItem(storageKey(record.ownerId)); } catch (_) {} }
    function auth() {
      const c = getContext(), owner = String(c.playerId || c.user?.id || ''), campaign = getCampaign();
      const authorized = !!owner && c.user?.id === owner && c.user.isSecondaryOperator === true && !c.pending && !c.banned && !c.user.isBanned;
      const status = sync()?.getStatus?.();
      const cloudWritable = status?.linked === true && status.ready === true && status.writable === true;
      const writable = authorized && c.writable !== false && c.gameWritable !== false && c.connected !== false && cloudWritable;
      const reason = writable ? '' : !cloudWritable ? status?.message || c.reason || 'この端末の操作権と保存の同期を確認してください。' : c.connected === false ? '通信への接続を確認してから、同期を更新してください。' : c.reason || '進行と保存の同期を確認してから、もう一度お試しください。';
      return {owner, campaign, authorized, writable, reason, canTakeOver:authorized && status?.linked === true && status.ready === true && status.writable !== true && status.reason === 'follower',
        stamp:JSON.stringify([owner, campaign, c.epoch, c.accountEpoch, c.privilegeEpoch, c.user?.isSecondaryOperator, c.pending, c.banned, c.user?.isBanned])};
    }
    function identity() {
      const who = auth();
      if (who.stamp !== stamp) { stamp = who.stamp; generation++; readSequence++; state = {...empty(), ownerId:who.owner, authorized:who.authorized, writable:who.writable, pending:who.authorized ? saved(who.owner) : null}; }
      state.writable = who.writable; state.accessReason = who.reason; state.canTakeOver = who.canTakeOver; return who;
    }
    const current = (g, key) => !disposed && generation === g && stamp === key && auth().stamp === key;
    const snapshot = () => { identity(); return copy(state); };
    const emit = () => {
      if (disposed) return;
      const view = snapshot();
      emittedAccess = {stamp, open:view.open, writable:view.writable, accessReason:view.accessReason, canTakeOver:view.canTakeOver};
      options.onChange?.(view);
    };
    const rate = () => /^\d{1,3}$/.test(state.rate) && integer(Number(state.rate), 1, 100) ? Number(state.rate) : null;
    const busy = () => state.loading || state.sending || state.recovering || !!state.pending;
    const ready = () => state.authorized && state.writable && state.quote?.available && state.quote.canCollect && state.quote.holder.id === state.ownerId && state.quote.ratePercent === rate() && state.quote.resource === state.resource && !busy();
    async function refresh({synchronized = false} = {}) {
      let who = identity(); const selection = {ratePercent:rate(), resource:state.resource};
      if (disposed || !who.authorized || state.sending || state.recovering || state.pending || state.confirmation || selection.ratePercent === null) return false;
      const g = generation, key = stamp, sequence = ++readSequence;
      state.loading = true; state.quote = null; state.error = ''; emit();
      const valid = () => current(g, key) && sequence === readSequence && rate() === selection.ratePercent && state.resource === selection.resource;
      try {
        await prepareAccess(); if (!valid()) return false; who = identity();
        if (who.writable && !synchronized) {
          const flushed = await sync().flush();
          if (!valid()) return false;
          if (!flushed?.ok) throw Error(flushed?.message || '最新の資産を同期してから、徴税額を確認してください。');
          await prepareAccess();
        }
        if (!valid()) return false;
        const result = await request(API + '?ratePercent=' + selection.ratePercent + '&resource=' + selection.resource, {method:'GET'});
        if (!valid()) return false;
        const quote = result?.ok === true ? cleanTax(result.tax) : null;
        if (!quote || quote.ratePercent !== selection.ratePercent || quote.resource !== selection.resource || quote.available && quote.holder.id !== who.owner) throw Error('徴税の見積を確認できませんでした。もう一度更新してください。');
        state.quote = quote; return true;
      } catch (error) { if (valid()) state.error = error.message || '徴税額を確認できませんでした。'; return false; }
      finally { if (valid()) { state.loading = false; emit(); } }
    }
    function update(field, value) {
      identity(); if (!state.authorized || state.sending || state.recovering || state.pending || state.confirmation) return false;
      if (field === 'rate') state.rate = String(value).slice(0, 12);
      else if (field === 'resource' && RESOURCES.includes(value)) state.resource = value;
      else return false;
      readSequence++; state.loading = false; state.quote = null; state.error = ''; emit(); return rate() !== null;
    }
    function prepare() { identity(); if (!ready() || state.confirmation) return false; state.confirmation = copy(state.quote); state.error = ''; state.message = ''; emit(); return true; }
    function cancel() { identity(); if (state.sending || state.recovering || state.pending) return false; state.confirmation = null; emit(); return true; }
    function recover({takeOver = false} = {}) {
      const who = identity();
      if (recoveryTask) return recoveryTask;
      if (disposed || !who.authorized || !state.open || state.pending || state.sending || state.loading || state.recovering) return Promise.resolve(false);
      if (takeOver && !who.canTakeOver) { state.error = who.reason || '操作端末の状態が変わりました。同期を更新してください。'; emit(); return Promise.resolve(false); }
      const g = generation, key = stamp, cloud = sync(), valid = () => current(g, key) && state.open;
      state.recovering = true; state.error = ''; state.message = ''; emit();
      const task = (async () => {
        try {
          // Taking over another device requires its separately labelled button.
          // Ordinary recovery only reads/renews this device's existing lease.
          const result = await (takeOver ? cloud?.takeOver?.() : cloud?.refresh?.());
          if (!valid()) return false;
          if (!result?.ok) throw Error(result?.message || auth().reason || '端末の同期を更新できませんでした。');
          await prepareAccess(); if (!valid()) return false;
          if (!identity().writable) throw Error(state.accessReason);
          const flushed = await cloud.flush();
          if (!valid()) return false;
          if (!flushed?.ok) throw Error(flushed?.message || '進行を保存できませんでした。同期状態を確認してください。');
          await prepareAccess(); if (!valid()) return false;
          if (!identity().writable) throw Error(state.accessReason);
          state.message = '端末と保存の同期を確認しました。徴税内容を確認してから実行してください。';
          state.recovering = false; emit();
          return state.confirmation ? true : refresh({synchronized:true});
        } catch (error) {
          if (valid()) { state.error = error.message || '端末の同期を確認できませんでした。'; emit(); }
          return false;
        } finally {
          if (current(g, key)) { state.recovering = false; emit(); }
        }
      })();
      recoveryTask = task;
      task.finally(() => { if (recoveryTask === task) recoveryTask = null; });
      return task;
    }
    async function synchronize(result, record, g, key) {
      if (options.synchronize) return (await options.synchronize(result))?.ok === true;
      const cloud = sync();
      if (result.user?.id === record.ownerId && result.save?.state && integer(result.revision) && typeof cloud?.acceptSnapshot === 'function') {
        const accepted = await cloud.acceptSnapshot(result, {reason:'muromachi-tax'});
        if (!current(g, key)) return false;
        if (accepted?.ok) return true;
      }
      let refreshed = await cloud?.refresh?.();
      if (!current(g, key)) return false;
      if (!integer(result.revision) || !integer(cloud?.getStatus?.().revision) || cloud.getStatus().revision < result.revision) refreshed = await cloud?.refresh?.();
      return current(g, key) && refreshed?.ok === true && integer(result.revision) && cloud?.getStatus?.().revision >= result.revision;
    }
    async function retry() {
      const who = identity();
      if (disposed || !who.authorized || !state.pending || state.loading || state.sending || state.recovering) return false;
      const g = generation, key = stamp, record = copy(state.pending), cloud = sync(), status = cloud?.getStatus?.(), deviceId = cloud?.getDevice?.().id;
      const changedCampaign = record.campaignId !== who.campaign;
      if (!status?.linked || !status.ready || !integer(status.revision) || !id(deviceId)) { state.error = '端末の接続と保存状態を確認してから、同じ徴税結果を再確認してください。'; emit(); return false; }
      let resumePolling; state.sending = true; state.error = ''; emit();
      try {
        resumePolling = cloud.pausePolling?.();
        // Retrying preserves the reviewed percentage, assets, term and receipt.
        // Do not flush a potentially pre-levy save before resolving that receipt.
        // A settled campaign increments the save revision. Reusing the reviewed
        // revision across campaigns lets the server return an existing receipt,
        // but prevents an uncommitted old levy from running in the new campaign.
        const result = await request(API, {method:'POST', data:{...copy(record.body), deviceId, expectedRevision:changedCampaign ? record.expectedRevision : status.revision}});
        if (!current(g, key)) return false;
        const receipt = cleanReceipt(result?.receipt), quote = result?.ok === true ? cleanTax(result.tax) : null;
        if (!receipt || !quote || typeof result.idempotent !== 'boolean' || receipt.id !== record.body.requestId || receipt.successionId !== record.body.successionId || receipt.ratePercent !== record.body.ratePercent || receipt.resource !== record.body.resource || quote.available && quote.holder.id !== who.owner) throw Error('徴税の受付内容を確認できませんでした。同じ操作の結果を再確認してください。');
        record.committed = true; persist(record); state.pending = record; state.receipt = receipt; state.quote = quote;
        state.message = '徴税の受付を確認しました。所持資産へ反映しています。'; emit();
        if (!await synchronize(result, record, g, key)) {
          if (current(g, key)) state.error = '徴税は受け付け済みですが、資産の反映が未確認です。同じ操作の結果を確認してください。';
          return false;
        }
        if (!current(g, key)) return false;
        forget(record); state.pending = null;
        state.message = (result.idempotent ? '実行済みの徴税結果を確認しました。' : '全国徴税を実行しました。') + number(receipt.chargedCount) + '人から資産を受け取りました。';
        global.SengokuBridge?.playInterfaceSound?.(result.idempotent ? 'tap' : 'reward'); return true;
      } catch (error) {
        if (!current(g, key)) return false;
        state.error = error.message || '通信結果が未確認です。同じ操作の結果を確認してください。';
        if (!record.committed && error.retryable !== true && (DEFINITIVE.has(error.code) || changedCampaign && error.code === 'REVISION_CONFLICT' || [400, 404].includes(Number(error.status)))) {
          forget(record); state.pending = null; state.quote = null;
          if (changedCampaign && error.code === 'REVISION_CONFLICT') state.error = '前の戦役での徴税は実行されていません。現在の戦役の徴収見込みを更新し、内容を確認してください。';
        }
        return false;
      } finally { resumePolling?.(); if (current(g, key)) { state.sending = false; emit(); } }
    }
    async function confirm() {
      const who = identity();
      if (disposed || !ready() || !state.confirmation || !id(who.campaign)) {
        if (!disposed && who.authorized && state.confirmation && !who.writable && !busy()) { state.error = who.reason; emit(); }
        return false;
      }
      const reviewed = copy(state.confirmation), g = generation, key = stamp;
      if (reviewed.quoteToken !== state.quote.quoteToken || reviewed.holder.successionId !== state.quote.holder.successionId || reviewed.ratePercent !== rate() || reviewed.resource !== state.resource) return false;
      state.sending = true; state.error = ''; emit(); let stored = false;
      try {
        const flushed = await sync().flush();
        if (!current(g, key)) return false;
        if (!flushed?.ok) throw Error(flushed?.message || '進行を同期できませんでした。確認内容を見直してから、もう一度実行してください。');
        // A successful save may install a newer authoritative clock before the
        // app's queued clock tick. Settle through the same guarded app path.
        await prepareAccess(); if (!current(g, key)) return false;
        const access = identity(); if (!access.writable) throw Error(access.reason);
        const record = cleanPending({ownerId:who.owner, campaignId:who.campaign, expectedRevision:sync().getStatus?.().revision, body:{contractVersion:1, ratePercent:reviewed.ratePercent, resource:reviewed.resource, quoteToken:reviewed.quoteToken, successionId:reviewed.holder.successionId, requestId:uuid(), confirmed:true}}, who.owner);
        if (!record || !persist(record)) throw Error('再確認用の受付番号を保存できませんでした。ブラウザの保存設定を確認してください。');
        state.pending = record; state.confirmation = null; stored = true;
      } catch (error) { if (current(g, key)) state.error = error.message || '徴税の準備を確認できませんでした。'; }
      finally { if (current(g, key)) { state.sending = false; emit(); } }
      return stored && current(g, key) ? retry() : false;
    }
    return {snapshot, refresh, update, prepare, cancel, confirm, retry, recover,
      async open() { const who = identity(); if (disposed || !who.authorized) return false; state.open = true; emit(); return state.pending ? true : refresh(); },
      close() { identity(); state.open = false; if (!state.sending) state.confirmation = null; readSequence++; state.loading = false; emit(); },
      refreshAccess() {
        identity();
        // Sync, clock catch-up and other game commands can change writability
        // without changing the emperor. Compare with the last rendered access,
        // not a snapshot read, and leave closed or unchanged rooms alone.
        if ((state.open || emittedAccess?.open) && (stamp !== emittedAccess?.stamp || state.open !== emittedAccess.open || state.writable !== emittedAccess.writable || state.accessReason !== emittedAccess.accessReason || state.canTakeOver !== emittedAccess.canTakeOver)) emit();
      },
      dispose() { disposed = true; generation++; readSequence++; state = empty(); }};
  }

  function assetTable(view, summary = false) {
    const selected = view.resource === 'all' ? KEYS : [view.resource];
    return '<div class="muromachi-tax-table-wrap"><table class="muromachi-tax-table"><caption>' + (summary ? '実際の受取額' : '上皇本人の資産と受取見込み') + '</caption><thead><tr><th scope="col">資産</th>' + (summary ? '' : '<th scope="col">現在</th>') + '<th scope="col">' + (summary ? '受取額' : '徴収見込み') + '</th>' + (summary ? '' : '<th scope="col">受取後の見込み</th>') + '</tr></thead><tbody>' + selected.map(key => '<tr><th scope="row">' + ASSETS[key] + '</th>' + (summary ? '' : '<td>' + number(view.resources[key]) + '</td>') + '<td>' + number(view.totals[key]) + '</td>' + (summary ? '' : '<td' + (view.resources[key] + view.totals[key] > CAP ? ' class="is-over-cap"' : '') + '>' + number(view.resources[key] + view.totals[key]) + '</td>') + '</tr>').join('') + '</tbody></table></div>';
  }
  function markup(state) {
    if (!state.authorized) return '<p class="muromachi-tax-notice">室町殿に任命された上皇本人だけが、この徴税を利用できます。</p>';
    const locked = state.loading || state.sending || state.recovering || !!state.pending || !!state.confirmation, quote = state.quote;
    const validRate = /^\d{1,3}$/.test(state.rate) && integer(Number(state.rate), 1, 100);
    let html = '<p class="muromachi-tax-intro">自分以外の全プレイヤーの保存済み資産から徴税します。ログアウト中の領主も対象です。徴収分は上皇本人の所持資産へ加算します。</p><p class="muromachi-tax-muted">BAN・追放手続き中・有効な保存データのない領主は対象外です。</p>';
    if (state.error) html += '<p class="muromachi-tax-notice is-error" role="alert">' + esc(state.error) + '</p>';
    if (state.message) html += '<p class="muromachi-tax-notice" role="status">' + esc(state.message) + '</p>';
    if (state.pending) html += '<section class="muromachi-tax-pending"><h3>前の徴税結果を確認</h3><p>結果が未確認の間は、新しい徴税を実行できません。同じ受付番号で再確認するため、二重には徴収しません。</p><p>受付番号 <code>' + esc(state.pending.body.requestId) + '</code></p><button type="button" class="button gold" data-muromachi-tax="retry"' + (state.sending ? ' disabled' : '') + '>' + (state.sending ? '結果を確認中…' : '同じ操作の結果を確認') + '</button></section>';
    if (state.receipt) html += '<section class="muromachi-tax-result"><h3>今回の徴税結果</h3><p>' + number(state.receipt.ratePercent) + '% · 対象 ' + number(state.receipt.targetCount) + '人 · 徴収 ' + number(state.receipt.chargedCount) + '人</p>' + assetTable(state.receipt, true) + '</section>';
    html += '<form data-muromachi-tax-form><div class="muromachi-tax-fields"><label for="muromachi-tax-resource">徴収する資産<select id="muromachi-tax-resource"' + (locked ? ' disabled' : '') + '>' + RESOURCES.map(resource => '<option value="' + resource + '"' + (state.resource === resource ? ' selected' : '') + '>' + esc(assetLabel(resource)) + '</option>').join('') + '</select></label><label for="muromachi-tax-rate">税率（1〜100%）<input id="muromachi-tax-rate" type="number" min="1" max="100" step="1" inputmode="numeric" value="' + esc(state.rate) + '" aria-invalid="' + !validRate + '" aria-describedby="muromachi-tax-help' + (validRate ? '' : ' muromachi-tax-rate-error') + '"' + (locked ? ' disabled' : '') + '></label></div>' + (validRate ? '' : '<p id="muromachi-tax-rate-error" class="muromachi-tax-notice is-error">税率は1〜100の整数で入力してください。</p>') + '<p id="muromachi-tax-help" class="muromachi-tax-muted">各資産に税率を掛け、小数点以下を切り捨てます。資産は各1億まで。受取後に上限を超える場合は、全体を実行しません。</p><button type="submit" class="button"' + (locked || !validRate ? ' disabled' : '') + '>' + (state.loading ? '徴収額を確認中…' : '徴収見込みを更新') + '</button></form>';
    if (!state.writable || state.recovering) html += '<div class="muromachi-tax-notice" role="status"><p>' + esc(state.recovering ? '端末の操作権と最新の進行を同期しています。' : state.accessReason || 'この端末の操作権と保存の同期を確認してください。') + '</p>' + (!state.pending ? '<button type="button" class="button" data-muromachi-tax="sync"' + (state.sending || state.loading || state.recovering ? ' disabled' : '') + '>' + (state.recovering ? '同期を確認中…' : '同期して徴税を続ける') + '</button>' + (state.canTakeOver ? '<p>別の端末で進行中です。「この端末で続ける」を選ぶと、この端末へ操作権を移します。</p><button type="button" class="button" data-muromachi-tax="takeover"' + (state.sending || state.loading || state.recovering ? ' disabled' : '') + '>この端末で続ける</button>' : '') : '') + '</div>';
    if (quote && !state.confirmation) html += '<section class="muromachi-tax-quote"><h3>今回の徴収見込み</h3><p>対象 ' + number(quote.targetCount) + '人 · 徴収見込み ' + number(quote.chargedCount) + '人</p>' + assetTable(quote) + '<p class="muromachi-tax-muted">' + esc(date(quote.serverNow)) + '（日本時間）の保存済み資産による見込みです。</p>' + (quote.reason ? '<p class="muromachi-tax-notice">' + esc(quote.reason) + '</p>' : '') + '<button type="button" class="button gold" data-muromachi-tax="prepare"' + (locked || !state.writable || !quote.canCollect ? ' disabled' : '') + '>徴税内容を確認</button></section>';
    if (state.confirmation) {
      const reviewed = state.confirmation;
      html += '<section class="muromachi-tax-confirm" role="region" aria-labelledby="muromachi-tax-confirm-title"><h3 id="muromachi-tax-confirm-title" tabindex="-1">自分以外の全プレイヤーから徴税しますか？</h3><p><strong>' + esc(assetLabel(reviewed.resource)) + 'の' + number(reviewed.ratePercent) + '%</strong>を徴収します。対象 ' + number(reviewed.targetCount) + '人 · 徴収見込み ' + number(reviewed.chargedCount) + '人。</p>' + assetTable(reviewed) + '<p>金額と人数は見込みです。実行時点の保存済み資産から、ここに表示した税率で一度だけ徴収します。対象の増減や資産の変化により、実際の結果は変動します。</p><div class="muromachi-tax-actions"><button type="button" class="button" data-muromachi-tax="cancel"' + (state.sending || state.recovering ? ' disabled' : '') + '>戻る</button><button type="button" class="button gold" data-muromachi-tax="confirm"' + (state.sending || state.recovering || !state.writable ? ' disabled' : '') + '>' + (state.sending ? '徴税を確認中…' : '徴税を実行する') + '</button></div></section>';
    }
    if (quote?.history.length) html += '<details class="muromachi-tax-history"><summary>最近の徴税履歴 ' + quote.history.length + '件</summary><ol>' + quote.history.map(receipt => '<li><strong>' + number(receipt.ratePercent) + '% · ' + esc(assetLabel(receipt.resource)) + '</strong><span>' + esc(date(receipt.at)) + '（日本時間） · ' + number(receipt.chargedCount) + '人から徴収</span><p>' + KEYS.filter(key => receipt.totals[key]).map(key => ASSETS[key] + ' ' + number(receipt.totals[key])).join('・') + '</p></li>').join('') + '</ol></details>';
    return html;
  }

  function createUI(options = {}) {
    const doc = options.document || global.document;
    let dialog = null, content = null, focus = null, lastHTML = '', controller;
    function remove() {
      if (!dialog) return;
      const old = dialog, target = focus; global.SengokuStableDOM?.forget?.(content);
      dialog = null; content = null; focus = null; lastHTML = ''; old.close?.(); old.remove?.();
      if (target?.isConnected) target.focus?.({preventScroll:true});
    }
    function ensure() {
      if (dialog || !doc?.body) return;
      focus = doc.activeElement; dialog = doc.createElement('dialog'); dialog.className = 'muromachi-tax-dialog'; dialog.setAttribute('aria-labelledby', 'muromachi-tax-title');
      dialog.innerHTML = '<header class="muromachi-tax-header"><div><span>室町殿 · 上皇</span><h2 id="muromachi-tax-title" tabindex="-1">上皇の全国徴税</h2></div><button type="button" class="button" data-muromachi-tax="close">閉じる</button></header><div class="muromachi-tax-content"></div>';
      content = dialog.querySelector('.muromachi-tax-content');
      dialog.addEventListener('cancel', event => {event.preventDefault(); controller.close();});
      dialog.addEventListener('close', () => {if (dialog && !dialog.open) controller.close();});
      dialog.addEventListener('click', event => {
        const button = event.target?.closest?.('[data-muromachi-tax]'); if (!button || button.disabled || !dialog?.contains(button)) return;
        event.preventDefault(); event.stopPropagation(); const action = button.getAttribute('data-muromachi-tax');
        if (action === 'close') controller.close(); else if (action === 'cancel') controller.cancel(); else if (action === 'confirm') void controller.confirm(); else if (action === 'retry') void controller.retry();
        else if (action === 'sync' || action === 'takeover') void controller.recover({takeOver:action === 'takeover'});
        else if (action === 'prepare' && controller.prepare()) { dialog?.querySelector('#muromachi-tax-confirm-title')?.focus?.({preventScroll:true}); dialog?.querySelector('.muromachi-tax-confirm')?.scrollIntoView?.({block:'nearest'}); }
      });
      dialog.addEventListener('input', event => {if (event.target?.id === 'muromachi-tax-rate') controller.update('rate', event.target.value);});
      dialog.addEventListener('change', event => {if (event.target?.id === 'muromachi-tax-resource') controller.update('resource', event.target.value);});
      dialog.addEventListener('submit', event => {if (event.target?.matches?.('[data-muromachi-tax-form]')) {event.preventDefault(); event.stopPropagation(); void controller.refresh();}});
      doc.body.appendChild(dialog); dialog.showModal?.(); dialog.querySelector('#muromachi-tax-title')?.focus?.({preventScroll:true});
    }
    function render(state) {
      if (!state.open || !state.authorized) {remove(); return;}
      ensure(); if (!content) return;
      const html = markup(state); if (html === lastHTML) return;
      const active = doc.activeElement, activeId = content.contains?.(active) ? active.id : null, top = content.scrollTop;
      if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(content, html, {key:['muromachi-tax', state.ownerId]}); else content.innerHTML = html;
      for (const [id, value] of [['muromachi-tax-rate', state.rate], ['muromachi-tax-resource', state.resource]]) {const node = content.querySelector('#' + id); if (node && node.value !== value) node.value = value;}
      if (content.scrollTop !== top) content.scrollTop = top;
      if (activeId) {const node = content.querySelector('#' + activeId); if (node && !node.disabled && doc.activeElement !== node) node.focus?.({preventScroll:true});}
      lastHTML = html;
    }
    controller = createController({...options, onChange:state => {render(state); options.onChange?.(state);}});
    return {open:() => controller.open(), close:() => controller.close(), refreshAccess:() => controller.refreshAccess(), isOpen:() => !!dialog?.open, getState:() => controller.snapshot(), controller, dispose() {controller.dispose(); remove();}};
  }
  let instance;
  global.SengokuMuromachiTax = {open:() => (instance ||= createUI()).open(), close:() => instance?.close(), refreshAccess:() => instance?.refreshAccess(), isOpen:() => instance?.isOpen() || false, dispose() {instance?.dispose(); instance = null;}};
  if (typeof module !== 'undefined' && module.exports) module.exports = {createController, createUI, cleanTax, cleanReceipt, cleanPending, markup, CAP};
})(typeof window !== 'undefined' ? window : globalThis);
