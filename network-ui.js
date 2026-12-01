/* Keep the small command strip accessible without a second navigation state.
   The existing data-view/data-action click handlers perform every action. */
(function (global) {
  'use strict';
  const doc = global.document;
  const root = doc?.querySelector?.('.network-wayfinder');
  if (!root || !doc.body) return;
  const links = Array.from(root.querySelectorAll('[data-view]'));
  function refresh() {
    const view = doc.body.getAttribute('data-main-view');
    root.hidden = view === 'start';
    for (const link of links) {
      const active = link.getAttribute('data-view') === view;
      if (active && link.getAttribute('aria-current') !== 'page') link.setAttribute('aria-current','page');
      else if (!active && link.hasAttribute('aria-current')) link.removeAttribute('aria-current');
    }
  }
  const observer = typeof global.MutationObserver === 'function' ? new global.MutationObserver(refresh) : null;
  function resume() { observer?.observe(doc.body,{attributes:true,attributeFilter:['data-main-view']}); refresh(); }
  global.addEventListener('pagehide',()=>observer?.disconnect());
  global.addEventListener('pageshow',resume);
  resume();
})(typeof window === 'undefined' ? globalThis : window);
