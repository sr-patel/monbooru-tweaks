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
 * rename / move dialog already carries. It also adds derived rows: File URL
 * (from Image ID, linking to the original file), File name (from Path),
 * Orientation, Aspect ratio and Megapixels (from Resolution).
 *
 * A small gear on the Metadata card opens a panel with one switch per
 * metadata row (including the added rows and plugin-provided rows), with a
 * divider between Monbooru's own rows (on by default) and Tweaks' added
 * rows (off by default). A reorder button beside the gear switches the same
 * panel to a list where every field can be dragged or nudged up and down;
 * the order is applied to the card. Both choices live in detailMetaPrefs
 * ({ hidden, order }, shared through chrome.storage.sync with a page
 * localStorage fallback), and hidden rows stay in the card so the switch
 * can bring them back.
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
  // Customisable Metadata card: which fields are switched off and the order
  // they sit in, shared through detailMetaPrefs. Tweaks' own rows (Folder,
  // File URL, File name, Orientation, Aspect ratio and Megapixels) start
  // hidden so the card matches stock Monbooru until extras are turned on;
  // every stock Monbooru row starts on.
  var META_PREFS_KEY = 'detailMetaPrefs';
  var META_PREFS_FALLBACK_KEY = 'monbooru-tweaks.detail-meta-prefs';
  // Older releases stored only the hidden list under this key; read it once
  // to carry those choices over.
  var HIDDEN_META_KEY = 'detailHiddenMeta';
  var HIDDEN_META_FALLBACK_KEY = 'monbooru-tweaks.detail-hidden-meta';
  var DEFAULT_HIDDEN_META = ['aspect-ratio', 'file-name', 'file-url', 'folder', 'megapixels', 'orientation'];
  var META_HIDDEN_CLASS = 'mtm-meta-hidden';
  var META_ROW_KEY_ATTR = 'data-mtm-meta-key';
  var META_ROW_FIELD_ATTR = 'data-mtm-meta-field';
  var META_ROW_MOVE_ATTR = 'data-mtm-meta-move';
  var META_DERIVED_ATTR = 'data-mtm-meta-derived';
  var META_MODE_ATTR = 'data-mtm-meta-mode';
  var META_GEAR_CLASS = 'mtm-meta-gear';
  var META_REORDER_CLASS = 'mtm-meta-reorder';
  var META_PANEL_CLASS = 'mtm-meta-panel';
  var META_MODE_FIELDS = 'fields';
  var META_MODE_ORDER = 'order';
  // When a custom order is active every row is shown in one table body, so
  // the second table's rows join the first: the emptied table and the
  // separator between them are hidden while the order is in force.
  var META_ORDERED_CLASS = 'mtm-meta-ordered';
  var META_MERGED_CLASS = 'mtm-meta-merged';
  var META_TABLE_EMPTY_CLASS = 'mtm-meta-table-empty';
  // Up and down chevrons for the reorder button beside the gear.
  var META_REORDER_PATHS = ['M7 9l5-5 5 5', 'M7 15l5 5 5-5'];
  // Six-dot grip drawn at the start of each row in the reorder list.
  var META_GRIP_DOTS = [[9, 6], [15, 6], [9, 12], [15, 12], [9, 18], [15, 18]];
  // Same cog as the Tweaks gear in masonry.js.
  var META_GEAR_PATH = 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z';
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
  var detailHiddenMeta = DEFAULT_HIDDEN_META.slice();
  var detailMetaOrder = [];
  // Where each metadata row sat before a custom order moved it: row -> { parent, index }.
  var metaOrderHomes = new Map();
  var metaMenuSeq = 0;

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
    // Keep the Folder row directly below Path, unless the user gave the
    // fields their own order (then the reorder pass places it).
    if (!detailMetaOrder.length) {
      if (pathRow.nextElementSibling !== row) pathRow.parentNode.insertBefore(row, pathRow.nextSibling);
    } else if (!row.parentNode) {
      pathRow.parentNode.insertBefore(row, pathRow.nextSibling);
    }

    var label = folder || '/';
    var href = folderHref(folder);
    var title = folder ? 'Open this folder in the gallery' : 'Open the gallery root';
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    if (link.getAttribute('title') !== title) link.setAttribute('title', title);
    if (link.textContent !== label) link.textContent = label;
  }

  // ---- Customisable Metadata card -------------------------------------

  function metaLabel(row) {
    var th = directChild(row, 'th');
    return th ? (th.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  // Only the top-level meta tables directly inside .detail-meta-content are
  // the Metadata card: plugin panels may carry tables of their own.
  function metaTables(content) {
    var tables = [];
    for (var i = 0; i < content.children.length; i++) {
      var child = content.children[i];
      if (child.tagName === 'TABLE' && child.classList.contains('meta-table')) tables.push(child);
    }
    return tables;
  }

  function metaRows(content) {
    var rows = [];
    var tables = metaTables(content);
    for (var t = 0; t < tables.length; t++) {
      var found = tables[t].querySelectorAll('tr');
      for (var r = 0; r < found.length; r++) {
        if (metaLabel(found[r])) rows.push(found[r]);
      }
    }
    return rows;
  }

  function metaRowByLabel(content, label) {
    var rows = metaRows(content);
    for (var i = 0; i < rows.length; i++) {
      if (metaLabel(rows[i]) === label) return rows[i];
    }
    return null;
  }

  // The readable value of a metadata row: a copy button's data-copy carries
  // the full untruncated value, otherwise the cell's text is used.
  function metaRowValue(row) {
    var td = directChild(row, 'td');
    if (!td) return '';
    var copy = td.querySelector('[data-copy]');
    var raw = copy ? copy.getAttribute('data-copy') : td.textContent;
    return (raw || '').replace(/\s+/g, ' ').trim();
  }

  function metaSlug(label) {
    var slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return slug || 'field';
  }

  // One stable key per row, in card order. Duplicate labels (a plugin adding
  // its own "Resolution" row, say) get -2, -3 suffixes.
  function collectMetaFields(content) {
    var fields = [];
    var used = {};
    var rows = metaRows(content);
    for (var i = 0; i < rows.length; i++) {
      var label = metaLabel(rows[i]);
      var base = metaSlug(label);
      var key = base;
      var n = 2;
      while (used[key]) key = base + '-' + n++;
      used[key] = true;
      fields.push({ key: key, label: label, row: rows[i] });
    }
    return fields;
  }

  // Rows added by Tweaks rather than Monbooru: the derived rows and the
  // Folder row. They sit below the divider in the switch panel and start
  // switched off.
  function isTweakMetaRow(row) {
    return !!(row && (row.hasAttribute(META_DERIVED_ATTR) || row.classList.contains(FOLDER_ROW_CLASS)));
  }

  function formatAspectRatio(width, height) {
    // Reduce by the greatest common divisor so common shapes read as whole
    // numbers (1920 x 1080 -> 16 : 9, 1200 x 800 -> 3 : 2). Odd sizes that
    // still leave big numbers keep the decimal "x.xx : 1" form.
    var x = width, y = height;
    while (y) {
      var t = x % y;
      x = y;
      y = t;
    }
    var g = x || 1;
    var a = width / g;
    var b = height / g;
    if (a <= 32 && b <= 32) return a + ' : ' + b;
    return (width / height).toFixed(2) + ' : 1';
  }

  function formatOrientation(width, height) {
    if (width === height) return 'Square';
    return width > height ? 'Landscape' : 'Portrait';
  }

  function formatMegapixels(width, height) {
    var mp = (width * height) / 1000000;
    if (mp >= 100) return mp.toFixed(1) + ' MP';
    if (mp >= 0.1) return mp.toFixed(2) + ' MP';
    return mp.toPrecision(2) + ' MP';
  }

  function derivedRow(kind, label) {
    var row = document.createElement('tr');
    row.className = 'mtm-meta-added';
    row.setAttribute(META_DERIVED_ATTR, kind);
    var th = document.createElement('th');
    th.textContent = label;
    var td = document.createElement('td');
    td.className = 'mtm-meta-derived-value';
    row.appendChild(th);
    row.appendChild(td);
    return row;
  }

  // Put a derived row directly below its source row, updating the value only
  // when it changed (the document observer would rescan on every write).
  function ensureDerivedRow(content, kind, label, anchor, value) {
    var row = content.querySelector('tr[' + META_DERIVED_ATTR + '="' + kind + '"]');
    if (!row) row = derivedRow(kind, label);
    // A custom order owns the row positions, so only attach a brand new row
    // under its source here; otherwise follow the source row.
    if (!row.parentNode) anchor.parentNode.insertBefore(row, anchor.nextSibling);
    else if (!detailMetaOrder.length && anchor.nextElementSibling !== row) anchor.parentNode.insertBefore(row, anchor.nextSibling);
    var td = directChild(row, 'td');
    if (td && td.textContent !== value) td.textContent = value;
    return row;
  }

  // A derived row whose value is a link (File URL). Same placement rules as
  // ensureDerivedRow; only the link is updated when nothing changed.
  function ensureDerivedLinkRow(content, kind, label, anchor, href) {
    var row = content.querySelector('tr[' + META_DERIVED_ATTR + '="' + kind + '"]');
    if (!row) row = derivedRow(kind, label);
    if (!row.parentNode) anchor.parentNode.insertBefore(row, anchor.nextSibling);
    else if (!detailMetaOrder.length && anchor.nextElementSibling !== row) anchor.parentNode.insertBefore(row, anchor.nextSibling);
    var td = directChild(row, 'td');
    if (td) {
      var link = td.querySelector('a');
      if (!link) {
        link = document.createElement('a');
        td.textContent = '';
        td.appendChild(link);
      }
      link.className = 'mtm-meta-derived-link';
      if (link.getAttribute('href') !== href) link.setAttribute('href', href);
      if (link.getAttribute('target') !== '_blank') link.setAttribute('target', '_blank');
      if (link.getAttribute('rel') !== 'noopener noreferrer') link.setAttribute('rel', 'noopener noreferrer');
      if (link.textContent !== href) link.textContent = href;
    }
    return row;
  }

  function removeDerivedRow(content, kind) {
    var row = content.querySelector('tr[' + META_DERIVED_ATTR + '="' + kind + '"]');
    if (row && row.parentNode) row.parentNode.removeChild(row);
  }

  // File URL (from Image ID), File name (from Path), Orientation, Aspect
  // ratio and Megapixels (from Resolution). Each follows its source row and
  // disappears if the source row does.
  function addDerivedMetaRows(content) {
    var idRow = metaRowByLabel(content, 'Image ID');
    var imageId = idRow ? metaRowValue(idRow) : '';
    if (/^[0-9]+$/.test(imageId)) {
      ensureDerivedLinkRow(content, 'file-url', 'File URL', idRow, window.location.origin + '/images/' + imageId + '/file');
    } else {
      removeDerivedRow(content, 'file-url');
    }

    var pathRow = metaRowByLabel(content, 'Path');
    if (pathRow) {
      var path = metaRowValue(pathRow);
      var parts = path.split(/[\\/]/);
      var name = parts.length ? parts[parts.length - 1] : '';
      if (name) {
        var anchor = pathRow;
        var folderRow = null;
        for (var i = 0; i < pathRow.parentNode.children.length; i++) {
          var child = pathRow.parentNode.children[i];
          if (child.classList && child.classList.contains(FOLDER_ROW_CLASS)) { folderRow = child; break; }
        }
        if (folderRow && pathRow.nextElementSibling === folderRow) anchor = folderRow;
        ensureDerivedRow(content, 'file-name', 'File name', anchor, name);
      } else {
        removeDerivedRow(content, 'file-name');
      }
    } else {
      removeDerivedRow(content, 'file-name');
    }

    var resRow = metaRowByLabel(content, 'Resolution');
    var match = resRow ? /(\d+)\s*[\u00d7xX*]\s*(\d+)/.exec(metaRowValue(resRow)) : null;
    var width = match ? parseInt(match[1], 10) : 0;
    var height = match ? parseInt(match[2], 10) : 0;
    if (width > 0 && height > 0) {
      var orientationRow = ensureDerivedRow(content, 'orientation', 'Orientation', resRow, formatOrientation(width, height));
      var aspectRow = ensureDerivedRow(content, 'aspect-ratio', 'Aspect ratio', orientationRow, formatAspectRatio(width, height));
      ensureDerivedRow(content, 'megapixels', 'Megapixels', aspectRow, formatMegapixels(width, height));
    } else {
      removeDerivedRow(content, 'orientation');
      removeDerivedRow(content, 'aspect-ratio');
      removeDerivedRow(content, 'megapixels');
    }
  }

  // ---- Show / hide fields and field order --------------------------------

  function normalizeHiddenMeta(value) {
    var list = value;
    if (typeof list === 'string') {
      try {
        list = JSON.parse(list);
      } catch (e) {
        list = list.split(',');
      }
    }
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length && out.length < 64; i++) {
      if (list[i] === null || typeof list[i] === 'undefined') continue;
      var key = String(list[i]).trim();
      if (!key || key.length > 80 || seen[key]) continue;
      seen[key] = true;
      out.push(key);
    }
    out.sort();
    return out;
  }

  // The order list keeps the order the user gave the fields.
  function normalizeMetaOrder(value) {
    var list = value;
    if (typeof list === 'string') {
      try {
        list = JSON.parse(list);
      } catch (e) {
        list = list.split(',');
      }
    }
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length && out.length < 64; i++) {
      if (list[i] === null || typeof list[i] === 'undefined') continue;
      var key = String(list[i]).trim();
      if (!key || key.length > 80 || seen[key]) continue;
      seen[key] = true;
      out.push(key);
    }
    return out;
  }

  function sameList(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function defaultMetaPrefs() {
    return { hidden: DEFAULT_HIDDEN_META.slice(), order: [] };
  }

  // A hidden list saved by an older release only knows the rows that existed
  // then; Tweaks' newer rows keep their default and stay hidden too.
  function mergeDefaultHidden(hidden) {
    return normalizeHiddenMeta(hidden.concat(DEFAULT_HIDDEN_META));
  }

  // Accepts the stored prefs object (or its JSON string); null when it is
  // not a usable prefs value.
  function parseMetaPrefs(value) {
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch (e) {
        return null;
      }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return { hidden: normalizeHiddenMeta(value.hidden), order: normalizeMetaOrder(value.order) };
  }

  function readMetaPrefsFallback() {
    try {
      var raw = window.localStorage.getItem(META_PREFS_FALLBACK_KEY);
      if (raw !== null) return parseMetaPrefs(raw);
      var legacy = window.localStorage.getItem(HIDDEN_META_FALLBACK_KEY);
      if (legacy !== null) return { hidden: mergeDefaultHidden(normalizeHiddenMeta(legacy)), order: [] };
    } catch (e) {}
    return null;
  }

  function sameMetaPrefs(a, b) {
    return sameList(a.hidden, b.hidden) && sameList(a.order, b.order);
  }

  function writeMetaPrefsFallback(value) {
    try {
      window.localStorage.setItem(META_PREFS_FALLBACK_KEY, JSON.stringify(value));
    } catch (e) {}
  }

  function persistMetaPrefs() {
    var value = { hidden: detailHiddenMeta, order: detailMetaOrder };
    writeMetaPrefsFallback(value);
    var area = storageArea();
    if (!area) return;
    try {
      var payload = {};
      payload[META_PREFS_KEY] = value;
      area.set(payload, function () {
        try { if (typeof chrome !== 'undefined' && chrome.runtime) void chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) {}
  }

  function setMetaPrefs(value) {
    var next = parseMetaPrefs(value) || defaultMetaPrefs();
    if (sameMetaPrefs(next, { hidden: detailHiddenMeta, order: detailMetaOrder })) return;
    detailHiddenMeta = next.hidden;
    detailMetaOrder = next.order;
    enhance();
  }

  // Switch one field on or off. Hidden fields are remembered in the shared
  // preferences; showing a field removes its key again.
  function setMetaFieldHidden(key, hidden, persist) {
    var index = detailHiddenMeta.indexOf(key);
    if (hidden && index < 0) {
      detailHiddenMeta = normalizeHiddenMeta(detailHiddenMeta.concat([key]));
    } else if (!hidden && index >= 0) {
      var next = detailHiddenMeta.slice();
      next.splice(index, 1);
      detailHiddenMeta = normalizeHiddenMeta(next);
    } else {
      return;
    }
    if (persist) persistMetaPrefs();
    enhance();
  }

  // Save the field order from the reorder list (an empty list restores
  // Monbooru's own order).
  function setMetaOrder(order, persist) {
    var next = normalizeMetaOrder(order);
    if (sameList(next, detailMetaOrder)) return;
    detailMetaOrder = next;
    if (persist) persistMetaPrefs();
    enhance();
  }

  function applyHiddenMeta(fields) {
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      var hidden = detailHiddenMeta.indexOf(field.key) >= 0;
      if (field.row.getAttribute(META_ROW_KEY_ATTR) !== field.key) field.row.setAttribute(META_ROW_KEY_ATTR, field.key);
      if (field.row.classList.contains(META_HIDDEN_CLASS) !== hidden) {
        field.row.classList.toggle(META_HIDDEN_CLASS, hidden);
      }
    }
  }

  // ---- Field order on the card -------------------------------------------

  // Keys listed in the saved order come first, in that order; any other
  // field follows in its natural position.
  function orderMetaFields(fields, order) {
    if (!order || !order.length) return fields.slice();
    var rank = {};
    for (var i = 0; i < order.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(rank, order[i])) rank[order[i]] = i;
    }
    var tail = order.length;
    var items = [];
    for (var j = 0; j < fields.length; j++) {
      var field = fields[j];
      var listed = Object.prototype.hasOwnProperty.call(rank, field.key);
      items.push({ field: field, rank: listed ? rank[field.key] : tail + j, index: j });
    }
    items.sort(function (a, b) { return a.rank - b.rank || a.index - b.index; });
    var out = [];
    for (var k = 0; k < items.length; k++) out.push(items[k].field);
    return out;
  }

  function metaTbody(table) {
    return table.tBodies && table.tBodies.length ? table.tBodies[0] : table;
  }

  // Remember where every row naturally sits before a custom order moves it,
  // so clearing the order puts the card back the way Monbooru built it.
  function rememberMetaHome(row, index) {
    if (metaOrderHomes.has(row)) return;
    var parent = row.parentNode;
    if (!parent || parent.nodeType !== 1) return;
    // Rows that turn up while an order is active go to the end of their home
    // table body when the order is cleared; derived rows are placed under
    // their anchor again on the next pass anyway.
    metaOrderHomes.set(row, { parent: parent, index: typeof index === 'number' ? index : parent.children.length + 1000 });
  }

  function clearMetaOrderDom(content) {
    metaOrderHomes.forEach(function (home, row) {
      if (!row.isConnected) metaOrderHomes.delete(row);
    });
    var groups = new Map();
    metaOrderHomes.forEach(function (home, row) {
      var list = groups.get(home.parent);
      if (!list) { list = []; groups.set(home.parent, list); }
      list.push({ row: row, index: home.index });
    });
    groups.forEach(function (list, parent) {
      list.sort(function (a, b) { return a.index - b.index; });
      var needs = list.length !== parent.children.length;
      if (!needs) {
        for (var i = 0; i < list.length; i++) {
          if (parent.children[i] !== list[i].row) { needs = true; break; }
        }
      }
      if (!needs) return;
      for (var j = 0; j < list.length; j++) parent.appendChild(list[j].row);
    });
    metaOrderHomes.clear();
    var tables = metaTables(content);
    for (var t = 0; t < tables.length; t++) tables[t].classList.remove(META_TABLE_EMPTY_CLASS);
    content.classList.remove(META_ORDERED_CLASS);
    content.classList.remove(META_MERGED_CLASS);
  }

  function applyMetaOrder(content) {
    if (!detailMetaOrder.length) {
      if (content.classList.contains(META_ORDERED_CLASS) || content.classList.contains(META_MERGED_CLASS) || metaOrderHomes.size) {
        clearMetaOrderDom(content);
      }
      return;
    }
    var tables = metaTables(content);
    if (!tables.length) return;
    // Remember every row's home before the first move, including rows
    // without a label, so restoring the natural order is exact.
    for (var t = 0; t < tables.length; t++) {
      var rows = tables[t].querySelectorAll('tr');
      for (var r = 0; r < rows.length; r++) rememberMetaHome(rows[r], r);
    }
    var ordered = orderMetaFields(collectMetaFields(content), detailMetaOrder);
    var desired = [];
    for (var d = 0; d < ordered.length; d++) desired.push(ordered[d].row);
    // Compare the labelled rows in reading order; only touch the DOM when a
    // row is out of place (the document observer watches childList edits).
    var current = metaRows(content);
    var same = current.length === desired.length;
    if (same) {
      for (var c = 0; c < desired.length; c++) {
        if (current[c] !== desired[c]) { same = false; break; }
      }
    }
    if (!same) {
      var target = metaTbody(tables[0]);
      var frag = document.createDocumentFragment();
      for (var m = 0; m < desired.length; m++) {
        rememberMetaHome(desired[m]);
        frag.appendChild(desired[m]);
      }
      target.appendChild(frag);
    }
    // Tables emptied by the merge and the separator between them are hidden
    // while the order is in force.
    var merged = true;
    for (var u = 1; u < tables.length; u++) {
      var empty = tables[u].querySelectorAll('tr').length === 0;
      if (tables[u].classList.contains(META_TABLE_EMPTY_CLASS) !== empty) tables[u].classList.toggle(META_TABLE_EMPTY_CLASS, empty);
      if (!empty) merged = false;
    }
    if (!content.classList.contains(META_ORDERED_CLASS)) content.classList.add(META_ORDERED_CLASS);
    if (content.classList.contains(META_MERGED_CLASS) !== merged) content.classList.toggle(META_MERGED_CLASS, merged);
  }

  function makeMetaIconButton(className, label) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.title = label;
    return button;
  }

  // Two small buttons in the card summary: the gear opens the field
  // switches, the reorder button beside it opens the reorder list. The gear
  // is added last so it stays the last child of the summary.
  function ensureMetaGear(panel) {
    var summary = directChild(panel, 'summary');
    if (!summary) return null;
    var ns = 'http://www.w3.org/2000/svg';
    var gear = directChild(summary, '.' + META_GEAR_CLASS);
    if (!gear) {
      gear = makeMetaIconButton(META_GEAR_CLASS, 'Choose metadata fields');
      var cogSvg = document.createElementNS(ns, 'svg');
      cogSvg.setAttribute('viewBox', '0 0 24 24');
      cogSvg.setAttribute('width', '14');
      cogSvg.setAttribute('height', '14');
      cogSvg.setAttribute('fill', 'currentColor');
      cogSvg.setAttribute('aria-hidden', 'true');
      cogSvg.setAttribute('focusable', 'false');
      var cog = document.createElementNS(ns, 'path');
      cog.setAttribute('d', META_GEAR_PATH);
      cogSvg.appendChild(cog);
      gear.appendChild(cogSvg);
      var existingReorder = directChild(summary, '.' + META_REORDER_CLASS);
      if (existingReorder) summary.insertBefore(gear, existingReorder.nextSibling);
      else summary.appendChild(gear);
    }
    var reorder = directChild(summary, '.' + META_REORDER_CLASS);
    if (!reorder) {
      reorder = makeMetaIconButton(META_REORDER_CLASS, 'Reorder metadata fields');
      var arrowSvg = document.createElementNS(ns, 'svg');
      arrowSvg.setAttribute('viewBox', '0 0 24 24');
      arrowSvg.setAttribute('width', '14');
      arrowSvg.setAttribute('height', '14');
      arrowSvg.setAttribute('fill', 'none');
      arrowSvg.setAttribute('stroke', 'currentColor');
      arrowSvg.setAttribute('stroke-width', '2.2');
      arrowSvg.setAttribute('stroke-linecap', 'round');
      arrowSvg.setAttribute('stroke-linejoin', 'round');
      arrowSvg.setAttribute('aria-hidden', 'true');
      arrowSvg.setAttribute('focusable', 'false');
      for (var i = 0; i < META_REORDER_PATHS.length; i++) {
        var arrow = document.createElementNS(ns, 'path');
        arrow.setAttribute('d', META_REORDER_PATHS[i]);
        arrowSvg.appendChild(arrow);
      }
      reorder.appendChild(arrowSvg);
      if (gear.parentNode === summary) summary.insertBefore(reorder, gear);
      else summary.appendChild(reorder);
    }
    return gear;
  }

  function metaMenuButtons(menu) {
    var col = menu ? menu.parentElement : null;
    return {
      col: col,
      // Both buttons sit inside the card summary, not directly in the column.
      gear: col ? col.querySelector('.' + META_GEAR_CLASS) : null,
      reorder: col ? col.querySelector('.' + META_REORDER_CLASS) : null
    };
  }

  // Show which button owns the open panel: "fields" for the gear, "order"
  // for the reorder button, neither while the panel is closed.
  function setMetaMenuMode(menu, mode) {
    if (!menu) return;
    var next = mode === META_MODE_ORDER ? META_MODE_ORDER : META_MODE_FIELDS;
    if (menu.getAttribute(META_MODE_ATTR) !== next) menu.setAttribute(META_MODE_ATTR, next);
    var buttons = metaMenuButtons(menu);
    var open = !menu.hidden;
    var orderOpen = open && next === META_MODE_ORDER;
    var fieldsOpen = open && next === META_MODE_FIELDS;
    if (buttons.gear) {
      buttons.gear.setAttribute('aria-expanded', fieldsOpen ? 'true' : 'false');
      buttons.gear.classList.toggle('is-open', fieldsOpen);
    }
    if (buttons.reorder) {
      buttons.reorder.setAttribute('aria-expanded', orderOpen ? 'true' : 'false');
      buttons.reorder.classList.toggle('is-open', orderOpen);
    }
  }

  function closeMetaMenu(menu) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    menu.style.maxHeight = '';
    setMetaMenuMode(menu, META_MODE_FIELDS);
  }

  // Keep the open panel inside the right column and the viewport: align its
  // right edge with the gear (clamped to the column), and cap its height to
  // the room below so it scrolls instead of running off a phone screen.
  function positionMetaMenu(menu, gear) {
    var col = menu.parentElement;
    if (!col || !gear || menu.hidden) return;
    menu.style.maxHeight = '';
    var colRect = col.getBoundingClientRect();
    var gearRect = gear.getBoundingClientRect();
    var width = menu.offsetWidth;
    var left = gearRect.right - colRect.left - width;
    if (left + width > col.clientWidth) left = col.clientWidth - width;
    if (left < 0) left = 0;
    var fullHeight = menu.offsetHeight;
    // max-height only bounds the content box unless the page sets
    // border-box, so take the panel's padding and border out of the room.
    var extra = Math.max(0, Math.ceil(menu.getBoundingClientRect().height - menu.clientHeight));
    var gap = 6;
    var below = Math.floor(window.innerHeight - gearRect.bottom - gap - 8);
    var above = Math.floor(gearRect.top - gap - 8);
    var top;
    var room;
    // Open below the gear when there is room for the list (or at least as
    // much room as above it); near the bottom of the window, flip it above.
    if (below >= Math.min(fullHeight + extra, 160) || below >= above) {
      top = gearRect.bottom - colRect.top + gap;
      room = below;
    } else {
      room = above;
      var shown = Math.min(fullHeight + extra, Math.max(96, room));
      top = gearRect.top - colRect.top - gap - shown;
    }
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
    menu.style.maxHeight = Math.max(96, room - extra) + 'px';
  }

  function openMetaMenu(menu, button, mode) {
    if (!menu || !button) return;
    var next = mode === META_MODE_ORDER ? META_MODE_ORDER : META_MODE_FIELDS;
    menu.hidden = false;
    menu.setAttribute(META_MODE_ATTR, next);
    if (menu._mtmFields) syncMetaMenu(menu, menu._mtmFields);
    setMetaMenuMode(menu, next);
    positionMetaMenu(menu, button);
  }

  // Both buttons sit in the <details> summary, so clicks must not fold the
  // card. Clicking the button that opened the panel closes it; clicking the
  // other one switches the same panel to that button's mode.
  function bindMetaButton(button, menu, mode) {
    if (!button || button._mtmMetaBound) return;
    button._mtmMetaBound = true;
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var current = menu.getAttribute(META_MODE_ATTR) === META_MODE_ORDER ? META_MODE_ORDER : META_MODE_FIELDS;
      if (!menu.hidden && current === mode) {
        closeMetaMenu(menu);
        return;
      }
      openMetaMenu(menu, button, mode);
      var first = menu.querySelector('input[' + META_ROW_FIELD_ATTR + '], button:not([disabled]), .mtm-meta-order-row');
      if (first && typeof first.focus === 'function') first.focus();
    });
    button.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !menu.hidden) {
        event.stopPropagation();
        closeMetaMenu(menu);
        button.focus();
      }
    });
    button.addEventListener('focusout', function (event) {
      if (menu.hidden) return;
      var next = event.relatedTarget;
      if (!next) return;
      if (next === menu || menu.contains(next)) return;
      var buttons = metaMenuButtons(menu);
      if (next === buttons.gear || next === buttons.reorder) return;
      closeMetaMenu(menu);
    });
  }

  function bindMetaMenu(menu, gear, reorder) {
    bindMetaButton(gear, menu, META_MODE_FIELDS);
    bindMetaButton(reorder, menu, META_MODE_ORDER);
    if (!menu._mtmMetaBound) {
      menu._mtmMetaBound = true;
      menu.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape' || menu.hidden) return;
        event.stopPropagation();
        var mode = menu.getAttribute(META_MODE_ATTR) === META_MODE_ORDER ? META_MODE_ORDER : META_MODE_FIELDS;
        closeMetaMenu(menu);
        var buttons = metaMenuButtons(menu);
        var target = mode === META_MODE_ORDER ? (buttons.reorder || buttons.gear) : (buttons.gear || buttons.reorder);
        if (target) target.focus();
      });
      menu.addEventListener('focusout', function (event) {
        if (menu.hidden) return;
        var next = event.relatedTarget;
        if (!next) return;
        if (menu.contains(next)) return;
        var buttons = metaMenuButtons(menu);
        if (next === buttons.gear || next === buttons.reorder) return;
        closeMetaMenu(menu);
      });
    }
  }

  function metaSwitchRow(field) {
    var row = document.createElement('label');
    row.className = 'mtm-meta-row';
    var text = document.createElement('span');
    text.className = 'mtm-meta-title';
    text.textContent = field.label;
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.setAttribute(META_ROW_FIELD_ATTR, field.key);
    input.addEventListener('change', function () {
      setMetaFieldHidden(field.key, !input.checked, true);
    });
    row.appendChild(text);
    row.appendChild(input);
    return row;
  }

  // Switch list: the stock Monbooru rows first, then a divider, then the
  // rows Tweaks adds (hidden by default).
  function renderMetaSwitchList(menu, fields) {
    while (menu.firstChild) menu.removeChild(menu.firstChild);
    var group = document.createElement('div');
    group.className = 'mtm-meta-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Metadata fields');
    var title = document.createElement('div');
    title.className = 'mtm-meta-group-title';
    title.setAttribute('aria-hidden', 'true');
    title.textContent = 'Show in card';
    group.appendChild(title);
    var originals = [];
    var added = [];
    for (var i = 0; i < fields.length; i++) {
      if (isTweakMetaRow(fields[i].row)) added.push(fields[i]);
      else originals.push(fields[i]);
    }
    for (var o = 0; o < originals.length; o++) group.appendChild(metaSwitchRow(originals[o]));
    if (originals.length && added.length) {
      var divider = document.createElement('div');
      divider.className = 'mtm-meta-divider';
      divider.setAttribute('role', 'separator');
      group.appendChild(divider);
    }
    for (var a = 0; a < added.length; a++) group.appendChild(metaSwitchRow(added[a]));
    menu.appendChild(group);
  }

  function metaOrderKeys(menu) {
    var rows = menu.querySelectorAll('.mtm-meta-order-row');
    var keys = [];
    for (var i = 0; i < rows.length; i++) keys.push(rows[i].getAttribute(META_ROW_FIELD_ATTR));
    return keys;
  }

  function metaOrderSvg(ns, paths, viewBox) {
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox || '0 0 24 24');
    svg.setAttribute('width', '12');
    svg.setAttribute('height', '12');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (var i = 0; i < paths.length; i++) {
      var path = document.createElementNS(ns, 'path');
      path.setAttribute('d', paths[i]);
      svg.appendChild(path);
    }
    return svg;
  }

  function moveMetaField(menu, key, delta) {
    var keys = metaOrderKeys(menu);
    var from = keys.indexOf(key);
    var to = from + delta;
    if (from < 0 || to < 0 || to >= keys.length) return;
    keys.splice(from, 1);
    keys.splice(to, 0, key);
    setMetaOrder(keys, true);
  }

  // Drag and drop: dragKey lands before or after targetKey in the list.
  function moveMetaKey(menu, dragKey, targetKey, after) {
    if (!dragKey || dragKey === targetKey) return;
    var keys = metaOrderKeys(menu);
    var from = keys.indexOf(dragKey);
    if (from < 0) return;
    keys.splice(from, 1);
    var to = keys.indexOf(targetKey);
    if (to < 0) return;
    if (after) to += 1;
    keys.splice(to, 0, dragKey);
    setMetaOrder(keys, true);
  }

  function clearMetaDrag(menu) {
    menu._mtmDragKey = '';
    var rows = menu.querySelectorAll('.mtm-meta-order-row');
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.remove('is-dragging');
      rows[i].classList.remove('is-drop-before');
      rows[i].classList.remove('is-drop-after');
    }
  }

  function showMetaDrop(menu, target, after) {
    var rows = menu.querySelectorAll('.mtm-meta-order-row');
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.remove('is-drop-before');
      rows[i].classList.remove('is-drop-after');
    }
    if (target.getAttribute(META_ROW_FIELD_ATTR) === menu._mtmDragKey) return;
    target.classList.add(after ? 'is-drop-after' : 'is-drop-before');
  }

  function metaMoveButton(menu, field, dir, disabled) {
    var ns = 'http://www.w3.org/2000/svg';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'mtm-meta-move';
    button.setAttribute(META_ROW_MOVE_ATTR, dir);
    button.setAttribute(META_ROW_FIELD_ATTR, field.key);
    button.setAttribute('aria-label', 'Move ' + field.label + (dir === 'up' ? ' up' : ' down'));
    button.title = dir === 'up' ? 'Move up' : 'Move down';
    button.disabled = !!disabled;
    button.appendChild(metaOrderSvg(ns, [dir === 'up' ? 'M6 14l6-6 6 6' : 'M6 10l6 6 6-6']));
    button.addEventListener('click', function () {
      moveMetaField(menu, field.key, dir === 'up' ? -1 : 1);
    });
    return button;
  }

  function metaOrderRow(menu, field, index, count) {
    var ns = 'http://www.w3.org/2000/svg';
    var row = document.createElement('li');
    row.className = 'mtm-meta-order-row';
    row.setAttribute(META_ROW_FIELD_ATTR, field.key);
    row.setAttribute('draggable', 'true');
    row.tabIndex = -1;
    if (detailHiddenMeta.indexOf(field.key) >= 0) row.classList.add('is-hidden');
    // Drag grip (the whole row is draggable; this is its visual handle).
    var grip = document.createElementNS(ns, 'svg');
    grip.setAttribute('class', 'mtm-meta-grip');
    grip.setAttribute('viewBox', '0 0 24 24');
    grip.setAttribute('width', '12');
    grip.setAttribute('height', '12');
    grip.setAttribute('fill', 'currentColor');
    grip.setAttribute('aria-hidden', 'true');
    grip.setAttribute('focusable', 'false');
    for (var d = 0; d < META_GRIP_DOTS.length; d++) {
      var dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', String(META_GRIP_DOTS[d][0]));
      dot.setAttribute('cy', String(META_GRIP_DOTS[d][1]));
      dot.setAttribute('r', '1.6');
      grip.appendChild(dot);
    }
    row.appendChild(grip);
    var text = document.createElement('span');
    text.className = 'mtm-meta-title';
    text.textContent = field.label;
    row.appendChild(text);
    row.appendChild(metaMoveButton(menu, field, 'up', index === 0));
    row.appendChild(metaMoveButton(menu, field, 'down', index === count - 1));

    row.addEventListener('dragstart', function (event) {
      menu._mtmDragKey = field.key;
      row.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        try { event.dataTransfer.setData('text/plain', field.key); } catch (e) {}
      }
    });
    row.addEventListener('dragend', function () {
      clearMetaDrag(menu);
    });
    row.addEventListener('dragover', function (event) {
      if (!menu._mtmDragKey) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      var box = row.getBoundingClientRect();
      showMetaDrop(menu, row, event.clientY > box.top + box.height / 2);
    });
    row.addEventListener('dragleave', function () {
      row.classList.remove('is-drop-before');
      row.classList.remove('is-drop-after');
    });
    row.addEventListener('drop', function (event) {
      var dragKey = menu._mtmDragKey;
      if (!dragKey) return;
      event.preventDefault();
      var box = row.getBoundingClientRect();
      var after = event.clientY > box.top + box.height / 2;
      clearMetaDrag(menu);
      moveMetaKey(menu, dragKey, field.key, after);
    });
    return row;
  }

  // Reorder list: every field, hidden ones included, in the order the card
  // shows them, with a drag handle and up/down buttons on each row.
  function renderMetaOrderList(menu, fields) {
    var ordered = orderMetaFields(fields, detailMetaOrder);
    while (menu.firstChild) menu.removeChild(menu.firstChild);
    var group = document.createElement('div');
    group.className = 'mtm-meta-group mtm-meta-order-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Reorder metadata fields');
    var title = document.createElement('div');
    title.className = 'mtm-meta-group-title';
    title.setAttribute('aria-hidden', 'true');
    title.textContent = 'Reorder fields';
    group.appendChild(title);
    var list = document.createElement('ul');
    list.className = 'mtm-meta-order-list';
    for (var i = 0; i < ordered.length; i++) {
      list.appendChild(metaOrderRow(menu, ordered[i], i, ordered.length));
    }
    group.appendChild(list);
    if (detailMetaOrder.length) {
      var reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'mtm-meta-reset';
      reset.textContent = 'Reset order';
      reset.title = 'Put the fields back in Monbooru\'s order';
      reset.addEventListener('click', function () {
        setMetaOrder([], true);
      });
      group.appendChild(reset);
    }
    menu.appendChild(group);
  }

  // Both lists follow the rows in the card: rebuild only when a row is
  // added, removed or renamed (plugin rows arriving by HTMX, say), when the
  // mode changes or when the order changes; otherwise just update the
  // switch states.
  function syncMetaMenu(menu, fields) {
    menu._mtmFields = fields;
    var mode = menu.getAttribute(META_MODE_ATTR) === META_MODE_ORDER ? META_MODE_ORDER : META_MODE_FIELDS;
    var orderedKeys = '';
    if (mode === META_MODE_ORDER) {
      var ordered = orderMetaFields(fields, detailMetaOrder);
      var orderedList = [];
      for (var o = 0; o < ordered.length; o++) orderedList.push(ordered[o].key);
      orderedKeys = orderedList.join('\u0002');
    }
    var sig = mode + '\u0003' + orderedKeys + '\u0003' + (detailMetaOrder.length ? '1' : '0') + '\u0003' +
      fields.map(function (field) { return field.key + '\u0000' + field.label; }).join('\u0001');
    if (menu._mtmFieldsSig !== sig) {
      var active = document.activeElement;
      var inside = !!(active && menu.contains(active));
      var activeKey = inside ? active.getAttribute(META_ROW_FIELD_ATTR) : null;
      var activeMove = inside ? active.getAttribute(META_ROW_MOVE_ATTR) : null;
      // Reset order removes the button that was pressed; keep focus inside
      // the reorder list so Escape and the arrow keys still work.
      var resetActive = !!(inside && active.classList && active.classList.contains('mtm-meta-reset'));
      if (mode === META_MODE_ORDER) renderMetaOrderList(menu, fields);
      else renderMetaSwitchList(menu, fields);
      menu._mtmFieldsSig = sig;
      if (activeKey) {
        var again = null;
        if (activeMove) {
          again = menu.querySelector('button[' + META_ROW_MOVE_ATTR + '="' + activeMove + '"][' + META_ROW_FIELD_ATTR + '="' + activeKey + '"]:not([disabled])');
          if (!again) {
            var other = activeMove === 'up' ? 'down' : 'up';
            again = menu.querySelector('button[' + META_ROW_MOVE_ATTR + '="' + other + '"][' + META_ROW_FIELD_ATTR + '="' + activeKey + '"]:not([disabled])');
          }
          if (!again) again = menu.querySelector('.mtm-meta-order-row[' + META_ROW_FIELD_ATTR + '="' + activeKey + '"]');
        } else {
          again = menu.querySelector('input[' + META_ROW_FIELD_ATTR + '="' + activeKey + '"]');
        }
        if (again && typeof again.focus === 'function') again.focus();
      } else if (resetActive) {
        var firstMove = menu.querySelector('button[' + META_ROW_MOVE_ATTR + ']:not([disabled])');
        if (firstMove && typeof firstMove.focus === 'function') firstMove.focus();
      }
    }
    if (mode === META_MODE_ORDER) return;
    var inputs = menu.querySelectorAll('input[' + META_ROW_FIELD_ATTR + ']');
    for (var i = 0; i < inputs.length; i++) {
      var want = detailHiddenMeta.indexOf(inputs[i].getAttribute(META_ROW_FIELD_ATTR)) < 0;
      if (inputs[i].checked !== want) inputs[i].checked = want;
    }
  }

  function ensureMetadataCard(metaCol) {
    var panel = directChild(metaCol, '.detail-meta-panel');
    var content = panel ? directChild(panel, '.detail-meta-content') : null;
    if (!panel || !content) return;
    addDerivedMetaRows(content);
    applyMetaOrder(content);
    var fields = collectMetaFields(content);
    applyHiddenMeta(fields);

    var gear = ensureMetaGear(panel);
    var reorder = gear && gear.parentNode ? directChild(gear.parentNode, '.' + META_REORDER_CLASS) : null;
    var menu = directChild(metaCol, '.' + META_PANEL_CLASS);
    if (!menu) {
      menu = document.createElement('div');
      menu.className = META_PANEL_CLASS;
      menu.id = 'mtm-meta-panel-' + (++metaMenuSeq);
      menu.hidden = true;
      menu.setAttribute('role', 'group');
      menu.setAttribute('aria-label', 'Metadata fields');
      menu.setAttribute(META_MODE_ATTR, META_MODE_FIELDS);
    }
    // Keep the popover directly after the card so the relocated controls
    // stay the last child of the right column.
    if (menu.parentElement !== metaCol || menu.previousElementSibling !== panel) {
      metaCol.insertBefore(menu, panel.nextSibling);
    }
    if (gear) {
      if (gear.getAttribute('aria-controls') !== menu.id) gear.setAttribute('aria-controls', menu.id);
      if (reorder && reorder.getAttribute('aria-controls') !== menu.id) reorder.setAttribute('aria-controls', menu.id);
      bindMetaMenu(menu, gear, reorder);
      syncMetaMenu(menu, fields);
      if (!menu.hidden) {
        var mode = menu.getAttribute(META_MODE_ATTR) === META_MODE_ORDER ? META_MODE_ORDER : META_MODE_FIELDS;
        setMetaMenuMode(menu, mode);
        var anchor = mode === META_MODE_ORDER ? (reorder || gear) : gear;
        positionMetaMenu(menu, anchor);
      }
    }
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
      prefetch: readPrefetchFallback(),
      metaPrefs: readMetaPrefsFallback() || defaultMetaPrefs()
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
        // null marks "not stored yet", so a fresh install gets the defaults
        // and an older release's hidden list is carried over.
        defaults[META_PREFS_KEY] = null;
        defaults[HIDDEN_META_KEY] = null;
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
            prefetch: normalizePrefetch(items[PREFETCH_KEY]),
            metaPrefs: items[META_PREFS_KEY] !== null && typeof items[META_PREFS_KEY] !== 'undefined'
              ? (parseMetaPrefs(items[META_PREFS_KEY]) || defaultMetaPrefs())
              : (items[HIDDEN_META_KEY] !== null && typeof items[HIDDEN_META_KEY] !== 'undefined'
                ? { hidden: mergeDefaultHidden(normalizeHiddenMeta(items[HIDDEN_META_KEY])), order: [] }
                : defaultMetaPrefs())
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
    ensureMetadataCard(metaCol);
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
          if (META_PREFS_KEY in changes) setMetaPrefs(changes[META_PREFS_KEY].newValue);
          else if (HIDDEN_META_KEY in changes) {
            // An older release's hidden list arriving from another device.
            setMetaPrefs({
              hidden: mergeDefaultHidden(normalizeHiddenMeta(changes[HIDDEN_META_KEY].newValue)),
              order: detailMetaOrder
            });
          }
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
      if (event.key === META_PREFS_FALLBACK_KEY || event.key === HIDDEN_META_FALLBACK_KEY || event.key === null) {
        setMetaPrefs(readMetaPrefsFallback() || defaultMetaPrefs());
      }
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
      if (change && META_PREFS_KEY in change) {
        setMetaPrefs(change[META_PREFS_KEY]);
      } else if (change && HIDDEN_META_KEY in change) {
        setMetaPrefs({ hidden: mergeDefaultHidden(normalizeHiddenMeta(change[HIDDEN_META_KEY])), order: detailMetaOrder });
      } else {
        var localPrefs = readMetaPrefsFallback();
        if (localPrefs || !storageArea()) setMetaPrefs(localPrefs || defaultMetaPrefs());
      }
    });
    // A click anywhere outside the open metadata popover closes it.
    document.addEventListener('pointerdown', function (event) {
      var menu = document.querySelector('.' + META_PANEL_CLASS + ':not([hidden])');
      if (!menu) return;
      var target = event.target;
      if (target && target.nodeType === 1) {
        if (menu.contains(target)) return;
        var buttons = metaMenuButtons(menu);
        if ((buttons.gear && buttons.gear.contains(target)) || (buttons.reorder && buttons.reorder.contains(target))) return;
      }
      closeMetaMenu(menu);
    }, true);
    enhance();
  }

  start();
  loadSettings().then(function (settings) {
    var nextMargin = normalizeMargin(settings.margin);
    var nextMove = normalizeMove(settings.move);
    var nextPreviews = normalizePreviews(settings.previews);
    var nextPreviewSize = normalizePreviewSize(settings.previewSize);
    var nextPrefetch = normalizePrefetch(settings.prefetch);
    var nextMetaPrefs = parseMetaPrefs(settings.metaPrefs) || defaultMetaPrefs();
    if (nextMargin === detailMargin && nextMove === detailMove && nextPreviews === detailPreviews &&
        nextPreviewSize === previewSize && nextPrefetch === prefetchCount &&
        sameMetaPrefs(nextMetaPrefs, { hidden: detailHiddenMeta, order: detailMetaOrder })) return;
    detailMargin = nextMargin;
    detailMove = nextMove;
    detailPreviews = nextPreviews;
    previewSize = nextPreviewSize;
    prefetchCount = nextPrefetch;
    detailHiddenMeta = nextMetaPrefs.hidden;
    detailMetaOrder = nextMetaPrefs.order;
    enhance();
  });
})();
