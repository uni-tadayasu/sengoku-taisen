'use strict';
// Exercise the deployed HTTP contract with a fake host, never a live crawler.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const repo = path.resolve(__dirname, '..');
const site = JSON.parse(fs.readFileSync(path.join(repo, 'site-metadata.json'), 'utf8'));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sengoku-seo-audit-'));
const htmlEscape = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
for (const file of ['site-metadata.json', 'sitemap.xml', 'image-sitemap.xml']) fs.copyFileSync(path.join(repo, file), path.join(root, file));
const origin = site.origin, pages = Object.entries(site.pages).map(([key, page]) => ({key, ...page, url:origin + page.path}));
const pageHtml = page => `<!doctype html><html lang="${page.language || site.language}"><head><title>${htmlEscape(page.title)}</title><meta name="description" content="${htmlEscape(page.description)}"><meta name="robots" content="index,follow"><link rel="canonical" href="${page.url}"><meta property="og:url" content="${page.url}"><meta property="og:image" content="${origin}/${(page.socialImage || site.ogImage).path}">${['share', 'english'].includes(page.key) ? [['ja', site.pages.share.path], ['en', site.pages.english.path], ['x-default', site.pages.share.path]].map(([lang, pathname]) => `<link rel="alternate" hreflang="${lang}" href="${origin + pathname}">`).join('') : ''}<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org', '@graph':[{'@type':'WebSite', '@id':origin + '/#website', name:site.name, url:origin + '/'}, {'@type':'WebPage', '@id':page.url + '#webpage', url:page.url}, {'@type':'VideoGame', '@id':origin + '/#game', softwareVersion:site.version}]})}</script><script src="/game.js"></script><link rel="stylesheet" href="/game.css"></head><body><h1>${site.name}</h1><p>公開本文</p><img src="/assets/hero.webp" srcset="/assets/hero-400.webp 400w, /assets/hero-800.webp 800w"></body></html>`;
const response = (text = '', status = 200, type = 'text/html', headers = {}) => new Response(text, {status, headers:{'Content-Type':type, ...headers}});
function transport(change = () => undefined) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({url, options});
    assert(['GET', 'HEAD'].includes(options.method), 'The audit must never POST, submit or mutate.');
    assert.equal(options.redirect, 'manual', 'An unexpected host must never be followed.');
    assert.equal(options.credentials, 'omit', 'The audit never uses account cookies.');
    assert(url.startsWith(origin + '/') || url === 'https://kasai-solutions-inc.com/');
    const edited = await change(url, options); if (edited !== undefined) return edited;
    if (url === 'https://kasai-solutions-inc.com/') return response('', 301, 'text/html', {Location:origin + '/'});
    const pathname = new URL(url).pathname;
    if (pathname === '/robots.txt') return response(`User-agent: *\nAllow: /\nDisallow: /server/\nSitemap: ${origin}/sitemap.xml\nSitemap: ${origin}/image-sitemap.xml\n`, 200, 'text/plain');
    if (['/sitemap.xml', '/image-sitemap.xml'].includes(pathname)) return response(fs.readFileSync(path.join(root, pathname), 'utf8'), 200, 'application/xml');
    const page = pages.find(page => page.url === url); if (page) return response(pageHtml(page));
    if (pathname.startsWith('/seo-audit-page-that-does-not-exist/')) return response('<!doctype html><meta name="robots" content="noindex,follow"><h1>404</h1>', 404);
    if (options.method === 'HEAD') {
      const extension = pathname.split('.').at(-1), type = {jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', ico:'image/vnd.microsoft.icon', svg:'image/svg+xml'}[extension];
      assert(type, 'Unexpected resource request: ' + url); return response('', 200, type);
    }
    assert.fail('Unexpected GET: ' + url);
  };
  return {fetchImpl, calls};
}

