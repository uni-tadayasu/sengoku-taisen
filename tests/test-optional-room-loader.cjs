'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../optional-room-loader.js'), 'utf8');
const rooms = [
  {kind:'premium', stem:'premium-admin', name:'SengokuPremiumAdmin', methods:['close', 'clear', 'refreshIdentity', 'dispose', 'isOpen']},
  {kind:'promotion', stem:'promotion-admin', name:'SengokuPromotionAdmin', methods:['close', 'clear', 'refreshIdentity', 'dispose', 'isOpen']},
  {kind:'court', stem:'court-event-room', name:'SengokuCourtEvents', methods:['close', 'refreshAccess', 'dispose']}
];
const taxRoom = {kind:'tax', stem:'muromachi-tax', name:'SengokuMuromachiTax', methods:['close', 'refreshAccess', 'dispose', 'isOpen']};
const settle = async () => {for (let i = 0; i < 12; i++) await Promise.resolve();};
function fixture(room, user = {id:'operator', isAdmin:true, canOperate:true}) {
  const scripts = [], opened = [], messages = [], calls = [], timers = new Map(), listeners = new Map();
  let timerId = 0;
  const owner = {user, playerId:user?.id || '', epoch:1, accountEpoch:1, privilegeEpoch:1, canOperate:true, pending:false, banned:false};
  const listen = (type, fn) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); };
  const unlisten = (type, fn) => listeners.get(type)?.delete(fn);
  const doc = {hidden:false, modal:null, view:'town', src:room.stem + '.js?v=abcdef123456', css:room.stem + '.css?v=abcdef123456',
    querySelector:selector => selector.startsWith('meta[') ? {content:selector.includes('-css') ? doc.css : doc.src} : doc.modal,
    getElementById:() => ({getAttribute:() => doc.view}),
    createElement:tag => ({tag, remove() { this.removed = true; }}), head:{append:script => scripts.push(script)},
    addEventListener:listen, removeEventListener:unlisten};
  const window = {document:doc, location:{hash:'#town'}, SENGOKU_AT_TITLE:false,
    addEventListener:listen, removeEventListener:unlisten,
    setTimeout:fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout:id => timers.delete(id),
    SengokuSocial:{getUser:() => owner.user, getModerationContext:() => owner, getPromotionContext:() => owner, getCourtContext:() => owner, getExpansionContext:() => owner},
    SengokuBridge:{toast:(...args) => messages.push(args)}};
  const context = vm.createContext({window}); vm.runInContext(source, context);
  const proxy = window[room.name];
  return {window, context, doc, owner, scripts, opened, messages, timers, listeners, proxy, calls,
    finish(result = true) {
      window[room.name] = {open:(...args) => { opened.push(args); return Promise.resolve(result); },
        ...Object.fromEntries(room.methods.map(method => [method, (...args) => { calls.push([method, args]); return method === 'isOpen'; }]))};
      scripts.at(-1).onload();
    },
    event(type, extra = {}) { for (const fn of [...listeners.get(type) || []]) fn({type, ...extra}); },
    idle() { assert.equal(timers.size, 0); for (const handlers of listeners.values()) assert.equal(handlers.size, 0); }
  };
}

