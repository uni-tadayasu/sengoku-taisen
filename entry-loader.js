/* A playable title before the large campaign modules are needed. No game-save,
   identity, simulation or account writes happen in this entry controller. */
(function (global) {
  'use strict';
  const doc = global.document;
  if (!doc || global.SengokuEntry) return;
  let loaded = false, pending = null, target = null, feedback, message, meter, retry, enter, title, reloadRequired = false;
  let player = null, handedOff = false, audioPending = false, audioWaiting = false, audioFailed = false, audioEpoch = 0;
  const assets = new Map(), preloads = new Map();
  let sessionAudio = null;
  const settingsKey = 'sengoku-tento-settings-v1';
  function readSettings() { try { return JSON.parse(global.localStorage.getItem(settingsKey) || '{}') || {}; } catch (_) { return {}; } }
  function audioSettings() {
    if (sessionAudio) return sessionAudio;
    const saved = readSettings(), raw = saved.volume;
    const volume = (typeof raw === 'number' || typeof raw === 'string' && raw.trim() !== '') && Number.isFinite(Number(raw))
      ? Math.round(Math.max(0, Math.min(100, Number(raw)))) : 10;
    return {sound: !(Number(saved.audioPreferenceVersion) >= 1) || saved.sound !== false,
      volume: !(Number(saved.audioPreferenceVersion) >= 1) && volume === 0 ? 10 : volume,
      track: saved.musicMode === 'manual' && (global.SENGOKU_MUSIC_TRACKS || []).some(item => item.id === saved.track) ? saved.track : ''};
  }
  function updateAudio() {
    if (handedOff) return;
    const state = audioSettings(), status = !state.sound ? '停止中' : !state.volume ? '音量0' : audioFailed ? '読込失敗' : player?.audible ? '再生中' : audioPending ? '読込中' : '再生待機';
    for (const node of doc.querySelectorAll('[data-audio-toggle]')) {
      node.textContent = state.sound ? 'BGM ' + status + ' · 停止' : 'BGMを再生';
      node.setAttribute('aria-label', state.sound ? 'BGMを停止' : 'BGMを再生');
    }
    for (const node of doc.querySelectorAll('[data-audio-status]')) node.textContent = audioWaiting ? '画面を操作するとBGMの再生を試みます。' : audioFailed ? '音源を読み込めませんでした。再生ボタンでお試しください。' : 'BGM: ' + status;
    for (const node of doc.querySelectorAll('[data-action="music-resume"]')) node.hidden = !(state.sound && state.volume > 0 && (audioWaiting || audioFailed));
  }
  function ensureMusic() {
    if (!player && global.SengokuMusic) player = new global.SengokuMusic({volume: audioSettings().volume, scene:'title',
      onTrackChange:updateAudio, onStateChange:updateAudio,
      onPlaybackBlocked:() => { audioPending = false; audioWaiting = true; updateAudio(); },
      onPlaybackError:() => { audioPending = false; audioFailed = true; updateAudio(); }});
    return player;
  }
  async function playMusic() {
    const state = audioSettings();
    if (handedOff || !state.sound || !state.volume || doc.hidden) return;
    const music = ensureMusic(); if (!music) return;
    const epoch = ++audioEpoch;
    audioPending = true; audioWaiting = false; audioFailed = false;
    music.setVolume(state.volume); music.setAuto(!state.track); updateAudio();
    try {
      const outcome = await music.attemptPlayback(state.track || global.SengokuMusic.automaticTrackId('title'));
      if (epoch !== audioEpoch || handedOff) return;
      audioWaiting = outcome === 'waiting';
    } catch (_) { if (epoch === audioEpoch && !handedOff) audioFailed = true; }
    finally { if (epoch === audioEpoch && !handedOff) { audioPending = false; updateAudio(); } }
  }
  function toggleMusic() {
    const state = audioSettings(), sound = !state.sound;
    sessionAudio = {...state, sound};
    try { global.localStorage.setItem(settingsKey, JSON.stringify({...readSettings(), sound, volume:state.volume, audioPreferenceVersion:1})); } catch (_) {}
    ++audioEpoch; audioPending = false; audioWaiting = false; audioFailed = false;
    if (sound) void playMusic(); else player?.pause();
    updateAudio();
  }
  function takeMusic(callbacks) {
    if (handedOff) return null;
    handedOff = true; ++audioEpoch;
    const music = player; player = null;
    music?.setCallbacks?.(callbacks);
    return music;
  }
  function urls(kind) {
    return Array.from(doc.querySelectorAll('meta[name="sengoku-game-' + kind + '"]'), node => node.content).filter(Boolean);
  }
  function localURL(value, extension) {
    const url = new URL(value, global.location.href), page = new URL('.', global.location.href);
    if (url.origin !== page.origin || url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1) !== page.pathname || !new RegExp('^[a-z0-9][a-z0-9.-]*\\.' + extension + '\\?v=[a-f0-9]{12}$').test(value)) throw Error('ゲームの構成を確認できませんでした。ページを再読み込みしてください。');
    return value;
  }
  function loadAsset(url, style) {
    if (assets.has(url)) return assets.get(url);
    const node = doc.createElement(style ? 'link' : 'script');
    if (style) { node.rel = 'stylesheet'; node.href = url; }
    else { node.src = url; node.async = false; }
    const promise = new Promise((resolve, reject) => {
      node.onload = () => { node.onload = node.onerror = null; resolve(); };
      node.onerror = () => { node.onload = node.onerror = null; node.remove(); assets.delete(url); reject(Error('ゲームを読み込めませんでした。通信を確認して、もう一度お試しください。')); };
      // Replace the title sheet at the original cascade position, before
      // selection/accessibility styles that have always followed the bundle.
      if (style) doc.head.insertBefore(node, doc.querySelector('link[data-title-styles]'));
      else doc.head.append(node);
    });
    assets.set(url, promise);
    return promise;
  }
  function showProgress(done, total) {
    feedback.hidden = false; feedback.classList.remove('entry-load-error'); retry.hidden = true;
    message.textContent = 'ゲームを準備しています… ' + done + ' / ' + total;
    meter.hidden = false; meter.max = total; meter.value = done;
    enter.disabled = true; title.setAttribute('aria-busy', 'true');
  }
  async function prepare() {
    if (loaded) return;
    if (pending) return pending;
    pending = (async () => {
      const styles = urls('style').map(url => localURL(url, 'css'));
      const scripts = urls('script').map(url => localURL(url, 'js'));
      if (styles.length !== 1 || scripts.length !== 4) throw Error('ゲームの構成を確認できませんでした。ページを再読み込みしてください。');
      const total = styles.length + scripts.length; let done = 0;
      showProgress(done, total);
      // Only an explicit game action (or a shared/notification destination)
      // reaches this point. Do not prefetch the campaign on idle or hover.
      for (const url of scripts) if (!preloads.has(url)) {
        const link = doc.createElement('link'); link.rel = 'preload'; link.as = 'script'; link.href = url;
        preloads.set(url, link); doc.head.append(link);
      }
      for (const url of styles) { await loadAsset(url, true); showProgress(++done, total); }
      // Keep classic global execution order. Retain completed assets across a
      // network retry so controllers/listeners are never initialized twice.
      for (const url of scripts) { await loadAsset(url, false); showProgress(++done, total); }
      if (!global.SengokuBridge || !global.SengokuTitle) throw Error('ゲームを起動できませんでした。ページを再読み込みしてください。');
      loaded = true; doc.documentElement.classList.add('sengoku-game-ready');
      feedback.hidden = true; title.removeAttribute('aria-busy'); enter.disabled = false;
      global.SengokuTitle.refresh?.();
      // The complete cascade is now active at its original position. Keeping
      // a second copy would double title selector matching on every update.
      doc.querySelector('link[data-title-styles]')?.remove();
      for (const link of preloads.values()) link.remove(); preloads.clear();
      doc.removeEventListener('click', capture, true);
      doc.removeEventListener('keydown', gesture, true);
      global.removeEventListener?.('storage', changedAudio);
    })();
    try { await pending; }
    catch (error) {
      if (feedback) {
        reloadRequired = /再読み込み/.test(error.message);
        feedback.hidden = false; feedback.classList.add('entry-load-error'); message.textContent = error.message;
        meter.hidden = true; retry.hidden = false; retry.textContent = reloadRequired ? 'ページを再読み込み' : 'もう一度読み込む'; enter.disabled = false; title.removeAttribute('aria-busy');
      }
      throw error;
    } finally { pending = null; }
  }
  async function activate(node) {
    if (pending) return;
    target = node;
    try {
      await prepare();
      const next = target; target = null;
      if (next === enter) global.SengokuTitle.enter();
      else if (next?.isConnected) next.click();
    } catch (_) { /* The in-place retry keeps the requested destination. */ }
  }
  function gesture(event) {
    if (handedOff || event.isTrusted !== true || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || ['Shift','Control','Alt','Meta','Escape'].includes(event.key)) return;
    if (event.target?.closest?.('[data-action="sound"],[data-action="music-resume"]')) return;
    if (audioWaiting && !audioPending) void playMusic();
  }
  function capture(event) {
    if (loaded) return;
    gesture(event);
    const node = event.target?.closest?.('#launch-enter,[data-action]');
    if (!node || !title.contains(node) || node.disabled) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (pending) return;
    if (node.dataset.action === 'sound') { toggleMusic(); return; }
    if (node.dataset.action === 'music-resume') { void playMusic(); return; }
    void activate(node);
  }
  function changedAudio(event) { if (!handedOff && (event.key === settingsKey || event.key === null)) { sessionAudio = null; const state = audioSettings(); if (!state.sound || !state.volume) player?.pause(); updateAudio(); } }
  function init() {
    title = doc.getElementById('launch-screen'); enter = doc.getElementById('launch-enter');
    if (!title || !enter) return;
    // A local save's existence is sufficient to offer continuation. Role,
    // family and castle are only displayed after the normal verified sync.
    let hasSave = false; try { hasSave = global.localStorage.getItem('sengoku-tento-save-v2') !== null; } catch (_) {}
    enter.querySelector('[data-enter-label]').textContent = hasSave ? '物語の続きをひらく' : '城を選んで始める';
    title.querySelector('[data-title-status]').textContent = hasSave ? '前回の進行から再開します。' : '開始する城を選んで、物語を始めます。';
    enter.disabled = false;
    feedback = doc.createElement('div'); feedback.id = 'entry-load-feedback'; feedback.className = 'entry-load-feedback'; feedback.hidden = true;
    message = doc.createElement('span'); message.setAttribute('role', 'status');
    meter = doc.createElement('progress'); meter.className = 'entry-load-meter'; meter.setAttribute('aria-label', 'ゲームの読込');
    retry = doc.createElement('button'); retry.type = 'button'; retry.className = 'entry-load-retry'; retry.textContent = 'もう一度読み込む'; retry.hidden = true;
    retry.addEventListener('click', () => { if (reloadRequired) global.location.reload(); else void activate(target || enter); });
    feedback.append(message, meter, retry); enter.parentNode.append(feedback);
    doc.addEventListener('click', capture, true); doc.addEventListener('keydown', gesture, true);
    global.addEventListener?.('storage', changedAudio);
    updateAudio(); void playMusic();
    // Shared profiles, purchase returns and notification destinations are
    // intentional game actions and must retain their existing deep links.
    const params = new URLSearchParams(global.location.search || '');
    if (['lord','notice','premium'].some(key => params.has(key))) void prepare().catch(() => {});
    global.navigator?.serviceWorker?.addEventListener?.('message', notification);
  }
  async function notification(event) {
    if (loaded || !['sengoku-open-recap','sengoku-open-notification'].includes(event.data?.type)) return;
    try {
      await prepare();
      global.navigator.serviceWorker.dispatchEvent(new global.MessageEvent('message', {data:event.data}));
    } catch (_) { /* Keep the retry and title available while offline. */ }
  }
  global.SengokuEntry = {prepare, takeMusic, isReady:() => loaded,
    getAudioPreference:() => sessionAudio ? {sound:sessionAudio.sound, volume:sessionAudio.volume, audioPreferenceVersion:1} : null};
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})(typeof window !== 'undefined' ? window : globalThis);
