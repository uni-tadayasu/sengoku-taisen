/* Government rooms load when opened, keeping the ordinary game entry small. */
(function (global) {
  'use strict';
  const rooms = {
    shogunate: ['shogunate-governance', 'SengokuShogunateGovernance', '幕府政庁'],
    insei: ['insei', 'SengokuInsei', '院政庁'],
    interim: ['interim-abdication', 'SengokuInterimAbdication', '摂政に政務を託して譲位']
  };
  const loaded = new Map();
  const ready = new Set();
  let intent = 0;
  function asset(stem, extension) {
    const key = stem + '.' + extension;
    if (loaded.has(key)) return loaded.get(key);
    const src = global.document.querySelector('meta[name="sengoku-' + stem + '-' + extension + '"]')?.content;
    if (typeof src !== 'string' || !new RegExp('^' + stem + '\\.' + extension + '\\?v=[a-f0-9]{12}$').test(src)) return Promise.reject(Error('画面の配信情報を確認できません。ゲームを更新してください。'));
    const pending = new Promise((resolve, reject) => {
      const element = global.document.createElement(extension === 'js' ? 'script' : 'link');
      const timer = global.setTimeout(() => done(Error('読み込みに時間がかかっています。もう一度開いてください。')), 15000);
      function done(error) {
        global.clearTimeout(timer); element.onload = element.onerror = null;
        if (error) { element.remove(); reject(error); } else resolve();
      }
      element.onload = () => done();
      element.onerror = () => done(Error('画面を読み込めませんでした。通信を確認し、もう一度開いてください。'));
      if (extension === 'js') { element.src = src; element.async = true; }
      else { element.rel = 'stylesheet'; element.href = src; }
      global.document.head.append(element);
    }).catch(error => { loaded.delete(key); throw error; });
    loaded.set(key, pending);
    return pending;
  }
  async function open(kind, options = {}) {
    const room = rooms[kind]; if (!room) return false;
    const ticket = ++intent, [stem, name, label] = room;
    try {
      if (!ready.has(kind)) {
        global.SengokuBridge?.toast?.(label + 'を読み込んでいます。');
        await Promise.all([asset(stem, 'css'), asset(stem, 'js')]);
        ready.add(kind);
      }
      if (ticket !== intent) return false;
      if (typeof global[name]?.open !== 'function') throw Error('画面を準備できませんでした。ゲームを更新してください。');
      await global[name].open(options); return true;
    } catch (error) {
      if (ticket === intent) global.SengokuBridge?.toast?.(error.message, true);
      return false;
    }
  }
  global.SengokuGovernment = Object.freeze({ open, cancel:() => { intent++; } });
})(window);
