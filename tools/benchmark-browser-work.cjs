#!/usr/bin/env node
/* © KASAI SOLUTIONS — main-thread and compositor work of the real game page.
 *
 *   node tools/benchmark-browser-work.cjs --root . --root /path/to/baseline
 *
 * Each --root is a checkout served by a private local server. Requires
 * Playwright with Chromium (not a pinned dependency). The external API is never
 * contacted: the shared world clock is answered locally and every other API
 * request fails, so the game starts a device-only campaign with an in-memory
 * save. Results are Chromium trace/metric durations on this machine, not
 * device FPS or a game-wide speed factor.
 */
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium, devices} = require('playwright');

const args = process.argv.slice(2);
const roots = args.flatMap((arg, i) => arg === '--root' ? [path.resolve(args[i + 1])] : []);
const rounds = Number(args[args.indexOf('--rounds') + 1]) || 3;
if (!roots.length) { console.error('Usage: node tools/benchmark-browser-work.cjs --root <checkout> [--root <baseline>] [--rounds 3]'); process.exit(2); }

const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.xml': 'application/xml', '.txt': 'text/plain'};
function serve(root) {
  const server = http.createServer((request, response) => {
    let name = decodeURIComponent(new URL(request.url, 'http://local').pathname);
    if (name.endsWith('/')) name += 'index.html';
    const file = path.join(root, name);
    if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
    fs.readFile(file, (error, body) => {
      if (error) { response.writeHead(404); response.end(); return; }
      response.writeHead(200, {'content-type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache'});
      response.end(body);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, url: 'http://127.0.0.1:' + server.address().port})));
}
function apiHost(root) {
  const config = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
  return new URL(/SENGOKU_API_BASE\s*=\s*'([^']+)'/.exec(config)[1]).host;
}
async function prepare(context, root) {
  const started = Date.now(), host = apiHost(root).replace(/\./g, '\\.');
  await context.route(new RegExp('^https://' + host + '/'), route => {
    const {pathname} = new URL(route.request().url());
    const headers = {'access-control-allow-origin': '*'};
    if (pathname === '/api/v1/world-clock') return route.fulfill({status: 200, contentType: 'application/json', headers, body: JSON.stringify({ok: true, clock: {id: 'benchmark-world', elapsedMs: 3600000 + Date.now() - started, running: true, speed: 1, revision: 1, serverTime: new Date().toISOString()}})});
    return route.fulfill({status: 503, contentType: 'application/json', headers, body: '{"ok":false,"error":{"code":"offline","message":"benchmark"}}'});
  });
}
async function enterGame(page) {
  await page.waitForFunction(() => !document.querySelector('#launch-enter').disabled, null, {timeout: 30000});
  await page.click('#launch-enter');
  await page.click('#modal[open] [data-action="choose-residency-mode"][data-id="local"]');
  await page.waitForFunction(() => document.querySelectorAll('#new-start-castle option:not([disabled])').length > 0);
  const castle = await page.evaluate(() => { const values = [...document.querySelectorAll('#new-start-castle option:not([disabled])')].map(option => option.value); return values.includes('kasugayama') ? 'kasugayama' : values[0]; });
  await page.selectOption('#new-start-castle', castle);
  await page.waitForFunction(() => document.querySelector('[data-action="start-new"]')?.disabled === false, null, {timeout: 20000});
  await page.click('[data-action="start-new"]');
  await page.waitForFunction(() => !document.querySelector('#modal.start-castle-modal[open]'), null, {timeout: 20000});
  await page.waitForTimeout(1500);
  await closeDialogs(page);
}
async function closeDialogs(page) {
  for (let i = 0; i < 3 && await page.evaluate(() => document.querySelector('#modal')?.open); i++) {
    await page.evaluate(() => document.querySelector('#modal [data-action="close"]')?.click());
    await page.waitForTimeout(250);
  }
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
async function metrics(cdp) { return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item => [item.name, item.value])); }
function delta(before, after) {
  const ms = name => +((after[name] - before[name]) * 1000).toFixed(1);
  return {task: ms('TaskDuration'), style: ms('RecalcStyleDuration'), layout: ms('LayoutDuration'), script: ms('ScriptDuration'), styleCount: after.RecalcStyleCount - before.RecalcStyleCount, layoutCount: after.LayoutCount - before.LayoutCount};
}
async function idle(page, cdp, seconds) {
  const draws = [];
  const collect = event => { for (const item of event.value) if (item.name === 'DirectRenderer::DrawFrame' && item.dur) draws.push(item.dur); };
  cdp.on('Tracing.dataCollected', collect);
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
  const before = await metrics(cdp);
  await cdp.send('Tracing.start', {traceConfig: {includedCategories: ['viz', 'cc']}, transferMode: 'ReportEvents'});
  await page.waitForTimeout(seconds * 1000);
  await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', collect);
  return {...delta(before, await metrics(cdp)), compositorFrames: draws.length, compositorDrawMs: +(draws.reduce((sum, value) => sum + value, 0) / 1000).toFixed(1)};
}
async function switches(page, cdp, views, count) {
  const rows = {};
  for (let round = 0; round < count; round++) for (const view of views) {
    const before = await metrics(cdp);
    const frame = await page.evaluate(async name => {
      const button = document.querySelector(`#navigation [data-view="${name}"]`), start = performance.now();
      button.click(); await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      return performance.now() - start;
    }, view);
    await page.waitForTimeout(500);
    (rows[view] ||= []).push({clickToFrame: frame, ...delta(before, await metrics(cdp))});
    await closeDialogs(page);
  }
  const total = {clickToFrame: 0, task: 0, style: 0, layout: 0, script: 0};
  for (const list of Object.values(rows)) for (const key of Object.keys(total)) total[key] += median(list.map(row => row[key]));
  for (const key of Object.keys(total)) total[key] = +total[key].toFixed(1);
  return {views: Object.keys(rows).length, ...total};
}
async function dialogs(page, cdp, count) {
  const cases = [['settings', 'town', '[data-action="settings"]'], ['facility', 'facilities', '#main [data-action="building"]'], ['officer', 'officers', '#main [data-action="officer"]']];
  const total = {open: 0, task: 0, style: 0};
  for (const [, view, selector] of cases) {
    const list = [];
    for (let round = 0; round < count; round++) {
      await page.evaluate(name => document.querySelector(`#navigation [data-view="${name}"]`)?.click(), view); await page.waitForTimeout(400);
      const before = await metrics(cdp);
      const open = await page.evaluate(async target => { const button = document.querySelector(target), start = performance.now(); button.click(); await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0))); return performance.now() - start; }, selector);
      await page.waitForTimeout(400);
      list.push({open, ...delta(before, await metrics(cdp))});
      await closeDialogs(page);
    }
    for (const key of Object.keys(total)) total[key] += median(list.map(row => row[key]));
  }
  for (const key of Object.keys(total)) total[key] = +total[key].toFixed(1);
  return {dialogs: cases.length, ...total};
}
async function desktop(browser, root, url) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block'});
  await prepare(context, root);
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable', {timeDomain: 'threadTicks'});
  const start = await metrics(cdp);
  await page.goto(url + '/', {waitUntil: 'load'});
  await page.waitForFunction(() => !document.querySelector('#launch-enter').disabled, null, {timeout: 30000});
  const titleReady = await metrics(cdp);
  await enterGame(page);
  const entered = await metrics(cdp);
  await page.mouse.move(5, 895);
  const result = {load: delta(start, titleReady), enter: delta(titleReady, entered), townIdle10s: await idle(page, cdp, 10)};
  await page.evaluate(() => document.querySelector('#navigation [data-view="map"]').click()); await page.waitForTimeout(2500);
  result.mapIdle10s = await idle(page, cdp, 10);
  const views = await page.evaluate(() => [...new Set([...document.querySelectorAll('#navigation [data-view]')].map(button => button.dataset.view))]);
  result.switches = await switches(page, cdp, [...views, 'town'], rounds);
  result.dialogs = await dialogs(page, cdp, rounds);
  await context.close();
  return result;
}
async function phone(browser, root, url) {
  const context = await browser.newContext({...devices['iPhone 13'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  await prepare(context, root);
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable', {timeDomain: 'threadTicks'});
  await page.goto(url + '/', {waitUntil: 'load'}); await enterGame(page); await page.waitForTimeout(1500);
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4});
  const result = {cpuThrottle: 4, townIdle10s: await idle(page, cdp, 10), switches: await switches(page, cdp, ['facilities', 'research', 'map', 'officers', 'army', 'town'], 1)};
  await context.close();
  return result;
}
(async () => {
  const browser = await chromium.launch();
  const report = {chromium: browser.version(), rounds, results: []};
  try {
    for (const root of roots) {
      const {server, url} = await serve(root);
      try { report.results.push({root, desktop: await desktop(browser, root, url), phone: await phone(browser, root, url)}); }
      finally { server.close(); }
    }
  } finally { await browser.close(); }
  console.log(JSON.stringify(report, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
