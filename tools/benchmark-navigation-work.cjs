'use strict';

// Measures actual navigation handlers with the existing DOM fixture. These are
// specific JavaScript workloads, not a network, GPU or whole-page speed score.
// Usage: node tools/benchmark-navigation-work.cjs [baseline-commit-sha]
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');
const {fixture} = require('../tests/test-navigation-ui.cjs');
const root = path.join(__dirname, '..');
const baselineRef = process.argv[2] || '687dd657b4ece7728f33610e26f877923112cc26';
if (!/^[a-f0-9]{7,40}$/i.test(baselineRef)) throw Error('Pass a known baseline commit SHA.');

function load(source) {
  const context = vm.createContext({module: {exports: {}}, console, __normalizations: 0});
  vm.runInContext('const originalNormalize=String.prototype.normalize; String.prototype.normalize=function(...args){ __normalizations++; return originalNormalize.apply(this,args); };', context);
  vm.runInContext(source, context);
  return {api: context.module.exports, context};
}

function measure(source) {
  const {api, context} = load(source), ui = fixture({navigationFactory: api.createNavigationUI, observed: true});
  let catalogScans = 0;
  const query = ui.nav.querySelectorAll.bind(ui.nav);
  ui.nav.querySelectorAll = selector => { if (selector === 'button') catalogScans++; return query(selector); };
  const command = ui.doc.createElement('button'); command.setAttribute('data-action', 'train-character'); ui.main.append(command);
  let began = performance.now();
  for (let i = 0; i < 1000; i++) command.click();
  ui.drain();
  const gameplayClicks = {operations: 1000, catalogScans, milliseconds: +(performance.now() - began).toFixed(3)};
  assert.equal(ui.calls.length, 1000, 'The existing gameplay handler still receives every command.');
  const observer = ui.mutationObservers.find(row => row.targets.some(target => target.target === ui.nav));
  const sourceButton = ui.nav.querySelector('[data-view="army"]');
  catalogScans = 0; began = performance.now();
  for (let i = 0; i < 120; i++) {
    observer.deliver([{type: 'attributes', target: sourceButton, attributeName: 'class', oldValue: sourceButton.getAttribute('class')}]);
    ui.drain();
  }
  const unchangedMenuUpdates = {operations: 120, catalogScans, milliseconds: +(performance.now() - began).toFixed(3)};
  const entries = ui.api.getEntries(), queries = ['武', '武将', '育成', '城', '城下', '城下町', '派遣', '移動', '帰還', '保存', 'セーブ', '軍師', 'ＡＩ', '防衛', '修復', '任務', '報酬', '共通', 'ふしん', 'ﾁｬｯﾄ'];
  context.__normalizations = 0; began = performance.now();
  const resultKeys = [];
  for (let i = 0; i < 60; i++) resultKeys.push(Array.from(api.filterEntries(entries, queries[i % queries.length]), entry => entry.key));
  const menuSearch = {operations: 60, entries: entries.length, unicodeNormalizations: context.__normalizations, milliseconds: +(performance.now() - began).toFixed(3)};
  ui.api.destroy();
  return {gameplayClicks, unchangedMenuUpdates, menuSearch, resultKeys};
}

const before = measure(execFileSync('git', ['show', baselineRef + ':navigation-ui.js'], {cwd: root, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024}));
const after = measure(fs.readFileSync(path.join(root, 'navigation-ui.js'), 'utf8'));
assert.deepEqual(after.resultKeys, before.resultKeys, 'Search destinations and ordering remain identical.');
delete before.resultKeys; delete after.resultKeys;
const reduction = (prior, next) => prior ? +((1 - next / prior) * 100).toFixed(2) : 0;
console.log(JSON.stringify({
  baselineRef,
  scope: 'Deterministic navigation DOM fixture; no network, GPU, save, or whole-site speed measurement.',
  before,
  after,
  reductionPercent: {
    gameplayMenuCatalogScans: reduction(before.gameplayClicks.catalogScans, after.gameplayClicks.catalogScans),
    unchangedMenuCatalogScans: reduction(before.unchangedMenuUpdates.catalogScans, after.unchangedMenuUpdates.catalogScans),
    searchUnicodeNormalizations: reduction(before.menuSearch.unicodeNormalizations, after.menuSearch.unicodeNormalizations)
  }
}, null, 2));
