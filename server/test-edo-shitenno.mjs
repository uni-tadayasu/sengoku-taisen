import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture, post} from './test-court-support.mjs';

const path = '/edo/shitenno';
const id = player => player.user.id;
const ids = records => records.map(record => record.id).sort();
const requestId = () => crypto.randomUUID();

async function roster(h, owner, query = '') {
  return (await h.api(path + query, {token: owner.token})).data;
}

async function command(h, owner, fields) {
  const {revision} = await roster(h, owner);
  return {expectedRevision: revision, requestId: requestId(), ...fields};
}

async function submit(h, owner, body, expected = 200) {
  return h.api(path, post(owner, body, expected));
}

async function change(h, owner, action, target) {
  const body = await command(h, owner, {action, targetPlayerId: id(target)});
  return (await submit(h, owner, body)).data;
}

async function reject(h, owner, body) {
  const result = await submit(h, owner, body, null);
  assert(result.response.status >= 400 && result.response.status < 500, JSON.stringify(result.data));
}

async function inbox(h, player) {
  return (await h.api('/mail', {token: player.token})).data.mail;
}

async function gifts(h, player) {
  return (await inbox(h, player)).filter(mail => mail.gift);
}

async function scenario(name, test) {
  const h = harness();
  try {
    const owner = await h.session('江戸城の領主');
    await h.api('/admin/claim', post(owner, {key: h.env.SENGOKU_ADMIN_KEY}));
    await test(h, owner);
    console.log('PASS ' + name);
  } finally {
    h.close();
  }
}

await scenario('only Edo can manage four persistent, distinct appointments', async (h, owner) => {
  const deputy = await fixture(h, '鹿児島の領主', {startCastle: 'okazaki'});
  const deputyOffice = (await h.api('/admin/deputy', {token: owner.token})).data;
  await h.api('/admin/deputy', post(owner, {action: 'appoint', targetPlayerId: id(deputy),
    expectedRevision: deputyOffice.revision, requestId: requestId()}));
  const players = [];
  for (const name of ['井伊', '本多', '酒井', '榊原', '補欠']) players.push(await h.session(name));
  const [first] = players;
  const start = await roster(h, owner);
  assert.deepEqual(start.members, []);
  assert(!start.candidates.some(record => record.id === id(owner)));
  const search = await roster(h, owner, '?q=' + encodeURIComponent('榊原'));
  assert.deepEqual(ids(search.candidates), [id(players[3])]);

  const appoint = await command(h, owner, {action: 'appoint', targetPlayerId: id(first)});
  await h.api(path, {expected: 401});
  for (const actor of [deputy, first]) {
    await h.api(path, {token: actor.token, expected: 403});
    for (const action of ['appoint', 'dismiss', 'gift']) {
      const fields = action === 'gift' ? {scope: 'one', gift: {gold: 1}} : {};
      await submit(h, actor, {...appoint, action, ...fields}, 403);
    }
  }
  await reject(h, owner, {...appoint, targetPlayerId: id(owner)});
  const firstResult = (await submit(h, owner, appoint)).data;
  assert.equal(firstResult.idempotent, false);
  const retry = (await submit(h, owner, appoint)).data;
  assert.equal(retry.idempotent, true);
  assert.deepEqual(retry.receipt, firstResult.receipt);
  assert.equal((await inbox(h, first)).filter(mail => !mail.gift).length, 1);

  await reject(h, owner, await command(h, owner, {action: 'appoint', targetPlayerId: id(first)}));
  for (const player of players.slice(1, 3)) await change(h, owner, 'appoint', player);
  const lastSeat = await command(h, owner, {action: 'appoint', targetPlayerId: id(players[3])});
  const competingSeat = {...lastSeat, requestId: requestId(), targetPlayerId: id(players[4])};
  const results = await Promise.all([submit(h, owner, lastSeat, null), submit(h, owner, competingSeat, null)]);
  assert.deepEqual(results.map(result => result.response.status).sort(), [200, 409]);
  const winner = results[0].response.status === 200 ? players[3] : players[4];
  const waiting = winner === players[3] ? players[4] : players[3];
  const full = await roster(h, owner);
  assert.deepEqual(ids(full.members), [...players.slice(0, 3), winner].map(id).sort());
  assert.equal(new Set(full.members.map(member => member.slot)).size, 4);
  await reject(h, owner, await command(h, owner, {action: 'appoint', targetPlayerId: id(waiting)}));
  await change(h, owner, 'dismiss', first);
  assert.equal((await inbox(h, first)).filter(mail => !mail.gift).length, 2);
  await change(h, owner, 'appoint', waiting);
  assert.deepEqual(ids((await roster(h, owner)).members), players.slice(1).map(id).sort());
});

