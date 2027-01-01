/*
 * Monbooru Tweaks - content script.
 *
 * Finds Monbooru's gallery grid (.thumb-grid), lays its cards out in the
 * shortest column, adds an XL choice to the Thumbs ramp, and puts a small
 * Tweaks menu beside Select mode on gallery pages and at the right end of
 * the detail toolbar on image pages, with the same settings as the toolbar
 * popup. Nothing runs on pages without a gallery grid or detail toolbar;
 * default-sort.js handles the sorting itself.
 */
(function () {
  'use strict';

  var layout = globalThis.MonbooruMasonryLayout;
  if (!layout) return;

  var GRID_CLASS = 'monbooru-masonry-grid';
  var READY_CLASS = 'monbooru-masonry-ready';
  var CONTROL_ATTR = 'data-monbooru-masonry-control';
  var LAYOUT_ATTR = 'data-masonry-layout';
  var FALLBACK_KEY = 'monbooru-masonry.enabled';
  var THUMB_FALLBACK_KEY = 'monbooru-masonry.thumb-size';
  var NATIVE_THUMB_FALLBACK_KEY = 'monbooru-masonry.native-thumb-size';
  var SORT_ENABLED_FALLBACK_KEY = 'monbooru-tweaks.sort-enabled';
  var SORT_FALLBACK_KEY = 'monbooru-tweaks.sort';
  var SORT_ORDER_FALLBACK_KEY = 'monbooru-tweaks.sort-order';
  var DETAIL_MARGIN_FALLBACK_KEY = 'monbooru-tweaks.detail-margin';
  var DETAIL_MOVE_FALLBACK_KEY = 'monbooru-tweaks.detail-move-tags';
  var DETAIL_MARGIN_MIN = 0;
  var DETAIL_MARGIN_MAX = 200;
  var DETAIL_MARGIN_DEFAULT = 28;
  var DETAIL_PREVIEWS_FALLBACK_KEY = 'monbooru-tweaks.detail-previews';
  var PREVIEW_SIZE_FALLBACK_KEY = 'monbooru-tweaks.preview-size';
  var PREFETCH_FALLBACK_KEY = 'monbooru-tweaks.prefetch-count';
  var AUTOPLAY_FALLBACK_KEY = 'monbooru-tweaks.autoplay';
  var PREVIEW_MIN = 64;
  var PREVIEW_MAX = 240;
  var PREVIEW_STEP = 8;
  var PREVIEW_DEFAULT = 120;
  var PREFETCH_MIN = 0;
  var PREFETCH_MAX = 10;
  var PREFETCH_DEFAULT = 2;
  var THUMB_SIZES = ['s', 'm', 'l', 'xl'];
  var NATIVE_THUMB_SIZES = ['s', 'm', 'l'];
  var SORT_VALUES = ['newest', 'filesize', 'order'];
  var XL_CLASS = 'mtm-thumb-xl';
  var AUTOPLAY_CLASS = 'mtm-autoplay';
  var SETTINGS_ATTR = 'data-monbooru-tweaks-settings';
  var PAGER_CLASS = 'mtm-gallery-pager';
  var TWEAK_ATTR = 'data-tweak';
  // Solid cog (Material settings glyph), so the gear button reads as settings
  // rather than the sun-style circle-and-rays it used to show.
  var SETTINGS_ICON_PATH = 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z';
  var states = new Map();
  var pagerThumbs = new WeakMap();
  var enabled = true;
  var thumbSize = '';
  var nativeThumbSize = '';
  // Default sort settings. default-sort.js reads the same storage keys and is
  // the one that rewrites URLs; the gear keeps the shared preferences.
  var sortEnabled = true;
  var sortBy = 'newest';
  var sortOrder = 'desc';
  // Detail picture margin in px (equal space above and below the picture
  // on the wide image page); detail.js reads the same key.
  var detailMargin = DETAIL_MARGIN_DEFAULT;
  // Move tags and annotations (and the controls under the picture) to the
  // right column on image pages; detail.js reads the same key.
  var detailMoveTags = true;
  // Previous / next previews in the top corners of the picture and the
  // full-screen viewer (detailPreviews), the size of their thumbnails in px
  // (previewSize) and how many upcoming images to preload (prefetchCount,
  // 0 = off); detail.js reads the same keys.
  var detailPreviews = true;
  var previewSize = PREVIEW_DEFAULT;
  var prefetchCount = PREFETCH_DEFAULT;
  // Autoplay GIFs and videos in the gallery grid: swap each card's still
  // thumbnail for Monbooru's animated hover preview while the card is in or
  // near the viewport. Works in Grid and Masonry alike.
  var autoplay = true;
  var autoplayRecords = new Map();
  var autoplayStills = new WeakMap();
  var autoplayObserver = null;
  var settingsSeq = 0;
  var started = false;
  var scanScheduled = false;

  function storageArea() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) return chrome.storage.sync;
      if (typeof browser !== 'undefined' && browser.storage && browser.storage.sync) return browser.storage.sync;
    } catch (e) {}
    return null;
  }

  function readFallback() {
    try {
      return window.localStorage.getItem(FALLBACK_KEY) !== '0';
    } catch (e) {
      return true;
    }
  }

  function writeFallback(value) {
    try {
      window.localStorage.setItem(FALLBACK_KEY, value ? '1' : '0');
    } catch (e) {}
  }

  function normalizeThumbSize(value) {
    return THUMB_SIZES.indexOf(value) >= 0 ? value : '';
  }

  function normalizeNativeThumbSize(value) {
    return NATIVE_THUMB_SIZES.indexOf(value) >= 0 ? value : '';
  }

  function normalizeSort(value) {
    return SORT_VALUES.indexOf(value) >= 0 ? value : 'newest';
  }

  // Collection order only ever reads start to end, like Monbooru's own select.
  function settleSort(enabledValue, sort, order) {
    var value = normalizeSort(sort);
    return {
      sortEnabled: enabledValue !== false,
      sort: value,
      sortOrder: value === 'order' ? 'asc' : (order === 'asc' ? 'asc' : 'desc')
    };
  }

  function normalizeDetailMargin(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return DETAIL_MARGIN_DEFAULT;
    return Math.min(DETAIL_MARGIN_MAX, Math.max(DETAIL_MARGIN_MIN, Math.round(n)));
  }

  function readDetailMarginFallback() {
    try {
      return normalizeDetailMargin(window.localStorage.getItem(DETAIL_MARGIN_FALLBACK_KEY));
    } catch (e) {
      return DETAIL_MARGIN_DEFAULT;
    }
  }

  function writeDetailMarginFallback(value) {
    try {
      window.localStorage.setItem(DETAIL_MARGIN_FALLBACK_KEY, String(value));
    } catch (e) {}
  }

  function normalizeDetailMove(value) {
    return value !== false && value !== '0' && value !== 'false';
  }

  function readDetailMoveFallback() {
    try {
      var raw = window.localStorage.getItem(DETAIL_MOVE_FALLBACK_KEY);
      return raw === null ? true : normalizeDetailMove(raw);
    } catch (e) {
      return true;
    }
  }

  function writeDetailMoveFallback(value) {
    try {
      window.localStorage.setItem(DETAIL_MOVE_FALLBACK_KEY, value ? '1' : '0');
    } catch (e) {}
  }

  function normalizeDetailPreviews(value) {
    return value !== false && value !== '0' && value !== 'false';
  }

  function readDetailPreviewsFallback() {
    try {
      var raw = window.localStorage.getItem(DETAIL_PREVIEWS_FALLBACK_KEY);
      return raw === null ? true : normalizeDetailPreviews(raw);
    } catch (e) {
      return true;
    }
  }

  function writeDetailPreviewsFallback(value) {
    try {
      window.localStorage.setItem(DETAIL_PREVIEWS_FALLBACK_KEY, value ? '1' : '0');
    } catch (e) {}
  }

  function normalizeAutoplay(value) {
    return value !== false && value !== '0' && value !== 'false';
  }

  function readAutoplayFallback() {
    try {
      var raw = window.localStorage.getItem(AUTOPLAY_FALLBACK_KEY);
      return raw === null ? true : normalizeAutoplay(raw);
    } catch (e) {
      return true;
    }
  }

  function writeAutoplayFallback(value) {
    try {
      window.localStorage.setItem(AUTOPLAY_FALLBACK_KEY, value ? '1' : '0');
    } catch (e) {}
  }

  function normalizePreviewSize(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return PREVIEW_DEFAULT;
    return Math.min(PREVIEW_MAX, Math.max(PREVIEW_MIN, Math.round(n)));
  }

  function readPreviewSizeFallback() {
    try {
      return normalizePreviewSize(window.localStorage.getItem(PREVIEW_SIZE_FALLBACK_KEY));
    } catch (e) {
      return PREVIEW_DEFAULT;
    }
  }

  function writePreviewSizeFallback(value) {
    try {
      window.localStorage.setItem(PREVIEW_SIZE_FALLBACK_KEY, String(value));
    } catch (e) {}
  }

  function normalizePrefetch(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return PREFETCH_DEFAULT;
    return Math.min(PREFETCH_MAX, Math.max(PREFETCH_MIN, Math.round(n)));
  }

  function readPrefetchFallback() {
    try {
      return normalizePrefetch(window.localStorage.getItem(PREFETCH_FALLBACK_KEY));
    } catch (e) {
      return PREFETCH_DEFAULT;
    }
  }

  function writePrefetchFallback(value) {
    try {
      window.localStorage.setItem(PREFETCH_FALLBACK_KEY, String(value));
    } catch (e) {}
  }

  function readSortFallback() {
    try {
      var ls = window.localStorage;
      return settleSort(
        ls.getItem(SORT_ENABLED_FALLBACK_KEY) !== '0',
        ls.getItem(SORT_FALLBACK_KEY),
        ls.getItem(SORT_ORDER_FALLBACK_KEY)
      );
    } catch (e) {
      return settleSort(true, '', '');
    }
  }

  function readThumbFallback() {
    try {
      return normalizeThumbSize(window.localStorage.getItem(THUMB_FALLBACK_KEY));
    } catch (e) {
      return '';
    }
  }

  function writeThumbFallback(value) {
    try {
      window.localStorage.setItem(THUMB_FALLBACK_KEY, value);
    } catch (e) {}
  }

  function readNativeThumbFallback() {
    try {
      return normalizeNativeThumbSize(window.localStorage.getItem(NATIVE_THUMB_FALLBACK_KEY));
    } catch (e) {
      return '';
    }
  }

  function writeNativeThumbFallback(value) {
    try {
      window.localStorage.setItem(NATIVE_THUMB_FALLBACK_KEY, value);
    } catch (e) {}
  }

  function loadState() {
    var sortFallback = readSortFallback();
    var fallback = {
      enabled: readFallback(),
      thumbSize: readThumbFallback(),
      nativeThumbSize: readNativeThumbFallback(),
      sortEnabled: sortFallback.sortEnabled,
      sort: sortFallback.sort,
      sortOrder: sortFallback.sortOrder,
      detailMargin: readDetailMarginFallback(),
      detailMoveTags: readDetailMoveFallback(),
      detailPreviews: readDetailPreviewsFallback(),
      previewSize: readPreviewSizeFallback(),
      prefetchCount: readPrefetchFallback(),
      autoplay: readAutoplayFallback()
    };
    return new Promise(function (resolve) {
      var area = storageArea();
      if (!area) { resolve(fallback); return; }
      var settled = false;
      function finish(state) {
        if (settled) return;
        settled = true;
        resolve(state);
      }
      try {
        area.get({ enabled: true, thumbSize: '', nativeThumbSize: '', sortEnabled: true, sort: '', sortOrder: '', detailMargin: DETAIL_MARGIN_DEFAULT, detailMoveTags: true, detailPreviews: true, previewSize: PREVIEW_DEFAULT, prefetchCount: PREFETCH_DEFAULT, autoplay: true }, function (items) {
          var failure = null;
          try {
            if (typeof chrome !== 'undefined' && chrome.runtime) failure = chrome.runtime.lastError;
          } catch (e) {}
          if (failure || !items) { finish(fallback); return; }
          var nextSort = settleSort(items.sortEnabled, items.sort, items.sortOrder);
          finish({
            enabled: items.enabled !== false,
            thumbSize: normalizeThumbSize(items.thumbSize),
            nativeThumbSize: normalizeNativeThumbSize(items.nativeThumbSize),
            sortEnabled: nextSort.sortEnabled,
            sort: nextSort.sort,
            sortOrder: nextSort.sortOrder,
            detailMargin: normalizeDetailMargin(items.detailMargin),
            detailMoveTags: normalizeDetailMove(items.detailMoveTags),
            detailPreviews: normalizeDetailPreviews(items.detailPreviews),
            previewSize: normalizePreviewSize(items.previewSize),
            prefetchCount: normalizePrefetch(items.prefetchCount),
            autoplay: normalizeAutoplay(items.autoplay)
          });
        });
        // A stale extension context can leave a callback uncalled.
        window.setTimeout(function () { finish(fallback); }, 1000);
      } catch (e) {
        finish(fallback);
      }
    });
  }

  function persistEnabled(value) {
    writeFallback(value);
    var area = storageArea();
    if (!area) return;
    try {
      area.set({ enabled: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function persistThumbSize(value) {
    writeThumbFallback(value);
    var area = storageArea();
    if (!area) return;
    try {
      area.set({ thumbSize: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function persistNativeThumbSize(value) {
    if (!value) return;
    writeNativeThumbFallback(value);
    var area = storageArea();
    if (!area) return;
    try {
      area.set({ nativeThumbSize: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function persistSort() {
    try {
      window.localStorage.setItem(SORT_ENABLED_FALLBACK_KEY, sortEnabled ? '1' : '0');
      window.localStorage.setItem(SORT_FALLBACK_KEY, sortBy);
      window.localStorage.setItem(SORT_ORDER_FALLBACK_KEY, sortOrder);
    } catch (e) {}
    var area = storageArea();
    if (!area) {
      // Without extension storage, tell default-sort.js in this page straight
      // away (same-document storage events do not fire).
      try {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', {
          detail: { sortEnabled: sortEnabled, sort: sortBy, sortOrder: sortOrder }
        }));
      } catch (e) {}
      return;
    }
    try {
      area.set({ sortEnabled: sortEnabled, sort: sortBy, sortOrder: sortOrder }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function persistDetailMargin(value) {
    writeDetailMarginFallback(value);
    var area = storageArea();
    if (!area) {
      // Without extension storage, tell detail.js in this page straight away
      // (same-document storage events do not fire).
      try {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', {
          detail: { detailMargin: detailMargin }
        }));
      } catch (e) {}
      return;
    }
    try {
      area.set({ detailMargin: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  // Adopt a Picture margin from storage, the popup or either in-page control.
  function setDetailMargin(value, persist) {
    var next = normalizeDetailMargin(value);
    var changed = detailMargin !== next;
    detailMargin = next;
    updateSettingsUI();
    if (persist && changed) persistDetailMargin(detailMargin);
  }

  function persistDetailMoveTags(value) {
    writeDetailMoveFallback(value);
    var area = storageArea();
    if (!area) {
      // Without extension storage, tell detail.js in this page straight away
      // (same-document storage events do not fire).
      try {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', {
          detail: { detailMoveTags: detailMoveTags }
        }));
      } catch (e) {}
      return;
    }
    try {
      area.set({ detailMoveTags: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  // Adopt the Move tags and annotations toggle from storage, the popup or
  // either in-page control.
  function setDetailMoveTags(value, persist) {
    var next = normalizeDetailMove(value);
    var changed = detailMoveTags !== next;
    detailMoveTags = next;
    updateSettingsUI();
    if (persist && changed) persistDetailMoveTags(detailMoveTags);
  }

  function persistDetailPreviews(value) {
    writeDetailPreviewsFallback(value);
    var area = storageArea();
    if (!area) {
      try {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', {
          detail: { detailPreviews: detailPreviews }
        }));
      } catch (e) {}
      return;
    }
    try {
      area.set({ detailPreviews: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  // Adopt the previous / next previews toggle from storage, the popup or
  // either in-page control.
  function setDetailPreviews(value, persist) {
    var next = normalizeDetailPreviews(value);
    var changed = detailPreviews !== next;
    detailPreviews = next;
    updateSettingsUI();
    if (persist && changed) persistDetailPreviews(detailPreviews);
  }

  function persistPreviewSize(value) {
    writePreviewSizeFallback(value);
    var area = storageArea();
    if (!area) {
      try {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', {
          detail: { previewSize: previewSize }
        }));
      } catch (e) {}
      return;
    }
    try {
      area.set({ previewSize: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function setPreviewSize(value, persist) {
    var next = normalizePreviewSize(value);
    var changed = previewSize !== next;
    previewSize = next;
    updateSettingsUI();
    if (persist && changed) persistPreviewSize(previewSize);
  }

  function persistPrefetch(value) {
    writePrefetchFallback(value);
    var area = storageArea();
    if (!area) {
      try {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', {
          detail: { prefetchCount: prefetchCount }
        }));
      } catch (e) {}
      return;
    }
    try {
      area.set({ prefetchCount: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function setPrefetch(value, persist) {
    var next = normalizePrefetch(value);
    var changed = prefetchCount !== next;
    prefetchCount = next;
    updateSettingsUI();
    if (persist && changed) persistPrefetch(prefetchCount);
  }

  function persistAutoplay(value) {
    writeAutoplayFallback(value);
    var area = storageArea();
    if (!area) return;
    try {
      area.set({ autoplay: value }, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  // Adopt the autoplay toggle from storage, the popup or the gear.
  function setAutoplay(value, persist) {
    var next = normalizeAutoplay(value);
    var changed = autoplay !== next;
    autoplay = next;
    updateSettingsUI();
    if (persist && changed) persistAutoplay(autoplay);
    if (changed) syncAutoplay();
  }

  // Adopt Default sort settings from storage or the gear menu without writing
  // them back. default-sort.js handles the actual sorting from the same keys.
  function setSortPrefs(enabledValue, sort, order, persist) {
    var next = settleSort(enabledValue, sort, order);
    var changed = sortEnabled !== next.sortEnabled || sortBy !== next.sort || sortOrder !== next.sortOrder;
    sortEnabled = next.sortEnabled;
    sortBy = next.sort;
    sortOrder = next.sortOrder;
    updateSettingsUI();
    if (persist && changed) persistSort();
  }

  function px(value, fallback) {
    var n = parseFloat(value);
    return isFinite(n) ? n : fallback;
  }

  function makeControl() {
    var pref = document.createElement('span');
    pref.className = 'view-pref mtm-view-pref';
    pref.setAttribute(CONTROL_ATTR, '');

    var label = document.createElement('span');
    label.className = 'mtm-view-label';
    label.textContent = 'View';

    var ramp = document.createElement('span');
    ramp.className = 'pref-ramp mtm-layout-ramp';
    ramp.setAttribute('role', 'group');
    ramp.setAttribute('aria-label', 'Gallery layout');

    [
      ['grid', 'Grid', 'Standard square grid'],
      ['masonry', 'Masonry', 'Uncropped masonry layout']
    ].forEach(function (entry) {
      var button = document.createElement('button');
      button.type = 'button';
      button.setAttribute(LAYOUT_ATTR, entry[0]);
      button.title = entry[2];
      button.textContent = entry[1];
      ramp.appendChild(button);
    });

    pref.appendChild(label);
    pref.appendChild(ramp);
    pref.addEventListener('click', function (event) {
      var button = event.target.closest ? event.target.closest('button[' + LAYOUT_ATTR + ']') : null;
      if (!button || !pref.isConnected) return;
      setEnabled(button.getAttribute(LAYOUT_ATTR) === 'masonry', true);
    });
    return pref;
  }

  function ensureThumbButtons() {
    var ramps = document.querySelectorAll('#thumb-size-ramp');
    for (var i = 0; i < ramps.length; i++) {
      if (ramps[i].querySelector('button[data-thumb="xl"]')) continue;
      var button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-thumb', 'xl');
      button.setAttribute('aria-pressed', 'false');
      button.title = 'Extra-large thumbnails';
      button.textContent = 'XL';
      ramps[i].appendChild(button);
    }
    updateThumbControls();
  }

  function updateThumbControls() {
    var buttons = document.querySelectorAll('#thumb-size-ramp button[data-thumb]');
    for (var i = 0; i < buttons.length; i++) {
      var size = buttons[i].getAttribute('data-thumb');
      if (size === 'xl') {
        buttons[i].setAttribute('aria-pressed', String(thumbSize === 'xl'));
      } else if (thumbSize) {
        // Native S / M / L buttons keep their own state until the add-on
        // has a saved choice; the XL class only overrides --thumb-max.
        buttons[i].setAttribute('aria-pressed', String(size === thumbSize));
      }
    }
    updateSettingsUI();
  }

  function gridNativeThumbSize() {
    var grids = document.querySelectorAll('.thumb-grid');
    for (var i = 0; i < grids.length; i++) {
      if (grids[i].classList.contains('thumb-lg')) return 'l';
      if (grids[i].classList.contains('thumb-sm')) return 's';
    }
    return 'm';
  }

  function makeSettingRow(tweak, titleText) {
    var label = document.createElement('label');
    label.className = 'mtm-setting-row';

    var text = document.createElement('span');
    text.className = 'mtm-setting-text';
    var title = document.createElement('span');
    title.className = 'mtm-setting-title';
    title.textContent = titleText;
    text.appendChild(title);

    var input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.setAttribute(TWEAK_ATTR, tweak);
    input.addEventListener('change', function () {
      if (tweak === 'masonry') setEnabled(input.checked, true);
      else if (tweak === 'autoplay') setAutoplay(input.checked, true);
      else if (tweak === 'sort') setSortPrefs(input.checked, sortBy, sortOrder, true);
      else if (tweak === 'detailMoveTags') setDetailMoveTags(input.checked, true);
      else if (tweak === 'detailPreviews') setDetailPreviews(input.checked, true);
    });

    label.appendChild(text);
    label.appendChild(input);
    return label;
  }

  function makeSortField(labelText, field, options) {
    var wrap = document.createElement('label');
    wrap.className = 'mtm-sort-field';
    var text = document.createElement('span');
    text.className = 'mtm-sort-label';
    text.textContent = labelText;
    var select = document.createElement('select');
    select.className = 'mtm-sort-select';
    select.setAttribute('data-sort-select', field);
    options.forEach(function (entry) {
      var option = document.createElement('option');
      option.value = entry[0];
      option.textContent = entry[1];
      select.appendChild(option);
    });
    select.addEventListener('change', function () {
      if (field === 'sort') setSortPrefs(sortEnabled, select.value, sortOrder, true);
      else setSortPrefs(sortEnabled, sortBy, select.value, true);
    });
    wrap.appendChild(text);
    wrap.appendChild(select);
    return wrap;
  }

  // Sort by / Direction selects under the Default sort switch. They stay
  // usable while the switch is off so a choice can be set up in advance.
  function makeSortOptions() {
    var box = document.createElement('div');
    box.className = 'mtm-sort-options';
    box.appendChild(makeSortField('Sort by', 'sort', [
      ['newest', 'Date added'],
      ['filesize', 'File size'],
      ['order', 'Collection order']
    ]));
    box.appendChild(makeSortField('Direction', 'order', [
      ['desc', '\u2193 Descending'],
      ['asc', '\u2191 Ascending']
    ]));
    return box;
  }

  // A labelled range slider with a live value readout.
  // Deliberately not a .mtm-setting-row: it is a range, not a switch, and the
  // switches stay the first focusable controls in the panel.
  function makeRangeField(opts) {
    var box = document.createElement('div');
    box.className = 'mtm-size-field';

    var head = document.createElement('div');
    head.className = 'mtm-size-head';
    var title = document.createElement('span');
    title.className = 'mtm-size-title';
    title.textContent = opts.title;
    var value = document.createElement('output');
    value.className = 'mtm-size-value';
    value.setAttribute(opts.valueAttr, '');
    value.textContent = opts.format(opts.read());
    head.appendChild(title);
    head.appendChild(value);

    var input = document.createElement('input');
    input.type = 'range';
    input.className = 'mtm-size-range';
    input.setAttribute(opts.inputAttr, '');
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.value = String(opts.read());
    input.setAttribute('aria-label', opts.ariaLabel);
    input.setAttribute('aria-valuetext', opts.format(opts.read()));
    input.addEventListener('input', function () {
      opts.write(input.value);
    });

    box.appendChild(head);
    box.appendChild(input);
    return box;
  }

  // Picture margin slider for the image detail page, under the Default sort
  // options.
  function makeMarginField() {
    return makeRangeField({
      title: 'Picture margin',
      inputAttr: 'data-detail-margin',
      valueAttr: 'data-detail-margin-value',
      min: DETAIL_MARGIN_MIN,
      max: DETAIL_MARGIN_MAX,
      step: 4,
      ariaLabel: 'Picture margin on image pages',
      read: function () { return detailMargin; },
      write: function (value) { setDetailMargin(value, true); },
      format: function (value) { return value + 'px'; }
    });
  }

  // Size of the previous / next previews under the picture and in the
  // full-screen viewer.
  function makePreviewSizeField() {
    return makeRangeField({
      title: 'Preview size',
      inputAttr: 'data-preview-size',
      valueAttr: 'data-preview-size-value',
      min: PREVIEW_MIN,
      max: PREVIEW_MAX,
      step: PREVIEW_STEP,
      ariaLabel: 'Preview size',
      read: function () { return previewSize; },
      write: function (value) { setPreviewSize(value, true); },
      format: function (value) { return value + 'px'; }
    });
  }

  // How many upcoming images of the walk to preload; 0 turns it off.
  function makePrefetchField() {
    return makeRangeField({
      title: 'Prefetch',
      inputAttr: 'data-prefetch-count',
      valueAttr: 'data-prefetch-count-value',
      min: PREFETCH_MIN,
      max: PREFETCH_MAX,
      step: 1,
      ariaLabel: 'Images to prefetch ahead',
      read: function () { return prefetchCount; },
      write: function (value) { setPrefetch(value, true); },
      format: function (value) { return value === 0 ? 'Off' : value + (value === 1 ? ' image' : ' images'); }
    });
  }

  function makeSettingsGroup(titleText, children) {
    var group = document.createElement('div');
    group.className = 'mtm-settings-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', titleText);
    var title = document.createElement('div');
    title.className = 'mtm-settings-group-title';
    title.setAttribute('aria-hidden', 'true');
    title.textContent = titleText;
    group.appendChild(title);
    children.forEach(function (child) { group.appendChild(child); });
    return group;
  }

  function makeSettingsMenu() {
    var wrapper = document.createElement('div');
    wrapper.className = 'mtm-settings';
    wrapper.setAttribute(SETTINGS_ATTR, '');

    var panelId = 'mtm-settings-panel-' + (++settingsSeq);
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'mtm-settings-btn';
    button.setAttribute('aria-label', 'Monbooru Tweaks settings');
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', panelId);
    button.title = 'Monbooru Tweaks settings';

    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var cog = document.createElementNS(ns, 'path');
    cog.setAttribute('d', SETTINGS_ICON_PATH);
    svg.appendChild(cog);
    button.appendChild(svg);

    var panel = document.createElement('div');
    panel.className = 'mtm-settings-panel';
    panel.id = panelId;
    panel.hidden = true;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Monbooru Tweaks');

    panel.appendChild(makeSettingsGroup('Gallery', [
      makeSettingRow('masonry', 'Masonry view'),
      makeSettingRow('autoplay', 'Autoplay GIFs and videos'),
      makeSettingRow('sort', 'Default sort'),
      makeSortOptions()
    ]));
    panel.appendChild(makeSettingsGroup('Image page', [
      makeSettingRow('detailMoveTags', 'Move tags and annotations'),
      makeMarginField(),
      makeSettingRow('detailPreviews', 'Prev / next previews'),
      makePreviewSizeField()
    ]));
    panel.appendChild(makeSettingsGroup('Viewer', [
      makePrefetchField()
    ]));

    button.addEventListener('click', function () {
      var open = panel.hidden;
      setSettingsOpen(wrapper, open);
      if (open) {
        var first = panel.querySelector('input');
        if (first) first.focus();
      }
    });
    wrapper.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !panel.hidden) {
        event.stopPropagation();
        setSettingsOpen(wrapper, false);
        button.focus();
      }
    });
    wrapper.addEventListener('focusout', function (event) {
      if (!panel.hidden && event.relatedTarget && !wrapper.contains(event.relatedTarget)) {
        setSettingsOpen(wrapper, false);
      }
    });

    wrapper.appendChild(button);
    wrapper.appendChild(panel);
    return wrapper;
  }

  // Keep an open panel inside the viewport: cap its height at the room below
  // its top edge so it scrolls instead of running off the bottom of a phone
  // screen. Runs whenever the panel opens and on window resize.
  function fitSettingsPanel(wrapper) {
    var panel = wrapper.querySelector('.mtm-settings-panel');
    if (!panel || panel.hidden) return;
    panel.style.maxHeight = '';
    var rect = panel.getBoundingClientRect();
    var room = Math.floor(window.innerHeight - rect.top - 8);
    // max-height only bounds the content box unless the page sets
    // border-box, so take the panel's padding and border out of the room too.
    var extra = Math.max(0, Math.ceil(rect.height - panel.clientHeight));
    panel.style.maxHeight = Math.max(96, room - extra) + 'px';
  }

  function setSettingsOpen(wrapper, open) {
    var panel = wrapper.querySelector('.mtm-settings-panel');
    var button = wrapper.querySelector('.mtm-settings-btn');
    if (!panel || !button) return;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    wrapper.classList.toggle('is-open', open);
    if (open) fitSettingsPanel(wrapper);
    else panel.style.maxHeight = '';
  }

  // Gallery pages get the gear at the end of the status row beside Select
  // mode; image pages get the same gear at the right end of the detail
  // toolbar, so the same settings are reachable from both.
  function ensureSettingsMenus() {
    var rows = document.querySelectorAll('.gallery-status-row');
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].querySelector('[' + SETTINGS_ATTR + ']')) rows[i].appendChild(makeSettingsMenu());
    }
    var bars = document.querySelectorAll('.detail-topbar');
    for (var b = 0; b < bars.length; b++) {
      if (bars[b].querySelector('[' + SETTINGS_ATTR + ']')) continue;
      var host = bars[b].querySelector('.detail-topbar-right') || bars[b];
      host.appendChild(makeSettingsMenu());
    }
    updateSettingsUI();
  }

  function directSettings(row) {
    for (var i = 0; i < row.children.length; i++) {
      if (row.children[i].hasAttribute(SETTINGS_ATTR)) return row.children[i];
    }
    return null;
  }

  // The gallery status row that owns a pagination block: the row holding it,
  // or the last row before it on the page.
  function statusRowFor(pager) {
    var rows = document.querySelectorAll('.gallery-status-row');
    var found = null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].compareDocumentPosition(pager) & Node.DOCUMENT_POSITION_FOLLOWING) found = rows[i];
    }
    return found;
  }

  // The .thumb-grid of the gallery belonging to a status row. Recorded with
  // each pager we adopt so a later grid swap that has no top pager (a
  // single-page or empty result) can tell that the row's pager is stale.
  function galleryThumbFor(row) {
    var grids = document.querySelectorAll('#gallery-grid');
    for (var i = 0; i < grids.length; i++) {
      if (row.compareDocumentPosition(grids[i]) & Node.DOCUMENT_POSITION_FOLLOWING) {
        return grids[i].querySelector('.thumb-grid');
      }
    }
    return null;
  }

  // Monbooru always renders the #gallery-pager-top wrapper, but leaves it
  // empty on a single-page or empty result: only a wrapper with the
  // .pagination controls is a pager worth moving.
  function pagerHasControls(pager) {
    return !!(pager && pager.querySelector('.pagination'));
  }

  // Monbooru renders the top gallery pager (Page 1 / 2, First, Prev, Next,
  // Last) above the grid, where it takes a row of its own. Fold it into the
  // status row after the Tweaks gear; the CSS draws the small divider.
  function ensureTopPager() {
    var rows = document.querySelectorAll('.gallery-status-row');
    if (!rows.length) return;
    var pagers = Array.prototype.slice.call(document.querySelectorAll('#gallery-pager-top'));
    if (!pagers.length) return;

    // A pager outside the status rows is fresh from Monbooru: either the
    // page's own pager inside #gallery-grid or the one a swapped grid brings
    // in. A direct child of a status row is one we already moved, or a
    // replacement swapped in by the lazy count request.
    var fresh = new Map();
    for (var i = 0; i < pagers.length; i++) {
      var parent = pagers[i].parentElement;
      if (parent && parent.classList.contains('gallery-status-row')) continue;
      var owner = statusRowFor(pagers[i]);
      if (owner) fresh.set(owner, pagers[i]);
    }

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var owned = [];
      for (var c = 0; c < row.children.length; c++) {
        if (row.children[c].id === 'gallery-pager-top') owned.push(row.children[c]);
      }
      var chosen = null;
      if (fresh.has(row)) {
        var incoming = fresh.get(row);
        if (!pagerHasControls(incoming)) {
          // The grid now on screen has no page count. Leave its empty native
          // wrapper where Monbooru put it and clear the pager we had moved.
          for (var e = 0; e < owned.length; e++) row.removeChild(owned[e]);
          continue;
        }
        chosen = incoming;
      } else {
        if (!owned.length) continue;
        // An unmarked pager in the row is a fresh out-of-band replacement
        // (the lazy count request); prefer it over the page it replaced.
        for (var o = 0; o < owned.length; o++) {
          if (!owned[o].classList.contains(PAGER_CLASS) && pagerHasControls(owned[o])) {
            chosen = owned[o];
            break;
          }
        }
        if (!chosen) {
          for (var q = 0; q < owned.length; q++) {
            if (pagerHasControls(owned[q])) { chosen = owned[q]; break; }
          }
        }
        if (!chosen) {
          for (var n = 0; n < owned.length; n++) row.removeChild(owned[n]);
          continue;
        }
        // A marked pager belongs to the grid it was adopted for. If the grid
        // has since been swapped for a page that brings no pager at all, drop
        // it rather than show the previous page's count.
        if (chosen.classList.contains(PAGER_CLASS) && pagerThumbs.get(chosen) !== galleryThumbFor(row)) {
          for (var s = 0; s < owned.length; s++) row.removeChild(owned[s]);
          continue;
        }
      }
      // A fresh pager belongs to the page now on screen; the pager already in
      // the row is from the page it replaced. Keep only the fresh one.
      for (var d = 0; d < owned.length; d++) {
        if (owned[d] !== chosen) row.removeChild(owned[d]);
      }
      var settings = directSettings(row);
      if (chosen.parentElement !== row || (settings && chosen.previousElementSibling !== settings)) {
        if (settings) row.insertBefore(chosen, settings.nextSibling);
        else row.appendChild(chosen);
      }
      if (!chosen.classList.contains(PAGER_CLASS)) chosen.classList.add(PAGER_CLASS);
      pagerThumbs.set(chosen, galleryThumbFor(row));
    }
  }

  function updateSettingsUI() {
    var inputs = document.querySelectorAll('[' + SETTINGS_ATTR + '] input[' + TWEAK_ATTR + ']');
    for (var i = 0; i < inputs.length; i++) {
      var tweak = inputs[i].getAttribute(TWEAK_ATTR);
      if (tweak === 'masonry') inputs[i].checked = enabled;
      else if (tweak === 'autoplay') inputs[i].checked = autoplay;
      else if (tweak === 'sort') inputs[i].checked = sortEnabled;
      else if (tweak === 'detailMoveTags') inputs[i].checked = detailMoveTags;
      else if (tweak === 'detailPreviews') inputs[i].checked = detailPreviews;
    }
    var selects = document.querySelectorAll('[' + SETTINGS_ATTR + '] select[data-sort-select]');
    for (var j = 0; j < selects.length; j++) {
      var field = selects[j].getAttribute('data-sort-select');
      if (field === 'sort') {
        selects[j].value = sortBy;
      } else if (field === 'order') {
        selects[j].value = sortOrder;
        selects[j].disabled = sortBy === 'order';
        // Only write attributes that actually change: the document observer
        // treats childList edits as new content, so rewriting the same title
        // on every scan would trigger an endless rescan.
        var nextTitle = sortBy === 'order' ? 'Collection order is always ascending.' : '';
        if (selects[j].title !== nextTitle) selects[j].title = nextTitle;
      }
    }
    var ranges = document.querySelectorAll('[' + SETTINGS_ATTR + '] input[data-detail-margin]');
    for (var r = 0; r < ranges.length; r++) {
      if (ranges[r].value !== String(detailMargin)) ranges[r].value = String(detailMargin);
      var text = detailMargin + 'px';
      // The document observer treats childList edits inside the settings
      // menu as its own UI and ignores them, but only writing real changes
      // keeps the focus and screen-reader output calm.
      if (ranges[r].getAttribute('aria-valuetext') !== text) ranges[r].setAttribute('aria-valuetext', text);
    }
    var values = document.querySelectorAll('[' + SETTINGS_ATTR + '] [data-detail-margin-value]');
    for (var v = 0; v < values.length; v++) {
      var nextValue = detailMargin + 'px';
      if (values[v].textContent !== nextValue) values[v].textContent = nextValue;
    }
    var previewRanges = document.querySelectorAll('[' + SETTINGS_ATTR + '] input[data-preview-size]');
    for (var pr = 0; pr < previewRanges.length; pr++) {
      if (previewRanges[pr].value !== String(previewSize)) previewRanges[pr].value = String(previewSize);
      var previewText = previewSize + 'px';
      if (previewRanges[pr].getAttribute('aria-valuetext') !== previewText) previewRanges[pr].setAttribute('aria-valuetext', previewText);
    }
    var previewValues = document.querySelectorAll('[' + SETTINGS_ATTR + '] [data-preview-size-value]');
    for (var pv = 0; pv < previewValues.length; pv++) {
      var nextPreview = previewSize + 'px';
      if (previewValues[pv].textContent !== nextPreview) previewValues[pv].textContent = nextPreview;
    }
    var prefetchRanges = document.querySelectorAll('[' + SETTINGS_ATTR + '] input[data-prefetch-count]');
    for (var fr = 0; fr < prefetchRanges.length; fr++) {
      if (prefetchRanges[fr].value !== String(prefetchCount)) prefetchRanges[fr].value = String(prefetchCount);
      var prefetchText = prefetchCount === 0 ? 'Off' : prefetchCount + (prefetchCount === 1 ? ' image' : ' images');
      if (prefetchRanges[fr].getAttribute('aria-valuetext') !== prefetchText) prefetchRanges[fr].setAttribute('aria-valuetext', prefetchText);
    }
    var prefetchValues = document.querySelectorAll('[' + SETTINGS_ATTR + '] [data-prefetch-count-value]');
    for (var fv = 0; fv < prefetchValues.length; fv++) {
      var nextPrefetch = prefetchCount === 0 ? 'Off' : prefetchCount + (prefetchCount === 1 ? ' image' : ' images');
      if (prefetchValues[fv].textContent !== nextPrefetch) prefetchValues[fv].textContent = nextPrefetch;
    }
  }

  function applyThumbSize(grids) {
    // With no stored size to enforce (for example when the synced key is
    // cleared on an open tab) fall back to the native size on record and
    // always drop the add-on's own classes, so nothing stale is left behind.
    var native = thumbSize || nativeThumbSize;
    for (var i = 0; i < grids.length; i++) {
      grids[i].classList.toggle('thumb-sm', native === 's');
      grids[i].classList.toggle('thumb-lg', native === 'l');
      grids[i].classList.toggle(XL_CLASS, thumbSize === 'xl');
    }
  }

  // Adopt a thumbnail size from storage or the Thumbs ramp (S / M / L / XL).
  function setThumbSize(value, persist) {
    value = normalizeThumbSize(value);
    if (value === 'xl') {
      if (!nativeThumbSize) nativeThumbSize = gridNativeThumbSize();
    } else if (value) {
      nativeThumbSize = value;
    }
    var changed = thumbSize !== value;
    thumbSize = value;
    applyThumbSize(document.querySelectorAll('.thumb-grid'));
    updateThumbControls();
    if (persist) {
      persistThumbSize(thumbSize);
      persistNativeThumbSize(nativeThumbSize);
    }
    if (changed) scheduleAll();
  }

  function updateControls() {
    var controls = document.querySelectorAll('[' + CONTROL_ATTR + ']');
    for (var i = 0; i < controls.length; i++) {
      var buttons = controls[i].querySelectorAll('button[' + LAYOUT_ATTR + ']');
      for (var j = 0; j < buttons.length; j++) {
        var wantsMasonry = buttons[j].getAttribute(LAYOUT_ATTR) === 'masonry';
        buttons[j].setAttribute('aria-pressed', String(wantsMasonry === enabled));
      }
    }
    updateSettingsUI();
  }

  function ensureControls() {
    var prefs = document.querySelectorAll('.view-prefs');
    for (var i = 0; i < prefs.length; i++) {
      if (!prefs[i].querySelector('[' + CONTROL_ATTR + ']')) prefs[i].appendChild(makeControl());
    }
    updateControls();
  }

  function prepareImages(state, card) {
    var images = card.querySelectorAll('img.thumb-img');
    for (var i = 0; i < images.length; i++) {
      var img = images[i];
      if (state.images.has(img)) continue;

      var record = {
        img: img,
        originalLoading: img.getAttribute('loading'),
        originalAspect: img.style.aspectRatio,
        aspectSet: false
      };
      record.onChange = function () {
        var rec = this.record;
        var image = rec.img;
        // Monbooru swaps in an animated hover image; keep the card's box
        // sized to the still thumbnail so hovering never shifts the layout.
        if (!image.dataset.hovering && image.naturalWidth > 0 && image.naturalHeight > 0) {
          image.style.aspectRatio = image.naturalWidth + ' / ' + image.naturalHeight;
          rec.aspectSet = true;
        }
        state.schedule();
      }.bind({ record: record });

      state.images.set(img, record);
      img.addEventListener('load', record.onChange);
      img.addEventListener('error', record.onChange);

      // Lazy images below the fold would otherwise sit at zero height in a
      // masonry layout and never be reached by the browser's lazy loader.
      if (record.originalLoading !== 'eager') img.setAttribute('loading', 'eager');
      if (img.complete) record.onChange();
    }
  }

  function layoutGrid(state) {
    var grid = state.grid;
    if (!enabled || !grid.isConnected || states.get(grid) !== state) return;

    var cs = window.getComputedStyle(grid);
    var padLeft = px(cs.paddingLeft, 0);
    var padRight = px(cs.paddingRight, 0);
    var padTop = px(cs.paddingTop, 0);
    var padBottom = px(cs.paddingBottom, 0);
    var borderTop = px(cs.borderTopWidth, 0);
    var borderBottom = px(cs.borderBottomWidth, 0);
    var width = grid.clientWidth - padLeft - padRight;
    if (width <= 0) return; // hidden tab or display:none ancestor

    var columnGap = px(cs.columnGap, 8);
    var rowGap = px(cs.rowGap, columnGap);
    var thumbMax = px(cs.getPropertyValue('--thumb-max'), 180) || 180;
    var geo = layout.geometry(width, thumbMax, columnGap);

    var records = [];
    var children = grid.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.classList.contains('thumb-card')) {
        prepareImages(state, child);
        records.push({ el: child, kind: 'card' });
        if (state.resizeObserver && !state.observed.has(child)) {
          state.observed.add(child);
          state.resizeObserver.observe(child);
        }
      } else if ((child.classList.contains('thumb-cluster-header') || child.classList.contains('no-results')) && !child.hidden) {
        records.push({ el: child, kind: 'full' });
        if (state.resizeObserver && !state.observed.has(child)) {
          state.observed.add(child);
          state.resizeObserver.observe(child);
        }
      }
    }

    if (records.length === 0) {
      grid.style.removeProperty('height');
      grid.classList.remove(READY_CLASS);
      return;
    }

    // Set every width before measuring so all height reads share one reflow.
    for (var w = 0; w < records.length; w++) {
      records[w].el.style.width = (records[w].kind === 'card' ? geo.columnWidth : width) + 'px';
    }

    var items = [];
    for (var m = 0; m < records.length; m++) {
      items.push({
        kind: records[m].kind,
        height: records[m].el.getBoundingClientRect().height
      });
    }

    var result = layout.computeLayout({
      width: width,
      columnGap: columnGap,
      rowGap: rowGap,
      thumbMax: thumbMax,
      items: items
    });

    for (var p = 0; p < records.length; p++) {
      var place = result.placements[p];
      var style = records[p].el.style;
      style.left = (padLeft + place.left) + 'px';
      style.top = (padTop + place.top) + 'px';
    }

    grid.style.height = (borderTop + padTop + result.height + padBottom + borderBottom) + 'px';
    grid.classList.add(READY_CLASS);
  }

  function addGrid(grid) {
    var state = {
      grid: grid,
      frame: 0,
      images: new Map(),
      observed: new Set(),
      resizeObserver: null,
      classObserver: null
    };
    state.schedule = function () {
      if (state.frame || !enabled || states.get(grid) !== state) return;
      state.frame = window.requestAnimationFrame(function () {
        state.frame = 0;
        layoutGrid(state);
      });
    };

    states.set(grid, state);
    grid.classList.add(GRID_CLASS);

    if (typeof ResizeObserver === 'function') {
      state.resizeObserver = new ResizeObserver(function () { state.schedule(); });
      state.resizeObserver.observe(grid);
    }
    // S / M / L changes --thumb-max, which changes the column count even
    // though the grid's own width did not change.
    if (typeof MutationObserver === 'function') {
      state.classObserver = new MutationObserver(function () { state.schedule(); });
      state.classObserver.observe(grid, { attributes: true, attributeFilter: ['class'] });
    }

    layoutGrid(state);
  }

  function removeGrid(grid) {
    var state = states.get(grid);
    if (!state) return;
    states.delete(grid);

    if (state.frame) window.cancelAnimationFrame(state.frame);
    if (state.resizeObserver) state.resizeObserver.disconnect();
    if (state.classObserver) state.classObserver.disconnect();

    state.images.forEach(function (record) {
      var img = record.img;
      img.removeEventListener('load', record.onChange);
      img.removeEventListener('error', record.onChange);
      if (record.originalLoading === null) img.removeAttribute('loading');
      else img.setAttribute('loading', record.originalLoading);
      if (record.aspectSet) img.style.aspectRatio = record.originalAspect || '';
    });

    grid.style.removeProperty('height');
    var children = grid.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.classList.contains('thumb-card') || child.classList.contains('thumb-cluster-header') || child.classList.contains('no-results')) {
        child.style.removeProperty('left');
        child.style.removeProperty('top');
        child.style.removeProperty('width');
      }
    }
    grid.classList.remove(READY_CLASS);
    grid.classList.remove(GRID_CLASS);
  }

  function removeAllGrids() {
    Array.from(states.keys()).forEach(removeGrid);
  }

  function scheduleAll() {
    states.forEach(function (state) { state.schedule(); });
  }

  // --- Autoplay GIFs and videos -------------------------------------------
  // Monbooru gives video and GIF cards a data-hover pointing at a short,
  // silent animated WebP it normally swaps in on hover. With autoplay on, the
  // same clip stands in for the still thumbnail while the card is in or near
  // the viewport, and the still comes back when the card scrolls away. The
  // cards keep data-hover, so Monbooru's own hover swap still works and the
  // two never undo each other.

  function autoplayResolve(raw) {
    if (!raw) return '';
    try {
      return new URL(raw, document.baseURI).href;
    } catch (e) {
      return '';
    }
  }

  function autoplayObserverFor() {
    if (autoplayObserver) return autoplayObserver;
    if (typeof IntersectionObserver !== 'function') return null;
    autoplayObserver = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var record = autoplayRecords.get(entries[i].target);
        if (!record) continue;
        record.visible = entries[i].isIntersecting;
        applyAutoplay(record);
      }
    }, { root: null, rootMargin: '120px 0px', threshold: 0 });
    return autoplayObserver;
  }

  function applyAutoplay(record) {
    var img = record.img;
    var card = record.card;
    if (!img.isConnected || !card.isConnected) return;
    var shouldPlay = autoplay && record.visible && !record.failed && !!record.hoverUrl;
    record.playing = shouldPlay;
    card.classList.toggle(AUTOPLAY_CLASS, shouldPlay);
    var target = shouldPlay ? record.hoverUrl : record.stillUrl;
    // Monbooru's hover swap saves the current source in dataset.orig and
    // restores it on mouseout. Keep that saved source equal to the one
    // autoplay wants, so a hover or mouseout never undoes autoplay and
    // turning autoplay off mid-hover never undoes the hover.
    if (img.dataset.hovering && img.dataset.orig) {
      if (img.dataset.orig !== target) img.dataset.orig = target;
      return;
    }
    if (img.src !== target) img.src = target;
  }

  function autoplayOnError(record) {
    // Only an error on the animated clip while autoplay is showing it counts.
    // A broken clip is not retried; the card stays on its still thumbnail
    // until the card is re-tracked (a new page or a swapped image element).
    if (!record.playing || record.img.src !== record.hoverUrl) return;
    record.failed = true;
    applyAutoplay(record);
    var img = record.img;
    if (img.dataset.hovering) {
      delete img.dataset.hovering;
      delete img.dataset.orig;
      img.onerror = null;
    }
    if (img.src !== record.stillUrl) img.src = record.stillUrl;
  }

  function trackAutoplayCard(card, img) {
    var hoverUrl = autoplayResolve(card.getAttribute('data-hover'));
    if (!hoverUrl) return null;
    var stillUrl = img.dataset.hovering && img.dataset.orig
      ? autoplayResolve(img.dataset.orig)
      : img.src;
    // The same image element re-tracked while autoplay was still showing the
    // clip keeps the still thumbnail recorded for it the first time.
    if (img.src === hoverUrl && autoplayStills.has(img)) stillUrl = autoplayStills.get(img);
    if (!stillUrl || stillUrl === hoverUrl) return null;
    if (!autoplayStills.has(img)) autoplayStills.set(img, stillUrl);
    var observer = autoplayObserverFor();
    var record = {
      card: card,
      img: img,
      hoverUrl: hoverUrl,
      stillUrl: stillUrl,
      visible: !observer,
      playing: false,
      failed: false
    };
    record.onError = function () { autoplayOnError(record); };
    img.addEventListener('error', record.onError);
    autoplayRecords.set(card, record);
    if (observer) observer.observe(card);
    return record;
  }

  function dropAutoplayRecord(card) {
    var record = autoplayRecords.get(card);
    if (!record) return;
    autoplayRecords.delete(card);
    record.img.removeEventListener('error', record.onError);
    if (autoplayObserver) autoplayObserver.unobserve(card);
    var img = record.img;
    if (record.playing) {
      if (img.dataset.hovering && img.dataset.orig) img.dataset.orig = record.stillUrl;
      else if (img.src !== record.stillUrl) img.src = record.stillUrl;
    }
    card.classList.remove(AUTOPLAY_CLASS);
  }

  // Bring every GIF / video card in the gallery in step with the autoplay
  // setting, the viewport and the page's current cards. Runs on every scan,
  // before the Masonry-only early return, so Grid gets autoplay too.
  function syncAutoplay() {
    if (!document.documentElement) return;
    var cards = document.querySelectorAll('.thumb-grid .thumb-card[data-hover]');
    var seen = new Set();
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var img = card.querySelector('img.thumb-img');
      if (!img) continue;
      seen.add(card);
      var record = autoplayRecords.get(card);
      if (record && record.img !== img) {
        dropAutoplayRecord(card);
        record = null;
      }
      if (!record) record = trackAutoplayCard(card, img);
      if (record) applyAutoplay(record);
    }
    autoplayRecords.forEach(function (record, card) {
      if (!seen.has(card) || !card.isConnected) dropAutoplayRecord(card);
    });
  }

  function teardownAutoplay() {
    Array.from(autoplayRecords.keys()).forEach(dropAutoplayRecord);
    if (autoplayObserver) {
      autoplayObserver.disconnect();
      autoplayObserver = null;
    }
  }

  function scan() {
    if (!document.documentElement) return;

    states.forEach(function (state, grid) {
      if (!grid.isConnected) removeGrid(grid);
    });

    // Keep the native S / M / L choice on record so turning XL off can
    // restore it. This also migrates v1.1 users who chose XL before
    // nativeThumbSize existed: read the server-rendered size before the XL
    // class hides it.
    if (!nativeThumbSize) {
      nativeThumbSize = thumbSize && thumbSize !== 'xl' ? thumbSize : gridNativeThumbSize();
      persistNativeThumbSize(nativeThumbSize);
    }
    ensureThumbButtons();
    ensureSettingsMenus();
    ensureTopPager();
    var allGrids = document.querySelectorAll('.thumb-grid');
    applyThumbSize(allGrids);
    ensureControls();
    syncAutoplay();
    if (!enabled) return;

    var grids = allGrids;
    for (var i = 0; i < grids.length; i++) {
      if (!states.has(grids[i])) addGrid(grids[i]);
    }
  }

  function queueScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    Promise.resolve().then(function () {
      scanScheduled = false;
      scan();
    });
  }

  // Adopt a value from storage or the popup without writing it back.
  function setEnabled(value, persist) {
    value = value !== false;
    var changed = enabled !== value;
    enabled = value;
    if (changed) {
      if (enabled) scan();
      else removeAllGrids();
    }
    updateControls();
    if (persist) persistEnabled(enabled);
  }

  function start() {
    if (started) return;
    started = true;

    if (typeof MutationObserver === 'function' && document.documentElement) {
      // Ignore edits inside the Tweaks settings menus themselves: they are the
      // add-on's own UI (switches, selects, slider readouts), not new gallery
      // content.
      new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var target = records[i].target;
          var el = target && target.nodeType === 1 ? target : target && target.parentElement;
          if (el && el.closest && el.closest('[' + SETTINGS_ATTR + ']')) continue;
          queueScan();
          return;
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
    window.addEventListener('resize', scheduleAll, { passive: true });
    window.addEventListener('resize', function () {
      var wrappers = document.querySelectorAll('[' + SETTINGS_ATTR + ']');
      for (var i = 0; i < wrappers.length; i++) fitSettingsPanel(wrappers[i]);
    }, { passive: true });
    // On back/forward cache restore, pagehide tore the absolute layout down;
    // rebuild it so a Back navigation does not strand the gallery in Grid.
    window.addEventListener('pagehide', function () { removeAllGrids(); teardownAutoplay(); });
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) { scan(); scheduleAll(); }
    });

    try {
      var storage = typeof chrome !== 'undefined' && chrome.storage;
      if (storage && storage.onChanged) {
        storage.onChanged.addListener(function (changes, areaName) {
          if (areaName !== 'sync' || !changes) return;
          if (changes.enabled) setEnabled(changes.enabled.newValue !== false, false);
          if (changes.nativeThumbSize) nativeThumbSize = normalizeNativeThumbSize(changes.nativeThumbSize.newValue);
          if (changes.thumbSize) {
            setThumbSize(changes.thumbSize.newValue, false);
            // The popup can turn XL on without knowing the native size. Once
            // the grid tells us, save it so turning XL off still restores it.
            if (thumbSize === 'xl' && !changes.nativeThumbSize && nativeThumbSize) {
              persistNativeThumbSize(nativeThumbSize);
            }
          }
          if (changes.detailMargin) setDetailMargin(changes.detailMargin.newValue, false);
          if (changes.detailMoveTags) setDetailMoveTags(changes.detailMoveTags.newValue, false);
          if (changes.detailPreviews) setDetailPreviews(changes.detailPreviews.newValue, false);
          if (changes.previewSize) setPreviewSize(changes.previewSize.newValue, false);
          if (changes.prefetchCount) setPrefetch(changes.prefetchCount.newValue, false);
          if (changes.autoplay) setAutoplay(changes.autoplay.newValue, false);
          if (changes.sortEnabled || changes.sort || changes.sortOrder) {
            setSortPrefs(
              changes.sortEnabled ? changes.sortEnabled.newValue !== false : sortEnabled,
              changes.sort ? changes.sort.newValue : sortBy,
              changes.sortOrder ? changes.sortOrder.newValue : sortOrder,
              false
            );
          }
        });
      }
    } catch (e) {}

    // Without extension storage the fallback keys in localStorage (and the
    // monbooru-tweaks:changed event other scripts fire) are the shared state,
    // so follow them here too and keep the gear in step with detail.js.
    window.addEventListener('storage', function (event) {
      if (storageArea()) return;
      if (event.key === DETAIL_MARGIN_FALLBACK_KEY || event.key === null) {
        setDetailMargin(readDetailMarginFallback(), false);
      }
      if (event.key === DETAIL_MOVE_FALLBACK_KEY || event.key === null) {
        setDetailMoveTags(readDetailMoveFallback(), false);
      }
      if (event.key === DETAIL_PREVIEWS_FALLBACK_KEY || event.key === null) {
        setDetailPreviews(readDetailPreviewsFallback(), false);
      }
      if (event.key === PREVIEW_SIZE_FALLBACK_KEY || event.key === null) {
        setPreviewSize(readPreviewSizeFallback(), false);
      }
      if (event.key === PREFETCH_FALLBACK_KEY || event.key === null) {
        setPrefetch(readPrefetchFallback(), false);
      }
      if (event.key === AUTOPLAY_FALLBACK_KEY || event.key === null) {
        setAutoplay(readAutoplayFallback(), false);
      }
    });
    window.addEventListener('monbooru-tweaks:changed', function (event) {
      if (storageArea()) return;
      var detail = event && event.detail;
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'detailMargin')) {
        setDetailMargin(detail.detailMargin, false);
      } else {
        setDetailMargin(readDetailMarginFallback(), false);
      }
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'detailMoveTags')) {
        setDetailMoveTags(detail.detailMoveTags, false);
      } else {
        setDetailMoveTags(readDetailMoveFallback(), false);
      }
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'detailPreviews')) {
        setDetailPreviews(detail.detailPreviews, false);
      } else {
        setDetailPreviews(readDetailPreviewsFallback(), false);
      }
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'previewSize')) {
        setPreviewSize(detail.previewSize, false);
      } else {
        setPreviewSize(readPreviewSizeFallback(), false);
      }
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'prefetchCount')) {
        setPrefetch(detail.prefetchCount, false);
      } else {
        setPrefetch(readPrefetchFallback(), false);
      }
      if (detail && Object.prototype.hasOwnProperty.call(detail, 'autoplay')) {
        setAutoplay(detail.autoplay, false);
      } else {
        setAutoplay(readAutoplayFallback(), false);
      }
    });

    // The native Thumbs ramp uses inline onclick handlers. Capture the click
    // before they run so native S / M / L selections clear XL, and XL never
    // reaches Monbooru's own setThumbSize (which only knows s / m / l).
    document.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('#thumb-size-ramp button[data-thumb]') : null;
      if (!target || !target.closest('#thumb-size-ramp')) return;
      setThumbSize(target.getAttribute('data-thumb'), true);
    }, true);

    // Clicking anywhere outside an open Tweaks menu closes it.
    document.addEventListener('click', function (event) {
      var wrappers = document.querySelectorAll('[' + SETTINGS_ATTR + ']');
      for (var i = 0; i < wrappers.length; i++) {
        if (!wrappers[i].contains(event.target)) setSettingsOpen(wrappers[i], false);
      }
    });

    scan();
  }

  loadState().then(function (state) {
    enabled = state.enabled !== false;
    thumbSize = state.thumbSize;
    nativeThumbSize = state.nativeThumbSize;
    sortEnabled = state.sortEnabled;
    sortBy = state.sort;
    sortOrder = state.sortOrder;
    detailMargin = state.detailMargin;
    detailMoveTags = state.detailMoveTags;
    detailPreviews = state.detailPreviews;
    previewSize = state.previewSize;
    prefetchCount = state.prefetchCount;
    autoplay = state.autoplay;
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  });
})();
