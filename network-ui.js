/* The command strip is another entrance to the existing navigation controller.
   It owns no game state, history, polling, or independent command handlers. */
(function (global) {
  'use strict';
  function createNetworkUI(win = global) {
    const doc = win.document, root = doc?.querySelector?.('.network-wayfinder');
    if (!root || !doc.body) return null;
    const links = Array.from(root.querySelectorAll('.network-route'));
    const location = root.querySelector('[data-network-location]');
    const search = root.querySelector('[data-network-search]');
    let lastState = '', menu = null, disposed = false;
    const setAttr = (node, name, value) => {
      if (!node) return;
      if (value === null) { if (node.hasAttribute(name)) node.removeAttribute(name); }
      else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
    };
    const keyFor = node => node.getAttribute('data-view') ? 'view:' + node.getAttribute('data-view') : 'action:' + node.getAttribute('data-action');
    function refresh(catalog) {
      if (disposed) return;
      const nav = win.SengokuNavigation, view = doc.body.getAttribute('data-main-view');
      const ready = typeof nav?.open === 'function' && doc.documentElement.classList.contains('sengoku-navigation-ready');
      const open = ready && nav.isOpen?.() === true;
      const state = [view, ready, open].join('|');
      // The navigation controller also supplies its fresh catalog when game
      // access changes in-place (for example, after losing the home castle).
      const supplied = Array.isArray(catalog);
      if (!supplied && state === lastState) return;
      lastState = state;
      const hidden = view === 'start';
      if (root.hidden !== hidden) root.hidden = hidden;
      if (search) { if (search.disabled === ready) search.disabled = !ready; setAttr(search, 'aria-expanded', open); }
      const entries = ready ? (supplied ? catalog : nav.getEntries?.() || []) : [];
      const current = entries.find(entry => entry.key === 'view:' + view);
      const label = current?.label || (view === 'start' ? '領主の支度' : '城下町');
      if (location && location.textContent !== label) location.textContent = label;
      for (const link of links) {
        const key = keyFor(link), entry = entries.find(row => row.key === key);
        const active = link.getAttribute('data-view') === view;
        setAttr(link, 'aria-current', active ? 'page' : null);
        const disabled = ready && (!entry || entry.disabled);
        if (link.disabled !== disabled) link.disabled = disabled;
      }
      const nextMenu = doc.getElementById('navigation-dialog');
      if (nextMenu !== menu) {
        menuObserver?.disconnect(); menu = nextMenu;
        if (menu) menuObserver?.observe(menu, { attributes: true, attributeFilter: ['open'] });
      }
    }
    function click(event) {
      const button = event.target.closest?.('[data-network-search], .network-route');
      if (!button || !root.contains(button) || button.disabled) return;
      const nav = win.SengokuNavigation;
      if (button.hasAttribute('data-network-search')) {
        event.preventDefault(); nav?.open?.(button, { focusSearch: true }); refresh();
      } else if (typeof nav?.activate === 'function') {
        // activate clicks the canonical control once and records its existing
        // recent history. Do not also let this duplicate reach app.js.
        event.preventDefault(); event.stopPropagation(); nav.activate(keyFor(button)); refresh();
      }
    }
    const Observer = win.MutationObserver;
    const viewObserver = typeof Observer === 'function' ? new Observer(() => refresh()) : null;
    const readyObserver = typeof Observer === 'function' ? new Observer(() => refresh()) : null;
    const menuObserver = typeof Observer === 'function' ? new Observer(() => refresh()) : null;
    function pause() { viewObserver?.disconnect(); readyObserver?.disconnect(); menuObserver?.disconnect(); menu = null; }
    function resume() {
      if (disposed) return;
      viewObserver?.observe(doc.body, { attributes: true, attributeFilter: ['data-main-view'] });
      readyObserver?.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
      lastState = ''; refresh();
    }
    function destroy() {
      if (disposed) return;
      disposed = true; pause(); root.removeEventListener('click', click);
      win.removeEventListener('pagehide', pause); win.removeEventListener('pageshow', resume);
    }
    root.addEventListener('click', click);
    win.addEventListener('pagehide', pause); win.addEventListener('pageshow', resume);
    resume();
    return { refresh, destroy };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { createNetworkUI };
  if (!global.document) return;
  const start = () => { if (!global.SengokuNetworkUI) global.SengokuNetworkUI = createNetworkUI(global); };
  if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})(typeof window === 'undefined' ? globalThis : window);
