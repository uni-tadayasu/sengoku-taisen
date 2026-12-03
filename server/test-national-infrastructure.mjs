import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {fixture, post, row, save, updateSave} from './test-court-support.mjs';
import {GameEngine} from './game-runtime.js';
import './national-infrastructure-model.js';
import {infrastructureProjection} from './national-infrastructure.js';

// These tests exercise the real HTTP route and D1 transactions in isolated
// SQLite databases. No production player, network, or notification is used.
const M = globalThis.SengokuInfrastructure;
const ROOT = '/infrastructure', ACTION = ROOT + '/action', DAY = 86400000;
const TABLES = ['national_infrastructure_state', 'national_infrastructure_requests'];
const clone = value => JSON.parse(JSON.stringify(value));
const materials = ['gold', 'rice', 'wood', 'stone', 'magatama'];
const assets = (h, p) => ({...save(h, p).state.resources, magatama: save(h, p).state.magatama});
const ledger = h => Object.fromEntries(TABLES.map(table => [table, h.sql.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()]));
const isAction = statements => statements.some(s => s.sql.includes('INSERT INTO national_infrastructure_requests'));
const requestCount = h => h.sql.prepare('SELECT COUNT(*) AS n FROM national_infrastructure_requests').get().n;
let passed = 0, failed = 0, maxBindings = 0;

