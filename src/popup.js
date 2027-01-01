(function () {
  'use strict';

  var sortApi = globalThis.MonbooruDefaultSort;
  var masonry = document.getElementById('enabled');
  var autoplay = document.getElementById('autoplay');
  var sortEnabled = document.getElementById('sortEnabled');
  var sortSelect = document.getElementById('sort');
  var orderSelect = document.getElementById('order');
  var detailMargin = document.getElementById('detailMargin');
  var detailMarginValue = document.getElementById('detailMarginValue');
  var moveTags = document.getElementById('detailMoveTags');
  var previews = document.getElementById('detailPreviews');
  var previewSize = document.getElementById('previewSize');
  var previewSizeValue = document.getElementById('previewSizeValue');
  var prefetchCount = document.getElementById('prefetchCount');
  var prefetchCountValue = document.getElementById('prefetchCountValue');
  var area = null;

  var SORTS = ['newest', 'filesize', 'order'];

  // Shared preference names in chrome.storage.sync, and the page localStorage
  // keys the content scripts fall back to when extension storage is missing.
  var FALLBACK = {
    enabled: 'monbooru-masonry.enabled',
    thumbSize: 'monbooru-masonry.thumb-size',
    nativeThumbSize: 'monbooru-masonry.native-thumb-size',
    autoplay: 'monbooru-tweaks.autoplay',
    sortEnabled: 'monbooru-tweaks.sort-enabled',
    sort: 'monbooru-tweaks.sort',
    sortOrder: 'monbooru-tweaks.sort-order',
    detailMargin: 'monbooru-tweaks.detail-margin',
    detailMoveTags: 'monbooru-tweaks.detail-move-tags',
    detailPreviews: 'monbooru-tweaks.detail-previews',
    previewSize: 'monbooru-tweaks.preview-size',
    prefetchCount: 'monbooru-tweaks.prefetch-count'
  };
  var DEFAULTS = {
    enabled: true,
    autoplay: true,
    sortEnabled: true, sort: 'newest', sortOrder: 'desc',
    detailMargin: 28,
    detailMoveTags: true,
    detailPreviews: true,
    previewSize: 120,
    prefetchCount: 2
  };

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) area = chrome.storage.sync;
    else if (typeof browser !== 'undefined' && browser.storage && browser.storage.sync) area = browser.storage.sync;
  } catch (e) {}
  if (!area) area = localStorageArea();

  // Picture margin on image pages, in px (0-200; the default 28 matches
  // Monbooru's own toolbar-to-picture spacing).
  function normalizeDetailMargin(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return 28;
    return Math.min(200, Math.max(0, Math.round(n)));
  }

  // Previous / next previews in the top corners of the picture and the viewer.
  function normalizePreviews(value) {
    return value !== false && value !== '0' && value !== 'false';
  }

  // Size of the preview thumbnails, in px (64-240; default 120).
  function normalizePreviewSize(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return 120;
    return Math.min(240, Math.max(64, Math.round(n)));
  }

  // Upcoming images to preload (0-10; 0 turns it off, default 2).
  function normalizePrefetch(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return 2;
    return Math.min(10, Math.max(0, Math.round(n)));
  }

  function normalizeSort(raw) {
    // Shared rules from sort-pref.js, with a small fallback for a page where
    // that file was not loaded.
    if (sortApi) return sortApi.normalizePrefs(raw);
    raw = raw || {};
    var sort = SORTS.indexOf(raw.sort) >= 0 ? raw.sort : 'newest';
    var order = sort === 'order' || raw.order === 'asc' ? 'asc' : 'desc';
    return {
      enabled: raw.enabled !== false && raw.enabled !== 0 && raw.enabled !== 'false',
      sort: sort,
      order: order
    };
  }

  function fromItems(items) {
    items = items || {};
    var prefs = normalizeSort({ enabled: items.sortEnabled, sort: items.sort, order: items.sortOrder });
    return {
      enabled: items.enabled !== false,
      autoplay: items.autoplay !== false && items.autoplay !== '0' && items.autoplay !== 'false',
      sortEnabled: prefs.enabled,
      sort: prefs.sort,
      order: prefs.order,
      detailMargin: normalizeDetailMargin(items.detailMargin),
      detailMoveTags: items.detailMoveTags !== false && items.detailMoveTags !== '0',
      detailPreviews: normalizePreviews(items.detailPreviews),
      previewSize: normalizePreviewSize(items.previewSize),
      prefetchCount: normalizePrefetch(items.prefetchCount)
    };
  }

  function showDetailMargin(value) {
    var margin = normalizeDetailMargin(value);
    detailMargin.value = String(margin);
    detailMarginValue.textContent = margin + 'px';
  }

  function showPreviewSize(value) {
    var size = normalizePreviewSize(value);
    previewSize.value = String(size);
    previewSizeValue.textContent = size + 'px';
  }

  function showPrefetch(value) {
    var count = normalizePrefetch(value);
    prefetchCount.value = String(count);
    prefetchCountValue.textContent = count === 0 ? 'Off' : count + (count === 1 ? ' image' : ' images');
  }

  function showSort(prefs) {
    sortEnabled.checked = prefs.enabled;
    sortSelect.value = prefs.sort;
    orderSelect.value = prefs.order;
    // Collection order only reads start to end; Monbooru's own select resets
    // the direction when Collection order is picked.
    var locked = prefs.sort === 'order';
    orderSelect.disabled = locked;
    orderSelect.title = locked ? 'Collection order is always ascending.' : '';
  }

  function show(items) {
    var state = fromItems(items);
    masonry.checked = state.enabled;
    autoplay.checked = state.autoplay;
    // showSort speaks the sort-pref shape (enabled / sort / order); in the
    // merged state object "enabled" is Masonry, so pass the sort flag across.
    showSort({ enabled: state.sortEnabled, sort: state.sort, order: state.order });
    showDetailMargin(state.detailMargin);
    moveTags.checked = state.detailMoveTags;
    previews.checked = state.detailPreviews;
    showPreviewSize(state.previewSize);
    showPrefetch(state.prefetchCount);
  }

  function currentSort() {
    return normalizeSort({ enabled: sortEnabled.checked, sort: sortSelect.value, order: orderSelect.value });
  }

  function refresh() {
    area.get(DEFAULTS, function (items) {
      ack();
      show(items);
    });
  }

  function ack() {
    try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
  }

  function store(values) {
    area.set(values, ack);
    // In the same document storage events do not fire; tell a content script
    // sharing this page world (tests, storage-less use) directly.
    try { window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: values })); } catch (e) {}
  }

  // Opened outside the extension (a plain page or a test fixture), the page's
  // localStorage stands in for chrome.storage.sync under the same keys the
  // content scripts read when the extension APIs are missing.
  function localStorageArea() {
    function read(key, fallback) {
      var raw = null;
      try { raw = window.localStorage.getItem(key); } catch (e) {}
      return raw === null ? fallback : raw;
    }
    return {
      get: function (defaults, callback) {
        defaults = defaults || {};
        callback({
          enabled: read(FALLBACK.enabled, defaults.enabled === false ? '0' : '1') !== '0',
          autoplay: read(FALLBACK.autoplay, defaults.autoplay === false ? '0' : '1') !== '0',
          sortEnabled: read(FALLBACK.sortEnabled, defaults.sortEnabled === false ? '0' : '1') !== '0',
          sort: read(FALLBACK.sort, defaults.sort || ''),
          sortOrder: read(FALLBACK.sortOrder, defaults.sortOrder || ''),
          detailMargin: read(FALLBACK.detailMargin, String(defaults.detailMargin == null ? 28 : defaults.detailMargin)),
          detailMoveTags: read(FALLBACK.detailMoveTags, defaults.detailMoveTags === false ? '0' : '1') !== '0',
          detailPreviews: read(FALLBACK.detailPreviews, defaults.detailPreviews === false ? '0' : '1') !== '0',
          previewSize: read(FALLBACK.previewSize, String(defaults.previewSize == null ? 120 : defaults.previewSize)),
          prefetchCount: read(FALLBACK.prefetchCount, String(defaults.prefetchCount == null ? 2 : defaults.prefetchCount))
        });
      },
      set: function (values, callback) {
        try {
          if ('enabled' in values) window.localStorage.setItem(FALLBACK.enabled, values.enabled ? '1' : '0');
          if ('autoplay' in values) window.localStorage.setItem(FALLBACK.autoplay, values.autoplay ? '1' : '0');
          if ('sortEnabled' in values) window.localStorage.setItem(FALLBACK.sortEnabled, values.sortEnabled ? '1' : '0');
          if ('sort' in values) window.localStorage.setItem(FALLBACK.sort, values.sort || '');
          if ('sortOrder' in values) window.localStorage.setItem(FALLBACK.sortOrder, values.sortOrder || '');
          if ('detailMargin' in values) window.localStorage.setItem(FALLBACK.detailMargin, String(normalizeDetailMargin(values.detailMargin)));
          if ('detailMoveTags' in values) window.localStorage.setItem(FALLBACK.detailMoveTags, values.detailMoveTags ? '1' : '0');
          if ('detailPreviews' in values) window.localStorage.setItem(FALLBACK.detailPreviews, values.detailPreviews ? '1' : '0');
          if ('previewSize' in values) window.localStorage.setItem(FALLBACK.previewSize, String(normalizePreviewSize(values.previewSize)));
          if ('prefetchCount' in values) window.localStorage.setItem(FALLBACK.prefetchCount, String(normalizePrefetch(values.prefetchCount)));
        } catch (e) {}
        if (callback) callback();
      }
    };
  }

  refresh();

  masonry.addEventListener('change', function () {
    store({ enabled: masonry.checked });
  });

  autoplay.addEventListener('change', function () {
    store({ autoplay: autoplay.checked });
  });

  sortEnabled.addEventListener('change', function () {
    var prefs = currentSort();
    showSort(prefs);
    store({ sortEnabled: prefs.enabled, sort: prefs.sort, sortOrder: prefs.order });
  });

  sortSelect.addEventListener('change', function () {
    var prefs = currentSort();
    showSort(prefs);
    store({ sortEnabled: prefs.enabled, sort: prefs.sort, sortOrder: prefs.order });
  });

  orderSelect.addEventListener('change', function () {
    var prefs = currentSort();
    showSort(prefs);
    store({ sortEnabled: prefs.enabled, sort: prefs.sort, sortOrder: prefs.order });
  });

  detailMargin.addEventListener('input', function () {
    var margin = normalizeDetailMargin(detailMargin.value);
    detailMarginValue.textContent = margin + 'px';
    store({ detailMargin: margin });
  });

  moveTags.addEventListener('change', function () {
    store({ detailMoveTags: moveTags.checked });
  });

  previews.addEventListener('change', function () {
    store({ detailPreviews: previews.checked });
  });

  previewSize.addEventListener('input', function () {
    var size = normalizePreviewSize(previewSize.value);
    previewSizeValue.textContent = size + 'px';
    store({ previewSize: size });
  });

  prefetchCount.addEventListener('input', function () {
    var count = normalizePrefetch(prefetchCount.value);
    prefetchCountValue.textContent = count === 0 ? 'Off' : count + (count === 1 ? ' image' : ' images');
    store({ prefetchCount: count });
  });

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, areaName) {
        if (areaName !== 'sync' || !changes) return;
        if (!changes.enabled && !changes.autoplay && !changes.sortEnabled && !changes.sort && !changes.sortOrder && !changes.detailMargin && !changes.detailMoveTags && !changes.detailPreviews && !changes.previewSize && !changes.prefetchCount) return;
        if (changes.enabled) masonry.checked = changes.enabled.newValue !== false;
        if (changes.autoplay) autoplay.checked = changes.autoplay.newValue !== false && changes.autoplay.newValue !== '0' && changes.autoplay.newValue !== 'false';
        if (changes.detailMargin) showDetailMargin(changes.detailMargin.newValue);
        if (changes.detailMoveTags) moveTags.checked = changes.detailMoveTags.newValue !== false;
        if (changes.detailPreviews) previews.checked = normalizePreviews(changes.detailPreviews.newValue);
        if (changes.previewSize) showPreviewSize(changes.previewSize.newValue);
        if (changes.prefetchCount) showPrefetch(changes.prefetchCount.newValue);
        if (changes.sortEnabled || changes.sort || changes.sortOrder) refresh();
      });
    }
  } catch (e) {}

  // Storage-less fallback: follow writes made by another tab (an in-page gear
  // or a second popup) through the storage event.
  window.addEventListener('storage', function (event) {
    if (!event) return;
    if (event.key !== null && event.key.indexOf('monbooru-tweaks.') !== 0 && event.key.indexOf('monbooru-masonry.') !== 0) return;
    refresh();
  });
})();
