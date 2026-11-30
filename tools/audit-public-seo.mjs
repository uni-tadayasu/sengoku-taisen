#!/usr/bin/env node
/** Read-only production SEO audit. No search-engine submissions or game APIs. */
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ORIGIN, parseSitemap} from './notify-indexnow.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AGENTS = ['googlebot', 'googlebot-image', 'bingbot'];
const MISSING = ['/seo-audit-page-that-does-not-exist/', '/seo-audit-page-that-does-not-exist/nested/page/'];
const decode = value => String(value).replace(/&(?:amp|lt|gt|quot|#39);/g, text => ({'&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#39;':"'"}[text]));
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)].map(match => [match[1].toLowerCase(), decode(match[3])]));
const tags = (html, name) => [...html.matchAll(new RegExp('<' + name + '\\b[^>]*>', 'gi'))].map(match => attrs(match[0]));
const nonindexable = value => /(?:^|[\s,:])(?:noindex|none)(?:[\s,]|$)/i.test(value || '');
const fail = (code, message) => { const error = Error(message); error.code = code; throw error; };
const expect = (condition, code, message) => { if (!condition) fail(code, message); };

export function parseRobots(text) {
  const groups = [], sitemaps = []; let group;
  for (const line of text.split(/\r?\n/)) {
    const match = line.replace(/#.*/, '').trim().match(/^([\w-]+):\s*(.*)$/);
    if (!match) continue;
    const name = match[1].toLowerCase(), value = match[2].trim();
    if (name === 'sitemap') { sitemaps.push(value); continue; }
    if (name === 'user-agent') {
      if (!group || group.hasRules) { group = {agents:[], rules:[], hasRules:false}; groups.push(group); }
      group.agents.push(value.toLowerCase());
    } else if (group && ['allow', 'disallow'].includes(name)) {
      group.hasRules = true;
      if (value) group.rules.push({allow:name === 'allow', value});
    }
  }
  return {groups, sitemaps};
}

export function robotsAllows(robots, agent, pathname) {
  const specificity = group => Math.max(0, ...group.agents.filter(name => name !== '*' && agent.includes(name)).map(name => name.length));
  const length = Math.max(0, ...robots.groups.map(specificity));
  const groups = robots.groups.filter(group => length ? specificity(group) === length : group.agents.includes('*'));
  const matches = groups.flatMap(group => group.rules).filter(rule => {
    const anchored = rule.value.endsWith('$'), body = anchored ? rule.value.slice(0, -1) : rule.value;
    const expression = body.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp('^' + expression + (anchored ? '$' : '')).test(pathname);
  }).sort((a, b) => b.value.replace(/[\*$]/g, '').length - a.value.replace(/[\*$]/g, '').length || Number(b.allow) - Number(a.allow));
  return !matches.length || matches[0].allow;
}

async function planFrom(root) {
  const site = JSON.parse(await readFile(path.join(root, 'site-metadata.json'), 'utf8'));
  expect(site.schemaVersion === 1 && site.origin === ORIGIN && site.pages && !Array.isArray(site.pages), 'METADATA', 'The canonical site metadata is invalid.');
  const pages = Object.entries(site.pages).map(([key, page]) => ({key, ...page, url:ORIGIN + page.path}));
  expect(pages.length > 0 && pages.length <= 100 && pages.every(page => /^\/(?:[a-z0-9][a-z0-9_-]*\/)*$/.test(page.path) && page.title && page.description), 'METADATA', 'Only the configured canonical page paths may be audited.');
  const urls = pages.map(page => page.url), sitemap = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
  parseSitemap(sitemap, urls);
  expect(site.pages.share && site.pages.english, 'METADATA', 'Japanese and English introductions are required.');
  const imageSitemap = await readFile(path.join(root, 'image-sitemap.xml'), 'utf8');
  return {site, pages, urls, sitemap, imageSitemap};
}

function validatePage(html, headers, page, site) {
  expect(/^text\/html(?:;|$)/i.test(headers.get('content-type') || ''), 'HTML_TYPE', 'The canonical page must be served as HTML.');
  const meta = tags(html, 'meta'), links = tags(html, 'link');
  const indexing = [headers.get('x-robots-tag') || '', ...meta.filter(tag => ['robots', 'googlebot', 'bingbot'].includes(tag.name?.toLowerCase())).map(tag => tag.content)];
  expect(!indexing.some(nonindexable), 'NOINDEX', 'A canonical public page excludes a search crawler.');
  const canonicals = links.filter(tag => tag.rel?.toLowerCase() === 'canonical');
  expect(canonicals.length === 1 && canonicals[0].href === page.url, 'CANONICAL', 'The source must declare exactly one matching canonical URL.');
  const titles = [...html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)];
  expect(titles.length === 1 && decode(titles[0][1]) === page.title, 'TITLE', 'The published page title differs from its source metadata.');
  const descriptions = meta.filter(tag => tag.name?.toLowerCase() === 'description');
  expect(descriptions.length === 1 && descriptions[0].content === page.description, 'DESCRIPTION', 'The published description differs from its source metadata.');
  expect((html.match(/<h1\b/gi) || []).length === 1, 'HEADING', 'The public page needs one primary heading in its source HTML.');
  expect(tags(html, 'html')[0]?.lang === (page.language || site.language), 'LANGUAGE', 'The document language must match its published content.');
  const nodes = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (attrs(match[1]).type !== 'application/ld+json') continue;
    let data; try { data = JSON.parse(match[2]); } catch { fail('JSON_LD', 'The published structured data is not valid JSON.'); }
    expect(data['@context'] === 'https://schema.org' && Array.isArray(data['@graph']), 'JSON_LD', 'The published structured data graph is missing.');
    nodes.push(...data['@graph']);
  }
  const website = nodes.find(node => node['@type'] === 'WebSite'), webpage = nodes.find(node => node['@type'] === 'WebPage'), game = nodes.find(node => node['@type'] === 'VideoGame');
  expect(website?.url === ORIGIN + '/' && website?.name === site.name && webpage?.url === page.url && game?.softwareVersion === site.version, 'JSON_LD', 'The published site, page or game identity is stale or missing.');
  const ids = nodes.map(node => node['@id']).filter(Boolean);
  expect(new Set(ids).size === ids.length, 'JSON_LD', 'Structured data contains duplicate identities.');
  const preview = page.socialImage || site.ogImage;
  expect(meta.filter(tag => tag.property === 'og:image').length === 1 && meta.find(tag => tag.property === 'og:image')?.content === ORIGIN + '/' + preview.path && meta.find(tag => tag.property === 'og:url')?.content === page.url, 'SOCIAL', 'The social preview must use the canonical page and current image.');
  return {html, page, links, alternates:links.filter(link => link.rel?.toLowerCase() === 'alternate' && link.hreflang)};
}

