/* Military appointments are server-owned, additive titles with durable receipts. */
(function (global) {
  'use strict';
  const API = '/muromachi/military', STORE = 'sengoku-muromachi-military-pending-v1:';
  const ID = /^[A-Za-z0-9:_-]{1,150}$/, ACTIONS = {appoint:'任命', dismiss:'解任'};
  const RANKS = Object.freeze([
    {id:'konoe_shoso', name:'近衛将曹', level:1}, {id:'konoe_shogen', name:'近衛将監', level:2},
    {id:'konoe_shosho', name:'近衛少将', level:3}, {id:'konoe_chujo', name:'近衛中将', level:4},
    {id:'konoe_taisho', name:'近衛大将', level:5}
  ].map(rank => Object.freeze(rank)));
  const rankById = value => RANKS.find(rank => rank.id === value), DEFAULT_RANK = RANKS[0].id;
  const DEFINITIVE = new Set(['MUROMACHI_REQUIRED', 'MUROMACHI_ROLE_REQUIRED', 'MUROMACHI_TERM_CHANGED', 'MILITARY_CHANGED', 'INVALID_TARGET', 'PLAYER_NOT_FOUND', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const copy = value => JSON.parse(JSON.stringify(value));
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  const instant = value => integer(value) && Number.isFinite(new Date(value).getTime());
  const id = value => typeof value === 'string' && ID.test(value);
  const text = (value, max = 150) => typeof value === 'string' && value.length > 0 && value.length <= max;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

  function rankFields(value, active) {
    const keys = ['militaryRank', 'militaryRankName', 'militaryRankLevel'], supplied = keys.some(key => Object.hasOwn(value, key));
    const rank = active ? rankById(supplied ? value.militaryRank : DEFAULT_RANK) : null;
    if (active && !rank || supplied && (value.militaryRank !== (rank?.id ?? null) || value.militaryRankName !== (rank?.name ?? null) || value.militaryRankLevel !== (rank?.level ?? 0))) return null;
    return {militaryRank:rank?.id ?? null, militaryRankName:rank?.name ?? null, militaryRankLevel:rank?.level ?? 0};
  }
  function operationName(action, target, rankId) {
    if (action === 'dismiss') return '解任';
    if (!target.isMilitaryOfficer) return '任命';
    return rankById(rankId)?.level > target.militaryRankLevel ? '昇格' : '降格';
  }

  function cleanTarget(value) {
    if (!value || !id(value.id) || !text(value.name) || typeof value.isMilitaryOfficer !== 'boolean' || !integer(value.revision)) return null;
    if (value.militaryTitle !== (value.isMilitaryOfficer ? '武官' : null) || (value.isMilitaryOfficer ? !instant(value.appointedAt) : value.appointedAt !== null)) return null;
    const rank = rankFields(value, value.isMilitaryOfficer); if (!rank) return null;
    return {id:value.id, name:value.name, isMilitaryOfficer:value.isMilitaryOfficer, militaryTitle:value.militaryTitle, appointedAt:value.appointedAt, revision:value.revision, ...rank};
  }
  function cleanMilitary(value) {
    if (!value || typeof value.available !== 'boolean' || value.roleName !== '武官' || value.strengthMultiplier !== 1.5 || typeof value.hasMore !== 'boolean' || !Array.isArray(value.targets) || value.targets.length > 50) return null;
    if (value.available ? !id(value.termId) : value.termId !== null || value.targets.length || value.hasMore) return null;
    const targets = value.targets.map(cleanTarget);
    if (targets.some(target => !target) || new Set(targets.map(target => target.id)).size !== targets.length) return null;
    if (value.hasMore ? !id(value.nextCursor) || value.nextCursor !== targets.at(-1)?.id : value.nextCursor !== null) return null;
    if (value.reason !== undefined && value.reason !== null && !text(value.reason, 1000)) return null;
    const rankSupport = Object.hasOwn(value, 'ranks') || Object.hasOwn(value, 'defaultRank');
    if (rankSupport && (value.defaultRank !== DEFAULT_RANK || !Array.isArray(value.ranks) || value.ranks.length !== RANKS.length || value.ranks.some((rank, index) => rank?.id !== RANKS[index].id || rank.name !== RANKS[index].name || rank.level !== RANKS[index].level))) return null;
    return {available:value.available, termId:value.termId, roleName:'武官', strengthMultiplier:1.5, targets, hasMore:value.hasMore, nextCursor:value.nextCursor, reason:value.reason || '', rankSupport, ranks:rankSupport ? copy(RANKS) : [], defaultRank:rankSupport ? DEFAULT_RANK : null};
  }
  function cleanReceipt(value) {
    if (!value || !id(value.requestId) || value.id !== value.requestId || !Object.hasOwn(ACTIONS, value.action) || !id(value.termId) || !id(value.target?.id) || !text(value.target.name) || !integer(value.revision) || value.roleName !== '武官' || value.strengthMultiplier !== (value.action === 'appoint' ? 1.5 : 1) || !instant(value.at)) return null;
    const rank = rankFields(value, value.action === 'appoint'); if (!rank) return null;
    return {id:value.id, requestId:value.requestId, action:value.action, termId:value.termId, target:{id:value.target.id, name:value.target.name}, revision:value.revision, roleName:'武官', strengthMultiplier:value.strengthMultiplier, at:value.at, ...rank, rankVerified:Object.hasOwn(value, 'militaryRank')};
  }
  function cleanPending(value, owner) {
    const body = value?.body, target = cleanTarget(value?.target);
    if (value?.ownerId !== owner || !id(owner) || !body || !Object.hasOwn(ACTIONS, body.action) || !id(body.requestId) || !id(body.termId) || !id(body.targetPlayerId) || body.targetPlayerId === owner || !integer(body.expectedRevision) || body.confirmed !== true || !target || target.id !== body.targetPlayerId || target.revision !== body.expectedRevision) return null;
    const hasRank = Object.hasOwn(body, 'rankId');
    if (body.action === 'dismiss' ? !target.isMilitaryOfficer || hasRank : hasRank ? !rankById(body.rankId) || target.militaryRank === body.rankId : target.isMilitaryOfficer) return null;
    return {ownerId:owner, target, body:{action:body.action, targetPlayerId:body.targetPlayerId, termId:body.termId, expectedRevision:body.expectedRevision, requestId:body.requestId, confirmed:true, ...(hasRank ? {rankId:body.rankId} : {})}};
  }

  function createController(options = {}) {
    const getContext = options.getContext || (() => global.SengokuSocial?.getExpansionContext?.() || {});
    const request = options.request || ((route, settings) => global.SengokuSocial.muromachiRequest(route, settings));
    const uuid = options.uuid || (() => global.crypto.randomUUID());
    let storage = options.storage; try { storage ||= global.localStorage; } catch (_) {}
    let stamp = '', emittedStamp = '', emittedOpen = false, generation = 0, readSequence = 0, disposed = false;
    const empty = () => ({open:false, ownerId:'', authorized:false, termId:null, loading:false, sending:false, query:'', loadedQuery:'', cursor:null, view:null, rankChoices:{}, confirmation:null, pending:null, receipt:null, error:'', message:''});
    let state = empty();
    const storageKey = owner => STORE + encodeURIComponent(owner);
    const saved = owner => { try { return cleanPending(JSON.parse(storage?.getItem(storageKey(owner)) || 'null'), owner); } catch (_) { return null; } };
    function persist(record) {
      try { const encoded = JSON.stringify(record); storage.setItem(storageKey(record.ownerId), encoded); return storage.getItem(storageKey(record.ownerId)) === encoded; } catch (_) { return false; }
    }
    function forget(record) { try { if (saved(record.ownerId)?.body.requestId === record.body.requestId) storage.removeItem(storageKey(record.ownerId)); } catch (_) {} }
    function auth() {
      const context = getContext(), owner = String(context.playerId || context.user?.id || '');
      const authorized = id(owner) && context.user?.id === owner && context.user.isSecondaryOperator === true && !context.pending && !context.banned && context.user.isBanned !== true;
      return {owner, authorized, stamp:JSON.stringify([owner, context.epoch, context.accountEpoch, context.privilegeEpoch, context.user?.isSecondaryOperator, context.pending, context.banned, context.user?.isBanned])};
    }
    function identity() {
      const who = auth();
      if (who.stamp !== stamp) { stamp = who.stamp; generation++; readSequence++; state = {...empty(), ownerId:who.owner, authorized:who.authorized, pending:who.authorized ? saved(who.owner) : null}; }
      return who;
    }
    const current = (g, key) => !disposed && generation === g && stamp === key && auth().stamp === key;
    const snapshot = () => { if (!disposed) identity(); return copy(state); };
    function emit() { if (disposed) return; const value = snapshot(); emittedStamp = stamp; emittedOpen = value.open; options.onChange?.(value); }
    const locked = () => state.loading || state.sending || !!state.pending || !!state.confirmation;
    function choices(view) {
      return Object.fromEntries(view.targets.map(target => {
        const previous = state.view?.termId === view.termId && state.view.targets.find(row => row.id === target.id && row.revision === target.revision);
        return [target.id, previous && rankById(state.rankChoices[target.id]) ? state.rankChoices[target.id] : target.militaryRank || DEFAULT_RANK];
      }));
    }
    function validateView(result) {
      const view = result?.ok === true ? cleanMilitary(result.military) : null;
      if (!view || view.targets.some(target => target.id === state.ownerId)) throw Error('武官の任命状況を確認できませんでした。もう一度最新の状態を確認してください。');
      return view;
    }
    async function load(cursor = null) {
      identity(); if (disposed || !state.authorized || locked()) return false;
      const g = generation, key = stamp, sequence = ++readSequence, query = state.query.trim();
      state.loading = true; state.error = ''; emit();
      const valid = () => current(g, key) && readSequence === sequence && state.query.trim() === query;
      try {
        const params = [query ? 'q=' + encodeURIComponent(query) : '', cursor ? 'cursor=' + encodeURIComponent(cursor) : ''].filter(Boolean);
        const result = await request(API + (params.length ? '?' + params.join('&') : ''), {method:'GET'});
        if (!valid()) return false;
        const view = validateView(result);
        // A changed reign starts a fresh list. A cursor from the previous reign
        // must never leave reviewed controls attached to the new appointment.
        if (cursor && state.view?.termId !== view.termId) {
          state.view = null; state.termId = view.termId; state.cursor = null; state.error = '上皇の任命期間が変わりました。先頭から最新の状態を確認してください。'; return false;
        }
        state.rankChoices = choices(view); state.view = view; state.termId = view.termId; state.cursor = cursor; state.loadedQuery = query; return true;
      } catch (error) { if (valid()) { state.view = null; state.cursor = null; state.error = error.message || '武官の任命状況を確認できませんでした。'; } return false; }
      finally { if (valid()) { state.loading = false; emit(); } }
    }
    function setQuery(value) {
      identity(); if (disposed || !state.authorized || state.sending || state.pending || state.confirmation) return false;
      const query = String(value ?? '').slice(0, 80); if (query === state.query) return true;
      state.query = query; state.view = null; state.rankChoices = {}; state.cursor = null; state.loading = false; state.error = ''; readSequence++; emit(); return true;
    }
    function selectRank(targetId, rankId) {
      identity(); if (disposed || !state.authorized || locked() || !state.view?.available || !state.view.rankSupport || state.loadedQuery !== state.query.trim() || !rankById(rankId) || !state.view.targets.some(target => target.id === targetId)) return false;
      if (state.rankChoices[targetId] === rankId) return true;
      state.rankChoices[targetId] = rankId; state.error = ''; state.message = ''; emit(); return true;
    }
    function prepare(action, targetId, selectedRank) {
      identity(); if (disposed || !state.authorized || locked() || !state.view?.available || state.loadedQuery !== state.query.trim() || !Object.hasOwn(ACTIONS, action)) return false;
      const target = state.view.targets.find(candidate => candidate.id === targetId);
      const rankId = selectedRank ?? state.rankChoices[targetId] ?? DEFAULT_RANK;
      if (!target || target.id === state.ownerId || (action === 'dismiss' ? !target.isMilitaryOfficer : !state.view.rankSupport || !rankById(rankId) || target.militaryRank === rankId)) return false;
      state.confirmation = {action, termId:state.view.termId, target:copy(target), ...(action === 'appoint' ? {rankId} : {})}; state.error = ''; state.message = ''; emit(); return true;
    }
    function cancel() { identity(); if (state.sending || state.pending) return false; state.confirmation = null; emit(); return true; }
    async function retry() {
      const who = identity(); if (disposed || !who.authorized || !state.pending || state.loading || state.sending) return false;
      const record = copy(state.pending), g = generation, key = stamp;
      state.sending = true; state.error = ''; emit();
      try {
        // Preserve the exact target revision, reign and request number, including
        // after reload. A lost reply can only replay that same server receipt.
        const result = await request(API, {method:'POST', data:copy(record.body)});
        if (!current(g, key)) return false;
        const receipt = cleanReceipt(result?.receipt), view = validateView(result);
        if (!receipt || typeof result.idempotent !== 'boolean' || receipt.requestId !== record.body.requestId || receipt.action !== record.body.action || receipt.termId !== record.body.termId || receipt.target.id !== record.body.targetPlayerId || receipt.revision !== record.body.expectedRevision + 1 || Object.hasOwn(record.body, 'rankId') && (!receipt.rankVerified || receipt.militaryRank !== record.body.rankId)) throw Error('武官の任命・階級変更・解任の受付内容を確認できませんでした。同じ操作の結果を再確認してください。');
        state.receipt = receipt; state.rankChoices = Object.fromEntries(view.targets.map(target => [target.id, target.militaryRank || DEFAULT_RANK])); state.view = view; state.termId = view.termId; state.query = ''; state.loadedQuery = ''; state.cursor = null;
        forget(record); state.pending = null;
        state.message = receipt.target.name + 'の' + (receipt.action === 'appoint' && receipt.rankVerified ? receipt.militaryRankName + 'への' : '武官') + operationName(receipt.action, record.target, record.body.rankId) + (result.idempotent ? 'は実行済みです。受付記録を確認しました。現在の階級は一覧から確認できます。' : 'を確認しました。' + (receipt.action === 'appoint' ? 'どの階級でも兵士の攻撃・防御の強さは1.5倍です。' : '武官による兵士の強化は解除されました。'));
        return true;
      } catch (error) {
        if (!current(g, key)) return false;
        if (error.retryable !== true && DEFINITIVE.has(error.code)) { forget(record); state.pending = null; state.view = null; state.cursor = null; state.error = error.message || '在位・対象の役職が変わりました。最新の状態を確認してください。'; }
        else state.error = '通信結果が未確認です。同じ操作の結果を確認してください。受付番号と選んだ領主を保持しています。';
        return false;
      } finally { if (current(g, key)) { state.sending = false; emit(); } }
    }
    async function confirm() {
      identity(); if (disposed || !state.authorized || !state.confirmation || state.loading || state.sending || state.pending || !state.view?.available || state.view.termId !== state.confirmation.termId) return false;
      const review = copy(state.confirmation); let requestId; try { requestId = uuid(); } catch (_) {}
      if (!id(requestId)) { state.error = '操作番号を準備できませんでした。もう一度確認してください。'; emit(); return false; }
      const record = {ownerId:state.ownerId, target:review.target, body:{action:review.action, targetPlayerId:review.target.id, termId:review.termId, expectedRevision:review.target.revision, requestId, confirmed:true, ...(review.action === 'appoint' ? {rankId:review.rankId} : {})}};
      if (!persist(record)) { state.error = '再確認に必要な受付番号を保存できませんでした。ブラウザの保存設定を確認してください。'; emit(); return false; }
      state.pending = record; state.confirmation = null; return retry();
    }
    return {snapshot, getState:snapshot, setQuery, selectRank, prepare, cancel, confirm, retry, refresh:() => load(null),
      next() { identity(); return state.view?.hasMore && state.loadedQuery === state.query.trim() ? load(state.view.nextCursor) : Promise.resolve(false); },
      async open() { const who = identity(); if (disposed || !who.authorized) return false; state.open = true; emit(); return state.pending ? true : load(null); },
      close() { identity(); state.open = false; if (!state.sending) state.confirmation = null; readSequence++; state.loading = false; emit(); },
      refreshAccess() { identity(); if ((state.open || emittedOpen) && (stamp !== emittedStamp || state.open !== emittedOpen)) emit(); },
      dispose() { disposed = true; generation++; readSequence++; state = empty(); }};
  }

  const personMarkup = person => '<span class="muromachi-person"><strong>' + esc(person.name) + '</strong><small>公開ID：' + esc(person.id) + '</small></span>';
  const rankReview = (target, rankId, action) => '<dl class="muromachi-military-rank-review"><div><dt>現在の階級</dt><dd>' + esc(target.militaryRankName || '武官未任命') + '</dd></div><div><dt>変更後</dt><dd>' + esc(action === 'dismiss' ? '武官未任命' : rankById(rankId)?.name || '武官') + '</dd></div></dl>';
  function markup(state) {
    if (!state.authorized) return '<p class="muromachi-access">任命された上皇本人だけが武官を任命・解任できます。</p>';
    const locked = state.loading || state.sending || !!state.pending || !!state.confirmation, disabled = locked ? ' disabled' : '', view = state.view;
    let html = '<section class="muromachi-military-intro"><span class="muromachi-eyebrow">上皇の院政</span><h3>五つの階級から武官を任命</h3><p>自分以外の全プレイヤーから任命し、階級を選んで昇格・降格できます。どの階級でも兵士の攻撃・防御の強さは<strong>1.5倍</strong>です。解任すると、この強化が解除されます。</p><ol class="muromachi-military-ranks" aria-label="武官の階級・下位から上位">' + RANKS.map(rank => '<li>' + esc(rank.name) + '</li>').join('') + '</ol><p class="muromachi-military-note">下位から近衛将曹・近衛将監・近衛少将・近衛中将・近衛大将の順です。現在の官職・位階は保持されます。ログアウト中の領主も名前や公開IDで検索できます。</p></section>';
    if (state.error) html += '<p class="muromachi-feedback is-error" role="alert">' + esc(state.error) + '</p>';
    if (state.message) html += '<p class="muromachi-feedback" role="status">' + esc(state.message) + '</p>';
    if (state.pending) html += '<section class="muromachi-pending"><h3>武官' + operationName(state.pending.body.action, state.pending.target, state.pending.body.rankId) + 'の結果を確認</h3>' + personMarkup(state.pending.target) + rankReview(state.pending.target, state.pending.body.rankId, state.pending.body.action) + '<p>選んだ領主・階級と受付番号を保持しています。同じ操作の結果を確認するまで、新しい任命・階級変更・解任はできません。</p><p class="muromachi-military-request">受付番号 <code>' + esc(state.pending.body.requestId) + '</code></p><button type="button" class="button gold" data-military="retry"' + (state.sending ? ' disabled' : '') + '>' + (state.sending ? '結果を確認中…' : '同じ操作の結果を確認') + '</button></section>';
    if (state.confirmation) {
      const review = state.confirmation, operation = operationName(review.action, review.target, review.rankId);
      html += '<section class="muromachi-confirm" aria-labelledby="muromachi-military-confirm-title"><h3 id="muromachi-military-confirm-title" tabindex="-1">この領主を' + (review.action === 'appoint' ? esc(rankById(review.rankId).name) + 'に' + operation : '武官から解任') + 'しますか？</h3>' + personMarkup(review.target) + rankReview(review.target, review.rankId, review.action) + '<p>' + (review.action === 'appoint' ? review.target.isMilitaryOfficer ? '選んだ階級へ変更します。兵士の攻撃・防御の強さは1.5倍のままです。' : '武官の役職と選んだ階級を付与し、兵士の攻撃・防御の強さを1.5倍にします。' : '武官の役職を解任し、武官による兵士の1.5倍の強化を解除します。') + '現在の官職・位階は保持されます。</p><div class="muromachi-actions"><button type="button" class="button" data-military="cancel"' + (state.sending ? ' disabled' : '') + '>戻って確認</button><button type="button" class="button gold" data-military="confirm"' + (state.sending ? ' disabled' : '') + '>' + operation + 'する</button></div></section>';
    }
    html += '<form class="muromachi-search" data-military-search><label for="muromachi-military-query">領主名・公開IDを検索</label><div><input id="muromachi-military-query" type="search" maxlength="80" autocomplete="off" value="' + esc(state.query) + '"' + (state.sending || state.pending || state.confirmation ? ' disabled' : '') + '><button type="submit" class="button"' + disabled + '>検索</button></div></form>';
    if (state.loading) html += '<p role="status">武官の任命状況を確認しています…</p>';
    if (!view) return html + (state.loading || state.pending ? '' : '<p>名前・公開IDで検索するか、最新の状態を確認してください。</p>');
    if (!view.available) return html + '<p class="muromachi-access">' + esc(view.reason || '現在の上皇の任命状態を確認してください。') + '</p>';
    if (!view.rankSupport) html += '<p class="muromachi-access" role="status">サーバーの武官階級を確認できていません。最新の状態を確認してから、階級を選んで任命してください。</p>';
    html += '<section class="muromachi-military-list" aria-labelledby="muromachi-military-list-title"><header><h3 id="muromachi-military-list-title">領主一覧</h3><span>このページ ' + view.targets.length + '人</span></header><div class="muromachi-targets">';
    html += view.targets.map((target, index) => {
      const rankId = state.rankChoices[target.id] || target.militaryRank || DEFAULT_RANK, selectId = 'muromachi-military-rank-' + index, unchanged = target.militaryRank === rankId;
      return '<article class="muromachi-target muromachi-military-target" data-stable-key="military-' + esc(target.id) + '">' + personMarkup(target) + '<span class="muromachi-military-role' + (target.isMilitaryOfficer ? ' is-appointed' : '') + '">' + (target.isMilitaryOfficer ? esc(target.militaryRankName) + ' · 兵士1.5倍' : '武官未任命') + '</span><div class="muromachi-military-rank-controls"><label for="' + selectId + '">' + (target.isMilitaryOfficer ? '変更する階級' : '任命する階級') + '<select id="' + selectId + '" data-military-rank data-player-id="' + esc(target.id) + '" aria-label="' + esc(target.name) + 'の武官階級"' + (locked || !view.rankSupport ? ' disabled' : '') + '>' + RANKS.map(rank => '<option value="' + rank.id + '"' + (rank.id === rankId ? ' selected' : '') + '>' + esc(rank.name) + (rank.level === 5 ? '（最高位）' : '') + '</option>').join('') + '</select></label><div class="muromachi-actions"><button type="button" class="button gold" data-military="appoint" data-player-id="' + esc(target.id) + '"' + (locked || !view.rankSupport || unchanged ? ' disabled' : '') + '>' + (target.isMilitaryOfficer ? unchanged ? '別の階級を選択' : operationName('appoint', target, rankId) + 'の内容を確認' : '任命の内容を確認') + '</button>' + (target.isMilitaryOfficer ? '<button type="button" class="button" data-military="dismiss" data-player-id="' + esc(target.id) + '"' + disabled + '>武官解任の内容を確認</button>' : '') + '</div></div></article>';
    }).join('');
    if (!view.targets.length) html += '<p>該当する領主が見つかりません。名前・公開IDを変えて検索してください。</p>';
    html += '</div><nav class="muromachi-military-pagination" aria-label="領主一覧のページ">' + (state.cursor ? '<button type="button" class="button" data-military="refresh"' + disabled + '>先頭に戻る</button>' : '') + (view.hasMore ? '<button type="button" class="button" data-military="next"' + disabled + '>次の領主を表示</button>' : '<span>最後のページです</span>') + '</nav></section>';
    return html;
  }

  let controller = null, dialog = null, content = null, focus = null, lastHTML = '', lastScope = '', lastQuery = '';
  const current = () => controller || (controller = createController({onChange:render}));
  const renderScope = state => JSON.stringify([state.ownerId, state.authorized, state.termId]);
  function unmount() {
    if (!dialog) return;
    const old = dialog, target = focus; global.SengokuInteractionGuard?.cancel?.(old); global.SengokuStableDOM?.forget?.(content);
    dialog = null; content = null; focus = null; lastHTML = ''; lastScope = ''; lastQuery = '';
    old.close?.(); old.remove?.(); if (target?.isConnected) target.focus?.({preventScroll:true});
  }
  function mount() {
    focus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.className = 'muromachi-dialog muromachi-military-dialog'; dialog.setAttribute('aria-labelledby', 'muromachi-military-title');
    dialog.innerHTML = '<header class="muromachi-header"><div><span class="muromachi-eyebrow">上皇の院政</span><h2 id="muromachi-military-title">武官の任命・階級変更</h2></div><button type="button" class="button" data-military="close">閉じる</button></header><div class="muromachi-content muromachi-military-content"></div><footer class="muromachi-footer"><span>全階級で兵士の攻撃・防御 1.5倍</span><button type="button" class="button" data-military="refresh">最新の状態を確認</button></footer>';
    content = dialog.querySelector('.muromachi-content');
    dialog.addEventListener('cancel', event => { event.preventDefault(); current().close(); });
    dialog.addEventListener('click', event => {
      const button = event.target?.closest?.('[data-military]'); if (!button || button.disabled || !dialog?.contains(button)) return;
      event.preventDefault(); event.stopPropagation(); const action = button.getAttribute('data-military'), control = current();
      if (action === 'close') control.close();
      else if (['refresh', 'next', 'retry', 'confirm'].includes(action)) void control[action]();
      else if (action === 'cancel') control.cancel();
      else if (['appoint', 'dismiss'].includes(action) && control.prepare(action, button.getAttribute('data-player-id'))) { dialog?.querySelector('.muromachi-confirm')?.scrollIntoView?.({block:'nearest'}); dialog?.querySelector('#muromachi-military-confirm-title')?.focus?.({preventScroll:true}); }
    });
    dialog.addEventListener('input', event => { if (event.target?.id === 'muromachi-military-query') current().setQuery(event.target.value); });
    dialog.addEventListener('change', event => { if (event.target?.matches?.('[data-military-rank]')) current().selectRank(event.target.getAttribute('data-player-id'), event.target.value); });
    dialog.addEventListener('submit', event => { if (!event.target?.matches?.('[data-military-search]')) return; event.preventDefault(); event.stopPropagation(); void current().refresh(); });
    global.document.body.appendChild(dialog); dialog.showModal?.();
  }
  function render(state = current().snapshot()) {
    if (!state.open || !state.authorized) { unmount(); return; }
    if (!dialog) mount();
    const host = dialog, body = content, scope = renderScope(state), changed = scope !== lastScope;
    if (global.SengokuInteractionGuard?.defer?.(host, () => render(), {force:changed, current:() => dialog === host && content === body && current().snapshot().open && renderScope(current().snapshot()) === scope})) return;
    const html = markup(state), active = global.document.activeElement, activeId = !changed && body.contains?.(active) ? active.id : null, selection = activeId ? [active.selectionStart, active.selectionEnd] : null, scroll = body.scrollTop;
    if (html !== lastHTML || changed) { if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(body, html, {key:['muromachi-military', scope]}); else body.innerHTML = html; }
    const query = body.querySelector('#muromachi-military-query'); if (query && (changed || lastQuery !== state.query) && query.value !== state.query) query.value = state.query;
    for (const select of body.querySelectorAll('[data-military-rank]')) { const value = state.rankChoices[select.getAttribute('data-player-id')]; if (value && select.value !== value) select.value = value; }
    lastHTML = html; lastScope = scope; lastQuery = state.query;
    const refresh = dialog.querySelector('.muromachi-footer [data-military="refresh"]'); if (refresh) refresh.disabled = state.loading || state.sending || !!state.confirmation || !!state.pending;
    if (!changed && body.scrollTop !== scroll) body.scrollTop = scroll;
    if (activeId) { const node = body.querySelector('#' + activeId); if (node && !node.disabled && node !== global.document.activeElement) { node.focus?.({preventScroll:true}); try { node.setSelectionRange?.(...selection); } catch (_) {} } }
  }
  const exported = {createController, cleanTarget, cleanMilitary, cleanReceipt, cleanPending, markup, ranks:RANKS, open:() => current().open(), close:() => current().close(), refresh:() => current().refresh(), getState:() => current().snapshot(), refreshAccess:() => controller?.refreshAccess(), dispose() { unmount(); controller?.dispose(); controller = null; }};
  global.SengokuMuromachiMilitary = exported; if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
