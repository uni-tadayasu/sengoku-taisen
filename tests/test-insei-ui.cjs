/* Private in-memory UI contracts; never contacts or modifies live players. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { documentFixture, storageFixture } = require('./test-events-ui.cjs');
const source = fs.readFileSync(require.resolve('../insei.js'), 'utf8');
const copy = v => JSON.parse(JSON.stringify(v));
const OWNER = 'u_' + '1'.repeat(32), OTHER = 'u_' + '2'.repeat(32), RIGHT = 'retirement_' + 'a'.repeat(32);
const NOW = Date.parse('2026-11-28T04:00:00Z'), RESET = Date.parse('2026-11-28T20:00:00Z');
const reward = () => ({ gold: 600, rice: 600, wood: 300, stone: 300, magatama: 20 });
const access = (id = OWNER) => ({ playerId: id, epoch: 1, accountEpoch: 1, privilegeEpoch: 1, user: { id, name: '試験上皇' }, pending: false, banned: false, connected: true, writable: true, gameWritable: true });
function view() {
  return { version: 1, available: true, reason: null, holder: { id: OWNER, name: '後桜町', title: '上皇', kind: 'retired-emperor', successionId: RIGHT }, serverNow: NOW, calendar: { day: '2026-11-28', nextResetAt: RESET, resetHour: 5, timeZone: 'Asia/Tokyo' }, revision: 0, policyId: 'balanced', policyChangedToday: false, resources: { gold: 50000, rice: 50000, wood: 50000, stone: 50000, magatama: 500 }, authority: { points: 0, level: 1, name: '院政の始まり', levelStart: 0, nextLevelAt: 100, totalLevels: 5, cap: 1500 }, dailyReward: reward(),
    policies: ['balanced', 'agriculture', 'commerce', 'culture'].map((id, i) => ({ id, name: ['融和の院政', '農政振興', '商業振興', '寺社・文化振興'][i], description: '評定の褒賞を配分します。', selected: i === 0, canSelect: i !== 0, reason: i === 0 ? '現在の施政方針です。' : null, reward: reward() })),
    duties: ['audience', 'relief', 'temples'].map((id, i) => ({ id, name: ['評定', '領民救済', '寺社整備'][i], description: '本日の政務を執り行います。', cost: i === 1 ? { rice: 2000 } : i === 2 ? { wood: 1000, stone: 1000 } : {}, reward: i === 0 ? reward() : {}, authorityReward: i === 0 ? 10 : 15, claimed: false, canComplete: true, reason: null })),
    decrees: ['peace', 'harvest', 'commerce', 'culture', 'relief', 'temples'].map(id => ({ id, name: id === 'peace' ? '天下安寧の院宣' : '院宣・' + id, text: '諸国の融和を願い、領民の安寧と穏やかな世の実現に努めるべし。', authorityReward: 5, claimed: false, canIssue: true, reason: null })),
    history: [], proclamations: [] };
}
function publicView(holder = true) {
  const v = view(); v.available = false; v.reason = '現在の院政と公開された院宣を閲覧できます。';
  if (!holder) v.holder = null;
  v.resources = Object.fromEntries(Object.keys(v.resources).map(key => [key, 0]));
  for (const p of v.policies) { p.canSelect = false; p.reason = '現在の上皇・法皇本人だけが操作できます。'; }
  for (const d of v.duties) { d.canComplete = false; d.reason = '現在の上皇・法皇本人だけが操作できます。'; }
  for (const d of v.decrees) { d.canIssue = false; d.reason = '現在の上皇・法皇本人だけが操作できます。'; }
  return v;
}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const drain = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
function setup({ context = access(), snapshot = view(), storage = storageFixture(), server = null } = {}) {
  let who = copy(context), handler = null, flushHandler = null, sequence = 0, elapsed = 0, tick = null;
  server ||= { snapshot: copy(snapshot), receipts: new Map(), commits: 0 };
  const { doc, entry } = documentFixture(), calls = [], toasts = [], sounds = [];
  doc.body.appendChild = node => doc.body.append(node);
  const base = async (route, opts = {}) => {
    if (opts.method !== 'POST') return { ok: true, insei: copy(server.snapshot) };
    assert.equal(route, '/insei/action');
    assert.deepEqual(Object.keys(opts.data).sort(), ['confirmed', 'day', 'governanceRevision', 'kind', 'requestId', 'successionId', 'targetId']);
    const p = opts.data, stored = server.receipts.get(p.requestId);
    if (stored) return { ok: true, insei: copy(server.snapshot), receipt: copy(stored), idempotent: true };
    assert.equal(p.confirmed, true); assert.equal(p.successionId, RIGHT);
    const group = { policy: 'policies', duty: 'duties', decree: 'decrees' }[p.kind], item = server.snapshot[group].find(i => i.id === p.targetId);
    assert(item);
    const receipt = { id: p.requestId, kind: p.kind, targetId: p.targetId, name: item.name, at: NOW, day: p.day, cost: copy(item.cost || {}), reward: copy(p.kind === 'policy' ? {} : item.reward || {}), authorityGained: item.authorityReward || 0, authorityOffered: item.authorityReward || 0, offeredReward: copy(p.kind === 'policy' ? {} : item.reward || {}), successionId: RIGHT };
    if (p.kind === 'duty') { item.claimed = true; item.canComplete = false; item.reason = '本日は完了しています。'; }
    if (p.kind === 'decree') { receipt.proclamation = { id: p.requestId, templateId: p.targetId, title: item.name, text: item.text, actorId: OWNER, actorName: server.snapshot.holder.name, actorTitle: server.snapshot.holder.title, at: NOW, day: p.day }; server.snapshot.proclamations.unshift(copy(receipt.proclamation)); for (const decree of server.snapshot.decrees) { decree.claimed = true; decree.canIssue = false; decree.reason = '本日は発布済みです。'; } }
    if (p.kind === 'policy') { server.snapshot.policyId = item.id; server.snapshot.policyChangedToday = true; for (const policy of server.snapshot.policies) { policy.selected = policy.id === item.id; policy.canSelect = false; } }
    server.snapshot.revision++; server.snapshot.history.unshift(copy(receipt)); server.receipts.set(p.requestId, copy(receipt)); server.commits++;
    return { ok: true, insei: copy(server.snapshot), receipt, idempotent: false };
  };
  const scope = { console, Date, Intl, JSON, Math, Promise, Object, Set, document: doc, localStorage: storage, performance: { now: () => elapsed }, crypto: { randomUUID: () => 'gov_request_' + ++sequence }, setInterval: cb => { tick = cb; return 1; }, clearInterval: () => { tick = null; },
    SengokuCloudSync: { flush: async () => flushHandler ? flushHandler() : { ok: true } },
    SengokuBridge: { getExpansionAccess: () => copy(who), requestExpansion: (route, opts) => { calls.push({ route, opts: copy(opts), owner: who.playerId }); return handler ? handler(route, opts, base) : base(route, opts); }, toast: (...args) => toasts.push(args), playInterfaceSound: type => sounds.push(type) }, SengokuShogunate: { open: () => {} } };
  scope.window = scope; vm.createContext(scope); vm.runInContext(source, scope);
  const api = scope.SengokuInsei, get = selector => doc.querySelector(selector);
  const click = (action, target) => { const nodes = doc.querySelectorAll('[data-insei="' + action + '"]'), node = target ? nodes.find(n => n.getAttribute('data-target') === target || n.getAttribute('data-tab') === target) : nodes[0]; assert(node, 'Missing action ' + action + ' ' + target); get('.insei-dialog').dispatch('click', node); };
  return { api, scope, doc, get, click, entry, storage, server, calls, toasts, sounds, base, posts: () => calls.filter(c => c.opts.method === 'POST'), setHandler: fn => { handler = fn; }, setFlush: fn => { flushHandler = fn; }, setContext: c => { who = copy(c); }, context: () => copy(who), advance: ms => { elapsed += ms; tick?.(); }, hasTimer: () => Boolean(tick) };
}
const tests = [], test = (name, fn) => tests.push([name, fn]);
test('valid DTO is bounded, verifies authority and strips private role metadata', () => {
  const s = setup(), raw = view(); raw.secret = 'PRIVATE'; raw.holder.isAdmin = true; raw.policies[0].secret = 'PRIVATE';
  assert(s.api.cleanData(raw)); assert(!JSON.stringify(s.api.cleanData(raw)).includes('PRIVATE')); assert(!('isAdmin' in s.api.cleanData(raw).holder));
  for (const mutate of [v => v.calendar.resetHour = 0, v => v.calendar.day = '2026-02-30', v => v.duties[0].cost.gold = -1, v => v.policies[0].reward.gold = Infinity, v => v.authority.level = 6, v => v.authority.cap = 1501, v => v.resources.secret = 1, v => v.history = Array(31).fill({}), v => v.policies[1].selected = true, v => v.holder.kind = 'emperor', v => v.holder.title = '法皇', v => v.holder = null]) { const bad = view(); mutate(bad); assert.equal(s.api.cleanData(bad), null); }
});
test('costly temple duty shows both resource costs and requires explicit confirmation', async () => {
  const s = setup(); assert(await s.api.open()); assert.equal(s.posts().length, 0); s.click('prepare', 'temples');
  const text = s.get('.insei-confirm').textContent; assert(text.includes('木材 1,000')); assert(text.includes('石材 1,000')); assert.equal(s.posts().length, 0);
  s.click('cancel'); assert(!s.api.getState().hasConfirmation); s.click('prepare', 'temples'); s.click('confirm'); await drain(); assert.equal(s.posts().length, 1); assert.equal(s.server.commits, 1); assert(!s.api.getState().hasPending); assert(s.api.getState().message.includes('院威 +15'));
  s.click('close'); assert.equal(s.get('.insei-dialog'), null); assert.equal(s.doc.activeElement, s.entry); assert(!s.hasTimer());
});
test('guest, banned, pending and mismatched identities cannot enter authenticated Insei', async () => {
  for (const change of [{ user: null }, { banned: true }, { pending: true }, { user: { id: OTHER } }]) { const s = setup({ context: { ...access(), ...change } }); assert.equal(await s.api.open(), false); assert.equal(s.calls.length, 0); assert.equal(s.get('.insei-dialog'), null); }
});
test('read-only holders and public visitors never receive actionable or private controls', async () => {
  const readonly = setup({ context: { ...access(), writable: false, gameWritable: false } }); await readonly.api.open(); assert(readonly.get('.insei-readonly')); assert.equal(readonly.api.prepare('duty', 'audience'), false); assert.equal(await readonly.api.confirm(), false); assert.equal(readonly.posts().length, 0); readonly.api.close();
  for (const holder of [true, false]) {
    const locked = publicView(holder), s = setup({ snapshot: locked, context: access(OTHER) }); assert(await s.api.open()); assert.equal(s.api.getState().tab, 'decrees'); assert.equal(s.get('.insei-balance'), null); assert.equal(s.get('[data-tab="history"]'), null); assert.equal(s.get('[data-insei="prepare"]'), null); assert.equal(s.api.prepare('duty', 'audience'), false); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 0); s.api.close();
  }
  const invalid = publicView(); invalid.resources.gold = 1; assert.equal(readonly.api.cleanData(invalid), null);
  const unsafe = publicView(); unsafe.decrees[0].canIssue = true; assert.equal(readonly.api.cleanData(unsafe), null);
  const mismatched = setup({ context: access(OTHER) }); await mismatched.api.open(); assert.equal(mismatched.api.prepare('duty', 'audience'), false); mismatched.api.close();
});
test('lost committed response survives reload and retries the same operation without a second award', async () => {
  const s = setup(); await s.api.open(); let lost = false;
  s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST' && !lost) { lost = true; throw Error('Response lost'); } return result; });
  s.click('prepare', 'audience'); s.click('confirm'); await drain(); assert.equal(s.server.commits, 1); assert(s.api.getState().hasPending); const original = copy(s.posts()[0].opts.data); s.api.close();
  const restored = setup({ server: s.server, storage: s.storage }); await restored.api.open(); assert(restored.api.getState().hasPending); restored.click('retry'); await drain();
  assert.deepEqual(restored.posts()[0].opts.data, original); assert.equal(s.server.commits, 1); assert(!restored.api.getState().hasPending); assert(restored.api.getState().message.includes('実行済み記録')); restored.api.close();
});
test('the trusted save bridge can recover its retained request ID while semantic receipt bindings remain strict', async () => {
  for (const invalid of [false, true]) {
    const s = setup(); await s.api.open(); s.setHandler(async (route, opts, base) => {
      if (opts.method !== 'POST') return base(route, opts);
      const result = await base(route, { ...opts, data: { ...opts.data, requestId: 'retained_bridge_request' } });
      if (invalid) result.receipt.targetId = 'different-duty';
      return { ...result, effectiveRequestId: 'retained_bridge_request' };
    });
    s.api.prepare('duty', 'audience'); assert.equal(await s.api.confirm(), !invalid); assert.equal(s.api.getState().hasPending, invalid);
    assert.equal(s.server.commits, 1); if (!invalid) assert.equal(s.storage.getItem('sengoku-insei-pending-v1:' + OWNER), null); s.api.close();
  }
});
test('double confirmation and pending state cannot create an additional request', async () => {
  const s = setup(), wait = deferred(); await s.api.open(); s.setHandler((route, opts, base) => opts.method === 'POST' ? wait.promise : base(route, opts));
  s.api.prepare('duty', 'audience'); const first = s.api.confirm(); assert.equal(await s.api.confirm(), false); assert.equal(s.api.prepare('duty', 'relief'), false); assert.equal(s.posts().length, 1);
  wait.resolve(await s.base('/insei/action', s.posts()[0].opts)); assert(await first); assert.equal(s.server.commits, 1); s.api.close();
});
test('durable storage failure and silently discarded writes prevent any expenditure', async () => {
  for (const silent of [false, true]) { const storage = storageFixture(); storage.setItem = () => { if (!silent) throw Error('Storage disabled'); }; const s = setup({ storage }); await s.api.open(); s.api.prepare('duty', 'relief'); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 0); assert(s.api.getState().error); s.api.close(); }
});
test('malformed receipts remain pending but semantic rejections clear pending and refresh', async () => {
  for (const mode of ['malformed', 'shortage', 'retryable']) {
    const s = setup(); await s.api.open(); s.setHandler(async (route, opts, base) => { if (opts.method !== 'POST') return base(route, opts); if (mode === 'malformed') { const result = await base(route, opts); result.receipt.targetId = 'wrong'; return result; } throw Object.assign(Error('資源を確認してください。'), { status: 409, code: 'INSEI_SHORTAGE', retryable: mode === 'retryable' }); });
    s.api.prepare('duty', 'relief'); assert.equal(await s.api.confirm(), false); assert.equal(s.api.getState().hasPending, mode !== 'shortage'); assert(s.api.getState().error); assert.equal(s.api.getState().message, ''); s.api.close();
  }
});
test('identity changes during reads or writes close the dialog and cannot expose stale results', async () => {
  const s = setup(), read = deferred(); s.setHandler(() => read.promise); const opening = s.api.open(); await drain(); s.setContext(access(OTHER)); read.resolve({ ok: true, insei: view() }); assert.equal(await opening, false); assert.equal(s.get('.insei-dialog'), null); assert.equal(s.api.getState().data, null);
  const t = setup(), post = deferred(); await t.api.open(); t.setHandler((route, opts, base) => opts.method === 'POST' ? post.promise : base(route, opts)); t.api.prepare('duty', 'audience'); const writing = t.api.confirm(); const record = copy(t.posts()[0].opts); t.setContext(access(OTHER)); post.resolve(await t.base('/insei/action', record)); assert.equal(await writing, false); assert.equal(t.api.getState().data, null); assert.equal(t.api.getState().message, ''); assert(t.storage.getItem('sengoku-insei-pending-v1:' + OWNER));
});
test('identity change while flushing does not send a private read', async () => {
  const s = setup(), wait = deferred(); s.setFlush(() => wait.promise); const opening = s.api.open(); await drain(); s.setContext(access(OTHER)); wait.resolve({ ok: true }); assert.equal(await opening, false); assert.equal(s.calls.length, 0); assert.equal(s.get('.insei-dialog'), null);
});
test('server-day rollover invalidates reviewed actions without issuing background requests', async () => {
  const s = setup(); await s.api.open(); assert(s.api.prepare('duty', 'relief')); const before = s.calls.length;
  s.advance(RESET - NOW + 1); await drain(); assert(!s.api.getState().hasConfirmation); assert.equal(s.calls.length, before); assert.equal(s.posts().length, 0); assert.equal(await s.api.confirm(), false); assert.equal(s.api.prepare('duty', 'audience'), false);
  for (let i = 0; i < 120; i++) s.advance(1000); await drain(); assert.equal(s.calls.length, before);
  s.server.snapshot.calendar = { day: '2026-11-29', nextResetAt: RESET + 86400000, resetHour: 5, timeZone: 'Asia/Tokyo' }; s.server.snapshot.serverNow = RESET;
  s.click('reload'); await drain(); assert.equal(s.api.getState().data.calendar.day, '2026-11-29'); assert(s.api.prepare('duty', 'audience')); s.api.close();
});
test('cap-limited resource awards show actual credited amounts and keep authority explicit', async () => {
  const snapshot = view(); for (const key of Object.keys(snapshot.resources)) snapshot.resources[key] = 100000000;
  const s = setup({ snapshot }); await s.api.open(); s.api.prepare('duty', 'audience'); assert(s.get('.insei-confirm').textContent.includes('資源の加算なし'));
  s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') result.receipt.reward = {}; return result; });
  assert(await s.api.confirm()); assert(s.api.getState().message.includes('資源は所持上限')); assert(s.api.getState().message.includes('院威 +10')); s.api.close();
});
test('untrusted names are escaped and malformed response cannot replace the verified data', async () => {
  const snapshot = view(); snapshot.holder.name = '<img src=x onerror=evil()>'; snapshot.duties[0].name = '<script>evil()</script>';
  const s = setup({ snapshot }); await s.api.open(); assert.equal(s.get('img'), null); assert.equal(s.get('script'), null); assert(s.get('.insei-content').textContent.includes('<img'));
  s.setHandler(() => ({ ok: true, insei: { ...view(), revision: -1 } })); assert.equal(await s.api.refresh(), false); assert.equal(s.api.getState().data.revision, 0); assert(s.api.getState().error); s.api.close();
});
test('escape closes the dialog and restores focus without losing uncertain operation state', async () => {
  const s = setup(); await s.api.open(); s.get('.insei-dialog').dispatch('cancel'); assert.equal(s.get('.insei-dialog'), null); assert.equal(s.doc.activeElement, s.entry); assert(!s.hasTimer());
});
test('decree confirmation names its public audience and preserves the exact reviewed text', async () => {
  const s = setup(); await s.api.open(); s.click('tab', 'decrees'); s.click('prepare', 'peace');
  assert(s.get('.insei-confirm').textContent.includes('接続中のすべての領主に公開')); assert(s.get('.insei-confirm').textContent.includes(s.server.snapshot.decrees[0].text)); assert(s.get('.insei-confirm').textContent.includes('上皇・後桜町')); assert.equal(s.posts().length, 0);
  assert(await s.api.confirm()); assert.equal(s.server.commits, 1); assert(s.get('.insei-proclamations')); assert.equal(s.api.getState().data.proclamations[0].templateId, 'peace'); assert.equal(s.api.prepare('decree', 'harvest'), false); assert.equal(s.api.getState().data.decrees.filter(d => d.canIssue).length, 0); s.api.close();
});
test('public decree author names and text are escaped with only public fields retained', async () => {
  const snapshot = publicView(); snapshot.proclamations.push({ id: 'proclamation_1', templateId: 'peace', title: '<script>bad()</script>', text: '<img src=x onerror=bad()>', actorId: OWNER, actorName: '<img src=x onerror=evil()>', actorTitle: '法皇', at: NOW, day: '2026-11-28', token: 'PRIVATE', email: 'PRIVATE' });
  const s = setup({ snapshot, context: access(OTHER) }); assert(await s.api.open()); assert.equal(s.get('img'), null); assert.equal(s.get('script'), null); assert(s.get('.insei-proclamations').textContent.includes('<img')); assert(!JSON.stringify(s.api.getState().data).includes('PRIVATE')); s.api.close();
});
test('a receipt from a different retirement term never resolves an uncertain operation', async () => {
  const s = setup(); await s.api.open(); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') result.receipt.successionId = 'different-retirement'; return result; });
  s.api.prepare('duty', 'audience'); assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending); assert.equal(s.api.getState().message, ''); s.api.close();
});
test('title loss removes controls and private balances even when replaying a former committed receipt', async () => {
  const s = setup(); await s.api.open(); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') result.insei = publicView(false); return result; });
  s.api.prepare('duty', 'audience'); assert(await s.api.confirm()); assert(!s.api.getState().data.available); assert.equal(s.get('.insei-balance'), null); assert.equal(s.api.prepare('duty', 'relief'), false); assert(!s.api.getState().hasPending); s.api.close();
});
test('policy selection clearly uses one daily change and does not claim its projected reward', async () => {
  const s = setup(); await s.api.open(); s.click('tab', 'policies'); s.click('prepare', 'agriculture'); assert(s.get('.insei-confirm').textContent.includes('本日の方針変更枠を1回')); assert(s.get('.insei-confirm').textContent.includes('次に行う評定')); assert.equal(s.posts().length, 0);
  assert(await s.api.confirm()); const receipt = s.server.snapshot.history[0]; assert.equal(receipt.kind, 'policy'); assert.deepEqual(receipt.reward, {}); assert.equal(receipt.authorityGained, 0); assert.equal(s.api.getState().data.policyId, 'agriculture'); assert.equal(s.api.prepare('policy', 'commerce'), false); s.api.close();
});
test('failed synchronization prevents even a fresh view from claiming up-to-date resources', async () => {
  const s = setup(); s.setFlush(async () => ({ ok: false })); assert.equal(await s.api.open(), false); assert.equal(s.calls.length, 0); assert.equal(s.api.getState().data, null); assert(s.api.getState().error.includes('同期')); s.api.close();
});
(async () => { for (const [name, run] of tests) { await run(); console.log('PASS ' + name); } console.log(tests.length + ' Insei UI scenarios passed.'); })().catch(error => { console.error(error); process.exitCode = 1; });