const tests = [];
const test = (name, run) => tests.push({name, run});
test('entry and routine lifecycle calls do not fetch optional room code', async () => {
  for (const room of rooms) {
    const h = fixture(room);
    assert.deepEqual(Object.keys(h.proxy).sort(), ['open', ...room.methods].sort());
    for (const method of room.methods) assert.equal(h.proxy[method](), method === 'isOpen' ? false : undefined);
    assert.equal(h.scripts.length, 0); h.idle();
  }
});
test('ordinary, absent and blocked operators do not download administration screens', async () => {
  for (const room of rooms.slice(0, 2)) {
    for (const user of [null, {id:'ordinary'}, {id:'staff', isStaff:true}, {id:'false-role', isAdmin:'true'}, {id:'banned', isAdmin:true, isBanned:true}, {id:'pending', isAdmin:true, canOperate:false}]) {
      const h = fixture(room, user);
      assert.equal(await h.proxy.open(), false); assert.equal(h.scripts.length, 0); h.idle();
    }
  }
  for (const room of rooms) {
    const h = fixture(room); h.doc.hidden = true;
    assert.equal(await h.proxy.open(), false); assert.equal(h.scripts.length, 0); h.idle();
  }
});
test('all existing operator roles retain their administrative entry and return value', async () => {
  for (const room of rooms.slice(0, 2)) for (const role of ['isAdmin', 'isDeputy', 'isSecondaryOperator']) {
    const h = fixture(room, {id:role, [role]:true}), pending = h.proxy.open('requested-view');
    assert.equal(h.scripts.length, 1); assert.equal(h.scripts[0].src, h.doc.src); assert.equal(h.scripts[0].async, true);
    h.finish(false); assert.equal(await pending, false); assert.deepEqual(h.opened, [['requested-view']]);
    assert(h.scripts[0].removed); h.idle();
  }
});
test('court authorization remains with the existing server-backed room', async () => {
  const room = rooms[2];
  for (const user of [{id:'court-player'}, {id:'regent'}, {id:'staff', isStaff:true}, {id:'secondary', isSecondaryOperator:true}]) {
    const h = fixture(room, user), pending = h.proxy.open(); h.finish();
    assert.equal(await pending, true); assert.deepEqual(h.opened, [[]]); h.idle();
  }
  for (const update of [h => {h.owner.user = null;}, h => {h.owner.playerId = 'other';}, h => {h.owner.pending = true;}, h => {h.owner.banned = true;}]) {
    const h = fixture(room); update(h); assert.equal(await h.proxy.open(), false); assert.equal(h.scripts.length, 0); h.idle();
  }
});
test('concurrent opens share one load, open only the latest request and reuse the actual API', async () => {
  for (const room of rooms) {
    const h = fixture(room), old = h.proxy.open('old'), latest = h.proxy.open('latest', {keep:true});
    assert.equal(h.scripts.length, 1); h.finish();
    assert.equal(await old, false); assert.equal(await latest, true); assert.deepEqual(h.opened, [['latest', {keep:true}]]); h.idle();
    assert.equal(await h.window[room.name].open('again'), true);
    assert.equal(await h.proxy.open('retained facade'), true); assert.equal(h.scripts.length, 1);
    for (const method of room.methods) h.proxy[method]('forwarded');
    assert.deepEqual(h.calls, room.methods.map(method => [method, ['forwarded']])); h.idle();
  }
});
test('network errors, timeouts and missing APIs clean up and permit a fresh explicit retry', async () => {
  for (const room of rooms) for (const fail of [h => h.scripts[0].onerror(), h => { for (const fn of [...h.timers.values()]) fn(); }, h => h.scripts[0].onload()]) {
    const h = fixture(room), first = h.proxy.open(); fail(h);
    assert.equal(await first, false); assert(h.messages.some(message => message[1] === true)); assert.equal(h.opened.length, 0); h.idle();
    const retry = h.proxy.open(); assert.equal(h.scripts.length, 2); h.finish(); assert.equal(await retry, true); h.idle();
  }
});
test('only the matching content-fingerprinted same-directory script is accepted', async () => {
  for (const room of rooms) for (const src of ['https://elsewhere.test/' + room.stem + '.js?v=abcdef123456', '../' + room.stem + '.js?v=abcdef123456', room.stem + '.js', room.stem + '.js?v=old', room.stem + '.js?v=abcdef123456&extra=1', room.stem + '.js?v=abcdef123456#extra', 'moderation.js?v=abcdef123456']) {
    const h = fixture(room); h.doc.src = src;
    assert.equal(await h.proxy.open(), false); assert.equal(h.scripts.length, 0); h.idle();
  }
});
test('account, privilege, session and court-regency changes discard the pending open', async () => {
  for (const room of rooms) for (const change of [h => {h.owner.user.id = 'other';}, h => {h.owner.epoch++;}, h => {h.owner.accountEpoch++;}, h => {h.owner.privilegeEpoch++;}, h => {h.owner.user.isBanned = true;}, h => {h.owner.user.isStaff = true;}, h => {h.owner.isCourtRegent = true;}]) {
    const h = fixture(room), pending = h.proxy.open(); change(h); h.finish();
    assert.equal(await pending, false); assert.deepEqual(h.opened, []); h.idle();
  }
});
test('navigation, closing, Escape and page suspension never open an abandoned room', async () => {
  for (const room of rooms) for (const change of [h => h.proxy.close(), h => h.proxy.dispose(), h => h.event('click', {target:{closest:() => ({})}}), h => h.event('keydown', {key:'Escape'}), h => {h.doc.hidden = true; h.event('visibilitychange'); h.doc.hidden = false;}, h => h.event('pagehide'), h => h.event('hashchange'), h => {h.doc.modal = {};}, h => {h.doc.view = 'army';}, h => {h.window.location.hash = '#army';}, h => {h.window.SENGOKU_AT_TITLE = true;}]) {
    const h = fixture(room), pending = h.proxy.open(); change(h); h.finish();
    assert.equal(await pending, false); assert.deepEqual(h.opened, []); h.idle();
  }
  for (const room of rooms) {
    const h = fixture(room), abandoned = h.proxy.open(); h.proxy.close(); h.scripts[0].onerror();
    assert.equal(await abandoned, false); assert(!h.messages.some(message => message[1] === true)); h.idle();
    const retry = h.proxy.open(); h.finish(); assert.equal(await retry, true); h.idle();
  }
});
test('loading the actual modules replaces their facade without opening UI, polling, or sending requests', async () => {
  for (const room of rooms) {
    const h = fixture(room), pending = h.proxy.open(); h.proxy.close();
    vm.runInContext(fs.readFileSync(require.resolve('../' + room.stem + '.js'), 'utf8'), h.context);
    assert.notEqual(h.window[room.name], h.proxy);
    assert.deepEqual(Object.keys(h.window[room.name]).sort(), Object.keys(h.proxy).sort());
    h.scripts[0].onload(); assert.equal(await pending, false); h.idle();
  }
});
test('the tax facade never downloads anything for ordinary, blocked, or non-holder operators', async () => {
  for (const user of [null, {id:'ordinary'}, {id:'admin', isAdmin:true}, {id:'staff', isStaff:true}, {id:'false-role', isSecondaryOperator:'true'}, {id:'banned', isSecondaryOperator:true, isBanned:true}]) {
    const h=fixture(taxRoom,user);for(const method of taxRoom.methods)h.proxy[method]();assert.equal(await h.proxy.open(),false);assert.equal(h.scripts.length,0);h.idle();
  }
  for(const update of [h=>h.owner.pending=true,h=>h.owner.banned=true,h=>h.owner.playerId='other']) {
    const h=fixture(taxRoom,{id:'upper',isSecondaryOperator:true});update(h);assert.equal(await h.proxy.open(),false);assert.equal(h.scripts.length,0);h.idle();
  }
});
test('the tax room lazily loads one stylesheet before its script and opens only the latest request', async () => {
  const h=fixture(taxRoom,{id:'upper',isSecondaryOperator:true});h.doc.modal={name:'muromachi'};
  const first=h.proxy.open('first'),latest=h.proxy.open('latest');assert.equal(h.scripts.length,1);assert.equal(h.scripts[0].tag,'link');assert.equal(h.scripts[0].rel,'stylesheet');assert.equal(h.scripts[0].href,h.doc.css);
  h.scripts[0].onload();await settle();assert.equal(h.scripts.length,2);assert.equal(h.scripts[1].tag,'script');assert.equal(h.scripts[1].src,h.doc.src);h.finish();assert.equal(await first,false);assert.equal(await latest,true);assert.deepEqual(h.opened,[['latest']]);assert(!h.scripts[0].removed);assert(h.scripts[1].removed);h.idle();assert(await h.proxy.open('again'));assert.equal(h.scripts.length,2);
});
test('stylesheet failure, timeout and invalid asset URLs cannot execute an unstyled tax API', async () => {
  for(const fail of [h=>h.scripts[0].onerror(),h=>{for(const timer of [...h.timers.values()])timer();}]){
    const h=fixture(taxRoom,{id:'upper',isSecondaryOperator:true}),pending=h.proxy.open();fail(h);assert.equal(await pending,false);assert.equal(h.scripts.length,1);assert(h.scripts[0].removed);assert.equal(h.window.SengokuMuromachiTax,h.proxy);h.idle();const retry=h.proxy.open();assert.equal(h.scripts.length,2);h.scripts[1].onload();await settle();h.finish();assert(await retry);h.idle();
  }
  for(const href of ['https://other.test/muromachi-tax.css?v=abcdef123456','../muromachi-tax.css?v=abcdef123456','muromachi-tax.css','muromachi-tax.css?v=abcdef123456&extra=1','insei.css?v=abcdef123456']){
    const h=fixture(taxRoom,{id:'upper',isSecondaryOperator:true});h.doc.css=href;assert.equal(await h.proxy.open(),false);assert.equal(h.scripts.length,0);h.idle();
  }
});
test('cancelled or revoked tax loads remain inert, and the real API matches its lifecycle facade', async () => {
  for(const cancel of [h=>h.proxy.close(),h=>h.proxy.refreshAccess(),h=>h.proxy.dispose(),h=>h.owner.user.isSecondaryOperator=false,h=>h.event('pagehide')]){
    const h=fixture(taxRoom,{id:'upper',isSecondaryOperator:true}),pending=h.proxy.open();cancel(h);h.scripts[0].onload();await settle();vm.runInContext(fs.readFileSync(require.resolve('../muromachi-tax.js'),'utf8'),h.context);assert.deepEqual(Object.keys(h.window.SengokuMuromachiTax).sort(),Object.keys(h.proxy).sort());h.scripts[1].onload();assert.equal(await pending,false);assert.equal(h.window.SengokuMuromachiTax.isOpen(),false);h.idle();
  }
});