await scenario('gifts go to exactly the confirmed members and are claimable once', async (h, owner) => {
  const members = [];
  for (const name of ['四天王甲', '四天王乙', '四天王丙', '四天王丁']) {
    const player = await h.session(name);
    await change(h, owner, 'appoint', player);
    members.push(player);
  }
  const [first, second, third, fourth] = members;
  const outsider = await h.session('次の候補');
  const gift = {gold: 1000000, rice: 1234, wood: 777, stone: 41, magatama: 8};
  const single = await command(h, owner, {action: 'gift', scope: 'one', targetPlayerId: id(first), gift});
  for (const invalid of [{}, {gold: 0}, {gold: -1}, {rice: 0.5}, {magatama: 1000001}, {troops: 5}]) {
    await reject(h, owner, {...single, gift: invalid});
  }
  await reject(h, owner, {...single, targetPlayerId: id(outsider)});
  const sent = (await submit(h, owner, single)).data;
  assert.deepEqual(sent.receipt.recipientIds, [id(first)]);
  const replay = (await submit(h, owner, single)).data;
  assert(replay.idempotent);
  assert.deepEqual(replay.receipt, sent.receipt);
  await reject(h, owner, {...single, gift: {...gift, stone: 40}});
  const [firstMail] = await gifts(h, first);
  assert.deepEqual(firstMail.gift, gift);
  assert.equal((await gifts(h, first)).length, 1);
  for (const player of [owner, second, third, fourth, outsider]) assert.deepEqual(await gifts(h, player), []);
  const claim = {mailId: firstMail.id, requestId: requestId()};
  const wrongClaim = await h.api('/mail/claim', post(outsider, claim, null));
  assert([403, 404].includes(wrongClaim.response.status));

  const oldGroup = await command(h, owner, {action: 'gift', scope: 'all', gift});
  await change(h, owner, 'dismiss', first);
  await reject(h, owner, oldGroup);
  await reject(h, owner, await command(h, owner, {action: 'gift', scope: 'one', targetPlayerId: id(first), gift}));
  assert.equal((await gifts(h, second)).length, 0);
  const claimed = (await h.api('/mail/claim', post(first, claim))).data;
  assert.deepEqual(claimed.gift, gift);
  assert.equal(claimed.alreadyClaimed, false);
  const claimedAgain = (await h.api('/mail/claim', post(first, claim))).data;
  assert.equal(claimedAgain.receiptId, claimed.receiptId);
  assert.equal(claimedAgain.alreadyClaimed, true);
  await h.api('/mail/claim', post(first, {...claim, requestId: requestId()}, 409));

  const group = await command(h, owner, {action: 'gift', scope: 'all', gift});
  const result = (await submit(h, owner, group)).data;
  assert.deepEqual([...result.receipt.recipientIds].sort(), [second, third, fourth].map(id).sort());
  await change(h, owner, 'appoint', outsider);
  assert((await submit(h, owner, group)).data.idempotent);
  for (const player of [second, third, fourth]) {
    const mailbox = await gifts(h, player);
    assert.equal(mailbox.length, 1);
    assert.deepEqual(mailbox[0].gift, gift);
  }
  assert.equal((await gifts(h, first)).length, 1);
  assert.deepEqual(await gifts(h, outsider), []);
  assert.deepEqual(await gifts(h, owner), []);
});

await scenario('banning and deleting a recipient frees a seat and preserves other deliveries', async (h, owner) => {
  const target = await h.session('引退する四天王');
  const remaining = await h.session('残る四天王');
  await change(h, owner, 'appoint', target);
  await change(h, owner, 'appoint', remaining);
  const gift = await command(h, owner, {action: 'gift', scope: 'all', gift: {rice: 20}});
  await submit(h, owner, gift);
  await h.api('/admin/moderation', post(owner, {action: 'ban', targetPlayerId: id(target), expectedRevision: 0, requestId: requestId()}));
  const afterBan = await roster(h, owner);
  assert.deepEqual(ids(afterBan.members), [id(remaining)]);
  assert(!afterBan.candidates.some(record => record.id === id(target)));
  await reject(h, owner, await command(h, owner, {action: 'appoint', targetPlayerId: id(target)}));
  await h.api('/admin/moderation/delete', post(owner, {targetPlayerId: id(target), confirmPlayerId: id(target),
    expectedRevision: 1, requestId: requestId()}));
  assert.deepEqual(ids((await roster(h, owner)).members), [id(remaining)]);
  assert.equal((await gifts(h, remaining)).length, 1);
  assert.equal((await gifts(h, remaining))[0].gift.rice, 20);
  assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(), []);
});

await scenario('a dismissal during group delivery cannot send a partial gift', async (h, owner) => {
  const first = await h.session('贈答直前に解雇する領主');
  const second = await h.session('贈答を待つ領主');
  await change(h, owner, 'appoint', first);
  await change(h, owner, 'appoint', second);
  const gift = await command(h, owner, {action: 'gift', scope: 'all', gift: {stone: 20}});
  const dismissal = await command(h, owner, {action: 'dismiss', targetPlayerId: id(first)});
  let dismissed = false;
  h.beforeBatch = async statements => {
    if (!statements.some(statement => /INSERT\s+(?:OR IGNORE\s+)?INTO\s+mail_campaigns/i.test(statement.sql))) return;
    h.beforeBatch = null;
    await submit(h, owner, dismissal);
    dismissed = true;
  };
  await submit(h, owner, gift, 409);
  assert(dismissed, 'The dismissal must commit immediately before the gift transaction');
  assert.deepEqual(ids((await roster(h, owner)).members), [id(second)]);
  assert.deepEqual(await gifts(h, first), []);
  assert.deepEqual(await gifts(h, second), []);
  await reject(h, owner, gift);
});
