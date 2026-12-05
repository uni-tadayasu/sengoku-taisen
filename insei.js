/* The retired sovereign's government. Quotes and every mutation are server-owned. */
(function (global) {
  'use strict';
  const ASSETS = { gold: '金銭', rice: '兵糧', wood: '木材', stone: '石材', magatama: '勾玉' };
  const GROUPS = { policy: 'policies', duty: 'duties', project: 'projects', decree: 'decrees' };
  const TABS = [['evil', '法皇の四悪行'], ['tithes', '布教・徴税'], ['duties', '政務'], ['policies', '施策'], ['projects', '事業'], ['decrees', '院宣'], ['onmyoji', '陰陽師'], ['tax', '徴税'], ['history', '履歴'], ['rules', '院政AI']];
  const RULE_TEXT_MAX = 4000, RULE_EFFECT_FIELDS = ['production.gold', 'production.rice', 'production.wood', 'production.stone', 'constructionCostPercent', 'researchCostPercent', 'recruitCostPercent'];
  const RULE_FIELDS = ['economy', 'works', 'military'], RULE_GOALS = ['balanced', 'livelihood', 'development', 'readiness'];
  const CATEGORIES = { administration: '院政', agriculture: '農政', commerce: '商業', culture: '寺社文化', relief: '救済備蓄', learning: '学問記録', construction: '普請', diplomacy: '外交調停' };
  const PAGE_SIZE = 6, MAX = Number.MAX_SAFE_INTEGER;
  const TAX_RESOURCES = ['all', 'gold', 'rice', 'wood', 'stone', 'magatama'];
  const ONMYOJI_RESOURCES = ['gold', 'rice', 'wood', 'stone'], ASSET_CAP = 100000000;
  const EVIL_NAMES = { curse: '枯国の呪詛', halve: '軍勢半滅', tax: '仏罰徴税', pay: '仏罰徴税の納税' };
  const EVIL_LINES = {
    curse: '生むほどに失うがよい。そなたの実りは、今日より災いとなる。',
    onmyoji: '蔵に鍵をかけようとも、陰陽の道までは閉ざせぬ。そなたの財、御所への献上と心得よ。',
    tax: '年貢を納めよ。さもなくば、城一つを失うこととなろう。どの城かは、仏のみぞ知る。',
    halve: '半ばは残してやろう。それを我が慈悲と心得よ。'
  };

  const DEFINITIVE = new Set(['INSEI_HOLDER_REQUIRED', 'INSEI_CHANGED', 'INSEI_REFRESH_REQUIRED', 'INSEI_QUOTE_CHANGED', 'INSEI_RULES_CHANGED', 'INSEI_RULES_QUOTE_CHANGED', 'INSEI_RULES_SELECTED', 'INSEI_RULES_UNRESOLVED', 'INSEI_RULES_PAYMENT_REQUIRED', 'INSEI_TARGET_CHANGED', 'INSEI_TARGET_NOT_FOUND', 'INSEI_TARGET_UNAVAILABLE', 'INSEI_TARGET_REQUIRED', 'INSEI_TARGET_MISMATCH', 'INSEI_POLICY_SELECTED', 'INSEI_SHORTAGE', 'INSEI_PROGRESS_OVERFLOW', 'INSEI_DAY_CHANGED', 'INSEI_POLICY_LIMIT', 'INSEI_CLAIMED', 'INSEI_REWARD_CAP', 'INSEI_AUTHORITY_CAP', 'INSEI_AUTHORITY_SHORTAGE', 'INSEI_TAX_HOLDER_REQUIRED', 'INSEI_TAX_CHANGED', 'INSEI_TAX_QUOTE_CHANGED', 'INSEI_TAX_CAP', 'INSEI_TAX_EMPTY', 'REQUEST_ID_REUSED', 'INVALID_INPUT']);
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
    if (!value || !object(value.production) || !['gold', 'rice', 'wood', 'stone'].every(key => num(value.production[key], -100, 10000)) || !num(value.constructionCostPercent, -100, 10000) || value.researchCostPercent !== undefined && !num(value.researchCostPercent, -100, 10000) || !num(value.recruitCostPercent, -100, 10000)) return null;
    return { production: Object.fromEntries(['gold', 'rice', 'wood', 'stone'].map(key => [key, value.production[key]])), constructionCostPercent: value.constructionCostPercent, researchCostPercent: value.researchCostPercent ?? value.constructionCostPercent, recruitCostPercent: value.recruitCostPercent };
  }
  const normalizeRuleText = value => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  const ruleTextLength = value => Array.from(normalizeRuleText(value)).length;
  const validRuleText = value => typeof value === 'string' && num(ruleTextLength(value), 1, RULE_TEXT_MAX);
  const cleanRuleTarget = value => value && id(value.id) && str(value.name, 160) ? { id: value.id, name: value.name } : null;
  const targetIdOf = value => value?.target?.id || '';
  const targetLabel = target => target ? target.name + 'の全拠点' : '全領主の全拠点';
  function cleanRuleScope(value) {
    if (value?.scope === 'player') {
      const target = cleanRuleTarget(value.target);
      return target ? { scope: 'player', target, scopeLabel: targetLabel(target) } : null;
    }
    if (value?.scope != null && value.scope !== 'all-bases' || value?.target != null) return null;
    return { scope: 'all-bases', target: null, scopeLabel: targetLabel(null) };
  }
  function cleanRuleFields(value) {
    if (value === undefined) return [];
    return Array.isArray(value) && value.length <= RULE_EFFECT_FIELDS.length && value.every(field => RULE_EFFECT_FIELDS.includes(field)) && new Set(value).size === value.length ? [...value] : null;
  }
  const ruleEffectValue = (effects, field) => field.startsWith('production.') ? effects.production[field.slice(11)] : effects[field];
  function cleanRuleChanges(values) {
    if (!Array.isArray(values) || values.length > 7) return null;
    const changes = values.map(v => v && RULE_EFFECT_FIELDS.includes(v.field) && num(v.from, -100, 10000) && num(v.to, -100, 10000) && v.from !== v.to && str(v.label, 240) && validRuleText(v.source) ? { field: v.field, from: v.from, to: v.to, label: v.label, source: v.source } : null);
    return changes.some(row => !row) || new Set(changes.map(row => row.field)).size !== changes.length ? null : changes;
  }
  function cleanInterpretation(v) {
    if (!v || v.version !== 1 || !id(v.interpretationRequestId) || !validRuleText(v.text) || v.text !== normalizeRuleText(v.text) || !str(v.summary, 1200) || typeof v.canApply !== 'boolean' || !reason(v.reason) || !num(v.expectedRulesRevision) || !id(v.successionId) || !Array.isArray(v.unresolved) || v.unresolved.length > 32 || v.unresolved.some(line => !str(line, 600))) return null;
    const h = v.holder, effects = cleanRuleEffects(v.effects), effectLabels = ruleLabels(v.effectLabels), changes = cleanRuleChanges(v.changes), scope = cleanRuleScope(v), specifiedFields = cleanRuleFields(v.specifiedFields), overrideFields = cleanRuleFields(v.overrideFields);
    if (!scope || !specifiedFields || !overrideFields || v.clearOverrides !== undefined && typeof v.clearOverrides !== 'boolean' || scope.scope !== 'player' && (v.clearOverrides || overrideFields.length) || scope.target && (v.clearOverrides ? overrideFields.length || specifiedFields.length : specifiedFields.some(field => !overrideFields.includes(field)))) return null;
    if (!h || !id(h.id) || !id(h.successionId) || !str(h.name, 160) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'cloistered-emperor' ? '法皇' : '上皇') || v.successionId !== h.successionId || !effects || !effectLabels || !changes || changes.some(change => ruleEffectValue(effects, change.field) !== change.to)) return null;
    if (v.quoteToken !== null && !token(v.quoteToken) || v.planId !== null && !/^custom_[a-f0-9]{64}$/.test(v.planId)) return null;
    if (v.canApply && (v.unresolved.length || !changes.length && !(scope.target && (specifiedFields.length || v.clearOverrides)) || !token(v.quoteToken) || !v.planId || v.reason !== null)) return null;
    return { version: 1, interpretationRequestId: v.interpretationRequestId, text: v.text, summary: v.summary, changes, effects, effectLabels, unresolved: [...v.unresolved], canApply: v.canApply, reason: v.reason || null, quoteToken: v.quoteToken, expectedRulesRevision: v.expectedRulesRevision, successionId: v.successionId, holder: { id: h.id, name: h.name, kind: h.kind, title: h.title, successionId: h.successionId }, planId: v.planId, ...scope, specifiedFields, overrideFields, clearOverrides: v.clearOverrides === true };
  }
  function cleanInterpretationReceipt(v) {
    if (!v || !id(v.id) || v.kind !== 'world-rule-interpretation' || !num(v.textLength, 1, RULE_TEXT_MAX) || v.authorityCost !== v.textLength || !num(v.authorityBefore, v.authorityCost) || !num(v.authorityAfter) || v.authorityBefore - v.authorityCost !== v.authorityAfter || !num(v.governanceRevision, 1) || !time(v.at) || !id(v.successionId)) return null;
    return { id: v.id, kind: v.kind, textLength: v.textLength, authorityCost: v.authorityCost, authorityBefore: v.authorityBefore, authorityAfter: v.authorityAfter, governanceRevision: v.governanceRevision, at: v.at, successionId: v.successionId };
  }
  function cleanPaidInterpretation(v) {
    const interpretation = cleanInterpretation(v?.interpretation), interpretationReceipt = cleanInterpretationReceipt(v?.interpretationReceipt);
    return interpretation && interpretationReceipt && interpretation.interpretationRequestId === interpretationReceipt.id && interpretation.successionId === interpretationReceipt.successionId && ruleTextLength(interpretation.text) === interpretationReceipt.textLength ? { interpretation, interpretationReceipt } : null;
  }
  function ruleLabels(values) { return Array.isArray(values) && values.length <= 12 && values.every(value => str(value, 240)) ? [...values] : null; }
  function cleanRulePlan(value) {
    const effects = cleanRuleEffects(value?.effects), effectLabels = ruleLabels(value?.effectLabels);
    if (!value || !id(value.id) || !str(value.name, 240) || !object(value.rules) || !RULE_FIELDS.every(key => id(value.rules[key])) || !effects || !effectLabels) return null;
    return { id: value.id, name: value.name, rules: Object.fromEntries(RULE_FIELDS.map(key => [key, value.rules[key]])), effects, effectLabels };
  }
  function cleanRuleReceipt(value, privateReceipt = false) {
    const effectLabels = ruleLabels(value?.effectLabels), scope = cleanRuleScope(value), overrideFields = cleanRuleFields(value?.overrideFields);
    if (!scope || !overrideFields) return null;
    if (!value || value.kind !== 'world-rule' || !id(value.id) || !id(value.planId) || !str(value.name, 240) || !num(value.revision, 1) || !num(value.effectiveElapsedMs) || !time(value.at) || !id(value.actorId) || !id(value.successionId) || !str(value.actorName, 160) || !['上皇', '法皇'].includes(value.actorTitle) || !effectLabels) return null;
    let textFields = {};
    if (value.contractVersion === 2) {
      const effects = cleanRuleEffects(value.effects);
      if (!/^custom_[a-f0-9]{64}$/.test(value.planId) || !str(value.summary, 1200) || !effects || privateReceipt && (!validRuleText(value.text) || value.text !== normalizeRuleText(value.text) || !id(value.interpretationRequestId))) return null;
      textFields = { contractVersion: 2, summary: value.summary, effects, ...(privateReceipt ? { text: value.text, interpretationRequestId: value.interpretationRequestId } : {}) };
    } else if (value.contractVersion !== undefined && value.contractVersion !== 1) return null;
    return { id: value.id, kind: 'world-rule', planId: value.planId, name: value.name, revision: value.revision, effectiveElapsedMs: value.effectiveElapsedMs, at: value.at, actorId: value.actorId, successionId: value.successionId, actorName: value.actorName, actorTitle: value.actorTitle, effectLabels, ...textFields, ...scope, overrideFields };
  }
  function cleanWorldRules(value) {
    const scope = cleanRuleScope(value), targetScope = scope?.scope === 'player';
    if (!value || !scope || value.version !== 1 || typeof value.available !== 'boolean' || !reason(value.reason) || !num(value.revision) || !time(value.serverNow) || !RULE_GOALS.includes(value.goal) || !str(value.scopeLabel, 180)) return null;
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
    if (categories.some(c => !c) || new Set(categories.map(c => c.id)).size !== 3 || !Array.isArray(value.plans) || !targetScope && !value.plans.length || targetScope && value.plans.length || value.plans.length > 64) return null;
    const plans = value.plans.map(p => {
      const base = cleanRulePlan(p);
      if (!base || typeof p.canAdopt !== 'boolean' || !reason(p.reason) || value.available && !token(p.token) || !value.available && (p.canAdopt || p.token !== '') || p.id !== 'neutral' && !RULE_FIELDS.every(key => categories.find(c => c.id === key).options.some(o => o.id === p.rules[key]))) return null;
      return { ...base, canAdopt: p.canAdopt, reason: p.reason || null, token: p.token };
    });
    if (plans.some(p => !p) || new Set(plans.map(p => p.id)).size !== plans.length || !targetScope && !plans.some(p => p.id === 'neutral')) return null;
    const current = cleanRulePlan(value.current), meta = value.current;
    const overrideFields = cleanRuleFields(meta?.overrideFields);
    if (!current || !overrideFields || !targetScope && !plans.some(p => p.id === current.id) && !/^custom_[a-f0-9]{64}$/.test(current.id) || meta.revision !== value.revision || !num(meta.effectiveElapsedMs) || !time(meta.adoptedAt) || typeof meta.actorName !== 'string' || meta.actorName.length > 160 || !['', '上皇', '法皇'].includes(meta.actorTitle) || meta.adoptedAt > 0 && (!meta.actorName || !meta.actorTitle)) return null;
    if (!Array.isArray(value.proposals) || value.proposals.length > 3 || value.proposals.some(p => !p || !plans.some(plan => plan.id === p.planId) || !Number.isFinite(p.score) || Math.abs(p.score) > 1000000 || !Array.isArray(p.reasons) || !p.reasons.length || p.reasons.length > 8 || p.reasons.some(text => !str(text))) || new Set(value.proposals.map(p => p.planId)).size !== value.proposals.length) return null;
    if (!Array.isArray(value.history) || value.history.length > 20) return null;
    const history = value.history.map(row => cleanRuleReceipt(row));
    if (history.some(r => !r) || new Set(history.map(r => r.revision)).size !== history.length) return null;
    return { version: 1, available: value.available, reason: value.reason || null, holder, revision: value.revision, serverNow: value.serverNow, goal: value.goal, ...scope, playerTargets: value.playerTargets === true, analysis, goals: value.goals.map(g => ({ id: g.id, name: g.name, description: g.description })), categories, plans, current: { ...current, overrideFields, revision: meta.revision, effectiveElapsedMs: meta.effectiveElapsedMs, adoptedAt: meta.adoptedAt, actorName: meta.actorName, actorTitle: meta.actorTitle, ...(typeof meta.summary === 'string' && meta.summary.length <= 1200 ? { summary: meta.summary } : {}) }, freeText: value.freeText?.version === 1 && value.freeText.maxLength === RULE_TEXT_MAX && value.freeText.authorityPerCharacter === 1 && value.freeText.counting === 'unicode-code-points' ? { version: 1, maxLength: RULE_TEXT_MAX, authorityPerCharacter: 1, counting: 'unicode-code-points' } : null, proposals: value.proposals.map(p => ({ planId: p.planId, score: p.score, reasons: [...p.reasons] })), history };
  }
  function taxAmounts(value, maximum = MAX) {
    const result = assets(value, maximum);
    return result && Object.keys(result).length === Object.keys(ASSETS).length ? result : null;
  }
  function cleanTaxReceipt(v) {
    if (!v || v.contractVersion !== 1 || v.kind !== 'tax' || !id(v.id) || !id(v.successionId) || !str(v.name, 160) || !num(v.ratePercent, 1, 100) || !TAX_RESOURCES.includes(v.resource) || !num(v.targetCount, 1) || !num(v.chargedCount, 1, v.targetCount) || !time(v.at)) return null;
    const totals = taxAmounts(v.totals, 100000000);
    if (!totals || !Object.values(totals).some(Boolean) || v.resource !== 'all' && Object.entries(totals).some(([key, amount]) => key !== v.resource && amount)) return null;
    return { contractVersion: 1, id: v.id, kind: 'tax', name: v.name, ratePercent: v.ratePercent, resource: v.resource, targetCount: v.targetCount, chargedCount: v.chargedCount, totals, at: v.at, successionId: v.successionId };
  }
  function cleanTax(v) {
    if (!v || v.version !== 1 || typeof v.available !== 'boolean' || typeof v.canCollect !== 'boolean' || !reason(v.reason) || !time(v.serverNow) || !num(v.ratePercent, 1, 100) || !TAX_RESOURCES.includes(v.resource) || !num(v.targetCount) || !num(v.chargedCount, 0, v.targetCount) || !Array.isArray(v.history) || v.history.length > 30 || v.quoteToken !== null && !token(v.quoteToken)) return null;
    const totals = taxAmounts(v.totals), resources = taxAmounts(v.resources, 100000000), capacity = taxAmounts(v.capacity, 100000000), history = v.history.map(cleanTaxReceipt);
    if (!totals || !resources || !capacity || history.some(row => !row) || new Set(history.map(row => row.id)).size !== history.length || Boolean(v.chargedCount) !== Object.values(totals).some(Boolean) || v.resource !== 'all' && Object.entries(totals).some(([key, amount]) => key !== v.resource && amount)) return null;
    let holder = null;
    if (v.holder !== null) {
      const h = v.holder;
      if (!h || !id(h.id) || !str(h.name, 160) || !id(h.successionId) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'cloistered-emperor' ? '法皇' : '上皇')) return null;
      holder = { id: h.id, name: h.name, title: h.title, kind: h.kind, successionId: h.successionId };
    }
    if (v.available && (holder?.kind !== 'cloistered-emperor' || Object.keys(ASSETS).some(key => resources[key] + capacity[key] !== 100000000))) return null;
    if (v.canCollect && (!v.available || !token(v.quoteToken) || v.reason !== null || !v.chargedCount || Object.keys(ASSETS).some(key => totals[key] > capacity[key]))) return null;
    if (!v.available && (v.canCollect || v.quoteToken !== null || v.targetCount || v.chargedCount || history.length || [totals, resources, capacity].some(values => Object.values(values).some(Boolean)))) return null;
    return { version: 1, available: v.available, canCollect: v.canCollect, reason: v.reason || null, holder, serverNow: v.serverNow, ratePercent: v.ratePercent, resource: v.resource, targetCount: v.targetCount, chargedCount: v.chargedCount, totals, resources, capacity, quoteToken: v.quoteToken, history };
  }
  function onmyojiAmounts(value) {
    if (!object(value) || Object.keys(value).length !== ONMYOJI_RESOURCES.length || !ONMYOJI_RESOURCES.every(key => Object.hasOwn(value, key) && num(value[key], 0, ASSET_CAP))) return null;
    return Object.fromEntries(ONMYOJI_RESOURCES.map(key => [key, value[key]]));
  }
  function cleanOnmyojiTarget(v) {
    return v && id(v.playerId) && str(v.playerName, 160) && id(v.castleId) && str(v.castleName, 160) ? { playerId: v.playerId, playerName: v.playerName, castleId: v.castleId, castleName: v.castleName } : null;
  }
  const onmyojiTargetKey = target => target ? target.playerId + ':' + target.castleId : '';
  const sameOnmyojiAmounts = (a, b) => Boolean(a && b && ONMYOJI_RESOURCES.every(key => a[key] === b[key]));
  function cleanOnmyojiReceipt(v) {
    const target = cleanOnmyojiTarget(v?.target), amounts = onmyojiAmounts(v?.amounts);
    if (!v || v.contractVersion !== 1 || !id(v.id) || v.kind !== 'onmyoji' || !str(v.name, 160) || !time(v.at) || !id(v.successionId) || !target || !amounts || !Object.values(amounts).some(Boolean)) return null;
    return { contractVersion: 1, id: v.id, kind: 'onmyoji', name: v.name, at: v.at, successionId: v.successionId, target, amounts };
  }
  function cleanOnmyoji(v) {
    if (!v || v.version !== 1 || typeof v.available !== 'boolean' || !reason(v.reason) || !time(v.serverNow) || !Array.isArray(v.targets) || v.targets.length > 100 || !Array.isArray(v.history) || v.history.length > 30 || v.nextCursor != null && !str(v.nextCursor, 200)) return null;
    const resources = onmyojiAmounts(v.resources), capacity = onmyojiAmounts(v.capacity), targets = v.targets.map(cleanOnmyojiTarget), history = v.history.map(cleanOnmyojiReceipt);
    if (!resources || !capacity || targets.some(row => !row) || history.some(row => !row) || new Set(targets.map(onmyojiTargetKey)).size !== targets.length || new Set(history.map(row => row.id)).size !== history.length) return null;
    let holder = null;
    if (v.holder != null) {
      const h = v.holder;
      if (!id(h.id) || !str(h.name, 160) || !id(h.successionId) || !['retired-emperor', 'cloistered-emperor'].includes(h.kind) || h.title !== (h.kind === 'cloistered-emperor' ? '法皇' : '上皇')) return null;
      holder = { id: h.id, name: h.name, title: h.title, kind: h.kind, successionId: h.successionId };
    }
    if (v.available && (!holder || ONMYOJI_RESOURCES.some(key => resources[key] + capacity[key] !== ASSET_CAP) || targets.some(target => target.playerId === holder.id))) return null;
    if (!v.available && (v.nextCursor != null || targets.length || history.length || [resources, capacity].some(values => Object.values(values).some(Boolean)))) return null;
    return { version: 1, available: v.available, reason: v.reason || null, holder, serverNow: v.serverNow, resources, capacity, targets, nextCursor: v.nextCursor || null, history };
  }
  function cleanEvilTax(v) {
    const amounts = onmyojiAmounts(v?.amounts);
    if (!v || !id(v.id) || !id(v.actorId) || !str(v.actorName, 160) || !id(v.targetId) || !str(v.targetName, 160) || !amounts || !time(v.createdAt) || !time(v.dueAt) || v.dueAt <= v.createdAt || !['pending', 'paid', 'fallen', 'cancelled'].includes(v.status) || v.castleId != null && !id(v.castleId) || v.castleName != null && !str(v.castleName, 160)) return null;
    return { id: v.id, actorId: v.actorId, actorName: v.actorName, targetId: v.targetId, targetName: v.targetName, amounts, createdAt: v.createdAt, dueAt: v.dueAt, status: v.status, castleId: v.castleId || null, castleName: v.castleName || null };
  }
  function cleanEvilReceipt(v) {
    if (!v || !id(v.id) || !Object.hasOwn(EVIL_NAMES, v.action) || !str(v.name, 160) || !time(v.at) || !id(v.target?.id) || !str(v.target?.name, 160)) return null;
    const receipt = { id: v.id, action: v.action, name: v.name, at: v.at, target: { id: v.target.id, name: v.target.name } };
    if (v.action === 'curse') {
      if (!num(v.startElapsedMs) || !num(v.endElapsedMs, v.startElapsedMs + 1)) return null;
      return { ...receipt, startElapsedMs: v.startElapsedMs, endElapsedMs: v.endElapsedMs };
    }
    if (v.action === 'halve') {
      if (!num(v.troopsBefore) || !num(v.troopsAfter, 0, v.troopsBefore) || !num(v.removedTroops, 0, v.troopsBefore) || v.troopsAfter + v.removedTroops !== v.troopsBefore || v.removedTroops !== Math.floor(v.troopsBefore / 2)) return null;
      return { ...receipt, troopsBefore: v.troopsBefore, troopsAfter: v.troopsAfter, removedTroops: v.removedTroops };
    }
    if (v.action === 'tax') {
      const tax = cleanEvilTax(v.tax);
      return tax && tax.targetId === receipt.target.id ? { ...receipt, tax } : null;
    }
    const amounts = onmyojiAmounts(v.amounts), paidAmounts = onmyojiAmounts(v.paidAmounts ?? v.amounts);
    return id(v.taxId) && amounts && paidAmounts && ONMYOJI_RESOURCES.every(key => paidAmounts[key] <= amounts[key]) ? { ...receipt, taxId: v.taxId, amounts, paidAmounts } : null;
  }
  function cleanEvil(v) {
    if (!v || v.version !== 1 || typeof v.available !== 'boolean' || !reason(v.reason) || !time(v.serverNow) || !num(v.rules?.curseDurationMs, 1) || !num(v.rules?.taxDurationMs, 1) || !num(v.rules?.taxPercent, 1, 100) || v.nextCursor != null && !str(v.nextCursor, 200)) return null;
    let holder = null;
    if (v.holder != null) {
      const h = v.holder;
      if (!id(h.id) || !str(h.name, 160) || h.title !== '法皇' || h.kind !== 'cloistered-emperor' || !id(h.successionId)) return null;
      holder = { id: h.id, name: h.name, title: h.title, kind: h.kind, successionId: h.successionId };
    }
    const bounded = key => Array.isArray(v[key]) && v[key].length <= 200;
    if (!['targets', 'history', 'incomingTaxes', 'outgoingTaxes'].every(bounded)) return null;
    const targets = v.targets.map(cleanRuleTarget), history = v.history.map(cleanEvilReceipt), incomingTaxes = v.incomingTaxes.map(cleanEvilTax), outgoingTaxes = v.outgoingTaxes.map(cleanEvilTax);
    if ([targets, history, incomingTaxes, outgoingTaxes].some(rows => rows.some(row => !row) || new Set(rows.map(row => row.id)).size !== rows.length) || v.available && (!holder || targets.some(row => row.id === holder.id)) || !v.available && (targets.length || history.length || outgoingTaxes.length || v.nextCursor != null)) return null;
    return { version: 1, available: v.available, reason: v.reason || null, holder, serverNow: v.serverNow, rules: { curseDurationMs: v.rules.curseDurationMs, taxDurationMs: v.rules.taxDurationMs, taxPercent: v.rules.taxPercent }, targets, history, incomingTaxes, outgoingTaxes, nextCursor: v.nextCursor || null };
  }
  const evilPendingKey = owner => 'sengoku-insei-evil-pending-v1:' + encodeURIComponent(owner);
  function cleanEvilPending(v) {
    if (!v || !Object.hasOwn(EVIL_NAMES, v.action) || !id(v.requestId) || v.confirmed !== true) return null;
    if (v.action === 'pay') return id(v.taxId) && id(v.payeeId) && onmyojiAmounts(v.reviewedAmounts) ? { action: 'pay', taxId: v.taxId, payeeId: v.payeeId, reviewedAmounts: onmyojiAmounts(v.reviewedAmounts), requestId: v.requestId, confirmed: true } : null;
    return id(v.targetPlayerId) && id(v.successionId) ? { action: v.action, targetPlayerId: v.targetPlayerId, successionId: v.successionId, requestId: v.requestId, confirmed: true } : null;
  }
  const pendingKey = owner => 'sengoku-insei-pending-v1:' + encodeURIComponent(owner);
  const rulePendingKey = owner => 'sengoku-insei-rules-pending-v1:' + encodeURIComponent(owner);
  const ruleTargetKey = owner => 'sengoku-insei-rule-target-v1:' + encodeURIComponent(owner);
  const ruleDraftKey = owner => 'sengoku-insei-rule-draft-v2:' + encodeURIComponent(owner);
  const ruleInterpretPendingKey = owner => 'sengoku-insei-rule-interpret-pending-v1:' + encodeURIComponent(owner);
  const ruleInterpretationKey = owner => 'sengoku-insei-rule-interpretation-v1:' + encodeURIComponent(owner);
  const taxPendingKey = owner => 'sengoku-insei-tax-pending-v1:' + encodeURIComponent(owner);
  const onmyojiPendingKey = owner => 'sengoku-insei-onmyoji-pending-v1:' + encodeURIComponent(owner);
  function cleanOnmyojiPending(v) {
    const amounts = onmyojiAmounts(v?.amounts);
    if (!v || v.contractVersion !== 1 || !id(v.targetPlayerId) || !id(v.targetCastleId) || !amounts || !Object.values(amounts).some(Boolean) || !id(v.successionId) || !id(v.requestId) || v.confirmed !== true) return null;
    return { contractVersion: 1, targetPlayerId: v.targetPlayerId, targetCastleId: v.targetCastleId, amounts, successionId: v.successionId, requestId: v.requestId, confirmed: true };
  }
  function cleanTaxPending(v) {
    if (!v || v.contractVersion !== 1 || !num(v.ratePercent, 1, 100) || !TAX_RESOURCES.includes(v.resource) || !token(v.quoteToken) || !id(v.successionId) || !id(v.requestId) || v.confirmed !== true) return null;
    return { contractVersion: 1, ratePercent: v.ratePercent, resource: v.resource, quoteToken: v.quoteToken, successionId: v.successionId, requestId: v.requestId, confirmed: true };
  }
  function cleanRulePending(v) {
    if (v?.contractVersion === 2) {
      if (v.targetPlayerId !== undefined && !id(v.targetPlayerId)) return null;
      if (!validRuleText(v.text) || v.text !== normalizeRuleText(v.text) || !id(v.interpretationRequestId) || !token(v.quoteToken) || !num(v.expectedRulesRevision) || !id(v.successionId) || !id(v.requestId) || v.confirmed !== true) return null;
      return { contractVersion: 2, ...(v.targetPlayerId ? { targetPlayerId: v.targetPlayerId } : {}), text: v.text, interpretationRequestId: v.interpretationRequestId, quoteToken: v.quoteToken, expectedRulesRevision: v.expectedRulesRevision, successionId: v.successionId, requestId: v.requestId, confirmed: true };
    }
    if (!v || v.contractVersion !== 1 || !id(v.planId) || !token(v.quoteToken) || !num(v.expectedRulesRevision) || !id(v.successionId) || !id(v.requestId) || v.confirmed !== true) return null;
    return { contractVersion: 1, planId: v.planId, quoteToken: v.quoteToken, expectedRulesRevision: v.expectedRulesRevision, successionId: v.successionId, requestId: v.requestId, confirmed: true };
  }
  function cleanRuleInterpretPending(v) {
    if (v?.targetPlayerId !== undefined && !id(v.targetPlayerId)) return null;
    if (!v || v.contractVersion !== 1 || !validRuleText(v.text) || v.text !== normalizeRuleText(v.text) || !num(v.governanceRevision) || !id(v.requestId) || !id(v.successionId) || v.confirmed !== true) return null;
    return { contractVersion: 1, ...(v.targetPlayerId ? { targetPlayerId: v.targetPlayerId } : {}), text: v.text, requestId: v.requestId, governanceRevision: v.governanceRevision, successionId: v.successionId, confirmed: true };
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
  let ruleTextDraft = '', ruleInterpretation = null, ruleInterpretationReceipt = null, ruleInterpretPending = null, rulesInterpreting = false, rulesInterpretSequence = 0;
  let ruleTarget = null, rulePlayerQuery = '', rulePlayers = [], rulePlayersLoading = false, rulePlayersError = '', rulePlayersHasMore = false, rulePlayersSequence = 0;
  let rulesDraft = { economy: 'balanced', works: 'standard', military: 'regular' };
  let taxData = null, taxPending = null, taxLoading = false, taxError = '', taxReadSequence = 0, taxRateDraft = '10', taxResource = 'all';
  let onmyojiData = null, onmyojiPending = null, onmyojiLoading = false, onmyojiError = '', onmyojiReadSequence = 0, onmyojiQuery = '', onmyojiTarget = null;
  let onmyojiDraft = Object.fromEntries(ONMYOJI_RESOURCES.map(key => [key, '0']));
  let evilData = null, evilPending = null, evilLoading = false, evilError = '', evilReadSequence = 0, evilQuery = '', evilTarget = null, evilReceivedAt = 0, evilLastExpiryCheck = 0, chooseDefaultTab = false;
  function readEvilPending(owner) { try { return cleanEvilPending(JSON.parse(global.localStorage?.getItem(evilPendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function readPending(owner) { try { return cleanPending(JSON.parse(global.localStorage?.getItem(pendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function readRulePending(owner) { try { return cleanRulePending(JSON.parse(global.localStorage?.getItem(rulePendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function readRuleTarget(owner) { try { return cleanRuleTarget(JSON.parse(global.localStorage?.getItem(ruleTargetKey(owner)) || 'null')); } catch (_) { return null; } }
  function persistRuleTarget() { try { if (ruleTarget) global.localStorage?.setItem(ruleTargetKey(ownerId), JSON.stringify(ruleTarget)); else global.localStorage?.removeItem(ruleTargetKey(ownerId)); } catch (_) {} }
  function readRuleDraft(owner) { try { const value = global.localStorage?.getItem(ruleDraftKey(owner)); return typeof value === 'string' && ruleTextLength(value) <= RULE_TEXT_MAX ? value : ''; } catch (_) { return ''; } }
  function readRuleInterpretPending(owner) { try { return cleanRuleInterpretPending(JSON.parse(global.localStorage?.getItem(ruleInterpretPendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function readPaidInterpretation(owner) { try { const saved = cleanPaidInterpretation(JSON.parse(global.localStorage?.getItem(ruleInterpretationKey(owner)) || 'null')); return saved?.interpretation.holder.id === owner ? saved : null; } catch (_) { return null; } }
  function readTaxPending(owner) { try { return cleanTaxPending(JSON.parse(global.localStorage?.getItem(taxPendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function readOnmyojiPending(owner) { try { return cleanOnmyojiPending(JSON.parse(global.localStorage?.getItem(onmyojiPendingKey(owner)) || 'null')); } catch (_) { return null; } }
  function cancelQuoteTimer() { if (quoteTimer != null) { global.clearTimeout?.(quoteTimer); quoteTimer = null; } }
  function identity() {
    const c = context(), stamp = stampOf(c);
    if (stamp !== identityKey) {
      identityKey = stamp; ownerId = String(c.playerId || ''); generation++; readSequence++; data = null; busy = false; loading = false; error = ''; message = ''; confirmation = null; tab = 'duties'; quantityDraft = '1'; decreeView = 'catalog'; filters = {}; opened = new Map(); returnTo = null; cancelQuoteTimer(); pending = allowed(c) ? readPending(ownerId) : null;
      worldRules = null; rulesPending = allowed(c) ? readRulePending(ownerId) : null; rulesLoading = false; rulesError = ''; rulesReadSequence++; rulesGoal = 'balanced'; rulesPage = 1; rulesDraft = { economy: 'balanced', works: 'standard', military: 'regular' };
      ruleInterpretPending = allowed(c) ? readRuleInterpretPending(ownerId) : null;
      ruleTextDraft = ruleInterpretPending?.text || (allowed(c) ? readRuleDraft(ownerId) : '');
      const paid = allowed(c) ? readPaidInterpretation(ownerId) : null;
      const storedTarget = allowed(c) ? readRuleTarget(ownerId) : null, pendingTargetId = rulesPending?.targetPlayerId || ruleInterpretPending?.targetPlayerId;
      ruleTarget = pendingTargetId ? (storedTarget?.id === pendingTargetId ? storedTarget : { id: pendingTargetId, name: '対象プレイヤー' }) : paid?.interpretation.text === normalizeRuleText(ruleTextDraft) ? paid.interpretation.target : storedTarget;
      rulePlayerQuery = ''; rulePlayers = []; rulePlayersLoading = false; rulePlayersError = ''; rulePlayersHasMore = false; rulePlayersSequence++;
      const usable = paid && paid.interpretation.text === normalizeRuleText(ruleTextDraft) && targetIdOf(paid.interpretation) === (ruleTarget?.id || '');
      ruleInterpretation = usable ? paid.interpretation : null; ruleInterpretationReceipt = usable ? paid.interpretationReceipt : null; rulesInterpreting = false; rulesInterpretSequence++;
      taxData = null; taxPending = allowed(c) ? readTaxPending(ownerId) : null; taxLoading = false; taxError = ''; taxReadSequence++; taxRateDraft = '10'; taxResource = 'all';
      onmyojiData = null; onmyojiPending = allowed(c) ? readOnmyojiPending(ownerId) : null; onmyojiLoading = false; onmyojiError = ''; onmyojiReadSequence++; onmyojiQuery = ''; onmyojiTarget = null;
      onmyojiDraft = Object.fromEntries(ONMYOJI_RESOURCES.map(key => [key, String(onmyojiPending?.amounts[key] || 0)]));
      evilData = null; evilPending = allowed(c) ? readEvilPending(ownerId) : null; evilLoading = false; evilError = ''; evilReadSequence++; evilQuery = ''; evilTarget = null; evilReceivedAt = 0; evilLastExpiryCheck = 0; chooseDefaultTab = false;
      if (dialog) close();
    }
    return c;
  }
  const isCurrent = (stamp, gen) => { const c = identity(); return allowed(c) && stamp === identityKey && gen === generation; };
  const quantity = () => /^\d{1,3}$/.test(quantityDraft) && num(Number(quantityDraft), 1, 100) ? Number(quantityDraft) : null;
  const entryFor = (kind, targetId) => data?.[GROUPS[kind]]?.find(i => i.id === targetId);
  const eligible = (kind, item) => Boolean(item?.quote && ({ policy: item.canSelect, duty: item.canComplete, decree: item.canIssue, project: item.canInvest })[kind]);
  const hasPending = () => Boolean(pending || rulesPending || taxPending || ruleInterpretPending || onmyojiPending || evilPending);
  const canAct = () => Boolean(writable(context()) && data?.available && data.holder?.id === ownerId && !busy && !loading && !rulesLoading && !rulesInterpreting && !taxLoading && !onmyojiLoading && !evilLoading && !hasPending() && quantity() === data.quantity);
  const canRuleAct = () => Boolean(writable(context()) && worldRules?.available && worldRules.goal === rulesGoal && targetIdOf(worldRules) === (ruleTarget?.id || '') && worldRules.holder?.id === ownerId && data?.available && data.holder?.successionId === worldRules.holder.successionId && !busy && !loading && !rulesLoading && !rulesInterpreting && !taxLoading && !onmyojiLoading && !evilLoading && !hasPending());
  const canInterpretRules = () => Boolean(allowed(context()) && worldRules?.available && worldRules.freeText && targetIdOf(worldRules) === (ruleTarget?.id || '') && worldRules.holder?.id === ownerId && data?.available && data.holder?.id === ownerId && data.holder.successionId === worldRules.holder.successionId && validRuleText(ruleTextDraft) && data.authority.points >= ruleTextLength(ruleTextDraft) && !ruleInterpretation && !busy && !loading && !rulesLoading && !rulesInterpreting && !taxLoading && !onmyojiLoading && !evilLoading && !hasPending());
  const canRuleTextAct = () => Boolean(canRuleAct() && ruleInterpretation?.canApply && targetIdOf(ruleInterpretation) === (ruleTarget?.id || '') && ruleInterpretationReceipt?.id === ruleInterpretation.interpretationRequestId && ruleInterpretation.text === normalizeRuleText(ruleTextDraft) && ruleInterpretation.expectedRulesRevision === worldRules.revision && ruleInterpretation.successionId === worldRules.holder.successionId && ruleInterpretation.holder.id === ownerId);
  const isTaxHolder = () => Boolean(data?.available && data.holder?.id === ownerId && data.holder.kind === 'cloistered-emperor');
  const taxRate = () => /^\d{1,3}$/.test(taxRateDraft) && num(Number(taxRateDraft), 1, 100) ? Number(taxRateDraft) : null;
  const canTaxAct = () => Boolean(writable(context()) && isTaxHolder() && taxData?.available && taxData.canCollect && taxData.holder?.id === ownerId && taxData.holder.successionId === data.holder.successionId && taxRate() === taxData.ratePercent && taxResource === taxData.resource && !busy && !loading && !rulesLoading && !rulesInterpreting && !taxLoading && !onmyojiLoading && !evilLoading && !hasPending());
  const isOnmyojiHolder = () => Boolean(data?.available && data.holder?.id === ownerId && ['retired-emperor', 'cloistered-emperor'].includes(data.holder.kind));
  const canOpenNegotiations = () => Boolean(allowed(context()) && isOnmyojiHolder() && !busy && !rulesInterpreting && !hasPending());
  const onmyojiRequested = () => ONMYOJI_RESOURCES.every(key => /^\d{1,9}$/.test(onmyojiDraft[key]) && num(Number(onmyojiDraft[key]), 0, ASSET_CAP)) ? Object.fromEntries(ONMYOJI_RESOURCES.map(key => [key, Number(onmyojiDraft[key])])) : null;
  const onmyojiHasCapacity = amounts => Boolean(amounts && onmyojiData && ONMYOJI_RESOURCES.every(key => amounts[key] <= onmyojiData.capacity[key]));
  const canOnmyojiAct = () => Boolean(writable(context()) && isOnmyojiHolder() && onmyojiData?.available && onmyojiData.holder?.id === ownerId && onmyojiData.holder.successionId === data.holder.successionId && onmyojiTarget && onmyojiTarget.playerId !== ownerId && onmyojiRequested() && Object.values(onmyojiRequested()).some(Boolean) && onmyojiHasCapacity(onmyojiRequested()) && !busy && !loading && !rulesLoading && !rulesInterpreting && !taxLoading && !onmyojiLoading && !evilLoading && !hasPending());
  const evilNow = () => (evilData?.serverNow || Date.now()) + Math.max(0, Date.now() - evilReceivedAt);
  const canEvilAct = () => Boolean(writable(context()) && isTaxHolder() && evilData?.available && evilData.holder?.id === ownerId && evilData.holder.successionId === data.holder.successionId && evilTarget && evilTarget.id !== ownerId && !busy && !loading && !evilLoading && !hasPending());
  const canPayTax = tax => Boolean(writable(context()) && tax?.targetId === ownerId && tax.status === 'pending' && tax.dueAt > evilNow() && !busy && !loading && !evilLoading && !hasPending());
  function clearEvilPending(record) {
    if (readEvilPending(ownerId)?.requestId === record.requestId) try { global.localStorage.removeItem(evilPendingKey(ownerId)); } catch (_) {}
    evilPending = null;
  }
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
  function clearRuleInterpretPending(record) {
    const stored = readRuleInterpretPending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(ruleInterpretPendingKey(ownerId)); } catch (_) {}
    ruleInterpretPending = null;
  }
  function clearPaidInterpretation() {
    ruleInterpretation = null; ruleInterpretationReceipt = null;
    try { global.localStorage.removeItem(ruleInterpretationKey(ownerId)); } catch (_) {}
  }
  function clearTaxPending(record) {
    const stored = readTaxPending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(taxPendingKey(ownerId)); } catch (_) {}
    taxPending = null;
  }
  function clearOnmyojiPending(record) {
    const stored = readOnmyojiPending(ownerId);
    if (stored?.requestId === record.requestId) try { global.localStorage.removeItem(onmyojiPendingKey(ownerId)); } catch (_) {}
    onmyojiPending = null;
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
    ['普請費', effects.constructionCostPercent, true], ['研究費', effects.researchCostPercent ?? effects.constructionCostPercent, true], ['募兵費', effects.recruitCostPercent, true]
  ];
  const signedPercent = value => value === 0 ? '通常どおり' : (value > 0 ? '+' : '−') + format(Math.abs(value)) + '%';
  function ruleEffectsMarkup(effects) {
    return `<dl class="insei-rule-effects">${ruleRows(effects).map(([name, value, cost]) => `<div><dt>${name}</dt><dd class="${value === 0 ? '' : (cost ? value < 0 : value > 0) ? 'is-benefit' : 'is-tradeoff'}">${signedPercent(value)}</dd></div>`).join('')}</dl>`;
  }
  function ruleComparisonMarkup(before, after, target = null) {
    const old = ruleRows(before), next = ruleRows(after);
    return `<table class="insei-rule-comparison"><caption>${target ? esc(target.name) + 'の全拠点' : '全拠点'}に適用する効果の変更</caption><thead><tr><th scope="col">対象</th><th scope="col">現在</th><th scope="col">変更後</th></tr></thead><tbody>${next.map(([name, value, cost], index) => `<tr><th scope="row">${name}</th><td>${signedPercent(old[index][1])}</td><td class="${value === old[index][1] ? '' : (cost ? value < old[index][1] : value > old[index][1]) ? 'is-benefit' : 'is-tradeoff'}">${signedPercent(value)}${value !== old[index][1] ? `<small>${value > old[index][1] ? '+' : '−'}${format(Math.abs(value - old[index][1]))}ポイント</small>` : '<small>変更なし</small>'}</td></tr>`).join('')}</tbody></table>`;
  }
  function ruleTargetMarkup() {
    if (!data?.available || !(worldRules?.playerTargets || ruleTarget)) return '';
    const locked = busy || hasPending();
    return `<section class="insei-rule-target" data-stable-key="rule-target"><h3>ルールを適用する相手</h3><p class="insei-rule-target-selected" role="status">対象：<strong>${esc(targetLabel(ruleTarget))}</strong>${ruleTarget ? ` <button id="insei-rule-target-clear" class="button" data-insei="rule-target-clear" ${locked ? 'disabled' : ''}>全領主に切り替える</button>` : ''}</p><div class="insei-rule-player-search"><label for="insei-rule-player-query">プレイヤー名で検索<input id="insei-rule-player-query" data-insei-input="rule-player-query" type="search" maxlength="98" autocomplete="off" value="${esc(rulePlayerQuery)}" placeholder="適用したい領主の名前" ${locked ? 'disabled' : ''}></label><button id="insei-rule-players-search" class="button" data-insei="rule-players-search" ${locked || rulePlayersLoading ? 'disabled' : ''}>${rulePlayersLoading ? '検索中…' : 'プレイヤーを探す'}</button></div>${rulePlayersError ? `<p class="insei-status is-error" role="alert">${esc(rulePlayersError)}</p>` : ''}${rulePlayers.length ? `<ul class="insei-rule-player-results" aria-label="対象プレイヤーの候補">${rulePlayers.map(player => `<li data-stable-key="rule-player-${esc(player.id)}"><span>${esc(player.name)}</span><button class="button ${player.id === ruleTarget?.id ? 'is-active' : ''}" data-insei="rule-target-select" data-player="${esc(player.id)}" ${locked || player.id === ruleTarget?.id ? 'disabled' : ''}>${player.id === ruleTarget?.id ? '選択中' : 'この領主を選ぶ'}</button></li>`).join('')}</ul>` : ''}${rulePlayersHasMore ? '<p class="insei-muted">候補は30人まで表示しています。名前を追加して絞り込めます。</p>' : ''}<p class="insei-muted">文章の先頭に「プレイヤー『領主名』の兵糧生産を2倍にする」のように名前を書いて指定することもできます。要約で対象名を確認してください。</p>${ruleTarget ? '<p class="insei-muted">個別に指定した項目が、この領主のルールになります。未指定の項目は全体の天下令に従います。「個別指定を解除して全体に従う」で個別の指定を解除できます。</p>' : ''}</section>`;
  }
  function ruleActionMarkup(plan, source) {
    if (!worldRules.available) return '';
    return `<button id="insei-rule-${source}-${esc(plan.id)}" class="button gold" data-insei="rule-prepare" data-plan="${esc(plan.id)}" ${!canRuleAct() || !plan.canAdopt ? 'disabled' : ''}>${plan.id === worldRules.current.id ? '現在の天下令' : 'この案を確認'}</button>${plan.reason ? `<p class="insei-muted">${esc(plan.reason)}</p>` : ''}`;
  }
  function ruleHistoryMarkup() {
    const total = worldRules.history.length, pages = Math.max(1, Math.ceil(total / PAGE_SIZE)); rulesPage = Math.max(1, Math.min(rulesPage, pages));
    return `<details class="insei-rule-history" data-insei-detail="rule-history"${detail('rule-history')}><summary>天下令の公開履歴 ${total}件</summary>${total ? `<ol class="insei-history">${worldRules.history.slice((rulesPage - 1) * PAGE_SIZE, rulesPage * PAGE_SIZE).map(r => `<li data-stable-key="rule-history-${r.revision}"><strong>第${format(r.revision)}次 · ${esc(r.name)}</strong><p class="insei-rule-history-target">対象：${esc(targetLabel(r.target))}</p><p>${esc(r.actorTitle)}・${esc(r.actorName)} <time datetime="${new Date(r.at).toISOString()}">${esc(clockLabel(r.at))}（日本時間）</time></p><p>${esc(r.effectLabels.join('・'))}</p>${r.summary ? `<p class="insei-rule-summary">${esc(r.summary)}</p>` : ''}</li>`).join('')}</ol>` : '<p>天下令の変更はまだありません。</p>'}${pages > 1 ? `<nav class="insei-pagination" aria-label="天下令の履歴ページ"><button class="button" data-insei="rules-page" data-delta="-1" ${rulesPage <= 1 ? 'disabled' : ''}>前の6件</button><span>${rulesPage} / ${pages}</span><button class="button" data-insei="rules-page" data-delta="1" ${rulesPage >= pages ? 'disabled' : ''}>次の6件</button></nav>` : ''}</details>`;
  }
  function rulesMarkup() {
    let content = `<p class="insei-intro">決めたい天下令を自由に書くと、院政AIが要約と変更するルールを示します。対象を全領主または特定のプレイヤーから指定し、内容を確認して反映できます。</p>${rulesError ? `<p class="insei-status is-error" role="alert">${esc(rulesError)}</p>` : ''}`;
    content += ruleTargetMarkup();
    if (!worldRules) return content + `<div class="insei-empty"><h3>${rulesLoading ? '天下令を確認しています' : '天下令を確認する'}</h3><p>現在の天下令と公開履歴を読み込みます。</p><button class="button gold" data-insei="rules-reload" ${rulesLoading || busy ? 'disabled' : ''}>${rulesLoading ? '確認中…' : '天下令を読み込む'}</button></div>`;
    const current = worldRules.current;
    content += `${!worldRules.available ? `<p class="insei-readonly">${esc(worldRules.reason || '現在の上皇・法皇が天下令を決定します。')}</p>` : ''}<section class="insei-rule-current" data-stable-key="rule-current"><div class="insei-card-title"><h3>${worldRules.target ? 'この領主に適用するルール' : '現在の天下令'}</h3><span class="insei-badge">${esc(worldRules.scopeLabel)}</span></div><p><strong>${esc(current.name)}</strong></p>${current.summary ? `<p class="insei-rule-summary">${esc(current.summary)}</p>` : ''}${ruleEffectsMarkup(current.effects)}<p class="insei-muted">${current.adoptedAt ? `第${format(current.revision)}次 · ${esc(current.actorTitle)}・${esc(current.actorName)}が${esc(clockLabel(current.adoptedAt))}（日本時間）に決定` : worldRules.target ? '個別の指定はありません。全体の天下令に従います。' : '天下令による補正はありません。'}</p>${worldRules.target ? `<p class="insei-muted">個別に指定された項目：${esc(current.overrideFields.length ? current.overrideFields.map(field => ({'production.gold':'金銭生産','production.rice':'兵糧生産','production.wood':'木材生産','production.stone':'石材生産',constructionCostPercent:'普請費',researchCostPercent:'研究費',recruitCostPercent:'募兵費'})[field]).join('・') : 'なし（全体の天下令に従います）')}</p>` : ''}<p class="insei-muted">新たな決定は、共通時計が施行時刻を過ぎたあとの生産と新しい支払いに反映します。時計の停止中は、再開後から反映します。</p></section>`;
    if (worldRules.available) {
      const locked = busy || hasPending(), count = ruleTextLength(ruleTextDraft), invalid = count > RULE_TEXT_MAX, balance = data?.available && data.holder?.id === ownerId ? data.authority.points : null, shortage = balance !== null && count > balance;
      content += `<section class="insei-rule-writing" data-stable-key="rule-writing"><h3>${ruleTarget ? 'この領主への指示を自由に書く' : '天下令を自由に書く'}</h3><label for="insei-rule-text">実現したいルール<textarea id="insei-rule-text" data-insei-input="rule-text" rows="6" aria-describedby="insei-rule-text-help insei-rule-text-count insei-rule-cost-help" aria-invalid="${invalid}" placeholder="例：兵糧生産を50%増やす。普請費を半額にして、研究費は無料にする。募兵費は通常に戻す。" ${locked ? 'readonly' : ''}>${esc(ruleTextDraft)}</textarea></label><p id="insei-rule-text-count" class="insei-rule-text-count" role="status">${format(count)} / 4,000文字</p><dl class="insei-rule-cost" aria-label="要約に必要な院威"><div><dt>${ruleInterpretationReceipt ? '消費した院威' : '必要な院威'}</dt><dd>${format(count)}</dd></div><div><dt>現在の院威</dt><dd>${balance === null ? '確認中' : format(balance)}</dd></div><div><dt>${ruleInterpretationReceipt ? '支払い直後の院威' : '要約後の院威'}</dt><dd>${ruleInterpretationReceipt ? format(ruleInterpretationReceipt.authorityAfter) : balance === null ? '確認中' : shortage ? '不足' : format(balance - count)}</dd></div></dl><p id="insei-rule-cost-help" class="insei-rule-cost-help"><strong>要約1回につき、1文字あたり院威1を消費します。</strong>未対応・曖昧な指示や、変更なしという要約結果でも消費します。適用時の追加費用はありません。</p><details class="insei-rule-writing-help" data-insei-detail="rule-writing-help"${detail('rule-writing-help')}><summary>書き方と文字数の数え方</summary><p id="insei-rule-text-help" class="insei-muted">金銭・兵糧・木材・石材の生産、普請費、研究費、募兵費を文章で指定できます。「50%増やす」「2倍」「半額」「無料」など、対象と量を書いてください。${ruleTarget ? '個別に指定していない項目は全体の天下令に従い、以前の個別指定は引き継ぎます。' : '書かなかった項目は現在のルールを引き継ぎます。'}</p><p class="insei-muted">通常は補正なしの状態を基準にします。「現在の兵糧生産を2倍にする」と書くと、現在の補正を含む値が基準です。「天下令を解除する」で全項目を通常に戻せます。</p><p class="insei-muted">文頭・文末の空白を除き、文章内の空白と改行も数えます。Unicodeのコードポイント単位で数え、改行は1文字です。意味が曖昧な指示や未対応の内容は確認欄に表示し、文章を直してすべて確認できてから適用します。</p><p class="insei-muted">権限・入力不備・院威不足で受け付けられなかった場合は、院威を消費しません。</p></details>${invalid ? '<p class="insei-status is-error" role="alert">文章は4,000文字以内で入力してください。</p>' : ''}${shortage && !ruleInterpretation ? `<p class="insei-status is-error" role="alert">院威が${format(count - balance)}不足しています。政務や事業などで院威を得てから利用してください。</p>` : ''}${!worldRules.freeText ? '<p class="insei-muted">要約の利用情報を確認するため、天下令を更新してください。</p>' : ''}<button id="insei-rule-interpret" class="button gold" data-insei="rule-interpret" ${canInterpretRules() ? '' : 'disabled'}>${rulesInterpreting ? '要約と支払いを確認中…' : ruleInterpretation ? 'この文章は要約済みです' : `院威${format(count)}を使って要約する`}</button></section>`;
      if (ruleInterpretation) {
        const interpreted = ruleInterpretation;
        content += `<section class="insei-rule-interpretation" data-stable-key="rule-interpretation"><h3>院政AIの要約</h3><p class="insei-rule-reviewed-target">適用する対象：<strong>${esc(targetLabel(interpreted.target))}</strong></p>${ruleInterpretationReceipt ? `<p class="insei-rule-paid">${format(ruleInterpretationReceipt.textLength)}文字 · 院威${format(ruleInterpretationReceipt.authorityCost)}を消費済みです。支払い直後の院威：${format(ruleInterpretationReceipt.authorityAfter)}</p>` : ''}<p class="insei-rule-summary">${esc(interpreted.summary)}</p>${interpreted.unresolved.length ? `<div class="insei-rule-unresolved" role="alert"><h4>文章を確認してください</h4><ul>${interpreted.unresolved.map(line => `<li>${esc(line)}</li>`).join('')}</ul><p>一部の指示だけを先に適用することはありません。原文を直して、もう一度要約してください。新しい要約では、文字数に応じて院威を消費します。</p></div>` : ''}${ruleComparisonMarkup(current.effects, interpreted.effects, interpreted.target)}${interpreted.reason ? `<p class="insei-muted">${esc(interpreted.reason)}</p>` : ''}<button id="insei-rule-text-prepare" class="button gold" data-insei="rule-text-prepare" ${canRuleTextAct() ? '' : 'disabled'}>要約した内容の適用を確認</button></section>`;
      }
    }
    return content + ruleHistoryMarkup();
  }
  function ruleConfirmMarkup() {
    const chosen = confirmation;
    if (chosen.interpretation) {
      const interpreted = chosen.interpretation;
      return `<section class="insei-confirm insei-rule-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">${interpreted.target ? esc(interpreted.target.name) + 'に' : '全拠点へ'}要約した内容を適用しますか？</h3><h4>あなたが書いた原文</h4><blockquote class="insei-rule-original">${esc(interpreted.text)}</blockquote><h4>院政AIの要約</h4><p class="insei-rule-summary">${esc(interpreted.summary)}</p><p>${esc(chosen.holder.title)}・${esc(chosen.holder.name)}の決定として、要約とルールを<strong>${esc(targetLabel(interpreted.target))}</strong>へ反映します。${interpreted.target ? '指定された項目はこの領主だけに適用し、未指定の項目は全体の天下令に従います。' : '一般城・特別拠点・共同御所・支拠点が対象です。'}</p>${ruleComparisonMarkup(chosen.previous.effects, interpreted.effects, interpreted.target)}<p><strong>要約の院威は支払い済みです。適用時に院威や資源を追加で消費することはありません。</strong>同じ日でも改定でき、${interpreted.target ? '個別の指定を変更・解除するまで継続します。' : '次の天下令が決まるまで継続します。'}</p><p>施行時刻以後の生産と新しい普請費・研究費・募兵費へ反映します。時計の停止中は再開後から反映し、過去の生産や支払いは変更しません。</p><div class="insei-confirm-actions"><button id="insei-confirm-back" class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button id="insei-confirm-submit" class="button gold" data-insei="confirm" ${canRuleTextAct() ? '' : 'disabled'}>要約した内容を${interpreted.target ? 'この領主に' : '全拠点へ'}適用</button></div></section>`;
    }
    const plan = chosen.plan;
    return `<section class="insei-confirm insei-rule-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">この天下令を全拠点へ反映しますか？</h3><p><strong>${esc(plan.name)}</strong></p><p>${esc(chosen.holder.title)}・${esc(chosen.holder.name)}の決定として公開し、<strong>全領主の全拠点</strong>に適用します。一般城・特別拠点・共同御所・支拠点が対象です。</p>${ruleComparisonMarkup(chosen.previous.effects, plan.effects)}<p><strong>採用の資源費用はありません。</strong>同じ日でも改定でき、次の天下令が決まるまで継続します。</p><p>決定後の共通時計の施行時刻から、新しい生産・普請費・研究費・募兵費へ反映します。すでに受け取った資源や支払い済みの普請は変わりません。時計の停止中は再開後から反映します。</p><div class="insei-confirm-actions"><button id="insei-confirm-back" class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button id="insei-confirm-submit" class="button gold" data-insei="confirm" ${!canRuleAct() ? 'disabled' : ''}>採用して全拠点に反映</button></div></section>`;
  }
  function taxMarkup() {
    if (!isTaxHolder()) return '';
    const locked = busy || taxLoading || hasPending(), valid = taxRate() !== null;
    let content = `<section class="insei-tax" data-stable-key="tax"><h3>法皇の全国徴税</h3><p class="insei-intro">自分以外の全プレイヤーの保存済み資産から徴税します。ログアウト中の領主も対象です。徴収した資産は法皇本人の所持資産へ加算します。</p><div class="insei-tax-fields"><label for="insei-tax-resource">徴収する資産<select id="insei-tax-resource" data-insei-input="tax-resource" ${locked ? 'disabled' : ''}><option value="all" ${taxResource === 'all' ? 'selected' : ''}>全資産（金銭・兵糧・木材・石材・勾玉）</option>${Object.entries(ASSETS).map(([key, name]) => `<option value="${key}" ${taxResource === key ? 'selected' : ''}>${name}</option>`).join('')}</select></label><label for="insei-tax-rate">税率（1〜100%）<input id="insei-tax-rate" data-insei-input="tax-rate" type="number" min="1" max="100" step="1" inputmode="numeric" value="${esc(taxRateDraft)}" aria-invalid="${!valid}" aria-describedby="insei-tax-help" ${locked ? 'disabled' : ''}></label></div><p id="insei-tax-help" class="insei-muted">各領主の保存済み資産に税率を掛け、小数点以下を切り捨てます。1回ごとに確認して実行でき、回数制限・待ち時間はありません。</p>${!valid ? '<p class="insei-status is-error" role="alert">税率は1〜100の整数で入力してください。</p>' : ''}${taxError ? `<p class="insei-status is-error" role="alert">${esc(taxError)}</p>` : ''}<button class="button" data-insei="tax-reload" ${locked || !valid ? 'disabled' : ''}>${taxLoading ? '徴税額を確認中…' : '徴税額を更新'}</button>`;
    if (taxData && taxData.ratePercent === taxRate() && taxData.resource === taxResource) {
      content += `<div class="insei-tax-quote" data-stable-key="tax-quote"><h4>今回の徴収見込額</h4><p>対象 ${format(taxData.targetCount)}人 · 徴収見込み ${format(taxData.chargedCount)}人</p>${assetsMarkup(taxData.totals, '', '現在、徴収できる資産はありません。')}<p class="insei-muted">${esc(clockLabel(taxData.serverNow))}（日本時間）の保存済み資産を集計しています。</p>${taxData.reason ? `<p class="insei-readonly">${esc(taxData.reason)}</p>` : ''}<button id="insei-tax-prepare" class="button gold" data-insei="tax-prepare" ${canTaxAct() ? '' : 'disabled'}>徴税内容を確認</button></div>`;
    } else content += '<p class="insei-muted">税率と資産を選び、「徴税額を更新」で今回の徴収見込みを確認してください。</p>';
    if (taxData?.history.length) content += `<details class="insei-tax-history" data-insei-detail="tax-history"${detail('tax-history')}><summary>最近の徴税履歴 ${taxData.history.length}件</summary><ol class="insei-history">${taxData.history.map(row => `<li data-stable-key="tax-history-${row.id}"><strong>${esc(row.name)} · ${format(row.ratePercent)}% · ${esc(row.resource === 'all' ? '全資産' : ASSETS[row.resource])}</strong><time>${esc(clockLabel(row.at))}（日本時間）</time><p>${format(row.chargedCount)}人から徴収</p>${assetsMarkup(row.totals)}</li>`).join('')}</ol></details>`;
    return content + '</section>';
  }
  function taxConfirmMarkup() {
    const reviewed = confirmation.tax;
    return `<section class="insei-confirm insei-tax-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">自分以外の全プレイヤーから徴税しますか？</h3><p><strong>${esc(reviewed.resource === 'all' ? '全資産（金銭・兵糧・木材・石材・勾玉）' : ASSETS[reviewed.resource])}の${format(reviewed.ratePercent)}%</strong>を徴収します。ログアウト中の領主も対象です。</p><p>対象 ${format(reviewed.targetCount)}人 · 徴収見込み ${format(reviewed.chargedCount)}人</p><h4>法皇本人の受取見込み</h4>${assetsMarkup(reviewed.totals)}<p>実行時の各プレイヤーの保存済み資産から、表示した税率で一度だけ徴収します。金額と人数は見込みです。実行までの資産・プレイヤー数の変化により、実際の徴収額と人数は変動します。</p><div class="insei-confirm-actions"><button id="insei-confirm-back" class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button id="insei-confirm-submit" class="button gold" data-insei="confirm" ${canTaxAct() ? '' : 'disabled'}>徴税を実行する</button></div></section>`;
  }
  function evilTargetMarkup() {
    const locked = busy || hasPending();
    return `<section class="insei-evil-target"><h3>対象の領主</h3><div class="insei-onmyoji-search"><label for="insei-evil-query">領主名で探す<input id="insei-evil-query" type="search" maxlength="80" data-insei-input="evil-query" value="${esc(evilQuery)}" ${locked ? 'disabled' : ''}></label><button class="button" data-insei="evil-reload" ${locked || evilLoading ? 'disabled' : ''}>${evilLoading ? '確認中…' : '領主を検索・更新'}</button></div>${evilData?.available ? `<label class="insei-onmyoji-choice" for="insei-evil-target">領主を選ぶ<select id="insei-evil-target" data-insei-input="evil-target" ${locked || evilLoading ? 'disabled' : ''}><option value="">対象を選んでください</option>${evilTarget && !evilData.targets.some(row => row.id === evilTarget.id) ? `<option value="${esc(evilTarget.id)}" selected>${esc(evilTarget.name)}（選択済み）</option>` : ''}${evilData.targets.map(target => `<option value="${esc(target.id)}"${target.id === evilTarget?.id ? ' selected' : ''}>${esc(target.name)}</option>`).join('')}</select></label>${!evilData.targets.length ? '<p class="insei-muted">この条件の領主は見つかりませんでした。</p>' : ''}${evilData.nextCursor ? `<button class="button" data-insei="evil-next" ${locked || evilLoading ? 'disabled' : ''}>次の領主を表示</button>` : ''}` : ''}${evilTarget ? `<p class="insei-onmyoji-selected"><strong>対象：${esc(evilTarget.name)}</strong><button class="button" data-insei="evil-clear" ${locked ? 'disabled' : ''}>選び直す</button></p>` : ''}</section>`;
  }
  function evilReceiptDetail(receipt) {
    if (receipt.action === 'curse') return '金銭・兵糧・木材・石材の生産を' + format((receipt.endElapsedMs - receipt.startElapsedMs) / 60000) + '分間、同額の減少に変えました。';
    if (receipt.action === 'halve') return '兵士 ' + format(receipt.troopsBefore) + '人 → ' + format(receipt.troopsAfter) + '人（' + format(receipt.removedTroops) + '人減少）';
    if (receipt.action === 'tax') return '納税額：' + amountLabel(receipt.tax.amounts) + '。納期限：' + clockLabel(receipt.tax.dueAt) + '（日本時間）';
    return '納付：' + amountLabel(receipt.paidAmounts) + (ONMYOJI_RESOURCES.some(key => receipt.paidAmounts[key] < receipt.amounts[key]) ? '。法皇の受取上限を超える分は免除されました。' : '');
  }
  function evilMarkup() {
    if (!isTaxHolder()) return '<p class="insei-readonly">四悪行を命じられるのは法皇本人です。</p>';
    const minutes = (evilData?.rules.curseDurationMs || 600000) / 60000;
    return `<section class="insei-evil" data-stable-key="evil"><h3>法皇の四悪行</h3><p class="insei-intro">領主を選び、命じる悪行を確認します。発動すると、対象へ法皇名義の書状が届きます。</p>${evilError ? `<p class="insei-status is-error" role="alert">${esc(evilError)}</p>` : ''}${evilTargetMarkup()}<div class="insei-grid insei-evil-grid"><article class="insei-card"><div class="insei-card-title"><h3>枯国の呪詛</h3><span class="insei-badge">生産を反転</span></div><p>金銭・兵糧・木材・石材の生産が、共通時計で${format(minutes)}分間、同額のマイナスになります。備蓄は0まで減少します。</p><blockquote>${esc(EVIL_LINES.curse)}</blockquote><div class="insei-card-footer"><button id="insei-evil-curse" class="button gold" data-insei="evil-prepare" data-evil-action="curse" ${canEvilAct() ? '' : 'disabled'}>呪詛の内容を確認</button></div></article><article class="insei-card"><div class="insei-card-title"><h3>軍勢半滅</h3><span class="insei-badge">兵を半減</span></div><p>指定領主の本隊・支城・出陣中など、保有兵士を半分に減らします。</p><blockquote>${esc(EVIL_LINES.halve)}</blockquote><div class="insei-card-footer"><button id="insei-evil-halve" class="button gold" data-insei="evil-prepare" data-evil-action="halve" ${canEvilAct() ? '' : 'disabled'}>半減の内容を確認</button></div></article><article class="insei-card"><div class="insei-card-title"><h3>陰陽奪財</h3><span class="insei-badge">資源を奪取</span></div><p>陰陽師に、指定した量の資源を仙洞御所へ運ばせます。</p><div class="insei-card-footer"><button class="button" data-insei="tab" data-tab="onmyoji" ${busy || hasPending() ? 'disabled' : ''}>陰陽師派遣を開く</button></div></article><article class="insei-card"><div class="insei-card-title"><h3>仏罰徴税</h3><span class="insei-badge">未納なら落城</span></div><p>仏教を広め、備蓄の10%の納税を求めます。現実時間の10分以内に納めなければ、対象の領土がランダムに一つ落城します。</p><div class="insei-card-footer"><button class="button" data-insei="tab" data-tab="tithes" ${busy || hasPending() ? 'disabled' : ''}>布教・徴税を開く</button></div></article></div>${evilHistoryMarkup()}</section>`;
  }
  function evilHistoryMarkup() {
    return evilData?.history.length ? `<details class="insei-onmyoji-history" data-insei-detail="evil-history"${detail('evil-history')}><summary>最近の悪行 ${evilData.history.length}件</summary><ol class="insei-history">${evilData.history.map(row => `<li data-stable-key="evil-history-${esc(row.id)}"><strong>${esc(row.name)} · ${esc(row.target.name)}</strong><time>${esc(clockLabel(row.at))}（日本時間）</time><p>${esc(evilReceiptDetail(row))}</p></li>`).join('')}</ol></details>` : '';
  }
  function titheRowMarkup(tax, incoming) {
    const expired = tax.status === 'pending' && tax.dueAt <= evilNow(), status = ({ pending: expired ? '期限を過ぎました・結果確認中' : '納税待ち', paid: '納付済み', fallen: '未納・落城', cancelled: '終了' })[tax.status];
    return `<article class="insei-card insei-tithe" data-stable-key="tithe-${esc(tax.id)}"><div class="insei-card-title"><h3>${incoming ? '法皇 ' + esc(tax.actorName) + 'からの納税要求' : esc(tax.targetName) + 'への仏罰徴税'}</h3><span class="insei-badge">${status}</span></div>${assetsMarkup(tax.amounts)}<p>納期限：<time datetime="${new Date(tax.dueAt).toISOString()}">${esc(clockLabel(tax.dueAt))}（日本時間）</time>${tax.status === 'pending' ? `<br><span data-insei-tax-countdown="${tax.dueAt}">${taxRemaining(tax.dueAt)}</span>` : ''}</p>${tax.status === 'fallen' ? `<p class="insei-status is-error">${esc(tax.castleName || '領土一つ')}が落城しました。</p>` : ''}${incoming && tax.status === 'pending' ? `<p>納付が完了すると、この要求による落城を免れます。</p><button id="insei-pay-${esc(tax.id)}" class="button gold" data-insei="evil-pay" data-tax-id="${esc(tax.id)}" ${canPayTax(tax) ? '' : 'disabled'}>納税内容を確認</button>` : ''}</article>`;
  }
  function taxRemaining(dueAt) {
    const seconds = Math.max(0, Math.ceil((dueAt - evilNow()) / 1000));
    return seconds ? '残り ' + Math.floor(seconds / 60) + '分' + String(seconds % 60).padStart(2, '0') + '秒' : '納期限を過ぎました。結果を確認しています。';
  }
  function tithesMarkup() {
    const own = isTaxHolder(), rules = evilData?.rules || { taxPercent: 10, taxDurationMs: 600000 };
    let content = `<section class="insei-evil insei-tithes" data-stable-key="tithes"><h3>${own ? '布教・徴税' : '法皇への納税'}</h3><p class="insei-intro">${own ? `仏教を広め、対象領主の金銭・兵糧・木材・石材を発布時の備蓄の${rules.taxPercent}%ずつ納めるよう求めます。現実時間の${format(rules.taxDurationMs / 60000)}分以内に納付しなければ、落城対象となる領土からランダムに一つを失います。` : '法皇から届いた納税要求を確認し、期限内に納付できます。期限は現実時間で進みます。'}</p>${evilError ? `<p class="insei-status is-error" role="alert">${esc(evilError)}</p>` : ''}`;
    if (own) content += `${evilTargetMarkup()}<blockquote>${esc(EVIL_LINES.tax)}</blockquote><button id="insei-evil-tax" class="button gold" data-insei="evil-prepare" data-evil-action="tax" ${canEvilAct() ? '' : 'disabled'}>布教・納税要求を確認</button>`;
    content += `<div class="insei-tithe-heading"><h3>自分に届いた納税要求</h3><button class="button" data-insei="evil-reload" ${busy || evilLoading ? 'disabled' : ''}>${evilLoading ? '確認中…' : '納税状況を更新'}</button></div>`;
    if (!evilData) content += `<p class="insei-muted">${evilLoading ? '届いた納税要求を確認しています。' : '更新すると、現在の納税要求を確認できます。'}</p>`;
    else content += evilData.incomingTaxes.length ? `<div class="insei-grid">${evilData.incomingTaxes.map(row => titheRowMarkup(row, true)).join('')}</div>` : '<p class="insei-muted">現在、届いている納税要求はありません。</p>';
    if (own && evilData?.outgoingTaxes.length) content += `<h3 class="insei-section-title">発布した納税要求</h3><div class="insei-grid">${evilData.outgoingTaxes.map(row => titheRowMarkup(row, false)).join('')}</div>`;
    return content + '</section>';
  }
  function evilConfirmMarkup() {
    const chosen = confirmation.evil, action = chosen.action;
    const description = action === 'curse' ? `金銭・兵糧・木材・石材の生産を、共通時計で${format(chosen.rules.curseDurationMs / 60000)}分間、同じ量のマイナスにします。備蓄は0が下限です。重ねて発動すると期限を更新します。` : action === 'halve' ? '本隊・支城・出陣中など、対象領主の保有兵士を半分に減らします。奇数の場合は残る兵士数を切り上げます。兵士数は発動時の最新の数で確定します。' : action === 'tax' ? `発布時の備蓄4資源をそれぞれ${chosen.rules.taxPercent}%、現実時間の${format(chosen.rules.taxDurationMs / 60000)}分以内に納めるよう求めます。未納なら、落城可能な領土からランダムに一つを失います。要求と落城の書状は、それぞれ法皇名義で届きます。` : '表示した資源を法皇へ納付します。法皇の受取上限を超える分は免除されます。納付が完了すると、この納税要求による落城を免れます。';
    return `<section class="insei-confirm insei-evil-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">${esc(EVIL_NAMES[action])}の確認</h3><p class="insei-onmyoji-reviewed-target"><strong>${action === 'pay' ? '納付先：法皇 ' + esc(chosen.tax.actorName) : '対象：' + esc(chosen.target.name)}</strong></p><p>${description}</p>${action === 'pay' ? `${assetsMarkup(chosen.tax.amounts)}<p>納期限：${esc(clockLabel(chosen.tax.dueAt))}（日本時間）</p>` : `<blockquote>${esc(EVIL_LINES[action])}</blockquote><p class="insei-muted">上の決め台詞を添えた書状を対象へ送ります。</p>`}<div class="insei-confirm-actions"><button class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button class="button gold" data-insei="confirm" ${(action === 'pay' ? canPayTax(chosen.tax) : canEvilAct()) ? '' : 'disabled'}>${action === 'pay' ? 'この資源を納税する' : esc(EVIL_NAMES[action]) + 'を命じる'}</button></div></section>`;
  }
  function onmyojiMarkup() {
    if (!isOnmyojiHolder()) return '';
    const locked = busy || hasPending(), amounts = onmyojiRequested(), valid = Boolean(amounts), positive = valid && Object.values(amounts).some(Boolean), canReceive = onmyojiHasCapacity(amounts);
    let content = `<section class="insei-onmyoji" data-stable-key="onmyoji"><h3>${isTaxHolder() ? '陰陽師派遣 · 陰陽奪財' : '陰陽師に資源奪取を命じる'}</h3><p class="insei-intro">他の領主の拠点を選び、奪う資源量を指定します。資源は拠点ごとではなく領主で共有しており、対象領主の保存済み所持資源から、あなたの所持資源へ移します。ログアウト中の領主も対象です。</p><div class="insei-onmyoji-search"><label for="insei-onmyoji-query">拠点名・領主名で探す<input id="insei-onmyoji-query" type="search" maxlength="80" data-insei-input="onmyoji-query" value="${esc(onmyojiQuery)}" ${locked ? 'disabled' : ''}></label><button class="button" data-insei="onmyoji-reload" ${locked || onmyojiLoading ? 'disabled' : ''}>${onmyojiLoading ? '確認中…' : '対象を検索・更新'}</button></div>`;
    if (onmyojiError) content += `<p class="insei-status is-error" role="alert">${esc(onmyojiError)}</p>`;
    if (onmyojiData?.available) {
      content += `<label class="insei-onmyoji-choice" for="insei-onmyoji-target">対象拠点と領主<select id="insei-onmyoji-target" data-insei-input="onmyoji-target" ${locked || onmyojiLoading ? 'disabled' : ''}><option value="">拠点を選んでください</option>${onmyojiData.targets.map(target => `<option value="${esc(onmyojiTargetKey(target))}"${onmyojiTargetKey(target) === onmyojiTargetKey(onmyojiTarget) ? ' selected' : ''}>${esc(target.castleName)} · 領主 ${esc(target.playerName)}</option>`).join('')}</select></label>${!onmyojiData.targets.length ? '<p class="insei-muted">この条件で対象にできる拠点は見つかりませんでした。名前を変えて検索してください。</p>' : ''}${onmyojiData.nextCursor ? `<button class="button" data-insei="onmyoji-next" ${locked || onmyojiLoading ? 'disabled' : ''}>次の候補を表示</button>` : ''}`;
      if (onmyojiTarget) content += `<div class="insei-onmyoji-selected" data-stable-key="onmyoji-selected"><strong>対象：${esc(onmyojiTarget.castleName)}</strong><span>領主：${esc(onmyojiTarget.playerName)}</span><button class="button" data-insei="onmyoji-clear" ${locked ? 'disabled' : ''}>選び直す</button></div>`;
      content += `<div class="insei-onmyoji-amounts">${ONMYOJI_RESOURCES.map(key => `<label for="insei-onmyoji-${key}">${ASSETS[key]}<input id="insei-onmyoji-${key}" type="number" inputmode="numeric" min="0" max="${ASSET_CAP}" step="1" data-insei-input="onmyoji-${key}" value="${esc(onmyojiDraft[key])}" aria-invalid="${!/^\d{1,9}$/.test(onmyojiDraft[key]) || !num(Number(onmyojiDraft[key]), 0, ASSET_CAP)}" aria-describedby="insei-onmyoji-help" ${locked ? 'disabled' : ''}><small>受取可能：${format(onmyojiData.capacity[key])}</small></label>`).join('')}</div><p id="insei-onmyoji-help" class="insei-muted">奪わない資源は0にし、いずれかを1以上にします。各資源は0〜1億の整数で指定してください。費用・回数制限・待ち時間はありません。相手の所持量不足や自分の所持上限超過がある場合、全資源の移動を行わずお知らせします。</p>`;
      if (!valid) content += '<p class="insei-status is-error" role="alert">資源量は0〜1億の整数で入力してください。</p>';
      else if (positive && !canReceive) content += '<p class="insei-status is-error" role="alert">受取後に所持上限を超える資源があります。指定量を減らしてください。</p>';
      content += `<button id="insei-onmyoji-prepare" class="button gold" data-insei="onmyoji-prepare" ${canOnmyojiAct() ? '' : 'disabled'}>奪取内容を確認</button>`;
    } else content += `<p class="insei-muted">${esc(onmyojiData?.reason || '対象を検索すると、拠点の選択と資源量の指定ができます。')}</p>`;
    if (onmyojiData?.history.length) content += `<details class="insei-onmyoji-history" data-insei-detail="onmyoji-history"${detail('onmyoji-history')}><summary>最近の奪取履歴 ${onmyojiData.history.length}件</summary><ol class="insei-history">${onmyojiData.history.map(row => `<li data-stable-key="onmyoji-history-${row.id}"><strong>${esc(row.target.castleName)} · 領主 ${esc(row.target.playerName)}</strong><time>${esc(clockLabel(row.at))}（日本時間）</time>${assetsMarkup(row.amounts)}</li>`).join('')}</ol></details>`;
    return content + '</section>';
  }
  function onmyojiConfirmMarkup() {
    const reviewed = confirmation.onmyoji;
    return `<section class="insei-confirm insei-onmyoji-confirm" role="region" aria-labelledby="insei-confirm-title" data-stable-key="confirmation"><h3 id="insei-confirm-title" tabindex="-1">陰陽師に資源奪取を命じますか？</h3><p class="insei-onmyoji-reviewed-target"><strong>${esc(reviewed.target.castleName)}</strong><br>領主：${esc(reviewed.target.playerName)}</p><h4>奪う資源量</h4>${assetsMarkup(reviewed.amounts)}${isTaxHolder() ? `<blockquote>${esc(EVIL_LINES.onmyoji)}</blockquote><p class="insei-muted">奪取結果と決め台詞を、法皇名義の書状で届けます。</p>` : ''}<p>表示した数量を対象領主の保存済み所持資源から、あなたの所持資源へ一度だけ移します。相手の所持量不足・自分の所持上限超過・拠点の持主変更がある場合は実行されません。</p><div class="insei-confirm-actions"><button id="insei-confirm-back" class="button" data-insei="cancel" ${busy ? 'disabled' : ''}>戻る</button><button id="insei-confirm-submit" class="button gold" data-insei="confirm" ${canOnmyojiAct() ? '' : 'disabled'}>陰陽師に奪取を命じる</button></div></section>`;
  }
  function tabContent() {
    if (tab === 'rules') return rulesMarkup();
    if (tab === 'tax') return taxMarkup();
    if (tab === 'evil') return evilMarkup();
    if (tab === 'tithes') return tithesMarkup();
    if (tab === 'onmyoji') return onmyojiMarkup();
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
    if (confirmation.kind === 'tax') return taxConfirmMarkup();
    if (confirmation.kind === 'evil') return evilConfirmMarkup();
    if (confirmation.kind === 'onmyoji') return onmyojiConfirmMarkup();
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
    if (ruleInterpretPending) content += `<section class="insei-pending insei-rule-payment-pending"><p>院政AIの要約・支払い結果が未確認です。${format(ruleTextLength(ruleInterpretPending.text))}文字、院威${format(ruleTextLength(ruleInterpretPending.text))}の同じ操作番号で結果を確認します。再確認で二重に消費することはありません。</p><button class="button gold" data-insei="rule-interpret-retry" ${busy || !allowed(c) ? 'disabled' : ''}>要約・支払い結果を確認</button></section>`;
    if (taxPending) content += `<section class="insei-pending"><p>徴税の結果が未確認です。同じ操作番号で結果を確認してから、次の徴税へ進めます。</p><button class="button gold" data-insei="tax-retry" ${busy || !writable(c) ? 'disabled' : ''}>徴税の結果を確認</button></section>`;
    if (onmyojiPending) content += `<section class="insei-pending insei-onmyoji-pending"><p>陰陽師の奪取結果が未確認です。対象と資源量を変えず、同じ操作番号で結果を確認します。</p>${assetsMarkup(onmyojiPending.amounts)}<button class="button gold" data-insei="onmyoji-retry" ${busy || !writable(c) ? 'disabled' : ''}>奪取の結果を確認</button></section>`;
    if (evilPending) content += `<section class="insei-pending"><p>${esc(EVIL_NAMES[evilPending.action])}の結果が未確認です。同じ操作番号で結果を確認します。</p><button class="button gold" data-insei="evil-retry" ${busy || !writable(c) ? 'disabled' : ''}>命令・納税の結果を確認</button></section>`;
    if (!writable(c)) content += `<p class="insei-readonly" role="status">${esc(c.reason || '現在は閲覧できます。政務を行うには、この端末の進行権と同期を確認してください。')}</p>`;
    if (!data) content += `<div class="insei-empty"><h3>${loading ? '院政庁を確認しています' : '院政庁を読み込む'}</h3><p>現在の上皇・法皇と、仙洞御所の政務を確認します。</p></div>`;
    else {
      if (!data.available) content += `<p class="insei-readonly" role="status">${esc(data.reason || '院政を行えるのは、現在の上皇・法皇本人だけです。')}</p>`;
      if (data.holder) {
        const r = data.authority, progress = r.nextLevelAt == null ? 100 : Math.min(100, Math.max(0, (r.points - r.levelStart) * 100 / (r.nextLevelAt - r.levelStart)));
        content += `<section class="insei-hero"><div class="insei-heading"><span class="insei-seal" aria-hidden="true">院</span><div><small>仙洞御所・${esc(data.holder.title)}</small><h3>${esc(data.holder.name)}</h3><p>院政Lv.${format(r.level)}・${esc(r.name)}</p></div></div><div class="insei-authority"><div><span>現在の院威</span><strong>${format(r.points)}</strong></div><progress value="${progress}" max="100" aria-label="院威の進行"></progress><small>${r.nextLevelAt == null ? '政務と事業の成果を積み重ねられます。' : '次の段階まで ' + format(r.nextLevelAt - r.points)}</small></div></section>${synergyMarkup()}`;
      } else content += '<div class="insei-empty"><h3>仙洞御所の院政庁</h3><p>上皇・法皇が施策を定め、政務・事業投資・院宣の発布を行う場所です。</p></div>';
      if (data.available) content += `<details class="insei-balance" data-insei-detail="balance"${detail('balance')}><summary>現在の所持資源を確認</summary>${assetsMarkup(data.resources)}</details>`;
      if (isOnmyojiHolder() && !isTaxHolder()) content += `<section class="insei-negotiation-entry" data-stable-key="insei-negotiation-entry"><div><h3>他拠点の領主との主従交渉</h3><p>法皇・上皇から対価を示し、支配下入りを提案できます。相手は承諾・条件の再提示・辞退を選べます。</p></div><button type="button" class="button gold" data-insei="negotiations" ${!canOpenNegotiations() ? 'disabled' : ''}>主従交渉を開く</button></section>`;
      const tabs = TABS.filter(([key]) => (key !== 'evil' || isTaxHolder()) && (key !== 'history' || data.available) && (key !== 'tax' || isTaxHolder()) && (key !== 'onmyoji' || isOnmyojiHolder())).map(([key, name]) => [key, key === 'tithes' && !isTaxHolder() ? '法皇への納税' : key === 'onmyoji' && isTaxHolder() ? '陰陽師派遣' : name]);
      if (!tabs.some(([key]) => key === tab)) tab = 'decrees';
      const tabButton = ([key, name]) => `<button id="insei-tab-${key}" class="button ${tab === key ? 'is-active' : ''}" data-insei="tab" data-tab="${key}" aria-current="${tab === key ? 'page' : 'false'}">${name}</button>`;
      const primary = ['evil', 'tithes', 'onmyoji'];
      const navigation = isTaxHolder() ? `<nav class="insei-tabs insei-tabs-main" aria-label="法皇の命令">${tabs.filter(([key]) => primary.includes(key)).map(tabButton).join('')}</nav><details class="insei-other-government" data-insei-detail="other-government"${!primary.includes(tab) || detail('other-government') ? ' open' : ''}><summary>政務・施策・事業・院宣・院政AI</summary><nav class="insei-tabs" aria-label="従来の院政">${tabs.filter(([key]) => !primary.includes(key)).map(tabButton).join('')}</nav></details>` : `<nav class="insei-tabs" aria-label="院政庁の項目">${tabs.map(tabButton).join('')}</nav>`;
      content += `${navigation}${confirmMarkup()}<section class="insei-tab-content" aria-label="${tabs.find(i => i[0] === tab)?.[1] || ''}">${tabContent()}</section><p class="insei-footnote">日ごとの回数や院威の段階による利用制限はありません。施策・院威・事業・履歴は、上皇から法皇になっても引き継ぎます。</p>`;
    }
    patchContent(body, content);
    const search = body.querySelector('#insei-search'), category = body.querySelector('#insei-category'), filter = body.querySelector('#insei-filter'), qty = body.querySelector('#insei-quantity');
    if (search && search.value !== prefs().query) search.value = prefs().query;
    if (category) category.value = prefs().category;
    if (filter) filter.value = prefs().state;
    if (qty && qty.value !== quantityDraft) qty.value = quantityDraft;
    const ruleTextInput = body.querySelector('#insei-rule-text'); if (ruleTextInput && ruleTextInput.value !== ruleTextDraft) ruleTextInput.value = ruleTextDraft;
    const playerQuery = body.querySelector('#insei-rule-player-query'); if (playerQuery && playerQuery.value !== rulePlayerQuery) playerQuery.value = rulePlayerQuery;
    const goal = body.querySelector('#insei-rule-goal'); if (goal) goal.value = rulesGoal;
    for (const field of RULE_FIELDS) { const input = body.querySelector('#insei-rule-' + field); if (input) input.value = rulesDraft[field]; }
    const taxRateInput = body.querySelector('#insei-tax-rate'), taxResourceInput = body.querySelector('#insei-tax-resource');
    if (taxRateInput && taxRateInput.value !== taxRateDraft) taxRateInput.value = taxRateDraft;
    if (taxResourceInput) taxResourceInput.value = taxResource;
    const onmyojiQueryInput = body.querySelector('#insei-onmyoji-query'), onmyojiTargetInput = body.querySelector('#insei-onmyoji-target');
    if (onmyojiQueryInput && onmyojiQueryInput.value !== onmyojiQuery) onmyojiQueryInput.value = onmyojiQuery;
    if (onmyojiTargetInput) onmyojiTargetInput.value = onmyojiData?.targets.some(row => onmyojiTargetKey(row) === onmyojiTargetKey(onmyojiTarget)) ? onmyojiTargetKey(onmyojiTarget) : '';
    for (const key of ONMYOJI_RESOURCES) { const input = body.querySelector('#insei-onmyoji-' + key); if (input && input.value !== onmyojiDraft[key]) input.value = onmyojiDraft[key]; }
    const evilQueryInput = body.querySelector('#insei-evil-query'), evilTargetInput = body.querySelector('#insei-evil-target');
    if (evilQueryInput && evilQueryInput.value !== evilQuery) evilQueryInput.value = evilQuery;
    if (evilTargetInput) evilTargetInput.value = evilTarget?.id || '';
    dialog.querySelector('[data-insei="reload"]').disabled = busy || loading || rulesLoading || rulesInterpreting || taxLoading || onmyojiLoading || evilLoading;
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
      data = view; if (!isTaxHolder() || taxData?.holder?.successionId !== view.holder?.successionId) { taxData = null; taxReadSequence++; taxLoading = false; } if (worldRules?.available && (!view.available || view.holder?.successionId !== worldRules.holder?.successionId)) worldRules = null;
      if (!isOnmyojiHolder() || onmyojiData && onmyojiData.holder?.successionId !== view.holder?.successionId) { onmyojiData = null; onmyojiTarget = null; onmyojiReadSequence++; onmyojiLoading = false; }
      if (!isTaxHolder()) { evilTarget = null; if (evilData?.available) evilData = null; }
      if (chooseDefaultTab) { chooseDefaultTab = false; if (isTaxHolder()) tab = 'evil'; }
      if (!view.available && tab === 'duties') { tab = 'decrees'; decreeView = 'public'; } return true;
    } catch (e) { if (current()) error = e.message || '院政庁を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === readSequence) { loading = false; render(); } }
  }
  async function loadRules() {
    const c = identity(); if (!allowed(c) || busy) return false;
    const stamp = identityKey, gen = generation, sequence = ++rulesReadSequence, goal = rulesGoal, targetId = ruleTarget?.id || '';
    rulesLoading = true; rulesError = ''; confirmation = null; render();
    const current = () => isCurrent(stamp, gen) && sequence === rulesReadSequence && goal === rulesGoal && targetId === (ruleTarget?.id || '');
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('進行の同期を確認してから、天下令を更新してください。'); }
      if (!current()) return false;
      const result = await request('/insei/rules?goal=' + goal + (targetId ? '&targetPlayerId=' + encodeURIComponent(targetId) : ''), { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? cleanWorldRules(result.worldRules) : null;
      if (!view || view.goal !== goal || targetIdOf(view) !== targetId) throw Error('対象と天下令の情報を確認できませんでした。もう一度更新してください。');
      if (!worldRules && view.current.id !== 'neutral') rulesDraft = clone(view.current.rules);
      worldRules = view;
      ruleTarget = view.target; persistRuleTarget();
      if (ruleInterpretation && (!view.available || ruleInterpretation.expectedRulesRevision !== view.revision || ruleInterpretation.successionId !== view.holder?.successionId || targetIdOf(ruleInterpretation) !== targetId)) {
        clearPaidInterpretation();
        if (view.available) rulesError = '要約後に天下令が更新されました。現在のルールを確認して、もう一度要約してください。新しい要約では院威を消費します。';
      }
      if (data && (data.available !== view.available || data.holder?.successionId !== view.holder?.successionId)) { data = null; await load(); }
      return current();
    } catch (e) { if (current()) rulesError = e.message || '天下令を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === rulesReadSequence) { rulesLoading = false; render(); } }
  }
  async function loadTax() {
    const c = identity(), rate = taxRate(), resource = taxResource;
    if (!allowed(c) || !isTaxHolder() || busy || rate === null) return false;
    const stamp = identityKey, gen = generation, sequence = ++taxReadSequence;
    taxLoading = true; taxError = ''; confirmation = null; render();
    const current = () => isCurrent(stamp, gen) && sequence === taxReadSequence && taxRate() === rate && taxResource === resource;
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('資産の同期を確認してから、徴税額を更新してください。'); }
      if (!current()) return false;
      const result = await request('/insei/tax?ratePercent=' + rate + '&resource=' + resource, { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? cleanTax(result.tax) : null;
      if (!view || view.ratePercent !== rate || view.resource !== resource || view.available && view.holder.id !== ownerId) throw Error('徴税の見積を確認できませんでした。もう一度更新してください。');
      taxData = view;
      if (!view.available || view.holder?.successionId !== data?.holder?.successionId) { taxData = null; await load(); }
      return current();
    } catch (e) { if (current()) taxError = e.message || '徴税額を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === taxReadSequence) { taxLoading = false; render(); } }
  }
  function setTaxInput(field, value) {
    identity(); if (busy || hasPending()) return false;
    if (field === 'tax-rate') taxRateDraft = String(value).slice(0, 12);
    else if (field === 'tax-resource' && TAX_RESOURCES.includes(value)) taxResource = value;
    else return false;
    taxReadSequence++; taxLoading = false; taxData = null; taxError = ''; confirmation = null; render(); return taxRate() !== null;
  }
  function prepareTax() {
    identity(); if (!canTaxAct()) return false;
    const body = dialog?.querySelector('.insei-content'); returnTo = { id: 'insei-tax-prepare', scroll: body?.scrollTop || 0 };
    confirmation = { kind: 'tax', tax: clone(taxData) }; error = ''; taxError = ''; message = ''; render();
    const title = dialog?.querySelector('#insei-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' }); return true;
  }
  async function executeTax(retry = false) {
    const c = identity(); if (!allowed(c) || !writable(c) || busy || retry && !taxPending || !retry && (confirmation?.kind !== 'tax' || !canTaxAct())) return false;
    const stamp = identityKey, gen = generation; error = ''; message = ''; taxError = '';
    if (!taxPending) {
      const reviewed = confirmation.tax;
      if (reviewed.quoteToken !== taxData.quoteToken || reviewed.holder.successionId !== data.holder.successionId || reviewed.ratePercent !== taxRate() || reviewed.resource !== taxResource) { confirmation = null; error = '徴税の内容が変わりました。最新の徴収見込みを確認してください。'; render(); return false; }
      try {
        const record = cleanTaxPending({ contractVersion: 1, ratePercent: reviewed.ratePercent, resource: reviewed.resource, quoteToken: reviewed.quoteToken, successionId: reviewed.holder.successionId, requestId: global.crypto?.randomUUID?.(), confirmed: true });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(taxPendingKey(ownerId), encoded);
        if (global.localStorage.getItem(taxPendingKey(ownerId)) !== encoded) throw Error('徴税の確認情報を保存できません。端末の保存設定を確認してください。');
        taxPending = record;
      } catch (e) { error = e.message || '徴税の確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(taxPending); confirmation = null; busy = true; readSequence++; rulesReadSequence++; rulesInterpretSequence++; rulesInterpreting = false; taxReadSequence++; loading = false; rulesLoading = false; taxLoading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      const result = await request('/insei/tax', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanTax(result.tax) : null, receipt = cleanTaxReceipt(result?.receipt);
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || !effectiveId || receipt.id !== effectiveId || receipt.successionId !== record.successionId || receipt.ratePercent !== record.ratePercent || receipt.resource !== record.resource || view.available && view.holder.id !== ownerId) throw Error('徴税の結果を確認できませんでした。同じ操作の結果を確認してください。');
      taxData = view; clearTaxPending(record);
      message = `全国徴税${result.idempotent ? 'の実行済み記録を確認しました。' : 'を実行しました。'} ${format(receipt.chargedCount)}人から受取：${amountLabel(receipt.totals)}。`;
      global.SengokuBridge?.playInterfaceSound?.(result.idempotent ? 'tap' : 'reward'); refresh = true; return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、徴税の結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearTaxPending(record); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const previousError = error, previousMessage = message; await load(); if (isCurrent(stamp, gen)) { if (isTaxHolder()) await loadTax(); if (isCurrent(stamp, gen)) { error = previousError || error; message = previousMessage; render(); } } }
      }
    }
  }
  async function loadOnmyoji(next = false) {
    const c = identity(), query = onmyojiQuery.trim(), cursor = next ? onmyojiData?.nextCursor : null;
    if (!allowed(c) || !isOnmyojiHolder() || busy || next && !cursor) return false;
    const stamp = identityKey, gen = generation, sequence = ++onmyojiReadSequence;
    onmyojiLoading = true; onmyojiError = ''; confirmation = null; render();
    const current = () => isCurrent(stamp, gen) && sequence === onmyojiReadSequence && query === onmyojiQuery.trim();
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('資源の同期を確認してから、陰陽師の対象を更新してください。'); }
      if (!current()) return false;
      const route = '/insei/onmyoji' + (query || cursor ? '?q=' + encodeURIComponent(query) + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '') : '');
      const result = await request(route, { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? cleanOnmyoji(result.onmyoji) : null;
      if (!view || view.available && view.holder.id !== ownerId) throw Error('陰陽師の対象と所持資源を確認できませんでした。もう一度更新してください。');
      onmyojiData = view;
      if (!view.available || view.holder?.successionId !== data?.holder?.successionId) { onmyojiData = null; onmyojiTarget = null; await load(); }
      else if (onmyojiTarget) { const target = view.targets.find(row => onmyojiTargetKey(row) === onmyojiTargetKey(onmyojiTarget)); if (target) onmyojiTarget = target; }
      return current();
    } catch (e) { if (current()) onmyojiError = e.message || '陰陽師の対象を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === onmyojiReadSequence) { onmyojiLoading = false; render(); } }
  }
  function setOnmyojiInput(field, value) {
    identity(); if (busy || hasPending()) return false;
    if (field === 'query') { onmyojiQuery = String(value).slice(0, 80).replace(/[\uD800-\uDBFF]$/, ''); onmyojiReadSequence++; onmyojiLoading = false; if (onmyojiData) onmyojiData.nextCursor = null; }
    else if (ONMYOJI_RESOURCES.includes(field)) onmyojiDraft[field] = String(value).slice(0, 24);
    else return false;
    confirmation = null; onmyojiError = ''; render(); return field === 'query' || onmyojiRequested() !== null;
  }
  function setOnmyojiTarget(value) {
    identity(); if (busy || hasPending()) return false;
    if (value == null || value === '') onmyojiTarget = null;
    else {
      const key = typeof value === 'string' ? value : onmyojiTargetKey(value), target = onmyojiData?.targets.find(row => onmyojiTargetKey(row) === key);
      if (!target || target.playerId === ownerId) return false;
      onmyojiTarget = clone(target);
    }
    confirmation = null; onmyojiError = ''; message = ''; render(); return true;
  }
  function prepareOnmyoji() {
    identity(); if (!canOnmyojiAct()) return false;
    const body = dialog?.querySelector('.insei-content'); returnTo = { id: 'insei-onmyoji-prepare', scroll: body?.scrollTop || 0 };
    confirmation = { kind: 'onmyoji', onmyoji: { target: clone(onmyojiTarget), amounts: onmyojiRequested(), successionId: data.holder.successionId } }; error = ''; onmyojiError = ''; message = ''; render();
    const title = dialog?.querySelector('#insei-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' }); return true;
  }
  async function executeOnmyoji(retry = false) {
    const c = identity(); if (!allowed(c) || !writable(c) || busy || retry && !onmyojiPending || !retry && (confirmation?.kind !== 'onmyoji' || !canOnmyojiAct())) return false;
    const stamp = identityKey, gen = generation; error = ''; message = ''; onmyojiError = '';
    if (!onmyojiPending) {
      const reviewed = confirmation.onmyoji;
      if (reviewed.successionId !== data.holder.successionId || onmyojiTargetKey(reviewed.target) !== onmyojiTargetKey(onmyojiTarget) || !sameOnmyojiAmounts(reviewed.amounts, onmyojiRequested())) { confirmation = null; error = '対象拠点または資源量が変わりました。もう一度内容を確認してください。'; render(); return false; }
      try {
        const record = cleanOnmyojiPending({ contractVersion: 1, targetPlayerId: reviewed.target.playerId, targetCastleId: reviewed.target.castleId, amounts: reviewed.amounts, successionId: reviewed.successionId, requestId: global.crypto?.randomUUID?.(), confirmed: true });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(onmyojiPendingKey(ownerId), encoded);
        if (global.localStorage.getItem(onmyojiPendingKey(ownerId)) !== encoded) throw Error('奪取の確認情報を保存できません。端末の保存設定を確認してください。');
        onmyojiPending = record;
      } catch (e) { error = e.message || '奪取の確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(onmyojiPending); confirmation = null; busy = true; readSequence++; rulesReadSequence++; rulesInterpretSequence++; rulesInterpreting = false; taxReadSequence++; onmyojiReadSequence++; loading = false; rulesLoading = false; taxLoading = false; onmyojiLoading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      const result = await request('/insei/onmyoji', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanOnmyoji(result.onmyoji) : null, receipt = cleanOnmyojiReceipt(result?.receipt);
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || !effectiveId || receipt.id !== effectiveId || receipt.successionId !== record.successionId || receipt.target.playerId !== record.targetPlayerId || receipt.target.castleId !== record.targetCastleId || !sameOnmyojiAmounts(receipt.amounts, record.amounts) || view.available && view.holder.id !== ownerId) throw Error('奪取の結果を確認できませんでした。同じ操作の結果を確認してください。');
      onmyojiData = view; clearOnmyojiPending(record);
      message = `陰陽師の資源奪取${result.idempotent ? 'の実行済み記録を確認しました。' : 'を実行しました。'} ${receipt.target.castleName}・領主 ${receipt.target.playerName}から受取：${amountLabel(receipt.amounts)}。`;
      global.SengokuBridge?.playInterfaceSound?.(result.idempotent ? 'tap' : 'reward'); refresh = true; return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、陰陽師の奪取結果を確認してください。';
      const definite = ['INSEI_ONMYOJI_HOLDER_REQUIRED', 'INSEI_ONMYOJI_CHANGED', 'INSEI_ONMYOJI_TARGET_CHANGED', 'INSEI_ONMYOJI_SHORTAGE', 'INSEI_ONMYOJI_CAP'].includes(e.code);
      if (e.retryable !== true && (definite || DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearOnmyojiPending(record); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const previousError = error, previousMessage = message; await load(); if (isCurrent(stamp, gen)) { if (isOnmyojiHolder()) await loadOnmyoji(); if (isCurrent(stamp, gen)) { error = previousError || error; message = previousMessage; render(); } } }
      }
    }
  }
  async function loadEvil(next = false) {
    const c = identity(), query = evilQuery.trim(), cursor = next ? evilData?.nextCursor : null;
    if (!allowed(c) || busy || next && !cursor) return false;
    const stamp = identityKey, gen = generation, sequence = ++evilReadSequence;
    evilLoading = true; evilError = ''; confirmation = null; render();
    const current = () => isCurrent(stamp, gen) && sequence === evilReadSequence && query === evilQuery.trim();
    try {
      if (writable(c)) { const flushed = await global.SengokuCloudSync?.flush?.(); if (flushed?.ok === false) throw Error('進行を同期してから、法皇の命令と納税を確認してください。'); }
      if (!current()) return false;
      const result = await request('/insei/evil' + (query || cursor ? '?q=' + encodeURIComponent(query) + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '') : ''), { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? cleanEvil(result.evil) : null;
      if (!view || view.available && view.holder?.id !== ownerId || view.incomingTaxes.some(tax => tax.targetId !== ownerId) || view.outgoingTaxes.some(tax => tax.actorId !== ownerId)) throw Error('法皇の命令と納税状況を確認できませんでした。更新してください。');
      evilData = view; evilReceivedAt = Date.now();
      if (!view.available) evilTarget = null;
      else if (evilTarget) evilTarget = view.targets.find(row => row.id === evilTarget.id) || evilTarget;
      return true;
    } catch (e) { if (current()) evilError = e.message || '法皇の命令を読み込めませんでした。'; return false; }
    finally { if (isCurrent(stamp, gen) && sequence === evilReadSequence) { evilLoading = false; render(); } }
  }
  function setEvilQuery(value) {
    identity(); if (busy || hasPending()) return false;
    evilQuery = String(value).slice(0, 80); evilReadSequence++; evilLoading = false;
    if (evilData) evilData.nextCursor = null;
    confirmation = null; evilError = ''; render(); return true;
  }
  function setEvilTarget(value) {
    identity(); if (busy || hasPending()) return false;
    if (value == null || value === '') evilTarget = null;
    else {
      const key = typeof value === 'string' ? value : value.id, target = evilData?.targets.find(row => row.id === key) || (evilTarget?.id === key ? evilTarget : null);
      if (!target || target.id === ownerId || !evilData?.available) return false;
      evilTarget = clone(target);
    }
    confirmation = null; evilError = ''; message = ''; render(); return true;
  }
  async function selectRequestedEvilTarget(targetPlayerId) {
    if (!id(targetPlayerId) || targetPlayerId === ownerId || !evilData?.available || busy || hasPending()) return false;
    if (evilData.targets.some(row => row.id === targetPlayerId)) return setEvilTarget(targetPlayerId);
    const stamp = identityKey, gen = generation;
    try {
      const result = await global.SengokuSocial?.getPublicProfile?.(targetPlayerId);
      if (!isCurrent(stamp, gen) || !evilData?.available || busy || hasPending()) return false;
      const target = cleanRuleTarget(result?.profile?.player || result?.profile || result?.player);
      if (!target || target.id !== targetPlayerId) return false;
      evilTarget = target; confirmation = null; render(); return true;
    } catch (_) { return false; }
  }
  function prepareEvil(action, taxId = '') {
    identity();
    if (!Object.hasOwn(EVIL_NAMES, action)) return false;
    let chosen;
    if (action === 'pay') {
      const tax = evilData?.incomingTaxes.find(row => row.id === taxId);
      if (!canPayTax(tax)) return false;
      chosen = { action, tax: clone(tax) };
    } else {
      if (!canEvilAct()) return false;
      chosen = { action, target: clone(evilTarget), rules: clone(evilData.rules), successionId: evilData.holder.successionId };
    }
    returnTo = { id: action === 'pay' ? 'insei-pay-' + taxId : 'insei-evil-' + action, scroll: dialog?.querySelector('.insei-content')?.scrollTop || 0 };
    confirmation = { kind: 'evil', evil: chosen }; error = ''; message = ''; evilError = ''; render();
    dialog?.querySelector('#insei-confirm-title')?.focus?.({ preventScroll: true }); dialog?.querySelector('.insei-evil-confirm')?.scrollIntoView?.({ block: 'nearest' }); return true;
  }
  async function executeEvil(retry = false) {
    const c = identity();
    if (!allowed(c) || !writable(c) || busy || retry && !evilPending || !retry && confirmation?.kind !== 'evil') return false;
    const stamp = identityKey, gen = generation; error = ''; message = ''; evilError = '';
    if (!evilPending) {
      const chosen = confirmation.evil, tax = chosen.action === 'pay' ? evilData?.incomingTaxes.find(row => row.id === chosen.tax.id) : null;
      if (chosen.action === 'pay' ? !canPayTax(tax) || !sameOnmyojiAmounts(tax.amounts, chosen.tax.amounts) : !canEvilAct() || chosen.target.id !== evilTarget.id || chosen.successionId !== evilData.holder.successionId) { confirmation = null; error = '対象または納税状況が変わりました。更新して内容を確認してください。'; render(); return false; }
      try {
        const record = cleanEvilPending({ action: chosen.action, ...(chosen.action === 'pay' ? { taxId: chosen.tax.id, payeeId: chosen.tax.actorId, reviewedAmounts: chosen.tax.amounts } : { targetPlayerId: chosen.target.id, successionId: chosen.successionId }), requestId: global.crypto?.randomUUID?.(), confirmed: true });
        if (!record) throw Error('操作番号を作成できません。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(evilPendingKey(ownerId), encoded);
        if (global.localStorage.getItem(evilPendingKey(ownerId)) !== encoded) throw Error('命令の確認情報を保存できません。端末の保存設定を確認してください。');
        evilPending = record;
      } catch (e) { error = e.message; render(); return false; }
    }
    const record = clone(evilPending); confirmation = null; busy = true; readSequence++; rulesReadSequence++; rulesInterpretSequence++; taxReadSequence++; onmyojiReadSequence++; evilReadSequence++; loading = false; rulesLoading = false; rulesInterpreting = false; taxLoading = false; onmyojiLoading = false; evilLoading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      const payload = record.action === 'pay' ? { action: 'pay', taxId: record.taxId, requestId: record.requestId, confirmed: true } : record;
      const result = await request('/insei/evil', { method: 'POST', data: payload });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanEvil(result.evil) : null, receipt = cleanEvilReceipt(result?.receipt);
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || receipt.id !== effectiveId || receipt.action !== record.action || (record.action === 'pay' ? receipt.taxId !== record.taxId || receipt.target.id !== record.payeeId || !sameOnmyojiAmounts(receipt.amounts, record.reviewedAmounts) : receipt.target.id !== record.targetPlayerId) || typeof result.idempotent !== 'boolean' || view.available && view.holder?.id !== ownerId || view.incomingTaxes.some(tax => tax.targetId !== ownerId) || view.outgoingTaxes.some(tax => tax.actorId !== ownerId)) throw Object.assign(Error('命令の結果を確認できませんでした。同じ操作番号で結果を再確認してください。'), { code: 'INSEI_EVIL_RECEIPT_INVALID', retryable: true });
      evilData = view; evilReceivedAt = Date.now(); clearEvilPending(record);
      message = `${receipt.name}${result.idempotent ? 'の実行済み記録を確認しました。' : 'が完了しました。'} ${receipt.action === 'pay' ? '' : '対象：' + receipt.target.name + '。'}${evilReceiptDetail(receipt)}`;
      global.SengokuBridge?.playInterfaceSound?.(result.idempotent ? 'tap' : 'reward'); global.SengokuLetters?.refreshIdentity?.(); refresh = true; return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、命令の結果を再確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || ['CLOISTERED_REQUIRED', 'CLOISTERED_CHANGED', 'CLOISTERED_NO_TROOPS', 'CLOISTERED_TAX_EMPTY', 'CLOISTERED_TAX_PENDING', 'CLOISTERED_TAX_NOT_FOUND', 'CLOISTERED_TAX_CLOSED', 'CLOISTERED_TAX_CHANGED', 'INSUFFICIENT_ASSETS', 'PLAYER_NOT_FOUND', 'INVALID_TARGET'].includes(e.code) || /^INSEI_EVIL_(?:HOLDER_REQUIRED|CHANGED|TARGET_REQUIRED|TARGET_NOT_FOUND|TARGET_PROTECTED|TARGET_UNAVAILABLE|TAX_EMPTY|TAX_PENDING|TAX_NOT_FOUND|TAX_CHANGED|TAX_EXPIRED|TAX_SHORTAGE|TAX_PAID|TAX_CLOSED|SHORTAGE)$/.test(e.code || '') || [400, 404].includes(Number(e.status)))) { clearEvilPending(record); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const previousError = error, previousMessage = message; await load(); if (isCurrent(stamp, gen)) { await loadEvil(); if (isCurrent(stamp, gen)) { error = previousError || error; message = previousMessage; render(); } } }
      }
    }
  }
  async function refreshCurrent() {
    if (['rules', 'tax', 'onmyoji', 'evil', 'tithes'].includes(tab) && quantity() === null) quantityDraft = String(data?.quantity || 1);
    const success = await load();
    return success && ['evil', 'tithes'].includes(tab) ? loadEvil() : success && tab === 'rules' ? loadRules() : success && tab === 'tax' ? loadTax() : success && tab === 'onmyoji' ? loadOnmyoji() : success;
  }
  function setRulesGoal(value) {
    identity(); if (busy || hasPending() || !RULE_GOALS.includes(value)) return false;
    rulesGoal = value; confirmation = null; rulesReadSequence++; rulesLoading = false; render(); void loadRules(); return true;
  }
  function setRuleTarget(value) {
    identity(); if (busy || hasPending()) return false;
    const target = value === null ? null : cleanRuleTarget(value);
    if (value !== null && !target) return false;
    if ((target?.id || '') === (ruleTarget?.id || '')) return true;
    ruleTarget = target; persistRuleTarget(); clearPaidInterpretation();
    rulesReadSequence++; rulesInterpretSequence++; rulesLoading = false; rulesInterpreting = false;
    worldRules = null; rulesError = ''; confirmation = null; message = ''; render();
    void loadRules(); return true;
  }
  function setRulePlayerQuery(value) {
    identity(); if (busy || hasPending() || typeof value !== 'string') return false;
    rulePlayerQuery = Array.from(value).slice(0, 98).join(''); rulePlayers = []; rulePlayersHasMore = false; rulePlayersError = ''; rulePlayersLoading = false; rulePlayersSequence++; render(); return true;
  }
  async function searchRulePlayers() {
    const c = identity(); if (!allowed(c) || busy || hasPending() || !data?.available) return false;
    const stamp = identityKey, gen = generation, sequence = ++rulePlayersSequence, query = rulePlayerQuery.trim();
    rulePlayersLoading = true; rulePlayersError = ''; render();
    const current = () => isCurrent(stamp, gen) && sequence === rulePlayersSequence && query === rulePlayerQuery.trim();
    try {
      const result = await request('/insei/rules?playerQuery=' + encodeURIComponent(query), { method: 'GET' });
      if (!current()) return false;
      const view = result?.ok === true ? result.targets : null, players = Array.isArray(view?.players) ? view.players.map(cleanRuleTarget) : null;
      if (!view || view.version !== 1 || view.query !== query || !players || players.length > 30 || players.some(player => !player) || new Set(players.map(player => player.id)).size !== players.length || typeof view.hasMore !== 'boolean') throw Error('対象プレイヤーを確認できませんでした。もう一度検索してください。');
      rulePlayers = players; rulePlayersHasMore = view.hasMore;
      if (!players.length) rulePlayersError = '該当するプレイヤーが見つかりません。名前を確認してください。';
      return true;
    } catch (e) { if (current()) rulePlayersError = e.message || '対象プレイヤーを検索できませんでした。'; return false; }
    finally { if (current()) { rulePlayersLoading = false; render(); } }
  }
  function setRuleText(value) {
    identity(); if (busy || hasPending() || typeof value !== 'string') return false;
    ruleTextDraft = value; clearPaidInterpretation(); rulesInterpretSequence++; rulesInterpreting = false; confirmation = null; rulesError = ''; message = '';
    if (ruleTextLength(value) <= RULE_TEXT_MAX) try { global.localStorage?.setItem(ruleDraftKey(ownerId), value); } catch (_) {}
    render(); return validRuleText(value);
  }
  async function interpretRules(retry = false) {
    const c = identity(); if (!allowed(c) || busy || retry && !ruleInterpretPending || !retry && !canInterpretRules()) return false;
    const stamp = identityKey, gen = generation; rulesError = ''; error = ''; message = '';
    if (!ruleInterpretPending) {
      try {
        const record = cleanRuleInterpretPending({ contractVersion: 1, ...(ruleTarget ? { targetPlayerId: ruleTarget.id } : {}), text: normalizeRuleText(ruleTextDraft), requestId: global.crypto?.randomUUID?.(), governanceRevision: data.revision, successionId: data.holder.successionId, confirmed: true });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(ruleInterpretPendingKey(ownerId), encoded);
        if (global.localStorage.getItem(ruleInterpretPendingKey(ownerId)) !== encoded) throw Error('要約・支払いの確認情報を保存できません。端末の保存設定を確認してください。');
        ruleInterpretPending = record;
      } catch (e) { rulesError = e.message || '要約・支払いの確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(ruleInterpretPending); confirmation = null; busy = true; rulesInterpreting = true; readSequence++; rulesReadSequence++; rulesInterpretSequence++; taxReadSequence++; loading = false; rulesLoading = false; taxLoading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      // Authority lives in the server's Insei ledger. Its own durable request
      // prevents a repeated payment without touching personal-save writer leases.
      const result = await request('/insei/rules/interpret', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const paid = result?.ok === true ? cleanPaidInterpretation(result) : null, view = cleanData(result?.insei), interpreted = paid?.interpretation, receipt = paid?.interpretationReceipt;
      if (!paid || !view || typeof result.idempotent !== 'boolean' || interpreted.text !== record.text || record.targetPlayerId && targetIdOf(interpreted) !== record.targetPlayerId || interpreted.holder.id !== ownerId || interpreted.successionId !== record.successionId || receipt.id !== record.requestId || receipt.governanceRevision !== record.governanceRevision + 1 || view.available && view.holder?.id !== ownerId) throw Error('要約・支払いの結果を確認できませんでした。同じ操作番号で結果を確認してください。');
      const sameTerm = view.available && view.holder?.successionId === record.successionId, sameRules = targetIdOf(worldRules) === targetIdOf(interpreted) && worldRules?.revision === interpreted.expectedRulesRevision && worldRules.holder?.successionId === interpreted.successionId;
      if (sameTerm && (view.revision < receipt.governanceRevision || view.revision === receipt.governanceRevision && view.authority.points !== receipt.authorityAfter) || sameRules && interpreted.changes.some(change => change.from !== ruleEffectValue(worldRules.current.effects, change.field))) throw Error('要約・支払い後の院政情報を確認できませんでした。同じ操作番号で結果を確認してください。');
      data = view;
      const encoded = JSON.stringify(paid); global.localStorage.setItem(ruleInterpretationKey(ownerId), encoded);
      if (global.localStorage.getItem(ruleInterpretationKey(ownerId)) !== encoded) throw Error('支払い済みの要約を保存できませんでした。同じ操作番号で結果を確認してください。');
      ruleInterpretation = interpreted; ruleInterpretationReceipt = receipt; ruleTarget = interpreted.target; persistRuleTarget(); clearRuleInterpretPending(record);
      if (normalizeRuleText(ruleTextDraft) !== record.text) ruleTextDraft = record.text;
      message = `院政AIの${result.idempotent ? '要約・支払い済み記録を確認しました' : '要約を確認しました'}。${format(receipt.textLength)}文字、院威${format(receipt.authorityCost)}を消費済みです。適用時の追加費用はありません。`;
      global.SengokuBridge?.playInterfaceSound?.('tap'); refresh = !sameTerm || !sameRules || view.quantity !== quantity(); return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      rulesError = e.message || '接続を確認して、要約・支払いの結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearRuleInterpretPending(record); clearPaidInterpretation(); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; rulesInterpreting = false; render();
        if (refresh) { const oldError = rulesError, oldMessage = message; await load(); if (isCurrent(stamp, gen)) { await loadRules(); if (isCurrent(stamp, gen)) { rulesError = oldError || rulesError; message = oldMessage; render(); } } }
      }
    }
  }
  function prepareRuleText() {
    identity(); if (!canRuleTextAct()) return false;
    const body = dialog?.querySelector('.insei-content'); returnTo = { id: 'insei-rule-text-prepare', scroll: body?.scrollTop || 0 };
    confirmation = { kind: 'world-rule', interpretation: clone(ruleInterpretation), previous: clone(worldRules.current), holder: clone(worldRules.holder), revision: worldRules.revision, successionId: worldRules.holder.successionId }; error = ''; rulesError = ''; message = ''; render();
    const title = dialog?.querySelector('#insei-confirm-title'); title?.focus?.({ preventScroll: true }); title?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' }); return true;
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
      const chosen = confirmation, interpreted = chosen.interpretation, plan = interpreted ? null : worldRules.plans.find(p => p.id === chosen.plan.id);
      if (chosen.revision !== worldRules.revision || chosen.successionId !== worldRules.holder?.successionId || (interpreted ? !canRuleTextAct() || interpreted.quoteToken !== ruleInterpretation.quoteToken || interpreted.text !== normalizeRuleText(ruleTextDraft) : !plan?.canAdopt || plan.token !== chosen.plan.token)) { confirmation = null; error = '天下令の内容が更新されました。もう一度要約とルールを確認してください。'; render(); return false; }
      try {
        const record = cleanRulePending({ ...(interpreted ? { contractVersion: 2, ...(interpreted.target ? { targetPlayerId: interpreted.target.id } : {}), text: interpreted.text, interpretationRequestId: interpreted.interpretationRequestId, quoteToken: interpreted.quoteToken } : { contractVersion: 1, planId: plan.id, quoteToken: plan.token }), expectedRulesRevision: chosen.revision, successionId: chosen.successionId, confirmed: true, requestId: global.crypto?.randomUUID?.() });
        if (!record) throw Error('操作番号を作成できませんでした。画面を開き直してください。');
        const encoded = JSON.stringify(record); global.localStorage.setItem(rulePendingKey(ownerId), encoded);
        if (global.localStorage.getItem(rulePendingKey(ownerId)) !== encoded) throw Error('天下令の確認情報を保存できません。端末の保存設定を確認してください。');
        rulesPending = record;
      } catch (e) { error = e.message || '天下令の確認情報を保存できません。'; render(); return false; }
    }
    const record = clone(rulesPending); confirmation = null; busy = true; readSequence++; rulesReadSequence++; rulesInterpretSequence++; rulesInterpreting = false; loading = false; rulesLoading = false; cancelQuoteTimer(); render(); let refresh = false;
    try {
      const result = await request('/insei/rules/adopt', { method: 'POST', data: record });
      if (!isCurrent(stamp, gen)) return false;
      const view = result?.ok === true ? cleanWorldRules(result.worldRules) : null, receipt = cleanRuleReceipt(result?.receipt, true);
      const effectiveId = result?.effectiveRequestId == null ? record.requestId : id(result.effectiveRequestId) ? result.effectiveRequestId : null;
      if (!view || !receipt || targetIdOf(view) !== (record.targetPlayerId || '') || targetIdOf(receipt) !== (record.targetPlayerId || '') || !effectiveId || receipt.id !== effectiveId || (record.contractVersion === 2 ? receipt.contractVersion !== 2 || receipt.text !== record.text || receipt.interpretationRequestId !== record.interpretationRequestId : receipt.planId !== record.planId) || receipt.revision !== record.expectedRulesRevision + 1 || receipt.actorId !== ownerId || receipt.successionId !== record.successionId) throw Error('天下令の採用結果を確認できませんでした。同じ操作の結果を確認してください。');
      worldRules = view; ruleTarget = view.target; persistRuleTarget(); clearPaidInterpretation(); clearRulePending(record);
      if (data && (data.available !== view.available || data.holder?.successionId !== view.holder?.successionId)) data = null;
      message = `${receipt.name}${result.idempotent ? 'の採用済み記録を確認しました。' : 'を決定しました。'}${receipt.summary ? ' ' + receipt.summary : ''} ${targetLabel(receipt.target)}へ、施行時刻以後に反映します。`;
      global.SengokuBridge?.playInterfaceSound?.('tap'); refresh = true; return true;
    } catch (e) {
      if (!isCurrent(stamp, gen)) return false;
      error = e.message || '接続を確認して、天下令の採用結果を確認してください。';
      if (e.retryable !== true && (DEFINITIVE.has(e.code) || [400, 404].includes(Number(e.status)))) { clearRulePending(record); clearPaidInterpretation(); refresh = true; }
      return false;
    } finally {
      if (isCurrent(stamp, gen)) {
        busy = false; render();
        if (refresh) { const oldError = error, oldMessage = message; await load(); if (isCurrent(stamp, gen)) { await loadRules(); if (isCurrent(stamp, gen)) { error = oldError || error; message = oldMessage; render(); } } }
      }
    }
  }
  function setQuantity(value, { immediate = false } = {}) {
    identity(); if (busy || hasPending()) return false;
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
    if (!retry && confirmation?.kind === 'tax') return executeTax();
    if (!retry && confirmation?.kind === 'evil') return executeEvil();
    if (!retry && confirmation?.kind === 'onmyoji') return executeOnmyoji();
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
  function tick() {
    identity(); if (dialog && lastWritable !== writable(context())) render();
    if (!dialog || tab !== 'tithes' || !evilData) return;
    for (const node of dialog.querySelectorAll('[data-insei-tax-countdown]')) node.textContent = taxRemaining(Number(node.getAttribute('data-insei-tax-countdown')));
    const due = [...evilData.incomingTaxes, ...evilData.outgoingTaxes].some(tax => tax.status === 'pending' && tax.dueAt <= evilNow());
    if (due && !busy && !evilLoading && !hasPending() && Date.now() - evilLastExpiryCheck > 10000) { evilLastExpiryCheck = Date.now(); void loadEvil(); }
  }
  function close() {
    if (timer != null) { global.clearInterval?.(timer); timer = null; } rulePlayersSequence++; rulePlayersLoading = false; cancelQuoteTimer(); readSequence++; rulesReadSequence++; rulesInterpretSequence++; rulesInterpreting = false; taxReadSequence++; onmyojiReadSequence++; loading = false; rulesLoading = false; taxLoading = false; onmyojiLoading = false;
    evilReadSequence++; evilLoading = false;
    if (!dialog) return;
    const old = dialog, target = focus; global.SengokuInteractionGuard?.cancel?.(old); dialog = null; focus = null; confirmation = null; renderedView = '';
    old.close?.(); old.remove(); if (target?.isConnected) target.focus?.({ preventScroll: true });
  }
  function open(options = {}) {
    if (global.SengokuSocial?.getUser?.()?.isSecondaryOperator === true && global.SengokuMuromachi) return global.SengokuMuromachi.open(options);
    const c = identity();
    if (!allowed(c)) { global.SengokuBridge?.toast?.('交流で領主を登録・接続すると、院政庁を確認できます。', true); return Promise.resolve(false); }
    chooseDefaultTab = !dialog && !(options && TABS.some(([key]) => key === options.tab));
    if (options && TABS.some(([key]) => key === options.tab)) tab = options.tab;
    const finishOpen = async result => { if (result && options.targetPlayerId && ['evil', 'tithes'].includes(tab)) await selectRequestedEvilTarget(options.targetPlayerId); return result; };
    if (dialog) { confirmation = null; render(); return Promise.resolve(['evil', 'tithes'].includes(tab) ? loadEvil() : tab === 'rules' && (!worldRules || worldRules.goal !== rulesGoal) ? loadRules() : tab === 'tax' && !taxData ? loadTax() : tab === 'onmyoji' && !onmyojiData ? loadOnmyoji() : true).then(finishOpen); }
    focus = global.document.activeElement; dialog = global.document.createElement('dialog'); dialog.setAttribute('class', 'insei-dialog'); dialog.setAttribute('aria-labelledby', 'insei-title');
    dialog.innerHTML = '<header class="insei-header"><div><small>仙洞御所から、世の安寧を願う</small><h2 id="insei-title">院政庁</h2></div><button class="button" data-insei="close" aria-label="院政庁を閉じる">閉じる</button></header><div class="insei-content"></div><footer class="insei-footer"><span class="insei-footer-note">仙洞御所・上皇と法皇の政庁</span><button class="button" data-insei="reload">院政庁を更新</button></footer>';
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('click', e => {
      const b = e.target?.closest?.('[data-insei]'); if (!b || b.disabled || !dialog?.contains(b)) return; e.preventDefault();
      switch (b.getAttribute('data-insei')) {
        case 'close': close(); break;
        case 'reload': void refreshCurrent(); break;
        case 'negotiations': if (canOpenNegotiations()) { close(); global.SengokuBridge?.openCourtNegotiations?.(); } break;
        case 'tab': if (TABS.some(t => t[0] === b.getAttribute('data-tab'))) { tab = b.getAttribute('data-tab'); confirmation = null; render(); dialog?.querySelector('#insei-tab-' + tab)?.focus?.({ preventScroll: true }); if (tab === 'rules' && (!worldRules || worldRules.goal !== rulesGoal)) void loadRules(); if (tab === 'tax' && !taxData) void loadTax(); if (tab === 'onmyoji' && !onmyojiData) void loadOnmyoji(); if (['evil', 'tithes'].includes(tab)) void loadEvil(); } break;
        case 'prepare': prepare(b.getAttribute('data-kind'), b.getAttribute('data-target')); break;
        case 'cancel': cancelConfirmation(); break;
        case 'confirm': void execute(); break;
        case 'retry': void execute(true); break;
        case 'tax-retry': void executeTax(true); break;
        case 'tax-reload': void loadTax(); break;
        case 'tax-prepare': prepareTax(); break;
        case 'evil-reload': void loadEvil(); break;
        case 'evil-next': void loadEvil(true); break;
        case 'evil-clear': setEvilTarget(null); break;
        case 'evil-prepare': prepareEvil(b.getAttribute('data-evil-action')); break;
        case 'evil-pay': prepareEvil('pay', b.getAttribute('data-tax-id')); break;
        case 'evil-retry': void executeEvil(true); break;
        case 'onmyoji-reload': void loadOnmyoji(); break;
        case 'onmyoji-next': void loadOnmyoji(true); break;
        case 'onmyoji-clear': setOnmyojiTarget(null); break;
        case 'onmyoji-prepare': prepareOnmyoji(); break;
        case 'onmyoji-retry': void executeOnmyoji(true); break;
        case 'rules-retry': void executeRule(true); break;
        case 'rules-reload': void loadRules(); break;
        case 'rule-target-clear': setRuleTarget(null); break;
        case 'rule-players-search': void searchRulePlayers(); break;
        case 'rule-target-select': { const target = rulePlayers.find(player => player.id === b.getAttribute('data-player')); if (target) setRuleTarget(target); break; }
        case 'rule-interpret': void interpretRules(); break;
        case 'rule-interpret-retry': void interpretRules(true); break;
        case 'rule-text-prepare': prepareRuleText(); break;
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
      if (field === 'evil-query') { setEvilQuery(input.value); return; }
      if (field === 'evil-target') { setEvilTarget(input.value); return; }
      if (field === 'onmyoji-target') { setOnmyojiTarget(input.value); return; }
      if (field.startsWith('onmyoji-')) { setOnmyojiInput(field.slice(8), input.value); return; }
      if (field === 'rule-player-query') { setRulePlayerQuery(input.value); return; }
      if (field === 'rule-text') { setRuleText(input.value); return; }
      if (field === 'tax-rate' || field === 'tax-resource') { setTaxInput(field, input.value); return; }
      if (field === 'rule-goal') { if (input.value !== rulesGoal) setRulesGoal(input.value); return; }
      if (field.startsWith('rule-') && RULE_FIELDS.includes(field.slice(5))) { const key = field.slice(5); if (worldRules?.categories.find(c => c.id === key)?.options.some(o => o.id === input.value)) { rulesDraft[key] = input.value; confirmation = null; render(); } return; }
      if (field === 'quantity') { setQuantity(input.value, { immediate: e.type === 'change' }); return; }
      const p = prefs(); if (field === 'search') p.query = String(input.value).slice(0, 80); else if (field === 'category') p.category = input.value; else if (field === 'state') p.state = input.value; else return;
      p.page = 1; render();
    };
    dialog.addEventListener('input', updateInput); dialog.addEventListener('change', updateInput); dialog.addEventListener('compositionend', updateInput);
    global.document.body.appendChild(dialog); render(); dialog.showModal(); timer = global.setInterval?.(tick, 1000) ?? null;
    return refreshCurrent().then(finishOpen);
  }
  global.SengokuInsei = { open, close, cleanEvil, cleanEvilReceipt, prepareEvil, refreshEvil: loadEvil, setEvilTarget, setEvilQuery, refresh: refreshCurrent, refreshAccess: identity, prepare, prepareRule, prepareRuleText, setRuleText, setRuleTarget, setRulePlayerQuery, searchRulePlayers, interpretRules, cleanInterpretation, cleanInterpretationReceipt, prepareTax, refreshTax: loadTax, setTaxRate: value => setTaxInput('tax-rate', value), setTaxResource: value => setTaxInput('tax-resource', value), cleanTax, cleanOnmyoji, prepareOnmyoji, refreshOnmyoji: loadOnmyoji, setOnmyojiTarget, setOnmyojiQuery: value => setOnmyojiInput('query', value), setOnmyojiAmount: (key, value) => setOnmyojiInput(key, value), confirm: () => execute(), retry: () => evilPending ? executeEvil(true) : pending ? execute(true) : taxPending ? executeTax(true) : onmyojiPending ? executeOnmyoji(true) : rulesPending ? executeRule(true) : interpretRules(true), refreshRules: loadRules, setRulesGoal, setQuantity, cleanData, cleanWorldRules, getState: () => { identity(); return { loaded: Boolean(data), busy, loading, owner: ownerId, data: clone(data), hasPending: hasPending(), evil: clone(evilData), evilPending: clone(evilPending), evilLoading, evilError, evilQuery, evilTarget: clone(evilTarget), tax: clone(taxData), taxPending: clone(taxPending), taxLoading, taxError, taxRate: taxRate(), taxRateDraft, taxResource, onmyoji: clone(onmyojiData), onmyojiPending: clone(onmyojiPending), onmyojiLoading, onmyojiError, onmyojiQuery, onmyojiTarget: clone(onmyojiTarget), onmyojiAmounts: clone(onmyojiRequested()), onmyojiDraft: clone(onmyojiDraft), pending: clone(pending), rulesPending: clone(rulesPending), worldRules: clone(worldRules), rulesLoading, rulesError, rulesGoal, rulesDraft: clone(rulesDraft), ruleTarget: clone(ruleTarget), rulePlayerQuery, rulePlayers: clone(rulePlayers), rulePlayersLoading, rulePlayersError, rulePlayersHasMore, ruleTextDraft, ruleInterpretation: clone(ruleInterpretation), ruleInterpretationReceipt: clone(ruleInterpretationReceipt), ruleInterpretPending: clone(ruleInterpretPending), rulesInterpreting, hasConfirmation: Boolean(confirmation), error, message, tab, quantity: quantity(), quantityDraft, filters: clone(filters) }; } };
})(typeof window !== 'undefined' ? window : globalThis);
