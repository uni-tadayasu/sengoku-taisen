'use strict';
// UI contract tests with an in-memory service. No production I/O or player data.
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const { setup, access, drain, deferred, copy, init, attachQuotes, OWNER, OTHER, RIGHT, NOW } = require('./test-insei-ui.cjs');
const PLAYER = { id: 'u_player_rules_a', name: '島津試験' }, SECOND = { id: 'u_player_rules_b', name: '織田試験' };
const TEXT = '兵糧生産を50%増やす。研究費を無料にする。';
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fields = ['production.gold', 'production.rice', 'production.wood', 'production.stone', 'constructionCostPercent', 'researchCostPercent', 'recruitCostPercent'];
const valueOf = (effects, field) => field.startsWith('production.') ? effects.production[field.slice(11)] : effects[field];
function put(effects, field, value) { if (field.startsWith('production.')) effects.production[field.slice(11)] = value; else effects[field] = value; }
const complete = effects => ({ ...copy(effects), researchCostPercent: effects.researchCostPercent ?? effects.constructionCostPercent });
let parser, sequence = 0;
async function initialize() { await init(); parser ||= await import('../server/insei-rule-text.js'); }
function targetSetup(options = {}) {
  const s = setup(options), server = s.server;
  server.world.freeText = { version: 1, maxLength: 4000, authorityPerCharacter: 1, counting: 'unicode-code-points' };
  server.world.playerTargets = true;
  server.players ||= [copy(PLAYER), copy(SECOND)]; server.playerRules ||= new Map(); server.interpretationReceipts ||= new Map(); server.interpretationCommits ||= 0;
  if (!options.server) { server.account.authority = 10000; attachQuotes(server.snapshot, server.account); }
  s.scope.crypto.randomUUID = () => 'player_rule_request_' + ++sequence;
  let handler = null;
  const targetById = id => server.players.find(player => player.id === id) || null;
  const scopedView = targetId => {
    const result = copy(server.world), target = targetId ? targetById(targetId) : null;
    if (targetId && !target) throw Object.assign(Error('対象プレイヤーを確認できません。'), { status: 409, code: 'INSEI_TARGET_UNAVAILABLE' });
    result.scope = target ? 'player' : 'all-bases'; result.target = target ? copy(target) : null; result.scopeLabel = target ? target.name + 'の全拠点' : '全領主の全拠点';
    if (target) {
      const override = server.playerRules.get(target.id), effects = complete(result.current.effects);
      for (const field of override?.overrideFields || []) put(effects, field, valueOf(override.effects, field));
      if (override) result.current = { ...copy(override), rules: { economy: 'custom', works: 'custom', military: 'custom' }, revision: result.revision };
      result.current.effects = effects; result.current.overrideFields = [...(override?.overrideFields || [])];
      result.current.revision = result.revision; result.current.effectLabels = fields.map(field => field + ': ' + valueOf(effects, field) + '%');
      result.plans = []; result.proposals = [];
    }
    return result;
  };
  const interpretation = (text, requestId, requestedTarget) => {
    let target = requestedTarget ? targetById(requestedTarget) : null, ruleText = text;
    if (requestedTarget && !target) throw Object.assign(Error('対象プレイヤーを確認できません。'), { status: 409, code: 'INSEI_TARGET_UNAVAILABLE' });
    for (const candidate of server.players) {
      const prefix = '「' + candidate.name + '」の';
      if (text.startsWith(prefix)) {
        if (target && target.id !== candidate.id) throw Object.assign(Error('選択した相手と原文の相手が異なります。'), { status: 400, code: 'INSEI_TARGET_MISMATCH' });
        target = candidate; ruleText = text.slice(prefix.length); break;
      }
    }
    const current = scopedView(target?.id).current, base = complete(current.effects), parsed = parser.interpretInseiRuleText(ruleText, base);
    const clearOverrides = Boolean(target && ruleText === '個別指定を解除して全体に従う');
    const specifiedFields = clearOverrides ? [] : ruleText === '兵糧生産を通常に戻す' ? ['production.rice'] : parsed.changes.map(row => row.field);
    const previousMask = current.overrideFields || [], overrideFields = target ? clearOverrides ? [] : [...new Set([...previousMask, ...specifiedFields])] : [];
    const effects = clearOverrides ? complete(server.world.current.effects) : copy(parsed.effects);
    const changes = clearOverrides ? fields.filter(field => valueOf(base, field) !== valueOf(effects, field)).map(field => ({ field, from: valueOf(base, field), to: valueOf(effects, field), label: field, source: text })) : copy(parsed.changes);
    const maskChanged = Boolean(target && JSON.stringify(previousMask) !== JSON.stringify(overrideFields));
    const sameValueOverride = ruleText === '兵糧生産を通常に戻す' && specifiedFields.length && maskChanged;
    const canApply = clearOverrides ? previousMask.length > 0 : parsed.canApply || sameValueOverride;
    const scope = target ? 'player' : 'all-bases', scopeLabel = target ? target.name + 'の全拠点' : '全領主の全拠点';
    const summary = clearOverrides ? '個別指定を解除し、全領主共通の天下令に従います。' : sameValueOverride ? '兵糧生産を通常どおりに個別指定します。' : parsed.summary;
    return { version: 1, interpretationRequestId: requestId, text, summary, effects, changes, effectLabels: fields.map(field => field + ': ' + valueOf(effects, field) + '%'), unresolved: canApply ? [] : copy(parsed.unresolved), canApply, reason: canApply ? null : '文章を確認してください。', expectedRulesRevision: server.world.revision, successionId: RIGHT, holder: copy(server.world.holder), scope, target: target ? copy(target) : null, scopeLabel, specifiedFields, overrideFields, clearOverrides, quoteToken: canApply ? hash([requestId, text, target?.id || '', server.world.revision, effects, overrideFields]) : null, planId: canApply ? 'custom_' + hash([text, target?.id || '', effects, overrideFields]) : null };
  };
  const service = async (route, opts = {}) => {
    const url = new URL(route, 'https://fixture.test');
    if (url.pathname === '/insei/rules' && opts.method !== 'POST') {
      if (url.searchParams.has('playerQuery')) {
        const query = url.searchParams.get('playerQuery'), matches = server.players.filter(player => player.name.includes(query) || player.id === query);
        return { ok: true, targets: { version: 1, query, players: copy(matches.slice(0, 30)), hasMore: matches.length > 30 } };
      }
      const result = scopedView(url.searchParams.get('targetPlayerId')); result.goal = url.searchParams.get('goal') || 'balanced'; return { ok: true, worldRules: result };
    }
    if (route === '/insei/rules/interpret') {
      const p = opts.data, expectedKeys = ['confirmed', 'contractVersion', 'governanceRevision', 'requestId', 'successionId', 'text', ...(p.targetPlayerId ? ['targetPlayerId'] : [])];
      assert.deepEqual(Object.keys(p).sort(), expectedKeys.sort()); assert.equal(p.contractVersion, 1); assert(p.confirmed);
      const previous = server.interpretationReceipts.get(p.requestId);
      if (previous) { assert.equal(previous.request.text, p.text); assert.equal(previous.request.targetPlayerId, p.targetPlayerId); return { ok: true, ...copy(previous.paid), insei: copy(server.snapshot), idempotent: true }; }
      assert.equal(p.governanceRevision, server.snapshot.revision); assert.equal(p.successionId, RIGHT);
      const interpreted = interpretation(p.text, p.requestId, p.targetPlayerId), cost = [...p.text].length, before = server.account.authority;
      server.account.authority -= cost; server.snapshot.revision++; attachQuotes(server.snapshot, server.account); server.interpretationCommits++;
      const paid = { interpretation: interpreted, interpretationReceipt: { id: p.requestId, kind: 'world-rule-interpretation', textLength: cost, authorityCost: cost, authorityBefore: before, authorityAfter: before - cost, governanceRevision: server.snapshot.revision, at: NOW, successionId: RIGHT } };
      server.interpretationReceipts.set(p.requestId, { request: copy(p), paid: copy(paid) }); return { ok: true, ...paid, insei: copy(server.snapshot), idempotent: false };
    }
    if (route === '/insei/rules/adopt') {
      const p = opts.data, previous = server.ruleReceipts.get(p.requestId);
      if (previous) return { ok: true, worldRules: scopedView(previous.target?.id), receipt: copy(previous), idempotent: true };
      const interpreted = server.interpretationReceipts.get(p.interpretationRequestId)?.paid.interpretation;
      assert(interpreted?.canApply); assert.equal(p.contractVersion, 2); assert.equal(p.targetPlayerId || null, interpreted.target?.id || null); assert.equal(p.text, interpreted.text); assert.equal(p.quoteToken, interpreted.quoteToken); assert.equal(p.expectedRulesRevision, server.world.revision);
      const receipt = { contractVersion: 2, id: p.requestId, kind: 'world-rule', planId: interpreted.planId, name: interpreted.target ? '自由記述の個別院政' : '自由記述の天下令', revision: server.world.revision + 1, effectiveElapsedMs: 100001 + server.ruleCommits, at: NOW, actorId: OWNER, successionId: RIGHT, actorName: server.world.holder.name, actorTitle: server.world.holder.title, text: p.text, interpretationRequestId: p.interpretationRequestId, summary: interpreted.summary, effects: copy(interpreted.effects), changes: copy(interpreted.changes), effectLabels: copy(interpreted.effectLabels), scope: interpreted.scope, target: copy(interpreted.target), scopeLabel: interpreted.scopeLabel, specifiedFields: [...interpreted.specifiedFields], overrideFields: [...interpreted.overrideFields], clearOverrides: interpreted.clearOverrides };
      server.world.revision++; server.world.current.revision = server.world.revision;
      const current = { id: receipt.planId, name: receipt.name, rules: { economy: 'custom', works: 'custom', military: 'custom' }, summary: receipt.summary, effects: copy(receipt.effects), effectLabels: copy(receipt.effectLabels), overrideFields: [...receipt.overrideFields], revision: receipt.revision, effectiveElapsedMs: receipt.effectiveElapsedMs, adoptedAt: receipt.at, actorName: receipt.actorName, actorTitle: receipt.actorTitle };
      if (receipt.target) server.playerRules.set(receipt.target.id, current); else server.world.current = current;
      const { text, changes, interpretationRequestId, ...published } = receipt; server.world.history.unshift(copy(published)); server.world.history = server.world.history.slice(0, 20); server.ruleReceipts.set(p.requestId, copy(receipt)); server.ruleCommits++;
      return { ok: true, worldRules: scopedView(receipt.target?.id), receipt, idempotent: false };
    }
    return s.base(route, opts);
  };
  s.setHandler((route, opts) => handler ? handler(route, opts, service) : service(route, opts));
  return { ...s, service, scopedView, setTargetHandler: fn => { handler = fn; }, adoptions: () => s.posts().filter(call => call.route.endsWith('/adopt')), interpretations: () => s.posts().filter(call => call.route.endsWith('/interpret')) };
}
async function select(s, player = PLAYER) { assert(s.api.setRuleTarget(player)); await drain(); assert.equal(s.api.getState().worldRules?.target?.id || null, player?.id || null); }
const tests = [], test = (name, run) => tests.push([name, run]);

