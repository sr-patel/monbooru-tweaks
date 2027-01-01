import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { startFixtureServer } from './sort-fixture.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.EXTENSION_CHROME_PATH && existsSync(process.env.EXTENSION_CHROME_PATH)
  ? process.env.EXTENSION_CHROME_PATH
  : null;

const SIZES = [
  [300, 200], [200, 300], [400, 130], [220, 330],
  [300, 300], [480, 180], [260, 340], [300, 170],
  [180, 320], [360, 240], [280, 280], [420, 160]
];

function fixturePage() {
  const cards = SIZES.map(([w, h], i) => '<div class="thumb-card" data-id="' + (i + 1) + '">'
    + '<a href="#image-' + (i + 1) + '" class="thumb-link">'
    + '<img src="/thumb/' + w + 'x' + h + '.svg" alt="image ' + (i + 1) + '" loading="lazy" class="thumb-img">'
    + '</a></div>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Masonry add-on fixture</title><style>'
    + '*{box-sizing:border-box}html,body{margin:0}body{background:#151416;color:#eee;font:13px/1.45 system-ui,sans-serif}'
    + '.gallery-status-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 16px}'
    + '.status-bar{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:12px;color:#aaa}'
    + '.view-prefs,.view-pref{display:inline-flex;align-items:center;gap:6px}'
    + '.pref-ramp{display:inline-flex;gap:1px}'
    + '.pref-ramp button{background:#2b282e;color:#ddd;border:1px solid #45414a;padding:2px 7px;font:inherit;cursor:pointer}'
    + '.pref-ramp button[aria-pressed="true"]{background:#9d2235;color:#fff;border-color:#9d2235}'
    + '#select-mode-btn{background:#2b282e;color:#ddd;border:1px solid #45414a;padding:4px 8px}'
    + '#gallery-grid{padding:0 16px 24px}'
    + '.thumb-grid{--thumb-max:180px;position:relative;display:grid;grid-template-columns:repeat(auto-fill,minmax(clamp(140px,(100% - 16px)/3,var(--thumb-max)),1fr));gap:8px}'
    + '.thumb-card{position:relative;background:#222026;border:1px solid #45414a;overflow:hidden}'
    + '.thumb-card a{display:block}'
    + '.thumb-img{width:100%;aspect-ratio:1;object-fit:cover;display:block;background:#111}'
    + '.thumb-grid.fit-natural .thumb-img{object-fit:contain}'
    + '.thumb-grid.thumb-sm{--thumb-max:140px}.thumb-grid.thumb-lg{--thumb-max:260px}'
    + '</style></head><body>'
    + '<div class="gallery-status-row"><div class="status-bar"><span>12 matches</span><span class="view-prefs">'
    + '<span class="view-pref">Per page <span class="pref-ramp"><button type="button" aria-pressed="true">40</button></span></span>'
    + '<span class="view-pref">Thumbs <span id="thumb-size-ramp" class="pref-ramp" role="group" aria-label="Thumbnail size">'
    + '<button type="button" data-thumb="s" aria-pressed="false" onclick="setThumbSize(\'s\')">S</button>'
    + '<button type="button" data-thumb="m" aria-pressed="true" onclick="setThumbSize(\'m\')">M</button>'
    + '<button type="button" data-thumb="l" aria-pressed="false" onclick="setThumbSize(\'l\')">L</button>'
    + '</span></span>'
    + '</span></div><button type="button" id="select-mode-btn">Select mode</button></div>'
    + '<div id="gallery-grid"><div class="thumb-grid fit-natural">' + cards + '</div></div>'
    + '<script>function setThumbSize(size){var grid=document.querySelector(".thumb-grid");if(grid){grid.classList.toggle("thumb-sm",size==="s");grid.classList.toggle("thumb-lg",size==="l");}document.querySelectorAll("#thumb-size-ramp button").forEach(function(b){b.setAttribute("aria-pressed",String(b.dataset.thumb===size));});}</script>'
    + '</body></html>';
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fixturePage());
      return;
    }
    const match = /^\/thumb\/(\d+)x(\d+)\.svg$/.exec(url.pathname);
    if (match) {
      const w = Number(match[1]);
      const h = Number(match[2]);
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">'
        + '<rect width="100%" height="100%" fill="#334155"/><rect x="' + (w * 0.08) + '" y="' + (h * 0.08)
        + '" width="' + (w * 0.84) + '" height="' + (h * 0.84) + '" rx="12" fill="#e2b06b"/></svg>');
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/' }));
  });
}

function readPage(page) {
  return page.evaluate(() => {
    const grid = document.querySelector('.thumb-grid');
    const cards = Array.from(grid.querySelectorAll('.thumb-card')).map((card) => {
      const r = card.getBoundingClientRect();
      const img = card.querySelector('img.thumb-img');
      const ir = img.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, imgW: ir.width, imgH: ir.height, nw: img.naturalWidth, nh: img.naturalHeight, loading: img.getAttribute('loading') };
    });
    let overlaps = 0;
    for (let a = 0; a < cards.length; a++) {
      for (let b = a + 1; b < cards.length; b++) {
        const p = cards[a];
        const q = cards[b];
        if (p.x < q.right - 0.75 && q.x < p.right - 0.75 && p.y < q.bottom - 0.75 && q.y < p.bottom - 0.75) overlaps++;
      }
    }
    const menu = document.querySelector('.mtm-settings-panel');
    const menuInput = (name) => {
      const input = menu && menu.querySelector('input[data-tweak="' + name + '"]');
      return input ? input.checked : null;
    };
    const menuSelect = (field) => {
      const select = menu && menu.querySelector('select[data-sort-select="' + field + '"]');
      return select ? select.value : null;
    };
    const orderSelect = menu && menu.querySelector('select[data-sort-select="order"]');
    return {
      cls: grid.className,
      inlineHeight: grid.style.height,
      display: getComputedStyle(grid).display,
      masonry: grid.classList.contains('monbooru-masonry-ready'),
      cards,
      overlaps,
      controls: document.querySelectorAll('[data-monbooru-masonry-control]').length,
      pressed: Array.from(document.querySelectorAll('[data-monbooru-masonry-control] button')).map((b) => b.getAttribute('data-masonry-layout') + ':' + b.getAttribute('aria-pressed')),
      fallback: localStorage.getItem('monbooru-masonry.enabled'),
      thumbMax: parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) || 180,
      xl: grid.classList.contains('mtm-thumb-xl'),
      thumbPressed: Array.from(document.querySelectorAll('#thumb-size-ramp button')).map((b) => b.getAttribute('data-thumb') + ':' + b.getAttribute('aria-pressed')),
      fallbackThumb: localStorage.getItem('monbooru-masonry.thumb-size'),
      fallbackNativeThumb: localStorage.getItem('monbooru-masonry.native-thumb-size'),
      settings: document.querySelectorAll('[data-monbooru-tweaks-settings]').length,
      settingsInStatusRow: !!document.querySelector('.gallery-status-row > [data-monbooru-tweaks-settings]'),
      settingsOpen: !!(menu && !menu.hidden),
      settingsMasonry: menuInput('masonry'),
      settingsMove: menuInput('detailMoveTags'),
      settingsPreviews: menuInput('detailPreviews'),
      settingsSwitches: menu ? Array.from(menu.querySelectorAll('input[data-tweak]')).map((input) => input.getAttribute('data-tweak')) : null,
      settingsMargin: menu && menu.querySelector('input[data-detail-margin]') ? menu.querySelector('input[data-detail-margin]').value : null,
      settingsPreviewSize: menu && menu.querySelector('input[data-preview-size]') ? menu.querySelector('input[data-preview-size]').value : null,
      settingsPrefetch: menu && menu.querySelector('input[data-prefetch-count]') ? menu.querySelector('input[data-prefetch-count]').value : null,
      settingsSort: menuInput('sort'),
      settingsSortValue: menuSelect('sort'),
      settingsOrderValue: menuSelect('order'),
      settingsOrderDisabled: orderSelect ? orderSelect.disabled : null
    };
  });
}

async function waitForPage(page, predicate, arg) {
  await page.waitForFunction(predicate, arg, { timeout: 10000 });
  await page.waitForTimeout(250);
}

async function waitForStableMasonry(page) {
  await page.waitForFunction(() => {
    const grid = document.querySelector('.thumb-grid');
    if (!grid || !grid.classList.contains('monbooru-masonry-ready')) return false;
    const images = Array.from(grid.querySelectorAll('img.thumb-img'));
    if (!images.every((img) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)) return false;
    const rects = Array.from(grid.querySelectorAll('.thumb-card')).map((card) => card.getBoundingClientRect());
    for (let a = 0; a < rects.length; a++) {
      for (let b = a + 1; b < rects.length; b++) {
        const p = rects[a];
        const q = rects[b];
        if (p.x < q.right - 0.75 && q.x < p.right - 0.75 && p.y < q.bottom - 0.75 && q.y < p.bottom - 0.75) return false;
      }
    }
    return true;
  }, null, { timeout: 10000 });
  await page.waitForTimeout(250);
}

