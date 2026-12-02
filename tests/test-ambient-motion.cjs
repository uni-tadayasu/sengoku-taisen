'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup, Node} = require('./helpers/dom-model.cjs');
const {transformSync} = require('esbuild');
const source = fs.readFileSync(require.resolve('../ambient-motion.js'), 'utf8');
const marker = 'data-ambient-visible';

// This deterministic fixture tests lifecycle and work bounds. The browser QA
// separately checks actual intersection geometry, clipping and rendered paint.
Object.defineProperty(Node.prototype, 'className', {
  get() { return this.getAttribute('class') || ''; },
  set(value) { this.setAttribute('class', value); }
});
const matches = Node.prototype.matches;
Node.prototype.matches = function (selector, scope) {
  if (selector.includes('.edition-mast') && selector.includes('.panel')) this.ownerDocument.ambientCandidateChecks = (this.ownerDocument.ambientCandidateChecks || 0) + 1;
  // The shared renderer fixture does not otherwise need this pseudo class.
  return matches.call(this, selector.replace(/:disabled\b/g, '[disabled]'), scope);
};
Node.prototype.getBoundingClientRect = function () {
  throw Error('Ambient lifecycle must not poll geometry.');
};
function events(extra = {}) {
  const listeners = new Map();
  return Object.assign({
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    fire(type) { for (const fn of [...listeners.get(type) || []]) fn({type}); },
    listenerCount() { return [...listeners.values()].reduce((sum, set) => sum + set.size, 0); }
  }, extra);
}
function fixture(markup, {intersection = true} = {}) {
  const {doc, host} = setup();
  host.innerHTML = markup;
  Object.assign(doc, events(), {readyState: 'complete', hidden: false});
  doc.documentElement = doc.createElement('html');
  const root = doc.documentElement;
  root.setAttribute('data-presentation-motion', 'standard');
  root.setAttribute('data-cyber-fx', 'full');
  const timers = new Map(), observers = [], queries = [];
  const quiet = events({matches: false}), coarse = events({matches: false});
  const connection = events({saveData: false});
  let next = 0, io, computedReads = 0;
  function notify(record) {
    for (const observer of observers) {
      const {target, options} = observer;
      if (!target || (target !== record.target && (!options.subtree || !target.contains(record.target)))) continue;
      if (record.type === 'attributes' && (!options.attributes || options.attributeFilter && !options.attributeFilter.includes(record.attributeName))) continue;
      if (record.type === 'childList' && !options.childList) continue;
      if (record.type === 'characterData' && !options.characterData) continue;
      observer.callback([record]);
    }
  }
  class MutationObserver {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target, options) { this.target = target; this.options = options; }
    disconnect() { this.target = null; }
  }
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; this.observed = new Set(); io = this; }
    observe(el) { this.observed.add(el); }
    unobserve(el) { this.observed.delete(el); }
    disconnect() { this.observed.clear(); }
    emit(elements = [...this.observed], visible = true) {
      this.callback(elements.filter(el => this.observed.has(el)).map(target => ({target, isIntersecting: visible, intersectionRatio: visible ? 1 : 0})));
    }
  }
  doc.onAttributeChange = record => notify({type: 'attributes', target: record.node, attributeName: record.name, oldValue: record.before});
  const win = events({
    document: doc, navigator: {connection}, MutationObserver,
    matchMedia(query) { queries.push(query); return query === '(pointer: coarse)' ? coarse : quiet; },
    getComputedStyle(el) { computedReads++; return {visibility: el.paintHidden ? 'hidden' : 'visible'}; },
    setTimeout(fn) { const id = ++next; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() { throw Error('No animation frame loop is needed for ambient CSS.'); },
    setInterval() { throw Error('Ambient discovery must not poll.'); }
  });
  if (intersection) win.IntersectionObserver = IntersectionObserver;
  vm.runInNewContext(source, {window: win});
  function flush() {
    let turns = 0;
    while (timers.size) {
      assert(++turns < 8, 'An event must settle without creating recurring work.');
      for (const [id, fn] of [...timers]) { timers.delete(id); fn(); }
    }
  }
  function visible() { flush(); io?.emit(); flush(); }
  function preference(name, value) {
    root.setAttribute(name, value);
    notify({type: 'attributes', target: root, attributeName: name});
  }
  const marked = () => doc.querySelectorAll('[' + marker + '="true"]');
  const byId = id => doc.querySelector('#' + id);
  function stopped(label) {
    assert.equal(root.hasAttribute('data-ambient-running'), false, label);
    assert.equal(marked().length, 0, label + ': stale active paint');
    assert.equal(io?.observed.size || 0, 0, label + ': stale intersections');
    assert.equal(observers.filter(observer => observer.target === doc.body).length, 0, label + ': subtree work');
    assert.equal(timers.size, 0, label + ': pending work');
  }
  return {doc, host, root, win, quiet, coarse, connection, timers, observers, queries, io, flush, visible, preference, marked, byId, notify, stopped, reads: () => computedReads};
}

