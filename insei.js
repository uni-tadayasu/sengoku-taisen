/* The retired sovereign's government. Quotes and every mutation are server-owned. */
(function (global) {
  'use strict';
  const ASSETS = { gold: '金銭', rice: '兵糧', wood: '木材', stone: '石材', magatama: '勾玉' };
  const GROUPS = { policy: 'policies', duty: 'duties', project: 'projects', decree: 'decrees' };
  const TABS = [['duties', '政務'], ['policies', '施策'], ['projects', '事業'], ['decrees', '院宣'], ['history', '履歴'], ['rules', '院政AI']];
  const RULE_FIELDS = ['economy', 'works', 'military'], RULE_GOALS = ['balanced', 'livelihood', 'development', 'readiness'];
  const CATEGORIES = { administration: '院政', agriculture: '農政', commerce: '商業', culture: '寺社文化', relief: '救済備蓄', learning: '学問記録', construction: '普請', diplomacy: '外交調停' };
  const PAGE_SIZE = 6, MAX = Number.MAX_SAFE_INTEGER;
  const DEFINITIVE = new Set(['INSEI_HOLDER_REQUIRED', 'INSEI_CHANGED', 'INSEI_REFRESH_REQUIRED', 'INSEI_QUOTE_CHANGED', 'INSEI_RULES_CHANGED', 'INSEI_RULES_QUOTE_CHANGED', 'INSEI_RULES_SELECTED', 'INSEI_POLICY_SELECTED', 'INSEI_SHORTAGE', 'INSEI_PROGRESS_OVERFLOW', 'INSEI_DAY_CHANGED', 'INSEI_POLICY_LIMIT', 'INSEI_CLAIMED', 'INSEI_REWARD_CAP', 'INSEI_AUTHORITY_CAP', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const num = (v, min = 0, max = MAX) => Number.isSafeInteger(v) && v >= min && v <= max;
  const str = (v, max = 1200) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(v);
  const token = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
  const time = v => Number.isSafeInteger(v) && v >= 0 && Number.isFinite(new Date(v).getTime());
  const reason = v => v == null || typeof v === 'string' && v.length <= 1200;
  const format = v => Number(v).toLocaleString('ja-JP');
  function assets(value, maximum = MAX) {
    if (!object(value) || Object.keys(value).some(k => !Object.hasOwn(ASSETS, k) || !num(value[k], 0, maximum))) return null;
    return Object.fromEntries(Object.keys(ASSETS).filter(k => Object.hasOwn(value, k)).map(k => [k, value[k]]));
  }
  function cleanProclamation(v) {
    if (!v || !id(v.id) || !id(v.templateId) || !str(v.title, 160) || !str(v.text, 1200) || !id(v.actorId) || !str(v.actorName, 160) || !['上皇', '法皇'].includes(v.actorTitle) || !time(v.at) || !day(v.day)) return null;
    return { id: v.id, templateId: v.templateId, title: v.title, text: v.text, actorId: v.actorId, actorName: v.actorName, actorTitle: v.actorTitle, at: v.at, day: v.day };
  }
  function cleanChanges(values) {
    if (!Array.isArray(values) || values.length > 64) return null;
    const result = values.map(v => {
      if (!v || !id(v.id) || !['fromLevel', 'fromProgress', 'level', 'progress', 'progressGained', 'levelsGained'].every(k => num(v[k])) || !num(v.requiredProgress, 1) || v.progress >= v.requiredProgress || v.level < v.fromLevel || v.levelsGained !== v.level - v.fromLevel) return null;
      return Object.fromEntries(['id', 'fromLevel', 'fromProgress', 'level', 'progress', 'requiredProgress', 'progressGained', 'levelsGained'].map(k => [k, v[k]]));
    });
    return result.some(v => !v) || new Set(result.map(v => v.id)).size !== result.length ? null : result;
  }
  function cleanCompleted(values) {
    if (!Array.isArray(values) || values.length > 64) return null;
    const result = values.map(v => v && id(v.id) && num(v.levelsGained, 1) && num(v.level, v.levelsGained) ? { id: v.id, levelsGained: v.levelsGained, level: v.level } : null);
    return result.some(v => !v) || new Set(result.map(v => v.id)).size !== result.length ? null : result;
  }
  function cleanQuoteEffects(value) {
    if (value === null) return null;
    if (!object(value) || !num(value.authorityBps) || !num(value.progressBps) || !assets(value.rewardBps) || !assets(value.maintenanceCost) || !['matchedPolicies', 'matchedProjects'].every(key => Array.isArray(value[key]) && value[key].length <= 64 && value[key].every(id) && new Set(value[key]).size === value[key].length)) return undefined;
    return { authorityBps: value.authorityBps, progressBps: value.progressBps, rewardBps: assets(value.rewardBps), maintenanceCost: assets(value.maintenanceCost), matchedPolicies: [...value.matchedPolicies], matchedProjects: [...value.matchedProjects] };
  }
  function cleanQuote(v, kind, targetId, quantity, enabled) {
    if (!v || v.kind !== kind || v.targetId !== targetId || v.quantity !== quantity || !token(v.token) || kind === 'policy' && v.enabled !== enabled || kind !== 'policy' && v.enabled !== undefined || !assets(v.cost) || !assets(v.reward) || !assets(v.offeredReward) || !num(v.authorityGained) || !num(v.authorityOffered) || v.authorityGained > v.authorityOffered) return null;
    if (Object.keys(v.reward).some(key => v.reward[key] > (v.offeredReward[key] || 0))) return null;
    const projectChanges = cleanChanges(v.projectChanges), completedProjects = cleanCompleted(v.completedProjects);
    const unit = v.unit, effects = cleanQuoteEffects(v.effects);
    if (!projectChanges || !completedProjects || !unit || !assets(unit.cost) || !assets(unit.reward) || !['authorityGained', 'authorityOffered', 'progressGained'].every(key => num(unit[key])) || effects === undefined) return null;
    return { unit: { cost: assets(unit.cost), reward: assets(unit.reward), authorityGained: unit.authorityGained, authorityOffered: unit.authorityOffered, progressGained: unit.progressGained }, effects, kind, targetId, quantity, ...(kind === 'policy' ? { enabled } : {}), token: v.token, cost: assets(v.cost), reward: assets(v.reward), offeredReward: assets(v.offeredReward), authorityGained: v.authorityGained, authorityOffered: v.authorityOffered, projectChanges, completedProjects };
  }
  function cleanHistory(v) {
    if (!v || !id(v.id) || !Object.hasOwn(GROUPS, v.kind) || !id(v.targetId) || !id(v.successionId) || !str(v.name, 160) || !time(v.at) || !day(v.day) || !num(v.authorityGained) || !num(v.authorityOffered) || v.authorityGained > v.authorityOffered || !assets(v.cost) || !assets(v.reward) || !assets(v.offeredReward)) return null;
    const modern = v.contractVersion === 2;
    if (!modern && (v.contractVersion !== undefined && v.contractVersion !== 1 || v.kind === 'project')) return null;
    if (modern && (!num(v.quantity, 1, 100) || ['policy', 'decree'].includes(v.kind) && v.quantity !== 1 || v.kind === 'policy' && typeof v.enabled !== 'boolean' || v.kind !== 'policy' && v.enabled !== undefined)) return null;
    const projectChanges = modern ? cleanChanges(v.projectChanges) : [], completedProjects = modern ? cleanCompleted(v.completedProjects) : [];
    const proclamation = v.proclamation == null ? null : cleanProclamation(v.proclamation);
    if (!projectChanges || !completedProjects || v.kind === 'decree' && (!proclamation || proclamation.id !== v.id || proclamation.templateId !== v.targetId || proclamation.day !== v.day) || v.kind !== 'decree' && proclamation) return null;
    return { id: v.id, kind: v.kind, targetId: v.targetId, successionId: v.successionId, name: v.name, at: v.at, day: v.day, cost: assets(v.cost), reward: assets(v.reward), offeredReward: assets(v.offeredReward), authorityGained: v.authorityGained, authorityOffered: v.authorityOffered, contractVersion: modern ? 2 : 1, quantity: modern ? v.quantity : 1, ...(modern && v.kind === 'policy' ? { enabled: v.enabled } : {}), projectChanges, completedProjects, ...(proclamation ? { proclamation } : {}) };
  }
  function cleanData(v) {
    if (!v || v.version !== 2 || typeof v.available !== 'boolean' || !reason(v.reason) || !time(v.serverNow) || !num(v.revision) || !num(v.quantity, 1, 100) || !day(v.calendar?.day) || !time(v.calendar?.nextResetAt) || v.calendar.resetHour !== 5 || v.calendar.timeZone !== 'Asia/Tokyo') return null;
    const resources = assets(v.resources ?? (v.available ? null : {}), 100000000), r = v.authority;
    if (!resources || !r || !num(r.points) || !num(r.level, 1) || r.totalLevels !== null || r.cap !== null || !str(r.name, 100) || !num(r.levelStart) || r.points < r.levelStart || r.nextLevelAt != null && (!num(r.nextLevelAt, 1) || r.nextLevelAt <= r.levelStart || r.points >= r.nextLevelAt)) return null;
    let holder = null;
    if (v.holder != null) {
      const h = v.holder;
      if (!id(h.id) || !str(h.name, 160) || !id(h.successionId) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'cloistered-emperor' ? '法皇' : '上皇')) return null;
      holder = { id: h.id, name: h.name, title: h.title, kind: h.kind, successionId: h.successionId };
    }
    if (v.available && !holder || !Array.isArray(v.activePolicies) || v.activePolicies.length > 64 || v.activePolicies.some(p => !id(p)) || new Set(v.activePolicies).size !== v.activePolicies.length) return null;
    const stats = v.stats ?? {}, statKeys = ['actions', 'duties', 'decrees', 'investments', 'policyChanges'];
    if (!object(stats) || Object.keys(stats).some(k => !statKeys.includes(k) || !num(stats[k]))) return null;
    const lists = {};
    for (const [kind, key] of Object.entries(GROUPS)) {
      if (!Array.isArray(v[key]) || v[key].length > 64) return null;
      const values = [];
      for (const i of v[key]) {
        const flag = { policy: 'canSelect', duty: 'canComplete', decree: 'canIssue', project: 'canInvest' }[kind];
        if (!i || !id(i.id) || !str(i.name, 160) || !str(i.effect) || !reason(i.reason) || typeof i[flag] !== 'boolean' || kind !== 'decree' && !str(i.description) || kind === 'decree' && !str(i.text, 1200) || i.category !== undefined && !id(i.category)) return null;
        if (kind === 'policy' && (typeof i.selected !== 'boolean' || i.selected !== v.activePolicies.includes(i.id))) return null;
        if (kind === 'project' && (!num(i.level) || !num(i.progress) || !num(i.requiredProgress, 1) || i.progress >= i.requiredProgress || i.maxLevel !== null)) return null;
        const quote = i.quote == null && !i[flag] ? null : cleanQuote(i.quote, kind, i.id, ['duty', 'project'].includes(kind) ? v.quantity : 1, kind === 'policy' ? !i.selected : undefined);
        if (!quote && (i.quote != null || i[flag])) return null;
        values.push({ id: i.id, name: i.name, effect: i.effect, reason: i.reason || null, category: i.category || 'administration', [flag]: i[flag], quote, ...(kind === 'policy' ? { selected: i.selected } : {}), ...(kind === 'project' ? { level: i.level, progress: i.progress, requiredProgress: i.requiredProgress, maxLevel: null } : {}), ...(kind === 'decree' ? { text: i.text } : { description: i.description }) });
      }
      if (new Set(values.map(i => i.id)).size !== values.length) return null;
      lists[key] = values;
    }
    if (v.activePolicies.some(p => !lists.policies.some(i => i.id === p)) || !Array.isArray(v.history) || v.history.length > 30 || !Array.isArray(v.proclamations) || v.proclamations.length > 20) return null;
    const history = v.history.map(cleanHistory), proclamations = v.proclamations.map(cleanProclamation);
    if (history.some(i => !i) || proclamations.some(i => !i) || new Set(history.map(i => i.id)).size !== history.length || new Set(proclamations.map(i => i.actorId + ':' + i.id)).size !== proclamations.length) return null;
    if (!v.available && (history.length || Object.values(resources).some(Boolean) || Object.keys(stats).length || lists.policies.some(i => i.canSelect) || lists.duties.some(i => i.canComplete) || lists.decrees.some(i => i.canIssue) || lists.projects.some(i => i.canInvest))) return null;
    return { version: 2, available: v.available, reason: v.reason || null, holder, serverNow: v.serverNow, calendar: { day: v.calendar.day, nextResetAt: v.calendar.nextResetAt, resetHour: 5, timeZone: 'Asia/Tokyo' }, revision: v.revision, quantity: v.quantity, resources, authority: { points: r.points, level: r.level, name: r.name, levelStart: r.levelStart, nextLevelAt: r.nextLevelAt ?? null, totalLevels: null, cap: null }, activePolicies: [...v.activePolicies], stats: { ...stats }, ...lists, history, proclamations };
  }
  function cleanRuleEffects(value) {
    if (!value || !object(value.production) || !['gold', 'rice', 'wood', 'stone'].every(key => num(value.production[key], -100, 1000)) || !num(value.constructionCostPercent, -100, 1000) || !num(value.recruitCostPercent, -100, 1000)) return null;
    return { production: Object.fromEntries(['gold', 'rice', 'wood', 'stone'].map(key => [key, value.production[key]])), constructionCostPercent: value.constructionCostPercent, recruitCostPercent: value.recruitCostPercent };
  }
  function ruleLabels(values) { return Array.isArray(values) && values.length <= 12 && values.every(value => str(value, 240)) ? [...values] : null; }
  function cleanRulePlan(value) {
    const effects = cleanRuleEffects(value?.effects), effectLabels = ruleLabels(value?.effectLabels);
    if (!value || !id(value.id) || !str(value.name, 240) || !object(value.rules) || !RULE_FIELDS.every(key => id(value.rules[key])) || !effects || !effectLabels) return null;
    return { id: value.id, name: value.name, rules: Object.fromEntries(RULE_FIELDS.map(key => [key, value.rules[key]])), effects, effectLabels };
  }
  function cleanRuleReceipt(value) {
    const effectLabels = ruleLabels(value?.effectLabels);
    if (!value || value.kind !== 'world-rule' || !id(value.id) || !id(value.planId) || !str(value.name, 240) || !num(value.revision, 1) || !num(value.effectiveElapsedMs) || !time(value.at) || !id(value.actorId) || !id(value.successionId) || !str(value.actorName, 160) || !['上皇', '法皇'].includes(value.actorTitle) || !effectLabels) return null;
    return { id: value.id, kind: 'world-rule', planId: value.planId, name: value.name, revision: value.revision, effectiveElapsedMs: value.effectiveElapsedMs, at: value.at, actorId: value.actorId, successionId: value.successionId, actorName: value.actorName, actorTitle: value.actorTitle, effectLabels };
  }
  function cleanWorldRules(value) {
    if (!value || value.version !== 1 || typeof value.available !== 'boolean' || !reason(value.reason) || !num(value.revision) || !time(value.serverNow) || !RULE_GOALS.includes(value.goal) || value.scope !== 'all-bases' || !str(value.scopeLabel, 100)) return null;
    let holder = null;
    if (value.holder != null) {
      const h = value.holder;
      if (!id(h.id) || !id(h.successionId) || !str(h.name, 160) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'cloistered-emperor' ? '法皇' : '上皇')) return null;
      holder = { id: h.id, name: h.name, title: h.title, kind: h.kind, successionId: h.successionId };
    }
    const a = value.analysis, percentKeys = ['foodShortagePercent', 'materialShortagePercent', 'developmentPercent'];
    if (value.available && !holder || !a || !['baseCount', 'observedPlayers', 'observedBases'].every(key => num(a[key])) || !percentKeys.every(key => num(a[key], 0, 100)) || !str(a.summary, 1200)) return null;
    const analysis = { ...Object.fromEntries(['baseCount', 'observedPlayers', 'observedBases', ...percentKeys].map(key => [key, a[key]])), summary: a.summary };
    if (!Array.isArray(value.goals) || value.goals.length !== RULE_GOALS.length || value.goals.some(g => !g || !RULE_GOALS.includes(g.id) || !str(g.name, 100) || !str(g.description)) || new Set(value.goals.map(g => g.id)).size !== value.goals.length) return null;
    if (!Array.isArray(value.categories) || value.categories.length !== 3) return null;
    const categories = value.categories.map(c => {
      if (!c || !RULE_FIELDS.includes(c.id) || !str(c.name, 100) || !Array.isArray(c.options) || !c.options.length || c.options.length > 16 || c.options.some(o => !o || !id(o.id) || !str(o.name, 100) || !str(o.description)) || new Set(c.options.map(o => o.id)).size !== c.options.length) return null;
      return { id: c.id, name: c.name, options: c.options.map(o => ({ id: o.id, name: o.name, description: o.description })) };
    });
    if (categories.some(c => !c) || new Set(categories.map(c => c.id)).size !== 3 || !Array.isArray(value.plans) || !value.plans.length || value.plans.length > 64) return null;
    const plans = value.plans.map(p => {
      const base = cleanRulePlan(p);
      if (!base || typeof p.canAdopt !== 'boolean' || !reason(p.reason) || value.available && !token(p.token) || !value.available && (p.canAdopt || p.token !== '') || p.id !== 'neutral' && !RULE_FIELDS.every(key => categories.find(c => c.id === key).options.some(o => o.id === p.rules[key]))) return null;
      return { ...base, canAdopt: p.canAdopt, reason: p.reason || null, token: p.token };
    });
    if (plans.some(p => !p) || new Set(plans.map(p => p.id)).size !== plans.length || !plans.some(p => p.id === 'neutral')) return null;
    const current = cleanRulePlan(value.current), meta = value.current;
    if (!current || !plans.some(p => p.id === current.id) || meta.revision !== value.revision || !num(meta.effectiveElapsedMs) || !time(meta.adoptedAt) || typeof meta.actorName !== 'string' || meta.actorName.length > 160 || !['', '上皇', '法皇'].includes(meta.actorTitle) || meta.revision > 0 && (!meta.actorName || !meta.actorTitle)) return null;
    if (!Array.isArray(value.proposals) || value.proposals.length > 3 || value.proposals.some(p => !p || !plans.some(plan => plan.id === p.planId) || !Number.isFinite(p.score) || Math.abs(p.score) > 1000000 || !Array.isArray(p.reasons) || !p.reasons.length || p.reasons.length > 8 || p.reasons.some(text => !str(text))) || new Set(value.proposals.map(p => p.planId)).size !== value.proposals.length) return null;
    if (!Array.isArray(value.history) || value.history.length > 20) return null;
    const history = value.history.map(cleanRuleReceipt);
    if (history.some(r => !r) || new Set(history.map(r => r.revision)).size !== history.length) return null;
    return { version: 1, available: value.available, reason: value.reason || null, holder, revision: value.revision, serverNow: value.serverNow, goal: value.goal, scope: 'all-bases', scopeLabel: value.scopeLabel, analysis, goals: value.goals.map(g => ({ id: g.id, name: g.name, description: g.description })), categories, plans, current: { ...current, revision: meta.revision, effectiveElapsedMs: meta.effectiveElapsedMs, adoptedAt: meta.adoptedAt, actorName: meta.actorName, actorTitle: meta.actorTitle }, proposals: value.proposals.map(p => ({ planId: p.planId, score: p.score, reasons: [...p.reasons] })), history };
  }
  const pendingKey = owner => 'sengoku-insei-pending-v1:' + encodeURIComponent(owner);
  const rulePendingKey = owner => 'sengoku-insei-rules-pending-v1:' + encodeURIComponent(owner);
  function cleanRulePending(v) {
    if (!v || v.contractVersion !== 1 || !id(v.planId) || !token(v.quoteToken) || !num(v.expectedRulesRevision) || !id(v.successionId) || !id(v.requestId) || v.confirmed !== true) return null;
    return { contractVersion: 1, planId: v.planId, quoteToken: v.quoteToken, expectedRulesRevision: v.expectedRulesRevision, successionId: v.successionId, requestId: v.requestId, confirmed: true };
  }
  function cleanPending(v) {
    if (!v || !Object.hasOwn(GROUPS, v.kind) || !id(v.targetId) || !num(v.governanceRevision) || !id(v.requestId) || !id(v.successionId) || v.confirmed !== true) return null;
    const common = { kind: v.kind, targetId: v.targetId, governanceRevision: v.governanceRevision, requestId: v.requestId, successionId: v.successionId, confirmed: true };
    if (v.contractVersion === undefined) return v.kind !== 'project' && day(v.day) ? { ...common, day: v.day } : null;
    if (v.contractVersion !== 2 || !num(v.quantity, 1, 100) || ['policy', 'decree'].includes(v.kind) && v.quantity !== 1 || !token(v.quoteToken) || v.kind === 'policy' && typeof v.enabled !== 'boolean' || v.kind !== 'policy' && v.enabled !== undefined) return null;
    return { ...common, contractVersion: 2, quantity: v.quantity, quoteToken: v.quoteToken, ...(v.kind === 'policy' ? { enabled: v.enabled } : {}) };
  }
  const context = () => global.SengokuBridge?.getExpansionAccess?.() || global.SengokuSocial?.getExpansionContext?.() || {};
  const stampOf = c => JSON.stringify([c.playerId || '', c.epoch ?? null, c.accountEpoch ?? null, c.privilegeEpoch ?? null, Boolean(c.user), Boolean(c.pending), Boolean(c.banned), Boolean(c.user?.isBanned)]);
  const allowed = c => id(c.playerId) && c.user && c.user.id === c.playerId && !c.pending && !c.banned && !c.user.isBanned;
  const writable = c => allowed(c) && c.writable !== false && c.gameWritable !== false && c.connected !== false;
  const clockLabel = v => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(v));
  const amountLabel = (v, empty = 'なし') => Object.entries(ASSETS).filter(([k]) => v?.[k] > 0).map(([k, name]) => name + ' ' + format(v[k])).join('・') || empty;
  const assetsMarkup = (v, cls = '', empty = 'なし') => {
    const values = Object.entries(ASSETS).filter(([k]) => v?.[k] > 0);
    return values.length ? `<span class="insei-assets ${cls}">${values.map(([k, name]) => `<span class="insei-asset insei-asset-${k}"><span>${name}</span><b>${format(v[k])}</b></span>`).join('')}</span>` : `<span class="insei-muted">${esc(empty)}</span>`;
  };
  let dialog = null, focus = null, data = null, busy = false, loading = false, error = '', message = '', confirmation = null, pending = null, identityKey = '', ownerId = '', generation = 0, readSequence = 0, tab = 'duties', timer = null, quoteTimer = null, lastWritable = null, quantityDraft = '1', decreeView = 'catalog';
  let filters = {}, opened = new Map(), returnTo = null, renderedView = '';
  let worldRules = null, rulesPending = null, rulesLoading = false, rulesError = '', rulesReadSequence = 0, rulesGoal = 'balanced', rulesPage = 1;
  let rulesDraft = { economy: 'balanced', works: 'standard', military: 'regular' };
  function readPending(owner) { try { return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function readRulePending(owner) { try { return cleanRulePending(JSON.parse(global.localStorage?.getItem(rulePendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function cancelQuoteTimer() { if (quoteTimer != null) { global.clearTimeout?.(quoteTimer); quoteTimer = null; } }
  function identity() {
    const c = context(), stamp = stampOf(c);
    if (stamp !== identityKey) {
      identityKey = stamp; ownerId = String(c.playerId || ''); generation++; readSequence++; data = null; busy = false; loading = false; error = ''; message = ''; confirmation = null; tab = 'duties'; quantityDraft = '1'; decreeView = 'catalog'; filters = {}; opened = new Map(); returnTo = null; cancelQuoteTimer(); pending = allowed(c) ? readPending(ownerId) : null;
      worldRules = null; rulesPending = allowed(c) ? readRulePending(ownerId) : null; rulesLoading = false; rulesError = ''; rulesReadSequence++; rulesGoal = 'balanced'; rulesPage = 1; rulesDraft = { economy: 'balanced', works: 'standard', military: 'regular' };
      if (dialog) close();
    }
    return c;
  }
  const isCurrent = (stamp, gen) => { const c = identity(); return allowed(c) && stamp === identityKey && gen === generation; };
  const quantity = () => /^\d{1,3}$/.test(quantityDraft) && num(Number(quantityDraft), 1, 100) ? Number(quantityDraft) : null;
  const entryFor = (kind, targetId) => data?.[GROUPS[kind]]?.find(i => i.id === targetId);
  const eligible = (kind, item) => Boolean(item?.quote && ({ policy: item.canSelect, duty: item.canComplete, decree: item.canIssue, project: item.canInvest })[kind]);
  const canAct = () => Boolean(writable(context()) && data?.available && data.holder?.id === ownerId && !busy && !loading && !rulesLoading && !pending && !rulesPending && quantity() === data.quantity);
  const canRuleAct = () => Boolean(writable(context()) && worldRules?.available && worldRules.goal === rulesGoal && worldRules.holder?.id === ownerId && data?.available && data.holder?.successionId === worldRules.holder.successionId && !busy && !loading && !rulesLoading && !pending && !rulesPending);
  const prefs = () => filters[tab] || (filters[tab] = { query: '', category: 'all', state: 'all', page: 1 });
  const detail = key => opened.get(key) ? ' open' : '';
  function clearPending(record) {
    const stored = readPending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(pendingKey(ownerId)); } catch (_) {}
    pending = null;
  }
  function clearRulePending(record) {
    const stored = readRulePending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(rulePendingKey(ownerId)); } catch (_) {}
    rulesPending = null;
  }
  function projectLabel(projectId) { return data?.projects.find(p => p.id === projectId)?.name || projectId; }
  function changesMarkup(changes) {
    return changes.map(p => `<p class="insei-project-effect">${esc(projectLabel(p.id))}：進捗 +${format(p.progressGained)}${p.levelsGained ? ` · Lv.${format(p.fromLevel)} → Lv.${format(p.level)}` : ''}<br><small>実行後 ${format(p.progress)} / ${format(p.requiredProgress)}</small></p>`).join('');
  }
  function quoteEffectsMarkup(q, confirmationView) {
    if (!q.effects) return '';
    const e = q.effects, percent = value => format(value / 100) + '%';
    const values = [...(e.authorityBps ? ['院威 +' + percent(e.authorityBps)] : []), ...(e.progressBps ? ['事業進捗 +' + percent(e.progressBps)] : []), ...Object.entries(ASSETS).filter(([key]) => e.rewardBps[key] > 0).map(([key, name]) => name + 'の返礼 +' + percent(e.rewardBps[key]))];
    const names = [...e.matchedPolicies.map(pid => data.policies.find(p => p.id === pid)?.name || pid), ...e.matchedProjects.map(pid => projectLabel(pid))];
    const body = `<p>反映中：${esc(values.join('・') || '追加の相乗効果なし')}</p>${names.length ? `<p>組み合わせ：${esc(names.join('・'))}</p>` : ''}<p>施策の維持費（1回）：${esc(amountLabel(e.maintenanceCost, '費用なし'))}。表示した合計費用に含みます。</p>${q.quantity > 1 ? `<p>1回分の費用：${esc(amountLabel(q.unit.cost, '費用なし'))}<br>1回分の返礼：${esc(amountLabel(q.unit.reward, '資源の加算なし'))} · 院威 +${format(q.unit.authorityGained)}</p>` : ''}`;
    const key = 'quote-' + q.kind + '-' + q.targetId;
    return confirmationView ? `<div class="insei-quote-effects">${body}</div>` : `<details class="insei-card-details insei-quote-effects" data-insei-detail="${key}"${detail(key)}><summary>費用の内訳と相乗効果</summary>${body}</details>`;
  }
  function quoteMarkup(q, { confirmationView = false } = {}) {
    if (!q) return '';
    const reduced = Object.keys(q.offeredReward).some(key => q.offeredReward[key] > (q.reward[key] || 0));
    return `<div class="${confirmationView ? 'insei-reviewed-effects' : 'insei-action-total'}" data-quote-quantity="${q.quantity}"><p><strong>${q.quantity > 1 ? format(q.quantity) + '回分の合計' : '今回の費用・効果'}</strong></p><p>費用：${esc(amountLabel(q.cost, '費用なし'))}</p><p>受取予定：${esc(amountLabel(q.reward, '資源の加算なし'))}${q.authorityGained ? ` · 院威 +${format(q.authorityGained)}` : ''}</p>${reduced ? `<p class="insei-muted">所持上限を考慮した受取予定です。返礼総額：${esc(amountLabel(q.offeredReward))}。実行時の所持資源により、実際の加算額が変わる場合があります。</p>` : ''}${changesMarkup(q.projectChanges)}${quoteEffectsMarkup(q, confirmationView)}</div>`;
  }
  function pageControls(count, page) {
    const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
    return pages > 1 ? `<nav class="insei-pagination" aria-label="一覧のページ"><button id="insei-page-prev" class="button" data-insei="page" data-delta="-1" ${page <= 1 ? 'disabled' : ''}>前の${PAGE_SIZE}件</button><span>${page} / ${pages}</span><button id="insei-page-next" class="button" data-insei="page" data-delta="1" ${page >= pages ? 'disabled' : ''}>次の${PAGE_SIZE}件</button></nav>` : '';
  }
  function toolbarMarkup() {
    const p = prefs(), publicList = tab === 'decrees' && (decreeView === 'public' || !data.available), rows = publicList ? data.proclamations.map(i => ({ ...i, category: data.decrees.find(d => d.id === i.templateId)?.category || 'administration' })) : data[tab] || [], history = tab === 'history';
    const categories = history ? Object.entries(GROUPS).map(([key, group]) => [key, TABS.find(t => t[0] === group)?.[1] || key]) : [...new Set(rows.map(i => i.category))].map(key => [key, CATEGORIES[key] || 'その他']);
    const states = [['all', 'すべて'], ...(history || publicList || !data.available ? [] : [['available', '実行できるもの']]), ...(tab === 'policies' ? [['active', '施行中'], ['inactive', '停止中']] : []), ...(tab === 'projects' ? [['grown', '育成済み']] : [])];
    return `<div class="insei-toolbar" data-stable-key="toolbar-${tab}"><label for="insei-search">名称・内容を検索<input id="insei-search" type="search" maxlength="80" autocomplete="off" data-insei-input="search" value="${esc(p.query)}" placeholder="${history ? '政務や事業の名前' : '名前・効果で探す'}"></label><label for="insei-category">分類<select id="insei-category" data-insei-input="category"><option value="all">すべての分類</option>${categories.map(([key, name]) => `<option value="${esc(key)}" ${p.category === key ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label><label for="insei-filter">表示<select id="insei-filter" data-insei-input="state">${states.map(([key, name]) => `<option value="${key}" ${p.state === key ? 'selected' : ''}>${name}</option>`).join('')}</select></label></div>`;
  }
  function quantityMarkup() {
    if (!data.available || !['duties', 'projects'].includes(tab)) return '';
    const invalid = quantity() === null, stale = !invalid && (loading || data.quantity !== quantity());
    return `<div class="insei-quantity"><label for="insei-quantity">まとめて行う回数<input id="insei-quantity" type="number" min="1" max="100" step="1" inputmode="numeric" data-insei-input="quantity" value="${esc(quantityDraft)}" aria-describedby="insei-quantity-help"></label>${[1, 10, 100].map(n => `<button class="button" data-insei="quantity" data-quantity="${n}" ${busy ? 'disabled' : ''}>${n}回</button>`).join('')}</div><p id="insei-quantity-help" class="insei-quantity-help ${invalid ? 'insei-quantity-error' : ''}" role="status">${invalid ? '1〜100の整数で指定してください。' : stale ? 'この回数の費用と効果を確認しています。' : `${data.quantity}回分の費用と効果を表示中。1取引の単価・相乗効果は開始時点で決まり、成長した事業の効果は次の取引から反映されます。`}</p>`;
  }
  function cardMarkup(kind, i) {
    const action = kind === 'policy' ? i.selected ? '施策を停止する' : '施策を施行する' : kind === 'project' ? '投資内容を確認' : kind === 'decree' ? '文面を確認' : '政務の内容を確認';
    const key = kind + '-' + i.id, q = i.quote;
    const project = kind === 'project' ? `<div class="insei-project-state"><strong>Lv.${format(i.level)}</strong><span>進捗 ${format(i.progress)} / ${format(i.requiredProgress)}</span></div><progress value="${i.progress}" max="${i.requiredProgress}" aria-label="${esc(i.name)}の進捗"></progress>` : '';
    return `<article class="insei-card ${i.selected ? 'is-selected' : ''}" data-stable-key="${key}" data-insei-card="${key}"><div class="insei-card-title"><h3>${esc(i.name)}</h3>${kind === 'policy' ? `<span class="insei-badge">${i.selected ? '施行中' : '停止中'}</span>` : `<span class="insei-badge">${esc(CATEGORIES[i.category] || '院政')}</span>`}</div>${project}<details class="insei-card-details" data-insei-detail="${key}"${detail(key)}><summary>${kind === 'decree' ? '院宣の全文と効果' : '内容と相乗効果'}</summary>${kind === 'decree' ? `<blockquote>${esc(i.text)}</blockquote>` : `<p>${esc(i.description)}</p>`}<p>${esc(i.effect)}</p></details>${data.available ? quoteMarkup(q) + `<div class="insei-card-footer">${i.reason ? `<p class="insei-muted">${esc(i.reason)}</p>` : ''}<button id="insei-action-${key}" class="button ${eligible(kind, i) ? 'gold' : ''}" data-insei="prepare" data-kind="${kind}" data-target="${esc(i.id)}" ${!canAct() || !eligible(kind, i) ? 'disabled' : ''}>${action}</button></div>` : ''}</article>`;
  }
  function proclamationMarkup(rows) {
    return rows.length ? `<ol class="insei-proclamations">${rows.map(i => `<li data-stable-key="proclamation-${i.actorId}-${i.id}"><div class="insei-proclamation-head"><span class="insei-seal insei-seal-small" aria-hidden="true">院</span><div><h3>${esc(i.title)}</h3><p>${esc(i.actorTitle)}・${esc(i.actorName)} <time datetime="${new Date(i.at).toISOString()}">${esc(clockLabel(i.at))}（日本時間）</time></p></div></div><details class="insei-card-details" data-insei-detail="public-${i.actorId}-${i.id}"${detail('public-' + i.actorId + '-' + i.id)}><summary>院宣の全文を読む</summary><blockquote>${esc(i.text)}</blockquote></details></li>`).join('')}</ol>` : '<div class="insei-empty"><h3>院宣はまだありません</h3><p>発布された院宣は、接続中のすべての領主がここで閲覧できます。</p></div>';
  }
  function historyMarkup(rows) {
    return rows.length ? `<ol class="insei-history">${rows.map(i => `<li data-stable-key="history-${i.id}"><div><strong>${esc(i.name)}${i.quantity > 1 ? ' ×' + format(i.quantity) : ''}${i.kind === 'policy' && i.contractVersion === 2 ? i.enabled ? '・施行' : '・停止' : ''}</strong><time datetime="${new Date(i.at).toISOString()}">${esc(clockLabel(i.at))}（日本時間）</time></div><details data-insei-detail="history-${i.id}"${detail('history-' + i.id)}><summary>費用と実行結果</summary><p>費用：${esc(amountLabel(i.cost, '費用なし'))}</p><p>受取：${esc(amountLabel(i.reward, '資源の加算なし'))}${i.authorityGained ? '・院威 +' + format(i.authorityGained) : ''}</p>${changesMarkup(i.projectChanges)}${i.proclamation ? `<blockquote>${esc(i.proclamation.text)}</blockquote>` : ''}</details></li>`).join('')}</ol>` : '<div class="insei-empty"><h3>該当する記録はありません</h3><p>政務・施策・事業への投資・院宣の発布がここに残ります。</p></div>';
  }
  function resultsMarkup() {
    const p = prefs(), publicList = tab === 'decrees' && (decreeView === 'public' || !data.available), history = tab === 'history';
    const kind = Object.keys(GROUPS).find(key => GROUPS[key] === tab), rows = publicList ? data.proclamations : data[tab] || [];
    const query = p.query.trim().toLocaleLowerCase('ja-JP');
    const filtered = rows.filter(i => (!query || [i.name, i.title, i.description, i.effect, i.text, i.actorName].filter(Boolean).join(' ').toLocaleLowerCase('ja-JP').includes(query)) && (p.category === 'all' || (history ? i.kind : publicList ? data.decrees.find(d => d.id === i.templateId)?.category || 'administration' : i.category) === p.category) && (p.state === 'all' || p.state === 'available' && eligible(kind, i) || p.state === 'active' && i.selected || p.state === 'inactive' && !i.selected || p.state === 'grown' && i.level > 0));
    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)); p.page = Math.max(1, Math.min(p.page, pages));
    const visible = filtered.slice((p.page - 1) * PAGE_SIZE, p.page * PAGE_SIZE);
    const content = publicList ? proclamationMarkup(visible) : history ? historyMarkup(visible) : visible.length ? `<div class="insei-grid">${visible.map(i => cardMarkup(kind, i)).join('')}</div>` : '<div class="insei-empty"><h3>条件に合う項目はありません</h3><p>検索や表示条件を変えると、ほかの項目を確認できます。</p></div>';
    return `<div class="insei-catalog-count"><p class="insei-result-count" role="status"><strong>${filtered.length}</strong> / ${rows.length}件 · ${p.page} / ${pages}頁</p><button class="button" data-insei="reset-filter">条件を戻す</button></div>${content}${pageControls(filtered.length, p.page)}`;
  }
  const ruleRows = effects => [
    ...['gold', 'rice', 'wood', 'stone'].map(key => [ASSETS[key] + '生産', effects.production[key], false]),
    ['普請・研究費', effects.constructionCostPercent, true], ['募兵費', effects.recruitCostPercent, true]
  ];
  const signedPercent = value => value === 0 ? '通常どおり' : (value > 0 ? '+' : '−') + format(Math.abs(value)) + '%';
  function ruleEffectsMarkup(effects) {
    return `<dl class="insei-rule-effects">${ruleRows(effects).map(([name, value, cost]) => `<div><dt>${name}</dt><dd class="${value === 0 ? '' : (cost ? value < 0 : value > 0) ? 'is-benefit' : 'is-tradeoff'}">${signedPercent(value)}</dd></div>`).join('')}</dl>`;
  }
  function ruleComparisonMarkup(before, after) {
    const old = ruleRows(before), next = ruleRows(after);
    return `<table class="insei-rule-comparison"><caption>全拠点に適用する効果の変更</caption><thead><tr><th scope="col">対象</th><th scope="col">現在</th><th scope="col">変更後</th></tr></thead><tbody>${next.map(([name, value, cost], index) => `<tr><th scope="row">${name}</th><td>${signedPercent(old[index][1])}</td><td class="${value === old[index][1] ? '' : (cost ? value < old[index][1] : value > old[index][1]) ? 'is-benefit' : 'is-tradeoff'}">${signedPercent(value)}${value !== old[index][1] ? `<small>${value > old[index][1] ? '+' : '−'}${format(Math.abs(value - old[index][1]))}ポイント</small>` : '<small>変更なし</small>'}</td></tr>`).join('')}</tbody></table>`;
  }
  function ruleActionMarkup(plan, source) {
    if (!worldRules.available) return '';
    return `<button id="insei-rule-${source}-${esc(plan.id)}" class="button gold" data-insei="rule-prepare" data-plan="${esc(plan.id)}" ${!canRuleAct() || !plan.canAdopt ? 'disabled' : ''}>${plan.id === worldRules.current.id ? '現在の天下令' : 'この案を確認'}</button>${plan.reason ? `<p class="insei-muted">${esc(plan.reason)}</p>` : ''}`;
  }
  function ruleHistoryMarkup() {
    const total = worldRules.history.length, pages = Math.max(1, Math.ceil(total / PAGE_SIZE)); rulesPage = Math.max(1, Math.min(rulesPage, pages));
    return `<details class="insei-rule-history" data-insei-detail="rule-history"${detail('rule-history')}><summary>天下令の公開履歴 ${total}件</summary>${total ? `<ol class="insei-history">${worldRules.history.slice((rulesPage - 1) * PAGE_SIZE, rulesPage * PAGE_SIZE).map(r => `<li data-stable-key="rule-history-${r.revision}"><strong>第${format(r.revision)}次 · ${esc(r.name)}</strong><p>${esc(r.actorTitle)}・${esc(r.actorName)} <time datetime="${new Date(r.at).toISOString()}">${esc(clockLabel(r.at))}（日本時間）</time></p><p>${esc(r.effectLabels.join('・'))}</p></li>`).join('')}</ol>` : '<p>天下令の変更はまだありません。</p>'}${pages > 1 ? `<nav class="insei-pagination" aria-label="天下令の履歴ページ"><button class="button" data-insei="rules-page" data-delta="-1" ${rulesPage <= 1 ? 'disabled' : ''}>前の6件</button><span>${rulesPage} / ${pages}</span><button class="button" data-insei="rules-page" data-delta="1" ${rulesPage >= pages ? 'disabled' : ''}>次の6件</button></nav>` : ''}</details>`;
  }
  function rulesMarkup() {
    let content = `<p class="insei-intro">院政AIが諸国の状況を集計し、目標に合う天下令を提案します。生産・普請・研究・募兵のルールを、全領主の全拠点へ反映できます。</p>${rulesError ? `<p class="insei-status is-error" role="alert">${esc(rulesError)}</p>` : ''}`;
    if (!worldRules) return content + `<div class="insei-empty"><h3>${rulesLoading ? '諸国の状況を確認しています' : '天下令を確認する'}</h3><p>現在の天下令と、状況に応じた三つの提案を読み込みます。</p><button class="button gold" data-insei="rules-reload" ${rulesLoading || busy ? 'disabled' : ''}>${rulesLoading ? '確認中…' : '天下令を読み込む'}</button></div>`;
    const current = worldRules.current, selected = worldRules.plans.find(p => RULE_FIELDS.every(key => p.rules[key] === rulesDraft[key])), neutral = worldRules.plans.find(p => p.id === 'neutral');
    content += `${!worldRules.available ? `<p class="insei-readonly">${esc(worldRules.reason || '現在の上皇・法皇が天下令を決定します。')}</p>` : ''}<section class="insei-rule-current" data-stable-key="rule-current"><div class="insei-card-title"><h3>現在の天下令</h3><span class="insei-badge">${esc(worldRules.scopeLabel)}</span></div><p><strong>${esc(current.name)}</strong></p>${ruleEffectsMarkup(current.effects)}<p class="insei-muted">${current.revision ? `第${format(current.revision)}次 · ${esc(current.actorTitle)}・${esc(current.actorName)}が${esc(clockLabel(current.adoptedAt))}（日本時間）に決定` : '天下令による補正はありません。'}</p><p class="insei-muted">新たな決定は、共通時計が施行時刻を過ぎたあとの生産と新しい支払いに反映します。時計の停止中は、再開後から反映します。</p></section>`;
    content += `<section class="insei-rule-adviser" data-stable-key="rule-adviser"><h3>状況から提案を受ける</h3><label for="insei-rule-goal">院政AIの目標<select id="insei-rule-goal" data-insei-input="rule-goal">${worldRules.goals.map(g => `<option value="${g.id}" ${rulesGoal === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label><p class="insei-muted">${esc(worldRules.goals.find(g => g.id === rulesGoal)?.description || '')}</p><p class="insei-rule-analysis">${esc(worldRules.analysis.summary)}</p><p class="insei-muted">ゲーム内の状況評価AIが、36通りの効果と負担を比較します。${rulesLoading ? '新しい目標の提案を確認中です。' : ''}</p><div class="insei-rule-proposals">${worldRules.proposals.map((proposal, index) => { const plan = worldRules.plans.find(p => p.id === proposal.planId), key = 'proposal-' + plan.id; return `<article class="insei-card" data-stable-key="${key}"><span class="insei-rule-rank">提案 ${index + 1}</span><h3>${esc(plan.name)}</h3><p>${esc(proposal.reasons[1] || proposal.reasons[0])}</p><details class="insei-card-details" data-insei-detail="${key}"${detail(key)}><summary>提案理由と全効果</summary><ul>${proposal.reasons.map(reason => `<li>${esc(reason)}</li>`).join('')}</ul>${ruleEffectsMarkup(plan.effects)}</details>${ruleActionMarkup(plan, 'proposal')}</article>`; }).join('')}</div></section>`;
    content += `<details class="insei-rule-editor" data-insei-detail="rule-editor"${detail('rule-editor')}><summary>三つの分野を自分で組み合わせる</summary><p class="insei-muted">生産・普請・募兵の方針を選ぶと、組み合わせた効果を確認できます。</p><div class="insei-rule-fields">${worldRules.categories.map(category => { const option = category.options.find(o => o.id === rulesDraft[category.id]); return `<label for="insei-rule-${category.id}">${esc(category.name)}<select id="insei-rule-${category.id}" data-insei-input="rule-${category.id}">${category.options.map(o => `<option value="${esc(o.id)}" ${rulesDraft[category.id] === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select><small>${esc(option?.description || '')}</small></label>`; }).join('')}</div>${selected ? `<div class="insei-rule-custom" data-stable-key="rule-custom"><h3>${esc(selected.name)}</h3>${ruleComparisonMarkup(current.effects, selected.effects)}${ruleActionMarkup(selected, 'custom')}</div>` : ''}</details>`;
    if (neutral) content += `<details class="insei-rule-neutral" data-insei-detail="rule-neutral"${detail('rule-neutral')}><summary>通常のルールに戻す</summary><p>天下令による生産・費用の補正を解除します。これまでの育成と実行済みの記録は保持します。</p>${ruleActionMarkup(neutral, 'neutral')}</details>`;
    return content + ruleHistoryMarkup();
  }
  function ruleConfirmMarkup() {
    const chosen = confirmation, plan = chosen.plan;
    return `<section class="insei-confirm insei-rule-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">この天下令を全拠点へ反映しますか？</h3><p><strong>${esc(plan.name)}</strong></p><p>${esc(chosen.holder.title)}・${esc(chosen.holder.name)}の決定として公開し、<strong>全領主の全拠点</strong>に適用します。一般城・特別拠点・共同御所・支拠点が対象です。</p>${ruleComparisonMarkup(chosen.previous.effects, plan.effects)}<p><strong>採用の資源費用はありません。</strong>同じ日でも改定でき、次の天下令が決まるまで継続します。</p><p>決定後の共通時計の施行時刻から、新しい生産・普請費・研究費・募兵費へ反映します。すでに受け取った資源や支払い済みの普請は変わりません。時計の停止中は再開後から反映します。</p><div class="insei-confirm-actions"><button id="insei-confirm-back" class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button id="insei-confirm-submit" class="button gold" data-insei="confirm" ${!canRuleAct() ? 'disabled' : ''}>採用して全拠点に反映</button></div></section>`;
  }
  function tabContent() {
    if (tab === 'rules') return rulesMarkup();
    const intro = { duties: '政務は同じ日でも何度でも行えます。施策や事業の組み合わせで院威・返礼・事業進捗が変わります。', policies: '施策は複数を同時に施行できます。施行には費用がかかり、停止は無料です。施行中の費用と効果は各行動の見積に含まれます。', projects: '投資すると、その場で恒久事業の進捗が積み上がります。待ち時間はなく、育てた事業が次の政務・院宣・投資を支えます。', decrees: data.available ? '院宣は同じ日でも繰り返し発布できます。一通ごとに文面と費用を確認し、すべての領主へ公開します。' : '上皇・法皇が発布した院宣を閲覧できます。', history: '最近30件の政務・施策・事業・院宣について、実際に増減した資源と院威を確認できます。' };
    const publicList = tab === 'decrees' && (decreeView === 'public' || !data.available);
    return `<p class="insei-intro">${intro[tab] || ''}</p>${tab === 'decrees' && data.available ? `<div class="insei-subtabs" role="group" aria-label="院宣の表示"><button class="button ${!publicList ? 'gold' : ''}" data-insei="decree-view" data-view="catalog" aria-pressed="${!publicList}">発布する</button><button class="button ${publicList ? 'gold' : ''}" data-insei="decree-view" data-view="public" aria-pressed="${publicList}">公開済み ${data.proclamations.length}件</button></div>` : ''}${quantityMarkup()}${toolbarMarkup()}<div class="insei-list-results" data-stable-key="results-${tab}-${publicList ? 'public' : 'catalog'}">${resultsMarkup()}</div>`;
  }
  function synergyMarkup() {
    const active = data.policies.filter(i => i.selected), grown = data.projects.filter(i => i.level > 0);
    return `<details class="insei-synergy" data-insei-detail="synergy"${detail('synergy')}><summary>施行中 ${active.length}施策 · 育成済み ${grown.length}事業 · 相乗効果を確認</summary><p>各行動の見積には現在の施策と事業の効果を反映しています。まとめて行う取引では、開始時の費用・効果を回数分適用し、育成で増えた効果は次の取引から反映します。</p>${active.map(i => `<p><strong>${esc(i.name)}</strong>：${esc(i.effect)}</p>`).join('')}${grown.map(i => `<p><strong>${esc(i.name)} Lv.${format(i.level)}</strong>：${esc(i.effect)}</p>`).join('')}${!active.length && !grown.length ? '<p>施策を組み合わせ、事業を育てることで院政の効果が伸びます。</p>' : ''}</details>`;
  }
  function confirmMarkup() {
    if (!confirmation) return '';
    if (confirmation.kind === 'world-rule') return ruleConfirmMarkup();
    const { kind, item, quote: q } = confirmation;
    const title = kind === 'policy' ? q.enabled ? 'この施策を施行しますか？' : 'この施策を停止しますか？' : kind === 'decree' ? 'この院宣を発布しますか？' : kind === 'project' ? 'この事業へ投資しますか？' : 'この政務を実行しますか？';
    return `<section class="insei-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">${title}</h3><p><strong>${esc(item.name)}${q.quantity > 1 ? ' · ' + format(q.quantity) + '回' : ''}</strong></p>${kind === 'decree' ? `<blockquote>${esc(item.text)}</blockquote><p>${esc(data.holder.title)}・${esc(data.holder.name)}の名で、接続中のすべての領主に公開されます。</p>` : `<p>${esc(item.effect)}</p>`}${kind === 'project' ? `<p>現在 Lv.${format(item.level)} · 進捗 ${format(item.progress)} / ${format(item.requiredProgress)}</p>` : ''}${quoteMarkup(q, { confirmationView: true })}${kind === 'policy' ? `<p>${q.enabled ? 'ほかの施行中の施策を保ったまま追加します。' : 'この施策だけを停止します。停止の費用・返礼・院威の加算はありません。'}</p>` : '<p>表示した合計費用を、実行時に一度だけ支払います。成長した事業の効果は次の取引から適用されます。</p>'}<div class="insei-confirm-actions"><button id="insei-confirm-back" class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button id="insei-confirm-submit" class="button gold" data-insei="confirm" ${!canAct() ? 'disabled' : ''}>${kind === 'policy' ? q.enabled ? '施策を施行する' : '施策を停止する' : kind === 'decree' ? '院宣を発布する' : kind === 'project' ? '投資を実行する' : '政務を実行する'}</button></div></section>`;
  }
  function patchContent(body, html) {
    const old = global.document.activeElement, focused = old && body.contains(old), locator = focused ? old.id : null, selection = focused ? [old.selectionStart, old.selectionEnd, old.selectionDirection] : null, scroll = body.scrollTop;
    if (global.SengokuStableDOM?.patch) global.SengokuStableDOM.patch(body, html, { key: identityKey });
    else { body.innerHTML = html; body.scrollTop = scroll; }
    if (focused && locator) {
      const replacement = body.querySelector('#' + locator);
      if (replacement && global.document.activeElement !== replacement) { replacement.focus?.({ preventScroll: true }); if (typeof selection[0] === 'number') try { replacement.setSelectionRange?.(...selection); } catch (_) {} }
    }
  }
  function render() {
    if (!dialog) return;
    const c = context(), body = dialog.querySelector('.insei-content'), host = dialog, stamp = identityKey;
    const viewKey = () => JSON.stringify([identityKey, tab, decreeView, data?.available ?? null, data?.holder?.successionId ?? null]);
    const key = viewKey();
    if (global.SengokuInteractionGuard?.defer?.(host, render, {
      force: !host.open || renderedView !== key || lastWritable === true && !writable(c),
      current: () => dialog === host && host.open && identityKey === stamp && stampOf(context()) === stamp && viewKey() === key
    })) return;
    for (const node of body.querySelectorAll('details[data-insei-detail]')) opened.set(node.getAttribute('data-insei-detail'), node.open);
    let content = `<p class="insei-status ${error ? 'is-error' : ''}" role="${error ? 'alert' : 'status'}">${esc(error || message || '')}</p>`;
    if (pending) content += `<section class="insei-pending"><p>前の操作の結果が未確認です。同じ操作番号で結果を確認してから、次の政務へ進めます。</p><button class="button gold" data-insei="retry" ${busy || !writable(c) ? 'disabled' : ''}>前の操作の結果を確認</button></section>`;
    if (rulesPending) content += `<section class="insei-pending"><p>天下令の採用結果が未確認です。同じ操作番号で結果を確認してから、次の操作へ進めます。</p><button class="button gold" data-insei="rules-retry" ${busy || !writable(c) ? 'disabled' : ''}>天下令の採用結果を確認</button></section>`;
    if (!writable(c)) content += `<p class="insei-readonly" role="status">${esc(c.reason || '現在は閲覧できます。政務を行うには、この端末の進行権と同期を確認してください。')}</p>`;
    if (!data) content += `<div class="insei-empty"><h3>${loading ? '院政庁を確認しています' : '院政庁を読み込む'}</h3><p>現在の上皇・法皇と、仙洞御所の政務を確認します。</p></div>`;
    else {
      if (!data.available) content += `<p class="insei-readonly" role="status">${esc(data.reason || '院政を行えるのは、現在の上皇・法皇本人だけです。')}</p>`;
      if (data.holder) {
        const r = data.authority, progress = r.nextLevelAt == null ? 100 : Math.min(100, Math.max(0, (r.points - r.levelStart) * 100 / (r.nextLevelAt - r.levelStart)));
        content += `<section class="insei-hero"><div class="insei-heading"><span class="insei-seal" aria-hidden="true">院</span><div><small>仙洞御所・${esc(data.holder.title)}</small><h3>${esc(data.holder.name)}</h3><p>院政Lv.${format(r.level)}・${esc(r.name)}</p></div></div><div class="insei-authority"><div><span>積み重ねた院威</span><strong>${format(r.points)}</strong></div><progress value="${progress}" max="100" aria-label="院威の進行"></progress><small>${r.nextLevelAt == null ? '政務と事業の成果を積み重ねられます。' : '次の段階まで ' + format(r.nextLevelAt - r.points)}</small></div></section>${synergyMarkup()}`;
      } else content += '<div class="insei-empty"><h3>仙洞御所の院政庁</h3><p>上皇・法皇が施策を定め、政務・事業投資・院宣の発布を行う場所です。</p></div>';
      if (data.available) content += `<details class="insei-balance" data-insei-detail="balance"${detail('balance')}><summary>現在の所持資源を確認</summary>${assetsMarkup(data.resources)}</details>`;
      const tabs = data.available ? TABS : TABS.filter(([key]) => key !== 'history');
      if (!tabs.some(([key]) => key === tab)) tab = 'decrees';
      content += `<nav class="insei-tabs" aria-label="院政庁の項目">${tabs.map(([key, name]) => `<button id="insei-tab-${key}" class="button ${tab === key ? 'is-active' : ''}" data-insei="tab" data-tab="${key}" aria-current="${tab === key ? 'page' : 'false'}">${name}</button>`).join('')}</nav>${confirmMarkup()}<section class="insei-tab-content" aria-label="${tabs.find(i => i[0] === tab)?.[1] || ''}">${tabContent()}</section><p class="insei-footnote">日ごとの回数や院威の段階による利用制限はありません。施策・院威・事業・履歴は、上皇から法皇になっても引き継ぎます。</p>`;
    }
    patchContent(body, content);
    const search = body.querySelector('#insei-search'), category = body.querySelector('#insei-category'), filter = body.querySelector('#insei-filter'), qty = body.querySelector('#insei-quantity');
    if (search && search.value !== prefs().query) search.value = prefs().query;
    if (category) category.value = prefs().category;
    if (filter) filter.value = prefs().state;
    if (qty && qty.value !== quantityDraft) qty.value = quantityDraft;
    const goal = body.querySelector('#insei-rule-goal'); if (goal) goal.value = rulesGoal;
    for (const field of RULE_FIELDS) { const input = body.querySelector('#insei-rule-' + field); if (input) input.value = rulesDraft[field]; }
    dialog.querySelector('[data-insei="reload"]').disabled = busy || loading || rulesLoading;
    lastWritable = writable(c); renderedView = key;
  }
  async function request(route, options = { method: 'GET' }) {
    if (global.SengokuBridge?.requestExpansion) return global.SengokuBridge.requestExpansion(route, options);
    if (options.method === 'POST') throw Error('進行の同期を確認してから、政務をやり直してください。');
    if (!global.SengokuSocial?.expansionRequest) throw Error('交流への接続を確認してください。');
    return global.SengokuSocial.expansionRequest(route, options);
  }
  async function load() {
    const c = identity(), requested = quantity(); if (!allowed(c) || busy || requested === null) return false;
    cancelQuoteTimer(); const stamp = identityKey, gen = generation, sequence = ++readSequence; loading = true; confirmation = null; error = ''; render();
    const current = () => isCurrent(stamp, gen) && sequence === readSequence && requested === quantity();
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('資源の同期を確認してから、院政庁を更新してください。'); }
      if (!current()) return false;
      const result = await request('/insei?quantity=' + requested, { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? cleanData(result.insei) : null;
      if (!view || view.quantity !== requested) throw Error('院政庁の情報を確認できませんでした。もう一度更新してください。');
      data = view; if (worldRules?.available && (!view.available || view.holder?.successionId !== worldRules.holder?.successionId)) worldRules = null;
      if (!view.available && tab === 'duties') { tab = 'decrees'; decreeView = 'public'; } return true;
    } catch (e) { if (current()) error = e.message || '院政庁を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === readSequence) { loading = false; render(); } }
  }
  async function loadRules() {
    const c = identity(); if (!allowed(c) || busy) return false;
    const stamp = identityKey, gen = generation, sequence = ++rulesReadSequence, goal = rulesGoal;
    rulesLoading = true; rulesError = ''; confirmation = null; render();
    const current = () => isCurrent(stamp, gen) && sequence === rulesReadSequence && goal === rulesGoal;
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('進行の同期を確認してから、天下令を更新してください。'); }
      if (!current()) return false;
      const result = await request('/insei/rules?goal=' + goal, { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? cleanWorldRules(result.worldRules) : null;
      if (!view || view.goal !== goal) throw Error('天下令の情報を確認できませんでした。もう一度更新してください。');
      if (!worldRules && view.current.id !== 'neutral') rulesDraft = clone(view.current.rules);
      worldRules = view;
      if (data && (data.available !== view.available || data.holder?.successionId !== view.holder?.successionId)) { data = null; await load(); }
      return current();
    } catch (e) { if (current()) rulesError = e.message || '天下令を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === rulesReadSequence) { rulesLoading = false; render(); } }
  }
  async function refreshCurrent() {
    if (tab === 'rules' && quantity() === null) quantityDraft = String(data?.quantity || 1);
    const success = await load();
    return success && tab === 'rules' ? loadRules() : success;
  }
  function setRulesGoal(value) {
    identity(); if (busy || !RULE_GOALS.includes(value)) return false;
    rulesGoal = value; confirmation = null; rulesReadSequence++; rulesLoading = false; render(); void loadRules(); return true;
  }
  function prepareRule(planId, triggerId) {
    identity(); if (!canRuleAct()) return false;
    const plan = worldRules.plans.find(p => p.id === planId); if (!plan?.canAdopt) return false;
    const body = dialog?.querySelector('.insei-content'); returnTo = { id: triggerId || 'insei-rule-custom-' + plan.id, scroll: body?.scrollTop || 0 };
    confirmation = { kind: 'world-rule', plan: clone(plan), previous: clone(worldRules.current), holder: clone(worldRules.holder), revision: worldRules.revision, successionId: worldRules.holder.successionId }; error = ''; rulesError = ''; message = ''; render();
    const title = dialog?.querySelector('#insei-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' }); return true;
  }
  async function executeRule(retry = false) {
    const c = identity(); if (!allowed(c) || !writable(c) || busy || retry && !rulesPending || !retry && (confirmation?.kind !== 'world-rule' || !canRuleAct())) return false;
    const stamp = identityKey, gen = generation; error = ''; message = ''; rulesError = '';
    if (!rulesPending) {
      const chosen = confirmation, plan = worldRules.plans.find(p => p.id === chosen.plan.id);
      if (!plan?.canAdopt || plan.token !== chosen.plan.token || chosen.revision !== worldRules.revision || chosen.successionId !== worldRules.holder?.successionId) { confirmation = null; error = '天下令の内容が更新されました。もう一度案を確認してください。'; render(); return false; }
      try {
        const record = cleanRulePending({ contractVersion: 1, planId: plan.id, quoteToken: plan.token, expectedRulesRevision: chosen.revision, successionId: chosen.successionId, confirmed: true, requestId: global.crypto?.randomUUID?.() });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(rulePendingKey(ownerId), encoded);
        if (global.localStorage.getItem(rulePendingKey(ownerId)) !== encoded) throw Error('天下令の確認情報を保存できません。端末の保存設定を確認してください。');
        rulesPending = record;
      } catch (e) { error = e.message || '天下令の確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(rulesPending); confirmation = null; busy = true; readSequence++; rulesReadSequence++; loading = false; rulesLoading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      const result = await request('/insei/rules/adopt', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanWorldRules(result.worldRules) : null, receipt = cleanRuleReceipt(result?.receipt);
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || !effectiveId || receipt.id !== effectiveId || receipt.planId !== record.planId || receipt.revision !== record.expectedRulesRevision + 1 || receipt.actorId !== ownerId || receipt.successionId !== record.successionId) throw Error('天下令の採用結果を確認できませんでした。同じ操作の結果を確認してください。');
      worldRules = view; clearRulePending(record);
      if (data && (data.available !== view.available || data.holder?.successionId !== view.holder?.successionId)) data = null;
      message = `${receipt.name}${result.idempotent ? 'の採用済み記録を確認しました。' : 'を決定しました。'} 全領主の全拠点へ、施行時刻以後に反映します。`;
      global.SengokuBridge?.playInterfaceSound?.('tap'); refresh = true; return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、天下令の採用結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearRulePending(record); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const oldError = error, oldMessage = message; await load(); if (isCurrent(stamp, gen)) { await loadRules(); if (isCurrent(stamp, gen)) { error = oldError || error; message = oldMessage; render(); } } }
      }
    }
  }
  function setQuantity(value, { immediate = false } = {}) {
    identity(); if (busy || pending || rulesPending) return false;
    quantityDraft = String(value).slice(0, 12); confirmation = null; cancelQuoteTimer(); readSequence++; loading = false; render();
    if (quantity() === null) return false;
    if (data?.quantity === quantity()) return true;
    if (immediate || !global.setTimeout) void load();
    else quoteTimer = global.setTimeout(() => { quoteTimer = null; void load(); }, 300);
    return true;
  }
  function prepare(kind, targetId) {
    identity(); if (!canAct()) return false;
    const item = entryFor(kind, targetId); if (!eligible(kind, item)) return false;
    const body = dialog?.querySelector('.insei-content'); returnTo = { id: 'insei-action-' + kind + '-' + targetId, scroll: body?.scrollTop || 0 };
    confirmation = { kind, item: clone(item), quote: clone(item.quote), revision: data.revision, successionId: data.holder.successionId }; error = ''; message = ''; render();
    const title = dialog?.querySelector('#insei-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
    return true;
  }
  function cancelConfirmation() {
    if (busy) return;
    confirmation = null; render();
    const target = returnTo?.id && dialog?.querySelector('#' + returnTo.id); target?.focus?.({ preventScroll: true });
    const body = dialog?.querySelector('.insei-content'); if (body && returnTo) body.scrollTop = returnTo.scroll;
    returnTo = null;
  }
  async function execute(retry = false) {
    if (!retry && confirmation?.kind === 'world-rule') return executeRule();
    const c = identity(); if (!allowed(c) || !writable(c) || busy || retry && !pending || !retry && (pending || !confirmation || !canAct())) return false;
    const stamp = identityKey, gen = generation; error = ''; message = '';
    if (!pending) {
      const chosen = confirmation, item = entryFor(chosen.kind, chosen.item.id), q = chosen.quote;
      if (!eligible(chosen.kind, item) || q.token !== item.quote.token || chosen.revision !== data.revision || chosen.successionId !== data.holder?.successionId) { confirmation = null; error = '政務の内容が更新されました。もう一度選んでください。'; render(); return false; }
      try {
        const record = cleanPending({ contractVersion: 2, kind: chosen.kind, targetId: chosen.item.id, quantity: q.quantity, ...(chosen.kind === 'policy' ? { enabled: q.enabled } : {}), quoteToken: q.token, governanceRevision: chosen.revision, requestId: global.crypto?.randomUUID?.(), successionId: chosen.successionId, confirmed: true });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(pendingKey(ownerId), encoded);
        if (global.localStorage.getItem(pendingKey(ownerId)) !== encoded) throw Error('政務の確認情報を保存できません。端末の保存設定を確認してください。');
        pending = record;
      } catch (e) { error = e.message || '政務の確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(pending); confirmation = null; busy = true; readSequence++; loading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      const result = await request('/insei/action', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanData(result.insei) : null, receipt = cleanHistory(result?.receipt);
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || !effectiveId || receipt.id !== effectiveId || receipt.kind !== record.kind || receipt.targetId !== record.targetId || receipt.successionId !== record.successionId || record.contractVersion === 2 && (receipt.contractVersion !== 2 || receipt.quantity !== record.quantity || record.kind === 'policy' && receipt.enabled !== record.enabled) || record.contractVersion !== 2 && receipt.day !== record.day) throw Error('政務の結果を確認できませんでした。同じ操作の結果を確認してください。');
      data = view; clearPending(record);
      if (!view.available) { tab = 'decrees'; decreeView = 'public'; }
      const reduced = Object.keys(receipt.offeredReward).some(key => receipt.offeredReward[key] > (receipt.reward[key] || 0));
      message = `${receipt.name}${receipt.quantity > 1 ? ' ' + format(receipt.quantity) + '回' : ''}${result.idempotent ? 'の実行済み記録を確認しました。' : receipt.kind === 'policy' ? receipt.enabled ? 'を施行しました。' : 'を停止しました。' : 'を実行しました。'}${Object.values(receipt.reward).some(Boolean) ? ' 受取：' + amountLabel(receipt.reward) + '。' : reduced ? ' 資源は所持上限のため加算されませんでした。' : ''}${receipt.authorityGained ? ' 院威 +' + format(receipt.authorityGained) + '。' : ''}${receipt.completedProjects.map(p => ' ' + projectLabel(p.id) + 'がLv.' + format(p.level) + 'へ成長しました。').join('')}${reduced && Object.values(receipt.reward).some(Boolean) ? ' 所持上限までの資源を受け取りました。' : ''}`;
      global.SengokuBridge?.playInterfaceSound?.(result.idempotent ? 'tap' : 'reward');
      refresh = view.quantity !== quantity(); return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、前の政務の結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearPending(record); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const previousError = error, previousMessage = message; await load(); if (isCurrent(stamp, gen)) { error = previousError || error; message = previousMessage; render(); } }
      }
    }
  }
  function tick() { identity(); if (dialog && lastWritable !== writable(context())) render(); }
  function close() {
    if (timer != null) { global.clearInterval?.(timer); timer = null; } cancelQuoteTimer(); readSequence++; rulesReadSequence++; loading = false; rulesLoading = false;
    if (!dialog) return;
    const old = dialog, target = focus; global.SengokuInteractionGuard?.cancel?.(old); dialog = null; focus = null; confirmation = null; renderedView = '';
    old.close?.(); old.remove(); if (target?.isConnected) target.focus?.({ preventScroll: true });
  }
  function open(options = {}) {
    const c = identity();
    if (!allowed(c)) { global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、院政庁を確認できます。', true); return Promise.resolve(false); }
    if (options && TABS.some(([key]) => key === options.tab)) tab = options.tab;
    if (dialog) { confirmation = null; render(); return tab === 'rules' && (!worldRules || worldRules.goal !== rulesGoal) ? loadRules() : Promise.resolve(true); }
    focus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.setAttribute('class', 'insei-dialog'); dialog.setAttribute('aria-labelledby', 'insei-title');
    dialog.innerHTML = '<header class="insei-header"><div><small>仙洞御所から、世の安寧を願う</small><h2 id="insei-title">院政庁</h2></div><button class="button" data-insei="close" aria-label="院政庁を閉じる">閉じる</button></header><div class="insei-content"></div><footer class="insei-footer"><span class="insei-footer-note">仙洞御所・上皇と法皇の政庁</span><button class="button" data-insei="reload">院政庁を更新</button></footer>';
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('click', e => {
      const b = e.target?.closest?.('[data-insei]'); if (!b || b.disabled || !dialog?.contains(b)) return; e.preventDefault();
      switch (b.getAttribute('data-insei')) {
        case 'close': close(); break;
        case 'reload': void refreshCurrent(); break;
        case 'tab': if (TABS.some(t => t[0] === b.getAttribute('data-tab'))) { tab = b.getAttribute('data-tab'); confirmation = null; render(); dialog?.querySelector('#insei-tab-' + tab)?.focus?.({ preventScroll: true }); if (tab === 'rules' && (!worldRules || worldRules.goal !== rulesGoal)) void loadRules(); } break;
        case 'prepare': prepare(b.getAttribute('data-kind'), b.getAttribute('data-target')); break;
        case 'cancel': cancelConfirmation(); break;
        case 'confirm': void execute(); break;
        case 'retry': void execute(true); break;
        case 'rules-retry': void executeRule(true); break;
        case 'rules-reload': void loadRules(); break;
        case 'rule-prepare': prepareRule(b.getAttribute('data-plan'), b.id); break;
        case 'rules-page': rulesPage += Number(b.getAttribute('data-delta')); render(); break;
        case 'quantity': setQuantity(b.getAttribute('data-quantity'), { immediate: true }); break;
        case 'page': prefs().page += Number(b.getAttribute('data-delta')); render(); dialog?.querySelector('.insei-catalog-count')?.scrollIntoView?.({ block: 'nearest' }); break;
        case 'reset-filter': filters[tab] = { query: '', category: 'all', state: 'all', page: 1 }; render(); dialog?.querySelector('#insei-search')?.focus?.({ preventScroll: true }); break;
        case 'decree-view': decreeView = b.getAttribute('data-view') === 'public' ? 'public' : 'catalog'; filters.decrees = { query: '', category: 'all', state: 'all', page: 1 }; render(); break;
      }
    });
    const updateInput = e => {
      if (e.isComposing) return;
      const input = e.target, field = input?.getAttribute?.('data-insei-input');
      if (!field) return;
      if (field === 'rule-goal') { if (input.value !== rulesGoal) setRulesGoal(input.value); return; }
      if (field.startsWith('rule-') && RULE_FIELDS.includes(field.slice(5))) { const key = field.slice(5); if (worldRules?.categories.find(c => c.id === key)?.options.some(o => o.id === input.value)) { rulesDraft[key] = input.value; confirmation = null; render(); } return; }
      if (field === 'quantity') { setQuantity(input.value, { immediate: e.type === 'change' }); return; }
      const p = prefs(); if (field === 'search') p.query = String(input.value).slice(0, 80); else if (field === 'category') p.category = input.value; else if (field === 'state') p.state = input.value; else return;
      p.page = 1; render();
    };
    dialog.addEventListener('input', updateInput); dialog.addEventListener('change', updateInput); dialog.addEventListener('compositionend', updateInput);
    global.document.body.appendChild(dialog); render(); dialog.showModal(); timer = global.setInterval?.(tick, 1000) ?? null;
    return refreshCurrent();
  }
  global.SengokuInsei = { open, close, refresh: refreshCurrent, refreshAccess: identity, prepare, prepareRule, confirm: () => execute(), retry: () => pending ? execute(true) : executeRule(true), refreshRules: loadRules, setRulesGoal, setQuantity, cleanData, cleanWorldRules, getState: () => { identity(); return { loaded: Boolean(data), busy, loading, owner: ownerId, data: clone(data), hasPending: Boolean(pending || rulesPending), pending: clone(pending), rulesPending: clone(rulesPending), worldRules: clone(worldRules), rulesLoading, rulesError, rulesGoal, rulesDraft: clone(rulesDraft), hasConfirmation: Boolean(confirmation), error, message, tab, quantity: quantity(), quantityDraft, filters: clone(filters) }; } };
})(typeof window !== 'undefined' ? window : globalThis);
