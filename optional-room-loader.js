/* Download infrequently opened rooms only after the player requests them. */
(function (global) {
  'use strict';
  const doc = global.document;
  if (!doc) return;

  function identity(kind) {
    const social = global.SengokuSocial;
    const context = kind === 'premium' ? social?.getModerationContext?.() : kind === 'promotion' ? social?.getPromotionContext?.() : kind === 'edo' ? social?.getExpansionContext?.() : ['tax', 'infrastructure', 'gosanke', 'tenka'].includes(kind) ? (global.SengokuBridge?.getExpansionAccess?.() || social?.getExpansionContext?.()) : social?.getCourtContext?.();
    const user = kind === 'premium' ? social?.getUser?.() : context?.user;
    if (!context || !user?.id || user.isBanned === true) return '';
    const operator = user.isAdmin === true || user.isDeputy === true || user.isSecondaryOperator === true;
    if (kind === 'premium' && (!operator || user.canOperate === false)) return '';
    if (kind === 'promotion' && (!operator || user.canOperate === false || context.playerId !== user.id || (context.canOperate ?? context.isAdmin) !== true || context.pending || context.banned)) return '';
    if (kind === 'court' && (String(context.playerId || user.id) !== user.id || context.pending || context.banned)) return '';
    if (kind === 'edo' && (user.isAdmin !== true || context.playerId !== user.id || context.pending || context.banned)) return '';
    if (['infrastructure', 'gosanke', 'tenka'].includes(kind) && (String(context.playerId || '') !== String(user.id) || context.pending || context.banned)) return '';
    if (kind === 'tax' && (user.isSecondaryOperator !== true || context.playerId !== user.id || context.pending || context.banned)) return '';
    return JSON.stringify([user.id, user.isAdmin, user.isDeputy, user.isSecondaryOperator, user.isStaff, user.canOperate, user.isBanned,
      context.playerId, context.epoch, context.accountEpoch, context.privilegeEpoch, context.pending, context.banned, context.isCourtRegent]);
  }

  function install(kind, stem, name, label, methods, stylesheet = false) {
    if (global[name]) return;
    let loading = null, intent = 0, styleReady = false;
    const currentAPI = () => global[name] !== proxy && typeof global[name]?.open === 'function' ? global[name] : null;
    const cancel = () => { intent++; };
    function loadStyle() {
      if (!stylesheet || styleReady) return Promise.resolve();
      const href = doc.querySelector('meta[name="sengoku-' + stem + '-css"]')?.content;
      if (typeof href !== 'string' || !new RegExp('^' + stem + '\\.css\\?v=[a-f0-9]{12}$').test(href)) return Promise.reject(Error('画面の配信情報を確認できません。ゲームを更新してください。'));
      return new Promise((resolve, reject) => {
        const link = doc.createElement('link'); let finished = false;
        const timer = global.setTimeout(() => done(Error('画面の準備に時間がかかっています。もう一度開いてください。')), 15000);
        function done(error) {
          if (finished) return; finished = true;
          global.clearTimeout(timer); link.onload = link.onerror = null;
          if (error) { link.remove(); reject(error); } else { styleReady = true; resolve(); }
        }
        link.rel = 'stylesheet'; link.href = href; link.onload = () => done();
        link.onerror = () => done(Error('画面の表示を準備できませんでした。通信を確認してください。'));
        doc.head.append(link);
      });
    }

    function load() {
      const existing = currentAPI();
      if (existing) return Promise.resolve(existing);
      if (loading) return loading;
      const src = doc.querySelector('meta[name="sengoku-' + stem + '-js"]')?.content;
      if (typeof src !== 'string' || !new RegExp('^' + stem + '\\.js\\?v=[a-f0-9]{12}$').test(src)) return Promise.reject(Error('画面の配信情報を確認できません。ゲームを更新してください。'));
      const loadScript = () => new Promise((resolve, reject) => {
        const script = doc.createElement('script');
        let finished = false;
        const timer = global.setTimeout(() => done(Error('読み込みに時間がかかっています。もう一度開いてください。')), 15000);
        function done(error) {
          if (finished) return;
          finished = true;
          global.clearTimeout(timer); script.onload = script.onerror = null; script.remove();
          const api = currentAPI();
          if (error) reject(error);
          else if (!api) reject(Error('画面を準備できませんでした。もう一度開いてください。'));
          else resolve(api);
        }
        script.onload = () => done();
        script.onerror = () => done(Error('画面を読み込めませんでした。通信を確認し、もう一度開いてください。'));
        script.src = src; script.async = true; doc.head.append(script);
      });
      // Resolve optional styling before executing its room script, so a failed
      // stylesheet never leaves an unstyled global API bypassing the retry.
      loading = (stylesheet ? loadStyle().then(loadScript) : loadScript()).catch(error => { loading = null; throw error; });
      return loading;
    }

    const location = () => ({dialog:doc.querySelector('dialog[open]:not(#game-loading)'), view:doc.getElementById?.('main')?.getAttribute?.('data-view'), hash:global.location?.hash, title:global.SENGOKU_AT_TITLE});
    async function open(...args) {
      const owner = identity(kind);
      if (!owner || doc.hidden) return false;
      const ticket = ++intent, origin = location();
      const interrupt = event => {
        if (event.type === 'click' && event.target?.closest?.('a,button,input,select,textarea,[data-view],[data-action],[data-social]') || event.type === 'keydown' && event.key === 'Escape' || event.type === 'visibilitychange' && doc.hidden || event.type === 'pagehide' || event.type === 'hashchange') cancel();
      };
      const documentEvents = ['click', 'keydown', 'visibilitychange'], windowEvents = ['pagehide', 'hashchange'];
      for (const type of documentEvents) doc.addEventListener(type, interrupt, true);
      for (const type of windowEvents) global.addEventListener?.(type, interrupt);
      const cleanup = () => {
        for (const type of documentEvents) doc.removeEventListener(type, interrupt, true);
        for (const type of windowEvents) global.removeEventListener?.(type, interrupt);
      };
      try {
        if (!currentAPI()) global.SengokuBridge?.toast?.(label + 'を読み込んでいます。');
        const api = await load(), current = location();
        if (ticket !== intent || owner !== identity(kind) || doc.hidden || Object.keys(origin).some(key => origin[key] !== current[key])) return false;
        // Once the room owns the interaction, its existing controller handles
        // cancellation and authentication; the loader no longer observes it.
        cleanup();
        return await api.open(...args);
      } catch (error) {
        if (ticket === intent && owner === identity(kind)) global.SengokuBridge?.toast?.(error.message, true);
        return false;
      } finally { cleanup(); }
    }

    const proxy = {open};
    for (const method of methods) proxy[method] = (...args) => {
      if (method !== 'isOpen') cancel();
      const api = currentAPI();
      return api?.[method]?.(...args) ?? (method === 'isOpen' ? false : undefined);
    };
    global[name] = proxy;
  }

  install('premium', 'premium-admin', 'SengokuPremiumAdmin', '購入の確認画面', ['close', 'clear', 'refreshIdentity', 'dispose', 'isOpen']);
  install('promotion', 'promotion-admin', 'SengokuPromotionAdmin', '宣伝の集計画面', ['close', 'clear', 'refreshIdentity', 'dispose', 'isOpen']);
  install('court', 'court-event-room', 'SengokuCourtEvents', '朝廷のイベント制作室', ['close', 'refreshAccess', 'dispose']);
  install('edo', 'edo-shitenno', 'SengokuEdoShitenno', '德川四天王の名簿', []);
  install('infrastructure', 'national-infrastructure', 'SengokuNationalInfrastructure', '天下普請', ['close', 'refreshAccess', 'isOpen'], true);
  install('gosanke', 'shogunate-gosanke', 'SengokuGosanke', '御三家', ['close', 'refreshAccess', 'isOpen'], true);
  install('tenka', 'tenka-battle', 'SengokuTenkaBattle', '天下分け目の合戦', ['close', 'refreshAccess', 'isOpen'], true);
  install('tax', 'muromachi-tax', 'SengokuMuromachiTax', '上皇の全国徴税', ['close', 'refreshAccess', 'dispose', 'isOpen'], true);
})(typeof window !== 'undefined' ? window : globalThis);
