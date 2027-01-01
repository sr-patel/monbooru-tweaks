/*
 * Monbooru Tweaks - default sort content script.
 *
 * Keeps the preferred sort on Monbooru galleries:
 *  - a gallery URL with no sort of its own is sent to the same URL with the
 *    preferred sort: term in q before the page is shown;
 *  - links into the gallery (folders, tags, sources, saved searches) are sent
 *    the same way, so switching folders never falls back to Date added;
 *  - a gallery the page fetched itself (search submit, HTMX swap, Back
 *    without a cache) is re-requested with the sort when it lands without one.
 * A sort the URL already carries, and a pick just made in Monbooru's Sort
 * menu, always win. Other pages and other sites are left alone.
 *
 * Preferences live beside the other Tweaks in chrome.storage.sync under the
 * sortEnabled / sort / sortOrder keys. Without the extension APIs (a plain
 * script include, tests), the page's localStorage stands in for them.
 */
(function () {
  'use strict';

  var api = globalThis.MonbooruDefaultSort;
  if (!api) return;

  var FALLBACK_ENABLED_KEY = 'monbooru-tweaks.sort-enabled';
  var FALLBACK_SORT_KEY = 'monbooru-tweaks.sort';
  var FALLBACK_ORDER_KEY = 'monbooru-tweaks.sort-order';
  var SORT_FIELD = 'search-sort';
  var ORDER_FIELD = 'search-order';
  var SETTLE_MS = 250;
  // A Sort menu pick opens a short window in which swaps are taken to belong
  // to that pick. Its afterSettle event consumes the window whenever it lands,
  // so a slow search that swaps after the window is still left alone.
  var PICK_GRACE_MS = 3000;
  var PICK_SETTLE_MS = 15000;

  var prefs = api.normalizePrefs(null);
  var ready = false;
  var suppressSwapUntil = 0;
  var suppressSettleUntil = 0;
  var swapTimer = 0;

  // ---- preferences --------------------------------------------------------

  function storageArea() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) return chrome.storage.sync;
      if (typeof browser !== 'undefined' && browser.storage && browser.storage.sync) return browser.storage.sync;
    } catch (e) {}
    return null;
  }

  // The shared settings keep one storage key per preference; sort-pref's own
  // prefs object still speaks enabled / sort / order.
  function fromStorage(items) {
    items = items || {};
    return api.normalizePrefs({
      enabled: items.sortEnabled,
      sort: items.sort,
      order: items.sortOrder
    });
  }

  // Without the extension APIs (a plain script include, tests), the page's
  // localStorage stands in for chrome.storage.sync.
  function readFallback() {
    try {
      var ls = window.localStorage;
      return api.normalizePrefs({
        enabled: ls.getItem(FALLBACK_ENABLED_KEY) !== '0',
        sort: ls.getItem(FALLBACK_SORT_KEY) || '',
        order: ls.getItem(FALLBACK_ORDER_KEY) || ''
      });
    } catch (e) {
      return api.normalizePrefs(null);
    }
  }

  function loadPrefs() {
    return new Promise(function (resolve) {
      var area = storageArea();
      if (!area) { resolve(readFallback()); return; }
      var settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        resolve(value);
      }
      try {
        area.get({ sortEnabled: true, sort: '', sortOrder: '' }, function (items) {
          var failure = null;
          try {
            if (typeof chrome !== 'undefined' && chrome.runtime) failure = chrome.runtime.lastError;
          } catch (e) {}
          finish(failure || !items ? readFallback() : fromStorage(items));
        });
        // A stale extension context can leave a callback uncalled.
        window.setTimeout(function () { finish(readFallback()); }, 1000);
      } catch (e) {
        finish(readFallback());
      }
    });
  }

  // ---- the default --------------------------------------------------------

  function currentUrl() {
    return window.location.pathname + window.location.search + window.location.hash;
  }

  function rewritten(href) {
    if (!prefs.enabled) return null;
    try {
      return api.rewriteUrl(href, prefs, window.location.href);
    } catch (e) {
      return null;
    }
  }

  // Sends the page itself to its sorted URL. Only used when the URL has no
  // sort of its own, so the rewritten URL always stops the second pass.
  function applyToPage() {
    var target = rewritten(window.location.href);
    if (!target || target === currentUrl()) return false;
    window.location.replace(target);
    return true;
  }

  // After the page swapped in new content itself (an HTMX search or
  // pagination), the URL is already pushed: if it has no sort, load the
  // sorted URL in its place. A Sort menu pick sets suppressSwapUntil first,
  // so picking Date added on purpose is not undone.
  function checkAfterSwap() {
    if (!ready || !prefs.enabled) return;
    if (Date.now() < suppressSwapUntil) return;
    if (!api.isGalleryPath(window.location.pathname)) return;
    if (!document.getElementById(SORT_FIELD)) return; // not a gallery page
    var target = rewritten(window.location.href);
    if (!target || target === currentUrl()) return;
    window.location.replace(target);
  }

  function scheduleSwapCheck() {
    if (swapTimer) window.clearTimeout(swapTimer);
    swapTimer = window.setTimeout(function () {
      swapTimer = 0;
      checkAfterSwap();
    }, SETTLE_MS);
  }

  function onSwapEvent(event) {
    if (!ready || !prefs.enabled) return;
    var now = Date.now();
    // The settle that belongs to the pick just made: drop any check an
    // afterSwap of the same response may already have scheduled.
    if (event && event.type === 'htmx:afterSettle' && now < suppressSettleUntil) {
      suppressSettleUntil = 0;
      suppressSwapUntil = 0;
      if (swapTimer) {
        window.clearTimeout(swapTimer);
        swapTimer = 0;
      }
      return;
    }
    if (now < suppressSwapUntil) return;
    scheduleSwapCheck();
  }

  // A plain link into the gallery: go straight to its sorted URL, so the
  // unsorted page is never requested and there is no flash of Date added.
  function onClick(event) {
    if (!ready || !prefs.enabled) return;
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var node = event.target;
    if (node && node.nodeType !== 1) node = node.parentElement;
    var anchor = node && node.closest ? node.closest('a[href]') : null;
    if (!anchor) return;
    var linkTarget = anchor.getAttribute('target');
    if (linkTarget && linkTarget !== '_self') return;
    if (anchor.hasAttribute('download')) return;
    // Links htmx already navigates in place (pagination): leave the swap and
    // its pushed URL to htmx; the pushed URL carries the current sort, and the
    // after-settle check covers any swap that lands without one.
    if (anchor.hasAttribute('hx-get') || anchor.hasAttribute('hx-post')
      || anchor.hasAttribute('hx-put') || anchor.hasAttribute('hx-patch')
      || anchor.hasAttribute('hx-delete')) return;
    var raw = anchor.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#') return;
    if (/^\s*(?:javascript|mailto|tel|blob|data):/i.test(raw)) return;
    var target = rewritten(anchor.href);
    if (!target || target === currentUrl()) return;
    event.preventDefault();
    window.location.assign(target);
  }

  function onSortPick(event) {
    var el = event.target;
    if (!el || !el.id) return;
    if (el.id !== SORT_FIELD && el.id !== ORDER_FIELD) return;
    suppressSwapUntil = Date.now() + PICK_GRACE_MS;
    suppressSettleUntil = Date.now() + PICK_SETTLE_MS;
  }

  document.addEventListener('click', onClick, true);
  document.addEventListener('change', onSortPick, true);

  // htmx events bubble to the document; listen there so swapped-in content
  // needs no re-binding. afterSwap fires before the DOM settles, so every one
  // reschedules the same check.
  document.addEventListener('htmx:afterSwap', onSwapEvent);
  document.addEventListener('htmx:afterSettle', onSwapEvent);
  document.addEventListener('htmx:historyRestore', onSwapEvent);

  // ---- start --------------------------------------------------------------

  loadPrefs().then(function (loaded) {
    prefs = loaded;
    ready = true;
    // At document_start the page has not painted yet: replace the URL before
    // the unsorted document is ever shown.
    applyToPage();
  });

  // Preferences changed in the toolbar popup or the in-page gear: keep the
  // object current so the next link click or swap uses it, and re-sort this
  // page when it is a gallery still waiting on the fallback.
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, areaName) {
        if (areaName !== 'sync' || !changes) return;
        if (!changes.sortEnabled && !changes.sort && !changes.sortOrder) return;
        loadPrefs().then(function (updated) {
          prefs = updated;
          ready = true;
          checkAfterSwap();
        });
      });
    }
  } catch (e) {}

  // Storage-less fallback: the popup or the gear in the same page world
  // (tests) writes localStorage and fires this event so the open page follows
  // straight away; a write from another tab arrives as a storage event.
  function reloadFallback() {
    prefs = readFallback();
    ready = true;
    checkAfterSwap();
  }
  window.addEventListener('monbooru-tweaks:changed', reloadFallback);
  window.addEventListener('storage', function (event) {
    if (!event) return;
    if (event.key !== null && event.key !== FALLBACK_ENABLED_KEY
      && event.key !== FALLBACK_SORT_KEY && event.key !== FALLBACK_ORDER_KEY) return;
    reloadFallback();
  });

  // Expose nothing on the page, but let a test include read the live state
  // through a CustomEvent if it needs to.
  window.addEventListener('monbooru-tweaks:sort-state', function (event) {
    if (event && typeof event.detail === 'function') event.detail({ prefs: prefs, ready: ready });
  });
})();
