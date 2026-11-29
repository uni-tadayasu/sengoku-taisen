'use strict';
// Private DOM and in-memory account fixtures; no live players or requests.
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const { setup, view, publicView, access, drain, deferred, copy, init, OWNER, OTHER, RIGHT, NOW } = require('./test-insei-ui.cjs');
const { storageFixture } = require('./test-events-ui.cjs');
const KEYS = ['gold', 'rice', 'wood', 'stone', 'magatama'], CAP = 100000000;
const amounts = value => Object.fromEntries(KEYS.map(key => [key, value]));
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function taxSetup(options = {}) {
  const snapshot = options.snapshot || view();
  if (!options.snapshot) Object.assign(snapshot.holder, { kind: 'cloistered-emperor', title: '法皇' });
  const s = setup({ ...options, snapshot }), server = s.server;
  server.taxTargets ||= [amounts(10000), amounts(20000), amounts(0)]; server.taxReceipts ||= new Map(); server.taxCommits ||= 0;
  let handler = null;
  const taxView = (ratePercent = 10, resource = 'all') => {
    const available = server.snapshot.available && server.snapshot.holder?.kind === 'cloistered-emperor' && server.snapshot.holder.id === s.context().playerId;
    const totals = amounts(0); let chargedCount = 0;
    if (available) for (const player of server.taxTargets) {
      let charged = false;
      for (const key of KEYS) if (resource === 'all' || key === resource) { const amount = Math.floor(player[key] * ratePercent / 100); totals[key] += amount; charged ||= amount > 0; }
      if (charged) chargedCount++;
    }
    const resources = available ? copy(server.snapshot.resources) : amounts(0), capacity = Object.fromEntries(KEYS.map(key => [key, available ? CAP - resources[key] : 0]));
    const reason = !available ? '徴税は現在の法皇本人だけが行えます。' : !chargedCount ? '現在、徴収できる資産はありません。' : KEYS.some(key => totals[key] > capacity[key]) ? '受取後に資産上限を超えるため、税率を下げてください。' : null;
    const targetCount = available ? server.taxTargets.length : 0;
    return { version: 1, available, canCollect: !reason, reason, holder: copy(server.snapshot.holder), serverNow: NOW, ratePercent, resource, targetCount, chargedCount, totals, resources, capacity, quoteToken: available ? hash([RIGHT, ratePercent, resource]) : null, history: available ? [...server.taxReceipts.values()].reverse().slice(0, 20).map(copy) : [] };
  };
  const service = async (route, opts = {}) => {
    if (!route.startsWith('/insei/tax')) return s.base(route, opts);
    if (opts.method !== 'POST') { const url = new URL(route, 'https://fixture.test'); return { ok: true, tax: taxView(Number(url.searchParams.get('ratePercent')), url.searchParams.get('resource')) }; }
    assert.equal(route, '/insei/tax'); const p = opts.data, stored = server.taxReceipts.get(p.requestId);
    if (stored) return { ok: true, tax: taxView(p.ratePercent, p.resource), receipt: copy(stored), idempotent: true };
    assert.deepEqual(Object.keys(p).sort(), ['confirmed', 'contractVersion', 'quoteToken', 'ratePercent', 'requestId', 'resource', 'successionId'].sort());
    assert.equal(p.confirmed, true); assert.equal(p.contractVersion, 1); assert.equal(p.successionId, RIGHT);
    const quoted = taxView(p.ratePercent, p.resource); assert(quoted.canCollect); assert.equal(p.quoteToken, quoted.quoteToken);
    const receipt = { contractVersion: 1, id: p.requestId, kind: 'tax', name: '全国徴税', ratePercent: p.ratePercent, resource: p.resource, targetCount: quoted.targetCount, chargedCount: quoted.chargedCount, totals: copy(quoted.totals), at: NOW, successionId: RIGHT };
    for (const player of server.taxTargets) for (const key of KEYS) if (p.resource === 'all' || p.resource === key) player[key] -= Math.floor(player[key] * p.ratePercent / 100);
    for (const key of KEYS) server.snapshot.resources[key] += receipt.totals[key];
    server.taxCommits++; server.taxReceipts.set(p.requestId, copy(receipt));
    return { ok: true, tax: taxView(p.ratePercent, p.resource), receipt, idempotent: false };
  };
  s.setHandler((route, opts) => handler ? handler(route, opts, service) : service(route, opts));
  return { ...s, taxView, service, setTaxHandler: fn => { handler = fn; } };
}
const tests = [], test = (name, run) => tests.push([name, run]);
test('only the current cloistered emperor can open actionable tax controls', async () => {
  for (const [snapshot, context] of [[view(), access()], [publicView(), access(OTHER)]]) {
    const s = taxSetup({ snapshot, context }); await s.api.open({ tab: 'tax' });
    assert.equal(s.get('#insei-tab-tax'), null); assert.equal(s.get('[data-insei="tax-prepare"]'), null); assert.equal(s.api.prepareTax(), false); assert.equal(await s.api.refreshTax(), false);
    assert(!s.calls.some(call => call.route.startsWith('/insei/tax'))); s.api.close();
  }
  const s = taxSetup({ context: { ...access(), writable: false, gameWritable: false } }); await s.api.open({ tab: 'tax' }); assert(s.get('#insei-tab-tax')); assert(s.get('[data-insei="tax-prepare"]').disabled); assert.equal(s.api.prepareTax(), false); assert.equal(s.posts().length, 0); s.api.close();
});
test('the exact rate, assets, offline audience and aggregate totals require confirmation', async () => {
  const s = taxSetup(); assert(await s.api.open({ tab: 'tax' })); assert.equal(s.posts().length, 0); assert(s.get('.insei-tax').textContent.includes('ログアウト中')); assert(s.get('.insei-tax').textContent.includes('回数制限・待ち時間はありません'));
  assert(s.api.prepareTax()); const text = s.get('.insei-tax-confirm').textContent; assert(text.includes('10%')); assert(text.includes('対象 3人')); assert(text.includes('徴収見込み 2人')); assert(text.includes('3,000')); assert(text.includes('勾玉')); assert.equal(s.posts().length, 0);
  s.click('cancel'); assert(!s.api.getState().hasConfirmation); assert(s.api.prepareTax()); assert(await s.api.confirm()); assert.equal(s.server.taxCommits, 1); assert(!s.api.getState().hasPending); assert(s.api.getState().message.includes('2人')); assert(s.api.getState().message.includes('金銭 3,000')); assert(s.get('.insei-tax-history')); s.api.close();
});
test('a completed tax can immediately be repeated with a new request and updated balance', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' }); const before = copy(s.server.snapshot.resources);
  for (let i = 0; i < 3; i++) { assert(s.api.prepareTax()); assert(await s.api.confirm()); }
  assert.equal(s.server.taxCommits, 3); assert.equal(new Set(s.posts().map(call => call.opts.data.requestId)).size, 3); assert.equal(s.server.snapshot.resources.gold - before.gold, 3000 + 2700 + 2430); assert(s.api.prepareTax());
  const reads = s.calls.length; for (let i = 0; i < 120; i++) s.advance(1000); await drain(); assert.equal(s.calls.length, reads); assert.equal(s.server.taxCommits, 3); s.api.close();
});
test('confirmation authorizes the percentage of execution-time balances and reports actual receipts', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' }); assert(s.api.prepareTax());
  const text = s.get('.insei-tax-confirm').textContent; assert(text.includes('金額と人数は見込み')); assert(text.includes('実行時の各プレイヤーの保存済み資産')); assert(text.includes('10%'));
  s.server.taxTargets[0].gold += 1000; s.server.taxTargets.push(amounts(2000));
  assert(await s.api.confirm()); assert.equal(s.server.taxCommits, 1); assert(s.api.getState().message.includes('3人')); assert(s.api.getState().message.includes('金銭 3,300')); assert(!s.api.getState().hasPending); s.api.close();
});
test('input edits invalidate quotes and accept only an integer percent and known asset', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' });
  for (const rate of ['0', '-1', '101', '1.5', 'NaN', 'Infinity', '1e2', '', ' 10']) { assert.equal(s.api.setTaxRate(rate), false); assert.equal(s.api.getState().tax, null); assert.equal(s.api.prepareTax(), false); assert.equal(await s.api.refreshTax(), false); }
  assert.equal(s.api.setTaxResource('secret'), false); assert(s.api.setTaxRate('25')); assert(s.api.setTaxResource('magatama')); assert.equal(s.api.prepareTax(), false); assert(await s.api.refreshTax()); assert(s.api.prepareTax()); assert(s.get('.insei-tax-confirm').textContent.includes('勾玉の25%')); assert(await s.api.confirm());
  const p = s.posts()[0].opts.data; assert.equal(p.ratePercent, 25); assert.equal(p.resource, 'magatama'); assert(!('reviewed' in p)); const receipt = [...s.server.taxReceipts.values()][0]; assert.deepEqual(receipt.totals, { gold: 0, rice: 0, wood: 0, stone: 0, magatama: 7500 }); s.api.close();
});
test('preview input, focus and scroll remain stable while aggregate status updates', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' }); const rate = s.get('#insei-tax-rate'), body = s.get('.insei-content'); rate.focus(); body.scrollTop = 318;
  rate.value = '30'; s.get('.insei-dialog').dispatch('input', rate); assert.equal(s.get('#insei-tax-rate'), rate); assert.equal(s.doc.activeElement, rate); assert.equal(rate.value, '30'); assert.equal(body.scrollTop, 318); assert(await s.api.refreshTax()); assert.equal(s.get('#insei-tax-rate'), rate); assert.equal(s.doc.activeElement, rate); assert.equal(rate.value, '30'); assert.equal(body.scrollTop, 318); s.api.close();
});
test('cap and empty previews explain the block and never send a levy', async () => {
  for (const mode of ['cap', 'empty']) { const s = taxSetup(); if (mode === 'cap') s.server.snapshot.resources.gold = CAP; else s.server.taxTargets = [amounts(0)]; await s.api.open({ tab: 'tax' }); assert(!s.api.getState().tax.canCollect); assert(s.get('[data-insei="tax-prepare"]').disabled); assert(s.get('.insei-tax').textContent.includes(mode === 'cap' ? '資産上限' : '徴収できる資産')); assert.equal(s.api.prepareTax(), false); assert.equal(s.posts().length, 0); s.api.close(); }
});
test('lost committed responses survive reload and retain the original request without another charge', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' }); let lost = false;
  s.setTaxHandler(async (route, opts, service) => { const result = await service(route, opts); if (opts.method === 'POST' && !lost) { lost = true; throw Error('lost response'); } return result; });
  assert(s.api.prepareTax()); assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending); assert.equal(s.server.taxCommits, 1); assert.equal(s.api.prepare('duty', 'audience'), false); assert.equal(s.api.setTaxRate('20'), false); const original = copy(s.posts()[0].opts.data); s.api.close();
  const restored = taxSetup({ storage: s.storage, server: s.server }); await restored.api.open({ tab: 'tax' }); assert(restored.api.getState().hasPending); assert(await restored.api.retry()); assert.deepEqual(restored.posts()[0].opts.data, original); assert.equal(s.server.taxCommits, 1); assert(!restored.api.getState().hasPending); assert(restored.api.getState().message.includes('実行済み記録')); restored.api.close();
});
test('double confirmation and unavailable durable storage cannot produce additional requests', async () => {
  const s = taxSetup(), waiting = deferred(); await s.api.open({ tab: 'tax' }); s.setTaxHandler((route, opts, service) => opts.method === 'POST' ? waiting.promise : service(route, opts)); s.api.prepareTax(); const first = s.api.confirm(); assert.equal(await s.api.confirm(), false); assert.equal(s.api.prepareTax(), false); assert.equal(s.posts().length, 1); waiting.resolve(await s.service('/insei/tax', s.posts()[0].opts)); assert(await first); assert.equal(s.server.taxCommits, 1); s.api.close();
  for (const silent of [false, true]) { const storage = storageFixture(); storage.setItem = () => { if (!silent) throw Error('disabled'); }; const t = taxSetup({ storage }); await t.api.open({ tab: 'tax' }); t.api.prepareTax(); assert.equal(await t.api.confirm(), false); assert.equal(t.posts().length, 0); t.api.close(); }
});
test('changed quotations clear uncommitted requests and obtain new amounts before reconfirmation', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' }); s.api.prepareTax(); let reject = true;
  s.setTaxHandler((route, opts, service) => { if (opts.method === 'POST' && reject) { reject = false; s.server.taxTargets[0].gold += 1000; throw Object.assign(Error('徴税額が変わりました。'), { status: 409, code: 'INSEI_TAX_QUOTE_CHANGED' }); } return service(route, opts); });
  assert.equal(await s.api.confirm(), false); assert(!s.api.getState().hasPending); assert(!s.api.getState().hasConfirmation); assert.equal(s.api.getState().tax.totals.gold, 3100); assert(s.api.prepareTax()); assert(await s.api.confirm()); assert.equal(s.server.taxCommits, 1); assert.equal(s.posts()[0].opts.data.quoteToken, s.posts()[1].opts.data.quoteToken); s.api.close();
});
test('mismatched receipts remain pending and invalid amounts are never reported as success', async () => {
  for (const field of ['totals', 'ratePercent', 'resource', 'successionId']) { const s = taxSetup(); await s.api.open({ tab: 'tax' }); s.api.prepareTax(); s.setTaxHandler(async (route, opts, service) => { const result = await service(route, opts); if (opts.method === 'POST') { if (field === 'totals') result.receipt.totals.gold = CAP + 1; else result.receipt[field] = field === 'resource' ? 'gold' : field === 'successionId' ? 'other-term' : result.receipt[field] + 1; } return result; }); assert.equal(await s.api.confirm(), false, field); assert(s.api.getState().hasPending, field); assert.equal(s.api.getState().message, ''); assert.equal(s.server.taxCommits, 1); s.api.close(); }
});
test('identity changes during quote reads and writes discard private tax data and messages', async () => {
  const s = taxSetup(), waiting = deferred(); await s.api.open({ tab: 'tax' }); s.setTaxHandler((route, opts, service) => route.startsWith('/insei/tax') ? waiting.promise : service(route, opts)); const read = s.api.refreshTax(); await drain(); const result = s.taxView(); s.setContext(access(OTHER)); waiting.resolve({ ok: true, tax: result }); assert.equal(await read, false); assert.equal(s.api.getState().tax, null); assert.equal(s.get('.insei-dialog'), null);
  const t = taxSetup(), writeWait = deferred(); await t.api.open({ tab: 'tax' }); t.api.prepareTax(); t.setTaxHandler((route, opts, service) => opts.method === 'POST' ? writeWait.promise : service(route, opts)); const write = t.api.confirm(), result2 = await t.service('/insei/tax', t.posts()[0].opts); t.setContext(access(OTHER)); writeWait.resolve(result2); assert.equal(await write, false); assert.equal(t.api.getState().tax, null); assert.equal(t.api.getState().message, ''); assert(t.storage.getItem('sengoku-insei-tax-pending-v1:' + OWNER));
});
test('role loss hides the tax tab and removes previously actionable previews', async () => {
  const s = taxSetup(); await s.api.open({ tab: 'tax' }); s.api.prepareTax(); Object.assign(s.server.snapshot.holder, { kind: 'retired-emperor', title: '上皇' }); await s.api.refresh(); assert.equal(s.get('#insei-tab-tax'), null); assert.equal(s.get('.insei-tax-confirm'), null); assert.equal(s.api.getState().tax, null); assert.equal(s.api.prepareTax(), false); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 0); s.api.close();
});
test('tax validation rejects malformed, over-cap and privacy-leaking unavailable summaries', async () => {
  const s = taxSetup(); const good = s.taxView(); assert(s.api.cleanTax(good)); good.privatePlayers = [{ id: OTHER, assets: amounts(1) }]; good.holder.isAdmin = true; const clean = s.api.cleanTax(good); assert(!('privatePlayers' in clean)); assert(!('isAdmin' in clean.holder));
  for (const mutate of [v => v.ratePercent = 0, v => v.totals.gold = -1, v => v.totals.gold = Infinity, v => v.resources.gold = CAP + 1, v => v.capacity.gold--, v => v.chargedCount = v.targetCount + 1, v => v.canCollect = 'yes', v => v.holder.kind = 'retired-emperor', v => v.quoteToken = 'invalid', v => v.available = false]) { const bad = s.taxView(); mutate(bad); assert.equal(s.api.cleanTax(bad), null, String(mutate)); }
  s.api.close();
});
(async () => { await init(); for (const [name, run] of tests) { await run(); console.log('PASS ' + name); } console.log(tests.length + ' tax UI scenarios passed. No live requests.'); })().catch(error => { console.error(error); process.exitCode = 1; });
