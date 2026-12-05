/* Three houses of a living shogunate. Appointments are server-owned. */
(function (global) {
  'use strict';
  const HOUSES = { owari: '尾張家', kii: '紀伊家', mito: '水戸家' };
  const TERM_MS = 15 * 86400000;
  const DEFINITIVE = new Set(['GOSANKE_CHANGED', 'GOSANKE_REQUIRED', 'GOSANKE_ALREADY_APPOINTED', 'GOSANKE_OCCUPIED', 'GOSANKE_HOUSE_OCCUPIED', 'GOSANKE_NOT_APPOINTED', 'GOSANKE_TARGET_REQUIRED', 'GOSANKE_INVALID_TARGET', 'SHOGUNATE_REQUIRED', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);
  const governmentId = value => typeof value === 'string' && /^sg_[a-f0-9]{32}$/.test(value);
  const eventId = value => typeof value === 'string' && /^tb_[a-f0-9]{32}$/.test(value);
  const text = (value, max = 160) => typeof value === 'string' && value.length > 0 && value.length <= max;
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  const time = value => integer(value) && Number.isFinite(new Date(value).getTime());
  const house = value => Object.hasOwn(HOUSES, value);
  const tenka = view => view?.candidateSource === 'tenka-battle';
  function baseFields(value) {
    return value && (value.baseId == null || id(value.baseId)) && text(value.baseName) && value.title === '御三家・' + value.baseName ? {baseId:value.baseId || null,baseName:value.baseName,title:value.title} : null;
  }
  const monotonic = () => global.performance?.now?.() ?? Date.now();
  const clock = value => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
  function cleanGovernment(value) {
    if (!value || !governmentId(value.id) || !text(value.name) || !id(value.ownerId) || !text(value.ownerName) || !time(value.openedAt) || !time(value.expiresAt) || value.expiresAt !== value.openedAt + TERM_MS) return null;
    return { id: value.id, name: value.name, ownerId: value.ownerId, ownerName: value.ownerName, openedAt: value.openedAt, expiresAt: value.expiresAt };
  }
  function cleanData(value) {
    if (!value || value.version !== 1 || typeof value.available !== 'boolean' || value.reason != null && !text(value.reason, 600) || !time(value.serverNow) || !integer(value.revision) || !['shogun', 'gosanke', null].includes(value.role) || value.house != null && !house(value.house)) return null;
    const government = value.government == null ? null : cleanGovernment(value.government);
    if (value.government != null && !government || value.available && (!government || !value.role) || value.role === 'gosanke' && !house(value.house)) return null;
    if (!Array.isArray(value.governments) || value.governments.length > 100 || !Array.isArray(value.members) || value.members.length > 3 || !Array.isArray(value.candidates) || value.candidates.length > 100 || value.nextCursor != null && !id(value.nextCursor)) return null;
    const candidateSource = value.candidateSource ?? 'players', eligibilityEventId = value.eligibilityEventId ?? null;
    if (!['players','tenka-battle'].includes(candidateSource) || (candidateSource === 'tenka-battle' ? !eventId(eligibilityEventId) : eligibilityEventId != null)) return null;
    const governments = value.governments.map(cleanGovernment);
    const members = value.members.map(item => item && house(item.house) && text(item.title) && id(item.playerId) && text(item.name) && time(item.appointedAt) && (candidateSource !== 'tenka-battle' || baseFields(item)) ? { house: item.house, title: item.title, playerId: item.playerId, name: item.name, appointedAt: item.appointedAt, ...(candidateSource === 'tenka-battle' ? baseFields(item) : {}) } : null);
    const candidates = value.candidates.map(item => item && id(item.id) && text(item.name) && (candidateSource !== 'tenka-battle' || baseFields(item)) ? { id: item.id, name: item.name, ...(candidateSource === 'tenka-battle' ? baseFields(item) : {}) } : null);
    if (governments.some(item => !item) || members.some(item => !item) || candidates.some(item => !item)) return null;
    if (new Set(governments.map(item => item.id)).size !== governments.length || new Set(members.map(item => item.house)).size !== members.length || new Set(members.map(item => item.playerId)).size !== members.length || new Set(candidates.map(item => item.id)).size !== candidates.length || value.role !== 'shogun' && candidates.length) return null;
    return { version: 1, available: value.available, reason: value.reason || null, serverNow: value.serverNow, government, governments, role: value.role, house: value.house || null, revision: value.revision, members, candidates, nextCursor: value.nextCursor || null, candidateSource, eligibilityEventId };
  }
  function cleanPending(value) {
    if (!value || !['appoint', 'dismiss'].includes(value.action) || !governmentId(value.governmentId) || !house(value.house) || !id(value.targetPlayerId) || !integer(value.expectedRevision) || !id(value.requestId)) return null;
    return { action: value.action, governmentId: value.governmentId, house: value.house, targetPlayerId: value.targetPlayerId, expectedRevision: value.expectedRevision, requestId: value.requestId };
  }
  const pendingKey = owner => 'sengoku-gosanke-pending-v1:' + encodeURIComponent(owner);
  const context = () => global.SengokuBridge?.getExpansionAccess?.() || global.SengokuSocial?.getExpansionContext?.() || {};
  const stampOf = c => JSON.stringify([c.playerId || '', c.epoch ?? null, c.accountEpoch ?? null, c.privilegeEpoch ?? null, Boolean(c.user), Boolean(c.pending), Boolean(c.banned), Boolean(c.user?.isBanned)]);
  const allowed = c => id(c.playerId) && c.user?.id === c.playerId && !c.pending && !c.banned && !c.user.isBanned;
  const connected = () => allowed(context()) && context().connected !== false;
  let dialog = null, returnFocus = null, owner = '', stamp = '', generation = 0, readSequence = 0, timer = null;
  let data = null, receivedAt = 0, selectedGovernment = '', selectedHouse = 'owari', searchText = '', searched = false, searchQuery = '';
  let busy = false, writing = false, pending = null, confirmation = null, error = '', message = '', renderedHTML = '', nextPoll = 0, previousExpired = false;
  function readPending(playerId) { try { return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(playerId)) || 'null')); } catch (_) { return null; } }
  function identity() {
    const c = context(), next = stampOf(c);
    if (next !== stamp) {
      stamp = next; owner = String(c.playerId || ''); generation++; readSequence++; close();
      data = null; selectedGovernment = ''; selectedHouse = 'owari'; searchText = ''; searchQuery = ''; searched = false;
      busy = false; writing = false; confirmation = null; error = ''; message = ''; pending = allowed(c) ? readPending(owner) : null;
    }
    return c;
  }
  const current = (token, turn) => { const c = identity(); return allowed(c) && token === stamp && turn === generation; };
  const serverNow = () => data ? data.serverNow + Math.max(0, monotonic() - receivedAt) : null;
  const expired = () => Boolean(data?.government && serverNow() >= data.government.expiresAt);
  const canManage = () => connected() && data?.available && data.role === 'shogun' && data.government?.ownerId === owner && !expired() && !busy && !pending;
  function validateOwner(view, requested) {
    if (requested && view.government && view.government.id !== requested) return false;
    if (view.available && view.role === 'shogun' && view.government.ownerId !== owner) return false;
    if (view.available && view.role === 'gosanke' && !view.members.some(member => member.house === view.house && member.playerId === owner)) return false;
    return true;
  }
  function adopt(view) {
    data = view; receivedAt = monotonic(); selectedGovernment = view.government?.id || selectedGovernment; if (tenka(view)) searched = true;
    if (confirmation && (!canReview() || confirmation.governmentId !== view.government?.id || confirmation.expectedRevision !== view.revision || tenka(view) && confirmation.title !== personTitle(confirmation.targetPlayerId,confirmation.house))) confirmation = null;
    previousExpired = expired(); nextPoll = monotonic() + 15000;
  }
  const canReview = () => data?.available && data.role === 'shogun' && data.government?.ownerId === owner && !expired();
  const seatLabel = key => tenka(data) ? data.members.find(person => person.house === key)?.title || '御三家（空席 ' + (Object.keys(HOUSES).indexOf(key) + 1) + '）' : HOUSES[key];
  const personTitle = (player,key) => tenka(data) ? data.members.find(person => person.playerId === player)?.title || data.candidates.find(person => person.id === player)?.title || '御三家' : HOUSES[key];
  function remaining() {
    if (!data?.government) return '';
    const seconds = Math.max(0, Math.ceil((data.government.expiresAt - serverNow()) / 1000));
    return seconds ? `残り ${Math.floor(seconds / 86400)}日 ${Math.floor(seconds / 3600) % 24}時間 ${Math.floor(seconds / 60) % 60}分` : 'この幕府の存続期間は終了しました';
  }
  function clearPending(record) {
    if (readPending(owner)?.requestId === record.requestId) try { global.localStorage.removeItem(pendingKey(owner)); } catch (_) {}
    pending = null;
  }
  async function request(route, options = { method: 'GET' }) {
    if (typeof global.SengokuSocial?.expansionRequest !== 'function') throw Error('領主の接続を確認してから、もう一度開いてください。');
    return global.SengokuSocial.expansionRequest(route, options);
  }
  function confirmationMarkup() {
    if (!confirmation) return '';
    const appoint = confirmation.action === 'appoint';
    return `<section class="gosanke-confirm" aria-labelledby="gosanke-confirm-title"><h3 id="gosanke-confirm-title" tabindex="-1">${appoint ? '御三家に任命しますか？' : '御三家を解任しますか？'}</h3><p><strong>${esc(confirmation.name)}</strong>を${esc(confirmation.title || HOUSES[confirmation.house])}${appoint ? 'に任命します。' : 'から解任します。'}</p><p>${appoint ? '公共事業の発展・領民救済・街道巡見と政務履歴の閲覧を委任します。費用は実行した領主本人の資源から支払い、成果はこの幕府に反映されます。' : '解任すると、この幕府の委任政務を操作できなくなります。これまでの発展と政務の記録は残ります。'}</p><div class="gosanke-actions"><button class="button" data-gosanke="cancel" ${busy ? 'disabled' : ''}>戻る</button><button class="button ${appoint ? 'gold' : 'danger'}" data-gosanke="confirm" ${canManage() ? '' : 'disabled'}>${appoint ? '任命する' : '解任する'}</button></div></section>`;
  }
  function render() {
    if (!dialog) return;
    const host = dialog, body = host.querySelector('.gosanke-content');
    let html = `<p class="gosanke-status ${error ? 'is-error' : ''}" role="${error ? 'alert' : 'status'}">${esc(error || message || '')}</p>`;
    if (pending) html += `<section class="gosanke-pending"><h3>任免の結果を確認してください</h3><p>通信が途切れても、同じ操作番号で結果を確認します。確認が終わるまで次の任免は行いません。</p><button class="button gold" data-gosanke="retry" ${busy || !connected() ? 'disabled' : ''}>前の任免結果を確認</button></section>`;
    if (data?.governments.length > 1) html += `<label class="gosanke-government-label" for="gosanke-government">確認する幕府<select id="gosanke-government" data-gosanke-government ${busy || pending ? 'disabled' : ''}>${data.governments.map(government => `<option value="${esc(government.id)}" ${government.id === selectedGovernment ? 'selected' : ''}>${esc(government.name)}（将軍：${esc(government.ownerName)}）</option>`).join('')}</select></label>`;
    if (!data) html += `<div class="gosanke-empty"><h3>${busy ? '御三家の名簿を確認しています' : '御三家の名簿'}</h3><p>将軍と、任命された御三家が利用できます。</p></div>`;
    else if (!data.available) html += `<div class="gosanke-empty"><span class="gosanke-seal" aria-hidden="true">三</span><h3>御三家の任命と委任政務</h3><p>${esc(data.reason || '存続中の幕府の将軍、または御三家に任命された領主が利用できます。')}</p><p>御三家に任命されると、自分の幕府を開設していなくても、この画面から所属先の政務に参加できます。</p></div>`;
    else {
      const government = data.government;
      html += `<section class="gosanke-overview"><div><small>${data.role === 'shogun' ? '将軍の御三家名簿' : 'あなたが仕える幕府'}</small><h3>${esc(government.name)}</h3><p>征夷大将軍：${esc(government.ownerName)}</p></div><span class="gosanke-role">${data.role === 'shogun' ? '征夷大将軍' : esc(tenka(data) ? personTitle(owner,data.house) : HOUSES[data.house] + ' · 御三家')}</span><p class="gosanke-term">終了：${esc(clock(government.expiresAt))}（日本時間）<br><span data-gosanke-term>${esc(remaining())}</span></p></section>`;
      html += `<section class="gosanke-delegation"><h3>御三家に委任する政務</h3><p>公共事業の発展・領民救済・街道巡見・政務履歴の閲覧を担当します。<strong>費用は実行者本人の資源</strong>から支払い、事業レベルと威信は<strong>${esc(government.name)}</strong>に加算されます。</p><p>国策の選択・資源褒賞の受取・発展目標の褒賞・御三家の任免は将軍が行います。${tenka(data) ? '天下分け目の合戦の2〜4位から3名を任命します。役職は本人の現在の本拠点名（例：御三家・佐賀城）で表示し、本拠点は移転しません。同じ領主は兼任できません。' : '尾張・紀伊・水戸は各1名で、同じ領主は兼任できません。'}</p><button class="button gold" data-gosanke="governance" ${expired() || busy || pending ? 'disabled' : ''}>${data.role === 'shogun' ? '幕府政庁を開く' : '委任された政務を開く'}</button></section>`;
      if (!connected()) html += '<p class="gosanke-status" role="status">接続を確認すると、御三家の任免を行えます。</p>';
      html += confirmationMarkup();
      html += `<div class="gosanke-houses">${Object.entries(HOUSES).map(([key, label]) => {
        const member = data.members.find(person => person.house === key), title = tenka(data) ? member?.title || '御三家（未任命）' : label;
        return `<article class="gosanke-house ${data.house === key && data.role === 'gosanke' ? 'is-mine' : ''}" data-stable-key="house:${key}"><div class="gosanke-house-heading"><span class="gosanke-seal" aria-hidden="true">${esc(tenka(data) ? member?.baseName?.[0] || '御' : label[0])}</span><h3>${esc(title)}</h3></div>${member ? `<p class="gosanke-person">${esc(member.name)}</p><p class="gosanke-muted">${esc(clock(member.appointedAt))} 任命</p>${data.role === 'shogun' ? `<button class="button" data-gosanke="dismiss" data-house="${key}" data-player="${esc(member.playerId)}" ${canManage() ? '' : 'disabled'}>解任内容を確認</button>` : data.house === key ? '<span class="gosanke-role">あなたの役職</span>' : ''}` : `<p class="gosanke-person is-empty">未任命</p>${data.role === 'shogun' ? `<button class="button gold" data-gosanke="select-house" data-house="${key}" ${canManage() ? '' : 'disabled'}>任命する領主を選ぶ</button>` : ''}`}</article>`;
      }).join('')}</div>`;
      if (data.role === 'shogun' && !expired()) {
        const occupied = data.members.some(member => member.house === selectedHouse);
        html += `<section class="gosanke-search"><h3>${tenka(data) ? '合戦2〜4位の御三家候補' : '領主名から任命する'}</h3>${tenka(data) ? '<p class="gosanke-muted">候補の本拠点名が、その領主の御三家の役職になります。</p>' : ''}<form data-gosanke-search><div class="gosanke-search-fields"><label for="gosanke-house">${tenka(data) ? '任命する空席' : '任命する家'}<select id="gosanke-house" aria-label="${tenka(data) ? '任命する空席' : '任命する家'}" data-gosanke-house ${canManage() ? '' : 'disabled'}>${Object.entries(HOUSES).map(([key,label]) => `<option value="${key}" ${key === selectedHouse ? 'selected' : ''}>${esc(seatLabel(key))}</option>`).join('')}</select></label><label for="gosanke-query">領主名<input id="gosanke-query" data-gosanke-query type="search" maxlength="80" value="${esc(searchText)}" placeholder="任命する領主名を入力" autocomplete="off" ${canManage() ? '' : 'disabled'}></label><button class="button gold" type="submit" ${canManage() ? '' : 'disabled'}>検索する</button></div></form>${occupied ? `<p class="gosanke-muted">${esc(seatLabel(selectedHouse))}には任命済みの領主がいます。交代させる場合は、先に解任してください。</p>` : ''}${searched ? `<ul class="gosanke-candidates">${data.candidates.map(person => `<li data-stable-key="candidate:${esc(person.id)}"><span>${esc(person.name)}${tenka(data) ? `<small class="gosanke-candidate-title">${esc(person.title)}</small>` : ''}</span><button class="button" data-gosanke="appoint" data-house="${selectedHouse}" data-player="${esc(person.id)}" ${!canManage() || occupied || person.id === owner || data.members.some(member => member.playerId === person.id) ? 'disabled' : ''}>${esc(tenka(data) ? person.title : HOUSES[selectedHouse])}に任命</button></li>`).join('') || `<li class="gosanke-muted">${tenka(data) ? '任命できる候補がいません。任命済みの名簿と候補の現在の資格を確認してください。' : '任命できる領主が見つかりませんでした。名前を変えて検索してください。'}</li>`}</ul>${data.nextCursor ? `<button class="button" data-gosanke="more" ${canManage() ? '' : 'disabled'}>候補をさらに表示</button>` : ''}` : '<p class="gosanke-muted">名前を検索し、候補を選んで任命内容を確認してください。</p>'}</section>`;
      }
    }
    if (html !== renderedHTML) {
      if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(body, html, { key: stamp });
      else { const top = body.scrollTop; body.innerHTML = html; body.scrollTop = top; }
      renderedHTML = html;
    }
    const reload = host.querySelector('[data-gosanke="reload"]'); if (reload) reload.disabled = busy;
  }
  async function load({ background = false, append = false } = {}) {
    const c = identity(); if (!allowed(c) || writing) return false;
    const token = stamp, turn = generation, requestNumber = ++readSequence, requested = selectedGovernment, q = searched ? searchQuery : '';
    const previousCandidates = append ? clone(data?.candidates || []) : [];
    const cursor = append ? data?.nextCursor : null;
    const query = []; if (requested) query.push('governmentId=' + encodeURIComponent(requested)); if (q) query.push('q=' + encodeURIComponent(q)); if (cursor) query.push('cursor=' + encodeURIComponent(cursor));
    const valid = () => current(token, turn) && requestNumber === readSequence;
    if (!background || !data) { busy = true; error = ''; render(); }
    try {
      const result = await request('/shogunate/gosanke' + (query.length ? '?' + query.join('&') : ''), { method: 'GET' });
      if (!valid()) return false;
      const view = result?.ok === true ? cleanData(result.gosanke) : null;
      if (!view || !validateOwner(view, requested)) throw Error('御三家の情報を確認できませんでした。名簿を更新してください。');
      if (append && view.role === 'shogun') view.candidates = [...new Map([...previousCandidates, ...view.candidates].map(person => [person.id,person])).values()];
      adopt(view); error = ''; return true;
    } catch (e) {
      if (valid()) { error = e.message || '御三家の名簿を読み込めませんでした。'; if ([401,403].includes(Number(e.status)) || ['GOSANKE_REQUIRED','SHOGUNATE_REQUIRED'].includes(e.code)) { data = null; confirmation = null; } }
      return false;
    } finally { if (valid()) { busy = false; nextPoll = monotonic() + 15000; render(); } }
  }
  async function search(value, append = false) {
    identity(); if (!canManage()) return false;
    const q = String(value ?? searchText).trim().slice(0,80);
    if (!q && !tenka(data)) { error = '任命する領主名を入力してください。'; render(); return false; }
    searchText = q; searchQuery = q; searched = true; confirmation = null; return load({ append });
  }
  function selectHouse(value) {
    identity(); if (!canManage() || !house(value)) return false;
    selectedHouse = value; confirmation = null; render();
    const input = dialog?.querySelector('[data-gosanke-query]'); input?.focus?.({preventScroll:true}); input?.scrollIntoView?.({block:'nearest'}); return true;
  }
  async function selectGovernment(value) {
    identity(); if (busy || pending || !data?.governments.some(government => government.id === value)) return false;
    selectedGovernment = value; data = null; confirmation = null; searchText = ''; searchQuery = ''; searched = false; selectedHouse = 'owari'; return load();
  }
  function prepare(action, houseId, playerId) {
    identity(); if (!canManage() || !house(houseId) || !['appoint','dismiss'].includes(action)) return false;
    const member = data.members.find(person => person.house === houseId);
    const person = action === 'appoint' ? data.candidates.find(candidate => candidate.id === playerId) : member?.playerId === playerId ? { id: member.playerId, name: member.name } : null;
    if (!person || person.id === owner || action === 'appoint' && (member || data.members.some(item => item.playerId === person.id))) return false;
    confirmation = { action, house: houseId, targetPlayerId: person.id, name: person.name, title: personTitle(person.id,houseId), expectedRevision: data.revision, governmentId: data.government.id };
    error = ''; message = ''; render(); const title = dialog?.querySelector('#gosanke-confirm-title'); title?.focus?.({preventScroll:true}); title?.scrollIntoView?.({block:'nearest'}); return true;
  }
  async function execute(retry = false) {
    identity(); if (!connected() || busy || retry && !pending || !retry && (pending || !confirmation || !canManage())) return false;
    const token = stamp, turn = generation;
    if (!pending) {
      if (confirmation.expectedRevision !== data.revision || confirmation.governmentId !== data.government.id) { confirmation = null; error = '名簿が更新されました。任命内容を選び直してください。'; render(); return false; }
      try {
        const record = cleanPending({ ...confirmation, requestId: global.crypto?.randomUUID?.() });
        if (!record) throw Error('任免の操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(pendingKey(owner), encoded);
        if (global.localStorage.getItem(pendingKey(owner)) !== encoded) throw Error('任免の確認情報を保存できません。端末の保存設定を確認してください。');
        pending = record;
      } catch (e) { error = e.message || '任免の確認情報を保存できませんでした。'; render(); return false; }
    }
    const record = clone(pending); readSequence++; writing = busy = true; confirmation = null; error = ''; message = ''; render(); let refresh = false;
    try {
      const { action, ...body } = record;
      const result = await request('/shogunate/gosanke/' + action, { method: 'POST', data: body });
      if (!current(token, turn)) return false;
      const view = result?.ok === true ? cleanData(result.gosanke) : null, receipt = result?.receipt;
      if (!view || !validateOwner(view, record.governmentId) || !receipt || receipt.id !== record.requestId || receipt.action !== record.action || receipt.governmentId !== record.governmentId || receipt.house !== record.house || receipt.targetPlayerId !== record.targetPlayerId || typeof receipt.name !== 'string' || receipt.name.length > 160 || !time(receipt.at)) throw Error('任免の結果を確認できませんでした。同じ操作番号で結果を確認してください。');
      adopt(view); clearPending(record); searched = tenka(view); searchText = ''; searchQuery = '';
      message = `${receipt.name || '対象の領主'}${record.action === 'appoint' ? 'を' + personTitle(record.targetPlayerId,record.house) + 'に任命しました。' : 'を' + personTitle(record.targetPlayerId,record.house) + 'から解任しました。'}${result.idempotent ? '実行済みの記録を確認しました。' : ''}`;
      global.SengokuBridge?.playInterfaceSound?.('tap'); return true;
    } catch (e) {
      if (!current(token, turn)) return false;
      error = e.message || '接続を確認して、前の任免結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400,404].includes(Number(e.status)))) { clearPending(record); refresh = true; }
      if ([401,403].includes(Number(e.status))) { data = null; confirmation = null; }
      return false;
    } finally {
      if (current(token, turn)) {
        writing = busy = false; render();
        if (refresh) { const previous = error; await load(); if (current(token, turn)) { error = previous; render(); } }
      }
    }
  }
  function openGovernance() {
    identity(); if (!data?.available || expired() || busy || pending) return false;
    const options = { governmentId: data.government.id }; close();
    if (global.SengokuGovernment?.open) return global.SengokuGovernment.open('shogunate', options);
    return global.SengokuShogunateGovernance?.open?.(options) || false;
  }
  function tick() {
    identity(); if (!dialog) return;
    if (expired() !== previousExpired) { previousExpired = expired(); confirmation = null; render(); }
    for (const node of dialog.querySelectorAll('[data-gosanke-term]')) { const label = remaining(); if (node.textContent !== label) node.textContent = label; }
    if (!busy && !pending && monotonic() >= nextPoll && !global.document?.hidden) { nextPoll = monotonic() + 15000; void load({background:true}); }
  }
  function refreshAccess() { identity(); if (dialog) render(); }
  function close() {
    if (timer != null) { global.clearInterval?.(timer); timer = null; }
    if (!dialog) return;
    const old = dialog, focus = returnFocus; dialog = null; returnFocus = null; confirmation = null; renderedHTML = '';
    old.close?.(); old.remove(); if (focus?.isConnected) focus.focus?.({preventScroll:true});
  }
  function open(options = {}) {
    const c = identity();
    if (!allowed(c)) { global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、御三家を確認できます。',true); return Promise.resolve(false); }
    if (options.governmentId != null && !governmentId(options.governmentId)) return Promise.resolve(false);
    const next = options.governmentId || pending?.governmentId || '';
    if (dialog) { if (next && next !== selectedGovernment) { if (busy || pending) return Promise.resolve(false); selectedGovernment = next; data = null; confirmation = null; searched = false; searchQuery = ''; searchText = ''; } return load(); }
    selectedGovernment = next; searched = false; searchText = ''; searchQuery = ''; data = null; error = ''; message = '';
    returnFocus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.className = 'gosanke-dialog'; dialog.setAttribute('aria-labelledby','gosanke-title');
    dialog.innerHTML = '<header class="gosanke-header"><div><small>将軍を支える三つの家</small><h2 id="gosanke-title">御三家</h2></div><button class="button" data-gosanke="close">閉じる</button></header><div class="gosanke-content"></div><footer class="gosanke-footer"><button class="button" data-gosanke="records">幕府の記録</button><button class="button" data-gosanke="reload">名簿を更新</button></footer>';
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.addEventListener('input',event=>{if(event.target?.matches?.('[data-gosanke-query]'))searchText=String(event.target.value).slice(0,80);});
    dialog.addEventListener('change',event=>{if(event.target?.matches?.('[data-gosanke-house]'))selectHouse(event.target.value);else if(event.target?.matches?.('[data-gosanke-government]'))void selectGovernment(event.target.value);});
    dialog.addEventListener('submit',event=>{if(event.target?.matches?.('[data-gosanke-search]')){event.preventDefault();void search(searchText);}});
    dialog.addEventListener('click',event=>{
      const button=event.target?.closest?.('[data-gosanke]');if(!button||button.disabled||!dialog?.contains(button))return;event.preventDefault();
      switch(button.getAttribute('data-gosanke')){
        case'close':close();break;case'records':close();global.SengokuShogunate?.open?.();break;case'reload':void load();break;
        case'governance':void openGovernance();break;case'select-house':selectHouse(button.getAttribute('data-house'));break;
        case'appoint':case'dismiss':prepare(button.getAttribute('data-gosanke'),button.getAttribute('data-house'),button.getAttribute('data-player'));break;
        case'cancel':if(!busy){confirmation=null;render();}break;case'confirm':void execute();break;case'retry':void execute(true);break;case'more':void search(searchQuery,true);break;
      }
    });
    global.document.body.appendChild(dialog); render(); dialog.showModal(); timer=global.setInterval?.(tick,1000)??null; return load();
  }
  global.SengokuGosanke = {open,close,refresh:load,refreshAccess,isOpen:()=>Boolean(dialog?.open),search,selectHouse,selectGovernment,prepare,confirm:()=>execute(),retry:()=>execute(true),openGovernance,cleanData,getState:()=>{identity();return {owner,data:clone(data),busy,pending:clone(pending),confirmation:clone(confirmation),error,message,selectedGovernment,selectedHouse,searched,searchText};}};
})(typeof window !== 'undefined' ? window : globalThis);
