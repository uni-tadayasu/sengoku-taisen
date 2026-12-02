'use strict';

// Exercise real Response bodies and clones with isolated lifecycle/cache fixtures.
// No browser accounts, game APIs or external network are used. Optional --measure
// compares an earlier worker's install algorithm against the current file payload.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const releaseOf = text => /const RELEASE=['"]([^'"]+)['"]/.exec(text)[1];
const release = releaseOf(source), scope = 'https://game.test/game/';
const previousName = 'sengoku-taisen-v0.0.1-20000101';
const hashed = url => /\.(?:js|css)\?v=[a-f0-9]{12}$/.test(url);
const tick = () => new Promise(resolve => setImmediate(resolve));
const mime = url => ({'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webmanifest':'application/manifest+json', '.webp':'image/webp'})[path.extname(new URL(url).pathname)] || 'application/octet-stream';

function browserResponse(body, options = {}) {
  const response = new Response(body, {status:options.status || 200, headers:{'Content-Type':options.mime || 'text/javascript', 'Cache-Control':options.cacheControl || 'public, max-age=600'}});
  return browserClone(response, options.type || 'basic', options.redirected || false);
}
function browserClone(response, type, redirected) {
  const clone = response.clone.bind(response);
  Object.defineProperties(response, {type:{value:type}, redirected:{value:redirected}, clone:{value:() => browserClone(clone(), type, redirected)}});
  return response;
}

function fixture(options = {}) {
  const code = options.source || source;
  const version = releaseOf(code);
  const html = options.html || '<!doctype html><html><head>' +
    '<link rel="manifest" href="manifest.webmanifest?v=' + version + '">' +
    '<link rel="stylesheet" href="layout.css?v=abcdef123456">' +
    '<link rel="stylesheet" href="theme.css?v=' + version + '">' +
    '<link rel="stylesheet" href="portrait.css?v=abcdef123456&portrait=one">' +
    '</head><body><script src="config.js?v=' + version + '"></script>' +
    '<script src="engine.js?v=012345abcdef"></script></body></html>';
  const indexURL = new URL('index.html', scope).href, events = {}, stores = new Map(), opened = [], writes = [], requests = [];
  let concurrent = 0, maxConcurrent = 0, maxAssets = 0, skipped = 0;
  const filename = url => new URL(url).pathname.slice(new URL(scope).pathname.length);
  const body = url => url === indexURL ? Buffer.from(html) : options.realFiles ? fs.readFileSync(path.join(root, filename(url))) : Buffer.from('fixture ' + filename(url));
  const responseFor = (url, override = {}) => browserResponse(body(url), {mime:mime(url), ...override});
  const store = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };
  const caches = {
    async keys() { if (options.failCacheKeys) throw Error('Cache enumeration unavailable'); return [...stores.keys()]; },
    async open(name) {
      opened.push(name); const records = store(name);
      return {async match(url) { return records.get(typeof url === 'string' ? url : url.url)?.clone(); },
        async put(url, response) {
          const key = typeof url === 'string' ? url : url.url;
          const bytes = await response.clone().arrayBuffer();
          writes.push({name, url:key, bytes:bytes.byteLength}); records.set(key, response.clone());
        }};
    },
    async has(name) { return stores.has(name); }, async delete(name) { return stores.delete(name); }
  };
  const self = {location:{origin:new URL(scope).origin}, registration:{scope, active:options.active === false ? null : {}},
    clients:{claim:async () => {}}, skipWaiting:async () => { skipped++; }, addEventListener:(type, handler) => {events[type] = handler;}};
  async function fetchFixture(input, settings = {}) {
    const url = typeof input === 'string' ? input : input.url;
    concurrent++; maxConcurrent = Math.max(maxConcurrent, concurrent);
    if (url !== indexURL) maxAssets = Math.max(maxAssets, concurrent);
    requests.push({url, settings, bytes:body(url).length});
    await tick(); concurrent--;
    if (url === options.failureURL) {
      if (options.failure === 'reject') throw Error('fixture network failure');
      return responseFor(url, options.failure || {status:503});
    }
    return responseFor(url);
  }
  const context = vm.createContext({self, caches, fetch:fetchFixture, URL, Request, Response, Headers});
  vm.runInContext(code + ';this.testEntries=shellEntries;this.testCache=CACHE;', context);
  const urls = Array.from(context.testEntries(html), relative => new URL(relative, scope).href);
  return {html, indexURL, urls, requests, stores, opened, writes, currentName:context.testCache, responseFor,
    seed(name, url, override) { store(name).set(url, responseFor(url, override)); },
    async install() { let pending; events.install({waitUntil:promise => {pending = promise;}}); return pending; },
    async drain() { for (let i = 0; i < urls.length + 3; i++) await tick(); },
    skipped:() => skipped, maxConcurrent:() => maxConcurrent, maxAssets:() => maxAssets,
    metrics() {
      const requested = new Set(requests.map(entry => entry.url));
      const copies = writes.filter(entry => entry.name === context.testCache && !requested.has(entry.url));
      return {httpFetchCalls:requests.length, requestedUncompressedBodyBytes:requests.reduce((sum, entry) => sum + entry.bytes, 0),
        copiedCachedFiles:copies.length, copiedCachedFileBytes:copies.reduce((sum, entry) => sum + entry.bytes, 0), maxConcurrentAssetFetches:maxAssets};
    }
  };
}