async function scope(name, fn) {
  const h = harness();
  h.now = Date.UTC(2026, 11, 3, 6);
  const statement = h.db.statement.bind(h.db);
  h.db.statement = (query, params) => {
    maxBindings = Math.max(maxBindings, params.length);
    assert(params.length <= 100, 'D1 statement must respect its 100 parameter limit');
    return statement(query, params);
  };
  try { await fn(h); passed++; console.log('PASS ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name); console.error(error); }
  finally { h.close(); }
}
function fund(h, p) {
  updateSave(h, p, s => {
    s.resources = {gold: GameEngine.ASSET_CAP, rice: GameEngine.ASSET_CAP, wood: GameEngine.ASSET_CAP, stone: GameEngine.ASSET_CAP};
    s.magatama = GameEngine.ASSET_CAP;
  });
}
async function actor(h, name = '天下普請の江戸城領主', options = {admin: true}) {
  const p = await fixture(h, name, options);
  const clock = h.sql.prepare('SELECT revision FROM world_clock').get();
  await h.api('/world-clock', {method: 'PATCH', token: h.operator.token, body: {revision: clock.revision, running: false}});
  fund(h, p);
  return p;
}
async function read(h, p) {
  const result = await h.api(ROOT, {token: p?.token});
  assert.equal(result.data.ok, true);
  const v = result.data.infrastructure;
  assert.equal(v.version, 1);
  assert(Number.isSafeInteger(v.revision));
  assert(Number.isSafeInteger(v.serverNow));
  assert(Number.isFinite(v.elapsedMs));
  assert(Number.isFinite(v.speed));
  assert.equal(typeof v.running, 'boolean');
  assert(Array.isArray(v.clockEvents) && v.clockEvents.length <= 1024);
  assert(Number.isSafeInteger(v.clockCoverageFrom) && v.clockCoverageFrom <= v.serverNow);
  assert.equal(typeof v.canManage, 'boolean');
  assert(Array.isArray(v.projects));
  assert(Array.isArray(v.history) && v.history.length <= 20);
  assert(v.projects.every(p => M.projectView(p, v.serverNow)));
  return v;
}
async function body(h, p, ids = [M.FACILITIES[0].id], extra = {}) {
  const v = await read(h, p);
  return {action: 'build', region: M.REGIONS[0], facilityIds: ids,
    infrastructureRevision: v.revision, expectedRevision: row(h, p).revision,
    deviceId: p.deviceId, requestId: crypto.randomUUID(), ...extra};
}
async function invoke(h, p, b, expected = 200) {
  const r = await h.api(ACTION, post(p, b, expected));
  if (r.response.status === 200) {
    assert.equal(r.data.ok, true);
    assert(r.data.save && r.data.clock, 'Paid actions return the authoritative synchronization snapshot');
    assert.equal(r.data.save.state.infrastructureSequence, save(h, p).state.infrastructureSequence);
    assert(Number.isSafeInteger(r.data.revision));
    assert(r.data.infrastructure && r.data.receipt);
  }
  return r;
}
async function action(h, p, ids, extra = {}, expected = 200) {
  const b = await body(h, p, ids, extra);
  return {...await invoke(h, p, b, expected), body: b};
}
async function lease(h, p) { await h.api('/sync/lease', post(p, {deviceId: p.deviceId})); }
function delta(before, after, cost) {
  for (const key of materials) assert.equal(after[key], before[key] - (cost[key] || 0), 'Exact paid debit for ' + key);
}

await scope('authentication, 64 catalogue records, public visibility and read-only world state', async h => {
  await h.api(ROOT, {expected: 401});
  await h.api(ACTION, {method: 'POST', body: {}, expected: 401});
  assert.equal(M.FACILITIES.length, 64);
  const edo = await actor(h), visitor = await actor(h, '全国インフラの利用者', {startCastle: 'inuyama'});
  const before = ledger(h), own = row(h, edo).save_json;
  const ownerView = await read(h, edo), publicView = await read(h, visitor);
  assert.equal(ownerView.canManage, true);
  assert.equal(ownerView.resources.gold, GameEngine.ASSET_CAP);
  assert.equal(publicView.canManage, false);
  assert.equal(publicView.resources, null);
  assert.deepEqual(publicView.projects, ownerView.projects);
  assert.deepEqual(ledger(h), before);
  assert.equal(row(h, edo).save_json, own);
  const denied = await action(h, visitor, [M.FACILITIES[0].id], {}, 403);
  assert.equal(denied.data.error.code, 'INFRASTRUCTURE_EDO_REQUIRED');
  assert.deepEqual(ledger(h), before);
});

await scope('unknown and forged inputs cannot select facilities, cost, effects, roles or excess batch size', async h => {
  const edo = await actor(h), b = await body(h, edo), before = ledger(h), original = assets(h, edo);
  for (const patch of [{cost: {}}, {isAdmin: true}, {effects: {gold: 99}}, {region: '__proto__'},
    {facilityIds: ['__proto__']}, {facilityIds: []}, {facilityIds: Array(4).fill(M.FACILITIES[0].id)},
    {facilityIds: [M.FACILITIES[0].id, M.FACILITIES[0].id]}, {infrastructureRevision: -1},
    {expectedRevision: 1.5}, {days: 7}, {action: 'renew', days: 365}, {deviceId: ''}]) {
    await invoke(h, edo, {...b, ...patch}, 400);
  }
  assert.deepEqual(ledger(h), before);
  assert.deepEqual(assets(h, edo), original);
});

await scope('one confirmed build pays exactly once and becomes shared only at its completion time', async h => {
  const edo = await actor(h), visitor = await actor(h, '東国の領主', {startCastle: 'inuyama'});
  const untouched = row(h, visitor).save_json, before = assets(h, edo), old = clone(save(h, edo));
  const result = await action(h, edo, [M.FACILITIES[0].id]);
  const receipt = result.data.receipt, project = result.data.infrastructure.projects[0];
  delta(before, assets(h, edo), receipt.cost);
  assert.equal(result.data.idempotent, false);
  assert.equal(result.data.save.state.infrastructureSequence, (old.state.infrastructureSequence || 0) + 1);
  assert.equal(requestCount(h), 1);
  assert.equal(project.level, 0);
  assert.equal(project.targetLevel, 1);
  assert(project.completesAt > h.now);
  assert.equal(project.maintenanceUntil, project.completesAt + DAY);
  assert.equal(M.projectView(project, h.now).active, false);
  assert.equal(M.projectView(project, project.completesAt - 1).active, false);
  assert.equal(M.projectView(project, project.completesAt).active, true);
  const publicView = await read(h, visitor);
  assert.deepEqual(publicView.projects, result.data.infrastructure.projects);
  assert.equal(publicView.resources, null);
  assert.equal(row(h, visitor).save_json, untouched);
  const stateBeforeRead = ledger(h);
  h.now = project.completesAt;
  await read(h, visitor);
  assert.deepEqual(ledger(h), stateBeforeRead, 'Completion is derived without a write or resource change');
  assert.equal(row(h, visitor).save_json, untouched);
  if (process.env.SENGOKU_INFRASTRUCTURE_QA_DTO) writeFileSync(process.env.SENGOKU_INFRASTRUCTURE_QA_DTO, JSON.stringify(await read(h, edo), null, 2));
});

await scope('semantic retries and concurrent retries return one immutable receipt and one debit', async h => {
  const edo = await actor(h), b = await body(h, edo), before = assets(h, edo);
  const concurrent = await Promise.all([invoke(h, edo, b, null), invoke(h, edo, b, null)]);
  assert(concurrent.some(r => r.response.status === 200));
  assert(concurrent.every(r => [200, 409].includes(r.response.status)));
  assert.equal(requestCount(h), 1);
  const accepted = concurrent.find(r => r.response.status === 200).data;
  delta(before, assets(h, edo), accepted.receipt.cost);
  const stable = assets(h, edo), replay = await invoke(h, edo, {...b, expectedRevision: 0, infrastructureRevision: 0, deviceId: 'readback-only'});
  assert.equal(replay.data.idempotent, true);
  assert.deepEqual(replay.data.receipt, accepted.receipt);
  assert.deepEqual(assets(h, edo), stable);
  for (const patch of [{region: M.REGIONS[1]}, {facilityIds: [M.FACILITIES[1].id]}, {action: 'renew', days: 1}]) {
    const rejected = await invoke(h, edo, {...b, ...patch}, 409);
    assert.equal(rejected.data.error.code, 'REQUEST_ID_REUSED');
  }
});

await scope('batch builds are all-or-nothing for shortages and existing construction', async h => {
  const edo = await actor(h), ids = M.FACILITIES.slice(0, 3).map(f => f.id);
  const b = await body(h, edo, ids);
  updateSave(h, edo, state => { state.resources.gold = 1; });
  const poor = {...b, expectedRevision: row(h, edo).revision}, before = ledger(h), balance = assets(h, edo);
  const denied = await invoke(h, edo, poor, 409);
  assert.equal(denied.data.error.code, 'INFRASTRUCTURE_SHORTAGE');
  assert.deepEqual(ledger(h), before);
  assert.deepEqual(assets(h, edo), balance);
  fund(h, edo);
  const first = await action(h, edo, [ids[0]]), stable = ledger(h), funds = assets(h, edo);
  const overlap = await action(h, edo, ids, {}, 409);
  assert.equal(overlap.data.error.code, 'INFRASTRUCTURE_BUILDING');
  assert.deepEqual(ledger(h), stable);
  assert.deepEqual(assets(h, edo), funds);
  const duplicate = await action(h, edo, [ids[0]], {}, 409);
  assert.equal(duplicate.data.error.code, 'INFRASTRUCTURE_BUILDING');
  h.now = first.data.receipt.projects[0].completesAt;
  await lease(h, edo);
  fund(h, edo);
  const batchedBefore = assets(h, edo), batch = await action(h, edo, ids);
  delta(batchedBefore, assets(h, edo), batch.data.receipt.cost);
  assert.equal(batch.data.infrastructure.projects.length, 3);
  assert.equal(requestCount(h), 2);
});

await scope('writer, save and global revision preconditions never partially spend', async h => {
  const edo = await actor(h), b = await body(h, edo), before = ledger(h), balance = assets(h, edo);
  for (const [patch, code] of [[{deviceId: 'other-writer'}, 'LEASE_REQUIRED'],
    [{expectedRevision: b.expectedRevision - 1}, 'REVISION_CONFLICT'],
    [{infrastructureRevision: b.infrastructureRevision + 1}, 'INFRASTRUCTURE_CHANGED']]) {
    const r = await invoke(h, edo, {...b, ...patch}, 409);
    assert.equal(r.data.error.code, code);
  }
  assert.deepEqual(ledger(h), before);
  assert.deepEqual(assets(h, edo), balance);
});

await scope('global state, receipt and player resources roll back together on transaction failure', async h => {
  const edo = await actor(h), b = await body(h, edo), before = ledger(h), original = row(h, edo).save_json;
  h.beforeBatch = statements => { if (isAction(statements)) statements.push(h.db.prepare('UPDATE missing_infrastructure_fixture SET n=1')); };
  await invoke(h, edo, b, 500);
  assert.deepEqual(ledger(h), before);
  assert.equal(row(h, edo).save_json, original);
  h.beforeBatch = null;
  await invoke(h, edo, b);
  assert.equal(requestCount(h), 1);
});

await scope('authority changes at commit cannot charge the previous Edo lord', async h => {
  const edo = await actor(h), successor = await actor(h, '新しい江戸城領主', {startCastle: 'inuyama'});
  const b = await body(h, edo), before = ledger(h), original = row(h, edo).save_json;
  h.beforeBatch = statements => {
    if (!isAction(statements)) return;
    h.beforeBatch = null;
    h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(successor.user.id);
  };
  const r = await invoke(h, edo, b, null);
  assert([403, 409].includes(r.response.status));
  assert.deepEqual(ledger(h), before);
  assert.equal(row(h, edo).save_json, original);
});

await scope('new saves and changed clock revisions win over a stale construction transaction', async h => {
  const edo = await actor(h);
  for (const kind of ['save', 'clock']) {
    const b = await body(h, edo), before = ledger(h);
    let winner;
    h.beforeBatch = statements => {
      if (!isAction(statements)) return;
      h.beforeBatch = null;
      if (kind === 'save') updateSave(h, edo, state => { state.resources.gold -= 123; });
      else h.sql.prepare('UPDATE world_clock SET revision=revision+1').run();
      winner = row(h, edo).save_json;
    };
    await invoke(h, edo, b, 409);
    assert.deepEqual(ledger(h), before);
    assert.equal(row(h, edo).save_json, winner);
  }
});

await scope('old saved content under a fresh transport revision cannot refund paid infrastructure', async h => {
  const edo = await actor(h), old = clone(save(h, edo));
  await action(h, edo, [M.FACILITIES[0].id]);
  const paid = row(h, edo), paidWorld = ledger(h);
  const rejected = await h.api('/sync', {method: 'PUT', token: edo.token,
    body: {deviceId: edo.deviceId, revision: paid.revision, save: old}, expected: 409});
  assert.equal(rejected.data.error.code, 'INFRASTRUCTURE_REFRESH_REQUIRED');
  assert.equal(row(h, edo).save_json, paid.save_json);
  assert.deepEqual(ledger(h), paidWorld);
});

await scope('maintenance expiry pauses benefits without deleting levels or changing any resources', async h => {
  const edo = await actor(h), built = await action(h, edo, [M.FACILITIES[0].id]);
  const p = built.data.infrastructure.projects[0], original = assets(h, edo), stable = ledger(h);
  assert.equal(M.projectView(p, p.maintenanceUntil - 1).active, true);
  h.now = p.maintenanceUntil;
  const expired = await read(h, edo), paused = M.projectView(expired.projects[0], h.now);
  assert.equal(paused.active, false);
  assert.equal(paused.effectiveLevel, 1);
  assert.equal(paused.needsMaintenance, true);
  assert.deepEqual(assets(h, edo), original);
  assert.deepEqual(ledger(h), stable);
  await lease(h, edo);
  const before = assets(h, edo), renewed = await action(h, edo, [p.facilityId], {action: 'renew', days: 3});
  delta(before, assets(h, edo), renewed.data.receipt.cost);
  assert.equal(renewed.data.infrastructure.projects[0].maintenanceUntil, h.now + 3 * DAY);
  assert.equal(M.projectView(renewed.data.infrastructure.projects[0], h.now).active, true);
});

await scope('renewal preserves paid days, rejects excess prepayment and never fills an expired gap', async h => {
  const edo = await actor(h), built = await action(h, edo, [M.FACILITIES[0].id]);
  let p = built.data.infrastructure.projects[0];
  h.now = p.completesAt;
  await lease(h, edo);
  const firstUntil = p.maintenanceUntil;
  for (let i = 0; i < 4; i++) {
    fund(h, edo);
    p = (await action(h, edo, [p.facilityId], {action: 'renew', days: 7})).data.infrastructure.projects[0];
  }
  assert.equal(p.maintenanceUntil, firstUntil + 28 * DAY);
  fund(h, edo);
  const stable = ledger(h), funds = assets(h, edo);
  const denied = await action(h, edo, [p.facilityId], {action: 'renew', days: 3}, 409);
  assert.equal(denied.data.error.code, 'INFRASTRUCTURE_MAINTENANCE_LIMIT');
  assert.deepEqual(ledger(h), stable);
  assert.deepEqual(assets(h, edo), funds);
  const gapStart = p.maintenanceUntil;
  h.now = gapStart + 3600000;
  await lease(h, edo);
  p = (await action(h, edo, [p.facilityId], {action: 'renew', days: 1})).data.infrastructure.projects[0];
  assert.equal(M.projectView(p, gapStart + 1800000).active, false);
  assert.equal(M.projectView(p, h.now - 1).active, false);
  assert.equal(M.projectView(p, h.now).active, true);
  assert.equal(M.projectView(p, gapStart - 1).active, true, 'Previously paid history remains valid');
});

await scope('upgrades preserve the previous level timeline and prepaid remainder without retroactive levels', async h => {
  const edo = await actor(h), first = await action(h, edo, [M.FACILITIES[0].id]);
  let p = first.data.infrastructure.projects[0];
  const created = h.now, firstCompletion = p.completesAt;
  h.now = firstCompletion + 1000;
  await lease(h, edo);
  p = (await action(h, edo, [p.facilityId], {action: 'renew', days: 3})).data.infrastructure.projects[0];
  const prepaid = p.maintenanceUntil, started = h.now;
  fund(h, edo);
  p = (await action(h, edo, [p.facilityId])).data.infrastructure.projects[0];
  assert.equal(p.level, 1);
  assert.equal(p.targetLevel, 2);
  assert.equal(p.maintenanceUntil, Math.max(prepaid, p.completesAt) + DAY);
  assert.equal(M.projectView(p, created - 1).active, false);
  assert.equal(M.projectView(p, firstCompletion - 1).active, false);
  assert.equal(M.projectView(p, firstCompletion).activeLevel, 1);
  assert.equal(M.projectView(p, started).activeLevel, 1);
  assert.equal(M.projectView(p, p.completesAt - 1).activeLevel, 1);
  assert.equal(M.projectView(p, p.completesAt).activeLevel, 2);
});

await scope('upgrading an expired structure does not revive its old level during construction', async h => {
  const edo = await actor(h), first = await action(h, edo, [M.FACILITIES[0].id]);
  let p = first.data.infrastructure.projects[0];
  const expired = p.maintenanceUntil;
  h.now = expired + 60000;
  await lease(h, edo);
  fund(h, edo);
  p = (await action(h, edo, [p.facilityId])).data.infrastructure.projects[0];
  assert.equal(M.projectView(p, expired - 1).activeLevel, 1);
  assert.equal(M.projectView(p, expired + 1).active, false);
  assert.equal(M.projectView(p, h.now).active, false);
  assert.equal(M.projectView(p, p.completesAt - 1).active, false);
  assert.equal(M.projectView(p, p.completesAt).activeLevel, 2);
});

await scope('all 64 facilities can be built through the real API and survive unrelated saves', async h => {
  const edo = await actor(h), original = M.FACILITIES.map(f => f.id);
  for (const [i, id] of original.entries()) {
    if (i % 8 === 0) h.resetRates();
    fund(h, edo);
    const result = await action(h, edo, [id]);
    assert(result.data.infrastructure.projects.some(p => p.facilityId === id && p.targetLevel === 1));
  }
  const v = await read(h, edo);
  assert.equal(v.projects.length, 64);
  assert.equal(new Set(v.projects.map(p => p.facilityId)).size, 64);
  assert.equal(requestCount(h), 64);
  const stable = ledger(h), snapshot = (await h.api('/sync?deviceId=' + edo.deviceId, {token: edo.token})).data;
  await h.api('/sync', {method: 'PUT', token: edo.token, body: {deviceId: edo.deviceId, revision: snapshot.revision, save: snapshot.save}});
  assert.deepEqual(ledger(h), stable);
  assert.equal((await read(h, edo)).projects.length, 64);
});

await scope('maximum-level structures cannot be charged for an extra level and regions remain independent', async h => {
  const edo = await actor(h), id = M.FACILITIES[0].id;
  for (let level = 1; level <= M.MAX_LEVEL; level++) {
    h.resetRates();
    fund(h, edo);
    const result = await action(h, edo, [id]);
    const project = result.data.infrastructure.projects.find(p => p.region === M.REGIONS[0] && p.facilityId === id);
    assert.equal(project.targetLevel, level);
    h.now = project.completesAt;
    await lease(h, edo);
  }
  fund(h, edo);
  const before = ledger(h), original = assets(h, edo);
  const denied = await action(h, edo, [id], {}, 409);
  assert.equal(denied.data.error.code, 'INFRASTRUCTURE_MAX_LEVEL');
  assert.deepEqual(ledger(h), before);
  assert.deepEqual(assets(h, edo), original);
  const elsewhere = await action(h, edo, [id], {region: M.REGIONS[1]});
  assert.equal(elsewhere.data.infrastructure.projects.find(p => p.region === M.REGIONS[1]).targetLevel, 1);
  assert.equal(elsewhere.data.infrastructure.projects.find(p => p.region === M.REGIONS[0]).targetLevel, M.MAX_LEVEL);
});

await scope('public projections preserve the initial clock anchor, speed changes, pauses and bounded coverage', async h => {
  const edo = await actor(h);
  await action(h, edo, [M.FACILITIES[0].id]);
  // A current world with no recorded changes still has an authoritative epoch.
  h.sql.prepare('DELETE FROM muromachi_clock_events').run();
  const stored = h.sql.prepare('SELECT * FROM world_clock').get();
  h.now += 2000;
  const noEvents = await infrastructureProjection(h.db, h.now);
  assert.equal(noEvents.clockEvents[0].realMs, stored.anchor_real_ms);
  assert.equal(noEvents.clockEvents[0].elapsedMs, stored.base_elapsed_ms);
  assert.equal(noEvents.clockEvents[0].running, false);
  const epoch = h.now;
  let revision = stored.revision;
  await h.api('/world-clock', {method: 'PATCH', token: edo.token, body: {revision, running: true, speed: 2}});
  revision++;
  h.now += 5000;
  await h.api('/world-clock', {method: 'PATCH', token: edo.token, body: {revision, running: false}});
  revision++;
  h.now += 7000;
  await h.api('/world-clock', {method: 'PATCH', token: edo.token, body: {revision, running: true, speed: 4}});
  h.now += 1000;
  const projected = await read(h, edo);
  assert(projected.clockEvents.some(e => e.realMs === stored.anchor_real_ms && !e.running));
  assert(projected.clockEvents.some(e => e.realMs === epoch && e.running && e.speed === 2));
  assert(projected.clockEvents.some(e => e.realMs === epoch + 5000 && !e.running));
  assert(projected.clockEvents.some(e => e.realMs === epoch + 12000 && e.running && e.speed === 4));
  assert.equal(projected.elapsedMs, stored.base_elapsed_ms + 14000);
  assert.equal(projected.running, true);
  assert.equal(projected.speed, 4);
  assert(projected.clockEvents.every((e, i, list) => e.realMs <= projected.serverNow && (!i || e.realMs > list[i - 1].realMs)));
  const actualClock = (await h.api('/world-clock', {token: edo.token})).data.clock;
  const historicalEndpoint = await infrastructureProjection(h.db, h.now, {...actualClock, elapsedMs: actualClock.elapsedMs - 12000});
  assert.equal(historicalEndpoint.elapsedMs, actualClock.elapsedMs, 'Replay endpoints must not replace the real clock sample');
  assert.deepEqual(historicalEndpoint.clockEvents, projected.clockEvents);

  // A burst of administrative changes cannot create an unbounded response or
  // invent effects for a period whose preceding anchor was discarded.
  h.sql.prepare('DELETE FROM muromachi_clock_events').run();
  const start = h.now - 100000;
  const insert = h.sql.prepare('INSERT INTO muromachi_clock_events(revision,real_ms,elapsed_ms,running,speed) VALUES(?,?,?,?,?)');
  for (let i = 0; i < 1030; i++) insert.run(i, start + i, i * 2, 1, 2);
  h.sql.prepare('UPDATE world_clock SET revision=1030,anchor_real_ms=?,base_elapsed_ms=?,running=1,speed=2').run(start + 1030, 2060);
  h.now += 2000;
  const bounded = await read(h, edo);
  assert.equal(bounded.clockEvents.length, 1024);
  assert.equal(bounded.clockCoverageFrom, bounded.clockEvents[0].realMs);
  assert(bounded.clockCoverageFrom > start);
  assert(bounded.clockEvents.every((e, i, list) => !i || e.realMs > list[i - 1].realMs));
});

await scope('migration contains only schema and health advertises the prepared feature', async h => {
  const migration = readFileSync(new URL('./drizzle/0089_national_infrastructure.sql', import.meta.url), 'utf8');
  for (const statement of migration.split('--> statement-breakpoint')) {
    const withoutComments = statement.replace(/^\s*--.*$/gm, '').trim();
    assert(/^CREATE (?:TABLE|INDEX|TRIGGER)\b/.test(withoutComments), 'Migration statements must create schema only');
  }
  const health = (await h.api('/health')).data;
  assert.equal(health.features.nationalInfrastructure, true);
});

console.log(JSON.stringify({passed, failed, maxBindings}));
if (failed) process.exitCode = 1;
