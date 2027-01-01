/*
 * Monbooru Tweaks - image detail layout.
 *
 * On an image page, the controls under the picture (Personal note,
 * Annotations, the tag editor, plugin panels and the danger zone) are moved
 * as-is to the bottom of the right column, below "Images with similar tags".
 * Moving the existing nodes keeps their IDs, inline handlers and HTMX wiring;
 * OOB swaps for #detail-danger-zone replace the node where it now lives.
 * The "Move tags and annotations" toggle (detailMoveTags, on by default) can
 * switch this off: the controls then go back under the picture in their
 * original order and the right-column container is removed.
 *
 * With the controls gone from the main column, the picture is allowed to
 * grow into the height they used to take: the script measures the free space
 * in Monbooru's content scroller and raises the picture's height cap to match,
 * leaving the same visible space above and below the picture. The Picture
 * margin setting (0-200px, default 28) chooses how big that equal space is:
 * a larger margin moves the picture down and shrinks it, a smaller one moves
 * it up and lets it grow (side-by-side layout only; the stacked layout keeps
 * Monbooru's own cap and spacing).
 *
 * The same pass adds a Folder row under Path in the Metadata card. It links
 * to Monbooru's own folder search, using the relative folder path that the
 * rename / move dialog already carries.
 *
 * With "Prev / next previews" on (detailPreviews, on by default) a preview
 * of the previous and next image sits in the top corners laid over the
 * picture, without reserving any flow height (the picture gets the
 * full-height cap), and the same two thumbnails appear in the top corners of
 * Monbooru's full-screen viewer. The Preview size setting (previewSize,
 * 64-240px, default 120) sizes both.
 * "Prefetch" (prefetchCount, 0-10, default 2; 0 = off) preloads the next few
 * images of the walk so stepping through the viewer or to the next image is
 * instant.
 */
