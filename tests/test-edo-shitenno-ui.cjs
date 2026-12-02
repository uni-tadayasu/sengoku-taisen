'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');

const copy = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setImmediate(resolve));
const owner = 'edo-lord';
const players = ['酒井', '本多', '榊原', '井伊', '松平'].map((name, index) => ({id: 'player-' + (index + 1), name}));

function fixture(moduleSource) {
  const {doc, host, $} = setup();
  doc.getElementById = id => doc.querySelector('#' + id);
  const entries = new Map();
  const writes = [], receipts = new Map();
  let members = [], revision = 0, sequence = 0, loseReply = false;
  const access = {allowed: true};
  const localStorage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key)
  };
  const social = {
    getUser: () => ({id: owner, isAdmin: access.allowed}),
    async expansionRequest(path, {method, data}) {
      const url = new URL(path, 'https://example.invalid');
      assert.equal(url.pathname, '/edo/shitenno');
      if (method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const candidates = players.filter(p => !members.some(m => m.id === p.id) && p.name.includes(q));
        return copy({ok: true, members, candidates, revision, nextCursor: null});
      }
      assert.equal(method, 'POST');
      writes.push(copy(data));
      const prior = receipts.get(data.requestId);
      if (prior) return copy({...prior, idempotent: true});
      assert.equal(data.expectedRevision, revision);
      let recipientIds = [data.targetPlayerId];
      if (data.action === 'appoint') {
        const player = players.find(p => p.id === data.targetPlayerId);
        assert(player && members.length < 4 && !members.some(m => m.id === player.id));
        const slot = [1, 2, 3, 4].find(number => !members.some(m => m.slot === number));
        members.push({...player, slot, appointedAt: Date.now()});
        revision++;
      } else if (data.action === 'dismiss') {
        assert(members.some(m => m.id === data.targetPlayerId));
        members = members.filter(m => m.id !== data.targetPlayerId);
        revision++;
      } else {
        assert.equal(data.action, 'gift');
        if (data.scope === 'all') recipientIds = members.map(m => m.id);
        else assert.equal(data.scope, 'one');
        assert(recipientIds.every(id => members.some(m => m.id === id)));
      }
      const result = {ok: true, idempotent: false, receipt: {requestId: data.requestId, action: data.action, recipientIds}};
      receipts.set(data.requestId, result);
      if (loseReply) { loseReply = false; throw new Error('connection closed'); }
      return copy(result);
    }
  };
  const window = {document: doc, localStorage, SengokuSocial: social, crypto: {randomUUID: () => 'request-' + (++sequence)}};
  const env = {window, document: doc, localStorage, crypto: window.crypto, URL, URLSearchParams, console, setTimeout, clearTimeout};
  vm.runInNewContext(moduleSource, env);
  async function open() {
    await window.SengokuEdoShitenno.open({owner, isCurrent: () => access.allowed, show: html => { host.innerHTML = html; }});
    await settle();
  }
  async function act(selector, type = 'click') {
    const node = $(selector);
    assert(node, 'missing ' + selector);
    assert(!node.disabled, 'disabled ' + selector);
    const event = {type, target: node, preventDefault() {}};
    const room = $('#edo-shitenno-room');
    room['on' + type](event);
    await settle();
  }
  return {open, act, $, host, access, writes, receipts, entries, loseNextReply() { loseReply = true; }};
}

function testCastleAccess() {
  const app = fs.readFileSync(require.resolve('../app.js'), 'utf8');
  const start = app.indexOf('  function canManageEdoShitenno(');
  const end = app.indexOf('\n  }', app.indexOf('  function openEdoShitenno(', start));
  assert(start >= 0 && end > start);
  assert.match(app, /data-action="edo-shitenno"/);
  assert.match(app, /case 'edo-shitenno':openEdoShitenno\(\)/);
  let user = {id: owner, isAdmin: true};
  let edo = true;
  const opened = [];
  const env = {
    window: {SengokuSocial: {getUser: () => user}, SengokuEdoShitenno: {open: options => opened.push(options)}},
    currentView: 'town', game: {isEdoDomestic: () => edo}, syncAccess: {linked: true}
  };
  vm.runInNewContext(app.slice(start, end + 4), env);
  env.openEdoShitenno();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].owner, owner);
  for (const role of [{}, {isDeputy: true}, {isSecondaryOperator: true}]) {
    user = {id: owner, ...role};
    env.openEdoShitenno();
    assert.equal(opened[0].isCurrent(), false);
  }
  user = {id: owner, isAdmin: true};
  edo = false;
  env.openEdoShitenno();
  edo = true;
  env.currentView = 'map';
  env.openEdoShitenno();
  env.currentView = 'town';
  for (const access of [{linked: false}, {linked: true, banned: true}, {linked: true, rolePending: true}]) {
    env.syncAccess = access;
    env.openEdoShitenno();
  }
  assert.equal(opened.length, 1, 'Only a linked Edo lord in the castle town can open the panel');
  env.syncAccess = {linked: true};
  user = {...user, id: 'other-account'};
  assert.equal(opened[0].isCurrent(), false, 'The old panel cannot act as a different account');
}

