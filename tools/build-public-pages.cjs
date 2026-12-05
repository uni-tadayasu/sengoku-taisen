'use strict';

// Static reading pages and public discovery metadata share one source of truth.
// No game state, server settings or deployment operation is part of this build.
const fs = require('node:fs');
const path = require('node:path');
const renderSharePage = require('./share-page.cjs');
const renderAboutContent = require('./about-content.cjs');
const renderPressContent = require('./press-content.cjs');
const { promotionStyleVersion } = require('./promotion-content.cjs');
const { releases, releaseId, renderNewsContent, renderRss, validateReleases } = require('./news-content.cjs');
const { pageSecurity } = require('./page-security.cjs');
const renderPremiumPage = require('./premium-page.cjs');
const {renderEnglishPage} = require('./build-english-page.cjs');
const root = path.resolve(__dirname, '..');
const site = JSON.parse(fs.readFileSync(path.join(root, 'site-metadata.json'), 'utf8'));
const publicConfig = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
const publicApiBase = /window\.SENGOKU_API_BASE\s*=\s*['"]([^'"]*)['"]/.exec(publicConfig)?.[1];
if (publicApiBase === undefined) throw Error('config.js must declare the public API base URL');
const {SengokuEngine, SENGOKU_DATA} = require(path.join(root, 'engine.js'));
const {origin, release} = site;
const brandEdition = /-(\d{8}(?:-[a-z]+)?)\.png$/.exec(site.favicon.path)?.[1];
if (!brandEdition) throw Error('site-metadata.json: dated brand artwork is required');
// Dates are editorial inputs. A new build or deployment must not change them.
if (site.schemaVersion !== 1 || new URL(origin).origin !== origin || !origin.startsWith('https://')) throw Error('site-metadata.json: canonical HTTPS origin is required');
for (const key of ['home', 'share', 'premium', 'guide', 'recovery', 'about', 'press', 'news', 'english']) {
  const page = site.pages[key];
  if (!page || !/^\/(?:[a-z0-9-]+\/)*$/.test(page.path) || !page.title || !page.description || !/^\d{4}-\d{2}-\d{2}$/.test(page.dateModified)) throw Error(`site-metadata.json: invalid ${key} page`);
}
validateReleases(site);
const esc = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const absolute = relative => new URL(relative, `${origin}/`).href;
const canonical = key => absolute(site.pages[key].path);
const modifiedLabel = value => value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, year, month, day) => `${year}年${Number(month)}月${Number(day)}日`);
const jsonScript = value => JSON.stringify(value).replace(/</g, '\\u003c');
const section = (id, kicker, title, body, theme = '') => `<section id="${id}" class="article-section ${theme}" aria-labelledby="${id}-title"><div class="section-kicker">${kicker}</div><h2 id="${id}-title">${title}</h2>${body}<div class="section-navigation" data-section-navigation="${id}"><a class="section-return" href="#page-contents">目次へ戻る</a></div></section>`;
const callout = (title, body, warm = false) => `<aside class="callout${warm ? ' callout--warm' : ''}"><h3>${title}</h3><p>${body}</p></aside>`;
const steps = items => `<ol class="step-list">${items.map(([title, text], index) => `<li><span class="step-marker" aria-hidden="true">${index + 1}</span><div><h3>${title}</h3><p>${text}</p></div></li>`).join('')}</ol>`;
const table = (caption, headings, rows, extra = '') => `<div class="data-table-wrap" role="region" tabindex="0" aria-label="${esc(caption)}"><table class="${extra}"><caption>${caption}</caption><thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, i) => i === 0 ? `<th scope="row">${cell}</th>` : `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function readingContent(page, paths) {
  const html = page.content(paths), labels = new Map(page.toc);
  const chapters = [...html.matchAll(/<section id="([^"]+)" class="article-section\b/g)].map(match => [match[1], labels.get(match[1])]);
  const nextChapters = new Map(chapters.map(([id], index) => [id, chapters[index + 1]]));
  return html.replace(/(<div class="section-navigation" data-section-navigation="([^"]+)">)(<a class="section-return"[^>]+>[^<]+<\/a>)/g, (match, opening, id, back) => {
    const next = nextChapters.get(id);
    return opening + back + (next ? `<a class="section-next" href="#${esc(next[0])}"><span>次の項目</span><strong>${esc(next[1])}</strong></a>` : '');
  });
}

function publicSearchIndex() {
  const plain = html => html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, value => ({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&nbsp;':' '})[value])
    .replace(/\s+/g, ' ').trim();
  const keywords = {
    'first-steps':'始め方 初心者 はじめて スタート 城選び',
    'castle-upgrades':'城の強化 レベルアップ 天守 城郭',
    'officers':'ガチャ ガシャ 招集 再抽選 パス ログイン 勾玉 朝 昼 夜 編成 育成',
    'save-and-sync':'セーブ バックアップ 機種変更 保存 同期',
    'old-device':'機種変更 接続コード 引継ぎ 引き継ぎ',
    'questions':'BGM 音楽 サウンド 効果音 音量 ミュート 消音 ヘルプ',
    'device-controls':'操作 メニュー 検索 スマートフォン タブレット PC',
    'command-desk':'指揮台 状況 普請 進軍 帰還 任務 兵数 士気',
    'resource-ledger':'帳簿 収支 収入 支出 資源 維持費 奉行 給与 修復 兵糧 位階 増産 加算 バフ',
    'player-evaluation':'総合評価 位階 称号 正一位 従八位 兵糧 増産 加算 バフ',
    'resource-planner':'予算 見積もり 待ち時間 不足 金銭 兵糧 木材 石材 貯める 備蓄 合計 複数 まとめて 計画 保存 復元 端末',
    'defense-ledger':'修復 守備 台帳 耐久 損傷 防衛 木材 石材 資材 不足 回復 復旧 支城 支拠点 京都御所',
    'army-planner':'軍師 編成 提案 比較 固定 体力 特技 奉行 正攻法 総攻撃 包囲戦 伏兵',
    'operations-board':'進軍 戦果 帰還 到着 移動 部隊 検索 任務 距離 兵数 並べ替え',
    'campaign-records':'戦記 検索 履歴 ログ 記録 報告 テキスト 書き出し'
  };
  const entries = [];
  for (const page of pages.filter(item => item.toc && item.content)) {
    const content = page.content(paths(page.file));
    // Some contents entries point to a subheading inside a chapter. Include
    // those real destinations too, rather than silently dropping them.
    const starts = page.toc.map(([id, title]) => {
      const match = new RegExp('<(?:section|h[1-6])\\b[^>]*\\bid="' + id + '"[^>]*>').exec(content);
      if (!match) throw Error('Search destination is missing: ' + page.file + '#' + id);
      return {id, title, index:match.index};
    }).sort((a, b) => a.index - b.index);
    for (let index = 0; index < starts.length; index++) {
      const {id, title} = starts[index];
      const segment = content.slice(starts[index].index, starts[index + 1]?.index ?? content.length)
        .replace(/<div class="section-navigation"[\s\S]*$/, '');
      const heading = segment.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/)?.[1] || '';
      const body = plain(segment.replace(/<div class="section-kicker">[\s\S]*?<\/div>/, '').replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/, ''));
      entries.push({title, page:page.label, href:page.path.slice(1) + '#' + id, keywords:[keywords[id], plain(heading)].filter(Boolean).join(' '), body});
    }
  }
  return JSON.stringify({schemaVersion:1, entries}) + '\n';
}

function paths(file) {
  const from = path.posix.dirname(file);
  return {
    file: target => path.posix.relative(from, target) || './',
    dir: target => `${path.posix.relative(from, target) || '.'}/`
  };
}

function metadataEntries(key) {
  const page = site.pages[key], image = page.socialImage || site.ogImage;
  return [
    ['name', 'author', site.publisher], ['name', 'copyright', site.publisher],
    ['name', 'application-name', site.name], ['name', 'apple-mobile-web-app-title', site.name], ['name', 'description', page.description],
    ['name', 'robots', 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'],
    ['property', 'og:type', 'website'], ['property', 'og:locale', page.locale || site.locale],
    ['property', 'og:site_name', site.name], ['property', 'og:title', page.title],
    ['property', 'og:description', page.description], ['property', 'og:url', canonical(key)],
    ['property', 'og:image', absolute(image.path)], ['property', 'og:image:secure_url', absolute(image.path)],
    ['property', 'og:image:type', image.type], ['property', 'og:image:width', image.width],
    ['property', 'og:image:height', image.height], ['property', 'og:image:alt', image.alt],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', page.title],
    ['name', 'twitter:description', page.description], ['name', 'twitter:image', absolute(image.path)],
    ['name', 'twitter:image:alt', image.alt]
  ];
}
const metaTag = ([attribute, name, value]) => `<meta ${attribute}="${esc(name)}" content="${esc(value)}">`;

function languageLinks(key) {
  if (!['share', 'english'].includes(key)) return '';
  return [['ja', 'share'], ['en', 'english'], ['x-default', 'share']].map(([language, page]) =>
    `<link rel="alternate" hreflang="${language}" href="${canonical(page)}">`
  ).join('\n  ');
}

// Search crawlers get a permanent root PNG URL, kept in sync with the current
// brand by build-brand-icons.py. Dated exports remain available to browsers.
function brandLinks(resolve) {
  const links = [site.faviconSearch, site.faviconIco, site.faviconSmall, site.favicon, site.faviconSvg].filter(Boolean).map(icon =>
    `<link rel="icon" href="${esc(resolve(icon.path))}" sizes="${esc(icon.sizes)}" type="${esc(icon.type)}">`
  ).concat(`<link rel="apple-touch-icon" href="${esc(resolve(site.appleTouchIcon.path))}" sizes="${esc(site.appleTouchIcon.sizes)}">`);
  if (site.maskIcon) links.push(`<link rel="mask-icon" href="${esc(resolve(site.maskIcon.path))}" color="${esc(site.maskIcon.color)}">`);
  return links;
}

function withBrandLinks(html, resolve = value => value) {
  return html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, head => {
    head = head.replace(/(?:\r?\n)?[ \t]*<link\b[^>]*>/gi, tag =>
      ['icon', 'shortcut icon', 'apple-touch-icon', 'mask-icon'].includes(tagAttributes(tag).rel) ? '' : tag);
    return head.replace('</head>', `  ${brandLinks(resolve).join('\n  ')}\n</head>`);
  });
}

function structuredData(key, breadcrumbItems = []) {
  const url = canonical(key), home = canonical('home'), page = site.pages[key];
  const organizationId = `${home}#organization`, websiteId = `${home}#website`, gameId = `${home}#game`;
  const webPage = {
    '@type':'WebPage', '@id':`${url}#webpage`, url, name:page.title,
    description:page.description, inLanguage:page.language || site.language, dateModified:page.dateModified,
    isPartOf:{'@id':websiteId}, publisher:{'@id':organizationId},
    about:{'@id':gameId}, primaryImageOfPage:{'@type':'ImageObject',url:absolute(page.artwork.path),contentUrl:absolute(page.artwork.path),caption:page.artwork.alt,width:page.artwork.width,height:page.artwork.height}
  };
  if (['home', 'share', 'about', 'english'].includes(key)) webPage.mainEntity = {'@id':gameId};
  if (key === 'english') webPage.translationOfWork = {'@id':`${canonical('share')}#webpage`};
  const graph = [
    {'@type':'Organization','@id':organizationId,name:site.publisher,url:home,logo:{'@type':'ImageObject',url:absolute(site.logo.path),width:site.logo.width,height:site.logo.height}},
    {'@type':'WebSite','@id':websiteId,name:site.name,alternateName:site.alternateName,url:home,inLanguage:site.language,publisher:{'@id':organizationId}},
    {'@type':'VideoGame','@id':gameId,name:site.name,url:home,description:site.pages.home.description,image:absolute(site.ogImage.path),inLanguage:site.language,genre:['ストラテジー','戦国シミュレーション'],gamePlatform:'Web browser',applicationCategory:'GameApplication',operatingSystem:'Windows, macOS, Android, iOS',softwareVersion:site.version,browserRequirements:'JavaScript and an internet connection are required.',playMode:['https://schema.org/SinglePlayer','https://schema.org/MultiPlayer'],author:{'@id':organizationId},publisher:{'@id':organizationId},softwareHelp:{'@type':'WebPage',url:canonical('guide')},dateModified:site.dateModified,mainEntityOfPage:{'@id':`${home}#webpage`}},
    webPage
  ];
  if (breadcrumbItems.length) {
    webPage.breadcrumb = {'@id':`${url}#breadcrumb`};
    graph.push({'@type':'BreadcrumbList','@id':`${url}#breadcrumb`,itemListElement:breadcrumbItems.map((item,i)=>({'@type':'ListItem',position:i+1,name:item.name,item:item.url}))});
  }
  return {'@context':'https://schema.org','@graph':graph};
}

function quickTopics(key, p) {
  const topics = {
    guide: [
      ['#first-steps','初めて遊ぶ','城選びと初日の内政'], ['#device-controls','画面と操作','PC・スマホ・タブレット'],
      ['#castle-upgrades','城を育てる','天守と城郭の違い'], ['#strategy','軍師AIを使う','提案・準備・自動進軍'],
      ['#timed-events','合戦と報酬','催事と天下統一'], [p.dir('guide/data-recovery'),'続きを引き継ぐ','端末変更と保存']
    ],
    recovery: [
      ['#old-device','以前の端末がある','接続コードで引き継ぐ'],
      ['#complete-backup','バックアップがある','保存したファイルから復元'],
      ['#no-access','手元にデータがない','確認できる復元方法']
    ],
    about: [
      ['#collection','収録内容','武将・城・施設の数と成長'], ['#artwork','戦国の絵巻','人物・建物の作品資料'],
      ['#geography','地図と出典','拠点・地形の参考資料']
    ],
    news: [
      ['#' + releaseId(releases[0]), '最新の更新', 'Ver.' + releases[0].version + 'の主な変更'],
      ['#follow-updates', '更新情報を受け取る', 'RSSと公式の紹介動画'],
      [p.dir('guide'), '遊び方を確認', '操作・内政・武将・合戦']
    ],
    press: [
      ['#press-facts','作品情報を確認','料金・端末・ゲームの特徴'],
      ['#press-media','素材を保存','画像・ロゴ・短い紹介動画'],
      ['#press-copy','紹介文を使う','記事・SNS向けの日本語文例']
    ]
  }[key];
  const title = {guide:'目的から探す', recovery:'手元のデータから選ぶ', about:'作品資料を開く', press:'紹介に必要なものを探す', news:'新しい戦国VSを知る'}[key];
  return `<nav class="guide-quick" aria-labelledby="quick-topics-title"><details class="quick-topics"><summary class="quick-heading"><h2 id="quick-topics-title">${title}</h2></summary><ul>${topics.map(([href,title,description])=>`<li><a href="${href}"><strong>${title}</strong><span>${description}</span></a></li>`).join('')}</ul><a class="guide-quick-all" href="#page-contents">すべての項目を見る</a></details></nav>`;
}

