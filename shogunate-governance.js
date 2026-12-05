/* An account-owned shogunate government. Mutations use the game's save bridge. */
(function (global) {
  'use strict';
  const TERM_MS = 15 * 24 * 60 * 60 * 1000;
  const HOUSES = { owari: '尾張徳川家', kii: '紀伊徳川家', mito: '水戸徳川家' };
  const ASSETS = { gold: '金銭', rice: '兵糧', wood: '木材', stone: '石材', magatama: '勾玉' };
  const GROUPS = { policy: 'policies', project: 'projects', duty: 'duties', milestone: 'milestones' };
  const TABS = [['duties', '日次政務'], ['policies', '国策'], ['projects', '公共事業'], ['milestones', '発展目標'], ['history', '政務履歴']];
  const DEFINITIVE = new Set(['SHOGUNATE_REQUIRED', 'GOSANKE_CHANGED', 'GOVERNANCE_SHOGUN_REQUIRED', 'GOVERNANCE_DAY_CHANGED', 'GOVERNANCE_CHANGED', 'GOVERNANCE_POLICY_SELECTED', 'GOVERNANCE_POLICY_LIMIT', 'GOVERNANCE_PROJECT_MAX', 'GOVERNANCE_SHORTAGE', 'GOVERNANCE_CLAIMED', 'GOVERNANCE_MILESTONE_INCOMPLETE', 'GOVERNANCE_REWARD_CAP', 'GOVERNANCE_RENOWN_CAP', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const num = (v, min = 0, max = 1000000000) => Number.isSafeInteger(v) && v >= min && v <= max;
  const str = (v, max = 600) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(v);
  const historyActorId = v => id(v) || typeof v === 'string' && /^system:deleted-player:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
  const governmentId = v => typeof v === 'string' && /^sg_[a-f0-9]{32}$/.test(v);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z'));
  const time = v => Number.isSafeInteger(v) && v >= 0 && Number.isFinite(new Date(v).getTime());
  const reason = v => v == null || typeof v === 'string' && v.length <= 600;
  const assets = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !Object.hasOwn(ASSETS, k) || !num(value[k], 0, 100000000))) return null;
    return Object.fromEntries(Object.keys(ASSETS).filter(k => Object.hasOwn(value, k)).map(k => [k, value[k]]));
  };
  function cleanHistory(v) {
    if (!v || !id(v.id) || !Object.hasOwn(GROUPS, v.kind) || !id(v.targetId) || !str(v.name, 160) || !time(v.at) || !day(v.day) || !num(v.renownGained) || !assets(v.cost) || !assets(v.reward)) return null;
    if (v.governmentId !== undefined && !governmentId(v.governmentId) || v.ownerId !== undefined && !id(v.ownerId) || v.actorId !== undefined && !historyActorId(v.actorId) || v.actorName !== undefined && !str(v.actorName, 160) || v.house != null && !Object.hasOwn(HOUSES, v.house) || v.membershipTerm != null && !id(v.membershipTerm) || v.governanceTitle != null && !str(v.governanceTitle, 160)) return null;
    return { id: v.id, kind: v.kind, targetId: v.targetId, name: v.name, at: v.at, day: v.day, cost: assets(v.cost), reward: assets(v.reward), renownGained: v.renownGained, governmentId: v.governmentId ?? null, ownerId: v.ownerId ?? null, actorId: v.actorId ?? null, actorName: v.actorName ?? null, house: v.house ?? null, membershipTerm: v.membershipTerm ?? null, governanceTitle: v.governanceTitle ?? null };
  }
  function cleanData(v) {
    if (!v || v.version !== 1 || typeof v.available !== 'boolean' || !reason(v.reason) || !time(v.serverNow) || !num(v.revision) || !day(v.calendar?.day) || !time(v.calendar?.nextResetAt) || v.calendar.resetHour !== 5 || v.calendar.timeZone !== 'Asia/Tokyo' || !id(v.policyId) || typeof v.policyChangedToday !== 'boolean' || !assets(v.resources) || !assets(v.dailyReward)) return null;
    const r = v.renown;
    if (!r || !num(r.points) || !num(r.level, 1, 5) || r.totalLevels !== 5 || !str(r.name, 100) || !num(r.levelStart) || r.points < r.levelStart || r.nextLevelAt != null && (!num(r.nextLevelAt, 1) || r.nextLevelAt <= r.levelStart)) return null;
    let government = null;
    if (v.government != null) {
      const g = v.government;
      if (!governmentId(g.id) || !str(g.name, 160) || g.rank !== '征夷大将軍' || !time(g.openedAt) || g.expiresAt != null && (!time(g.expiresAt) || g.expiresAt !== g.openedAt + TERM_MS) || g.ownerId !== undefined && !id(g.ownerId)) return null;
      government = { id: g.id, name: g.name, rank: g.rank, openedAt: g.openedAt, expiresAt: g.openedAt + TERM_MS, ownerId: g.ownerId ?? null };
    }
    if (v.available !== Boolean(government) || v.governanceTitle != null && !str(v.governanceTitle, 160)) return null;
    const modern = ['role', 'house', 'membershipTerm'].some(key => Object.hasOwn(v, key));
    const role = modern ? v.role : v.available ? 'shogun' : null, house = modern ? v.house : null, membershipTerm = modern ? v.membershipTerm : null;
    if (modern) {
      if (!v.available) { if (role !== null || house !== null || membershipTerm !== null) return null; }
      else if (!government.ownerId || (role === 'shogun' ? house !== null || membershipTerm !== null : role !== 'gosanke' || !Object.hasOwn(HOUSES, house) || !id(membershipTerm))) return null;
    }
    const cleanList = (key, max, check) => {
      if (!Array.isArray(v[key]) || v[key].length > max) return null;
      const values = v[key].map(item => {
        if (!item || !id(item.id) || !str(item.name, 160) || !str(item.description) || !reason(item.reason)) return null;
        return check(item);
      });
      return values.some(item => !item) || new Set(values.map(item => item.id)).size !== values.length ? null : values;
    };
    const base = i => ({ id: i.id, name: i.name, description: i.description, reason: i.reason || null });
    const policies = cleanList('policies', 12, i => typeof i.selected === 'boolean' && typeof i.canSelect === 'boolean' && assets(i.reward) ? { ...base(i), selected: i.selected, canSelect: i.canSelect, reward: assets(i.reward) } : null);
    const projects = cleanList('projects', 12, i => num(i.level, 0, 5) && i.maxLevel === 5 && num(i.renownReward) && str(i.effect) && typeof i.canUpgrade === 'boolean' && assets(i.cost) ? { ...base(i), level: i.level, maxLevel: i.maxLevel, cost: assets(i.cost), renownReward: i.renownReward, effect: i.effect, canUpgrade: i.canUpgrade } : null);
    const duties = cleanList('duties', 12, i => num(i.renownReward) && typeof i.claimed === 'boolean' && typeof i.canComplete === 'boolean' && assets(i.cost) && assets(i.reward) ? { ...base(i), cost: assets(i.cost), reward: assets(i.reward), renownReward: i.renownReward, claimed: i.claimed, canComplete: i.canComplete } : null);
    const milestones = cleanList('milestones', 30, i => num(i.progress) && num(i.target, 1) && typeof i.eligible === 'boolean' && typeof i.claimed === 'boolean' && typeof i.canClaim === 'boolean' && assets(i.reward) ? { ...base(i), progress: i.progress, target: i.target, eligible: i.eligible, claimed: i.claimed, reward: assets(i.reward), canClaim: i.canClaim } : null);
    if (!policies || !projects || !duties || !milestones || !Array.isArray(v.history) || v.history.length > 50) return null;
    const history = v.history.map(cleanHistory);
    if (history.some(i => !i) || new Set(history.map(i => (i.actorId || '') + ':' + i.id)).size !== history.length) return null;
    if (v.available && (!policies.some(p => p.id === v.policyId && p.selected) || policies.filter(p => p.selected).length !== 1)) return null;
    return { version: 1, available: v.available, reason: v.reason || null, government, role, house, membershipTerm, governanceTitle: v.governanceTitle ?? null, serverNow: v.serverNow, calendar: { day: v.calendar.day, nextResetAt: v.calendar.nextResetAt, resetHour: 5, timeZone: 'Asia/Tokyo' }, revision: v.revision, policyId: v.policyId, policyChangedToday: v.policyChangedToday, resources: assets(v.resources), renown: { points: r.points, level: r.level, name: r.name, levelStart: r.levelStart, nextLevelAt: r.nextLevelAt ?? null, totalLevels: 5 }, dailyReward: assets(v.dailyReward), policies, projects, duties, milestones, history };
  }
  const pendingKey = owner => 'sengoku-governance-pending-v1:' + encodeURIComponent(owner);
  function cleanPending(v) {
    if (!v || !Object.hasOwn(GROUPS, v.kind) || !id(v.targetId) || !day(v.day) || !num(v.governanceRevision) || !id(v.requestId) || v.governmentId !== undefined && !governmentId(v.governmentId) || v.membershipTerm !== undefined && (!governmentId(v.governmentId) || v.membershipTerm !== null && !id(v.membershipTerm))) return null;
    // Preserve the original body of pre-delegation pending requests: its digest
    // does not contain a government or appointment and must not be rewritten.
    return { kind: v.kind, targetId: v.targetId, day: v.day, governanceRevision: v.governanceRevision, requestId: v.requestId, ...(v.governmentId === undefined ? {} : { governmentId: v.governmentId }), ...(v.membershipTerm === undefined ? {} : { membershipTerm: v.membershipTerm }) };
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
    return values.length ? `<span class="gov-assets ${cls}">${values.map(([k, name]) => `<span class="gov-asset gov-asset-${k}"><span>${name}</span><b>${Number(v[k]).toLocaleString('ja-JP')}</b></span>`).join('')}</span>` : `<span class="gov-muted">${esc(empty)}</span>`;
  };
  let dialog = null, focus = null, data = null, busy = false, error = '', message = '', confirmation = null, pending = null, identityKey = '', ownerId = '', targetGovernmentId = null, generation = 0, receivedAt = 0, tab = 'duties', timer = null, lastWritable = null, lastExpired = null, nextRolloverPoll = 0, readFlight = null, renderedView = '', renderedHTML = '';
  function readPending(owner) { try { return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function identity() {
    const c = context(), stamp = stampOf(c);
    if (stamp !== identityKey) {
      identityKey = stamp; ownerId = String(c.playerId || ''); targetGovernmentId = null; generation++; readFlight = null; data = null; busy = false; error = ''; message = ''; confirmation = null; tab = 'duties'; nextRolloverPoll = 0; pending = allowed(c) ? readPending(ownerId) : null;
      if (dialog) close();
    }
    return c;
  }
  const isCurrent = (stamp, gen) => { const c = identity(); return allowed(c) && stamp === identityKey && gen === generation; };
  const serverTime = () => data ? data.serverNow + Math.max(0, now() - receivedAt) : null;
  const termExpired = () => Boolean(data?.government && serverTime() >= data.government.expiresAt);
  const expired = () => data && (termExpired() || serverTime() >= data.calendar.nextResetAt);
  function termRemaining() {
    const seconds = Math.max(0, Math.ceil((data.government.expiresAt - serverTime()) / 1000));
    return seconds ? '残り ' + Math.floor(seconds / 86400) + '日 ' + Math.floor(seconds / 3600) % 24 + '時間 ' + Math.floor(seconds / 60) % 60 + '分' : '幕府の存続期間が終了しました';
  }
  const entryFor = (kind, targetId) => data?.[GROUPS[kind]]?.find(i => i.id === targetId);
  const delegated = (kind, item) => data?.role !== 'gosanke' || kind === 'project' || kind === 'duty' && ['relief', 'inspection'].includes(item?.id);
  const eligible = (kind, item) => Boolean(item && delegated(kind, item) && ({ policy: item.canSelect, project: item.canUpgrade, duty: item.canComplete, milestone: item.canClaim })[kind]);
  const matchesTarget = (view, target) => !view.available || !target || view.government.id === target;
  const matchesActor = view => !view.available || !view.government.ownerId || (view.role === 'shogun' ? view.government.ownerId === ownerId : view.government.ownerId !== ownerId);
  function adopt(view) { data = view; receivedAt = now(); if (!targetGovernmentId && view.available) targetGovernmentId = view.government.id; }
  function clearPending(record) {
    const stored = readPending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(pendingKey(ownerId)); } catch (_) {}
    pending = null;
  }
  function canAct() { return writable(context()) && data?.available && !busy && !pending && !expired(); }
  function button(kind, item, label) {
    return `<button class="button ${eligible(kind, item) ? 'gold' : ''}" data-gov="prepare" data-kind="${kind}" data-target="${esc(item.id)}" ${!canAct() || !eligible(kind, item) ? 'disabled' : ''}>${esc(label)}</button>`;
  }
  function cardFooter(kind, item, label) {
    const why = !delegated(kind, item) ? 'この操作は将軍だけが行えます。' : item.reason;
    return `<div class="gov-card-footer">${why ? `<p class="gov-muted">${esc(why)}</p>` : ''}${button(kind, item, label)}</div>`;
  }
  function tabContent() {
    if (tab === 'policies') return `<p class="gov-intro">幕府の方針を一つ選びます。国策の変更は日本時間の朝5時から翌朝5時までに1回。選んだ方針は日次政務の褒賞配分に反映されます。</p><div class="gov-grid">${data.policies.map(i => `<article data-stable-key="policy:${esc(i.id)}" class="gov-card ${i.selected ? 'is-selected' : ''}"><div class="gov-card-title"><h3>${esc(i.name)}</h3>${i.selected ? '<span class="gov-badge">施行中</span>' : ''}</div><p>${esc(i.description)}</p><div class="gov-values"><small>この国策での日次政務褒賞</small>${assetsMarkup(i.reward)}</div>${cardFooter('policy', i, i.selected ? '施行中' : '国策を選ぶ')}</article>`).join('')}</div>`;
    if (tab === 'projects') return `<p class="gov-intro">資源を使って三つの公共事業を育てます。事業はそれぞれLv.5まで発展し、日次政務の褒賞と幕府の威信が増えます。</p><div class="gov-grid gov-grid-three">${data.projects.map(i => `<article data-stable-key="project:${esc(i.id)}" class="gov-card"><div class="gov-card-title"><h3>${esc(i.name)}</h3><span class="gov-badge">Lv.${i.level} / ${i.maxLevel}</span></div><div class="gov-level-track" aria-label="${esc(i.name)} レベル${i.level}、最大${i.maxLevel}">${Array.from({ length: i.maxLevel }, (_, n) => `<span class="${n < i.level ? 'is-filled' : ''}"></span>`).join('')}</div><p>${esc(i.description)}</p><p class="gov-effect">${esc(i.effect)}</p>${i.level < i.maxLevel ? `<div class="gov-values"><small>Lv.${i.level + 1}への費用</small>${assetsMarkup(i.cost)}<span class="gov-renown-reward">威信 +${i.renownReward}</span></div>` : '<p class="gov-effect">この事業は最大レベルです。</p>'}${cardFooter('project', i, i.level >= i.maxLevel ? '発展完了' : '発展させる')}</article>`).join('')}</div>`;
    if (tab === 'milestones') return `<p class="gov-intro">事業や威信の発展に応じた、一度限りの褒賞です。達成条件と受取状況は幕府名が変わっても引き継ぎます。</p><div class="gov-grid">${data.milestones.map(i => `<article data-stable-key="${tab}:${esc(i.id)}" class="gov-card ${i.claimed ? 'is-complete' : ''}"><div class="gov-card-title"><h3>${esc(i.name)}</h3>${i.claimed ? '<span class="gov-badge">受取済み</span>' : ''}</div><p>${esc(i.description)}</p><div class="gov-goal-progress"><span>${Math.min(i.progress, i.target).toLocaleString('ja-JP')} / ${i.target.toLocaleString('ja-JP')}</span><progress value="${Math.min(i.progress, i.target)}" max="${i.target}" aria-label="${esc(i.name)}の達成状況"></progress></div><div class="gov-values"><small>達成褒賞</small>${assetsMarkup(i.reward)}</div>${cardFooter('milestone', i, i.claimed ? '受取済み' : i.eligible ? '褒賞を受け取る' : '達成を目指す')}</article>`).join('')}</div>`;
    if (tab === 'history') return `<p class="gov-intro">将軍と御三家が行った政務を確認できます。費用は記録された実行者が負担し、公共事業と威信の成果はこの幕府で共有します。</p>${data.history.length ? `<ol class="gov-history">${data.history.map(i => `<li data-stable-key="history:${esc(i.actorId || '')}:${esc(i.id)}"><div><strong>${esc(i.name)}</strong><time datetime="${new Date(i.at).toISOString()}">${esc(clockLabel(i.at))}（日本時間）</time></div><p>実行者：${esc(i.actorName || '当時の将軍')}${i.house ? '（' + esc(i.governanceTitle || '御三家・' + HOUSES[i.house]) + '）' : i.actorName ? '（将軍）' : ''}</p>${Object.values(i.cost).some(Boolean) ? `<p>費用（実行者負担）：${esc(amountLabel(i.cost))}</p>` : ''}${Object.values(i.reward).some(Boolean) ? `<p>受取：${esc(amountLabel(i.reward))}</p>` : ''}${i.renownGained ? `<p class="gov-renown-reward">威信 +${i.renownGained}</p>` : ''}</li>`).join('')}</ol>` : '<div class="gov-empty"><h3>最初の政務を始めましょう</h3><p>国策の選択や日次政務、公共事業の記録がここに残ります。</p></div>'}`;
    return `<p class="gov-intro">毎日取り組める三つの政務です。それぞれ1日1回。資源を領内に還元し、幕府の威信を育てましょう。</p><div class="gov-grid gov-grid-three">${data.duties.map(i => `<article data-stable-key="${tab}:${esc(i.id)}" class="gov-card ${i.claimed ? 'is-complete' : ''}"><div class="gov-card-title"><h3>${esc(i.name)}</h3>${i.claimed ? '<span class="gov-badge">本日完了</span>' : ''}</div><p>${esc(i.description)}</p><div class="gov-values"><small>費用</small>${assetsMarkup(i.cost, '', '費用なし')}<small>褒賞</small>${assetsMarkup(i.reward, '', '威信を獲得')}<span class="gov-renown-reward">威信 +${i.renownReward}</span></div>${cardFooter('duty', i, i.claimed ? '本日完了' : '政務を行う')}</article>`).join('')}</div>`;
  }
  function confirmMarkup() {
    if (!confirmation) return '';
    const { kind, item } = confirmation, reward = kind === 'policy' ? item.reward : item.reward || {}, cost = item.cost || {}, renown = item.renownReward || 0;
    const expected = Object.fromEntries(Object.entries(reward).map(([key, value]) => [key, Math.min(value, Math.max(0, 100000000 - (data.resources[key] || 0) + (cost[key] || 0)))])), capped = Object.keys(reward).some(key => expected[key] < reward[key]);
    const title = kind === 'policy' ? 'この国策を施行しますか？' : kind === 'project' ? '公共事業を発展させますか？' : kind === 'duty' ? 'この政務を実行しますか？' : '発展褒賞を受け取りますか？';
    return `<section class="gov-confirm" role="region" aria-labelledby="gov-confirm-title"><h3 id="gov-confirm-title" tabindex="-1">${title}</h3><p>対象幕府：${esc(data.government.name)}</p>${data.role === 'gosanke' ? '<p>費用はあなたの所持資源から支払います。公共事業と威信の成果は対象幕府に反映されます。</p>' : ''}<p><strong>${esc(item.name)}</strong>${kind === 'project' ? `：Lv.${item.level} から Lv.${item.level + 1}` : ''}</p>${kind === 'policy' ? `<p>本日の国策変更枠を1回使用します。次の日次政務から、下記の褒賞配分が適用されます。</p><p>${esc(amountLabel(reward))}</p>` : `<p>費用：${esc(amountLabel(cost, '費用なし'))}</p><p>褒賞：${esc(amountLabel(reward, renown ? '威信 +' + renown : 'なし'))}${Object.values(reward).some(Boolean) && renown ? '・威信 +' + renown : ''}</p>`}${kind === 'project' ? `<p>${esc(item.effect)}</p>` : ''}${kind !== 'policy' && capped ? `<p class="gov-muted">所持上限を考慮した受取予定：${esc(amountLabel(expected, '資源の加算なし'))}。上限を超える分は加算されません。</p>` : ''}<div class="gov-confirm-actions"><button class="button" data-gov="cancel" ${busy ? 'disabled' : ''}>戻る</button><button class="button gold" data-gov="confirm" ${!canAct() ? 'disabled' : ''}>${kind === 'policy' ? '国策を施行する' : kind === 'project' ? '資源を使って発展' : kind === 'duty' ? '政務を実行する' : '褒賞を受け取る'}</button></div></section>`;
  }
  function render() {
    if (!dialog) return;
    const c = context(), host = dialog, stamp = identityKey, gen = generation, body = host.querySelector('.gov-content');
    const view = JSON.stringify([stamp, tab, targetGovernmentId, data?.available ?? null, data?.government?.id ?? null, data?.role ?? null, data?.membershipTerm ?? null]);
    if (global.SengokuInteractionGuard?.defer?.(host, render, {
      force: !host.open || renderedView !== view || lastWritable === true && !writable(c) || lastExpired === false && Boolean(expired()),
      current: () => dialog === host && host.open && identityKey === stamp && generation === gen && stampOf(context()) === stamp
    })) return;
    let content = `<p class="gov-status ${error ? 'is-error' : ''}" role="${error ? 'alert' : 'status'}">${esc(error || message || '')}</p>`;
    if (pending) content += `<section class="gov-pending"><p>${pending.governmentId && targetGovernmentId && pending.governmentId !== targetGovernmentId ? '別の幕府で行った政務の結果が未確認です。元の幕府への操作として結果を確認します。' : '前の政務の結果を確認しています。同じ操作番号で再確認できます。'}</p><button class="button gold" data-gov="retry" ${busy || !writable(c) ? 'disabled' : ''}>前の政務の結果を確認</button></section>`;
    if (!writable(c)) content += `<p class="gov-readonly" role="status">${esc(c.reason || '現在は閲覧できます。政務を行うには、この端末の進行権と同期を確認してください。')}</p>`;
    if (!data) content += `<div class="gov-empty"><h3>${busy ? '幕府政庁を確認しています' : '幕府政庁を読み込む'}</h3><p>開設の記録と、幕府の発展状況を確認します。</p></div>`;
    else if (!data.available) content += `<div class="gov-empty"><span class="gov-seal" aria-hidden="true">幕</span><h3>${targetGovernmentId ? 'この幕府の政庁は現在利用できません' : '将軍・御三家の政庁'}</h3><p>${esc(data.reason || '開府した幕府の将軍、または任命された御三家が利用できます。')}</p><p>${targetGovernmentId ? '幕府の存続期間と、御三家の任命状況を確認してください。' : '将軍は国策・公共事業・日次政務・発展目標を、御三家は公共事業・救済・巡察を行えます。'}</p><button class="button gold" data-gov="records">幕府の記録を開く</button></div>`;
    else {
      const r = data.renown, progress = r.nextLevelAt == null ? 100 : Math.min(100, Math.max(0, (r.points - r.levelStart) * 100 / (r.nextLevelAt - r.levelStart)));
      content += `<section class="gov-hero"><div class="gov-heading"><span class="gov-seal" aria-hidden="true">幕</span><div><small>${data.role === 'gosanke' ? esc(data.governanceTitle || '御三家・' + HOUSES[data.house]) : esc(data.government.rank)}として参加</small><h3>${esc(data.government.name)}</h3><p>幕府Lv.${r.level}・${esc(r.name)}</p></div></div><div class="gov-renown"><div><span>幕府の威信</span><strong>${r.points.toLocaleString('ja-JP')}<small>${r.nextLevelAt == null ? ' / 最高段階' : ' / ' + r.nextLevelAt.toLocaleString('ja-JP')}</small></strong></div><progress value="${progress}" max="100" aria-label="幕府レベルの進行"></progress><small>${r.nextLevelAt == null ? '最高段階に到達しました。' : '次の段階まで 威信 ' + Math.max(0, r.nextLevelAt - r.points).toLocaleString('ja-JP')}</small></div></section><p class="gov-growth-note">存続期間：開府から実時間15日間。終了 <time datetime="${new Date(data.government.expiresAt).toISOString()}">${esc(clockLabel(data.government.expiresAt))}（日本時間）</time> · <span data-gov-term>${esc(termRemaining())}</span></p><div class="gov-summary"><p><span>日次政務の褒賞</span>${assetsMarkup(data.dailyReward)}</p><p class="gov-reset">日本時間・毎朝5時更新<br>次回 ${esc(clockLabel(data.calendar.nextResetAt))}</p></div><p class="gov-growth-note">幕府Lvが上がるたび、日次政務の勾玉が5増加します。Lv.5で40勾玉になります。</p><p class="gov-intro gov-delegation">${data.role === 'gosanke' ? '御三家として公共事業と救済・巡察を代行できます。国策の変更、資源の受取、発展目標の褒賞は将軍が行います。' : '御三家に公共事業と救済・巡察を任せられます。国策の変更、資源の受取、発展目標の褒賞は将軍専用です。'} 費用は操作する本人の所持資源を使い、公共事業・威信・日次の実施状況を幕府で共有します。</p><details class="gov-balance"><summary>あなたの所持資源を確認</summary>${assetsMarkup(data.resources)}</details>`;
      if (expired()) content += `<p class="gov-readonly">${termExpired() ? '開府から実時間15日が経過し、この幕府の政務は終了しました。開府と発展の記録は保持されます。' : '政務の日付が変わりました。最新の政庁を確認してください。'}</p>`;
      content += confirmMarkup();
      content += `<nav class="gov-tabs" aria-label="幕府政庁の項目">${TABS.map(([key, name]) => `<button class="button ${tab === key ? 'is-active' : ''}" data-gov="tab" data-tab="${key}" data-stable-key="tab:${key}" aria-current="${tab === key ? 'page' : 'false'}">${name}${key === 'milestones' && data.milestones.some(i => eligible('milestone', i)) ? '<span class="gov-tab-ready" aria-label="受取可能">受取可</span>' : ''}</button>`).join('')}</nav><section class="gov-tab-content" aria-label="${TABS.find(i => i[0] === tab)?.[1] || ''}">${tabContent()}</section><p class="gov-footnote">国策・公共事業の効果は日次政務の褒賞に反映されます。幕府名が変わっても発展と受取状況を引き継ぎます。</p>`;
    }
    if (renderedHTML !== content) {
      if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(body, content, { key: stamp + ':' + (targetGovernmentId || '') });
      else { const top = body.scrollTop; body.innerHTML = content; body.scrollTop = top; }
      renderedHTML = content;
    }
    const reload = host.querySelector('[data-gov="reload"]'); if (reload.disabled !== busy) reload.disabled = busy;
    lastWritable = writable(c); lastExpired = Boolean(expired()); renderedView = view;
  }
  async function request(route, options = { method: 'GET' }) {
    if (global.SengokuBridge?.requestExpansion) return global.SengokuBridge.requestExpansion(route, options);
    if (options.method === 'POST') throw Error('進行の同期を確認してから、政務をやり直してください。');
    return global.SengokuSocial.expansionRequest(route, options);
  }
  async function load({ background = false } = {}) {
    const c = identity(); if (!allowed(c) || busy) return false;
    // A manual refresh joins a quiet read and restores the normal wait state.
    if (readFlight) { if (!background) { busy = true; error = ''; render(); } return readFlight.promise; }
    const stamp = identityKey, gen = generation, target = targetGovernmentId, flight = { promise: null }, valid = () => isCurrent(stamp, gen) && readFlight === flight;
    readFlight = flight;
    if (!background || !data) { busy = true; error = ''; render(); }
    flight.promise = (async () => { try {
      if (writable(c)) await global.SengokuCloudSync?.flush?.();
      if (!valid()) return false;
      const result = await request('/shogunate/governance' + (target ? '?governmentId=' + encodeURIComponent(target) : ''), { method: 'GET' });
      if (!valid()) return false;
      const view = result?.ok === true ? cleanData(result.governance) : null;
      if (!view || !matchesTarget(view, target) || !matchesActor(view)) throw Error('指定した幕府の情報を確認できませんでした。もう一度更新してください。');
      adopt(view); error = ''; confirmation = null; return true;
    } catch (e) { if (valid()) error = e.message || '幕府政庁を読み込めませんでした。'; return false; }
    finally { if (valid()) { readFlight = null; busy = false; render(); } } })();
    return flight.promise;
  }
  function prepare(kind, targetId) {
    identity(); if (!canAct()) return false;
    const item = entryFor(kind, targetId); if (!eligible(kind, item)) return false;
    confirmation = { kind, item: clone(item), day: data.calendar.day, revision: data.revision, governmentId: data.government.id, role: data.role, membershipTerm: data.membershipTerm }; error = ''; message = ''; render();
    const title = dialog?.querySelector('#gov-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
    return true;
  }
  async function execute(retry = false) {
    const c = identity(); if (!allowed(c) || !writable(c) || busy || retry && !pending || !retry && (pending || !confirmation || !canAct())) return false;
    const stamp = identityKey, gen = generation;
    error = ''; message = '';
    if (!pending) {
      const chosen = confirmation, item = entryFor(chosen.kind, chosen.item.id);
      if (!eligible(chosen.kind, item) || chosen.day !== data.calendar.day || chosen.revision !== data.revision || chosen.governmentId !== data.government.id || chosen.role !== data.role || chosen.membershipTerm !== data.membershipTerm) { confirmation = null; error = '政務の内容または御三家の任命状態が更新されました。もう一度選んでください。'; render(); return false; }
      try {
        const record = cleanPending({ kind: chosen.kind, targetId: chosen.item.id, day: chosen.day, governanceRevision: chosen.revision, requestId: global.crypto?.randomUUID?.(), governmentId: chosen.governmentId, ...(chosen.role === 'gosanke' ? { membershipTerm: chosen.membershipTerm } : {}) });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(pendingKey(ownerId), encoded);
        if (global.localStorage.getItem(pendingKey(ownerId)) !== encoded) throw Error('政務の確認情報を保存できません。端末の保存設定を確認してください。');
        pending = record;
      } catch (e) { error = e.message || '政務の確認情報を保存できません。'; render(); return false; }
    }
    // Ignore a read that was started before this authoritative mutation.
    const record = clone(pending); confirmation = null; readFlight = null; busy = true; render(); let refresh = false;
    try {
      const result = await request('/shogunate/governance/action', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanData(result.governance) : null, receipt = cleanHistory(result?.receipt);
      // The save bridge can recover an older durable operation with the same
      // semantic body. Its effective ID is the one actually sent and verified.
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || !effectiveId || receipt.id !== effectiveId || receipt.kind !== record.kind || receipt.targetId !== record.targetId || receipt.day !== record.day || record.governmentId && receipt.governmentId !== record.governmentId || receipt.actorId && receipt.actorId !== ownerId || record.membershipTerm && receipt.membershipTerm !== record.membershipTerm || !matchesActor(view) || view.available && receipt.governmentId && view.government.id !== receipt.governmentId || view.available && receipt.ownerId && view.government.ownerId && receipt.ownerId !== view.government.ownerId) throw Error('政務の結果を確認できませんでした。同じ操作の結果を確認してください。');
      // A receipt can still be recovered after dismissal or after switching to
      // another government. Clear that operation without changing the selection.
      if ((!targetGovernmentId || receipt.governmentId === targetGovernmentId) && matchesTarget(view, targetGovernmentId)) adopt(view);
      else refresh = true;
      clearPending(record);
      const offered = assets(result.receipt.offeredReward), reduced = offered && Object.keys(offered).some(key => offered[key] > (receipt.reward[key] || 0));
      message = `${targetGovernmentId && receipt.governmentId && targetGovernmentId !== receipt.governmentId ? '別の幕府の政務：' : ''}${receipt.name}${result.idempotent ? 'の実行済み記録を確認しました。' : 'を実行しました。'}${Object.values(receipt.reward).some(Boolean) ? ' 受取：' + amountLabel(receipt.reward) + '。' : reduced ? ' 資源は所持上限のため加算されませんでした。' : ''}${receipt.renownGained ? ' 威信 +' + receipt.renownGained + '。' : ''}${reduced && Object.values(receipt.reward).some(Boolean) ? ' 所持上限までの資源を受け取りました。' : ''}`;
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
        if (refresh) { const previous = error; await load(); if (isCurrent(stamp, gen) && previous) { error = previous; render(); } }
      }
    }
  }
  function tick() {
    identity(); if (!dialog) return;
    for (const node of dialog.querySelectorAll('[data-gov-term]')) { const label = termRemaining(); if (node.textContent !== label) node.textContent = label; }
    const poll = data && expired() && !busy && !readFlight && !pending && now() >= nextRolloverPoll, clearConfirmation = poll && Boolean(confirmation);
    if (poll) { confirmation = null; nextRolloverPoll = now() + 30000; }
    if (lastWritable !== writable(context()) || lastExpired !== Boolean(expired()) || clearConfirmation) render();
    if (poll) void load({ background: true });
  }
  function refreshAccess() { const c = identity(); if (dialog && lastWritable !== writable(c)) render(); return c; }
  function close() {
    if (timer != null) { global.clearInterval?.(timer); timer = null; }
    if (!dialog) return;
    const old = dialog, target = focus; global.SengokuInteractionGuard?.cancel?.(old); dialog = null; focus = null; confirmation = null; renderedView = ''; renderedHTML = ''; lastWritable = null; lastExpired = null;
    old.close?.(); old.remove(); if (target?.isConnected) target.focus?.({ preventScroll: true });
  }
  function open(options = {}) {
    const c = identity();
    if (!allowed(c)) { global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、幕府政庁を確認できます。', true); return Promise.resolve(false); }
    if (options?.governmentId != null && !governmentId(options.governmentId)) { global.SengokuBridge?.toast?.('幕府の識別子を確認できませんでした。御三家の一覧から開き直してください。', true); return Promise.resolve(false); }
    const target = options?.governmentId ?? (dialog ? targetGovernmentId : pending?.governmentId || null), changed = target !== targetGovernmentId;
    if (changed) {
      targetGovernmentId = target; generation++; readFlight = null; data = null; busy = false; error = ''; message = ''; confirmation = null; tab = 'duties'; nextRolloverPoll = 0;
      if (dialog) global.SengokuInteractionGuard?.cancel?.(dialog);
    }
    if (dialog) { render(); return changed ? load() : Promise.resolve(true); }
    focus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.className = 'gov-dialog'; dialog.setAttribute('aria-labelledby', 'gov-title');
    dialog.innerHTML = '<header class="gov-header"><div><small>天下を治め、次の繁栄へ</small><h2 id="gov-title">幕府政庁</h2></div><button class="button" data-gov="close" aria-label="幕府政庁を閉じる">閉じる</button></header><div class="gov-content"></div><footer class="gov-footer"><button class="button" data-gov="records">幕府の記録</button><button class="button" data-gov="gosanke">御三家</button><button class="button" data-gov="reload">政庁を更新</button></footer>';
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('click', e => {
      const b = e.target?.closest?.('[data-gov]'); if (!b || b.disabled || !dialog?.contains(b)) return; e.preventDefault();
      switch (b.getAttribute('data-gov')) {
        case 'close': close(); break;
        case 'records': close(); global.SengokuShogunate?.open?.(); break;
        case 'gosanke': { const governmentId = data?.government?.id || targetGovernmentId; close(); global.SengokuGosanke?.open?.(governmentId ? { governmentId } : {}); break; }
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
  global.SengokuShogunateGovernance = { open, close, refresh: load, refreshAccess, prepare, confirm: () => execute(), retry: () => execute(true), cleanData, getState: () => { identity(); return { loaded: Boolean(data), busy, owner: ownerId, governmentId: targetGovernmentId, data: clone(data), hasPending: Boolean(pending), pending: clone(pending), hasConfirmation: Boolean(confirmation), error, message, tab }; } };
})(typeof window !== 'undefined' ? window : globalThis);
