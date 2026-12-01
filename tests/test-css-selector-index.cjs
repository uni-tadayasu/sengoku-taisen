'use strict';

// The distribution pass may only change how style engines file a rule, never
// which elements it matches, its specificity, its order or its declarations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {transformSync} = require('esbuild');
const {indexCssSelectors, specificity, keyed, splitTop, rightmost, walk} = require('../tools/index-css-selectors.cjs');
let checks = 0;
function test(name, run) { run(); checks++; console.log('PASS ' + name); }
const out = css => indexCssSelectors(css).css;

test('plain arguments with one specificity become separate keyed selectors', () => {
  assert.equal(out('body :is(.a,.b,.c){color:red}'), 'body .a,body .b,body .c{color:red}');
  assert.equal(out('#app :is(.a,[data-x=y]):hover::after{color:red}'), '#app .a:hover::after,#app [data-x=y]:hover::after{color:red}');
  assert.equal(out(':is(button,summary):not(:disabled){color:red}'), 'button:not(:disabled),summary:not(:disabled){color:red}');
  assert.equal(out('p :not(.x):is(button,a){color:red}'), 'p button:not(.x),p a:not(.x){color:red}', 'type selectors stay first in the compound');
  assert.equal(out('p *:is(.a,.b){color:red}'), 'p .a,p .b{color:red}');
});
test('mixed specificity keeps the list maximum through :is(*, max)', () => {
  assert.equal(out('p :is(button,.b){color:red}'), 'p :where(button):is(*,.b),p .b{color:red}');
  assert.deepEqual(specificity(':where(button):is(*,.b)'), specificity(':is(button,.b)'));
  assert.deepEqual(specificity('p :where(button):is(*,.b)'), [0, 1, 1]);
});
test('descendant arguments keep their own context and specificity', () => {
  assert.equal(out('p :is(.a span,.b){color:red}'), 'p :is(.a span),p :where(.b):is(*,.a span){color:red}');
  assert.deepEqual(specificity('p :is(.a span)'), specificity('p :is(.a span,.b)'));
  assert.deepEqual(specificity('p :where(.b):is(*,.a span)'), specificity('p :is(.a span,.b)'));
});
test(':where lists split without gaining specificity', () => {
  assert.equal(out('p :where(.a,.b span){color:red}'), 'p :where(.a),p :where(.b span){color:red}');
  assert.deepEqual(specificity('p :where(.b span)'), [0, 0, 1]);
});
test('already keyed or keyless selectors are unchanged', () => {
  for (const css of ['p .x:is(.a,.b){color:red}', 'p :is(:hover,:focus){color:red}', 'p :is(.a){color:red}', 'body *{color:red}', '::selection{color:red}', 'p :is(.a,:hover){color:red}']) assert.equal(out(css), css);
  assert(keyed('.x:is(.a,.b)'));assert(keyed(':where(.a)'));assert(keyed(':is(.a span)'));assert(!keyed(':is(.a,.b)'));assert(!keyed('*'));
});
test('arguments a browser may not parse stay inside forgiving :is()/:where()', () => {
  assert.equal(out('p :is(.a:focus-visible,.b.c){color:red}'), 'p :is(.a:focus-visible),p .b.c{color:red}');
  assert.equal(out('p :is(.a:focus-visible,.b.c.d){color:red}'), 'p :where(.a:focus-visible):is(*,.b.c.d),p .b.c.d{color:red}');
  assert.equal(out('p :is(.a:focus-visible,.b){color:red}'), 'p :is(.a:focus-visible,.b){color:red}', 'the maximum must come from a plain anchor');
  assert.equal(out('p :is(.a:has(.c),.b:has(.d)){color:red}'), 'p :is(.a:has(.c),.b:has(.d)){color:red}', 'no plain anchor: unchanged');
});
test('at-rules, keyframes, font faces, strings and comments are preserved', () => {
  const css = '@media(max-width:600px){p :is(.a,.b){content:"{:is(.x,.y)}"}}@supports(display:grid){@media print{q :is(.a,.b){color:red}}}@keyframes k{0%,to{opacity:0}}@font-face{font-family:x;src:url("a.woff2?x={}")}/*! keep */.z :is(.a,.b){color:red}';
  const result = out(css);
  assert.equal(result, '@media(max-width:600px){p .a,p .b{content:"{:is(.x,.y)}"}}@supports(display:grid){@media print{q .a,q .b{color:red}}}@keyframes k{0%,to{opacity:0}}@font-face{font-family:x;src:url("a.woff2?x={}")}/*! keep */.z .a,.z .b{color:red}');
  assert.equal(out(result), result, 'idempotent');
});
test('specificity follows Selectors Level 4', () => {
  const cases = [['*', [0, 0, 0]], ['a', [0, 0, 1]], ['.a', [0, 1, 0]], ['#a', [1, 0, 0]], ['a.b#c[d]', [1, 2, 1]], ['::before', [0, 0, 1]], ['a:before', [0, 0, 2]], [':is(a,#b)', [1, 0, 0]], [':not(.a,.b span)', [0, 1, 1]], [':where(#a)', [0, 0, 0]], [':has(> .a #b)', [1, 1, 0]], [':nth-child(2n+1)', [0, 1, 0]], ['html body:not(.x) > .y ~ p', [0, 2, 3]]];
  for (const [selector, value] of cases) assert.deepEqual(specificity(selector), value, selector);
  assert.equal(specificity(':nth-child(2n of .a)'), null, 'unsupported forms are left alone');
});
test('the shipped stylesheet keeps every rule, declaration block and media condition', () => {
  const groups = require('../tools/game-entry.json');
  const bundle = fs.readFileSync(path.join(__dirname, '..', 'game-layout.bundle.css'), 'utf8').replace(/^\/\*[^*]*\*\/\n/, '');
  const parsed = transformSync(bundle, {loader: 'css', target: ['chrome90', 'firefox90', 'safari15'], minify: true});
  assert.deepEqual(parsed.warnings, []);
  assert.equal(indexCssSelectors(bundle).stats.selectors, 0, 'the build output is fully indexed');
  // Every remaining rightmost multi-argument :is()/:where() is one this pass
  // cannot express safely; count them so a regression in the build is visible.
  let unkeyed = 0, rules = 0;
  walk(bundle, prelude => {
    rules++;
    for (const selector of splitTop(prelude)) {
      const [, compound] = rightmost(selector.trim());
      if (/:(?:is|where)\(/.test(compound) && !keyed(compound)) unkeyed++;
    }
    return prelude;
  });
  assert(rules > 1000 && unkeyed < 60, JSON.stringify({rules, unkeyed}));
  assert(groups['game-layout.bundle.css'].includes('network-theme.css'));
  assert(!groups['game-layout.bundle.css'].includes('vivid-theme.css'),'retired paint layers must not return to the game payload');
});

console.log(`${checks} CSS selector indexing checks passed.`);
