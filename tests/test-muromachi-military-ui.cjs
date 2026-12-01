/* Real mounted roster with fixture-only players, terms and durable receipts. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const stable = require('../stable-dom.js'), {setup} = require('./helpers/dom-model.cjs');
const source = fs.readFileSync(path.join(__dirname, '../muromachi-military.js'), 'utf8');
const exported = require('../muromachi-military.js');
const copy = value => JSON.parse(JSON.stringify(value)), NOW = 1800000000000, OWNER = 'emperor', TERM = 'term-one';
const tests = [], test = (name, run) => tests.push([name, run]);
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return {resolve, promise}; };
async function settle() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
function storageFixture() { const entries = new Map(); return {entries, getItem:key => entries.get(key) || null, setItem:(key, value) => entries.set(key, value), removeItem:key => entries.delete(key)}; }
function serverFixture() {
  return {termId:TERM, available:true, commits:0, receipts:new Map(), players:Array.from({length:105}, (_, i) => ({id:'player-' + String(i).padStart(3, '0'), name:i === 0 ? '公家 <b>領主</b>' : i === 104 ? '遠方のログアウト領主' : '領主' + i, isMilitaryOfficer:i === 1, militaryTitle:i === 1 ? '武官' : null, appointedAt:i === 1 ? NOW : null, revision:i === 1 ? 2 : 0}))};
}
function fixture(options = {}) {
  const {doc} = setup(), calls = [], storage = options.storage || storageFixture(), server = options.server || serverFixture();
  let context = {playerId:OWNER, user:{id:OWNER, isSecondaryOperator:true}, epoch:1, accountEpoch:1, privilegeEpoch:1}, handler = null, serial = 0;
  const refusal = (code, status = 409) => Object.assign(Error('fixture refusal: ' + code), {code, status});
  function military(query = '', cursor = null) {
    let all = server.available ? server.players.filter(player => (!query || (player.name + ' ' + player.id).includes(query)) && (!cursor || player.id > cursor)) : [];
    const targets = copy(all.slice(0, 50)), hasMore = all.length > 50;
    return {available:server.available, termId:server.available ? server.termId : null, roleName:'武官', strengthMultiplier:1.5, targets, hasMore, nextCursor:hasMore ? targets.at(-1).id : null, reason:server.available ? null : '在位を確認してください。'};
  }
  async function service(route, settings) {
    if (settings.method === 'GET') { const url = new URL(route, 'https://fixture.invalid'); return {ok:true, military:military(url.searchParams.get('q') || '', url.searchParams.get('cursor'))}; }
    const body = settings.data, old = server.receipts.get(body.requestId);
    if (old) { if (JSON.stringify(body) !== old.request) throw refusal('REQUEST_ID_REUSED'); return {ok:true, military:military(), receipt:copy(old.receipt), idempotent:true}; }
    if (!server.available) throw refusal('MUROMACHI_REQUIRED', 403);
    if (body.termId !== server.termId) throw refusal('MUROMACHI_TERM_CHANGED');
    const target = server.players.find(player => player.id === body.targetPlayerId);
    if (!target) throw refusal('PLAYER_NOT_FOUND', 404);
    if (target.revision !== body.expectedRevision || target.isMilitaryOfficer !== (body.action === 'dismiss')) throw refusal('MILITARY_CHANGED');
    target.isMilitaryOfficer = body.action === 'appoint'; target.militaryTitle = target.isMilitaryOfficer ? '武官' : null; target.appointedAt = target.isMilitaryOfficer ? NOW : null; target.revision++; server.commits++;
    const receipt = {id:body.requestId, requestId:body.requestId, action:body.action, termId:body.termId, target:{id:target.id, name:target.name}, revision:target.revision, roleName:'武官', strengthMultiplier:target.isMilitaryOfficer ? 1.5 : 1, at:NOW};
    server.receipts.set(body.requestId, {receipt:copy(receipt), request:JSON.stringify(body)});
    return {ok:true, military:military(), receipt, idempotent:false};
  }
  const window = {document:doc, SengokuStableDOM:stable, localStorage:storage, crypto:{randomUUID:() => 'request-' + ++serial}, SengokuSocial:{getExpansionContext:() => context, muromachiRequest:async(route, settings) => { calls.push({route, settings:copy(settings)}); return handler ? handler(route, settings, service) : service(route, settings); }}};
  doc.defaultView = window; vm.runInNewContext(source, {window, console, Date}, {filename:'muromachi-military.js'});
  const api = window.SengokuMuromachiMilitary, $ = selector => doc.querySelector(selector);
  const click = selector => { const node = $(selector); assert(node, 'missing button ' + selector); node.dispatchEvent({type:'click', target:node, preventDefault(){}, stopPropagation(){}}); };
  const edit = value => { const node = $('#muromachi-military-query'); node.value = value; node.dispatchEvent({type:'input', target:node}); return node; };
  return {api, $, doc, window, storage, server, calls, service, military, click, edit,
    get context(){return context;}, set context(value){context = value;}, set handler(value){handler = value;},
    writes:() => calls.filter(call => call.settings.method === 'POST'), reads:() => calls.filter(call => call.settings.method === 'GET'),
    dispose(){api.dispose();}};
}
const appointButton = id => '[data-military="appoint"][data-player-id="' + id + '"]';
const dismissButton = id => '[data-military="dismiss"][data-player-id="' + id + '"]';

test('mounted roster confirms a public identity, adds the title, and dismisses without another role choice', async () => {
  const f = fixture(); assert(await f.api.open());
  assert.match(f.$('dialog').textContent, /現在の官職・位階は保持/); assert.match(f.$('dialog').textContent, /攻撃・防御/);
  assert.equal(f.$('b'), null, 'names must be escaped');
  f.click(appointButton('player-000')); assert.equal(f.writes().length, 0); assert.match(f.$('.muromachi-confirm').textContent, /player-000/); assert.match(f.$('.muromachi-confirm').textContent, /1.5倍/);
  f.click('[data-military="confirm"]'); await settle();
  assert.equal(f.server.commits, 1); assert.equal(f.api.getState().pending, null); assert(f.$(dismissButton('player-000'))); assert.equal(f.writes()[0].settings.data.expectedRevision, 0); assert.equal(f.writes()[0].settings.data.confirmed, true);
  f.click(dismissButton('player-000')); assert.match(f.$('.muromachi-confirm').textContent, /武官から解任/); assert.equal(f.writes().length, 1);
  f.click('[data-military="confirm"]'); await settle(); assert.equal(f.server.commits, 2); assert.equal(f.writes()[1].settings.data.expectedRevision, 1); assert(f.$(appointButton('player-000'))); assert.match(f.api.getState().message, /解除/); f.dispose();
});
test('all 105 targets are reachable with bounded stable pages, including an offline target at the end', async () => {
  const f = fixture(); await f.api.open(); const all = f.api.getState().view.targets.map(player => player.id);
  assert.equal(all.length, 50); f.click('[data-military="next"]'); await settle(); all.push(...f.api.getState().view.targets.map(player => player.id)); assert.equal(f.api.getState().view.targets.length, 50);
  assert.match(f.reads()[1].route, /cursor=player-049/); f.click('[data-military="next"]'); await settle(); all.push(...f.api.getState().view.targets.map(player => player.id));
  assert.equal(new Set(all).size, 105); assert.equal(f.api.getState().view.targets.length, 5); assert.equal(f.$('[data-military="next"]'), null);
  f.click(appointButton('player-104')); assert.match(f.$('.muromachi-confirm').textContent, /ログアウト/); f.click('[data-military="cancel"]');
  f.click('.muromachi-military-pagination [data-military="refresh"]'); await settle(); assert.equal(f.api.getState().cursor, null); assert.equal(f.api.getState().view.targets[0].id, 'player-000'); f.dispose();
});
test('search inputs remain mounted while typing and only the searched target can be reviewed', async () => {
  const f = fixture(); await f.api.open(); const query = f.$('#muromachi-military-query'); query.focus(); query.setSelectionRange(1, 4); f.$('.muromachi-content').scrollTop = 140;
  f.edit('player-104'); assert.equal(f.$('#muromachi-military-query'), query); assert.equal(f.doc.activeElement, query); assert.equal(query.value, 'player-104'); assert.equal(f.$(appointButton('player-000')), null); assert.equal(f.$('.muromachi-content').scrollTop, 140);
  assert(await f.api.refresh()); assert.equal(f.$('#muromachi-military-query'), query); assert.equal(query.value, 'player-104'); assert.equal(f.api.getState().view.targets.length, 1); f.click(appointButton('player-104')); assert.equal(query.disabled, true);
  f.click('[data-military="cancel"]'); assert.equal(query.disabled, false); assert.equal(query.value, 'player-104'); f.dispose();
});
test('lost committed replies survive reload and replay one immutable receipt without duplicate appointments', async () => {
  const f = fixture(); await f.api.open(); f.handler = async(route, settings, service) => { const result = await service(route, settings); if (settings.method === 'POST') throw Error('lost reply'); return result; };
  f.click(appointButton('player-000')); f.click('[data-military="confirm"]'); await settle(); const original = copy(f.writes()[0].settings.data);
  assert.equal(f.server.commits, 1); assert(f.api.getState().pending); assert(f.$('[data-military="retry"]')); assert.equal(await f.api.refresh(), false); f.dispose();
  const restored = fixture({storage:f.storage, server:f.server}); assert(await restored.api.open()); assert.equal(restored.calls.length, 0, 'pending receipt opens without an unrelated read');
  assert.equal(restored.$('[data-military="refresh"]').disabled, true); restored.click('[data-military="retry"]'); await settle();
  assert.deepEqual(copy(restored.writes()[0].settings.data), original); assert.equal(restored.server.commits, 1); assert.equal(restored.api.getState().pending, null); assert.match(restored.api.getState().message, /実行済み/); assert.equal(restored.storage.entries.size, 0); restored.dispose();
});
test('storage failures prevent every network mutation while preserving confirmation', async () => {
  for (const throws of [false, true]) { const f = fixture(); await f.api.open(); f.storage.setItem = () => { if (throws) throw Error('storage blocked'); }; f.click(appointButton('player-000')); f.click('[data-military="confirm"]'); await settle(); assert.equal(f.writes().length, 0); assert.equal(f.server.commits, 0); assert(f.api.getState().confirmation); assert.match(f.api.getState().error, /受付番号を保存できません/); f.dispose(); }
});
test('term and target revision changes reject reviewed changes and require a new review', async () => {
  for (const changed of ['term', 'target']) { const f = fixture(); await f.api.open(); f.click(appointButton('player-000')); if (changed === 'term') f.server.termId = 'term-two'; else f.server.players[0].revision++; f.click('[data-military="confirm"]'); await settle(); assert.equal(f.server.commits, 0); assert.equal(f.api.getState().pending, null); assert.equal(f.api.getState().view, null); assert.equal(f.storage.entries.size, 0); assert.match(f.api.getState().error, /CHANGED/); assert(await f.api.refresh()); assert(f.$(appointButton('player-000'))); assert.equal(f.writes().length, 1); f.dispose(); }
});
test('malformed, mismatched and postcommit error replies keep the same recoverable receipt', async () => {
  const mutations = [reply => reply.receipt.target.id = 'wrong-player', reply => reply.receipt.termId = 'wrong-term', reply => reply.receipt.requestId = 'wrong-request', reply => reply.receipt.revision++, reply => reply.receipt.strengthMultiplier = 4, reply => reply.idempotent = 'false', reply => reply.military.targets.push(copy(reply.military.targets[0]))];
  for (const mutate of mutations) { const f = fixture(); await f.api.open(); f.handler = async(route, settings, service) => { const result = await service(route, settings); if (settings.method === 'POST') mutate(result); return result; }; f.click(appointButton('player-000')); f.click('[data-military="confirm"]'); await settle(); assert(f.api.getState().pending, String(mutate)); assert.equal(f.api.getState().receipt, null); assert.equal(f.api.getState().message, ''); f.handler = null; f.click('[data-military="retry"]'); await settle(); assert.equal(f.server.commits, 1); assert.equal(f.api.getState().pending, null); f.dispose(); }
  const f = fixture(); await f.api.open(); f.handler = async(route, settings, service) => { const result = await service(route, settings); if (settings.method === 'POST') throw Object.assign(Error('pending result'), {code:'MILITARY_CHANGED', retryable:true, status:503}); return result; }; f.click(appointButton('player-000')); f.click('[data-military="confirm"]'); await settle(); assert(f.api.getState().pending); assert.equal(f.server.commits, 1); f.dispose();
});
test('account, privilege and ban changes clear mounted controls and discard late reads or writes', async () => {
  for (const phase of ['read', 'write']) for (const changed of ['account', 'role', 'ban']) {
    const f = fixture(), wait = deferred(); await f.api.open(); f.handler = () => wait.promise;
    let operation, reply;
    if (phase === 'read') { operation = f.api.refresh(); await settle(); reply = {ok:true, military:f.military()}; }
    else { f.click(appointButton('player-000')); f.click('[data-military="confirm"]'); await settle(); reply = await f.service('/muromachi/military', f.writes()[0].settings); }
    if (changed === 'account') f.context = {...f.context, playerId:'other', accountEpoch:2, user:{id:'other', isSecondaryOperator:true}};
    if (changed === 'role') f.context = {...f.context, privilegeEpoch:2, user:{...f.context.user, isSecondaryOperator:false}};
    if (changed === 'ban') f.context = {...f.context, banned:true};
    f.api.getState(); f.api.refreshAccess(); assert.equal(f.$('dialog'), null, phase + ' ' + changed);
    wait.resolve(reply); if (operation) assert.equal(await operation, false); await settle(); assert.equal(f.$('dialog'), null); assert.equal(f.api.getState().receipt, null); assert.equal(f.api.getState().view, null); assert.equal(f.api.getState().message, '');
    if (phase === 'write') assert.equal(f.storage.entries.size, 1, 'old identity receipt remains recoverable by that identity'); f.dispose();
  }
});
test('revocation or switching account before confirmation cannot submit the old target', async () => {
  for (const newContext of [{playerId:OWNER, user:{id:OWNER, isSecondaryOperator:false}}, {playerId:'other', user:{id:'other', isSecondaryOperator:true}}]) { const f = fixture(); await f.api.open(); f.click(appointButton('player-000')); f.context = newContext; f.click('[data-military="confirm"]'); await settle(); assert.equal(f.writes().length, 0); assert.equal(f.server.commits, 0); f.api.refreshAccess(); assert.equal(f.$('dialog'), null); f.dispose(); }
});
test('typing invalidates an earlier search response, and closing never reopens on a late response', async () => {
  const f = fixture(), wait = deferred(); await f.api.open(); f.handler = () => wait.promise; const task = f.api.refresh(); await settle(); f.edit('player-104'); wait.resolve({ok:true, military:f.military()}); assert.equal(await task, false); assert.equal(f.api.getState().view, null); assert.equal(f.api.getState().loading, false); assert.equal(f.$('#muromachi-military-query').value, 'player-104');
  const late = deferred(); f.handler = () => late.promise; const closed = f.api.refresh(); await settle(); f.api.close(); late.resolve({ok:true, military:f.military('player-104')}); assert.equal(await closed, false); assert.equal(f.$('dialog'), null); f.dispose();
});
test('a reign change during pagination cannot mix the previous page with new appointment controls', async () => {
  const f = fixture(); await f.api.open(); f.server.termId = 'term-two'; f.click('[data-military="next"]'); await settle(); assert.equal(f.api.getState().view, null); assert.equal(f.api.getState().cursor, null); assert.match(f.api.getState().error, /任命期間が変わりました/); assert.equal(f.writes().length, 0); assert(await f.api.refresh()); assert.equal(f.api.getState().view.termId, 'term-two'); f.dispose();
});
test('unchanged access notifications retain the dialog and input without extra reads or rendering', async () => {
  const f = fixture(); let patches = 0; f.window.SengokuStableDOM = {...stable, patch(...args){patches++;return stable.patch(...args);}}; await f.api.open(); const before = patches, reads = f.reads().length, dialog = f.$('dialog'), input = f.$('#muromachi-military-query');
  for (let i = 0; i < 100; i++) f.api.refreshAccess(); assert.equal(patches, before); assert.equal(f.$('dialog'), dialog); assert.equal(f.$('#muromachi-military-query'), input); assert.equal(f.reads().length, reads);
  f.api.close(); for (let i = 0; i < 20; i++) f.api.refreshAccess(); assert.equal(f.$('dialog'), null); f.dispose();
});
test('validators exclude unrelated data and reject self targets, duplicate rows and unsafe pending commands', async () => {
  const f = fixture(), view = f.military(); view.targets[0].resources = {gold:999}; view.privateSave = {secret:'fixture'}; const clean = exported.cleanMilitary(view); assert(clean); assert(!('privateSave' in clean)); assert(!('resources' in clean.targets[0]));
  for (const mutate of [value => value.termId = '', value => value.targets[0].revision = -1, value => value.targets[0].militaryTitle = '武官', value => value.nextCursor = 'wrong-cursor', value => value.targets[0].appointedAt = NOW, value => value.strengthMultiplier = 2]) { const bad = f.military(); mutate(bad); assert.equal(exported.cleanMilitary(bad), null, String(mutate)); }
  const controller = exported.createController({getContext:() => f.context, request:async() => { const result = f.military(); result.targets[0].id = OWNER; return {ok:true, military:result}; }, storage:f.storage}); assert.equal(await controller.open(), false); assert.equal(controller.prepare('appoint', OWNER), false); assert.equal(controller.getState().view, null); controller.dispose(); f.dispose();
});

async function main() { let failed = 0; for (const [name, run] of tests) { try { await run(); console.log('PASS ' + name); } catch (error) { failed++; console.error('FAIL ' + name + '\n' + error.stack); } } console.log(`${tests.length - failed}/${tests.length} military UI scenarios passed; fixture data only, no live writes.`); if (failed) process.exitCode = 1; }
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = {fixture, serverFixture, storageFixture};
