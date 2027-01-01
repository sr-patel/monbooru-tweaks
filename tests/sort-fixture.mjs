/*
 * Local fixture that mirrors the parts of Monbooru's gallery this add-on
 * touches: viewSort/withSort redirection, the Sort and direction selects,
 * writeSortTerm/applySortChange, HTMX-style grid swaps with a pushed URL, and
 * plain sidebar links into the gallery. No Monbooru server is needed.
 */
import http from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

// Six images with distinct dates, sizes, collection positions and similarity
// scores, so every sort produces a different order.
export const ITEMS = [
  { id: 1, added: 5, size: 900, col: 3, folders: ['alpha'], tags: ['red'], sim: 3 },
  { id: 2, added: 9, size: 200, col: 1, folders: ['alpha', 'beta'], tags: ['blue'], sim: 6 },
  { id: 3, added: 1, size: 700, col: 2, folders: ['beta'], tags: ['red', 'blue'], sim: 1 },
  { id: 4, added: 7, size: 500, col: 4, folders: ['alpha'], tags: ['green'], sim: 5 },
  { id: 5, added: 3, size: 300, col: 0, folders: ['beta'], tags: ['red'], sim: 4 },
  { id: 6, added: 8, size: 100, col: 2, folders: ['gamma'], tags: ['blue', 'green'], sim: 2 }
];

// Collection 7 lists its members in collection order.
export const COLLECTIONS = { '7': [5, 4, 2, 1] };

const SORT_NAMES = ['newest', 'filesize', 'order', 'random', 'similarity', 'id'];
const SORT_TERM = /^(?:sort|order):(?:(?:newest|filesize|order|random|similarity|id)(?:[:_](?:asc|desc))?|data:[^\s]+)$|^data:[^\s]+$/i;

export function defaultOrder(sort) {
  return sort === 'order' ? 'asc' : 'desc';
}

function termsOf(q) {
  return String(q || '').trim().split(/\s+/).filter(Boolean);
}

function parseSortValue(value) {
  const match = /^(newest|filesize|order|random|similarity|id)(?:[:_](asc|desc))?$/i.exec(String(value || '').trim());
  if (!match) return null;
  return { sort: match[1].toLowerCase(), order: match[2] ? match[2].toLowerCase() : '' };
}

// The sort: / order: term the query carries, or null. A negated or quoted
// term is not a sort, like the add-on's own rule.
export function querySort(q) {
  let found = null;
  for (const term of termsOf(q)) {
    if (term.charAt(0) === '-' || !/^(?:sort|order):/i.test(term)) continue;
    const parsed = parseSortValue(term.slice(term.indexOf(':') + 1));
    if (parsed && SORT_TERM.test(term)) found = found || parsed;
  }
  return found;
}

// folder:, tag:, collection: and similar: filters, skipping negated terms.
export function searchInfo(q) {
  const info = { folder: null, tag: null, collection: null, similar: null };
  let negated = false;
  for (const term of termsOf(q)) {
    if (term === '-' || /^not$/i.test(term)) { negated = true; continue; }
    if (!negated && term.charAt(0) !== '-') {
      let match;
      const value = (raw) => raw.replace(/^"/, '').replace(/"$/, '');
      if ((match = /^folder:(.+)$/i.exec(term))) info.folder = value(match[1]);
      else if ((match = /^tag:(.+)$/i.exec(term))) info.tag = value(match[1]);
      else if ((match = /^collection:(.+)$/i.exec(term))) info.collection = value(match[1]);
      else if ((match = /^similar:(.+)$/i.exec(term))) info.similar = value(match[1]);
    }
    negated = false;
  }
  return info;
}

// viewSort: a q sort term wins, then sort= / order=, then similar:, then a
// collection: filter, then newest first.
export function resolveSort(q, sortParam, orderParam) {
  const info = searchInfo(q);
  const fromQuery = querySort(q);
  if (fromQuery) return { sort: fromQuery.sort, order: fromQuery.order || defaultOrder(fromQuery.sort) };

  const sortValue = String(sortParam || '').trim();
  const orderValue = String(orderParam || '').trim();
  let sort = '';
  let order = '';
  if (sortValue) {
    const parsed = parseSortValue(sortValue);
    if (parsed) { sort = parsed.sort; order = parsed.order; }
  }
  if (!order && /^(asc|desc)$/i.test(orderValue)) order = orderValue.toLowerCase();
  if (!sort && info.similar) sort = 'similarity';
  if (!sort && !order && !sortValue && !orderValue && info.collection) {
    sort = 'order';
    order = 'asc';
  }
  sort = sort || 'newest';
  order = order || defaultOrder(sort);
  return { sort, order };
}

