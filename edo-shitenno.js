/* 江戸城下町の四天王名簿と、ゲーム内メールによる贈答。 */
(function (global) {
  'use strict';

  const route = '/edo/shitenno';
  const resources = {gold:'金銭', rice:'兵糧', wood:'木材', stone:'石材', magatama:'勾玉'};
  const actionLabel = {appoint:'任命する', dismiss:'解雇する', gift:'贈り物を送る'};
  const encode = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  let instance = 0;

  function body() {
    const amounts = Object.entries(resources).map(([key, name]) => `<label>${name}<input id="shitenno-gift-${key}" class="input" type="number" inputmode="numeric" min="0" max="1000000" step="1" placeholder="0"></label>`).join('');
    return `<div id="edo-shitenno-room">
      <section aria-labelledby="shitenno-heading"><h3 id="shitenno-heading">任命中の領主 <small id="shitenno-count"></small></h3><ol id="shitenno-roster"></ol></section>
      <fieldset id="shitenno-appointments"><legend>四天王を任命</legend>
        <form id="shitenno-search-form"><label for="shitenno-query">領主名・領主IDで検索</label><div class="shitenno-search"><input class="input" type="search" id="shitenno-query" maxlength="80"><button type="submit" class="button">検索</button></div></form>
        <label for="shitenno-candidate">候補の領主</label><select class="select" id="shitenno-candidate"><option value="">領主を選択</option></select>
        <div class="shitenno-actions"><button type="button" id="shitenno-more" class="button" hidden>続きを表示</button><button type="button" id="shitenno-appoint" class="button gold">任命内容を確認</button></div>
      </fieldset>
      <form id="shitenno-gift-form"><fieldset id="shitenno-gifts"><legend>贈り物</legend>
        <label for="shitenno-recipient">贈る相手</label><select class="select" id="shitenno-recipient"><option value="">贈る相手を選択</option></select>
        <p class="subtitle">1人あたりの数量を入力してください。各品は100万まで、複数の品をまとめて贈れます。</p>
        <div class="shitenno-amounts">${amounts}</div><button class="button gold" type="submit" id="shitenno-gift-review">贈り物を確認</button>
      </fieldset></form>
      <section class="notice" id="shitenno-review" hidden><p id="shitenno-summary"></p><div class="shitenno-actions"><button type="button" class="button gold" id="shitenno-confirm"></button><button type="button" class="button" id="shitenno-cancel">選び直す</button></div></section>
      <p id="shitenno-status" role="status"></p><button type="button" class="button" id="shitenno-refresh">名簿を更新</button>
    </div>`;
  }

  async function open({owner, isCurrent, show, isOpen}) {
    if (!owner || !isCurrent()) return false;
    const serial = ++instance;
    show(body());
    const room = global.document.getElementById('edo-shitenno-room');
    const el = name => room.querySelector('#shitenno-' + name);
    const current = () => serial === instance && room.isConnected && isCurrent() && (!isOpen || isOpen());
    const status = text => { el('status').textContent = text; };
    const storageKey = 'sengoku-edo-shitenno-v1:' + owner;
    let members = [], candidates = [], revision = null, cursor = null, query = '';
    let review = null, pending = null, loading = false, posting = false;
    try {
      const saved = JSON.parse(global.localStorage.getItem(storageKey));
      if (saved?.payload?.requestId && Object.hasOwn(actionLabel, saved.payload.action) && typeof saved.summary === 'string') pending = saved;
    } catch (_) { /* A fresh request must still be saved before submission. */ }

    function controls() {
      const locked = !!(review || pending || posting), ready = Number.isSafeInteger(revision) && !loading;
      el('appointments').disabled = locked || !ready || members.length >= 4;
      el('gifts').disabled = locked || !ready || !members.length;
      el('appoint').disabled = el('appointments').disabled || !el('candidate').value;
      el('more').hidden = !cursor;
      el('more').disabled = el('appointments').disabled;
      el('gift-review').disabled = el('gifts').disabled || !el('recipient').value;
      for (const button of el('roster').querySelectorAll('[data-shitenno-dismiss]')) button.disabled = locked || !ready;
      el('refresh').disabled = locked || loading;
      const op = pending || review;
      el('review').hidden = !op;
      el('cancel').hidden = !!pending;
      el('confirm').disabled = !op || posting || loading;
      if (op) {
        el('summary').textContent = op.summary;
        el('confirm').textContent = pending ? '前回の結果を確認' : actionLabel[op.payload.action];
      }
    }

    function label(player, list) {
      return list.some(other => other.id !== player.id && other.name === player.name) ? player.name + '（' + player.id + '）' : player.name;
    }
    function options(players) {
      return players.map(p => '<option value="' + encode(p.id) + '">' + encode(label(p, players)) + '</option>').join('');
    }
    function drawRoster(keepCandidate) {
      const candidateId = keepCandidate ? el('candidate').value : '', recipientId = el('recipient').value;
      el('count').textContent = members.length + ' / 4人';
      el('roster').innerHTML = [1,2,3,4].map(slot => {
        const player = members.find(p => p.slot === slot);
        if (!player) return '<li><span>第' + slot + '席</span><span>空席</span></li>';
        const name = encode(label(player, members));
        return `<li><span>第${slot}席</span><strong>${name}</strong><button class="button small" type="button" data-shitenno-dismiss="${encode(player.id)}" aria-label="${name}を解雇">解雇</button></li>`;
      }).join('');
      el('candidate').innerHTML = '<option value="">' + (members.length === 4 ? '4席とも任命済み' : candidates.length ? '領主を選択' : '候補がいません') + '</option>' + options(candidates);
      el('candidate').value = candidates.some(p => p.id === candidateId) ? candidateId : '';
      el('recipient').innerHTML = '<option value="">贈る相手を選択</option>' + options(members) + (members.length ? '<option value="all">四天王全員（' + members.length + '人）</option>' : '');
      el('recipient').value = members.some(p => p.id === recipientId) ? recipientId : '';
    }

    async function load(more = false, message = '') {
      if (!current() || loading || posting || more && !cursor) return;
      const params = new URLSearchParams();
      if (!more) query = el('query').value.trim();
      if (query) params.set('q', query);
      if (more) params.set('cursor', cursor);
      loading = true;
      controls();
      status(message || '名簿を読み込んでいます。');
      try {
        const result = await global.SengokuSocial.expansionRequest(route + (params.toString() ? '?' + params : ''), {method:'GET'});
        if (!current()) return;
        if (!Number.isSafeInteger(result.revision) || !Array.isArray(result.members) || !Array.isArray(result.candidates)) throw Error('名簿を読み込めませんでした。');
        const append = more && result.revision === revision;
        const rows = new Map((append ? candidates : []).map(p => [p.id, p]));
        for (const p of result.candidates) rows.set(p.id, p);
        candidates = [...rows.values()];
        members = result.members;
        revision = result.revision;
        cursor = result.nextCursor;
        drawRoster(append);
        status(message || (pending ? '前回の操作結果を確認してください。' : ''));
      } catch (error) {
        if (current()) {
          revision = null;
          status((message ? message + ' ' : '') + (error.message || '名簿を読み込めませんでした。'));
        }
      } finally {
        if (current()) { loading = false; controls(); }
      }
    }

    function prepare(payload, summary) {
      if (!current() || loading || posting || review || pending || revision === null) return;
      const recipientIds = payload.scope === 'all' ? members.map(p => p.id) : [payload.targetPlayerId];
      review = {payload:{...payload, expectedRevision:revision, requestId:global.crypto.randomUUID()}, summary, recipientIds};
      status('');
      controls();
      el('confirm').focus();
    }
    function prepareGift() {
      const recipient = el('recipient').value, all = recipient === 'all';
      const selected = all ? members : members.filter(p => p.id === recipient);
      if (!selected.length) return;
      const gift = {}, lines = [];
      for (const [key, name] of Object.entries(resources)) {
        const field = el('gift-' + key), quantity = Number(field.value);
        if (field.validity?.badInput || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1000000) {
          status(name + 'は0から100万までの整数で入力してください。'); field.focus(); return;
        }
        gift[key] = quantity;
        if (quantity) lines.push(name + ' ' + quantity.toLocaleString('ja-JP'));
      }
      if (!lines.length) { status('贈る品を1つ以上入力してください。'); return; }
      const names = selected.map(p => label(p, members)).join('・');
      prepare({action:'gift', scope:all ? 'all' : 'one', ...(all ? {} : {targetPlayerId:recipient}), gift},
        names + (all ? 'の各領主に' : 'に') + lines.join('、') + 'をゲーム内メールで贈ります。');
    }
    function forget(record) {
      try {
        if (JSON.parse(global.localStorage.getItem(storageKey))?.payload?.requestId === record.payload.requestId) global.localStorage.removeItem(storageKey);
      } catch (_) { /* Replaying a retained receipt returns the same result. */ }
    }
    async function submit() {
      if (!current() || loading || posting || !pending && !review) return;
      const op = pending || review;
      try { global.localStorage.setItem(storageKey, JSON.stringify(op)); }
      catch (_) { status('受付番号を保存できませんでした。ブラウザの保存設定を確認してください。'); return; }
      pending = op; review = null; posting = true;
      status('操作結果を確認しています。'); controls();
      let reload = false, message = '';
      try {
        const result = await global.SengokuSocial.expansionRequest(route, {method:'POST', data:op.payload});
        const receipt = result.receipt;
        if (result.ok !== true || receipt?.action !== op.payload.action || receipt.requestId !== op.payload.requestId ||
            !Array.isArray(receipt.recipientIds) || !Array.isArray(op.recipientIds) || receipt.recipientIds.length !== op.recipientIds.length ||
            !op.recipientIds.every(id => receipt.recipientIds.includes(id))) throw Error('操作結果を確認できませんでした。');
        forget(op); pending = null; reload = true;
        message = receipt.action === 'appoint' ? '四天王に任命しました。' : receipt.action === 'dismiss' ? '四天王を解雇しました。' : receipt.recipientIds.length + '人に贈り物を送りました。';
        if (current() && receipt.action === 'gift') {
          el('recipient').value = '';
          for (const key of Object.keys(resources)) el('gift-' + key).value = '';
        }
      } catch (error) {
        const definitive = error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
        if (definitive) { forget(op); pending = null; reload = true; }
        message = (error.message || '通信結果を確認できませんでした。') + (definitive ? '' : ' 同じ受付番号で前回の結果を確認できます。');
      } finally {
        posting = false;
        if (current()) {
          if (reload) await load(false, message);
          else { status(message); controls(); }
        }
      }
    }

    function click(event) {
      if (!current()) return;
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const dismiss = button.dataset.shitennoDismiss;
      if (dismiss) {
        const player = members.find(p => p.id === dismiss);
        if (player) prepare({action:'dismiss', targetPlayerId:dismiss}, label(player, members) + 'を四天王から解雇します。');
      } else if (button === el('appoint')) {
        const player = candidates.find(p => p.id === el('candidate').value);
        if (player && members.length < 4) prepare({action:'appoint', targetPlayerId:player.id}, label(player, candidates) + 'を四天王に任命します。');
      } else if (button === el('more')) void load(true);
      else if (button === el('refresh')) void load();
      else if (button === el('confirm')) void submit();
      else if (button === el('cancel') && !pending) { review = null; controls(); }
    }

    // The shared modal can reuse mounted nodes when it reopens. Replace its
    // handlers so an old session never observes the new owner's input.
    room.onclick = click;
    room.onchange = () => { if (current()) controls(); };
    room.onsubmit = event => {
      event.preventDefault();
      if (!current() || loading || posting || review || pending) return;
      if (event.target === el('search-form')) void load();
      if (event.target === el('gift-form')) prepareGift();
    };
    await load();
    return true;
  }

  global.SengokuEdoShitenno = {open};
})(window);
