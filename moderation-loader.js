/* Load player management only when an operator opens it. */
(function (global) {
  'use strict';
  const doc = global.document;
  if (!doc || global.SengokuModeration) return;
  let loading = null, intent = 0, disposed = false;
  function identity() {
    const user = global.SengokuSocial?.getUser?.(), context = global.SengokuSocial?.getModerationContext?.();
    if (!user?.id || !(user.isAdmin === true || user.isSecondaryOperator === true || user.isDeputy === true) || user.canOperate === false || user.isBanned === true) return '';
    return JSON.stringify([user.id, user.isAdmin, user.isSecondaryOperator, user.isDeputy, context?.epoch, context?.accountEpoch, context?.privilegeEpoch]);
  }
  function load() {
    if (loading) return loading;
    const src = doc.querySelector('meta[name="sengoku-moderation-js"]')?.content;
    if (typeof src !== 'string' || !/^moderation\.js\?v=[a-f0-9]{12}$/.test(src)) return Promise.reject(Error('画面の配信情報を確認できません。ゲームを更新してください。'));
    loading = new Promise((resolve, reject) => {
      const script = doc.createElement('script');
      let finished = false;
      const timer = global.setTimeout(() => done(Error('読み込みに時間がかかっています。もう一度開いてください。')), 15000);
      function done(error) {
        if (finished) return;
        finished = true;
        global.clearTimeout(timer); script.onload = script.onerror = null; script.remove();
        const api = global.SengokuModeration;
        if (error) reject(error);
        else if (api === proxy || typeof api?.open !== 'function') reject(Error('画面を準備できませんでした。もう一度開いてください。'));
        else resolve(api);
      }
      script.onload = () => done();
      script.onerror = () => done(Error('画面を読み込めませんでした。通信を確認し、もう一度開いてください。'));
      script.src = src; script.async = true; doc.head.append(script);
    }).catch(error => { loading = null; throw error; });
    return loading;
  }
  const cancel = () => { intent++; };
  const location = () => ({dialog:doc.querySelector('dialog[open]:not(#game-loading)'), view:doc.getElementById?.('main')?.getAttribute?.('data-view'), hash:global.location?.hash});
  async function open(view) {
    const owner = identity();
    if (!owner || disposed) return false;
    const ticket = ++intent, origin = location();
    const interrupt = event => {
      if (event.type === 'click' && event.target?.closest?.('a,button,input,select,textarea,[data-view],[data-action],[data-social]') || event.type === 'keydown' && event.key === 'Escape' || event.type === 'visibilitychange' && doc.hidden) cancel();
    };
    for (const type of ['click', 'keydown', 'visibilitychange']) doc.addEventListener(type, interrupt, true);
    try {
      global.SengokuBridge?.toast?.('プレイヤー管理を読み込んでいます。');
      const api = await load(), current = location();
      if (disposed || ticket !== intent || owner !== identity() || doc.hidden || current.dialog !== origin.dialog || current.view !== origin.view || current.hash !== origin.hash) return false;
      await api.open(view); return true;
    } catch (error) {
      if (!disposed && ticket === intent && owner === identity()) global.SengokuBridge?.toast?.(error.message, true);
      return false;
    } finally {
      for (const type of ['click', 'keydown', 'visibilitychange']) doc.removeEventListener(type, interrupt, true);
    }
  }
  const proxy = {open, close:cancel, refreshIdentity:cancel, getState:() => undefined, dispose:() => { disposed = true; cancel(); }};
  global.SengokuModeration = proxy;
})(typeof window !== 'undefined' ? window : globalThis);
