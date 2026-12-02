'use strict';

// Exercise the real title loader with controlled network completion. No
// browser account, audio device, campaign API or external network is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const {extractTitleCss, vocabulary, possible, compactTitleFontRanges} = require('../tools/extract-title-css.cjs');
const {transformSync} = require('esbuild');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const source = fs.readFileSync(path.join(root, 'entry-loader.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture(options = {}) {
  const {doc, host} = setup();
  const events = new Map(), workerEvents = new Set(), resources = [], storage = new Map(), writes = [], actions = [], players = [];
  if (options.saved) storage.set('sengoku-tento-save-v2', '{"state":{"clan":"unverified"}}');
  const rawCreate = doc.createElement.bind(doc);
  doc.createElement = name => {
    const node = rawCreate(name);
    Object.defineProperty(node, 'className', {get:() => node.getAttribute('class') || '', set:value => node.setAttribute('class', value)});
    return node;
  };
  doc.head = doc.createElement('head'); doc.documentElement = doc.createElement('html');
  doc.documentElement.append(doc.head, doc.body); doc.readyState = 'complete';
  host.innerHTML = html.slice(html.indexOf('<a href="#launch-enter"'), html.indexOf('<div id="app"'));
  const titleStyle = doc.createElement('link'); titleStyle.setAttribute('data-title-styles', '');
  doc.head.append(titleStyle);
  for (const [, kind, url] of html.matchAll(/<meta name="sengoku-game-(script|style)" content="([^"]+)"/g)) {
    const meta = doc.createElement('meta'); meta.setAttribute('name', 'sengoku-game-' + kind); meta.content = url; doc.head.append(meta);
  }
  doc.querySelectorAll = selector => [...doc.head.querySelectorAll(selector), ...doc.body.querySelectorAll(selector)];
  doc.querySelector = selector => doc.querySelectorAll(selector)[0] || null;
  doc.getElementById = id => doc.querySelector('#' + id);
  doc.addEventListener = (type, handler) => { if (!events.has(type)) events.set(type, new Set()); events.get(type).add(handler); };
  doc.removeEventListener = (type, handler) => events.get(type)?.delete(handler);
  const rawInsert = doc.head.insertBefore.bind(doc.head);
  doc.head.insertBefore = (node, before) => { if (node.rel === 'preload' || node.onload) resources.push(node); return rawInsert(node, before); };
  class Music {
    constructor(callbacks) { this.callbacks = callbacks; this.audible = false; this.playing = false; players.push(this); }
    static automaticTrackId() { return 'shitaku'; }
    setVolume(value) { this.volume = value; }
    setAuto(value) { this.auto = value; }
    setCallbacks(value) { this.callbacks = value; }
    attemptPlayback(id) { this.currentId = id; this.attempts = (this.attempts || 0) + 1; return Promise.resolve('waiting'); }
    pause() { this.paused = true; }
  }
  const win = {
    document:doc, SengokuMusic:Music, SENGOKU_MUSIC_TRACKS:[{id:'shitaku'}],
    localStorage:{getItem:key => storage.get(key) ?? null, setItem:(key, value) => { if (options.storageFailure) throw Error('storage unavailable'); writes.push(key); storage.set(key, value); }},
    location:{href:'https://game.test/game/' + (options.search || ''), search:options.search || '', reload:() => actions.push('reload')},
    navigator:{serviceWorker:{addEventListener:(_type, handler) => workerEvents.add(handler), dispatchEvent:event => { for (const handler of workerEvents) handler(event); }}},
    MessageEvent:class { constructor(type, options) { this.type = type; Object.assign(this, options); } },
    addEventListener(){}, removeEventListener(){},
  };
  const enter = doc.getElementById('launch-enter');
  const settings = doc.querySelector('.edition-settings'); settings.click = () => actions.push('settings');
  vm.runInNewContext(source, {window:win, URL, URLSearchParams, Promise});
  const click = node => {
    let stopped = false;
    for (const handler of [...events.get('click') || []]) { handler({target:node, isTrusted:false, preventDefault(){}, stopImmediatePropagation(){stopped = true;}}); if (stopped) break; }
  };
  async function complete(error = false) {
    const node = resources.find(item => item.onload && !item.completed);
    assert(node, 'a requested stylesheet/script must be waiting');
    node.completed = true;
    if (error) node.onerror();
    else {
      if (node.src?.startsWith('game-community.bundle.js')) {
        win.SengokuBridge = {};
        win.SengokuTitle = {enter:() => actions.push('enter'), refresh:() => actions.push('refresh')};
      }
      node.onload();
    }
    await settle(); return node;
  }
  return {win, doc, resources, writes, actions, players, enter, settings, click, complete, titleStyle};
}