{
  const f = fixture('<header class="chronicle-ledger" id="heading">内政</header>' +
    Array.from({length: 90}, (_, i) => '<button id="control-' + i + '">命令</button>').join('') +
    Array.from({length: 45}, (_, i) => '<section class="panel" id="card-' + i + '">施設</section>').join(''));
  f.visible();
  assert.equal(f.marked().length, 8, 'Desktop composites at most eight panel backgrounds.');
  assert(f.byId('heading').hasAttribute(marker), 'Major shell should remain animated.');
  assert(!f.marked().some(el => el.localName === 'button'), 'Controls never receive continuous animation.');
  assert(![...f.io.observed].some(el => el.localName === 'button'), 'Controls do not occupy intersection observers.');
  assert(f.marked().some(el => el.classList.contains('panel')), 'The shell and UI panel backgrounds both participate.');
  const before = new Set(f.marked()), leaving = f.byId('card-0');
  f.io.emit([leaving], false); f.flush();
  assert.equal(leaving.hasAttribute(marker), false);
  assert.equal(f.marked().length, 8);
  assert(f.marked().some(el => !before.has(el)), 'Offscreen work must yield its slot.');
  f.coarse.matches = true; f.coarse.fire('change'); f.flush();
  assert.equal(f.marked().length, 4, 'Touch input composites at most four panel backgrounds.');
  const hidden = f.marked().find(el => el.classList.contains('panel'));
  hidden.setAttribute('hidden', ''); f.flush();
  assert.equal(hidden.hasAttribute(marker), false);
  assert.equal(f.marked().length, 4, 'A hidden panel releases its slot.');
  const reads = f.reads(); f.flush(); f.flush();
  assert.equal(f.reads(), reads, 'Idle time must not reread styles.');
  f.win.SengokuAmbientMotion.destroy(); f.stopped('destroy');
}

