# Monbooru Tweaks

**Optional tweaks for Monbooru galleries, behind one small settings menu.**

A lightweight Manifest V3 browser add-on for self-hosted Monbooru image galleries. It adds a Masonry layout, autoplay for GIF and video cards, an extra-large thumbnail size, a persistent default sort, an image-page layout that gives the picture room and puts previous / next previews on it, and a few more conveniences. Everything is optional and shares one set of settings between the toolbar popup and a gear menu on the page.

![The Monbooru demo gallery with Monbooru Tweaks loaded](docs/screenshots/gallery-masonry.webp)

*The sample gallery at [demo.monbooru.com](https://demo.monbooru.com/) with Monbooru Tweaks loaded: uncropped Masonry cards, **XL** added to the Thumbs ramp, and the top pager folded into the status row.*

> All screenshots in this README were captured on the live [demo site](https://demo.monbooru.com/) with the add-on loaded in Chromium at 1440x1000. The demo gallery has 60 still images, which is noted where it affects a screenshot.

## Features at a glance

| Tweak | Where you set it | Out of the box |
|---|---|---|
| Masonry view | **View: Grid / Masonry** on the gallery, or the popup | On |
| Autoplay GIFs and videos | Gear menu or popup | On |
| XL thumbnails | **XL** on Monbooru's own Thumbs ramp | Off (native size) |
| Default sort | **Sort by** and **Direction** in the gear or popup | Date added, descending |
| Page count in the status row | Automatic | On |
| Move tags and annotations | Gear menu or popup | On |
| Folder row in Metadata | Automatic on image pages | On |
| Picture margin | Slider in the gear or popup | 28px |
| Prev / next previews | Gear menu or popup | On |
| Preview size | Slider in the gear or popup | 120px |
| Prefetch | **Viewer** slider in the gear or popup | 2 images |

## Masonry view

![Native Grid view of the demo gallery](docs/screenshots/gallery-grid.webp)

*Switching **View** from **Masonry** to **Grid** on the demo returns the same gallery to Monbooru's native square grid.*

- Places each card in the shortest column and keeps its image's original aspect ratio, so nothing is cropped.
- Column count follows Monbooru's own S / M / L thumbnail sizes, the add-on's XL size and the same narrow-screen rules as Grid.
- Keeps the native DOM, tab and reading order. Date and cluster headers and the empty-result message span the full width.
- Recalculates on resize, image load, size changes and gallery swaps (pagination, search, filters).
- Switching back to Grid restores Monbooru's inline styles, aspect ratios and lazy-loading attributes. The popup switch and the View switch do the same thing.

## Autoplay GIFs and videos

<img src="docs/screenshots/settings-gallery-group.png" width="360" alt="Gallery settings group with Masonry view, Autoplay GIFs and videos and Default sort switched on">

*The **Gallery** group in the in-page gear. Autoplay is the second switch.*

- The public demo gallery used for these screenshots contains only still images (no GIF or video cards), so autoplay itself cannot be shown in a demo screenshot.
- On a gallery with animated cards, each GIF or video card plays Monbooru's short silent hover clip in place of its still while it is on or near the screen, in both Grid and Masonry. The still returns when the card scrolls out of view.
- Full video files are never loaded by this tweak; it only uses the animated preview Monbooru already serves. A clip that fails to load stays on its still.
- The switch applies to open galleries immediately. Monbooru's own hover preview keeps working alongside it. When autoplay is off, hover behaves exactly like stock Monbooru.

## XL thumbnails

![Demo gallery with XL thumbnails](docs/screenshots/xl-thumbnails.webp)

*Thumbs set to **XL** on the demo: 360px columns in Masonry.*

- Monbooru's **Thumbs** ramp keeps its native **S / M / L** buttons and gains **XL**; there is no separate XL switch in the gear or popup.
- XL works in both Grid and Masonry and is remembered across reloads and tabs.
- Picking a native S / M / L button leaves XL, selects that native size and remembers it. Clearing the stored size on an open tab drops XL back to the native size on record.
- XL widens the existing columns in the browser; no new thumbnail file is generated on the server.

## Default sort

![Demo gallery sorted by File size using Default sort](docs/screenshots/default-sort.webp)

*With **Default sort** set to **File size**, opening the bare demo address lands on the demo's own sorted URL (`/?q=sort%3Afilesize`): the search bar carries `sort:filesize` and the cards show their file sizes.*

<img src="docs/screenshots/settings-default-sort.png" width="380" alt="Default sort controls showing Sort by File size and Direction Ascending">

*The **Sort by** and **Direction** selects under Default sort in the gear (shown set to File size and Ascending; the gallery capture above was taken with Date added / Descending before Direction was changed).*

- **Sort by** offers Date added, File size and Collection order. **Direction** is ascending or descending, except for Collection order, which is always ascending and locks the Direction select.
- A gallery URL with no sort of its own is rewritten to include a `sort:<sort>[:<order>]` term in `q` — the same form Monbooru's own Sort menu writes — before the gallery is shown. Reloading, bookmarking or pressing Back keeps it.
- Plain left clicks on gallery links (folders, tags, sources, saved searches) go straight to the sorted URL. Modifier, middle and new-tab clicks are left to the browser.
- In-page searches swapped in without a sort are re-requested with the default. Explicit `sort=` / `order=` parameters, sort terms, `similar:` and `collection:` searches, and a sort picked in Monbooru's own Sort menu all win over the default.
- Date added, descending is Monbooru's built-in fallback, so with that choice nothing is rewritten and the add-on stays out of the way. Random, similarity and plugin sorts are not offered as defaults because they only make sense for one search.
- Turning Default sort off keeps the chosen sort and direction ready for when it is turned on again.

## Page count in the status row

![Gallery status row on the demo with the moved pager](docs/screenshots/status-row-xl.png)

*The demo's status row: Per page, Thumbs (with **XL** selected), View, Select mode, the Tweaks gear, and the top pager **Page 1 / 2 — Next →** moved in directly after the gear.*

- Monbooru's top pager moves from its own row above the grid into the gallery status row, separated from the gear by a short 1px rule. The bottom pager is left where Monbooru renders it.
- It uses compact 20px controls so the status row keeps its height, and works in both Masonry and Grid. Pagination links, the `Page X / Y` jump dialog and Monbooru's keyboard shortcuts keep working.
- Page swaps and lazy-count updates replace the moved pager with the new page's count. Single-page and empty results show no moved pager and no divider.
- On screens 600px and narrower it wraps onto its own line and the divider is hidden.

## Image page

![The demo image page with Monbooru Tweaks](docs/screenshots/image-page.webp)

*Image 74 on the demo: the picture is larger, the previous and next previews sit over its top corners, the Folder row appears in Metadata, and the tags, annotations and other controls have moved below the metadata in the right column.*

- **Move tags and annotations** (in the **Image page** settings group) moves everything under the picture — Personal note, Annotations, the tag editor, plugin panels and the danger zone — to the bottom of the right column, under the similar-tags block. The controls keep their IDs and behaviour. Monbooru's picture grows into the free height, with equal space above and below.
- The gear at the right end of the detail toolbar opens the same settings. On narrow (stacked) layouts Monbooru's own cap, spacing and order are left untouched.
- A clickable **Folder** row is added under **Path** in Metadata, showing the relative folder (or `/` at the root) and linking to the matching `folder:"..."` search. It is added whether Move tags and annotations is on or off.
- **Picture margin** (0-200px, default 28px) sets the empty space above and below the picture while the controls are moved; the space stays equal, so a larger margin pushes the picture down and shrinks it, down to a 120px floor on short windows.
- Turning **Move tags and annotations** off returns every control under the picture in its original order with Monbooru's own sizing and spacing.

<img src="docs/screenshots/settings-image-page.png" width="340" alt="Image page settings group with Move tags and annotations, Picture margin, Prev / next previews and Preview size">

*The **Image page** group in the gear: Move tags and annotations, Picture margin, Prev / next previews and Preview size.*

## Prev / next previews and the viewer

![Full-screen viewer on the demo with previous and next previews in its top corners](docs/screenshots/viewer-previews.webp)

*The full-screen viewer on the demo, with the previous and next previews laid over its top corners; clicking one moves the viewer.*

- On an image page, two small square thumbnails are overlaid on the top corners of the picture area — the previous image on the left and the next on the right — linked to those image pages. They take no flow height, so the picture keeps its full height.
- The same previews appear over the top corners of Monbooru's full-screen viewer. They follow it as you step through images, and clicking one presses the viewer's own previous / next controls, so zoom, swipe, slideshow and wrap-around stay Monbooru's.
- **Preview size** (64-240px, default 120px) sets their size in both places. Turning **Prev / next previews** off hides them everywhere.
- Thumbnails are capped on narrow or short screens (26vw / 24vh) so both always fit.

**Prefetch** (0-10 images, default 2; 0 turns it off) preloads upcoming non-video images of the current search in the background, so stepping forward in the viewer is instant. Videos are skipped, and an open viewer moves the window with the image on screen. Prefetch has no visible UI beyond its slider in the **Viewer** settings group (see the popup below).

## Settings

| Toolbar popup | In-page gear |
|---|---|
| <img src="docs/screenshots/popup-dark.png" width="300" alt="The Monbooru Tweaks toolbar popup: Gallery, Image page and Viewer groups"> | <img src="docs/screenshots/settings-panel.png" width="300" alt="The in-page gear panel on the gallery: the same three groups"> |

- Both entry points share one set of preferences in browser sync storage. Changes reach open Monbooru tabs and any open popup immediately.
- The panel is grouped into **Gallery**, **Image page** and **Viewer**. On the gallery, the gear sits beside **Select mode** in the status row; on image pages, at the right end of the detail toolbar.
- Click the gear again, click outside, tab away, or press **Escape** to close the panel. The panel is capped to the room below the gear and scrolls only when it does not fit.
- Turning a switch off never forgets the value beside it (the sort choice, the picture margin or the preview size).
- The **Autoplay**, **Prev / next previews** and **Move tags and annotations** switches apply to open pages as soon as they are flipped; sliders update an open image page live as you drag.

## Install

### Chrome or Edge (unpacked)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this `monbooru-tweaks` folder (the one containing `manifest.json`).
4. Pin **Monbooru Tweaks** from the extensions menu if you want quick access to the popup.

### Firefox (temporary)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `monbooru-tweaks/manifest.json`.

Temporary add-ons are removed when Firefox restarts, so load it again after a restart.

### Upgrading from earlier add-ons

- This add-on replaces the earlier `monbooru-masonry` package and folds in the former standalone `monbooru-default-sort` add-on. Disable or remove those copies before loading Tweaks; running the old Default Sort add-on beside Tweaks would make both write sort terms.
- The storage keys for Masonry, thumbnail size (including XL) and the default sort are unchanged, so those choices normally carry over. Chrome derives an unpacked add-on's ID from its folder path, so if you load this folder from a different path than before, check that your choices carried over.
- The standalone Default Sort add-on used its own storage keys, so its sort choice is not migrated. Pick the sort once in the Tweaks popup or gear.

## Use

Open any Monbooru gallery page. The add-on is active by default: **Masonry view**, **Autoplay GIFs and videos** and **Default sort** are on; thumbnails stay at Monbooru's own size until you pick **XL** on the Thumbs ramp; and the default sort is **Date added, newest first**, which is Monbooru's own fallback — so out of the box nothing about the gallery's order or URLs changes.

Nothing needs to be installed or changed on the Monbooru server.

## Permissions and privacy

- **`storage`** is the only permission. These keys are stored in browser sync storage:
  - `enabled` — Masonry on / off (default `true`).
  - `autoplay` — Autoplay GIFs and videos on / off (default `true`).
  - `thumbSize` — `s`, `m`, `l` or `xl` (empty until a choice is made).
  - `nativeThumbSize` — the last native `s` / `m` / `l` size seen (default `m`), kept so a stored `thumbSize` of `xl` still resolves.
  - `sortEnabled` — Default sort on / off (default `true`).
  - `sort` — `newest`, `filesize` or `order` (default `newest`).
  - `sortOrder` — `asc` or `desc` (default `desc`; always `asc` for Collection order).
  - `detailMargin` — picture margin in pixels, 0-200 (default `28`).
  - `detailMoveTags` — Move tags and annotations (default `true`).
  - `detailPreviews` — Prev / next previews (default `true`).
  - `previewSize` — preview thumbnail size in pixels, 64-240 (default `120`).
  - `prefetchCount` — upcoming non-video images to preload, 0-10 (default `2`; `0` is off).
- Out-of-range values are clamped when read. Without extension storage (for example when a script is injected by hand or in test fixtures), the same preferences fall back to page `localStorage` under `monbooru-masonry.enabled`, `monbooru-masonry.thumb-size`, `monbooru-masonry.native-thumb-size`, `monbooru-tweaks.autoplay`, `monbooru-tweaks.sort-enabled`, `monbooru-tweaks.sort`, `monbooru-tweaks.sort-order`, `monbooru-tweaks.detail-margin`, `monbooru-tweaks.detail-move-tags`, `monbooru-tweaks.detail-previews`, `monbooru-tweaks.preview-size` and `monbooru-tweaks.prefetch-count`. The installed add-on uses `chrome.storage.sync` and touches no page storage.
- Content scripts are registered for `http://*/*` and `https://*/*` because Monbooru is self-hosted and can live on any address or port. The scripts do nothing on pages without Monbooru's gallery or image-page markup, and the sort script only acts on gallery URLs at the site root.
- The add-on collects no data and adds no ads or tracking. It contacts no third party: the only requests it makes go to the same Monbooru server that served the page — the slide order for the viewer previews (`/internal/slideshow`) and the upcoming image files for Prefetch (`/images/{id}/view`). With Prefetch at 0 only the slide order is requested.

## Limitations

- It only affects galleries opened in a browser where the add-on is loaded. Other browsers, embedded clients, the API and server-rendered output keep the native grid and sort.
- It relies on Monbooru's current markup and script contract: `.thumb-grid`, `.thumb-card`, `.thumb-img`, `.gallery-status-row`, `.view-prefs`, `#thumb-size-ramp`, `--thumb-max`, `#gallery-pager-top`, `.pagination`, `.page-jump`, `#search-form`, `#search-input`, `#search-sort`, `#search-order`, `#gallery-grid`, the `q` parameter, and the `htmx:afterSwap` / `htmx:afterSettle` / `htmx:historyRestore` events. It was built and tested against **Monbooru v2.0.0**. If a future release renames these, selectors need updating.
- The previews, viewer overlay, Folder row and relocated controls depend on Monbooru's detail markup: the `a.nav-arrow` links, `#viewer-btn` data attributes, `#viewer-dialog` and its `.viewer-bar` buttons, `#place-image-dialog[data-current-folder]`, `.detail-body` / `.detail-main` / `.detail-meta-col` / `.detail-media`, and the `/internal/slideshow`, `/thumbnails/{gallery}/{id}.jpg` and `/images/{id}/view` routes. If those change, the affected extras simply do not appear. If `data-current-folder` is missing, no Folder row is added.
- Because Move tags and annotations relocates whatever follows the picture in `.detail-main`, a future control that must stay in the main column would need adding to its keep-in-place list (scripts, dialogs and `.manga-actions` are already kept). Turning the toggle off restores the stock order regardless.
- Visual order in Masonry is column-balanced rather than strict row order; DOM, tab and accessibility-tree order stay native. Hover previews use the still thumbnail's aspect ratio, so a differently shaped clip is letterboxed inside the card instead of resizing it.
- Autoplay loops Monbooru's short silent animated hover preview rather than playing the original GIF or video file, so what plays in the grid has neither the full length nor sound.
- XL widens columns in the browser; it does not create a new thumbnail file on the server. The native S / M / L size is learned from a gallery page; if an `xl` preference is read on a fresh page with nothing recorded yet, it falls back to `m`.
- Default sort assumes Monbooru is served at the site root (its gallery route is `/`). Only Date added, File size and Collection order can be defaults. A manual **Date added** pick leaves no sort term in the URL, so it sticks only for that view. An in-page htmx search that lands without a sort briefly shows native Date added results for roughly the 250ms settle delay before the sorted page replaces it. `similar:` and `collection:` searches keep their own ordering unless you pick a sort in Monbooru's Sort menu. If Monbooru ever ships its own default-sort preference, turn this switch off; the two would otherwise both write sort terms.
- The theme's colours and fonts are not replaced by the add-on; Grid mode's custom properties and control layout come from Monbooru itself.

## Development and tests

```sh
npm install
npm test                 # unit + browser tests; unpacked add-on tests run when configured
npm run test:unit        # layout and sort/URL math only, no browser needed
npm run test:browser     # real-browser Masonry, XL, sort, detail-page and popup tests against fixtures
npm run test:detail      # real-browser image detail page layout, margin/gear, previews and viewer tests
npm run test:extension   # unpacked add-on tests (needs Chrome for Testing)
```

- The browser and detail tests use `playwright-core` with an installed Chrome or Edge. Set `CHROME_PATH` if it is not found automatically. They run local fixture servers mirroring Monbooru's gallery and image-page markup and behaviour.
- `tests/extension.test.mjs` loads this folder as a real unpacked extension with `chrome.storage.sync`. Branded Chrome ignores `--load-extension`, so point `EXTENSION_CHROME_PATH` at a Chrome for Testing or Chromium binary; without it the add-on tests are skipped.

```powershell
$env:EXTENSION_CHROME_PATH = 'C:\path\to\chrome-for-testing\chrome.exe'
npm run test:extension
```

The suites cover:

- **Layout and sort rules** (29 tests): column placement math, thumbnail sizing, sort preference normalisation, `sort:` term writing, URL rewriting and explicit-sort detection.
- **Browser** (31 tests): square-before / uncropped-after Masonry layout, column counts at desktop and phone widths and across S / M / L / XL, no overlaps and preserved aspect ratios, hover previews, XL on the Thumbs ramp surviving reloads and Grid, restoring native styles and lazy loading in Grid, swapped-in pages, cluster headers and empty results, the relocated compact pager, the gear menu's placement, groups, controls, live updates, clamping and mobile fit, the popup's controls and sync, autoplay on / off, broken-clip fallback and new-card tracking, and the built-in default sort leaving the gallery and its links untouched.
- **Detail page** (part of the 31 detail + sort.browser tests): controls moving into the right column and returning in order, live swaps of tags and the danger zone, the picture growing with equal space above and below and its 120px floor, the Picture margin slider, the Folder row and link, the top-corner previews and their size / toggle / legacy-key behaviour, the full-screen viewer overlay following viewer steps, Prefetch windowing and clamping, and phone-viewport fit.
- **Default sort** (the rest of the 31): File size applied before first paint and surviving reloads, link interception and modifier clicks, the 3s Sort-menu grace window, post-swap correction, explicit sorts winning, negation, Collection order and ascending terms, Default sort off, and the storage-less popup fallback.
- **Unpacked extension** (3 tests): content scripts activating on their own, gear and popup staying in sync through `chrome.storage.sync` for every preference, live relocation from the popup, XL picked only on the Thumbs ramp and surviving reloads and Grid, clearing `thumbSize` dropping XL back to the native size on record, both layouts surviving reloads, shared sort keys and live re-sorting, and the installed add-on never touching page `localStorage`.

All 94 tests pass with Node 22, `playwright-core` 1.66 and Chromium (Playwright build 1234).

## Files

- `manifest.json` — Manifest V3 definition; content scripts (`layout.js`, `masonry.js`, `sort-pref.js`, `default-sort.js`, `detail.js`) and stylesheets (`masonry.css`, `detail.css`) running at `document_start`.
- `src/layout.js` — pure column and placement math (also usable from Node).
- `src/masonry.js` — gallery scan and sizing, image ratio pinning, autoplay, View and Thumbs controls, the gear menu (gallery and detail toolbar), top-pager relocation and teardown.
- `src/masonry.css` — Masonry styles, XL width override, injected View control, gear panel and compact status-row pager.
- `src/detail.js` — image-page relocator with markers and toggle, equal-gap picture height measurement, Folder row, top-corner previews, full-screen viewer overlay and Prefetch.
- `src/detail.css` — styles for relocated controls, the Folder link, image and viewer previews, and the wide-screen picture cap and spacing.
- `src/sort-pref.js` — pure sort preference and URL rules (UMD: browser global `MonbooruDefaultSort`, also usable from Node).
- `src/default-sort.js` — sort URL rewrite, link interception, post-swap correction, Sort-menu grace window and storage sync.
- `src/popup.html`, `src/popup.css`, `src/popup.js` — toolbar settings popup.
- `icons/` — cog icon source (`icon.svg`) and 16 / 32 / 48 / 128px PNG renders.
- `docs/screenshots/` — the demo-site screenshots used in this README.
- `tests/` — `layout.test.mjs`, `sort-pref.test.mjs`, `browser.test.mjs`, `sort-fixture.mjs`, `sort.browser.test.mjs`, `detail.test.mjs` and `extension.test.mjs`.

## License

Released under the [MIT License](LICENSE).