function guideContent(p) {
  return [
    section('first-steps', '初めての領主へ', '開始城を選ぶ・最初の進め方', `
      <p class="lead-paragraph">初めての方はタイトルの「城を選んで始める」を押してください。家と難易度を決め、入城したい城を選ぶと、城下町での最初の普請へ進めます。</p>
      ${steps([
        ['はじまりの城を選ぶ', '全国123城から本拠を選びます。ほかの領主と遊ぶ場合は「領主として入城」か「家臣として参加」を選びます。初回は「領主登録へ」で名前を入力し、「新しい領主で接続」を押します。交流画面を閉じて城選びに戻り、入城先を確定してください。領主枠がすべて埋まっていても、家臣として入城できます。未連携でまず個人の戦役を試す場合は「端末だけで遊ぶ」を選び、「端末だけで始める」で確定します。'],
        ['城下町の生産を整える', '田畑で兵糧、商業施設で金を生産します。木材と石材も集め、施設を選んで普請を進めます。「全64施設を管理」では、軍備・研究・外交の施設まで確認できます。'],
        ['武将を迎えて役目を任せる', '武将を登用・招集し、最大3名を軍団に編成します。内政を支える奉行も任命できます。同じ武将を軍団へ重複して編成することはできません。'],
        ['天下地図で次の一城を選ぶ', '自領からの距離に関係なく全国の城を選べます。出陣するときは兵数・戦法・予測と移動時間を確認しましょう。城を増やすほど、守備や兵糧の管理も大切になります。']
      ])}
      <p>同じブラウザに進行が保存されていれば、次回はタイトルの<strong>「物語の続きをひらく」</strong>で再開できます。機種変更などで新たに城を選ぶ画面が出たときは、<a href="${p.dir('guide/data-recovery')}">以前の領主を復元する手順</a>を先に確認してください。</p>
      <p>遊び始めたあとも、所持武将を連れてほかの城へ移れます。<a href="#home-relocation">本拠の移転先と引き継ぐもの</a>を確認してください。</p>
      <p>通常の城下町施設と城郭は<strong>Lv.32</strong>まで、二条城・大坂城・名古屋城の城郭は<strong>Lv.48</strong>まで、京都御所の城郭は<strong>Lv.128</strong>まで発展します。江戸城は城郭と、天守を含む64施設がすべて<strong>Lv.256（MAX）</strong>です。室町殿と仙洞御所の城郭は<strong>Lv.200（MAX）</strong>です。室町殿の8施設と仙洞御所の12施設は<strong>Lv.200</strong>まで育成できます。城の強化に応じて費用と効果が変わります。詳細画面では32段階の絵姿を見比べられ、Lv.33以降は最終形態の絵を使います。イラストの閲覧だけで資源やレベルが変わることはありません。</p>
      <a class="chapter-link" href="#castle-upgrades">本拠・城郭のレベルの上げ方を確認する</a>
    `, 'section-town'),
    section('device-controls', '端末に合わせて遊ぶ', 'PC・スマホ・タブレットの操作方法', `
      <p class="lead-paragraph">画面幅に合わせてメニューと操作欄が切り替わります。目的の機能が見つからないときは<strong>「すべてのメニュー」</strong>を開き、機能名や目的で検索してください。「育成」「戦い」などの目的から、必要な画面を見つけられます。</p>
      ${table('端末ごとの基本操作', ['端末', '操作と画面の使い方'], [
        ['PC', 'マウスのクリックとホイールで操作します。Tabキーでボタンや入力欄へ移り、Enterキーで選択できます。左側のメニューから移動でき、「すべてのメニュー」では名前や目的で探せます。入力中や別の画面を開いているとき以外は、Ctrl+K（MacはCommand+K）でもメニューを開けます。'],
        ['スマホ', '画面下部に、自由に選べる3つのショートカットと、固定の「共通フィールド」「メニュー」「交流」の計6項目が一列に並びます。「メニュー」でほかの機能を探し、ショートカットを変更できます。一覧や本文は上下へスクロールし、地図の拡大・縮小は地図内の操作を使います。'],
        ['タブレット・狭いPC', 'ウィンドウ幅や端末の向きに応じた配置で操作できます。タブレットは縦向きでも横向きでも、共通フィールドを含む6項目のフッターメニューを一列に表示します。狭いPCでもコンパクトなメニューから同じ機能を利用できます。']
      ])}
      <p>横幅の広いPCでは、上部のショートカットから<strong>「城下町」「施設・育成」「天下地図」「軍団編成」「行動予定」</strong>へ直接進めます。いま開いている画面のボタンは色が変わります。「行動予定」は予定表を開く操作です。</p>
      <p>「すべてのメニュー」の<strong>「機能名や目的で検索」</strong>には、例えば「兵」「報酬」「保存」などを入力できます。検索を消すと全項目へ戻ります。各項目の星で<strong>最大6件をお気に入り</strong>に登録できます。検索欄から上下の矢印キーで項目へ移り、Enterキーでも開けます。メニューの選択だけで、出陣や資源の消費は行いません。</p>
      <p>城下町の<strong>「本拠」「施設」「報告」</strong>を押すと、タブを切り替えて必要な操作欄を開けます。施設管理・軍団編成・天下地図・任務へ直接進むボタンも使えます。施設アイコンと施設名・Lvは、画面幅に応じて間隔を調整します。町並みが小さく、すべての表示を収められない場合は、町並みのそばにある施設一覧で名前とLvを確認できます。</p>
      <h3 id="command-desk">「領国の指揮台」から、今の状況を確認</h3>
      <p>城下町の<strong>「本拠」</strong>には、普請・部隊・任務・兵力をまとめた「領国の指揮台」があります。各欄を押すと、その状況を詳しく確認する画面へ進めます。</p>
      ${table('領国の指揮台の見方', ['表示', '確認できること・開く画面'], [
        ['普請・研究', '進行中と予約中の件数を表示します。押すと城下町の「報告」を開き、工事や研究の進み具合を確認できます。'],
        ['進軍・帰還', '移動中の部隊数と、そのうち帰還中の数です。同盟作戦で取得済みの本人の援軍・集結移動も含め、押すと行動予定表で目的地や到着までの時間を確認できます。'],
        ['達成済み任務', '軍議の領主任務のうち、達成済みで報酬を受け取っていない件数です。押すと「軍議」を開きます。'],
        ['本隊の兵数', '本隊の兵数と、軍団に編成した武将の人数・士気を表示します。押すと「軍団編成」へ進めます。']
      ])}
      <p>日次・週次任務は、城下町の<strong>「今日の任務」</strong>から確認できます。指揮台の<strong>「毎月の収支」</strong>では金銭・兵糧の差引見込みを表示し、<a href="#resource-ledger">「内訳を見る」で資源ごとの帳簿を開けます</a>。</p>
      <h3 id="activity-schedule">「行動予定表」で、完成・到着までを見渡す</h3>
      <p>指揮台の<strong>「行動予定表」</strong>を押すと、普請・研究・進軍・派遣・帰還を、完成や到着が近い順に確認できます。施設管理の「行動予定表」からは、普請に絞って開けます。予約した普請には<strong>「予約待ち」</strong>と着工までの時間も表示します。</p>
      <p><strong>「すべて」「普請」「研究」「進軍・派遣」「帰還」</strong>で絞り込み、「城・施設・研究を探す」に田畑や城の名前などを入力して探します。各予定の「施設を見る」「研究を見る」「地図を見る」「部隊を見る」から、対象の施設・城・支城・研究や部隊の詳しい状況を直接開けます。同じ領主・戦役で予定表を開き直すと、検索語・絞り込み・表示件数・読んでいた位置を保ちます。予定を確認しただけで、普請や出陣を実行することはありません。</p>
      <p><strong>「残り時間・状態」</strong>で残り1分以内・5分以内、確定待ち、再開待ちの予定に絞り込めます。検索語や分類も併用できます。</p>
      <p>残り時間は現在の速度での目安です。共通時間で進む予定は速度変更・停止に連動し、時間が来ると完成・到着の確定を確認します。同盟作戦を開いて取得した<strong>本人の援軍・集結地点への往復</strong>も予定表に表示します。同盟部隊には最終取得時刻を表示し、未取得のときはその旨を案内します。移動の変更や到着結果は、各部隊の<strong>「同盟部隊を見る」</strong>または下部の<strong>「同盟作戦で確認」</strong>から再確認できます。<a href="#construction">普請の予約</a>と<a href="#marching">出陣から到着までの流れ</a>もあわせて確認できます。</p>
      <h3 id="campaign-records">「戦記検索」で、過去の出来事を探す</h3>
      <p>メニューの<strong>「戦記検索」</strong>から、保存されている最新160件までの領国の戦記を確認できます。城や武将の名前を入力し、合戦・内政・武将などの分類と組み合わせて探してください。1ページ20件で、新しい順・古い順を切り替えられます。</p>
      <p>表示中は記録を固定するので、読み進めている場所が自動更新で動きません。<strong>「最新の戦記を取得」</strong>で検索条件と並び順を保って更新できます。年月は周回するため、表示順は記録された順序を使います。160件より前の記録を復元する機能ではありません。</p>
      <p><strong>「検索結果をテキスト保存」</strong>で、条件に合う全ページ分を閲覧用の文章として書き出せます。このテキストからゲームは復元できません。進行のバックアップには「保存・設定」のセーブ書き出しを利用してください。</p>
      <p><strong>「出陣戦績」</strong>では、攻城戦・支拠点戦・野良兵戦の直近30戦を武将名、戦場名、勝敗で絞り込めます。「2戦を比較」を開いて合戦を2つ選ぶと、双方の戦力、兵損、合戦時の見込み、出陣武将を並べて確認できます。</p>
      <p>「すべてのメニュー」で検索語または分類を選び、<strong>「この検索条件を保存」</strong>を押すと、同じ領主・戦役で「保存した検索条件」から再利用できます。スマホ・タブレットや低いPC画面では、上部の<strong>「資産欄」</strong>を畳んで操作スペースを広げられます。</p>
      <h3>迷ったら「ヒント」、操作に困ったら「保存・設定」</h3>
      <p>表示演出とサイバー装飾が<strong>「標準」</strong>のときは、表示中の背景の回路や光、施設レーダーにゆっくりした連続演出が入ります。<strong>「音・表示」→「サイバー装飾」→「控えめ」</strong>で常時演出を止め、枠の発光と背景の文様を弱められます。「表示演出」を「控えめ」にしても動きを止められます。端末の動きを減らす設定を優先し、ページを表示していない間は常時演出を停止します。選んだ表示は次回もこの端末で使えます。</p>
      <p><strong>「ヒント」</strong>は今の領国に合う次の行動を案内します。<strong>「保存・設定」</strong>は「音・表示」「保存・引き継ぎ」「便利な機能」「戦役の設定」の4分類です。目的の項目を開き、音量やバックアップなどを確認できます。初めての人は、まず城下町の田畑・商家と軍団を整え、戦いの前に軍師の提案を確認すると進めやすくなります。</p>
      <p>文字を読みやすくしたいときは、<strong>「保存・設定」→「音・表示」→「文字の大きさ」</strong>で「標準」「大きめ」を選べます。この表示設定は端末ごとに保存されます。</p>
      <p>見出しやブランドには、強い崩しを抑えた和風の筆文字を使います。本文・メニュー・操作ボタン・入力欄・資産などの数値は、端末で読みやすいゴシック系の書体で表示します。髙・﨑・𠮷・德などを補完し、<strong>葛󠄀</strong>のように字形を指定した漢字は異体字対応の書体で描画します。名前や文章の文字列は変えずに表示します。</p>
      <p>入力欄で検索・絞り込みを使うときは、条件を解除すると元の一覧へ戻れます。画面を閉じるときは、その画面の<strong>「閉じる」</strong>を使ってください。保存・引き継ぎの操作は、<a href="${p.dir('guide/data-recovery')}">データ復元ガイド</a>で手順を確認できます。</p>
    `, 'section-town'),
    section('device-notifications', '端末へのお知らせ', 'メッセージをPC・スマホ・タブレットで受け取る', `
      <p class="lead-paragraph">端末通知を有効にすると、ゲームを閉じている間も、新しい書状・システム便・フレンドや同盟のチャット・御所の談話・拝謁の返信・御触書を受け取れます。通知は端末ごとに許可が必要です。</p>
      <ol><li>通知を受け取る端末で、同じ領主への接続・端末同期を確認します。</li><li><strong>「保存・設定」→「便利な機能」→「通知設定」</strong>を開き、<strong>「この端末の通知をオン」</strong>を押します。</li><li>ブラウザやOSの確認で通知を<strong>「許可」</strong>し、<strong>「この端末にテスト通知」</strong>で受信を確かめます。</li></ol>
      <h3>iPhone・iPadの場合</h3>
      <p><strong>iOS・iPadOS 16.4以降</strong>が必要です。Safariなどでゲームを開き、共有メニューの<strong>「ホーム画面に追加」</strong>から追加します。<strong>「Webアプリとして開く」</strong>が表示される場合はオンにし、ホーム画面のゲームアイコンから開いて通知を許可してください。通常のブラウザタブだけでは利用できません。</p>
      <h3>受け取る種類と端末を選ぶ</h3>
      <p>世界チャットは必要な場合に個別にオンにできます。合戦・同盟作戦・普請や研究・イベントの通知も種類ごとに選択できます。1人につき最大5端末です。<strong>「この端末だけオフ」</strong>と<strong>「すべての端末の通知をオフ」</strong>を区別して操作してください。</p>
      <p>初めて設定する場合は「届き次第」、休止時間なしです。日本時間の静かな時間帯や、5分・15分・1時間のまとめ通知へ変更できます。すでに保存した設定は維持します。設定の種類・休止時間・間隔は、同じ領主の通知端末で共通です。</p>
      <p>通知の本文には会話や書状の内容を表示しません。通知を押して、ゲーム内の該当画面で確認できます。テスト通知の送信完了は配信サービスの受付を表し、端末での表示を保証するものではありません。届かない場合は、OS・ブラウザの通知設定、集中モード、省電力設定、通信状態を確認してください。</p>
      <p><a href="https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/" target="_blank" rel="noopener noreferrer">Apple WebKitのiPhone・iPad向け通知要件</a></p>
    `, 'section-town'),
    section('next-hints', '迷ったときの道しるべ', '次に何をするか、ヒントで確認', `
      <p class="lead-paragraph">メニューの<strong>「ヒント」</strong>、または城下町の<strong>「次の一手」</strong>から、現在の領国に合うおすすめを確認できます。資源・兵糧収支・指令・普請・軍団・任務などの状況に応じて、優先する行動を並べます。</p>
      <p>まず上位3件を表示し、ほかの候補は展開できます。おすすめの理由と、必要な資産・不足分・待機時間を読み、それぞれのボタンから施設や軍団などの画面を開いてください。ヒントを開いたり案内先へ移動したりするだけで、資源の消費や出陣は行いません。</p>
      <p>兵糧が足りないときは生産の立て直し、達成した任務があるときは報酬の確認などを案内します。募兵は追加後の維持費も見て判断し、攻城の予測は勝利を保証しません。同期・権限確認中や利用停止中は、その状態に応じた案内を表示します。</p>
      <p>長い施設一覧などを下へスクロールすると、<strong>「一番上へ」</strong>ボタンが表示されます。PCの城下町の操作欄、PC・スマホのページとも、表示中の内容を先頭へ戻せます。スマホの下部メニューや交流ボタンを避けた位置に表示します。</p>
    `, 'section-town'),
    section('castle-upgrades', '初めての普請', '本拠・城郭のレベルの上げ方', `
      <p class="lead-paragraph">本拠には、城下町の施設である<strong>「天守」</strong>と、城全体の強さを表す<strong>「城郭レベル」</strong>があります。それぞれ別の工事で育てます。まず、どちらを上げたいかを選んでください。</p>
      ${table('天守と城郭の違い', ['育てるもの', '開く画面', '主な働き'], [
        ['天守', '城下町 → 天守', '施設の解放、武将の登用条件、兵数上限や基礎収入などを支える施設です。天守のレベルによって指令上限と同時普請枠も増えます。'],
        ['本拠・所領の城郭', '天下地図 → 自分の城', '城ごとの防衛補正と領地の基礎収入を高めます。城下町の天守を増築しても、こちらのレベルは別に育てます。']
      ])}
      <p>ゲーム内の<strong>「レベル上げガイド」</strong>からも確認できます。ガイド内の「天守を開く」や「○○の城郭を開く」で、実際に育てる対象の詳細へ進めます。</p>
      <h3>天守を1段階上げる</h3>
      ${steps([
        ['城下町で「天守」を開く', 'メニューから「城下町」を開き、町並みの「天守」か、施設一覧の「天守」を押します。「全64施設を管理」から天守を選んでも同じ詳細を開けます。'],
        ['目標レベル・必要資源・工期を確認する', '現在のLvと、次に上がるLvを確認します。金銭・木材・石材の必要数、工期、指令の残りを見て、着工できるか確かめます。'],
        ['「増築する」を押し、完成を待つ', '指令1回と表示された資源を支払って工事を始めます。表示レベルと効果は、工事が完成したときに上がります。']
      ])}
      <h3>本拠の城郭を1段階上げる</h3>
      ${steps([
        ['「天下地図」から「本拠へ」を押す', '地図上部の「本拠へ」で地図を本拠へ寄せます。その後、本拠の城を押して選択してください。ほかの所領を育てる場合は、地図または「拠点一覧」で「自領」の城を選びます。'],
        ['城の詳細で「城郭の拡張」を確認する', '「城郭レベル」の現在値、次のLv、必要な金銭・木材・石材と工期を確認します。育成する操作は「天下地図」にあります。共通フィールドは領主同士の対人戦・交流に使います。'],
        ['「Lv.Nへ拡張する」を押す', 'Nには次のレベルが表示されます。指令1回と表示資源を支払って工事を始め、完成後に次の拡張へ進みます。同じ城郭の工事中は、次の段階を予約できません。']
      ])}
      <p>天下地図と共通フィールドの<strong>本拠の絵は、完成済みの天守と城郭のうち、高いほうのレベル</strong>に合わせて変わります。地図上には「天守24」「城郭16」のように絵の基準を表示し、城の詳細には天守と城郭を別々に表示します。本拠以外の城は、その城の城郭レベルに連動します。工事中は完成済みの姿のままです。</p>
      <h3>費用・完成時間・連続予約</h3>
      <p>1段階につき<strong>指令1回と金銭・木材・石材</strong>を使います。必要数は目標レベルごとに異なるため、操作前の表示を確認してください。指令は共通時間で20秒ごとに1回復します。1倍速なら実時間20秒です。</p>
      <p>強化時に一度支払う資源は、<strong>現在の領有1城で1倍、2城で2倍、3城で4倍、4城で8倍、5城以上で16倍</strong>です。領有倍率の上限は16倍です。施設・城郭・支拠点の普請と技術研究に適用し、支拠点自体は領有城数へ重複して数えません。城を失うと現在の領有数に応じた倍率へ戻ります。施設維持費の単価、工期、指令の回数は変わりません。</p>
      <p>工期は1倍速で、天守が<strong>120秒または180秒</strong>、城郭が<strong>60秒・120秒・180秒</strong>です。世界の速度によって現実の待ち時間が変わり、共通時間の停止中は完成へ進みません。城下町の「進行中の普請・研究」や対象の詳細で、目標Lv・残り時間・進み具合を確認できます。</p>
      <p><strong>天守などの施設は「次の増築を予約」</strong>で連続工事を手配できます。予約1段階ごとに資源と指令をその場で支払い、前の工事から順に進みます。予約の取り消しはできません。城郭の拡張は、1段階が完成してから次を始めます。</p>
      <p>施設と城郭は同じ普請枠を使います。天守Lv.1〜7では同時に2枠です。通常の城下町ではLv.8・16・24・32に達するごとに1枠増え、最大6枠になります。江戸城では天守Lv.256で34枠、室町殿・仙洞御所では天守Lv.200で27枠になります。同じ施設の連続予約は、まとめて1枠です。</p>
      ${table('成長上限と育て方', ['対象', '上限', '操作できる条件'], [
        ['通常の城下町の天守・全施設', 'Lv.32', '自分の城下町から施設を選んで普請を進めます。'],
        ['江戸城の天守・城下町の全64施設', 'Lv.256（MAX）', 'すべて最高レベルで、現在の生産量・効果と奉行を各施設で確認できます。'],
        ['室町殿の8施設・仙洞御所の12施設', 'Lv.200', '各拠点の城下町で普請・予約できます。'],
        ['通常城の城郭', 'Lv.32', '自分が領有している本拠・所領を天下地図から拡張します。'],
        ['二条城・大坂城・名古屋城の城郭', 'Lv.48', '攻略して自分の所領にした後に拡張できます。一般プレイヤーの開始城には選べません。'],
        ['江戸城の城郭', 'Lv.256（MAX）', '共通フィールドで合戦に挑戦できます。勝利すると報酬を受け取れます。'],
        ['室町殿・仙洞御所の城郭', 'Lv.200（MAX）', '上皇・法皇の専用拠点です。'],
        ['京都御所の城郭', 'Lv.128', '共同普請で育つ拠点です。共通フィールドで合戦に挑戦できます。城下町施設の上限はLv.32です。']
      ])}
      <h3>ボタンを押せない・工事が進まないとき</h3>
      <p>資源不足なら城下町の生産を、指令不足なら回復を待ちます。普請枠が埋まっている場合は先の工事の完成を待ち、同じ城郭が拡張中ならその完成後に操作します。上限まで完成・予約済みの対象には、次の工事を追加できません。</p>
      <p>通信や共通時刻を確認中の場合は、画面の案内が解消してから操作します。端末連携中は、操作権のある1台で普請を行います。</p>
      ${callout('絵姿の閲覧と、実際のレベル上げ', '「32段階の姿を見る」「32段階の城郭を見る」は完成イラストを見比べる機能です。画像のレベルを切り替えても進行は変わりません。実際に育てるときは、天守の「増築する」または城郭の「拡張する」で工事を始めてください。')}
    `, 'section-town'),
    section('resources', '城下町と資源', '城下町で生産する資源と使い道', `
      <p>資源の所持数と収支を確認しながら、内政と軍備の配分を考えます。兵を増やすと維持する兵糧も必要です。普請・研究の完成を待つ間は、武将や地図を確認できます。普請・研究の進行欄には、経過時間・残り時間・進捗率を表示します。経過はゲーム内の進行時間、残りは現在の世界速度での待ち時間です。</p>
      ${table('5つの資源・通貨と主な用途', ['種類', '使い道'], [
        ['<span class="resource-gold">金</span>', '普請、武将の登用、募兵などに使う基本資源。'],
        ['<span class="resource-rice">兵糧</span>', '軍の維持や出陣に使用。収入だけでなく維持費との差引を確認します。'],
        ['<span class="resource-wood">木材</span>', '施設や城郭を発展させるための建築資源。'],
        ['<span class="resource-stone">石材</span>', '城郭・防衛施設などの整備に使う資源。'],
        ['<span class="resource-magatama">勾玉</span>', '武将招集に使用。朝・昼・夜のログイン報酬、月ごとの報酬、城の初回攻略、任務、ウォーキング、ゲームからの贈り物などで獲得します。勾玉そのものは販売しません。']
      ], 'resource-table')}
      <p>各施設の詳細には必要資源と効果が表示されます。普請枠は城郭と施設で共通です。着工前に、何を先に完成させたいかを決めておくと進めやすくなります。</p>
      <h3 id="resource-ledger">上部の資源から、毎月の収支を開く</h3>
      <p>ゲーム画面の上部にある<strong>金銭・兵糧・木材・石材の表示</strong>を押すと、「毎月の収支」を開けます。城下町の指揮台にある「内訳を見る」からも、同じ帳簿を確認できます。</p>
      <p>資源ごとに<strong>生産、兵の維持費、施設・城の維持費、奉行の給与、余剰生産の調整、拠点の修復費、差引</strong>を表示します。現在の編成・施設と次回の修復をもとにした月間の見込みです。「維持費・給与の対象と内訳」を開くと、奉行の人数・月給、兵の配置先、維持している完成レベルも確認できます。</p>
      <p>兵糧の生産には、現在の位階による<strong>0〜32%の加算</strong>を含みます。施設・研究・奉行・家臣・支拠点などの効果を含む、位階加算前の兵糧生産に加算率を掛け、小数点以下を切り捨てて追加します。その後に維持費・給与、余剰生産の調整、修復費を計算するため、加算分がそのまま手元の増加量になるとは限りません。<a href="#player-evaluation">17段階の加算率と計算例</a>も確認できます。</p>
      <p>赤字や不足が気になるときは、帳簿の<strong>「生産施設を見直す」「軍団を見直す」</strong>から、施設管理や軍団編成へ進んでください。</p>
      <h3 id="resource-planner">「資源計画」で、複数の目標と残す備蓄をまとめて試算する</h3>
      <p>メニュー・城下の指揮台の<strong>「資源計画」</strong>、または施設・技術研究の<strong>「資源が揃う目安」</strong>から開けます。施設や研究の次の段階を選ぶと、金銭・兵糧・木材・石材の所持額、費用、不足分と月間収支を並べます。予約済みの施設は、その予約の次の段階の費用を使います。<strong>「自由入力で予算を組む」</strong>では4資源を自分で入力できます。</p>
      ${steps([
        ['施設・研究を計画に追加する', '「何を準備しますか」で目標を選び、「計画へ追加」を押します。異なる施設・研究を最大8件まで追加でき、同じ目標は重複しません。各目標の次の1段階を合算します。'],
        ['合計と条件を確認する', '「まとめて準備」の「合計を試算」で全目標の費用を表示します。各項目の「着手条件・注意点」を展開して確認し、不要な項目は「外す」で取り除けます。研究は同時1件です。'],
        ['手元に残す量を決める', '「使わずに残す備蓄を決める」を展開し、金銭・兵糧・木材・石材ごとに残したい量を入力します。「費用＋備蓄」を必要な総額として、不足分と揃うまでの時間を試算します。']
      ])}
      <p>例えば金銭の費用が2,000、残す備蓄が1,000なら、準備する総額は3,000です。備蓄は計画上の目安で、実際の資産を取り置く機能ではありません。</p>
      <p>一つの施設や研究を試算しているときは、目標名の付いた<strong>「詳細を開く」「研究を見る」</strong>から、その対象へ直接進めます。入力中の計画を保存してから移動し、同じ目標へ戻ると備蓄・予測の開閉と読んでいた位置を保ちます。自由入力や合計計画には、単一の対象へ進むボタンは表示しません。</p>
      <p>計画・備蓄・自由入力は<strong>同じ端末・ブラウザの、同じ領主・戦役・本拠・役割</strong>で再開すると復元できます。領主や戦役ごとに分け、最近編集した計画を<strong>最大6組</strong>まで保持します。保存件数や容量の上限に達したときは、古い計画から整理します。本拠移転などで条件が変わると、そのプレイに合う計画を表示します。</p>
      <p>計画はこの端末で使うメモとして保存され、クラウドのゲームセーブには含まれません。別の端末やブラウザには同期されず、ブラウザのサイトデータを消すと計画も消えます。端末への保存を利用できない場合は、その起動中だけ保持します。資源計画の保存状況の案内を確認してください。</p>
      <p>新しい予約や完成後は、各目標の<strong>次の段階</strong>へ見積もりを更新します。計画の中に研究中・最高段階など費用を確認できない項目があると、合計の試算を保留します。項目の説明を確認して外すか、状態が変わってから確認してください。</p>
      <p>待ち時間は<strong>現在の収支と速度が続く場合の試算</strong>です。研究・普請の完成、報酬、交易、戦闘、月替わりの兵数調整による変化は含みません。資源が揃っていても、指令・普請枠・解放条件の確認と実行は通常の詳細画面で行います。計画を開くだけでは着工・予約しません。</p>
      <p>収支が0以下で不足を解消できない場合、費用と備蓄の合計が保有上限を超える場合、共通時間が停止している場合、待つ間に別の資源が不足する場合を区別します。<strong>1・3・6か月後の見込み</strong>は、計画の費用を支払う前の残高です。資源の表示は進行に合わせて更新し、入力した予算・備蓄や開いた試算欄を保ちます。</p>
      <h3>大きな黒字の増え方を調整</h3>
      <p>金銭・兵糧・木材・石材は、生産から兵士・施設の維持費と奉行の給与を引いて月間収支を計算します。黒字が<strong>金銭5,000・兵糧9,000・木材3,000・石材2,500</strong>を超える場合は、余剰生産を調整し、黒字が大きいほど資産の増加を緩やかにします。この数値は所持上限や収入の上限ではなく、調整を始める月額です。少ない黒字と赤字はそのまま計算します。調整後も増産分の<strong>少なくとも40%</strong>を残す計算とし、大規模な領地でも施設強化が収入につながるようにしています（端数切り捨て）。Ver.5.48.0でこの最低割合を25%から40%へ引き上げました。収入全体の増加率は、現在の黒字額に応じて変わります。</p>
      <p>ヘッダーと「毎月の収支」の差引には、現在の生産・維持費と次回の修復費を含めた月間の見込みを表示します。すでに持っている資産、合戦・任務・歩数の報酬、贈り物、交易の受取額は、この生産調整で減りません。各資産の所持上限は1億です。</p>
      <h3>募兵する前に収支と備蓄を確認</h3>
      <p>募兵画面では、支払後の金銭・兵糧と、兵を増やした後の月間収支を確認できます。収支内の人数は、城や支拠点、出陣・派遣・外部配置の兵も含めて計算し、維持費2か月分の備蓄を残せる範囲で案内します。最低備蓄は金銭500・兵糧1,000です。手動の人数指定も利用できます。</p>
      <h3 id="defense-ledger">「修復・守備台帳」で、城と支拠点の状態をまとめて見る</h3>
      <p><strong>「すべてのメニュー」→「城と内政」→「修復・守備台帳」</strong>から開きます。現在の領国で管理する城・支拠点について、耐久、守備・配置兵、防衛力、次の月替わりの回復見込みを一覧で確認できます。城名・国・領主を検索し、「損傷あり」「資材不足」「復旧が必要」などで絞り込めます。</p>
      ${table('修復台帳の資材欄の読み方', ['表示', '確認できること'], [
        ['現在の所持', '今持っている木材・石材です。'],
        ['所持分だけでの消費', '今持っている資材だけで、次回の修復予定を支払う場合の消費量です。各拠点にも「現在の所持材料だけなら」の回復量を表示します。'],
        ['次月の消費見込み', '現在の生産・維持費が次の月替わりまで続く場合に、修復へ使う資材です。途中の追加支出や新たな損傷で変わります。'],
        ['予定全量の必要額', '次回1回分の修復予定をすべて実施するための資材です。耐久を満タンにするまでの総額ではありません。']
      ])}
      <p>資材不足の場合は、各拠点の修復予定量に応じて自動で配分します。<strong>台帳の並べ替えは表示順だけを変え、修復の優先順位や配分は変えません。</strong>京都御所は資材不要で自動回復するため、「次月の有料修復」の合計には含みません。陥落した支拠点は通常の自動修復の対象外です。<strong>「復旧工事を確認」</strong>から詳細を開き、別途復旧を依頼してください。</p>
      <p>表示は計算した時点の状況です。普請の完成、戦闘、資材の増減後は<strong>「最新の状況で再計算」</strong>を押してください。状況が「不明」の場合も、拠点の情報を確認できてから再計算します。城の防衛力は本隊の加勢を含む対CPU戦の値、支拠点は通常条件の基準値なので、対人戦の予測は出陣画面で確認してください。</p>
      <h3>拠点修復と木材・石材の支出</h3>
      <p>自領の城・大都市と稼働中の支拠点は、<strong>月替わりに最大耐久の10%まで修復</strong>します。回復100につき<strong>木材5・石材4</strong>を消費し、月途中の損傷は経過時間に応じて計算します。通常城Lv.1・城壁Lv.1では、最大1,000回復に木材50・石材40が必要です。</p>
      <p>資材が足りない場合は、各拠点の必要な回復量に応じて、支払える範囲で修復を配分します。満タンになった拠点は消費を止めます。費用の端数は前払い分として保存し、小さな回復や再読み込みで払いすぎないようにしています。日常の耐久修復には領有倍率を掛けません。</p>
      <p>「毎月の収支」の<strong>拠点の修復費（見込）</strong>と差引で、次回の修復を含めた資材の増減を確認できます。生産・維持費は時間に応じて進み、修復費は月替わりに実際の回復分を支払います。陥落した支拠点は通常修復の対象外で、見積額を一括払いする復旧工事が必要です。工事完了時の全回復に、日常の修復費は重ねて掛かりません。</p>
      <h3>兵糧の備蓄と月替わりの兵数調整</h3>
      <p><strong>所持兵糧が残っている間は、兵糧収支が赤字でも備蓄を消費して兵を維持します。</strong>ゲーム内の月替わりに1回、所持兵糧が0で兵糧収支が赤字の場合、または金銭収支が赤字の場合に、<strong>手持ちの兵 → 本拠を優先した城の守備兵 → 支拠点の兵</strong>の順で必要な人数だけ自動で減らします。減った人数に応じて兵士の維持費と差引収支も再計算します。画面を閉じていた間も各月の残高で判定し、月の途中では自動減兵しません。施設維持費は変わりません。</p>
      <p>行軍中・外部へ預けている兵・派遣中の忍びや足軽・共同の京都御所の兵は、この順番で直接減らす対象に含めません。対象の兵をすべて減らしても施設などの維持費が生産を上回る場合、残る赤字は収支欄に表示します。</p>
    `, 'section-town'),
    section('construction', '施設のレベルと連続普請', '施設の増築・現在レベル・連続予約', `
      <p>城下町に見える8施設には、名前と<strong>現在のLv</strong>を常に表示します。PCの小さな画面やスマートフォンでも、施設の位置とレベルを一緒に確認できます。「全64施設を管理」では、ほかの施設も現在レベル付きで表示します。</p>
      <p>城下町の施設項目・施設一覧・施設の詳細には、<strong>育成の進み具合を示すレーダー</strong>を表示します。外側の輪と中央の割合は、<strong>完成済みのLv ÷ その施設の上限Lv × 100</strong>で計算します。たとえば上限Lv.32の施設がLv.8なら25%です。上限に達すると100%と最高段階への到達を示します。</p>
      <p>工事中は、<strong>内側の金色の輪と「普請」の割合</strong>で、その工事の進行を確認できます。完成済みの育成率とは別の表示で、予約した工事は「予約待ち」0%から着工後に進みます。最高レベルに達した施設は育成率が100%になります。</p>
      <h3 id="facility-management">絵札と一覧を切り替え、次に育てる施設を探す</h3>
      <p>施設管理の上部で<strong>「絵札」「一覧」</strong>を切り替えます。一覧では1ページに最大16施設を表示し、施設名・現在レベル・効果・奉行・必要資源を見比べられます。「前の頁」「次の頁」で続きへ進めます。</p>
      <p>施設の絵は、城下町・絵札・一覧・詳細・成長段階のプレビューで、左右に黒い余白を付けずに表示します。絵の縦横比を保ったまま表示枠に合わせて中央を切り取るため、画面によって見える範囲が少し変わります。</p>
      <p>名前・効果の検索、商業や農業などの分類に加え、<strong>「強化候補」「資源充足」「未建設」「普請中」「奉行未任命」「完成」</strong>で絞り込めます。「並べ替え」では標準の順、レベルが低い順・高い順、必要金銭が少ない順、名前順を選べます。</p>
      ${table('施設を探すときの主な条件', ['条件', '表示する施設と、次に確認すること'], [
        ['強化候補', '天守の条件を満たし、上限に達しておらず、普請中でもない施設です。必要資源・指令・普請の空き枠は詳細で確認します。'],
        ['資源充足', '普請中を除き、表示した時点で次の増築に必要な資源が揃った施設です。指令の残りと普請の空き枠も確認してから着工します。'],
        ['奉行未任命', '建設済みで奉行を任命していない施設です。施設の詳細から任命先を選べます。給与を含む毎月の収支も確認してください。']
      ])}
      <p>表示形式・検索語・分類・絞り込み・並べ替えは<strong>この端末のブラウザに保存</strong>します。別の端末では、その端末の条件を使えます。探している施設が見つからないときは「条件をリセット」で絞り込みを解除してください。</p>
      <p>普請の使用枠と建設済み施設数は一覧の上部で確認でき、<a href="#activity-schedule">「行動予定表」</a>から進行中・予約中の普請へ進めます。<a href="#resource-ledger">毎月の収支</a>、奉行の一括配置、普請の上限・共同拠点のルールは、一覧の下にある項目を開いて確認できます。</p>
      <h3>同じ施設を続けて増築する</h3>
      <p>同じ施設を続けて増築したいときは、施設の詳細から<strong>次の増築を予約</strong>します。いまの工事が終わると、次のレベルの工事を順に開始します。現在のレベル、工事中の目標、予約した段階数を確認して追加できます。</p>
      <p>建設できないときは、施設詳細に指令の回復待ち・資材の不足・必要な天守レベル・普請枠の不足を表示します。天守の条件が足りないときは天守の詳細へ、枠が埋まっているときは行動予定表へ進み、次の準備を確認できます。</p>
      <p>資源と指令は予約の確定時に支払います。同じ施設の連続工事は一つの普請枠として扱い、別の施設との同時工事には通常の枠数を適用します。施設の上限はLv.32です。大都市に設けた支城については、<a href="#branch-queue">支城本体と内部施設の連続予約</a>をご覧ください。</p>
    `, 'section-town'),
    section('officers', '武将・軍団・勾玉', '武将の登用・招集と軍団編成', `
      <p>武将名鑑・軍団編成・奉行選択では、名前・家・ランク・特技・配置状況で絞り込み、能力や名前などで並び替えられます。「任命状況」には<strong>「支拠点に配置中」</strong>もあり、本隊の役職、奉行先の施設、配置先の支拠点を各武将の表示で確認できます。昇順・降順の切り替えと条件リセットに対応し、画面ごとの条件を端末に保存します。</p>
      <p>武将名鑑では人物・所属・能力・特技を確認できます。各人物にDからUまでの8ランクがあり、衣装や装飾、構図の異なるイラストを収録しています。能力とランクはゲーム独自の設定です。</p>
      <ul class="rank-strip" aria-label="武将の8ランク"><li>D</li><li>C</li><li>B</li><li>A</li><li>S</li><li>SS</li><li>SSS</li><li>U</li></ul>
      <p>勾玉による武将招集は<strong>1回300、10回2,700</strong>です。現実のお金による勾玉の購入はありません。排出率と対象は招集画面で確認でき、10回招集の最低ランク保証・天井はありません。同じ人物・同じランクの獲得が確定したときは勾玉50に変わります。別売りの再抽選パスは武将の獲得結果に影響する有料特典です。</p>
      <p>1回・10回招集には、絵巻が開く演出が入ります。<strong>「演出をスキップ」</strong>ですぐに結果の確認へ進めます。演出を省略しても抽選内容や消費勾玉は変わりません。端末で動きを減らす設定を有効にしている場合は、演出を省略します。</p>
      <h3>武将再抽選パス・30日</h3>
      <p><strong>480円（税込）の買い切りで、購入反映から実時間30日間</strong>利用できます。自動更新はなく、有効中の追加購入はできません。勾玉で<strong>1人招集</strong>した結果を1回だけ再抽選し、元の武将と新しい武将から1人を選んで確定します。10人招集は対象外です。再抽選で同じ武将・同じランクが出ることもあります。確定する1人だけを獲得し、両方を受け取ることはできません。</p>
      <p>再抽選は<strong>1日3回まで、日本時間05:00に回数更新</strong>。未使用回数は繰り越しません。ゲーム内の年月とは別の実時間で有効期限を管理します。購入・残り回数・期限は、<a href="${p.dir('premium')}">プレミアムの商品案内</a>とゲーム内の購入画面で確認できます。</p>
      <h3>朝・昼・夜のログイン勾玉</h3>
      <p>領主を登録・接続したプレイヤーは、課金の有無にかかわらず、日本時間の<strong>朝05:00〜12:00・昼12:00〜18:00・夜18:00〜翌05:00</strong>の各時間帯で勾玉30を1回ずつ受け取れます。1日は05:00から翌05:00までで、合計最大90です。午前0時になっても夜の受取回数は増えません。受け取らなかった時間帯の分は繰り越しません。</p>
      <h3>軍団と奉行の役割を分ける</h3>
      <p>軍団の能力は戦いに、奉行の能力は施設の働きに関わります。兵数だけでなく、統率・武勇・知略や特技を見て編成します。奉行に任命した武将は軍団から外れるため、任せたい役目を選んでください。</p>
      <p>城下町の<strong>「奉行をお任せ配置」</strong>、または「全64施設を管理」の一覧下で<strong>「奉行をまとめて配置」</strong>を開いて「奉行をお任せ配置」を押すと、軍団の武将を除いた家臣を、建設済みの全施設へまとめて配置できます。所持する最高ランクの政治と、施設に合う特技による奉行補正を比較します。現在の奉行も組み直し、同じ効果なら現任を優先します。一人一施設で重複させず、家臣が足りない施設は未任命にします。給与後の金銭収支を考慮し、給与による赤字を抑えるために一部の任命を見送る場合があります。金銭生産に有益な任命は残し、結果一覧に見送り数と給与を表示します。任命操作の指令・金銭は不要です。建設済み施設の奉行には<strong>一人につき月額50の金銭</strong>を在任時間に応じて支払います。任命解除・軍団への異動後は、その武将の給与が止まります。各施設からの手動任命も利用できます。</p>
      <h3 id="army-planner">「軍師の編成提案」で、戦法に合った三将を比較する</h3>
      <p><strong>「軍団編成」→「編成案を比較する」</strong>を開き、正攻法・総攻撃・包囲戦・伏兵から戦法を選びます。所持武将の現在の体力と特技を反映して、最大3名の編成を提案します。画面には候補人数、入れ替え候補、統率・武勇・知略の平均能力と現在編成からの増減を表示します。</p>
      ${steps([
        ['残したい武将を固定する', '今の軍団で外したくない武将を固定すると、その武将を含めて残りの候補を比較します。固定を外して別の組み合わせを探すこともできます。'],
        ['奉行を含めるか選ぶ', '初期状態では「奉行も候補に含める：OFF」です。ONにすると奉行も候補になり、採用時に奉行が不在になる施設を表示します。生産・費用の補正や給与が変わるため、施設名を確認してください。支拠点に任命中の武将は候補になりません。'],
        ['提案を確認して採用する', '体力や任命が変わった場合は「再計算」で見直します。内容に納得したら「この編成を採用」を押すと、通常の軍団編成として任命します。表示後に所持武将や任命が変わっている場合は、新しい提案を確認し直します。']
      ])}
      <p>表示する増減率は、<strong>同じ兵数・士気・研究・相手で比べた、通常のCPU攻城戦における編成効果の目安</strong>です。勝率や勝利を保証する数値ではありません。同じ効果の候補では救護の特技、現在の武将を多く残す案の順で優先します。提案を見るだけでは軍団・資源・指令は変わりません。</p>
      <p>行軍中の武将が含まれている場合は、その旨を表示します。編成を変更しても、すでに出発した部隊は出発時点の編成で進行します。出陣先での戦果は、兵数・士気・城の防御・戦法なども確認して判断してください。</p>
      <h3 id="officer-comparison">最大3名の能力・特技を並べて比較する</h3>
      <p>武将名鑑の絵巻の下、または武将の詳細にある<strong>「比較に追加」</strong>で候補を選びます。2名以上、最大3名を選ぶと、名鑑上部の<strong>「比較する」</strong>から統率・武勇・知略・政治、特技、現在の任命状況を並べて確認できます。「最高」は選んだ候補の中で最も高い値を示します。</p>
      <p>比較する能力は<strong>選択した絵巻のランク</strong>の値です。画面には「最高所持」も表示し、実際の軍団・奉行には所持する最高ランクの能力が使われます。同じ人物の別ランクを追加すると、その人物の比較ランクを切り替えます。候補を入れ替える場合は「比較から外す」、選び直す場合は「選択を解除」を使ってください。</p>
      <p>未所持の絵巻も閲覧・比較できます。比較によって武将を獲得したり、任命状況が変わったりすることはありません。編成を決めたら「軍団編成へ」、奉行を選ぶときは<a href="#facility-management">施設管理</a>へ進んで操作します。</p>
    `, 'section-officers'),
    section('maps', '天下地図と共通フィールド', 'CPU勢力との戦役・領主同士の攻城と外交', `
      <p>天下地図で城を選び、地図見出しの<strong>「注目城」</strong>から登録できます。次回は「注目城」の一覧で城名を押すと、その城の位置と詳細へ戻れます。一覧には勢力・兵数・自領との関係が表示され、登録はこの端末の領主・戦役ごとに保存されます。</p>
      <p>天下地図ではCPU勢力との戦役を進め、共通フィールドではほかのプレイヤーの本拠や占領領地を選んで、交流・攻城・外交を行います。両方の地図で、同じ公開情報から本拠の領主と占領領主を確認できます。</p>
      ${table('二つの地図の使い分け', ['画面', '相手と主な操作'], [
        ['天下地図', 'CPU勢力の城を選び、偵察・外交・出陣で領国を広げます。日本の地理データと129拠点の代表地点を用いて表示します。'],
        ['共通フィールド', 'クラウド保存済みの実プレイヤーの本拠と、通常城を含む占領領地を表示します。領主と城を選んで攻城や同盟の提案を行います。同じ城に複数の領主が表示される場合は、一覧から対象の領主を選びます。']
      ])}
      <p>天下地図の城は、本拠では天守と城郭の高いほう、その他の城では城郭レベルに合わせ、<strong>Lv.1〜32</strong>で各段階のイラストに変わります。二条・大坂・名古屋のLv.33〜48、江戸のLv.33〜64と京都御所のLv.33〜128は、最終形態の絵に実際のLvと上位段階を示す枠を添えて表示します。鹿児島城は、御楼門・石橋・水堀・石垣・城山を描いた専用の特別絵巻で表示します。鹿児島城の城下町は朝・昼・夜で変わり、天下地図・共通フィールド・城の詳細・催事からも同じ城の絵巻を閲覧できます。地図を縮小して城が密集すると数字にまとめられ、拡大すると一城ずつ見られます。</p>
      <p>天下地図では<strong>126城</strong>の統一を目指します。共通フィールドではほかの領主との合戦に挑戦し、勝利報酬を受け取れます。江戸・京都御所・二条（京）・大坂・名古屋は大都市として描かれます。</p>
      <p>共通フィールドの本拠の外観は、その領主の<strong>完成済みの天守と城郭のうち高いほう</strong>に合わせて変わります。天守と城郭の数値は別々に表示します。所領として表示する城は城郭のレベルに合わせます。Lv.33以上は最終段階の絵を使い、実際のレベルを数字で表示します。通常城では、本拠の領主とその城を占領している領主を合わせて表示します。同じ領主は重複表示せず、公開情報を確認できない場合は空き拠点と断定しません。城へ仕えているプレイヤーは「城の領主と家臣」で確認できます。</p>
      <h3 id="field-battles">共通フィールドの合戦と勝利報酬</h3>
      <p>領主と対象の城、出陣兵数・戦法を選び、費用と戦力を確認して出陣します。指令1回と兵糧を消費し、結果と報酬はサーバーで確定します。一般プレイヤーの開始城は、大都市5城・鹿児島城・仙洞御所を除く123城です。</p>
      ${table('共通フィールドの城・成長上限・勝利時の扱い', ['対象', '城郭上限', '戦闘と勝利時の結果'], [
        ['江戸城・京都御所・仙洞御所・鹿児島城', '江戸城 Lv.256／京都御所 Lv.128／仙洞御所 Lv.200／鹿児島城 Lv.32', '勝利すると、相手が決着時に保有している金銭・兵糧・木材・石材の各50%を奪って報酬にします。実際に移動した資源は戦報で確認できます。'],
        ['二条城・大坂城・名古屋城', 'Lv.48', '占領可能と表示される相手への勝利で、自分の所領へ加わります。役職で保護される本拠は占領できません。公家・皇族・天皇・上皇・法皇は、役職者の本拠以外の所領を、統一地域でも占領できます。勝利報酬は相手の4資源の各50%です。'],
        ['通常の本拠', 'Lv.32', '守備側の兵損は各兵数の10%以内、勝利時の報酬は相手の4資源の各50%です。占領保護のない所属城の領主が防衛に敗れ、家臣が待っている場合は、入城順で次の領主へ交代します。役職や地域統一で保護される本拠は、現在の領主を維持します。'],
        ['通常の占領領地', 'Lv.32', '公家・皇族・天皇・上皇・法皇は、他の領主の本拠以外の所領を占領戦で奪えます。双方の本拠は移転しません。これらの身分では統一地域の所領も占領でき、一般の武家に対する地域保護は続きます。一般の武家による従来の襲撃では領有者は変わらず、勝利報酬は相手の4資源の各50%です。']
      ])}
      <p><strong>公家・皇族などによる所領の占領</strong>は、共通フィールドで対象の領主と本拠以外の城を選び、「占領戦」と表示された内容を確認して出陣します。任命官職だけでは、この身分限定の機能は利用できません。出陣時と到着時に現在の身分・相手の本拠を確認します。これらの身分では統一地域の本拠以外の領地も占領でき、画面に「統一地域への占領戦」と案内します。江戸城・京都御所・鹿児島城・仙洞御所の専用拠点は占領対象になりません。</p>
      <p>通常の本拠・占領領地・大都市・鹿児島城などの特殊拠点・支拠点と、忍者・足軽の対プレイヤー反撃で、資源50%の勝利報酬を全プレイヤーに共通で適用します。資源の端数は切り捨て、攻撃側の各資源の所持上限1億まで受け取ります。上限に入らない分は相手に残り、勾玉・武将・兵数は奪取対象ではありません。敗北時は資源を奪いません。CPU戦役と催事専用の報酬は、それぞれの従来の規則を使います。</p>
      <p>大都市を占領しても、攻撃側の本拠と育成は継続します。新しく得た城には、出陣した生存兵の15%を守備兵として配置します。敗者がその城を本拠にしていた場合は、通常の城へ退避し、武将・軍団・奉行・施設・研究を引き継ぎます。武将そのものを奪うことはありません。大都市の所領は、一覧で選んだプレイヤーの城が攻撃対象です。</p>
      <p>守備側に戦後の保護期間はなく、戦闘が終わった直後も出陣条件を満たす相手から続けて攻撃を受けます。攻撃した側の次回出陣までの待機は共通時間で60秒です。同盟中の相手や初心者保護の対象には攻撃できず、世界時計の停止中も出陣できません。NPCはこの対人戦の相手に含まれません。</p>
      <p>確定した勝敗と被攻撃の内容は、双方に届く<a href="#system-mail">ゲーム内システムメール</a>でも確認できます。本拠が移った場合は、同じ便りに移転先を記載します。</p>
      <h3>同盟は相手の承諾で成立</h3>
      <p>外交の提案を相手が承諾すると、<strong>ゲーム内の6か月間</strong>、互いに攻撃できなくなります。届いた提案の拒否や、未承諾の自分の提案の取消もできます。暦が一周すると、制覇した地域の領土を引き継ぐ場合も、前の暦で結んだ同盟・未承諾の外交提案は終了します。</p>
    `, 'section-field'),
    section('residency', '城の領主と家臣', '満城でも参加できる・入城順の領主継承', `
      <p class="lead-paragraph">通常の開始城123城には、それぞれ一人の領主を置きます。<strong>すべての領主枠が埋まっても、城を選んで家臣として参加できます。</strong>空き城がある場合は領主として始められ、領主のいる城へ家臣として仕えることもできます。</p>
      ${steps([
        ['所属する城を選ぶ', '領主を登録して接続し、開始画面で空き状況を確認します。家臣として始める場合は、現在の領主と家臣の人数を見て、仕える城を選びます。'],
        ['自分の立場と順番を確認する', '城下町の「城の領主と家臣」を開くと、所属城、現在の領主、家臣の一覧と継承順を確認できます。ここでの家臣は、同じ城に所属するプレイヤーです。登用・招集した武将とは別に表示します。'],
        ['防衛戦の後に領主を継ぐ', '所属城の領主がその城の防衛に敗れると、先に仕えた家臣から順に領主へ就きます。接続していない家臣にも順番どおりに継承されます。敗れた領主は家臣の最後尾に入り、次の機会を待ちます。']
      ])}
      <p><strong>家臣1人につき、領主の開始城に初期能力の50%を加算します。</strong> 家臣が1人なら初期能力の1.5倍、2人なら2倍です。1人分の内訳は、最大耐久＋5,000、本拠の防衛に加わる守備兵600人分、兵収容上限＋250、月間生産は金銭＋50・兵糧＋85・木材＋20・石材＋15です。これらは施設・研究・勢力の補正を適用する前の値です。家臣が移転したり領主が交代したりすると、その城の現在の名簿で計算します。</p>
      <p>領主を継承しても、武将・資産・施設・研究・購入済みの外観は各プレイヤーが保持します。内政と自分の戦役を続けられ、領主交代で他人の育成データへ置き換わることはありません。開始画面から「新しい物語」として入城し直す場合は、確認後に個人の戦役を新しく始めます。位階や太政官の役職と、城での領主・家臣の立場は別です。</p>
      <p>継承順は入城した順に決まります。自分の戦役ですでに所属城を失っているなど、領主を継げない状態の家臣は「継承対象外」と表示し、その時点で継承できる次の家臣へ順番を進めます。同じ所属城で新しい物語を始めて復帰した場合は、それまでの入城順を保ちます。</p>
      <p>継承の対象は、現在の領主が所属城を守って敗れた戦です。別の城への出陣中の敗北、支拠点だけの陥落、野良兵戦、期間限定合戦や共有天下統一大会の敗北では、この領主交代は起こりません。待っている家臣がいない場合は、従来の敗北・退避の規則に従います。</p>
      <p>同じ城に所属する領主と家臣は、互いの共有拠点を攻撃できません。進軍中に攻撃先の領主が交代した場合は、その出陣を中止し、確保していた兵と費用を戻します。継承の結果は所属表示とゲーム内の便りで確認できます。</p>
      <p>導入前から同じ通常城に複数のプレイヤーがいた場合は、登録日時順で領主と家臣の順番を決め、保存済みの育成・資産を引き継ぎます。端末だけで遊ぶ場合は、接続して所属が確定するまで、共有の領主枠や継承順は確保されません。</p>
      <h3>拠点からの追放と再入城</h3>
      <p>拠点からの追放は、BANによるアカウントの利用停止とは別の措置です。領主が追放された場合は領主枠が空き、ほかのプレイヤーがその城を選べるようになります。残っている家臣の所属は変わらず、追放による自動継承は行いません。家臣が追放された場合は、その本人だけが所属を離れます。</p>
      <p>追放された本人は拠点を選び直して再開でき、武将の所持・育成や購入済み権利は引き継ぎます。資産・施設・研究・戦役は<a href="#home-relocation">本拠移転と同じ条件</a>で再開します。古いセーブから追放前の所属へ戻すことはできません。</p>
      <h3>鹿児島城の合戦</h3>
      <p>鹿児島城は一般プレイヤーの入城先・移転先には表示せず、家臣も受け付けません。共通フィールドの合戦で勝利すると、相手の金銭・兵糧・木材・石材の各50%を報酬として受け取れます。結果と獲得報酬は戦報で確認できます。</p>
    `, 'section-field'),
    section('home-relocation', '城の所属を変える', '所持武将を連れて本拠を移す', `
      <p class="lead-paragraph">一般プレイヤーは回数制限なく、現在の本拠とは別の通常城へ移転できます。移転先に領主がいればその城の家臣に、空き城ならその城の領主になります。</p>
      <ol><li>城下町の「城の所属」で<strong>「本拠を移す」</strong>を開きます。領主として接続している場合は「交流」→「領主」からも開けます。</li><li>「移転先の城」から希望する城を選び、<strong>「移転内容を確認」</strong>を押します。</li><li>城名、移転後の立場、引き継ぐ内容を確認して<strong>「この城へ本拠を移す」</strong>で確定します。</li></ol>
      ${table('本拠を移したときの進行', ['項目', '移転後'], [
        ['領主と武将', '領主名、購入済みの外観、所持武将と獲得ランク、武将ごとの育成、軍団編成・編成セットを引き継ぎます。'],
        ['資産と兵', '金銭・兵糧・木材・石材・勾玉・兵数はそれぞれ開始時の量が上限です。移転前の残高がそれより少なければ、その残高で始まります。'],
        ['城と戦役', '施設・研究・領地・支拠点・戦役は移転先で最初から育てます。奉行は任命し直してください。共通の年月は続きます。']
      ])}
      <p>家臣として移った場合は、城下町の「城の領主と家臣」で新しい所属と継承順を確認できます。端末だけで遊んでいる場合は個人の戦役の本拠が変わり、共有の領主枠や家臣の順番は確保されません。</p>
    `, 'section-town'),
    section('marching', '距離に合わせた進軍', '近い城へは早く、遠い戦場へは時間をかけて', `
      <p><strong>本隊の進軍は同時に最大3部隊まで</strong>です。天下地図の城・支拠点、共通フィールド、野良兵の進軍で3枠を共有します。画面の「進軍中 n / 3部隊」で空きを確認し、兵・兵糧・指令が残っていれば追加出陣できます。追加の軍団は待機中の武将で編成してください。進軍中の兵や武将は重複して使えません。</p>
      <p>共通フィールドと天下地図の出陣画面にある<strong>「出陣部隊を選ぶ」</strong>で、<strong>「待機武将で自動編成」</strong>、軍団で保存した編成セット、<strong>「武将を個別に選ぶ」</strong>を利用できます。進軍・奉行・支拠点に配置中の武将は選択できません。編成を切り替えても攻撃先・兵数・戦法は保持します。<strong>「兵を3等分」「兵を2等分」</strong>は空き枠に応じて今回の兵数を調整し、次の部隊の兵を本隊に残します。部隊の選択だけでは出陣しません。</p>
      <p>4部隊目は、先の部隊が到着して戦果が確定するか、中止・帰還して枠が空くまで待機します。日ごとの出陣回数制限ではありません。最初の出陣で全兵投入した場合は、次に使える兵の確保が必要です。派遣部隊と天下争覇の同盟兵はそれぞれの既存ルールで管理します。</p>
      <p class="lead-paragraph">出陣画面には、出陣元・目的地・距離と移動時間を表示します。<strong>近い目的地ほど早く、遠い目的地ほど到着まで長く</strong>かかります。城攻め、共通フィールドの本拠・占領領地・支拠点、野良兵戦、同盟の総攻撃、共有天下統一の出陣に適用します。</p>
      <p>移動時間は城の地理座標から計算し、基本は<strong>15秒＋距離1kmにつき0.5秒</strong>、秒単位で切り上げます。1倍速で清洲城から犬山城へは約26秒、江戸城へは約2分30秒です。出陣元が異なると、同じ目的地でも所要時間が変わります。</p>
      ${steps([
        ['距離と出陣内容を確認する', '兵数・戦法・必要な兵糧や物資とともに、出陣元から目的地までの所要時間を確認します。'],
        ['出陣して到着を待つ', '出陣した兵と費用を先に確保します。行軍中の兵は、別の出陣へ重ねて使えません。行軍の表示で残り時間を確認できます。'],
        ['到着後の戦果を確認する', '戦闘、占領、報酬や戦功の確定は到着後です。攻撃先や出陣資格が変わり、戦闘を続けられない場合は進軍を中止し、確保した兵と費用を返します。']
      ])}
      <p>通常の戦役と共通フィールドの行軍は<strong>共通時間の速度・停止</strong>に従います。共有天下統一の大会は実時間で進みます。接続中の行軍はサーバーで保存され、画面を開き直すと経過時間と到着結果を確認できます。軍師AIも到着を待ってから次の出陣を判断します。</p>
      <p>偵察・駐留部隊も、派遣元から目的地へ移動してから任務を始めます。すでに現地へ駐留している部隊の反撃には、新たな長距離移動は発生しません。期間限定合戦のステージ戦は、専用の戦場で行います。</p>
      <h3 id="operations-board">「進軍と戦果」で、部隊の移動と結果を探す</h3>
      <p>画面の<strong>「進軍中 ○隊」</strong>または<strong>「到着した部隊の結果を確認」</strong>から「進軍と戦果」を開けます。<a href="#activity-schedule">行動予定表</a>の各移動にある<strong>「部隊を見る」</strong>からも進めます。上部には移動中の兵数、帰還中の部隊数、到着の確定を待っている部隊数をまとめて表示します。</p>
      ${table('進軍と戦果の探し方', ['操作', '使い方'], [
        ['移動状況', '「すべて」「進軍中」「帰還中」「到着・戦果」で絞り込みます。帰ってくる兵を確認したいときは「帰還中」を選びます。'],
        ['城・任務を検索', '出発地・目的地の城名や任務の名前を入力します。「任務」の選択と組み合わせ、城への出陣・支拠点への出陣・共通フィールド・野良兵・同盟の集結軍・天下争覇・派遣部隊から探せます。'],
        ['並び順', '「到着が近い順」「兵数が多い順」「距離が近い順」を選びます。「絞り込み解除」で全体の表示へ戻せます。'],
        ['到着記録', '保管中の到着記録から、勝利・撤退・帰還・取消などの状態を確認します。「戦果を確認」「結果を確認」「詳細を確認」から内容を開けます。']
      ])}
      <p>各部隊には出発地・目的地・距離・兵数と進捗を表示します。<strong>共通時間</strong>で移動する部隊には、共通時間の残り時間と、現在の速度に応じた実時間の目安を分けて表示します。<strong>実時間</strong>で進む部隊は共通時間の停止に影響されません。</p>
      <p><strong>「到着を確認中」</strong>は、残り時間が0になり、結果の確定を待っている状態です。この時点では勝利や報酬は確定していません。検索や絞り込みによって、新しい出陣・撤退・報酬の受け取りが実行されることはありません。出発済みの部隊は、軍師AIを停止しても移動を続けます。</p>
    `, 'section-battle'),
    section('branches', '大都市を守る支拠点', '支拠点を攻略してから、本拠へ攻める', `
      <p class="lead-paragraph">大都市に完成済みで未陥落の支拠点がある場合、<strong>すべての支拠点を先に陥落させる</strong>必要があります。この条件は全プレイヤーの出陣に共通です。天下地図のCPUも、支拠点から順に攻撃します。</p>
      ${table('支拠点の建設数と強化上限', ['親となる大都市', '建設できる数', '支拠点の強化上限', '支拠点1か所ごとの施設'], [
        ['江戸城', '4か所（各方角に1か所）', 'Lv.8', '6種類'],
        ['二条城・大坂城・名古屋城', 'それぞれ2か所', 'Lv.24', '12種類'],
        ['京都御所', 'なし', '—', '—']
      ])}
      ${steps([
        ['建設する方角を選ぶ', '所持する対象の大都市の詳細から、北・東・南・西のいずれかを選びます。同じ大都市の同じ方角へ重ねて建設することはできません。'],
        ['資源と指令を使って普請する', '建設と増築は通常の工事枠を使用します。画面に表示される費用を払い、工事が完了すると防衛拠点として働きます。支拠点は所領数や周回報酬の城数には加えません。'],
        ['支拠点を落として本拠へ出陣する', '共通フィールドで相手の大都市を選び、未陥落の支拠点を順に攻略します。江戸城に4か所ある場合は4か所すべて、ほかの大都市に2か所ある場合は両方の陥落が必要です。すべて落ちると本拠への出陣を選べます。'],
        ['陥落後は修復する', '陥落すると、その支城で工事中・着工待ちの普請はすべて中止され、支払った資源と指令は戻りません。完成済みの強化段階は残ります。修復を1件依頼し、完成したら再び増築や施設の予約ができます。']
      ])}
      <h3>支城の施設を育てる</h3>
      <p>天下地図で自分の大都市を選び、城の詳細の「支拠点」から<strong>「支城の施設」</strong>を開きます。建設費用・工期・完成後の効果を見比べられます。江戸城の各支城には、田畑・商家・伐採所・採石場・兵舎・物見櫓の6種類を建設できます。二条城・大坂城・名古屋城では、兵糧蔵・交易港・製材所・石工場・訓練場・堀を加えた12種類です。</p>
      <h3 id="branch-queue">支城本体と施設の普請を連続予約する</h3>
      <p>残りの指令と資源があれば、本体の増築と内部施設の建設・増築を続けて予約できます。<strong>1件ごとに指令1回と表示された資源を予約時に支払います。</strong>同じ支城では「普請の順番」の上から1件ずつ着工します。予約を何件追加しても使う通常の普請枠は、その支城につき1枠です。別の支城は空いている枠で並行して工事できます。</p>
      <p>例えば支城の新設工事が進んでいる間に、田畑の「Lv.1の建設を予約」を選べます。次に本体の「支拠点 Lv.2を予約」を選ぶと、その後ろに田畑の「Lv.2を予約」を追加できます。施設は種類ごとに1か所ずつで、順番が来た時点で完成予定の本体レベルまで予約できます。施設の効果は各工事が完成してから加わります。</p>
      <p>田畑や商家は毎月の資源収入を増やし、兵舎・訓練場は兵数上限を広げます。物見櫓と堀はその支城の防衛力を高めます。堀の効果は相手の攻城技術・攻城戦法で軽減されます。支城が陥落すると完成済みの施設効果は休止し、修復の完了後に再開します。</p>
      <p>支拠点の戦闘では出陣側が兵糧・指令を使い、勝敗に応じて兵を失います。残る支拠点をすべて攻略すると、本拠へ進軍できます。出陣後は戦報で勝敗と兵の損失を確認してください。</p>
      <p>京都御所には支拠点がないため、支拠点攻略の前段階はありません。京都御所から江戸城へ攻める際の役職条件は、江戸城の支拠点への出陣にも適用します。親拠点を失うと、その親に属する支拠点と工事も失われます。暦の切り替わりでは、引き継ぐ本拠に属する支拠点だけを残します。</p>
    `, 'section-field'),
    section('player-evaluation', '領主の成長と称号', '総合評価から授かる位階と兵糧の増産', `
      <p class="lead-paragraph">各プレイヤーの領国・育成・編成・実績を、7項目、合計100,000点で評価します。現在の点数に応じて<strong>無位から正一位まで17段階の位階</strong>を自動で付与します。</p>
      <p>ゲームのヘッダーや各画面見出しの「総合評価」、交流の領主プロフィールから、自分の位階・総合評価・内訳・次の位階までの必要点を確認できます。他の領主の位階は、交流、フレンド、同盟、書状、共通フィールドの城主表示などに名前と一緒に表示します。</p>
      <p>朝廷の官職と主従の役職には、参議・中納言・大納言・内大臣・右大臣・左大臣・太政大臣・摂政・上皇・法皇・天皇・院司の12種類のバッジがあります。名札には現在の官職の紋と名前を表示します。自分の官職も「総合評価」と交流プロフィールで確認できます。</p>
      <p>上皇または法皇との主従関係が成立し、その支配下に入った領主には「院司」の役職が付きます。別の官職を持つ場合は併記し、主従関係の終了や主君が上皇・法皇でなくなった場合は院司の表示も外れます。</p>
      ${table('総合評価の7項目', ['項目','上限','評価する成長'], SengokuEngine.evaluateState({}).breakdown.map(item=>[esc(item.name),`${item.maxScore.toLocaleString('ja-JP')}点`,esc(item.description)]))}
      <p>各項目の端数は切り捨て、合計点から位階を決めます。軍団は最高所有レア度を反映した能力、奉行は建設済み施設への政治力・特技の適性を使います。所持資源や残兵、発言数は得点に含めません。</p>
      <h3>位階が上がるほど、兵糧を追加生産</h3>
      <p>無位は加算なし、従八位は<strong>+2%</strong>。以後1段階ごとに2ポイントずつ増え、正一位で<strong>+32%</strong>になります。購入や受取操作は不要で、課金の有無にかかわらず全プレイヤーの生産に自動で適用します。</p>
      ${table('17段階の位階・必要な総合評価・兵糧の加算率', ['位階','必要点','兵糧の生産加算'], SENGOKU_DATA.evaluationRanks.map(rank=>[esc(rank.name),`${rank.minScore.toLocaleString('ja-JP')}点以上`,rank.riceBonusPercent ? `+${rank.riceBonusPercent}%` : '0%（加算なし）']))}
      <p><strong>追加生産量＝位階加算前の兵糧生産×加算率（小数点以下切り捨て）</strong>です。施設・研究・奉行・家臣・支拠点など、既存の効果を含めた兵糧生産を基準にします。例えば基準の生産が毎月1,000なら、従八位では20を追加して1,020、正一位では320を追加して1,320を生産します。</p>
      <p>加算後の生産から維持費や余剰生産の調整などを計算します。総合評価で現在の加算率を、<a href="#resource-ledger">「毎月の収支」</a>で増産分と差引を確認してください。所持している兵糧、交易・贈り物・合戦などで受け取る兵糧には、この加算を適用しません。</p>
      ${callout('昇格・降格に合わせて自動で変わります', '位階は現在の総合評価から決まります。育成や実績で上がり、領地の喪失・周回による未制覇地域の所領精算・編成変更などで下がる場合もあります。兵糧の加算率も現在の位階に追従します。自分の変更は保存・同期後にほかの領主への表示へ反映されます。')}
      <p>位階は領主の成長による称号で、朝廷の官職や同盟内の役職とは別に扱います。今回の増産は位階を基準にし、官職の任命によって加算率が変わることはありません。</p>
    `),
    section('court', '位階を得て朝廷へ', '京都御所へ参内し、談話や謁見で交流する', `
      <p class="lead-paragraph">現在の位階が<strong>従五位以上（総合評価35,000点以上）</strong>になると、京都御所へ参内できます。メニューの「京都御所」、総合評価の案内、天下地図の京都御所から入口を開けます。</p>
      ${steps([
        ['参内資格を確認する', '接続中の領主の現在の位階と必要点を確認します。育成した進行は保存・同期後に判定へ反映されます。条件未達の間も、必要な位階と成長の目安を確認できます。'],
        ['談話に参加する', '参内できる領主同士で朝廷の談話を読み、文章を投稿できます。画面の自動更新中も、入力中の文章と表示位置を保ちます。'],
        ['謁見を申し入れる', '件名と本文を添えて謁見を申し入れます。申し入れた本人と朝廷の担当者だけが内容と返信を確認でき、会話を続けられます。']
      ])}
      <p>京都御所は城郭<strong>Lv.128</strong>まで成長します。共通フィールドで合戦に挑戦でき、勝利した領主は報酬を受け取れます。城下町の施設はLv.32までです。</p>
      ${callout('京都御所から江戸城への出陣', '京都御所から江戸城を攻めるには、太政大臣より上位の役職が必要です。現在在任中の天皇、または天皇の業務を代行する摂政が該当し、出陣時の任命を確認します。江戸城の支拠点にも同じ役職条件を適用します。ほかの拠点からの攻撃は、共通の出陣条件に従います。')}
      <h3>太政官の任命と解任</h3>
      <p>太政大臣は「朝廷の役職」から、ほかの拠点の領主を名前で検索し、空席の<strong>参議・中納言・大納言・内大臣・右大臣・左大臣</strong>へ任命できます。各官職は1名、領主1名につき1職です。役職と領主を確認して確定し、現在の任命も同じ画面で解任できます。太政大臣は固定の地位として、この任命・解任の対象には含みません。</p>
      <p>太政大臣による従来の外部任命では、京都御所のメンバーが在任中の官職は任命候補から外れます。京都御所の昇進や役職変更で重なった場合も、京都御所側を優先して外部への任命を解除します。解除された任命が後から自動で戻ることはありません。</p>
      <p><strong>法皇は、自分以外の全プレイヤーへ任命官職を授与できます。</strong>「京都御所」→「朝廷の役職」から領主名を検索し、空席の任命枠を選んで確認・確定します。京都御所の正式所属、天皇・摂政・太政大臣、所属する家、オンライン状態で対象を制限しません。利用停止中や進行未保存のアカウントは対象外です。</p>
      <p>法皇が授与する参議・中納言・大納言・内大臣・右大臣・左大臣は、<strong>正式官職と別の任命枠</strong>です。同名の正式官職が在任中でも任命でき、受け手の身分・役職・本拠を保持します。任命枠は各1名、領主1名につき1職で、正式加入・昇進後も法皇からの任命を継続します。公開表示は元の役職に「任命官職」を添えます。確認中に任命状況や法皇の資格が変わった場合は、最新の一覧で確認し直してください。</p>
      <p>任命された参議・中納言・大納言・内大臣・右大臣・左大臣は、現在の本拠・所属・個人の領土を保ちながら、京都御所を<strong>共有領地</strong>として強化できます。共同普請の利用に参内の位階条件はありません。談話への参加や非公開の謁見対応などは、それぞれの資格で判定します。</p>
      <h3>家柄を選び、公家から宮家へ</h3>
      <p>京都御所へ正式加入するときは、<strong>近衛家・九条家・一条家・二条家・鷹司家</strong>から家柄を選びます。江戸城・鹿児島城と大都市拠点は保持でき、有効な任命官職を持つプレイヤーは現在の本拠も維持します。それ以外の領地を手放す内容と、選んだ家柄を確認して加入すると、<strong>公家</strong>となります。すでに加入していて家柄が未選択の場合は、御所案内から選択できます。</p>
      <p>正式加入中のプレイヤーは、<strong>城下町の「京都御所へ移動」</strong>から御所を直接開けます。本拠を保持して加入した場合も利用できます。京都御所への正式加入時は、以前の任命官職にかかわらず全員が<strong>正式官職・参議</strong>から始まります。太政大臣からの従来の外部任命は終了し、法皇が授与した任命官職は別に保持します。正式官職は加入後の功績に応じて昇格します。</p>
      <p><strong>正式官職と位階は別の成長です。</strong>正式官職は京都御所で積んだ功績、位階は領地・施設・武将などの総合評価で決まります。正式官職の昇進だけで位階が自動的に上がることはありません。</p>
      <p>京都御所で功績を積み、正式官職の<strong>左大臣</strong>まで昇格すると、宮家の名前を決め、<strong>皇族クラス</strong>へ進むことができます。御所案内で条件と名前を確認して創立します。家柄・身分・創立した宮家は領主に保存され、ほかの端末でも確認できます。プロフィールには、島津家などの元の家を<strong>出身家</strong>として表示します。</p>
      <h3>公家24人を勾玉で迎える</h3>
      <p>京都御所の<strong>「公家名鑑」</strong>では、近衛前久・近衛信尹・九条兼孝・山科言継など、24人の公家から好きな人物を選んで交換できます。SSは勾玉<strong>1,200</strong>、SSSは<strong>2,400</strong>、Uは<strong>4,800</strong>で、各ランク8人です。交換前に人物・能力・特技・必要な勾玉を確認できます。参内資格を満たす訪問者も利用できます。</p>
      <p>各公家は1人につき一度だけ迎えられます。入手後は専用イラストとともに武将一覧へ追加され、軍団編成や城代・施設奉行の任命で活躍します。通常の武将招集には登場しません。通信が途切れた場合は「前の交換結果を確認」から結果を確かめられ、同じ交換で勾玉を二重に消費しません。</p>
      <h3>法皇・上皇や公家から主従交渉を申し込む</h3>
      <p>現在の<strong>法皇・上皇</strong>と、家柄を選択済みの<strong>公家・皇族</strong>は、「主従交渉」から相手の領主を選び、支配下入りの対価を提示できます。法皇・上皇は家柄が未登録でも、仙洞御所の城下町や院政庁から利用できます。相手の公開プロフィールの<strong>「支配下入りを交渉」</strong>から始めることもできます。</p>
      <p>対価は<strong>金銭・兵糧・木材・石材</strong>の各0〜1,000,000で、少なくとも1種類を指定します。相手は条件の再提示・承諾・辞退ができ、最新の条件を提示した本人は取り消せます。受け取った領主は参内の位階条件を満たしていなくても応答できます。</p>
      <p>最新の条件をもう一方の当事者が承諾すると、<strong>主君から相手へ対価を支払い、主従関係が同時に成立</strong>します。提案や再提示の段階では支払いません。資源不足・受取上限・条件の更新があるときは成立せず、条件を確認し直せます。受取操作は不要で、通信が途切れても同じ受付番号から結果を確認できます。</p>
      <p>対象は、ほかの主君の支配下や居城の家臣になっていない、他拠点の独立した武家の領主です。相手の本拠・領地・元の家を保持し、公開プロフィールに主君と支配下の領主を表示します。交渉金額は当事者だけが確認できます。通常の周回・戦役の変更でも主従関係は続きます。</p>
      <p>武家が公家になる、専用役職に就く、ほかの領主の居城の家臣になる場合は、その主従関係が終了します。支払済みの対価は返還しません。提案・再提示・成立・辞退・取消・関係終了のお知らせは交流の通知から確認できます。</p>
      <h3>本拠を維持して京都御所を育てる</h3>
      <p>太政大臣、京都御所のメンバー、摂政、任命太政官は、京都御所の<strong>「共同領地を開く」</strong>から城郭と施設を強化できます。一般拠点の役職者も、本拠を移す必要はありません。天下地図では自分の領土と京都御所の共同領地を確認できます。</p>
      <p>京都御所の城郭はLv.128、64種類の施設はそれぞれLv.32まで。同じ京都御所の成長と工事を全員で共有します。着手する領主が表示された個人資源と指令1回を支払い、確認してから開始します。</p>
      <p>一般拠点の役職者には、京都御所を<strong>通常の城と同じ効果</strong>で反映します。月間の基礎生産は金銭100・兵糧170・木材40・石材30で、城郭が1段階上がるごとに金銭15・兵糧20・木材5・石材5が加わります。兵の収容上限は500人分増えます。生産は通常の研究・勢力などの補正を受け、城郭の維持費や領土数による育成費用も通常の城と同じ扱いです。元の本拠の効果を維持し、京都御所の分は在任期間に一度だけ適用します。</p>
      <p>役職を離れると、共有領地としての利用と新しい共同普請の権限が終了します。自分の本拠・資産・領土は維持され、すでに始めた工事と完成した強化は京都御所に残ります。任命太政官の共同普請は、皇位継承や幕府承認などの権限を追加するものではありません。</p>
      <h3>皇族の即位と、上皇・法皇への退位</h3>
      <p>天皇の拠点は京都御所です。現在の天皇本人が、御所の概要にある<strong>「次の天皇を指名する」</strong>から、京都御所へ正式加入している<strong>皇族</strong>を後継者に指名できます。本拠を保持して正式加入した皇族も対象です。指名後は<strong>太政大臣の認証待ち</strong>となり、認証までは現在の天皇の役職・権限・拠点を維持します。</p>
      <p>太政大臣が<strong>「皇位継承の認証」</strong>で指名内容を確認し、<strong>「認証して即位」</strong>を選ぶと、後継者が新天皇となります。現在の上皇・法皇を後継者とする場合は、認証後に本人の同意を待ち、承諾時に即位を確定します。前天皇は、上皇・法皇の共通枠が空いていれば<strong>上皇</strong>、どちらかが在位中なら<strong>皇族に戻って退位</strong>します。認証時の空席状況と両者の資格で確定するため、指名後に状況が変わっても退位先を正しく判定します。摂政は指名や認証を代行できません。</p>
      <p><strong>上皇・法皇を天皇へ再任命する場合は、本人の同意が必要です。</strong>太政大臣による任命、または後継指名の認証を受けると、御所案内・朝廷の役職に同意依頼が表示されます。本人が承諾するまで現在の身分と仙洞御所、在位中の天皇は変わりません。本人は承諾・辞退を選べ、太政大臣は同意待ちの依頼を取り消せます。身分や皇位が変わった依頼は確認し直してください。</p>
      <p><strong>上皇と法皇の定員は、合わせて1名</strong>です。上皇は御所案内から<strong>「出家して法皇になる」</strong>を確認して実行できます。同じ共通枠を引き続き使用するため、法皇になっても空席にはなりません。</p>
      <p>法皇への就任が成立すると、特別武将<strong>「後白河法皇 U」</strong>を獲得します。統率・武勇・知略・政治は<strong>すべて100（MAX）</strong>です。すでに法皇になったことがある領主にも、成立済みの記録を確認して同期時に付与します。獲得後は身分の変更や周回でも保持します。</p>
      <p>上皇への退位が認証されると御所勤務を離れ、本拠を<strong>京都御所から仙洞御所</strong>へ移します。法皇になっても仙洞御所を本拠とします。武将・資源・個人の育成状況を引き継ぎます。共通枠が埋まっていて皇族に戻る場合は、御所勤務を解除して以前の一般拠点へ戻り、通常の本拠移転を利用できます。家柄・宮家と在位記録は維持します。</p>
      <p><strong>上皇・法皇は幕府の支配を受けません。</strong>仙洞御所でもこの身分を保ち、京都御所に対する幕府支配や幕府との主従関係の対象になりません。上皇・法皇の称号に幕府承認や天皇の代行権限は付属しません。</p>
      <p><strong>仙洞御所は、京都御所とは別の本人専用の独立拠点</strong>です。上皇・法皇は京都御所の共同領有・共同普請の対象から外れ、仙洞御所の施設・工事・守備兵を個別に保持します。京都御所から継承する強化は別の特典として続きます。</p>
      <p>仙洞御所で自分の施設として強化できるのは、<strong>天守・田畑・商家・伐採所・採石場・兵舎・城壁・学問所・水田・詰所・蔵書院・茶室の12種類</strong>です。仙洞御所では以前の拠点と別の育成記録を持ち、<strong>すべてLv.1からLv.200まで</strong>で育てられます。施設の強化には資源・指令・普請枠を使います。仙洞御所の城郭はLv.200（MAX）です。以前の拠点の施設と支払い済みの普請を保持し、仙洞御所の育成も再ログイン・周回・法皇への移行で引き継ぎます。</p>
      <p>上皇・法皇には、仙洞御所でも<strong>京都御所の城郭・施設の強化ステータス</strong>を適用します。京都御所から継承する強化は仙洞御所の12種類以外も対象とし、御所の値と仙洞御所で有効な個人の値の高い方を効果計算に使います。同じ強化を二重に加算せず、御所で後から完成した強化も同期で反映します。皇族に戻っただけでは、上皇・法皇の独立と強化継承は得られません。</p>
      <p>仙洞御所と鹿児島城の両方の利用資格がある場合、城下町の移動ボタンから<strong>鹿児島城の城下町</strong>を開けます。鹿児島城でも全64施設をLv.32まで建設・増築し、奉行の配置、技術研究、募兵・訓練へ進めます。施設レベルと工事は拠点ごとに保存し、資源・指令・普請枠は共通です。両拠点と京都御所から継承する施設強化は高い方を領国に適用します。城郭と守備兵の操作対象も表示中の城に切り替わり、同じ画面から仙洞御所へ戻れます。</p>
      <p>仙洞御所の施設・城郭が完成したときや、政務・施策・院宣・事業・徴税・天下令の施行が成立したときは、<strong>御触書</strong>に掲載します。院政AIの入力原文と未採用の案、他の領主の個別資産は公開しません。</p>
      <h3>院政庁・摂政に託す譲位・AI天皇</h3>
      <p>上皇・法皇は仙洞御所の城下町、京都御所の御所案内、またはメニューの<strong>「院政庁」</strong>から院政を行えます。<strong>政務12種類・施策8種類・院宣12種類・恒久事業6種類</strong>を初めから利用できます。日次回数や午前5時の更新待ちはなく、必要な資源があれば同じ日に繰り返し実行できます。院威は1,500点・Lv.5を越えて成長します。</p>
      <p>施策は複数同時に施行でき、組み合わせと事業の発展が院政内の成果に反映されます。恒久事業は資源を投じて進捗・段階を積み上げ、待ち時間なしで育ちます。政務と事業は回数を指定してまとめて実行でき、確認画面に合計費用と成果を表示します。施策の終了は無料です。上皇から法皇へ移っても、院威・施策・事業を引き継ぎます。</p>
      <p>院宣も同じ日に何度でも発布できます。確認画面に表示された名義と文面で公開され、他の領主が読むことができます。通信が途切れた場合は、<strong>「結果を確認」</strong>から同じ受付番号の結果を確かめてください。</p>
      <h3>法皇・上皇の陰陽師</h3>
      <p>仙洞御所の院政庁で<strong>「陰陽師」</strong>を開き、城名・領主名で対象を検索します。拠点と所有する領主を選び、<strong>金銭・兵糧・木材・石材</strong>の奪取量をそれぞれ入力してください。奪わない種類は0とし、対象と数量を確認してから命じます。勾玉は対象外です。</p>
      <p>資源は領主の全拠点で共通です。指定量を相手から差し引き、法皇・上皇へ同量を移します。相手の保存済み資源が足りない場合、対象の所有者が変わった場合、受取後に各資源の所持上限1億を超える場合は実行しません。回数制限・待ち時間・追加費用はなく、成功率による抽選もありません。通信が途切れた場合は結果の再確認を使い、同じ命令による二重奪取を防ぎます。</p>
      <h3>法皇の全国徴税</h3>
      <p>法皇本人は院政庁の<strong>「徴税」</strong>から、自分以外の全プレイヤーの保存済み資産を徴収できます。金銭・兵糧・木材・石材・勾玉の全種類、または一種類を選び、税率を1〜100％で指定します。ログアウト中の領主も対象です。対象人数と徴収見込額を確認して実行すると、実行時の保存済み資産から計算した税額を法皇へ同額移します。日次の回数制限や待ち時間はありません。端数は領主・資産ごとに切り捨て、所持上限に収まらない場合は全員の資産を保持して見積の見直しを案内します。</p>
      <h3>院政AIと全体・個別の天下令</h3>
      <p>院政庁の<strong>「院政AI」</strong>では、方針を文章で自由に入力できます。たとえば<strong>「金銭の生産を2倍、研究費を無料、募兵費を半分にする」</strong>と書き、要約と変更前後の効果を確認して適用します。対応する項目は、<strong>金銭・兵糧・木材・石材の生産、普請費・研究費・募兵費の7項目</strong>です。解釈できない指示や矛盾があれば、該当箇所を表示して書き直しを案内します。</p>
      <p>特定のプレイヤーに指示する場合は、<strong>「プレイヤー名で検索」</strong>から相手を探し、<strong>「この領主を選ぶ」</strong>で一人を選んで文章を書きます。文頭に<strong>「プレイヤー『領主名』の兵糧生産を2倍にする」</strong>のように名前を書いて指定することもできます。要約の<strong>対象名</strong>と効果を確認してください。個別の指示は、その領主の全拠点に適用します。複数人への指示や、全体向けと個別向けが混在した文章は、一度の指示として施行しません。</p>
      <p>個別に指定した項目はその値を優先し、個別指定のない項目は全体の天下令に従います。以前に設定した個別指定は、文章に書き直さなくても引き継ぎます。たとえば研究費だけを無料にした領主も、金銭生産など個別指定のない項目には、その後の全体天下令の変更が反映されます。<strong>「個別指定を解除して全体に従う」</strong>と書くと、その領主の個別指定をすべて解除します。<strong>「研究費を通常に戻す」</strong>は、研究費を通常値に固定する指示です。全体向けの入力では、書いていない項目を現在の天下令から引き継ぎ、<strong>「天下令を解除する」</strong>で全体の全項目を通常ルールへ戻せます。</p>
      <p>要約には<strong>1文字につき院威1</strong>を使い、使用前に必要な院威と残量を表示します。入力は最大4,000文字です。前後の空白を除き、途中の空白・改行と文章に書いた領主名も文字数に含めます。院威不足では利用できません。未対応の指示を含む要約も院威を消費しますが、通信の再試行では二重に消費せず、確認した要約を適用する際の追加消費はありません。院威は政務・院宣・事業への投資などで増やせます。</p>
      <p>割合は通常値を基準に設定します。たとえば「金銭生産を50%増やす」は通常の1.5倍です。すでに1.5倍のときに「現在の金銭生産を50%増やす」と書くと、現在の値を基準に2.25倍へ変更します。適用前の比較表で、実際の変更後の値を確認してください。</p>
      <p>現在の上皇・法皇が対象と効果を確認して採用すると、生産・普請費・研究費・募兵費に反映します。全体向けの天下令は、<strong>全領主の本拠・所領・支拠点・京都御所などの特別拠点</strong>に共通で適用し、個別に指定済みの項目にはその領主の値を使います。全体向けに戻すには<strong>「全領主に切り替える」</strong>を選んでください。日次の変更回数制限はなく、解除の文章も要約には文字数分の院威を使います。</p>
      <p>一般領主も現行の天下令と公開履歴を閲覧でき、毎月の収支には自分に適用中の補正を表示します。個別天下令の施行・解除は、対象名付きで御触書へ掲載します。入力原文は公開しません。変更前の収入と支払い済みの工事は維持し、施行時刻以後の計算に新しい効果を適用します。共通時間が停止中の場合は、時間が進んで施行時刻に達してから適用します。天下令は、上皇・法皇が交代しても次の改定まで継続します。</p>
      <p>天皇本人は、<strong>別の領主が摂政に在任中</strong>なら<strong>「摂政に政務を託して譲位」</strong>を選べます。後継者の指定は不要です。確認した摂政と上皇・法皇の共通枠が変わった場合は確認し直します。譲位後の本人は、共通枠が空いていれば上皇、埋まっていれば皇族へ戻ります。</p>
      <p>この譲位後は、正式な即位まで<strong>仮のAI天皇</strong>が幕府開設申請を審査します。ゲーム内の資格と申請状況に基づく判断で、条件を満たす申請を承認し、結果と理由を残します。摂政の手動対応も可能です。正式な天皇が即位するとAIの審査は停止します。天皇が空位のときは、京都御所へ正式加入している皇族が、自ら即位を確認・確定できます。</p>
      <h3>摂政の任命・解任と業務の代行</h3>
      <p>太政大臣は「朝廷の役職」の<strong>「摂政の任命・解任」</strong>から、一般拠点または京都御所のメンバーを検索し、摂政を1名任命できます。摂政は<strong>現在の拠点をそのまま引き継ぎます</strong>。一般拠点の摂政が京都御所へ移る必要はありません。</p>
      <p>一般拠点の摂政が京都御所へ<strong>正式加入しても摂政を継続</strong>します。加入前の確認画面と加入後の官職には摂政と表示し、同じ任命と天皇の業務を代行する権限を引き継ぎます。</p>
      <p>摂政は位階によらず朝廷の談話・謁見への対応を行い、天皇に代わって幕府開設を承認できます。京都御所に拠点がある摂政は、江戸城への出陣も行えます。皇位を譲る操作は天皇本人だけが行い、摂政の任命・解任は太政大臣だけが行います。解任すると代行権限が失われ、拠点や個人の進行は保持されます。</p>
      <h3>京都御所メンバー専用のイベント作成ルーム</h3>
      <p>京都御所の担当メンバー、太政大臣、業務を代行する摂政は、御所の概要から<strong>「イベント作成ルーム」</strong>を開けます。一般拠点の摂政も、現在の拠点のまま参加できます。通常の参内者には、企画の下書きや作成操作を公開しません。</p>
      ${steps([
        ['20種類のテンプレートから選ぶ', '初心者向けの演習、野戦、攻城、夜戦、渡河戦などから企画を選び、開催期間を1〜7日で設定します。'],
        ['ゲームAIで企画する', '目的、地形、難易度などの要望を入力すると、ゲームAIが適した戦いを選び、3つの局面・戦術・敵軍を自動で構成します。生成時の選択理由も確認できます。'],
        ['共有の下書きを確認する', '生成した企画は作成室内の下書きになります。戦場、敵の強さ、報酬、開催日数を確認してください。生成しただけでは開催しません。'],
        ['確認して開催する', '開催確認を経ると、全プレイヤーが既存の期間限定合戦から参加できます。同時開催は1件、未開催の企画は全体で30件までです。終了や下書きの破棄も確認して行います。']
      ])}
      <p>ゲームAIは、要望の言葉とゲーム内の戦い一覧・20種類の企画を照合し、既存の合戦ルールの範囲で構成します。担当資格を失うと、作成室の閲覧・操作も利用できなくなります。</p>
      <p>参内資格や役職が変わると、閲覧・投稿・担当者向け操作へ反映します。談話や謁見への投稿だけで位階・役職・資源が増えることはありません。</p>
    `, 'section-community'),
    section('world-clock', '全プレイヤー共通の年月', '共通時間・地域の継承・占領報酬', `
      <p class="lead-paragraph">世界時計は全プレイヤー共通です。1560年1月から1615年12月までの672か月を終えると、再び1560年1月へ戻ります。一度制覇した地域は基本的に占領を保護して次の周回にも引き継ぎ、未制覇の地域では本拠以外の領地を初期配置へ戻します。自分で本拠を移した場合は、移転先が戦役の本拠になります。本拠の成長、武将・施設・研究・所持資源は次の周回へ引き継ぎます。</p>
      <p>1倍速では<strong>実時間60秒がゲーム内の1か月</strong>に相当し、20秒ごとに指令が1回復します。世界全体の速度と停止・再開はゲームの共通設定に従います。プレイヤー個人で年月を進めたり、一人だけ停止したりする操作はありません。</p>
      <p>画面を閉じている間も世界の時間は進み、再接続すると生産・普請・研究などを共通時刻まで反映します。通信を確認できない間は操作を待機し、接続が戻ったときに追いつきます。</p>
      <h3>制覇した地域を次の周回へ引き継ぐ</h3>
      <p><strong>地域内の占領可能な城をすべて領有した時点</strong>で、九州・東海など、その地域の占領を保護します。以後は通常の武家やCPUによる占領から保護し、次の周回も領土・城郭レベル・城壁・耐久・守備兵・進行中の普請・支拠点を引き継ぎます。公家・皇族・天皇・上皇・法皇は、本拠以外の領地を統一地域でも占領できます。江戸城・京都御所・仙洞御所・鹿児島城は、地域制覇の条件に含めません。公家・皇族などに占領された城だけを元の領主の地域保護と継承から外し、ほかの城の保護は続きます。失った城は、保存・同期・周回・退任では自動復活せず、再攻略すると保護と継承の対象へ戻ります。</p>
      <p>ゲーム内の<strong>「共通時間」</strong>では、確定した「占領を保護する地域」を確認できます。引き継いだ城の初攻略報酬を再び受け取ることはありません。京都御所へ正式加入するときは、江戸城・鹿児島城と大都市拠点を保持し、有効な任命官職を持つプレイヤーは現在の本拠も保持します。それ以外の領地を手放し、地域の占領保護は解除します。手放した領地は、次の周回でも自動では戻りません。</p>
      <h3>占領した城を手放す</h3>
      <p>城の詳細から返還内容を確認し、占領した城を手放せます。現在の本拠と江戸城・京都御所・仙洞御所・鹿児島城は対象外です。その城の守備兵・城郭の成長・支拠点と未完了の普請を失い、資源の払い戻しはありません。関連する進軍・派遣・同盟の駐留兵がある場合は、帰還・回収してから操作します。</p>
      <p>統一済み地域の城も返還できます。手放した城だけを占領保護と周回継承から外し、ほかの城の保護は続きます。返還した城は、保存・同期や次の周回で自動的には戻りません。再び攻略して領有した場合は、その城も保護と引き継ぎの対象へ戻ります。</p>
      <h3>占領した城の数に応じた報酬</h3>
      <p>暦が切り替わる直前に保有していた<strong>本拠以外の城1つにつき、勾玉100・金銭1,000・兵糧1,000</strong>を受け取ります。たとえば対象が5城なら、勾玉500・金銭5,000・兵糧5,000です。制覇地域から引き継ぐ城も報酬の対象となり、各周回に一度受け取れます。本拠は報酬の城数に含めません。</p>
      <p>連携済みの領主の報酬はサーバーで一度だけ確定します。同じ領主を複数端末で開いた場合や通信を再試行した場合も、同じ区切りの報酬を重ねて加算しません。留守中に区切りをまたいだ場合は、再接続時に進行と報酬を確認します。</p>
      <p>未制覇地域では、本拠以外の領地・城郭・守備兵・未完了の普請・支拠点を初期配置へ戻します。天下地図のCPU勢力との同盟・偵察、共通フィールドの前の暦から続く外交関係は、地域の継承にかかわらず区切りで終了します。</p>
    `, 'section-clock'),
    section('community', '領主たちの交流', '同盟の役職・共有金庫・ランキング', `
      <p>「交流」で領主名を登録すると、世界チャット、同盟、フレンド、郵便などを使えます。「接続一覧」では現在オンラインの領主と所属・位階・購入商品の印を確認できます。同じ領主の複数端末は一人にまとめて表示されます。</p>
      <p>登録後は、交流の間の本人プロフィールにある「領主名を変更」から名前を変更できます。領主ID、セーブ、購入済みの商品は引き継がれます。他の領主と重複する名前は使用できません。</p>
      <p>接続状態は定期的に更新され、直近90秒以内に接続確認のあった領主をオンラインとして表示します。端末を閉じた直後などは、表示が変わるまで少し時間がかかります。</p>
      <h3>同盟を探して参加する</h3>
      <p><strong>「同盟作戦」→「募集・加入」</strong>で、同盟の募集文・活動時間・加入方法を確認できます。自由参加の同盟は「参加する」を押します。承認制は「加入を申請」で申請を送り、承認後に「加入申請・招待」欄の「この同盟へ参加」で確定します。招待制も、届いた招待から参加を確定してください。自分の同盟は「交流」→「同盟」から創設できます。</p>
      <h3>チャットの返信とメンション</h3>
      <p>世界・同盟・フレンドのチャットでは、発言の「返信」を押すと、返信先を確認しながら書けます。返信先は送信前に「解除」で取り消せます。「@ メンション」または入力中の @ から宛先を選び、一度に8人まで指定できます。宛先の × を押すと解除できます。メンション先は発言に表示され、自分宛てのものには「あなた宛て」と表示されます。</p>
      <p>パソコンでは候補を上下キーで選び、Enterで確定、Escで閉じられます。文章はEnterで送信、Shift+Enterで改行します。スマートフォンでは入力欄で改行し、「送信」ボタンで届けます。送信に失敗した場合は入力が残るため、案内を確認して再送してください。下書きは、この画面を利用している間、会話ごとに保持します。</p>
      <h3>御触書と領主の達成</h3>
      <p>画面上部の「御触書」にはゲームからのお知らせと、領主の名前付きの達成記録を表示します。「御触書」を押すか、「交流」→「御触書」を開くと、達成内容と日本時間の日時を一覧で読めます。30秒ごとに更新し、以前の知らせも確認できます。</p>
      <p>達成記録はサーバーに反映されたゲームの進行をもとに届けます。私信や同盟金庫の明細は公開のお知らせに表示しません。</p>
      <h3>同盟の役職と共有金庫</h3>
      <p>同盟には「盟主」「副盟主」「メンバー」の役職があります。「交流」→「同盟」→「役職・メンバー」で、盟主が副盟主を任命・解除できます。盟主と副盟主は通常メンバーを除名でき、副盟主は盟主や他の副盟主を除名できません。同盟内で選ばれた役職と、プレイヤーの位階は別です。</p>
      <p>「共有金庫」では、金銭・兵糧・木材・石材・勾玉を納められます。全メンバーが「受け取って使用」で自分の所持資産へ移し、普請や募兵、武将招集などに使えます。残高と出し入れの記録は所属メンバーだけに共有されます。資産の移動には端末同期が必要です。金庫に資産を残したまま、最後のメンバーが脱退することはできません。</p>
      <h3>同盟ランキング</h3>
      <p>「交流」→「同盟順位」で、所属プレイヤーの威信を合計した「総威信」の高い順に同盟を表示します。所属人数と保有城数も確認できます。表示中は30秒ごとに更新され、手動更新も可能です。ランキングには共有金庫の残高や出し入れの記録を公開しません。</p>
      <h3>同盟のアイコンを設定する</h3>
      <p>盟主は「交流」→「同盟」→「役職・メンバー」で、端末の画像を同盟のアイコンに設定できます。画像を選び、丸いプレビューで位置・拡大率を調整して保存します。同盟の見出し・参加先の一覧・同盟順位に反映され、ほかの端末やメンバーにも共有されます。「標準アイコンに戻す」で初期の表示へ戻せます。</p>
      <h3>あなたの領主アイコン</h3>
      <p>「交流」→「領主」から、端末の写真をアイコンにできます。丸いプレビューで位置・大きさを調整して保存すると、交流や接続一覧へ反映され、同じ領主の端末にも同期されます。標準アイコンへの戻しも可能です。</p>
      <h3>購入した商品の印</h3>
      <p>金彩の旗印・月影の城下・サポーターを購入すると、領主名のそばに商品ごとの印を表示します。チャット、領主一覧、フレンド、同盟、書状、交易、地図や合戦の記録でも確認できます。外観を通常に戻しても、所持している商品の印は表示されます。</p>
      <p>サポーターの印は有効な利用期間中に表示されます。購入状況は接続時に確認し、返金などによって利用権が失効した商品は表示されません。旗は金彩の旗印、月夜の城は月影の城下、青い宝石はサポーターを表します。</p>
      <h3>ゲームから届く便りと贈り物</h3>
      <p>届いた便りは「交流」→「郵便」で開き、贈り物が同封されている場合は「受け取る」で受領します。同じ贈り物を重複して受け取ることはできません。合戦から自動で届く知らせは、<a href="#system-mail">システムメールの案内</a>をご覧ください。</p>
    `, 'section-community'),
    section('voice-chat', '仲間の声とともに', '同盟チャットで音声通話をする', `
      <p class="lead-paragraph"><strong>「交流」→「同盟」→「同盟会話」</strong>の通話欄から、同じ同盟の仲間と音声で話せます。1部屋に最大<strong>8人</strong>まで参加できます。</p>
      ${steps([
        ['通話へ参加する', '通話欄の参加ボタンを押します。初めてマイクを使う場合はブラウザの確認画面で許可してください。音声を聞くだけで参加することもできます。'],
        ['マイクと受信音声を切り替える', '通話中はマイクのミュート、相手の音声のオン・オフを切り替えられます。音が出ない場合は「音声を再生」を押してください。'],
        ['ゲームを進める・通話を終える', '交流画面を閉じても、画面の通話バーから操作できます。通話中はBGMを一時停止し、退出後に元の再生設定へ戻します。終わるときは「退出」を押します。ページを閉じると通話は終了します。']
      ])}
      <p>参加前にマイクが有効になることはありません。音声や映像を録画・録音して保存する機能はなく、この通話でカメラは使用しません。同盟を脱退・除名された場合や領主の接続が解除された場合は、通話から退出します。同じ領主で別の端末から参加すると、先の端末の通話は終了します。</p>
      <h3>接続できない・音が聞こえないとき</h3>
      <p>マイクを使うには、ブラウザのサイト設定でマイクを許可してください。イヤホンを使うと音の回り込みを抑えられます。端末の消音設定や音量も確認してください。端末の省電力や画面ロック、通信の中断で通話が切れた場合は、画面へ戻って参加し直します。</p>
      <p>通信環境によっては、参加者同士の音声接続が成立しない場合があります。その場合はWi-Fiとモバイル回線を切り替えて再度お試しください。</p>
    `, 'section-community'),
    section('trade', '兵士・資産の輸出・輸入', '領主同士で条件を決めて交易する', `
      <p class="lead-paragraph"><strong>「交流」→「交易」</strong>から、ほかのプレイヤーと兵士・金銭・兵糧・木材・石材・勾玉を交換できます。兵士の移送は<strong>「軍団編成」→「兵士を輸出入」</strong>からも始められます。共通フィールドで相手の本拠を選び、「この領主に交易を申し出る」こともできます。領主登録と端末同期が必要です。</p>
      ${table('交易の進め方', ['操作', '資産の動き'], [
        ['条件を決めて申し込む', '相手の領主名・公開ID、提供する資産と数量、受け取りたい資産と数量を確認します。申出時に提供分を預けます。希望する対価をなしにすると、無償で輸出できます。'],
        ['届いた申出を承認する', '輸入する内容と支払う対価を確認して承認します。対価の支払いと輸入分の受け取りが一緒に確定します。資産が足りない場合は成立しません。'],
        ['対価・返還分を受け取る', '申出を送った領主は、成立した交易の対価を「受取待ち」から受け取ります。承認前に取り消した場合や、相手が辞退した場合の預けた資産も、同じ「受取待ち」から回収します。']
      ])}
      <p>1回の申出では、各資産を最大<strong>1,000,000</strong>まで指定できます。同時に送れる承認待ちの申出は<strong>20件</strong>です。交易に指令や手数料は使いません。相手が画面を閉じていても、申出は保存されます。</p>
      <p><strong>兵士は本隊の人数を輸出入します。</strong>城の守備兵や武将は移送しません。兵士の輸入・返還分の受取には、兵舎や施設・奉行などで決まる実際の兵数上限に空きが必要です。上限を超える場合は切り捨てず、承認前または受取待ちのまま保管します。兵士を対価に指定したり、対価なしで無償移送したりすることもできます。</p>
      <p>「届いた申出」「送った申出」「受取待ち」「履歴」の4つの一覧を切り替えられます。古い取引の未受取分も「受取待ち」で確認できます。受け取ると所持上限を超える場合は、全額を受取待ちのまま保管します。資産を使って空きを作ってから受け取ってください。未受取分や預けた資産は、端末の切り替えや暦の周回後も同じ領主に保持されます。</p>
      <p>取引の内容と数量は当事者だけが確認できます。相手の公開IDを照合してから申し込み、同じ城名の別の領主と取り違えないようにしてください。天下地図のCPU勢力との取引は対象外です。</p>
    `, 'section-community'),
    section('roaming', '野良兵士とのCPU戦', '拠点周辺の拡大マップから野良兵を選ぶ', `
      <p class="lead-paragraph"><strong>「野良兵戦」</strong>を開くと、本拠周辺の野良兵マップを表示します。全国129拠点から場所を選び、拡大した地図上の部隊旗、または周辺一覧を押して対戦相手を選びます。「軍団編成」からも開けます。城を奪う戦役とは別の合戦です。</p>
      ${table('野良兵戦の進め方', ['準備', '確認する内容'], [
        ['拠点と相手を選ぶ', '「本拠周辺」で自分の城へ、「全国表示」で列島全体へ移動します。城名検索や地図から拠点を選び、その周辺の足軽・弓兵・槍兵・騎馬兵・鉄砲兵・混成部隊を選びます。部隊を押すだけでは出陣しません。'],
        ['軍団と兵数を整える', '軍団に武将を1名以上編成し、300人以上から現在の出陣可能数まで兵士を指定します。武将の能力・技能、士気、研究や施設が戦力に反映されます。'],
        ['戦術を選ぶ', '4つの戦術から選び、戦力比較・勝敗見込み・予想損失・兵糧を確認します。部隊ごとに有効な戦術があります。'],
        ['内容を確認して出陣する', '指令1と表示された兵糧、出陣する兵を確保して進軍します。到着後に戦闘し、生存兵が本隊へ帰還します。勝利時は資源・勾玉・威信を獲得します。']
      ])}
      <p>指令の回復は通常の共通時間に従います。共通時間の停止中も、残っている指令で出陣できます。報酬は所持上限まで反映し、実際に獲得した数量と兵の損失を戦果・最新20戦の記録に残します。</p>
      <p>全国の配置兵数・部隊数は画面上部で確認できます。総兵数を全国の拠点へ均等に振り分け、端数も最後の部隊へ含めます。配備の少ない設定では、野良兵のいない拠点もあります。配置変更時には地図を更新して相手を選び直します。</p>
      <p>接続中の合戦で撃退された部隊は、全プレイヤー共通で再出現待ちになります。再出現までの残り時間は周辺一覧で確認できます。実時間での待機で、共通時間の速度や停止には影響されません。未接続の戦役での勝敗と待機は、その端末内で管理します。</p>
      <p>この合戦で城の所有は変わりません。攻城戦の任務や軍師AIの出陣回数にも加算しません。通信が途切れたときは「同じ出陣の結果を確認」で再確認でき、同じ出陣の消費や報酬は重複しません。地図の自動更新は、拡大率・表示位置・入力中の内容を保ちながら、変化した部隊の状態を更新します。</p>
    `, 'section-military'),
    section('covert', '大都市・仙洞御所からの派遣', '部隊を雇用し、偵察・駐留・反撃に備える', `
      <p class="lead-paragraph"><strong>「派遣部隊」</strong>で、所持する派遣可能な拠点を選び、拠点に応じた部隊を雇用します。江戸城は忍者、京都御所・二条城・大坂城・名古屋城は足軽、上皇・法皇の仙洞御所は公家を派遣できます。「軍団編成」や「天下地図」からも開けます。雇用前に必要資源と上限を確認し、待機中の人数から派遣します。</p>
      ${steps([
        ['部隊を雇用する', '派遣元を選び、人数と必要資源を確認して雇用します。通常の本隊とは別に、待機中と駐留中の人数を管理します。派遣元を持っていない場合は、大都市拠点を確保するか、上皇・法皇として仙洞御所へ入ってから利用できます。'],
        ['目的地を選んで偵察する', '城名や領主名で対象を探し、兵数と移動時間を確認して派遣します。通常の出陣と同様に、離れた拠点も選べます。到着後に取得した兵力・城郭・資源などの戦況を、自分だけが読める報告に残します。'],
        ['部隊を常駐させる', '目的地への駐留を選ぶと、移動を終えてからその人数を現地に残します。行軍・駐留一覧から状況を確認し、駐留後は必要に応じて撤収できます。移動中や駐留中の兵を重ねて別の任務に使うことはできません。'],
        ['被攻撃の記録から反撃する', '駐留を始めたあとに派遣元が攻撃を受けると、対応する被攻撃記録を使って、駐留先へ反撃できます。対象と部隊を選んで実行し、戦果と損失を確認します。一つの被攻撃記録による反撃は1回です。']
      ])}
      <p>仙洞御所の公家は、既存の足軽と同じ派遣条件を使います。雇用費は1人につき金銭1・兵糧1、派遣部隊の上限は通常兵の収容力の4分の1（最大20,000人）です。偵察・常駐・反撃の指令や兵糧、往復の移動時間、帰還に追加の費用を使わない規則も共通です。</p>
      <p>天下地図のCPU拠点に加え、領主を接続したオンライン状態では共通フィールドの領主の拠点も対象にできます。オンラインの反撃には、サーバーで確定した被攻撃の記録を使います。共通フィールドの合戦と、サーバー側で進行したCPU侵攻が対象です。端末内だけで進んだCPU戦の記録を、オンラインの反撃権として持ち込むことはできません。未接続の戦役では、CPUによる実際の侵攻の記録を使います。</p>
      <p>偵察報告・駐留状況・反撃用の記録は所有者だけが確認できます。表示する情報はゲーム内の戦況に限られます。反撃の勝敗と兵の損失は、任務の記録で確認できます。任務の費用と条件は実行前に画面で確認してください。</p>
      <p>接続中の雇用や派遣は、現在の操作端末と保存内容を確認して確定します。通信が途切れた場合は画面の結果確認から同じ操作を照会でき、二重の雇用・派遣を防ぎます。</p>
    `, 'section-military'),
    section('letters', '本拠から届ける書状', '領主本人・所属同盟へ書状を送る', `
      <p class="lead-paragraph">共通フィールドで相手の本拠と領主を選び、<strong>領主本人</strong>または<strong>その領主が所属する同盟</strong>へメッセージを送れます。フレンドになっていなくても利用できます。書状の送受信には領主登録・接続が必要です。</p>
      ${table('本拠からの書状の宛先', ['宛先', '読める人・返信できる人'], [
        ['領主本人', '送った領主と宛先の領主だけが、二人の書状を読んで返信できます。'],
        ['所属同盟', '送った領主と、その同盟に現在所属しているメンバーで書状を共有して返信できます。']
      ])}
      <p>相手の官職が自分より高い場合や、同じ官職で相手の位階が高い場合は、送信時に本文を敬語へ整えます。官職を持たない領主同士では位階を比較します。例えば「援軍を送って」は「援軍を送っていただけますか」として届きます。同盟内で上位の領主も読む場合には、全員に同じ文章が届きます。不特定多数が読む全体チャットでは、参加者が多いときは敬語で送信します。</p>
      <p>同じ城に複数の領主がいる場合も、領主名を確認して宛先を選びます。同盟宛ての場合は、送信画面に共有先を表示します。同盟未所属の領主には個人宛ての書状を送れます。</p>
      <p>届いた書状は「交流」の書状入口から確認できます。未読を表示し、過去のやり取りを読みながら返信できます。同盟宛ての外部書状は、既存の同盟内部チャットとは別の会話です。</p>
      <p>送信前に相手の所属が変わった場合は、宛先を再確認します。送信の二度押しや通信の再試行で、同じ書状が重複して届かないようにしています。</p>
    `, 'section-field'),
    section('system-mail', 'ゲーム内の郵便で確認', '勝敗・被攻撃・本拠移転を知らせるシステムメール', `
      <p class="lead-paragraph">共通フィールドの対人戦が確定すると、攻撃した領主と守備した領主へ、それぞれ1通のシステムメールが自動で届きます。ゲーム内の<strong>「交流」→「郵便」</strong>で確認する通知です。</p>
      ${table('自動で届く合戦の知らせ', ['受け取る内容', '確認できること'], [
        ['攻撃側への戦果', '勝利・敗北、相手と対象城、合戦の内容、自軍の損失、実際の戦利品・報酬、占領結果。'],
        ['守備側への報告', 'どの領主にどの城を攻撃されたか、守り切ったか・敗れたか、自軍の損失、資源と城の変化。'],
        ['本拠を失って移った場合', '同じ便りに移転前と移転先の城、武将・軍団・奉行・施設・研究を引き継ぐことを記載します。']
      ])}
      <p>画面を開いていなかった間の知らせも、次に接続したときに未読の郵便として確認できます。通知を開くと既読になります。同じ戦闘の通信を再送しても、同じ知らせが重複して届くことはありません。</p>
      <p>合戦の報酬は戦闘の確定時に反映済みです。この通知には返信や贈り物の受取操作はありません。共通フィールドの<strong>「合戦報告」</strong>も引き続き確認できます。</p>
      <p>天下地図のCPU戦は、従来の戦報と履歴で確認します。城ごとの勝利時の扱いは<a href="#field-battles">合戦と勝利報酬の案内</a>で案内しています。</p>
    `, 'section-field'),
    section('strategy', 'すべての戦いに軍師を', '軍師AIの提案と自動進軍の使い方', `
      <p>CPU城・支拠点・野良兵・対人戦・派遣部隊の反撃・同盟集結軍・共有天下統一大会・期間限定合戦で、軍師AIの助言を確認できます。変更できる戦法と兵数は<strong>「提案を反映」</strong>で入力へ適用し、内容を確認して出陣します。部隊の兵数や戦法が固定の戦いでは、現在の戦力と準備の助言を示します。</p>
      <p>温存・標準・速攻の方針を選べる戦いでは、勝算と損失、兵糧の消費を比較します。共通フィールドの予測は公開された守備情報に基づく目安で、実際の出陣時の戦況を再確認します。</p>
      <p>攻城・支拠点の出陣準備では、軍師欄の<strong>「出陣後に残す兵・兵糧」</strong>に最低限残したい量を入力し、軍師に再提案させられます。提案を反映してから、実際の出陣兵数と残量を確認してください。兵数を手動で変更すると残量も変わります。</p>
      <p class="lead-paragraph">「軍議」または「天下地図」から軍師AIを開き、作戦を文章で入力します。例えば、<strong>「兵を温存して弱い城から攻める」</strong>、<strong>「兵糧を1000残して清洲城を目指す」</strong>など、方針と目標を伝えます。</p>
      ${steps([
        ['作戦案を確認する', '軍師が読み取った方針、攻撃先、兵数、戦法、予測勝率、判断理由を確認します。理解できない指示はそのまま実行せず、入力の見直しを案内します。'],
        ['自動進軍を始める', '開始操作後、現在の戦況を見直しながら全国の対象の城へ順番に出陣します。指令と兵糧は通常の戦闘と同じように消費します。'],
        ['戦況と停止理由を確認する', '出陣の履歴と次の判断を確認できます。敗戦、目標達成、指定した出陣回数への到達で停止します。自分で停止することもできます。']
      ])}
      <p>連続した<strong>自動進軍</strong>の対象は天下地図のCPU勢力の城です。距離や隣接関係で制限せず、指定した城や地方の対象から出陣候補を選びます。移動時間は目的地までの距離に応じて変わります。同盟中の城は対象に含めません。兵数不足や兵糧不足の場合は、攻撃を待機します。</p>
      <p>軍師はゲーム内の作戦文と戦況を評価する判断AIです。外部の生成AIサービスに作戦文を送らず、城・戦法・出陣兵数の候補を比較します。予測勝率は勝利の保証ではなく、合戦は通常の戦闘ルールで判定します。</p>
      ${callout('自動進軍の実行条件', '画面を表示し、共通時間が進んでいる操作端末で実行します。画面を閉じたり、別の端末へ操作権を移したりしたときは停止します。離れていた間の攻撃をまとめて実行せず、次に開始するときに現在の戦況を確認します。')}
    `, 'section-field'),
    section('timed-events', '戦いの名から始まる催事', '期間限定合戦への参加と報酬', `
      <p class="lead-paragraph">メニューの<strong>「期間限定合戦」</strong>から、開催中の催事を確認できます。開催期間は<strong>実時間の1〜7日</strong>。ゲーム内の世界時計を倍速にしたり停止したりしても、終了日時は変わりません。</p>
      <p>たとえば「長篠の戦い」で長篠城に領主がいると、戦場選択画面の<strong>「長篠城の守備」</strong>に領主名・守備兵・守備戦力が表示されます。3つの戦場すべてで、軍師の勝利予測と合戦の判定にその城の実際の守備戦力を使います。出陣までに守備が変わった場合は、合戦結果で出陣時の値を確認できます。空城、守備する領主を一人に特定できない城、城に結び付かない野戦・野良兵戦では、戦場ごとに設定された敵軍と戦います。</p>
      ${steps([
        ['戦場と戦術を選ぶ', '領主登録と進行の保存後、3つの戦場から挑む場所を選びます。敵軍・戦場の特色・有効な戦術を確認し、保存済みの軍団で出陣します。'],
        ['戦功を重ねる', '出陣1回につき、通常の行動と共通の指令を1消費します。日ごとの回数制限はありません。指令の上限は天守レベルに従い、回復も通常どおり共通時間20秒ごとです。勝敗と戦場に応じて戦功を獲得し、敗北でも一部の戦功を得られます。通常の城・兵・資源は、このイベント合戦によって失いません。'],
        ['報酬を受け取る', '新しい戦い一覧から設計したイベントでは、勝利するたびに金銭・兵糧・木材・石材・勾玉を直接獲得します。敗北時にも金銭・兵糧・勾玉の奮戦報酬があります。各資産の所有上限100,000,000を超える分は加算されません。戦功が達成条件へ届くと、対象の領主へ追加報酬付きのシステム便が自動で届きます。「交流」→「郵便」で贈り物を受け取ってください。同じ達成報酬の便は1回だけ発行されます。']
      ])}
      <p>終了日時になると新しい出陣はできなくなります。終了後も結果と順位を確認でき、すでに届いた報酬の便は郵便から受け取れます。順位表には領主名・設定したアイコン・位階バッジを表示します。</p>
      <p>イベントの設計には、<strong>史実をもとにした55の合戦、ゲーム内の全129城、6種類の野良兵戦を合わせた190件</strong>の戦い一覧を使います。選んだ戦い名と地形を基に、内蔵のゲームAIが3戦場・敵軍・戦術の適性・開催日数に合う報酬を設計します。各戦場の軍師は現在の軍団と士気から5つの戦術を比較し、提案を選択欄へ反映できます。開催される条件と報酬は設計案・合戦画面で確認できます。同時開催は1件です。更新前に作成したイベントは、元の達成条件と報酬を維持します。</p>
      <p>合戦名はシナリオの題材です。敵軍・段階・報酬・天下統一の条件はゲームのルールとして設計し、実際の歴史の再現を意味しません。天下統一の報酬は、<a href="#shogunate">幕府開設の条件と手順</a>をご確認ください。</p>
    `, 'section-field'),
    section('shogunate', '天下統一の達成報酬', '幕府を開く条件と「幕府の記録」', `
      <p class="lead-paragraph">天下統一を達成すると、<strong>幕府を開く権利</strong>を獲得できます。権利は領主の功績として記録され、メニューの<strong>「幕府の記録」</strong>から確認できます。</p>
      ${table('幕府開設権を獲得する条件', ['統一の種類', '達成条件'], [
        ['対象の期間限定合戦', '関ヶ原の戦い・小田原征伐・大坂夏の陣を選んだイベントで、本人が全3戦場に勝利し、最終段階の必要戦功へ到達します。'],
        ['天下地図', '自分の天下統一の対象となる城をすべて領有します。進行状況はゲーム画面で確認できます。'],
        ['共有天下統一大会', '同盟が全129城を制覇した時点で、その同盟に在籍し、実際に参戦・支援した領主が対象です。']
      ])}
      ${steps([
        ['「幕府の記録」を開く', '領主を登録・接続した状態で、メニューの「幕府の記録」から、獲得した開設権と統一の記録を確認します。'],
        ['使用する開設権を選ぶ', 'どの統一による功績かを確認して、使いたい権利を選びます。権利は同じ統一の達成について重複して発行されません。'],
        ['開設を申請する', '確認画面から申請すると、天皇または摂政による承認待ちとなります。申請の日時と承認期限を確認できます。'],
        ['3日以内の承認を待つ', '天皇または摂政が実時間72時間以内に承認すると、幕府が成立して「征夷大将軍」の称号を記録します。']
      ])}
      <p>承認期限までに承認されなかった場合は幕府が成立し、<strong>京都御所もその幕府の支配下</strong>となります。現在の支配する幕府と領主を、幕府の記録・京都御所・共通フィールドで確認できます。御所のメンバーや共同普請は引き続き維持されます。</p>
      <p>期限はサーバーの実時間で判定します。ゲーム内の年月・速度や端末時計を変更しても延びません。天皇と摂政は「幕府の記録」または京都御所の概要から承認待ちの申請を確認できます。承認期限に達した後は期限切れの処理が優先されます。</p>
      <p>期間限定合戦での天下統一はイベントの結末です。天下地図の城の領有は変わりません。獲得・開設の記録は領主に保存され、古いセーブを読み込んだり物語を始め直したりしても、同じ功績を二重に受け取ることはありません。</p>
      <h3>開設後は「幕府政庁」で発展を続ける</h3>
      <p>幕府開設後は、メニュー「軍議と記録」→<strong>「幕府政庁」</strong>、または「幕府の記録」の開設済み幕府から政庁を開けます。接続中の領主に、開設済みの幕府があると利用できます。</p>
      ${table('幕府政庁でできること', ['要素', '遊び方'], [
        ['政策', '均衡・農政・商業・普請の4方針から選択します。政策は1日1回変更でき、日次政務で受け取る資源の配分が変わります。'],
        ['公共事業', '蔵・街道・学問所の3系統をそれぞれLv.5まで強化できます。次の費用、効果、獲得する威信を確認して着手します。'],
        ['日次政務', '毎日の報酬受取に加え、兵糧による救済、金銭による巡察で威信を獲得します。各政務は1日1回です。'],
        ['幕府の発展', '威信を積み重ねて5段階の発展を目指します。公共事業や威信の達成条件を満たすと、一度限りの褒賞を受け取れます。'],
        ['政務履歴', '政策変更・事業強化・政務・褒賞の費用と実際の受取額を、直近の履歴で確認できます。']
      ])}
      <p>日次の更新は<strong>日本時間の朝5時</strong>です。政策・公共事業の効果は政庁に表示される日次報酬へ反映します。発展と受取記録は領主ごとに引き継がれ、周回・本拠移転・次の幕府の開設後も維持されます。資源を使う操作は実行前に費用を確認できます。</p>
    `, 'section-field'),
    section('walking', '端末を持って歩く', 'ウォーキング報酬の受け取り方と計測条件', `
      <p class="lead-paragraph">城下町または「保存・設定」から<strong>「ウォーキング」</strong>を開き、計測を開始します。端末の動きから検知した<strong>1歩につき、金銭・兵糧・木材・石材・勾玉をそれぞれ2</strong>獲得します。100歩なら各200です。すべてのプレイヤーで同じルールです。</p>
      ${steps([
        ['計測を開始する', 'モーションセンサーのあるスマートフォン・タブレットで、ウォーキングの開始ボタンを押します。動きの利用許可が表示された場合は、許可してください。'],
        ['端末を持って歩く', 'このサイトを表示した状態で端末を携帯します。連続した歩行の揺れを確認して歩数を数えます。位置情報や移動経路は取得しません。'],
        ['資産の反映を確認する', '歩数と獲得分をウォーキング画面で確認できます。連携済みの領主は検知分をまとめてサーバーへ反映し、同じ領主の端末へ同期します。計測を終えるときは「計測を終了する」を押します。「閉じる」やゲーム内の画面移動では計測を続けます。']
      ])}
      <p>報酬は実際の端末の動きをもとに数えます。ゲーム内の時間が停止していても、計測できる状態なら歩行分を獲得でき、世界時計の倍速によって歩行報酬が増えることはありません。資産の所持上限は通常どおり適用されます。</p>
      <p>「計測を終了する」を押すまで、同じ計測の継続意思を保存します。通信やセンサーが一時的に止まった場合は記録を保留し、画面に戻って利用できる状態になれば再開します。再読み込み後に端末が動きの許可を再確認する場合は、表示される再接続ボタンを押してください。</p>
      ${callout('画面を表示している間に計測します', 'ブラウザーの制約により、画面ロック中、別アプリ・別タブの表示中、ページを閉じている間の歩数は計測できません。対応端末では計測中の画面消灯を抑えます。省電力設定などで解除される場合があります。')}
      <p>歩数は加速度センサーからの推定です。端末の持ち方や振動によって、専用の歩数計と差が出ることがあります。センサーがないPC、権限が拒否された端末、センサー値を取得できない環境では、その理由を画面に表示します。</p>
      <p>連携済みの計測は現在の操作端末で行い、報酬の確定履歴を保存します。通信の再送で同じ検知分を重ねて受け取ることはありません。対応条件の資料は<a href="${p.file('SOURCES-WALKING.md')}">ウォーキングの仕様と資料</a>にまとめています。</p>
    `, 'section-town'),
    section('save-and-sync', '端末同期とデータ保存', '自動保存・端末間の同期・データ復元', `
      <p>城を選んで開始した後の未連携の進行は、そのブラウザに自動保存されます。未確定の城選択は保存・自動送信しません。領主登録・端末連携後はクラウドにも保存し、同じ領主IDの端末へ自動同期します。世界時計・同期・交流にはインターネット接続が必要です。</p>
      <p>進行を操作する端末は同時に1台です。ほかの端末は最新状態を表示し、操作権を切り替えて続きを遊べます。自動同期では開いている画面・スクロール位置・入力途中の内容を保ちます。通信が切れた場合や別の端末へ操作権が移った場合は、保存の競合を防ぐため操作を待機します。</p>
      <h3 id="game-updates">新版へ切り替えるには</h3>
      <p>オンラインで画面を表示している間は、約1分ごとに新しい版を確認します。上部に<strong>「新版あり」</strong>が出たら、入力や通話を終えてから<strong>「保存してタイトルへ」→「新版を開く」</strong>の順に選んでください。タイトルやメニューの<strong>「更新を確認」</strong>で手動確認もできます。保存・同期を確認できないときは、その理由を表示して現在の画面を保ちます。</p>
      <p>更新は各プレイヤーの端末で行います。一つの端末を再読み込みしても、ほかの人の画面は一斉に更新されません。旧版を以前から開き続けている端末は、一度新版へ切り替えると、この自動確認と案内を利用できるようになります。</p>
      <p>以前に書き出したセーブも、引き継ぎ画面から確認できます。古い体力・時刻の形式や、旧京都御所の個人工事がある保存については、<a href="${p.dir('guide/data-recovery')}#legacy-save">旧セーブを読み込むときの案内</a>をご覧ください。</p>
      ${callout('機種変更・URL変更の前に', '「領主データ」は同じ領主へ接続するための本人情報、「セーブデータ」は城・武将・資源などの進行です。「統合バックアップ」では両方をまとめて保管できます。')}
      <a class="chapter-link" href="${p.dir('guide/data-recovery')}">端末変更・データ復元の手順を読む</a>
    `),
    section('questions', 'よくある質問', '対応端末・画面表示・音楽について', `
      <div class="faq"><h3>PCとスマートフォンの両方で遊べますか？</h3><p>PC・スマートフォン・タブレットのブラウザから利用できます。画面幅に合わせてメニュー・資源表示・操作欄を配置し、狭いPCウィンドウでもコンパクトな表示へ切り替わります。スマホでは下部のメニューでよく使う画面へ移り、「メニュー」から機能を検索できます。縦向き・横向きを切り替えても、画面内のスクロールで操作を続けられます。同じ領主IDを連携すれば、端末を変えて続けられます。</p>
      <h3>開始する城を選べますか？</h3><p>初回は123城から選べます。空いている城の領主になる場合は「この城から始める」、仕える家臣になる場合は「この城の家臣として始める」で確定します。<a href="#first-steps">初めての城選びと進め方</a>に各モードの操作を掲載しています。</p>
      <h3>武将を連れて別の城へ移れますか？</h3><p>城下町の「本拠を移す」から何度でも移れます。移転先に領主がいれば家臣として入城します。<a href="#home-relocation">移転手順と、城・兵・資源の扱い</a>を確認してください。「保存・設定」の「新しい物語を始める」を選ぶと、武将を含む個人の戦役を新しく始めます。</p>
      <h3>PCの表示領域は調節できますか？</h3><p>城下町は、左側に天守から手前の町並みまで全景を表示し、右側に施設の操作や進行状況をまとめています。左メニューの「領域を調整」を押すと、金色の境界をドラッグしてメニュー幅、上部の高さ、城下町・天下地図・共通フィールドの幅配分と表示高さを変えられます。境界を選んで矢印キーでも調整でき、「初期配置」で元に戻せます。配置はそのブラウザに保存されます。</p>
      <h3>画面の動きを控えめにできますか？</h3><p>ボタンやカードには、カーソルを合わせたときやクリック・タップしたときの反応があります。端末やブラウザの「動きを減らす」設定を有効にすると、位置移動・拡縮・波紋などを自動で抑え、色や枠線で操作状態を示します。</p>
      <h3>ほかのプレイヤーと、どこで対戦できますか？</h3><p>天下地図の領国と戦役はプレイヤーごとのCPU戦です。ほかのプレイヤーとの対戦は共通フィールドで、領主と城を選んで出陣します。勝敗と獲得した戦利品・報酬は戦報で確認できます。年月・接続状況・交流は全員で共有します。</p>
      <h3 id="music">音楽と効果音はどこで変更できますか？</h3><p>初期設定は<strong>BGMオン・音量10%</strong>で、サイトを開くと自動再生を試みます。ブラウザの自動再生制限がある場合は、最初のタップやクリックで始まります。「保存・設定」の<strong>「音・表示」</strong>で再生・停止と音量を調整でき、現在の音量はスライダー横に数値で表示します。<strong>「音楽帳で曲を選ぶ」</strong>では、提供音源の「支度」「朝活」「昼活」「夜活」と既存のオリジナルBGM16曲を合わせた<strong>全20曲</strong>から選べます。</p>
      <p><strong>全体BGM配信</strong>がONの間は、通常の選曲より共通の放送を優先します。ループは「戦国VS」を繰り返し、連続再生は戦国VS・支度・朝活・昼活・夜活・既存16曲の順に巡回します。OFFになると元の選曲に戻ります。配信中も自分のBGM停止・音量設定を変更できます。接続中の新版には通常約5秒で反映されます。</p>
      <p><strong>「サウンド（効果音）」</strong>はBGMとは別に、0〜100%で音量を設定できます。<strong>0%で消音</strong>になり、効果音の一覧で場面を選んで「音を試す」を押すと、その音を現在の音量で確認できます。音量はこの端末に保存され、BGMを停止して効果音だけを鳴らすこともできます。琴・太鼓・鈴などを取り入れた場面別の音は、<a href="../tools/music-audition.html#effects">音楽帳の効果音試聴</a>でも聴けます。通話中や別のタブを見ている間は、効果音も一時停止します。</p>
      <p><strong>「時間帯に合わせて自動選曲」</strong>を押すと自動モードへ戻ります。ゲーム開始前のトップメニューと本拠の選択中は、時刻にかかわらず<strong>「支度」</strong>が流れます。本拠を確定してゲームに入ると、端末に設定された現地時刻に合わせて次の曲へ切り替わります。</p>
      ${table('ゲーム内の時間帯とBGM', ['端末の時刻', '自動で流れる曲'], [['05:00〜12:00', '朝活'], ['12:00〜18:00', '昼活'], ['18:00〜翌05:00', '夜活']])}
      <p>ゲーム内の1560年から進む暦とは独立しています。同じ時間帯ではゲーム内の画面を移動しても曲の続きを再生します。手動で選んだ曲は画面や時間帯が変わっても維持し、音量・停止・ミュートの設定も保ちます。ゲームを始める前に<a href="${p.file('tools/music-audition.html')}">戦国の音楽帳で20曲を試聴</a>することもできます。</p>
      <h3>スマホのマナーモード中も音を鳴らせますか？</h3><p>対応するスマホ・タブレットではメディア再生としてBGMを鳴らします。自動再生が制限されている場合は、最初に画面をタップしてください。端末のメディア音量も確認してください。利用者が後から選んだ停止や音量0は保存して尊重します。端末・ブラウザの再生制限によって音が出ない場合があります。</p></div>
      <a class="chapter-link" href="${p.dir('about')}">作品の収録内容・地図や家紋の出典を読む</a>
    `)
  ].join('\n');
}