{
  const f = fixture('<input id="draft" value="編集中の文章"><button id="ok">進む</button><section class="panel" id="readable-panel">内政</section><header class="modal-header">設定</header>' +
    '<button id="disabled" disabled>待機</button><button id="aria-disabled" aria-disabled="true">待機</button>' +
    '<button id="busy" aria-busy="true">準備中</button><section hidden><section class="panel" id="hidden">隠す</section></section>' +
    '<section inert><section class="panel" id="inert">隠す</section></section><section aria-hidden="true"><section class="panel" id="aria-hidden">隠す</section></section>' +
    '<dialog><section class="panel" id="closed-dialog">隠す</section></dialog><button id="marker" class="sg-map-marker">城</button>' +
    '<button id="hotspot" class="hotspot"><span role="button" id="hotspot-child">施設</span></button>' +
    '<button id="handle" data-layout-handle>配置</button><svg><g id="svg" role="button"></g></svg>' +
    '<section class="panel" id="paint-hidden">見えない</section><span id="clock">12:00</span>');
  f.byId('paint-hidden').paintHidden = true;
  const draft = f.byId('draft'); draft.focus(); draft.value = '入力途中を保つ';
  f.visible();
  for (const id of ['disabled','aria-disabled','busy','hidden','inert','aria-hidden','closed-dialog','marker','hotspot','hotspot-child','handle','svg','paint-hidden']) {
    assert.equal(f.byId(id).hasAttribute(marker), false, id + ' must not animate');
  }
  assert.equal(f.marked().length, 2);
  const stage = f.doc.querySelector('.ambient-atmosphere');
  assert.equal(stage.getAttribute('aria-hidden'), 'true'); assert.equal(stage.inert, true);
  assert.equal(stage.hasAttribute(marker), false);
  assert.equal(stage.querySelectorAll('.ambient-packet').length, 3, 'One bounded set of packets belongs to the isolated stage.');
  assert.strictEqual(f.doc.activeElement, draft); assert.equal(draft.value, '入力途中を保つ');
  const clock = f.byId('clock'), oldText = clock.firstChild, newText = f.doc.createTextNode('12:01');
  clock.replaceChildren(newText);
  f.notify({type: 'childList', target: clock, addedNodes: [newText], removedNodes: [oldText]});
  assert.equal(f.timers.size, 0, 'A text-only clock refresh must schedule no scan.');
  f.notify({type: 'characterData', target: newText});
  assert.equal(f.timers.size, 0);
  const added = f.doc.createElement('section'); added.className = 'panel'; added.id = 'added'; f.host.append(added);
  f.notify({type: 'childList', target: f.host, addedNodes: [added], removedNodes: []});
  f.visible(); assert(added.hasAttribute(marker));
  added.remove();
  f.notify({type: 'childList', target: f.host, addedNodes: [], removedNodes: [added]}); f.flush();
  assert.equal(added.hasAttribute(marker), false); assert.equal(f.io.observed.has(added), false);
  for (const [label, pause, resume] of [
    ['hidden tab', () => { f.doc.hidden = true; f.doc.fire('visibilitychange'); }, () => { f.doc.hidden = false; f.doc.fire('visibilitychange'); }],
    ['quiet setting', () => f.preference('data-presentation-motion', 'quiet'), () => f.preference('data-presentation-motion', 'standard')],
    ['low decoration', () => f.preference('data-cyber-fx', 'low'), () => f.preference('data-cyber-fx', 'full')],
    ['system accessibility', () => { f.quiet.matches = true; f.quiet.fire('change'); }, () => { f.quiet.matches = false; f.quiet.fire('change'); }],
    ['data saver', () => { f.connection.saveData = true; f.connection.fire('change'); }, () => { f.connection.saveData = false; f.connection.fire('change'); }],
    ['page cache', () => f.win.fire('pagehide'), () => f.win.fire('pageshow')]
  ]) {
    pause(); f.stopped(label); resume(); f.visible();
    assert.equal(f.root.getAttribute('data-ambient-running'), 'true', label + ': resume');
    assert.equal(f.marked().length, 2, label + ': visible surfaces resume');
    assert.equal(f.doc.querySelectorAll('.ambient-atmosphere').length, 1, label + ': reuse one stage');
    assert.equal(f.doc.querySelectorAll('.ambient-packet').length, 3, label + ': do not duplicate animated packets');
    assert.strictEqual(f.doc.activeElement, draft); assert.equal(draft.value, '入力途中を保つ');
  }
  assert(f.queries.some(query => query.includes('prefers-reduced-motion') && query.includes('forced-colors') && query.includes('prefers-contrast')));
  f.win.SengokuAmbientMotion.destroy(); f.stopped('destroy');
  assert.equal(f.doc.querySelector('.ambient-atmosphere'), null);
  assert(f.observers.every(observer => !observer.target));
  assert.equal(f.doc.listenerCount() + f.win.listenerCount() + f.quiet.listenerCount() + f.coarse.listenerCount() + f.connection.listenerCount(), 0);
  f.io.emit(); f.win.SengokuAmbientMotion.refresh(); f.win.SengokuAmbientMotion.destroy();
  f.stopped('late callbacks after destroy');
}

{
  const f = fixture('<section class="panel" id="underlying">背面</section><dialog open id="front"><header class="modal-header" id="front-panel"><button id="front-button">操作</button></header></dialog><dialog open id="other"><header class="modal-header" id="other-panel"><button id="other-button">別画面</button></header></dialog>');
  f.byId('front-button').focus(); f.visible();
  assert(f.byId('front-panel').hasAttribute(marker));
  assert.equal(f.byId('underlying').hasAttribute(marker), false);
  assert.equal(f.byId('other-panel').hasAttribute(marker), false, 'The focused dialog has priority over DOM order.');
  f.byId('front').open = false; f.byId('other-button').focus(); f.visible();
  assert(f.byId('other-panel').hasAttribute(marker));
  assert.equal(f.byId('front-panel').hasAttribute(marker), false);
  f.win.SengokuAmbientMotion.destroy();
}

