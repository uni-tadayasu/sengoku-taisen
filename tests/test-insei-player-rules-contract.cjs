'use strict';
// Exercise the real Worker/SQLite/parser DTOs through the actual Insei UI.
// External calls are forbidden; every user and save is an isolated local fixture.
const assert = require('node:assert/strict');
const { setup, access, drain, init } = require('./test-insei-ui.cjs');

async function run() {
  await init();
  const [{ harness }, { fixture, post, row }, { initialInseiAccount }] = await Promise.all([
    import('../server/test-support.mjs'), import('../server/test-court-support.mjs'), import('../server/insei-catalog.js')
  ]);
  const fetch = globalThis.fetch; let externalCalls = 0, loseNextAdoption = false, s;
  globalThis.fetch = async () => { externalCalls++; throw Error('Player-rule contract tests cannot contact a live service'); };
  const h = harness(); h.now = Date.UTC(2026, 10, 29, 6);
  try {
    const holder = await fixture(h, '契約確認上皇'), target = await fixture(h, '島津契約確認'), other = await fixture(h, '織田契約確認');
    const term = crypto.randomUUID(); holder.term = term;
    h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id, crypto.randomUUID(), other.user.id, 'player-rule-contract', term, crypto.randomUUID(), '{}', h.now);
    h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id, term, other.user.id, h.now);
    h.sql.prepare('INSERT INTO insei_accounts VALUES(?,?,?,?,?)').run(holder.user.id, JSON.stringify({ ...initialInseiAccount(), authority: 10000 }), 1, crypto.randomUUID(), h.now);
    await h.api('/sync/lease', post(holder, { deviceId: holder.deviceId }));
    s = setup({ context: access(holder.user.id) });
    s.setHandler(async (route, opts) => {
      const body = opts.method === 'POST' ? { ...opts.data, ...(route.endsWith('/adopt') ? { deviceId: holder.deviceId, expectedRevision: row(h, holder).revision } : {}) } : undefined;
      const result = await h.api(route, { method: opts.method, token: holder.token, body, expected: null });
      if (result.response.status >= 400) throw Object.assign(Error(result.data.error.message), { status: result.response.status, code: result.data.error.code });
      if (loseNextAdoption && route.endsWith('/adopt')) { loseNextAdoption = false; throw Error('local fixture lost the committed response'); }
      return result.data;
    });
    assert(await s.api.open({ tab: 'rules' }), s.api.getState().rulesError);
    assert(s.api.getState().worldRules.playerTargets);
    s.api.setRulePlayerQuery('島津'); assert(await s.api.searchRulePlayers(), s.api.getState().rulePlayersError);
    const candidate = s.api.getState().rulePlayers.find(player => player.id === target.user.id); assert(candidate);
    assert(s.api.setRuleTarget(candidate)); await drain();
    // Real Worker reads contain async projection/profile work beyond the fake service.
    assert(await s.api.refreshRules(), s.api.getState().rulesError);
    assert.equal(s.api.getState().worldRules.scope, 'player'); assert.equal(s.api.getState().worldRules.plans.length, 0);

    s.api.setRuleText('兵糧生産を通常に戻す');
    assert(await s.api.interpretRules(), s.api.getState().rulesError);
    assert.equal(s.api.getState().ruleInterpretation.changes.length, 0);
    assert.deepEqual([...s.api.getState().ruleInterpretation.specifiedFields], ['production.rice']);
    assert(s.api.prepareRuleText()); assert(await s.api.confirm(), s.api.getState().error || s.api.getState().rulesError);
    assert.deepEqual([...s.api.getState().worldRules.current.overrideFields], ['production.rice']);
    console.log('PASS actual targeted Worker DTO supports an equal-value individual override in the UI');

    s.api.setRuleText('研究費を無料にする。兵糧生産を2倍にする。');
    assert(await s.api.interpretRules(), s.api.getState().rulesError);
    assert.equal(s.api.getState().ruleInterpretation.effects.researchCostPercent, -100);
    assert(s.api.prepareRuleText()); assert(await s.api.confirm(), s.api.getState().error || s.api.getState().rulesError);
    assert.equal(s.api.getState().worldRules.current.effects.production.rice, 100);
    assert.equal((await h.api('/insei/rules', { token: other.token })).data.worldRules.current.effects.production.rice, 0);
    console.log('PASS actual targeted interpretation and adoption preserve the global rule and other player');

    s.api.setRuleText('個別指定を解除して全体に従う');
    assert(await s.api.interpretRules(), s.api.getState().rulesError); assert(s.api.getState().ruleInterpretation.clearOverrides);
    assert(s.api.prepareRuleText()); assert(await s.api.confirm(), s.api.getState().error || s.api.getState().rulesError);
    assert.equal(s.api.getState().worldRules.current.overrideFields.length, 0); assert.equal(s.api.getState().worldRules.current.effects.production.rice, 0);
    console.log('PASS actual clear-override DTO is reviewed and applied by the UI');

    assert(s.api.setRuleTarget(null)); await drain(); assert(await s.api.refreshRules(), s.api.getState().rulesError);
    const text = 'プレイヤー「' + other.user.name + '」の金銭生産を2倍にする。'; s.api.setRuleText(text);
    assert(await s.api.interpretRules(), s.api.getState().rulesError); assert.equal(s.api.getState().ruleTarget.id, other.user.id);
    assert.equal(s.api.getState().ruleInterpretation.text, text); assert(s.api.prepareRuleText()); assert(await s.api.confirm(), s.api.getState().error || s.api.getState().rulesError);
    assert.equal(s.api.getState().worldRules.target.id, other.user.id); assert.equal(s.api.getState().worldRules.current.effects.production.gold, 100);
    assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM insei_interpretation_requests').get().n, 4);
    assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM insei_world_rule_requests').get().n, 4);
    console.log('PASS actual name resolution reaches selected UI scope and immutable targeted adoption without extra payment');

    s.api.setRuleText('木材生産を2倍にする。'); assert(await s.api.interpretRules(), s.api.getState().rulesError); assert(s.api.prepareRuleText());
    loseNextAdoption = true; assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending);
    const requestId = s.api.getState().rulesPending.requestId;
    h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(other.user.id, 'local contract fixture', holder.user.id, h.now, h.now);
    assert(await s.api.retry(), s.api.getState().error || s.api.getState().rulesError); assert(!s.api.getState().hasPending);
    assert.equal(s.api.getState().worldRules.target.id, other.user.id); assert.equal(s.api.getState().worldRules.available, false);
    assert.equal(s.api.prepareRuleText(), false); assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM insei_world_rule_requests WHERE request_id=?').get(requestId).n, 1);
    assert(s.api.setRuleTarget(candidate)); await drain(); assert(await s.api.refreshRules(), s.api.getState().rulesError); assert.equal(s.api.getState().worldRules.available, true);
    assert.equal(externalCalls, 0);
    console.log('PASS a committed adoption receipt remains recoverable after the target is banned and permits a new active selection');
    console.log(JSON.stringify({ ok: true, scenarios: 5, calls: h.calls, externalCalls }));
  } finally { s?.api.close(); h.close(); globalThis.fetch = fetch; }
}
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