const tests = [];
const test = (name, run) => tests.push({name, run});
test('a cold install keeps at most four asset fetches in flight and commits HTML last', async () => {
  const h = fixture({active:false}); await h.install();
  assert.equal(h.maxAssets(), 4); assert.equal(h.maxConcurrent(), 4);
  assert.equal(h.requests.length, h.urls.length + 1);
  assert.equal(h.writes.at(-1).url, h.indexURL); assert.equal(h.skipped(), 1);
  assert.equal(h.requests[0].settings.cache, 'no-cache');
  for (const request of h.requests) assert.equal(request.settings.credentials, 'omit');
  for (const request of h.requests.slice(1)) assert.equal(request.settings.cache, undefined, 'Mutable assets retain normal HTTP caching');
});
test('deferred game assets remain required for a complete offline installation', async () => {
  const h = fixture({html:'<link rel="manifest" href="manifest.webmanifest?v=' + release + '">' +
    '<link rel="stylesheet" href="title.css?v=111111111111"><script src="entry.js?v=222222222222"></script>' +
    '<meta name="sengoku-game-style" content="layout.css?v=333333333333">' +
    '<meta name="sengoku-game-script" content="engine.js?v=444444444444">'});
  await h.install();
  assert(h.urls.some(url => url.includes('layout.css?v=333333333333')));
  assert(h.urls.some(url => url.includes('engine.js?v=444444444444')));
  assert.equal(h.writes.at(-1).url, h.indexURL);
  assert.throws(() => fixture({html:h.html.replace('engine.js?v=444444444444', 'https://other.test/engine.js?v=444444444444')}));
});
test('an update copies exact content-hashed JS/CSS while mutable and release-tagged assets still fetch', async () => {
  const h = fixture();
  for (const url of [h.indexURL, ...h.urls]) h.seed(previousName, url);
  await h.install();
  const fetched = new Set(h.requests.map(entry => entry.url));
  for (const url of h.urls) {
    assert.equal(fetched.has(url), !hashed(url), url);
    assert.deepEqual(Buffer.from(await h.stores.get(h.currentName).get(url).clone().arrayBuffer()), Buffer.from(await h.stores.get(previousName).get(url).clone().arrayBuffer()));
  }
  assert(fetched.has(h.indexURL)); assert.equal(h.metrics().copiedCachedFiles, 2);
  assert.equal(h.skipped(), 0, 'An active game worker keeps control until the existing update flow switches');
  assert.equal(h.writes.at(-1).url, h.indexURL); assert(h.maxAssets() <= 4);
});
test('different fingerprints, other app caches and malformed game cache names cannot supply code', async () => {
  const h = fixture(), targets = h.urls.filter(hashed);
  for (const name of ['unrelated-app-v1', 'pachi-v1', 'sengoku-taisen-vcurrent', 'sengoku-taisen-v5.1.0-20260101-extra']) for (const url of targets) h.seed(name, url);
  for (const url of targets) h.seed(previousName, url.replace(/v=[a-f0-9]{12}$/, 'v=111111111111'));
  await h.install();
  for (const url of targets) assert(h.requests.some(entry => entry.url === url));
  assert(!h.opened.some(name => /^(?:unrelated|pachi-)|vcurrent|-extra$/.test(name)));
  assert.equal(h.metrics().copiedCachedFiles, 0);
});
test('private, no-store, no-cache, redirected, opaque, failed and incorrectly typed cached responses are rejected', async () => {
  for (const override of [{cacheControl:'private, max-age=600'}, {cacheControl:'no-store'}, {cacheControl:'no-cache'}, {redirected:true}, {type:'opaque'}, {status:404}, {mime:'text/html'}]) {
    const h = fixture(), targets = h.urls.filter(hashed);
    for (const url of targets) h.seed(previousName, url, override);
    await h.install();
    for (const url of targets) assert(h.requests.some(entry => entry.url === url), JSON.stringify(override) + ' ' + url);
    assert.equal(h.metrics().copiedCachedFiles, 0);
  }
});
test('an invalid earlier cache is skipped when a later same-game cache has valid exact code', async () => {
  const h = fixture(), target = h.urls.find(hashed);
  h.seed(previousName, target, {mime:'text/html'});
  h.seed('sengoku-taisen-v0.0.2-20000102', target);
  await h.install();
  assert(!h.requests.some(entry => entry.url === target)); assert.equal(h.metrics().copiedCachedFiles, 1);
});
test('cache enumeration failure falls back to a complete bounded HTTP install', async () => {
  const h = fixture({failCacheKeys:true}); await h.install();
  assert.equal(h.requests.length, h.urls.length + 1); assert.equal(h.maxAssets(), 4); assert.equal(h.writes.at(-1).url, h.indexURL);
});
test('required resource failure never commits HTML or activates a partial installation', async () => {
  const target = new URL('engine.js?v=012345abcdef', scope).href;
  for (const failure of ['reject', {status:503}, {mime:'text/html'}, {cacheControl:'private'}]) {
    const h = fixture({active:false, failureURL:target, failure});
    await assert.rejects(h.install()); await h.drain();
    assert(!h.stores.get(h.currentName)?.has(h.indexURL));
    assert(!h.writes.some(entry => entry.url === h.indexURL)); assert.equal(h.skipped(), 0); assert(h.maxAssets() <= 4);
  }
});