(function () {
  'use strict';

  var MORE_CLASS = 'mtm-detail-more';
  var MORE_ATTR = 'data-monbooru-tweaks-detail';
  var FOLDER_ROW_CLASS = 'mtm-detail-folder-row';
  var FOLDER_LINK_CLASS = 'mtm-detail-folder-link';
  // Marks the detail body once the controls have moved out of the main
  // column, so the picture can take over the height they used to need.
  var RELOCATED_CLASS = 'mtm-detail-relocated';
  // Monbooru stacks the picture above the sidebar below this width; only the
  // side-by-side layout hands the freed height to the picture.
  var WIDE_QUERY = '(min-width: 1101px)';
  var MEDIA_MAX_VAR = '--mtm-media-max-h';
  // Move tags and annotations to the right column. On by default; when it is
  // off the controls stay under the picture where Monbooru puts them and the
  // picture keeps Monbooru's own height cap.
  var MOVE_KEY = 'detailMoveTags';
  var MOVE_FALLBACK_KEY = 'monbooru-tweaks.detail-move-tags';
  // Detail picture margin: the equal visible space (in px) above and below
  // the picture on the wide layout. Shared with the Tweaks settings in
  // chrome.storage.sync, with a page localStorage fallback.
  var MARGIN_KEY = 'detailMargin';
  var MARGIN_FALLBACK_KEY = 'monbooru-tweaks.detail-margin';
  var MARGIN_MIN = 0;
  var MARGIN_MAX = 200;
  var DEFAULT_MARGIN = 28;
  // The picture never gets shorter than this because of the margin (the
  // margin stops growing once the floor is reached).
  var MIN_MEDIA_HEIGHT = 120;
  // Previous / next previews: a toggle shared by the image page and the
  // full-screen viewer, and the size (px) of their square thumbnails.
  var PREVIEWS_KEY = 'detailPreviews';
  var PREVIEWS_FALLBACK_KEY = 'monbooru-tweaks.detail-previews';
  var PREVIEW_KEY = 'previewSize';
  var PREVIEW_FALLBACK_KEY = 'monbooru-tweaks.preview-size';
  var PREVIEW_MIN = 64;
  var PREVIEW_MAX = 240;
  var DEFAULT_PREVIEW = 120;
  // How many upcoming images of the walk to preload (0 turns it off).
  var PREFETCH_KEY = 'prefetchCount';
  var PREFETCH_FALLBACK_KEY = 'monbooru-tweaks.prefetch-count';
  var PREFETCH_MAX = 10;
  var DEFAULT_PREFETCH = 2;
  var PREVIEWS_CLASS = 'mtm-detail-previews';
  var PREVIEWS_OVERLAY_CLASS = 'mtm-previews-overlay';
  var VIEWER_PREVIEWS_CLASS = 'mtm-viewer-previews';
  var PREVIEW_ATTR = 'data-mtm-preview';
  // Scripts and dialogs stay in the main column. Modal dialogs live in the
  // top layer anyway, and leaving the inline scripts where the page put them
  // avoids touching the page's own boot order.
  var STAYS_IN_MAIN = {
    SCRIPT: true,
    STYLE: true,
    LINK: true,
    TEMPLATE: true,
    DIALOG: true
  };
  var started = false;
  var scanScheduled = false;
  var detailMargin = DEFAULT_MARGIN;
  var detailMove = true;
  // Comment markers left in .detail-main where each moved control used to
  // sit, so turning the toggle off puts every control back in its place.
  var markers = new Map();
  var detailPreviews = true;
  var previewSize = DEFAULT_PREVIEW;
  var prefetchCount = DEFAULT_PREFETCH;
  // The walk list behind this image: the same search-ordered ids the
  // full-screen viewer steps through, fetched once per #viewer-btn context.
  var walk = null;
  // Image objects for the prefetched window, keyed by image id and kept
  // referenced until the window moves on so the browser does not drop the
  // in-flight requests. Images already in the window are reused, so stepping
  // one image forward only requests the one that entered the window.
  var prefetchImages = {};
  var prefetchKey = '';

  function directChild(parent, selector) {
    var found = parent.querySelectorAll(selector);
    for (var i = 0; i < found.length; i++) {
      if (found[i].parentElement === parent) return found[i];
    }
    return null;
  }

  function ensureMoreContainer(metaCol) {
    var container = directChild(metaCol, '[' + MORE_ATTR + ']');
    if (!container) {
      container = document.createElement('div');
      container.className = MORE_CLASS;
      container.setAttribute(MORE_ATTR, '');
    }
    // Keep it last, after the related-entries panel and the similar-tags
    // block (whether that block is still loading or already swapped in).
    if (metaCol.lastElementChild !== container) metaCol.appendChild(container);
    return container;
  }

  function moveDetailControls(main, container) {
    var children = Array.prototype.slice.call(main.children);
    var media = directChild(main, '.detail-media');
    var seenMedia = !media;
    for (var i = 0; i < children.length; i++) {
      var node = children[i];
      if (node === media) {
        seenMedia = true;
        continue;
      }
      if (!seenMedia) continue;
      if (STAYS_IN_MAIN[node.tagName]) continue;
      if (node.classList.contains('manga-actions')) continue;
      if (node.hasAttribute(MORE_ATTR)) continue;
      if (node.parentElement === container) continue;
      // Leave a comment marker where the control sat. Comments do not take
      // part in layout, and the marker is where the control goes back to
      // when "Move tags and annotations" is switched off.
      var marker = markers.get(node);
      if (!marker || marker.parentNode !== main) {
        marker = document.createComment('mtm-detail');
        main.insertBefore(marker, node);
        markers.set(node, marker);
      }
      container.appendChild(node);
    }
  }

  // Put the moved controls back under the picture, each at its own marker,
  // and drop the empty container. Controls that were swapped in while they
  // lived in the right column (an out-of-band danger zone or tag refresh)
  // have no marker of their own, so they go next to their neighbours.
  function restoreDetailControls(main, container) {
    var nodes = Array.prototype.slice.call(container.children);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var marker = markers.get(node);
      if (marker && marker.parentNode === main) {
        main.insertBefore(node, marker.nextSibling);
        main.removeChild(marker);
      } else {
        var anchor = null;
        for (var j = i + 1; j < nodes.length && !anchor; j++) {
          var next = markers.get(nodes[j]);
          if (next && next.parentNode === main) anchor = next;
        }
        if (anchor) main.insertBefore(node, anchor);
        else if (i > 0 && nodes[i - 1].parentNode === main) main.insertBefore(node, nodes[i - 1].nextSibling);
        else main.appendChild(node);
      }
      markers.delete(node);
    }
    // Markers whose control was replaced while in the right column are stale.
    markers.forEach(function (marker) {
      if (marker.parentNode) marker.parentNode.removeChild(marker);
    });
    markers.clear();
    if (container.parentNode) container.parentNode.removeChild(container);
  }

  function quoteValue(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function folderHref(folder) {
    var query = folder ? 'folder:"' + quoteValue(folder) + '"' : 'folder:';
    var params = new URLSearchParams();
    params.set('q', query);
    return '/?' + params.toString();
  }

  function currentFolder() {
    var dialog = document.querySelector('#place-image-dialog[data-current-folder]');
    return dialog ? dialog.getAttribute('data-current-folder') : null;
  }

  function metadataPathRow(metaCol) {
    var tables = metaCol.querySelectorAll('.detail-meta-panel .meta-table');
    for (var t = 0; t < tables.length; t++) {
      var rows = tables[t].querySelectorAll('tr');
      for (var r = 0; r < rows.length; r++) {
        var th = directChild(rows[r], 'th');
        if (th && th.textContent.trim() === 'Path') return rows[r];
      }
    }
    return null;
  }

  function ensureFolderRow(metaCol, folder) {
    var pathRow = metadataPathRow(metaCol);
    if (!pathRow || !pathRow.parentNode) return;
    var row = metaCol.querySelector('tr.' + FOLDER_ROW_CLASS);
    var link = row ? row.querySelector('.' + FOLDER_LINK_CLASS) : null;
    if (!row || !link) {
      row = document.createElement('tr');
      row.className = FOLDER_ROW_CLASS;
      var th = document.createElement('th');
      th.textContent = 'Folder';
      var td = document.createElement('td');
      link = document.createElement('a');
      link.className = 'mono-small ' + FOLDER_LINK_CLASS;
      td.appendChild(link);
      row.appendChild(th);
      row.appendChild(td);
    }
    // Keep the Folder row directly below Path.
    if (pathRow.nextElementSibling !== row) pathRow.parentNode.insertBefore(row, pathRow.nextSibling);

    var label = folder || '/';
    var href = folderHref(folder);
    var title = folder ? 'Open this folder in the gallery' : 'Open the gallery root';
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    if (link.getAttribute('title') !== title) link.setAttribute('title', title);
    if (link.textContent !== label) link.textContent = label;
  }

  function isWideLayout() {
    return typeof window.matchMedia === 'function'
      ? window.matchMedia(WIDE_QUERY).matches
      : window.innerWidth >= 1101;
  }

  function storageArea() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) return chrome.storage.sync;
      if (typeof browser !== 'undefined' && browser.storage && browser.storage.sync) return browser.storage.sync;
    } catch (e) {}
    return null;
  }

  function normalizeMargin(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return DEFAULT_MARGIN;
    return Math.min(MARGIN_MAX, Math.max(MARGIN_MIN, Math.round(n)));
  }

  function readMarginFallback() {
    try {
      return normalizeMargin(window.localStorage.getItem(MARGIN_FALLBACK_KEY));
    } catch (e) {
      return DEFAULT_MARGIN;
    }
  }

  function normalizeMove(value) {
    return value !== false && value !== '0' && value !== 'false';
  }

  function readMoveFallback() {
    try {
      var raw = window.localStorage.getItem(MOVE_FALLBACK_KEY);
      return raw === null ? true : normalizeMove(raw);
    } catch (e) {
      return true;
    }
  }

  function normalizePreviews(value) {
    return value !== false && value !== '0' && value !== 'false';
  }

  function readPreviewsFallback() {
    try {
      var raw = window.localStorage.getItem(PREVIEWS_FALLBACK_KEY);
      return raw === null ? true : normalizePreviews(raw);
    } catch (e) {
      return true;
    }
  }

  function normalizePreviewSize(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return DEFAULT_PREVIEW;
    return Math.min(PREVIEW_MAX, Math.max(PREVIEW_MIN, Math.round(n)));
  }

  function readPreviewSizeFallback() {
    try {
      return normalizePreviewSize(window.localStorage.getItem(PREVIEW_FALLBACK_KEY));
    } catch (e) {
      return DEFAULT_PREVIEW;
    }
  }

  function normalizePrefetch(value) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    if (!isFinite(n)) return DEFAULT_PREFETCH;
    return Math.min(PREFETCH_MAX, Math.max(0, Math.round(n)));
  }

  function readPrefetchFallback() {
    try {
      return normalizePrefetch(window.localStorage.getItem(PREFETCH_FALLBACK_KEY));
    } catch (e) {
      return DEFAULT_PREFETCH;
    }
  }

  function fallbackSettings() {
    return {
      margin: readMarginFallback(),
      move: readMoveFallback(),
      previews: readPreviewsFallback(),
      previewSize: readPreviewSizeFallback(),
      prefetch: readPrefetchFallback()
    };
  }

  function loadSettings() {
    return new Promise(function (resolve) {
      var area = storageArea();
      if (!area) { resolve(fallbackSettings()); return; }
      var settled = false;
      function finish(settings) {
        if (settled) return;
        settled = true;
        resolve(settings);
      }
      try {
        var defaults = {};
        defaults[MARGIN_KEY] = DEFAULT_MARGIN;
        defaults[MOVE_KEY] = true;
        defaults[PREVIEWS_KEY] = true;
        defaults[PREVIEW_KEY] = DEFAULT_PREVIEW;
        defaults[PREFETCH_KEY] = DEFAULT_PREFETCH;
        area.get(defaults, function (items) {
          var failure = null;
          try {
            if (typeof chrome !== 'undefined' && chrome.runtime) failure = chrome.runtime.lastError;
          } catch (e) {}
          finish(failure || !items ? fallbackSettings() : {
            margin: normalizeMargin(items[MARGIN_KEY]),
            move: normalizeMove(items[MOVE_KEY]),
            previews: normalizePreviews(items[PREVIEWS_KEY]),
            previewSize: normalizePreviewSize(items[PREVIEW_KEY]),
            prefetch: normalizePrefetch(items[PREFETCH_KEY])
          });
        });
        // A stale extension context can leave the callback uncalled.
        window.setTimeout(function () { finish(fallbackSettings()); }, 1000);
      } catch (e) {
        finish(fallbackSettings());
      }
    });
  }

  function setMargin(value) {
    var next = normalizeMargin(value);
    if (next === detailMargin) return;
    detailMargin = next;
    enhance();
  }

  function setMove(value) {
    var next = normalizeMove(value);
    if (next === detailMove) return;
    detailMove = next;
    enhance();
  }

  function setPreviews(value) {
    var next = normalizePreviews(value);
    if (next === detailPreviews) return;
    detailPreviews = next;
    enhance();
  }

  function setPreviewSize(value) {
    var next = normalizePreviewSize(value);
    if (next === previewSize) return;
    previewSize = next;
    enhance();
  }

  function setPrefetch(value) {
    var next = normalizePrefetch(value);
    if (next === prefetchCount) return;
    prefetchCount = next;
    enhance();
  }

  // The visible space above the picture: from the bottom edge of whatever is
  // drawn above the columns (the detail toolbar, or a banner) down to the
  // picture. Falls back to the main column's own top padding.
  function gapAbove(media, main, body) {
    var mediaTop = media.getBoundingClientRect().top;
    var prev = body ? body.previousElementSibling : null;
    while (prev) {
      var rect = prev.getBoundingClientRect();
      if (rect.height > 0) return Math.max(0, mediaTop - rect.bottom);
      prev = prev.previousElementSibling;
    }
    return Math.max(0, mediaTop - main.getBoundingClientRect().top - main.clientTop);
  }

  // Monbooru caps the picture at --media-max-h: max(45vh, 100vh - 430px),
  // leaving room for the controls that sat under it. Once those controls
  // live in the right column, measure how much height is really free in the
  // content scroller and keep detailMargin px of visible space both above
  // and below the picture. The detail toolbar's own margin and the content
  // padding already leave naturalGap px above the picture; only the
  // difference to the wanted margin is added (or taken away) with an inline
  // margin-top, and the picture shrinks by twice that difference so the gap
  // below always equals the gap above. The Picture margin setting is capped
  // so the picture never drops below MIN_MEDIA_HEIGHT px.
  // The stylesheet has a viewport-based fallback if no scroller is found.
  function fitMedia(media, main, body, relocated) {
    var scroller = main.closest ? main.closest('#content') : null;
    if (!relocated || !scroller || !isWideLayout()) {
      if (media.style.getPropertyValue(MEDIA_MAX_VAR)) media.style.removeProperty(MEDIA_MAX_VAR);
      if (media.style.marginTop) media.style.removeProperty('margin-top');
      return;
    }
    var mediaStyle = window.getComputedStyle(media);
    var marginTop = parseFloat(mediaStyle.marginTop) || 0;
    // Visible space above the picture with our own margin-top taken out of
    // the count: the toolbar margin and the content padding, normally 28px.
    var naturalGap = Math.max(0, gapAbove(media, main, body) - marginTop);
    // Top of the picture block counted from the top of the page (so the
    // current scroll position does not matter) without our margin-top.
    var naturalTop = media.getBoundingClientRect().top
      - scroller.getBoundingClientRect().top
      - scroller.clientTop
      + scroller.scrollTop
      - marginTop;
    // The previews are laid over the picture and take no flow height, so
    // the picture gets all the space between naturalGap above and below it.
    var base = scroller.clientHeight - naturalTop - naturalGap;
    // The margin can push the picture down until it reaches the floor;
    // beyond that the margin stops growing.
    var minHeight = Math.min(base, MIN_MEDIA_HEIGHT);
    var maxMargin = Math.max(0, naturalGap + (base - minHeight) / 2);
    var margin = Math.min(maxMargin, Math.max(MARGIN_MIN, detailMargin));
    // The browser lays margins out in 1/64px steps and reports rects in the
    // same units, so measure and round the shift on that grid. Without it a
    // capped margin on a short window leaves a fraction behind (for example
    // 27.9856px instead of the natural 28px) and the default margin never
    // quite reaches zero. Anything under ~a layout step counts as zero.
    var shift = Math.round((margin - naturalGap) * 64) / 64;
    if (Math.abs(shift) < 0.02) shift = 0;
    if (shift) {
      var nextMargin = shift + 'px';
      if (media.style.marginTop !== nextMargin) media.style.marginTop = nextMargin;
    } else if (media.style.marginTop) {
      media.style.removeProperty('margin-top');
    }
    // The small allowance keeps layout rounding from costing the picture a
    // whole pixel when base sits a hair under an integer.
    var height = Math.max(1, Math.floor(base - 2 * shift + 0.02));
    var next = height + 'px';
    if (media.style.getPropertyValue(MEDIA_MAX_VAR) !== next) media.style.setProperty(MEDIA_MAX_VAR, next);
  }

  function galleryName() {
    return (document.body && document.body.dataset && document.body.dataset.gallery) || '';
  }

  function thumbnailUrl(id) {
    return '/thumbnails/' + galleryName() + '/' + id + '.jpg';
  }

  function imageIdFromHref(href) {
    var match = /\/images\/(\d+)(?:[/?#]|$)/.exec(href || '');
    return match ? Number(match[1]) : null;
  }

  function previewChild(parent, dir) {
    for (var i = 0; i < parent.children.length; i++) {
      if (parent.children[i].getAttribute(PREVIEW_ATTR) === dir) return parent.children[i];
    }
    return null;
  }

  // Previous and next links from the image toolbar's own Prev / Next arrows.
  // They already carry the back context, so following a preview lands on the
  // neighbour exactly as the arrows do.
  function neighborLinks() {
    var links = { prev: null, next: null };
    var nav = document.querySelector('.detail-topbar .detail-meta-nav') || document.querySelector('.detail-meta-nav');
    if (!nav) return links;
    var anchors = Array.prototype.slice.call(nav.querySelectorAll('a.nav-arrow[href]'));
    for (var i = 0; i < anchors.length; i++) {
      var label = ((anchors[i].textContent || '') + ' ' + (anchors[i].getAttribute('title') || '')).toLowerCase();
      if (label.indexOf('prev') >= 0 && !links.prev) links.prev = anchors[i];
      else if (label.indexOf('next') >= 0 && !links.next) links.next = anchors[i];
    }
    if (!links.prev && !links.next && anchors.length === 2) {
      links.prev = anchors[0];
      links.next = anchors[1];
    }
    return links;
  }

  function makePreview(tag, dir) {
    var el = document.createElement(tag);
    if (tag === 'button') el.type = 'button';
    el.className = 'mtm-preview';
    el.setAttribute(PREVIEW_ATTR, dir);
    var shot = document.createElement('span');
    shot.className = 'mtm-preview-shot';
    var img = document.createElement('img');
    img.className = 'mtm-preview-thumb';
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    shot.appendChild(img);
    var text = document.createElement('span');
    text.className = 'mtm-preview-label';
    el.appendChild(shot);
    el.appendChild(text);
    return el;
  }

  // Only writes values that really changed: the document observer watches
  // childList edits and would otherwise rescan on every write.
  function fillPreview(el, id, label, title) {
    var img = el.querySelector('.mtm-preview-thumb');
    var src = thumbnailUrl(id);
    if (img && img.getAttribute('src') !== src) img.setAttribute('src', src);
    var text = el.querySelector('.mtm-preview-label');
    if (text && text.textContent !== label) text.textContent = label;
    if (el.getAttribute('title') !== title) el.setAttribute('title', title);
  }

  // Previous / next thumbnails laid over the top corners of the picture on
  // the image page. They live inside .detail-media (after the picture frame)
  // so the main column children and the relocation markers stay exactly as
  // they were.
  function renderDetailPreviews(media) {
    var nav = directChild(media, '.' + PREVIEWS_CLASS);
    var links = detailPreviews ? neighborLinks() : { prev: null, next: null };
    var prevId = links.prev ? imageIdFromHref(links.prev.getAttribute('href')) : null;
    var nextId = links.next ? imageIdFromHref(links.next.getAttribute('href')) : null;
    if (prevId === null && nextId === null) {
      if (nav && nav.parentNode) nav.parentNode.removeChild(nav);
      media.classList.remove(PREVIEWS_OVERLAY_CLASS);
      return null;
    }
    if (!nav) {
      nav = document.createElement('nav');
      nav.className = PREVIEWS_CLASS;
      nav.setAttribute('aria-label', 'Previous and next images');
    }
    if (nav.parentNode !== media || media.lastElementChild !== nav) media.appendChild(nav);
    // The nav is drawn over the picture in the corners of .detail-media: it
    // is absolute inside the media wrapper, and the class on the wrapper
    // gives it the positioning context without touching Monbooru's styles.
    media.classList.add(PREVIEWS_OVERLAY_CLASS);
    var size = previewSize + 'px';
    if (nav.style.getPropertyValue('--mtm-preview-size') !== size) nav.style.setProperty('--mtm-preview-size', size);

    var want = [];
    if (prevId !== null) want.push(['prev', prevId, links.prev, '\u2190 Previous', 'Previous image']);
    if (nextId !== null) want.push(['next', nextId, links.next, 'Next \u2192', 'Next image']);
    var children = Array.prototype.slice.call(nav.children);
    for (var i = 0; i < children.length; i++) {
      var dir = children[i].getAttribute(PREVIEW_ATTR);
      if ((dir === 'prev' && prevId === null) || (dir === 'next' && nextId === null)) nav.removeChild(children[i]);
    }
    for (var w = 0; w < want.length; w++) {
      var entry = want[w];
      var el = previewChild(nav, entry[0]);
      if (!el || el.tagName !== 'A') {
        if (el) nav.removeChild(el);
        el = makePreview('a', entry[0]);
        nav.appendChild(el);
      }
      // Keep Previous before Next.
      if (entry[0] === 'prev' && nav.firstElementChild !== el) nav.insertBefore(el, nav.firstElementChild);
      if (entry[0] === 'next' && nav.lastElementChild !== el) nav.appendChild(el);
      var href = entry[2].getAttribute('href');
      if (el.getAttribute('href') !== href) el.setAttribute('href', href);
      fillPreview(el, entry[1], entry[3], entry[4]);
    }
    return nav;
  }

  function viewerDialog() {
    return document.getElementById('viewer-dialog');
  }

  // The image the full-screen viewer is showing: its "Open in a new tab"
  // link is rewritten to the current image on every show.
  function viewerCurrentId(dlg) {
    var open = dlg.querySelector('#viewer-open');
    var id = imageIdFromHref(open ? open.getAttribute('href') : '');
    if (id !== null) return id;
    var active = dlg.querySelector('.viewer-slot.active img, .viewer-slot.active video');
    var match = active ? /\/images\/(\d+)\//.exec(active.getAttribute('src') || '') : null;
    return match ? Number(match[1]) : null;
  }

  function viewerButton() {
    return document.getElementById('viewer-btn');
  }

  function csrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  // Fetch the walk list exactly as the full-screen viewer does when it
  // starts from this image (same scope, order and start, with the gallery
  // header page requests carry). One request per #viewer-btn context; a
  // failed request is not retried until the button changes.
  function ensureWalk() {
    var btn = viewerButton();
    if (!btn || btn.dataset.walk !== '1' || !btn.dataset.start) return;
    var key = [btn.dataset.start, btn.dataset.q || '', btn.dataset.sort || '', btn.dataset.order || '', btn.dataset.seed || '', btn.dataset.next || ''].join('|');
    if (walk && walk.key === key) return;
    walk = { key: key, status: 'loading', ids: [], videos: new Set() };
    var params = new URLSearchParams({
      scope: 'search',
      q: btn.dataset.q || '',
      sort: btn.dataset.sort || '',
      order: btn.dataset.order || '',
      seed: btn.dataset.seed || '',
      next: btn.dataset.next || '',
      start: btn.dataset.start
    });
    var token = csrfToken();
    if (token) params.set('_csrf', token);
    var headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (token) headers['X-CSRF-Token'] = token;
    var gallery = galleryName();
    var galleryHeader = (document.body && document.body.dataset && document.body.dataset.galleryHeader) || '';
    if (galleryHeader && gallery) headers[galleryHeader] = gallery;
    fetch('/internal/slideshow', {
      method: 'POST',
      credentials: 'same-origin',
      headers: headers,
      body: params.toString()
    }).then(function (res) {
      if (!res.ok) throw new Error('slideshow ' + res.status);
      return res.json();
    }).then(function (data) {
      if (!walk || walk.key !== key) return;
      if (!data || !Array.isArray(data.ids)) throw new Error('slideshow list');
      walk.ids = data.ids.map(Number);
      walk.videos = new Set((data.videos || []).map(Number));
      walk.status = 'ready';
      enhance();
    }).catch(function () {
      if (!walk || walk.key !== key) return;
      walk.status = 'failed';
      enhance();
    });
  }

  function readyWalk() {
    return walk && walk.status === 'ready' && walk.ids.length > 0 ? walk : null;
  }

  function stepViewer(dir) {
    var dlg = viewerDialog();
    if (!dlg) return;
    var bar = dlg.querySelector('.viewer-bar');
    var target = (bar || dlg).querySelector('[data-viewer="' + dir + '"]');
    if (target && !target.disabled) target.click();
  }

  function onViewerPreviewClick(event) {
    var button = event.target && event.target.closest ? event.target.closest('[' + PREVIEW_ATTR + ']') : null;
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    stepViewer(button.getAttribute(PREVIEW_ATTR) === 'next' ? 'next' : 'previous');
  }

  function updateViewerPreview(overlay, dir, id, label, title) {
    var el = previewChild(overlay, dir);
    if (id === null) {
      if (el) overlay.removeChild(el);
      return;
    }
    if (!el || el.tagName !== 'BUTTON') {
      if (el) overlay.removeChild(el);
      el = makePreview('button', dir);
      overlay.appendChild(el);
    }
    if (dir === 'prev' && overlay.firstElementChild !== el) overlay.insertBefore(el, overlay.firstElementChild);
    if (dir === 'next' && overlay.lastElementChild !== el) overlay.appendChild(el);
    fillPreview(el, id, label, title);
  }

  // The same two previews over the open full-screen viewer: top corners,
  // like the page previews. The overlay is a child of the dialog
  // (not of .viewer-stage) so its clicks never reach the stage's zoom / close
  // handlers; a click presses the viewer's own Previous / Next button.
  function syncViewerPreviews() {
    var dlg = viewerDialog();
    if (!dlg) return;
    var overlay = directChild(dlg, '.' + VIEWER_PREVIEWS_CLASS);
    var list = detailPreviews && dlg.open ? readyWalk() : null;
    var at = list ? list.ids.indexOf(viewerCurrentId(dlg)) : -1;
    if (at < 0) {
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      return;
    }
    var prevId = at > 0 ? list.ids[at - 1] : null;
    var nextId = at + 1 < list.ids.length ? list.ids[at + 1] : null;
    if (prevId === null && nextId === null) {
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      return;
    }
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = VIEWER_PREVIEWS_CLASS;
      overlay.setAttribute('role', 'group');
      overlay.setAttribute('aria-label', 'Previous and next images');
      overlay.addEventListener('click', onViewerPreviewClick);
    }
    if (dlg.lastElementChild !== overlay) dlg.appendChild(overlay);
    var size = previewSize + 'px';
    if (overlay.style.getPropertyValue('--mtm-preview-size') !== size) overlay.style.setProperty('--mtm-preview-size', size);
    updateViewerPreview(overlay, 'prev', prevId, '\u2190 Previous', 'Previous image');
    updateViewerPreview(overlay, 'next', nextId, 'Next \u2192', 'Next image');
  }

  // Preload the next few images of the walk, counting from the image on
  // screen (the viewer's current image while it is open, otherwise this
  // page's own image). Videos are skipped: the viewer streams them itself.
  // Images already in the window are left alone, so stepping one image
  // forward only fetches the one that entered the window.
  function syncPrefetch() {
    var list = readyWalk();
    var dlg = viewerDialog();
    var currentId = dlg && dlg.open ? viewerCurrentId(dlg) : null;
    if (currentId === null) {
      var btn = viewerButton();
      currentId = btn && btn.dataset.start ? Number(btn.dataset.start) : null;
    }
    var want = [];
    var at = list && currentId !== null ? list.ids.indexOf(currentId) : -1;
    if (at >= 0 && prefetchCount > 0) {
      for (var i = at + 1; i < list.ids.length && want.length < prefetchCount; i++) {
        var id = list.ids[i];
        if (list.videos.has(id)) continue;
        want.push(id);
      }
    }
    var key = want.join(',');
    if (key === prefetchKey) return;
    prefetchKey = key;
    var next = {};
    for (var w = 0; w < want.length; w++) {
      var wantId = want[w];
      if (prefetchImages[wantId]) { next[wantId] = prefetchImages[wantId]; continue; }
      var img = new Image();
      img.decoding = 'async';
      img.src = '/images/' + wantId + '/view';
      next[wantId] = img;
    }
    prefetchImages = next;
  }

  function enhance() {
    if (!document.documentElement) return;
    var body = document.querySelector('.detail-body');
    if (!body) return;
    var main = directChild(body, '.detail-main');
    var metaCol = directChild(body, '.detail-meta-col');
    if (!main || !metaCol) return;

    // With the toggle off the controls stay under the picture exactly where
    // Monbooru put them, and any container from before is emptied and removed.
    var container = directChild(metaCol, '[' + MORE_ATTR + ']');
    if (detailMove) {
      container = ensureMoreContainer(metaCol);
      moveDetailControls(main, container);
    } else if (container) {
      restoreDetailControls(main, container);
      container = null;
    }
    var relocated = !!(container && container.childElementCount > 0);
    if (body.classList.contains(RELOCATED_CLASS) !== relocated) {
      body.classList.toggle(RELOCATED_CLASS, relocated);
    }
    var media = directChild(main, '.detail-media');
    if (media) {
      renderDetailPreviews(media);
      fitMedia(media, main, body, relocated);
    }
    ensureWalk();
    syncViewerPreviews();
    syncPrefetch();

    var folder = currentFolder();
    if (folder !== null) ensureFolderRow(metaCol, folder);
  }

  function queueScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    Promise.resolve().then(function () {
      scanScheduled = false;
      enhance();
    });
  }

  function start() {
    if (started) return;
    started = true;
    // At document_start the root element is normally there, but observe the
    // document itself as a fallback so a late <html> is never missed.
    if (typeof MutationObserver === 'function') {
      new MutationObserver(queueScan).observe(document.documentElement || document, {
        childList: true,
        subtree: true,
        attributes: true,
        // data-current-folder refreshes the Folder row; open on the viewer
        // dialog flips the previews and prefetch between the page and the
        // full-screen viewer.
        attributeFilter: ['data-current-folder', 'open']
      });
    }
    document.addEventListener('DOMContentLoaded', queueScan);
    window.addEventListener('load', queueScan);
    // A viewport or chrome change moves the picture's share of the height.
    window.addEventListener('resize', queueScan, { passive: true });
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) enhance();
    });
    // Picture margin, Move tags and annotations, the previews toggle, the
    // preview size and the prefetch count from the toolbar popup, the in-page
    // gear or another tab apply to the open image page straight away.
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function (changes, areaName) {
          if (areaName !== 'sync' || !changes) return;
          if (MARGIN_KEY in changes) setMargin(changes[MARGIN_KEY].newValue);
          if (MOVE_KEY in changes) setMove(changes[MOVE_KEY].newValue);
          if (PREVIEWS_KEY in changes) setPreviews(changes[PREVIEWS_KEY].newValue);
          if (PREVIEW_KEY in changes) setPreviewSize(changes[PREVIEW_KEY].newValue);
          if (PREFETCH_KEY in changes) setPrefetch(changes[PREFETCH_KEY].newValue);
        });
      }
    } catch (e) {}
    window.addEventListener('storage', function (event) {
      if (!event) return;
      if (event.key === MARGIN_FALLBACK_KEY || event.key === null) setMargin(readMarginFallback());
      if (event.key === MOVE_FALLBACK_KEY || event.key === null) setMove(readMoveFallback());
      if (event.key === PREVIEWS_FALLBACK_KEY || event.key === null) setPreviews(readPreviewsFallback());
      if (event.key === PREVIEW_FALLBACK_KEY || event.key === null) setPreviewSize(readPreviewSizeFallback());
      if (event.key === PREFETCH_FALLBACK_KEY || event.key === null) setPrefetch(readPrefetchFallback());
    });
    window.addEventListener('monbooru-tweaks:changed', function (event) {
      var change = event && event.detail;
      if (change && MARGIN_KEY in change) setMargin(change[MARGIN_KEY]);
      else setMargin(readMarginFallback());
      if (change && MOVE_KEY in change) setMove(change[MOVE_KEY]);
      else setMove(readMoveFallback());
      if (change && PREVIEWS_KEY in change) setPreviews(change[PREVIEWS_KEY]);
      else setPreviews(readPreviewsFallback());
      if (change && PREVIEW_KEY in change) setPreviewSize(change[PREVIEW_KEY]);
      else setPreviewSize(readPreviewSizeFallback());
      if (change && PREFETCH_KEY in change) setPrefetch(change[PREFETCH_KEY]);
      else setPrefetch(readPrefetchFallback());
    });
    enhance();
  }

  start();
  loadSettings().then(function (settings) {
    var nextMargin = normalizeMargin(settings.margin);
    var nextMove = normalizeMove(settings.move);
    var nextPreviews = normalizePreviews(settings.previews);
    var nextPreviewSize = normalizePreviewSize(settings.previewSize);
    var nextPrefetch = normalizePrefetch(settings.prefetch);
    if (nextMargin === detailMargin && nextMove === detailMove && nextPreviews === detailPreviews &&
        nextPreviewSize === previewSize && nextPrefetch === prefetchCount) return;
    detailMargin = nextMargin;
    detailMove = nextMove;
    detailPreviews = nextPreviews;
    previewSize = nextPreviewSize;
    prefetchCount = nextPrefetch;
    enhance();
  });
})();