test('national infrastructure is available to every authenticated player and loads its CSS before code', async () => {
  const room={kind:'infrastructure',stem:'national-infrastructure',name:'SengokuNationalInfrastructure',methods:['close','refreshAccess','isOpen']};
  for(const user of [{id:'ordinary'},{id:'edo',isAdmin:true},{id:'staff',isStaff:true}]){
    const h=fixture(room,user),flight=h.proxy.open({region:'九州'});assert.equal(h.scripts.length,1);assert.equal(h.scripts[0].tag,'link');h.scripts[0].onload();await settle();assert.equal(h.scripts.length,2);h.finish();assert.equal(await flight,true);assert.deepEqual(h.opened,[[{region:'九州'}]]);h.idle();
  }
  for(const change of [h=>{h.owner.user=null;},h=>{h.owner.playerId='foreign';},h=>{h.owner.pending=true;},h=>{h.owner.banned=true;}]){
    const h=fixture(room,{id:'ordinary'});change(h);assert.equal(await h.proxy.open(),false);assert.equal(h.scripts.length,0);h.idle();
  }
});
test('national infrastructure lazy loads discard abandoned navigation and changed identities', async () => {
  const room={kind:'infrastructure',stem:'national-infrastructure',name:'SengokuNationalInfrastructure',methods:['close','refreshAccess','isOpen']};
  for(const abandon of [h=>h.proxy.close(),h=>{h.owner.accountEpoch++;},h=>h.event('click',{target:{closest:()=>({})}})]){
    const h=fixture(room,{id:'ordinary'}),flight=h.proxy.open({region:'東海'});h.scripts[0].onload();await settle();abandon(h);h.finish();assert.equal(await flight,false);assert.equal(h.opened.length,0);h.idle();
  }
});

