/* Private in-memory UI contracts; never contacts or modifies live players. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { storageFixture } = require('./test-events-ui.cjs');
const { setup: domSetup } = require('./helpers/dom-model.cjs');
const stableDOM = require('../stable-dom.js');
const { bindScrollGeometry } = require('./helpers/scroll-geometry.cjs');
const { interactionFixture } = require('./helpers/interaction-fixture.cjs');
const source = fs.readFileSync(require.resolve('../insei.js'), 'utf8');
const copy = v => JSON.parse(JSON.stringify(v));
const OWNER = 'u_' + '1'.repeat(32), OTHER = 'u_' + '2'.repeat(32), RIGHT = 'retirement_' + 'a'.repeat(32);
const NOW = Date.parse('2026-11-28T04:00:00Z'), RESET = Date.parse('2026-11-28T20:00:00Z');
const reward = () => ({ gold: 600, rice: 600, wood: 300, stone: 300, magatama: 20 });
const access = (id = OWNER) => ({ playerId: id, epoch: 1, accountEpoch: 1, privilegeEpoch: 1, user: { id, name: '試験上皇' }, pending: false, banned: false, connected: true, writable: true, gameWritable: true });
function documentFixture() {
  const { doc } = domSetup(), create = doc.createElement.bind(doc);
  doc.createElement = name => { const node = create(name); node.dispatch = (type, target = node, extra = {}) => node.dispatchEvent({ type, target, ...extra }); return node; };
  const entry = doc.createElement('button'); entry.id = 'insei-entry'; doc.body.appendChild(entry); entry.focus();
  return { doc, entry };
}
let catalog, worldCatalog;
const digest = value => require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
const categories = { policy: 'policies', duty: 'duties', decree: 'decrees', project: 'projects' };
function attachQuotes(snapshot, account, quantity = snapshot.quantity) {
  snapshot.quantity = quantity; snapshot.activePolicies = [...account.activePolicies]; snapshot.authority = catalog.authorityState(account.authority); snapshot.stats = copy(account.stats);
  for (const [kind, group] of Object.entries(categories)) for (const item of snapshot[group]) {
    const enabled = kind === 'policy' ? !account.activePolicies.includes(item.id) : undefined;
    const raw = catalog.quoteInseiAction(account, { kind, targetId: item.id, quantity: ['duty', 'project'].includes(kind) ? quantity : 1, ...(kind === 'policy' ? { enabled } : {}) });
    const actual = Object.fromEntries(Object.entries(raw.reward).map(([key, value]) => [key, Math.min(value, Math.max(0, 100000000 - (snapshot.resources[key] || 0) + (raw.cost[key] || 0)))]));
    item.quote = { kind, targetId: item.id, quantity: raw.quantity, ...(kind === 'policy' ? { enabled } : {}), token: digest([snapshot.revision, kind, item.id, raw.quantity, enabled, raw.cost, raw.reward, raw.projectChanges]), cost: copy(raw.cost), offeredReward: copy(raw.reward), reward: actual, authorityGained: raw.authorityGained, authorityOffered: raw.authorityOffered, projectChanges: copy(raw.projectChanges), completedProjects: copy(raw.completedProjects), unit: copy(raw.unit), effects: copy(raw.effects) };
    if (kind === 'policy') item.selected = !enabled;
    if (kind === 'project') Object.assign(item, account.projects[item.id], { requiredProgress: catalog.projectRequiredProgress(account.projects[item.id].level), maxLevel: null });
    const eligible = snapshot.available && Object.entries(raw.cost).every(([key, value]) => snapshot.resources[key] >= value);
    item[{ policy: 'canSelect', duty: 'canComplete', decree: 'canIssue', project: 'canInvest' }[kind]] = eligible;
    item.reason = eligible ? null : snapshot.available ? '必要な資源が足りません。' : '現在の上皇・法皇本人だけが操作できます。';
  }
  return snapshot;
}
function view() {
  const account = catalog.initialInseiAccount();
  return attachQuotes({ version: 2, available: true, reason: null, holder: { id: OWNER, name: '後桜町', title: '上皇', kind: 'retired-emperor', successionId: RIGHT }, serverNow: NOW, calendar: { day: '2026-11-28', nextResetAt: RESET, resetHour: 5, timeZone: 'Asia/Tokyo' }, revision: 0, quantity: 1, resources: { gold: 500000, rice: 500000, wood: 500000, stone: 500000, magatama: 500 },
    policies: copy(catalog.INSEI_POLICIES), duties: copy(catalog.INSEI_DUTIES), decrees: copy(catalog.INSEI_DECREES), projects: copy(catalog.INSEI_PROJECTS), history: [], proclamations: [] }, account);
}
function publicView(holder = true) {
  const v = view(); v.available = false; v.reason = '現在の院政と公開された院宣を閲覧できます。';
  if (!holder) v.holder = null;
  v.resources = Object.fromEntries(Object.keys(v.resources).map(key => [key, 0])); v.stats = {};
  for (const [kind, group] of Object.entries(categories)) for (const item of v[group]) { item[{ policy: 'canSelect', duty: 'canComplete', decree: 'canIssue', project: 'canInvest' }[kind]] = false; item.reason = '現在の上皇・法皇本人だけが操作できます。'; }
  return v;
}
function refreshWorldQuotes(world) {
  world.plans = copy(worldCatalog.WORLD_RULE_PLANS).map(plan => ({ ...plan, token: world.available ? digest([world.revision, plan.id, world.holder?.successionId]) : '', canAdopt: world.available && plan.id !== world.current.id, reason: !world.available ? '現在の上皇・法皇本人だけが操作できます。' : plan.id === world.current.id ? '現在の天下令です。' : null }));
  world.proposals = worldCatalog.proposeWorldRules(world.analysis, world.goal); return world;
}
function worldView({ available = true, holder = view().holder, goal = 'balanced' } = {}) {
  const current = copy(worldCatalog.WORLD_RULE_PLANS.find(p => p.id === 'neutral'));
  return refreshWorldQuotes({ version: 1, available, reason: available ? null : '天下令を閲覧できます。', holder, revision: 0, serverNow: NOW, goal, scope: 'all-bases', scopeLabel: '全領主の全拠点', analysis: { baseCount: 129, observedPlayers: 12, observedBases: 9, foodShortagePercent: 40, materialShortagePercent: 30, goldShortagePercent: 20, developmentPercent: 35, summary: '12領主・9種類の本拠の保存済み状況を集計。兵糧が少ない領主40%、資材が少ない領主30%。' }, goals: copy(worldCatalog.WORLD_RULE_GOALS), categories: copy(worldCatalog.WORLD_RULE_CATEGORIES), current: { ...current, revision: 0, effectiveElapsedMs: 0, adoptedAt: 0, actorName: '', actorTitle: '' }, history: [] });
}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const drain = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
function setup({ context = access(), snapshot = view(), storage = storageFixture(), server = null } = {}) {
  let who = copy(context), handler = null, flushHandler = null, sequence = 0, elapsed = 0, tick = null;
  server ||= { snapshot: copy(snapshot), account: catalog.initialInseiAccount(), receipts: new Map(), commits: 0 };
  server.world ||= worldView({ available: snapshot.available, holder: snapshot.holder }); server.ruleReceipts ||= new Map(); server.ruleCommits ||= 0;
  const { doc, entry } = documentFixture(), calls = [], toasts = [], sounds = [];
  const base = async (route, opts = {}) => {
    if (route.startsWith('/insei/rules')) {
      if (opts.method !== 'POST') { server.world.goal = new URL(route, 'https://fixture.test').searchParams.get('goal') || 'balanced'; refreshWorldQuotes(server.world); return { ok: true, worldRules: copy(server.world) }; }
      assert.equal(route, '/insei/rules/adopt'); const p = opts.data, stored = server.ruleReceipts.get(p.requestId);
      if (stored) return { ok: true, worldRules: copy(server.world), receipt: copy(stored), idempotent: true };
      assert.deepEqual(Object.keys(p).sort(), ['confirmed', 'contractVersion', 'expectedRulesRevision', 'planId', 'quoteToken', 'requestId', 'successionId'].sort()); assert.equal(p.contractVersion, 1); assert.equal(p.confirmed, true); assert.equal(p.successionId, RIGHT); assert.equal(p.expectedRulesRevision, server.world.revision);
      const plan = server.world.plans.find(p2 => p2.id === p.planId); assert(plan?.canAdopt); assert.equal(plan.token, p.quoteToken);
      const receipt = { id: p.requestId, kind: 'world-rule', planId: plan.id, name: plan.name, revision: server.world.revision + 1, effectiveElapsedMs: 200001 + server.ruleCommits, at: NOW, actorId: OWNER, successionId: RIGHT, actorName: server.world.holder.name, actorTitle: server.world.holder.title, effectLabels: copy(plan.effectLabels) };
      server.world.revision++; server.world.current = { ...copy(plan), revision: receipt.revision, effectiveElapsedMs: receipt.effectiveElapsedMs, adoptedAt: receipt.at, actorName: receipt.actorName, actorTitle: receipt.actorTitle }; server.world.history.unshift(copy(receipt)); server.world.history = server.world.history.slice(0, 20); server.ruleReceipts.set(p.requestId, copy(receipt)); server.ruleCommits++; refreshWorldQuotes(server.world);
      return { ok: true, worldRules: copy(server.world), receipt, idempotent: false };
    }
    if (opts.method !== 'POST') {
      const requested = Number(new URL(route, 'https://fixture.test').searchParams.get('quantity') || 1);
      if (requested !== server.snapshot.quantity) attachQuotes(server.snapshot, server.account, requested);
      return { ok: true, insei: copy(server.snapshot) };
    }
    assert.equal(route, '/insei/action');
    const p = opts.data, stored = server.receipts.get(p.requestId);
    if (stored) return { ok: true, insei: copy(server.snapshot), receipt: copy(stored), idempotent: true };
    if (p.contractVersion !== 2) throw Object.assign(Error('最新版で院政の内容を確認してください。'), { status: 409, code: 'INSEI_REFRESH_REQUIRED' });
    assert.deepEqual(Object.keys(p).sort(), ['confirmed', 'contractVersion', 'governanceRevision', 'kind', 'quantity', 'quoteToken', 'requestId', 'successionId', 'targetId', ...(p.kind === 'policy' ? ['enabled'] : [])].sort());
    assert.equal(p.confirmed, true); assert.equal(p.successionId, RIGHT); assert.equal(p.governanceRevision, server.snapshot.revision);
    const item = server.snapshot[categories[p.kind]].find(i => i.id === p.targetId); assert(item); assert.equal(p.quoteToken, item.quote.token);
    const raw = catalog.quoteInseiAction(server.account, { kind: p.kind, targetId: p.targetId, quantity: p.quantity, ...(p.kind === 'policy' ? { enabled: p.enabled } : {}) });
    const actual = {};
    for (const [key, value] of Object.entries(raw.cost)) { assert(server.snapshot.resources[key] >= value); server.snapshot.resources[key] -= value; }
    for (const [key, value] of Object.entries(raw.reward)) { actual[key] = Math.min(value, 100000000 - server.snapshot.resources[key]); server.snapshot.resources[key] += actual[key]; }
    const receipt = { id: p.requestId, contractVersion: 2, kind: p.kind, targetId: p.targetId, quantity: p.quantity, ...(p.kind === 'policy' ? { enabled: p.enabled } : {}), name: item.name, at: NOW, day: server.snapshot.calendar.day, cost: copy(raw.cost), reward: actual, authorityGained: raw.authorityGained, authorityOffered: raw.authorityOffered, offeredReward: copy(raw.reward), successionId: RIGHT, projectChanges: copy(raw.projectChanges), completedProjects: copy(raw.completedProjects) };
    if (p.kind === 'decree') { receipt.proclamation = { id: p.requestId, templateId: p.targetId, title: item.name, text: item.text, actorId: OWNER, actorName: server.snapshot.holder.name, actorTitle: server.snapshot.holder.title, at: NOW, day: receipt.day }; server.snapshot.proclamations.unshift(copy(receipt.proclamation)); }
    server.account = raw.nextState; server.snapshot.revision++; server.snapshot.history.unshift(copy(receipt)); server.snapshot.history = server.snapshot.history.slice(0, 30); server.receipts.set(p.requestId, copy(receipt)); server.commits++;
    attachQuotes(server.snapshot, server.account);
    return { ok: true, insei: copy(server.snapshot), receipt, idempotent: false };
  };
  const scope = { console, Date, Intl, JSON, Math, Promise, Object, Set, document: doc, localStorage: storage, performance: { now: () => elapsed }, crypto: { randomUUID: () => 'gov_request_' + ++sequence }, setInterval: cb => { tick = cb; return 1; }, clearInterval: () => { tick = null; },
    SengokuStableDOM: stableDOM, SengokuCloudSync: { flush: async () => flushHandler ? flushHandler() : { ok: true } },
    SengokuBridge: { getExpansionAccess: () => copy(who), requestExpansion: (route, opts) => { calls.push({ route, opts: copy(opts), owner: who.playerId }); return handler ? handler(route, opts, base) : base(route, opts); }, toast: (...args) => toasts.push(args), playInterfaceSound: type => sounds.push(type) }, SengokuShogunate: { open: () => {} } };
  scope.window = scope; vm.createContext(scope); vm.runInContext(source, scope);
  const api = scope.SengokuInsei, get = selector => doc.querySelector(selector);
  const click = (action, target) => { const nodes = doc.querySelectorAll('[data-insei="' + action + '"]'), node = target ? nodes.find(n => n.getAttribute('data-target') === target || n.getAttribute('data-tab') === target || n.getAttribute('data-view') === target || n.getAttribute('data-quantity') === target || n.getAttribute('data-plan') === target) : nodes[0]; assert(node, 'Missing action ' + action + ' ' + target); get('.insei-dialog').dispatch('click', node); };
  return { api, scope, doc, get, click, entry, storage, server, calls, toasts, sounds, base, posts: () => calls.filter(c => c.opts.method === 'POST'), setHandler: fn => { handler = fn; }, setFlush: fn => { flushHandler = fn; }, setContext: c => { who = copy(c); }, context: () => copy(who), advance: ms => { elapsed += ms; tick?.(); }, hasTimer: () => Boolean(tick) };
}
const tests = [], test = (name, fn) => tests.push([name, fn]);
test('valid DTO is bounded, verifies authority and strips private role metadata', () => {
  const s = setup(), raw = view(); raw.secret = 'PRIVATE'; raw.holder.isAdmin = true; raw.policies[0].secret = 'PRIVATE';
  assert(s.api.cleanData(raw)); assert(!JSON.stringify(s.api.cleanData(raw)).includes('PRIVATE')); assert(!('isAdmin' in s.api.cleanData(raw).holder));
  for (const mutate of [v => v.calendar.resetHour = 0, v => v.calendar.day = '2026-02-30', v => v.duties[0].quote.cost.gold = -1, v => v.policies[0].quote.reward.gold = Infinity, v => v.authority.totalLevels = 5, v => v.authority.cap = 1501, v => v.resources.secret = 1, v => v.history = Array(31).fill({}), v => v.policies[1].selected = true, v => v.holder.kind = 'emperor', v => v.holder.title = '法皇', v => v.holder = null]) { const bad = view(); mutate(bad); assert.equal(Boolean(s.api.cleanData(bad)), false, String(mutate)); }
});
test('costly temple duty shows both resource costs and requires explicit confirmation', async () => {
  const s = setup(); assert(await s.api.open()); assert.equal(s.posts().length, 0); s.click('prepare', 'temples');
  const text = s.get('.insei-confirm').textContent; assert(text.includes('木材 1,000')); assert(text.includes('石材 1,000')); assert.equal(s.posts().length, 0);
  s.click('cancel'); assert(!s.api.getState().hasConfirmation); s.click('prepare', 'temples'); s.click('confirm'); await drain(); assert.equal(s.posts().length, 1); assert.equal(s.server.commits, 1); assert(!s.api.getState().hasPending); assert(s.api.getState().message.includes('院威 +27'));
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
test('server-day rollover keeps reviewed actions available without background requests or daily claims', async () => {
  const s = setup(); await s.api.open(); assert(s.api.prepare('duty', 'relief')); const before = s.calls.length;
  s.advance(RESET - NOW + 1); await drain(); assert(s.api.getState().hasConfirmation); assert.equal(s.calls.length, before); assert.equal(s.posts().length, 0);
  for (let i = 0; i < 120; i++) s.advance(1000); await drain(); assert.equal(s.calls.length, before);
  s.server.snapshot.calendar = { day: '2026-11-29', nextResetAt: RESET + 86400000, resetHour: 5, timeZone: 'Asia/Tokyo' }; s.server.snapshot.serverNow = RESET;
  assert(await s.api.confirm()); assert.equal(s.posts().length, 1); assert(!Object.hasOwn(s.posts()[0].opts.data, 'day')); assert.equal(s.api.getState().data.calendar.day, '2026-11-29'); assert(s.api.prepare('duty', 'relief')); s.api.close();
});
test('cap-limited resource awards show actual credited amounts and keep authority explicit', async () => {
  const snapshot = view(); for (const key of Object.keys(snapshot.resources)) snapshot.resources[key] = 100000000;
  snapshot.duties[0].quote.reward = {}; const s = setup({ snapshot }); await s.api.open(); s.api.prepare('duty', 'audience'); assert(s.get('.insei-confirm').textContent.includes('資源の加算なし'));
  s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') result.receipt.reward = {}; return result; });
  assert(await s.api.confirm()); assert(s.api.getState().message.includes('資源は所持上限')); assert(s.api.getState().message.includes('院威 +22')); s.api.close();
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
  assert(await s.api.confirm()); assert.equal(s.server.commits, 1); s.click('decree-view', 'public'); assert(s.get('.insei-proclamations')); assert.equal(s.api.getState().data.proclamations[0].templateId, 'peace'); assert.equal(s.api.prepare('decree', 'harvest'), true); assert.equal(s.api.getState().data.decrees.filter(d => d.canIssue).length, 12); s.api.close();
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
test('multiple policies can be combined and stopped individually for free without an award', async () => {
  const s = setup(); await s.api.open(); s.click('tab', 'policies'); s.click('prepare', 'agriculture'); assert(s.get('.insei-confirm').textContent.includes('ほかの施行中の施策を保ったまま')); assert(s.get('.insei-confirm').textContent.includes('金銭 500')); assert.equal(s.posts().length, 0);
  assert(await s.api.confirm()); let receipt = s.server.snapshot.history[0]; assert.equal(receipt.kind, 'policy'); assert.deepEqual(receipt.reward, {}); assert.equal(receipt.authorityGained, 0); assert.deepEqual(copy(s.api.getState().data.activePolicies), ['balanced', 'agriculture']); assert(s.api.prepare('policy', 'commerce')); assert(await s.api.confirm());
  assert(s.api.prepare('policy', 'agriculture')); assert(s.get('.insei-confirm').textContent.includes('停止の費用・返礼・院威の加算はありません')); assert(await s.api.confirm()); receipt = s.server.snapshot.history[0]; assert.equal(receipt.enabled, false); assert.deepEqual(receipt.cost, {}); assert.deepEqual(receipt.reward, {}); assert.equal(receipt.authorityGained, 0); assert.deepEqual(copy(s.api.getState().data.activePolicies), ['balanced', 'commerce']); assert.equal(s.server.commits, 3); s.api.close();
});
test('failed synchronization prevents even a fresh view from claiming up-to-date resources', async () => {
  const s = setup(); s.setFlush(async () => ({ ok: false })); assert.equal(await s.api.open(), false); assert.equal(s.calls.length, 0); assert.equal(s.api.getState().data, null); assert(s.api.getState().error.includes('同期')); s.api.close();
});
test('the full open catalogue is paged in six-item views and filters preserve input, focus, details and scroll', async () => {
  const s = setup(); await s.api.open(); const state = s.api.getState().data;
  assert.deepEqual([state.duties.length, state.policies.length, state.projects.length, state.decrees.length], [12, 8, 6, 12]);
  assert.equal(s.doc.querySelectorAll('[data-insei-card]').length, 6); assert(s.get('#insei-page-next')); const reads = s.calls.length;
  s.get('#insei-page-next').dispatchEvent({ type: 'click' }); assert.equal(s.doc.querySelectorAll('[data-insei-card]').length, 6); assert.equal(s.api.getState().filters.duties.page, 2);
  const search = s.get('#insei-search'), body = s.get('.insei-content'); search.focus(); search.value = state.duties[7].name; search.setSelectionRange(2, 2); body.scrollTop = 257;
  search.dispatchEvent({ type: 'input' }); assert.equal(s.doc.querySelectorAll('[data-insei-card]').length, 1); assert.equal(s.doc.activeElement, search); assert.equal(search.value, state.duties[7].name); assert.equal(search.selectionStart, 2); assert.equal(body.scrollTop, 257);
  const detail = s.get('details[data-insei-detail="duty-' + state.duties[7].id + '"]'); detail.open = true; assert(await s.api.refresh()); assert.equal(s.doc.activeElement, search); assert.equal(search.selectionStart, 2); assert(detail.open); assert.equal(body.scrollTop, 257); assert.equal(s.posts().length, 0);
  let removals = 0; s.doc.onRemove = () => removals++; const readsNow = s.calls.length; for (let i = 0; i < 120; i++) s.advance(1000); assert.equal(s.calls.length, readsNow); assert.equal(removals, 0); assert.equal(readsNow, reads + 1);
  s.click('tab', 'projects'); assert.equal(s.doc.querySelectorAll('[data-insei-card]').length, 6); s.click('tab', 'duties'); assert.equal(s.get('#insei-search').value, state.duties[7].name); assert.equal(s.doc.querySelectorAll('[data-insei-card]').length, 1); s.api.close();
});
test('one hundred duties show the exact server total and commit as one confirmed transaction', async () => {
  const s = setup(); await s.api.open(); s.api.setQuantity('100', { immediate: true }); assert.equal(s.api.prepare('duty', 'audience'), false); await drain();
  assert.equal(s.api.getState().data.quantity, 100); const quote = copy(s.server.snapshot.duties[0].quote); assert(s.api.prepare('duty', 'audience'));
  const text = s.get('.insei-confirm').textContent; assert(text.includes('100回分の合計')); assert(text.includes('金銭 ' + quote.cost.gold.toLocaleString('ja-JP'))); assert(text.includes('相乗効果') || text.includes('院威 +10%')); assert(text.includes('維持費（1回）'));
  assert.equal(s.posts().length, 0); assert(await s.api.confirm()); assert.equal(s.posts().length, 1); assert.equal(s.posts()[0].opts.data.quantity, 100); assert.equal(s.posts()[0].opts.data.quoteToken, quote.token); assert.equal(s.server.commits, 1); assert.equal(s.api.getState().data.stats.duties, 100); assert.equal(s.api.getState().data.history[0].quantity, 100);
  assert(s.api.prepare('duty', 'audience')); s.api.close();
});
test('an updated status above an Insei catalogue keeps the same visible action and its focus', async () => {
  const s = setup(); await s.api.open();
  const body = s.get('.insei-content'), card = s.doc.querySelectorAll('[data-insei-card]')[2], action = card.querySelector('[data-insei="prepare"]');
  bindScrollGeometry(s.doc, body, body, '[data-insei-card]', { before: () => s.get('.insei-status').textContent ? 80 : 0 });
  body.scrollTop = 150; action.focus(); const top = action.getBoundingClientRect().top;
  s.setHandler(async () => { throw Error('表示位置を保ったまま再接続を待ちます。'); });
  assert.equal(await s.api.refresh(), false);
  assert.equal(body.scrollTop, 230); assert.equal(action.getBoundingClientRect().top, top); assert.equal(s.doc.activeElement, action); assert(action.isConnected);
  s.api.close();
});
test('Insei updates wait for a held action, coalesce to current data and cannot reopen a revoked dialog', async () => {
  const s=setup(),gesture=interactionFixture(s.doc);s.scope.SengokuInteractionGuard=gesture.guard;
  try {
    await s.api.open();const body=s.get('.insei-content'),button=s.get('[data-insei="prepare"]'),before=body.innerHTML;
    gesture.dispatch('pointerdown',{pointerId:1,target:button});gesture.advance(0);
    s.server.snapshot.resources.gold-=100;assert(await s.api.refresh());gesture.advance(1000);
    assert.equal(body.innerHTML,before);assert(button.isConnected);assert.equal(button.disabled,false);
    gesture.dispatch('pointerup',{pointerId:1,target:button});gesture.advance(1000);assert.notEqual(body.innerHTML,before);assert(button.isConnected);
    gesture.dispatch('pointerdown',{pointerId:2,target:button});gesture.advance(0);s.server.snapshot.resources.gold-=100;await s.api.refresh();
    gesture.dispatch('pointerup',{pointerId:2,target:button});gesture.dispatch('click',{target:button},()=>button.dispatchEvent({type:'click'}));
    const confirmation=s.get('.insei-confirm');assert(confirmation);gesture.advance(1000);assert.strictEqual(s.get('.insei-confirm'),confirmation);
    gesture.dispatch('pointerdown',{pointerId:3,target:button});gesture.advance(0);s.server.snapshot.resources.gold-=100;await s.api.refresh();
    s.setContext({...s.context(),pending:true});s.api.refreshAccess();assert.equal(s.get('.insei-dialog'),null);
    gesture.dispatch('pointerup',{pointerId:3,target:button});gesture.advance(1000);assert.equal(s.get('.insei-dialog'),null);
  } finally {s.api.close();gesture.dispose();}
});
test('quantity input rejects invalid values and discards an older quote response', async () => {
  const s = setup(); await s.api.open(); const before = s.calls.length;
  for (const value of ['', '0', '101', '-1', '1.5', '1e2']) { assert.equal(s.api.setQuantity(value, { immediate: true }), false); assert.equal(s.api.prepare('duty', 'audience'), false); }
  assert.equal(s.calls.length, before); const pending = new Map();
  s.setHandler(async (route, opts, base) => { const quantity = new URL(route, 'https://fixture.test').searchParams.get('quantity'), result = await base(route, opts), wait = deferred(); pending.set(quantity, { wait, result }); return wait.promise; });
  s.api.setQuantity('2', { immediate: true }); await drain(); s.api.setQuantity('10', { immediate: true }); await drain();
  pending.get('10').wait.resolve(pending.get('10').result); await drain(); assert.equal(s.api.getState().data.quantity, 10);
  pending.get('2').wait.resolve(pending.get('2').result); await drain(); assert.equal(s.api.getState().data.quantity, 10); assert.equal(s.get('#insei-quantity').value, '10'); assert(s.api.prepare('duty', 'audience')); assert.equal(s.posts().length, 0); s.api.close();
});
test('projects accept immediate cumulative investment and keep the next transaction growth explicit', async () => {
  const s = setup(); await s.api.open(); s.click('tab', 'projects'); s.api.setQuantity('2', { immediate: true }); await drain(); assert(s.api.prepare('project', 'irrigation'));
  const text = s.get('.insei-confirm').textContent; assert(text.includes('進捗 +100')); assert(text.includes('Lv.0 → Lv.1')); assert(text.includes('次の取引'));
  assert(await s.api.confirm()); assert.equal(s.server.commits, 1); assert.equal(s.api.getState().data.projects.find(p => p.id === 'irrigation').level, 1); assert.equal(s.api.getState().data.stats.investments, 2); assert(s.api.getState().message.includes('Lv.1へ成長')); assert(s.api.prepare('project', 'irrigation')); assert(s.get('.insei-confirm').textContent.includes('Lv.1')); s.api.close();
});
test('authority and project progress continue above the former final stage and large safe-integer quotes are not truncated', async () => {
  const snapshot = view(); snapshot.authority = catalog.authorityState(5100); snapshot.duties[0].quote.cost.gold = 100000001; snapshot.duties[0].canComplete = false; snapshot.duties[0].reason = '必要な資源が足りません。';
  const s = setup({ snapshot }); assert(await s.api.open()); assert(s.api.getState().data.authority.level > 5); assert.equal(s.api.getState().data.duties[0].quote.cost.gold, 100000001); assert(s.get('.insei-content').textContent.includes('100,000,001')); assert.equal(s.api.prepare('duty', 'audience'), false); assert(s.api.prepare('duty', 'relief')); s.api.close();
});
test('replayed legacy requests preserve old semantic fields, while uncommitted legacy consent refreshes without expenditure', async () => {
  for (const committed of [false, true]) {
    const storage = storageFixture(), old = { kind: 'duty', targetId: 'audience', day: '2026-11-28', governanceRevision: 0, requestId: 'legacy_request', successionId: RIGHT, confirmed: true }; storage.setItem('sengoku-insei-pending-v1:' + OWNER, JSON.stringify(old));
    const s = setup({ storage }); if (committed) s.server.receipts.set(old.requestId, { id: old.requestId, kind: old.kind, targetId: old.targetId, name: '諸国の評定', at: NOW, day: old.day, cost: {}, reward: {}, offeredReward: {}, authorityGained: 10, authorityOffered: 10, successionId: RIGHT });
    assert(await s.api.open()); assert(s.api.getState().hasPending); assert.equal(s.api.prepare('duty', 'audience'), false); assert.equal(await s.api.retry(), committed); assert.deepEqual(s.posts()[0].opts.data, old); assert.equal(s.server.commits, 0); assert(!s.api.getState().hasPending); assert.equal(storage.getItem('sengoku-insei-pending-v1:' + OWNER), null); assert(committed ? s.api.getState().message.includes('実行済み') : s.api.getState().error.includes('最新版')); s.api.close();
  }
});
test('quantity or policy-state mismatches never resolve a pending receipt', async () => {
  for (const kind of ['duty', 'policy']) {
    const s = setup(); await s.api.open(); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') { if (kind === 'duty') result.receipt.quantity++; else result.receipt.enabled = !result.receipt.enabled; } return result; });
    s.api.prepare(kind, kind === 'duty' ? 'audience' : 'agriculture'); assert.equal(await s.api.confirm(), false); assert(s.api.getState().hasPending); assert.equal(s.api.getState().message, ''); s.api.close();
  }
});
test('changed quotes are rejected, refreshed and explicitly reviewed again', async () => {
  const s = setup(); await s.api.open(); s.setHandler((route, opts, base) => { if (opts.method === 'POST') throw Object.assign(Error('費用と効果を確認し直してください。'), { code: 'INSEI_QUOTE_CHANGED', status: 409 }); return base(route, opts); });
  assert(s.api.prepare('duty', 'audience')); assert.equal(await s.api.confirm(), false); assert(!s.api.getState().hasPending); assert(!s.api.getState().hasConfirmation); assert.equal(s.server.commits, 0); assert.equal(s.calls.filter(c => c.opts.method === 'GET').length, 2); assert(s.api.prepare('duty', 'audience')); s.api.close();
});
test('the free-writing adviser opens directly without choice menus and strips unrelated data', async () => {
  const s = setup(); s.server.world.analysis.privateBalances = 'PRIVATE'; s.server.world.holder.isAdmin = true; s.server.world.current.privateOwner = 'PRIVATE';
  assert(await s.api.open({ tab: 'rules' })); assert.equal(s.api.getState().tab, 'rules'); assert.equal(s.api.getState().worldRules.plans.length, 37); assert.equal(s.doc.querySelectorAll('.insei-rule-proposals .insei-card').length, 0); assert(s.get('.insei-rule-current').textContent.includes('全領主の全拠点')); assert.equal(s.get('#insei-rule-goal'), null); assert(s.get('#insei-rule-text')); assert(!JSON.stringify(s.api.getState().worldRules).includes('PRIVATE')); assert(!('isAdmin' in s.api.getState().worldRules.holder)); assert.equal(s.posts().length, 0);
  for (const mutate of [v => v.plans[0].token = 'bad', v => v.plans[0].effects.production.gold = Infinity, v => v.proposals[0].planId = 'missing', v => v.current.revision++, v => v.categories[1].id = 'economy', v => v.history = Array(21).fill({}), v => v.scope = 'one-base']) { const invalid = worldView(); mutate(invalid); assert.equal(Boolean(s.api.cleanWorldRules(invalid)), false, String(mutate)); }
  s.api.close();
});
test('world-rule adoption reviews every base and every tradeoff before one atomic request', async () => {
  const s = setup(); await s.api.open({ tab: 'rules' }); const plan = s.api.getState().worldRules.plans.find(p => p.id === 'harvest_rebuild_volunteers'); assert(plan);
  assert(s.api.prepareRule(plan.id)); const text = s.get('.insei-rule-confirm').textContent; assert(text.includes('全領主の全拠点')); assert(text.includes('一般城・特別拠点・共同御所・支拠点')); assert(text.includes('採用の資源費用はありません')); assert(text.includes('−25%')); assert(text.includes('−20%')); assert(text.includes('−15%')); assert(text.includes('時計の停止中は再開後')); assert.equal(s.posts().length, 0);
  const resources = copy(s.server.snapshot.resources); assert(await s.api.confirm()); assert.equal(s.posts().length, 1); assert.equal(s.server.ruleCommits, 1); assert.equal(s.server.commits, 0); assert.deepEqual(s.server.snapshot.resources, resources); assert.equal(s.api.getState().worldRules.current.id, plan.id); assert(s.api.getState().message.includes('全領主の全拠点')); assert(!s.api.getState().hasPending);
  assert.equal(s.api.prepareRule(plan.id), false); assert(s.api.prepareRule('neutral')); assert(await s.api.confirm()); assert.equal(s.server.ruleCommits, 2); assert.equal(s.api.getState().worldRules.current.id, 'neutral'); s.api.close();
});
test('free writing preserves focus and scroll while legacy goal reads discard stale responses', async () => {
  const s = setup(); await s.api.open({ tab: 'rules' }); const textarea = s.get('#insei-rule-text'), body = s.get('.insei-content'); body.scrollTop = 812; textarea.focus(); textarea.value = '木材生産を30%増やす'; textarea.dispatchEvent({ type: 'input' });
  assert.equal(s.doc.activeElement, textarea); assert.equal(body.scrollTop, 812); assert.equal(s.api.getState().ruleTextDraft, textarea.value); assert.equal(s.posts().length, 0);
  const pending = new Map(); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (!route.startsWith('/insei/rules')) return result; const goal = new URL(route, 'https://fixture.test').searchParams.get('goal'), wait = deferred(); pending.set(goal, { wait, result }); return wait.promise; });
  s.api.setRulesGoal('development'); await drain(); s.api.setRulesGoal('readiness'); await drain(); assert.equal(s.api.prepareRule('materials_standard_regular'), false);
  pending.get('readiness').wait.resolve(pending.get('readiness').result); await drain(); assert.equal(s.api.getState().worldRules.goal, 'readiness'); pending.get('development').wait.resolve(pending.get('development').result); await drain(); assert.equal(s.api.getState().worldRules.goal, 'readiness'); assert.equal(s.get('#insei-rule-goal'), null); assert.equal(s.get('#insei-rule-text'), textarea); assert.equal(s.api.getState().ruleTextDraft, '木材生産を30%増やす'); assert.equal(body.scrollTop, 812); s.api.close();
});
test('world rules remain public to visitors and read-only holders without adopt controls', async () => {
  for (const snapshot of [publicView(), publicView(false)]) {
    const s = setup({ snapshot, context: access(OTHER) }); assert(await s.api.open({ tab: 'rules' })); assert(s.get('.insei-rule-current')); assert.equal(s.get('[data-insei="rule-prepare"]'), null); assert.equal(s.get('.insei-balance'), null); assert.equal(s.api.prepareRule('balanced_standard_regular'), false); assert.equal(await s.api.confirm(), false); assert.equal(s.posts().length, 0); assert(s.api.getState().worldRules.plans.every(p => p.token === '' && !p.canAdopt)); s.api.close();
  }
  const readonly = setup({ context: { ...access(), writable: false, gameWritable: false } }); await readonly.api.open({ tab: 'rules' }); assert.equal(readonly.api.prepareRule('balanced_standard_regular'), false); assert(readonly.doc.querySelectorAll('[data-insei="rule-prepare"]').every(button => button.disabled)); assert.equal(readonly.posts().length, 0); readonly.api.close();
});
test('uncertain world-rule writes survive reload, block ordinary duties and resolve the original request once', async () => {
  const s = setup(); await s.api.open({ tab: 'rules' }); let lost = false; s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST' && !lost) { lost = true; throw Error('Response lost'); } return result; });
  assert(s.api.prepareRule('balanced_rebuild_regular')); assert.equal(await s.api.confirm(), false); assert.equal(s.server.ruleCommits, 1); assert(s.api.getState().hasPending); assert(s.api.getState().rulesPending); assert.equal(s.api.prepare('duty', 'audience'), false); const original = copy(s.posts()[0].opts.data); s.api.close();
  const restored = setup({ server: s.server, storage: s.storage }); await restored.api.open({ tab: 'rules' }); assert(restored.api.getState().hasPending); assert.equal(restored.api.prepareRule('neutral'), false); assert(await restored.api.retry()); assert.deepEqual(restored.posts()[0].opts.data, original); assert.equal(restored.server.ruleCommits, 1); assert(!restored.api.getState().hasPending); assert.equal(restored.storage.getItem('sengoku-insei-rules-pending-v1:' + OWNER), null); assert(restored.api.getState().message.includes('採用済み')); restored.api.close();
});
test('an uncertain ordinary duty blocks world-rule adoption until that operation is recovered', async () => {
  const s = setup(); await s.api.open(); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') throw Error('Response lost'); return result; }); s.api.prepare('duty', 'audience'); await s.api.confirm(); assert(s.api.getState().hasPending); await s.api.open({ tab: 'rules' }); assert(s.api.getState().worldRules); assert.equal(s.api.prepareRule('balanced_standard_regular'), false); assert.equal(s.server.ruleCommits, 0); s.api.close();
});
test('world-rule receipts bind the actor, retirement term, plan and exact committed revision', async () => {
  for (const field of ['actorId', 'successionId', 'planId', 'revision']) {
    const s = setup(); await s.api.open({ tab: 'rules' }); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') result.receipt[field] = field === 'revision' ? result.receipt.revision + 1 : 'wrong_identity'; return result; }); s.api.prepareRule('balanced_standard_regular'); assert.equal(await s.api.confirm(), false, field); assert(s.api.getState().hasPending); assert.equal(s.api.getState().message, ''); s.api.close();
  }
});
test('world-rule identity changes discard private results and definitive conflicts require a fresh review', async () => {
  const s = setup(), wait = deferred(); await s.api.open(); s.setHandler((route, opts, base) => route.startsWith('/insei/rules') ? wait.promise : base(route, opts)); const reading = s.api.open({ tab: 'rules' }); await drain(); s.setContext(access(OTHER)); wait.resolve({ ok: true, worldRules: worldView() }); assert.equal(await reading, false); assert.equal(s.get('.insei-dialog'), null); assert.equal(s.api.getState().worldRules, null);
  for (const code of ['INSEI_RULES_CHANGED', 'INSEI_RULES_QUOTE_CHANGED', 'INSEI_RULES_SELECTED']) {
    const conflict = setup(); await conflict.api.open({ tab: 'rules' }); conflict.setHandler((route, opts, base) => { if (opts.method === 'POST') throw Object.assign(Error('最新の案を確認してください。'), { code, status: 409 }); return base(route, opts); }); conflict.api.prepareRule('balanced_standard_regular'); assert.equal(await conflict.api.confirm(), false); assert(!conflict.api.getState().hasPending); assert(!conflict.api.getState().hasConfirmation); assert.equal(conflict.server.ruleCommits, 0); assert(conflict.api.getState().error.includes('最新')); conflict.api.close();
  }
});
test('world-rule double submits and unavailable durable storage never create an extra adoption', async () => {
  const s = setup(), wait = deferred(); await s.api.open({ tab: 'rules' }); s.setHandler((route, opts, base) => opts.method === 'POST' ? wait.promise : base(route, opts)); s.api.prepareRule('balanced_standard_regular'); const first = s.api.confirm(); assert.equal(await s.api.confirm(), false); assert.equal(s.api.prepare('duty', 'audience'), false); assert.equal(s.api.prepareRule('harvest_standard_regular'), false); assert.equal(s.posts().length, 1); wait.resolve(await s.base('/insei/rules/adopt', s.posts()[0].opts)); assert(await first); assert.equal(s.server.ruleCommits, 1); s.api.close();
  for (const silent of [false, true]) { const storage = storageFixture(); storage.setItem = () => { if (!silent) throw Error('disabled'); }; const locked = setup({ storage }); await locked.api.open({ tab: 'rules' }); locked.api.prepareRule('balanced_standard_regular'); assert.equal(await locked.api.confirm(), false); assert.equal(locked.posts().length, 0); assert.equal(locked.server.ruleCommits, 0); locked.api.close(); }
});
test('replaying a former world-rule receipt after title loss removes private controls and keeps the adopted world rule', async () => {
  const s = setup(); await s.api.open({ tab: 'rules' }); s.setHandler(async (route, opts, base) => { const result = await base(route, opts); if (opts.method === 'POST') { s.server.snapshot = publicView(false); s.server.world.available = false; s.server.world.holder = null; s.server.world.reason = '現在の院政を閲覧できます。'; refreshWorldQuotes(s.server.world); result.worldRules = copy(s.server.world); } return result; });
  s.api.prepareRule('balanced_standard_regular'); assert(await s.api.confirm()); assert.equal(s.get('.insei-balance'), null); assert.equal(s.get('[data-insei="rule-prepare"]'), null); assert.equal(s.api.prepare('duty', 'audience'), false); assert.equal(s.api.prepareRule('neutral'), false); assert.equal(s.api.getState().worldRules.current.id, 'balanced_standard_regular'); assert(!s.api.getState().hasPending); s.api.close();
});
async function init() { catalog ||= await import('../server/insei-catalog.js'); worldCatalog ||= await import('../server/insei-world-rules.js'); }
module.exports = { setup, view, publicView, access, drain, deferred, copy, init, worldView, refreshWorldQuotes, attachQuotes, OWNER, OTHER, RIGHT, NOW };
if (require.main === module) (async () => { await init(); for (const [name, run] of tests) { await run(); console.log('PASS ' + name); } console.log(tests.length + ' Insei UI scenarios passed.'); })().catch(error => { console.error(error); process.exitCode = 1; });