// withSort: q with the resolved sort pinned as a term, usual direction omitted.
export function withSort(q, resolved) {
  const own = resolveSort(q, '', '');
  if (own.sort === resolved.sort && own.order === resolved.order) return q;
  let term = 'sort:' + resolved.sort;
  if (resolved.order !== defaultOrder(resolved.sort)) term += ':' + resolved.order;
  return (String(q || '').trim() + ' ' + term).trim();
}

function compareBy(sort, order, info) {
  const dir = order === 'asc' ? 1 : -1;
  const collection = info.collection ? COLLECTIONS[info.collection] : null;
  const key = (item) => {
    switch (sort) {
      case 'filesize': return item.size;
      case 'order': return collection ? collection.indexOf(item.id) : item.col;
      case 'similarity': return item.sim;
      case 'id': return item.id;
      case 'newest':
      default: return item.added;
    }
  };
  return (a, b) => {
    const delta = key(a) - key(b);
    if (delta !== 0) return delta * dir;
    return a.id - b.id;
  };
}

// The images the fixture gallery shows, in order, for a query and parameters.
export function galleryItems(q, sortParam = '', orderParam = '') {
  const info = searchInfo(q);
  const resolved = resolveSort(q, sortParam, orderParam);
  let items = ITEMS.slice();
  if (info.folder) items = items.filter((item) => item.folders.includes(info.folder));
  if (info.tag) items = items.filter((item) => item.tags.includes(info.tag));
  if (info.collection) {
    const members = COLLECTIONS[info.collection] || [];
    items = items.filter((item) => members.includes(item.id));
  }
  return items.sort(compareBy(resolved.sort, resolved.order, info));
}