{
  const f = fixture('<section id="list">' + Array.from({length: 960}, (_, i) => '<button id="control-' + i + '">命令</button>').join('') + Array.from({length: 80}, (_, i) => '<section class="panel" id="large-' + i + '">施設</section>').join('') + '</section>');
  f.flush();
  assert.equal(f.io.observed.size, 80, 'A long control list adds no observer or animation work.');
  const controls = [f.byId('large-0'), f.byId('large-1'), f.byId('large-2')];
  f.io.emit(controls); f.flush();
  f.doc.ambientCandidateChecks = 0;
  f.io.emit([controls[0]], false); f.flush();
  assert(f.doc.ambientCandidateChecks <= 2, 'Changing one intersection only rechecks the 2 visible panels, not the retained list.');
  assert.equal(f.marked().length, 2);
  f.io.emit(controls.slice(1));
  assert.equal(f.timers.size, 0, 'Repeated unchanged intersections do not schedule work.');
  f.doc.ambientCandidateChecks = 0;
  f.byId('control-0').classList.add('active');
  f.byId('control-1').disabled = true;
  f.byId('list').classList.add('art-ready');
  assert.equal(f.timers.size, 0, 'Decoded panel artwork must not traverse the retained list.');
  assert.equal(f.doc.ambientCandidateChecks, 0);
  f.byId('list').setAttribute('hidden', ''); f.flush();
  assert.equal(f.marked().length, 0, 'Ancestor visibility still pauses all affected candidates.');
  f.byId('list').removeAttribute('hidden'); f.flush();
  assert.equal(f.marked().length, 2);
  f.doc.ambientCandidateChecks = 0;
  f.io.emit(); f.flush();
  assert.equal(f.marked().length, 8);
  assert.equal(f.doc.ambientCandidateChecks, 8, '80 visible panels validate only the 8 admitted surfaces.');
  f.doc.ambientCandidateChecks = 0;
  f.coarse.matches = true; f.coarse.fire('change'); f.flush();
  assert.equal(f.marked().length, 4);
  assert.equal(f.doc.ambientCandidateChecks, 4, 'Touch input needs only 4 candidate validations in the same dense scene.');
  f.win.SengokuAmbientMotion.destroy();
}

{
  const f = fixture('<section id="container"><section class="panel" id="candidate">施設</section></section><section id="late">後から追加</section>');
  f.visible();
  const container = f.byId('container'), control = f.byId('candidate'), late = f.byId('late');
  container.classList.add('hotspot'); f.flush();
  assert.equal(control.hasAttribute(marker), false, 'Adding an exclusion to an ancestor releases descendant work.');
  assert.equal(f.io.observed.has(control), false);
  container.classList.remove('hotspot'); f.visible();
  assert(control.hasAttribute(marker), 'Removing an exclusion restores descendant admission.');
  late.classList.add('panel'); f.visible();
  assert(late.hasAttribute(marker), 'A new panel class is registered without a subtree rescan.');
  late.setAttribute('role','separator'); f.flush();
  assert.equal(late.hasAttribute(marker), false);
  f.win.SengokuAmbientMotion.destroy();
}

{
  const f = fixture('<section class="panel" id="outer"><section class="panel" id="inner">施設</section></section>');
  f.flush();
  const outer = f.byId('outer'), inner = f.byId('inner');
  // Intersection entries are not guaranteed to arrive in DOM order.
  f.io.emit([inner, outer]); f.flush();
  assert.equal(f.marked().length, 1, 'A child reported before its parent still gets only one nested background layer.');
  assert(inner.hasAttribute(marker), 'The first eligible panel keeps its layer.');
  assert.equal(outer.hasAttribute(marker), false);
  f.io.emit([inner], false); f.flush();
  assert.equal(f.marked().length, 1, 'The ancestor can use the released background slot.');
  assert(outer.hasAttribute(marker));
  f.io.emit([inner]); f.flush();
  assert.equal(f.marked().length, 1, 'An already visible ancestor also excludes its child.');
  assert(outer.hasAttribute(marker));
  f.win.SengokuAmbientMotion.destroy();
}