async function discoverExtensionId(context) {
  const page = await context.newPage();
  await page.goto('chrome://extensions/', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const ids = await page.evaluate(() => {
    const out = [];
    const walk = (root) => {
      if (!root) return;
      for (const el of root.querySelectorAll('*')) {
        if (el.tagName === 'EXTENSIONS-ITEM' && el.id) out.push(el.id);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    return [...new Set(out)];
  });
  await page.close();
  return ids.find((id) => /^[a-p]{32}$/.test(id)) || null;
}

test('unpacked add-on loads, syncs storage with the toolbar popup, and restores Grid', { skip: CHROME ? false : 'Set EXTENSION_CHROME_PATH to a Chrome for Testing binary to run the unpacked add-on test' }, async (t) => {
  const fixture = await startServer();
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'mtm-extension-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROME,
      headless: true,
      viewport: { width: 1000, height: 900 },
      args: ['--disable-extensions-except=' + ROOT, '--load-extension=' + ROOT]
    });
    const errors = [];
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push('page: ' + String(error)));
    await page.goto(fixture.url, { waitUntil: 'load' });
    await waitForStableMasonry(page);

    const active = await readPage(page);
    assert.equal(active.masonry, true, 'content script activates without manual injection');
    assert.equal(active.controls, 1, 'View control is inserted by the content script');
    assert.deepEqual(active.pressed, ['grid:false', 'masonry:true']);
    assert.equal(active.overlaps, 0, 'cards do not overlap');
    assert.equal(new Set(active.cards.map((card) => Math.round(card.x))).size, 5, 'five columns at 1000px with M thumbs');
    assert.ok(active.cards.every((card) => card.loading === 'eager'), 'masonry sets thumbnails eager');
    assert.ok(active.cards.every((card) => Math.abs((card.imgW / card.imgH) - (card.nw / card.nh)) <= 0.01), 'thumbnail ratios are preserved');
    assert.equal(active.fallback, null, 'extension uses chrome.storage, not the page fallback');
    assert.equal(active.settings, 1, 'one Tweaks gear menu is added');
    assert.equal(active.settingsInStatusRow, true, 'the gear menu sits in the gallery status row beside Select mode');
    assert.equal(active.settingsOpen, false, 'the gear menu starts closed');
    assert.equal(active.settingsMasonry, true, 'the gear menu shows Masonry on');
    assert.deepEqual(active.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the gear menu has the Masonry, Autoplay, Default sort, Move tags and annotations and Prev / next previews switches and no XL or top-corner switch');
    assert.equal(active.settingsMove, true, 'the gear menu shows Move tags and annotations on');
    assert.equal(active.settingsPreviews, true, 'the gear menu shows Prev / next previews on');
    assert.equal(active.settingsMargin, '28', 'the gear menu shows the 28px default picture margin');
    assert.equal(active.settingsPreviewSize, '120', 'the gear menu shows the 120px default preview size');
    assert.equal(active.settingsPrefetch, '2', 'the gear menu shows the default prefetch count of 2');
    assert.equal(active.settingsSort, true, 'the gear menu shows Default sort on');
    assert.equal(active.settingsSortValue, 'newest', 'the gear menu shows Date added');
    assert.equal(active.settingsOrderValue, 'desc', 'the gear menu shows newest first');
    assert.equal(active.settingsOrderDisabled, false, 'the gear menu leaves Direction editable');

    const extensionId = await discoverExtensionId(context);
    assert.ok(extensionId, 'unpacked extension id is discoverable');
    const popup = await context.newPage();
    popup.on('pageerror', (error) => errors.push('popup: ' + String(error)));
    await popup.goto('chrome-extension://' + extensionId + '/src/popup.html', { waitUntil: 'load' });
    await popup.waitForTimeout(400);
    const switchBox = popup.locator('#enabled');
    const storage = () => popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.get({ enabled: true, autoplay: true, thumbSize: '', nativeThumbSize: '', detailMargin: 28, detailMoveTags: true, detailPreviews: true, previewSize: 120, prefetchCount: 2 }, resolve)));
    // Storage writes happen after the visual update, so poll until the write
    // lands instead of assuming it beat the next assertion under CPU load.
    const waitForStorage = async (expected) => {
      let current = null;
      for (let attempt = 0; attempt < 100; attempt++) {
        current = await storage();
        if (Object.keys(expected).every((key) => current[key] === expected[key])) return current;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return current;
    };
    assert.equal(await switchBox.isChecked(), true, 'popup Masonry switch starts on');
    assert.equal(await popup.locator('#xlThumbs').count(), 0, 'the popup has no XL switch: XL lives on Monbooru\'s Thumbs ramp');
    assert.equal(await popup.locator('input[type="checkbox"]').count(), 5, 'the popup has just the Masonry, Autoplay, Default sort, Move tags and annotations and Prev / next previews switches');
    assert.equal(await popup.locator('#autoplay').isChecked(), true, 'popup Autoplay switch starts on');
    assert.equal(await popup.locator('#sortEnabled').isChecked(), true, 'popup Default sort switch starts on');
    assert.equal(await popup.locator('#detailMoveTags').isChecked(), true, 'popup Move tags and annotations switch starts on');
    assert.equal(await popup.locator('#detailPreviews').isChecked(), true, 'popup Prev / next previews switch starts on');
    assert.equal(await popup.inputValue('#previewSize'), '120', 'popup Preview size slider starts at 120px');
    assert.equal((await popup.locator('#previewSizeValue').textContent()).trim(), '120px', 'popup Preview size readout starts at 120px');
    assert.equal(await popup.inputValue('#prefetchCount'), '2', 'popup Prefetch slider starts at 2 images');
    assert.equal((await popup.locator('#prefetchCountValue').textContent()).trim(), '2 images', 'popup Prefetch readout starts at 2 images');
    assert.equal(await popup.inputValue('#sort'), 'newest', 'popup Sort by starts on Date added');
    assert.equal(await popup.inputValue('#order'), 'desc', 'popup Direction starts on descending');
    assert.equal((await popup.locator('h1').textContent()).trim(), 'Monbooru Tweaks');
    assert.deepEqual(await popup.locator('.toggle-title').allTextContents(), ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'popup lists the five switches');
    assert.equal(await popup.locator('#previewsTop').count(), 0, 'popup has no Previews at the top switch');

    // Picture margin: the popup slider writes detailMargin (px) to
    // chrome.storage.sync, the open gallery's gear menu follows it, and a
    // change from the gear reaches the popup the same way. The default is
    // 28px and slider values sit on its 4px step grid.
    assert.equal(await popup.inputValue('#detailMargin'), '28', 'popup Picture margin slider starts at 28px');
    assert.equal((await popup.locator('#detailMarginValue').textContent()).trim(), '28px', 'popup Picture margin readout starts at 28px');
    const popupMargin = (value) => popup.evaluate((v) => {
      const input = document.getElementById('detailMargin');
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await popupMargin(76);
    let marginStored = await waitForStorage({ detailMargin: 76 });
    assert.equal(marginStored.detailMargin, 76, 'the popup slider writes detailMargin:76 to chrome.storage.sync');
    assert.equal(marginStored.enabled, true, 'moving Picture margin leaves enabled alone');
    assert.equal(marginStored.thumbSize === 'xl', false, 'moving Picture margin leaves XL alone');
    assert.equal((await popup.locator('#detailMarginValue').textContent()).trim(), '76px', 'popup readout follows the slider');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-detail-margin]');
      const value = document.querySelector('.mtm-settings-panel [data-detail-margin-value]');
      return !!(input && input.value === '76' && value && value.textContent === '76px');
    }, null, { timeout: 10000 });
    assert.equal(await popup.inputValue('#detailMargin'), '76');
    await page.evaluate(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-detail-margin]');
      input.value = '64';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    marginStored = await waitForStorage({ detailMargin: 64 });
    assert.equal(marginStored.detailMargin, 64, 'the gear slider writes detailMargin:64 to chrome.storage.sync');
    await popup.waitForFunction(() => document.getElementById('detailMargin').value === '64' && document.getElementById('detailMarginValue').textContent === '64px', null, { timeout: 10000 });
    assert.equal((await popup.locator('#detailMarginValue').textContent()).trim(), '64px', 'the open popup follows the gear slider');
    await popupMargin(28);
    marginStored = await waitForStorage({ detailMargin: 28 });
    assert.equal(marginStored.detailMargin, 28, 'Picture margin returns to 28px');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-detail-margin]');
      return !!(input && input.value === '28');
    }, null, { timeout: 10000 });

    // Move tags and annotations: the popup switch writes detailMoveTags to
    // chrome.storage.sync, the open gallery's gear menu follows it, and a
    // change from the gear reaches the popup the same way. It ends back on.
    await popup.locator('label[for="detailMoveTags"]').click();
    marginStored = await waitForStorage({ detailMoveTags: false });
    assert.equal(marginStored.detailMoveTags, false, 'the popup switch writes detailMoveTags:false to chrome.storage.sync');
    assert.equal(marginStored.enabled, true, 'turning Move tags and annotations off leaves enabled alone');
    assert.equal(marginStored.detailMargin, 28, 'turning Move tags and annotations off leaves the picture margin alone');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-tweak="detailMoveTags"]');
      return !!(input && input.checked === false);
    }, null, { timeout: 10000 });
    assert.equal((await readPage(page)).settingsMove, false, 'the gear menu follows the popup toggle');
    await page.evaluate(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-tweak="detailMoveTags"]');
      input.click();
    });
    marginStored = await waitForStorage({ detailMoveTags: true });
    assert.equal(marginStored.detailMoveTags, true, 'the gear switch writes detailMoveTags:true back to chrome.storage.sync');
    assert.equal(marginStored.detailMargin, 28, 'turning the gear switch leaves the picture margin alone');
    await popup.waitForFunction(() => document.getElementById('detailMoveTags').checked === true, null, { timeout: 10000 });
    assert.equal(await popup.locator('#detailMoveTags').isChecked(), true, 'the open popup follows the gear switch');

    // Autoplay: the popup switch writes autoplay to chrome.storage.sync, the
    // open gear follows, and the gear switch reaches the popup; it ends on.
    await popup.locator('label[for="autoplay"]').click();
    marginStored = await waitForStorage({ autoplay: false });
    assert.equal(marginStored.autoplay, false, 'the popup switch writes autoplay:false to chrome.storage.sync');
    assert.equal(marginStored.enabled, true, 'turning Autoplay off leaves enabled alone');
    assert.equal(marginStored.detailMoveTags, true, 'turning Autoplay off leaves Move tags and annotations alone');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-tweak="autoplay"]');
      return !!(input && input.checked === false);
    }, null, { timeout: 10000 });
    await page.evaluate(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-tweak="autoplay"]');
      input.click();
    });
    marginStored = await waitForStorage({ autoplay: true });
    assert.equal(marginStored.autoplay, true, 'the gear switch writes autoplay:true back to chrome.storage.sync');
    await popup.waitForFunction(() => document.getElementById('autoplay').checked === true, null, { timeout: 10000 });
    assert.equal(await popup.locator('#autoplay').isChecked(), true, 'the open popup follows the gear autoplay switch');

    // Prev / next previews, Preview size and Prefetch cross between the popup
    // and the open gear through chrome.storage.sync, then return to defaults.
    await popup.locator('label[for="detailPreviews"]').click();
    marginStored = await waitForStorage({ detailPreviews: false });
    assert.equal(marginStored.detailPreviews, false, 'the popup switch writes detailPreviews:false to chrome.storage.sync');
    assert.equal(marginStored.detailMoveTags, true, 'turning Prev / next previews off leaves Move tags and annotations alone');
    assert.equal(marginStored.detailMargin, 28, 'turning Prev / next previews off leaves the picture margin alone');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-tweak="detailPreviews"]');
      return !!(input && input.checked === false);
    }, null, { timeout: 10000 });
    assert.equal((await readPage(page)).settingsPreviews, false, 'the gear menu follows the popup previews toggle');
    await page.evaluate(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-tweak="detailPreviews"]');
      input.click();
    });
    marginStored = await waitForStorage({ detailPreviews: true });
    assert.equal(marginStored.detailPreviews, true, 'the gear switch writes detailPreviews:true back to chrome.storage.sync');
    await popup.waitForFunction(() => document.getElementById('detailPreviews').checked === true, null, { timeout: 10000 });
    assert.equal(await popup.locator('#detailPreviews').isChecked(), true, 'the open popup follows the gear previews switch');

    const popupRange = (id, value) => popup.evaluate((args) => {
      const input = document.getElementById(args.id);
      input.value = String(args.value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, { id, value });
    await popupRange('previewSize', 160);
    marginStored = await waitForStorage({ previewSize: 160 });
    assert.equal(marginStored.previewSize, 160, 'the popup Preview size slider writes previewSize:160 to chrome.storage.sync');
    assert.equal(marginStored.detailMargin, 28, 'moving Preview size leaves the picture margin alone');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-preview-size]');
      const value = document.querySelector('.mtm-settings-panel [data-preview-size-value]');
      return !!(input && input.value === '160' && value && value.textContent === '160px');
    }, null, { timeout: 10000 });
    await page.evaluate(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-preview-size]');
      input.value = '96';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    marginStored = await waitForStorage({ previewSize: 96 });
    assert.equal(marginStored.previewSize, 96, 'the gear slider writes previewSize:96 to chrome.storage.sync');
    await popup.waitForFunction(() => document.getElementById('previewSize').value === '96' && document.getElementById('previewSizeValue').textContent === '96px', null, { timeout: 10000 });
    assert.equal((await popup.locator('#previewSizeValue').textContent()).trim(), '96px', 'the open popup follows the gear Preview size slider');
    await popupRange('prefetchCount', 5);
    marginStored = await waitForStorage({ prefetchCount: 5 });
    assert.equal(marginStored.prefetchCount, 5, 'the popup Prefetch slider writes prefetchCount:5 to chrome.storage.sync');
    await page.waitForFunction(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-prefetch-count]');
      const value = document.querySelector('.mtm-settings-panel [data-prefetch-count-value]');
      return !!(input && input.value === '5' && value && value.textContent === '5 images');
    }, null, { timeout: 10000 });
    await page.evaluate(() => {
      const input = document.querySelector('.mtm-settings-panel input[data-prefetch-count]');
      input.value = '0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    marginStored = await waitForStorage({ prefetchCount: 0 });
    assert.equal(marginStored.prefetchCount, 0, 'the gear slider writes prefetchCount:0 to chrome.storage.sync');
    await popup.waitForFunction(() => document.getElementById('prefetchCount').value === '0' && document.getElementById('prefetchCountValue').textContent === 'Off', null, { timeout: 10000 });
    assert.equal((await popup.locator('#prefetchCountValue').textContent()).trim(), 'Off', 'the open popup follows the gear Prefetch slider');
    await popupRange('previewSize', 120);
    await popupRange('prefetchCount', 2);
    marginStored = await waitForStorage({ previewSize: 120, prefetchCount: 2 });
    assert.equal(marginStored.previewSize, 120, 'Preview size returns to 120px');
    assert.equal(marginStored.prefetchCount, 2, 'Prefetch returns to 2 images');
    await page.waitForFunction(() => {
      const size = document.querySelector('.mtm-settings-panel input[data-preview-size]');
      const prefetch = document.querySelector('.mtm-settings-panel input[data-prefetch-count]');
      return !!(size && size.value === '120' && prefetch && prefetch.value === '2');
    }, null, { timeout: 10000 });

    // The content script records the native size it sees so XL can be undone.
    await popup.waitForFunction(() => new Promise((resolve) => chrome.storage.sync.get({ nativeThumbSize: '' }, (items) => resolve(items.nativeThumbSize === 'm'))), null, { timeout: 10000 });
    let stored = await waitForStorage({ nativeThumbSize: 'm' });
    assert.equal(stored.enabled, true, 'enabled defaults to true in chrome.storage.sync');
    assert.equal(stored.nativeThumbSize, 'm', 'native M is recorded for turning XL off');

    // XL is added to the native Thumbs ramp and stored through chrome.storage.
    assert.equal(active.thumbMax, 180, 'native M starts at 180px');
    assert.deepEqual(active.thumbPressed, ['s:false', 'm:true', 'l:false', 'xl:false'], 'XL is added unpressed');
    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('mtm-thumb-xl')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 360;
    });
    stored = await waitForStorage({ thumbSize: 'xl', nativeThumbSize: 'm' });
    assert.equal(stored.thumbSize, 'xl', 'XL is saved as thumbSize:xl in chrome.storage.sync');
    assert.equal(stored.nativeThumbSize, 'm', 'turning XL on keeps native M on record');
    const afterInPageXl = await readPage(page);
    assert.equal(afterInPageXl.fallbackThumb, 'xl', 'the page fallback mirrors XL for stale extension contexts');
    assert.equal(afterInPageXl.fallbackNativeThumb, 'm', 'the page fallback mirrors the native size');
    assert.deepEqual(afterInPageXl.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the gear menu has no XL switch while XL is on');
    // The open popup has no XL control either: XL lives on Monbooru's ramp.
    assert.equal(await popup.locator('#xlThumbs').count(), 0, 'the open popup has no XL switch to turn XL off');
    assert.equal(await popup.locator('input[type="checkbox"]').count(), 5, 'the open popup still has just the five switches');

    // A native M click on the ramp leaves XL and selects M again.
    await page.click('#thumb-size-ramp button[data-thumb="m"]');
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && !grid.classList.contains('mtm-thumb-xl')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 180;
    });
    const clearedM = await readPage(page);
    assert.equal(clearedM.xl, false, 'a native M click removes the XL class');
    assert.equal(clearedM.thumbMax, 180, 'native M applies its own 180px cap');
    assert.deepEqual(clearedM.thumbPressed, ['s:false', 'm:true', 'l:false', 'xl:false'], 'native M is pressed again');
    assert.equal(clearedM.masonry, true, 'leaving XL leaves Masonry on');
    stored = await waitForStorage({ thumbSize: 'm', nativeThumbSize: 'm' });
    assert.equal(stored.thumbSize, 'm', 'native M is stored as thumbSize:m again');

    // Pick native L on the page, then XL, then native L again: the XL class
    // is dropped and the 260px L cap comes back.
    await page.click('#thumb-size-ramp button[data-thumb="l"]');
    await waitForPage(page, () => parseFloat(getComputedStyle(document.querySelector('.thumb-grid')).getPropertyValue('--thumb-max')) === 260);
    stored = await waitForStorage({ thumbSize: 'l', nativeThumbSize: 'l' });
    assert.equal(stored.thumbSize, 'l', 'native L is stored');
    assert.equal(stored.nativeThumbSize, 'l', 'native L is remembered');
    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('mtm-thumb-xl')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 360;
    });
    stored = await waitForStorage({ thumbSize: 'xl', nativeThumbSize: 'l' });
    assert.equal(stored.thumbSize, 'xl', 'XL on the ramp writes thumbSize:xl');
    assert.equal(stored.nativeThumbSize, 'l', 'XL on the ramp leaves native L on record');
    const xlFromRamp = await readPage(page);
    assert.deepEqual(xlFromRamp.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the gear menu has no XL switch while XL is on');
    assert.equal(xlFromRamp.overlaps, 0, 'XL lays out without overlaps');

    // Clearing the stored size on an open tab drops XL and falls back to the
    // native size on record instead of leaving the add-on's class behind.
    await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.remove('thumbSize', resolve)));
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && !grid.classList.contains('mtm-thumb-xl') && grid.classList.contains('thumb-lg')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 260;
    });
    stored = await waitForStorage({ thumbSize: '', nativeThumbSize: 'l' });
    assert.equal(stored.thumbSize, '', 'clearing thumbSize removes the stored size');
    await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.set({ thumbSize: 'xl' }, resolve)));
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('mtm-thumb-xl')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 360;
    });

    await page.click('#thumb-size-ramp button[data-thumb="l"]');
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && !grid.classList.contains('mtm-thumb-xl') && grid.classList.contains('thumb-lg')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 260;
    });
    const backToL = await readPage(page);
    assert.equal(backToL.xl, false, 'a native L click removes XL');
    assert.equal(backToL.thumbMax, 260, 'native L applies its own 260px cap, not M');
    assert.deepEqual(backToL.thumbPressed, ['s:false', 'm:false', 'l:true', 'xl:false'], 'native L is pressed again');
    stored = await waitForStorage({ thumbSize: 'l', nativeThumbSize: 'l' });
    assert.equal(stored.thumbSize, 'l', 'native L is stored again');
    assert.equal(stored.nativeThumbSize, 'l', 'native L stays remembered');

    // The in-page gear menu has no XL switch: it offers the three switches,
    // the sort selects and the picture margin slider. Escape closes it and
    // returns focus to the gear.
    await page.click('.mtm-settings-btn');
    await waitForPage(page, () => {
      const panel = document.querySelector('.mtm-settings-panel');
      return panel && !panel.hidden;
    });
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-tweak')), 'masonry', 'opening the gear focuses the first switch');
    const openGear = await readPage(page);
    assert.deepEqual(openGear.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the open gear menu has the Masonry and Default sort switches and no XL switch');
    assert.equal(openGear.settingsMargin, '28', 'the open gear menu shows the 28px picture margin');
    assert.equal(await page.locator('.mtm-settings-panel input[data-tweak="xl"]').count(), 0, 'the open gear menu offers no XL checkbox');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => {
      const panel = document.querySelector('.mtm-settings-panel');
      return panel && panel.hidden;
    }, null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.mtm-settings-btn')), true, 'Escape closes the gear menu and returns focus to the gear');

    // Turn XL on once more from the ramp for the Grid and reload checks below.
    await page.click('#thumb-size-ramp button[data-thumb="xl"]');
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('mtm-thumb-xl')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 360;
    });
    stored = await waitForStorage({ thumbSize: 'xl', nativeThumbSize: 'l' });
    assert.equal(stored.thumbSize, 'xl', 'XL is stored again before the Grid checks');
    assert.equal(stored.nativeThumbSize, 'l', 'native L stays on record before the Grid checks');

    const xl = await readPage(page);
    assert.equal(xl.masonry, true, 'XL keeps masonry active');
    assert.equal(xl.thumbMax, 360, 'XL sets the 360px column cap');
    assert.equal(xl.xl, true, 'XL class is applied');
    assert.equal(new Set(xl.cards.map((card) => Math.round(card.x))).size, 3, 'XL uses three columns at 1000px');
    assert.equal(xl.overlaps, 0, 'XL cards do not overlap');
    assert.deepEqual(xl.thumbPressed, ['s:false', 'm:false', 'l:false', 'xl:true'], 'XL is the only pressed Thumbs choice');
    assert.equal(xl.settingsOpen, false, 'the gear menu is closed again');

    // Toolbar Masonry switch off -> the open gallery tab drops back to the native grid live.
    await popup.locator('label[for="enabled"]').click();
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && !grid.classList.contains('monbooru-masonry-grid') && !grid.classList.contains('monbooru-masonry-ready');
    });
    const off = await readPage(page);
    assert.doesNotMatch(off.cls, /monbooru-masonry/, 'popup off removes masonry classes');
    assert.equal(off.inlineHeight, '', 'popup off clears inline height');
    assert.equal(off.display, 'grid', 'native CSS grid is back');
    assert.deepEqual(off.pressed, ['grid:true', 'masonry:false']);
    assert.ok(off.cards.every((card) => card.loading === 'lazy'), 'native lazy loading is restored');
    assert.ok(off.cards.every((card) => Math.abs(card.h - card.w) <= 1.0), 'native cards are square again');
    assert.equal(off.thumbMax, 360, 'XL stays active in Grid mode');
    assert.equal(off.xl, true, 'XL class is not a masonry-only class');
    assert.deepEqual(off.thumbPressed, ['s:false', 'm:false', 'l:false', 'xl:true'], 'XL stays pressed in Grid mode');
    assert.equal(off.settingsMasonry, false, 'the gear menu follows the popup turning Masonry off');
    assert.deepEqual(off.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the gear menu never gains an XL switch');
    assert.equal(await popup.evaluate(() => document.getElementById('enabled').checked), false);

    // Toolbar Masonry switch on -> the same tab becomes masonry again live.
    await popup.locator('label[for="enabled"]').click();
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('monbooru-masonry-ready');
    });
    const on = await readPage(page);
    assert.equal(on.masonry, true, 'popup on restores masonry');
    assert.equal(on.overlaps, 0);
    assert.equal(on.thumbMax, 360, 'popup on keeps XL');
    assert.deepEqual(on.pressed, ['grid:false', 'masonry:true']);
    assert.equal(on.settingsMasonry, true, 'the gear menu follows the popup turning Masonry on');
    assert.equal(await popup.evaluate(() => document.getElementById('enabled').checked), true);

    // In-page Grid button -> chrome.storage change updates the open popup
    // and the gear menu.
    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="grid"]');
    await waitForPage(page, () => !document.querySelector('.thumb-grid').classList.contains('monbooru-masonry-grid'));
    await popup.waitForFunction(() => document.getElementById('enabled').checked === false, null, { timeout: 10000 });
    assert.equal(await popup.evaluate(() => document.getElementById('enabled').checked), false, 'open popup follows the in-page switch');
    assert.equal((await readPage(page)).settingsMasonry, false, 'the gear menu follows the in-page Grid button');

    // Reload in Grid: content script starts with the stored preference off.
    await page.reload({ waitUntil: 'load' });
    await waitForPage(page, () => document.querySelector('[data-monbooru-masonry-control]') && !document.querySelector('.thumb-grid').classList.contains('monbooru-masonry-grid'));
    const reloadedGrid = await readPage(page);
    assert.equal(reloadedGrid.masonry, false, 'Grid preference survives reload');
    assert.equal(reloadedGrid.controls, 1, 'View control is still inserted in Grid mode');
    assert.deepEqual(reloadedGrid.pressed, ['grid:true', 'masonry:false']);
    assert.equal(reloadedGrid.thumbMax, 360, 'XL preference survives reload in Grid mode');
    assert.equal(reloadedGrid.xl, true, 'XL class is reapplied on reload');
    assert.deepEqual(reloadedGrid.thumbPressed, ['s:false', 'm:false', 'l:false', 'xl:true'], 'XL stays pressed after reload');
    assert.equal(reloadedGrid.settings, 1, 'the gear menu is rebuilt after reload');
    assert.equal(reloadedGrid.settingsMasonry, false, 'the gear menu starts with Masonry off after reload');
    assert.deepEqual(reloadedGrid.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the rebuilt gear menu has no XL switch after reload');

    // Turn Masonry on in-page and reload: content script starts in masonry.
    await page.click('[data-monbooru-masonry-control] button[data-masonry-layout="masonry"]');
    await waitForPage(page, () => document.querySelector('.thumb-grid').classList.contains('monbooru-masonry-ready'));
    await page.reload({ waitUntil: 'load' });
    await waitForStableMasonry(page);
    const reloadedMasonry = await readPage(page);
    assert.equal(reloadedMasonry.masonry, true, 'Masonry preference survives reload');
    assert.equal(reloadedMasonry.overlaps, 0);
    assert.equal(reloadedMasonry.thumbMax, 360, 'XL survives reload in Masonry');
    assert.equal(reloadedMasonry.xl, true, 'XL class is reapplied in Masonry');
    assert.equal(reloadedMasonry.settingsMasonry, true, 'the gear menu shows Masonry on after reload');
    assert.deepEqual(reloadedMasonry.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the rebuilt gear menu still has no XL switch');

    // A native L click on the Thumbs ramp leaves XL after reloads, even
    // though the fixture server renders the default M grid every time.
    assert.equal(await popup.locator('#xlThumbs').count(), 0, 'the popup still has no XL switch after the reloads');
    assert.deepEqual((await readPage(page)).thumbPressed, ['s:false', 'm:false', 'l:false', 'xl:true'], 'XL is still the pressed choice before leaving it');
    await page.click('#thumb-size-ramp button[data-thumb="l"]');
    await waitForPage(page, () => {
      const grid = document.querySelector('.thumb-grid');
      return grid && grid.classList.contains('monbooru-masonry-ready') && !grid.classList.contains('mtm-thumb-xl')
        && grid.classList.contains('thumb-lg')
        && parseFloat(getComputedStyle(grid).getPropertyValue('--thumb-max')) === 260;
    });
    const finalState = await readPage(page);
    assert.equal(finalState.thumbMax, 260, 'native L on the ramp leaves XL after reloads');
    assert.equal(finalState.xl, false, 'XL class is removed by a native L click on the ramp');
    assert.deepEqual(finalState.thumbPressed, ['s:false', 'm:false', 'l:true', 'xl:false'], 'native L is pressed again after reloads');
    assert.deepEqual(finalState.settingsSwitches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the rebuilt gear menu shows no XL switch after reloads');
    assert.equal(finalState.masonry, true, 'Masonry stays on after leaving XL');
    assert.equal(finalState.overlaps, 0);
    stored = await waitForStorage({ thumbSize: 'l', nativeThumbSize: 'l' });
    assert.equal(stored.thumbSize, 'l');
    assert.equal(stored.nativeThumbSize, 'l');
    assert.equal(await popup.locator('#xlThumbs').count(), 0, 'no XL switch reappears in the popup at the end');
    assert.deepEqual(errors, [], 'no script errors in the extension context');
  } finally {
    if (context) await context.close();
    await new Promise((resolve) => fixture.server.close(resolve));
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

// The sort half of the extension: default-sort.js reads the shared sort keys
// from chrome.storage.sync and the merged popup writes them beside Masonry.
// The gallery here is the sort fixture (with search / Sort controls); the
// fixture server also serves the merged popup and sort-pref.js.
const SORT_FALLBACK_KEYS = ['monbooru-tweaks.sort-enabled', 'monbooru-tweaks.sort', 'monbooru-tweaks.sort-order'];

function readSortState(page) {
  return page.evaluate((fallbackKeys) => {
    const grid = document.querySelector('.thumb-grid');
    const input = document.getElementById('search-input');
    return {
      href: location.pathname + location.search + location.hash,
      q: new URLSearchParams(location.search).get('q') || '',
      input: input ? input.value : null,
      sort: grid ? grid.dataset.sort : null,
      order: grid ? grid.dataset.order : null,
      ids: Array.from(document.querySelectorAll('.thumb-card')).map((el) => Number(el.dataset.id)),
      selectSort: document.getElementById('search-sort') ? document.getElementById('search-sort').value : null,
      selectOrder: document.getElementById('search-order') ? document.getElementById('search-order').value : null,
      fallback: fallbackKeys.map((key) => localStorage.getItem(key))
    };
  }, SORT_FALLBACK_KEYS);
}

async function waitForSortedGallery(page, expected) {
  await page.waitForFunction(({ q, sort, order, ids }) => {
    const grid = document.querySelector('.thumb-grid');
    const input = document.getElementById('search-input');
    if (!grid || !input) return false;
    if (grid.dataset.sort !== sort || grid.dataset.order !== order) return false;
    if (input.value !== q) return false;
    if ((new URLSearchParams(location.search).get('q') || '') !== q) return false;
    const got = Array.from(document.querySelectorAll('.thumb-card')).map((el) => Number(el.dataset.id));
    return JSON.stringify(got) === JSON.stringify(ids);
  }, expected, { timeout: 15000 });
}

function waitForSortStored(popup, expected) {
  return popup.waitForFunction((want) => new Promise((resolve) => {
    chrome.storage.sync.get(null, (items) => {
      resolve(Object.keys(want).every((key) => (items || {})[key] === want[key]));
    });
  }), expected, { timeout: 5000 });
}

test('unpacked add-on applies the default sort from the shared popup and keeps it', { skip: CHROME ? false : 'Set EXTENSION_CHROME_PATH to a Chrome for Testing binary to run the unpacked add-on test' }, async () => {
  const fixture = await startFixtureServer();
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'mtm-extension-sort-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROME,
      headless: true,
      viewport: { width: 1100, height: 800 },
      args: ['--disable-extensions-except=' + ROOT, '--load-extension=' + ROOT]
    });
    const errors = [];
    const extensionId = await discoverExtensionId(context);
    assert.ok(extensionId, 'unpacked add-on is loaded (branded Chrome ignores --load-extension; use Chrome for Testing or Chromium)');

    // With the built-in default (Date added, newest first) the gallery is left alone.
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push('page: ' + String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push('page console: ' + message.text()); });
    await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
    await waitForSortedGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });
    await page.waitForTimeout(900);
    let state = await readSortState(page);
    assert.equal(state.href, '/?q=folder%3Aalpha', 'the built-in default does not rewrite the URL');
    assert.deepEqual(state.fallback, [null, null, null], 'the extension uses chrome.storage, not the page fallback');

    const popup = await context.newPage();
    popup.on('pageerror', (error) => errors.push('popup: ' + String(error)));
    popup.on('console', (message) => { if (message.type() === 'error') errors.push('popup console: ' + message.text()); });
    await popup.goto('chrome-extension://' + extensionId + '/src/popup.html', { waitUntil: 'load' });
    await waitForSortStored(popup, { sortEnabled: true });
    await popup.waitForTimeout(250);
    assert.equal((await popup.locator('h1').textContent()).trim(), 'Monbooru Tweaks');
    assert.equal(await popup.locator('#sortEnabled').isChecked(), true, 'Default sort starts on');
    assert.equal(await popup.inputValue('#sort'), 'newest');
    assert.equal(await popup.inputValue('#order'), 'desc');
    assert.equal(await popup.locator('#order').isDisabled(), false);

    // Picking File size in the popup saves to chrome.storage.sync and re-sorts the open gallery live.
    await popup.selectOption('#sort', 'filesize');
    await waitForSortedGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
    await waitForSortStored(popup, { sortEnabled: true, sort: 'filesize', sortOrder: 'desc' });
    state = await readSortState(page);
    assert.deepEqual(state.fallback, [null, null, null], 'the content script did not fall back to localStorage');
    assert.equal(state.selectSort, 'filesize');

    // A Date added pick in Monbooru's own Sort menu is not snapped back, even
    // though the preference is still File size.
    await page.selectOption('#search-sort', 'newest');
    await waitForSortedGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });
    await page.waitForTimeout(900);
    state = await readSortState(page);
    assert.equal(state.q, 'folder:alpha', 'the manual pick stays in place');
    assert.equal(state.input, 'folder:alpha');
    assert.deepEqual(state.ids, [2, 4, 1]);

    // The next folder switch applies the File size default again.
    fixture.requests.length = 0;
    await page.click('.folder-link[data-folder="beta"]');
    await waitForSortedGallery(page, { q: 'folder:beta sort:filesize', sort: 'filesize', order: 'desc', ids: [3, 5, 2] });
    assert.equal(fixture.requests.some((r) => r.q === 'folder:beta'), false, 'the unsorted folder URL is never requested');
    assert.equal(fixture.requests.some((r) => r.q === 'folder:beta sort:filesize'), true, 'the sorted folder URL is requested');

    // Collection order forces the direction to ascending; folder links keep it.
    await popup.selectOption('#sort', 'order');
    assert.equal(await popup.inputValue('#order'), 'asc');
    assert.equal(await popup.locator('#order').isDisabled(), true);
    await waitForSortStored(popup, { sortEnabled: true, sort: 'order', sortOrder: 'asc' });
    await page.waitForTimeout(400); // let the open tab's storage.onChanged handler run before its next link click

    fixture.requests.length = 0;
    await page.click('.folder-link[data-folder="alpha"]');
    await waitForSortedGallery(page, { q: 'folder:alpha sort:order', sort: 'order', order: 'asc', ids: [2, 1, 4] });
    assert.equal(fixture.requests.some((r) => r.q === 'folder:alpha'), false, 'the unsorted folder URL is never requested');
    assert.equal(fixture.requests.some((r) => r.q === 'folder:alpha sort:order'), true, 'the sorted folder URL is requested');

    // A reload keeps the sorted URL.
    await page.reload({ waitUntil: 'load' });
    await waitForSortedGallery(page, { q: 'folder:alpha sort:order', sort: 'order', order: 'asc', ids: [2, 1, 4] });
    state = await readSortState(page);
    assert.equal(state.selectOrder, 'asc');

    // Turning the Default sort switch off lets the next folder/tag link fall back to Date added.
    await popup.locator('label[for="sortEnabled"]').click();
    assert.equal(await popup.locator('#sortEnabled').isChecked(), false);
    await waitForSortStored(popup, { sortEnabled: false });
    await page.waitForTimeout(400);
    await page.locator('.tag-link', { hasText: 'red' }).click();
    await waitForSortedGallery(page, { q: 'tag:red', sort: 'newest', order: 'desc', ids: [1, 5, 3] });
    await page.waitForTimeout(900);
    assert.equal((await readSortState(page)).q, 'tag:red', 'the disabled default sort leaves the URL alone');

    // While off, set the built-in default; turning it back on must still leave the open tag view alone.
    await popup.selectOption('#sort', 'newest');
    await popup.waitForFunction(() => !document.getElementById('order').disabled, null, { timeout: 5000 });
    await popup.selectOption('#order', 'desc');
    await waitForSortStored(popup, { sortEnabled: false, sort: 'newest', sortOrder: 'desc' });
    await popup.locator('label[for="sortEnabled"]').click();
    assert.equal(await popup.locator('#sortEnabled').isChecked(), true);
    await waitForSortStored(popup, { sortEnabled: true, sort: 'newest', sortOrder: 'desc' });
    await page.waitForTimeout(900);
    assert.equal((await readSortState(page)).q, 'tag:red', 'the built-in default adds nothing to the open view');

    // Now pick File size: the open, unsorted tag view is re-sorted live from chrome.storage.
    await popup.selectOption('#sort', 'filesize');
    await waitForSortStored(popup, { sortEnabled: true, sort: 'filesize', sortOrder: 'desc' });
    await waitForSortedGallery(page, { q: 'tag:red sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 3, 5] });
    state = await readSortState(page);
    assert.deepEqual(state.fallback, [null, null, null], 'the live re-sort also came from chrome.storage');

    // Change the direction: this open view's URL already names its sort, so
    // it keeps that explicit ascending/descending choice; the reloaded popup
    // shows the saved direction and the next folder switch uses it.
    await popup.selectOption('#order', 'asc');
    await waitForSortStored(popup, { sortEnabled: true, sort: 'filesize', sortOrder: 'asc' });
    await page.waitForTimeout(900);
    state = await readSortState(page);
    assert.equal(state.q, 'tag:red sort:filesize', 'an already sorted view keeps its explicit order');
    assert.equal(state.order, 'desc');
    await popup.reload({ waitUntil: 'load' });
    await waitForSortStored(popup, { sortEnabled: true, sort: 'filesize', sortOrder: 'asc' });
    await popup.waitForTimeout(250);
    assert.equal(await popup.locator('#sortEnabled').isChecked(), true);
    assert.equal(await popup.inputValue('#sort'), 'filesize');
    assert.equal(await popup.inputValue('#order'), 'asc');

    // A folder switch from the now explicitly sorted tag view uses the saved preference.
    await page.click('.folder-link[data-folder="alpha"]');
    await waitForSortedGallery(page, { q: 'folder:alpha sort:filesize:asc', sort: 'filesize', order: 'asc', ids: [2, 4, 1] });

    assert.deepEqual(errors, [], 'no script errors in the extension context');
  } finally {
    if (context) await context.close();
    await new Promise((resolve) => fixture.server.close(resolve));
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

function detailFixturePage() {
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Image 1 - detail fixture</title><style>',
    '*{box-sizing:border-box}html,body{margin:0}body{background:#151416;color:#eee;font:13px/1.45 system-ui,sans-serif}',
    '.detail-body{display:flex;gap:24px;align-items:flex-start;padding:16px}',
    '.detail-main{flex:1;min-width:0}.detail-media img{display:block;width:100%;max-width:420px;height:260px;object-fit:contain;background:#222026}',
    '.detail-meta-col{width:420px;flex-shrink:0;display:flex;flex-direction:column;gap:8px}',
    '.meta-table{border-collapse:collapse;width:100%;font-size:12px}.meta-table th,.meta-table td{border:1px solid #45414a;padding:4px 8px;text-align:left}',
    '.related-mini-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.related-mini-card{display:block;aspect-ratio:1;background:#2b282e;border:1px solid #45414a}',
    '#detail-danger-zone .danger-zone{display:flex;gap:6px;margin-top:12px}',
    '</style></head><body><div class="detail-body"><div class="detail-main">',
    '<div class="detail-media"><img src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27300%27 height=%27200%27%3E%3Crect width=%27300%27 height=%27200%27 fill=%27%23334155%27/%3E%3C/svg%3E" alt="image 1"></div>',
    '<section class="detail-commentary"><div class="commentary-block detail-note"><div class="commentary-head"><span class="commentary-label">Personal note</span><button type="button" class="btn-link-accent btn-edit-note" data-note="remember">[edit]</button></div></div><div class="commentary-block detail-annotations"><div class="commentary-head"><span class="commentary-label">Annotations</span><button type="button" class="btn-link-accent btn-add-annotation">[+ add annotation]</button></div></div></section>',
    '<div class="tag-editor-section"><div id="image-tags" data-image-id="1"></div><form id="add-tag-form" class="add-tag-form"><input id="tag-input" name="tag" placeholder="Add tags..."><button type="submit">Add</button></form></div>',
    '<div id="detail-danger-zone"><div class="danger-zone"><button type="button" id="place-image-btn" class="btn-warning">Rename / move...</button></div>',
    '<dialog id="place-image-dialog" data-filename="pic.png" data-current-folder="cats/2024 Summer"><p>Rename / move</p></dialog></div>',
    '<script>window.__detailFilm = "kept";</script>',
    '</div><div class="detail-meta-col">',
    '<details class="detail-meta-panel" open><summary>Metadata</summary><div class="detail-meta-content"><table class="meta-table"><tbody>',
    '<tr><th>Image ID</th><td>1</td></tr>',
    '<tr><th>Path</th><td><button type="button" class="mono-small sha-copyable" data-copy="C:/Gallery/cats/2024 Summer/pic.png" title="C:/Gallery/cats/2024 Summer/pic.png (click to copy)">C:/Gallery/cats/2024 Summer/pic.png</button></td></tr>',
    '</tbody></table></div></details>',
    '<div class="related-images"><h3>Images with similar tags</h3><div class="related-mini-grid"><a href="/images/2" class="related-mini-card" title="Image 2"></a><a href="/images/3" class="related-mini-card" title="Image 3"></a><a href="/images/4" class="related-mini-card" title="Image 4"></a></div></div>',
    '</div></div></body></html>'
  ].join('');
}

function startDetailServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (url.pathname === '/images/1') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(detailFixturePage());
      return;
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end('<!doctype html><html><head><meta charset="utf-8"><title>Gallery</title></head><body><p id="query"></p><script>document.getElementById("query").textContent = new URLSearchParams(location.search).get("q") || "";</script></body></html>');
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/' }));
  });
}