function recoveryContent(p) {
  return [
    section('choose', '引き継ぎの入り口', '手元にあるものから、手順を選ぶ。', `
      <p class="lead-paragraph">以前の領主で接続できる端末、保存してあるバックアップ、領主データ。どれが手元にあるかを確認すると、復元の手順が決まります。</p>
      <ul class="decision-list"><li><a href="#old-device"><strong>以前の領主で接続できる端末がある</strong><span>接続コードで引き継ぐ</span></a></li><li><a href="#complete-backup"><strong>統合バックアップを持っている</strong><span>1つのファイルを確認する</span></a></li><li><a href="#old-files"><strong>旧形式の領主データとセーブがある</strong><span>2つのファイルを使う</span></a></li><li><a href="#identity-only"><strong>領主データだけを持っている</strong><span>クラウド保存の有無を確認する</span></a></li><li><a href="#no-access"><strong>端末・領主データ・バックアップが見つからない</strong><span>復元できる範囲を確認する</span></a></li></ul>
      <p>引き継ぎはゲームの<strong>「交流」から「引き継ぎ」</strong>を開いて行います。「保存・設定」の「引き継ぎ・データ復元」、初回の城選択画面にある<strong>「以前の領主を復元」</strong>からも同じ画面を開けます。まだ城を選んでいない状態が自動保存・自動送信されることはありません。</p>
    `),
    section('site-address', 'URL変更・機種変更と保存先', '新しく見えても、領主が消えたとは限りません。', `
      <p>ブラウザ内の保存領域（localStorage）は、サイトの<strong>オリジン</strong>ごとに分かれています。オリジンは、<code>https</code>などの方式、ドメイン名、ポートの組み合わせです。同じ作品でもURLのドメインが変わると、新しいページから旧サイトのブラウザ保存を直接読むことはできません。</p>
      <p>このサイトのURL変更によって、サーバー側の領主登録やクラウド保存が自動で削除されることはありません。新しい端末・新しいURLでは、以前の領主の本人情報を使って再接続します。</p>
      <div class="comparison"><section><h3>領主データ</h3><p>同じ領主IDへ接続するための情報です。フレンド、同盟、郵便や購入済みの商品を確認するために使います。</p></section><section><h3>ゲームの進行</h3><p>城・武将・施設・資源などの記録です。クラウドに保存された進行、または手元のゲームセーブから戻します。</p></section></div>
      ${callout('領主データだけでは、すべての進行を戻せない場合があります', 'クラウドに進行がまだ保存されていないときは、以前のゲームセーブも必要です。以前の領主へ接続できたことと、以前の進行を復元できたことを別々に確認してください。', true)}
    `),
    section('old-device', '以前の端末が使える場合', '接続コードで、同じ領主を呼び戻す。', `
      ${steps([
        ['以前の領主で接続している端末を開く', '領主名・領主ID・進行を確認します。進行が旧端末にしかない場合に備え、ゲームセーブか統合バックアップも保管しておきます。'],
        ['接続コードを発行する', '旧端末の「交流」から「端末同期」を開き、「接続コードを発行」を選びます。表示される英数字12文字のコードは10分間有効で、使えるのは1回です。新しいコードを発行すると、以前の未使用コードは無効になります。'],
        ['新しいサイトでコードを入力する', '新しい端末・URLで「交流」から「引き継ぎ」を開き、発行された接続コードを入力します。同じ領主として接続できるか、サーバーで確認します。'],
        ['表示された進行を確認して接続する', 'クラウド保存がある場合は「サーバーの進行で接続」を選びます。クラウド保存がない場合は、以前のゲームセーブを追加して引き継ぎます。']
      ])}
      <p>期限切れ・使用済みのコードでは接続できません。旧端末でコードを発行し直してください。接続コードで新しい端末を連携しても、旧端末の認証はそのまま利用できます。</p>
    `),
    section('complete-backup', '領主と進行をまとめて保管', '統合バックアップから復元する。', `
      <p>統合バックアップは、<strong>領主の本人情報とゲームセーブを1つにまとめたファイル</strong>です。以前の領主で接続できるうちに、「引き継ぎ」の「統合バックアップを書き出す」で保管できます。「保存・設定」の「領主と進行をまとめて書き出す」も同じ機能です。</p>
      ${steps([
        ['「引き継ぎ」を開く', '「以前の領主で再接続」の画面で、「領主データ・セーブを選ぶ」を押します。'],
        ['統合バックアップを選ぶ', '領主と進行をまとめて書き出したファイルを選択します。ファイルの内容と、サーバーに残っている領主・進行を確認します。'],
        ['復元元を確認して実行する', 'サーバーに進行があれば「サーバーの進行で接続」、サーバーに進行がなくファイルにセーブがあれば「このセーブを引き継ぐ」が表示されます。領主名と進行の概要を確認して実行します。']
      ])}
      <p>統合バックアップには本人として接続する情報が含まれます。自分の端末間の引き継ぎ用に保管し、公開チャットや共有ページへ添付しないでください。</p>
    `),
    section('old-files', '以前に書き出したファイルも利用可能', '旧形式の2つのファイルで引き継ぐ。', `
      <p>以前の「領主データ」と「セーブデータ」を別々に保管している場合も利用できます。「領主データ・セーブを選ぶ」で、同じ領主のファイルを選んでください。</p>
      ${table('以前のバックアップと役割', ['ファイル', '含まれる内容'], [
        ['「領主データを書き出す」で保存したJSON', '同じ領主へ再接続するための本人情報。これだけで城や資源の進行すべてが含まれるわけではありません。'],
        ['「セーブデータを書き出す」で保存したJSON', '城・武将・施設・資源などの進行。領主の本人情報や、購入済みの権利を与える情報は含みません。']
      ])}
      <p>領主データを先に選び、クラウド保存がなかった場合は<strong>「ゲームセーブを追加する」</strong>からセーブを選べます。内容の概要を確認し、「このセーブを引き継ぐ」で進めてください。</p>
      <p>クラウドに進行がある場合は、その領主のサーバー上の最新保存を優先します。読み込んだ古いセーブで、クラウドの内容を自動的に置き換えることはありません。</p>
      <h3 id="legacy-save">体力・時刻が古い形式のセーブを読み込むとき</h3>
      <p>武将の体力や共通時刻の記録を持たない旧セーブも、同じ引き継ぎ手順で確認できます。初めてクラウドに保存するときに現在の共通時間へ合わせ、資源・兵・所持武将・進行中の工事を引き継ぎます。時間を合わせる処理だけで、過去の収入・維持費・周回報酬をまとめて加減することはありません。</p>
      <p>旧京都御所の保存に、城郭Lv.63からLv.64へ進む個人工事がある場合も、工事の段階と残り時間を引き継げます。共同拠点の画面には現在の共同の成長を表示し、旧個人工事の記録は個人の保存に保ちます。<a href="${p.dir('guide')}#castle-upgrades">城郭・共同拠点の育て方</a>も確認してください。</p>
      <p>復元に失敗したファイルで、最後のクラウド保存を上書きしません。クラウドに保存済みの領主では、<a href="#cloud-priority">確認画面の「サーバーの進行で接続」</a>から最新の進行を確認してください。以前の領主への接続には、接続コードまたは領主の本人情報が引き続き必要です。</p>
    `),
    section('cloud-priority', '確認画面の読み方', 'クラウドがあるかどうかで、復元元が変わる。', `
      ${table('確認後に表示される選択肢', ['保存状況', '操作と結果'], [
        ['サーバーに進行が保存されている', '「サーバーの進行で接続」。同じ領主のサーバー上の最新保存を読み込みます。統合バックアップに含まれる古い進行を自動で上書きしません。'],
        ['サーバーの進行はなく、ファイルにセーブがある', '概要を確認して「このセーブを引き継ぐ」。ファイルの進行を適用してから、同じ領主として自動同期へ進みます。'],
        ['サーバーの進行やセーブはなく、この端末に進行がある', '「ゲームセーブを追加する」で以前のセーブを確認するか、今この端末にある進行を使うことを明示的に確認して接続します。それまでは自動保存を始めません。'],
        ['サーバーにもこの端末にも進行がない', '以前のゲームセーブを追加するか、新たに始める場合は先に開始城を選ぶ画面へ進みます。城を選ぶ前の状態は自動保存・自動送信しません。']
      ])}
      <p>接続後は、領主名・所属・城・所持武将・資源が意図した状態か確認してください。進行できる端末は同時に1台です。別の端末が操作中なら、最新状態を確認してから操作権を切り替えます。</p>
      <h3 id="relocated-home">以前と本拠が違うとき</h3>
      <p>自分で「本拠を移す」を確定した場合は、所持武将を引き継ぎ、移転先で施設・研究・戦役を最初から始めます。移転した城の名前と、<a href="${p.dir('guide')}#home-relocation">本拠移転で引き継ぐ項目</a>を確認してください。</p>
      <p>共通フィールドで本拠にしていた二条城・大坂城・名古屋城を奪われると、通常の城へ本拠を移します。その場合は「交流」→「郵便」に届くシステムメールで、移転前と移転先を確認できます。武将・軍団・奉行・施設・研究は引き継ぎます。まず同じ領主で接続していることと、<a href="${p.dir('guide')}#system-mail">合戦・本拠移転の通知</a>を確認してください。</p>
    `),
    section('identity-only', '領主データだけがある場合', 'まず、サーバーの進行を確認する。', `
      <p>領主データだけでも、サーバーにクラウド保存があれば同じ領主と進行に戻れます。「領主データ・セーブを選ぶ」からファイルを読み込み、表示されるサーバー上の保存を確認してください。</p>
      <p>クラウド保存がない場合、以前の進行を戻すには以前のゲームセーブが必要です。「ゲームセーブを追加する」からファイルを追加して確認するか、ほかの進行を使うことを明示的に確認するまで、自動保存を始めません。</p>
      <h3>現在の端末の進行を使う選択</h3>
      <p>この端末にすでに進行があり、それを同じ領主へ保存したい場合は、<strong>「以前の進行を使わず、この端末の進行で接続する」</strong>を開き、「この端末の進行を確認する」から内容を確認して接続します。この操作は、失われた以前の進行を復元するものではありません。</p>
      <p>まだ開始城を選んでいない場合は、先に城を選ぶ画面へ案内されます。</p>
    `),
    section('redirect', '旧URLが新URLへ転送される場合', '転送だけでは、旧ブラウザの保存は移りません。', `
      <p>旧URLから新しいURLへ自動で移動しても、新しいページが旧オリジンのlocalStorageを直接読むことはできません。新しいページを何度開き直しても、旧サイトだけに残っている保存が自動で見つかる仕組みではありません。</p>
      <p>以前から<strong>開いたままの旧ページ</strong>が使えるなら、再読み込みする前に領主データとセーブを書き出してください。旧URLで以前からインストール済みのアプリが、旧ページの保存を保ったまま利用できる場合もありますが、キャッシュやブラウザの状態により使えるかは異なります。</p>
      <p>旧ページを開けない場合は、保管済みの統合バックアップ、旧形式の2ファイル、または別の接続済み端末を使います。クラウド保存がある領主でも、本人として接続するための情報は必要です。</p>
    `),
    section('cloistered-recovery', '法皇の全端末を解除した場合', '運営画面から、元の法皇へ再接続する。', `
      <p>法皇の領主データや統合バックアップが見つからない場合は、<strong>江戸城の運営本人</strong>が現在の法皇用の復帰コードを発行できます。発行先はサーバーに登録されている現在の法皇です。</p>
      ${steps([
        ['運営アカウントで復帰画面を開く', '「交流」→「運営」→「法皇アカウントの復帰」を開きます。運営の接続は解除せず、そのまま残してください。'],
        ['法皇の領主名を確認して発行する', '表示された領主名と領主IDを確認し、復帰コードの発行を確定します。コードは10分間有効で、一度だけ使えます。'],
        ['別のブラウザーまたはプライベートウィンドウを開く', '同じゲームを開いて「交流」の接続コード入力欄へコードを入力します。同じブラウザーの通常の別タブでは本人情報の保存先を共有するため、別ブラウザーかプライベートウィンドウを使ってください。'],
        ['法皇の進行を確認して接続する', '法皇の領主名を確認して「サーバーの進行で接続」を選びます。元の領主ID・法皇の役職・仙洞御所・保存済みの進行を引き継ぎます。接続後は統合バックアップを保管してください。']
      ])}
      <p>発行画面ではコードを保存しません。使用済み・期限切れの場合は、運営画面で新しいコードを発行します。コードを使って法皇に接続しても、運営アカウントの接続や法皇の既存データを削除しません。</p>
    `),
    section('no-access', '復元できる範囲', '認証情報が見つからないとき。', `
      <p>接続済みの端末、領主データ、統合バックアップがない場合、一般公開の引き継ぎ画面だけでは以前の領主本人として再接続できません。表示名や公開の領主IDだけでは、本人確認の代わりになりません。法皇については、<a href="#cloistered-recovery">運営本人による復帰コード発行</a>を利用できます。</p>
      <p>ゲームセーブだけでは、以前の領主ID・フレンド・購入済みの権利を確認できません。領主データや接続コードによる本人確認が必要です。サーバーの領主登録が残っていることと、認証できることは別です。</p>
      ${callout('復元できたら、次の引き継ぎに備える', '領主名・領主ID・進行を確認したあと、新しい統合バックアップを保管してください。古い端末を初期化したりブラウザの保存を消したりする前に、新しい端末で続きが開けることを確認します。')}
      <a class="chapter-link" href="${p.dir('guide')}">自動同期とゲームの遊び方を確認する</a>
    `)
  ].join('\n');
}

