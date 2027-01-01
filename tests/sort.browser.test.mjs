import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { startFixtureServer, expectedIds } from './sort-fixture.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SORT_PREF_PATH = path.join(ROOT, 'src', 'sort-pref.js');
const CONTENT_PATH = path.join(ROOT, 'src', 'default-sort.js');
const FALLBACK = {
  enabled: 'monbooru-tweaks.sort-enabled',
  sort: 'monbooru-tweaks.sort',
  order: 'monbooru-tweaks.sort-order'
};

const FILESIZE = { enabled: true, sort: 'filesize', order: 'desc' };
const SETTLE_WAIT_MS = 800;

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

// A fresh browser context with the two sort scripts injected at document_start,
// the same order the manifest lists them. Without extension APIs the content
// script reads its preferences from localStorage; seeding them on a non-gallery
// page leaves the marker out so later popup changes persist.
async function newContext(browser, fixture, prefs) {
  const context = await browser.newContext();
  await context.addInitScript({ path: SORT_PREF_PATH });
  await context.addInitScript({ path: CONTENT_PATH });
  if (prefs !== undefined) {
    const seed = await context.newPage();
    await seed.goto(fixture.origin + '/__blank', { waitUntil: 'load' });
    await seed.evaluate(({ keys, prefs }) => {
      localStorage.setItem(keys.enabled, prefs.enabled === false ? '0' : '1');
      localStorage.setItem(keys.sort, prefs.sort || '');
      localStorage.setItem(keys.order, prefs.order || '');
    }, { keys: FALLBACK, prefs });
    await seed.close();
  }
  return context;
}

function readState(page) {
  return page.evaluate(() => {
    const grid = document.querySelector('.thumb-grid');
    const input = document.getElementById('search-input');
    const sortSelect = document.getElementById('search-sort');
    const orderSelect = document.getElementById('search-order');
    return {
      href: location.pathname + location.search + location.hash,
      q: new URLSearchParams(location.search).get('q') || '',
      input: input ? input.value : null,
      sort: grid ? grid.dataset.sort : null,
      order: grid ? grid.dataset.order : null,
      ids: Array.from(document.querySelectorAll('.thumb-card')).map((el) => Number(el.dataset.id)),
      selectSort: sortSelect ? sortSelect.value : null,
      selectOrder: orderSelect ? orderSelect.value : null
    };
  });
}

async function waitForGallery(page, expected) {
  await page.waitForFunction(({ q, sort, order, ids }) => {
    const grid = document.querySelector('.thumb-grid');
    const input = document.getElementById('search-input');
    if (!grid || !input) return false;
    if (grid.dataset.sort !== sort || grid.dataset.order !== order) return false;
    if (input.value !== q) return false;
    if ((new URLSearchParams(location.search).get('q') || '') !== q) return false;
    const got = Array.from(document.querySelectorAll('.thumb-card')).map((el) => Number(el.dataset.id));
    return JSON.stringify(got) === JSON.stringify(ids);
  }, expected, { timeout: 10000 });
}

async function withGallery(browser, fixture, prefs, run) {
  const context = await newContext(browser, fixture, prefs);
  const errors = [];
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push('page: ' + String(error)));
    await run(page, context);
    assert.deepEqual(errors, [], 'no script errors on the page');
  } finally {
    await context.close();
  }
}

