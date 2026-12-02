import assert from 'node:assert/strict';
import {harness, settleFieldMarch, syncFieldWriter} from './test-support.mjs';
import {fixture, post, row, save, updateSave} from './test-court-support.mjs';

const CYCLE_MS = 672 * 60000;
const TARGET = 'inabayama';
const awardCount = message => message.split('十束剣を入手しました。').length - 1;
const view = async (h, player, path = '/totsuka') => (await h.api(path, {token: player.token})).data;
const place = async (h, player, castleId, requestId = crypto.randomUUID(), expected = 200) =>
  (await h.api('/admin/totsuka', post(player, {castleId, requestId}, expected))).data;

async function scope(name, test) {
  const h = harness();
  try {
    const result = await test(h);
    console.log('PASS ' + name + ' (' + h.calls + ' HTTP calls)');
    return result;
  } finally {
    h.close();
  }
}

await scope('operator access, private target, retries and competing starts', async h => {
  const admin = await fixture(h, '神器を預かる運営', {admin: true});
  const deputy = await fixture(h, '神器を預かる副運営', {startCastle: 'inuyama'});
  const player = await fixture(h, '神器を探す領主', {startCastle: 'kiyosu'});
  const revision = (await view(h, admin, '/admin/deputy')).revision;
  await h.api('/admin/deputy', post(admin, {
    targetPlayerId: deputy.user.id, action: 'appoint', expectedRevision: revision, requestId: crypto.randomUUID()
  }));
  await h.api('/totsuka', {expected: 401});
  await h.api('/admin/totsuka', {token: player.token, expected: 403});
  await place(h, player, TARGET, crypto.randomUUID(), 403);
  assert.equal((await view(h, player)).event.status, 'idle');
  const catalog = (await view(h, deputy, '/admin/totsuka')).castles.map(castle => castle.id);
  assert(catalog.includes(TARGET) && catalog.includes('nijo'));
  for (const id of ['edo', 'kyoto_gosho', 'kagoshima', 'sento_gosho', 'muromachi_dono']) {
    assert(!catalog.includes(id));
    await place(h, admin, id, crypto.randomUUID(), 400);
  }
  const entries = [[deputy, TARGET], [admin, 'nijo']].map(([operator, castleId]) =>
    ({operator, castleId, requestId: crypto.randomUUID()}));
  const responses = await Promise.all(entries.map(({operator, castleId, requestId}) =>
    h.api('/admin/totsuka', post(operator, {castleId, requestId}, null))));
  assert.deepEqual(responses.map(r => r.response.status).sort(), [200, 409]);
  const winner = entries[responses.findIndex(r => r.response.ok)];
  assert.equal((await place(h, winner.operator, winner.castleId, winner.requestId)).event.castleId, winner.castleId);
  const publicView = await view(h, player);
  assert.equal(publicView.event.status, 'hidden');
  assert.equal(publicView.event.mine, false);
  assert(!JSON.stringify(publicView).includes(winner.castleId));
  assert(!JSON.stringify(publicView).includes(winner.operator.user.id));
});

async function campaignMarch(h, player) {
  // Seed 1 gives a low, deterministic battle roll. Both personal campaigns
  // can win at the same castle without creating two reward holders.
  updateSave(h, player, state => { state.seed = 1; });
  const body = {
    kind: 'castle', targetId: TARGET, tactic: 'balanced', troops: 5000,
    deviceId: player.deviceId, expectedRevision: row(h, player).revision,
    campaignId: save(h, player).state.walking.campaignId, requestId: crypto.randomUUID()
  };
  const departure = (await h.api('/marches/campaign', post(player, body))).data;
  assert(departure.marching);
  return {body, departure};
}

