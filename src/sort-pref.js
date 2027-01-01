/*
 * Pure rules for Monbooru Tweaks' default sort: which preference values are
 * valid, when a gallery URL already has a sort of its own, and what its URL
 * becomes when the preferred sort is written into it. Kept apart from the DOM
 * and the extension APIs so the rules can be tested without a browser.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MonbooruDefaultSort = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // The fixed sorts Monbooru's own Sort select offers. random, similarity and
  // data:PLUGIN.KEY sorts only make sense for a single search, so they are
  // not defaults to pick here.
  var SORTS = [
    { value: 'newest', label: 'Date added' },
    { value: 'filesize', label: 'File size' },
    { value: 'order', label: 'Collection order' }
  ];
  var SORT_VALUES = SORTS.map(function (s) { return s.value; });

  // A term Monbooru's own search helpers treat as a sort: sort: or order: with
  // one of its sort names and an optional :asc/:desc (or _asc/_desc), a
  // plugin's sort:data:PLUGIN.KEY, or a bare data:PLUGIN.KEY term. Anything
  // else after order: is an ordinary tag.
  var SORT_TERM = /^(?:sort|order):(?:(?:newest|filesize|order|random|similarity|id)(?:[:_](?:asc|desc))?|data:[^\s]+)$|^data:[^\s]+$/i;

  // Searches that bring their own ordering: similar: sorts by similarity and a
  // collection: filter sorts by collection order unless a sort: term is given.
  var OWN_SORT = /^(?:similar|collection):\S/i;

  function usualOrder(sort) {
    return sort === 'order' ? 'asc' : 'desc';
  }

  function normalizePrefs(raw) {
    raw = raw || {};
    var sort = SORT_VALUES.indexOf(raw.sort) >= 0 ? raw.sort : 'newest';
    var order = raw.order === 'asc' ? 'asc' : 'desc';
    // Collection order is only ever shown start to end.
    if (sort === 'order') order = 'asc';
    return {
      enabled: raw.enabled !== false && raw.enabled !== 0 && raw.enabled !== 'false',
      sort: sort,
      order: order
    };
  }

  // Whether the preference is what Monbooru does anyway: date added, newest
  // first. Then there is nothing to rewrite and the add-on stays out of the way.
  function isBuiltInDefault(prefs) {
    prefs = normalizePrefs(prefs);
    return prefs.sort === 'newest' && prefs.order === 'desc';
  }

  // The sort: term that pins a preference into a search, written the way
  // Monbooru writes its own picks: the usual direction is left out.
  function defaultTerm(prefs) {
    prefs = normalizePrefs(prefs);
    var term = 'sort:' + prefs.sort;
    if (prefs.order !== usualOrder(prefs.sort)) term += ':' + prefs.order;
    return term;
  }

  // Split a search into terms the way Monbooru's search box does: spaces and
  // tabs separate, and a quoted span stays inside its term.
  function queryTerms(q) {
    var text = String(q == null ? '' : q);
    function space(c) { return c === ' ' || c === '\t' || c === '\n' || c === '\r'; }
    function skipQuoted(j) {
      for (j++; j < text.length && text[j] !== '"'; j++) if (text[j] === '\\') j++;
      return Math.min(j + 1, text.length);
    }
    var terms = [];
    for (var i = 0; i < text.length;) {
      if (space(text[i])) { i++; continue; }
      var j = i;
      while (text[j] === '-') j++;
      if (text[j] === '"') {
        j = skipQuoted(j);
      } else {
        for (; j < text.length && !space(text[j]); j++) {
          var opens = text[j] === ':' || (text[j] === '=' && text.slice(i, j).indexOf(':') > 0);
          if (opens && text[j + 1] === '"') { j = skipQuoted(j + 1); break; }
        }
      }
      terms.push(text.slice(i, j));
      i = j;
    }
    return terms;
  }

  // Whether the query carries a sort: / order: term. A negated term is a
  // plain tag, not a sort.
  function queryHasSortTerm(q) {
    var terms = queryTerms(q);
    var negated = false;
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      if (t === '-' || /^not$/i.test(t)) { negated = true; continue; }
      if (!negated && SORT_TERM.test(t)) return true;
      negated = false;
    }
    return false;
  }

  // Whether the query already orders itself: an explicit sort term, or a
  // similar: / collection: search with an ordering of its own.
  function queryHasOwnSort(q) {
    if (queryHasSortTerm(q)) return true;
    var terms = queryTerms(q);
    var negated = false;
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      if (t === '-' || /^not$/i.test(t)) { negated = true; continue; }
      if (!negated && OWN_SORT.test(t)) return true;
      negated = false;
    }
    return false;
  }

  // Whether a URL already says how to sort: sort= / order= parameters, or a
  // sort term in q.
  function hasExplicitSort(search) {
    var params;
    try {
      params = typeof search === 'string' ? new URLSearchParams(search) : search;
    } catch (e) {
      return false;
    }
    if (!params) return false;
    if (String(params.get('sort') || '').trim()) return true;
    if (String(params.get('order') || '').trim()) return true;
    return queryHasSortTerm(params.get('q') || '');
  }

  // Monbooru serves the gallery at the site root only.
  function isGalleryPath(pathname) {
    return pathname === '/' || pathname === '' || pathname == null;
  }

  /**
   * The URL a gallery link or page URL should load instead when the default
   * sort applies, or null when it should be left alone. The sort goes into q
   * as a sort: term, the same form Monbooru's own Sort select writes, so it
   * shows in the search box and stays through reloads and Back.
   */
  function rewriteUrl(href, prefs, base) {
    prefs = normalizePrefs(prefs);
    if (!prefs.enabled || isBuiltInDefault(prefs)) return null;
    var url, baseUrl = null;
    try {
      if (base != null) baseUrl = new URL(base);
      url = new URL(href, base != null ? baseUrl : undefined);
    } catch (e) {
      return null;
    }
    if (baseUrl && url.origin !== baseUrl.origin) return null;
    if (!isGalleryPath(url.pathname)) return null;
    if (hasExplicitSort(url.searchParams)) return null;
    var q = String(url.searchParams.get('q') || '').trim();
    if (queryHasOwnSort(q)) return null;
    url.searchParams.set('q', q ? q + ' ' + defaultTerm(prefs) : defaultTerm(prefs));
    url.searchParams.delete('sort');
    url.searchParams.delete('order');
    return url.pathname + url.search + url.hash;
  }

  return {
    SORTS: SORTS,
    usualOrder: usualOrder,
    normalizePrefs: normalizePrefs,
    isBuiltInDefault: isBuiltInDefault,
    defaultTerm: defaultTerm,
    queryTerms: queryTerms,
    queryHasSortTerm: queryHasSortTerm,
    queryHasOwnSort: queryHasOwnSort,
    hasExplicitSort: hasExplicitSort,
    isGalleryPath: isGalleryPath,
    rewriteUrl: rewriteUrl
  };
});
