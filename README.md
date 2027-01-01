# Monbooru Tweaks

Optional tweaks for Monbooru galleries, behind one small settings menu.

---

## Features

### Masonry view

Places cards in the shortest column and keeps each image's original aspect ratio, so nothing is cropped. Switch between **Grid** and **Masonry** under **View** on any gallery.

![Masonry view on the demo gallery](docs/screenshots/gallery-masonry.webp)

---

### Autoplay GIFs and videos

On by default. GIF and video cards play Monbooru's short silent hover clip while they are on or near the screen, and return to their still when scrolled away.

---

### XL thumbnails

Adds an **XL** button to Monbooru's Thumbs ramp for 360px columns. Works in Grid and Masonry and is remembered across reloads.

![XL thumbnails on the demo gallery](docs/screenshots/xl-thumbnails.webp)

---

### Default sort

Keeps a chosen sort — Date added, File size or Collection order, ascending or descending — across folders, tags and searches instead of falling back to Date added. With the built-in fallback (Date added, descending) nothing changes.

![Demo gallery sorted by File size](docs/screenshots/default-sort.webp)

---

### Page count

Moves the top pager into the gallery status row, right after the Tweaks gear (XL is selected in this capture).

![Status row with the moved pager on the demo](docs/screenshots/status-row-xl.png)

---

### Image page

Moves tags, annotations and the other controls below the picture into the right column, adds a clickable **Folder** row under **Path** in Metadata, and lets the picture grow into the freed space. **Picture margin** sets the equal space above and below the picture.

![Image page on the demo](docs/screenshots/image-page.webp)

---

### Customisable metadata

Adds a gear to the **Metadata** card that opens a switch for every row. Monbooru's own rows are on by default; the rows Tweaks adds sit below a divider and start off, so the card matches stock Monbooru until you switch them on. The card gains **Folder** under **Path**, **File URL** under **Image ID**, **File name** under **Path**, and **Orientation**, **Aspect ratio** (whole-number ratios like `16 : 9` when they reduce neatly, otherwise `x.xx : 1`) and **Megapixels** under **Resolution**. Choices are remembered and synced like the other settings.

A reorder button beside the gear switches the same panel to a list of every field (hidden ones included). Drag a row by its grip, or use the up and down arrows, and the card follows the new order; **Reset order** puts Monbooru's own order back.

![Metadata card with its field switches open on the demo](docs/screenshots/metadata-card.webp)

---

### Prev / next previews

Shows clickable previous and next thumbnails over the top corners of the picture and of Monbooru's full-screen viewer. **Preview size** sets how large they are.

![Full-screen viewer with previous and next previews](docs/screenshots/viewer-previews.webp)

---

### Prefetch

Preloads upcoming images of the current search in the background so stepping forward in the viewer is instant. Choose 0–10 images; the default is 2, and 0 turns it off.

---

### Settings

The same grouped settings live in the toolbar popup and in a gear menu on gallery and image pages, and stay in sync.

| Toolbar popup | In-page gear |
|---|---|
| <img src="docs/screenshots/popup-dark.png" width="300" alt="Monbooru Tweaks toolbar popup"> | <img src="docs/screenshots/settings-panel.png" width="300" alt="In-page Monbooru Tweaks gear panel"> |

---

## Install

1. Clone or download this repository.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

For Firefox, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and select `manifest.json`; temporary add-ons are removed when Firefox restarts.

No changes are needed on the Monbooru server.

---

## Privacy

The add-on uses only the `storage` permission to sync preferences. It collects no data, contacts no third party, and only talks to the Monbooru server that served the page.

---

## Development

```sh
npm install
npm test
```

The tests use `playwright-core` with an installed Chrome or Edge; set `CHROME_PATH` if it is not found automatically. The unpacked-extension tests also need a Chrome for Testing or Chromium binary via `EXTENSION_CHROME_PATH`.

---

## License

[MIT](LICENSE)

The toolbar popup bundles JetBrains Mono, licensed under the [SIL Open Font License 1.1](src/fonts/OFL.txt).