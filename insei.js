/* The current retired sovereign governs from Sento Palace. All writes use the save bridge. */
(function (global) {
  'use strict';
  const ASSETS = { gold: '金銭', rice: '兵糧', wood: '木材', stone: '石材', magatama: '勾玉' };
  const GROUPS = { policy: 'policies', duty: 'duties', decree: 'decrees' };
  const TABS = [['duties', '政務'], ['policies', '施政方針'], ['decrees', '院宣'], ['history', '履歴']];
  const DEFINITIVE = new Set(['INSEI_HOLDER_REQUIRED', 'INSEI_CHANGED', 'INSEI_DAY_CHANGED', 'INSEI_POLICY_SELECTED', 'INSEI_POLICY_LIMIT', 'INSEI_SHORTAGE', 'INSEI_CLAIMED', 'INSEI_REWARD_CAP', 'INSEI_AUTHORITY_CAP', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const num = (v, min = 0, max = 1000000000) => Number.isSafeInteger(v) && v >= min && v <= max;
  const str = (v, max = 600) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(v);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
  const time = v => Number.isSafeInteger(v) && v >= 0 && Number.isFinite(new Date(v).getTime());
  const reason = v => v == null || typeof v === 'string' && v.length <= 600;
  const assets = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !Object.hasOwn(ASSETS, k) || !num(value[k], 0, 100000000))) return null;
    return Object.fromEntries(Object.keys(ASSETS).filter(k => Object.hasOwn(value, k)).map(k => [k, value[k]]));
  };
  function cleanProclamation(v) {
    if (!v || !id(v.id) || !id(v.templateId) || !str(v.title, 160) || !str(v.text, 1200) || !id(v.actorId) || !str(v.actorName, 160) || !['上皇', '法皇'].includes(v.actorTitle) || !time(v.at) || !day(v.day)) return null;
    return { id: v.id, templateId: v.templateId, title: v.title, text: v.text, actorId: v.actorId, actorName: v.actorName, actorTitle: v.actorTitle, at: v.at, day: v.day };
  }
  function cleanHistory(v) {
    if (!v || !id(v.id) || !Object.hasOwn(GROUPS, v.kind) || !id(v.targetId) || !id(v.successionId) || !str(v.name, 160) || !time(v.at) || !day(v.day) || !num(v.authorityGained, 0, 1500) || !num(v.authorityOffered, 0, 1500) || v.authorityGained > v.authorityOffered || !assets(v.cost) || !assets(v.reward) || !assets(v.offeredReward)) return null;
    const proclamation = v.proclamation == null ? null : cleanProclamation(v.proclamation);
    if (v.kind === 'decree' && (!proclamation || proclamation.id !== v.id || proclamation.templateId !== v.targetId || proclamation.day !== v.day) || v.kind !== 'decree' && proclamation) return null;
    return { id: v.id, kind: v.kind, targetId: v.targetId, successionId: v.successionId, name: v.name, at: v.at, day: v.day, cost: assets(v.cost), reward: assets(v.reward), offeredReward: assets(v.offeredReward), authorityGained: v.authorityGained, authorityOffered: v.authorityOffered, ...(proclamation ? { proclamation } : {}) };
  }
  function cleanData(v) {
    if (!v || v.version !== 1 || typeof v.available !== 'boolean' || !reason(v.reason) || !time(v.serverNow) || !num(v.revision) || !day(v.calendar?.day) || !time(v.calendar?.nextResetAt) || v.calendar.resetHour !== 5 || v.calendar.timeZone !== 'Asia/Tokyo' || !id(v.policyId) || typeof v.policyChangedToday !== 'boolean' || !assets(v.resources) || !assets(v.dailyReward)) return null;
    const r = v.authority;
    if (!r || !num(r.points, 0, 1500) || !num(r.level, 1, 5) || r.totalLevels !== 5 || r.cap !== 1500 || !str(r.name, 100) || !num(r.levelStart, 0, 1500) || r.points < r.levelStart || r.nextLevelAt != null && (!num(r.nextLevelAt, 1, 1500) || r.nextLevelAt <= r.levelStart || r.points >= r.nextLevelAt)) return null;
    let holder = null;
    if (v.holder != null) {
      const h = v.holder;
      if (!id(h.id) || !str(h.name, 160) || !id(h.successionId) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'cloistered-emperor' ? '法皇' : '上皇')) return null;
      holder = { id: h.id, name: h.name, title: h.title, kind: h.kind, successionId: h.successionId };
    }
    if (v.available && !holder) return null;
    const cleanList = (key, max, check) => {
      if (!Array.isArray(v[key]) || v[key].length > max) return null;
      const values = v[key].map(item => !item || !id(item.id) || !str(item.name, 160) || !reason(item.reason) ? null : check(item));
      return values.some(item => !item) || new Set(values.map(item => item.id)).size !== values.length ? null : values;
    };
    const base = i => ({ id: i.id, name: i.name, reason: i.reason || null });
    const policies = cleanList('policies', 12, i => str(i.description) && typeof i.selected === 'boolean' && typeof i.canSelect === 'boolean' && assets(i.reward) ? { ...base(i), description: i.description, selected: i.selected, canSelect: i.canSelect, reward: assets(i.reward) } : null);
    const duties = cleanList('duties', 12, i => str(i.description) && num(i.authorityReward, 0, 1500) && typeof i.claimed === 'boolean' && typeof i.canComplete === 'boolean' && assets(i.cost) && assets(i.reward) ? { ...base(i), description: i.description, cost: assets(i.cost), reward: assets(i.reward), authorityReward: i.authorityReward, claimed: i.claimed, canComplete: i.canComplete } : null);
    const decrees = cleanList('decrees', 12, i => str(i.text, 1200) && num(i.authorityReward, 0, 1500) && typeof i.claimed === 'boolean' && typeof i.canIssue === 'boolean' ? { ...base(i), text: i.text, authorityReward: i.authorityReward, claimed: i.claimed, canIssue: i.canIssue } : null);
    if (!policies || !duties || !decrees || !Array.isArray(v.history) || v.history.length > 30 || !Array.isArray(v.proclamations) || v.proclamations.length > 20) return null;
    const history = v.history.map(cleanHistory), proclamations = v.proclamations.map(cleanProclamation);
    if (history.some(i => !i) || proclamations.some(i => !i) || new Set(history.map(i => i.id)).size !== history.length || new Set(proclamations.map(i => i.actorId + ':' + i.id)).size !== proclamations.length) return null;
    if (!policies.some(p => p.id === v.policyId && p.selected) || policies.filter(p => p.selected).length !== 1 || !v.available && (history.length || Object.values(v.resources).some(Boolean) || policies.some(p => p.canSelect) || duties.some(d => d.canComplete) || decrees.some(d => d.canIssue))) return null;
    return { version: 1, available: v.available, reason: v.reason || null, holder, serverNow: v.serverNow, calendar: { day: v.calendar.day, nextResetAt: v.calendar.nextResetAt, resetHour: 5, timeZone: 'Asia/Tokyo' }, revision: v.revision, policyId: v.policyId, policyChangedToday: v.policyChangedToday, resources: assets(v.resources), authority: { points: r.points, level: r.level, name: r.name, levelStart: r.levelStart, nextLevelAt: r.nextLevelAt ?? null, totalLevels: 5, cap: 1500 }, dailyReward: assets(v.dailyReward), policies, duties, decrees, history, proclamations };
  }
  const pendingKey = owner => 'sengoku-insei-pending-v1:' + encodeURIComponent(owner);
  function cleanPending(v) {
    return v && Object.hasOwn(GROUPS, v.kind) && id(v.targetId) && day(v.day) && num(v.governanceRevision) && id(v.requestId) && id(v.successionId) && v.confirmed === true ? { kind: v.kind, targetId: v.targetId, day: v.day, governanceRevision: v.governanceRevision, requestId: v.requestId, successionId: v.successionId, confirmed: true } : null;
  }
  const now = () => global.performance?.now?.() ?? Date.now();
  const context = () => global.SengokuBridge?.getExpansionAccess?.() || global.SengokuSocial?.getExpansionContext?.() || {};
  const stampOf = c => JSON.stringify([c.playerId || '', c.epoch ?? null, c.accountEpoch ?? null, c.privilegeEpoch ?? null, Boolean(c.user), Boolean(c.pending), Boolean(c.banned), Boolean(c.user?.isBanned)]);
  const allowed = c => id(c.playerId) && c.user && c.user.id === c.playerId && !c.pending && !c.banned && !c.user.isBanned;
  const writable = c => allowed(c) && c.writable !== false && c.gameWritable !== false && c.connected !== false;
  const clockLabel = v => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(v));
  const amountLabel = (v, empty = 'なし') => Object.entries(ASSETS).filter(([k]) => v?.[k] > 0).map(([k, name]) => name + ' ' + Number(v[k]).toLocaleString('ja-JP')).join('・') || empty;
  const assetsMarkup = (v, cls = '', empty = 'なし') => {
    const values = Object.entries(ASSETS).filter(([k]) => v?.[k] > 0);
    return values.length ? `<span class="insei-assets ${cls}">${values.map(([k, name]) => `<span class="insei-asset insei-asset-${k}"><span>${name}</span><b>${Number(v[k]).toLocaleString('ja-JP')}</b></span>`).join('')}</span>` : `<span class="insei-muted">${esc(empty)}</span>`;
  };
  let dialog = null, focus = null, data = null, busy = false, error = '', message = '', confirmation = null, pending = null, identityKey = '', ownerId = '', generation = 0, receivedAt = 0, tab = 'duties', timer = null, lastWritable = null, expiryShown = false;
  function readPending(owner) { try { return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function identity() {
    const c = context(), stamp = stampOf(c);
    if (stamp !== identityKey) {
      identityKey = stamp; ownerId = String(c.playerId || ''); generation++; data = null; busy = false; error = ''; message = ''; confirmation = null; tab = 'duties'; expiryShown = false; pending = allowed(c) ? readPending(ownerId) : null;
      if (dialog) close();
    }
    return c;
  }
  const isCurrent = (stamp, gen) => { const c = identity(); return allowed(c) && stamp === identityKey && gen === generation; };
  const serverTime = () => data ? data.serverNow + Math.max(0, now() - receivedAt) : null;
  const expired = () => data && serverTime() >= data.calendar.nextResetAt;
  const entryFor = (kind, targetId) => data?.[GROUPS[kind]]?.find(i => i.id === targetId);
  const eligible = (kind, item) => Boolean(item && ({ policy: item.canSelect, duty: item.canComplete, decree: item.canIssue })[kind]);
  function adopt(view) { data = view; receivedAt = now(); expiryShown = false; }
  function clearPending(record) {
    const stored = readPending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(pendingKey(ownerId)); } catch (_) {}
    pending = null;
  }
  function canAct() { return writable(context()) && data?.available && data.holder?.id === ownerId && !busy && !pending && !expired(); }
  function button(kind, item, label) {
    return `<button class="button ${eligible(kind, item) ? 'gold' : ''}" data-insei="prepare" data-kind="${kind}" data-target="${esc(item.id)}" ${!canAct() || !eligible(kind, item) ? 'disabled' : ''}>${esc(label)}</button>`;
  }
  function cardFooter(kind, item, label) {
    return `<div class="insei-card-footer">${item.reason ? `<p class="insei-muted">${esc(item.reason)}</p>` : ''}${button(kind, item, label)}</div>`;
  }
  function proclamationMarkup() {
    return data.proclamations.length ? `<ol class="insei-proclamations">${data.proclamations.map(i => `<li><div class="insei-proclamation-head"><span class="insei-seal insei-seal-small" aria-hidden="true">院</span><div><h3>${esc(i.title)}</h3><p>${esc(i.actorTitle)}・${esc(i.actorName)} <time datetime="${new Date(i.at).toISOString()}">${esc(clockLabel(i.at))}（日本時間）</time></p></div></div><blockquote>${esc(i.text)}</blockquote></li>`).join('')}</ol>` : '<div class="insei-empty"><h3>院宣はまだありません</h3><p>発布された院宣は、接続中のすべての領主がここで閲覧できます。</p></div>';
  }
  function tabContent() {
    if (tab === 'policies') return `<p class="insei-intro">院政の方針を一つ選びます。変更は1日1回。選んだ方針は、次に行う「評定」の褒賞配分に反映されます。</p><div class="insei-grid">${data.policies.map(i => `<article class="insei-card ${i.selected ? 'is-selected' : ''}"><div class="insei-card-title"><h3>${esc(i.name)}</h3>${i.selected ? '<span class="insei-badge">施行中</span>' : ''}</div><p>${esc(i.description)}</p><div class="insei-values"><small>この方針での評定褒賞</small>${assetsMarkup(i.reward)}</div>${cardFooter('policy', i, i.selected ? '施行中' : '方針を選ぶ')}</article>`).join('')}</div>`;
    if (tab === 'decrees') return `<p class="insei-intro">${data.available ? '院宣は1日1通、接続中のすべての領主に公開されます。文面を確認してから発布できます。' : '上皇・法皇が発布した院宣を閲覧できます。'}</p>${data.available ? `<details class="insei-decree-editor" open><summary>院宣を選ぶ</summary><div class="insei-grid">${data.decrees.map(i => `<article class="insei-card"><div class="insei-card-title"><h3>${esc(i.name)}</h3>${i.claimed ? '<span class="insei-badge">本日発布済み</span>' : ''}</div><blockquote>${esc(i.text)}</blockquote><span class="insei-authority-reward">院威 +${i.authorityReward}</span>${cardFooter('decree', i, i.claimed ? '本日発布済み' : '文面を確認')}</article>`).join('')}</div></details>` : ''}<h3 class="insei-section-title">公開された院宣</h3>${proclamationMarkup()}`;
    if (tab === 'history') return `<p class="insei-intro">ご自身の最近の政務と、実際に増減した資源・院威を確認できます。</p>${data.history.length ? `<ol class="insei-history">${data.history.map(i => `<li><div><strong>${esc(i.name)}</strong><time datetime="${new Date(i.at).toISOString()}">${esc(clockLabel(i.at))}（日本時間）</time></div>${Object.values(i.cost).some(Boolean) ? `<p>費用：${esc(amountLabel(i.cost))}</p>` : ''}${Object.values(i.reward).some(Boolean) ? `<p>受取：${esc(amountLabel(i.reward))}</p>` : ''}${i.authorityGained ? `<p class="insei-authority-reward">院威 +${i.authorityGained}</p>` : ''}${i.proclamation ? `<blockquote>${esc(i.proclamation.text)}</blockquote>` : ''}</li>`).join('')}</ol>` : '<div class="insei-empty"><h3>これから始まる院政の記録</h3><p>施政方針の選択、政務、院宣の発布がここに残ります。</p></div>'}`;
    return `<p class="insei-intro">仙洞御所から三つの政務を執り行います。それぞれ1日1回。評定で褒賞を受け取り、領民救済と寺社整備で院威を高めましょう。</p><div class="insei-grid insei-grid-three">${data.duties.map(i => `<article class="insei-card ${i.claimed ? 'is-complete' : ''}"><div class="insei-card-title"><h3>${esc(i.name)}</h3>${i.claimed ? '<span class="insei-badge">本日完了</span>' : ''}</div><p>${esc(i.description)}</p><div class="insei-values"><small>費用</small>${assetsMarkup(i.cost, '', '費用なし')}<small>褒賞</small>${assetsMarkup(i.reward, '', '資源の加算なし')}<span class="insei-authority-reward">院威 +${i.authorityReward}</span></div>${cardFooter('duty', i, i.claimed ? '本日完了' : '政務を行う')}</article>`).join('')}</div>`;
  }
  function confirmMarkup() {
    if (!confirmation) return '';
    const { kind, item } = confirmation, reward = item.reward || {}, cost = item.cost || {}, authority = item.authorityReward || 0;
    const expected = Object.fromEntries(Object.entries(reward).map(([key, value]) => [key, Math.min(value, Math.max(0, 100000000 - (data.resources[key] || 0) + (cost[key] || 0)))])), capped = Object.keys(reward).some(key => expected[key] < reward[key]);
    const title = kind === 'policy' ? 'この方針で院政を行いますか？' : kind === 'decree' ? 'この院宣を発布しますか？' : 'この政務を実行しますか？';
    return `<section class="insei-confirm" role="region" aria-labelledby="insei-confirm-title"><h3 id="insei-confirm-title" tabindex="-1">${title}</h3><p><strong>${esc(item.name)}</strong></p>${kind === 'policy' ? `<p>本日の方針変更枠を1回使用します。次に行う評定から、下記の褒賞配分が適用されます。</p><p>${esc(amountLabel(reward))}</p>` : kind === 'decree' ? `<blockquote>${esc(item.text)}</blockquote><p>${esc(data.holder.title)}・${esc(data.holder.name)}の名で、接続中のすべての領主に公開されます。本日の院宣枠を1通使用します。</p><p>院威 +${authority}</p>` : `<p>費用：${esc(amountLabel(cost, '費用なし'))}</p><p>褒賞：${esc(amountLabel(reward, '資源の加算なし'))}・院威 +${authority}</p>`}${kind === 'duty' && capped ? `<p class="insei-muted">所持上限を考慮した受取予定：${esc(amountLabel(expected, '資源の加算なし'))}。上限を超える分は加算されません。</p>` : ''}<div class="insei-confirm-actions"><button class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button class="button gold" data-insei="confirm" ${!canAct() ? 'disabled' : ''}>${kind === 'policy' ? '方針を施行する' : kind === 'decree' ? '院宣を発布する' : '政務を実行する'}</button></div></section>`;
  }
  function render() {
    if (!dialog) return;
    const c = context(), body = dialog.querySelector('.insei-content');
    let content = `<p class="insei-status ${error ? 'is-error' : ''}" role="${error ? 'alert' : 'status'}">${esc(error || message || '')}</p>`;
    if (pending) content += `<section class="insei-pending"><p>前の操作の結果が未確認です。同じ操作番号で結果を確認してから、次の政務へ進めます。</p><button class="button gold" data-insei="retry" ${busy || !writable(c) ? 'disabled' : ''}>前の操作の結果を確認</button></section>`;
    if (!writable(c)) content += `<p class="insei-readonly" role="status">${esc(c.reason || '現在は閲覧できます。政務を行うには、この端末の進行権と同期を確認してください。')}</p>`;
    if (!data) content += `<div class="insei-empty"><h3>${busy ? '院政庁を確認しています' : '院政庁を読み込む'}</h3><p>現在の上皇・法皇と、仙洞御所の政務を確認します。</p></div>`;
    else {
      if (!data.available) content += `<p class="insei-readonly" role="status">${esc(data.reason || '院政を行えるのは、現在の上皇・法皇本人だけです。')}</p>`;
      if (data.holder) {
        const r = data.authority, progress = r.nextLevelAt == null ? 100 : Math.min(100, Math.max(0, (r.points - r.levelStart) * 100 / (r.nextLevelAt - r.levelStart)));
        content += `<section class="insei-hero"><div class="insei-heading"><span class="insei-seal" aria-hidden="true">院</span><div><small>仙洞御所・${esc(data.holder.title)}</small><h3>${esc(data.holder.name)}</h3><p>院政Lv.${r.level}・${esc(r.name)}</p></div></div><div class="insei-authority"><div><span>院威</span><strong>${r.points.toLocaleString('ja-JP')}<small>${r.nextLevelAt == null ? ' / 最高段階' : ' / ' + r.nextLevelAt.toLocaleString('ja-JP')}</small></strong></div><progress value="${progress}" max="100" aria-label="院威の進行"></progress><small>${r.nextLevelAt == null ? '最高段階に到達しました。' : '次の段階まで 院威 ' + Math.max(0, r.nextLevelAt - r.points).toLocaleString('ja-JP')}</small></div></section><div class="insei-summary"><p><span>現在の方針での評定褒賞</span>${assetsMarkup(data.dailyReward)}</p><p class="insei-reset">日本時間・毎朝5時更新<br>次回 ${esc(clockLabel(data.calendar.nextResetAt))}</p></div><p class="insei-growth-note">院政Lvが上がるたび、評定の勾玉が5増加します。Lv.5では40勾玉になります。</p>`;
      } else content += '<div class="insei-empty"><span class="insei-seal" aria-hidden="true">院</span><h3>仙洞御所の院政庁</h3><p>上皇・法皇が施政方針を定め、政務と院宣の発布を行う場所です。</p></div>';
      if (data.available) content += `<details class="insei-balance"><summary>現在の所持資源を確認</summary>${assetsMarkup(data.resources)}</details>`;
      if (expired()) content += '<p class="insei-readonly">政務の日付が変わりました。「院政庁を更新」で最新の状態を確認してください。</p>';
      const tabs = data.available ? TABS : TABS.filter(([key]) => key !== 'history');
      if (!tabs.some(([key]) => key === tab)) tab = 'decrees';
      content += confirmMarkup();
      content += `<nav class="insei-tabs" aria-label="院政庁の項目">${tabs.map(([key, name]) => `<button class="button ${tab === key ? 'is-active' : ''}" data-insei="tab" data-tab="${key}" aria-current="${tab === key ? 'page' : 'false'}">${name}</button>`).join('')}</nav><section class="insei-tab-content" aria-label="${tabs.find(i => i[0] === tab)?.[1] || ''}">${tabContent()}</section><p class="insei-footnote">院政の発展とご自身の履歴は、上皇から法皇になっても引き継ぎます。公開された院宣は「院宣」から閲覧できます。</p>`;
    }
    body.innerHTML = content;
    dialog.querySelector('[data-insei="reload"]').disabled = busy;
    lastWritable = writable(c);
  }
  async function request(route, options = { method: 'GET' }) {
    if (global.SengokuBridge?.requestExpansion) return global.SengokuBridge.requestExpansion(route, options);
    if (options.method === 'POST') throw Error('進行の同期を確認してから、政務をやり直してください。');
    if (!global.SengokuSocial?.expansionRequest) throw Error('交流への接続を確認してください。');
    return global.SengokuSocial.expansionRequest(route, options);
  }
  async function load() {
    const c = identity(); if (!allowed(c) || busy) return false;
    const stamp = identityKey, gen = generation; busy = true; error = ''; render();
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('資源の同期を確認してから、院政庁を更新してください。'); }
      if (!isCurrent(stamp, gen)) return false;
      const result = await request('/insei', { method: 'GET' });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanData(result.insei) : null;
      if (!view) throw Error('院政庁の情報を確認できませんでした。もう一度更新してください。');
      adopt(view); confirmation = null; if (!view.available && tab === 'duties') tab = 'decrees'; return true;
    } catch (e) { if (isCurrent(stamp, gen)) error = e.message || '院政庁を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen)) { busy = false; render(); } }
  }
  function prepare(kind, targetId) {
    identity(); if (!canAct()) return false;
    const item = entryFor(kind, targetId); if (!eligible(kind, item)) return false;
    confirmation = { kind, item: clone(item), day: data.calendar.day, revision: data.revision, successionId: data.holder.successionId }; error = ''; message = ''; render();
    const title = dialog?.querySelector('#insei-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
    return true;
  }
  async function execute(retry = false) {
    const c = identity(); if (!allowed(c) || !writable(c) || busy || retry && !pending || !retry && (pending || !confirmation || !canAct())) return false;
    const stamp = identityKey, gen = generation;
    error = ''; message = '';
    if (!pending) {
      const chosen = confirmation, item = entryFor(chosen.kind, chosen.item.id);
      if (!eligible(chosen.kind, item) || chosen.day !== data.calendar.day || chosen.revision !== data.revision || chosen.successionId !== data.holder?.successionId) { confirmation = null; error = '政務の内容が更新されました。もう一度選んでください。'; render(); return false; }
      try {
        const record = cleanPending({ kind: chosen.kind, targetId: chosen.item.id, day: chosen.day, governanceRevision: chosen.revision, requestId: global.crypto?.randomUUID?.(), successionId: chosen.successionId, confirmed: true });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(pendingKey(ownerId), encoded);
        if (global.localStorage.getItem(pendingKey(ownerId)) !== encoded) throw Error('政務の確認情報を保存できません。端末の保存設定を確認してください。');
        pending = record;
      } catch (e) { error = e.message || '政務の確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(pending); confirmation = null; busy = true; render(); let refresh = false;
    try {
      const result = await request('/insei/action', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanData(result.insei) : null, receipt = cleanHistory(result?.receipt);
      // The save bridge can recover an older durable operation with the same
      // semantic body. Its effective ID is the one actually sent and verified.
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || !effectiveId || receipt.id !== effectiveId || receipt.kind !== record.kind || receipt.targetId !== record.targetId || receipt.day !== record.day || receipt.successionId !== record.successionId) throw Error('政務の結果を確認できませんでした。同じ操作の結果を確認してください。');
      adopt(view); clearPending(record);
      const offered = receipt.offeredReward, reduced = offered && Object.keys(offered).some(key => offered[key] > (receipt.reward[key] || 0));
      message = `${receipt.name}${result.idempotent ? 'の実行済み記録を確認しました。' : 'を実行しました。'}${Object.values(receipt.reward).some(Boolean) ? ' 受取：' + amountLabel(receipt.reward) + '。' : reduced ? ' 資源は所持上限のため加算されませんでした。' : ''}${receipt.authorityGained ? ' 院威 +' + receipt.authorityGained + '。' : ''}${reduced && Object.values(receipt.reward).some(Boolean) ? ' 所持上限までの資源を受け取りました。' : ''}`;
      global.SengokuBridge?.playInterfaceSound?.(result.idempotent ? 'tap' : 'reward');
      return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、前の政務の結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearPending(record); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const previous = error; await load(); if (isCurrent(stamp, gen)) { error = previous; render(); } }
      }
    }
  }
  function tick() {
    identity(); if (!dialog) return;
    if (data && expired() && !expiryShown) { expiryShown = true; confirmation = null; render(); }
    else if (lastWritable !== writable(context())) render();
  }
  function close() {
    if (timer != null) { global.clearInterval?.(timer); timer = null; }
    if (!dialog) return;
    const old = dialog, target = focus; dialog = null; focus = null; confirmation = null;
    old.close?.(); old.remove(); if (target?.isConnected) target.focus?.({ preventScroll: true });
  }
  function open() {
    const c = identity();
    if (!allowed(c)) { global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、院政庁を確認できます。', true); return Promise.resolve(false); }
    if (dialog) { render(); return Promise.resolve(true); }
    focus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.className = 'insei-dialog'; dialog.setAttribute('aria-labelledby', 'insei-title');
    dialog.innerHTML = '<header class="insei-header"><div><small>仙洞御所から、世の安寧を願う</small><h2 id="insei-title">院政庁</h2></div><button class="button" data-insei="close" aria-label="院政庁を閉じる">閉じる</button></header><div class="insei-content"></div><footer class="insei-footer"><span class="insei-footer-note">仙洞御所・上皇と法皇の政庁</span><button class="button" data-insei="reload">院政庁を更新</button></footer>';
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('click', e => {
      const b = e.target?.closest?.('[data-insei]'); if (!b || b.disabled || !dialog?.contains(b)) return; e.preventDefault();
      switch (b.getAttribute('data-insei')) {
        case 'close': close(); break;
        case 'reload': void load(); break;
        case 'tab': if (TABS.some(t => t[0] === b.getAttribute('data-tab'))) { tab = b.getAttribute('data-tab'); render(); } break;
        case 'prepare': prepare(b.getAttribute('data-kind'), b.getAttribute('data-target')); break;
        case 'cancel': if (!busy) { confirmation = null; render(); } break;
        case 'confirm': void execute(); break;
        case 'retry': void execute(true); break;
      }
    });
    global.document.body.appendChild(dialog); render(); dialog.showModal(); timer = global.setInterval?.(tick, 1000) ?? null;
    return load();
  }
  global.SengokuInsei = { open, close, refresh: load, refreshAccess: identity, prepare, confirm: () => execute(), retry: () => execute(true), cleanData, getState: () => { identity(); return { loaded: Boolean(data), busy, owner: ownerId, data: clone(data), hasPending: Boolean(pending), pending: clone(pending), hasConfirmation: Boolean(confirmation), error, message, tab }; } };
})(typeof window !== 'undefined' ? window : globalThis);