function aboutContent(p) {
  return renderAboutContent(p, { section, table, site });
}

function pressContent(p) {
  return renderPressContent(p, { section, table, site });
}

function newsContent(p) {
  return renderNewsContent(p, { section, site });
}

const pages = [
  {
    ...site.pages.share,
    file: 'sengoku-vs/index.html', slug: 'sengoku-vs', key: 'share', label: '戦国VSの紹介'
  },
  {
    ...site.pages.premium,
    file: 'premium/index.html', slug: 'premium', key: 'premium', label: '有料版・支援'
  },
  {
    ...site.pages.guide,
    file: 'guide/index.html', slug: 'guide', key: 'guide', label: '遊び方',
    eyebrow: '公式ゲームガイド', heading: '戦国VSの遊び方',
    lead: 'はじめての一城から、軍師と目指す天下統一まで。端末ごとの操作、城の育成、合戦の報酬、幕府の開設、データの引き継ぎを、知りたいことから確認できます。',
    heroAction: 'ゲームを開く', secondary: ['データ復元の案内', 'guide/data-recovery'],
    toc: [['first-steps','城選び・初めての進め方'],['device-controls','PC・スマホ・タブレットの操作'],['device-notifications','メッセージの端末通知'],['command-desk','領国の指揮台・状況の確認'],['campaign-records','戦記検索・書き出し'],['next-hints','次の一手・上へ戻る'],['castle-upgrades','本拠・城郭のレベル上げ'],['resources','城下町と資源'],['resource-planner','資源計画・複数目標と備蓄'],['resource-ledger','毎月の収支・資源の内訳'],['defense-ledger','修復・守備台帳・資材の見通し'],['construction','施設Lv・連続増築'],['officers','武将・軍団・勾玉'],['army-planner','軍師の編成提案・戦法別の比較'],['maps','二つの地図と外交'],['field-battles','合戦と勝利報酬'],['residency','城の領主・家臣と継承'],['home-relocation','本拠移転・武将の引き継ぎ'],['marching','出陣から到着までの移動時間'],['operations-board','進軍と戦果・部隊の検索'],['branches','支城の普請予約・攻略順・修復'],['player-evaluation','総合評価・位階と兵糧の増産'],['court','京都御所・参内と謁見'],['world-clock','共通時間・地域の継承'],['community','同盟・接続一覧・役職'],['voice-chat','同盟の音声通話'],['trade','兵士・資産の輸出入'],['roaming','野良兵士とのCPU戦'],['covert','派遣部隊・偵察・駐留・反撃'],['letters','領主・同盟への書状'],['system-mail','勝敗・移転のシステムメール'],['strategy','軍師AI・自動進軍'],['timed-events','期間限定合戦・毎戦報酬'],['shogunate','天下統一・幕府の開設'],['walking','ウォーキング報酬'],['save-and-sync','保存と端末同期'],['questions','よくある質問']],
    content: guideContent, closingTitle: 'さあ、城下町へ。', closingText: '最初の普請を選び、あなたの一手から戦記を始めましょう。'
  },
  {
    ...site.pages.recovery,
    file: 'guide/data-recovery/index.html', slug: 'guide/data-recovery', key: 'recovery', label: 'データ復元',
    eyebrow: 'データ復元ガイド', heading: '領主の引き継ぎ',
    lead: '新しい端末で、育てた城と武将の続きを遊ぶための手順です。以前の端末が使えれば接続コードを、バックアップを持っていれば保存したファイルを使います。',
    heroAction: 'ゲームを開く', secondary: ['復元方法を選ぶ', '#choose'],
    toc: [['choose','手元のデータから選ぶ'],['site-address','URL変更と保存先'],['old-device','接続コードで引き継ぐ'],['complete-backup','統合バックアップ'],['old-files','旧形式の2ファイル'],['cloud-priority','クラウドと復元元'],['relocated-home','本拠が移った場合'],['identity-only','領主データだけの場合'],['redirect','旧URLが転送される場合'],['cloistered-recovery','法皇の全端末を解除した場合'],['no-access','復元できる範囲']],
    content: recoveryContent, closingTitle: '以前の領主で、再接続する。', closingText: 'ゲームを開き、「交流」から「引き継ぎ」を選んでください。'
  },
  {
    ...site.pages.about,
    file: 'about/index.html', slug: 'about', key: 'about', label: 'ゲーム概要',
    eyebrow: '作品資料', heading: '戦国VSの世界',
    lead: '256人の武将と24人の公家と、城をめぐる戦国の世へ。戦国VSの世界観、城と人物の収録内容、地図や家紋を描くために使った資料をまとめました。',
    heroAction: 'ゲームを開く', secondary: ['地図の出典を見る', '#geography'],
    toc: [['world','戦国VSとは'],['gameplay','城下町・武将・領主交流'],['strategy-and-walking','軍師AI・ウォーキング'],['events-and-shogunate','合戦報酬・天下統一・幕府'],['collection','収録内容と成長段階'],['artwork','イラストと外観'],['geography','地図の資料と出典'],['crests','家紋と識別章'],['copyright','著作権・引き継ぎ']],
    content: aboutContent, closingTitle: '一城の志を、ここから。', closingText: '城下町の営みと、群雄たちの戦記をブラウザで。'
  },
  {
    ...site.pages.press,
    file: 'press/index.html', slug: 'press', key: 'press', label: '紹介・掲載用素材',
    eyebrow: '公式素材・メディア向け情報', heading: '戦国VSの紹介素材',
    lead: '記事・動画・SNSで戦国VSを紹介する方へ。作品情報、日本語の紹介文、画像・ロゴ・短い動画をまとめました。作品名と公式URLを添えてご紹介ください。',
    heroAction: '素材をまとめて保存', heroHref: 'assets/promo/sengoku-vs-press-kit-20261126.zip', secondary: ['ゲーム紹介を読む', 'sengoku-vs'],
    toc: [['press-facts','作品情報'],['press-media','画像・動画・ロゴ'],['press-copy','日本語の紹介文'],['press-english','English information']],
    content: pressContent, closingTitle: '一城から、広がる戦記。', closingText: '紹介の前に、ブラウザで戦国VSをお試しください。'
  },
  {
    ...site.pages.news,
    file: 'news/index.html', slug: 'news', key: 'news', label: '更新情報',
    eyebrow: '公式の更新情報', heading: '戦国VSのいま',
    lead: '操作画面の改善、城と武将の新しい仕組み、遊び方に関わる変更をお伝えします。気になる更新から、詳しいガイドへ進めます。',
    heroAction: 'ゲームを開く', secondary: ['RSSで更新を受け取る', '#follow-updates'],
    toc: [...releases.map(item => [releaseId(item), 'Ver.' + item.version + ' · ' + item.title]), ['follow-updates', 'RSS・紹介動画']],
    content: newsContent, closingTitle: '育てた領国の、その先へ。', closingText: 'いつもの城下町から、新しい戦国VSをお楽しみください。'
  }
];