for (const room of [
  {kind:'gosanke',stem:'shogunate-gosanke',name:'SengokuGosanke',methods:['close','refreshAccess','isOpen']},
  {kind:'tenka',stem:'tenka-battle',name:'SengokuTenkaBattle',methods:['close','refreshAccess','isOpen']}
]) {
test(room.kind+' loads for authenticated members without requiring their own government or an operator role', async () => {
  const options={governmentId:'sg_'+'a'.repeat(32)},h=fixture(room,{id:'ordinary-member'}),flight=h.proxy.open(options);
  assert.equal(h.scripts.length,1);assert.equal(h.scripts[0].tag,'link');h.scripts[0].onload();await settle();assert.equal(h.scripts[1].tag,'script');h.finish();assert(await flight);assert.deepEqual(h.opened,[[options]]);h.idle();
  for(const change of [f=>{f.owner.user=null;},f=>{f.owner.playerId='different';},f=>{f.owner.pending=true;},f=>{f.owner.banned=true;}]){const f=fixture(room,{id:'ordinary-member'});change(f);assert.equal(await f.proxy.open(),false);assert.equal(f.scripts.length,0);f.idle();}
});
test(room.kind+' rejects stale account and abandoned navigation while its code is loading', async () => {
  for(const abandon of [h=>h.proxy.close(),h=>{h.owner.accountEpoch++;},h=>{h.owner.user.isBanned=true;}]){
    const h=fixture(room,{id:'ordinary-member'}),flight=h.proxy.open();h.scripts[0].onload();await settle();abandon(h);h.finish();assert.equal(await flight,false);assert.equal(h.opened.length,0);h.idle();
  }
});
}

(async () => {
  for (const {name, run} of tests) { await run(); console.log('PASS ' + name); }
  console.log(tests.length + ' optional room loader checks passed. No network requests were made.');
})().catch(error => { console.error(error); process.exitCode = 1; });