await scope('first committed occupation wins once and lasts one full world cycle from acquisition', async h => {
  const admin = await fixture(h, '占領祭の運営', {admin: true});
  const players = [await fixture(h, '先陣の領主', {startCastle: 'kiyosu'}),
    await fixture(h, '後陣の領主', {startCastle: 'kiyosu'})];
  const oldStart = crypto.randomUUID();
  await place(h, admin, TARGET, oldStart);
  const launched = await Promise.all(players.map(player => campaignMarch(h, player)));
  assert.equal((await view(h, players[0])).event.status, 'hidden');
  h.now += Math.max(...launched.map(({departure}) => departure.march.remainingMs));
  // Abort after the award statement executes, inside the same SQLite transaction.
  // The subsequent arrival can still commit both the castle and the reward.
  let injected = false;
  h.beforeBatch = statements => {
    if (!statements.some(statement => statement.sql.includes('UPDATE totsuka_events SET holder_id'))) return;
    injected = true;
    statements.push(h.db.prepare('SELECT * FROM nonexistent_totsuka_test_table'));
  };
  const interrupted = await view(h, players[0], '/marches?deviceId=' + players[0].deviceId);
  h.beforeBatch = null;
  assert(injected);
  assert.equal(interrupted.active.length, 1);
  assert.notEqual(interrupted.save.state.castles[TARGET].owner, interrupted.save.state.clan);
  assert.equal((await view(h, players[0])).event.status, 'hidden');
  const receipts = await Promise.all(players.map(player => view(h, player, '/marches?deviceId=' + player.deviceId)));
  for (const [i, receipt] of receipts.entries()) {
    assert(receipt.history.find(m => m.id === launched[i].departure.march.id).battle.won);
    assert.equal(receipt.save.state.castles[TARGET].owner, receipt.save.state.clan);
  }
  const results = await Promise.all(players.map(player => view(h, player)));
  assert.equal(results.filter(result => result.event.mine).length, 1);
  const winnerIndex = results.findIndex(result => result.event.mine);
  const winner = players[winnerIndex];
  const settledMarches = receipts.map((receipt, i) =>
    receipt.history.find(march => march.id === launched[i].departure.march.id));
  assert.deepEqual(settledMarches.map(march => march.occupationReward), players.map((_, i) =>
    i === winnerIndex ? 'totsuka' : undefined));
  const messages = settledMarches.map(march => march.message);
  assert.deepEqual(messages.map(awardCount), players.map((_, i) => Number(i === winnerIndex)));
  assert.equal(awardCount(JSON.stringify(receipts[winnerIndex].history[0].battle)), 0);
  const {event, clock} = results[winnerIndex];
  assert.equal(event.status, 'held');
  assert.equal(event.acquiredElapsedMs, clock.elapsedMs);
  assert(event.acquiredElapsedMs > 0);
  assert.equal(event.expiresElapsedMs, event.acquiredElapsedMs + CYCLE_MS);
  assert.equal((await view(h, winner, '/sync?deviceId=' + winner.deviceId)).totsuka.mine, true);
  const other = results[1 - winnerIndex];
  assert.equal(other.event.status, 'held');
  assert.equal(other.event.expiresElapsedMs, undefined);
  const replay = (await h.api('/marches/campaign', post(winner, launched[winnerIndex].body))).data;
  assert(replay.idempotent);
  assert.equal(replay.march.message, messages[winnerIndex]);
  assert.equal(replay.march.occupationReward, 'totsuka');
  assert.deepEqual((await view(h, winner)).event, event);
  await place(h, admin, 'nijo', crypto.randomUUID(), 409);

  const changeClock = async body => (await h.api('/world-clock', {
    method: 'PATCH', token: admin.token, body
  })).data.clock;
  const paused = await changeClock({revision: clock.revision, running: false});
  h.now += 3600000;
  assert.deepEqual((await view(h, winner)).event, event);
  await changeClock({revision: paused.revision, running: true, speed: 4});
  h.now += CYCLE_MS / 4 - 1;
  assert.equal((await view(h, winner)).event.mine, true);
  h.now++;
  const expired = await view(h, winner);
  assert.equal(expired.clock.elapsedMs, event.expiresElapsedMs);
  assert.equal(expired.event.status, 'idle');
  assert.equal(expired.event.mine, false);
  assert.equal((await place(h, admin, 'nijo')).event.castleId, 'nijo');
  await h.api('/admin/totsuka', post(admin, {castleId: TARGET, requestId: oldStart}, null));
  assert.equal((await view(h, admin, '/admin/totsuka')).event.castleId, 'nijo');
  assert.equal((await view(h, winner)).event.mine, false);
});

async function fieldMarch(h, actor, defender, castleId, won) {
  await syncFieldWriter(h, actor);
  const body = {
    targetPlayerId: defender.user.id, targetCastleId: castleId, troops: 3000, tactic: 'balanced',
    deviceId: actor.deviceId, expectedRevision: row(h, actor).revision, requestId: crypto.randomUUID()
  };
  const random = crypto.getRandomValues;
  let departure;
  try {
    crypto.getRandomValues = function (value) {
      if (value instanceof Uint32Array && value.length === 1) return value.fill(won ? 0 : 0xffffffff);
      return random.call(crypto, value);
    };
    departure = (await h.api('/field/attack', post(actor, body))).data;
  } finally {
    crypto.getRandomValues = random;
  }
  return settleFieldMarch(h, actor, departure);
}