{
  const f = fixture('<button>旧ブラウザー</button>', {intersection: false});
  assert.equal(f.root.getAttribute('data-ambient-running'), 'true');
  assert.equal(f.marked().length, 0, 'Without IO, retain only the decorative atmosphere.');
  assert.equal(f.timers.size, 0, 'No fallback geometry polling.');
  f.win.SengokuAmbientMotion.destroy(); f.stopped('fallback destroy');
}

{
  const f = fixture('<header class="site-header" id="public-header">戦国VS</header><section class="folio-hero" id="public-hero"><button>遊ぶ</button></section>' +
    Array.from({length: 16}, (_, i) => '<section class="article-section" id="article-' + i + '">遊び方</section>').join('') +
    '<footer class="site-footer">公式案内</footer>');
  f.visible();
  assert.equal(f.marked().length, 8, 'Public pages use the same bounded budget as the game.');
  assert(f.byId('public-header').hasAttribute(marker));
  assert(f.byId('public-hero').hasAttribute(marker));
  f.io.emit([f.byId('article-0')], false); f.flush();
  assert.equal(f.byId('article-0').hasAttribute(marker), false, 'Reading past a public article stops its animation.');
  f.quiet.matches = true; f.quiet.fire('change'); f.stopped('public reduced motion');
  f.win.SengokuAmbientMotion.destroy();
}

{
  const f = fixture('<header class="chronicle-ledger" id="ledger">資産</header><section class="town-panel" id="town">' +
    Array.from({length:64}, (_, i) => '<button id="facility-' + i + '"><span class="facility-radar" id="radar-' + i + '"><span class="facility-radar-sweep"></span></span></button>').join('') + '</section>');
  f.visible();
  assert.equal(f.marked().length, 8, 'Radars and inlays share one desktop budget.');
  assert.equal(f.marked().filter(el => el.classList.contains('facility-radar')).length, 7, 'Only admitted radar spans move, even in a 64-facility view.');
  assert(!f.marked().some(el => el.localName === 'button'), 'An interactive facility button never becomes an animation layer.');
  assert(!f.byId('town').hasAttribute(marker), 'Visible radars have priority over their enclosing panel inlay.');
  f.coarse.matches = true; f.coarse.fire('change'); f.flush();
  assert.equal(f.marked().length, 4, 'Touch devices keep the combined budget of four.');
  assert.equal(f.marked().filter(el => el.classList.contains('facility-radar')).length, 3);
  f.io.emit([f.byId('radar-0')], false); f.flush();
  assert(!f.byId('radar-0').hasAttribute(marker), 'Scrolling a radar out of view removes its sweep eligibility.');
  const extra = f.doc.createElement('span'); extra.className = 'facility-radar'; f.byId('facility-0').append(extra);
  f.notify({type:'childList',target:f.byId('facility-0'),addedNodes:[extra],removedNodes:[]}); f.visible();
  assert(f.io.observed.has(extra), 'A radar added inside a retained button is observed without admitting its control.');
  f.quiet.matches = true; f.quiet.fire('change'); f.stopped('radar reduced motion');
  f.win.SengokuAmbientMotion.destroy();
}