async function eachBounded(items, fn, concurrency = 4) {
  let index = 0;
  await Promise.all(Array.from({length:Math.min(items.length, concurrency)}, async () => {
    while (index < items.length) { const item = items[index++]; await fn(item); }
  }));
}

export async function auditPublicSeo({root = ROOT, fetchImpl = globalThis.fetch, timeoutMs = 12000} = {}) {
  let plan;
  try { plan = await planFrom(root); }
  catch (error) { return {ok:false, origin:ORIGIN, requests:0, errors:[{check:'local', code:error.code || 'METADATA', message:error.message}]}; }
  const {site, pages, urls, sitemap, imageSitemap} = plan;
  const result = {ok:false, origin:ORIGIN, version:site.version, pagesChecked:0, sitemapUrls:0, imageSitemapUrls:0, imageChecks:0, languagePagesChecked:0, notFoundChecked:0, canonicalRedirectChecked:false, robotsAgentsChecked:0, requests:0, errors:[]};
  const check = async (name, url, fn) => {
    try { return await fn(); }
    catch (error) { result.errors.push({check:name, url, code:error.code || 'REQUEST', message:error.code ? error.message : 'The public response could not be verified.'}); return null; }
  };
  const request = async (url, {method = 'GET', status = 200, maxBytes = 2 * 1024 * 1024} = {}) => {
    const parsed = new URL(url);
    expect(parsed.origin === ORIGIN || url === 'https://kasai-solutions-inc.com/', 'HOST', 'Only the configured public site may be requested.');
    const controller = new AbortController(); let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); const error = Error('The public response timed out.'); error.code = 'TIMEOUT'; reject(error); }, timeoutMs); });
    result.requests++;
    try {
      return await Promise.race([timeout, (async () => {
        const response = await fetchImpl(url, {method, redirect:'manual', cache:'no-store', credentials:'omit', signal:controller.signal});
        expect(response.status === status && !response.redirected && (!response.url || response.url === url), 'HTTP', 'Expected HTTP ' + status + ', received ' + response.status + '.');
        if (method === 'HEAD') { await response.body?.cancel(); return {headers:response.headers, text:''}; }
        expect(Number(response.headers.get('content-length') || 0) <= maxBytes, 'SIZE', 'The public response exceeds the audit size limit.');
        if (!response.body) return {headers:response.headers, text:''};
        const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true}); let bytes = 0, text = '';
        try {
          for (;;) { const {done, value} = await reader.read(); if (done) break; bytes += value.byteLength; expect(bytes <= maxBytes, 'SIZE', 'The public response exceeds the audit size limit.'); text += decoder.decode(value, {stream:true}); }
          return {headers:response.headers, text:text + decoder.decode()};
        } finally { await reader.cancel().catch(() => {}); }
      })()]);
    } finally { clearTimeout(timer); }
  };

  let robots; const sitemapImages = new Set();
  await Promise.all([
    check('robots', ORIGIN + '/robots.txt', async () => {
      const {text, headers} = await request(ORIGIN + '/robots.txt', {maxBytes:512000});
      expect(/^text\/plain(?:;|$)/i.test(headers.get('content-type') || ''), 'ROBOTS_TYPE', 'robots.txt must be served as plain text.');
      robots = parseRobots(text);
      expect(robots.sitemaps.includes(ORIGIN + '/sitemap.xml') && robots.sitemaps.includes(ORIGIN + '/image-sitemap.xml'), 'ROBOTS_SITEMAP', 'robots.txt must advertise the canonical page and image sitemaps.');
    }),
    check('sitemap', ORIGIN + '/sitemap.xml', async () => {
      const {text} = await request(ORIGIN + '/sitemap.xml', {maxBytes:65536});
      parseSitemap(text, urls);
      const dates = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map(match => match[1] + ':' + match[2]).sort().join('\n');
      expect(dates(text) === dates(sitemap), 'SITEMAP_STALE', 'The published sitemap dates differ from the source release.');
      result.sitemapUrls = urls.length;
    }),
    check('image-sitemap', ORIGIN + '/image-sitemap.xml', async () => {
      const {text} = await request(ORIGIN + '/image-sitemap.xml', {maxBytes:65536});
      expect(text.trim() === imageSitemap.trim(), 'IMAGE_SITEMAP_STALE', 'The published image sitemap differs from the source release.');
      const entries = [...text.matchAll(/<url>\s*<loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g)];
      expect(entries.length === urls.length && new Set(entries.map(entry => entry[1])).size === urls.length && entries.every(entry => urls.includes(entry[1])), 'IMAGE_SITEMAP', 'The image sitemap must use the same canonical pages.');
      for (const [, , body] of entries) for (const match of body.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)) {
        const url = new URL(decode(match[1]));
        expect(url.origin === ORIGIN && /\.(?:webp|png|jpe?g|svg|gif)$/i.test(url.pathname) && !url.search && !url.hash, 'IMAGE_SITEMAP', 'Image sitemap entries must be public images on the canonical host.');
        sitemapImages.add(url.href);
      }
      expect(sitemapImages.size > 0, 'IMAGE_SITEMAP', 'The image sitemap has no image entries.');
      result.imageSitemapUrls = entries.length;
    })
  ]);

  const published = new Map(), crawlPaths = new Set(urls.map(url => new URL(url).pathname));
  await eachBounded(pages, async page => {
    await check('page', page.url, async () => {
      const {text, headers} = await request(page.url);
      const data = validatePage(text, headers, page, site); published.set(page.url, data); result.pagesChecked++;
      for (const match of text.matchAll(/<(?:img|script|link|video|source)\b[^>]*>/gi)) {
        const tag = attrs(match[0]);
        const resources = [tag.src, tag.poster, ...(tag.srcset || '').split(',').map(item => item.trim().split(/\s+/)[0])];
        if (/^<link/i.test(match[0]) && ['stylesheet', 'preload', 'icon', 'apple-touch-icon', 'manifest'].includes(tag.rel)) resources.push(tag.href);
        for (const value of resources.filter(Boolean)) {
          const url = new URL(value, page.url); if (url.origin === ORIGIN) crawlPaths.add(url.pathname);
        }
      }
    });
  });

  const expectedLanguages = new Map([['ja', ORIGIN + site.pages.share.path], ['en', ORIGIN + site.pages.english.path], ['x-default', ORIGIN + site.pages.share.path]]);
  for (const url of new Set(expectedLanguages.values())) await check('hreflang', url, async () => {
    const data = published.get(url); expect(data, 'LANGUAGE_PAGE', 'A language introduction was not successfully verified.');
    expect(data.alternates.length === expectedLanguages.size, 'HREFLANG', 'The language introductions need one reciprocal entry per language.');
    for (const [language, target] of expectedLanguages) {
      expect(data.alternates.filter(link => link.hreflang === language && link.href === target).length === 1, 'HREFLANG', 'The Japanese, English and default introductions must link to their matching canonical pages.');
      expect(published.has(target), 'HREFLANG_TARGET', 'A language alternate does not return a valid canonical page.');
    }
    result.languagePagesChecked++;
  });

  const images = new Map();
  for (const image of [site.faviconSearch, site.faviconIco, site.appleTouchIcon, ...pages.map(page => page.socialImage || site.ogImage)]) {
    expect(typeof image?.path === 'string' && !image.path.startsWith('/') && !image.path.includes('..'), 'IMAGE_PATH', 'Image metadata must use a local relative path.');
    images.set(ORIGIN + '/' + image.path, image.type);
  }
  for (const url of sitemapImages) if (!images.has(url)) images.set(url, null);
  await eachBounded([...images], async ([url, type]) => {
    crawlPaths.add(new URL(url).pathname);
    await check('image', url, async () => {
      const {headers} = await request(url, {method:'HEAD'}), actual = headers.get('content-type')?.split(';')[0].trim();
      expect(type ? actual === type || type === 'image/x-icon' && actual === 'image/vnd.microsoft.icon' : /^image\//i.test(actual || ''), 'IMAGE_TYPE', 'The search or social image has an unexpected content type.');
      expect(!nonindexable(headers.get('x-robots-tag')), 'IMAGE_NOINDEX', 'The search or social image excludes a search crawler.');
      result.imageChecks++;
    });
  });

  if (robots) for (const agent of AGENTS) await check('crawler', ORIGIN + '/robots.txt', async () => {
    for (const pathname of crawlPaths) expect(robotsAllows(robots, agent, pathname), 'ROBOTS_BLOCK', agent + ' cannot crawl ' + pathname + '.');
    result.robotsAgentsChecked++;
  });
  await eachBounded(MISSING, async pathname => check('not-found', ORIGIN + pathname, async () => {
    const {text, headers} = await request(ORIGIN + pathname, {status:404});
    const blocked = [headers.get('x-robots-tag'), ...tags(text, 'meta').filter(tag => tag.name === 'robots').map(tag => tag.content)].some(nonindexable);
    expect(blocked, 'NOT_FOUND_INDEXING', 'The missing-page document must retain its noindex directive.');
    result.notFoundChecked++;
  }));
  await check('canonical-redirect', 'https://kasai-solutions-inc.com/', async () => {
    const {headers} = await request('https://kasai-solutions-inc.com/', {method:'HEAD', status:301});
    expect(headers.get('location') === ORIGIN + '/', 'REDIRECT_TARGET', 'The alternative host must permanently redirect to the canonical host.');
    result.canonicalRedirectChecked = true;
  });
  result.errors.sort((a, b) => (a.check + a.url).localeCompare(b.check + b.url));
  result.ok = result.errors.length === 0;
  return result;
}

export async function run({argv = [], ...options} = {}) {
  if (argv.length === 1 && argv[0] === '--help') return {ok:true, mode:'help', message:'node tools/audit-public-seo.mjs\nRead-only checks of the configured production pages, canonical URLs, sitemap, robots rules, reciprocal languages, structured data, search images and missing-page responses. No search-engine notifications are sent.'};
  if (argv.length) return {ok:false, errors:[{code:'ARGUMENT', message:'Only --help is supported; audit URLs come from the configured canonical site.'}]};
  try { return await auditPublicSeo(options); }
  catch (error) { return {ok:false, origin:ORIGIN, errors:[{code:error.code || 'AUDIT', message:error.code ? error.message : 'The public SEO audit could not finish.'}]}; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await run({argv:process.argv.slice(2)});
  process.stdout.write(result.mode === 'help' ? result.message + '\n' : JSON.stringify(result, null, 2) + '\n');
  process.exitCode = result.ok ? 0 : 1;
}
