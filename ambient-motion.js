/* Quiet continuous decoration. CSS owns every animation; this controller only
   admits visible surfaces after DOM/viewport changes, never on a frame loop. */
(function (global) {
  'use strict';
  const doc = global.document, root = doc?.documentElement;
  if (!root || global.SengokuAmbientMotion) return;

  const marker = 'data-ambient-visible', limit = 256;
  const shells = '.edition-mast,.edition-story,.edition-foot,.chronicle-rail,.chronicle-ledger,.modal-header,.social-header,.navigation-dialog-header,.progress-header,.site-header,.site-footer,.folio-hero,.english-hero,.mast';
  const panels = '.panel,.town-panel,.court-panel,.covert-panel,.roaming-panel,.settings-group,.article-section,.guide-quick,.share-journey,.share-support,.discovery-opening,.promotion-first-castle,.promotion-screens,.english-section,.premium-catalog,.player,.lost-layout';
  const radars = 'span.facility-radar';
  const candidates = shells + ',' + radars + ',' + panels;
  const scanExcluded = 'svg,a,input,select,textarea,summary,.sg-map-marker,.hotspot,[data-layout-handle],.layout-resize-handle,[role="separator"],.loading-mon,.ui-motion-layer,.ambient-atmosphere';
  const excluded = 'button,' + scanExcluded;
  const meaningfulClasses = new Set(Array.from((candidates + ',' + excluded).matchAll(/\.([\w-]+)/g), match => match[1]));
  const classKey = value => String(value || '').split(/\s+/).filter(name => meaningfulClasses.has(name)).sort().join(' ');
  const hidden = '[hidden],[inert],[aria-hidden="true"],dialog:not([open])';
  const tracked = new Map(), visible = new Set(), active = new Set(), pending = new Set(), changed = new Set(), removers = [];
  let atmosphere, intersections, subtree, preferences, timer = 0;
  let running = false, disposed = false, suspended = false, rescan = false, saturated = false, prune = false;
  let quiet, coarse, focusedDialog;
  try { quiet = global.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-contrast: more)'); } catch (_) {}
  try { coarse = global.matchMedia?.('(pointer: coarse)'); } catch (_) {}

  function listen(target, type, fn, options) {
    target?.addEventListener?.(type, fn, options);
    removers.push(() => target?.removeEventListener?.(type, fn, options));
  }
  function listenMedia(media, fn) {
    if (media?.addEventListener) listen(media, 'change', fn);
    else if (media?.addListener) { media.addListener(fn); removers.push(() => media.removeListener(fn)); }
  }
  function allowed() {
    return !disposed && !suspended && !doc.hidden && !quiet?.matches &&
      !global.navigator?.connection?.saveData &&
      root.getAttribute('data-presentation-motion') === 'standard' &&
      root.getAttribute('data-cyber-fx') === 'full';
  }
  function connected(el) { return el?.isConnected && el.nodeType === 1; }
  function selectable(el) {
    return connected(el) && el.namespaceURI !== 'http://www.w3.org/2000/svg' &&
      el.matches(candidates) && !el.closest(el.matches(radars) ? scanExcluded : excluded);
  }
  function eligible(el, dialog) {
    return selectable(el) && !el.closest(hidden) &&
      !el.matches(':disabled,[aria-disabled="true"],.is-disabled,[aria-busy="true"]') &&
      (!dialog || el === dialog || dialog.contains(el));
  }
  function unmark(el) { if (el.hasAttribute(marker)) el.removeAttribute(marker); }
  function untrack(el) {
    intersections?.unobserve(el); tracked.delete(el); visible.delete(el); active.delete(el); unmark(el);
  }
  function bucket(el) { return el.matches(shells) ? 0 : el.matches(radars) ? 1 : 2; }
  function register(el) {
    if (tracked.has(el) || !selectable(el)) return;
    if (tracked.size >= limit) { saturated = true; return; }
    tracked.set(el, { bucket: bucket(el) });
    intersections.observe(el);
  }
  function discover(host) {
    if (!connected(host) || host === atmosphere || host.closest(scanExcluded)) return;
    register(host);
    for (const el of host.querySelectorAll(candidates)) register(el);
  }
  function schedule() {
    if (!disposed && running && !timer) timer = global.setTimeout(flush, 90);
  }
  function reconcile() {
    const buckets = [[], [], []], dialogs = doc.querySelectorAll('dialog[open]');
    const dialog = doc.activeElement?.closest?.('dialog[open]') || dialogs[dialogs.length - 1];
    const cap = coarse?.matches ? 4 : 8;
    // Shell inlays and radar spans share one budget. The radar has priority
    // over its enclosing panel; buttons, inputs and portraits never animate.
    // Viewport changes only need to reconsider the intersecting subset.
    for (const el of visible) {
      const record = tracked.get(el);
      if (record) buckets[record.bucket].push(el);
    }
    const chosen = new Set();
    function admit(el) {
      // IntersectionObserver excludes display:none and clipped scroll content.
      // Visibility is the only remaining paint check, limited to admitted nodes.
      // A dense town can expose dozens of candidates at once. Validate only
      // the candidates needed to fill the paint budget; unused ones perform
      // no selector walks or style reads until a slot becomes available.
      if (chosen.size >= cap || !eligible(el, dialog)) return;
      // IO can report a child before its parent. Either order must keep only
      // one decorative layer on the same nested branch.
      for (const selected of chosen) if (selected.contains(el) || el.contains(selected)) return;
      if (global.getComputedStyle?.(el).visibility !== 'hidden') chosen.add(el);
    }
    for (const bucket of buckets) for (const el of bucket) { admit(el); if (chosen.size >= cap) break; }
    for (const el of active) if (!chosen.has(el)) { unmark(el); active.delete(el); }
    for (const el of chosen) {
      if (el.getAttribute(marker) !== 'true') el.setAttribute(marker, 'true');
      active.add(el);
    }
  }
  function flush() {
    timer = 0;
    if (!running || disposed) return;
    if (prune) {
      prune = false;
      for (const el of tracked.keys()) if (!selectable(el)) untrack(el);
    }
    for (const el of changed) {
      if (!selectable(el)) { if (tracked.has(el)) untrack(el); }
      else if (tracked.has(el)) tracked.get(el).bucket = bucket(el);
      else register(el);
    }
    changed.clear();
    if (saturated && tracked.size < limit) { rescan = true; saturated = false; }
    if (rescan) { rescan = false; pending.clear(); discover(doc.body); }
    else {
      for (const host of pending) {
        let nested = false;
        for (let p = host.parentElement; p; p = p.parentElement) if (pending.has(p)) { nested = true; break; }
        if (!nested) discover(host);
      }
      pending.clear();
    }
    reconcile();
  }
  function mutations(records) {
    let work = false;
    for (const record of records) {
      if (record.target === atmosphere || record.target.closest?.('.ui-motion-layer,.ambient-atmosphere')) continue;
      if (record.type === 'attributes') {
        const name = record.attributeName, target = record.target;
        // Live panels re-assign unchanged hidden/open values every second.
        if (record.oldValue !== undefined && typeof target.getAttribute === 'function' && record.oldValue === target.getAttribute(name)) continue;
        if (name === 'class') {
          // Clock state, selected controls and decoded portraits are paint-only
          // changes. They never rediscover or restyle the panel backgrounds.
          if (classKey(record.oldValue) === classKey(target.getAttribute('class'))) continue;
          changed.add(target);
          if (/hotspot|sg-map-marker|layout-resize-handle|loading-mon/.test((record.oldValue || '') + ' ' + target.getAttribute('class'))) {
            pending.add(target); prune = true;
          }
        }
        if (name === 'data-layout-handle' || name === 'role') { pending.add(target); prune = true; }
        work = true;
      } else {
        if (record.target.closest?.(scanExcluded)) continue;
        for (const node of record.addedNodes) if (node.nodeType === 1 && node !== atmosphere) { pending.add(node); work = true; }
        if (Array.from(record.removedNodes).some(node => node.nodeType === 1 && node !== atmosphere)) { prune = true; work = true; }
      }
    }
    if (work) schedule();
  }
  function stop() {
    running = false;
    root.removeAttribute('data-ambient-running');
    global.clearTimeout(timer); timer = 0;
    subtree?.disconnect(); intersections?.disconnect();
    for (const el of tracked.keys()) unmark(el);
    tracked.clear(); visible.clear(); active.clear(); pending.clear(); changed.clear(); saturated = false; rescan = false; prune = false;
  }
  function sync() {
    if (!allowed() || !doc.body) { stop(); return; }
    if (running) { schedule(); return; }
    running = true;
    if (!atmosphere?.isConnected) {
      atmosphere = doc.createElement('div'); atmosphere.className = 'ambient-atmosphere';
      atmosphere.setAttribute('aria-hidden', 'true'); atmosphere.setAttribute('inert', '');
      atmosphere.inert = true;
      // Three small light packets move over the stationary network tile. Keep
      // them in the decorative stage so live DOM updates never touch controls.
      for (const edge of ['east', 'west', 'north']) {
        const packet = doc.createElement('span');
        packet.className = 'ambient-packet ambient-packet-' + edge;
        atmosphere.append(packet);
      }
      doc.body.append(atmosphere);
    }
    root.setAttribute('data-ambient-running', 'true');
    // Older browsers keep the ambient backdrop without polling UI geometry.
    if (!intersections) return;
    subtree?.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true,
      attributeFilter: ['class', 'hidden', 'open', 'inert', 'aria-hidden', 'role', 'data-layout-handle'] });
    rescan = true; schedule();
  }
  function refresh() { if (running && intersections) rescan = true; sync(); }
  if (typeof global.IntersectionObserver === 'function') {
    intersections = new global.IntersectionObserver(entries => {
      if (!running || disposed) return;
      let work = false;
      for (const entry of entries) {
        const el = entry.target;
        if (!tracked.has(el)) continue;
        const showing = entry.isIntersecting && entry.intersectionRatio > 0;
        if (visible.has(el) === showing) continue;
        if (showing) visible.add(el); else visible.delete(el);
        work = true;
      }
      if (work) schedule();
    }, { threshold: [0, .01] });
  }
  if (typeof global.MutationObserver === 'function') {
    subtree = new global.MutationObserver(mutations);
    preferences = new global.MutationObserver(sync);
    preferences.observe(root, { attributes: true, attributeFilter: ['data-presentation-motion', 'data-cyber-fx'] });
  }
  listen(doc, 'visibilitychange', sync);
  listen(doc, 'focusin', () => {
    const dialog = doc.activeElement?.closest?.('dialog[open]');
    if (dialog !== focusedDialog) { focusedDialog = dialog; schedule(); }
  });
  listen(global, 'pagehide', () => { suspended = true; sync(); });
  listen(global, 'pageshow', () => { suspended = false; sync(); });
  listen(global, 'sengoku-presentation-change', sync);
  listen(global.navigator?.connection, 'change', sync);
  listenMedia(quiet, sync); listenMedia(coarse, schedule);
  if (!doc.body) listen(doc, 'DOMContentLoaded', sync, { once: true });
  global.SengokuAmbientMotion = {
    refresh,
    destroy() {
      if (disposed) return;
      disposed = true; stop(); preferences?.disconnect();
      for (const remove of removers) remove();
      atmosphere?.remove();
    }
  };
  sync();
})(typeof window !== 'undefined' ? window : globalThis);