test('unpacked add-on lays out an image detail page and adds the Folder link', { skip: CHROME ? false : 'Set EXTENSION_CHROME_PATH to a Chrome for Testing binary to run the unpacked add-on test' }, async () => {
  const fixture = await startDetailServer();
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'mtm-extension-detail-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROME,
      headless: true,
      viewport: { width: 1280, height: 900 },
      args: ['--disable-extensions-except=' + ROOT, '--load-extension=' + ROOT]
    });
    const errors = [];
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push('page: ' + String(error)));
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await page.waitForFunction(() => !!document.querySelector('.mtm-detail-more'), null, { timeout: 10000 });
    await page.waitForTimeout(200);

    const state = await page.evaluate(() => {
      const more = document.querySelector('.mtm-detail-more');
      const metaCol = document.querySelector('.detail-meta-col');
      const related = document.querySelector('.related-images');
      const main = document.querySelector('.detail-main');
      const row = document.querySelector('.mtm-detail-folder-row');
      const link = row ? row.querySelector('.mtm-detail-folder-link') : null;
      const style = more ? getComputedStyle(more) : null;
      const inside = (selector) => !!(more && more.contains(document.querySelector(selector)));
      const pathButton = document.querySelector('.meta-table .sha-copyable');
      const script = main ? main.querySelector('script') : null;
      return {
        moreCount: document.querySelectorAll('.mtm-detail-more').length,
        folderRowCount: document.querySelectorAll('.mtm-detail-folder-row').length,
        moreInMetaCol: !!(more && metaCol && more.parentElement === metaCol),
        moreIsLast: !!(more && metaCol && metaCol.lastElementChild === more),
        afterRelated: !!(more && related && (related.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING)),
        display: style ? style.display : null,
        borderTop: style ? style.borderTopWidth : null,
        commentaryInside: inside('.detail-commentary'),
        tagEditorInside: inside('.tag-editor-section'),
        dangerInside: inside('#detail-danger-zone'),
        dangerDirect: !!(more && document.getElementById('detail-danger-zone') && document.getElementById('detail-danger-zone').parentElement === more),
        dialogInside: inside('#place-image-dialog'),
        commentaryLeftMain: !!(main && main.querySelector('.detail-commentary')),
        scriptKeptInMain: !!(script && script.textContent.includes('__detailFilm')),
        film: window.__detailFilm || null,
        rowAfterPath: !!(row && row.previousElementSibling && row.previousElementSibling.querySelector('th') && row.previousElementSibling.querySelector('th').textContent.trim() === 'Path'),
        rowTh: row && row.querySelector('th') ? row.querySelector('th').textContent.trim() : null,
        rowText: link ? link.textContent : null,
        rowQ: link ? new URL(link.href).searchParams.get('q') : null,
        pathCopy: pathButton ? pathButton.getAttribute('data-copy') : null
      };
    });

    assert.equal(state.moreCount, 1, 'the detail content script is injected by the add-on manifest');
    assert.equal(state.moreInMetaCol, true, 'the relocated controls are a direct child of the right column');
    assert.equal(state.moreIsLast, true, 'they sit at the bottom of the right column');
    assert.equal(state.afterRelated, true, 'they come after the similar-tags block');
    assert.equal(state.display, 'flex', 'detail.css is injected by the manifest');
    assert.equal(state.borderTop, '1px', 'the relocated stack keeps its separator rule');
    assert.equal(state.commentaryInside, true, 'notes and annotations moved');
    assert.equal(state.tagEditorInside, true, 'the tag editor moved');
    assert.equal(state.dangerInside, true, 'the danger zone moved');
    assert.equal(state.dangerDirect, true, 'the danger zone stays a direct child for OOB swaps');
    assert.equal(state.dialogInside, true, 'the rename / move dialog moves with its danger zone');
    assert.equal(state.commentaryLeftMain, false, 'the controls are no longer left under the picture');
    assert.equal(state.scriptKeptInMain, true, 'inline scripts stay in the main column');
    assert.equal(state.film, 'kept', 'inline detail scripts still run');
    assert.equal(state.folderRowCount, 1, 'one Folder row is added');
    assert.equal(state.rowAfterPath, true, 'the Folder row sits directly under Path in Metadata');
    assert.equal(state.rowTh, 'Folder');
    assert.equal(state.rowText, 'cats/2024 Summer', 'the Folder row shows the relative folder');
    assert.equal(state.rowQ, 'folder:"cats/2024 Summer"', 'the Folder link uses Monbooru folder search');
    assert.equal(state.pathCopy, 'C:/Gallery/cats/2024 Summer/pic.png', 'the existing Path copy button is unchanged');

    // The Folder row is a Tweaks row and starts hidden; switch it on from
    // the gear panel before clicking its link.
    await page.click('.mtm-meta-gear');
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="folder"]');
    await page.waitForFunction(() => {
      const row = document.querySelector('tr.mtm-detail-folder-row');
      return !!(row && !row.classList.contains('mtm-meta-hidden') && getComputedStyle(row).display !== 'none');
    }, null, { timeout: 10000 });
    await page.keyboard.press('Escape');
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/' && url.searchParams.has('q'), { timeout: 10000 }),
      page.click('.mtm-detail-folder-link')
    ]);
    assert.equal(await page.locator('#query').textContent(), 'folder:"cats/2024 Summer"', 'clicking the Folder link opens that folder in the gallery');

    // In the extension build detail.js follows chrome.storage.sync: turning
    // Move tags and annotations off in the toolbar popup returns the controls
    // under the picture on the open image page, and turning it on relocates
    // them again.
    const extensionId = await discoverExtensionId(context);
    assert.ok(extensionId, 'unpacked extension id is discoverable for the detail test');
    const popup = await context.newPage();
    popup.on('pageerror', (error) => errors.push('popup: ' + String(error)));
    await popup.goto('chrome-extension://' + extensionId + '/src/popup.html', { waitUntil: 'load' });
    await popup.waitForTimeout(300);
    // Drop the choice made above so the metadata test below starts fresh.
    await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.remove('detailMetaPrefs', resolve)));
    await page.evaluate(() => localStorage.removeItem('monbooru-tweaks.detail-meta-prefs'));
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await page.waitForFunction(() => !!document.querySelector('.mtm-detail-more'), null, { timeout: 10000 });
    await page.waitForTimeout(200);
    const detailState = () => page.evaluate(() => {
      const main = document.querySelector('.detail-main');
      const body = document.querySelector('.detail-body');
      const media = document.querySelector('.detail-media');
      return {
        moreCount: document.querySelectorAll('.mtm-detail-more').length,
        relocated: !!(body && body.classList.contains('mtm-detail-relocated')),
        mainChildren: main ? Array.from(main.children).map((el) => el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + el.className : '')) : [],
        marginTop: media ? media.style.marginTop : null,
        folderRows: document.querySelectorAll('.mtm-detail-folder-row').length
      };
    });
    const STOCK = ['DIV.detail-media', 'SECTION.detail-commentary', 'DIV.tag-editor-section', 'DIV#detail-danger-zone', 'SCRIPT'];
    assert.equal(await popup.locator('#detailMoveTags').isChecked(), true, 'the extension popup shows Move tags and annotations on');
    await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.set({ detailMoveTags: false }, resolve)));
    await page.waitForFunction(() => !document.querySelector('.mtm-detail-more') && !document.querySelector('.mtm-detail-relocated'), null, { timeout: 10000 });
    const detailOff = await detailState();
    assert.equal(detailOff.moreCount, 0, 'turning the toggle off through extension storage removes the right-column container on the image page');
    assert.equal(detailOff.relocated, false, 'the relocated body class is cleared on the image page');
    assert.deepEqual(detailOff.mainChildren, STOCK, 'the controls return under the picture in their original order');
    assert.equal(detailOff.folderRows, 1, 'the Folder row stays in the Metadata panel');
    assert.equal(await popup.locator('#detailMoveTags').isChecked(), false, 'the extension popup follows the stored off value');
    await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.set({ detailMoveTags: true }, resolve)));
    await page.waitForFunction(() => {
      const more = document.querySelector('.mtm-detail-more');
      const body = document.querySelector('.detail-body');
      return !!(more && more.childElementCount > 0 && body && body.classList.contains('mtm-detail-relocated'));
    }, null, { timeout: 10000 });
    const detailOn = await detailState();
    assert.equal(detailOn.moreCount, 1, 'turning the toggle back on relocates the controls again');
    assert.equal(detailOn.relocated, true, 'the relocated body class is back');
    assert.ok(detailOn.mainChildren.every((child) => !child.includes('detail-commentary') && !child.includes('tag-editor-section') && !child.includes('detail-danger-zone')), 'the controls leave the main column again');

    // The Metadata card's gear lists the stock rows first, a divider, then the
    // Tweaks rows (off by default), and saves choices to chrome.storage.sync.
    await page.click('.mtm-meta-gear');
    await page.waitForFunction(() => {
      const menu = document.querySelector('.mtm-meta-panel');
      return !!(menu && !menu.hidden);
    }, null, { timeout: 10000 });
    const metaFields = await page.evaluate(() => {
      const link = document.querySelector('tr[data-mtm-meta-derived="file-url"] a');
      const panel = document.querySelector('.mtm-meta-panel');
      const divider = panel ? panel.querySelector('.mtm-meta-divider') : null;
      const titleOf = (el) => {
        const title = el ? el.querySelector('.mtm-meta-title') : null;
        return title ? title.textContent : null;
      };
      return {
        labels: Array.from(document.querySelectorAll('.mtm-meta-panel .mtm-meta-title')).map((el) => el.textContent),
        checked: Array.from(document.querySelectorAll('.mtm-meta-panel input[data-mtm-meta-field]')).map((el) => el.checked),
        derived: Array.from(document.querySelectorAll('.mtm-meta-derived-value')).map((el) => el.textContent.trim()),
        fileUrl: link ? link.getAttribute('href') : null,
        dividerBefore: titleOf(divider ? divider.previousElementSibling : null),
        dividerAfter: titleOf(divider ? divider.nextElementSibling : null),
        hiddenRows: Array.from(document.querySelectorAll('.meta-table tr.mtm-meta-hidden')).map((tr) => tr.querySelector(':scope > th').textContent.trim()),
        visibleLabels: Array.from(document.querySelectorAll('.meta-table tr'))
          .filter((tr) => tr.querySelector(':scope > th') && !tr.classList.contains('mtm-meta-hidden'))
          .map((tr) => tr.querySelector(':scope > th').textContent.trim())
      };
    });
    assert.deepEqual(metaFields.labels, ['Image ID', 'Path', 'File URL', 'Folder', 'File name'], 'the gear panel lists the stock rows first and the Tweaks rows below the divider');
    assert.equal(metaFields.dividerBefore, 'Path', 'the divider sits after the last stock row');
    assert.equal(metaFields.dividerAfter, 'File URL', 'the divider sits before the first Tweaks row');
    assert.deepEqual(metaFields.checked, [true, true, false, false, false], 'stock rows start on and Tweaks rows start off');
    assert.deepEqual(metaFields.hiddenRows, ['File URL', 'Folder', 'File name'], 'Tweaks rows start hidden in the card');
    assert.deepEqual(metaFields.visibleLabels, ['Image ID', 'Path'], 'only the stock rows show out of the box');
    assert.deepEqual(metaFields.derived, [fixture.url + 'images/1/file', 'pic.png'], 'File URL comes from Image ID and File name from Path when there is no Resolution row');
    assert.equal(metaFields.fileUrl, fixture.url + 'images/1/file', 'File URL links to the original file');

    // Switch File name on: its row shows and the prefs are saved beside the
    // default hidden list.
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="file-name"]');
    await page.waitForFunction(() => {
      const row = document.querySelector('tr[data-mtm-meta-derived="file-name"]');
      return !!(row && !row.classList.contains('mtm-meta-hidden') && getComputedStyle(row).display !== 'none');
    }, null, { timeout: 10000 });
    const SHOWN_FILE_NAME = { hidden: ['aspect-ratio', 'file-url', 'folder', 'megapixels', 'orientation'], order: [] };
    await popup.waitForFunction((want) => new Promise((resolve) => chrome.storage.sync.get('detailMetaPrefs', (data) => resolve(JSON.stringify(data.detailMetaPrefs) === JSON.stringify(want)))), SHOWN_FILE_NAME, { timeout: 10000 });
    const storedPrefs = await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.get('detailMetaPrefs', (data) => resolve(data.detailMetaPrefs))));
    assert.deepEqual(storedPrefs, SHOWN_FILE_NAME, 'showing a metadata field is saved in extension storage');

    // Switch it off again: the row hides and the default hidden list is back.
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="file-name"]');
    await page.waitForFunction(() => {
      const row = document.querySelector('tr[data-mtm-meta-derived="file-name"]');
      return !!(row && row.classList.contains('mtm-meta-hidden') && getComputedStyle(row).display === 'none');
    }, null, { timeout: 10000 });
    const DEFAULT_PREFS = { hidden: ['aspect-ratio', 'file-name', 'file-url', 'folder', 'megapixels', 'orientation'], order: [] };
    await popup.waitForFunction((want) => new Promise((resolve) => chrome.storage.sync.get('detailMetaPrefs', (data) => resolve(JSON.stringify(data.detailMetaPrefs) === JSON.stringify(want)))), DEFAULT_PREFS, { timeout: 10000 });

    // The reorder button beside the gear switches the same popover to the
    // reorder list; moving File URL up reorders the card and is saved.
    await page.click('.mtm-meta-reorder');
    await page.waitForFunction(() => {
      const menu = document.querySelector('.mtm-meta-panel');
      return !!(menu && !menu.hidden && menu.getAttribute('data-mtm-meta-mode') === 'order');
    }, null, { timeout: 10000 });
    const orderKeys = await page.evaluate(() => Array.from(document.querySelectorAll('.mtm-meta-order-row')).map((row) => row.getAttribute('data-mtm-meta-field')));
    assert.deepEqual(orderKeys, ['image-id', 'file-url', 'path', 'folder', 'file-name'], 'the reorder list lists every field in card order, hidden ones included');
    await page.click('.mtm-meta-order-row[data-mtm-meta-field="file-url"] button[data-mtm-meta-move="up"]');
    await page.waitForFunction(() => {
      const first = document.querySelector('.detail-meta-content .meta-table tr');
      const th = first ? first.querySelector(':scope > th') : null;
      return !!(th && th.textContent.trim() === 'File URL');
    }, null, { timeout: 10000 });
    const ORDERED_PREFS = { hidden: DEFAULT_PREFS.hidden, order: ['file-url', 'image-id', 'path', 'folder', 'file-name'] };
    await popup.waitForFunction((want) => new Promise((resolve) => chrome.storage.sync.get('detailMetaPrefs', (data) => resolve(JSON.stringify(data.detailMetaPrefs) === JSON.stringify(want)))), ORDERED_PREFS, { timeout: 10000 });
    const storedOrder = await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.get('detailMetaPrefs', (data) => resolve(data.detailMetaPrefs))));
    assert.deepEqual(storedOrder.order, ['file-url', 'image-id', 'path', 'folder', 'file-name'], 'the field order is saved in extension storage');

    // Reset order puts the natural card order back; Escape closes the panel.
    await page.click('.mtm-meta-reset');
    await page.waitForFunction(() => {
      const content = document.querySelector('.detail-meta-content');
      return !!(content && !content.classList.contains('mtm-meta-ordered') && !document.querySelector('.mtm-meta-reset'));
    }, null, { timeout: 10000 });
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.querySelector('.mtm-meta-panel').hidden), true, 'Escape closes the field panel without folding the card');
    await popup.evaluate(() => new Promise((resolve) => chrome.storage.sync.remove('detailMetaPrefs', resolve)));
    await page.evaluate(() => localStorage.removeItem('monbooru-tweaks.detail-meta-prefs'));
    await popup.close();

    assert.deepEqual(errors, [], 'no script errors in the extension context');
  } finally {
    if (context) await context.close();
    await new Promise((resolve) => fixture.server.close(resolve));
    rmSync(userDataDir, { recursive: true, force: true });
  }
});