function render(page) {
  const p = paths(page.file);
  const url = canonical(page.key);
  const breadcrumbItems = [{name:site.name,url:canonical('home'),href:p.dir('')}];
  if (page.key === 'recovery') breadcrumbItems.push({name:'遊び方',url:canonical('guide'),href:p.dir('guide')});
  breadcrumbItems.push({name:page.label,url});
  const jsonld = structuredData(page.key, breadcrumbItems);
  const nav = ['share','guide','recovery','about','premium','news'].map(key=>pages.find(item=>item.key===key)).map(({key, label, slug}) =>
    `<a href="${p.dir(slug)}"${page.key === key ? ' aria-current="page"' : ''}>${esc(label)}</a>`
  ).join('');
  const header = `<header class="site-header"><div class="site-header-inner page-width">
    <a class="site-brand" href="${p.dir('')}" aria-label="戦国VS ゲームのトップへ"><img src="${p.file(site.favicon.path)}" srcset="${[48,96,144].map(width => p.file(`assets/responsive/brand-${width}.webp`) + ` ${width}w`).join(', ')}" sizes="44px" alt="" width="44" height="44"><span><b>戦国VS</b><small>SENGOKU VS</small></span></a>
    <button class="public-nav-toggle" type="button" hidden aria-expanded="false" aria-controls="public-site-nav"><span class="menu-lines" aria-hidden="true"></span>メニュー</button>
    <nav class="header-navigation" id="public-site-nav" aria-label="サイトの案内">${nav}<a class="public-search-trigger" href="${p.dir('guide')}#page-contents" data-public-search data-search-index="${p.file('public-search-index.json')}?v=${release}"><span class="public-search-symbol" aria-hidden="true"></span>ガイド検索</a><a class="nav-play" href="${p.dir('')}">ゲームを開く</a></nav>
  </div></header>`;
  const footer = `<footer class="site-footer"><div class="footer-inner page-width"><a class="footer-brand" href="${p.dir('')}">${esc(site.name)} <span>SENGOKU VS</span></a><nav class="footer-nav" aria-label="フッターの案内">${nav}<a href="${p.dir('press')}"${page.key === 'press' ? ' aria-current="page"' : ''}>紹介・掲載用素材</a><a href="${p.dir('en')}" lang="en" hreflang="en">English</a></nav><p class="copyright">© ${esc(site.publisher)}</p><p class="footer-note"><a href="${p.dir('about')}#copyright">著作権・作品資料</a>${['share','premium'].includes(page.key)?` <span>更新 <time datetime="${page.dateModified}">${modifiedLabel(page.dateModified)}</time></span>`: ''}</p></div></footer>`;
  const chapter = path.basename(page.artwork.path, '.webp');
  const chapterSources = [240,400,640,960,1200].map(width => `${p.file(`assets/responsive/${chapter}-${width}.webp`)} ${width}w`).join(', ');
  const panelSources = [400,640,900].map(width => `${p.file(`assets/responsive/${chapter}-panel-${width}.webp`)} ${width}w`).join(', ');
  const artwork = `<picture class="chapter-art"><source media="(min-width: 651px)" srcset="${panelSources}" sizes="(max-width: 900px) 46vw, (min-width: 65rem) 55vw, 52vw"><img src="${p.file(page.artwork.path)}" srcset="${chapterSources}" sizes="calc(100vw - 24px)" alt="${esc(page.artwork.alt)}" width="${page.artwork.width}" height="${page.artwork.height}" fetchpriority="high" decoding="async"></picture>`;
  if (['share', 'premium'].includes(page.key)) return (page.key === 'share' ? renderSharePage : renderPremiumPage)({
    site, header, footer, artwork,
    metadataHtml: metadataEntries(page.key).map(metaTag).join('\n  ') + `\n  <link rel="canonical" href="${url}">` + (languageLinks(page.key) ? `\n  ${languageLinks(page.key)}` : ''),
    jsonLd: jsonScript(jsonld),
    iconHtml: brandLinks(p.file).join('\n  ') + `\n  <link rel="manifest" href="${p.file('manifest.webmanifest')}?v=${release}">`
  });
  const secondaryHref = page.secondary[1].startsWith('#') ? page.secondary[1] : p.dir(page.secondary[1]);
  return `<!doctype html>
<html lang="${esc(page.language || site.language)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(page.title)}</title>
  ${metadataEntries(page.key).map(metaTag).join('\n  ')}
  <meta name="theme-color" content="#111b25">
  <link rel="canonical" href="${url}">
  ${brandLinks(p.file).join('\n  ')}
  <link rel="manifest" href="${p.file('manifest.webmanifest')}?v=${release}">
  <link rel="stylesheet" href="${p.file('guide.css')}?v=${release}">
  <link rel="stylesheet" href="${p.file('interaction-motion.css')}?v=${release}">
  <script defer src="${p.file('interaction-motion.js')}?v=${release}"></script>
  <link rel="stylesheet" href="${p.file('selection-lock.css')}?v=${release}">
  <script defer src="${p.file('selection-lock.js')}?v=${release}"></script>
  <link rel="stylesheet" href="${p.file('image-protect.css')}?v=${release}">
  <script defer src="${p.file('image-protect.js')}?v=${release}"></script>
  <script type="application/ld+json">${jsonScript(jsonld)}</script>
  <link rel="stylesheet" href="${p.file('button-artwork.css')}?v=${release}">
  <link rel="stylesheet" href="${p.file('public-luxury.css')}?v=${release}">
${['press','news'].includes(page.key) ? `  <link rel="stylesheet" href="${p.file('promotion.css')}?v=${release}&amp;style=${promotionStyleVersion}">\n  <script defer src="${p.file('promotion-share.js')}?v=${release}"></script>\n` : ''}  <script defer src="${p.file('public-luxury.js')}?v=${release}"></script>
  <link rel="stylesheet" href="${p.file('cyber-wafu.css')}?v=${release}">
  <link rel="stylesheet" href="${p.file('typography-gyosho.css')}?v=${release}">
</head>
<body class="public-luxury" data-page="${page.key}">
  <a class="skip-link" href="#content">本文へ移動</a>
  ${header}
  <main id="content" class="page-width">
    <nav aria-label="パンくず"><ol class="breadcrumbs">${breadcrumbItems.map((item,i)=>`<li>${i===breadcrumbItems.length-1?`<span aria-current="page">${item.name}</span>`:`<a href="${item.href}">${item.name}</a>`}</li>`).join('')}</ol></nav>
    <section class="hero chapter-hero folio-hero" aria-labelledby="page-title">${artwork}<div class="hero-copy"><p class="eyebrow">${page.eyebrow}</p><h1 id="page-title">${page.heading}</h1><p class="hero-lead">${page.lead}</p><div class="hero-actions"><a class="action-link" href="${page.heroHref ? p.file(page.heroHref) : p.dir('')}"${page.heroHref ? ' download' : ''}>${page.heroAction}</a><a class="text-link" href="${secondaryHref}">${page.secondary[0]}</a></div></div></section>
${quickTopics(page.key, p)}
    <div class="reading-layout"><aside id="page-contents" class="toc" tabindex="-1"><nav aria-label="このページの目次"><details class="toc-chapters"><summary>このページの目次 <span>${page.toc.length}項目</span></summary><ul>${page.toc.map(([id,label])=>`<li><a href="#${id}">${label}</a></li>`).join('')}</ul></details></nav></aside><article class="article" aria-label="${page.label}の本文"><div class="article-edition"><span>${page.label} <b>${String(page.toc.length).padStart(2, '0')}</b> 項目</span><p class="article-updated">内容更新 <time datetime="${page.dateModified}">${modifiedLabel(page.dateModified)}</time></p></div>${readingContent(page, p)}</article></div>
    <section class="closing"><div><h2>${page.closingTitle}</h2><p>${page.closingText}</p></div><a class="action-link" href="${p.dir('')}">ゲームを開く</a></section>
  </main>
  <nav class="reading-actions" aria-label="読書中の案内"><a href="#page-contents">目次へ</a><a href="${p.dir('guide')}#page-contents" data-public-search>検索</a><a href="${p.dir('')}">ゲームを開く</a></nav>
  ${footer}
</body>
</html>
`;
}

function tagAttributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)].map(match => [match[1], match[3]]));
}

function replaceHeadTag(html, tagName, matches, replacement) {
  let found = false;
  html = html.replace(new RegExp(`<${tagName}\\b[^>]*>`, 'gi'), tag => {
    if (!matches(tagAttributes(tag))) return tag;
    if (found) return '';
    found = true;
    return replacement;
  });
  return found ? html : html.replace('</head>', `  ${replacement}\n</head>`);
}

function withSelectionAssets(html, prefix = '') {
  html = replaceHeadTag(html, 'link', attrs => attrs.rel === 'stylesheet' && /(?:^|\/)selection-lock\.css(?:\?|$)/.test(attrs.href || ''), `<link rel="stylesheet" href="${prefix}selection-lock.css?v=${release}">`);
  const script = `<script defer src="${prefix}selection-lock.js?v=${release}"></script>`;
  let found = false;
  html = html.replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, (tag, attributes) => {
    if (!/(?:^|\/)selection-lock\.js(?:\?|$)/.test(tagAttributes(attributes).src || '')) return tag;
    if (found) return '';
    found = true;
    return script;
  });
  return found ? html : html.replace('</head>', `  ${script}\n</head>`);
}

function withButtonArtwork(html, href) {
  return replaceHeadTag(html, 'link', attrs => attrs.rel === 'stylesheet' && /(?:^|\/)button-artwork\.css(?:\?|$)/.test(attrs.href || ''), `<link rel="stylesheet" href="${href}?v=${release}">`);
}

