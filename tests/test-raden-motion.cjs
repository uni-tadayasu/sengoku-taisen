'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup, Node} = require('./helpers/dom-model.cjs');
const {transformSync} = require('esbuild');

// Exercise the actual lifecycle with controllable animation completions and
// MutationObserver delivery. The DOM fixture has no layout/animation engine.
const {doc, host: main} = setup();
const timers = new Map(), frames = new Map(), animations = [];
const geometryReads = new Map(), originalRect = Node.prototype.getBoundingClientRect;
Node.prototype.getBoundingClientRect = function () { geometryReads.set(this, (geometryReads.get(this) || 0) + 1); return originalRect.call(this); };
let handle = 0, mutation, styleReads = 0;
Object.defineProperties(Node.prototype, {
  className: {get() { return this.getAttribute('class') || ''; }, set(value) { this.setAttribute('class', value); }},
  children: {get() { return this.childNodes.filter(node => node.nodeType === 1); }},
  childElementCount: {get() { return this.children.length; }}
});
Node.prototype.animate = function (keyframes, options) { animations.push({node:this,keyframes,options});return {cancel() {}}; };
doc.documentElement = doc.createElement('html');
doc.readyState = 'complete';
doc.getElementById = id => doc.querySelector('#' + id);
doc.addEventListener = doc.body.addEventListener.bind(doc.body);
doc.removeEventListener = doc.body.removeEventListener.bind(doc.body);
main.id = 'main';
main.dataset.view = 'town';
main.innerHTML = '<header class="page-heading"><span class="chapter-symbol"></span></header><button>施設</button><div class="toolbar"><input id="facility-search"></div>';
const style = {display:'block', visibility:'visible', position:'static', transform:'none', opacity:'1', getPropertyValue:() => ''};
let mediaQuery;
const system = new EventTarget();
system.matches = false;
const connection = new EventTarget(); connection.saveData = false;
const win = Object.assign(new EventTarget(), {
  document:doc, navigator:{connection}, innerWidth:1024, innerHeight:768, getComputedStyle:() => { styleReads++; return style; }, matchMedia(query) { mediaQuery = query; return system; },
  requestAnimationFrame(fn) { frames.set(++handle, fn); return handle; }, cancelAnimationFrame:id => frames.delete(id),
  setTimeout(fn) { timers.set(++handle, fn); return handle; }, clearTimeout:id => timers.delete(id),
  MutationObserver:class { constructor(fn) { mutation = fn; } observe() {} disconnect() {} }
});
vm.runInNewContext(fs.readFileSync(require.resolve('../interaction-motion.js'), 'utf8'), {window:win});
function flush(queue) {
  for (const [id, fn] of [...queue]) { queue.delete(id); fn(); }
}
const heading = main.querySelector('header'), button = main.querySelector('button');
const waveCount = () => doc.querySelectorAll('.ui-motion-clip').length;
const click = () => button.dispatchEvent({type:'click', detail:0});
button.focus();
mutation(); flush(frames);
assert.equal(heading.hasAttribute('data-chronicle-entry'), false);
geometryReads.clear(); styleReads = 0;
main.dataset.view = 'map'; mutation(); flush(frames);
assert(heading.hasAttribute('data-chronicle-entry'));
assert.equal(geometryReads.get(main), 1, 'The view container is measured once.');
assert.equal(styleReads, 4, 'The container and its 3 visible children share one style read each.');
for (const node of [heading, main.querySelector('.toolbar')]) {
  assert.equal(geometryReads.get(node), 1, 'An entry fade reuses its visibility measurement.');
  const entry = animations.find(item => item.node === node);
  assert(entry, 'Visible headings and toolbars retain their entry fade');
  assert(entry.keyframes[0].opacity < entry.keyframes[1].opacity);
  for (const keyframe of entry.keyframes) assert.deepEqual(Object.keys(keyframe), ['opacity'], 'A sync captured during entry must never mistake moving content for a scroll-layout change');
}
flush(timers);
assert.equal(heading.hasAttribute('data-chronicle-entry'), false);
mutation(); assert.equal(frames.size, 0, 'Same view must not replay on a clock/DOM refresh');
for (let i = 0; i < 10; i++) click();
assert.equal(waveCount(), 6, 'Rapid activations reuse the bounded effect lifetime');
assert.equal(doc.querySelectorAll('.ui-motion-layer').length, 1);
assert.equal(doc.querySelectorAll('[data-raden-seal]').length, 0, 'Ordinary controls only use the stroke');
button.classList.add('hotspot'); click();
assert.equal(doc.querySelectorAll('.ui-motion-clip[data-raden-seal]').length, 1);
assert.equal(button.hasAttribute('data-raden-seal'), false, 'The protected facility target must never receive the seal overlay');
assert.equal(doc.querySelector('.ui-motion-layer').inert, true);
assert.strictEqual(doc.activeElement, button);
flush(timers);
assert.equal(doc.querySelector('.ui-motion-layer'), null);