async function measure(workerSource, html, previousHTML) {
  // Compare install algorithms with identical current release and asset URLs.
  // Only the release constant is normalized; no worker behavior is altered.
  const code = workerSource.replace(/const RELEASE=['"][^'"]+['"];/, 'const RELEASE=' + JSON.stringify(release) + ';');
  const h = fixture({source:code, html, realFiles:true});
  const candidates = previousHTML ? new Set(Array.from(previousHTML.matchAll(/(?:src|href)="([^"]+\.(?:js|css)\?v=[a-f0-9]{12})"/g), match => new URL(match[1], scope).href)) : null;
  for (const url of h.urls) if (!candidates || candidates.has(url)) h.seed(previousName, url);
  await h.install(); return h.metrics();
}

(async () => {
  for (const {name, run} of tests) { await run(); console.log('PASS ' + name); }
  console.log(tests.length + ' service worker update checks passed. No external network requests were made.');
  const measurement = process.argv.indexOf('--measure');
  if (measurement !== -1) {
    const baselineFile = process.argv[measurement + 1];
    if (!baselineFile || baselineFile.startsWith('--')) throw Error('Provide the baseline worker after --measure');
    const baseline = fs.readFileSync(path.resolve(baselineFile), 'utf8'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const report = {units:'HTTP fetch calls and uncompressed local file bytes; not elapsed time or measured wire transfer',
      unchangedCodeUpdate:{before:await measure(baseline, html), after:await measure(source, html)}};
    const previous = process.argv.indexOf('--previous-index');
    if (previous !== -1) {
      const previousHTML = fs.readFileSync(path.resolve(process.argv[previous + 1]), 'utf8');
      report.thisReleaseUpdate = {before:await measure(baseline, html, previousHTML), after:await measure(source, html, previousHTML)};
    }
    console.log(JSON.stringify(report, null, 2));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
