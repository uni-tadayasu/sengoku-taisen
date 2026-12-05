import {isNabeshima} from './nabeshima.js';
import {withCourtEstateGuard} from './court-estate-guard.js';
import {GameEngine, GAME_OFFICERS} from './game-runtime.js';
import './national-infrastructure-model.js';

// Every public work is held outside player saves. A receipt, the payer's debit,
// and the shared world revision enter the database in the same transaction.
const M = globalThis.SengokuInfrastructure;
const DAY = 86400000, MAX_PREPAY_DAYS = 31, MAX_BATCH = 3;
const ASSETS = ['gold', 'rice', 'wood', 'stone', 'magatama'];
const MATERIALS = ['gold', 'rice', 'wood', 'stone'];
const S = (db, sql, ...args) => db.prepare(sql).bind(...args);
const results = value => value?.results || [];
const copy = value => JSON.parse(JSON.stringify(value));
const receiptGate = 'EXISTS(SELECT 1 FROM national_infrastructure_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const cache = new WeakMap();
const clockCache = new WeakMap();
const zeroMaterials = () => Object.fromEntries(MATERIALS.map(key => [key, 0]));
const initial = () => ({version: 1, projects: [], totalInvestment: zeroMaterials(), renown: 0});
const validMoney = value => Number.isSafeInteger(value) && value >= 0;

function decodeState(row) {
  if (!row) return {state: initial(), revision: 0};
  const state = JSON.parse(row.data_json);
  if (!state || state.version !== 1 || !Array.isArray(state.projects) ||
      state.projects.length > M.REGIONS.length * M.FACILITIES.length ||
      !validMoney(state.renown) || !state.totalInvestment ||
      MATERIALS.some(key => !validMoney(state.totalInvestment[key]))) {
    throw Error('Invalid persisted national infrastructure state');
  }
  const keys = new Set();
  for (const project of state.projects) {
    if (!M.projectView(project, 0)) throw Error('Invalid persisted national infrastructure project');
    const key = project.region + ':' + project.facilityId;
    if (keys.has(key)) throw Error('Duplicate persisted national infrastructure project');
    keys.add(key);
  }
  return {state, revision: Number(row.revision)};
}

export async function readInfrastructureState(db, {fresh = false} = {}) {
  const now = Date.now(), found = cache.get(db);
  // A mutation always bypasses this cache. It exists only for multiple public
  // projections in the same request, and invalidation follows each commit.
  if (!fresh && found && found.expiresAt > now) return copy(found.value);
  const row = await S(db, 'SELECT data_json,revision FROM national_infrastructure_state WHERE id=1').first();
  const value = decodeState(row);
  cache.set(db, {expiresAt: now + 1000, value});
  return copy(value);
}

