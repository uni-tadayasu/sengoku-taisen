'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');

async function testEntry() {
  const {doc, host} = setup();
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  host.innerHTML = html.slice(html.indexOf('<a href="#launch-enter"'), html.indexOf('<noscript>'));
  doc.getElementById = id => doc.querySelector('#' + id);
  doc.readyState = 'complete';
  doc.body.classList.add('at-title');
  doc.body.classList.toggle = (name, enabled) => enabled ? doc.body.classList.add(name) : doc.body.classList.remove(name);
  const steps = [];
  const music = [];
  const waiting = [];
  let savedState = null;
  let roles = {};
  const win = {
    SENGOKU_AT_TITLE: true,
    SENGOKU_DATA: { castles: [{id:'kiyosu', name:'清洲城'}, {id:'muromachi_dono', name:'室町殿'}] },
    SengokuBridge: {hasStarted: () => Boolean(savedState), getState: () => savedState, getRoleAccess: () => roles, renderGameplay() { assert.equal(win.SENGOKU_AT_TITLE, false); steps.push('draw'); }, openStartSelection() { steps.push('select'); }, startMusic() { music.push(['start',win.SENGOKU_AT_TITLE]); }, syncMusic() { music.push(['sync',win.SENGOKU_AT_TITLE]); }},
    SengokuArt: {decorate() {}, readyCurrent: () => new Promise(resolve => waiting.push(resolve))}
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'boot.js'), 'utf8'), {
    window: win, document: doc, requestAnimationFrame: cb => cb(), setTimeout, clearTimeout, performance
  });
  const skip = doc.getElementById('game-skip-link');
  const status = doc.getElementById('art-load-status');
  const loading = doc.getElementById('game-loading');
  loading.showModal = () => { loading.open = true; };
  loading.close = () => { loading.open = false; };
  const firstRequest = win.SengokuLoading.begin('処理中');
  const secondRequest = win.SengokuLoading.begin('別の処理中');
  assert.equal(loading.open, true);
  win.SengokuLoading.end(firstRequest);
  assert.equal(loading.open, true, 'Another pending request must retain the loading guard');
  win.SengokuLoading.end(secondRequest);
  assert.equal(loading.open, false, 'Completed requests must release controls without an artificial minimum wait');
  assert.equal(loading.hidden, true);
  assert.deepEqual(steps, [], 'opening the title must not start gameplay painting');
  assert.deepEqual(music,[['start',true]],'boot requests initial title playback once');
  doc.querySelector('.edition-print').dispatchEvent({type:'click'});
  assert.deepEqual(steps, [], 'touching title artwork must not accidentally enter the game');
  assert.equal(doc.getElementById('title-resume').hidden, true, 'new players do not see a continuation claim');
  win.SengokuTitle.enter();
  win.SengokuTitle.enter();
  assert.deepEqual(steps, ['draw', 'select'], 'paint once, then open the start selection');
  assert.deepEqual(music,[['start',true],['sync',false]],'entry reports the changed title flag once');
  assert.equal(doc.activeElement.id, 'main');
  assert.equal(skip.getAttribute('href'), '#main');
  assert.equal(loading.hidden, true, 'Optional art must not open a blocking dialog');
  await Promise.resolve();
  assert.equal(waiting.length, 1, 'Selection opened even though the artwork is pending');
  const nextView = win.SengokuLoading.ready();
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 440));
  assert.equal(status.hidden, false);
  waiting[0]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(status.hidden, false, 'An old view must not end the current view’s status');
  savedState = {clan:'織田家',home:'kiyosu',officers:['a','b','c'],gameOver:false};
  win.SengokuTitle.home();
  assert.deepEqual(music.at(-1),['sync',true],'returning home reports the title state to the existing player');
  assert.equal(skip.getAttribute('href'), '#launch-enter');
  assert.equal(status.hidden, true);
  assert.equal(doc.activeElement.id, 'launch-enter');
  assert.equal(doc.getElementById('title-resume').hidden, false);
  assert.equal(doc.getElementById('title-resume-name').textContent, '織田家 · 清洲城');
  assert.match(doc.getElementById('title-resume-detail').textContent, /家臣 3名/);
  savedState.gameOver = true;
  win.SengokuTitle.home();
  assert.match(doc.getElementById('title-resume-detail').textContent, /再起/);
  const titleName = doc.getElementById('title-resume-name');
  const titleDetail = doc.getElementById('title-resume-detail');
  const focused = doc.activeElement;
  savedState.gameOver = false;
  roles = {pending:true, isSecondaryOperator:true};
  const unverified = JSON.stringify(savedState);
  win.SengokuTitle.refresh();
  assert.match(titleName.textContent, /確認中/);
  assert.doesNotMatch(titleName.textContent, /織田家|清洲城|天皇家|室町殿/,
    'pending authority must not show either a demoted fallback or an unverified appointment');
  assert.equal(JSON.stringify(savedState), unverified, 'title presentation never repairs or rewrites a campaign');
  savedState.home = 'muromachi_dono';
  roles = {pending:false, isSecondaryOperator:true};
  const confirmed = JSON.stringify(savedState);
  win.SengokuTitle.refresh();
  assert.equal(titleName.textContent, '天皇家 · 室町殿');
  assert.match(titleDetail.textContent, /家臣 3名/);
  assert.equal(JSON.stringify(savedState), confirmed);
  assert.equal(savedState.clan, '織田家', 'the internal campaign clan remains its ownership key');
  assert.equal(doc.activeElement, focused, 'an asynchronous identity refresh must not steal focus');
  assert.equal(win.SENGOKU_AT_TITLE, true);
  assert.deepEqual(steps, ['draw', 'select'], 'identity refresh must not navigate or paint gameplay');
  roles = {pending:false, isSecondaryOperator:false};
  savedState.home = 'kiyosu';
  win.SengokuTitle.refresh();
  assert.equal(titleName.textContent, '織田家 · 清洲城', 'a confirmed dismissal removes the appointed identity');
  roles = {pending:false, isSecondaryOperator:'true'};
  win.SengokuTitle.refresh();
  assert.equal(titleName.textContent, '織田家 · 清洲城', 'truthy strings do not count as confirmed appointments');
  waiting[1]();
  await nextView;
  assert.equal(status.hidden, true);
  win.SengokuTitle.enter();
  assert.deepEqual(steps, ['draw', 'select', 'draw', 'select']);
  assert.deepEqual(music,[['start',true],['sync',false],['sync',true],['sync',true],['sync',false]],'title navigation synchronizes selection without rerunning startup');
  roles = {pending:true};
  win.SengokuTitle.refresh();
  assert.equal(titleName.textContent, '織田家 · 清洲城', 'the title refresh hook is inert while gameplay is open');
  await Promise.resolve();waiting.at(-1)();
  console.log('PASS title entry, pending/confirmed/revoked upper-emperor identity, audio startup/scene wiring, skip targets and stale-artwork handling.');
}
testEntry().catch(error => {console.error(error);process.exitCode = 1;});
