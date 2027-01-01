import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const layout = require('../src/layout.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAYOUT_PATH = path.join(ROOT, 'src', 'layout.js');
const SCRIPT_PATH = path.join(ROOT, 'src', 'masonry.js');
const STYLE_PATH = path.join(ROOT, 'src', 'masonry.css');

function browserCandidates() {
  const fromEnv = [process.env.CHROME_PATH, process.env.EXTENSION_CHROME_PATH].filter(Boolean);
  if (process.platform === 'win32') {
    const bases = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    return fromEnv.concat(bases.flatMap((base) => [
      path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    ]));
  }
  if (process.platform === 'darwin') {
    return fromEnv.concat([
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ]);
  }
  return fromEnv.concat(['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']);
}

const BROWSER_PATH = browserCandidates().find((candidate) => existsSync(candidate)) || null;

// A small fixture that mirrors Monbooru's gallery contract: the native grid
// CSS, the thumbnail markup, the S/M/L buttons, hover preview swapping, and
// an innerHTML gallery swap like the HTMX pagination does.
const PAGE_1 = [
  [300, 200], [200, 300], [400, 130], [220, 330],
  [300, 300], [480, 180], [260, 340], [300, 170],
  [180, 320], [360, 240], [280, 280], [420, 160],
  [230, 310], [320, 190], [200, 300], [380, 210]
];
const PAGE_2 = [
  [300, 180], [190, 320], [450, 160], [250, 300],
  [320, 220], [210, 340], [360, 180], [280, 280], [200, 300]
];
// A taller page for the autoplay tests: five rows of cards, with animated
// clips near the top, one broken clip and three clips far below the fold.
const AUTO_CARDS = Array.from({ length: 25 }, () => [300, 200]);
const PAGES = {
  'auto': {
    cards: AUTO_CARDS, headers: {},
    hover: {
      0: '/thumb/480x130.svg?preview=1',
      1: '/thumb/240x360.svg?preview=2',
      2: '/thumb/missing.svg?preview=broken',
      22: '/thumb/600x400.svg?preview=4',
      23: '/thumb/300x450.svg?preview=5',
      24: '/thumb/450x300.svg?preview=6'
    },
    pager: { page: 1, total: 2, prev: null, next: '2' }
  },
  '1': { cards: PAGE_1, headers: {}, hover: { 0: '/thumb/480x130.svg?preview=1' }, pager: { page: 1, total: 2, prev: null, next: '2' } },
  '2': { cards: PAGE_2, headers: { 0: 'Yesterday', 4: 'Earlier' }, hover: {}, pager: { page: 2, total: 2, prev: '1', next: null } },
  'empty': { cards: [], headers: {}, hover: {}, empty: true, pager: null }
};

// Mirrors Monbooru's gallery_pager template: the #gallery-pager-top wrapper
// is always rendered, with the .pagination controls only on multi-page
// results (single-page and empty results leave the wrapper empty).
function renderPager(pager) {
  if (!pager) return '<div id="gallery-pager-top"></div>';
  let controls = '';
  if (pager.prev) controls += '<a href="#" data-load="' + pager.prev + '">Prev</a>';
  controls += '<button type="button" class="page-jump current" data-current="' + pager.page
    + '" data-total="' + pager.total + '" title="Go to page">Page ' + pager.page + ' / ' + pager.total + '</button>';
  if (pager.next) controls += '<a href="#" data-load="' + pager.next + '">Next</a>';
  return '<div id="gallery-pager-top"><div class="pagination pagination-top" role="navigation" aria-label="Pages">'
    + controls + '</div></div>';
}

function renderGrid(key) {
  const data = PAGES[key];
  if (!data) throw new Error('unknown page ' + key);
  let html = renderPager(data.pager);
  html += '<div class="thumb-grid fit-natural">';
  if (data.empty) html += '<div class="no-results mascot-empty"><strong>No images found.</strong><p>Try fewer tags.</p></div>';
  data.cards.forEach(([w, h], i) => {
    if (data.headers[i]) {
      html += '<div class="thumb-cluster-header" data-cluster-start="' + i + '">'
        + '<span class="thumb-cluster-rule"></span>'
        + '<span class="thumb-cluster-label">' + data.headers[i] + '</span>'
        + '<span class="thumb-cluster-rule"></span></div>';
    }
    const id = (key === '1' ? 1 : 101) + i;
    const hover = data.hover[i] ? ' data-hover="' + data.hover[i] + '"' : '';
    html += '<div class="thumb-card" data-id="' + id + '"' + hover + '>'
      + '<input type="checkbox" class="thumb-checkbox" name="ids" value="' + id + '" aria-label="Select image ' + id + '">'
      + '<a href="#image-' + id + '" class="thumb-link">'
      + '<img src="/thumb/' + w + 'x' + h + '.svg?id=' + id + '" alt="image ' + id + '" loading="lazy" class="thumb-img">'
      + '</a></div>';
  });
  html += '</div>';
  return html;
}

const FIXTURE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { background: #151416; color: #f0ece6; font: 13px/1.45 system-ui, sans-serif; }
  #gallery-header { padding: 12px 16px; border-bottom: 1px solid #333; }
  .gallery-status-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 16px; }
  .status-bar { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 12px; color: #aaa; }
  .view-prefs, .view-pref { display: inline-flex; align-items: center; gap: 6px; }
  .view-prefs { margin-left: auto; }
  .pref-ramp { display: inline-flex; gap: 1px; }
  .pref-ramp button { background: #2b282e; color: #ddd; border: 1px solid #45414a; padding: 2px 7px; cursor: pointer; font: inherit; }
  .pref-ramp button[aria-pressed="true"] { background: #9d2235; color: #fff; border-color: #9d2235; }
  #select-mode-btn { background: #2b282e; color: #ddd; border: 1px solid #45414a; padding: 4px 8px; flex: none; }
  #gallery-grid { padding: 0 16px 24px; }
  .pagination { display: flex; gap: 8px; align-items: center; justify-content: flex-end; margin-top: 16px; font-size: 13px; }
  .pagination a, .pagination span, .pagination button { padding: 4px 8px; border: 1px solid transparent; background: #2b282e; color: #ddd; line-height: 1.4; text-decoration: none; font: inherit; }
  .pagination button { cursor: pointer; }
  .pagination .current { background: #5a2430; }
  .pagination-top { margin-top: 0; margin-bottom: 12px; }
  .thumb-grid {
    --thumb-max: 180px;
    position: relative;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(clamp(140px, (100% - 16px) / 3, var(--thumb-max)), 1fr));
    gap: 8px;
  }
  .thumb-grid.thumb-sm { --thumb-max: 140px; }
  .thumb-grid.thumb-lg { --thumb-max: 260px; }
  .thumb-card { position: relative; background: #222026; border: 1px solid #45414a; overflow: hidden; cursor: pointer; }
  .thumb-card:hover { border-color: #9d2235; box-shadow: 0 0 0 3px rgb(157 34 53 / 30%); }
  .thumb-card a { display: block; }
  .thumb-img { width: 100%; aspect-ratio: 1; object-fit: cover; display: block; background: #111; }
  .thumb-grid.fit-natural .thumb-img { object-fit: contain; }
  .thumb-checkbox { position: absolute; top: 4px; left: 4px; z-index: 3; opacity: 0; }
  .thumb-card:hover .thumb-checkbox { opacity: 1; }
  .thumb-cluster-header { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; padding: 6px 4px 2px; color: #aaa; font-size: 12px; }
  .thumb-cluster-rule { flex: 1; height: 0; border-top: 1px dashed #555; }
  .thumb-cluster-label { white-space: nowrap; }
  .no-results { padding: 28px 8px; background: #211e24; border: 1px dashed #45414a; text-align: center; }
  .no-results p { margin: 4px 0 0; color: #aaa; }
  @media (max-width: 600px) {
    .gallery-status-row { flex-wrap: wrap; row-gap: 8px; }
    #gallery-status { display: contents; }
    #select-mode-btn { margin-left: auto; }
    .view-prefs { order: 1; flex-basis: 100%; margin-left: 0; display: grid; grid-template-columns: auto auto; justify-content: start; gap: 6px 10px; }
    .view-pref { display: contents; }
  }
`;

const FIXTURE_JS = `
  function setThumbSize(size) {
    var grid = document.querySelector('.thumb-grid');
    if (grid) {
      grid.classList.toggle('thumb-sm', size === 's');
      grid.classList.toggle('thumb-lg', size === 'l');
    }
    document.querySelectorAll('#thumb-size-ramp button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.thumb === size));
    });
  }
  function setPageSize() {}
  async function loadGallery(page) {
    var response = await fetch('/partial?page=' + encodeURIComponent(page));
    document.getElementById('gallery-grid').innerHTML = await response.text();
  }
  // Delegated like Monbooru's own pagination links, so moving the pager out of
  // the grid and swapping the grid keeps the links working.
  document.addEventListener('click', function (e) {
    var link = e.target.closest('#gallery-pager-top a[data-load]');
    if (!link) return;
    e.preventDefault();
    loadGallery(link.dataset.load);
  });
  // Same swap Monbooru's monbooru.js performs for cards with a hover preview.
  document.addEventListener('mouseover', function (e) {
    var card = e.target.closest('.thumb-card');
    if (!card) return;
    var img = card.querySelector('.thumb-img');
    var hoverSrc = card.dataset.hover;
    if (!img || !hoverSrc || img.dataset.hovering) return;
    img.dataset.orig = img.src;
    img.dataset.hovering = '1';
    img.src = hoverSrc;
  });
  document.addEventListener('mouseout', function (e) {
    var card = e.target.closest('.thumb-card');
    if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
    var img = card.querySelector('.thumb-img');
    if (!img || !img.dataset.orig) return;
    img.src = img.dataset.orig;
    delete img.dataset.orig;
    delete img.dataset.hovering;
  });
`;

function fixturePage() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Monbooru Tweaks fixture</title><style>' + FIXTURE_CSS + '</style></head><body>'
    + '<header id="gallery-header">Monbooru Tweaks fixture</header>'
    + '<div class="gallery-status-row"><div id="gallery-status" class="status-bar">'
    + '<span id="result-count">16 matches</span>'
    + '<span class="view-prefs">'
    + '<span class="view-pref">Per page <span id="page-size-ramp" class="pref-ramp" role="group" aria-label="Results per page">'
    + '<button type="button" data-page-size="20" aria-pressed="false" onclick="setPageSize(20)">20</button>'
    + '<button type="button" data-page-size="40" aria-pressed="true" onclick="setPageSize(40)">40</button>'
    + '</span></span>'
    + '<span class="view-pref">Thumbs <span id="thumb-size-ramp" class="pref-ramp" role="group" aria-label="Thumbnail size">'
    + '<button type="button" data-thumb="s" aria-pressed="false" title="Small thumbnails" onclick="setThumbSize(\'s\')">S</button>'
    + '<button type="button" data-thumb="m" aria-pressed="true" title="Medium thumbnails" onclick="setThumbSize(\'m\')">M</button>'
    + '<button type="button" data-thumb="l" aria-pressed="false" title="Large thumbnails" onclick="setThumbSize(\'l\')">L</button>'
    + '</span></span>'
    + '</span></div><button type="button" id="select-mode-btn">Select mode</button></div>'
    + '<div id="gallery-grid">' + renderGrid('1') + '</div>'
    + '<script>' + FIXTURE_JS + '</script></body></html>';
}

function startFixtureServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fixturePage());
      return;
    }
    if (url.pathname === '/partial') {
      const key = url.searchParams.get('page');
      if (!PAGES[key]) { res.writeHead(404); res.end('unknown page'); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(renderGrid(key));
      return;
    }
    const match = /^\/thumb\/(\d+)x(\d+)\.svg$/.exec(url.pathname);
    if (match) {
      const w = Number(match[1]);
      const h = Number(match[2]);
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">'
        + '<rect width="100%" height="100%" fill="#334155"/>'
        + '<rect x="' + (w * 0.08) + '" y="' + (h * 0.08) + '" width="' + (w * 0.84) + '" height="' + (h * 0.84) + '" rx="12" fill="#e2b06b"/>'
        + '<text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" '
        + 'font-size="' + (Math.min(w, h) * 0.16) + '" fill="#1f2937">' + w + ' x ' + h + '</text></svg>');
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/' });
    });
  });
}

async function injectAddon(page) {
  await page.addStyleTag({ path: STYLE_PATH });
  await page.addScriptTag({ path: LAYOUT_PATH });
  await page.addScriptTag({ path: SCRIPT_PATH });
}

async function waitForMasonry(page) {
  await page.waitForFunction(() => {
    const grid = document.querySelector('.thumb-grid');
    if (!grid || !grid.classList.contains('monbooru-masonry-ready')) return false;
    const images = Array.from(grid.querySelectorAll('img.thumb-img'));
    return images.every((img) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  }, null, { timeout: 10000 });
  await page.waitForTimeout(200);
}

async function waitForControls(page) {
  await page.waitForFunction(() => !!document.querySelector('[data-monbooru-masonry-control] button[data-masonry-layout="masonry"]'), null, { timeout: 10000 });
}

function measure(page) {
  return page.evaluate(() => {
    const grid = document.querySelector('.thumb-grid');
    if (!grid) return { missing: true };
    const gr = grid.getBoundingClientRect();
    const cs = getComputedStyle(grid);
    const items = Array.from(grid.children)
      .filter((el) => el.classList.contains('thumb-card') || el.classList.contains('thumb-cluster-header') || el.classList.contains('no-results'))
      .map((el, index) => {
        const r = el.getBoundingClientRect();
        const img = el.querySelector('img.thumb-img');
        const ir = img ? img.getBoundingClientRect() : null;
        const ics = img ? getComputedStyle(img) : null;
        return {
          index,
          kind: el.classList.contains('thumb-card') ? 'card' : el.classList.contains('thumb-cluster-header') ? 'header' : 'empty',
          x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom,
          hidden: el.hidden,
          style: { left: el.style.left, top: el.style.top, width: el.style.width },
          img: img ? {
            x: ir.x, y: ir.y, w: ir.width, h: ir.height, nw: img.naturalWidth, nh: img.naturalHeight,
            loading: img.getAttribute('loading'), styleAspect: img.style.aspectRatio, fit: ics.objectFit,
            computedAspect: ics.aspectRatio, styleWidth: img.style.width, styleHeight: img.style.height,
            hovering: img.dataset.hovering || ''
          } : null
        };
      });
    const shown = items.filter((item) => !item.hidden);
    const overlaps = [];
    for (let a = 0; a < shown.length; a++) {
      for (let b = a + 1; b < shown.length; b++) {
        const p = shown[a];
        const q = shown[b];
        if (p.x < q.right - 0.75 && q.x < p.right - 0.75 && p.y < q.bottom - 0.75 && q.y < p.bottom - 0.75) {
          overlaps.push([p.index, q.index]);
        }
      }
    }
    return {
      gridClass: grid.className,
      gridX: gr.x, gridY: gr.y, gridW: gr.width, gridH: gr.height, gridRight: gr.right, gridBottom: gr.bottom,
      inlineHeight: grid.style.height,
      innerWidth: grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      gap: parseFloat(cs.columnGap) || 8,
      thumbMax: parseFloat(cs.getPropertyValue('--thumb-max')) || 180,
      items, overlaps,
      controls: document.querySelectorAll('[data-monbooru-masonry-control]').length,
      viewPrefs: document.querySelectorAll('.view-prefs').length,
      pressed: Array.from(document.querySelectorAll('[data-monbooru-masonry-control] button')).map((b) => b.getAttribute('data-masonry-layout') + ':' + b.getAttribute('aria-pressed')),
      controlInsidePrefs: !!document.querySelector('.view-prefs > [data-monbooru-masonry-control]'),
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth
    };
  });
}

async function assertMasonry(page, label) {
  const m = await measure(page);
  assert.ok(!m.missing, label + ': gallery grid exists');
  assert.match(m.gridClass, /(^|\s)monbooru-masonry-grid(\s|$)/, label + ': masonry class present');
  assert.match(m.gridClass, /(^|\s)monbooru-masonry-ready(\s|$)/, label + ': layout is marked ready');
  assert.deepEqual(m.overlaps, [], label + ': no cards or headers overlap');

  const geo = layout.geometry(m.innerWidth, m.thumbMax, m.gap);
  const cards = m.items.filter((item) => item.kind === 'card');
  const fulls = m.items.filter((item) => item.kind !== 'card');
  if (cards.length) {
    const columns = new Set(cards.map((card) => Math.round(card.x * 10) / 10));
    assert.equal(columns.size, geo.columns, label + ': column count matches the native auto-fill rule');
    assert.equal(columns.size, layout.columnCount(m.innerWidth, m.thumbMax, m.gap), label + ': layout module agrees');
  }

  for (const card of cards) {
    assert.ok(Math.abs(card.w - geo.columnWidth) <= 0.75, label + ': card width is the shared column width');
    assert.ok(card.x >= m.gridX - 0.75 && card.right <= m.gridRight + 0.75, label + ': card is horizontally inside the grid');
    assert.ok(card.y >= m.gridY - 0.75 && card.bottom <= m.gridBottom + 0.75, label + ': card is vertically inside the grid');
    assert.ok(card.img, label + ': card has a thumbnail image');
    assert.equal(card.img.loading, 'eager', label + ': thumbnail is forced eager');
    assert.equal(card.img.fit, 'contain', label + ': thumbnail uses object-fit contain');
    assert.ok(card.img.w > 0 && card.img.h > 0, label + ': thumbnail has a real box');
    assert.ok(card.img.x >= card.x - 0.75 && card.img.y >= card.y - 0.75
      && card.img.x + card.img.w <= card.right + 0.75 && card.img.y + card.img.h <= card.bottom + 0.75,
    label + ': thumbnail is not cropped by the card box');
    const rendered = card.img.w / card.img.h;
    // During a hover preview the image source is the animation, but the card
    // must keep the original still ratio that was pinned when it loaded.
    const pinned = card.img.styleAspect.split('/').map(Number);
    const usesPinned = card.img.hovering && pinned.length === 2 && pinned[0] > 0 && pinned[1] > 0;
    const source = usesPinned ? pinned[0] / pinned[1] : card.img.nw / card.img.nh;
    assert.ok(Math.abs(rendered - source) <= 0.01, label + ': image keeps ' + (usesPinned ? 'pinned ' + card.img.styleAspect : card.img.nw + 'x' + card.img.nh) + ' ratio (got ' + rendered.toFixed(4) + ' vs ' + source.toFixed(4) + ')');
    assert.ok(card.img.styleAspect.includes('/'), label + ': loaded ratio is pinned inline');
  }

  for (const item of fulls) {
    assert.ok(Math.abs(item.w - m.innerWidth) <= 0.75, label + ': full-width item spans the grid');
    assert.ok(item.x >= m.gridX - 0.75 && item.right <= m.gridRight + 0.75, label + ': full-width item is inside the grid');
  }

  if (m.items.length) {
    const lowest = Math.max(...m.items.map((item) => item.bottom));
    assert.ok(Math.abs(m.gridBottom - lowest) <= 1.5, label + ': grid height hugs the lowest card');
    assert.ok(Math.abs(parseFloat(m.inlineHeight) - m.gridH) <= 1.5, label + ': inline grid height matches its box');
  }

  assert.equal(m.controls, 1, label + ': exactly one View control');
  assert.equal(m.viewPrefs, 1, label + ': native view-prefs remains');
  assert.equal(m.controlInsidePrefs, true, label + ': View control sits in the native view-prefs group');
  assert.deepEqual(m.pressed, ['grid:false', 'masonry:true'], label + ': Masonry is the pressed choice');
  assert.ok(m.scrollWidth <= m.viewportWidth + 1, label + ': no horizontal page overflow');
  return { ...m, geo, cards, fulls };
}

function assertNativeGrid(m, label) {
  assert.doesNotMatch(m.gridClass, /monbooru-masonry/, label + ': masonry classes removed');
  assert.equal(m.inlineHeight, '', label + ': inline grid height removed');
  for (const item of m.items) {
    assert.deepEqual(item.style, { left: '', top: '', width: '' }, label + ': inline placement removed from card ' + item.index);
    if (item.img) {
      assert.equal(item.img.loading, 'lazy', label + ': native loading attribute restored');
      assert.equal(item.img.styleAspect, '', label + ': inline aspect ratio restored');
      assert.equal(item.img.styleWidth, '', label + ': image inline width is native');
      assert.equal(item.img.styleHeight, '', label + ': image inline height is native');
    }
  }
  for (const card of m.items.filter((item) => item.kind === 'card')) {
    assert.ok(Math.abs(card.h - card.w) <= 1.0, label + ': native cards are square again');
    assert.ok(Math.abs((card.img.w / card.img.h) - 1) <= 0.02, label + ': native thumbnail box is square again');
    assert.equal(card.img.fit, 'contain', label + ': native fit-natural still uses contain');
  }
  assert.deepEqual(m.pressed, ['grid:true', 'masonry:false'], label + ': Grid is the pressed choice');
  assert.equal(m.controls, 1, label + ': View control stays available in Grid');
}

// Reads the gallery top pager's placement, its compact sizing and the
// divider the add-on draws between it and the Tweaks gear.
async function pagerInfo(page) {
  return page.evaluate(() => {
    const row = document.querySelector('.gallery-status-row');
    const settings = row ? row.querySelector(':scope > [data-monbooru-tweaks-settings]') : null;
    const select = row ? row.querySelector('#select-mode-btn') : null;
    const viewPrefs = row ? row.querySelector('.view-prefs') : null;
    const grid = document.getElementById('gallery-grid');
    const all = Array.from(document.querySelectorAll('#gallery-pager-top'));
    const rowPagers = row ? Array.from(row.children).filter((el) => el.id === 'gallery-pager-top') : [];
    const gridPagers = grid ? Array.from(grid.children).filter((el) => el.id === 'gallery-pager-top') : [];
    const rowPager = rowPagers[0] || null;
    const rowPagination = rowPager ? rowPager.querySelector('.pagination') : null;
    const before = rowPager ? getComputedStyle(rowPager, '::before') : null;
    const pcs = rowPagination ? getComputedStyle(rowPagination) : null;
    const firstControl = rowPagination ? rowPagination.querySelector('a, button') : null;
    const ccs = firstControl ? getComputedStyle(firstControl) : null;
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const overlap = (a, b) => !!a && !!b
      && a.left < b.right - 0.5 && b.left < a.right - 0.5
      && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const textOf = (pager) => {
      const nav = pager && pager.querySelector('.pagination');
      if (!nav) return '';
      return Array.from(nav.children)
        .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' ');
    };
    const pagerBox = box(rowPager);
    const settingsBox = box(settings);
    const selectBox = box(select);
    const viewPrefsBox = box(viewPrefs);
    return {
      total: all.length,
      rowCount: rowPagers.length,
      gridCount: gridPagers.length,
      controls: all.filter((el) => !!el.querySelector('.pagination')).length,
      marked: all.filter((el) => el.classList.contains('mtm-gallery-pager')).length,
      text: textOf(all[0] || null),
      rowText: textOf(rowPager),
      hasRowPager: !!rowPager,
      afterSettings: !!(rowPager && settings && rowPager.previousElementSibling === settings),
      afterSelect: !!(rowPager && select && (select.compareDocumentPosition(rowPager) & Node.DOCUMENT_POSITION_FOLLOWING)),
      hasClass: !!(rowPager && rowPager.classList.contains('mtm-gallery-pager')),
      hasPagination: !!rowPagination,
      row: box(row),
      pager: pagerBox,
      settings: settingsBox,
      select: selectBox,
      viewPrefs: viewPrefsBox,
      pagination: box(rowPagination),
      control: box(firstControl),
      paginationMarginTop: pcs ? pcs.marginTop : null,
      paginationMarginBottom: pcs ? pcs.marginBottom : null,
      order: rowPager ? getComputedStyle(rowPager).order : null,
      controlHeight: ccs ? ccs.height : null,
      overlapSelect: overlap(pagerBox, selectBox),
      overlapSettings: overlap(pagerBox, settingsBox),
      divider: rowPager ? {
        content: before.content,
        display: before.display,
        width: before.width,
        height: before.height,
        background: before.backgroundColor
      } : null,
      viewportWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth
    };
  });
}

function assertPagerBesideGear(p, label) {
  assert.equal(p.rowCount, 1, label + ': exactly one top pager in the status row');
  assert.equal(p.gridCount, 0, label + ': no top pager remains inside the gallery grid');
  assert.equal(p.controls, 1, label + ': the row pager has one pagination control group');
  assert.equal(p.marked, 1, label + ': the row pager carries the add-on placement class');
  assert.equal(p.afterSettings, true, label + ': the pager sits immediately after the Tweaks gear');
  assert.equal(p.afterSelect, true, label + ': the pager sits after Select mode');
  assert.equal(p.hasPagination, true, label + ': pagination controls are present');
  assert.ok(p.pager.left >= p.settings.right - 0.5, label + ': pager starts clear of the gear (pager=' + p.pager.left + ', gear=' + p.settings.right + ')');
  assert.equal(p.overlapSettings, false, label + ': pager does not overlap the gear');
  assert.equal(p.overlapSelect, false, label + ': pager does not overlap Select mode');
  assert.ok(p.pager.top >= p.row.top - 0.5 && p.pager.bottom <= p.row.bottom + 0.5, label + ': pager stays inside the status row');
  assert.equal(p.paginationMarginTop, '0px', label + ': pager keeps no top margin');
  assert.equal(p.paginationMarginBottom, '0px', label + ': pager drops its old bottom margin');
  assert.ok(p.pagination.height <= 20.5, label + ': pager is compact beside the gear (height=' + p.pagination.height + ')');
  assert.ok(p.controlHeight === '20px', label + ': pager controls match the 20px status-row controls');
  assert.ok(p.pager.right <= p.viewportWidth + 0.5, label + ': pager stays inside the viewport');
  assert.ok(p.scrollWidth <= p.viewportWidth + 1, label + ': pager does not cause horizontal overflow');
  assert.notEqual(p.divider.content, 'none', label + ': divider is drawn');
  assert.notEqual(p.divider.display, 'none', label + ': divider is not hidden');
  assert.equal(p.divider.width, '1px', label + ': divider is a thin rule');
  assert.equal(p.divider.height, '16px', label + ': divider is a short rule');
  assert.notEqual(p.divider.background, 'rgba(0, 0, 0, 0)', label + ': divider has a subtle border colour');
}

test('Monbooru Tweaks behaves like Monbooru in a real browser', { skip: BROWSER_PATH ? false : 'No Chrome/Edge found; set CHROME_PATH to run browser tests' }, async (t) => {
  const fixture = await startFixtureServer();
  const browser = await chromium.launch({ executablePath: BROWSER_PATH, headless: true });
  const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()); });

  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => fixture.server.close(resolve));
  });

  await page.goto(fixture.url, { waitUntil: 'load' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('img.thumb-img')).every((img) => img.complete && img.naturalWidth > 0));

  await t.test('starts as the native square grid before the add-on is active', async () => {
    const native = await page.evaluate(() => {
      const grid = document.querySelector('.thumb-grid');
      const card = grid.querySelector('.thumb-card');
      const img = card.querySelector('.thumb-img');
      const cr = card.getBoundingClientRect();
      const ir = img.getBoundingClientRect();
      return { cards: grid.querySelectorAll('.thumb-card').length, cardW: cr.width, cardH: cr.height, imgW: ir.width, imgH: ir.height, cols: getComputedStyle(grid).gridTemplateColumns.split(' ').length, control: document.querySelectorAll('[data-monbooru-masonry-control]').length };
    });
    assert.equal(native.cards, 16);
    assert.equal(native.cols, 5);
    assert.ok(Math.abs(native.cardW - native.cardH) <= 1.0, 'native cards are square');
    assert.ok(Math.abs(native.imgW - native.imgH) <= 1.0, 'native thumbnail box is square');
    assert.equal(native.control, 0);
  });

  await injectAddon(page);
  await waitForMasonry(page);

  await t.test('moves the gallery page count beside the Tweaks gear and keeps it working across page swaps', async () => {
    const p1 = await pagerInfo(page);
    assert.equal(p1.total, 1, 'the page has one top pager');
    assert.equal(p1.rowText, 'Page 1 / 2 Next', 'the status-row pager shows the current page and Next');
    assertPagerBesideGear(p1, 'page 1');

    // The leftmost status-row pieces keep their order: Select mode, gear, pager.
    assert.ok(p1.select.right <= p1.settings.left + 0.5, 'the gear still sits after Select mode');
    assert.ok(p1.settings.right <= p1.pager.left + 0.5, 'the pager sits after the gear');

    await page.locator('.mtm-gallery-pager .pagination a[data-load="2"]').click();
    await page.waitForFunction(() => {
      const pager = document.querySelector('.gallery-status-row > #gallery-pager-top');
      const grid = document.querySelector('.thumb-grid');
      const first = grid && grid.querySelector('.thumb-card');
      return pager && /Page 2 \/ 2/.test(pager.textContent)
        && grid.classList.contains('monbooru-masonry-ready') && first && first.dataset.id === '101';
    });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('img.thumb-img')).every((img) => img.complete && img.naturalWidth > 0));
    await page.waitForTimeout(300);
    const p2 = await pagerInfo(page);
    assert.match(p2.rowText, /Page 2 \/ 2/, 'clicking Next updates the moved pager to page 2');
    assert.match(p2.rowText, /Prev/, 'page 2 offers Prev');
    assert.doesNotMatch(p2.rowText, /Next/, 'page 2 has no Next link');
    assertPagerBesideGear(p2, 'page 2');
    await assertMasonry(page, 'pager Next page 2');

    await page.locator('.mtm-gallery-pager .pagination a[data-load="1"]').click();
    await page.waitForFunction(() => {
      const pager = document.querySelector('.gallery-status-row > #gallery-pager-top');
      const grid = document.querySelector('.thumb-grid');
      const first = grid && grid.querySelector('.thumb-card');
      return pager && /Page 1 \/ 2/.test(pager.textContent)
        && grid.classList.contains('monbooru-masonry-ready') && first && first.dataset.id === '1';
    });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('img.thumb-img')).every((img) => img.complete && img.naturalWidth > 0));
    await page.waitForTimeout(300);
    const back = await pagerInfo(page);
    assert.equal(back.rowText, 'Page 1 / 2 Next', 'clicking Prev returns the pager to page 1');
    assertPagerBesideGear(back, 'back to page 1');
    await assertMasonry(page, 'pager Prev back to page 1');

    // Monbooru's lazy count response out-of-band swaps #gallery-pager-top in
    // place. The replacement arrives without the placement class and must be
    // adopted where it landed, still directly after the gear.
    await page.evaluate(() => {
      const old = document.querySelector('.gallery-status-row > #gallery-pager-top');
      const replacement = document.createElement('div');
      replacement.id = 'gallery-pager-top';
      replacement.innerHTML = '<div class="pagination pagination-top" role="navigation" aria-label="Pages">'
        + '<button type="button" class="page-jump current" data-current="1" data-total="2">Page 1 / 2</button>'
        + '<a href="#" data-load="2">Next</a></div>';
      old.replaceWith(replacement);
    });
    await page.waitForFunction(() => {
      const pager = document.querySelector('.gallery-status-row > #gallery-pager-top');
      return pager && pager.classList.contains('mtm-gallery-pager') && !!pager.querySelector('.pagination');
    });
    await page.waitForTimeout(150);
    const oob = await pagerInfo(page);
    assert.equal(oob.rowText, 'Page 1 / 2 Next', 'the out-of-band pager keeps its page text');
    assertPagerBesideGear(oob, 'lazy-count out-of-band replacement');
  });

  await t.test('lays out uncropped cards in the shortest column at desktop width', async () => {
    const m = await assertMasonry(page, 'desktop');
    assert.equal(m.cards.length, 16);
    assert.equal(m.cards.length, m.items.length);
    assert.equal(m.geo.columns, 5);
    // First five cards fill the first row left to right from the same top.
    const firstRow = m.items.slice(0, 5);
    for (let i = 0; i < firstRow.length; i++) {
      assert.ok(Math.abs(firstRow[i].y - firstRow[0].y) <= 0.75, 'first row card ' + i + ' starts at the top');
      if (i > 0) assert.ok(firstRow[i].x > firstRow[i - 1].x + 10, 'first row fills left to right');
    }
    const heights = m.cards.map((card) => Math.round(card.h * 10) / 10);
    assert.ok(new Set(heights).size >= 5, 'portrait, square and landscape cards keep different heights');
    // The 200x300 portrait is taller than the 400x130 landscape at equal width.
    assert.ok(m.cards[1].h > m.cards[2].h + 50, 'portrait card is taller than the panoramic card');
  });

  await t.test('adds XL and relayouts for S, M, L and XL thumbnails without overlaps', async () => {
    const thumbPressed = () => page.evaluate(() => Array.from(document.querySelectorAll('#thumb-size-ramp button'))
      .map((b) => b.getAttribute('data-thumb') + ':' + b.getAttribute('aria-pressed')));
    const expectPressed = (size) => ['s', 'm', 'l', 'xl'].map((name) => name + ':' + String(name === size));

    assert.deepEqual(await thumbPressed(), ['s:false', 'm:true', 'l:false', 'xl:false'], 'XL starts unpressed beside native S / M / L');
    assert.equal(await page.locator('#thumb-size-ramp button').count(), 4, 'the native Thumbs ramp gains one XL button');
    assert.equal(await page.locator('#thumb-size-ramp button[data-thumb="xl"]').textContent(), 'XL');

    let previous = 5;
    for (const [size, thumbMax, expectedColumns] of [['s', 140, 6], ['l', 260, 3], ['m', 180, 5], ['xl', 360, 3]]) {
      await page.click('#thumb-size-ramp button[data-thumb="' + size + '"]');
      await page.waitForFunction((expected) => {
        const grid = document.querySelector('.thumb-grid');
        return grid && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === expected;
      }, thumbMax);
      await page.waitForTimeout(250);
      const m = await assertMasonry(page, 'thumbs ' + size.toUpperCase());
      assert.equal(m.thumbMax, thumbMax, 'thumb max is ' + thumbMax);
      assert.equal(m.geo.columns, expectedColumns, 'expected ' + expectedColumns + ' columns for ' + size.toUpperCase());
      assert.notEqual(m.geo.columns, previous, 'column count changes with thumb size');
      assert.deepEqual(await thumbPressed(), expectPressed(size), size.toUpperCase() + ' is the only pressed choice');
      assert.equal(await page.evaluate(() => localStorage.getItem('monbooru-masonry.thumb-size')), size, size.toUpperCase() + ' is saved');
      if (size === 'xl') {
        assert.match(m.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'XL class is on the grid');
        assert.equal(m.items.filter((item) => item.kind === 'card').length, 16, 'all cards remain in the XL layout');
      }
      previous = m.geo.columns;
    }

    // Choosing a native size clears the XL class and XL's pressed state.
    await page.click('#thumb-size-ramp button[data-thumb="l"]');
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.thumb-grid')).getPropertyValue('--thumb-max')) === 260);
    await page.waitForTimeout(250);
    const cleared = await assertMasonry(page, 'thumbs L after XL');
    assert.doesNotMatch(cleared.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'XL class is removed by a native Thumbs click');
    assert.deepEqual(await thumbPressed(), expectPressed('l'), 'L is pressed and XL is not');
    assert.equal(await page.evaluate(() => localStorage.getItem('monbooru-masonry.thumb-size')), 'l', 'native L replaces the saved XL choice');

    // At a wider desktop width, L fits four columns while XL keeps three
    // wider cards. At 1000px both happen to use three equal columns.
    await page.setViewportSize({ width: 1300, height: 900 });
    await page.waitForTimeout(350);
    const wideL = await assertMasonry(page, 'thumbs L at 1300px');
    assert.equal(wideL.geo.columns, 4, 'L fits four columns at 1300px');

    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.thumb-grid')).getPropertyValue('--thumb-max')) === 360);
    await page.waitForTimeout(350);
    const wideXl = await assertMasonry(page, 'thumbs XL at 1300px');
    assert.equal(wideXl.geo.columns, 3, 'XL uses three columns at 1300px');
    assert.ok(wideXl.geo.columnWidth > wideL.geo.columnWidth + 30, 'XL makes each card wider than L at 1300px');
    assert.deepEqual(await thumbPressed(), expectPressed('xl'));

    // Put the viewport and XL back for the following tests and the Grid
    // persistence check.
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.waitForTimeout(350);
    const backToXl = await assertMasonry(page, 'back to XL at 1000px');
    assert.equal(backToXl.geo.columns, 3, 'XL uses three columns at 1000px');
    assert.deepEqual(await thumbPressed(), expectPressed('xl'));
  });

  await t.test('keeps the card box fixed when Monbooru swaps in a differently shaped hover preview', async () => {
    // Autoplay plays the hover clip by default, so turn it off first: this
    // test is about Monbooru's own hover swap on the still thumbnail.
    await page.evaluate(() => {
      localStorage.setItem('monbooru-tweaks.autoplay', '0');
      window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.autoplay', newValue: '0' }));
    });
    await page.waitForFunction(() => {
      const card = document.querySelector('.thumb-card[data-hover]');
      const img = card && card.querySelector('.thumb-img');
      return !!(img && img.complete && img.naturalWidth === 300 && img.naturalHeight === 200 && !card.classList.contains('mtm-autoplay'));
    });
    await page.waitForTimeout(200);
    const card = page.locator('.thumb-card[data-hover]').first();
    const before = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const img = el.querySelector('.thumb-img');
      return { y: r.y, h: r.height, w: r.width, src: img.getAttribute('src'), aspect: img.style.aspectRatio };
    });
    assert.match(before.src, /300x200/);
    await card.hover();
    await page.waitForFunction(() => {
      const img = document.querySelector('.thumb-card[data-hover] .thumb-img');
      return img && img.dataset.hovering && img.complete && img.naturalWidth === 480 && img.naturalHeight === 130;
    });
    await page.waitForTimeout(200);
    const during = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const img = el.querySelector('.thumb-img');
      return { y: r.y, h: r.height, w: r.width, src: img.getAttribute('src'), aspect: img.style.aspectRatio, hovering: img.dataset.hovering || '', nw: img.naturalWidth, nh: img.naturalHeight };
    });
    assert.equal(during.hovering, '1', 'hover preview is active');
    assert.match(during.src, /480x130/);
    assert.ok(Math.abs(during.h - before.h) <= 0.75, 'card height did not change on hover');
    assert.ok(Math.abs(during.y - before.y) <= 0.75, 'card position did not change on hover');
    assert.equal(during.aspect, before.aspect, 'original aspect ratio stays pinned during hover');
    await assertMasonry(page, 'hover preview');

    await page.mouse.move(200, 20);
    await page.waitForFunction(() => {
      const img = document.querySelector('.thumb-card[data-hover] .thumb-img');
      return img && !img.dataset.hovering && img.complete && img.naturalWidth === 300 && img.naturalHeight === 200;
    });
    await page.waitForTimeout(200);
    const after = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { y: r.y, h: r.height, w: r.width };
    });
    assert.ok(Math.abs(after.h - before.h) <= 0.75, 'card height returns to the original');
    assert.ok(Math.abs(after.y - before.y) <= 0.75, 'card position returns to the original');
    await assertMasonry(page, 'after hover preview');

    // Put autoplay back on through its fallback key and storage event.
    await page.evaluate(() => {
      localStorage.removeItem('monbooru-tweaks.autoplay');
      window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.autoplay' }));
    });
    await page.waitForFunction(() => {
      const img = document.querySelector('.thumb-card[data-hover] .thumb-img');
      return !!(img && img.src.indexOf('480x130') >= 0 && img.complete && img.naturalWidth === 480);
    });
  });

  await t.test('follows a narrow phone viewport and wraps the View control cleanly', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(350);
    const m = await assertMasonry(page, 'phone');
    assert.equal(m.geo.columns, 2, 'phone uses two columns');
    assert.ok(m.scrollWidth <= 390, 'phone page does not scroll horizontally');
    const controlVisible = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('[data-monbooru-masonry-control] button'));
      return buttons.every((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 20 && r.height > 10 && r.right <= window.innerWidth + 1 && r.left >= -1;
      });
    });
    assert.equal(controlVisible, true, 'Grid and Masonry buttons stay on screen on a phone');
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.waitForTimeout(350);
    const restored = await assertMasonry(page, 'desktop restored');
    assert.equal(restored.thumbMax, 360, 'XL stays selected on desktop');
    assert.equal(restored.geo.columns, 3, 'desktop restored keeps the three XL columns');
  });

  await t.test('Grid restores the native gallery and persists across a reload', async () => {
    const thumbPressed = () => page.evaluate(() => Array.from(document.querySelectorAll('#thumb-size-ramp button'))
      .map((b) => b.getAttribute('data-thumb') + ':' + b.getAttribute('aria-pressed')));

    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="grid"]');
    await page.waitForTimeout(250);
    const gridAtXl = await measure(page);
    assertNativeGrid(gridAtXl, 'toggled Grid');
    assert.equal(gridAtXl.thumbMax, 360, 'XL stays selected when switching to Grid');
    assert.match(gridAtXl.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'the XL class is not a masonry-only class');
    assert.equal(await page.evaluate(() => window.localStorage.getItem('monbooru-masonry.enabled')), '0');
    assert.equal(await page.evaluate(() => window.localStorage.getItem('monbooru-masonry.thumb-size')), 'xl');
    const gridPager = await pagerInfo(page);
    assertPagerBesideGear(gridPager, 'Grid mode');

    await page.reload({ waitUntil: 'load' });
    await injectAddon(page);
    await waitForControls(page);
    await page.waitForTimeout(300);
    const reloaded = await measure(page);
    assertNativeGrid(reloaded, 'reloaded in Grid mode');
    assert.equal(reloaded.controls, 1);
    assert.equal(reloaded.thumbMax, 360, 'XL preference survives reload in Grid mode');
    assert.deepEqual(await thumbPressed(), ['s:false', 'm:false', 'l:false', 'xl:true'], 'XL is still the pressed size after reload');
    const reloadedPager = await pagerInfo(page);
    assertPagerBesideGear(reloadedPager, 'reloaded in Grid mode');
    assert.equal(reloadedPager.rowText, 'Page 1 / 2 Next', 'the moved pager survives a reload in Grid mode');

    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="masonry"]');
    await waitForMasonry(page);
    assert.equal(await page.evaluate(() => window.localStorage.getItem('monbooru-masonry.enabled')), '1');
    const back = await assertMasonry(page, 'back to Masonry');
    assert.equal(back.thumbMax, 360, 'XL remains selected after returning to Masonry');
    assert.equal(back.geo.columns, 3, 'returning to Masonry keeps the three XL columns');
  });

  await t.test('adopts a swapped gallery page, keeps cluster headers full width, and handles an empty result', async () => {
    // Same DOM operation HTMX uses: replace #gallery-grid's innerHTML.
    await page.evaluate(() => window.loadGallery('2'));
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      const first = grid && grid.querySelector('.thumb-card');
      return grid && grid.classList.contains('monbooru-masonry-ready') && first && first.dataset.id === '101';
    });
    await page.waitForTimeout(400);
    const p2 = await assertMasonry(page, 'swapped page 2');
    assert.equal(p2.cards.length, 9);
    assert.equal(p2.fulls.length, 2);
    assert.ok(p2.fulls.every((item) => item.kind === 'header'));
    // Each cluster header stays above its own cards and ends the previous section.
    for (const header of p2.fulls) {
      const before = p2.items.slice(0, header.index).filter((item) => item.kind === 'card');
      const after = p2.items.slice(header.index + 1).filter((item) => item.kind === 'card');
      if (before.length) {
        const prevBottom = Math.max(...before.map((item) => item.bottom));
        assert.ok(header.y >= prevBottom + 7, 'header ' + header.index + ' starts below the previous section');
      }
      if (header.index === 0) {
        const firstCard = after[0];
        assert.ok(firstCard.y >= header.bottom + 7, 'first card starts below the first header');
        assert.equal(Math.round(firstCard.x), Math.round(p2.gridX), 'first card starts in the first column');
      }
    }
    assert.equal(p2.controls, 1, 'still only one View control after the swap');
    const swappedPager = await pagerInfo(page);
    assert.match(swappedPager.rowText, /Page 2 \/ 2/, 'the pager beside the gear follows the swapped-in page');
    assertPagerBesideGear(swappedPager, 'swapped page 2');

    await page.evaluate(() => window.loadGallery('empty'));
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('monbooru-masonry-ready') && grid.querySelector('.no-results');
    });
    await page.waitForTimeout(250);
    const empty = await assertMasonry(page, 'empty result');
    assert.equal(empty.cards.length, 0);
    assert.equal(empty.fulls.length, 1);
    assert.equal(empty.fulls[0].kind, 'empty');
    assert.ok(empty.fulls[0].h > 40, 'empty state keeps its height');
    const emptyPager = await pagerInfo(page);
    assert.equal(emptyPager.rowCount, 0, 'an empty result leaves no stale pager in the status row');
    assert.equal(emptyPager.controls, 0, 'an empty result has no pagination controls');
    assert.equal(emptyPager.marked, 0, 'no moved pager or divider remains on an empty result');
    assert.equal(emptyPager.text, '', 'the empty native pager wrapper carries no page text');
    assert.equal(emptyPager.gridCount, 1, 'the empty native pager wrapper stays where Monbooru renders it');

    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="grid"]');
    await page.waitForTimeout(200);
    const emptyGrid = await measure(page);
    assert.doesNotMatch(emptyGrid.gridClass, /monbooru-masonry/);
    assert.equal(emptyGrid.inlineHeight, '');
    assert.deepEqual(emptyGrid.pressed, ['grid:true', 'masonry:false']);
    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="masonry"]');
    await page.waitForTimeout(300);
    await assertMasonry(page, 'empty result rebuilt as Masonry');
  });

  await t.test('reports no script errors during the browser run', () => {
    assert.deepEqual(errors, []);
  });
});

test('popup switches read and write the shared preferences', { skip: BROWSER_PATH ? false : 'No Chrome/Edge found' }, async () => {
  const popupUrl = new URL('../src/popup.html', import.meta.url).href;
  const browser = await chromium.launch({ executablePath: BROWSER_PATH, headless: true });
  try {
    // Chrome lets a toolbar popup grow to 600px tall; the popup must fit in that.
    const context = await browser.newContext({ viewport: { width: 340, height: 600 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.addInitScript(() => {
      const listeners = [];
      const store = { enabled: true, thumbSize: 'l', nativeThumbSize: 'l', sortEnabled: true, sort: 'newest', sortOrder: 'desc', detailMoveTags: true };
      window.__popupTest = { store, listeners };
      window.chrome = {
        storage: {
          sync: {
            get(defaults, callback) { callback(Object.assign({}, defaults, store)); },
            set(values, callback) {
              const changes = {};
              Object.keys(values).forEach((key) => {
                if (store[key] !== values[key]) changes[key] = { oldValue: store[key], newValue: values[key] };
                store[key] = values[key];
              });
              listeners.forEach((listener) => listener(changes, 'sync'));
              if (callback) callback();
            }
          },
          onChanged: { addListener(listener) { listeners.push(listener); } }
        }
      };
    });
    await page.goto(popupUrl, { waitUntil: 'load' });

    const masonry = page.locator('#enabled');
    const sortSwitch = page.locator('#sortEnabled');
    const sortBy = page.locator('#sort');
    const direction = page.locator('#order');
    const detailMargin = page.locator('#detailMargin');
    const detailMarginValue = page.locator('#detailMarginValue');
    const moveSwitch = page.locator('#detailMoveTags');
    const previewsSwitch = page.locator('#detailPreviews');
    const previewSize = page.locator('#previewSize');
    const previewSizeValue = page.locator('#previewSizeValue');
    const prefetchCount = page.locator('#prefetchCount');
    const prefetchCountValue = page.locator('#prefetchCountValue');
    const storeValue = (key) => page.evaluate((k) => window.__popupTest.store[k], key);
    const setPopupRange = (id, value) => page.evaluate((args) => {
      const input = document.getElementById(args.id);
      input.value = String(args.value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, { id, value });
    const setPopupMargin = (value) => setPopupRange('detailMargin', value);
    const groups = () => page.evaluate(() => Array.from(document.querySelectorAll('.group')).map((group) => {
      const title = group.querySelector('.group-title');
      const labelledby = group.getAttribute('aria-labelledby');
      const label = labelledby ? document.getElementById(labelledby) : null;
      return {
        title: title ? title.textContent : '',
        role: group.getAttribute('role'),
        label: label ? label.textContent : '',
        controlIds: Array.from(group.querySelectorAll('input, select')).map((el) => el.id)
      };
    }));
    assert.equal((await page.locator('h1').textContent()).trim(), 'Monbooru Tweaks');
    const mark = await page.evaluate(() => {
      const svg = document.querySelector('.mark');
      const path = svg && svg.querySelector('path');
      return {
        path: !!path,
        cog: !!(path && path.getAttribute('d').indexOf('M19.14 12.94') === 0),
        oldBlocks: svg ? svg.querySelectorAll('rect').length : -1
      };
    });
    assert.equal(mark.path, true, 'the popup header shows the new settings mark');
    assert.equal(mark.cog, true, 'the popup mark is the solid cog glyph');
    assert.equal(mark.oldBlocks, 0, 'the old masonry-block mark is gone from the popup header');
    assert.deepEqual(await page.locator('.toggle-title').allTextContents(), ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the switches are the five tweaks with no top-corner toggle');
    assert.equal(await page.locator('#autoplay').isChecked(), true, 'Autoplay starts on');
    assert.equal(await page.locator('#xlThumbs').count(), 0, 'the popup has no XL switch: XL lives on Monbooru\'s Thumbs ramp');
    assert.equal(await page.locator('#previewsTop').count(), 0, 'the popup has no Previews at the top switch');
    assert.equal(await page.locator('input[type="checkbox"]').count(), 5, 'the popup has just the five switches');
    assert.equal(await page.locator('.toggle-hint, .hint, .foot, .sub').count(), 0, 'the popup has no hint, footer or subtitle text');
    assert.deepEqual(await groups(), [
      { title: 'Gallery', role: 'group', label: 'Gallery', controlIds: ['enabled', 'autoplay', 'sortEnabled', 'sort', 'order'] },
      { title: 'Image page', role: 'group', label: 'Image page', controlIds: ['detailMoveTags', 'detailMargin', 'detailPreviews', 'previewSize'] },
      { title: 'Viewer', role: 'group', label: 'Viewer', controlIds: ['prefetchCount'] }
    ], 'the popup groups its settings into Gallery, Image page and Viewer sections');
    assert.equal(await masonry.isChecked(), true, 'Masonry starts on');
    assert.equal(await sortSwitch.isChecked(), true, 'Default sort starts on');
    assert.equal(await moveSwitch.isChecked(), true, 'Move tags and annotations starts on');
    assert.equal(await previewsSwitch.isChecked(), true, 'Prev / next previews starts on');
    assert.equal(await sortBy.inputValue(), 'newest', 'Date added is the default sort');
    assert.equal(await direction.inputValue(), 'desc', 'newest first is the default direction');
    assert.equal(await direction.isDisabled(), false, 'direction is editable for Date added');
    assert.equal((await page.locator('label[for="detailMargin"]').textContent()).trim(), 'Picture margin');
    assert.equal(await detailMargin.inputValue(), '28', 'Picture margin starts at 28px');
    assert.equal((await detailMarginValue.textContent()).trim(), '28px', 'the Picture margin readout starts at 28px');
    assert.equal(await detailMargin.getAttribute('min'), '0', 'Picture margin stops at 0px');
    assert.equal(await detailMargin.getAttribute('max'), '200', 'Picture margin tops out at 200px');
    assert.equal(await detailMargin.getAttribute('step'), '4', 'Picture margin moves in 4px steps');
    assert.match(await detailMargin.getAttribute('title'), /pixels/, 'the slider explains it is measured in pixels');
    assert.equal((await page.locator('label[for="previewSize"]').textContent()).trim(), 'Preview size');
    assert.equal(await previewSize.inputValue(), '120', 'Preview size starts at 120px');
    assert.equal((await previewSizeValue.textContent()).trim(), '120px', 'the Preview size readout starts at 120px');
    assert.equal(await previewSize.getAttribute('min'), '64', 'Preview size stops at 64px');
    assert.equal(await previewSize.getAttribute('max'), '240', 'Preview size tops out at 240px');
    assert.equal(await previewSize.getAttribute('step'), '8', 'Preview size moves in 8px steps');
    assert.match(await previewSize.getAttribute('title'), /pixels/, 'the preview slider explains it is measured in pixels');
    assert.equal((await page.locator('label[for="prefetchCount"]').textContent()).trim(), 'Prefetch');
    assert.equal(await prefetchCount.inputValue(), '2', 'Prefetch starts at 2 images');
    assert.equal((await prefetchCountValue.textContent()).trim(), '2 images', 'the Prefetch readout starts at 2 images');
    assert.equal(await prefetchCount.getAttribute('min'), '0', 'Prefetch stops at 0 (off)');
    assert.equal(await prefetchCount.getAttribute('max'), '10', 'Prefetch tops out at 10 images');
    assert.equal(await prefetchCount.getAttribute('step'), '1', 'Prefetch moves in whole images');
    assert.equal(await page.evaluate(() => window.__popupTest.store.detailMargin), undefined, 'the popup reads the default without writing on open');
    assert.equal(await page.evaluate(() => window.__popupTest.store.previewsTop), undefined, 'the popup writes no top-corner preference on open');
    assert.equal(await page.evaluate(() => window.__popupTest.store.previewSize), undefined, 'the popup reads the default preview size without writing on open');
    assert.equal(await page.evaluate(() => window.__popupTest.store.prefetchCount), undefined, 'the popup reads the default prefetch count without writing on open');

    // The popup stays compact: five switches, the sort controls and the
    // three sliders fit inside Chrome's 600px popup limit.
    const box = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight,
      vw: window.innerWidth, vh: window.innerHeight
    }));
    assert.ok(box.w <= box.vw, 'popup has no horizontal scroll (' + box.w + ' vs ' + box.vw + ')');
    assert.ok(box.h <= box.vh && box.h <= 600, 'popup switches, sort controls and sliders fit vertically (' + box.h + ' vs ' + box.vh + ')');

    await page.locator('label[for="enabled"]').click();
    assert.equal(await masonry.isChecked(), false, 'clicking the row turns Masonry off');
    assert.equal(await page.evaluate(() => window.__popupTest.store.enabled), false, 'switch writes enabled:false');
    await page.locator('label[for="enabled"]').click();
    assert.equal(await page.evaluate(() => window.__popupTest.store.enabled), true, 'switch writes enabled:true');
    assert.equal(await masonry.isChecked(), true);

    assert.equal(await storeValue('thumbSize'), 'l', 'the popup never touches the thumbnail size');
    assert.equal(await storeValue('nativeThumbSize'), 'l', 'the popup never touches the remembered native thumbnail size');

    // Default sort switch saves sortEnabled without touching the chosen sort.
    await page.locator('label[for="sortEnabled"]').click();
    assert.equal(await sortSwitch.isChecked(), false, 'Default sort switch turns off');
    assert.equal(await storeValue('sortEnabled'), false, 'switch writes sortEnabled:false');
    assert.equal(await storeValue('sort'), 'newest', 'turning Default sort off keeps the chosen sort');
    await page.locator('label[for="sortEnabled"]').click();
    assert.equal(await sortSwitch.isChecked(), true, 'Default sort switch turns back on');
    assert.equal(await storeValue('sortEnabled'), true, 'switch writes sortEnabled:true');

    // Sort by and Direction save the shared sort keys.
    await sortBy.selectOption('filesize');
    assert.equal(await storeValue('sort'), 'filesize', 'Sort by writes sort:filesize');
    assert.equal(await storeValue('sortOrder'), 'desc', 'the direction stays newest-first-style descending');
    await direction.selectOption('asc');
    assert.equal(await storeValue('sortOrder'), 'asc', 'Direction writes sortOrder:asc');

    // Picking Collection order locks the direction to ascending.
    await sortBy.selectOption('order');
    assert.equal(await direction.inputValue(), 'asc', 'Collection order switches the direction to ascending');
    assert.equal(await direction.isDisabled(), true, 'Collection order locks the direction');
    assert.equal(await storeValue('sort'), 'order');
    assert.equal(await storeValue('sortOrder'), 'asc');

    // Back to Date added, newest first: the built-in default.
    await sortBy.selectOption('newest');
    assert.equal(await direction.isDisabled(), false, 'leaving Collection order unlocks the direction');
    await direction.selectOption('desc');
    assert.equal(await storeValue('sort'), 'newest');
    assert.equal(await storeValue('sortOrder'), 'desc');

    // Move tags and annotations saves detailMoveTags without touching the
    // other preferences.
    const beforeMove = await page.evaluate(() => Object.assign({}, window.__popupTest.store));
    await page.locator('label[for="detailMoveTags"]').click();
    assert.equal(await moveSwitch.isChecked(), false, 'clicking the row turns Move tags and annotations off');
    assert.equal(await storeValue('detailMoveTags'), false, 'the switch writes detailMoveTags:false');
    for (const key of ['enabled', 'thumbSize', 'nativeThumbSize', 'sortEnabled', 'sort', 'sortOrder']) {
      assert.deepEqual(await storeValue(key), beforeMove[key], 'Move tags and annotations leaves ' + key + ' alone');
    }
    const moveEvent = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('monbooru-tweaks:changed', (event) => resolve(event.detail), { once: true });
      document.querySelector('label[for="detailMoveTags"]').click();
    }));
    assert.equal(moveEvent.detailMoveTags, true, 'the popup tells a page in the same document about the new toggle');
    assert.equal(moveEvent.detailMargin, undefined, 'the toggle event leaves the picture margin out');
    assert.equal(moveEvent.enabled, undefined, 'the toggle event leaves Masonry out');
    assert.equal(await storeValue('detailMoveTags'), true, 'the switch writes detailMoveTags:true');
    assert.equal(await moveSwitch.isChecked(), true);
    assert.equal(await storeValue('detailMargin'), undefined, 'toggling does not write the default margin on its own');

    // Prev / next previews saves detailPreviews without touching the other
    // preferences.
    const beforePreviews = await page.evaluate(() => Object.assign({}, window.__popupTest.store));
    await page.locator('label[for="detailPreviews"]').click();
    assert.equal(await previewsSwitch.isChecked(), false, 'clicking the row turns Prev / next previews off');
    assert.equal(await storeValue('detailPreviews'), false, 'the switch writes detailPreviews:false');
    for (const key of ['enabled', 'thumbSize', 'nativeThumbSize', 'sortEnabled', 'sort', 'sortOrder', 'detailMoveTags', 'detailMargin']) {
      assert.deepEqual(await storeValue(key), beforePreviews[key], 'Prev / next previews leaves ' + key + ' alone');
    }
    const previewsEvent = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('monbooru-tweaks:changed', (event) => resolve(event.detail), { once: true });
      document.querySelector('label[for="detailPreviews"]').click();
    }));
    assert.equal(previewsEvent.detailPreviews, true, 'the popup tells a page in the same document about the new previews toggle');
    assert.equal(previewsEvent.detailMoveTags, undefined, 'the previews event leaves the move toggle out');
    assert.equal(previewsEvent.detailMargin, undefined, 'the previews event leaves the picture margin out');
    assert.equal(await storeValue('detailPreviews'), true, 'the switch writes detailPreviews:true');
    assert.equal(await previewsSwitch.isChecked(), true);
    assert.equal(await storeValue('previewSize'), undefined, 'toggling does not write the default preview size on its own');
    assert.equal(await storeValue('prefetchCount'), undefined, 'toggling does not write the default prefetch count on its own');

    // Preview size and Prefetch write numbers in their shared keys, keep the
    // other preferences alone and stay inside their ranges.
    const beforeRanges = await page.evaluate(() => Object.assign({}, window.__popupTest.store));
    await setPopupRange('previewSize', 160);
    assert.equal(await storeValue('previewSize'), 160, 'the Preview size slider writes previewSize:160 as a number');
    assert.equal(typeof (await storeValue('previewSize')), 'number', 'previewSize is stored as a number');
    assert.equal((await previewSizeValue.textContent()).trim(), '160px', 'the Preview size readout follows the slider');
    await setPopupRange('prefetchCount', 5);
    assert.equal(await storeValue('prefetchCount'), 5, 'the Prefetch slider writes prefetchCount:5 as a number');
    assert.equal(typeof (await storeValue('prefetchCount')), 'number', 'prefetchCount is stored as a number');
    assert.equal((await prefetchCountValue.textContent()).trim(), '5 images', 'the Prefetch readout follows the slider');
    for (const key of ['enabled', 'thumbSize', 'nativeThumbSize', 'sortEnabled', 'sort', 'sortOrder', 'detailMoveTags']) {
      assert.deepEqual(await storeValue(key), beforeRanges[key], 'moving the preview sliders leaves ' + key + ' alone');
    }
    const previewRangeEvent = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('monbooru-tweaks:changed', (event) => resolve(event.detail), { once: true });
      const input = document.getElementById('previewSize');
      input.value = '88';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    assert.equal(previewRangeEvent.previewSize, 88, 'the popup tells a page in the same document about the new preview size');
    assert.equal(previewRangeEvent.prefetchCount, undefined, 'the preview size event leaves the prefetch count out');
    const prefetchRangeEvent = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('monbooru-tweaks:changed', (event) => resolve(event.detail), { once: true });
      const input = document.getElementById('prefetchCount');
      input.value = '1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    assert.equal(prefetchRangeEvent.prefetchCount, 1, 'the popup tells a page in the same document about the new prefetch count');
    assert.equal(prefetchRangeEvent.previewSize, undefined, 'the prefetch event leaves the preview size out');
    // The range input stops at its own ends; a value past either end lands
    // on the limit instead of being stored out of range.
    await setPopupRange('previewSize', 999);
    assert.equal(await storeValue('previewSize'), 240, 'a preview size past the top is held at 240px');
    assert.equal((await previewSizeValue.textContent()).trim(), '240px');
    await setPopupRange('previewSize', 5);
    assert.equal(await storeValue('previewSize'), 64, 'a preview size below zero is held at 64px');
    assert.equal((await previewSizeValue.textContent()).trim(), '64px');
    await setPopupRange('previewSize', 120);
    await setPopupRange('prefetchCount', 0);
    assert.equal(await storeValue('prefetchCount'), 0, 'Prefetch goes down to 0');
    assert.equal((await prefetchCountValue.textContent()).trim(), 'Off', 'the Prefetch readout says Off at 0');
    await setPopupRange('prefetchCount', 1);
    assert.equal((await prefetchCountValue.textContent()).trim(), '1 image', 'the Prefetch readout is singular at 1');
    await setPopupRange('prefetchCount', 99);
    assert.equal(await storeValue('prefetchCount'), 10, 'a prefetch count past the top is held at 10');
    assert.equal((await prefetchCountValue.textContent()).trim(), '10 images');
    await setPopupRange('prefetchCount', 2);
    assert.equal(await storeValue('prefetchCount'), 2);

    // Picture margin writes a number of pixels in the shared key, keeps the
    // other preferences alone and stays inside 0-200.
    const beforeMargin = await page.evaluate(() => Object.assign({}, window.__popupTest.store));
    await setPopupMargin(76);
    assert.equal(await storeValue('detailMargin'), 76, 'the Picture margin slider writes detailMargin:76 as a number');
    assert.equal(typeof (await storeValue('detailMargin')), 'number', 'detailMargin is stored as a number');
    assert.equal((await detailMarginValue.textContent()).trim(), '76px', 'the readout follows the slider');
    assert.equal(await detailMargin.inputValue(), '76');
    for (const key of ['enabled', 'thumbSize', 'nativeThumbSize', 'sortEnabled', 'sort', 'sortOrder']) {
      assert.deepEqual(await storeValue(key), beforeMargin[key], 'moving Picture margin leaves ' + key + ' alone');
    }
    const changedEvent = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('monbooru-tweaks:changed', (event) => resolve(event.detail), { once: true });
      const input = document.getElementById('detailMargin');
      input.value = '56';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    assert.equal(changedEvent.detailMargin, 56, 'the popup tells a page in the same document about the new margin');
    assert.equal((await detailMarginValue.textContent()).trim(), '56px');
    // The range input stops at its own ends; a value past either end lands
    // on the 0-200 limit instead of being stored out of range.
    await setPopupMargin(300);
    assert.equal(await storeValue('detailMargin'), 200, 'a value past the top is held at 200px');
    assert.equal(await detailMargin.inputValue(), '200');
    assert.equal((await detailMarginValue.textContent()).trim(), '200px');
    await setPopupMargin(-40);
    assert.equal(await storeValue('detailMargin'), 0, 'a value below zero is held at 0px');
    assert.equal(await detailMargin.inputValue(), '0');
    assert.equal((await detailMarginValue.textContent()).trim(), '0px');
    await setPopupMargin(28);
    assert.equal(await storeValue('detailMargin'), 28);

    // A change made elsewhere (the in-page gear or the image page) updates
    // the popup live, and out-of-range values from storage are clamped.
    await page.evaluate(() => {
      window.__popupTest.store.enabled = false;
      window.__popupTest.store.thumbSize = 'xl';
      window.__popupTest.store.sortEnabled = false;
      window.__popupTest.store.sort = 'order';
      window.__popupTest.store.sortOrder = 'asc';
      window.__popupTest.store.detailMargin = 64;
      window.__popupTest.store.detailMoveTags = false;
      window.__popupTest.store.detailPreviews = false;
      window.__popupTest.store.previewSize = 176;
      window.__popupTest.store.prefetchCount = 6;
      window.__popupTest.listeners.forEach((listener) => listener({
        enabled: { oldValue: true, newValue: false },
        thumbSize: { oldValue: 'l', newValue: 'xl' },
        sortEnabled: { oldValue: true, newValue: false },
        sort: { oldValue: 'newest', newValue: 'order' },
        sortOrder: { oldValue: 'desc', newValue: 'asc' },
        detailMargin: { oldValue: 28, newValue: 64 },
        detailMoveTags: { oldValue: true, newValue: false },
        detailPreviews: { oldValue: true, newValue: false },
        previewSize: { oldValue: 120, newValue: 176 },
        prefetchCount: { oldValue: 2, newValue: 6 }
      }, 'sync'));
    });
    assert.equal(await masonry.isChecked(), false, 'external change updates the Masonry switch');
    assert.equal(await sortSwitch.isChecked(), false, 'external change updates the Default sort switch');
    assert.equal(await moveSwitch.isChecked(), false, 'external change updates the Move tags and annotations switch');
    assert.equal(await sortBy.inputValue(), 'order', 'external change updates Sort by');
    assert.equal(await direction.inputValue(), 'asc', 'external change updates Direction');
    assert.equal(await direction.isDisabled(), true, 'external Collection order keeps the direction locked');
    assert.equal(await detailMargin.inputValue(), '64', 'external change updates the Picture margin slider');
    assert.equal((await detailMarginValue.textContent()).trim(), '64px', 'external change updates the Picture margin readout');
    assert.equal(await previewsSwitch.isChecked(), false, 'external change updates the Prev / next previews switch');
    assert.equal(await previewSize.inputValue(), '176', 'external change updates the Preview size slider');
    assert.equal((await previewSizeValue.textContent()).trim(), '176px', 'external change updates the Preview size readout');
    assert.equal(await prefetchCount.inputValue(), '6', 'external change updates the Prefetch slider');
    assert.equal((await prefetchCountValue.textContent()).trim(), '6 images', 'external change updates the Prefetch readout');
    const external = (value) => page.evaluate((v) => {
      window.__popupTest.store.detailMargin = v;
      window.__popupTest.listeners.forEach((listener) => listener({ detailMargin: { oldValue: 64, newValue: v } }, 'sync'));
    }, value);
    await external(500);
    assert.equal(await detailMargin.inputValue(), '200', 'an external value above 200 is clamped to 200px');
    assert.equal((await detailMarginValue.textContent()).trim(), '200px');
    await external(-5);
    assert.equal(await detailMargin.inputValue(), '0', 'an external value below 0 is clamped to 0px');
    assert.equal((await detailMarginValue.textContent()).trim(), '0px');
    const externalRange = (key, out, value) => page.evaluate((args) => {
      window.__popupTest.store[args.key] = args.value;
      window.__popupTest.listeners.forEach((listener) => listener({ [args.key]: { oldValue: 0, newValue: args.value } }, 'sync'));
    }, { key, value });
    await externalRange('previewSize', 'previewSizeValue', 400);
    assert.equal(await previewSize.inputValue(), '240', 'an external preview size above 240 is clamped to 240px');
    assert.equal((await previewSizeValue.textContent()).trim(), '240px');
    await externalRange('previewSize', 'previewSizeValue', 10);
    assert.equal(await previewSize.inputValue(), '64', 'an external preview size below 64 is clamped to 64px');
    assert.equal((await previewSizeValue.textContent()).trim(), '64px');
    await externalRange('prefetchCount', 'prefetchCountValue', 50);
    assert.equal(await prefetchCount.inputValue(), '10', 'an external prefetch count above 10 is clamped to 10');
    assert.equal((await prefetchCountValue.textContent()).trim(), '10 images');
    await externalRange('prefetchCount', 'prefetchCountValue', -4);
    assert.equal(await prefetchCount.inputValue(), '0', 'an external prefetch count below 0 is clamped to 0');
    assert.equal((await prefetchCountValue.textContent()).trim(), 'Off');
    // A single-key change (the gear switch) only touches that switch.
    await page.evaluate(() => {
      window.__popupTest.store.detailMoveTags = true;
      window.__popupTest.listeners.forEach((listener) => listener({ detailMoveTags: { oldValue: false, newValue: true } }, 'sync'));
    });
    assert.equal(await moveSwitch.isChecked(), true, 'an external true turns the Move tags and annotations switch back on');
    assert.equal(await sortSwitch.isChecked(), false, 'a toggle-only change leaves the other switches alone');
    assert.equal(await previewsSwitch.isChecked(), false, 'a toggle-only change leaves the previews switch alone');
    assert.equal(await detailMargin.inputValue(), '0', 'a toggle-only change leaves the picture margin alone');
    assert.equal(await previewSize.inputValue(), '64', 'a toggle-only change leaves the preview size alone');
    assert.equal(await prefetchCount.inputValue(), '0', 'a toggle-only change leaves the prefetch count alone');
    assert.equal(await page.locator('#xlThumbs').count(), 0, 'no XL switch appears after external changes either');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('in-page Tweaks menu toggles each tweak beside Select mode', { skip: BROWSER_PATH ? false : 'No Chrome/Edge found' }, async (t) => {
  const fixture = await startFixtureServer();
  const browser = await chromium.launch({ executablePath: BROWSER_PATH, headless: true });
  const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()); });

  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => fixture.server.close(resolve));
  });

  await page.goto(fixture.url, { waitUntil: 'load' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('img.thumb-img')).every((img) => img.complete && img.naturalWidth > 0));
  await injectAddon(page);
  await waitForMasonry(page);

  const gear = page.locator('.gallery-status-row > [data-monbooru-tweaks-settings] .mtm-settings-btn');
  const tweak = (name) => page.locator('.mtm-settings-panel input[data-tweak="' + name + '"]');
  const storage = (key) => page.evaluate((k) => localStorage.getItem(k), key);
  const thumbPressed = () => page.evaluate(() => Array.from(document.querySelectorAll('#thumb-size-ramp button'))
    .map((b) => b.getAttribute('data-thumb') + ':' + b.getAttribute('aria-pressed')));
  const expectPressed = (size) => ['s', 'm', 'l', 'xl'].map((name) => name + ':' + String(name === size));
  const waitThumbMax = (value) => page.waitForFunction((expected) => {
    const grid = document.querySelector('.thumb-grid');
    return grid && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === expected;
  }, value);

  const menu = () => page.evaluate(() => {
    const wrapper = document.querySelector('.gallery-status-row > [data-monbooru-tweaks-settings]');
    if (!wrapper) return { missing: true };
    const panel = wrapper.querySelector('.mtm-settings-panel');
    const button = wrapper.querySelector('.mtm-settings-btn');
    const row = wrapper.closest('.gallery-status-row');
    const select = row.querySelector('#select-mode-btn');
    const br = button.getBoundingClientRect();
    const sr = select.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    const style = getComputedStyle(button);
    return {
      missing: false,
      insideStatusRow: wrapper.parentElement === row,
      afterSelect: !!(select.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_FOLLOWING),
      settingsCount: document.querySelectorAll('[data-monbooru-tweaks-settings]').length,
      open: !panel.hidden,
      expanded: button.getAttribute('aria-expanded'),
      buttonLabel: button.getAttribute('aria-label'),
      groups: Array.from(panel.querySelectorAll('.mtm-settings-group')).map((group) => ({
        title: group.querySelector('.mtm-settings-group-title').textContent,
        role: group.getAttribute('role'),
        label: group.getAttribute('aria-label') || '',
        controls: Array.from(group.querySelectorAll('input, select')).map((el) => {
          if (el.hasAttribute('data-tweak')) return el.getAttribute('data-tweak');
          if (el.hasAttribute('data-sort-select')) return 'sort:' + el.getAttribute('data-sort-select');
          if (el.hasAttribute('data-detail-margin')) return 'detailMargin';
          if (el.hasAttribute('data-preview-size')) return 'previewSize';
          if (el.hasAttribute('data-prefetch-count')) return 'prefetchCount';
          return el.tagName.toLowerCase();
        })
      })),
      hints: panel.querySelectorAll('.mtm-setting-hint, .mtm-size-hint, .mtm-sort-hint').length,
      rows: Array.from(panel.querySelectorAll('.mtm-setting-row')).map((row) => row.querySelector('.mtm-setting-title').textContent),
      switches: panel.querySelectorAll('input[data-tweak]').length,
      tweaks: Array.from(panel.querySelectorAll('input[data-tweak]')).map((input) => input.getAttribute('data-tweak')),
      xlControls: panel.querySelectorAll('input[data-tweak="xl"], #xlThumbs').length,
      mentionsXl: /\bXL\b/.test(panel.textContent),
      masonryChecked: panel.querySelector('input[data-tweak="masonry"]').checked,
      autoplayChecked: panel.querySelector('input[data-tweak="autoplay"]').checked,
      sortChecked: panel.querySelector('input[data-tweak="sort"]').checked,
      moveChecked: panel.querySelector('input[data-tweak="detailMoveTags"]').checked,
      moveTitle: panel.querySelector('input[data-tweak="detailMoveTags"]').closest('.mtm-setting-row').querySelector('.mtm-setting-title').textContent,
      sortValue: panel.querySelector('select[data-sort-select="sort"]').value,
      orderValue: panel.querySelector('select[data-sort-select="order"]').value,
      orderDisabled: panel.querySelector('select[data-sort-select="order"]').disabled,
      sizeTitle: panel.querySelector('.mtm-size-title') ? panel.querySelector('.mtm-size-title').textContent : null,
      detailMargin: panel.querySelector('input[data-detail-margin]') ? panel.querySelector('input[data-detail-margin]').value : null,
      detailMarginText: panel.querySelector('[data-detail-margin-value]') ? panel.querySelector('[data-detail-margin-value]').textContent : null,
      detailMarginMin: panel.querySelector('input[data-detail-margin]') ? panel.querySelector('input[data-detail-margin]').getAttribute('min') : null,
      detailMarginMax: panel.querySelector('input[data-detail-margin]') ? panel.querySelector('input[data-detail-margin]').getAttribute('max') : null,
      detailMarginStep: panel.querySelector('input[data-detail-margin]') ? panel.querySelector('input[data-detail-margin]').getAttribute('step') : null,
      detailMarginLabel: panel.querySelector('input[data-detail-margin]') ? (panel.querySelector('input[data-detail-margin]').getAttribute('aria-label') || '') : null,
      sizeFields: Array.from(panel.querySelectorAll('.mtm-size-field')).map((field) => field.querySelector('.mtm-size-title').textContent),
      previewsChecked: panel.querySelector('input[data-tweak="detailPreviews"]').checked,
      previewsTitle: panel.querySelector('input[data-tweak="detailPreviews"]').closest('.mtm-setting-row').querySelector('.mtm-setting-title').textContent,
      range: (function (attr, out) {
        const input = panel.querySelector('input[' + attr + ']');
        if (!input) return null;
        const value = panel.querySelector('[' + out + ']');
        return {
          value: input.value,
          text: value ? value.textContent : null,
          valuetext: input.getAttribute('aria-valuetext'),
          min: input.getAttribute('min'),
          max: input.getAttribute('max'),
          step: input.getAttribute('step'),
          label: input.getAttribute('aria-label') || ''
        };
      })('data-preview-size', 'data-preview-size-value'),
      prefetch: (function (attr, out) {
        const input = panel.querySelector('input[' + attr + ']');
        if (!input) return null;
        const value = panel.querySelector('[' + out + ']');
        return {
          value: input.value,
          text: value ? value.textContent : null,
          valuetext: input.getAttribute('aria-valuetext'),
          min: input.getAttribute('min'),
          max: input.getAttribute('max'),
          step: input.getAttribute('step'),
          label: input.getAttribute('aria-label') || ''
        };
      })('data-prefetch-count', 'data-prefetch-count-value'),
      activeTweak: document.activeElement ? document.activeElement.getAttribute('data-tweak') : null,
      activeIsGear: document.activeElement === button,
      icon: (() => {
        const svg = button.querySelector('svg');
        if (!svg) return null;
        const path = svg.querySelector('path');
        return {
          viewBox: svg.getAttribute('viewBox'),
          width: svg.getAttribute('width'),
          height: svg.getAttribute('height'),
          fill: svg.getAttribute('fill'),
          stroke: svg.getAttribute('stroke'),
          circles: svg.querySelectorAll('circle').length,
          paths: svg.querySelectorAll('path').length,
          cog: !!(path && path.getAttribute('d').indexOf('M19.14 12.94') === 0)
        };
      })(),
      buttonW: br.width, buttonH: br.height,
      buttonLeft: br.left, buttonRight: br.right, buttonTop: br.top, buttonBottom: br.bottom,
      selectRight: sr.right,
      panelLeft: pr.left, panelRight: pr.right, panelTop: pr.top, panelBottom: pr.bottom,
      panelScrollHeight: panel.scrollHeight, panelClientHeight: panel.clientHeight,
      panelOverflowY: getComputedStyle(panel).overflowY, panelMaxHeight: panel.style.maxHeight,
      overlapSelect: br.left < sr.right - 0.5 && sr.left < br.right - 0.5 && br.top < sr.bottom - 0.5 && sr.top < br.bottom - 0.5,
      background: style.backgroundColor,
      viewportW: window.innerWidth, viewportH: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth
    };
  });

  await t.test('adds one quiet gear beside Select mode with a closed five-switch panel', async () => {
    const m = await menu();
    assert.equal(m.missing, false, 'the gear menu is injected into the status row');
    assert.equal(m.settingsCount, 1, 'exactly one gear menu is added');
    assert.equal(m.insideStatusRow, true, 'the gear lives in the gallery status row');
    assert.equal(m.afterSelect, true, 'the gear sits after Select mode');
    assert.equal(m.overlapSelect, false, 'the gear does not cover Select mode');
    assert.ok(m.buttonLeft >= m.selectRight, 'the gear sits clear of Select mode');
    assert.ok(m.buttonW <= 32 && m.buttonH <= 28, 'the gear is a small icon-sized button (' + m.buttonW + 'x' + m.buttonH + ')');
    assert.equal(m.background, 'rgba(0, 0, 0, 0)', 'the gear has no filled background until hovered');
    assert.equal(m.icon.circles, 0, 'the settings button is a cog, not the old sun-style circle and rays');
    assert.equal(m.icon.paths, 1, 'the settings button draws one cog path');
    assert.equal(m.icon.cog, true, 'the settings button uses the solid cog glyph');
    assert.equal(m.icon.fill, 'currentColor', 'the cog follows the button text colour');
    assert.equal(m.icon.stroke, null, 'the cog is a filled silhouette, not thin rays');
    assert.equal(m.icon.width, '14', 'the cog is sized for the compact status row');
    assert.equal(m.open, false, 'the panel starts closed');
    assert.equal(m.expanded, 'false', 'the gear reports its closed state');
    assert.equal(m.buttonLabel, 'Monbooru Tweaks settings');
    assert.deepEqual(m.groups, [
      { title: 'Gallery', role: 'group', label: 'Gallery', controls: ['masonry', 'autoplay', 'sort', 'sort:sort', 'sort:order'] },
      { title: 'Image page', role: 'group', label: 'Image page', controls: ['detailMoveTags', 'detailMargin', 'detailPreviews', 'previewSize'] },
      { title: 'Viewer', role: 'group', label: 'Viewer', controls: ['prefetchCount'] }
    ], 'the panel starts with the three groups Gallery, Image page and Viewer, each holding its related controls');
    assert.equal(m.hints, 0, 'the panel has no explanatory hint text');
    assert.deepEqual(m.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the panel has the five switches: Masonry view, Autoplay GIFs and videos, Default sort, Move tags and annotations and Prev / next previews');
    assert.deepEqual(m.tweaks, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'only Masonry, Autoplay, Default sort, Move tags and annotations and Prev / next previews have switches');
    assert.equal(m.switches, 5, 'the gear panel has five switches: XL and Previews at the top are not among them');
    assert.equal(m.autoplayChecked, true, 'Autoplay starts on');
    assert.equal(m.xlControls, 0, 'the gear panel has no XL checkbox');
    assert.equal(m.mentionsXl, false, 'the panel does not offer an XL toggle');
    assert.equal(m.masonryChecked, true, 'Masonry is on by default');
    assert.equal(m.sortChecked, true, 'Default sort starts on');
    assert.equal(m.moveChecked, true, 'Move tags and annotations starts on');
    assert.equal(m.moveTitle, 'Move tags and annotations');
    assert.equal(m.sortValue, 'newest', 'Date added is the default sort');
    assert.equal(m.orderValue, 'desc', 'newest first is the default direction');
    assert.equal(m.orderDisabled, false);
    assert.equal(m.sizeTitle, 'Picture margin', 'the Picture margin slider sits in the panel below the sort options');
    assert.equal(m.detailMargin, '28', 'Picture margin starts at 28px');
    assert.equal(m.detailMarginText, '28px', 'the Picture margin readout starts at 28px');
    assert.equal(m.detailMarginMin, '0', 'the margin slider stops at 0px');
    assert.equal(m.detailMarginMax, '200', 'the margin slider tops out at 200px');
    assert.equal(m.detailMarginStep, '4', 'the margin slider moves in 4px steps');
    assert.equal(m.detailMarginLabel, 'Picture margin on image pages');
    assert.deepEqual(m.sizeFields, ['Picture margin', 'Preview size', 'Prefetch'], 'the three sliders sit in order under the switches and sort options');
    assert.equal(m.previewsChecked, true, 'Prev / next previews starts on');
    assert.equal(m.previewsTitle, 'Prev / next previews');
    assert.equal(m.range.value, '120', 'Preview size starts at 120px');
    assert.equal(m.range.text, '120px', 'the Preview size readout starts at 120px');
    assert.equal(m.range.valuetext, '120px', 'the preview slider announces its value in pixels');
    assert.equal(m.range.min, '64', 'the preview slider stops at 64px');
    assert.equal(m.range.max, '240', 'the preview slider tops out at 240px');
    assert.equal(m.range.step, '8', 'the preview slider moves in 8px steps');
    assert.equal(m.range.label, 'Preview size');
    assert.equal(m.prefetch.value, '2', 'Prefetch starts at 2 images');
    assert.equal(m.prefetch.text, '2 images', 'the Prefetch readout starts at 2 images');
    assert.equal(m.prefetch.valuetext, '2 images', 'the prefetch slider announces how many images it preloads');
    assert.equal(m.prefetch.min, '0', 'the prefetch slider stops at 0 (off)');
    assert.equal(m.prefetch.max, '10', 'the prefetch slider tops out at 10 images');
    assert.equal(m.prefetch.step, '1', 'the prefetch slider moves in whole images');
    assert.equal(m.prefetch.label, 'Images to prefetch ahead');
    assert.equal(await page.locator('.mtm-settings-panel').isVisible(), false, 'the closed panel is not visible');
    const pager = await pagerInfo(page);
    assert.match(pager.rowText, /Page 1 \/ 2/, 'the page count lives in the status row');
    assertPagerBesideGear(pager, 'gear test initial');
    assert.ok(pager.settings.right <= pager.pager.left + 0.5, 'the gear sits before the pager divider');
  });

  await t.test('opens from the gear, focuses the first switch, and closes on outside click, focus-out or Escape', async () => {
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true, 'clicking the gear opens the panel');
    assert.equal(m.expanded, 'true');
    assert.equal(m.activeTweak, 'masonry', 'opening moves focus to the first switch');
    assert.equal(await page.locator('.mtm-settings-panel').isVisible(), true);

    await page.locator('#gallery-header').click();
    m = await menu();
    assert.equal(m.open, false, 'clicking outside closes the panel');
    assert.equal(m.expanded, 'false');

    await gear.click();
    assert.equal((await menu()).open, true);
    await page.keyboard.press('Escape');
    m = await menu();
    assert.equal(m.open, false, 'Escape closes the panel');
    assert.equal(m.activeIsGear, true, 'Escape returns focus to the gear');

    await gear.click();
    assert.equal((await menu()).open, true);
    await page.locator('#select-mode-btn').focus();
    await page.waitForFunction(() => {
      const panel = document.querySelector('.mtm-settings-panel');
      return panel && panel.hidden;
    });
    m = await menu();
    assert.equal(m.open, false, 'tabbing out of the menu closes it');
    assert.equal(m.expanded, 'false');
  });

  await t.test('selects XL only from the Thumbs ramp and keeps the gear free of an XL switch', async () => {
    // XL is picked with the XL button Monbooru's Thumbs ramp gains: native L
    // first, then XL, then a native click to leave XL again.
    await page.click('#thumb-size-ramp button[data-thumb="l"]');
    await waitThumbMax(260);
    await page.waitForTimeout(250);
    assert.equal(await storage('monbooru-masonry.thumb-size'), 'l');
    assert.equal(await storage('monbooru-masonry.native-thumb-size'), 'l', 'native L is recorded');

    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitThumbMax(360);
    await page.waitForTimeout(300);
    let xl = await assertMasonry(page, 'ramp XL on');
    assert.equal(xl.thumbMax, 360, 'XL uses the 360px column cap');
    assert.equal(xl.geo.columns, 3, 'XL uses three columns at 1000px');
    assert.match(xl.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/);
    assert.doesNotMatch(xl.gridClass, /(^|\s)thumb-lg(\s|$)/, 'the native L class is replaced while XL is on');
    assert.equal(await storage('monbooru-masonry.thumb-size'), 'xl');
    assert.equal(await storage('monbooru-masonry.native-thumb-size'), 'l', 'turning XL on keeps native L on record');
    assert.deepEqual(await thumbPressed(), expectPressed('xl'));

    // The gear has no XL switch to turn it back off; it stays open over the
    // grid while XL is active and offers only Masonry, sort and the margin.
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true, 'the gear opens while XL is on');
    assert.equal(m.xlControls, 0, 'no XL checkbox appears while XL is on');
    assert.equal(m.mentionsXl, false, 'the open panel never mentions XL');
    assert.deepEqual(m.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews']);
    assert.equal(m.masonryChecked, true);
    await page.keyboard.press('Escape');
    assert.equal((await menu()).open, false, 'Escape closes the panel');

    // A native S click on the ramp clears XL and selects S.
    await page.click('#thumb-size-ramp button[data-thumb="s"]');
    await waitThumbMax(140);
    await page.waitForTimeout(300);
    const cleared = await assertMasonry(page, 'native S clears XL');
    assert.equal(cleared.thumbMax, 140, 'native S applies its own 140px cap');
    assert.match(cleared.gridClass, /(^|\s)thumb-sm(\s|$)/, 'the native S class is on');
    assert.doesNotMatch(cleared.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'the XL class is removed by a native Thumbs click');
    assert.equal(await storage('monbooru-masonry.thumb-size'), 's');
    assert.equal(await storage('monbooru-masonry.native-thumb-size'), 's');
    assert.deepEqual(await thumbPressed(), expectPressed('s'));

    // XL again remembers S; a native L click leaves XL and selects L.
    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitThumbMax(360);
    await page.waitForTimeout(250);
    assert.equal(await storage('monbooru-masonry.native-thumb-size'), 's', 'turning XL on keeps native S on record');
    await page.click('#thumb-size-ramp button[data-thumb="l"]');
    await waitThumbMax(260);
    await page.waitForTimeout(300);
    const restoredL = await assertMasonry(page, 'native L clears XL');
    assert.equal(restoredL.thumbMax, 260, 'native L applies its own cap');
    assert.match(restoredL.gridClass, /(^|\s)thumb-lg(\s|$)/, 'the native L class is on');
    assert.doesNotMatch(restoredL.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/);
    assert.equal(await storage('monbooru-masonry.thumb-size'), 'l');
    assert.deepEqual(await thumbPressed(), expectPressed('l'));

    // Back to native S off the ramp for the tests that follow.
    await page.click('#thumb-size-ramp button[data-thumb="s"]');
    await waitThumbMax(140);
    await page.waitForTimeout(250);
    const backToS = await assertMasonry(page, 'native S selected again');
    assert.match(backToS.gridClass, /(^|\s)thumb-sm(\s|$)/);
    assert.equal(await storage('monbooru-masonry.thumb-size'), 's');
    assert.deepEqual(await thumbPressed(), expectPressed('s'));
  });

  await t.test('turns Masonry off and on from the menu and keeps XL across the change', async () => {
    // Native S is selected. Turn XL on from the Thumbs ramp, then switch
    // Masonry off from the gear: XL is a thumbnail size, not a Masonry mode.
    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitThumbMax(360);
    await page.waitForTimeout(300);
    await gear.click();
    assert.equal((await menu()).open, true, 'the gear opens the panel');
    await tweak('masonry').click();
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      return grid && !grid.classList.contains('monbooru-masonry-grid') && !grid.classList.contains('monbooru-masonry-ready');
    });
    await page.waitForTimeout(250);
    let m = await menu();
    assert.equal(m.open, true, 'the panel stays open while turning Masonry off');
    assert.equal(m.masonryChecked, false, 'Masonry switch turns off');
    const off = await measure(page);
    assert.doesNotMatch(off.gridClass, /monbooru-masonry/, 'Masonry classes are removed');
    assert.equal(off.inlineHeight, '', 'inline grid height is cleared');
    assert.equal(off.thumbMax, 360, 'XL stays active in Grid');
    assert.match(off.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'the XL class stays on the native grid');
    assert.deepEqual(off.pressed, ['grid:true', 'masonry:false'], 'the View control follows the gear switch');
    assert.equal(await storage('monbooru-masonry.enabled'), '0');
    assert.equal(await storage('monbooru-masonry.thumb-size'), 'xl');

    await tweak('masonry').click();
    await waitForMasonry(page);
    await page.waitForTimeout(300);
    m = await menu();
    assert.equal(m.masonryChecked, true, 'Masonry switch turns back on');
    const on = await assertMasonry(page, 'gear Masonry back on');
    assert.equal(on.thumbMax, 360, 'XL is still selected after Masonry comes back');
    assert.equal(on.geo.columns, 3);
    assert.match(on.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'XL is still on the rebuilt masonry grid');
    assert.equal(await storage('monbooru-masonry.enabled'), '1');
    assert.equal(await storage('monbooru-masonry.thumb-size'), 'xl');
    assert.deepEqual(await thumbPressed(), expectPressed('xl'));

    // Tidy up: the menu closes on Escape and a native S click on the ramp
    // leaves XL; native S stays selected for the tests that follow.
    await page.keyboard.press('Escape');
    m = await menu();
    assert.equal(m.open, false);
    await page.click('#thumb-size-ramp button[data-thumb="s"]');
    await waitThumbMax(140);
    await page.waitForTimeout(300);
    assert.equal(await storage('monbooru-masonry.thumb-size'), 's');
    assert.equal(await storage('monbooru-masonry.native-thumb-size'), 's');
    const tidy = await assertMasonry(page, 'tidy S / Grid available');
    assert.match(tidy.gridClass, /(^|\s)thumb-sm(\s|$)/);
    assert.doesNotMatch(tidy.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/);
    assert.deepEqual(await thumbPressed(), expectPressed('s'));
  });

  await t.test('sets the default sort and direction from the gear menu and saves them', async () => {
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true, 'the gear opens the panel');
    assert.equal(m.sortChecked, true, 'Default sort is on');
    const sortSelect = page.locator('.mtm-settings-panel select[data-sort-select="sort"]');
    const orderSelect = page.locator('.mtm-settings-panel select[data-sort-select="order"]');

    await sortSelect.selectOption('order');
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true, 'changing a sort select keeps the panel open');
    assert.equal(m.sortChecked, true, 'Default sort stays on');
    assert.equal(m.sortValue, 'order');
    assert.equal(m.orderValue, 'asc', 'Collection order switches the direction to ascending');
    assert.equal(m.orderDisabled, true, 'Collection order locks the direction');
    assert.equal(await storage('monbooru-tweaks.sort-enabled'), '1');
    assert.equal(await storage('monbooru-tweaks.sort'), 'order');
    assert.equal(await storage('monbooru-tweaks.sort-order'), 'asc');

    await sortSelect.selectOption('filesize');
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.sortValue, 'filesize');
    assert.equal(m.orderDisabled, false, 'leaving Collection order unlocks the direction');
    assert.equal(await storage('monbooru-tweaks.sort'), 'filesize');

    await orderSelect.selectOption('desc');
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.orderValue, 'desc');
    assert.equal(await storage('monbooru-tweaks.sort-order'), 'desc');

    // The switch turns the default sort off without forgetting the choice,
    // and Masonry / XL are untouched.
    await tweak('sort').click();
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true);
    assert.equal(m.sortChecked, false, 'Default sort switch turns off');
    assert.equal(m.masonryChecked, true, 'Masonry is untouched');
    assert.equal(m.detailMargin, '28', 'the picture margin is untouched');
    assert.equal(m.sortValue, 'filesize', 'the chosen sort is remembered while off');
    assert.equal(await storage('monbooru-tweaks.sort-enabled'), '0');
    assert.equal(await storage('monbooru-tweaks.sort'), 'filesize');

    await tweak('sort').click();
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.sortChecked, true, 'Default sort switch turns back on');
    assert.equal(await storage('monbooru-tweaks.sort-enabled'), '1');

    // Leave the sort back on the built-in default.
    await sortSelect.selectOption('newest');
    await orderSelect.selectOption('desc');
    await page.keyboard.press('Escape');
    m = await menu();
    assert.equal(m.open, false, 'Escape closes the panel');
    assert.equal(await storage('monbooru-tweaks.sort'), 'newest');
    assert.equal(await storage('monbooru-tweaks.sort-order'), 'desc');
  });

  await t.test('sets the picture margin from the gear menu and saves it', async () => {
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true, 'the gear opens the panel');
    assert.equal(m.detailMargin, '28', 'Picture margin starts at 28px');
    assert.equal(m.detailMarginText, '28px');
    const setRange = (value) => page.evaluate((v) => {
      const input = document.querySelector('.mtm-settings-panel input[data-detail-margin]');
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await page.evaluate(() => {
      window.__tweaksEvents = [];
      window.addEventListener('monbooru-tweaks:changed', (event) => window.__tweaksEvents.push(event.detail));
    });

    // 76px is on the slider's 4px step grid: the picture gets more space
    // above and below it, and the value is saved as a number of pixels.
    await setRange(76);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true, 'moving the slider keeps the panel open');
    assert.equal(m.detailMargin, '76', 'the slider keeps its value');
    assert.equal(m.detailMarginText, '76px', 'the readout follows the slider');
    assert.equal(m.masonryChecked, true, 'Masonry is untouched by the slider');
    assert.equal(m.sortChecked, true, 'Default sort is untouched by the slider');
    assert.equal(m.sortValue, 'newest', 'the chosen sort is untouched by the slider');
    assert.deepEqual(m.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the slider does not add a switch row');
    assert.equal(m.previewsChecked, true, 'Prev / next previews is untouched by the margin slider');
    assert.equal(m.range.value, '120', 'Preview size is untouched by the margin slider');
    assert.equal(m.prefetch.value, '2', 'Prefetch is untouched by the margin slider');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), '76', 'the picture margin is saved under the shared key');
    assert.equal(await storage('monbooru-masonry.enabled'), '1', 'Masonry storage is untouched');
    assert.equal(await storage('monbooru-masonry.thumb-size'), 's', 'thumbnail storage is untouched');
    assert.equal(await storage('monbooru-tweaks.sort'), 'newest', 'sort storage is untouched');
    const events = await page.evaluate(() => window.__tweaksEvents.slice());
    assert.ok(events.some((detail) => detail && detail.detailMargin === 76), 'the page is told about the new picture margin straight away');

    // The slider goes all the way down to 0px.
    await setRange(0);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.detailMargin, '0', 'the slider goes down to 0px');
    assert.equal(m.detailMarginText, '0px');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), '0');

    // A margin arriving from elsewhere is clamped to 0-200 without being
    // written back over the saved value.
    const external = (value) => page.evaluate((v) => {
      window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMargin: v } }));
    }, value);
    await external(500);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.detailMargin, '200', 'above 200px is clamped to 200px');
    assert.equal(m.detailMarginText, '200px');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), '0', 'an out-of-range value from elsewhere does not rewrite the saved margin');
    await external(-40);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.detailMargin, '0', 'below 0px is clamped to 0px');
    assert.equal(m.detailMarginText, '0px');
    await setRange(200);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.detailMargin, '200', 'the slider goes up to 200px');
    assert.equal(m.detailMarginText, '200px');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), '200');

    // Put the default back and close the panel.
    await setRange(28);
    await page.waitForTimeout(120);
    await page.keyboard.press('Escape');
    m = await menu();
    assert.equal(m.open, false, 'Escape closes the panel');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), '28', 'the picture margin is back at the default');
    await page.evaluate(() => {
      localStorage.removeItem('monbooru-tweaks.detail-margin');
    });
  });

  await t.test('turns Move tags and annotations off and on from the gear menu', async () => {
    const KEY = 'monbooru-tweaks.detail-move-tags';
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true, 'the gear opens the panel');
    assert.equal(m.moveChecked, true, 'Move tags and annotations starts on');
    assert.equal(m.moveTitle, 'Move tags and annotations');
    assert.equal(m.masonryChecked, true, 'Masonry is untouched before the toggle');
    assert.equal(m.sortChecked, true, 'Default sort is untouched before the toggle');
    assert.equal(m.detailMargin, '28', 'Picture margin is untouched before the toggle');
    const marginBefore = await storage('monbooru-tweaks.detail-margin');
    const masonryBefore = await storage('monbooru-masonry.enabled');
    const sortBefore = await storage('monbooru-tweaks.sort-enabled');
    await page.evaluate(() => {
      window.__tweaksEvents = [];
      window.addEventListener('monbooru-tweaks:changed', (event) => window.__tweaksEvents.push(event.detail));
    });

    await tweak('detailMoveTags').click();
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true, 'toggling keeps the panel open');
    assert.equal(m.moveChecked, false, 'Move tags and annotations turns off');
    assert.equal(m.masonryChecked, true, 'Masonry is untouched by the toggle');
    assert.equal(m.sortChecked, true, 'Default sort is untouched by the toggle');
    assert.equal(m.sortValue, 'newest', 'the chosen sort is untouched by the toggle');
    assert.equal(m.detailMargin, '28', 'Picture margin is untouched by the toggle');
    assert.equal(await storage(KEY), '0', 'the toggle is saved under the shared fallback key');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), marginBefore, 'margin storage is untouched');
    assert.equal(await storage('monbooru-masonry.enabled'), masonryBefore, 'Masonry storage is untouched');
    assert.equal(await storage('monbooru-tweaks.sort-enabled'), sortBefore, 'sort storage is untouched');
    assert.equal(await page.locator('.thumb-grid.monbooru-masonry-ready').count(), 1, 'the gallery stays in Masonry');
    let events = await page.evaluate(() => window.__tweaksEvents.slice());
    assert.ok(events.some((detail) => detail && detail.detailMoveTags === false), 'the page is told about the toggle straight away');
    assert.ok(events.every((detail) => !detail || !('detailMargin' in detail)), 'the toggle event does not mention the picture margin');
    assert.ok(events.every((detail) => !detail || !('enabled' in detail)), 'the toggle event does not mention Masonry');

    await tweak('detailMoveTags').click();
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.moveChecked, true, 'Move tags and annotations turns back on');
    assert.equal(await storage(KEY), '1', 'turning the toggle on is saved too');
    events = await page.evaluate(() => window.__tweaksEvents.slice());
    assert.ok(events.some((detail) => detail && detail.detailMoveTags === true), 'turning it back on is announced too');

    // A change made elsewhere (the popup, another tab) updates the switch
    // live without writing anything back.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMoveTags: false } })));
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.moveChecked, false, 'an external change updates the gear switch');
    assert.equal(await storage(KEY), '1', 'an external change arriving as an event does not rewrite the saved value');

    await page.evaluate((key) => {
      localStorage.setItem(key, '0');
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: '0' }));
    }, KEY);
    await page.waitForTimeout(150);
    assert.equal((await menu()).moveChecked, false, 'a storage event for the fallback key updates the gear switch');
    await page.evaluate((key) => {
      localStorage.setItem(key, '1');
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: '1' }));
    }, KEY);
    await page.waitForTimeout(150);
    assert.equal((await menu()).moveChecked, true, 'a storage event turns the gear switch back on');

    await page.keyboard.press('Escape');
    m = await menu();
    assert.equal(m.open, false, 'Escape closes the panel');
    assert.equal(await storage(KEY), '1', 'Move tags and annotations ends back on');
    await page.evaluate((key) => localStorage.removeItem(key), KEY);
  });

  await t.test('sets Prev / next previews, Preview size and Prefetch from the gear menu and saves them', async () => {
    const PREVIEWS_KEY = 'monbooru-tweaks.detail-previews';
    const SIZE_KEY = 'monbooru-tweaks.preview-size';
    const PREFETCH_KEY = 'monbooru-tweaks.prefetch-count';
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true, 'the gear opens the panel');
    assert.equal(m.previewsChecked, true, 'Prev / next previews starts on');
    assert.equal(m.range.value, '120');
    assert.equal(m.prefetch.value, '2');
    const setRange = (attr, value) => page.evaluate((args) => {
      const input = document.querySelector('.mtm-settings-panel input[' + args.attr + ']');
      input.value = String(args.value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, { attr, value });
    await page.evaluate(() => {
      window.__tweaksEvents = [];
      window.addEventListener('monbooru-tweaks:changed', (event) => window.__tweaksEvents.push(event.detail));
    });

    // Preview size: 160px is on the 8px step grid, saved as a number.
    await setRange('data-preview-size', 160);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true, 'moving the Preview size slider keeps the panel open');
    assert.equal(m.range.value, '160', 'the Preview size slider keeps its value');
    assert.equal(m.range.text, '160px', 'the Preview size readout follows the slider');
    assert.equal(m.range.valuetext, '160px');
    assert.equal(m.masonryChecked, true, 'Masonry is untouched by the preview sliders');
    assert.equal(m.sortChecked, true, 'Default sort is untouched by the preview sliders');
    assert.equal(m.moveChecked, true, 'Move tags and annotations is untouched by the preview sliders');
    assert.equal(m.previewsChecked, true, 'Prev / next previews is untouched by the Preview size slider');
    assert.equal(m.detailMargin, '28', 'Picture margin is untouched by the preview sliders');
    assert.equal(m.prefetch.value, '2', 'Prefetch is untouched by the Preview size slider');
    assert.deepEqual(m.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the sliders do not add a switch row');
    assert.equal(await storage(SIZE_KEY), '160', 'the preview size is saved under its fallback key');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), null, 'margin storage is untouched by the preview size slider');
    let events = await page.evaluate(() => window.__tweaksEvents.slice());
    assert.ok(events.some((detail) => detail && detail.previewSize === 160), 'the page is told about the new preview size straight away');
    assert.ok(events.every((detail) => !detail || !('prefetchCount' in detail)), 'the preview size event does not mention the prefetch count');

    // Prefetch: 4 images, then 1 (singular) and 0 (off).
    await setRange('data-prefetch-count', 4);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.prefetch.value, '4', 'the Prefetch slider keeps its value');
    assert.equal(m.prefetch.text, '4 images', 'the Prefetch readout is plural for more than one image');
    assert.equal(m.range.value, '160', 'Preview size is untouched by the Prefetch slider');
    assert.equal(await storage(PREFETCH_KEY), '4', 'the prefetch count is saved under its fallback key');
    assert.equal(await storage(SIZE_KEY), '160', 'preview size storage is untouched by the Prefetch slider');
    events = await page.evaluate(() => window.__tweaksEvents.slice());
    assert.ok(events.some((detail) => detail && detail.prefetchCount === 4), 'the page is told about the new prefetch count straight away');
    assert.ok(events.every((detail) => !detail || !('previewSize' in detail) || detail.prefetchCount === undefined), 'the prefetch event does not mention the preview size');
    await setRange('data-prefetch-count', 1);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.prefetch.value, '1');
    assert.equal(m.prefetch.text, '1 image', 'the Prefetch readout is singular for one image');
    assert.equal(m.prefetch.valuetext, '1 image');
    assert.equal(await storage(PREFETCH_KEY), '1');
    await setRange('data-prefetch-count', 0);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.prefetch.value, '0');
    assert.equal(m.prefetch.text, 'Off', 'the Prefetch readout says Off at 0');
    assert.equal(m.prefetch.valuetext, 'Off');
    assert.equal(await storage(PREFETCH_KEY), '0');

    // Values arriving from elsewhere are clamped to each slider's range
    // without being written back over the saved fallback keys.
    const external = (detail) => page.evaluate((d) => {
      window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: d }));
    }, detail);
    await external({ previewSize: 999 });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.range.value, '240', 'a preview size above 240 is clamped to 240px');
    assert.equal(m.range.text, '240px');
    assert.equal(await storage(SIZE_KEY), '160', 'an out-of-range preview size from elsewhere does not rewrite the saved size');
    await external({ previewSize: -5 });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.range.value, '64', 'a preview size below 64 is clamped to 64px');
    assert.equal(m.range.text, '64px');
    assert.equal(await storage(SIZE_KEY), '160', 'an out-of-range preview size from elsewhere does not rewrite the saved size');
    await external({ prefetchCount: 99 });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.prefetch.value, '10', 'a prefetch count above 10 is clamped to 10');
    assert.equal(m.prefetch.text, '10 images');
    assert.equal(await storage(PREFETCH_KEY), '0', 'an out-of-range prefetch count from elsewhere does not rewrite the saved count');
    await external({ prefetchCount: -3 });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.prefetch.value, '0', 'a prefetch count below 0 is clamped to 0 (off)');
    assert.equal(m.prefetch.text, 'Off');
    assert.equal(await storage(PREFETCH_KEY), '0', 'an out-of-range prefetch count from elsewhere does not rewrite the saved count');

    // Prev / next previews toggles off and on, saving the fallback key and
    // leaving the other preferences alone.
    const before = {
      sort: await storage('monbooru-tweaks.sort-enabled'),
      margin: await storage('monbooru-tweaks.detail-margin'),
      move: await storage('monbooru-tweaks.detail-move-tags')
    };
    await page.evaluate(() => { window.__tweaksEvents = []; });
    await tweak('detailPreviews').click();
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true, 'toggling keeps the panel open');
    assert.equal(m.previewsChecked, false, 'Prev / next previews turns off');
    assert.equal(m.masonryChecked, true, 'Masonry is untouched by the previews toggle');
    assert.equal(m.sortChecked, true, 'Default sort is untouched by the previews toggle');
    assert.equal(m.moveChecked, true, 'Move tags and annotations is untouched by the previews toggle');
    assert.equal(await storage(PREVIEWS_KEY), '0', 'the previews toggle is saved under its fallback key');
    assert.equal(await storage('monbooru-tweaks.sort-enabled'), before.sort, 'sort storage is untouched by the previews toggle');
    assert.equal(await storage('monbooru-tweaks.detail-margin'), before.margin, 'margin storage is untouched by the previews toggle');
    assert.equal(await storage('monbooru-tweaks.detail-move-tags'), before.move, 'move-tags storage is untouched by the previews toggle');
    events = await page.evaluate(() => window.__tweaksEvents.slice());
    assert.ok(events.some((detail) => detail && detail.detailPreviews === false), 'the page is told about the previews toggle straight away');
    assert.ok(events.every((detail) => !detail || !('detailMoveTags' in detail)), 'the previews event does not mention Move tags and annotations');
    await tweak('detailPreviews').click();
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.previewsChecked, true, 'Prev / next previews turns back on');
    assert.equal(await storage(PREVIEWS_KEY), '1', 'turning the previews toggle on is saved too');

    // A change made elsewhere updates the switch and sliders live without
    // writing anything back.
    await external({ detailPreviews: false });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.previewsChecked, false, 'an external change updates the previews switch');
    assert.equal(await storage(PREVIEWS_KEY), '1', 'an external event does not rewrite the saved toggle');
    await page.evaluate((key) => {
      localStorage.setItem(key, '1');
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: '1' }));
    }, PREVIEWS_KEY);
    await page.waitForTimeout(150);
    assert.equal((await menu()).previewsChecked, true, 'a storage event for the fallback key updates the previews switch');
    await page.evaluate((key) => {
      localStorage.setItem('monbooru-tweaks.preview-size', '96');
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: '96' }));
    }, SIZE_KEY);
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.range.value, '96', 'a storage event for the preview size fallback key updates the slider');
    assert.equal(m.range.text, '96px');
    await page.evaluate(() => {
      localStorage.setItem('monbooru-tweaks.prefetch-count', '3');
      window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.prefetch-count', newValue: '3' }));
    });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.prefetch.value, '3', 'a storage event for the prefetch fallback key updates the slider');
    assert.equal(m.prefetch.text, '3 images');

    // Put the defaults back and close the panel.
    await setRange('data-preview-size', 120);
    await setRange('data-prefetch-count', 2);
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    m = await menu();
    assert.equal(m.open, false, 'Escape closes the panel');
    assert.equal(await storage(SIZE_KEY), '120', 'the preview size is back at the default');
    assert.equal(await storage(PREFETCH_KEY), '2', 'the prefetch count is back at the default');
    await page.evaluate((keys) => keys.forEach((key) => localStorage.removeItem(key)), [PREVIEWS_KEY, SIZE_KEY, PREFETCH_KEY]);
  });

  await t.test('stays inside a phone viewport without causing overflow while open', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(350);
    await gear.click();
    let m = await menu();
    assert.equal(m.open, true);
    assert.ok(m.panelLeft >= -0.5, 'open panel starts inside the left edge (left=' + m.panelLeft + ')');
    assert.ok(m.panelRight <= m.viewportW + 0.5, 'open panel ends inside the right edge (right=' + m.panelRight + ')');
    assert.ok(m.panelTop >= -0.5 && m.panelBottom <= m.viewportH + 0.5, 'open panel fits vertically (top=' + m.panelTop + ', bottom=' + m.panelBottom + ', vh=' + m.viewportH + ')');
    assert.equal(m.panelOverflowY, 'auto', 'the panel scrolls when its content is taller than the room below the gear');
    assert.match(m.panelMaxHeight, /^\d+px$/, 'the panel height is capped to the room below the gear (' + m.panelMaxHeight + ')');
    assert.ok(m.panelBottom <= m.viewportH + 0.5, 'the capped panel stays inside the phone viewport');
    assert.ok(m.buttonLeft >= -0.5 && m.buttonRight <= m.viewportW + 0.5, 'gear stays on screen');
    assert.equal(m.overlapSelect, false, 'the gear does not overlap Select mode on a phone');
    assert.ok(m.scrollWidth <= m.viewportW + 1, 'opening the menu does not cause horizontal scroll (scrollWidth=' + m.scrollWidth + ')');
    const phone = await assertMasonry(page, 'phone with the menu open');
    assert.equal(phone.geo.columns, 2);
    assert.ok(m.panelTop >= m.buttonBottom - 0.5, 'the panel opens below the gear');
    assert.ok(phone.scrollWidth <= phone.viewportWidth + 1, 'the masonry layout still has no horizontal overflow');

    // On a phone the pager wraps onto its own line after the view prefs, so
    // it keeps the page count visible but drops the divider that only makes
    // sense when it sits beside the gear.
    const phonePager = await pagerInfo(page);
    assert.equal(phonePager.rowCount, 1, 'the phone keeps one pager in the status row');
    assert.equal(phonePager.gridCount, 0, 'the phone pager is not left inside the grid');
    assert.equal(phonePager.controls, 1, 'the phone pager keeps its controls');
    assert.equal(phonePager.hasClass, true, 'the phone pager carries the placement class');
    assert.match(phonePager.rowText, /Page 1 \/ 2/, 'the phone still shows the page count');
    assert.equal(phonePager.order, '2', 'the pager is ordered after the view prefs on a phone');
    assert.equal(phonePager.divider.display, 'none', 'the divider is hidden when the pager wraps away from the gear');
    assert.equal(phonePager.overlapSettings, false, 'the wrapped pager does not overlap the gear');
    assert.equal(phonePager.overlapSelect, false, 'the wrapped pager does not overlap Select mode');
    assert.ok(phonePager.viewPrefs && phonePager.pager.top >= phonePager.viewPrefs.bottom - 0.5,
      'the wrapped pager starts below the view prefs (pager=' + (phonePager.pager && phonePager.pager.top) + ', prefs=' + (phonePager.viewPrefs && phonePager.viewPrefs.bottom) + ')');
    assert.ok(phonePager.pager.top >= phonePager.settings.bottom - 0.5, 'the wrapped pager starts below the gear');
    assert.ok(phonePager.pager.left >= -0.5 && phonePager.pager.right <= phonePager.viewportWidth + 0.5,
      'the wrapped pager stays inside the phone viewport');
    assert.ok(phonePager.scrollWidth <= phonePager.viewportWidth + 1,
      'the wrapped pager causes no horizontal scroll (scrollWidth=' + phonePager.scrollWidth + ')');

    // All five switches are usable on a phone, and there is no XL switch:
    // XL is still picked from the Thumbs ramp below the toolbar.
    await tweak('detailMoveTags').click();
    await page.waitForTimeout(150);
    assert.equal((await menu()).moveChecked, false, 'the Move tags and annotations switch works on a phone');
    assert.equal(await storage('monbooru-tweaks.detail-move-tags'), '0');
    await tweak('detailMoveTags').click();
    await page.waitForTimeout(150);
    assert.equal((await menu()).moveChecked, true, 'the Move tags and annotations switch turns back on');
    assert.equal(await storage('monbooru-tweaks.detail-move-tags'), '1');
    await tweak('detailPreviews').click();
    await page.waitForTimeout(150);
    assert.equal((await menu()).previewsChecked, false, 'the Prev / next previews switch works on a phone');
    assert.equal(await storage('monbooru-tweaks.detail-previews'), '0');
    await tweak('detailPreviews').click();
    await page.waitForTimeout(150);
    assert.equal((await menu()).previewsChecked, true, 'the Prev / next previews switch turns back on');
    assert.equal(await storage('monbooru-tweaks.detail-previews'), '1');
    await page.evaluate(() => {
      const size = document.querySelector('.mtm-settings-panel input[data-preview-size]');
      const prefetch = document.querySelector('.mtm-settings-panel input[data-prefetch-count]');
      size.value = '144';
      size.dispatchEvent(new Event('input', { bubbles: true }));
      prefetch.value = '3';
      prefetch.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(150);
    m = await menu();
    assert.equal(m.open, true, 'moving the preview sliders keeps the phone panel open');
    assert.equal(m.range.value, '144', 'the Preview size slider works on a phone');
    assert.equal(m.range.text, '144px');
    assert.equal(m.prefetch.value, '3', 'the Prefetch slider works on a phone');
    assert.equal(m.prefetch.text, '3 images');
    assert.equal(await storage('monbooru-tweaks.preview-size'), '144');
    assert.equal(await storage('monbooru-tweaks.prefetch-count'), '3');
    assert.ok(m.panelBottom <= m.viewportH + 0.5, 'the phone panel still fits inside the viewport with the sliders in use (bottom=' + m.panelBottom + ', vh=' + m.viewportH + ')');
    assert.equal(m.panelOverflowY, 'auto', 'the phone panel can scroll to its lower controls');
    await page.evaluate(() => {
      const size = document.querySelector('.mtm-settings-panel input[data-preview-size]');
      const prefetch = document.querySelector('.mtm-settings-panel input[data-prefetch-count]');
      size.value = '120';
      size.dispatchEvent(new Event('input', { bubbles: true }));
      prefetch.value = '2';
      prefetch.dispatchEvent(new Event('input', { bubbles: true }));
      ['monbooru-tweaks.detail-previews', 'monbooru-tweaks.preview-size', 'monbooru-tweaks.prefetch-count'].forEach((key) => localStorage.removeItem(key));
    });
    await page.waitForTimeout(120);
    await tweak('sort').click();
    await page.waitForTimeout(150);
    assert.equal((await menu()).sortChecked, false, 'the Default sort switch works on a phone');
    await tweak('sort').click();
    await page.waitForTimeout(150);
    assert.equal((await menu()).sortChecked, true, 'the Default sort switch turns back on');
    await tweak('masonry').click();
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      return grid && !grid.classList.contains('monbooru-masonry-grid') && !grid.classList.contains('monbooru-masonry-ready');
    });
    await page.waitForTimeout(250);
    assert.equal((await menu()).masonryChecked, false, 'the Masonry switch works on a phone');
    await tweak('masonry').click();
    await waitForMasonry(page);
    await page.waitForTimeout(300);
    assert.equal((await menu()).masonryChecked, true, 'the Masonry switch turns back on');
    assert.equal((await menu()).xlControls, 0, 'the phone gear has no XL checkbox');
    await page.keyboard.press('Escape');

    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitThumbMax(360);
    await page.waitForTimeout(300);
    const phoneXl = await assertMasonry(page, 'phone XL on');
    assert.equal(phoneXl.thumbMax, 360, 'XL uses the 360px column cap on a phone');
    assert.match(phoneXl.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/, 'the phone ramp turns XL on');
    assert.equal(await storage('monbooru-masonry.thumb-size'), 'xl');
    assert.equal(await storage('monbooru-masonry.native-thumb-size'), 's', 'the native S choice is kept while XL is on');
    assert.deepEqual(await thumbPressed(), expectPressed('xl'));
    await page.click('#thumb-size-ramp button[data-thumb="s"]');
    await waitThumbMax(140);
    await page.waitForTimeout(300);
    const phoneS = await assertMasonry(page, 'phone native S clears XL');
    assert.match(phoneS.gridClass, /(^|\s)thumb-sm(\s|$)/, 'native S is back on a phone');
    assert.doesNotMatch(phoneS.gridClass, /(^|\s)mtm-thumb-xl(\s|$)/);
    assert.equal(await storage('monbooru-masonry.thumb-size'), 's');
    assert.deepEqual(await thumbPressed(), expectPressed('s'));

    assert.equal((await menu()).open, false, 'picking a thumbnail size leaves the gear closed');
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.waitForTimeout(350);
    await assertMasonry(page, 'desktop restored after phone menu');
  });

  await t.test('reports no script errors during the settings-menu run', () => {
    assert.deepEqual(errors, []);
  });
});

test('autoplay plays GIF and video cards in Grid and Masonry', { skip: BROWSER_PATH ? false : 'No Chrome/Edge found; set CHROME_PATH to run browser tests' }, async (t) => {
  const fixture = await startFixtureServer();
  const browser = await chromium.launch({ executablePath: BROWSER_PATH, headless: true });
  // A short window puts the last row of the tall autoplay page below the fold.
  const context = await browser.newContext({ viewport: { width: 1000, height: 300 } });
  const page = await context.newPage();
  const errors = [];
  // Only script errors: the broken clip deliberately answers 404.
  page.on('pageerror', (error) => errors.push(String(error)));

  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => fixture.server.close(resolve));
  });

  await page.goto(fixture.url, { waitUntil: 'load' });
  await page.evaluate(() => window.loadGallery('auto'));
  await page.waitForFunction(() => {
    const grid = document.querySelector('.thumb-grid');
    return !!(grid && grid.querySelectorAll('.thumb-card').length === 25 && grid.querySelector('.thumb-card[data-id="125"]'));
  });
  await injectAddon(page);
  await waitForMasonry(page);

  const readCards = () => page.evaluate(() => Array.from(document.querySelectorAll('.thumb-grid .thumb-card')).map((card) => {
    const img = card.querySelector('.thumb-img');
    return {
      id: card.dataset.id,
      hover: card.getAttribute('data-hover') || '',
      src: img.src,
      playing: card.classList.contains('mtm-autoplay'),
      hovering: img.dataset.hovering || '',
      orig: img.dataset.orig || '',
      complete: img.complete,
      nw: img.naturalWidth,
      nh: img.naturalHeight
    };
  }));
  const cardById = async (id) => (await readCards()).find((c) => c.id === id);
  const waitForPlaying = (index, hoverPart) => page.waitForFunction((args) => {
    const card = document.querySelectorAll('.thumb-grid .thumb-card')[args.index];
    if (!card) return false;
    const img = card.querySelector('.thumb-img');
    return !!(card.classList.contains('mtm-autoplay') && img
      && img.src.indexOf(args.hoverPart) >= 0 && img.complete && img.naturalWidth > 0);
  }, { index, hoverPart }, { timeout: 10000 });
  const waitForStill = (index, stillPart) => page.waitForFunction((args) => {
    const card = document.querySelectorAll('.thumb-grid .thumb-card')[args.index];
    if (!card) return false;
    const img = card.querySelector('.thumb-img');
    return !!(!card.classList.contains('mtm-autoplay') && img
      && img.src.indexOf(args.stillPart) >= 0 && img.complete && img.naturalWidth > 0);
  }, { index, stillPart }, { timeout: 10000 });
  const openGear = async () => {
    await page.click('.gallery-status-row > [data-monbooru-tweaks-settings] .mtm-settings-btn');
    await page.waitForFunction(() => {
      const panel = document.querySelector('.gallery-status-row .mtm-settings-panel');
      return !!(panel && !panel.hidden);
    }, null, { timeout: 10000 });
  };

  await t.test('plays the visible GIF and video cards in Masonry and leaves other cards alone', async () => {
    await waitForPlaying(0, '480x130.svg?preview=1');
    await waitForPlaying(1, '240x360.svg?preview=2');
    // The deliberately missing clip fails: the card must fall back to its still.
    await page.waitForFunction(() => {
      const card = document.querySelectorAll('.thumb-grid .thumb-card')[2];
      const img = card && card.querySelector('.thumb-img');
      return !!(img && img.complete && img.naturalWidth === 300 && img.naturalHeight === 200
        && !card.classList.contains('mtm-autoplay') && img.src.indexOf('300x200.svg?id=103') >= 0);
    }, null, { timeout: 10000 });
    await page.waitForTimeout(250);
    const cards = await readCards();
    assert.equal(cards.length, 25, 'all 25 cards are present');
    const first = cards[0];
    const second = cards[1];
    assert.equal(first.playing, true, 'video card 0 plays automatically');
    assert.match(first.src, /\/thumb\/480x130\.svg\?preview=1$/, 'card 0 shows its animated clip instead of the still');
    assert.equal(first.nw, 480, 'the clip for card 0 is loaded');
    assert.equal(first.nh, 130);
    assert.equal(first.hover, '/thumb/480x130.svg?preview=1', 'the card keeps data-hover for Monbooru\'s own hover swap');
    assert.equal(second.playing, true, 'card 1 plays automatically');
    assert.match(second.src, /\/thumb\/240x360\.svg\?preview=2$/, 'card 1 shows its animated clip');
    assert.equal(second.nw, 240);
    assert.equal(second.nh, 360);
    const broken = cards[2];
    assert.equal(broken.playing, false, 'a broken clip does not keep playing');
    assert.match(broken.src, /\/thumb\/300x200\.svg\?id=103$/, 'the still thumbnail comes back after the clip fails');
    assert.equal(broken.complete, true);
    assert.equal(broken.nw, 300, 'the still is loaded again');
    const plain = cards[3];
    assert.equal(plain.playing, false, 'an ordinary image card is not touched');
    assert.equal(plain.hover, '');
    assert.match(plain.src, /\/thumb\/300x200\.svg\?id=104$/);
    assert.equal(cards.filter((c) => c.playing).length, 2, 'only the two on-screen clips play at the top of the page');
    for (const index of [22, 23, 24]) {
      const below = cards[index];
      assert.equal(below.hover !== '', true, 'card ' + index + ' has a clip');
      assert.equal(below.playing, false, 'a clip far below the fold does not autoplay');
      assert.match(below.src, /\/thumb\/300x200\.svg\?id=/, 'a clip below the fold keeps its still');
    }
    await assertMasonry(page, 'autoplay Masonry');
  });

  await t.test('keeps playing in Grid view', async () => {
    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="grid"]');
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      return !!(grid && !grid.classList.contains('monbooru-masonry-grid'));
    });
    await page.waitForTimeout(250);
    await waitForPlaying(0, '480x130.svg?preview=1');
    await waitForPlaying(1, '240x360.svg?preview=2');
    const cards = await readCards();
    assert.equal(cards[0].playing, true, 'card 0 plays in Grid too');
    assert.equal(cards[1].playing, true, 'card 1 plays in Grid too');
    assert.equal(cards[22].playing, false, 'cards far below the fold stay still in Grid');
    assert.equal(cards[2].playing, false, 'the broken clip stays on its still in Grid');
    await page.waitForTimeout(200);
    const grid = await measure(page);
    assertNativeGrid(grid, 'autoplay Grid');
  });

  await t.test('plays clips as they scroll into view and restores the still when they leave', async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await waitForPlaying(24, '450x300.svg?preview=6');
    await waitForPlaying(23, '300x450.svg?preview=5');
    await waitForPlaying(22, '600x400.svg?preview=4');
    await waitForStill(0, '300x200.svg?id=101');
    await waitForStill(1, '300x200.svg?id=102');
    await page.waitForTimeout(250);
    let cards = await readCards();
    assert.equal(cards[24].playing, true, 'card 24 plays after scrolling into view');
    assert.equal(cards[23].playing, true, 'card 23 plays after scrolling into view');
    assert.equal(cards[22].playing, true, 'card 22 plays after scrolling into view');
    assert.equal(cards[0].playing, false, 'card 0 stops when it scrolls out of view');
    assert.match(cards[0].src, /\/thumb\/300x200\.svg\?id=101$/, 'card 0 gets its still back when it leaves the viewport');
    assert.equal(cards[3].playing, false, 'ordinary cards still play nothing');

    await page.evaluate(() => window.scrollTo(0, 0));
    await waitForPlaying(0, '480x130.svg?preview=1');
    await waitForStill(24, '300x200.svg?id=125');
    await waitForStill(23, '300x200.svg?id=124');
    await page.waitForTimeout(200);
    cards = await readCards();
    assert.equal(cards[0].playing, true, 'card 0 autoplays again after scrolling back');
    assert.equal(cards[24].playing, false, 'card 24 stops when scrolled away');
    assert.match(cards[24].src, /\/thumb\/300x200\.svg\?id=125$/, 'card 24 gets its still back');
    assert.equal(cards[23].playing, false);
  });

  await t.test('turns off and on from the gear and leaves native hover working', async () => {
    await openGear();
    const autoplaySwitch = page.locator('.mtm-settings-panel input[data-tweak="autoplay"]');
    assert.equal(await autoplaySwitch.isChecked(), true, 'the Autoplay switch starts on');
    await autoplaySwitch.click();
    await waitForStill(0, '300x200.svg?id=101');
    await waitForStill(1, '300x200.svg?id=102');
    await page.waitForTimeout(200);
    let cards = await readCards();
    assert.equal(cards.filter((c) => c.playing).length, 0, 'turning Autoplay off restores every still');
    assert.equal(await page.evaluate(() => localStorage.getItem('monbooru-tweaks.autoplay')), '0', 'the off choice is saved under the fallback key');
    assert.equal(await autoplaySwitch.isChecked(), false, 'the switch reads off');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => {
      const panel = document.querySelector('.gallery-status-row .mtm-settings-panel');
      return !!(panel && panel.hidden);
    }, null, { timeout: 10000 });

    // Monbooru's own hover preview still works on the still card while
    // autoplay is off, and the card does not start playing.
    const hoverCard = page.locator('.thumb-card[data-hover]').first();
    await hoverCard.hover();
    await page.waitForFunction(() => {
      const img = document.querySelector('.thumb-card[data-hover] .thumb-img');
      return !!(img && img.dataset.hovering === '1' && img.src.indexOf('480x130.svg?preview=1') >= 0 && img.complete && img.naturalWidth === 480);
    }, null, { timeout: 10000 });
    cards = await readCards();
    assert.equal(cards[0].playing, false, 'hovering with autoplay off does not add the autoplay class');
    assert.equal(cards[0].hovering, '1', 'Monbooru\'s hover preview is active');
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => {
      const card = document.querySelector('.thumb-card[data-hover]');
      const img = card && card.querySelector('.thumb-img');
      return !!(img && !img.dataset.hovering && img.src.indexOf('300x200.svg?id=101') >= 0 && img.complete && img.naturalWidth === 300);
    }, null, { timeout: 10000 });
    assert.equal((await cardById('101')).playing, false, 'the card stays still after hover ends');

    // Back on from the gear: the visible clips resume, the failed one stays still.
    await page.evaluate(() => window.scrollTo(0, 0));
    await openGear();
    await page.locator('.mtm-settings-panel input[data-tweak="autoplay"]').click();
    await waitForPlaying(0, '480x130.svg?preview=1');
    await waitForPlaying(1, '240x360.svg?preview=2');
    assert.equal(await page.evaluate(() => localStorage.getItem('monbooru-tweaks.autoplay')), '1', 'the on choice is saved under the fallback key');
    cards = await readCards();
    assert.equal(cards[2].playing, false, 'a clip that failed once is not retried while the card stays on the page');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  });

  await t.test('keeps native hover in step while autoplay is playing', async () => {
    const hoverCard = page.locator('.thumb-card[data-hover]').first();
    await hoverCard.hover();
    await page.waitForFunction(() => {
      const card = document.querySelector('.thumb-card[data-hover]');
      const img = card && card.querySelector('.thumb-img');
      return !!(img && img.dataset.hovering === '1' && img.src.indexOf('480x130.svg?preview=1') >= 0);
    }, null, { timeout: 10000 });
    let first = await cardById('101');
    assert.equal(first.playing, true, 'the card keeps the autoplay class while hovered');
    assert.equal(first.hovering, '1', 'Monbooru\'s hover swap is marked active');
    assert.match(first.orig, /480x130\.svg\?preview=1$/, 'the hover swap saved the playing clip as its source to restore');
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => {
      const card = document.querySelector('.thumb-card[data-hover]');
      const img = card && card.querySelector('.thumb-img');
      return !!(img && !img.dataset.hovering && img.src.indexOf('480x130.svg?preview=1') >= 0 && card.classList.contains('mtm-autoplay'));
    }, null, { timeout: 10000 });
    first = await cardById('101');
    assert.equal(first.playing, true, 'mouseout leaves the card playing its clip');
    assert.match(first.src, /480x130\.svg\?preview=1$/);
  });

  await t.test('re-tracks GIF and video cards after a pager swap', async () => {
    await page.locator('.mtm-gallery-pager .pagination a[data-load="2"]').click();
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      const first = grid && grid.querySelector('.thumb-card');
      return !!(first && first.dataset.id === '101' && grid.querySelectorAll('.thumb-card').length === 9);
    }, null, { timeout: 10000 });
    await page.waitForTimeout(300);
    const page2 = await readCards();
    assert.equal(page2.every((c) => c.playing === false), true, 'page 2 has no GIF or video cards to play');
    assert.equal(await page.locator('.thumb-card.mtm-autoplay').count(), 0, 'no autoplay state is left over from page 1');

    await page.locator('.mtm-gallery-pager .pagination a[data-load="1"]').click();
    await page.waitForFunction(() => {
      const grid = document.querySelector('.thumb-grid');
      const first = grid && grid.querySelector('.thumb-card');
      return !!(first && first.dataset.id === '1' && grid.querySelectorAll('.thumb-card').length === 16);
    }, null, { timeout: 10000 });
    await page.waitForFunction(() => {
      const card = document.querySelector('.thumb-card[data-hover]');
      const img = card && card.querySelector('.thumb-img');
      return !!(card && card.classList.contains('mtm-autoplay') && img
        && img.src.indexOf('480x130.svg?preview=1') >= 0 && img.complete && img.naturalWidth === 480);
    }, null, { timeout: 10000 });
    assert.equal(await page.locator('.thumb-grid .thumb-card.mtm-autoplay').count(), 1, 'the swapped-in GIF or video card autoplays');
    assert.equal(await page.locator('.thumb-card[data-hover]').count(), 1, 'page 1 brings one GIF or video card');
  });

  await t.test('follows the fallback key and its storage event', async () => {
    await page.evaluate(() => {
      localStorage.setItem('monbooru-tweaks.autoplay', '0');
      window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.autoplay', newValue: '0' }));
    });
    await waitForStill(0, '300x200.svg?id=1');
    assert.equal(await page.locator('.thumb-card.mtm-autoplay').count(), 0, 'a storage event turns autoplay off');
    await page.evaluate(() => {
      localStorage.removeItem('monbooru-tweaks.autoplay');
      window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.autoplay' }));
    });
    await page.waitForFunction(() => {
      const card = document.querySelector('.thumb-card[data-hover]');
      const img = card && card.querySelector('.thumb-img');
      return !!(card && card.classList.contains('mtm-autoplay') && img
        && img.src.indexOf('480x130.svg?preview=1') >= 0 && img.complete && img.naturalWidth === 480);
    }, null, { timeout: 10000 });
    assert.equal(await page.locator('.thumb-card.mtm-autoplay').count(), 1, 'removing the fallback key turns autoplay back on');
  });

  await t.test('reports no script errors during the autoplay run', () => {
    assert.deepEqual(errors, []);
  });
});