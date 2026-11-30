'use strict';
// Authenticated runtime contracts only: all responses and clocks are fixtures.
// No real Stripe checkout, network request, browser storage or game save.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const sources = ['premium-catalog.js', 'premium-runtime.js'].map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]);
const tests = [];
const test = (name, run) => tests.push([name, run]);
const clone = value => JSON.parse(JSON.stringify(value));
const baseTime = Date.parse('2026-11-21T12:00:00.000Z');
const ids = ['gold-banner', 'moonlit-castle', 'supporter'];
const slots = { 'gold-banner': 'nameplate', 'moonlit-castle': 'town', supporter: 'badge', 'vermilion-banner': 'nameplate', 'silver-banner': 'nameplate', 'phoenix-medallion': 'badge', 'sakura-town': 'town', 'snow-town': 'town', 'castle-heritage': 'town' };
const allIds = [...Object.keys(slots), 'reroll-pass-30d'];
const destinations = {
  'gold-banner': 'https://buy.stripe.com/fZu6oI3Iwdcd5kn4Um9MY04',
  'moonlit-castle': 'https://buy.stripe.com/dRmdRa6UI2xz6or1Ia9MY05',
  supporter: 'https://buy.stripe.com/7sY8wQdj6dcdbILaeG9MY06', 'vermilion-banner': 'https://buy.stripe.com/aFa8wQ3Iw5JL1479aC9MY07', 'silver-banner': 'https://buy.stripe.com/aFacN65QE4FHeUXaeG9MY08', 'phoenix-medallion': 'https://buy.stripe.com/8x2aEY5QE5JL00386y9MY09', 'sakura-town': 'https://buy.stripe.com/3cI6oIfre5JLeUX5Yq9MY0a', 'snow-town': 'https://buy.stripe.com/28EaEYfrec893cfeuW9MY0b', 'castle-heritage': 'https://buy.stripe.com/eVq7sM3IwgopcMP72u9MY0d'
};
const reference = 'fixture_order_0123456789abcdef';
const noAppearance = { nameplate: null, town: null, badge: null, ownedProducts: [] };
function identity(id = 'player-a', epoch = 1) {
  return { epoch, playerId: id, user: id ? { id, name: id === 'player-a' ? '甲斐の領主' : '越後の領主' } : null, connected: Boolean(id), pending: false, banned: false };
}
function response(id = 'player-a', { owned = [], equipped = [], expiresAt = baseTime + 2000, ready = true } = {}) {
  return {
    ok: true, player: { id, name: '認証済みの領主' }, ready,
    products: allIds.map(productId => ({ id: productId, owned: owned.includes(productId), equipped: equipped.includes(productId), canPurchase: !owned.includes(productId), expiresAt: ['supporter','reroll-pass-30d'].includes(productId) && owned.includes(productId) ? new Date(expiresAt).toISOString() : null, reason: '' })),
    appearance: Object.fromEntries(['nameplate', 'town', 'badge'].map(slot => [slot, allIds.find(productId => slots[productId] === slot && equipped.includes(productId)) || null])),
    portalUrl: '', serverNow: new Date(baseTime).toISOString()
  };
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture({ user = identity(), timers = false } = {}) {
  let who = clone(user), monotonic = 10000, wall = baseTime, nextTimer = 0;
  const calls = [], effects = [], reads = [], notifications = [], scheduled = new Map();
  const game = { state: { premium: ids.slice(), supporter: true, resources: { gold: 1234 } }, speed: 1, turn: 10 };
  class WallDate extends Date {
    constructor(...args) { super(...(args.length ? args : [wall])); }
    static now() { return wall; }
  }
  const storage = {
    getItem(key) { reads.push(['storage', key]); return JSON.stringify({ paid: true, purchased: ids, supporter: true }); },
    setItem(...args) { effects.push(['storage-set', ...args]); },
    removeItem(...args) { effects.push(['storage-remove', ...args]); },
    clear() { effects.push(['storage-clear']); }
  };
  const blocked = name => (...args) => { effects.push([name, ...args]); throw Error('Unexpected effect: ' + name); };
  const social = {
    getPremiumContext: () => clone(who),
    premiumRequest(route, options = {}) {
      const wait = deferred();
      calls.push({ route, options: clone(options), actor: clone(who), ...wait });
      return wait.promise;
    },
    open: blocked('social-open')
  };
  const location = {};
  const forged = new URL('https://fixture.example.test/?success=true&payment_status=paid&productId=supporter&session_id=cs_forged#purchased');
  for (const key of ['href', 'search', 'hash']) Object.defineProperty(location, key, { get() { reads.push(['location', key]); return forged[key]; } });
  const sandbox = {
    module: { exports: {} }, URL, URLSearchParams, Date: WallDate, console, location, game,
    localStorage: storage, sessionStorage: storage, performance: { now: () => monotonic },
    fetch: blocked('fetch'), open: blocked('window-open'), navigator: { sendBeacon: blocked('beacon') },
    SengokuBridge: { state: () => game.state, save: blocked('save'), grantPremium: blocked('grant-premium') },
    setTimeout(callback, delay) { const id = ++nextTimer; scheduled.set(id, { callback, at: monotonic + delay }); return id; },
    clearTimeout(id) { scheduled.delete(id); }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const [file, source] of sources) vm.runInContext(source, sandbox, { filename: file });
  const runtime = sandbox.module.exports.createRuntime({ social, now: () => monotonic, noTimers: !timers, uuid: () => 'fixture_supporter_choice_0001', onChange: value => notifications.push(clone(value)) });
  async function load(value = response(who.user?.id || 'player-a')) {
    const count = calls.length, pending = runtime.refresh();
    assert.equal(calls.length, count + 1, 'Expected one fixture GET');
    assert.equal(calls.at(-1).route, '/premium?catalog=5');
    calls.at(-1).resolve(value);
    return pending;
  }
  return {
    runtime, calls, effects, reads, notifications, game, sandbox, scheduled, load,
    setIdentity(value) { who = clone(value); },
    advance(ms) { monotonic += ms; },
    setWall(value) { wall = value; },
    fireDue() { for (const [id, timer] of [...scheduled]) if (timer.at <= monotonic) { scheduled.delete(id); timer.callback(); } }
  };
}
function closed(runtime, message = '') {
  const value = runtime.getContext();
  assert.notEqual(value.status, 'ready', message);
  assert.equal(value.ready, false, message);
  assert.deepEqual(clone(value.appearance), noAppearance, message);
  assert(value.products.every(p => !p.owned && !p.equipped && !p.canPurchase), message);
}
async function noMutation(f, action) {
  const count = f.calls.length;
  await assert.rejects(action);
  assert.equal(f.calls.length, count, 'Rejected local actions must not call the service');
}

test('only a verified account and ready product response enable purchase or equipment', async () => {
  for (const user of [identity(''), { ...identity(''), playerId: 'player-a', pending: true }, { ...identity(), banned: true }]) {
    const f = fixture({ user });
    await f.runtime.refresh(); closed(f.runtime);
    await noMutation(f, () => f.runtime.checkout('gold-banner'));
    await noMutation(f, () => f.runtime.equip('gold-banner'));
    assert.equal(f.calls.length, 0); f.runtime.dispose();
  }
  const f = fixture();
  await f.load(response('player-a', { ready: false }));
  assert.equal(f.runtime.getContext().ready, false);
  await noMutation(f, () => f.runtime.checkout('gold-banner'));
  await f.load();
  assert.equal(f.runtime.getContext().ready, true);
  assert(f.runtime.getContext().products.every(p => !p.owned && p.canPurchase));
  await noMutation(f, () => f.runtime.checkout('unknown-product'));
  await noMutation(f, () => f.runtime.equip('gold-banner'));
  f.runtime.dispose();
});

test('a delayed GET for a previous identity cannot overwrite the current account', async () => {
  const f = fixture(), old = f.runtime.refresh(), oldCall = f.calls.at(-1);
  f.setIdentity(identity('player-b', 2));
  const current = f.runtime.refreshIdentity(), currentCall = f.calls.at(-1);
  currentCall.resolve(response('player-b', { owned: ['moonlit-castle'], equipped: ['moonlit-castle'] }));
  await current;
  oldCall.resolve(response('player-a', { owned: ids, equipped: ids }));
  await old;
  assert.equal(f.runtime.getContext().user.id, 'player-b');
  assert.deepEqual(clone(f.runtime.getAppearance()), { ...noAppearance, town: 'moonlit-castle', ownedProducts: ['moonlit-castle'] });
  assert.equal(f.runtime.getContext().products.find(p => p.id === 'gold-banner').owned, false);
  f.runtime.dispose();
});

test('an old GET cannot undo confirmed equipment or checkout mutations', async () => {
  const f = fixture();
  await f.load(response('player-a', { owned: ['gold-banner'] }));
  const old = f.runtime.refresh(), oldCall = f.calls.at(-1);
  const equip = f.runtime.equip('gold-banner');
  assert.deepEqual(f.calls.at(-1).options, { method: 'PUT', data: { slot: 'nameplate', productId: 'gold-banner' } });
  f.calls.at(-1).resolve(response('player-a', { owned: ['gold-banner'], equipped: ['gold-banner'] }));
  await equip;
  oldCall.resolve(response()); await old;
  assert.equal(f.runtime.getAppearance().nameplate, 'gold-banner');
  const older = f.runtime.refresh(), olderCall = f.calls.at(-1);
  const purchase = f.runtime.checkout('moonlit-castle'), purchaseCall = f.calls.at(-1);
  const callsBeforeRefresh = f.calls.length;
  await f.runtime.refresh();
  assert.equal(f.calls.length, callsBeforeRefresh, 'No GET should race an active mutation');
  olderCall.resolve(response()); await older;
  purchaseCall.resolve({ ok: true, productId: 'moonlit-castle', url: destinations['moonlit-castle'] + '?client_reference_id=' + reference });
  const destination = await purchase;
  assert.equal(destination.playerId, 'player-a');
  assert.equal(f.runtime.getAppearance().nameplate, 'gold-banner');
  f.runtime.dispose();
});

test('logout and BAN immediately clear rights and discard late GET and mutation successes', async () => {
  for (const next of [identity('', 2), { ...identity('player-a', 1), banned: true }]) {
    const f = fixture(); await f.load(response('player-a', { owned: ids, equipped: ids }));
    const old = f.runtime.refresh(), call = f.calls.at(-1);
    f.setIdentity(next); const clearing = f.runtime.refreshIdentity();
    closed(f.runtime); await clearing;
    call.resolve(response('player-a', { owned: ids, equipped: ids })); await old;
    closed(f.runtime); f.runtime.dispose();
  }
  for (const action of ['checkout', 'equip']) {
    const f = fixture(); await f.load(response('player-a', { owned: ['gold-banner'] }));
    const pending = action === 'checkout' ? f.runtime.checkout('moonlit-castle') : f.runtime.equip('gold-banner');
    const call = f.calls.at(-1), rejected = assert.rejects(pending);
    f.setIdentity(identity('player-b', 2));
    const refresh = f.runtime.refreshIdentity();
    f.calls.at(-1).resolve(response('player-b')); await refresh;
    call.resolve(action === 'checkout' ? { ok: true, productId: 'moonlit-castle', url: destinations['moonlit-castle'] + '?client_reference_id=' + reference } : response('player-a', { owned: ['gold-banner'], equipped: ['gold-banner'] }));
    await rejected;
    assert.equal(f.runtime.getContext().user.id, 'player-b');
    assert.deepEqual(clone(f.runtime.getAppearance()), noAppearance); f.runtime.dispose();
  }
});

test('the authenticated purchaser retains only public avatar and rank data without changing ownership', async () => {
  const rank = { version: 1, score: 22000, maxScore: 100000, rankIndex: 4, rankId: 'rank-four', rankName: '正七位' };
  const who = identity(); who.user = { ...who.user, avatarVersion: 'a'.repeat(64), evaluation: { ...rank, privateSave: 'never expose' }, isAdmin: true };
  const f = fixture({ user: who }), initial = f.runtime.getContext();
  assert.equal(initial.user.avatarVersion, 'a'.repeat(64)); assert.deepEqual(clone(initial.user.evaluation), rank); assert(!JSON.stringify(initial.user).includes('privateSave')); assert(!Object.hasOwn(initial.user, 'isAdmin'));
  const value = response('player-a'); value.player = { ...value.player, avatarVersion: 'b'.repeat(64), evaluation: { ...rank, privateSave: 'secret' }, isStaff: true };
  await f.load(value); const ready = f.runtime.getContext();
  assert.equal(ready.user.avatarVersion, 'b'.repeat(64)); assert.deepEqual(clone(ready.user.evaluation), rank); assert(!Object.hasOwn(ready.user, 'isStaff')); assert(ready.products.every(product => !product.owned));
  ready.user.evaluation.score = 99999; ready.user.avatarVersion = 'c'.repeat(64);
  assert.equal(f.runtime.getContext().user.evaluation.score, rank.score); assert.equal(f.runtime.getContext().user.avatarVersion, 'b'.repeat(64));
  const removed = response('player-a'); removed.player = { ...removed.player, avatarVersion: null, evaluation: null }; await f.load(removed);
  assert.equal(f.runtime.getContext().user.avatarVersion, null); assert.equal(f.runtime.getContext().user.evaluation, null);
  const invalid = response('player-a'); invalid.player = { ...invalid.player, avatarVersion: '" onerror="bad', evaluation: { ...rank, score: -1 } }; await f.load(invalid);
  assert.equal(f.runtime.getContext().user.avatarVersion, null); assert.equal(f.runtime.getContext().user.evaluation, null); assert(f.runtime.getContext().products.every(product => !product.owned));
  assert.equal(f.effects.length, 0); f.runtime.dispose();
});

test('missing, malformed or wrong-owner server snapshots fail closed', async () => {
  const cases = [
    ['missing response', () => null], ['failed response', p => ({ ...p, ok: false })],
    ['wrong owner', p => ({ ...p, player: { id: 'player-b' } })],
    ['missing timestamp', p => { delete p.serverNow; return p; }],
    ['invalid timestamp', p => ({ ...p, serverNow: 'not-a-time' })],
    ['numeric timestamp', p => ({ ...p, serverNow: 0 })],
    ['ambiguous timestamp', p => ({ ...p, serverNow: '1' })],
    ['missing products', p => { delete p.products; return p; }],
    ['non-array products', p => ({ ...p, products: { supporter: { owned: true } } })],
    ['missing known product', p => ({ ...p, products: p.products.slice(0, 2) })],
    ['unknown instead of known product', p => { p.products[2].id = 'forged-supporter'; return p; }]
  ];
  for (const [name, change] of cases) {
    const f = fixture(); await f.load(response('player-a', { owned: ids, equipped: ids }));
    await f.load(change(response('player-a', { owned: ids, equipped: ids })));
    closed(f.runtime, name); await noMutation(f, () => f.runtime.checkout('gold-banner')); f.runtime.dispose();
  }
  const f = fixture(), malformed = response('player-a', { owned: ids, equipped: ids });
  malformed.products[0].owned = 'true'; malformed.products[2].expiresAt = 'invalid';
  await f.load(malformed);
  assert.equal(f.runtime.getContext().products[0].owned, false);
  assert.equal(f.runtime.getContext().products[2].owned, false);
  assert.deepEqual(clone(f.runtime.getAppearance()), { ...noAppearance, town: 'moonlit-castle', ownedProducts: ['moonlit-castle'] });
  f.runtime.dispose();
});

test('supporter expires at the server deadline using monotonic time, independent of game and device clocks', async () => {
  const f = fixture(); await f.load(response('player-a', { owned: ['supporter'], equipped: ['supporter'] }));
  f.game.speed = 1000000; f.game.turn += 100000; f.setWall(baseTime + 100 * 365 * 86400000);
  f.advance(1999);
  assert.equal(f.runtime.getAppearance().badge, 'supporter');
  f.setWall(baseTime - 100 * 365 * 86400000); f.advance(1);
  const expired = f.runtime.getContext().products.find(p => p.id === 'supporter');
  assert.equal(expired.owned, false); assert.equal(expired.equipped, false); assert.equal(expired.canPurchase, false);
  assert.equal(f.runtime.getAppearance().badge, null);
  await noMutation(f, () => f.runtime.equip('supporter'));
  await noMutation(f, () => f.runtime.checkout('supporter'));
  f.runtime.dispose();
});

test('the expiry timer notifies open views before rechecking the service', async () => {
  const f = fixture({ timers: true });
  await f.load(response('player-a', { owned: ['supporter'], equipped: ['supporter'] }));
  f.advance(2010); f.fireDue();
  assert.equal(f.notifications.at(-1).appearance.badge, null);
  assert.equal(f.notifications.at(-1).products.find(p => p.id === 'supporter').canPurchase, false);
  assert.equal(f.calls.length, 2);
  const recheck = f.runtime.refresh();
  assert.equal(f.calls.length, 2, 'Manual refresh shares the timer refresh');
  f.calls.at(-1).reject(Error('fixture offline after expiry'));
  await recheck;
  closed(f.runtime); f.runtime.dispose(); assert.equal(f.scheduled.size, 0);
});

test('hidden pages suspend both premium timers and revalidate expired rights immediately on return', async () => {
  const f = fixture({ timers: true });
  await f.load(response('player-a', { owned: ['supporter'], equipped: ['supporter'] }));
  assert.equal(f.scheduled.size, 2);
  f.sandbox.document = { hidden: true };
  await f.runtime.visibilityChanged();
  assert.equal(f.scheduled.size, 0);
  f.advance(60000); f.fireDue(); await f.runtime.refresh();
  assert.equal(f.calls.length, 1, 'No timer or direct refresh requests while the document is hidden');
  assert.equal(f.runtime.getAppearance().badge, null, 'Expiry remains enforced without a timer');
  f.sandbox.document.hidden = false;
  const resumed = f.runtime.visibilityChanged();
  assert.equal(f.calls.length, 2);
  assert.equal(f.notifications.at(-1).appearance.badge, null, 'An open view loses expired appearance before the response arrives');
  f.calls.at(-1).resolve({ ...response(), serverNow: new Date(baseTime + 60000).toISOString() });
  await resumed; assert.equal(f.scheduled.size, 1); f.runtime.dispose();
});

test('offline premium state has no polling timers and resumes with one fresh read', async () => {
  const f = fixture({ timers: true }); await f.load();
  f.sandbox.navigator.onLine = false; f.runtime.disconnect();
  assert.equal(f.scheduled.size, 0); await f.runtime.refresh();
  f.advance(60000); f.fireDue(); assert.equal(f.calls.length, 1);
  f.sandbox.navigator.onLine = true;
  const resumed = f.runtime.visibilityChanged(), parallel = f.runtime.refresh();
  assert.equal(f.calls.length, 2);
  f.calls.at(-1).resolve(response()); await Promise.all([resumed, parallel]);
  assert.equal(f.runtime.getContext().status, 'ready'); f.runtime.dispose();
});

test('timer callbacks and in-flight premium responses cannot restart polling after a tab becomes hidden', async () => {
  const f = fixture({ timers: true });
  await f.load(response('player-a', { owned: ['supporter'], equipped: ['supporter'] }));
  const callbacks = [...f.scheduled.values()].map(timer => timer.callback), inFlight = f.runtime.refresh();
  f.sandbox.document = { hidden: true }; await f.runtime.visibilityChanged();
  callbacks.forEach(callback => callback()); assert.equal(f.calls.length, 2);
  f.calls.at(-1).resolve(response()); await inFlight;
  assert.equal(f.scheduled.size, 0); f.runtime.dispose();
});

test('checkout accepts only the configured product URL, one opaque reference and the unchanged authenticated user', async () => {
  const good = destinations['gold-banner'] + '?client_reference_id=' + reference;
  const badUrls = [
    'https://other.example.test/pay?client_reference_id=' + reference,
    'https://buy.stripe.com.other.example.test/pay?client_reference_id=' + reference,
    destinations['moonlit-castle'] + '?client_reference_id=' + reference,
    good.replace('https:', 'http:'), good.replace('https:', ''),
    good.replace('https://', 'https://name:password@'),
    good + '&redirect=https://other.example.test/', good + '&client_reference_id=' + reference + '_second',
    good + '#success', destinations['gold-banner'], destinations['gold-banner'] + '?client_reference_id=short',
    destinations['gold-banner'] + '?client_reference_id=' + 'a'.repeat(201),
    destinations['gold-banner'] + '?client_reference_id=' + reference + '%2Fother',
    ' ' + good, good.replace('buy.stripe', 'buy.\nstripe'), good.replace('/fZu', '\\fZu'), null, { href: good }
  ];
  for (const url of badUrls) {
    const f = fixture(); await f.load();
    const pending = f.runtime.checkout('gold-banner'), rejected = assert.rejects(pending, undefined, String(url));
    assert.equal(f.calls.at(-1).route, '/premium/checkout');
    f.calls.at(-1).resolve({ ok: true, productId: 'gold-banner', url }); await rejected;
    assert.deepEqual(f.effects, []); f.runtime.dispose();
  }
  for (const result of [{ ok: false, productId: 'gold-banner', url: good }, { ok: true, productId: 'supporter', url: good }]) {
    const f = fixture(); await f.load();
    const pending = f.runtime.checkout('gold-banner'), rejected = assert.rejects(pending);
    f.calls.at(-1).resolve(result); await rejected; f.runtime.dispose();
  }
  for (const id of ids) {
    const f = fixture(); await f.load();
    const pending = f.runtime.checkout(id);
    assert.deepEqual(f.calls.at(-1).options, { method: 'POST', data: { productId: id } });
    const url = destinations[id] + '?client_reference_id=' + reference;
    f.calls.at(-1).resolve({ ok: true, productId: id, url });
    assert.deepEqual(clone(await pending), { url, productId: id, playerId: 'player-a' });
    assert(f.runtime.getContext().products.every(p => !p.owned), 'Opening checkout does not grant ownership');
    assert.deepEqual(f.effects, []); f.runtime.dispose();
  }
});

test('equipment is restricted to owned products and matching slots, including unequip', async () => {
  const f = fixture(); await f.load(response('player-a', { owned: ['gold-banner'] }));
  for (const [id, slot] of [['moonlit-castle', 'town'], ['supporter', 'badge'], ['gold-banner', 'town'], ['unknown', 'nameplate'], ['gold-banner', 'resources']]) await noMutation(f, () => f.runtime.equip(id, slot));
  const equip = f.runtime.equip('gold-banner', 'nameplate');
  f.calls.at(-1).resolve(response('player-a', { owned: ['gold-banner'], equipped: ['gold-banner'] })); await equip;
  assert.equal(f.runtime.getAppearance().nameplate, 'gold-banner');
  const copied = f.runtime.getContext(); copied.products[1].owned = true; copied.appearance.town = 'moonlit-castle'; copied.user.id = 'player-b';
  assert.equal(f.runtime.getAppearance().town, null); assert.equal(f.runtime.getContext().user.id, 'player-a');
  await noMutation(f, () => f.runtime.equip('moonlit-castle'));
  const clear = f.runtime.equip(null, 'nameplate');
  assert.deepEqual(f.calls.at(-1).options, { method: 'PUT', data: { slot: 'nameplate', productId: null } });
  f.calls.at(-1).resolve(response('player-a', { owned: ['gold-banner'] })); await clear;
  assert.equal(f.runtime.getAppearance().nameplate, null); f.runtime.dispose();
});

test('current network failures clear appearance and purchasing, while an old account failure cannot clear the new one', async () => {
  for (const action of ['refresh', 'checkout', 'equip']) {
    const f = fixture(); await f.load(response('player-a', { owned: ['gold-banner'], equipped: ['gold-banner'] }));
    const pending = action === 'refresh' ? f.runtime.refresh() : action === 'checkout' ? f.runtime.checkout('moonlit-castle') : f.runtime.equip('gold-banner');
    const settled = action === 'refresh' ? pending : assert.rejects(pending);
    f.calls.at(-1).reject(Error('fixture network failure')); await settled;
    closed(f.runtime, action); await noMutation(f, () => f.runtime.checkout('moonlit-castle')); f.runtime.dispose();
  }
  const f = fixture(); await f.load(response('player-a', { owned: ['gold-banner'] }));
  const old = f.runtime.equip('gold-banner'), oldCall = f.calls.at(-1), rejected = assert.rejects(old);
  f.setIdentity(identity('player-b', 2));
  const next = f.runtime.refreshIdentity(); f.calls.at(-1).resolve(response('player-b', { owned: ['moonlit-castle'], equipped: ['moonlit-castle'] })); await next;
  oldCall.reject(Error('old owner network failure')); await rejected;
  assert.equal(f.runtime.getContext().status, 'ready'); assert.equal(f.runtime.getAppearance().town, 'moonlit-castle'); f.runtime.dispose();
});

test('losing the current connection immediately blocks a previously ready account', async () => {
  const f = fixture();
  await f.load(response('player-a', { owned: ['gold-banner', 'supporter'], equipped: ['gold-banner', 'supporter'] }));
  assert.equal(f.runtime.getContext().ready, true);
  assert.equal(f.runtime.getContext().products.find(p => p.id === 'moonlit-castle').canPurchase, true);
  assert.equal(f.runtime.getAppearance().nameplate, 'gold-banner');
  f.setIdentity({ ...identity(), connected: false });
  await noMutation(f, () => f.runtime.checkout('moonlit-castle'));
  closed(f.runtime);
  assert.equal(f.runtime.getContext().status, 'offline');
  assert.equal(f.runtime.getContext().user.id, 'player-a', 'A lost connection does not change the recipient account');
  assert.deepEqual(clone(f.runtime.getAppearance()), noAppearance);
  assert.equal(f.notifications.at(-1).status, 'offline');
  assert.deepEqual(f.notifications.at(-1).appearance, noAppearance);
  await noMutation(f, () => f.runtime.equip('gold-banner'));
  await noMutation(f, () => f.runtime.equip(null, 'nameplate'));
  f.setIdentity(identity());
  closed(f.runtime, 'Reconnect alone must not restore cached entitlements');
  f.runtime.dispose();
});

test('disconnect discards an in-flight GET and requires a fresh verified response to restore rights', async () => {
  const f = fixture();
  await f.load(response('player-a', { owned: ['gold-banner'], equipped: ['gold-banner'] }));
  const old = f.runtime.refresh(), oldCall = f.calls.at(-1);
  f.runtime.disconnect();
  closed(f.runtime);
  assert.equal(f.runtime.getContext().status, 'offline');
  const notificationsAfterDisconnect = f.notifications.length;
  oldCall.resolve(response('player-a', { owned: ids, equipped: ids }));
  assert.equal((await old).status, 'offline');
  closed(f.runtime, 'The delayed successful GET must not restore any rights');
  assert.equal(f.notifications.length, notificationsAfterDisconnect, 'The stale GET must not publish a ready state');
  assert.equal(f.notifications.at(-1).status, 'offline');
  await noMutation(f, () => f.runtime.checkout('moonlit-castle'));
  await noMutation(f, () => f.runtime.equip('gold-banner'));
  await f.load(response('player-a', { owned: ['gold-banner'], equipped: ['gold-banner'] }));
  assert.equal(f.runtime.getContext().ready, true);
  assert.equal(f.runtime.getAppearance().nameplate, 'gold-banner');
  assert.equal(f.runtime.getContext().products.find(p => p.id === 'supporter').owned, false);
  f.runtime.dispose();
});

test('forged success query, saved premium flags and caller changes never grant rights or access storage', async () => {
  const f = fixture(), gameBefore = JSON.stringify(f.game);
  await f.load();
  assert(f.game.state.premium.includes('supporter'), 'The fixture actually contains forged imported ownership');
  assert(f.runtime.getContext().products.every(p => !p.owned));
  assert.deepEqual(clone(f.runtime.getAppearance()), noAppearance);
  await noMutation(f, () => f.runtime.equip('supporter'));
  assert.equal(JSON.stringify(f.game), gameBefore);
  assert.deepEqual(f.reads, []); assert.deepEqual(f.effects, []); f.runtime.dispose();
});

test('verified owned products remain visible without equipment and disappear on revocation or expiry', async () => {
  const f = fixture(); await f.load(response('player-a', { owned: ids }));
  assert.deepEqual(clone(f.runtime.getAppearance()), { ...noAppearance, ownedProducts: ids });
  const copy = f.runtime.getAppearance(); copy.ownedProducts.length = 0;
  assert.deepEqual(clone(f.runtime.getAppearance().ownedProducts), ids, 'Callers cannot erase or add cached ownership');
  f.advance(2000);
  assert.deepEqual(clone(f.runtime.getAppearance().ownedProducts), ['gold-banner', 'moonlit-castle']);
  const revoked = response('player-a', { owned: ['moonlit-castle'] }); revoked.appearance.ownedProducts = ids;
  await f.load(revoked);
  assert.deepEqual(clone(f.runtime.getAppearance().ownedProducts), ['moonlit-castle'], 'Authenticated products override a contradictory appearance array');
  f.runtime.dispose();
});

test('public ownership icons are ordered, accessible and independent from staff roles or local flags', () => {
  const f = fixture(), { cleanAppearance, nameMarkup, ownershipLabel } = f.sandbox.module.exports;
  const look = { ownedProducts: ['supporter', 'gold-banner', 'moonlit-castle', 'gold-banner', 'unknown'], isAdmin: true, isStaff: true };
  assert.deepEqual(clone(cleanAppearance(look).ownedProducts), ids);
  const html = nameMarkup('<img src=x onerror="bad()">', look);
  assert.equal((html.match(/data-premium-product=/g) || []).length, 3);
  assert(!html.includes('<button')); assert(!html.includes('<img src=x')); assert(html.includes('&lt;img'));
  for (const label of ['金彩の旗印を所有', '月影の城下を所有', '戦国VSサポーター（有効）']) assert(html.includes('aria-label="' + label + '"'));
  assert(!/運営|スタッフ/.test(html)); assert.equal(ownershipLabel(look), '金彩の旗印を所有・月影の城下を所有・戦国VSサポーター（有効）');
  for (const invalid of [null, { isAdmin: true, isStaff: true }, { owned: true, purchased: ids }, { ownedProducts: 'supporter' }]) assert(!nameMarkup('領主', invalid).includes('data-premium-product='));
  f.runtime.dispose();
});

test('alternative cosmetics preserve the selected shared slot and can be removed without owning the original', async () => {
  const f = fixture();
  const owned = ['silver-banner', 'phoenix-medallion', 'snow-town'];
  await f.load(response('player-a', { owned, equipped: owned }));
  assert.equal(f.runtime.getAppearance().nameplate, 'silver-banner');
  assert.equal(f.runtime.getAppearance().town, 'snow-town');
  assert.equal(f.runtime.getAppearance().badge, 'phoenix-medallion');
  assert.equal(f.runtime.getContext().products.find(p => p.id === 'gold-banner').owned, false);
  const clear = f.runtime.equip(null, 'nameplate');
  assert.deepEqual(f.calls.at(-1).options, { method: 'PUT', data: { slot: 'nameplate', productId: null } });
  f.calls.at(-1).resolve(response('player-a', { owned, equipped: ['phoenix-medallion', 'snow-town'] }));
  await clear; assert.equal(f.runtime.getAppearance().nameplate, null);
  assert.equal(f.runtime.getAppearance().town, 'snow-town');
  const {nameMarkup}=f.sandbox.module.exports;
  const markup=nameMarkup('新装の領主', f.runtime.getAppearance());
  assert(markup.includes('phoenix-medallion-v1.svg'));assert(markup.includes('snow-town-v1.webp'));
  f.runtime.dispose();
});

test('every new SKU validates only its own account-bound Stripe destination', async () => {
  const f=fixture();await f.load(response());
  for(const id of ['vermilion-banner','silver-banner','phoenix-medallion','sakura-town','snow-town']){
    const pending=f.runtime.checkout(id);
    f.calls.at(-1).resolve({ok:true,productId:id,url:destinations[id]+'?client_reference_id='+reference});
    const destination=await pending;assert.equal(destination.productId,id);assert.equal(destination.playerId,'player-a');
  }
  f.runtime.dispose();
});

function supporterSnapshot({ claimed = null, owned = Boolean(claimed), equipped = false, user = 'player-a' } = {}) {
  const value = response(user);
  value.supporterRewards = { periods: [{ periodId: 'srp_fixture_202611', periodKey: '202611', startsAt: '2026-11-01T12:00:00.000Z', endsAt: '2026-12-01T12:00:00.000Z', claimedProductId: claimed, choices: ['flower', 'moon', 'star'].map(motif => 'supporter-202611-' + motif) }] };
  value.appearance = { ...noAppearance, nameplate: equipped ? claimed : null, ownedProducts: owned && claimed ? [claimed] : [] };
  return value;
}

test('a 30-day pass is not equipment, disallows duplicate purchase and loses stale daily counts until server recheck', async () => {
  const f = fixture(), value = response('player-a', { owned: ['reroll-pass-30d'], expiresAt: baseTime + 3000 });
  value.rerollPass = { active: true, expiresAt: new Date(baseTime + 3000).toISOString(), dailyLimit: 3, usedToday: 2, remainingToday: 1, nextResetAt: new Date(baseTime + 1000).toISOString() };
  value.products.find(p => p.id === 'reroll-pass-30d').canPurchase = true;
  await f.load(value);
  assert.equal(f.runtime.getContext().rerollPass.remainingToday, 1); assert.equal(f.runtime.getContext().rerollPass.countsVerified, true);
  assert(!f.runtime.getAppearance().ownedProducts.includes('reroll-pass-30d'));
  await noMutation(f, () => f.runtime.checkout('reroll-pass-30d'));
  await noMutation(f, () => f.runtime.equip('reroll-pass-30d', 'badge'));
  f.advance(1000); f.game.speed = 1000000; f.setWall(baseTime - 86400000 * 300);
  assert.equal(f.runtime.getContext().rerollPass.countsVerified, false); assert.equal(f.runtime.getContext().rerollPass.remainingToday, 1, 'Do not guess a newly reset allowance');
  f.advance(2000);
  assert.equal(f.runtime.getContext().rerollPass.active, false); assert.equal(f.runtime.getContext().rerollPass.remainingToday, 0);
  assert.equal(f.runtime.getContext().products.find(p => p.id === 'reroll-pass-30d').canPurchase, false, 'Server must recheck before a new paid pass');
  f.runtime.dispose();
});

test('malformed pass counts never become a verified allowance', async () => {
  for (const values of [{ usedToday: -1, remainingToday: 3 }, { usedToday: 2, remainingToday: 3 }, { usedToday: 0, remainingToday: '3' }]) {
    const f = fixture(), value = response('player-a', { owned: ['reroll-pass-30d'] });
    value.rerollPass = { active: true, expiresAt: new Date(baseTime + 2000).toISOString(), dailyLimit: 3, nextResetAt: new Date(baseTime + 1000).toISOString(), ...values };
    await f.load(value); assert.equal(f.runtime.getContext().rerollPass, null); await noMutation(f, () => f.runtime.checkout('reroll-pass-30d')); f.runtime.dispose();
  }
});

test('a supporter choice is authenticated, nonoptimistic, idempotent on retry and retained without an active subscription', async () => {
  const f = fixture(), id = 'supporter-202611-moon', periodId = 'srp_fixture_202611';
  await f.load(supporterSnapshot());
  const copy = f.runtime.getContext(); copy.supporterRewards.periods[0].choices.push('supporter-202612-flower');
  await noMutation(f, () => f.runtime.claimSupporterReward(periodId, 'supporter-202612-flower'));
  await noMutation(f, () => f.runtime.claimSupporterReward('srp_missing', id));
  const first = f.runtime.claimSupporterReward(periodId, id), failed = assert.rejects(first), call = f.calls.at(-1);
  assert.equal(call.route, '/premium/supporter-choice?catalog=5');
  assert.deepEqual(call.options, { method: 'POST', data: { periodId, productId: id, requestId: 'fixture_supporter_choice_0001' } });
  assert(!f.runtime.getAppearance().ownedProducts.includes(id));
  await noMutation(f, () => f.runtime.claimSupporterReward(periodId, id));
  call.reject(Error('response was lost')); await failed;
  await f.load(supporterSnapshot());
  const retry = f.runtime.claimSupporterReward(periodId, id), retried = f.calls.at(-1);
  assert.deepEqual(retried.options, call.options);
  retried.resolve(supporterSnapshot({ claimed: id })); await retry;
  assert(f.runtime.getAppearance().ownedProducts.includes(id));
  assert.equal(f.runtime.getContext().products.find(p => p.id === 'supporter').owned, false);
  await noMutation(f, () => f.runtime.claimSupporterReward(periodId, id));
  const equip = f.runtime.equip(id, 'nameplate'); assert.equal(f.calls.at(-1).route, '/premium/appearance?catalog=5');
  f.calls.at(-1).resolve(supporterSnapshot({ claimed: id, equipped: true })); await equip;
  assert.equal(f.runtime.getAppearance().nameplate, id);
  const html = f.sandbox.module.exports.nameMarkup('領主', f.runtime.getAppearance());
  assert(html.includes('assets/premium/supporter-11-moon-v1.svg')); assert(html.includes('is-supporter-reward')); assert(html.includes('--supporter-background:#243947'));
  f.advance(86400000 * 60); assert.equal(f.runtime.getAppearance().nameplate, id, 'Permanent reward survives time and subscription expiry');
  f.runtime.dispose();
});

test('late supporter grants cannot cross accounts and inconsistent claim receipts cannot grant a reward', async () => {
  const id = 'supporter-202611-flower', periodId = 'srp_fixture_202611';
  const f = fixture(); await f.load(supporterSnapshot());
  const pending = f.runtime.claimSupporterReward(periodId, id), rejected = assert.rejects(pending), old = f.calls.at(-1);
  f.setIdentity(identity('player-b', 2)); const refresh = f.runtime.refreshIdentity(); f.calls.at(-1).resolve(response('player-b')); await refresh;
  old.resolve(supporterSnapshot({ claimed: id })); await rejected;
  assert.equal(f.runtime.getContext().user.id, 'player-b'); assert.deepEqual(clone(f.runtime.getAppearance()), noAppearance); f.runtime.dispose();
  const other = fixture(); await other.load(supporterSnapshot());
  const claim = other.runtime.claimSupporterReward(periodId, id), failure = assert.rejects(claim);
  other.calls.at(-1).resolve(supporterSnapshot({ claimed: id, owned: false })); await failure;
  closed(other.runtime); other.runtime.dispose();
});

test('metric events are explicitly named and do not alter any entitlement on success or failure', async () => {
  const f = fixture(); await f.load(response());
  const before = clone(f.runtime.getContext()), count = f.calls.length;
  assert.equal(await f.runtime.trackEvent('purchase_success', 'gold-banner'), false); assert.equal(f.calls.length, count);
  const view = f.runtime.trackEvent('shop_view'); assert.deepEqual(f.calls.at(-1).options, { method: 'POST', data: { event: 'shop_view' } });
  f.calls.at(-1).resolve({ ok: true }); assert.equal(await view, true);
  const click = f.runtime.trackEvent('checkout_start', 'gold-banner'); f.calls.at(-1).reject(Error('metrics offline')); assert.equal(await click, false);
  assert.deepEqual(clone(f.runtime.getContext()), before); assert.deepEqual(f.effects, []); f.runtime.dispose();
});

test('castle heritage rights stay account-bound, validate the exact payment destination and revoke on refund', async () => {
  const f = fixture(); await f.load(response('player-a', { owned: ['castle-heritage'], equipped: ['castle-heritage'] }));
  assert.equal(f.calls[0].route, '/premium?catalog=5');
  assert.equal(f.runtime.getAppearance().town, 'castle-heritage');
  assert(f.runtime.getAppearance().ownedProducts.includes('castle-heritage'));
  await noMutation(f, () => f.runtime.checkout('castle-heritage'));
  const refresh = f.runtime.refresh(); f.calls.at(-1).resolve(response()); await refresh;
  assert.equal(f.runtime.getAppearance().town, null);
  assert(!f.runtime.getAppearance().ownedProducts.includes('castle-heritage'));
  await noMutation(f, () => f.runtime.equip('castle-heritage'));
  const checkout = f.runtime.checkout('castle-heritage');
  f.calls.at(-1).resolve({ ok: true, productId: 'castle-heritage', url: destinations['castle-heritage'] + '?client_reference_id=' + reference });
  assert.equal((await checkout).productId, 'castle-heritage');
  assert.deepEqual(f.effects, []); f.runtime.dispose();
});

(async () => {
  let failed = 0;
  for (const [name, run] of tests) {
    try { await run(); console.log('PASS ' + name); }
    catch (error) { failed++; console.error('FAIL ' + name); console.error(error); }
  }
  console.log(JSON.stringify({ passed: tests.length - failed, failed, realPayments: 0, externalRequests: 0, gameSaves: 0, fixtureOnly: true }));
  if (failed) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