export function expectedIds(q, sortParam = '', orderParam = '') {
  return galleryItems(q, sortParam, orderParam).map((item) => item.id);
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderGallery(q, sortParam, orderParam) {
  const resolved = resolveSort(q, sortParam, orderParam);
  const items = galleryItems(q, sortParam, orderParam);
  const cards = items.map((item) => '<div class="thumb-card" data-id="' + item.id + '" data-added="' + item.added
    + '" data-size="' + item.size + '" data-col="' + item.col + '">'
    + '<a class="thumb-link" href="/images/' + item.id + '"><img class="thumb-img" src="/thumb/' + item.id
    + '.svg" alt="image ' + item.id + '" width="120" height="90"></a></div>').join('');

  const sorts = ['newest', 'filesize', 'order'];
  const labels = { newest: 'Date added', filesize: 'File size', order: 'Collection order', random: 'Random', similarity: 'Similarity', id: 'ID' };
  if (!sorts.includes(resolved.sort)) sorts.push(resolved.sort);
  const sortOptions = sorts.map((value) => '<option value="' + value + '"' + (value === resolved.sort ? ' selected' : '') + '>' + labels[value] + '</option>').join('');
  const orderOptions = '<option value="desc"' + (resolved.order === 'desc' ? ' selected' : '') + '>\u2193</option>'
    + '<option value="asc"' + (resolved.order === 'asc' ? ' selected' : '') + '>\u2191</option>';

  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Monbooru Default Sort fixture</title><style>'
    + 'body{margin:0;font:13px/1.45 system-ui,sans-serif;background:#16151a;color:#eee}'
    + '.layout{display:flex;gap:16px;padding:12px}aside{width:180px}main{flex:1;min-width:0}'
    + 'a{color:#e6a0ad}ul{list-style:none;margin:0;padding:0}li{margin:3px 0}'
    + '#search-form{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}'
    + '#search-input{flex:1;min-width:180px;padding:5px 8px}'
    + '.thumb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}'
    + '.thumb-card{background:#24222a;border:1px solid #45414a;padding:6px}'
    + '.thumb-img{display:block;width:100%;height:auto}'
    + '</style></head><body><div class="layout">'
    + '<aside id="sidebar"><h2>Browse</h2><ul>'
    + '<li><a class="folder-link" data-folder="alpha" href="/?q=folder%3Aalpha">alpha</a></li>'
    + '<li><a class="folder-link" data-folder="beta" href="/?q=folder%3Abeta">beta</a></li>'
    + '<li><a class="folder-link" data-folder="gamma" href="/?q=folder%3Agamma">gamma</a></li></ul>'
    + '<h2>Tags</h2><ul>'
    + '<li><a class="tag-link" href="/?q=tag%3Ared">red</a></li>'
    + '<li><a class="tag-link" href="/?q=tag%3Ablue">blue</a></li></ul>'
    + '<h2>Saved</h2><ul>'
    + '<li><a class="saved-search-link" href="/?q=tag%3Ared+sort%3Anewest">Red, newest first</a></li>'
    + '<li><a class="own-link" data-kind="collection" href="/?q=collection%3A7">Collection 7</a></li>'
    + '<li><a class="own-link" data-kind="similar" href="/?q=similar%3A3">Similar to 3</a></li>'
    + '<li><a id="hash-link" href="#sidebar">Jump to sidebar</a></li>'
    + '<li><a id="external-link" href="https://example.invalid/elsewhere">Elsewhere</a></li></ul></aside>'
    + '<main id="gallery-main"><form id="search-form" hx-get="/" hx-target="#gallery-grid" hx-push-url="true" hx-swap="innerHTML">'
    + '<input type="text" name="q" id="search-input" value="' + esc(q) + '" placeholder="Search" autocomplete="off">'
    + '<select id="search-sort" aria-label="Sort" autocomplete="off" onchange="applySortChange(this)">' + sortOptions + '</select>'
    + '<select id="search-order" aria-label="Sort direction" autocomplete="off" onchange="applySortChange(this)">' + orderOptions + '</select>'
    + '<button type="submit" id="search-submit">Search</button></form>'
    + '<div id="gallery-grid"><div class="thumb-grid" data-sort="' + resolved.sort + '" data-order="' + resolved.order + '">'
    + (cards || '<p class="no-results">No matches</p>') + '</div></div></main></div>'
    + '<script>' + PAGE_SCRIPT + '</script></body></html>';
}

// Mirrors the gallery-side helpers in Monbooru's main.js, reduced to the parts
// a sort pick and a search submit use, plus the HTMX swap events around them.
const PAGE_SCRIPT = `
var SORT_TERM = /^(sort:|order:((newest|filesize|order|random|similarity|id)([:_](asc|desc))?$|data:)|data:)/i;
function queryTerms(q) {
  var space = function (c) { return c === ' ' || c === '\\t'; };
  var skipQuoted = function (j) {
    for (j++; j < q.length && q[j] !== '"'; j++) if (q[j] === '\\\\') j++;
    return Math.min(j + 1, q.length);
  };
  var terms = [];
  for (var i = 0; i < q.length;) {
    if (space(q[i])) { i++; continue; }
    var j = i;
    while (q[j] === '-') j++;
    if (q[j] === '"') { j = skipQuoted(j); }
    else {
      for (; j < q.length && !space(q[j]); j++) {
        var opens = q[j] === ':' || (q[j] === '=' && q.slice(i, j).indexOf(':') > 0);
        if (opens && q[j + 1] === '"') { j = skipQuoted(j + 1); break; }
      }
    }
    terms.push(q.slice(i, j));
    i = j;
  }
  return terms;
}
function writeSortTerm(sort, order) {
  var si = document.getElementById('search-input');
  if (!si) return;
  var terms = queryTerms(si.value);
  var kept = terms.filter(function (t) { return !SORT_TERM.test(t); });
  var usual = sort === 'order' ? 'asc' : 'desc';
  if (sort === 'random') order = usual;
  if (sort !== 'newest' || order !== usual || kept.some(function (t) { return /^(similar|collection):/i.test(t); })) {
    kept.push('sort:' + sort + (order === usual ? '' : ':' + order));
  }
  si.value = kept.join(' ');
}
function applySortChange(changed) {
  var sortEl = document.getElementById('search-sort');
  var orderEl = document.getElementById('search-order');
  if (!sortEl || !orderEl) return false;
  if (changed === sortEl && sortEl.value === 'order') orderEl.value = 'asc';
  writeSortTerm(sortEl.value, orderEl.value);
  return submitSearch();
}
function submitSearch() {
  var form = document.getElementById('search-form');
  if (!form) return false;
  form.dispatchEvent(new Event('submit', { bubbles: true }));
  return true;
}
document.getElementById('search-form').addEventListener('submit', function (event) {
  event.preventDefault();
  var q = document.getElementById('search-input').value;
  fetch('/?q=' + encodeURIComponent(q), { headers: { 'HX-Request': 'true' } })
    .then(function (res) { return res.text().then(function (html) { return { url: res.url, html: html }; }); })
    .then(function (out) {
      var doc = new DOMParser().parseFromString(out.html, 'text/html');
      var incoming = doc.getElementById('gallery-grid');
      if (!incoming) return;
      document.getElementById('gallery-grid').innerHTML = incoming.innerHTML;
      history.pushState(null, '', out.url);
      document.dispatchEvent(new Event('htmx:afterSwap'));
      document.dispatchEvent(new Event('htmx:afterSettle'));
    });
});
window.addEventListener('popstate', function () {
  document.dispatchEvent(new Event('htmx:historyRestore'));
});
`;

function plainPage(title, body) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title></head>'
    + '<body><main>' + body + '</main></body></html>';
}