test('Monbooru Tweaks default sort behaves like Monbooru in a real browser', { skip: BROWSER_PATH ? false : 'No Chrome/Edge found; set CHROME_PATH to run browser tests' }, async (t) => {
  const fixture = await startFixtureServer();
  const browser = await chromium.launch({ executablePath: BROWSER_PATH, headless: true });
  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => fixture.server.close(resolve));
  });

  await t.test('the built-in default leaves the gallery and its links untouched', async () => {
    await withGallery(browser, fixture, undefined, async (page) => {
      fixture.requests.length = 0;
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });
      await page.waitForTimeout(SETTLE_WAIT_MS);
      const state = await readState(page);
      assert.equal(state.q, 'folder:alpha');
      assert.equal(state.href, '/?q=folder%3Aalpha');
      assert.equal(state.selectSort, 'newest');
      assert.equal(state.selectOrder, 'desc');
      assert.deepEqual(fixture.requests.map((r) => r.q), ['folder:alpha'], 'no extra sorted request');

      fixture.requests.length = 0;
      await page.goto(fixture.origin + '/', { waitUntil: 'load' });
      await waitForGallery(page, { q: '', sort: 'newest', order: 'desc', ids: [2, 6, 4, 1, 5, 3] });
      await page.waitForTimeout(SETTLE_WAIT_MS);
      assert.equal((await readState(page)).href, '/');
      assert.deepEqual(fixture.requests.map((r) => r.q), [''], 'the root is not reloaded with a sort');
    });
  });

  await t.test('a File size default is in place before the first gallery shows', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      await page.goto(fixture.origin + '/', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 3, 4, 5, 2, 6] });
      let state = await readState(page);
      assert.equal(state.href, '/?q=sort%3Afilesize');
      assert.equal(state.selectSort, 'filesize');
      assert.equal(state.selectOrder, 'desc');

      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
      state = await readState(page);
      assert.equal(state.selectSort, 'filesize');

      // The sorted URL carries the sort as a term, so a reload keeps it.
      await page.reload({ waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
      assert.equal(fixture.requests.filter((r) => r.q === 'folder:alpha sort:filesize').length, 2, 'the reload uses the sorted URL directly');
    });
  });

  await t.test('folder and tag switches go straight to the sorted view', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });

      fixture.requests.length = 0;
      await page.click('.folder-link[data-folder="beta"]');
      await waitForGallery(page, { q: 'folder:beta sort:filesize', sort: 'filesize', order: 'desc', ids: [3, 5, 2] });
      assert.equal(fixture.requests.some((r) => r.q === 'folder:beta'), false, 'the unsorted folder URL is never requested');
      assert.equal(fixture.requests.some((r) => r.q === 'folder:beta sort:filesize'), true, 'the sorted folder URL is requested');

      fixture.requests.length = 0;
      await page.locator('.tag-link', { hasText: 'red' }).click();
      await waitForGallery(page, { q: 'tag:red sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 3, 5] });
      assert.equal(fixture.requests.some((r) => r.q === 'tag:red'), false, 'the unsorted tag URL is never requested');

      // A saved search carrying its own sort term is left exactly as it is.
      fixture.requests.length = 0;
      await page.click('.saved-search-link');
      await waitForGallery(page, { q: 'tag:red sort:newest', sort: 'newest', order: 'desc', ids: [1, 5, 3] });
      assert.deepEqual(fixture.requests.filter((r) => !r.hx).map((r) => r.q), ['tag:red sort:newest']);

      // A same-page # link is not a gallery switch.
      await page.click('#hash-link');
      await page.waitForFunction(() => location.hash === '#sidebar');
      await page.waitForTimeout(SETTLE_WAIT_MS);
      let state = await readState(page);
      assert.equal(state.q, 'tag:red sort:newest');
      assert.equal(state.sort, 'newest');
      assert.equal(state.href, '/?q=tag%3Ared+sort%3Anewest#sidebar');

      // The next folder switch picks the default up again.
      await page.click('.folder-link[data-folder="alpha"]');
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
      state = await readState(page);
      assert.equal(state.href.includes('#'), false);
    });
  });

  await t.test('explicit sorts and own-order searches always win', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      const cases = [
        { path: '/?q=sort%3Anewest', q: 'sort:newest', sort: 'newest', order: 'desc', ids: [2, 6, 4, 1, 5, 3] },
        { path: '/?q=tag%3Ared+sort%3Anewest', q: 'tag:red sort:newest', sort: 'newest', order: 'desc', ids: [1, 5, 3] },
        // Asking for the built-in default through params leaves the URL as it is; the explicit param still wins.
        { path: '/?q=folder%3Aalpha&sort=newest', q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] },
        { path: '/?sort=filesize&order=asc', q: 'sort:filesize:asc', sort: 'filesize', order: 'asc', ids: [6, 2, 5, 4, 3, 1] },
        { path: '/?q=similar%3A3', q: 'similar:3', sort: 'similarity', order: 'desc', ids: [2, 4, 5, 1, 6, 3] },
        { path: '/?q=collection%3A7', q: 'collection:7', sort: 'order', order: 'asc', ids: [5, 4, 2, 1] },
        { path: '/?q=-collection%3A7', q: '-collection:7 sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 3, 4, 5, 2, 6] }
      ];
      for (const item of cases) {
        await page.goto(fixture.origin + item.path, { waitUntil: 'load' });
        await waitForGallery(page, item);
        await page.waitForTimeout(SETTLE_WAIT_MS);
        const state = await readState(page);
        assert.equal(state.q, item.q, item.path);
        assert.equal(state.sort, item.sort, item.path);
        assert.equal(state.order, item.order, item.path);
        if (item.path.startsWith('/?q=-collection')) {
          assert.equal(state.selectSort, 'filesize', item.path);
        } else {
          assert.equal((state.href.match(/filesize/g) || []).length, item.path.includes('filesize') ? 1 : 0, item.path + ' carries no added filesize sort');
        }
      }
    });
  });

  await t.test('Collection order and ascending preferences write the right term', async () => {
    await withGallery(browser, fixture, { enabled: true, sort: 'order', order: 'desc' }, async (page) => {
      await page.goto(fixture.origin + '/?q=folder%3Abeta', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:beta sort:order', sort: 'order', order: 'asc', ids: [5, 2, 3] });
      let state = await readState(page);
      assert.equal(state.selectSort, 'order');
      assert.equal(state.selectOrder, 'asc', 'Collection order forces ascending like the native select');

      await page.goto(fixture.origin + '/', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'sort:order', sort: 'order', order: 'asc', ids: [5, 2, 3, 6, 1, 4] });
      state = await readState(page);
      assert.equal(state.href, '/?q=sort%3Aorder');
    });

    await withGallery(browser, fixture, { enabled: true, sort: 'newest', order: 'asc' }, async (page) => {
      await page.goto(fixture.origin + '/', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'sort:newest:asc', sort: 'newest', order: 'asc', ids: [3, 5, 1, 4, 6, 2] });
      const state = await readState(page);
      assert.equal(state.selectSort, 'newest');
      assert.equal(state.selectOrder, 'asc');
    });

    await withGallery(browser, fixture, { enabled: true, sort: 'filesize', order: 'asc' }, async (page) => {
      await page.goto(fixture.origin + '/?q=tag%3Ared', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'tag:red sort:filesize:asc', sort: 'filesize', order: 'asc', ids: [5, 3, 1] });
    });
  });

  await t.test('switching default sort off leaves galleries and links alone', async () => {
    await withGallery(browser, fixture, { enabled: false, sort: 'filesize', order: 'desc' }, async (page) => {
      fixture.requests.length = 0;
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });
      await page.waitForTimeout(SETTLE_WAIT_MS);
      assert.equal((await readState(page)).q, 'folder:alpha');
      assert.deepEqual(fixture.requests.map((r) => r.q), ['folder:alpha']);

      fixture.requests.length = 0;
      await page.click('.folder-link[data-folder="beta"]');
      await waitForGallery(page, { q: 'folder:beta', sort: 'newest', order: 'desc', ids: [2, 5, 3] });
      assert.equal(fixture.requests.some((r) => r.q === 'folder:beta'), true, 'the plain folder URL is requested');
      assert.equal(fixture.requests.some((r) => r.q.includes('sort:')), false);
    });
  });

  await t.test('a Date added pick in the Sort menu sticks instead of snapping back', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });

      await page.selectOption('#search-sort', 'newest');
      await waitForGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });
      let state = await readState(page);
      assert.equal(state.input, 'folder:alpha', 'the pick leaves no sort term in the search box');
      assert.equal(state.selectSort, 'newest');
      assert.equal(state.selectOrder, 'desc');

      // Past the swap settle delay the page is still on the manual pick.
      await page.waitForTimeout(SETTLE_WAIT_MS);
      state = await readState(page);
      assert.equal(state.q, 'folder:alpha', 'the manual pick is not rewritten');
      assert.equal(state.sort, 'newest');
      assert.deepEqual(state.ids, [2, 4, 1]);

      // Changing direction from the Sort menu is equally respected.
      await page.click('.folder-link[data-folder="beta"]');
      await waitForGallery(page, { q: 'folder:beta sort:filesize', sort: 'filesize', order: 'desc', ids: [3, 5, 2] });
      await page.selectOption('#search-order', 'asc');
      await waitForGallery(page, { q: 'folder:beta sort:filesize:asc', sort: 'filesize', order: 'asc', ids: [2, 5, 3] });
      await page.waitForTimeout(SETTLE_WAIT_MS);
      state = await readState(page);
      assert.equal(state.q, 'folder:beta sort:filesize:asc');
      assert.equal(state.order, 'asc');

      // Leaving that view through a folder switch applies the default again.
      await page.click('.folder-link[data-folder="alpha"]');
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
    });
  });

  await t.test('a Date added pick still sticks when the swap lands after the grace window', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });

      // Make the next search take longer than the 3s swap window, like a slow server would.
      await page.evaluate(() => {
        const realFetch = window.fetch.bind(window);
        let delayed = false;
        window.fetch = function (...args) {
          if (delayed) return realFetch(...args);
          delayed = true;
          return new Promise((resolve, reject) => {
            window.setTimeout(() => realFetch(...args).then(resolve, reject), 3400);
          });
        };
      });

      await page.selectOption('#search-sort', 'newest');
      await waitForGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });
      await page.waitForTimeout(SETTLE_WAIT_MS);
      const state = await readState(page);
      assert.equal(state.q, 'folder:alpha', 'the late manual pick is not rewritten');
      assert.equal(state.sort, 'newest');
      assert.deepEqual(state.ids, [2, 4, 1]);
    });
  });

  await t.test('a search swapped in without a sort is re-requested with the default', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      fixture.requests.length = 0;
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
      fixture.requests.length = 0;

      await page.fill('#search-input', 'tag:red');
      await page.click('#search-submit');
      await waitForGallery(page, { q: 'tag:red sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 3, 5] });
      const state = await readState(page);
      assert.equal(state.href, '/?q=tag%3Ared+sort%3Afilesize');
      assert.ok(fixture.requests.some((r) => r.hx && r.q === 'tag:red'), 'the swap fetched tag:red without a term');
      assert.ok(fixture.requests.some((r) => !r.hx && r.q === 'tag:red sort:filesize'), 'then the sorted URL was loaded');
    });
  });

  await t.test('the popup saves preferences, follows them live, and survives a reload', async () => {
    const context = await newContext(browser, fixture, undefined);
    const errors = [];
    try {
      const popup = await context.newPage();
      popup.on('pageerror', (error) => errors.push('popup: ' + String(error)));
      await popup.goto(fixture.origin + '/popup.html', { waitUntil: 'load' });
      const rawStored = () => popup.evaluate((keys) => [localStorage.getItem(keys.enabled), localStorage.getItem(keys.sort), localStorage.getItem(keys.order)], FALLBACK);
      const storedPrefs = () => popup.evaluate((keys) => ({
        enabled: localStorage.getItem(keys.enabled) !== '0',
        sort: localStorage.getItem(keys.sort),
        order: localStorage.getItem(keys.order)
      }), FALLBACK);
      assert.equal(await popup.locator('#sortEnabled').isChecked(), true, 'default sort starts enabled');
      assert.equal(await popup.inputValue('#sort'), 'newest');
      assert.equal(await popup.inputValue('#order'), 'desc');
      assert.equal(await popup.locator('#order').isDisabled(), false);
      assert.deepEqual(await rawStored(), [null, null, null], 'popup has not written anything yet');

      // Picking Collection order locks the direction to ascending.
      await popup.selectOption('#sort', 'order');
      assert.equal(await popup.inputValue('#order'), 'asc');
      assert.equal(await popup.locator('#order').isDisabled(), true);
      assert.deepEqual(await storedPrefs(), { enabled: true, sort: 'order', order: 'asc' });

      // Back to Date added, newest first: the built-in default, so nothing is rewritten.
      await popup.selectOption('#sort', 'newest');
      await popup.selectOption('#order', 'desc');
      assert.deepEqual(await storedPrefs(), { enabled: true, sort: 'newest', order: 'desc' });

      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push('page: ' + String(error)));
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });

      // Changing the popup while an unsorted gallery is open re-sorts it live.
      await popup.selectOption('#sort', 'filesize');
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });
      assert.deepEqual(await storedPrefs(), { enabled: true, sort: 'filesize', order: 'desc' });

      // The next folder switch uses the newest popup choice.
      await popup.selectOption('#sort', 'order');
      assert.equal(await popup.locator('#order').isDisabled(), true);
      await page.click('.folder-link[data-folder="beta"]');
      await waitForGallery(page, { q: 'folder:beta sort:order', sort: 'order', order: 'asc', ids: [5, 2, 3] });

      // Switch off in the popup: the next folder link stays on the native fallback.
      await popup.locator('label[for="sortEnabled"]').click();
      assert.equal(await popup.locator('#sortEnabled').isChecked(), false);
      await page.click('.folder-link[data-folder="alpha"]');
      await waitForGallery(page, { q: 'folder:alpha', sort: 'newest', order: 'desc', ids: [2, 4, 1] });

      // Switch on again, pick File size, reload the popup: the controls still show it.
      await popup.locator('label[for="sortEnabled"]').click();
      await popup.selectOption('#sort', 'filesize');
      await popup.selectOption('#order', 'asc');
      assert.deepEqual(await storedPrefs(), { enabled: true, sort: 'filesize', order: 'asc' });
      await popup.reload({ waitUntil: 'load' });
      assert.equal(await popup.locator('#sortEnabled').isChecked(), true);
      assert.equal(await popup.inputValue('#sort'), 'filesize');
      assert.equal(await popup.inputValue('#order'), 'asc');

      await page.click('.folder-link[data-folder="beta"]');
      await waitForGallery(page, { q: 'folder:beta sort:filesize:asc', sort: 'filesize', order: 'asc', ids: [2, 5, 3] });
      assert.deepEqual(errors, [], 'no script errors in the popup or gallery');
    } finally {
      await context.close();
    }
  });

  await t.test('detail and tag pages are never rewritten and detail links are not intercepted', async () => {
    await withGallery(browser, fixture, FILESIZE, async (page) => {
      await page.goto(fixture.origin + '/?q=folder%3Aalpha', { waitUntil: 'load' });
      await waitForGallery(page, { q: 'folder:alpha sort:filesize', sort: 'filesize', order: 'desc', ids: [1, 4, 2] });

      await page.locator('.thumb-card[data-id="4"] a.thumb-link').click();
      await page.waitForURL(/\/images\/4$/);
      await page.waitForSelector('.detail-page');
      await page.waitForTimeout(SETTLE_WAIT_MS);
      assert.equal(new URL(page.url()).pathname, '/images/4');
      assert.equal(new URL(page.url()).search, '', 'a detail page URL stays bare');

      fixture.requests.length = 0;
      await page.goto(fixture.origin + '/tags', { waitUntil: 'load' });
      await page.waitForSelector('h1');
      await page.waitForTimeout(SETTLE_WAIT_MS);
      assert.equal(new URL(page.url()).pathname, '/tags');
      assert.equal(new URL(page.url()).search, '', 'a tag page URL stays bare');
      assert.deepEqual(fixture.requests, [], 'neither non-gallery page touches the gallery');
    });
  });

  await t.test('fixture expectations match the explicit orders used above', () => {
    assert.deepEqual(expectedIds('folder:beta sort:filesize'), [3, 5, 2]);
    assert.deepEqual(expectedIds('folder:alpha sort:order'), [2, 1, 4]);
    assert.deepEqual(expectedIds('similar:3'), [2, 4, 5, 1, 6, 3]);
    assert.deepEqual(expectedIds('collection:7'), [5, 4, 2, 1]);
  });
});