(async () => {
  const first = fixture({saved:true}); await settle();
  assert.equal(first.resources.length, 0, 'opening the title does not fetch/preload any game stylesheet or script');
  assert.deepEqual(first.writes, [], 'initial title never writes a campaign, identity or preferences');
  assert.match(first.enter.textContent, /続きを/);
  assert(!first.enter.textContent.includes('unverified'), 'unverified local affiliation is never displayed');
  assert.equal(first.enter.disabled, false);
  assert.equal(first.players.length, 1, 'title has one shared music player');
  assert.equal(first.players[0].currentId, 'shitaku');
  first.click(first.enter); first.click(first.enter);
  await settle();
  assert.equal(first.resources.filter(item => item.rel === 'preload').length, 4);
  assert.equal(first.resources.filter(item => item.rel === 'stylesheet').length, 1);
  assert.equal(first.resources.filter(item => item.src).length, 0, 'full style arrives before game execution');
  assert.equal(first.doc.head.childNodes.indexOf(first.resources.find(item => item.rel === 'stylesheet')) + 1,
    first.doc.head.childNodes.indexOf(first.titleStyle), 'complete cascade keeps the original stylesheet position');
  await first.complete();
  const expected = ['game-core.bundle.js','game-campaign.bundle.js','game-interface.bundle.js','game-community.bundle.js'];
  for (const name of expected) {
    const current = first.resources.find(item => item.onload && !item.completed);
    assert(current.src.startsWith(name + '?v='), 'classic scripts execute in dependency order');
    assert.equal(current.async, false);
    await first.complete();
  }
  assert.equal(first.win.SengokuEntry.isReady(), true);
  assert.equal(first.actions.filter(action => action === 'enter').length, 1, 'rapid clicks enter the game once');
  assert.equal(first.titleStyle.parentNode, null, 'title rules are removed once the complete stylesheet owns the cascade');
  const callbacks = {onStateChange() {}};
  assert.equal(first.win.SengokuEntry.takeMusic(callbacks), first.players[0]);
  assert.equal(first.players[0].callbacks, callbacks);
  assert.equal(first.win.SengokuEntry.takeMusic(callbacks), null, 'the audio player can be handed off only once');
  assert.deepEqual(first.writes, []);

  const retry = fixture(); retry.click(retry.settings); await settle();
  await retry.complete(); await retry.complete(); await retry.complete(true);
  assert.equal(retry.win.SengokuEntry.isReady(), false);
  assert.equal(retry.enter.disabled, false, 'network failure restores the start control');
  assert.equal(retry.doc.getElementById('entry-load-feedback').hidden, false);
  const retryButton = retry.doc.querySelector('.entry-load-retry');
  retryButton.dispatchEvent({type:'click', bubbles:false}); await settle();
  await retry.complete(); await retry.complete(); await retry.complete();
  assert.equal(retry.resources.filter(item => item.src?.startsWith('game-core.')).length, 1, 'a retry never executes successful controllers twice');
  assert.equal(retry.resources.filter(item => item.src?.startsWith('game-campaign.')).length, 2, 'only the failed script is retried');
  assert.equal(retry.actions.filter(action => action === 'settings').length, 1, 'the requested title action is preserved after a retry');

  const audio = fixture(); await settle();
  audio.click(audio.doc.querySelector('[data-audio-toggle]'));
  assert.equal(audio.resources.length, 0, 'muting title audio does not download the game');
  assert.deepEqual(audio.writes, ['sengoku-tento-settings-v1'], 'only the audio preference is changed');
  assert(audio.players[0].paused);
  const privateAudio = fixture({storageFailure:true}); await settle();
  privateAudio.click(privateAudio.doc.querySelector('[data-audio-toggle]'));
  assert(privateAudio.players[0].paused);
  assert.equal(privateAudio.win.SengokuEntry.getAudioPreference().sound, false, 'a storage failure cannot discard the user’s mute on handoff');
  assert.equal(privateAudio.doc.querySelector('[data-audio-toggle]').textContent, 'BGMを再生');

  const linked = fixture({search:'?lord=player_1'}); await settle();
  assert.equal(linked.resources.filter(item => item.rel === 'stylesheet').length, 1, 'an explicit shared destination loads its normal game controller');

  const invalid = fixture();
  invalid.doc.querySelector('meta[name="sengoku-game-script"]').content = 'https://other.test/engine.js?v=abcdef123456';
  invalid.click(invalid.enter); await settle();
  assert.equal(invalid.resources.length, 0, 'metadata cannot redirect game code to another origin');
  assert.match(invalid.doc.getElementById('entry-load-feedback').textContent, /再読み込み/);

  const markup = '<html class="sengoku-network"><body class="at-title"><section id="launch-screen"><button class="edition-enter">城下へ</button></section><div id="app">';
  const names = vocabulary(markup);
  assert(possible('html.sengoku-network #launch-screen .edition-enter:hover::before', names));
  assert(possible('body :is(.edition-enter,.officer-card)', names));
  assert(possible('body:not(.unavailable) button', names));
  assert(!possible('#app .officer-card', names));
  assert(!possible('#app', names), 'the gameplay tree must not enter the title vocabulary');
  const guard = 'html:not(.sengoku-game-ready) body.at-title #app{display:none!important}';
  assert.equal(extractTitleCss(guard, markup), guard, 'the exact pre-entry hiding guard survives title extraction');
  assert(extractTitleCss(fs.readFileSync(path.join(root, 'entry-loader.css'), 'utf8'), html).includes('body.at-title #app'));
  assert(/<div id="app"[^>]*\bhidden>/.test(html), 'uninitialized gameplay is also hidden declaratively');
  const css = ':root{--ink:#000}@media(max-width:700px){#launch-screen .edition-enter{color:red}#app .officer-card{color:green}}@media print{#app{display:none}}@font-face{font-family:x;src:url(x.woff2)}@keyframes k{to{opacity:1}}';
  assert.equal(extractTitleCss(css, markup), ':root{--ink:#000}@media(max-width:700px){#launch-screen .edition-enter{color:red}}@font-face{font-family:x;src:url(x.woff2)}@keyframes k{to{opacity:1}}');
  const font = '@font-face{src:url(assets/fonts/soft-brush/test.woff2);unicode-range:U+4E00,U+6230,U+6226,U+20000-200FF,U+9??}';
  assert.equal(compactTitleFontRanges(font, '戦&#x20001;'), font.replace('U+4E00,U+6230,', ''));
  assert.equal(compactTitleFontRanges(font.replace('soft-brush', 'custom'), ''), font.replace('soft-brush', 'custom'));
  assert.equal(compactTitleFontRanges(font.replace(',U+9??', ''), ''), '', 'unused local font faces add no title CSS');
  const shipped = fs.readFileSync(path.join(root, 'game-title.bundle.css'), 'utf8');
  assert.deepEqual(transformSync(shipped, {loader:'css', target:['chrome90','firefox90','safari15']}).warnings, []);
  assert(shipped.includes('.edition-highlights'), 'new title markup is included automatically');
  console.log('PASS title-only entry, automatic shared audio, settings handoff, ordered lazy scripts, partial retry, deep links, URL validation and conservative title cascade extraction.');
})().catch(error => {console.error(error); process.exitCode = 1;});