function staticFile(name, type) {
  return { body: readFileSync(path.join(SRC, name)), type };
}

export async function startFixtureServer() {
  const requests = [];
  let origin = '';

  const handler = (req, res) => {
    try {
      const url = new URL(req.url, origin || 'http://127.0.0.1');
      const send = (status, type, body, headers) => {
        res.writeHead(status, Object.assign({ 'content-type': type, 'cache-control': 'no-store' }, headers || {}));
        res.end(body);
      };

      if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }

      if (url.pathname === '/') {
        const q = url.searchParams.get('q') || '';
        const sortParam = (url.searchParams.get('sort') || '').trim();
        const orderParam = (url.searchParams.get('order') || '').trim();
        const isHx = String(req.headers['hx-request'] || '').toLowerCase() === 'true';
        requests.push({ url: req.url, q, sortParam, orderParam, hx: isHx });

        // GalleryHandler: a direct load with sort= / order= params that the
        // query has not already pinned is redirected to the query with a term,
        // unless the query already resolves to the same sort (withSort leaves
        // it alone, so params asking for the built-in default stay in the URL).
        if (!isHx && (sortParam || orderParam) && !querySort(q)) {
          const resolved = resolveSort(q, sortParam, orderParam);
          const moved = withSort(q, resolved);
          if (moved !== q) {
            const next = new URLSearchParams(url.searchParams);
            next.set('q', moved);
            next.delete('sort');
            next.delete('order');
            res.writeHead(303, { location: '/?' + next.toString(), 'cache-control': 'no-store' });
            res.end();
            return;
          }
        }
        send(200, 'text/html; charset=utf-8', renderGallery(q, sortParam, orderParam));
        return;
      }

      const imageMatch = /^\/images\/(\d+)$/.exec(url.pathname);
      if (imageMatch) {
        const id = imageMatch[1];
        send(200, 'text/html; charset=utf-8', plainPage('Image ' + id,
          '<h1>Image ' + esc(id) + '</h1><p class="detail-page">Detail page, not a gallery.</p><a href="/">Back to gallery</a>'));
        return;
      }
      if (url.pathname === '/tags') {
        send(200, 'text/html; charset=utf-8', plainPage('Tags', '<h1>Tags</h1><a href="/">Back to gallery</a>'));
        return;
      }
      if (url.pathname === '/__blank') {
        send(200, 'text/html; charset=utf-8', plainPage('Blank', '<p>blank</p>'));
        return;
      }
      const thumbMatch = /^\/thumb\/(\d+)\.svg$/.exec(url.pathname);
      if (thumbMatch) {
        const id = Number(thumbMatch[1]);
        send(200, 'image/svg+xml; charset=utf-8',
          '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90" viewBox="0 0 120 90">'
          + '<rect width="120" height="90" fill="#334155"/><text x="60" y="54" font-size="28" text-anchor="middle" fill="#fff">' + id + '</text></svg>');
        return;
      }

      // The popup's own files, served as if opened from the add-on's folder.
      if (url.pathname === '/popup.html') { const f = staticFile('popup.html', 'text/html; charset=utf-8'); send(200, f.type, f.body); return; }
      if (url.pathname === '/popup.css') { const f = staticFile('popup.css', 'text/css; charset=utf-8'); send(200, f.type, f.body); return; }
      if (url.pathname === '/popup.js') { const f = staticFile('popup.js', 'application/javascript; charset=utf-8'); send(200, f.type, f.body); return; }
      if (url.pathname === '/sort-pref.js') { const f = staticFile('sort-pref.js', 'application/javascript; charset=utf-8'); send(200, f.type, f.body); return; }

      send(404, 'text/plain; charset=utf-8', 'not found');
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(String(error && error.stack || error));
    }
  };

  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  return { server, origin, url: origin + '/', requests };
}