test('player search is bounded read-only work and carries only public identity fields', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); s.server.players[0].isAdmin = true; s.server.players[0].token = 'PRIVATE';
  assert(s.api.setRulePlayerQuery('島津')); assert(await s.api.searchRulePlayers());
  assert.deepEqual(copy(s.api.getState().rulePlayers), [PLAYER]); assert(!JSON.stringify(s.api.getState().rulePlayers).includes('PRIVATE')); assert.equal(s.posts().length, 0); assert.equal(s.server.interpretationCommits, 0);
  assert(s.calls.some(call => call.route.includes('playerQuery='))); s.api.close();
});
test('older player-search replies cannot overwrite results for the new search text', async () => {
  const s = targetSetup(), waits = new Map(); await s.api.open({ tab: 'rules' });
  s.setTargetHandler(async (route, opts, service) => { const result = await service(route, opts), query = new URL(route, 'https://fixture.test').searchParams.get('playerQuery'); if (query === null) return result; const pending = deferred(); waits.set(query, { pending, result }); return pending.promise; });
  s.api.setRulePlayerQuery('島津'); const first = s.api.searchRulePlayers(); await drain(); s.api.setRulePlayerQuery('織田'); const second = s.api.searchRulePlayers(); await drain();
  waits.get('織田').pending.resolve(waits.get('織田').result); assert(await second); assert.deepEqual(copy(s.api.getState().rulePlayers), [SECOND]);
  waits.get('島津').pending.resolve(waits.get('島津').result); assert.equal(await first, false); assert.deepEqual(copy(s.api.getState().rulePlayers), [SECOND]); assert.equal(s.posts().length, 0); s.api.close();
});
test('selected-player prose, paid summary, confirmation and adoption keep the same immutable target', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); s.api.setRuleText(TEXT); await select(s);
  assert.equal(s.api.getState().ruleTextDraft, TEXT); const before = s.server.account.authority;
  assert(await s.api.interpretRules()); assert.equal(s.interpretations()[0].opts.data.targetPlayerId, PLAYER.id); assert.equal(s.interpretations()[0].opts.data.text, TEXT);
  assert(s.get('.insei-rule-interpretation').textContent.includes(PLAYER.name)); assert(s.api.prepareRuleText()); assert(s.get('.insei-rule-confirm').textContent.includes(PLAYER.name));
  assert(await s.api.confirm()); assert.equal(s.adoptions()[0].opts.data.targetPlayerId, PLAYER.id); assert.equal(s.server.interpretationCommits, 1); assert.equal(s.server.account.authority, before - [...TEXT].length);
  assert.equal(s.api.getState().worldRules.scope, 'player'); assert.equal(s.api.getState().worldRules.target.id, PLAYER.id); assert(s.api.getState().message.includes(PLAYER.name)); assert.equal(s.server.world.current.effects.production.rice, 0); s.api.close();
});
test('choosing another player clears prior paid consent while preserving the draft', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT); await s.api.interpretRules(); assert(s.api.prepareRuleText());
  await select(s, SECOND); assert.equal(s.api.getState().ruleTextDraft, TEXT); assert.equal(s.api.getState().ruleInterpretation, null); assert(!s.api.getState().hasConfirmation); assert.equal(s.api.prepareRuleText(), false); assert.equal(s.adoptions().length, 0);
  assert(await s.api.interpretRules()); assert.equal(s.interpretations()[1].opts.data.targetPlayerId, SECOND.id); s.api.close();
});
test('an explicit ordinary value can create and clear an override without changing the numeric value', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText('兵糧生産を通常に戻す');
  assert(await s.api.interpretRules()); assert.equal(s.api.getState().ruleInterpretation.changes.length, 0); assert(s.api.getState().ruleInterpretation.canApply); assert(s.api.prepareRuleText()); assert(await s.api.confirm());
  assert.deepEqual(copy(s.api.getState().worldRules.current.overrideFields), ['production.rice']);
  s.api.setRuleText('個別指定を解除して全体に従う'); assert(await s.api.interpretRules()); assert(s.api.getState().ruleInterpretation.clearOverrides); assert.equal(s.api.getState().ruleInterpretation.changes.length, 0); assert(s.api.prepareRuleText()); assert(await s.api.confirm()); assert.deepEqual(copy(s.api.getState().worldRules.current.overrideFields), []); s.api.close();
});
test('a player name in the text selects the resolved scope without a second charge', async () => {
  const s = targetSetup(), text = '「' + PLAYER.name + '」の' + TEXT; await s.api.open({ tab: 'rules' }); s.api.setRuleText(text);
  assert(await s.api.interpretRules()); await drain(); assert.equal(s.interpretations().length, 1); assert(!Object.hasOwn(s.interpretations()[0].opts.data, 'targetPlayerId'));
  assert.equal(s.api.getState().ruleTarget.id, PLAYER.id); assert.equal(s.api.getState().worldRules.target.id, PLAYER.id); assert.equal(s.api.getState().ruleInterpretation.text, text); assert(s.api.prepareRuleText()); assert(await s.api.confirm()); assert.equal(s.adoptions()[0].opts.data.targetPlayerId, PLAYER.id); assert.equal(s.adoptions()[0].opts.data.text, text); assert.equal(s.server.interpretationCommits, 1); s.api.close();
});
test('older scoped reads cannot replace a newer selection', async () => {
  const s = targetSetup(), waits = new Map(); await s.api.open({ tab: 'rules' });
  s.setTargetHandler(async (route, opts, service) => { const result = await service(route, opts), target = new URL(route, 'https://fixture.test').searchParams.get('targetPlayerId'); if (!target) return result; const pending = deferred(); waits.set(target, { pending, result }); return pending.promise; });
  assert(s.api.setRuleTarget(PLAYER)); await drain(); assert(s.api.setRuleTarget(SECOND)); await drain();
  waits.get(SECOND.id).pending.resolve(waits.get(SECOND.id).result); await drain(); assert.equal(s.api.getState().worldRules.target.id, SECOND.id);
  waits.get(PLAYER.id).pending.resolve(waits.get(PLAYER.id).result); await drain(); assert.equal(s.api.getState().worldRules.target.id, SECOND.id); assert.equal(s.api.getState().ruleTarget.id, SECOND.id); s.api.close();
});
test('selection and original text survive reload in the owning account only', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT); s.api.close();
  const restored = targetSetup({ server: s.server, storage: s.storage }); await restored.api.open({ tab: 'rules' }); assert.equal(restored.api.getState().ruleTarget.id, PLAYER.id); assert.equal(restored.api.getState().ruleTextDraft, TEXT); assert.equal(restored.api.getState().worldRules.target.id, PLAYER.id);
  restored.setContext(access(OTHER)); const state = restored.api.getState(); assert.equal(state.ruleTarget, null); assert.equal(state.ruleTextDraft, ''); assert.deepEqual(copy(state.rulePlayers), []); assert.equal(state.rulePlayerQuery, ''); restored.api.close();
});
test('in-flight payment locks scope and retains its original target through lost-response recovery', async () => {
  const s = targetSetup(), pending = deferred(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT);
  s.setTargetHandler((route, opts, service) => route.endsWith('/interpret') ? pending.promise : service(route, opts)); const request = s.api.interpretRules();
  assert.equal(s.api.setRuleTarget(SECOND), false); assert.equal(s.api.setRuleTarget(null), false); assert.equal(s.api.setRulePlayerQuery('織田'), false); assert.equal(await s.api.searchRulePlayers(), false);
  const original = copy(s.interpretations()[0].opts); await s.service('/insei/rules/interpret', original); pending.reject(Error('lost response')); assert.equal(await request, false); assert(s.api.getState().hasPending); s.api.close();
  const restored = targetSetup({ server: s.server, storage: s.storage }); await restored.api.open({ tab: 'rules' }); assert.equal(restored.api.getState().ruleInterpretPending.targetPlayerId, PLAYER.id); assert.equal(restored.api.setRuleTarget(SECOND), false); assert(await restored.api.retry()); assert.deepEqual(restored.interpretations()[0].opts, original); assert.equal(s.server.interpretationCommits, 1); assert.equal(restored.api.getState().ruleTarget.id, PLAYER.id); restored.api.close();
});
test('a late payment after an account switch cannot publish target selection or a paid summary to that account', async () => {
  const s = targetSetup(), pending = deferred(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT);
  s.setTargetHandler((route, opts, service) => route.endsWith('/interpret') ? pending.promise : service(route, opts)); const request = s.api.interpretRules(), paid = await s.service('/insei/rules/interpret', s.interpretations()[0].opts);
  s.setContext(access(OTHER)); pending.resolve(paid); assert.equal(await request, false); const state = s.api.getState(); assert.equal(state.ruleTarget, null); assert.equal(state.ruleInterpretation, null); assert.equal(state.ruleInterpretPending, null); assert.equal(state.message, ''); assert.equal(s.get('.insei-dialog'), null); s.api.close();
});
test('mismatched paid and adoption target receipts remain recoverable instead of authorizing another player', async () => {
  for (const stage of ['interpret', 'adopt']) {
    const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT);
    if (stage === 'adopt') { assert(await s.api.interpretRules()); assert(s.api.prepareRuleText()); }
    s.setTargetHandler(async (route, opts, service) => { const result = await service(route, opts); if (route.endsWith('/' + stage)) { const row = stage === 'interpret' ? result.interpretation : result.receipt; row.target = copy(SECOND); row.scopeLabel = SECOND.name + 'の全拠点'; } return result; });
    assert.equal(await (stage === 'interpret' ? s.api.interpretRules() : s.api.confirm()), false, stage); assert(s.api.getState().hasPending, stage); assert.equal(s.api.getState().message, '', stage); assert.equal(s.api.prepareRuleText(), false, stage);
    s.setTargetHandler(null); assert(await s.api.retry(), stage); assert.equal(s.server.interpretationCommits, 1); assert.equal(s.server.ruleCommits, stage === 'adopt' ? 1 : 0); s.api.close();
  }
});
test('a lost adoption keeps its target ID after rename and retries the same committed operation once', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT); await s.api.interpretRules(); s.api.prepareRuleText();
  s.setTargetHandler(async (route, opts, service) => { const result = await service(route, opts); if (route.endsWith('/adopt')) throw Error('lost committed receipt'); return result; }); assert.equal(await s.api.confirm(), false); const original = copy(s.adoptions()[0].opts); s.api.close();
  s.server.players[0].name = '改名済み'; s.server.players[1].name = PLAYER.name;
  const restored = targetSetup({ server: s.server, storage: s.storage }); await restored.api.open({ tab: 'rules' }); assert.equal(restored.api.getState().rulesPending.targetPlayerId, PLAYER.id); assert(await restored.api.retry()); assert.deepEqual(restored.adoptions()[0].opts, original); assert.equal(s.server.ruleCommits, 1); assert.equal(restored.api.getState().ruleTarget.id, PLAYER.id); assert.equal(restored.api.getState().worldRules.target.id, PLAYER.id); restored.api.close();
});
test('HTML-like display names are escaped in search, current rules, summary and confirmation', async () => {
  const s = targetSetup(), target = { id: PLAYER.id, name: '<img src=x onerror=bad()>' }; s.server.players[0] = target;
  await s.api.open({ tab: 'rules' }); s.api.setRulePlayerQuery('img'); assert(await s.api.searchRulePlayers()); assert.equal(s.get('img'), null); await select(s, target); assert.equal(s.get('img'), null);
  s.api.setRuleText(TEXT); assert(await s.api.interpretRules()); assert(s.get('.insei-rule-interpretation').textContent.includes(target.name)); assert(s.api.prepareRuleText()); assert(s.get('.insei-rule-confirm').textContent.includes(target.name)); assert.equal(s.get('img'), null); s.api.close();
});
test('a vanished selected player never silently falls back to global application', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); s.api.setRuleText(TEXT); s.server.players = s.server.players.filter(player => player.id !== PLAYER.id);
  assert.equal(await s.api.refreshRules(), false); assert.equal(s.api.getState().ruleTarget.id, PLAYER.id); assert.equal(await s.api.interpretRules(), false); assert.equal(s.api.prepareRuleText(), false); assert(!s.api.getState().hasPending); assert.equal(s.adoptions().length, 0); assert.equal(s.server.interpretationCommits, 0); assert(s.api.setRuleTarget(SECOND)); await drain(); assert.equal(s.api.getState().worldRules.target.id, SECOND.id); s.api.close();
});
test('switching explicitly back to the global scope omits target identity from new requests', async () => {
  const s = targetSetup(); await s.api.open({ tab: 'rules' }); await select(s); await select(s, null); s.api.setRuleText(TEXT);
  assert(await s.api.interpretRules()); assert(!Object.hasOwn(s.interpretations()[0].opts.data, 'targetPlayerId')); assert(s.api.prepareRuleText()); assert(await s.api.confirm()); assert(!Object.hasOwn(s.adoptions()[0].opts.data, 'targetPlayerId')); assert.equal(s.api.getState().worldRules.scope, 'all-bases'); s.api.close();
});

if (require.main === module) initialize().then(async () => { for (const [name, run] of tests) { await run(); console.log('PASS ' + name); } console.log(tests.length + ' player-targeted Insei UI scenarios passed. No live requests.'); }).catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { targetSetup, initialize, PLAYER, SECOND, TEXT };