(async () => {
  const {auditPublicSeo, parseRobots, robotsAllows, run} = await import(pathToFileURL(path.join(repo, 'tools/audit-public-seo.mjs')));
  const tests = []; const test = (name, fn) => tests.push([name, fn]);
  test('the published canonical surface is checked using bounded read-only requests', async () => {
    const mock = transport(), result = await auditPublicSeo({root, fetchImpl:mock.fetchImpl});
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.pagesChecked, pages.length); assert.equal(result.sitemapUrls, pages.length); assert.equal(result.imageSitemapUrls, pages.length);
    assert.equal(result.languagePagesChecked, 2); assert.equal(result.notFoundChecked, 2); assert.equal(result.robotsAgentsChecked, 3); assert.equal(result.canonicalRedirectChecked, true);
    assert(result.imageChecks >= 8); assert.equal(result.requests, mock.calls.length);
    assert(mock.calls.every(call => !call.url.includes('/api/') && !call.url.includes('indexnow.org')));
  });
  test('robots applies specific crawler groups, wildcard suffixes and allow tie-breaking', () => {
    const robots = parseRobots('User-agent: *\nDisallow: /\nUser-agent: Googlebot\nDisallow: /assets/*\nAllow: /assets/visible.webp$\nDisallow: /assets/visible.webp$\nUser-agent: Googlebot-Image\nDisallow: /pictures/\nUser-agent: Bingbot\nDisallow:\nUser-agent: Other\nDisallow: /');
    assert.equal(robotsAllows(robots, 'googlebot', '/guide/'), true);
    assert.equal(robotsAllows(robots, 'googlebot', '/assets/private.webp'), false);
    assert.equal(robotsAllows(robots, 'googlebot', '/assets/visible.webp'), true);
    assert.equal(robotsAllows(robots, 'googlebot', '/assets/visible.webp/extra'), false);
    assert.equal(robotsAllows(robots, 'googlebot-image', '/assets/private.webp'), true);
    assert.equal(robotsAllows(robots, 'googlebot-image', '/pictures/picture.webp'), false);
    assert.equal(robotsAllows(robots, 'bingbot', '/guide/'), true);
    assert.equal(robotsAllows(robots, 'unknown', '/guide/'), false);
  });
  test('blocking render assets or a canonical page in robots fails the audit', async () => {
    for (const blocked of ['/guide/', '/game.js', '/assets/hero-800.webp']) {
      const mock = transport(url => url.endsWith('/robots.txt') ? response(`User-agent: *\nDisallow: ${blocked}\nSitemap: ${origin}/sitemap.xml\nSitemap: ${origin}/image-sitemap.xml`, 200, 'text/plain') : undefined);
      const result = await auditPublicSeo({root, fetchImpl:mock.fetchImpl}); assert.equal(result.ok, false); assert(result.errors.some(error => error.code === 'ROBOTS_BLOCK'));
    }
  });
  test('live noindex headers, bad canonicals, stale JSON-LD and wrong HTML metadata are detected', async () => {
    const page = pages.find(page => page.key === 'guide'), cases = [
      ['NOINDEX', response(pageHtml(page), 200, 'text/html', {'X-Robots-Tag':'googlebot: noindex'})],
      ['CANONICAL', response(pageHtml(page).replace(`rel="canonical" href="${page.url}"`, `rel="canonical" href="${origin}/"`))],
      ['JSON_LD', response(pageHtml(page).replace(`"softwareVersion":"${site.version}"`, '"softwareVersion":"old"'))],
      ['DESCRIPTION', response(pageHtml(page).replace('name="description"', 'name="unused-description"'))],
      ['HEADING', response(pageHtml(page).replace('<h1>', '<h2>').replace('</h1>', '</h2>'))],
      ['HTML_TYPE', response(pageHtml(page), 200, 'application/json')]
    ];
    for (const [code, changed] of cases) {
      const mock = transport(url => url === page.url ? changed : undefined), result = await auditPublicSeo({root, fetchImpl:mock.fetchImpl});
      assert.equal(result.ok, false); assert(result.errors.some(error => error.url === page.url && error.code === code), JSON.stringify(result.errors));
    }
  });
  test('missing reciprocal languages, wrong sitemap versions and failed images cannot pass', async () => {
    const english = pages.find(page => page.key === 'english');
    const cases = [
      ['HREFLANG', english.url, () => response(pageHtml(english).replace(/<link rel="alternate" hreflang="ja"[^>]*>/, ''))],
      ['SITEMAP_STALE', origin + '/sitemap.xml', () => response(fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').replace(/<lastmod>[^<]+<\/lastmod>/, '<lastmod>2020-01-01</lastmod>'), 200, 'application/xml')],
      ['IMAGE_SITEMAP_STALE', origin + '/image-sitemap.xml', () => response('<?xml version="1.0"?><urlset/>', 200, 'application/xml')],
      ['IMAGE_TYPE', origin + '/' + site.ogImage.path, () => response('', 200, 'text/html')]
    ];
    for (const [code, target, changed] of cases) {
      const mock = transport(url => url === target ? changed() : undefined), result = await auditPublicSeo({root, fetchImpl:mock.fetchImpl});
      assert.equal(result.ok, false); assert(result.errors.some(error => error.code === code), JSON.stringify(result.errors));
    }
  });
  test('unexpected page redirects, soft 404s and incorrect canonical host redirects are failures', async () => {
    const cases = [
      [pages[1].url, () => response('', 301, 'text/html', {Location:'https://example.invalid/'})],
      [origin + '/seo-audit-page-that-does-not-exist/nested/page/', () => response(pageHtml(pages[0]))],
      ['https://kasai-solutions-inc.com/', () => response('', 301, 'text/html', {Location:'https://example.invalid/'})]
    ];
    for (const [target, changed] of cases) {
      const mock = transport(url => url === target ? changed() : undefined), result = await auditPublicSeo({root, fetchImpl:mock.fetchImpl});
      assert.equal(result.ok, false); assert(result.errors.some(error => error.url === target)); assert(mock.calls.every(call => !call.url.startsWith('https://example.invalid/')));
    }
  });
  test('timeouts terminate and unknown CLI hosts or submit flags never cause a request', async () => {
    const signals = [], mock = transport((url, options) => { if (url === pages[0].url) { signals.push(options.signal); return new Promise(() => {}); } });
    const result = await auditPublicSeo({root, fetchImpl:mock.fetchImpl, timeoutMs:20});
    assert.equal(result.ok, false); assert(result.errors.some(error => error.code === 'TIMEOUT')); assert(signals.every(signal => signal.aborted));
    for (const argv of [['--submit'], ['https://example.invalid/'], ['--root', '/']]) {
      const denied = await run({argv, fetchImpl:() => assert.fail('Invalid CLI must not make requests')}); assert.equal(denied.ok, false);
    }
    assert.equal((await run({argv:['--help'], fetchImpl:() => assert.fail('Help must not make requests')})).ok, true);
  });
  for (const [name, fn] of tests) { await fn(); console.log('PASS ' + name); }
  console.log(JSON.stringify({passed:tests.length, realRequests:0, readOnly:true}));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(root, {recursive:true, force:true}));