async function fieldScenario(h, rewardOnCapture) {
  const admin = await fixture(h, '共通戦場の運営', {admin: true});
  const attacker = await fixture(h, '共通戦場の攻め手', {startCastle: 'inuyama'});
  const opponent = await fixture(h, '共通戦場の守り手', {startCastle: 'kiyosu', holdings: ['nijo']});
  const challenger = await fixture(h, '共通戦場の挑戦者', {startCastle: 'okazaki'});
  await place(h, admin, rewardOnCapture ? 'nijo' : 'okazaki');
  const defeat = await fieldMarch(h, challenger, opponent, 'nijo', false);
  assert(!defeat.won && !defeat.capture.captured);
  assert.equal((await view(h, challenger)).event.status, 'hidden');
  const captured = await fieldMarch(h, attacker, opponent, 'nijo', true);
  assert(captured.won && captured.capture.captured);
  const marchView = await view(h, attacker, '/marches?deviceId=' + attacker.deviceId);
  const conquestReceipt = marchView.history.find(march => march.requestId === captured.requestId);
  assert.equal(awardCount(conquestReceipt.message), Number(rewardOnCapture));
  assert.equal(conquestReceipt.occupationReward, rewardOnCapture ? 'totsuka' : undefined);
  assert.equal(awardCount(JSON.stringify(captured)), 0);
  const defenderView = await view(h, opponent, '/field/me?deviceId=' + opponent.deviceId);
  assert(defenderView.battles.some(battle => battle.id === captured.id));
  assert.equal(awardCount(JSON.stringify(defenderView.battles)), 0);
  assert.equal((await view(h, attacker)).event.mine, rewardOnCapture);
  h.now += 60000;
  const attack = await fieldMarch(h, attacker, challenger, 'okazaki', true);
  assert(attack.won && !attack.capture.captured);
  if (!rewardOnCapture) assert.equal((await view(h, attacker)).event.status, 'hidden');
  const defended = await fieldMarch(h, challenger, attacker, 'inuyama', false);
  return {attack, captured, defended};
}

const baseline = await scope('failed sieges and winning raids leave the hidden sword in place', h => fieldScenario(h, false));
const powered = await scope('field capture awards the sword before the next battle', h => fieldScenario(h, true));
assert.equal(powered.captured.attackPower, baseline.captured.attackPower, 'the qualifying battle receives no retroactive bonus');
assert.equal(powered.attack.troops, baseline.attack.troops);
assert.equal(powered.attack.foodCost, baseline.attack.foodCost);
assert.equal(powered.attack.defensePower, baseline.attack.defensePower);
assert(Math.abs(powered.attack.attackPower - baseline.attack.attackPower * 2) <= 1, 'holder troop power doubles within integer rounding');
assert.equal(powered.defended.attackPower, baseline.defended.attackPower);
assert(powered.defended.defensePower > baseline.defended.defensePower, 'holder soldiers contribute additional defensive power');
assert(powered.defended.defensePower < 2 * baseline.defended.defensePower, 'the independent base defense is preserved');
console.log('PASS doubled soldier power with unchanged troop count, provisions and opposing defense');

function seedHolding(h, player, acquiredElapsedMs) {
  // The HTTP scenarios above verify how an entitlement is earned. Seed its
  // exact acquisition time here to control otherwise identical combat runs.
  h.sql.prepare(`INSERT INTO totsuka_events
    (organizer_id,request_id,castle_id,started_elapsed_ms,holder_id,acquired_elapsed_ms,expires_elapsed_ms)
    VALUES(?,?,?,0,?,?,?)`).run(player.user.id, crypto.randomUUID(), 'nijo', player.user.id,
      acquiredElapsedMs, acquiredElapsedMs + CYCLE_MS);
}

