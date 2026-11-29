'use strict';
// Isolated browser fixtures; never requests or alters live player resources.
const assert = require('node:assert/strict');
const { setup, view, publicView, access, drain, deferred, copy, init, OWNER, OTHER, RIGHT, NOW } = require('./test-insei-ui.cjs');
const { storageFixture } = require('./test-events-ui.cjs');
const KEYS = ['gold', 'rice', 'wood', 'stone'], CAP = 100000000;
const amount = value => Object.fromEntries(KEYS.map(key => [key, value]));
const target = (playerId = OTHER, castleId = 'osaka') => ({ playerId, playerName: playerId === OTHER ? '試験領主' : '別の領主', castleId, castleName: castleId === 'osaka' ? '大坂城' : '姫路城' });
function onmyojiSetup(options = {}) {
  const s = setup(options), server = s.server;
  server.onmyojiTargets ||= [target(), target('u_' + '3'.repeat(32))]; server.targetResources ||= amount(10000); server.onmyojiReceipts ||= new Map(); server.onmyojiCommits ||= 0;
  let handler = null;
  const onmyojiView = (query = '', cursor = '') => {
    const holder = server.snapshot.holder, available = Boolean(server.snapshot.available && holder?.id === s.context().playerId);
    const resources = available ? Object.fromEntries(KEYS.map(key => [key, server.snapshot.resources[key]])) : amount(0), capacity = Object.fromEntries(KEYS.map(key => [key, available ? CAP - resources[key] : 0]));
    const targets = available ? server.onmyojiTargets.filter(row => (row.playerName + row.castleName).includes(query)) : [];
    return { version: 1, available, reason: available ? null : '現在の上皇・法皇本人だけが利用できます。', holder: copy(holder), serverNow: NOW, resources, capacity, targets: cursor ? [target(OTHER, 'himeji')] : copy(targets), nextCursor: available && server.paged && !cursor ? 'next_page' : null, history: available ? [...server.onmyojiReceipts.values()].reverse().slice(0, 20).map(copy) : [] };
  };
  const service = async (route, opts = {}) => {
    if (!route.startsWith('/insei/onmyoji')) return s.base(route, opts);
    if (opts.method !== 'POST') { const url = new URL(route, 'https://fixture.test'); return { ok: true, onmyoji: onmyojiView(url.searchParams.get('q') || '', url.searchParams.get('cursor') || '') }; }
    assert.equal(route, '/insei/onmyoji'); const p = opts.data, existing = server.onmyojiReceipts.get(p.requestId);
    if (existing) return { ok: true, onmyoji: onmyojiView(), receipt: copy(existing), idempotent: true };
    assert.deepEqual(Object.keys(p).sort(), ['amounts', 'confirmed', 'contractVersion', 'requestId', 'successionId', 'targetCastleId', 'targetPlayerId'].sort());
    assert.equal(p.confirmed, true); assert.equal(p.contractVersion, 1); assert.equal(p.successionId, RIGHT);
    const chosen = server.onmyojiTargets.find(t => t.playerId === p.targetPlayerId && t.castleId === p.targetCastleId); assert(chosen);
    if (KEYS.some(key => p.amounts[key] > server.targetResources[key])) throw Object.assign(Error('対象領主の所持資源が足りません。指定量を減らしてください。'), { status: 409, code: 'INSEI_ONMYOJI_SHORTAGE' });
    assert(KEYS.every(key => server.snapshot.resources[key] + p.amounts[key] <= CAP));
    const receipt = { contractVersion: 1, id: p.requestId, kind: 'onmyoji', name: '陰陽師の資源奪取', at: NOW, successionId: RIGHT, target: copy(chosen), amounts: copy(p.amounts) };
    for (const key of KEYS) { server.snapshot.resources[key] += p.amounts[key]; server.targetResources[key] -= p.amounts[key]; }
    server.onmyojiCommits++; server.onmyojiReceipts.set(p.requestId, copy(receipt));
    return { ok: true, onmyoji: onmyojiView(), receipt, idempotent: false };
  };
  s.setHandler((route, opts) => handler ? handler(route, opts, service) : service(route, opts));
  return { ...s, onmyojiView, service, setOnmyojiHandler: fn => { handler = fn; } };
}
function select(s, values = { gold: 1000, rice: 2000, wood: 0, stone: 300 }) {
  assert(s.api.setOnmyojiTarget(target()));
  for (const key of KEYS) assert(s.api.setOnmyojiAmount(key, String(values[key])));
}
const tests = [], test = (name, run) => tests.push([name, run]);
test('both retired titles can issue an order while visitors and read-only holders cannot', async () => {
  for (const kind of ['retired-emperor', 'cloistered-emperor']) {
    const snapshot = view(); Object.assign(snapshot.holder, { kind, title: kind === 'cloistered-emperor' ? '法皇' : '上皇' });
    const s = onmyojiSetup({ snapshot }); assert(await s.api.open({ tab: 'onmyoji' })); assert(s.get('#insei-tab-onmyoji')); select(s); assert(s.api.prepareOnmyoji()); assert.equal(s.posts().length, 0); s.api.close();
  }
  const visitor = onmyojiSetup({ snapshot: publicView(), context: access(OTHER) }); await visitor.api.open({ tab: 'onmyoji' }); assert.equal(visitor.get('#insei-tab-onmyoji'), null); assert.equal(visitor.api.prepareOnmyoji(), false); assert.equal(await visitor.api.refreshOnmyoji(), false); assert(!visitor.calls.some(c => c.route.startsWith('/insei/onmyoji'))); visitor.api.close();
  const readonly = onmyojiSetup({ context: { ...access(), writable: false, gameWritable: false } }); await readonly.api.open({ tab: 'onmyoji' }); select(readonly); assert.equal(readonly.api.prepareOnmyoji(), false); assert(readonly.get('[data-insei="onmyoji-prepare"]').disabled); assert.equal(readonly.posts().length, 0); readonly.api.close();
});
test('review names the exact castle, owner and four resource amounts before transferring once', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s); assert(s.get('.insei-onmyoji').textContent.includes('領主で共有')); assert(s.api.prepareOnmyoji());
  const text = s.get('.insei-onmyoji-confirm').textContent; for (const expected of ['大坂城', '試験領主', '金銭', '1,000', '兵糧', '2,000', '石材', '300']) assert(text.includes(expected)); assert(!text.includes('勾玉')); assert.equal(s.posts().length, 0);
  s.click('cancel'); assert(!s.api.getState().hasConfirmation); assert(s.api.prepareOnmyoji()); assert(await s.api.confirm()); assert.equal(s.server.onmyojiCommits, 1); assert.deepEqual(s.server.targetResources, { gold: 9000, rice: 8000, wood: 10000, stone: 9700 }); assert(!s.api.getState().hasPending); assert(s.get('.insei-onmyoji-history')); assert(s.api.getState().message.includes('金銭 1,000')); s.api.close();
});
test('same castle names remain distinct by owner and unlisted targets are rejected', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s); const other = s.server.onmyojiTargets[1]; assert(s.api.setOnmyojiTarget(other)); assert(s.api.prepareOnmyoji()); assert(s.get('.insei-onmyoji-confirm').textContent.includes('別の領主')); assert(await s.api.confirm()); assert.equal(s.posts()[0].opts.data.targetPlayerId, other.playerId);
  assert.equal(s.api.setOnmyojiTarget({ ...target(), playerId: OWNER }), false); assert.equal(s.api.setOnmyojiTarget({ ...target(), castleId: 'invented_castle' }), false); s.api.close();
});
test('integer amounts, at least one positive amount and receive capacity are enforced', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); assert(s.api.setOnmyojiTarget(target())); assert.equal(s.api.prepareOnmyoji(), false);
  for (const bad of ['', '-1', '1.5', 'NaN', 'Infinity', '1e3', ' 10', '100000001']) { assert.equal(s.api.setOnmyojiAmount('gold', bad), false, bad); assert.equal(s.api.prepareOnmyoji(), false); }
  assert.equal(s.api.setOnmyojiAmount('magatama', '100'), false); assert(s.api.setOnmyojiAmount('gold', '100000000')); assert.equal(s.api.prepareOnmyoji(), false); assert(s.get('.insei-onmyoji').textContent.includes('所持上限')); assert(s.api.setOnmyojiAmount('gold', '1000')); assert(s.api.prepareOnmyoji()); assert.equal(s.posts().length, 0); s.api.close();
});
test('target and amount inputs preserve focus, scroll and identity across refresh', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s); const input = s.get('#insei-onmyoji-gold'), body = s.get('.insei-content'); input.focus(); body.scrollTop = 403; input.value = '1234'; s.get('.insei-dialog').dispatch('input', input);
  assert.equal(s.get('#insei-onmyoji-gold'), input); assert.equal(s.doc.activeElement, input); assert.equal(body.scrollTop, 403); assert(await s.api.refreshOnmyoji()); assert.equal(s.get('#insei-onmyoji-gold'), input); assert.equal(input.value, '1234'); assert.equal(s.doc.activeElement, input); assert.equal(body.scrollTop, 403); assert.equal(s.api.getState().onmyojiTarget.playerId, OTHER); s.api.close();
});
test('search and bounded paging keep the chosen target and discard older search results', async () => {
  const s = onmyojiSetup(); s.server.paged = true; await s.api.open({ tab: 'onmyoji' }); select(s); assert(s.get('[data-insei="onmyoji-next"]')); assert(await s.api.refreshOnmyoji(true)); assert(s.calls.some(c => c.route.includes('cursor=next_page'))); assert.equal(s.api.getState().onmyoji.targets[0].castleId, 'himeji'); assert.equal(s.api.getState().onmyojiTarget.castleId, 'osaka');
  const waiting = deferred(); s.setOnmyojiHandler((route, opts, service) => route.startsWith('/insei/onmyoji') ? waiting.promise : service(route, opts)); const read = s.api.refreshOnmyoji(); await drain(); const stale = s.onmyojiView(); assert(s.api.setOnmyojiQuery('違う領主')); waiting.resolve({ ok: true, onmyoji: stale }); assert.equal(await read, false); assert.equal(s.api.getState().onmyojiQuery, '違う領主'); s.api.close();
});
test('editing a search invalidates its previous page cursor without changing the chosen order', async () => {
  const s = onmyojiSetup(); s.server.paged = true; await s.api.open({ tab: 'onmyoji' }); select(s);
  assert(s.api.getState().onmyoji.nextCursor); const chosen = copy(s.api.getState().onmyojiTarget), requested = copy(s.api.getState().onmyojiAmounts), reads = s.calls.length;
  assert(s.api.setOnmyojiQuery('試験領主')); assert.equal(s.api.getState().onmyoji.nextCursor, null); assert.equal(s.get('[data-insei="onmyoji-next"]'), null);
  assert.equal(await s.api.refreshOnmyoji(true), false); assert.equal(s.calls.length, reads); assert.deepEqual(copy(s.api.getState().onmyojiTarget), chosen); assert.deepEqual(copy(s.api.getState().onmyojiAmounts), requested);
  assert(await s.api.refreshOnmyoji()); const search = s.calls[s.calls.length - 1].route; assert(search.includes('?q=')); assert(!search.includes('cursor=')); assert(s.api.getState().onmyoji.nextCursor); assert(await s.api.refreshOnmyoji(true)); assert(s.calls[s.calls.length - 1].route.includes('cursor=next_page')); s.api.close();
});
test('insufficient target stock rejects the whole order then permits a corrected amount', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s, { gold: 11000, rice: 500, wood: 0, stone: 0 }); const before = copy(s.server.snapshot.resources); assert(s.api.prepareOnmyoji()); assert.equal(await s.api.confirm(), false); assert.equal(s.server.onmyojiCommits, 0); assert.deepEqual(s.server.snapshot.resources, before); assert(!s.api.getState().hasPending); assert(s.api.getState().error.includes('足りません')); assert(s.api.setOnmyojiAmount('gold', '1000')); assert(s.api.prepareOnmyoji()); assert(await s.api.confirm()); assert.equal(s.server.onmyojiCommits, 1); s.api.close();
});
test('lost committed responses survive reopening and freeze target and quantities until replay', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s); let lost = false;
  s.setOnmyojiHandler(async (route, opts, service) => { const result = await service(route, opts); if (opts.method === 'POST' && !lost) { lost = true; throw Error('response lost'); } return result; });
  assert(s.api.prepareOnmyoji()); assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending); assert.equal(s.server.onmyojiCommits, 1); assert.equal(s.api.setOnmyojiAmount('gold', '10'), false); assert.equal(s.api.setOnmyojiTarget(null), false); assert.equal(s.api.prepare('duty', 'audience'), false); const original = copy(s.posts()[0].opts.data); s.api.close();
  const restored = onmyojiSetup({ storage: s.storage, server: s.server }); await restored.api.open({ tab: 'onmyoji' }); assert(restored.api.getState().hasPending); assert(await restored.api.retry()); assert.deepEqual(restored.posts()[0].opts.data, original); assert.equal(s.server.onmyojiCommits, 1); assert(!restored.api.getState().hasPending); assert(restored.api.getState().message.includes('実行済み記録')); restored.api.close();
});
test('double submission and storage failures cannot issue an additional order', async () => {
  const s = onmyojiSetup(), waiting = deferred(); await s.api.open({ tab: 'onmyoji' }); select(s); s.setOnmyojiHandler((route, opts, service) => opts.method === 'POST' ? waiting.promise : service(route, opts)); assert(s.api.prepareOnmyoji()); const first = s.api.confirm(); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 1); waiting.resolve(await s.service('/insei/onmyoji', s.posts()[0].opts)); assert(await first); assert.equal(s.server.onmyojiCommits, 1); s.api.close();
  for (const silent of [false, true]) { const storage = storageFixture(); storage.setItem = () => { if (!silent) throw Error('blocked'); }; const t = onmyojiSetup({ storage }); await t.api.open({ tab: 'onmyoji' }); select(t); assert(t.api.prepareOnmyoji()); assert.equal(await t.api.confirm(), false); assert.equal(t.posts().length, 0); t.api.close(); }
});
test('mismatched receipts remain unresolved instead of reporting a different transfer as success', async () => {
  for (const field of ['amount', 'player', 'castle', 'term']) {
    const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s); s.setOnmyojiHandler(async (route, opts, service) => { const result = await service(route, opts); if (opts.method === 'POST') { if (field === 'amount') result.receipt.amounts.gold++; else if (field === 'player') result.receipt.target.playerId = OWNER; else if (field === 'castle') result.receipt.target.castleId = 'himeji'; else result.receipt.successionId = 'different_term'; } return result; });
    assert(s.api.prepareOnmyoji()); assert.equal(await s.api.confirm(), false, field); assert(s.api.getState().hasPending, field); assert.equal(s.api.getState().message, ''); assert.equal(s.server.onmyojiCommits, 1); s.api.close();
  }
});
test('account changes during reads and writes remove private targets and keep unresolved receipts scoped', async () => {
  const s = onmyojiSetup(), waiting = deferred(); await s.api.open({ tab: 'onmyoji' }); s.setOnmyojiHandler((route, opts, service) => route.startsWith('/insei/onmyoji') ? waiting.promise : service(route, opts)); const read = s.api.refreshOnmyoji(); await drain(); const response = s.onmyojiView(); s.setContext(access(OTHER)); waiting.resolve({ ok: true, onmyoji: response }); assert.equal(await read, false); assert.equal(s.api.getState().onmyoji, null); assert.equal(s.get('.insei-dialog'), null);
  const t = onmyojiSetup(), writeWait = deferred(); await t.api.open({ tab: 'onmyoji' }); select(t); t.setOnmyojiHandler((route, opts, service) => opts.method === 'POST' ? writeWait.promise : service(route, opts)); t.api.prepareOnmyoji(); const write = t.api.confirm(), result = await t.service('/insei/onmyoji', t.posts()[0].opts); t.setContext(access(OTHER)); writeWait.resolve(result); assert.equal(await write, false); assert.equal(t.api.getState().onmyoji, null); assert.equal(t.api.getState().message, ''); assert(t.storage.getItem('sengoku-insei-onmyoji-pending-v1:' + OWNER));
});
test('loss of retirement authority removes the tab, selected target and confirmation', async () => {
  const s = onmyojiSetup(); await s.api.open({ tab: 'onmyoji' }); select(s); assert(s.api.prepareOnmyoji()); s.server.snapshot = publicView(false); await s.api.refresh(); assert.equal(s.get('#insei-tab-onmyoji'), null); assert.equal(s.api.getState().onmyoji, null); assert.equal(s.api.getState().onmyojiTarget, null); assert.equal(s.api.prepareOnmyoji(), false); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 0); s.api.close();
});
test('response validation rejects malformed bounds and strips unrelated private metadata', async () => {
  const s = onmyojiSetup(), clean = s.onmyojiView(); clean.holder.isAdmin = true; clean.targets[0].resources = amount(500); const result = s.api.cleanOnmyoji(clean); assert(result); assert(!('isAdmin' in result.holder)); assert(!('resources' in result.targets[0]));
  for (const mutate of [v => v.resources.gold = -1, v => v.capacity.gold++, v => v.resources.magatama = 3, v => v.targets.push(v.targets[0]), v => v.targets[0].playerId = OWNER, v => v.available = false, v => v.holder.title = '天皇', v => v.targets = Array(101).fill(target())]) { const bad = s.onmyojiView(); mutate(bad); assert.equal(s.api.cleanOnmyoji(bad), null, String(mutate)); }
  await s.api.open({ tab: 'onmyoji' }); const reads = s.calls.length; for (let i = 0; i < 120; i++) s.advance(1000); await drain(); assert.equal(s.calls.length, reads); assert.equal(s.posts().length, 0); s.api.close();
});
(async () => { await init(); for (const [name, run] of tests) { await run(); console.log('PASS ' + name); } console.log(tests.length + ' onmyoji UI scenarios passed. No live requests.'); })().catch(error => { console.error(error); process.exitCode = 1; });
