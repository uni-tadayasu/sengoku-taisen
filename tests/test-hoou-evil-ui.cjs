'use strict';
// Isolated commands and tax ledgers. No request reaches a live account.
const assert = require('node:assert/strict');
const { setup, view, publicView, access, drain, deferred, copy, init, OWNER, OTHER, RIGHT, NOW } = require('./test-insei-ui.cjs');
const { storageFixture } = require('./test-events-ui.cjs');
const KEYS = ['gold', 'rice', 'wood', 'stone'];
const amounts = n => Object.fromEntries(KEYS.map(key => [key, n]));
const names = { curse: '枯国の呪詛', halve: '軍勢半滅', tax: '仏罰徴税', pay: '仏罰徴税の納付' };
function hoouView() { const snapshot = view(); Object.assign(snapshot.holder, { kind: 'cloistered-emperor', title: '法皇' }); return snapshot; }
function dueTax() { return { id: 'ct_test-tax', actorId: OWNER, actorName: '試験法皇', targetId: OTHER, targetName: '試験領主', amounts: amounts(100), createdAt: NOW, dueAt: NOW + 600000, status: 'pending', castleId: null, castleName: null }; }
function evilSetup(options = {}) {
  const s = setup({ snapshot: hoouView(), ...options }), server = s.server;
  server.evilReceipts ||= new Map(); server.evilTaxes ||= []; server.evilCommits ||= 0; server.troops ??= 101;
  let handler = null;
  const dto = () => {
    const available = server.snapshot.available && server.snapshot.holder?.kind === 'cloistered-emperor' && s.context().playerId === OWNER;
    return { version: 1, available, reason: available ? null : '法皇専用です。', holder: hoouView().holder, serverNow: NOW, rules: { curseDurationMs: 600000, taxDurationMs: 600000, taxPercent: 10 }, targets: available ? [{ id: OTHER, name: '試験領主' }] : [], nextCursor: null, history: available ? [...server.evilReceipts.values()].slice(-30).reverse().map(copy) : [], incomingTaxes: server.evilTaxes.filter(tax => tax.targetId === s.context().playerId).map(copy), outgoingTaxes: available ? server.evilTaxes.filter(tax => tax.actorId === OWNER).map(copy) : [] };
  };
  const service = async (route, opts = {}) => {
    if (!route.startsWith('/insei/evil')) return s.base(route, opts);
    if (opts.method !== 'POST') return { ok: true, evil: dto() };
    const p = opts.data, previous = server.evilReceipts.get(p.requestId);
    if (previous) return { ok: true, evil: dto(), receipt: copy(previous), idempotent: true };
    assert.equal(p.confirmed, true);
    const receipt = { id: p.requestId, action: p.action, name: names[p.action], at: NOW, target: { id: p.action === 'pay' ? OWNER : p.targetPlayerId, name: p.action === 'pay' ? '試験法皇' : '試験領主' } };
    if (p.action === 'pay') {
      assert.deepEqual(Object.keys(p).sort(), ['action', 'taxId', 'requestId', 'confirmed'].sort());
      const tax = server.evilTaxes.find(row => row.id === p.taxId && row.targetId === s.context().playerId); assert(tax); assert.equal(tax.status, 'pending');
      Object.assign(receipt, { taxId: tax.id, amounts: copy(tax.amounts), paidAmounts: copy(tax.amounts) }); tax.status = 'paid';
    } else {
      assert.equal(p.successionId, RIGHT); assert.equal(p.targetPlayerId, OTHER); assert.equal(s.context().playerId, OWNER);
      if (p.action === 'curse') Object.assign(receipt, { startElapsedMs: 10000, endElapsedMs: 610000 });
      if (p.action === 'halve') { receipt.troopsBefore = server.troops; receipt.removedTroops = Math.floor(server.troops / 2); server.troops -= receipt.removedTroops; receipt.troopsAfter = server.troops; }
      if (p.action === 'tax') { const tax = dueTax(); tax.id = 'ct_' + p.requestId; server.evilTaxes.push(tax); receipt.tax = copy(tax); }
    }
    server.evilCommits++; server.evilReceipts.set(p.requestId, copy(receipt)); return { ok: true, evil: dto(), receipt, idempotent: false };
  };
  s.setHandler((route, opts) => handler ? handler(route, opts, service) : service(route, opts));
  return { ...s, dto, service, setEvilHandler: fn => { handler = fn; } };
}
const tests = [], test = (name, fn) => tests.push([name, fn]);
test('only the current hoou defaults to four commands; visitors can pay but cannot curse', async () => {
  const h = evilSetup(); assert(await h.api.open()); assert.equal(h.api.getState().tab, 'evil'); assert(h.get('#insei-tab-evil')); assert(h.get('.insei-other-government')); assert.equal(h.posts().length, 0); h.api.close();
  const v = evilSetup({ context: access(OTHER), snapshot: publicView() }); v.server.evilTaxes.push(dueTax()); assert(await v.api.open({ tab: 'tithes' })); assert.equal(v.get('#insei-tab-evil'), null); assert.equal(v.api.setEvilTarget(OTHER), false); assert.equal(v.api.prepareEvil('curse'), false); assert(v.get('[data-insei="evil-pay"]')); assert(v.api.prepareEvil('pay', dueTax().id)); v.api.close();
  const r = evilSetup({ context: { ...access(), writable: false, gameWritable: false } }); await r.api.open(); assert(r.api.setEvilTarget(OTHER)); assert.equal(r.api.prepareEvil('halve'), false); assert(r.get('#insei-evil-halve').disabled); assert.equal(r.posts().length, 0); r.api.close();
});
test('selected recipient and exact effects must be reviewed before a single command', async () => {
  for (const action of ['curse', 'halve', 'tax']) {
    const s = evilSetup(); await s.api.open({ tab: action === 'tax' ? 'tithes' : 'evil' }); assert.equal(s.api.prepareEvil(action), false); assert(s.api.setEvilTarget(OTHER)); assert(s.api.prepareEvil(action));
    const text = s.get('.insei-evil-confirm').textContent; assert(text.includes('試験領主')); assert(text.includes(names[action])); assert.equal(s.posts().length, 0);
    if (action === 'curse') { assert(text.includes('同じ量のマイナス')); assert(text.includes('0が下限')); }
    if (action === 'halve') assert(text.includes('奇数'));
    if (action === 'tax') { assert(text.includes('現実時間')); assert(text.includes('10%')); assert(text.includes('ランダム')); }
    s.click('cancel'); assert.equal(s.posts().length, 0); assert(s.api.prepareEvil(action)); assert(await s.api.confirm()); assert.equal(s.server.evilCommits, 1); assert(!s.api.getState().hasPending); assert(s.api.getState().message.includes('試験領主')); if (action === 'halve') assert.equal(s.server.troops, 51); s.api.close();
  }
});
test('unknown outcome survives reload and replays the original ID without halving twice', async () => {
  const s = evilSetup(); await s.api.open(); s.api.setEvilTarget(OTHER); let lost = false;
  s.setEvilHandler(async (route, opts, service) => { const r = await service(route, opts); if (opts.method === 'POST' && !lost) { lost = true; throw Error('lost committed response'); } return r; });
  s.api.prepareEvil('halve'); assert.equal(await s.api.confirm(), false); assert.equal(s.server.troops, 51); assert(s.api.getState().hasPending); assert.equal(s.api.setEvilTarget(null), false); assert.equal(s.api.prepare('duty', 'audience'), false); const request = copy(s.posts()[0].opts.data); s.api.close();
  const restored = evilSetup({ server: s.server, storage: s.storage }); await restored.api.open(); assert(restored.api.getState().hasPending); assert(await restored.api.retry()); assert.deepEqual(restored.posts()[0].opts.data, request); assert.equal(restored.server.troops, 51); assert.equal(restored.server.evilCommits, 1); assert(!restored.api.getState().hasPending); restored.api.close();
});
test('the recipient pays the reviewed amount to the right hoou and can recover a lost receipt', async () => {
  const s = evilSetup({ context: access(OTHER), snapshot: publicView() }); s.server.evilTaxes.push(dueTax()); await s.api.open({ tab: 'tithes' }); assert(s.api.prepareEvil('pay', dueTax().id));
  const text = s.get('.insei-evil-confirm').textContent; for (const expected of ['試験法皇', '金銭', '兵糧', '木材', '石材', '100', '納期限']) assert(text.includes(expected)); assert.equal(s.posts().length, 0);
  let lost = false; s.setEvilHandler(async (route, opts, service) => { const r = await service(route, opts); if (opts.method === 'POST' && !lost) { lost = true; throw Error('lost'); } return r; });
  assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending); assert.equal(s.server.evilTaxes[0].status, 'paid'); assert(await s.api.retry()); assert.equal(s.server.evilCommits, 1); assert(!s.api.getState().hasPending); assert.equal(s.get('[data-insei="evil-pay"]'), null); s.api.close();
});
test('expired demands expose no payment action and definitive refusal permits another command', async () => {
  const p = evilSetup({ context: access(OTHER), snapshot: publicView() }); const tax = dueTax(); tax.createdAt = NOW - 600001; tax.dueAt = NOW - 1; p.server.evilTaxes.push(tax); await p.api.open({ tab: 'tithes' }); assert(p.get('[data-insei="evil-pay"]').disabled); assert.equal(p.api.prepareEvil('pay', tax.id), false); assert.equal(p.posts().length, 0); p.api.close();
  const h = evilSetup(); await h.api.open(); h.api.setEvilTarget(OTHER); h.setEvilHandler((route, opts, service) => { if (opts.method === 'POST') throw Object.assign(Error('この領主には納期限前の徴税があります。'), { status: 409, code: 'CLOISTERED_TAX_PENDING' }); return service(route, opts); }); h.api.prepareEvil('tax'); assert.equal(await h.api.confirm(), false); assert(!h.api.getState().hasPending); assert(h.api.getState().error.includes('納期限前')); assert(h.api.prepareEvil('curse')); h.api.close();
});
test('mismatched ID, action, target and troop receipts stay unresolved', async () => {
  for (const change of ['id', 'action', 'target', 'troops']) {
    const s = evilSetup(); await s.api.open(); s.api.setEvilTarget(OTHER); s.api.prepareEvil('halve');
    s.setEvilHandler(async (route, opts, service) => { const r = await service(route, opts); if (opts.method === 'POST') { if (change === 'id') r.receipt.id = 'wrong'; if (change === 'action') r.receipt.action = 'curse'; if (change === 'target') r.receipt.target.id = OWNER; if (change === 'troops') r.receipt.troopsAfter++; } return r; });
    assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending, change); assert.equal(s.api.getState().message, ''); assert.equal(s.server.evilCommits, 1); s.api.close();
  }
});
test('account changes during a command cannot disclose or report the previous owner result', async () => {
  const s = evilSetup(); await s.api.open(); s.api.setEvilTarget(OTHER); s.api.prepareEvil('curse'); const waiting = deferred(); s.setEvilHandler((route, opts, service) => opts.method === 'POST' ? waiting.promise : service(route, opts));
  const command = s.api.confirm(); const reply = await s.service('/insei/evil', s.posts()[0].opts); s.setContext(access(OTHER)); waiting.resolve(reply); assert.equal(await command, false); assert.equal(s.api.getState().evil, null); assert.equal(s.get('.insei-dialog'), null); assert.equal(s.api.getState().message, ''); assert(s.storage.getItem('sengoku-insei-evil-pending-v1:' + OWNER));
});
test('failed durable storage prevents any destructive send and double click emits once', async () => {
  for (const silent of [false, true]) { const storage = storageFixture(); storage.setItem = () => { if (!silent) throw Error('blocked'); }; const s = evilSetup({ storage }); await s.api.open(); s.api.setEvilTarget(OTHER); s.api.prepareEvil('halve'); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 0); s.api.close(); }
  const s = evilSetup(); await s.api.open(); s.api.setEvilTarget(OTHER); s.api.prepareEvil('halve'); const waiting = deferred(); s.setEvilHandler((route, opts, service) => opts.method === 'POST' ? waiting.promise : service(route, opts)); const first = s.api.confirm(); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 1); waiting.resolve(await s.service('/insei/evil', s.posts()[0].opts)); assert(await first); assert.equal(s.server.evilCommits, 1); s.api.close();
});
(async () => { await init(); for (const [name, run] of tests) { await run(); console.log('PASS ' + name); } console.log(tests.length + ' hoou UI scenarios passed. No live requests.'); })().catch(error => { console.error(error); process.exitCode = 1; });