async function clockContext(db, now, supplied, hasProjects) {
  let clock = supplied, raw = null;
  if (!clock) {
    raw = await S(db, 'SELECT id,revision,anchor_real_ms,base_elapsed_ms,running,speed FROM world_clock ORDER BY revision DESC LIMIT 1').first();
    clock = raw ? {id: raw.id, revision: Number(raw.revision)} : {id: null, revision: 0};
  }
  const cutoff = Math.max(0, now - 2 * DAY), cached = clockCache.get(db);
  const validCache = cached && cached.revision === clock.revision && cached.id === clock.id && cached.readAt <= now && cached.readAt + 1000 > now;
  let rows = validCache ? cached.rows : null;
  if (hasProjects && !rows) {
    // Keep at most the latest 1024 changes. The first older event is the
    // preceding anchor; old history outside the 48h benefit window is omitted.
    const found = await S(db, `SELECT revision,real_ms,elapsed_ms,running,speed FROM muromachi_clock_events
      WHERE real_ms<=? AND revision<=? ORDER BY real_ms DESC,revision DESC LIMIT 1024`, now, clock.revision).all();
    rows = results(found);
  }
  const eventAnchor = (rows || []).find(row => Number(row.revision) === clock.revision);
  let anchor = validCache ? cached.anchor : null;
  if (!anchor && eventAnchor) anchor = {realMs: Number(eventAnchor.real_ms), elapsedMs: Number(eventAnchor.elapsed_ms), running: !!eventAnchor.running, speed: Number(eventAnchor.speed)};
  if (!anchor) {
    raw ||= clock.id ? await S(db, 'SELECT anchor_real_ms,base_elapsed_ms,running,speed,revision FROM world_clock WHERE id=? AND revision=?', clock.id, clock.revision).first() : null;
    if (!raw && clock.id) {
      // A concurrent clock edit can replace the current row after its epoch
      // was sampled. The transition ledger retains that exact former epoch.
      const recorded = await S(db, 'SELECT real_ms,elapsed_ms,running,speed FROM muromachi_clock_events WHERE revision=? AND real_ms<=?', clock.revision, now).first();
      if (recorded) anchor = {realMs: Number(recorded.real_ms), elapsedMs: Number(recorded.elapsed_ms), running: !!recorded.running, speed: Number(recorded.speed)};
      else throw Error('World clock epoch changed during infrastructure projection');
    }
    if (!anchor) anchor = raw
      ? {realMs: Math.min(now, Number(raw.anchor_real_ms)), elapsedMs: Number(raw.base_elapsed_ms), running: !!raw.running, speed: Number(raw.speed)}
      : {realMs: now, elapsedMs: 0, running: false, speed: 1};
  }
  clockCache.set(db, {id: clock.id, revision: clock.revision, readAt: validCache ? cached.readAt : now, rows, anchor});
  // Some callers cap clock.elapsedMs to a historical replay endpoint. Only
  // the persisted epoch maps real-time works to game time; the supplied
  // elapsed value must never shift old benefits onto the present instant.
  const fields = {elapsedMs: anchor.elapsedMs + (anchor.running ? Math.max(0, now - anchor.realMs) * anchor.speed : 0), speed: anchor.speed, running: anchor.running};
  if (!hasProjects) return {...fields, clockEvents: [], clockCoverageFrom: now};
  const selected = [], seen = new Set();
  for (const row of rows || []) {
    const realMs = Number(row.real_ms);
    if (seen.has(realMs)) continue;
    seen.add(realMs);
    selected.push({realMs, elapsedMs: Number(row.elapsed_ms), running: !!row.running, speed: Number(row.speed)});
    if (realMs < cutoff) break;
  }
  selected.reverse();
  if (!selected.length) {
    // No changes have been recorded since the initial clock epoch. The
    // persisted base/anchor proves that constant segment; do not guess it from
    // today's speed or discard valid offline time by starting only at now.
    selected.push({...anchor});
  }
  return {...fields, clockEvents: selected, clockCoverageFrom: Math.max(cutoff, selected[0].realMs)};
}

export async function infrastructureProjection(db, now = Date.now(), clock = null) {
  const current = await readInfrastructureState(db);
  return {version: 1, revision: current.revision, serverNow: now,
    ...await clockContext(db, now, clock, current.state.projects.length > 0), projects: current.state.projects};
}

function balances(save) {
  return Object.fromEntries(ASSETS.map(key => [key, Math.max(0, Math.min(GameEngine.ASSET_CAP,
    Number(key === 'magatama' ? save?.state?.magatama : save?.state?.resources?.[key]) || 0))]));
}
function manager(user, save) {
  return !!user.is_admin && !user.expulsion_pending && save?.state?.home === 'edo';
}
function publicHistory(receipt) {
  return {id: receipt.historyId || receipt.id, action: receipt.action, region: receipt.region, facilityIds: receipt.facilityIds,
    ...(receipt.action === 'renew' ? {days: receipt.days} : {}),
    names: receipt.names, cost: receipt.cost, at: receipt.at, actorName: receipt.actorName};
}
async function view(ctx, {current = null, save = null, fresh = false} = {}) {
  const {db, user, now, helpers: h} = ctx;
  current ||= await readInfrastructureState(db, {fresh});
  const clock = await h.getWorldClock(db, now);
  if (user.is_admin && !save) {
    const row = await h.getSyncRow(db, user.id);
    save = row?.save_json ? JSON.parse(row.save_json) : null;
  }
  const canManage = manager(user, save);
  const historyRows = await S(db, 'SELECT result_json FROM national_infrastructure_requests ORDER BY created_at DESC,actor_id,request_id LIMIT 20').all();
  return {version: 1, revision: current.revision, serverNow: now,
    ...await clockContext(db, now, clock, current.state.projects.length > 0), canManage,
    resources: canManage ? balances(save) : null,
    projects: current.state.projects,
    summary: {...M.summary(current.state.projects, now), totalInvestment: current.state.totalInvestment, renown: current.state.renown},
    history: results(historyRows).map(row => publicHistory(JSON.parse(row.result_json))),
    maxBatch: MAX_BATCH, maxPrepayDays: MAX_PREPAY_DAYS};
}

