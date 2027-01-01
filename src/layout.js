/*
 * Pure layout math for Monbooru Tweaks. Kept apart from the DOM code so the
 * column and placement rules can be tested without a browser.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MonbooruMasonryLayout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MIN_COLUMN_WIDTH = 140;
  var MIN_COLUMNS = 3;

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function finiteOr(n, fallback) {
    return typeof n === 'number' && isFinite(n) ? n : fallback;
  }

  /**
   * Reproduce the column count of Monbooru's native grid:
   * repeat(auto-fill, minmax(clamp(140px, (100% - 16px) / 3, --thumb-max), 1fr))
   * with an 8px gap. The gap is a parameter so a call with another gap stays
   * internally consistent.
   */
  function columnCount(width, thumbMax, columnGap) {
    width = finiteOr(width, 0);
    if (width <= 0) return 1;
    var gap = Math.max(0, finiteOr(columnGap, 8));
    var max = Math.max(MIN_COLUMN_WIDTH, finiteOr(thumbMax, 180));
    var fluid = (width - (MIN_COLUMNS - 1) * gap) / MIN_COLUMNS;
    var min = Math.min(Math.max(MIN_COLUMN_WIDTH, fluid), max);
    return Math.max(1, Math.floor((width + gap + 1e-6) / (min + gap)));
  }

  function geometry(width, thumbMax, columnGap) {
    width = Math.max(0, finiteOr(width, 0));
    var gap = Math.max(0, finiteOr(columnGap, 8));
    var columns = columnCount(width, thumbMax, gap);
    var columnWidth = columns > 0 ? (width - (columns - 1) * gap) / columns : 0;
    return { columns: columns, columnWidth: Math.max(0, columnWidth) };
  }

  /**
   * Place items in DOM order into the shortest column. A "full" item (a date
   * cluster header or an empty-state message) spans the grid and starts a
   * fresh masonry section, so cluster headings stay above their own cards.
   *
   * items: [{ kind: 'card' | 'full', height: number }]
   * returns { columns, columnWidth, height, placements: [{ kind, left, top,
   *           width, height, column }] }
   */
  function computeLayout(metrics) {
    metrics = metrics || {};
    var width = Math.max(0, finiteOr(metrics.width, 0));
    var columnGap = Math.max(0, finiteOr(metrics.columnGap, 8));
    var rowGap = Math.max(0, finiteOr(metrics.rowGap, columnGap));
    var geo = geometry(width, metrics.thumbMax, columnGap);
    var columns = geo.columns;
    var columnWidth = geo.columnWidth;
    var heights = new Array(columns).fill(0);
    var any = false;       // anything placed at all
    var active = false;    // cards exist in the current section
    var sectionTop = 0;    // top of the current card section
    var cursor = 0;        // bottom of the last full-width item / section
    var bottom = 0;
    var placements = [];
    var items = metrics.items || [];

    function tallest() {
      var max = 0;
      for (var i = 0; i < columns; i++) if (heights[i] > max) max = heights[i];
      return max;
    }

    for (var i = 0; i < items.length; i++) {
      var item = items[i] || {};
      var height = Math.max(0, finiteOr(item.height, 0));

      if (item.kind === 'full') {
        if (active) {
          cursor = bottom;
          heights.fill(0);
          active = false;
        }
        var fullTop = cursor + (any ? rowGap : 0);
        placements.push({
          kind: 'full', left: 0, top: round2(fullTop),
          width: round2(width), height: round2(height), column: -1
        });
        cursor = fullTop + height;
        bottom = cursor;
        any = true;
        continue;
      }

      if (!active) {
        sectionTop = cursor + (any ? rowGap : 0);
        heights.fill(0);
        active = true;
      }

      // Strictly shorter only: equal columns fill left to right.
      var col = 0;
      for (var c = 1; c < columns; c++) {
        if (heights[c] < heights[col] - 1e-9) col = c;
      }
      var top = sectionTop + heights[col];
      placements.push({
        kind: 'card',
        left: round2(col * (columnWidth + columnGap)),
        top: round2(top),
        width: round2(columnWidth),
        height: round2(height),
        column: col
      });
      heights[col] += height + rowGap;
      bottom = sectionTop + tallest() - rowGap;
      any = true;
    }

    return {
      columns: columns,
      columnWidth: round2(columnWidth),
      height: any ? round2(Math.max(0, bottom)) : 0,
      placements: placements
    };
  }

  return {
    MIN_COLUMN_WIDTH: MIN_COLUMN_WIDTH,
    MIN_COLUMNS: MIN_COLUMNS,
    columnCount: columnCount,
    geometry: geometry,
    computeLayout: computeLayout
  };
});
