import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture, post, row, save, updateSave} from './test-court-support.mjs';
import {GameEngine, GAME_OFFICERS} from './game-runtime.js';

// Real routes, canonical gameplay files and isolated SQLite transactions.
// The only direct fixture edits fund the operator and injure a test character.
const M = globalThis.SengokuInfrastructure, H = globalThis.SengokuHero;
const elapsed = state => state.turn * 60000 + Math.round(state.realtime.elapsed * 1000);
const request = (h, p) => ({requestId: crypto.randomUUID(), deviceId: p.deviceId, expectedRevision: row(h, p).revision});
const read = async (h, p) => (await h.api('/sync?deviceId=' + p.deviceId, {token: p.token})).data;
const lease = async (h, p) => (await h.api('/sync/lease', post(p, {deviceId: p.deviceId}))).data;
const write = (h, p, value, expected = 200) => h.api('/sync', {method: 'PUT', token: p.token,
  body: {deviceId: p.deviceId, revision: row(h, p).revision, save: value}, expected});
const marching = h => h.sql.prepare('SELECT * FROM battle_marches ORDER BY id').all();
const saved = (h, p) => ({save: row(h, p).save_json, revision: row(h, p).revision, marches: marching(h)});
let passed = 0, calls = 0;

async function scope(name, run) {
  const h = harness();
  try { await run(h); passed++; console.log('PASS ' + name); }
  finally { calls += h.calls; h.close(); }
}
async function clock(h, operator, patch) {
  const before = (await h.api('/world-clock', {token: operator.token})).data.clock;
  return (await h.api('/world-clock', {method: 'PATCH', token: operator.token,
    body: {revision: before.revision, ...patch}})).data.clock;
}
async function build(h, operator, facilityId, region = '東海') {
  updateSave(h, operator, state => {
    state.resources = {gold: GameEngine.ASSET_CAP, rice: GameEngine.ASSET_CAP,
      wood: GameEngine.ASSET_CAP, stone: GameEngine.ASSET_CAP};
  });
  const before = save(h, operator).state.resources;
  const view = (await h.api('/infrastructure', {token: operator.token})).data.infrastructure;
  const result = (await h.api('/infrastructure/action', post(operator, {...request(h, operator),
    action: 'build', facilityIds: [facilityId], region, infrastructureRevision: view.revision}))).data;
  for (const key of M.RESOURCE_KEYS) assert.equal(save(h, operator).state.resources[key], before[key] - result.receipt.cost[key]);
  assert.equal(result.infrastructure.projects.length, 1);
  return result.infrastructure.projects[0];
}
async function character(h, p) {
  const snapshot = await read(h, p), game = GameEngine.fromSave(snapshot.save, GAME_OFFICERS);
  assert(game.createHero({name: '普請を使う分身'}).ok);
  await write(h, p, game.exportSnapshot());
  updateSave(h, p, state => { state.hero.xp = H.MAX_XP; state.hero.hp = 0; });
}
function injure(h, p) {
  updateSave(h, p, state => { state.hero.hp = 0; state.resources.rice = 100000; });
}
async function healAndCheck(h, p, expectedCost) {
  const before = save(h, p), maximum = H.health(before.state.hero, 'samurai').max;
  const result = (await h.api('/hero/heal', post(p, request(h, p)))).data;
  assert.equal(result.healing.hpBefore, 0);
  assert.equal(result.healing.hpAfter, maximum);
  assert.equal(result.healing.recoveredHp, maximum);
  assert.equal(result.healing.riceCost, expectedCost);
  assert.equal(result.save.state.resources.rice, before.state.resources.rice - expectedCost);
  assert.equal(save(h, p).state.resources.rice, before.state.resources.rice - expectedCost);
  assert.equal(save(h, p).state.hero.hp, maximum);
  for (const key of ['gold', 'wood', 'stone']) assert.equal(result.save.state.resources[key], before.state.resources[key]);
  assert.equal(result.save.state.hero.healingSequence, (before.state.hero.healingSequence || 0) + 1);
  return result;
}
function shorten(value, reduction) {
  const out = structuredClone(value), march = out.state.march;
  march.travel = globalThis.SengokuTravel.plan({...march.travel, infrastructureReduction: reduction});
  march.arrivesElapsedMs = march.departedElapsedMs + march.travel.durationMs;
  // This must be a well-formed native march: the HTTP rejection should come
  // from the authoritative paid-benefit check, not malformed timing fields.
  assert.doesNotThrow(() => GameEngine.fromSave(out, GAME_OFFICERS));
  return out;
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('Infrastructure effect tests must never access the network'); };
try {
  await scope('healing charges current paid support with an old save and removes it exactly at expiry during a pause', async h => {
    const edo = await fixture(h, '普請回復の江戸城', {admin: true});
    const visitor = await fixture(h, '普請回復の利用者', {startCastle: 'kiyosu'});
    await character(h, visitor);
    const initialElapsed = elapsed(save(h, visitor).state);
    const project = await build(h, edo, 'infirmary');
    const maximum = H.health(save(h, visitor).state.hero, 'samurai').max;
    const reduction = M.facility('infirmary').effects.healingReduction;
    const discounted = Math.ceil(maximum * (1 - reduction));
    assert(discounted < maximum, 'The fixture must exercise a visible, nonzero discount');

    h.now = project.completesAt + 1000;
    const snapshot = await lease(h, visitor);
    assert(snapshot.clock.elapsedMs > initialElapsed);
    assert.equal(elapsed(snapshot.save.state), initialElapsed, 'The beneficiary has not replayed the offline interval');
    assert.equal(M.projectView(project, h.now).active, true);
    injure(h, visitor);
    const paid = await healAndCheck(h, visitor, discounted);
    assert.equal(elapsed(paid.save.state), initialElapsed, 'A heal must not pretend that offline gameplay was replayed');

    const paused = await clock(h, edo, {running: false});
    assert.equal(paused.running, false);
    h.now = project.maintenanceUntil - 1;
    const beforeExpiry = await lease(h, visitor);
    assert.equal(beforeExpiry.clock.elapsedMs, paused.elapsedMs);
    injure(h, visitor);
    await healAndCheck(h, visitor, discounted);

    h.now = project.maintenanceUntil;
    injure(h, visitor);
    const expired = await healAndCheck(h, visitor, maximum);
    assert.equal(expired.clock.elapsedMs, paused.elapsedMs, 'Expiry follows real time even while the shared clock is paused');
    assert.equal(M.projectView(project, h.now).active, false);
    assert.equal(h.sql.prepare("SELECT COUNT(*) AS n FROM reward_requests WHERE actor_id=? AND kind='hero_full_heal'").get(visitor.user.id).n, 3);
  });

  await scope('a well-formed imported march cannot claim an infrastructure discount with no paid facilities', async h => {
    const p = await fixture(h, '不正短縮の検証', {startCastle: 'kiyosu'});
    const local = GameEngine.fromSave(save(h, p), GAME_OFFICERS);
    assert(local.departAttack('inabayama', 'balanced', 1000).ok);
    const ordinary = local.exportSnapshot(), forged = shorten(ordinary, .2);
    assert(forged.state.march.travel.durationMs < ordinary.state.march.travel.durationMs);
    const before = saved(h, p);
    const denied = await write(h, p, forged, 409);
    assert.equal(denied.data.error.code, 'INFRASTRUCTURE_REFRESH_REQUIRED');
    assert.deepEqual(saved(h, p), before, 'No reservation, save revision, troops or resources may commit on rejection');
    const accepted = (await write(h, p, ordinary)).data;
    assert.equal(accepted.save.state.march.authority, 'server');
    assert.equal(marching(h).length, 1, 'Rejecting a forged claim does not block a subsequent legitimate departure');
  });

  await scope('a paid local departure survives expiry before upload while a claim above its actual benefit is rejected', async h => {
    const edo = await fixture(h, '街道普請の江戸城', {admin: true});
    await clock(h, edo, {running: false});
    const project = await build(h, edo, 'highway');
    h.now = project.maintenanceUntil - 1000;
    await clock(h, edo, {running: true});
    const p = await fixture(h, '街道を発つ利用者', {startCastle: 'kiyosu'});
    const snapshot = await read(h, p);
    const local = GameEngine.fromSave(snapshot.save, GAME_OFFICERS, {
      infrastructureProjection: snapshot.infrastructureProjection,
      courtEstateProjection: snapshot.courtEstateProjection,
      maintenanceAuthority: snapshot.maintenanceAuthority
    });
    const departure = local.departAttack('uchijo', 'balanced', 1000);
    assert(departure.ok, departure.message);
    const value = local.exportSnapshot(), native = value.state.march;
    assert.equal(native.travel.infrastructureReduction, M.facility('highway').effects.marchReduction);
    assert(native.travel.durationMs < native.travel.baseDurationMs, 'This long route must actually become faster');
    assert.equal(M.projectView(project, h.now).active, true);
    const troopsAfterReservation = value.state.troops, resourcesAfterReservation = structuredClone(value.state.resources);

    h.now += 2000;
    assert.equal(M.projectView(project, h.now).active, false);
    const before = saved(h, p), forged = shorten(value, .2);
    const denied = await write(h, p, forged, 409);
    assert.equal(denied.data.error.code, 'INFRASTRUCTURE_REFRESH_REQUIRED');
    assert.deepEqual(saved(h, p), before);

    const accepted = (await write(h, p, value)).data;
    assert.equal(accepted.save.state.march.authority, 'server');
    assert.equal(accepted.save.state.march.travel.infrastructureReduction, native.travel.infrastructureReduction);
    assert.equal(accepted.save.state.march.travel.durationMs, native.travel.durationMs);
    assert.equal(accepted.save.state.march.arrivesElapsedMs, native.arrivesElapsedMs);
    assert.equal(accepted.save.state.troops, troopsAfterReservation);
    assert.deepEqual(accepted.save.state.resources, resourcesAfterReservation, 'Promotion does not reserve or pay twice');
    assert.equal(marching(h).length, 1);
    const payload = JSON.parse(marching(h)[0].payload_json);
    assert.equal(payload.imported, true);
    assert.equal(payload.nativeMarch.travel.infrastructureReduction, native.travel.infrastructureReduction);
  });
} finally {
  globalThis.fetch = originalFetch;
}
console.log(`PASS authoritative infrastructure effects: ${passed} groups / ${calls} isolated API calls`);