// The requested network runs continuously, but the full-page pattern stays
// stationary. Only a bounded aurora, small packets and admitted inlays animate; their
// keyframes must contain compositor-only properties. Verify emitted CSS so
// paint-heavy changes cannot slip into the packaged stylesheet.
const sheet = fs.readFileSync(require.resolve('../ambient-motion.css'), 'utf8');
const {code, warnings} = transformSync(sheet, {loader: 'css', minifyWhitespace: true});
assert.deepEqual(warnings, []);
const scopes = [], decorated = [], animated = [], frames = [], rules = [];
for (const [, body, delimiter] of code.matchAll(/([^{}]*)([{}])/g)) {
  if (delimiter === '{') { scopes.push(body.trim()); continue; }
  const selector = scopes.at(-1) || '', parents = scopes.slice(0, -1).join(' ');
  if (parents.includes('@keyframes')) {
    const properties = [...body.matchAll(/(?:^|;)([\w-]+):/g)].map(match => match[1]);
    assert(properties.length, selector + ': expected animation declarations');
    assert(properties.every(property => ['transform', 'opacity'].includes(property)), 'Only transform and opacity may vary: ' + properties.join(', '));
    frames.push(selector);
  } else {
    rules.push({selector, body});
    const background = /(?:^|;)background:/.test(body);
    const animation = /(?:^|;)animation(?:-[\w-]+)?:/.test(body);
    if (background || animation) {
      for (const preference of ['prefers-reduced-motion:no-preference', 'forced-colors:none', 'prefers-contrast:no-preference']) assert(parents.includes(preference), selector + ' must honor ' + preference);
      assert(selector.includes('data-ambient-running=true'), selector + ': lifecycle gate');
    }
    if (background) {
      assert(selector.includes('::') || selector.includes('.ambient-packet'), 'Network decoration stays separate from interactive content.');
      if (!selector.includes('.ambient-atmosphere') && !selector.includes('.ambient-packet')) assert(selector.includes('data-ambient-visible=true'), 'Panel backgrounds require intersection admission.');
      decorated.push(selector);
    }
    if (animation) {
      assert(!/\.ambient-atmosphere(?:::before)?$/.test(selector), 'The full-screen stage and its tile must remain stationary.');
      assert(selector.endsWith('.ambient-atmosphere::after') || selector.includes('.ambient-packet') || (selector.includes('data-ambient-visible=true') && selector.includes('::after')), 'Only the bounded aurora, packets or admitted inlays animate.');
      animated.push(selector);
    }
  }
  scopes.pop();
}
assert(frames.length >= 6 && animated.length >= 3, 'Continuous animation remains present.');
assert.equal(decorated.filter(selector => selector.endsWith('.ambient-atmosphere::before')).length, 1, 'One stationary atmospheric pattern.');
assert.equal(decorated.filter(selector => selector.endsWith('.ambient-atmosphere::after')).length, 1, 'One bounded aurora, shared by every screen.');
const aurora = rules.find(rule => rule.selector.endsWith('.ambient-atmosphere::after') && rule.body.includes('background:'));
assert(aurora.body.includes('width:min(480px,') && aurora.body.includes('height:min(480px,'), 'The aurora never becomes a page-sized animation.');
assert(aurora.body.includes('contain:strict') && aurora.body.includes('pointer-events:none'), 'The glow cannot affect input or layout.');
assert(rules.some(rule => rule.selector.endsWith('.ambient-atmosphere::after') && rule.body.includes('width:min(280px,') && rule.body.includes('height:min(280px,')), 'Touch devices use a smaller light field.');
const inlay = rules.find(rule => rule.selector.includes('data-ambient-visible=true') && rule.body.includes('background:'));
assert(inlay.body.includes('width:min(160px,') && inlay.body.includes('height:min(96px,'), 'Animated inlays have hard compositor bounds.');
assert(inlay.body.includes('contain:strict') && inlay.body.includes('pointer-events:none'));
assert(inlay.selector.includes(':not(.facility-radar)'), 'A radar gets its own sweep, never an extra decorative inlay.');
const packet = rules.find(rule => /\.ambient-packet$/.test(rule.selector));
assert(packet.body.includes('width:2px') && packet.body.includes('height:72px'), 'Vertical packets remain narrow.');
const north = rules.find(rule => /\.ambient-packet-north$/.test(rule.selector) && rule.body.includes('background:'));
assert(north.body.includes('width:84px') && north.body.includes('height:2px'), 'Horizontal packet remains narrow.');
assert(!/(?:^|[;{])(?:filter|backdrop-filter):/.test(code), 'Ambient layers introduce no blur or filter work.');
const radarSheet = fs.readFileSync(require.resolve('../facility-radar.css'), 'utf8');
assert.match(radarSheet, /\.facility-radar\[data-ambient-visible="true"\] \.facility-radar-sweep/, 'The sweep requires individual viewport admission.');
console.log('PASS continuous bounded network animation, compositor-only keyframes, 8 desktop / 4 touch shared inlay-and-radar budget, game and public pages, lifecycle pauses, observer/timer cleanup, no polling and focus/input continuity.');