function withPromotion(html, file) {
  const english = file === 'en/index.html';
  const notice = english
    ? 'We count introduction-page visits and play-link clicks by referral source, without account identifiers or game data. We respect your browser’s tracking opt-out settings.'
    : '紹介ページの閲覧とゲームを開く操作を、案内元ごとに匿名集計します。個人を識別する情報やゲームデータは保存せず、ブラウザの追跡拒否設定を尊重します。';
  const script = `<script defer src="${paths(file).file('public-growth.js')}?v=${release}" data-api="${esc(publicApiBase)}"></script>`;
  return html.replace('</head>', `  ${script}\n</head>`)
    .replace('<p class="copyright">', `<p class="footer-note" data-promotion-notice>${notice}</p><p class="copyright">`);
}

function updateHome() {
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const page = site.pages.home;
  if (!/<title>[\s\S]*?<\/title>/i.test(html)) throw Error('The game document needs an existing title element');
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(page.title)}</title>`);
  for (const entry of metadataEntries('home')) html = replaceHeadTag(html, 'meta', attrs => attrs[entry[0]] === entry[1], metaTag(entry));
  html = replaceHeadTag(html, 'link', attrs => attrs.rel === 'canonical', `<link rel="canonical" href="${canonical('home')}">`);
  html = replaceHeadTag(html, 'link', attrs => attrs.rel === 'alternate' && attrs.type === 'application/rss+xml', `<link rel="alternate" type="application/rss+xml" title="戦国VS 公式更新情報" href="${origin}/news/feed.xml">`);
  html = withBrandLinks(html);
  html = replaceHeadTag(html, 'meta', attrs => attrs.name === 'theme-color', `<meta name="theme-color" content="${esc(site.themeColor)}">`);
  html = html.replace(/(<a\b[^>]*class="edition-wordmark"[^>]*><img\s+src=")[^"]+("[^>]*>)/, (_, before, after) => before + site.favicon.path + after);
  html = html.replace(/(<div class="mobile-brand"><img\s+src=")[^"]+("[^>]*>)/, (_, before, after) => before + site.favicon.path + after);
  const graph = `<script type="application/ld+json">${jsonScript(structuredData('home'))}</script>`;
  let hasGraph = false;
  html = html.replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, (tag, attributes) => {
    if (tagAttributes(attributes).type !== 'application/ld+json') return tag;
    if (hasGraph) return '';
    hasGraph = true;
    return graph;
  });
  if (!hasGraph) html = html.replace('</head>', `  ${graph}\n</head>`);
  // Keep the title concise while exposing help and recovery without entering the game.
  html = html.replace(/(<p class="launch-introduction">)[\s\S]*?(<\/p>)/, (_, before, after) => before + site.launchIntroduction.map(esc).join('<br>') + after);
  const launchGuide = '<nav class="launch-guide-nav" aria-label="戦国VSの案内"><a href="sengoku-vs/"><img src="assets/chronicle/war-jade.webp" srcset="assets/responsive/war-jade-240.webp 240w, assets/responsive/war-jade-400.webp 400w, assets/responsive/war-jade-640.webp 640w, assets/responsive/war-jade-960.webp 960w, assets/responsive/war-jade-1200.webp 1200w" sizes="calc(33vw - 10px)" width="1200" height="500" alt="" decoding="async"><span><strong>ゲーム紹介</strong><small>内政・編成・合戦の流れ</small></span></a><a href="guide/"><img src="assets/chronicle/town-jade.webp" srcset="assets/responsive/town-jade-240.webp 240w, assets/responsive/town-jade-400.webp 400w, assets/responsive/town-jade-640.webp 640w, assets/responsive/town-jade-960.webp 960w, assets/responsive/town-jade-1200.webp 1200w" sizes="calc(33vw - 10px)" width="1200" height="500" alt="" decoding="async"><span><strong>遊び方</strong><small>城を選んだ後の進め方</small></span></a><a href="guide/data-recovery/"><img src="assets/chronicle/archive-jade.webp" srcset="assets/responsive/archive-jade-240.webp 240w, assets/responsive/archive-jade-400.webp 400w, assets/responsive/archive-jade-640.webp 640w, assets/responsive/archive-jade-960.webp 960w, assets/responsive/archive-jade-1200.webp 1200w" sizes="calc(33vw - 10px)" width="1200" height="500" alt="" decoding="async"><span><strong>引き継ぎ・復元</strong><small>領主とセーブデータの移行</small></span></a></nav>';
  // Keep an authored title composition intact: the story owns its guide nav,
  // and the subtitle's intentional line break is not a metadata replacement.
  let hasLaunchGuide = false;
  html = html.replace(/<nav class="launch-guide-nav"[^>]*>[\s\S]*?<\/nav>/g, () => {
    if (hasLaunchGuide) return '';
    hasLaunchGuide = true;
    return launchGuide;
  });
  if (!hasLaunchGuide) html = html.replace(/<p class="launch-copyright">/, `${launchGuide}\n      <p class="launch-copyright">`);
  html = html.replace(/(<p class="launch-copyright">)([\s\S]*?)(<\/p>)/, (_, before, content, after) => {
    const platform = content.includes('©') ? content.slice(0, content.indexOf('©')) : '';
    return before + platform + `© <a href="about/" aria-label="${esc(site.publisher)}の戦国VSについて">${esc(site.publisher)}</a> · <a href="news/">更新情報</a> · <a href="sengoku-vs/#share">友人に紹介</a> · <a href="press/">紹介素材</a> · <a href="en/" lang="en" hreflang="en">English</a>` + after;
  });
  html = html.replace(/(<a href="about\/" data-action="about">)[^<]*(<\/a>)/, '$1ゲーム概要・出典$2');
  html = html.replace(/(<div class="version-label">)群雄集結 · Ver\. [^<]+(<\/div>)/, `$1群雄集結 · Ver. ${esc(site.version)}$2`);
  html = withSelectionAssets(html);
  html = html.replace(/(\b(?:src|href)=["'][^"']*[?&]v=)[^&"']+/g, (attribute, prefix) => /\.bundle\.(?:css|js)\?v=$/.test(prefix) ? attribute : prefix + release);
  return html;
}

function updateNotFound() {
  let html = fs.readFileSync(path.join(root, '404.html'), 'utf8');
  html = withBrandLinks(html, value => '/' + value);
  // A 404 document can be served at an unknown nested URL. Its assets must
  // always resolve at the site root rather than below that missing path.
  html = html.replace(/(\b(?:src|href)=["'])\/?(image-protect|interaction-motion|public-luxury)\.(css|js)(?:\?[^"']*)?/g, (_, before, name, extension) => `${before}/${name}.${extension}?v=${release}`);
  return withButtonArtwork(withSelectionAssets(html, '/'), '/button-artwork.css');
}

function updateManifest() {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  manifest.name = `${site.name}｜${site.tagline}`;
  manifest.short_name = site.name;
  manifest.description = site.pages.home.description;
  manifest.lang = site.language;
  manifest.dir = 'ltr';
  manifest.theme_color = site.themeColor;
  manifest.background_color = site.backgroundColor;
  manifest.categories = ['games', 'strategy'];
  manifest.icons = site.appIcons;
  return JSON.stringify(manifest, null, 2) + '\n';
}

function sitemap() {
  const entries = Object.keys(site.pages).map(key => `  <url><loc>${esc(canonical(key))}</loc><lastmod>${site.pages[key].dateModified}</lastmod></url>`);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries.join('\n') + '\n</urlset>\n';
}

// Compute everything before writing so malformed metadata cannot leave a
// partially regenerated public surface. Unchanged files keep their mtime.
const outputs = new Map(pages.map(page => [page.file, withButtonArtwork(render(page), paths(page.file).file('button-artwork.css'))]));
outputs.set('public-search-index.json', publicSearchIndex());
const englishPaths = paths('en/index.html');
outputs.set('en/index.html', withButtonArtwork(renderEnglishPage({
  metadataHtml: metadataEntries('english').map(metaTag).join('\n  ') + `\n  <link rel="canonical" href="${canonical('english')}">\n  ${languageLinks('english')}`,
  jsonLd: jsonScript(structuredData('english', [{name:'SENGOKU VS',url:canonical('home')},{name:'English introduction',url:canonical('english')}])),
  iconHtml: brandLinks(englishPaths.file).join('\n  ')
}), englishPaths.file('button-artwork.css')));
outputs.set('index.html', updateHome());
outputs.set('404.html', updateNotFound());
outputs.set('manifest.webmanifest', updateManifest());
outputs.set('sitemap.xml', sitemap());
outputs.set('news/feed.xml', renderRss(site));
const imageEntries = Object.entries(site.pages).map(([key, page]) => {
  const locations = [page.artwork.path, ...(page.additionalImages || [])];
  return `  <url><loc>${esc(canonical(key))}</loc>\n` + locations.map(file =>
    `    <image:image><image:loc>${esc(absolute(file))}</image:loc></image:image>`
  ).join('\n') + '\n  </url>';
});
outputs.set('image-sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
  imageEntries.join('\n') + '\n</urlset>\n');
const auditionPaths = paths('tools/music-audition.html');
const auditionHtml = fs.readFileSync(path.join(root, 'tools/music-audition.html'), 'utf8')
  .replace(/(<a\b[^>]*class="brand"[^>]*><img\s+src=")[^"]+("[^>]*>)/, (_, before, after) => before + auditionPaths.file(site.favicon.path) + after)
  .replace(/(<script\b[^>]*\bsrc=")(\.\.\/music\.js|music-audition\.js)(?:\?[^"]*)?("[^>]*>)/g, (_, before, source, after) => `${before}${source}?v=${esc(release)}${after}`);
outputs.set('tools/music-audition.html', withBrandLinks(auditionHtml, auditionPaths.file));
const securePage = pageSecurity(publicConfig);
const publicStyles = require('./build-public-styles.cjs').buildPublicStyles(root, outputs);
for (const [name, html] of outputs) {
  if (name.endsWith('.html')) {
    const currentBrand = html.replace(/assets\/responsive\/(brand|emblem)-(?:\d{8}(?:-[a-z]+)?-)?(\d+)\.webp/g, (_, kind, width) => `assets/responsive/${kind}-${brandEdition}-${width}.webp`);
    let themed = replaceHeadTag(currentBrand, 'meta', attrs => attrs.name === 'theme-color', `<meta name="theme-color" content="${esc(site.themeColor)}">`);
    if (pages.some(page => page.file === name)) themed = themed.replace('</head>', `  <script defer src="${paths(name).file('public-search.js')}?v=${release}"></script>\n</head>`);
    if (name === 'index.html' || pages.some(page => page.file === name)) themed = replaceHeadTag(themed, 'link', attrs => attrs.rel === 'alternate' && attrs.type === 'application/rss+xml', `<link rel="alternate" type="application/rss+xml" title="戦国VS 公式更新情報" href="${origin}/news/feed.xml">`);
    const promotion = ['sengoku-vs/index.html', 'en/index.html'].includes(name);
    if (promotion) themed = withPromotion(themed, name);
    if (name !== 'index.html') {
      const appearance = ['cyber-wafu.css', 'typography-gyosho.css', 'public-citadel.css', 'ambient-motion.css', 'network-public.css', 'public-theme.bundle.css'];
      // These pages declare the three reading styles consecutively, in this order.
      // Other templates interleave their own rules and retain those original links.
      const useReadingBundle = pages.some(page => page.file === name) && name !== 'en/index.html';
      // The 404 may be served at any missing nested URL. Normalize both links
      // after brand insertion so repeated builds keep the exact same order.
      themed = themed.replace(/(?:\r?\n)?[ \t]*<link\b[^>]*>/gi, tag => {
        const attrs = tagAttributes(tag), basename = (attrs.href || '').split('?')[0].split('/').pop();
        if (attrs.rel !== 'stylesheet') return tag;
        if (appearance.includes(basename)) return '';
        if (useReadingBundle && basename === 'image-protect.css')
          return '\n  <link rel="stylesheet" href="' + paths(name).file(publicStyles['public-reading.bundle.css']) + '">';
        if (useReadingBundle && ['button-artwork.css', 'public-luxury.css'].includes(basename)) return '';
        return tag;
      });
      const stylesheet = publicStyles['public-theme.bundle.css'];
      const themeHref = name === '404.html' ? '/' + stylesheet : paths(name).file(stylesheet);
      themed = themed.replace(/\s*<\/head>/, '\n  <link rel="stylesheet" href="' + themeHref + '">\n</head>');
      themed = themed.replace(/(?:\r?\n)?[ \t]*<script\b[^>]*src=["'][^"']*variant-text\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi, '');
      const variantScript = name === '404.html' ? '/variant-text.js' : paths(name).file('variant-text.js');
      themed = themed.replace('</head>', `  <script defer src="${variantScript}?v=${release}"></script>\n</head>`);
      // Public pages share the same saved motion preference and bounded,
      // visibility-aware network decoration as the game. Replacing the links
      // first keeps hand-maintained 404/audition pages idempotent on rebuild.
      themed = themed.replace(/(?:\r?\n)?[ \t]*<script\b[^>]*src=["'][^"']*(?:presentation|ambient-motion)\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi, '');
      const networkScripts = ['presentation.js', 'ambient-motion.js'].map(file => {
        const source = name === '404.html' ? '/' + file : paths(name).file(file);
        return `  <script defer src="${source}?v=${release}"></script>`;
      }).join('\n');
      themed = themed.replace('</head>', networkScripts + '\n</head>');
      themed = themed.replace(/<body\b([^>]*)>/i, (tag, attributes) => {
        if (/\bclass\s*=/.test(attributes)) return tag.replace(/\bclass=(['"])(.*?)\1/i, (match, quote, value) =>
          `class=${quote}${value.split(/\s+/).filter(Boolean).filter(value => value !== 'network-public').concat('network-public').join(' ')}${quote}`);
        return `<body${attributes} class="network-public">`;
      });
    }
    if (['404.html', 'tools/music-audition.html'].includes(name)) {
      const href = name === '404.html' ? '/en/' : paths(name).dir('en');
      themed = themed.replace(/(<footer\b[^>]*>)([\s\S]*?)(<\/footer>)/g, (match, before, content, after) =>
        /hreflang="en"/.test(content) ? match : `${before}${content} · <a href="${href}" lang="en" hreflang="en">English</a>${after}`);
    }
    outputs.set(name, securePage(themed, name === 'index.html', {promotion}));
  }
}
const checkOnly = process.argv.includes('--check');
const outdated = [];
let changed = 0;
for (const [relative, contents] of outputs) {
  const file = path.join(root, relative);
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === contents) continue;
  if (checkOnly) { outdated.push(relative); continue; }
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file, contents, 'utf8');
  changed++;
}
if (checkOnly) {
  if (outdated.length) { console.error('Public build differs: ' + outdated.join(', ')); process.exitCode = 1; }
  else console.log(`PASS ${outputs.size} public documents match site-metadata.json and their templates.`);
} else console.log(`Generated ${outputs.size} public documents from site-metadata.json; ${changed} changed.`);