async function campaignBeforeExpiry(h, remainingAtDeparture) {
  const start = CYCLE_MS + 3600000;
  await h.api('/world-clock');
  h.sql.prepare('UPDATE world_clock SET base_elapsed_ms=?,anchor_real_ms=?').run(start, h.now);
  const player = await fixture(h, '期限際の出陣', {startCastle: 'kiyosu'});
  if (remainingAtDeparture) seedHolding(h, player, start + remainingAtDeparture - CYCLE_MS);
  const {departure} = await campaignMarch(h, player);
  const record = h.sql.prepare('SELECT payload_json FROM battle_marches WHERE id=?').get(departure.march.id);
  const profile = JSON.parse(record.payload_json).nativeMarch.profile;
  h.now += departure.march.remainingMs;
  const settled = await view(h, player, '/marches?deviceId=' + player.deviceId);
  const battle = settled.history.find(march => march.id === departure.march.id).battle;
  assert(battle.won);
  assert.equal((await view(h, player)).event.mine, false);
  return {power: profile.attackPower, losses: battle.ourLost};
}

const unarmed = await scope('ordinary campaign at the same world time', h => campaignBeforeExpiry(h, 0));
const lapsed = await scope('campaign sword expires between departure and arrival', h => campaignBeforeExpiry(h, 10000));
assert(Math.abs(lapsed.power - unarmed.power * 2) <= 1);
assert.equal(lapsed.losses, unarmed.losses, 'a departed army cannot retain an expired sword bonus');
console.log('PASS expired march resolves with ordinary strength');

async function nobleBattle(h, holding) {
  const admin = await fixture(h, '公家兵検証の運営', {admin: true});
  const emperor = await fixture(h, '公家兵検証の上皇', {startCastle: 'himeji'});
  const defender = await fixture(h, '公家兵検証の領主', {startCastle: 'kiyosu'});
  const registry = await view(h, admin, '/admin/secondary-operator');
  await h.api('/admin/secondary-operator', post(admin, {
    action: 'appoint', targetPlayerId: emperor.user.id, requestId: crypto.randomUUID(), expectedRevision: registry.revision
  }));
  if (holding) seedHolding(h, emperor, (await view(h, emperor)).clock.elapsedMs);
  const battle = await fieldMarch(h, emperor, defender, 'kiyosu', true);
  assert.equal((await view(h, emperor)).event.mine, holding);
  const record = h.sql.prepare('SELECT payload_json FROM battle_marches WHERE actor_id=?').get(emperor.user.id);
  assert.equal(JSON.parse(record.payload_json).attackProfile.kugeMultiplier, 2);
  return battle.attackPower;
}
const nobleOrdinary = await scope('existing retired-emperor noble contingent', h => nobleBattle(h, false));
const nobleWithSword = await scope('holder sends the same retired-emperor noble contingent', h => nobleBattle(h, true));
assert.equal(nobleWithSword, nobleOrdinary);
console.log('PASS noble troops keep their separate strength while their owner holds the sword');

async function rallyBattle(h, allyHolding) {
  const captain = await fixture(h, '集結の発起人', {startCastle: 'kiyosu'});
  const ally = await fixture(h, '集結の加勢', {startCastle: 'kiyosu'});
  const target = await fixture(h, '集結の守り手', {startCastle: 'inuyama'});
  const guildId = (await h.api('/guild', post(captain, {name: '神器の連合軍'}))).data.guild.id;
  await h.api('/guild/join', post(ally, {guildId}));
  if (allyHolding) seedHolding(h, ally, (await view(h, ally)).clock.elapsedMs);
  const command = async (actor, path, body) => (await h.api('/alliance/' + path, post(actor, {
    deviceId: actor.deviceId, expectedRevision: row(h, actor).revision, requestId: crypto.randomUUID(), ...body
  }))).data;
  const operationId = (await command(captain, 'operations/create', {
    kind: 'attack', title: '共通戦場への出陣', note: '', targetPlayerId: target.user.id, castleId: 'inuyama',
    tactic: 'balanced', startsAt: h.now, expiresAt: h.now + 60000
  })).result.operationId;
  await command(captain, 'rally/join', {operationId, troops: 1000});
  await command(ally, 'rally/join', {operationId, troops: 1500});
  h.now += 15000;
  const departure = await command(captain, 'rally/launch', {operationId});
  const battle = await settleFieldMarch(h, captain, departure);
  assert.equal(battle.troops, 2500);
  return battle.attackPower;
}
const rallyBase = await scope('baseline rally has 2,500 ordinary soldiers', h => rallyBattle(h, false));
const rallyBoost = await scope('only the contributing holder’s 1,500 soldiers double in the same rally', h => rallyBattle(h, true));
assert(Math.abs(rallyBoost - rallyBase * (1000 + 2 * 1500) / 2500) <= 1);
console.log('PASS allied contributions retain their individual owners’ troop strength');