function input(raw, h) {
  const allowed = ['action', 'region', 'facilityIds', 'days', 'infrastructureRevision', 'requestId', 'deviceId', 'expectedRevision'];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).some(key => !allowed.includes(key)) ||
      !['build', 'renew'].includes(raw.action) || !M.REGIONS.includes(raw.region) ||
      !Array.isArray(raw.facilityIds) || raw.facilityIds.length < 1 || raw.facilityIds.length > MAX_BATCH ||
      raw.facilityIds.some(id => typeof id !== 'string' || !M.FACILITIES.some(f => f.id === id)) ||
      new Set(raw.facilityIds).size !== raw.facilityIds.length ||
      !validMoney(raw.infrastructureRevision) || !validMoney(raw.expectedRevision) ||
      (raw.action === 'build' ? Object.hasOwn(raw, 'days') : ![1, 3, 7].includes(raw.days))) {
    h.fail(400, 'INVALID_INPUT', '地域・設備・操作内容を確認してください。一度に選べる設備は3件までです。');
  }
  return {action: raw.action, region: raw.region, facilityIds: [...raw.facilityIds].sort(),
    ...(raw.action === 'renew' ? {days: raw.days} : {}),
    infrastructureRevision: raw.infrastructureRevision, expectedRevision: raw.expectedRevision,
    requestId: h.idField(raw.requestId, '操作番号'), deviceId: h.idField(raw.deviceId, '端末識別子')};
}

async function findReceipt(db, userId, requestId, digest, h) {
  const row = await S(db, 'SELECT * FROM national_infrastructure_requests WHERE actor_id=? AND request_id=?', userId, requestId).first();
  if (row && row.request_hash !== digest) h.fail(409, 'REQUEST_ID_REUSED', 'この操作番号は別の普請に使用されています。');
  return row;
}
async function response(ctx, record, deviceId, idempotent) {
  const {db, user, helpers: h} = ctx;
  await h.requireAccountAccess(db, user);
  const now = Date.now(), currentUser = await h.getUser(db, user.id);
  const snapshot = await h.syncSnapshot(db, await h.getSyncRow(db, user.id), currentUser, deviceId, now);
  return {...snapshot, infrastructure: await view({...ctx, user: currentUser, now}, {save: snapshot.save, fresh: true}),
    receipt: JSON.parse(record.result_json), idempotent};
}
function appendCost(total, cost) {
  if (!cost || Object.keys(cost).some(key => !ASSETS.includes(key) || !validMoney(cost[key]))) throw Error('Invalid infrastructure quote');
  for (const [key, value] of Object.entries(cost)) total[key] = (total[key] || 0) + value;
}