assert.deepEqual(mediaQuery.split(',').map(part => part.trim()).sort(), ['(forced-colors: active)', '(prefers-contrast: more)', '(prefers-reduced-motion: reduce)']);
for (const setting of ['system', 'quiet']) {
  if (setting === 'system') system.matches = true;
  else doc.documentElement.setAttribute('data-presentation-motion', 'quiet');
  main.dataset.view = setting === 'system' ? 'army' : 'officers'; mutation(); flush(frames);
  click();
  assert.equal(heading.hasAttribute('data-chronicle-entry'), false, setting);
  assert.equal(waveCount(), 0, setting);
  system.matches = false;
}
doc.documentElement.setAttribute('data-presentation-motion', 'standard');
click(); assert.equal(waveCount(), 1);
win.dispatchEvent(new Event('sengoku-presentation-change'));
assert.equal(waveCount(), 0);
for (const setting of ['low', 'save-data', 'hidden']) {
  if (setting === 'low') doc.documentElement.setAttribute('data-cyber-fx', 'low');
  if (setting === 'save-data') connection.saveData = true;
  if (setting === 'hidden') doc.hidden = true;
  main.dataset.view = setting; mutation();
  assert.equal(frames.size, 0, setting + ': no background entry frame is queued');
  click(); assert.equal(waveCount(), 0, setting + ': no decorative wave is allocated');
  doc.documentElement.setAttribute('data-cyber-fx', 'full'); connection.saveData = false; doc.hidden = false;
}
click(); assert.equal(waveCount(), 1);
connection.saveData = true; connection.dispatchEvent(new Event('change'));
assert.equal(waveCount(), 0, 'Enabling Data Saver releases an existing decorative wave.');
connection.saveData = false;
const pointer = (type, x = 10) => button.dispatchEvent({type, button:0, pointerId:1, isPrimary:true, clientX:x, clientY:10});
geometryReads.clear();
pointer('pointerdown'); pointer('pointermove', 50); pointer('pointerup', 50);
assert.equal(geometryReads.get(button) || 0, 0, 'A cancelled scroll/drag gesture performs no release geometry read.');
assert.equal(waveCount(), 0);
pointer('pointerdown'); pointer('pointerup');
assert.equal(geometryReads.get(button), 1, 'A completed gesture shares its bounds with the ripple.');
assert.equal(waveCount(), 1);
button.dispatchEvent({type:'click', detail:1, clientX:10, clientY:10});
assert.equal(waveCount(), 1, 'The following click does not allocate a duplicate wave.');
win.SengokuMotion.destroy();
click(); assert.equal(waveCount(), 0);
console.log('PASS view entry and cleanup, one geometry/style read per visible entry, 10 rapid activations bounded to 6 clips, preserved focus, system/quiet/low/Data Saver suppression, cancelled gestures and duplicate click cleanup.');

const sheet = fs.readFileSync(require.resolve('../raden-motion.css'), 'utf8');
const {code, warnings} = transformSync(sheet, {loader:'css', minifyWhitespace:true});
assert.deepEqual(warnings, []);
// esbuild normalizes CSS whitespace and quotes. Retain rule ancestry when
// checking the three display preferences so an unrelated guarded block cannot
// accidentally satisfy a check for an unconditional animation elsewhere.
const scopes = [], activations = [];
for (const [, body, delimiter] of code.matchAll(/([^{}]*)([{}])/g)) {
  if (delimiter === '{') { scopes.push(body.trim()); continue; }
  if (/(?:^|;)animation:/.test(body)) {
    const selector = scopes.at(-1), media = scopes.slice(0,-1).join(' ');
    for (const preference of ['prefers-reduced-motion:no-preference','forced-colors:none','prefers-contrast:no-preference']) {
      assert(media.includes(preference), selector + ' must honor ' + preference);
    }
    let depth = 0, start = 0;
    for (let i = 0; i <= selector.length; i++) {
      if (selector[i] === '(') depth++;
      if (selector[i] === ')') depth--;
      if (depth === 0 && (selector[i] === ',' || i === selector.length)) {
        const branch = selector.slice(start, i).trim();
        assert(branch.startsWith('html[data-presentation-motion=standard][data-cyber-fx=full]'), branch);
        assert.match(branch,/body\.at-title #launch-screen|\[data-chronicle-entry\]|dialog\[open\]|\.ui-motion-clip/,'Unexpected idle animation on '+branch);
        start = i + 1;
      }
    }
    assert.doesNotMatch(body,/\binfinite\b/);
    if (selector.includes('::')) assert.match(body,/(?:^|;)pointer-events:none(?:;|$)/);
    activations.push(selector);
  }
  scopes.pop();
}
for (const trigger of ['body.at-title #launch-screen', '[data-chronicle-entry]', 'dialog[open]', '.ui-motion-clip::after', '.ui-motion-clip[data-raden-seal]::before']) {
  assert(activations.some(selector => selector.includes(trigger)), 'Missing effect for ' + trigger);
}
console.log('PASS bounded title, chapter, dialog and input CSS effects under system, contrast, quiet and low-decoration gates.');