async function run() {
  testCastleAccess();
  const f = fixture(fs.readFileSync(require.resolve('../edo-shitenno.js'), 'utf8'));
  await f.open();
  assert.equal(f.$('#shitenno-roster').querySelectorAll('li').length, 4);
  assert.equal(f.$('#shitenno-gifts').disabled, true);
  assert.equal(f.$('#shitenno-count').textContent, '0 / 4人');
  f.$('#shitenno-query').value = '井伊';
  await f.act('#shitenno-search-form', 'submit');
  assert.deepEqual(f.$('#shitenno-candidate').options.map(o => o.value), ['', players[3].id]);
  f.$('#shitenno-query').value = '';
  await f.act('#shitenno-search-form', 'submit');
  for (const [index, player] of players.slice(0, 4).entries()) {
    f.$('#shitenno-candidate').value = player.id;
    await f.act('#shitenno-candidate', 'change');
    await f.act('#shitenno-appoint');
    assert(f.$('#shitenno-summary').textContent.includes(player.name));
    assert.equal(f.writes.length, index, 'Review must not mutate the roster');
    if (index === 0) {
      await f.act('#shitenno-cancel');
      assert.equal(f.writes.length, 0);
      await f.act('#shitenno-appoint');
    }
    await f.act('#shitenno-confirm');
    assert.equal(f.writes[index].targetPlayerId, player.id);
    assert.equal(f.writes[index].expectedRevision, index);
  }
  assert.equal(f.$('#shitenno-count').textContent, '4 / 4人');
  assert(f.$('#shitenno-appointments').disabled);
  assert.equal(f.$('#shitenno-roster').querySelectorAll('[data-shitenno-dismiss]').length, 4);
  f.$('#shitenno-recipient').value = players[1].id;
  await f.act('#shitenno-recipient', 'change');
  await f.act('#shitenno-gift-form', 'submit');
  assert(f.$('#shitenno-review').hidden, 'An empty gift must not open confirmation');
  f.$('#shitenno-gift-rice').value = '1000001';
  await f.act('#shitenno-gift-form', 'submit');
  assert(f.$('#shitenno-review').hidden, 'A quantity above the maximum must not open confirmation');
  const quantities = {gold: 11, rice: 22, wood: 33, stone: 44, magatama: 55};
  for (const [key, amount] of Object.entries(quantities)) f.$('#shitenno-gift-' + key).value = amount;
  await f.act('#shitenno-gift-form', 'submit');
  assert(f.$('#shitenno-summary').textContent.includes(players[1].name));
  assert.equal(f.writes.length, 4);
  f.loseNextReply();
  await f.act('#shitenno-confirm');
  const original = f.writes.at(-1);
  assert.equal(original.scope, 'one');
  assert.equal(original.targetPlayerId, players[1].id);
  assert.deepEqual(original.gift, quantities);
  assert.equal(f.entries.size, 1);
  await f.open();
  assert.equal(f.$('#shitenno-confirm').textContent, '前回の結果を確認');
  await f.act('#shitenno-confirm');
  assert.deepEqual(f.writes.at(-1), original, 'A reconnect retries the same recipient, gift and request ID');
  assert.equal(f.receipts.size, 5, 'One gift after the replay');
  assert.equal(f.entries.size, 0);

  const former = players[0];
  await f.act('[data-shitenno-dismiss="' + former.id + '"]');
  assert.match(f.$('#shitenno-summary').textContent, /酒井.*解雇/);
  await f.act('#shitenno-confirm');
  assert.equal(f.writes.at(-1).action, 'dismiss');
  assert.equal(f.$('#shitenno-appointments').disabled, false);
  assert.equal(f.$('#shitenno-count').textContent, '3 / 4人');
  assert(!f.$('#shitenno-recipient').options.some(o => o.value === former.id));
  assert(f.$('#shitenno-candidate').options.some(o => o.value === former.id));
  f.$('#shitenno-recipient').value = 'all';
  await f.act('#shitenno-recipient', 'change');
  f.$('#shitenno-gift-magatama').value = 8;
  await f.act('#shitenno-gift-form', 'submit');
  const summary = f.$('#shitenno-summary').textContent;
  for (const player of players.slice(1, 4)) assert(summary.includes(player.name));
  assert(!summary.includes(former.name));
  await f.act('#shitenno-confirm');
  assert.equal(f.writes.at(-1).scope, 'all');
  assert.equal(f.writes.at(-1).expectedRevision, 5);
  assert.equal(f.writes.at(-1).targetPlayerId, undefined);
  assert.match(f.$('#shitenno-status').textContent, /3人/);
  await f.act('[data-shitenno-dismiss="' + players[1].id + '"]');
  const beforeRevocation = f.writes.length;
  f.access.allowed = false;
  await f.act('#shitenno-confirm');
  assert.equal(f.writes.length, beforeRevocation, 'Losing Edo authority between review and confirmation cannot submit');
  console.log('PASS Edo-only access, four seats, player search, reviewed appointments/dismissal, five-resource gifts, all active recipients and an idempotent reconnect');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