async function mutate(ctx) {
  const {db, user, helpers: h} = ctx;
  const body = input(await h.readBody(ctx.request), h);
  const digest = await h.hash(JSON.stringify([body.action, body.region, body.facilityIds, body.days || 0]));
  const prior = await findReceipt(db, user.id, body.requestId, digest, h);
  if (prior) return response(ctx, prior, body.deviceId, true);
  if (!user.is_admin || user.expulsion_pending) h.fail(403, 'INFRASTRUCTURE_EDO_REQUIRED', '天下普請の着工と維持は江戸城領主が行います。');
  await h.budget(db, 'national-infrastructure:' + user.id, 90, 60000, ctx.now);
  const saved = await h.settleWriterCycle(db, user, body.deviceId, body.expectedRevision, ctx.now);
  const clock = await h.getWorldClock(db, ctx.now), current = await readInfrastructureState(db, {fresh: true});
  if (body.infrastructureRevision !== current.revision) h.fail(409, 'INFRASTRUCTURE_CHANGED', '全国の普請状況が更新されました。最新の内容を確認してください。');
  const now = Date.now(), save = h.normalizeGameSave(JSON.parse(saved.save_json), user, now, {reading: true, clock});
  if (!manager(user, save)) h.fail(403, 'INFRASTRUCTURE_EDO_REQUIRED', '江戸城の本拠から天下普請を行ってください。');
  const next = copy(current.state), cost = {}, quotes = [], names = [];
  const regional = M.regionalEffects(next.projects, body.region, now);
  for (const facilityId of body.facilityIds) {
    const facility = M.FACILITIES.find(f => f.id === facilityId);
    const index = next.projects.findIndex(p => p.region === body.region && p.facilityId === facilityId);
    const project = index >= 0 ? next.projects[index] : null;
    const status = project ? M.projectView(project, now) : null;
    let quote, updated;
    if (body.action === 'build') {
      if (status?.building) h.fail(409, 'INFRASTRUCTURE_BUILDING', facility.name + 'は工事中です。完成後に増築できます。');
      const level = status?.effectiveLevel || 0;
      quote = M.buildQuote(facilityId, level, regional);
      if (!quote?.ok) h.fail(409, 'INFRASTRUCTURE_MAX_LEVEL', quote?.message || facility.name + 'は最大レベルです。');
      const completesAt = now + quote.durationMs;
      const maintenanceUntil = Math.max(project?.maintenanceUntil || 0, completesAt) + DAY;
      if (maintenanceUntil > Math.max(now, completesAt) + MAX_PREPAY_DAYS * DAY) h.fail(409, 'INFRASTRUCTURE_MAINTENANCE_LIMIT', '維持期間が上限に近いため、期間が進んでから増築してください。支払済みの維持期間は失われません。');
      updated = {region: body.region, facilityId, level, targetLevel: quote.targetLevel,
        createdAt: project?.createdAt ?? now, activeFrom: now,
        previousMaintenanceUntil: project?.maintenanceUntil || 0,
        history: project ? M.historyThrough(project, now) : [],
        startedAt: now, completesAt, maintenanceUntil,
        investment: copy(project?.investment || zeroMaterials()), renown: (project?.renown || 0) + quote.renown};
      next.renown += quote.renown;
    } else {
      if (!project || !status) h.fail(409, 'INFRASTRUCTURE_NOT_BUILT', facility.name + 'はまだ建設されていません。');
      const level = Math.max(status.effectiveLevel, project.targetLevel || 0);
      quote = M.maintenanceQuote(facilityId, level, body.days);
      if (!quote?.ok) h.fail(409, 'INVALID_INPUT', quote?.message || '維持期間を確認してください。');
      const maintenanceUntil = Math.max(project.maintenanceUntil, now) + quote.durationMs;
      if (maintenanceUntil > Math.max(now, project.completesAt || 0) + MAX_PREPAY_DAYS * DAY) h.fail(409, 'INFRASTRUCTURE_MAINTENANCE_LIMIT', '維持費の前払いは31日先までです。短い期間を選んでください。');
      updated = {...project, investment: copy(project.investment), maintenanceUntil,
        createdAt: project.createdAt ?? now, activeFrom: now,
        previousMaintenanceUntil: status.building
          ? Math.max(project.previousMaintenanceUntil || 0, Math.min(maintenanceUntil, project.completesAt))
          : project.previousMaintenanceUntil || 0,
        history: M.historyThrough(project, now)};
    }
    appendCost(cost, quote.cost);
    for (const key of MATERIALS) {
      updated.investment[key] = (updated.investment[key] || 0) + (quote.cost[key] || 0);
      next.totalInvestment[key] += quote.cost[key] || 0;
    }
    if (index >= 0) next.projects[index] = updated; else next.projects.push(updated);
    names.push(facility.name);
    quotes.push({facilityId, level: updated.level, targetLevel: updated.targetLevel,
      completesAt: updated.completesAt, maintenanceUntil: updated.maintenanceUntil, cost: quote.cost});
  }
  const available = balances(save);
  if (Object.entries(cost).some(([key, value]) => value > available[key])) h.fail(409, 'INFRASTRUCTURE_SHORTAGE', '選択した設備の費用が足りません。件数を減らすか、資源を準備してください。');
  const courtEstate = await h.courtEstateContext(db, user, save, clock, now);
  const game = GameEngine.fromSave(save, GAME_OFFICERS, {courtEstateProjection: courtEstate.projection,infrastructureProjection:courtEstate.infrastructureProjection,
    totsukaExpiresElapsedMs: user.totsuka_expires_ms, isMilitaryOfficer: !!user.is_military_officer,
    isSecondaryOperator: !!user.is_secondary_operator, isSento: !!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor, isNabeshima:isNabeshima(user), isAdmin: true,
    isDeputy: !!user.is_deputy, isStaff: !!user.is_staff, isCourtProtected: !!user.is_court_protected});
  game._pay(cost);
  const sequence = Number(save.state.infrastructureSequence || 0) + 1;
  if (!Number.isSafeInteger(sequence) || sequence > 1000000000) h.fail(409, 'INFRASTRUCTURE_LIMIT', '普請の記録上限に達しました。');
  game.state.infrastructureSequence = sequence;
  game.log('天下普請：' + body.region + 'の' + names.join('・') + (body.action === 'build' ? 'に着工しました。' : 'の維持費を前払いしました。'), 'infrastructure');
  const normalized = h.normalizeGameSave(JSON.parse(game.exportSave()), user, now, {clock});
  if (normalized.state.infrastructureSequence !== sequence) throw Error('Infrastructure debit marker was not preserved');
  const receipt = {id: body.requestId, historyId: 'work_' + crypto.randomUUID(), action: body.action, region: body.region, facilityIds: body.facilityIds,
    names, ...(body.action === 'renew' ? {days: body.days} : {}), cost, projects: quotes,
    sequence, at: now, actorName: user.name, infrastructureRevision: current.revision + 1};
  const nonce = crypto.randomUUID(), gateArgs = [user.id, body.requestId, nonce];
  const role = withCourtEstateGuard(h.roleCommitGuard(user), courtEstate);
  const stateGuard = current.revision > 0
    ? {sql: 'EXISTS(SELECT 1 FROM national_infrastructure_state WHERE id=1 AND revision=?)', args: [current.revision]}
    : {sql: 'NOT EXISTS(SELECT 1 FROM national_infrastructure_state WHERE id=1)', args: []};
  const statements = [
    S(db, `INSERT INTO national_infrastructure_requests(actor_id,request_id,request_hash,kind,result_json,commit_token,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?
        AND json_extract(save_json,'$.state.home')='edo')
      AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${stateGuard.sql} AND ${role.sql}
      ON CONFLICT DO NOTHING RETURNING request_id`, user.id, body.requestId, digest, body.action, JSON.stringify(receipt), nonce, now,
      user.id, body.expectedRevision, body.deviceId, now, h.worldClockId, clock.revision, ...stateGuard.args, ...role.args),
    S(db, `UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${receiptGate}`,
      JSON.stringify(normalized), now, now + h.syncLease, user.id, ...gateArgs),
    S(db, `INSERT INTO national_infrastructure_state(id,data_json,revision,commit_token,updated_at)
      SELECT 1,?,1,?,? WHERE ${receiptGate}
      ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json,revision=national_infrastructure_state.revision+1,commit_token=excluded.commit_token,updated_at=excluded.updated_at`,
      JSON.stringify(next), nonce, now, ...gateArgs)
  ];
  await db.batch(statements);
  cache.delete(db);
  const accepted = await findReceipt(db, user.id, body.requestId, digest, h);
  if (!accepted) {
    await h.requireAccountAccess(db, user);
    h.fieldWriter(await h.getSyncRow(db, user.id), body.deviceId, body.expectedRevision, Date.now());
    h.fail(409, 'INFRASTRUCTURE_CHANGED', '領主・保存・普請の状態が更新されました。最新の内容を確認してください。');
  }
  return response(ctx, accepted, body.deviceId, accepted.commit_token !== nonce);
}

export async function handleNationalInfrastructure(ctx) {
  const {user, path, method, helpers: h} = ctx;
  await h.requireAccountAccess(ctx.db, user);
  h.registerResponseGuard?.({...h.roleCommitGuard(user), code: 'INFRASTRUCTURE_CHANGED',
    message: '領主の状態が更新されました。最新の接続状態を確認してください。'});
  if (path === '/infrastructure' && method === 'GET') return {ok: true, infrastructure: await view(ctx, {fresh: true})};
  if (path === '/infrastructure/action' && method === 'POST') return mutate(ctx);
  h.fail(404, 'NOT_FOUND', '天下普請の操作が見つかりません。');
}
