/* The operator selects no winners: all four rounds and appointments are server-owned. */
(function (global) {
  'use strict';
  const TERM_MS = 15 * 86400000;
  const DEFINITIVE = new Set(['TENKA_RANKING_CHANGED', 'TENKA_PLAYERS_REQUIRED', 'OPERATOR_REQUIRED', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const playerId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,150}$/.test(value);
  const historyPlayerId = value => playerId(value) || typeof value === 'string' && /^system:deleted-player:[A-Za-z0-9_-]{1,150}$/.test(value);
  const eventId = value => typeof value === 'string' && /^tb_[a-f0-9]{32}$/.test(value);
  const governmentId = value => typeof value === 'string' && /^sg_[a-f0-9]{32}$/.test(value);
  const rankingToken = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const requestId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,90}$/.test(value);
  const text = (value, max = 160) => typeof value === 'string' && value.length > 0 && value.length <= max;
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER;
  const time = value => integer(value) && Number.isFinite(new Date(value).getTime());
  const number = value => Number(value).toLocaleString('ja-JP', {maximumFractionDigits:0});
  const date = value => new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
  const monotonic = () => global.performance?.now?.() ?? Date.now();
  function cleanBase(value) {
    return value && (value.baseId == null || playerId(value.baseId)) && text(value.baseName) ? {baseId:value.baseId || null,baseName:value.baseName} : null;
  }
  function cleanForces(value, version) {
    if (!value || !integer(value.totalTroops) || !integer(value.militaryPower) || value.militaryPower <= 0) return null;
    if (version === 1) return value.totalTroops > 0 && value.militaryPower === value.totalTroops && (value.totalDurability === undefined || value.totalDurability === 0) ? {totalTroops:value.totalTroops,militaryPower:value.militaryPower} : null;
    if (version !== 2 || !integer(value.totalDurability)) return null;
    const total = value.totalTroops + value.totalDurability;
    return integer(total) && value.militaryPower === total ? {totalTroops:value.totalTroops,totalDurability:value.totalDurability,militaryPower:value.militaryPower} : null;
  }
  function cleanEvent(value) {
    if (!value || !eventId(value.id) || value.name !== '天下分け目の合戦' || !time(value.createdAt) || !governmentId(value.governmentId) || !text(value.governmentName) || !time(value.expiresAt) || value.expiresAt !== value.createdAt + TERM_MS || !historyPlayerId(value.winnerId)) return null;
    const scoringVersion = value.scoringVersion === undefined ? 1 : value.scoringVersion;
    if (![1,2].includes(scoringVersion)) return null;
    if (!Array.isArray(value.participants) || value.participants.length !== 4 || !Array.isArray(value.matches) || value.matches.length !== 4 || !Array.isArray(value.standings) || value.standings.length !== 4) return null;
    const participants = value.participants.map((row, index) => row && row.seed === index + 1 && historyPlayerId(row.playerId) && text(row.name) && cleanForces(row,scoringVersion) && positive(row.combatPower) && cleanBase(row) ? {seed:row.seed,playerId:row.playerId,name:row.name,...cleanForces(row,scoringVersion),combatPower:row.combatPower,...cleanBase(row)} : null);
    if (participants.some(row => !row) || new Set(participants.map(row => row.playerId)).size !== 4) return null;
    const people = new Map(participants.map(row => [row.playerId,row]));
    const matches = value.matches.map(row => row && text(row.id,90) && /^[A-Za-z0-9_-]+$/.test(row.id) && ['semifinal','final','third'].includes(row.round) && people.has(row.aId) && people.has(row.bId) && row.aId !== row.bId && [row.aId,row.bId].includes(row.winnerId) && positive(row.aPower) && positive(row.bPower) ? {id:row.id,round:row.round,aId:row.aId,bId:row.bId,winnerId:row.winnerId,aPower:row.aPower,bPower:row.bPower} : null);
    if (matches.some(row => !row) || new Set(matches.map(row => row.id)).size !== 4) return null;
    const semis = matches.filter(row => row.round === 'semifinal'), final = matches.find(row => row.round === 'final'), third = matches.find(row => row.round === 'third');
    const pair = (match,a,b) => match && [match.aId,match.bId].includes(a) && [match.aId,match.bId].includes(b);
    if (semis.length !== 2 || !final || !third || !pair(semis[0],participants[0].playerId,participants[3].playerId) || !pair(semis[1],participants[1].playerId,participants[2].playerId)) return null;
    const loser = match => match.winnerId === match.aId ? match.bId : match.aId;
    if (!pair(final,semis[0].winnerId,semis[1].winnerId) || !pair(third,loser(semis[0]),loser(semis[1]))) return null;
    const order = [final.winnerId,loser(final),third.winnerId,loser(third)];
    const standings = value.standings.map((row,index) => row && row.rank === index + 1 && row.playerId === order[index] && text(row.name) && row.name === people.get(row.playerId)?.name && cleanBase(row) && row.baseId === people.get(row.playerId).baseId && row.baseName === people.get(row.playerId).baseName ? {rank:row.rank,playerId:row.playerId,name:row.name,...cleanBase(row)} : null);
    if (standings.some(row => !row) || value.winnerId !== standings[0].playerId) return null;
    return {id:value.id,name:value.name,createdAt:value.createdAt,governmentId:value.governmentId,governmentName:value.governmentName,expiresAt:value.expiresAt,winnerId:value.winnerId,...(value.scoringVersion === undefined ? {} : {scoringVersion}),participants,matches,standings};
  }
  function cleanData(value) {
    if (!value || ![1,2].includes(value.version) || !time(value.serverNow) || typeof value.canManage !== 'boolean' || !Array.isArray(value.ranking) || value.ranking.length > 10 || !Array.isArray(value.history) || value.history.length > 10) return null;
    if (value.canManage ? !rankingToken(value.rankingToken) : value.rankingToken != null || value.ranking.length) return null;
    const ranking = value.ranking.map((row,index) => row && row.rank === index + 1 && playerId(row.playerId) && text(row.name) && cleanForces(row,value.version) && cleanBase(row) ? {rank:row.rank,playerId:row.playerId,name:row.name,...cleanForces(row,value.version),...cleanBase(row)} : null);
    if (ranking.some(row => !row) || new Set(ranking.map(row => row.playerId)).size !== ranking.length) return null;
    if (ranking.some((row,index) => index && (ranking[index-1].militaryPower < row.militaryPower || ranking[index-1].militaryPower === row.militaryPower && ranking[index-1].playerId > row.playerId))) return null;
    const latest = value.latest == null ? null : cleanEvent(value.latest), history = value.history.map(cleanEvent);
    if (value.latest != null && !latest || history.some(row => !row) || new Set(history.map(row => row.id)).size !== history.length || history.some((row,index) => index && history[index-1].createdAt < row.createdAt)) return null;
    if (latest ? !history.length || JSON.stringify(history[0]) !== JSON.stringify(latest) : history.length) return null;
    return {version:value.version,serverNow:value.serverNow,canManage:value.canManage,rankingToken:value.rankingToken || null,ranking,latest,history};
  }
  function cleanPending(value) {
    return value && requestId(value.requestId) && rankingToken(value.rankingToken) ? {requestId:value.requestId,rankingToken:value.rankingToken} : null;
  }
  const context = () => global.SengokuSocial?.getExpansionContext?.() || global.SengokuBridge?.getExpansionAccess?.() || {};
  const allowed = c => playerId(c.playerId) && c.user?.id === c.playerId && !c.pending && !c.banned && !c.user.isBanned;
  const operator = c => allowed(c) && (c.canOperate === true || c.user.canOperate === true || c.user.isAdmin === true);
  const connected = () => allowed(context()) && context().connected !== false;
  const stampOf = c => JSON.stringify([c.playerId || '',c.epoch ?? null,c.accountEpoch ?? null,c.privilegeEpoch ?? null,allowed(c),operator(c)]);
  const pendingKey = owner => 'sengoku-tenka-battle-pending-v1:' + encodeURIComponent(owner);
  let dialog = null, returnFocus = null, owner = '', stamp = '', generation = 0, readSequence = 0, readFlight = null, timer = null;
  let data = null, receivedAt = 0, recoveredEvent = null, busy = false, writing = false, pending = null, confirmation = null, error = '', message = '', renderedHTML = '';
  function readPending(player) { try { return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(player)) || 'null')); } catch (_) { return null; } }
  function identity() {
    const c = context(), next = stampOf(c);
    if (next !== stamp) {
      stamp = next; owner = String(c.playerId || ''); generation++; readSequence++; readFlight = null; close();
      data = null; recoveredEvent = null; busy = false; writing = false; confirmation = null; error = ''; message = ''; pending = allowed(c) ? readPending(owner) : null;
    }
    return c;
  }
  const current = (token,turn) => { const c = identity(); return allowed(c) && stamp === token && generation === turn; };
  const serverNow = () => data ? data.serverNow + Math.max(0,monotonic()-receivedAt) : null;
  const displayedEvent = () => recoveredEvent || data?.latest || null;
  const mayManage = () => connected() && operator(context()) && data?.canManage === true;
  const canStart = () => mayManage() && data.ranking.length >= 4 && !busy && !pending;
  function adopt(view) {
    data = view; receivedAt = monotonic();
    if (confirmation && (!mayManage() || confirmation.rankingToken !== view.rankingToken)) confirmation = null;
  }
  function clearPending(record) {
    if (readPending(owner)?.requestId === record.requestId) try { global.localStorage.removeItem(pendingKey(owner)); } catch (_) {}
    pending = null;
  }
  async function request(route, options) {
    if (typeof global.SengokuSocial?.expansionRequest !== 'function') throw Error('交流で領主の接続を確認してください。');
    return global.SengokuSocial.expansionRequest(route, options);
  }
  function term(event) {
    const remaining = Math.max(0,Math.ceil((event.expiresAt-serverNow())/60000));
    return remaining ? `幕府の任期：残り ${Math.floor(remaining/1440)}日 ${Math.floor(remaining/60)%24}時間 ${remaining%60}分` : 'この幕府の存続期間は終了しました';
  }
  const forceBreakdown = row => `兵士 ${number(row.totalTroops)}人${row.totalDurability === undefined ? '' : '・拠点耐久 ' + number(row.totalDurability)}`;
  function rankingMarkup() {
    if (!data?.canManage || !operator(context())) return '';
    const rule = data.version === 2 ? '軍事力は、全保有兵数と領有拠点の現在耐久値の合計です。本拠・占領拠点・稼働中の支拠点が対象です。兵士1人・耐久値1を各1点として集計します。' : '軍事力は、サーバーに保存された全保有兵数を1人1点として集計します。';
    return `<section class="tenka-ranking" aria-labelledby="tenka-ranking-title"><div class="tenka-section-heading"><div><span class="tenka-eyebrow">次の出場者を確認</span><h3 id="tenka-ranking-title">軍事力トップ10</h3></div><span class="tenka-badge">上位4名が出場</span></div><p>運営・サブ運営・サブサブ運営・スタッフを除く領主が対象です。${rule}本隊・守備兵・進軍・育成キャラクター・外部への配属兵を含みます。同数の場合は領主ID順です。</p>${data.ranking.length ? `<div class="tenka-table-wrap"><table class="tenka-table"><caption class="tenka-sr-only">軍事力上位10名と参加資格</caption><thead><tr><th scope="col">順位</th><th scope="col">領主</th><th scope="col">軍事力</th><th scope="col">出場</th></tr></thead><tbody>${data.ranking.map(row => `<tr class="${row.rank <= 4 ? 'is-qualified' : ''}" data-stable-key="rank:${esc(row.playerId)}"><th scope="row">${row.rank}位</th><td>${esc(row.name)}<small class="tenka-base">${esc(row.baseName)}</small></td><td class="tenka-number">${number(row.militaryPower)}<span>点</span><small class="tenka-force-breakdown">${forceBreakdown(row)}</small></td><td>${row.rank <= 4 ? '<span class="tenka-qualified">参加対象</span>' : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="tenka-empty">集計できる軍事力を持つ領主がいません。</p>'}${data.ranking.length < 4 ? '<p class="tenka-note">開催には、軍事力が1点以上の領主が4名必要です。</p>' : ''}<button class="button gold" data-tenka="prepare" ${canStart() ? '' : 'disabled'}>上位4名で開催する</button><p class="tenka-note">開催前に出場者4名を確認できます。決着はサーバーで一度だけ確定します。</p></section>`;
  }
  function confirmationMarkup() {
    if (!confirmation) return '';
    const entrants = confirmation.participants;
    return `<section class="tenka-confirm" aria-labelledby="tenka-confirm-title"><h3 id="tenka-confirm-title" tabindex="-1">この4名で天下分け目の合戦を開催しますか？</h3><p>運営陣を除いた軍事力上位4名が参加します。</p><ol class="tenka-entrants">${entrants.map(row => `<li><span>軍事力${row.rank}位</span><strong>${esc(row.name)}</strong><span>${esc(row.baseName)} · 軍事力 ${number(row.militaryPower)}点</span><small class="tenka-force-breakdown">${forceBreakdown(row)}</small></li>`).join('')}</ol><p>準決勝は<strong>${esc(entrants[0].name)} 対 ${esc(entrants[3].name)}</strong>、<strong>${esc(entrants[1].name)} 対 ${esc(entrants[2].name)}</strong>。続いて決勝・3位決定戦を自動で行います。</p><p>優勝者は征夷大将軍に就任し、実時間15日間の幕府を開きます。2〜4位の3名は、優勝した将軍が御三家へ任命します。<strong>役職名は本人の現在の本拠点名を使います（例：御三家・佐賀城）。</strong></p><p>4名が現在務めている御三家の席は決着時に解除します。大会では本領の兵・城・資源を消費しません。</p><div class="tenka-actions"><button class="button" data-tenka="cancel" ${busy ? 'disabled' : ''}>戻る</button><button class="button gold" data-tenka="confirm" ${canStart() ? '' : 'disabled'}>開催して勝敗を決める</button></div></section>`;
  }
  function matchMarkup(event,match,index) {
    const person = id => event.participants.find(row => row.playerId === id), title = match.round === 'semifinal' ? `準決勝 ${index+1}` : match.round === 'final' ? '決勝' : '3位決定戦';
    return `<article class="tenka-match ${match.round === 'final' ? 'is-final' : ''}" data-stable-key="match:${esc(event.id)}:${esc(match.id)}"><h4>${title}</h4><ol>${[[match.aId,match.aPower],[match.bId,match.bPower]].map(([id,power]) => `<li class="${id === match.winnerId ? 'is-winner' : ''}"><span>${esc(person(id).name)}${id === match.winnerId ? '<b>勝利</b>' : ''}</span><span class="tenka-number">${number(power)}</span></li>`).join('')}</ol><p class="tenka-note">数値はこの試合の戦力</p></article>`;
  }
  function resultMarkup(event) {
    if (!event) return '<section class="tenka-empty"><h3>天下分け目の合戦</h3><p>開催すると、ここに出場者・全4試合の勝敗・最終順位を記録します。</p></section>';
    const winner = event.standings[0], expired = serverNow() >= event.expiresAt;
    return `<section class="tenka-result" aria-labelledby="tenka-result-title"><div class="tenka-section-heading"><div><span class="tenka-eyebrow">${recoveredEvent && recoveredEvent.id !== data?.latest?.id ? '確認した開催結果' : '最新の開催結果'}</span><h3 id="tenka-result-title">${esc(event.name)}</h3></div><time datetime="${new Date(event.createdAt).toISOString()}">${esc(date(event.createdAt))}（日本時間）</time></div><div class="tenka-champion"><span class="tenka-seal" aria-hidden="true">将</span><div><span class="tenka-eyebrow">優勝 · 征夷大将軍</span><h4>${esc(winner.name)}</h4><p>${esc(event.governmentName)}</p></div><p class="tenka-term"><span data-tenka-term="${esc(event.id)}">${esc(term(event))}</span><br>終了：${esc(date(event.expiresAt))}（日本時間）</p></div><ol class="tenka-standings" aria-label="最終順位">${event.standings.map(row => `<li class="${row.rank === 1 ? 'is-first' : ''}"><span>${row.rank}位</span><strong>${esc(row.name)}</strong><span>${row.rank === 1 ? '征夷大将軍' : esc('御三家・' + row.baseName) + ' 候補'}</span></li>`).join('')}</ol><p>2〜4位は、将軍が3名の御三家へ任命します。役職は本人の本拠点名で表示します（例：御三家・佐賀城）。本拠点の移転はありません。</p>${winner.playerId === owner ? `<button class="button gold" data-tenka="gosanke" data-government="${esc(event.governmentId)}" ${busy || pending || expired || !connected() ? 'disabled' : ''}>2〜4位を御三家に任命する</button>` : ''}<h4 class="tenka-match-title">全4試合の記録</h4><div class="tenka-matches">${event.matches.filter(match => match.round === 'semifinal').map((match,index) => matchMarkup(event,match,index)).join('')}${event.matches.filter(match => match.round !== 'semifinal').map(match => matchMarkup(event,match,0)).join('')}</div><p class="tenka-note">開催時の戦力に、その試合の戦況を加えて勝敗を決定しています。</p></section>`;
  }
  function render() {
    if (!dialog) return;
    const host = dialog, body = host.querySelector('.tenka-content');
    let html = `<p class="tenka-status ${error ? 'is-error' : ''}" role="${error ? 'alert' : 'status'}" aria-live="polite">${esc(error || message || '')}</p>`;
    if (pending) html += `<section class="tenka-pending"><h3>開催結果の確認が必要です</h3><p>前の開催が成立したかを確認します。決着済みなら、その同じ結果を表示します。</p><button class="button gold" data-tenka="retry" ${busy || !connected() ? 'disabled' : ''}>前の開催結果を確認する</button></section>`;
    if (!connected()) html += '<p class="tenka-note" role="status">接続を確認すると、最新の順位と開催結果を取得できます。</p>';
    if (!data) html += `<section class="tenka-empty"><h3>${busy ? '合戦の記録を確認しています' : '合戦の記録を読み込めませんでした'}</h3><p>上位4名が幕府の権限をかけて戦う、自動トーナメントです。</p></section>`;
    else {
      html += confirmationMarkup() + rankingMarkup() + resultMarkup(displayedEvent());
      const history = data.history.filter(event => event.id !== displayedEvent()?.id);
      if (history.length) html += `<details class="tenka-history" data-stable-key="history"><summary>過去の開催結果（${history.length}件）</summary>${history.map(event => `<article data-stable-key="history:${esc(event.id)}"><h4>${esc(date(event.createdAt))}（日本時間）</h4><ol>${event.standings.map(row => `<li><span>${row.rank}位</span><strong>${esc(row.name)}</strong><span>${row.rank === 1 ? '征夷大将軍' : esc('御三家・' + row.baseName) + ' 候補'}</span></li>`).join('')}</ol></article>`).join('')}</details>`;
    }
    if (html !== renderedHTML) {
      if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(body,html,{key:stamp});
      else { const scroll = body.scrollTop; body.innerHTML = html; body.scrollTop = scroll; }
      renderedHTML = html;
    }
    const reload = host.querySelector('[data-tenka="reload"]'); if (reload) reload.disabled = busy || !connected();
  }
  function load() {
    const c = identity(); if (!allowed(c) || writing || !connected()) return Promise.resolve(false);
    if (readFlight) return readFlight;
    const token = stamp, turn = generation, sequence = ++readSequence;
    const valid = () => current(token,turn) && sequence === readSequence;
    busy = true; error = ''; render();
    const run = (async () => {
      try {
        const response = await request('/tenka-battle',{method:'GET'});
        if (!valid()) return false;
        const view = response?.ok === true ? cleanData(response.tenkaBattle) : null;
        if (!view || view.canManage && !operator(context())) throw Error('合戦の情報を確認できませんでした。記録を更新してください。');
        adopt(view); error = ''; return true;
      } catch (e) {
        if (valid()) { error = e.message || '合戦の記録を読み込めませんでした。'; if ([401,403].includes(Number(e.status))) { data = null; confirmation = null; } }
        return false;
      } finally { if (valid()) { busy = false; readFlight = null; render(); } }
    })();
    readFlight = run; return run;
  }
  function prepare() {
    identity(); if (!canStart()) return false;
    confirmation = {rankingToken:data.rankingToken,participants:copy(data.ranking.slice(0,4))};
    error = ''; message = ''; render(); const title = dialog?.querySelector('#tenka-confirm-title'); title?.focus?.({preventScroll:true}); title?.scrollIntoView?.({block:'nearest'}); return true;
  }
  async function execute(retry = false) {
    identity(); if (!connected() || busy || writing || retry && !pending || !retry && (!confirmation || pending || !canStart())) return false;
    const token = stamp, turn = generation;
    if (!pending) {
      if (confirmation.rankingToken !== data.rankingToken) { confirmation = null; error = '軍事力の順位が更新されました。出場者を確認し直してください。'; render(); return false; }
      try {
        const record = cleanPending({requestId:global.crypto?.randomUUID?.(),rankingToken:confirmation.rankingToken});
        if (!record) throw Error('開催の操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(pendingKey(owner),encoded);
        if (global.localStorage.getItem(pendingKey(owner)) !== encoded) throw Error('開催の確認情報を保存できません。端末の保存設定を確認してください。');
        pending = record;
      } catch (e) { error = e.message || '開催の確認情報を保存できませんでした。'; render(); return false; }
    }
    const record = copy(pending); readSequence++; readFlight = null; writing = busy = true; confirmation = null; error = ''; message = ''; render(); let refresh = false;
    try {
      const response = await request('/tenka-battle/start',{method:'POST',data:record});
      if (!current(token,turn)) return false;
      const view = response?.ok === true ? cleanData(response.tenkaBattle) : null, receipt = response?.receipt;
      const result = response?.event ? cleanEvent(response.event) : view?.history.find(event => event.id === receipt?.eventId);
      if (!view || view.canManage && !operator(context()) || !receipt || receipt.requestId !== record.requestId || !result || receipt.eventId !== result.id || receipt.winnerId !== result.winnerId || receipt.governmentId !== result.governmentId || typeof response.idempotent !== 'boolean') throw Error('開催結果の対応を確認できませんでした。前の開催結果を再確認してください。');
      adopt(view); recoveredEvent = result.id === view.latest?.id ? null : result; clearPending(record);
      message = `${result.standings[0].name}が優勝し、征夷大将軍に就任しました。${response.idempotent ? '確定済みの同じ合戦結果を確認しました。' : '全4試合の勝敗を記録しました。'}`;
      global.SengokuShogunate?.refreshAccess?.(); global.SengokuGosanke?.refreshAccess?.(); global.SengokuBridge?.playInterfaceSound?.('tap'); return true;
    } catch (e) {
      if (!current(token,turn)) return false;
      error = e.message || '接続を確認し、前の開催結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400,404].includes(Number(e.status)))) { clearPending(record); refresh = true; }
      if ([401,403].includes(Number(e.status))) { data = null; confirmation = null; }
      return false;
    } finally {
      if (current(token,turn)) {
        writing = busy = false; render();
        if (refresh) { const previous = error; await load(); if (current(token,turn)) { error = previous; render(); } }
      }
    }
  }
  function openGosanke() {
    identity(); const event = displayedEvent();
    if (!event || event.winnerId !== owner || busy || pending || !connected() || serverNow() >= event.expiresAt) return false;
    const options = {governmentId:event.governmentId}; close(); return global.SengokuGosanke?.open?.(options) || false;
  }
  function tick() {
    identity(); if (!dialog) return;
    const event = displayedEvent(); if (!event) return;
    const node = dialog.querySelector('[data-tenka-term]'); if (node) { const label = term(event); if (node.textContent !== label) node.textContent = label; }
    if (serverNow() >= event.expiresAt) { const button = dialog.querySelector('[data-tenka="gosanke"]'); if (button) button.disabled = true; }
  }
  function refreshAccess() { identity(); if (dialog) render(); }
  function close() {
    if (timer != null) { global.clearInterval?.(timer); timer = null; }
    if (!dialog) return;
    const old = dialog, focus = returnFocus; dialog = null; returnFocus = null; confirmation = null; renderedHTML = '';
    readSequence++; readFlight = null; if (!writing) busy = false;
    old.close?.(); old.remove(); if (focus?.isConnected) focus.focus?.({preventScroll:true});
  }
  function open() {
    const c = identity();
    if (!allowed(c)) { global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、天下分け目の合戦を確認できます。',true); return Promise.resolve(false); }
    if (dialog) return load();
    if (!writing) { data = null; recoveredEvent = null; error = ''; message = ''; }
    returnFocus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.className = 'tenka-dialog'; dialog.setAttribute('aria-labelledby','tenka-title');
    dialog.innerHTML = '<header class="tenka-header"><div><small>四人の覇者、ひとつの将軍位</small><h2 id="tenka-title">天下分け目の合戦</h2></div><button class="button" data-tenka="close">閉じる</button></header><div class="tenka-content"></div><footer class="tenka-footer"><button class="button" data-tenka="records">幕府の記録</button><button class="button" data-tenka="reload">順位・結果を更新</button></footer>';
    dialog.addEventListener('cancel',event => {event.preventDefault();close();});
    dialog.addEventListener('click',event => {
      const button = event.target?.closest?.('[data-tenka]'); if (!button || button.disabled || !dialog?.contains(button)) return; event.preventDefault();
      switch (button.getAttribute('data-tenka')) {
        case 'close': close(); break;
        case 'reload': void load(); break;
        case 'prepare': prepare(); break;
        case 'cancel': if (!busy) {confirmation = null;render();} break;
        case 'confirm': void execute(); break;
        case 'retry': void execute(true); break;
        case 'gosanke': void openGosanke(); break;
        case 'records': close(); global.SengokuShogunate?.open?.(); break;
      }
    });
    global.document.body.appendChild(dialog); render(); dialog.showModal(); timer = global.setInterval?.(tick,1000) ?? null; return writing ? Promise.resolve(true) : load();
  }
  global.SengokuTenkaBattle = {open,close,refresh:load,refreshAccess,isOpen:() => Boolean(dialog?.open),prepare,confirm:() => execute(),retry:() => execute(true),openGosanke,cleanData,cleanEvent,getState:() => {identity();return {owner,data:copy(data),recoveredEvent:copy(recoveredEvent),busy,pending:copy(pending),confirmation:copy(confirmation),error,message};}};
})(typeof window !== 'undefined' ? window : globalThis);
