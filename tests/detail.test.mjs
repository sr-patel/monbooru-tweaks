import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DETAIL_SCRIPT = path.join(ROOT, 'src', 'detail.js');
const DETAIL_STYLE = path.join(ROOT, 'src', 'detail.css');
const LAYOUT_SCRIPT = path.join(ROOT, 'src', 'layout.js');
const MASONRY_SCRIPT = path.join(ROOT, 'src', 'masonry.js');
const MASONRY_STYLE = path.join(ROOT, 'src', 'masonry.css');

// Metadata card preferences (page localStorage fallback keys).
const META_PREFS_KEY = 'monbooru-tweaks.detail-meta-prefs';
const META_LEGACY_KEY = 'monbooru-tweaks.detail-hidden-meta';
// Tweaks' own rows start hidden for a fresh profile.
const DEFAULT_HIDDEN_META = ['aspect-ratio', 'file-name', 'file-url', 'folder', 'megapixels', 'orientation'];
// Fixture card order: Monbooru's rows with the derived rows under their sources.
const FIXTURE_CARD_LABELS = ['Image ID', 'File URL', 'Path', 'Folder', 'File name', 'Type', 'Resolution', 'Orientation', 'Aspect ratio', 'Megapixels', 'File size', 'Sources'];
const FIXTURE_CARD_KEYS = ['image-id', 'file-url', 'path', 'folder', 'file-name', 'type', 'resolution', 'orientation', 'aspect-ratio', 'megapixels', 'file-size', 'sources'];
// Switch panel order: stock rows in card order, then Tweaks rows in card order.
const FIXTURE_MENU_LABELS = ['Image ID', 'Path', 'Type', 'Resolution', 'File size', 'Sources', 'File URL', 'Folder', 'File name', 'Orientation', 'Aspect ratio', 'Megapixels'];
const FIXTURE_MENU_KEYS = ['image-id', 'path', 'type', 'resolution', 'file-size', 'sources', 'file-url', 'folder', 'file-name', 'orientation', 'aspect-ratio', 'megapixels'];
const FIXTURE_STOCK_LABELS = ['Image ID', 'Path', 'Type', 'Resolution', 'File size', 'Sources'];
// Switch states for a fresh profile: stock rows on, Tweaks rows off.
const FIXTURE_DEFAULT_CHECKED = [true, true, true, true, true, true, false, false, false, false, false, false];
const clearMetaPrefs = (page) => page.evaluate((keys) => {
  for (const key of keys) localStorage.removeItem(key);
}, [META_PREFS_KEY, META_LEGACY_KEY]);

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

function escAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

// Mirrors the real image detail page closely enough to exercise the add-on:
// the two-column detail-body, commentary and annotations, the tag editor,
// plugin panel, danger zone with its dialogs, metadata table, and the
// related-images block that arrives by outerHTML swap after load. The add-on
// script is loaded from <head> like a document_start content script.
function detailPage(folder) {
  const canonical = 'C:/Gallery/' + (folder ? folder + '/' : '') + 'pic.png';
  const folderAttr = escAttr(folder);
  const danger = `
    <div id="detail-danger-zone">
      <div class="danger-zone">
        <button type="button" id="remove-tags-btn" class="btn-warning" onclick="openRemoveTagsDialog()">Remove tags...</button>
        <button type="button" id="place-image-btn" onclick="openPlaceImageDialog()">Rename / move...</button>
        <button class="btn-danger" id="delete-image-btn" onclick="openDeleteDialog()">Delete image</button>
      </div>
      <dialog id="remove-tags-dialog" data-image-id="1">
        <p>Remove tags from this image</p>
        <button type="button" class="dialog-close" onclick="this.closest('dialog').close()">Cancel</button>
      </dialog>
      <dialog id="place-image-dialog" data-filename="pic.png" data-current-folder="${folderAttr}">
        <p>Rename / move this image</p>
        <input id="place-image-folder-input" value="">
        <button type="button" class="dialog-close" onclick="this.closest('dialog').close()">Cancel</button>
      </dialog>
      <dialog id="delete-image-dialog">
        <p>Delete this image?</p>
        <button type="button" class="dialog-close" onclick="this.closest('dialog').close()">Cancel</button>
      </dialog>
    </div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Image 1 - Monbooru fixture</title>
<meta name="csrf-token" content="test-csrf">
<link rel="stylesheet" href="/masonry.css">
<link rel="stylesheet" href="/detail.css">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { background: #151416; color: #f0ece6; font: 13px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; height: 100vh; overflow: hidden; display: flex; flex-direction: column; }
  /* Page shell, matching Monbooru's base.css and shell.css measurements. */
  #topbar { background: #211e24; border-bottom: 1px solid #45414a; padding: 0 16px; min-height: 48px; display: flex; align-items: center; flex-shrink: 0; }
  #main-layout { display: flex; flex: 1; overflow: hidden; min-height: 0; }
  #content { flex: 1; overflow-y: auto; padding: 16px; }
  #footer { background: #211e24; border-top: 1px solid #45414a; padding: 4px 16px; font-size: 11px; line-height: 1.5; color: #a7a09a; flex-shrink: 0; }
  #gallery-header { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
  #gallery-header .search-input-wrap { flex: 1; min-width: 0; }
  #gallery-header input, #gallery-header button, #gallery-header select { height: 28px; padding: 0 10px; line-height: 1; font: inherit; background: #2b282e; color: #f0ece6; border: 1px solid #45414a; }
  .detail-topbar { display: flex; align-items: center; padding-bottom: 6px; border-bottom: 1px dashed #45414a; margin-bottom: 12px; gap: 24px; }
  .detail-nav-group { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
  .detail-topbar-right { width: 420px; min-width: max-content; flex-shrink: 0; display: flex; align-items: center; column-gap: 8px; justify-content: space-between; }
  .detail-actions { display: flex; gap: 6px; align-items: center; }
  .detail-topbar .nav-arrow { color: #a7a09a; font-size: 13px; text-decoration: none; padding: 2px 8px; border: 1px solid transparent; background: #2b282e; line-height: 1.4; }
  .detail-topbar .btn-sm { background: #2b282e; color: #f0ece6; border: 1px solid transparent; padding: 2px 8px; font: inherit; font-size: 13px; line-height: 1.4; }
  .detail-body { display: flex; gap: 24px; align-items: flex-start; }
  .detail-main { flex: 1; min-width: 0; padding: 16px; overflow-y: auto; }
  /* Picture sizing copied from Monbooru's monbooru.css. The 430px reserve
     leaves room for the controls that used to sit under the picture. */
  .detail-media { --media-max-h: max(45vh, calc(100vh - 430px)); text-align: center; margin-bottom: 16px; }
  .detail-img { min-height: 200px; max-width: 100%; display: inline-block; border: 1px solid #45414a; object-fit: contain; background: #222026; }
  .detail-img, .detail-video { max-height: var(--media-max-h); }
  .detail-media-sized { --floor: 198px; --edge: 2px; width: min(100%, (var(--media-max-h) - var(--edge)) * var(--w) / var(--h) + var(--edge), max(var(--w) * 1px, var(--floor) * var(--w) / var(--h)) + var(--edge)); }
  .detail-media-sized .detail-img { box-sizing: content-box; width: calc(100% - 2px); height: auto; min-height: 198px; max-height: calc(var(--media-max-h) - 2px); aspect-ratio: var(--w) / var(--h); }
  .detail-media-frame { position: relative; display: inline-block; line-height: 0; }
  .detail-meta-col { width: 420px; flex-shrink: 0; display: flex; flex-direction: column; gap: 6px; }
  .detail-meta-panel { width: 100%; border: 1px solid #45414a; padding: 0; font-size: 12px; overflow: hidden; }
  .detail-meta-panel > summary { padding: 6px 12px; background: #211e24; border-bottom: 1px solid #45414a; cursor: pointer; color: #a7a09a; list-style: none; }
  .detail-meta-panel > summary::before { content: '\\25B6 '; }
  .detail-meta-panel[open] > summary::before { content: '\\25BC '; }
  .detail-meta-content { padding: 12px; overflow-y: auto; max-height: 80vh; }
  .meta-table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 12px; margin-bottom: 16px; }
  .meta-table th, .meta-table td { padding: 4px 8px; border: 1px solid #45414a; text-align: left; vertical-align: top; word-break: break-all; overflow-wrap: break-word; }
  .meta-table th { color: #a7a09a; width: 100px; word-break: normal; }
  .meta-table .btn-link-accent { white-space: nowrap; }
  .sha-copyable { background: none; border: none; padding: 0; color: inherit; text-align: left; font: inherit; }
  .sha-truncated { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; vertical-align: baseline; }
  .mono-small { font-size: 11px; }
  .detail-commentary { margin-bottom: 16px; display: flex; flex-flow: row wrap; gap: 10px 24px; text-align: left; }
  .commentary-block { border-left: 2px solid #45414a; padding-left: 10px; min-width: 0; }
  .commentary-head { display: flex; align-items: center; gap: 8px; }
  .commentary-label { color: #a7a09a; font-weight: 600; }
  .commentary-body { margin-top: 4px; }
  .operator-annotation-list { list-style: none; margin: 4px 0 0; padding: 0; }
  .annotation-entry { display: flex; gap: 8px; align-items: baseline; }
  .tag-editor-section { margin-bottom: 16px; }
  .tag-list { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; }
  .tag-item { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; max-width: 100%; }
  .tag-item::before { content: '['; }
  .tag-item::after { content: ']'; }
  .add-tag-form { display: flex; gap: 6px; margin-top: 8px; }
  .add-tag-input-wrap { position: relative; flex: 1; min-width: 0; }
  .add-tag-input-wrap input { width: 100%; background: #2b282e; color: #f0ece6; border: 1px solid #45414a; padding: 4px 6px; font: inherit; }
  .add-tag-form button, .danger-zone button { background: #2b282e; color: #f0ece6; border: 1px solid #45414a; padding: 3px 8px; font: inherit; cursor: pointer; }
  .tag-list-added-title { font-size: 11px; color: #a7a09a; margin: 4px 0 2px; font-weight: normal; }
  .plugin-line { margin: 8px 0; color: #a7a09a; }
  .ptr-contrib-panel { border: 1px solid #45414a; padding: 8px; margin-top: 10px; }
  .ptr-contrib-panel h4 { margin: 0 0 6px; font-size: 12px; }
  #detail-danger-zone .danger-zone { display: flex; gap: 6px; flex-wrap: nowrap; margin-top: 12px; }
  #detail-danger-zone .danger-zone > button { font-size: 13px; padding: 3px 10px; }
  #delete-image-btn { margin-left: auto; }
  .btn-danger { color: #ff8b8b !important; }
  .btn-warning { color: #ffd27a !important; }
  dialog { background: #211e24; color: #f0ece6; border: 1px solid #45414a; padding: 16px; max-width: min(560px, 90vw); }
  dialog::backdrop { background: rgb(0 0 0 / 55%); }
  .related-images { margin-top: 12px; }
  .related-images h3 { font-size: 13px; margin: 0 0 6px; color: #a7a09a; }
  .related-mini-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 4px; }
  .related-mini-card { display: block; aspect-ratio: 1 / 1; overflow: hidden; border: 1px solid #45414a; background: #2b282e; }
  .related-mini-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
  #related-entries-panel { border: 1px dashed #45414a; padding: 8px; color: #a7a09a; }
  #folder-query { margin: 16px; font: 16px ui-monospace, monospace; color: #f0ece6; }
  /* Full-screen viewer chrome, copied from Monbooru's monbooru.css. */
  .viewer-dialog { position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: 100vw; max-height: 100vh; margin: 0; padding: 0; border: 0; background: rgb(12 11 13 / 95%); color: #f0ece6; overflow: hidden; }
  .viewer-dialog[open] { display: flex; flex-direction: column; }
  .viewer-dialog::backdrop { background: transparent; }
  .viewer-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; }
  .viewer-slot { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; visibility: hidden; }
  .viewer-slot.active { visibility: visible; z-index: 1; }
  .viewer-slot img { max-width: 100%; max-height: 100%; display: block; }
  .reader-side { position: absolute; top: 0; bottom: 0; width: 80px; display: flex; align-items: center; justify-content: center; font-size: 48px; color: #a7a09a; background: transparent; border: 0; z-index: 2; cursor: pointer; }
  .reader-side-prev { left: 0; }
  .reader-side-next { right: 0; }
  .viewer-stage .reader-side:disabled { opacity: 0.2; pointer-events: none; }
  .viewer-menu { position: absolute; right: 8px; bottom: 8px; z-index: 4; min-width: 240px; padding: 8px 12px; background: #1d1c1f; color: #f0ece6; border: 1px solid #3a373d; font-size: 12px; }
  .viewer-menu[hidden] { display: none; }
  .viewer-menu a { color: #d26376; }
  .reader-bar { position: sticky; bottom: 0; display: flex; align-items: center; gap: 12px; padding: 6px 12px; background: #1d1c1f; border-top: 1px dashed #3a373d; color: #a7a09a; font-size: 12px; }
  .viewer-bar { min-height: 38px; }
  .reader-bar button { color: #a7a09a; text-decoration: none; background: transparent; border: 0; cursor: pointer; padding: 2px 6px; font: inherit; }
  .reader-bar button:disabled { opacity: 0.3; cursor: default; }
  .reader-counter { border: 1px dashed #3a373d; padding: 2px 8px; }
  @media (max-width: 1100px) {
    .detail-body { flex-direction: column; }
    .detail-meta-col { width: 100%; }
    .detail-topbar { flex-wrap: wrap; row-gap: 6px; gap: 12px; }
    .detail-nav-group { flex-basis: 100%; }
    .detail-topbar-right { flex-basis: 100%; min-width: 0; justify-content: flex-start; flex-wrap: wrap; row-gap: 6px; }
  }
</style>
<script src="/layout.js"></script>
<script src="/masonry.js"></script>
<script src="/detail.js"></script>
</head><body data-gallery="testgallery" data-gallery-header="X-Test-Gallery">
<div id="topbar">Monbooru</div>
<div id="main-layout"><main id="content">
<div id="detail-page">
  <div id="gallery-header">
    <div class="search-input-wrap"><input id="search-input" type="search" value="" aria-label="Search"></div>
    <span class="search-controls"><select id="search-sort" aria-label="Sort"><option>Date added</option></select><button type="submit">Search</button></span>
  </div>
  <div class="detail-topbar">
    <div class="detail-nav-group"><a href="/" class="back-link">&larr; Search</a></div>
    <div class="detail-topbar-right">
      <div class="detail-meta-nav"><a href="/images/2?back_q=cats" class="nav-arrow" title="Previous image (&larr;)">&larr; Prev</a><a href="/images/3?back_q=cats" class="nav-arrow" title="Next image (&rarr;)">Next &rarr;</a></div>
      <div class="detail-actions"><button type="button" class="btn-sm btn-fav">Favourite</button><button type="button" id="viewer-btn" class="btn-sm btn-view" data-start="1" data-playable="1" data-walk="1" data-q="cats" data-sort="newest" data-order="desc" data-seed="" data-next="3" data-back="" title="View, and play the search from this image (v)">View</button></div>
    </div>
  </div>
  <div class="detail-body">
    <div class="detail-main">
      <div class="detail-media"><div class="detail-media-frame detail-media-sized" style="--w:800;--h:1600"><img class="detail-img" src="/image.svg" alt="image 1"></div></div>
      <section class="detail-commentary">
        <div class="commentary-block detail-note">
          <div class="commentary-head"><span class="commentary-label">Personal note</span>
            <button type="button" class="btn-link-accent btn-edit-note" data-note="remember this" title="Edit note">[edit]</button></div>
          <div class="commentary-body">Remember this.</div>
        </div>
        <div class="commentary-block detail-annotations">
          <div class="commentary-head"><span class="commentary-label">Annotations</span>
            <button type="button" class="btn-link-accent btn-add-annotation" title="Add an annotation">[+ add annotation]</button></div>
          <ul class="operator-annotation-list">
            <li class="annotation-entry" data-ann-id="7">
              <button type="button" class="btn-link-accent btn-edit-annotation" data-id="7" data-x="10" data-y="20" data-w="30" data-h="40" data-body="hello">[edit]</button>
              <span>hello</span>
            </li>
          </ul>
        </div>
      </section>
      <div class="tag-editor-section">
        <div id="image-tags" data-image-id="1"><span class="field-hint">Loading tags...</span></div>
        <form id="add-tag-form" class="add-tag-form">
          <div class="add-tag-input-wrap"><input id="tag-input" name="tag" placeholder="Add tags..." autocomplete="off"></div>
          <button type="submit">Add</button>
          <button type="button" class="btn-autotag">Auto-tag</button>
        </form>
        <h4 class="tag-list-added-title" hidden>Just added</h4>
        <ul class="tag-list tag-list-added"></ul>
      </div>
      <div id="ptr-contrib-panel" class="ptr-contrib-panel"><h4>Public Tag Repository</h4><button type="button" id="ptr-action">Contribute tags</button></div>
      <div class="plugin-line"><span>Plugin inline controls</span></div>
      ${danger}
      <dialog id="transfer-image-dialog"><p>Transfer this image</p><button type="button" class="dialog-close" onclick="this.closest('dialog').close()">Cancel</button></dialog>
      <dialog id="annotation-dialog"><p>Add an annotation</p><textarea id="annotation-body"></textarea><button type="button" class="dialog-close" onclick="this.closest('dialog').close()">Cancel</button></dialog>
      <dialog id="note-dialog"><p>Personal note</p><textarea id="note-body"></textarea><button type="button" class="dialog-close" onclick="this.closest('dialog').close()">Cancel</button></dialog>
      <script>
      var CURRENT_FOLDER = ${jsonForScript(folder)};
      function escapeHTML(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }
      function openRemoveTagsDialog() { document.getElementById('remove-tags-dialog').showModal(); }
      function openPlaceImageDialog() {
        var dlg = document.getElementById('place-image-dialog');
        document.getElementById('place-image-folder-input').value = dlg.dataset.currentFolder || '';
        dlg.showModal();
      }
      function openDeleteDialog() { document.getElementById('delete-image-dialog').showModal(); }
      function renderTags(tags) {
        return '<div id="image-tags" data-image-id="1"><ul class="tag-list">' + tags.map(function (t) {
          return '<li class="tag-item"><span class="tag-name">' + escapeHTML(t) + '</span></li>';
        }).join('') + '</ul></div>';
      }
      // The OOB half of Monbooru's tag_list.html swap: #detail-danger-zone is
      // replaced whole, wherever it currently lives in the page.
      function renderDangerZone() {
        return '<div id="detail-danger-zone">'
          + '<div class="danger-zone">'
          + '<button type="button" id="remove-tags-btn" class="btn-warning" onclick="openRemoveTagsDialog()">Remove tags...</button>'
          + '<button type="button" id="place-image-btn" onclick="openPlaceImageDialog()">Rename / move...</button>'
          + '<button class="btn-danger" id="delete-image-btn" onclick="openDeleteDialog()">Delete image</button>'
          + '</div>'
          + '<dialog id="remove-tags-dialog" data-image-id="1"><p>Remove tags from this image</p>'
          + '<button type="button" class="dialog-close" onclick="this.closest(\\'dialog\\').close()">Cancel</button></dialog>'
          + '<dialog id="place-image-dialog" data-filename="pic.png" data-current-folder="' + escapeHTML(CURRENT_FOLDER) + '"><p>Rename / move this image</p>'
          + '<input id="place-image-folder-input" value=""><button type="button" class="dialog-close" onclick="this.closest(\\'dialog\\').close()">Cancel</button></dialog>'
          + '<dialog id="delete-image-dialog"><p>Delete this image?</p>'
          + '<button type="button" class="dialog-close" onclick="this.closest(\\'dialog\\').close()">Cancel</button></dialog>'
          + '</div>';
      }
      function replaceDangerZone() {
        var old = document.getElementById('detail-danger-zone');
        if (!old) return;
        var holder = document.createElement('div');
        holder.innerHTML = renderDangerZone();
        old.replaceWith(holder.firstElementChild);
      }
      function relatedHTML() {
        var cards = '';
        for (var i = 2; i <= 5; i++) {
          cards += '<a href="/images/' + i + '" class="related-mini-card" title="Image ' + i + '">'
            + '<img src="/thumb.svg" alt="image ' + i + '" loading="lazy"></a>';
        }
        return '<div class="related-images"><h3>Images with similar tags '
          + '<a class="related-images-more" href="/?q=similar%3A1">[more like this]</a></h3>'
          + '<div class="related-mini-grid">' + cards + '</div></div>';
      }
      // htmx fills tags and the similar-tags block after load; both swaps
      // happen after the add-on has already moved the tag editor.
      setTimeout(function () {
        var tags = document.getElementById('image-tags');
        if (tags) tags.outerHTML = renderTags(['cat', 'sunset']);
        var rel = document.getElementById('related-loader');
        if (rel) rel.outerHTML = relatedHTML();
      }, 180);
      document.addEventListener('click', function (e) {
        var addAnn = e.target.closest('.btn-add-annotation');
        if (addAnn) { document.getElementById('annotation-dialog').showModal(); return; }
        var editAnn = e.target.closest('.btn-edit-annotation');
        if (editAnn) { document.getElementById('annotation-body').value = editAnn.dataset.body || ''; document.getElementById('annotation-dialog').showModal(); return; }
        var editNote = e.target.closest('.btn-edit-note');
        if (editNote) { document.getElementById('note-body').value = editNote.dataset.note || ''; document.getElementById('note-dialog').showModal(); return; }
        var ptr = e.target.closest('#ptr-action');
        if (ptr) { ptr.textContent = 'Contributed'; ptr.dataset.clicked = '1'; }
      });
      document.addEventListener('submit', function (e) {
        if (!e.target.closest('#add-tag-form')) return;
        e.preventDefault();
        var input = document.getElementById('tag-input');
        var tag = input.value.trim();
        if (!tag) return;
        window.__tagSwaps = (window.__tagSwaps || 0) + 1;
        var current = document.getElementById('image-tags');
        var tags = current ? Array.from(current.querySelectorAll('.tag-item')).map(function (el) { return el.textContent.trim(); }) : [];
        tags.push(tag);
        // Same targets as the real form: #image-tags outerHTML, plus OOB
        // #detail-danger-zone (and the sidebar, which this fixture omits).
        if (current) current.outerHTML = renderTags(tags);
        replaceDangerZone();
        var fresh = document.getElementById('tag-input');
        if (fresh) fresh.value = '';
      });
      </script>
    </div>
    <div class="detail-meta-col">
      <details class="detail-meta-panel" open>
        <summary>Metadata</summary>
        <div class="detail-meta-content">
          <table class="meta-table"><tbody>
            <tr><th>Image ID</th><td><button type="button" class="mono-small sha-copyable" data-copy="1" title="Click to copy">1</button></td></tr>
            <tr><th>Path</th><td><button type="button" class="mono-small sha-truncated sha-copyable" data-copy="${escAttr(canonical)}" title="${escAttr(canonical)} (click to copy)">${escAttr(canonical)}</button><span class="copy-flash" hidden>copied</span></td></tr>
            <tr><th>Type</th><td>png</td></tr>
            <tr><th>Resolution</th><td>736 &times; 491</td></tr>
            <tr><th>File size</th><td>1.2 MB</td></tr>
          </tbody></table>
          <hr class="meta-editable-separator">
          <table class="meta-table meta-editable"><tbody>
            <tr><th>Sources</th><td>example</td></tr>
          </tbody></table>
        </div>
      </details>
      <div id="related-entries-panel"><h3>Related</h3><span>No relations yet.</span></div>
      <div id="related-loader"></div>
    </div>
  </div>
  <dialog id="viewer-dialog" class="viewer-dialog" aria-label="Viewer">
    <div class="viewer-stage">
      <div class="viewer-slot"></div>
      <div class="viewer-slot"></div>
      <div id="viewer-message" class="viewer-message"></div>
      <button type="button" class="reader-side reader-side-prev" data-viewer="previous" title="Previous (&larr;)">&lsaquo;</button>
      <button type="button" class="reader-side reader-side-next" data-viewer="next" title="Next (&rarr;)">&rsaquo;</button>
      <div id="viewer-menu" class="viewer-menu" role="group" aria-label="Viewer settings" hidden>
        <p class="viewer-menu-title">Viewer</p>
        <div class="viewer-menu-row"><span>Original</span><a id="viewer-open" href="" target="_blank" rel="noopener">Open in a new tab</a></div>
      </div>
    </div>
    <nav class="reader-bar viewer-bar">
      <span class="viewer-bar-group viewer-pos">
        <button type="button" data-viewer="first" title="First">&#171;</button>
        <button type="button" data-viewer="previous" title="Previous (&larr;)">&lsaquo;</button>
        <span id="viewer-position" class="reader-counter"></span>
        <button type="button" data-viewer="next" title="Next (&rarr;)">&rsaquo;</button>
        <button type="button" data-viewer="last" title="Last">&#187;</button>
      </span>
    </nav>
  </dialog>
  <script>
  // The parts of Monbooru's full-screen viewer this fixture needs: start()
  // asks /internal/slideshow for the walk, shows the current image, rewrites
  // #viewer-open and #viewer-position and disables the end buttons. Actions
  // are logged so the tests can tell a preview click pressed the viewer's
  // own button.
  var viewer = (function () {
    var dlg = null, ids = [], index = 0;
    function ensure() {
      if (dlg && dlg.isConnected) return true;
      dlg = document.getElementById('viewer-dialog');
      if (!dlg) return false;
      dlg.addEventListener('click', function (e) {
        var b = e.target.closest('[data-viewer]');
        if (!b || b.disabled) return;
        var act = b.dataset.viewer;
        window.__viewerActions = (window.__viewerActions || []).concat(act);
        if (act === 'first') go(-ids.length);
        else if (act === 'previous') go(-1);
        else if (act === 'next') go(1);
        else if (act === 'last') go(ids.length);
        else if (act === 'exit') dlg.close();
      });
      return true;
    }
    function update() {
      var id = ids[index];
      document.getElementById('viewer-position').textContent = (index + 1) + ' / ' + ids.length;
      document.getElementById('viewer-open').setAttribute('href', '/images/' + id + '/file');
      dlg.querySelectorAll('[data-viewer="first"], [data-viewer="previous"]').forEach(function (b) { b.disabled = index <= 0; });
      dlg.querySelectorAll('[data-viewer="next"], [data-viewer="last"]').forEach(function (b) { b.disabled = index >= ids.length - 1; });
      var slots = dlg.querySelectorAll('.viewer-slot');
      slots.forEach(function (s) { s.classList.remove('active'); s.textContent = ''; });
      var slot = slots[index % 2];
      slot.classList.add('active');
      var img = document.createElement('img');
      img.src = '/viewer-media/' + id + '.svg';
      img.alt = '';
      slot.appendChild(img);
      window.__viewerShows = (window.__viewerShows || []).concat(id);
    }
    function go(delta) {
      var next = Math.min(ids.length - 1, Math.max(0, index + delta));
      if (next === index) return;
      index = next;
      update();
    }
    function start(btn) {
      if (!ensure() || dlg.open) return;
      ids = [];
      index = 0;
      dlg.showModal();
      window.__viewerStarts = (window.__viewerStarts || 0) + 1;
      var params = new URLSearchParams({
        scope: 'search', q: btn.dataset.q || '', sort: btn.dataset.sort || '', order: btn.dataset.order || '',
        seed: btn.dataset.seed || '', next: btn.dataset.next || '', start: btn.dataset.start || '',
        _csrf: (document.querySelector('meta[name="csrf-token"]') || {}).content || ''
      });
      fetch('/internal/slideshow', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString() })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (!dlg.open) return;
          ids = data.ids.map(Number);
          index = ids.indexOf(Number(btn.dataset.start));
          if (index < 0) index = 0;
          update();
        });
    }
    return {
      click: function (e) {
        if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) return true;
        var btn = document.getElementById('viewer-btn');
        if (!btn) return true;
        e.preventDefault();
        start(btn);
        return false;
      },
      start: start
    };
  })();
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.detail-media .detail-img')) viewer.click(e);
  });
  </script>
</div>
</main></div>
<footer id="footer">Monbooru fixture</footer>
</body></html>`;
}

function folderGalleryPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Folder - Monbooru fixture</title>
<style>body{margin:0;background:#151416;color:#f0ece6;font:14px system-ui,sans-serif}</style></head>
<body><h1 style="margin:16px">Folder gallery</h1><div id="folder-query"></div>
<script>document.getElementById('folder-query').textContent = new URLSearchParams(location.search).get('q') || '';</script>
</body></html>`;
}

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'
  + '<rect width="100%" height="100%" fill="#334155"/><rect x="40" y="40" width="320" height="220" rx="16" fill="#e2b06b"/></svg>';

function startServer() {
  // Requests the add-on makes on its own: the slideshow walk, prefetched
  // /images/{id}/view pictures, preview thumbnails and viewer media.
  const requests = { slideshow: [], views: [], thumbs: [], viewerMedia: [] };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (url.pathname === '/internal/slideshow' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        const params = new URLSearchParams(body);
        requests.slideshow.push({
          params: Object.fromEntries(params),
          headers: req.headers
        });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        // Image 1 is the second entry; 5 is a video and must be skipped by
        // the prefetch window. The page for image 2 starts at entry 8 of a
        // longer walk, so the Prefetch slider has fresh images to ask for.
        const ids = params.get('start') === '8'
          ? [7, 8, 5, 9, 10, 11, 12, 13, 14, 15]
          : [2, 1, 5, 3, 4, 6];
        res.end(JSON.stringify({ ids: ids, videos: [5], silent: [], start: 1 }));
      });
      return;
    }
    if (url.pathname.startsWith('/images/') && url.pathname.endsWith('/view')) {
      requests.views.push(Number(url.pathname.split('/')[2]));
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end(SVG);
      return;
    }
    if (url.pathname.startsWith('/thumbnails/testgallery/')) {
      const id = Number(/(\d+)\.jpg$/.exec(url.pathname)[1]);
      requests.thumbs.push(id);
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end(SVG);
      return;
    }
    if (url.pathname.startsWith('/viewer-media/')) {
      requests.viewerMedia.push(Number(/(\d+)\.svg$/.exec(url.pathname)[1]));
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end(SVG);
      return;
    }
    if (url.pathname === '/detail.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(readFileSync(DETAIL_SCRIPT));
      return;
    }
    if (url.pathname === '/detail.css') {
      res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
      res.end(readFileSync(DETAIL_STYLE));
      return;
    }
    if (url.pathname === '/layout.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(readFileSync(LAYOUT_SCRIPT));
      return;
    }
    if (url.pathname === '/masonry.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(readFileSync(MASONRY_SCRIPT));
      return;
    }
    if (url.pathname === '/masonry.css') {
      res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
      res.end(readFileSync(MASONRY_STYLE));
      return;
    }
    if (url.pathname === '/image.svg') {
      // A tall 1:2 picture, so height rather than column width limits it.
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1600" viewBox="0 0 800 1600">'
        + '<rect width="100%" height="100%" fill="#334155"/><rect x="80" y="80" width="640" height="1440" rx="24" fill="#e2b06b"/></svg>');
      return;
    }
    if (url.pathname === '/thumb.svg') {
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' });
      res.end(SVG);
      return;
    }
    if (url.pathname === '/' ) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(folderGalleryPage());
      return;
    }
    if (url.pathname === '/images/1') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(detailPage('cats/2024 Summer'));
      return;
    }
    if (url.pathname === '/images/2') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      // The same page with a viewer button of its own: entry 8 of the longer
      // walk, in another search.
      res.end(detailPage('cats/2024 Summer').replace(
        'data-start="1" data-playable="1" data-walk="1" data-q="cats" data-sort="newest" data-order="desc" data-seed="" data-next="3"',
        'data-start="8" data-playable="1" data-walk="1" data-q="dogs" data-sort="oldest" data-order="asc" data-seed="" data-next="9"'));
      return;
    }
    if (url.pathname === '/images/root') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(detailPage(''));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      server,
      requests,
      url: 'http://127.0.0.1:' + server.address().port + '/'
    }));
  });
}

function readDetail(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const main = document.querySelector('.detail-main');
    const metaCol = document.querySelector('.detail-meta-col');
    const more = document.querySelector('.mtm-detail-more');
    const related = document.querySelector('.related-images');
    const inside = (selector) => {
      const el = document.querySelector(selector);
      return !!(more && el && more.contains(el));
    };
    const folderRow = document.querySelector('.mtm-detail-folder-row');
    const folderLink = folderRow ? folderRow.querySelector('.mtm-detail-folder-link') : null;
    const pathButton = document.querySelector('.detail-meta-panel .sha-copyable[title*="pic.png"]');
    const moreChildren = more ? Array.from(more.children).map((el) => el.id || el.className) : [];
    return {
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      moreCount: document.querySelectorAll('.mtm-detail-more').length,
      folderRowCount: document.querySelectorAll('.mtm-detail-folder-row').length,
      moreParentClass: more && more.parentElement ? more.parentElement.className : null,
      moreInMetaCol: !!(more && metaCol && more.parentElement === metaCol),
      moreIsLast: !!(more && metaCol && metaCol.lastElementChild === more),
      relatedBeforeMore: !!(related && more && (related.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING)),
      relatedRect: rect(related),
      moreRect: rect(more),
      metaRect: rect(metaCol),
      mainRect: rect(main),
      mediaRect: rect(document.querySelector('.detail-media')),
      topbarRect: rect(document.querySelector('.detail-topbar')),
      media: (() => {
        const media = document.querySelector('.detail-media');
        const img = media ? media.querySelector('.detail-img') : null;
        const frame = media ? media.querySelector('.detail-media-frame') : null;
        const scroller = document.getElementById('content');
        if (!media || !img) return null;
        const ms = getComputedStyle(media);
        const cs = scroller ? getComputedStyle(scroller) : null;
        const scrollRect = scroller ? scroller.getBoundingClientRect() : null;
        return {
          maxH: ms.getPropertyValue('--media-max-h').trim(),
          inlineVar: media.style.getPropertyValue('--mtm-media-max-h'),
          imgRect: rect(img),
          imgMaxHeight: getComputedStyle(img).maxHeight,
          marginBottom: ms.marginBottom,
          marginTopInline: media.style.marginTop,
          marginTop: ms.marginTop,
          mainPadBottom: getComputedStyle(main).paddingBottom,
          frameWidth: frame ? rect(frame).width : null,
          scroller: scroller ? {
            top: scrollRect.top,
            bottom: scrollRect.bottom,
            clientHeight: scroller.clientHeight,
            scrollTop: scroller.scrollTop,
            scrollHeight: scroller.scrollHeight,
            padBottom: parseFloat(cs.paddingBottom) || 0
          } : null,
          bodyRelocated: document.querySelector('.detail-body') ? document.querySelector('.detail-body').classList.contains('mtm-detail-relocated') : false,
          // Flow space above the picture (from the detail toolbar down to
          // it) and below it (from the picture itself to the bottom edge of
          // the content scroller). The previews are laid over the picture and
          // take no flow space, so gapBelow is the whole visible gap.
          gapAbove: (() => {
            const bar = document.querySelector('.detail-topbar');
            return bar ? rect(img).top - rect(bar).bottom : null;
          })(),
          gapBelow: scroller ? rect(scroller).bottom - (rect(img).bottom + scroller.scrollTop) : null,
          gapToScrollerBottom: scroller ? rect(scroller).bottom - (rect(img).bottom + scroller.scrollTop) : null
        };
      })(),
      moreChildren,
      tags: Array.from(document.querySelectorAll('#image-tags .tag-item')).map((el) => el.textContent.trim()),
      inside: {
        commentary: inside('.detail-commentary'),
        noteButton: inside('.btn-edit-note'),
        annotationButton: inside('.btn-add-annotation'),
        tagEditor: inside('.tag-editor-section'),
        addForm: inside('#add-tag-form'),
        tagInput: inside('#tag-input'),
        imageTags: inside('#image-tags'),
        ptrPanel: inside('#ptr-contrib-panel'),
        dangerZone: inside('#detail-danger-zone'),
        dangerDirect: !!(more && document.getElementById('detail-danger-zone') && document.getElementById('detail-danger-zone').parentElement === more),
        placeDialog: inside('#place-image-dialog')
      },
      mainHas: {
        commentary: !!(main && main.querySelector('.detail-commentary')),
        tagEditor: !!(main && main.querySelector('.tag-editor-section')),
        ptrPanel: !!(main && main.querySelector('#ptr-contrib-panel')),
        dangerZone: !!(main && main.querySelector('#detail-danger-zone'))
      },
      mainChildren: main ? Array.from(main.children).map((el) => el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + el.className : '')) : [],
      mainCommentCount: main ? Array.from(main.childNodes).filter((node) => node.nodeType === 8).length : -1,
      folderRow: folderRow ? {
        previousTh: folderRow.previousElementSibling && folderRow.previousElementSibling.querySelector('th')
          ? folderRow.previousElementSibling.querySelector('th').textContent.trim() : null,
        th: folderRow.querySelector('th') ? folderRow.querySelector('th').textContent.trim() : null,
        linkTag: folderLink ? folderLink.tagName : null,
        text: folderLink ? folderLink.textContent : null,
        hrefAttr: folderLink ? folderLink.getAttribute('href') : null,
        q: folderLink ? new URL(folderLink.href).searchParams.get('q') : null,
        title: folderLink ? folderLink.getAttribute('title') : null,
        inMetadata: !!(folderRow.closest('.detail-meta-panel') && metaCol && folderRow.closest('.detail-meta-panel').parentElement === metaCol)
      } : null,
      pathCopy: pathButton ? pathButton.getAttribute('data-copy') : null,
      pathTitle: pathButton ? pathButton.getAttribute('title') : null,
      // The customisable Metadata card: rows, derived rows, the gear in the
      // summary and the switch panel it opens.
      meta: (() => {
        const details = metaCol ? metaCol.querySelector(':scope > .detail-meta-panel') : null;
        const content = details ? details.querySelector(':scope > .detail-meta-content') : null;
        const tables = content ? Array.from(content.children).filter((el) => el.matches('table.meta-table')) : [];
        const rows = tables.flatMap((table) => Array.from(table.querySelectorAll('tr')))
          .filter((tr) => tr.querySelector(':scope > th'));
        const readRow = (tr) => {
          const th = tr.querySelector(':scope > th');
          const td = tr.querySelector(':scope > td');
          const link = td ? td.querySelector('a') : null;
          return {
            label: th ? th.textContent.replace(/\s+/g, ' ').trim() : '',
            key: tr.getAttribute('data-mtm-meta-key'),
            derived: tr.hasAttribute('data-mtm-meta-derived'),
            hidden: tr.classList.contains('mtm-meta-hidden'),
            display: getComputedStyle(tr).display,
            value: td ? td.textContent.replace(/\s+/g, ' ').trim() : '',
            href: link ? link.getAttribute('href') : null,
            linkTarget: link ? link.getAttribute('target') : null,
            linkRel: link ? link.getAttribute('rel') : null,
            rect: rect(tr)
          };
        };
        const rowInfo = rows.map(readRow);
        const menu = metaCol ? Array.from(metaCol.children).find((el) => el.classList.contains('mtm-meta-panel')) : null;
        const gear = details ? details.querySelector(':scope > summary > .mtm-meta-gear') : null;
        const reorder = details ? details.querySelector(':scope > summary > .mtm-meta-reorder') : null;
        const menuItems = menu ? Array.from(menu.querySelectorAll('.mtm-meta-row')).map((row) => {
          const input = row.querySelector('input[data-mtm-meta-field]');
          const title = row.querySelector('.mtm-meta-title');
          return {
            title: title ? title.textContent : null,
            key: input ? input.getAttribute('data-mtm-meta-field') : null,
            role: input ? input.getAttribute('role') : null,
            type: input ? input.type : null,
            checked: input ? input.checked : null,
            switchRect: rect(input)
          };
        }) : [];
        const divider = menu ? menu.querySelector('.mtm-meta-divider') : null;
        const dividerTitle = (el) => {
          if (!el) return null;
          const title = el.querySelector('.mtm-meta-title');
          return title ? title.textContent : null;
        };
        const orderRows = menu ? Array.from(menu.querySelectorAll('.mtm-meta-order-row')).map((row) => {
          const up = row.querySelector('button[data-mtm-meta-move="up"]');
          const down = row.querySelector('button[data-mtm-meta-move="down"]');
          const title = row.querySelector('.mtm-meta-title');
          return {
            key: row.getAttribute('data-mtm-meta-field'),
            label: title ? title.textContent : null,
            draggable: row.getAttribute('draggable'),
            hidden: row.classList.contains('is-hidden'),
            grip: !!row.querySelector('.mtm-meta-grip'),
            upDisabled: up ? up.disabled : null,
            downDisabled: down ? down.disabled : null,
            upLabel: up ? up.getAttribute('aria-label') : null,
            downLabel: down ? down.getAttribute('aria-label') : null,
            upRect: rect(up),
            downRect: rect(down)
          };
        }) : [];
        const reset = menu ? menu.querySelector('.mtm-meta-reset') : null;
        const summary = details ? details.querySelector(':scope > summary') : null;
        return {
          detailsOpen: details ? details.open : null,
          summaryText: summary ? summary.textContent.replace(/\s+/g, ' ').trim() : null,
          summaryDisplay: summary ? getComputedStyle(summary).display : null,
          summaryPaddingRight: summary ? getComputedStyle(summary).paddingRight : null,
          summaryRect: rect(summary),
          summaryBefore: summary ? getComputedStyle(summary, '::before').content : null,
          rows: rowInfo,
          labels: rowInfo.map((row) => row.label),
          keys: rowInfo.map((row) => row.key),
          visibleLabels: rowInfo.filter((row) => !row.hidden && row.display !== 'none').map((row) => row.label),
          derived: Object.fromEntries(rowInfo.filter((row) => row.derived).map((row) => [row.label, row.value])),
          derivedLinks: Object.fromEntries(rowInfo.filter((row) => row.derived && row.href).map((row) => [row.label, { href: row.href, target: row.linkTarget, rel: row.linkRel }])),
          gear: gear ? {
            inSummary: !!(summary && gear.parentElement === summary),
            isLastInSummary: !!(summary && summary.lastElementChild === gear),
            label: gear.getAttribute('aria-label'),
            title: gear.getAttribute('title'),
            hasPopup: gear.getAttribute('aria-haspopup'),
            expanded: gear.getAttribute('aria-expanded'),
            controls: gear.getAttribute('aria-controls'),
            svg: !!gear.querySelector('svg path[d]'),
            position: getComputedStyle(gear).position,
            rect: rect(gear)
          } : null,
          reorder: reorder ? {
            inSummary: !!(summary && reorder.parentElement === summary),
            isLastInSummary: !!(summary && summary.lastElementChild === reorder),
            beforeGear: !!(gear && reorder.nextElementSibling === gear),
            label: reorder.getAttribute('aria-label'),
            title: reorder.getAttribute('title'),
            hasPopup: reorder.getAttribute('aria-haspopup'),
            expanded: reorder.getAttribute('aria-expanded'),
            open: reorder.classList.contains('is-open'),
            controls: reorder.getAttribute('aria-controls'),
            svg: !!reorder.querySelector('svg path[d]'),
            position: getComputedStyle(reorder).position,
            rect: rect(reorder)
          } : null,
          menu: menu ? {
            id: menu.id,
            hidden: menu.hidden,
            parentIsMetaCol: menu.parentElement === metaCol,
            afterDetails: !!(details && menu.previousElementSibling === details),
            isLastInMetaCol: menu.parentElement === metaCol && metaCol.lastElementChild === menu,
            ariaLabel: menu.getAttribute('aria-label'),
            role: menu.getAttribute('role'),
            mode: menu.getAttribute('data-mtm-meta-mode'),
            groupTitle: menu.querySelector('.mtm-meta-group-title') ? menu.querySelector('.mtm-meta-group-title').textContent : null,
            items: menuItems,
            labels: menuItems.map((item) => item.title),
            keys: menuItems.map((item) => item.key),
            checked: menuItems.map((item) => item.checked),
            divider: divider ? {
              role: divider.getAttribute('role'),
              before: dividerTitle(divider.previousElementSibling),
              after: dividerTitle(divider.nextElementSibling),
              height: Math.round(divider.getBoundingClientRect().height * 10) / 10,
              visible: getComputedStyle(divider).display !== 'none'
            } : null,
            dividerCount: menu.querySelectorAll('.mtm-meta-divider').length,
            order: orderRows,
            orderKeys: orderRows.map((row) => row.key),
            orderLabels: orderRows.map((row) => row.label),
            reset: reset ? reset.textContent : null,
            rect: rect(menu),
            computedPosition: getComputedStyle(menu).position,
            scrollHeight: menu.scrollHeight,
            clientHeight: menu.clientHeight,
            maxHeight: menu.style.maxHeight
          } : null,
          menuCount: metaCol ? metaCol.querySelectorAll(':scope > .mtm-meta-panel').length : 0,
          gearCount: metaCol ? metaCol.querySelectorAll('.mtm-meta-gear').length : 0,
          reorderCount: metaCol ? metaCol.querySelectorAll('.mtm-meta-reorder').length : 0,
          ordered: content ? content.classList.contains('mtm-meta-ordered') : null,
          merged: content ? content.classList.contains('mtm-meta-merged') : null,
          detailsCount: metaCol ? Array.from(metaCol.children).filter((el) => el.classList.contains('detail-meta-panel')).length : 0,
          focus: document.activeElement ? (document.activeElement.getAttribute('data-mtm-meta-field') || document.activeElement.className || document.activeElement.tagName) : null
        };
      })(),
      // Previous / next previews laid over the top corners of the picture.
      previews: (() => {
        const media = document.querySelector('.detail-media');
        const nav = media ? Array.from(media.children).find((el) => el.classList.contains('mtm-detail-previews')) : null;
        const frame = media ? media.querySelector('.detail-media-frame') : null;
        const readOne = (dir) => {
          const el = nav ? nav.querySelector('[data-mtm-preview="' + dir + '"]') : null;
          if (!el) return null;
          const shot = el.querySelector('.mtm-preview-shot');
          const thumb = el.querySelector('.mtm-preview-thumb');
          const label = el.querySelector('.mtm-preview-label');
          return {
            tag: el.tagName,
            href: el.getAttribute('href'),
            title: el.getAttribute('title'),
            label: label ? label.textContent : null,
            src: thumb ? thumb.getAttribute('src') : null,
            loaded: !!(thumb && thumb.complete && thumb.naturalWidth > 0),
            objectFit: thumb ? getComputedStyle(thumb).objectFit : null,
            shotRect: rect(shot),
            rect: rect(el)
          };
        };
        return {
          count: media ? media.querySelectorAll('.mtm-detail-previews').length : 0,
          total: document.querySelectorAll('.mtm-detail-previews').length,
          inMedia: !!(nav && media && nav.parentElement === media),
          isLast: !!(nav && media && media.lastElementChild === nav),
          ariaLabel: nav ? nav.getAttribute('aria-label') : null,
          sizeVar: nav ? nav.style.getPropertyValue('--mtm-preview-size') : null,
          mediaOverlay: !!(media && media.classList.contains('mtm-previews-overlay')),
          mediaPosition: media ? getComputedStyle(media).position : null,
          computedPosition: nav ? getComputedStyle(nav).position : null,
          computedAlignItems: nav ? getComputedStyle(nav).alignItems : null,
          navRect: rect(nav),
          frameRect: rect(frame),
          previewClass: nav ? nav.className : null,
          prev: readOne('prev'),
          next: readOne('next'),
          order: nav ? Array.from(nav.children).map((el) => el.getAttribute('data-mtm-preview')) : []
        };
      })(),
      // The full-screen viewer dialog and the previews laid over it.
      viewer: (() => {
        const dlg = document.getElementById('viewer-dialog');
        if (!dlg) return null;
        const overlay = Array.from(dlg.children).find((el) => el.classList.contains('mtm-viewer-previews'));
        const bar = dlg.querySelector('.viewer-bar');
        const readOne = (dir) => {
          const el = overlay ? overlay.querySelector('[data-mtm-preview="' + dir + '"]') : null;
          if (!el) return null;
          const shot = el.querySelector('.mtm-preview-shot');
          const thumb = el.querySelector('.mtm-preview-thumb');
          const label = el.querySelector('.mtm-preview-label');
          return {
            tag: el.tagName,
            type: el.getAttribute('type'),
            title: el.getAttribute('title'),
            label: label ? label.textContent : null,
            src: thumb ? thumb.getAttribute('src') : null,
            loaded: !!(thumb && thumb.complete && thumb.naturalWidth > 0),
            rect: rect(el),
            shotRect: rect(shot)
          };
        };
        return {
          open: dlg.open,
          overlayCount: dlg.querySelectorAll('.mtm-viewer-previews').length,
          inDialog: !!(overlay && overlay.parentElement === dlg),
          inStage: !!dlg.querySelector('.viewer-stage .mtm-viewer-previews'),
          isLast: !!(overlay && dlg.lastElementChild === overlay),
          sizeVar: overlay ? overlay.style.getPropertyValue('--mtm-preview-size') : null,
          top: overlay ? overlay.style.top : null,
          computedTop: overlay ? getComputedStyle(overlay).top : null,
          alignItems: overlay ? getComputedStyle(overlay).alignItems : null,
          bottom: overlay ? overlay.style.bottom : null,
          dialogRect: rect(dlg),
          overlayRect: rect(overlay),
          barRect: rect(bar),
          prev: readOne('prev'),
          next: readOne('next'),
          order: overlay ? Array.from(overlay.children).map((el) => el.getAttribute('data-mtm-preview')) : [],
          position: dlg.querySelector('#viewer-position') ? dlg.querySelector('#viewer-position').textContent : null,
          openHref: dlg.querySelector('#viewer-open') ? dlg.querySelector('#viewer-open').getAttribute('href') : null,
          actions: window.__viewerActions || [],
          starts: window.__viewerStarts || 0,
          shows: window.__viewerShows || []
        };
      })(),
      // The Tweaks gear at the right end of the detail toolbar and its panel.
      gear: (() => {
        const bar = document.querySelector('.detail-topbar');
        const right = bar ? bar.querySelector('.detail-topbar-right') : null;
        const wrap = bar ? bar.querySelector('[data-monbooru-tweaks-settings]') : null;
        const btn = wrap ? wrap.querySelector('.mtm-settings-btn') : null;
        const panel = wrap ? wrap.querySelector('.mtm-settings-panel') : null;
        if (!wrap || !btn || !panel) return null;
        const input = panel.querySelector('input[data-detail-margin]');
        const out = panel.querySelector('[data-detail-margin-value]');
        const title = panel.querySelector('.mtm-size-title');
        const move = panel.querySelector('input[data-tweak="detailMoveTags"]');
        const moveRow = move ? move.closest('.mtm-setting-row') : null;
        const previewsInput = panel.querySelector('input[data-tweak="detailPreviews"]');
        const previewsRow = previewsInput ? previewsInput.closest('.mtm-setting-row') : null;
        const previewRange = panel.querySelector('input[data-preview-size]');
        const previewRangeBox = previewRange ? previewRange.closest('.mtm-size-field') : null;
        const prefetchRange = panel.querySelector('input[data-prefetch-count]');
        const prefetchRangeBox = prefetchRange ? prefetchRange.closest('.mtm-size-field') : null;
        return {
          count: document.querySelectorAll('.detail-topbar [data-monbooru-tweaks-settings]').length,
          inTopbarRight: !!(right && wrap.parentElement === right),
          isLastInRight: !!(right && right.lastElementChild === wrap),
          buttonLabel: btn.getAttribute('aria-label'),
          expanded: btn.getAttribute('aria-expanded'),
          panelHidden: panel.hidden,
          buttonRect: rect(btn),
          panelRect: rect(panel),
          rows: Array.from(panel.querySelectorAll('.mtm-setting-title')).map((el) => el.textContent),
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
          previewsTopControls: panel.querySelectorAll('[data-tweak="previewsTop"]').length,
          title: title ? title.textContent : null,
          inputValue: input ? input.value : null,
          outputText: out ? out.textContent : null,
          min: input ? input.getAttribute('min') : null,
          max: input ? input.getAttribute('max') : null,
          step: input ? input.getAttribute('step') : null,
          label: input ? input.getAttribute('aria-label') : null,
          moveChecked: move ? move.checked : null,
          moveTitle: moveRow && moveRow.querySelector('.mtm-setting-title') ? moveRow.querySelector('.mtm-setting-title').textContent : null,
          previewsChecked: previewsInput ? previewsInput.checked : null,
          previewsTitle: previewsRow && previewsRow.querySelector('.mtm-setting-title') ? previewsRow.querySelector('.mtm-setting-title').textContent : null,
          sizeTitles: Array.from(panel.querySelectorAll('.mtm-size-title')).map((el) => el.textContent),
          previewSize: previewRange ? {
            value: previewRange.value,
            min: previewRange.getAttribute('min'),
            max: previewRange.getAttribute('max'),
            step: previewRange.getAttribute('step'),
            label: previewRange.getAttribute('aria-label'),
            title: previewRangeBox.querySelector('.mtm-size-title').textContent,
            output: previewRangeBox.querySelector('[data-preview-size-value]').textContent
          } : null,
          prefetch: prefetchRange ? {
            value: prefetchRange.value,
            min: prefetchRange.getAttribute('min'),
            max: prefetchRange.getAttribute('max'),
            step: prefetchRange.getAttribute('step'),
            label: prefetchRange.getAttribute('aria-label'),
            title: prefetchRangeBox.querySelector('.mtm-size-title').textContent,
            output: prefetchRangeBox.querySelector('[data-prefetch-count-value]').textContent
          } : null,
          switches: Array.from(panel.querySelectorAll('input[' + 'data-tweak' + ']')).map((el) => el.getAttribute('data-tweak')),
          panelScroll: { scrollHeight: panel.scrollHeight, clientHeight: panel.clientHeight, maxHeight: panel.style.maxHeight },
          focus: document.activeElement ? (document.activeElement.getAttribute('data-tweak') || document.activeElement.tagName) : null
        };
      })(),
      tagSwaps: window.__tagSwaps || 0
    };
  });
}

async function waitForDetail(page) {
  await page.waitForFunction(() => {
    const more = document.querySelector('.mtm-detail-more');
    const related = document.querySelector('.related-images');
    const tags = document.querySelectorAll('#image-tags .tag-item');
    const gear = document.querySelector('.detail-topbar-right > [data-monbooru-tweaks-settings]');
    const media = document.querySelector('.detail-media');
    return !!(more && related && tags.length === 2 && gear && media && (innerWidth < 1101 || media.style.getPropertyValue('--mtm-media-max-h')));
  }, null, { timeout: 10000 });
  await page.waitForTimeout(150);
}

// Polls a Node-side condition (fixture request logs and the like) until it
// returns something truthy or the timeout runs out.
async function until(check, message, timeout = 5000) {
  const start = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('Timed out waiting for: ' + message);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

test('Monbooru Tweaks lays out the image detail page with a right-side work area', { skip: BROWSER_PATH ? false : 'No Chrome/Edge found; set CHROME_PATH to run browser tests' }, async (t) => {
  const fixture = await startServer();
  const browser = await chromium.launch({ executablePath: BROWSER_PATH, headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push('page: ' + String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()); });

  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => fixture.server.close(resolve));
  });

  await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
  await waitForDetail(page);

  await t.test('moves notes, annotations, tag editor, plugin panel and danger zone under similar images', async () => {
    const m = await readDetail(page);
    assert.equal(m.moreCount, 1, 'one relocated controls container is added');
    assert.equal(m.moreInMetaCol, true, 'the container is a direct child of the right column');
    assert.equal(m.moreParentClass, 'detail-meta-col');
    assert.equal(m.moreIsLast, true, 'the container sits at the bottom of the right column');
    assert.equal(m.relatedBeforeMore, true, 'it comes after the similar-tags block');
    assert.ok(m.relatedRect && m.moreRect && m.moreRect.top >= m.relatedRect.bottom - 1, 'the moved controls start below the similar-tags images');
    assert.ok(m.moreRect.left >= m.metaRect.left - 1 && m.moreRect.right <= m.metaRect.right + 1, 'the moved controls stay inside the right column');
    assert.ok(Math.abs(m.moreRect.width - m.metaRect.width) <= 1, 'the moved controls use the full right-column width');

    for (const key of ['commentary', 'noteButton', 'annotationButton', 'tagEditor', 'addForm', 'tagInput', 'imageTags', 'ptrPanel', 'dangerZone', 'dangerDirect', 'placeDialog']) {
      assert.equal(m.inside[key], true, key + ' now lives in the relocated right-column container');
    }
    assert.equal(m.inside.dangerDirect, true, 'the danger zone is a direct child so its OOB swap target stays in the container');
    for (const key of ['commentary', 'tagEditor', 'ptrPanel', 'dangerZone']) {
      assert.equal(m.mainHas[key], false, key + ' is no longer left at the bottom of the main column');
    }
    assert.ok(m.mainChildren[0].startsWith('DIV.detail-media'), 'the picture stays first in the main column');
    assert.ok(m.mainChildren.some((c) => c.startsWith('SCRIPT')), 'inline scripts stay in the main column');
    assert.ok(!m.mainChildren.some((c) => c.includes('detail-commentary') || c.includes('tag-editor-section') || c.includes('plugin-line') || c.includes('detail-danger-zone')), 'only media, scripts and top-level dialogs remain in the main column');
    assert.ok(m.mainRect.bottom - m.mediaRect.bottom <= 36, 'only the picture margin and main-column padding remain under the picture');

    const order = m.moreChildren;
    assert.ok(order.indexOf('detail-commentary') >= 0 && order.indexOf('tag-editor-section') > order.indexOf('detail-commentary'), 'tag editor follows the commentary');
    assert.ok(order.indexOf('ptr-contrib-panel') > order.indexOf('tag-editor-section'), 'the plugin panel follows the tag editor');
    assert.ok(order.indexOf('detail-danger-zone') > order.indexOf('plugin-line'), 'the danger zone closes the right-column stack');
  });

  await t.test('adds a clickable Folder row directly under Path and keeps Path copyable', async () => {
    const m = await readDetail(page);
    assert.equal(m.folderRowCount, 1, 'one Folder row is added');
    assert.ok(m.folderRow, 'Folder row exists');
    assert.equal(m.folderRow.inMetadata, true, 'Folder row is inside the Metadata card');
    assert.equal(m.folderRow.previousTh, 'Path', 'Folder row comes directly after Path');
    assert.equal(m.folderRow.th, 'Folder');
    assert.equal(m.folderRow.linkTag, 'A', 'the folder path is a link');
    assert.equal(m.folderRow.text, 'cats/2024 Summer', 'the link shows the folder relative to the gallery root');
    assert.equal(m.folderRow.q, 'folder:"cats/2024 Summer"', 'the link uses Monbooru folder search with a quoted path');
    assert.match(m.folderRow.hrefAttr, /^\/\?q=/, 'the link points at the gallery search route');
    assert.equal(m.folderRow.title, 'Open this folder in the gallery');
    assert.equal(m.pathCopy, 'C:/Gallery/cats/2024 Summer/pic.png', 'the existing Path button still copies the full file path');
    assert.match(m.pathTitle, /click to copy/, 'the Path button keeps its copy hint');
  });

  await t.test('keeps the moved buttons, dialogs and plugin actions working', async () => {
    const open = (id) => page.evaluate((dialogId) => document.getElementById(dialogId).open, id);

    await page.click('#remove-tags-btn');
    assert.equal(await open('remove-tags-dialog'), true, 'Remove tags opens its dialog from the right column');
    await page.click('#remove-tags-dialog .dialog-close');
    assert.equal(await open('remove-tags-dialog'), false, 'the dialog closes again');

    await page.click('#place-image-btn');
    assert.equal(await open('place-image-dialog'), true, 'Rename / move opens its dialog from the right column');
    assert.equal(await page.inputValue('#place-image-folder-input'), 'cats/2024 Summer', 'the rename / move dialog still receives the current folder');
    await page.click('#place-image-dialog .dialog-close');
    assert.equal(await open('place-image-dialog'), false);

    await page.click('.btn-add-annotation');
    assert.equal(await open('annotation-dialog'), true, 'Add annotation still opens from the moved Annotations block');
    await page.click('#annotation-dialog .dialog-close');
    await page.click('.btn-edit-annotation');
    assert.equal(await open('annotation-dialog'), true, 'Edit annotation still opens from the moved Annotations block');
    assert.equal(await page.inputValue('#annotation-body'), 'hello', 'the annotation data reaches the dialog');
    await page.click('#annotation-dialog .dialog-close');

    await page.click('.btn-edit-note');
    assert.equal(await open('note-dialog'), true, 'the Personal note edit button still works');
    assert.equal(await page.inputValue('#note-body'), 'remember this', 'the note text reaches the dialog');
    await page.click('#note-dialog .dialog-close');

    await page.click('#ptr-action');
    assert.equal((await page.locator('#ptr-action').textContent()).trim(), 'Contributed', 'a plugin panel action still runs after the move');
  });

  await t.test('follows the tag and danger-zone swaps without losing or duplicating controls', async () => {
    await page.fill('#tag-input', 'blue');
    await page.click('#add-tag-form button[type="submit"]');
    await page.waitForFunction(() => {
      const tags = Array.from(document.querySelectorAll('#image-tags .tag-item')).map((el) => el.textContent.trim());
      return tags.length === 3 && tags.includes('blue') && window.__tagSwaps === 1;
    }, null, { timeout: 10000 });
    await page.waitForTimeout(100);

    const m = await readDetail(page);
    assert.deepEqual(m.tags, ['cat', 'sunset', 'blue'], 'the tags list was replaced by its outerHTML swap');
    assert.equal(m.moreCount, 1, 'the swap does not add a second controls container');
    assert.equal(m.folderRowCount, 1, 'the swap does not duplicate the Folder row');
    assert.equal(m.inside.imageTags, true, 'the freshly swapped #image-tags stays inside the moved tag editor');
    assert.equal(m.inside.addForm, true, 'the add-tags bar stays beside the swapped tag list');
    assert.equal(m.inside.dangerDirect, true, 'the OOB danger zone is replaced in place as a direct child of the container');
    assert.equal(m.moreIsLast, true, 'the container stays at the bottom of the right column');
    assert.equal(m.relatedBeforeMore, true, 'the similar-tags block stays above the container');
    assert.deepEqual(m.moreChildren, ['detail-commentary', 'tag-editor-section', 'ptr-contrib-panel', 'plugin-line', 'detail-danger-zone'], 'the relocated stack keeps its order after the swaps');

    // The OOB replacement brought fresh dialog nodes; their buttons must work.
    await page.click('#remove-tags-btn');
    assert.equal(await page.evaluate(() => document.getElementById('remove-tags-dialog').open), true, 'Remove tags still opens after #detail-danger-zone is replaced OOB');
    await page.click('#remove-tags-dialog .dialog-close');
    await page.click('#place-image-btn');
    assert.equal(await page.inputValue('#place-image-folder-input'), 'cats/2024 Summer', 'the replaced Rename / move dialog still knows the folder');
    await page.click('#place-image-dialog .dialog-close');
  });

  await t.test('grows the picture into the height freed by the moved controls', async () => {
    const px = (value) => parseFloat(value);
    const m = await readDetail(page);
    assert.equal(m.media.bodyRelocated, true, 'the detail body is marked as relocated');
    assert.match(m.media.inlineVar, /^[0-9]+px$/, 'the script measures the free height and sets it on the picture');
    const wide = px(m.media.inlineVar);
    // Monbooru's own cap at 1440x900 is max(45vh, 100vh - 430px) = 470px.
    // The previews are laid over the picture and take no flow height, so the
    // picture gets all the room between the toolbar and the bottom of the
    // content area, which is more than Monbooru's own cap.
    const nativeCap = Math.max(0.45 * 900, 900 - 430);
    assert.ok(wide > nativeCap + 40, 'the picture cap (' + wide + 'px) is above Monbooru\'s ' + nativeCap + 'px cap');
    assert.equal(m.media.maxH, m.media.inlineVar, '--media-max-h uses the measured value');
    assert.ok(Math.abs(px(m.media.imgMaxHeight) - (wide - 2)) <= 0.5, 'the picture element takes the new height cap');
    assert.ok(m.media.imgRect.height > nativeCap + 40, 'the picture itself grew (' + m.media.imgRect.height + 'px tall)');
    assert.ok(Math.abs(m.media.imgRect.height - wide) <= 2.5, 'the picture fills the new height cap');
    const ratio = m.media.imgRect.height / m.media.imgRect.width;
    assert.ok(Math.abs(ratio - 2) <= 0.04, 'the 1:2 picture keeps its aspect ratio (' + ratio.toFixed(3) + ')');

    // The visible space above the picture (content padding + topbar margin)
    // and the visible space below it (picture to the bottom edge of the
    // content scroller) are the same. Measured in the scroller's own
    // coordinates, since earlier clicks may have left it scrolled down.
    assert.equal(m.media.marginBottom, '0px', 'the wide layout drops the media bottom margin');
    assert.equal(m.media.mainPadBottom, '0px', 'the wide layout drops the main column bottom padding');
    assert.ok(Math.abs(m.media.gapAbove - 28) <= 1, 'the space above the picture is 28px: ' + m.media.gapAbove.toFixed(1));
    assert.ok(Math.abs(m.media.gapBelow - m.media.gapAbove) <= 1.5, 'the visible space below the picture matches the space above it (' + m.media.gapBelow.toFixed(1) + 'px below, ' + m.media.gapAbove.toFixed(1) + 'px above)');
    assert.ok(m.media.gapBelow < 29.5, 'the picture really reaches the bottom of the free area (no leftover gap: ' + m.media.gapBelow.toFixed(1) + 'px)');
    // The picture block plus the content padding still ends inside the scroller.
    const stackBottom = (d) => d.mediaRect.bottom + d.media.scroller.padBottom + d.media.scroller.scrollTop - d.media.scroller.bottom;
    assert.ok(stackBottom(m) <= 1.5, 'the picture block fits inside the content area without spilling past it (' + stackBottom(m).toFixed(1) + 'px)');
    assert.ok(m.media.imgRect.right <= m.mainRect.right + 0.5, 'the wider picture stays inside the main column');
    assert.ok(m.media.imgRect.left >= m.mainRect.left - 0.5, 'the wider picture stays inside the main column on the left');

    // A taller window hands the extra height to the picture too.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForFunction((prev) => {
      const media = document.querySelector('.detail-media');
      return !!(media && parseFloat(media.style.getPropertyValue('--mtm-media-max-h')) >= prev + 80);
    }, wide, { timeout: 5000 });
    const taller = await readDetail(page);
    const tallerCap = px(taller.media.inlineVar);
    assert.ok(tallerCap >= wide + 80, 'the picture grows when the window gets taller (' + wide + 'px -> ' + tallerCap + 'px)');
    assert.ok(Math.abs(taller.media.imgRect.height - tallerCap) <= 2.5, 'the picture fills the larger cap');
    assert.ok(Math.abs(taller.media.gapBelow - taller.media.gapAbove) <= 1.5, 'the taller picture keeps the spaces above and below equal (' + taller.media.gapBelow.toFixed(1) + 'px below, ' + taller.media.gapAbove.toFixed(1) + 'px above)');
    assert.ok(stackBottom(taller) <= 1.5, 'the taller picture block still fits the content area without spilling past it (' + stackBottom(taller).toFixed(1) + 'px)');

    // Stacked layout (1100px and narrower) keeps Monbooru's own cap.
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.waitForFunction(() => {
      const media = document.querySelector('.detail-media');
      return !!(media && !media.style.getPropertyValue('--mtm-media-max-h'));
    }, null, { timeout: 5000 });
    const stacked = await readDetail(page);
    assert.equal(stacked.media.inlineVar, '', 'the stacked layout clears the measured cap');
    assert.equal(stacked.media.bodyRelocated, true, 'the controls still live in the right column below the picture');
    assert.ok(Math.abs(px(stacked.media.imgMaxHeight) - (nativeCap - 2)) <= 0.5, 'the stacked picture goes back to Monbooru\'s own height cap (' + stacked.media.imgMaxHeight + ')');
    assert.ok(stacked.media.imgRect.height <= nativeCap + 2.5, 'the stacked picture is back under Monbooru\'s cap (' + stacked.media.imgRect.height + 'px)');
    assert.ok(stacked.media.imgRect.height < wide - 50, 'the stacked picture is clearly shorter than the expanded desktop picture');
    assert.ok(stacked.moreRect.top >= stacked.relatedRect.bottom - 1, 'the moved controls still follow the picture and similar-tags block when stacked');

    // Back to the desktop viewport: the measurement returns.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction((prev) => {
      const media = document.querySelector('.detail-media');
      return !!(media && Math.abs(parseFloat(media.style.getPropertyValue('--mtm-media-max-h')) - prev) <= 1);
    }, wide, { timeout: 5000 });
    const restored = await readDetail(page);
    assert.ok(Math.abs(px(restored.media.inlineVar) - wide) <= 1, 'the measured cap comes back on the desktop viewport');
    assert.ok(Math.abs(restored.media.imgRect.height - wide) <= 2.5, 'the picture returns to its desktop size');
  });

  await t.test('puts the Tweaks gear at the end of the detail toolbar and sizes the picture margin from it', async () => {
    const px = (value) => parseFloat(value);
    const KEY = 'monbooru-tweaks.detail-margin';
    const m = await readDetail(page);
    // The default full-height picture cap at 1440x900: the previews overlay
    // the picture and reserve no flow height. The margin tests below shift
    // this measured cap by known amounts.
    const W0 = px(m.media.inlineVar);
    assert.equal(W0, Math.floor(W0), 'the default picture cap is a whole number of pixels (' + W0 + 'px)');
    assert.equal(m.previews.mediaOverlay, true, 'the previews overlay the picture from the start');
    assert.equal(m.previews.computedPosition, 'absolute', 'the previews are out of the flow, laid over the picture');
    assert.ok(m.gear, 'the image page has a Tweaks gear');
    assert.equal(m.gear.count, 1, 'exactly one gear is added to the detail toolbar');
    assert.equal(m.gear.inTopbarRight, true, 'the gear is a child of the detail toolbar right group');
    assert.equal(m.gear.isLastInRight, true, 'the gear is the last control in the toolbar right group');
    assert.equal(m.gear.buttonLabel, 'Monbooru Tweaks settings');
    assert.equal(m.gear.expanded, 'false', 'the gear starts closed');
    assert.equal(m.gear.panelHidden, true, 'the panel starts hidden');
    assert.ok(m.gear.buttonRect.right <= m.topbarRect.right + 0.5, 'the gear sits inside the detail toolbar');
    assert.ok(m.gear.buttonRect.left >= m.topbarRect.left - 0.5, 'the gear sits inside the detail toolbar on the left too');
    // The default margin is the page's own spacing: the script leaves the
    // picture where it is instead of adding an inline shift.
    assert.equal(m.media.marginTopInline, '', 'the default 28px margin needs no inline shift');

    await page.click('.detail-topbar .mtm-settings-btn');
    const open = await readDetail(page);
    assert.equal(open.gear.expanded, 'true', 'clicking the gear opens the panel');
    assert.equal(open.gear.panelHidden, false, 'the panel is shown');
    assert.deepEqual(open.gear.groups, [
      { title: 'Gallery', role: 'group', label: 'Gallery', controls: ['masonry', 'autoplay', 'sort', 'sort:sort', 'sort:order'] },
      { title: 'Image page', role: 'group', label: 'Image page', controls: ['detailMoveTags', 'detailMargin', 'detailPreviews', 'previewSize'] },
      { title: 'Viewer', role: 'group', label: 'Viewer', controls: ['prefetchCount'] }
    ], 'the panel groups its settings into Gallery, Image page and Viewer, each with its related controls');
    assert.equal(open.gear.hints, 0, 'the panel has no explanatory hint text');
    assert.equal(open.gear.previewsTopControls, 0, 'the panel has no Previews at the top control');
    assert.deepEqual(open.gear.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the panel offers the five switches, including Autoplay, with no XL switch and no top-corner switch');
    assert.equal(open.gear.focus, 'masonry', 'opening the panel focuses the first switch');
    assert.deepEqual(open.gear.switches, ['masonry', 'autoplay', 'sort', 'detailMoveTags', 'detailPreviews'], 'the switches come in order');
    assert.equal(open.gear.title, 'Picture margin');
    assert.equal(open.gear.label, 'Picture margin on image pages');
    assert.equal(open.gear.min, '0', 'the margin slider stops at 0px');
    assert.equal(open.gear.max, '200', 'the margin slider tops out at 200px');
    assert.equal(open.gear.step, '4');
    assert.equal(open.gear.inputValue, '28', 'the margin slider starts at 28px');
    assert.equal(open.gear.outputText, '28px', 'the margin readout starts at 28px');
    assert.deepEqual(open.gear.sizeTitles, ['Picture margin', 'Preview size', 'Prefetch'], 'Picture margin stays the first range field, followed by Preview size and Prefetch');
    assert.equal(open.gear.previewsChecked, true, 'Prev / next previews starts on');
    assert.equal(open.gear.previewsTitle, 'Prev / next previews');
    assert.equal(open.gear.previewSize.title, 'Preview size');
    assert.equal(open.gear.previewSize.label, 'Preview size');
    assert.equal(open.gear.previewSize.min, '64');
    assert.equal(open.gear.previewSize.max, '240');
    assert.equal(open.gear.previewSize.step, '8');
    assert.equal(open.gear.previewSize.value, '120', 'the preview size slider starts at 120px');
    assert.equal(open.gear.previewSize.output, '120px');
    assert.equal(open.gear.prefetch.title, 'Prefetch');
    assert.equal(open.gear.prefetch.label, 'Images to prefetch ahead');
    assert.equal(open.gear.prefetch.min, '0');
    assert.equal(open.gear.prefetch.max, '10');
    assert.equal(open.gear.prefetch.step, '1');
    assert.equal(open.gear.prefetch.value, '2', 'the prefetch slider starts at 2 images');
    assert.equal(open.gear.prefetch.output, '2 images');
    assert.ok(open.gear.panelRect.bottom <= 900 + 0.5, 'the open panel fits inside the 900px desktop viewport (' + open.gear.panelRect.bottom.toFixed(1) + 'px)');
    assert.ok(open.gear.panelRect.left >= -0.5 && open.gear.panelRect.right <= open.viewportWidth + 0.5, 'the open panel stays inside the desktop viewport');
    assert.ok(open.gear.panelRect.right <= open.gear.buttonRect.right + 0.5, 'the panel opens leftwards from the gear');

    const dragMargin = (value) => page.evaluate((v) => {
      const input = document.querySelector('.detail-topbar input[data-detail-margin]');
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const waitCap = (cap, top) => page.waitForFunction(({ cap, top }) => {
      const media = document.querySelector('.detail-media');
      return !!(media && media.style.getPropertyValue('--mtm-media-max-h') === cap + 'px' && media.style.marginTop === top);
    }, { cap, top }, { timeout: 5000 });
    const sendMargin = (value, how, clear) => page.evaluate(({ value, how, clear }) => {
      if (how === 'storage') {
        if (clear) localStorage.removeItem('monbooru-tweaks.detail-margin');
        else localStorage.setItem('monbooru-tweaks.detail-margin', String(value));
        try {
          window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.detail-margin', newValue: clear ? null : String(value) }));
        } catch (e) {
          window.dispatchEvent(new Event('storage'));
        }
      } else {
        window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMargin: value } }));
      }
    }, { value, how, clear: !!clear });
    const stackBottom = (d) => d.mediaRect.bottom + d.media.scroller.padBottom + d.media.scroller.scrollTop - d.media.scroller.bottom;

    // Dragging the gear slider to 76px (the slider moves in steps of 4): the
    // picture moves down by 48px (the difference from the natural 28px gap)
    // and shrinks by twice that, so the space below matches the space above.
    await dragMargin(76);
    await waitCap(W0 - 96, '48px');
    const wide = await readDetail(page);
    assert.equal(wide.gear.inputValue, '76', 'the slider keeps the dragged value');
    assert.equal(wide.gear.outputText, '76px', 'the readout follows the slider');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '76', 'the margin is saved under the shared key');
    assert.equal(wide.media.inlineVar, (W0 - 96) + 'px', 'the picture shrinks by twice the extra space added above it');
    assert.ok(Math.abs(px(wide.media.imgMaxHeight) - (W0 - 98)) <= 0.5, 'the picture element takes the new height cap');
    assert.ok(Math.abs(wide.media.imgRect.height - (W0 - 96)) <= 2.5, 'the picture itself is W0 - 96px tall (' + wide.media.imgRect.height + 'px)');
    const ratio = wide.media.imgRect.height / wide.media.imgRect.width;
    assert.ok(Math.abs(ratio - 2) <= 0.04, 'the picture keeps its aspect ratio (' + ratio.toFixed(3) + ')');
    assert.ok(Math.abs(wide.media.gapAbove - 76) <= 1, 'the space above the picture follows the margin (' + wide.media.gapAbove.toFixed(1) + 'px)');
    assert.ok(Math.abs(wide.media.gapBelow - wide.media.gapAbove) <= 1.5, 'the space below matches the space above (' + wide.media.gapBelow.toFixed(1) + 'px below, ' + wide.media.gapAbove.toFixed(1) + 'px above)');
    assert.ok(wide.media.gapBelow >= 75.2 && wide.media.gapBelow <= 77.2, 'the space under the previews is the 76px margin plus at most a pixel of rounding (' + wide.media.gapBelow.toFixed(2) + 'px)');
    assert.ok(stackBottom(wide) <= 1.5, 'the picture block still fits inside the content area (' + stackBottom(wide).toFixed(1) + 'px)');
    assert.ok(wide.media.imgRect.right <= wide.mainRect.right + 0.5 && wide.media.imgRect.left >= wide.mainRect.left - 0.5, 'the picture stays inside the main column');

    // A smaller margin lifts the picture and lets it grow: 0px is allowed.
    await dragMargin(0);
    await waitCap(W0 + 56, '-28px');
    const none = await readDetail(page);
    assert.equal(none.gear.outputText, '0px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '0', 'the 0px margin is saved too');
    assert.ok(Math.abs(none.media.gapAbove) <= 1, 'at 0px the picture starts right under the toolbar (' + none.media.gapAbove.toFixed(2) + 'px)');
    assert.ok(Math.abs(none.media.gapBelow - none.media.gapAbove) <= 1.5, 'the space below still matches the space above (' + none.media.gapBelow.toFixed(2) + 'px below, ' + none.media.gapAbove.toFixed(2) + 'px above)');
    assert.ok(Math.abs(none.media.imgRect.height - (W0 + 56)) <= 2.5, 'the picture grows by 56px (' + none.media.imgRect.height + 'px)');

    // The largest margin pushes the picture down and shrinks it.
    await dragMargin(200);
    await waitCap(W0 - 344, '172px');
    const large = await readDetail(page);
    assert.equal(large.gear.outputText, '200px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '200');
    assert.ok(Math.abs(large.media.gapAbove - 200) <= 1, 'the space above the picture follows the margin to 200px (' + large.media.gapAbove.toFixed(1) + 'px)');
    assert.ok(Math.abs(large.media.gapBelow - large.media.gapAbove) <= 1.5, 'the space below still matches the space above (' + large.media.gapBelow.toFixed(1) + 'px below, ' + large.media.gapAbove.toFixed(1) + 'px above)');
    assert.ok(large.media.gapBelow >= 199.2 && large.media.gapBelow <= 201.2, 'the space under the previews is 200px plus at most a pixel of rounding (' + large.media.gapBelow.toFixed(2) + 'px)');
    assert.ok(Math.abs(large.media.imgRect.height - (W0 - 344)) <= 2.5, 'the picture shrinks by 344px (' + large.media.imgRect.height + 'px)');
    const largeRatio = large.media.imgRect.height / large.media.imgRect.width;
    assert.ok(Math.abs(largeRatio - 2) <= 0.04, 'the smaller picture keeps its aspect ratio (' + largeRatio.toFixed(3) + ')');

    // Values from another tab (the popup, storage) are clamped to 0-200.
    await sendMargin(500, 'changed');
    await waitCap(W0 - 344, '172px');
    const clampedHigh = await readDetail(page);
    assert.equal(clampedHigh.gear.inputValue, '200', 'a value above 200px is clamped to 200px');
    assert.equal(clampedHigh.gear.outputText, '200px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '200', 'the 200px margin stays saved');

    await sendMargin(-40, 'changed');
    await waitCap(W0 + 56, '-28px');
    const clampedLow = await readDetail(page);
    assert.equal(clampedLow.gear.inputValue, '0', 'a value below 0px is clamped to 0px');
    assert.equal(clampedLow.gear.outputText, '0px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '200', 'a clamped value arriving from elsewhere does not rewrite the saved margin');
    assert.ok(Math.abs(clampedLow.media.gapAbove) <= 1, 'the clamped low value puts the picture right under the toolbar');

    // Back to the default: the inline shift is removed and the picture
    // fills the free area with 28px above and below again.
    await dragMargin(28);
    await waitCap(W0, '');
    const back = await readDetail(page);
    assert.equal(back.gear.outputText, '28px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '28');
    assert.equal(back.media.marginTopInline, '', 'back at the default margin the inline shift is cleared');
    assert.ok(Math.abs(back.media.gapAbove - 28) <= 1, 'the space above the picture is 28px again (' + back.media.gapAbove.toFixed(1) + 'px)');
    assert.ok(Math.abs(back.media.gapBelow - back.media.gapAbove) <= 1.5, 'the spaces above and below are equal again (' + back.media.gapBelow.toFixed(1) + 'px below, ' + back.media.gapAbove.toFixed(1) + 'px above)');

    // A saved margin is applied when the image page loads; out-of-range
    // saved values are clamped on load too.
    await page.evaluate((key) => localStorage.setItem(key, '76'), KEY);
    await page.reload({ waitUntil: 'load' });
    await waitForDetail(page);
    const saved = await readDetail(page);
    assert.equal(saved.media.inlineVar, (W0 - 96) + 'px', 'a saved 76px margin is applied when the image page loads');
    assert.equal(saved.media.marginTopInline, '48px', 'the saved margin shifts the picture on load');
    assert.ok(Math.abs(saved.media.gapAbove - 76) <= 1 && Math.abs(saved.media.gapBelow - saved.media.gapAbove) <= 1.5, 'the saved margin gives equal 76px spaces above and below (' + saved.media.gapAbove.toFixed(1) + ' / ' + saved.media.gapBelow.toFixed(1) + ')');
    assert.equal(saved.gear.inputValue, '76', 'the detail gear shows the saved margin');
    assert.equal(saved.gear.outputText, '76px');
    assert.equal(saved.gear.count, 1, 'the gear is not duplicated on the reloaded page');

    await page.evaluate((key) => localStorage.setItem(key, '500'), KEY);
    await page.reload({ waitUntil: 'load' });
    await waitForDetail(page);
    const savedHigh = await readDetail(page);
    assert.equal(savedHigh.media.inlineVar, (W0 - 344) + 'px', 'a saved margin above 200px is clamped to 200px on load');
    assert.equal(savedHigh.media.marginTopInline, '172px');
    assert.equal(savedHigh.gear.inputValue, '200');
    assert.equal(savedHigh.gear.outputText, '200px');

    await page.evaluate((key) => localStorage.setItem(key, '-5'), KEY);
    await page.reload({ waitUntil: 'load' });
    await waitForDetail(page);
    const savedLow = await readDetail(page);
    assert.equal(savedLow.media.inlineVar, (W0 + 56) + 'px', 'a saved negative margin is clamped to 0px on load');
    assert.equal(savedLow.media.marginTopInline, '-28px');
    assert.equal(savedLow.gear.inputValue, '0');
    assert.equal(savedLow.gear.outputText, '0px');

    // The storage event without a value re-reads the fallback key.
    await page.evaluate((key) => localStorage.setItem(key, '72'), KEY);
    await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    await waitCap(W0 - 88, '44px');
    const reread = await readDetail(page);
    assert.equal(reread.media.inlineVar, (W0 - 88) + 'px', 'a storage event without a key re-reads the saved margin');
    assert.ok(Math.abs(reread.media.gapAbove - 72) <= 1 && Math.abs(reread.media.gapBelow - reread.media.gapAbove) <= 1.5, '72px saved margin gives equal 72px spaces (' + reread.media.gapAbove.toFixed(1) + ' / ' + reread.media.gapBelow.toFixed(1) + ')');

    // On a short window the margin stops growing once the picture reaches
    // its 120px floor, so the top and bottom spaces still stay equal.
    await page.setViewportSize({ width: 1440, height: 600 });
    await sendMargin(200, 'storage');
    await page.waitForFunction(() => {
      const media = document.querySelector('.detail-media');
      return !!(media && media.style.getPropertyValue('--mtm-media-max-h') === '120px');
    }, null, { timeout: 5000 });
    const short = await readDetail(page);
    assert.equal(short.media.inlineVar, '120px', 'the picture never drops below its 120px floor');
    assert.ok(Math.abs(short.media.imgRect.height - 120) <= 2.5, 'the short-window picture is 120px tall (' + short.media.imgRect.height + 'px)');
    // The 300px shorter window takes 300px off the default cap; the margin
    // can grow by half of what sits above the 120px floor.
    const floorGap = 28 + (W0 - 300 - 120) / 2;
    assert.ok(Math.abs(short.media.gapAbove - floorGap) <= 3, 'the margin stops at the floor on a 600px window (' + short.media.gapAbove.toFixed(1) + 'px, expected about ' + floorGap.toFixed(1) + ')');
    assert.ok(Math.abs(short.media.gapBelow - short.media.gapAbove) <= 1.5, 'the spaces above and below stay equal at the floor (' + short.media.gapBelow.toFixed(1) + 'px below, ' + short.media.gapAbove.toFixed(1) + 'px above)');
    assert.ok(Math.abs(px(short.media.marginTopInline) - (short.media.gapAbove - 28)) <= 1, 'the inline margin-top shift equals the effective margin minus the natural 28px gap (' + short.media.marginTopInline + ')');
    assert.equal(short.gear.inputValue, '200', 'the slider keeps the requested 200px while the layout caps the space');

    // Back to the default for the tests that follow.
    await page.setViewportSize({ width: 1440, height: 900 });
    await sendMargin(28, 'storage');
    await waitCap(W0, '');
    const restored = await readDetail(page);
    assert.ok(Math.abs(restored.media.gapAbove - 28) <= 1 && Math.abs(restored.media.gapBelow - restored.media.gapAbove) <= 1.5, 'back at the default the picture is laid out with 28px above and below');

    // The reloads left the panel closed; opening and closing it again
    // leaves the page as it was.
    assert.equal(restored.gear.expanded, 'false', 'the reloaded page starts with the panel closed');
    await page.click('.detail-topbar .mtm-settings-btn');
    const reopened = await readDetail(page);
    assert.equal(reopened.gear.expanded, 'true', 'clicking the gear opens the panel again');
    assert.equal(reopened.gear.inputValue, '28', 'the reopened panel shows the restored margin');
    await page.click('.detail-topbar .mtm-settings-btn');
    const closed = await readDetail(page);
    assert.equal(closed.gear.expanded, 'false', 'clicking the gear again closes the panel');
    assert.equal(closed.gear.panelHidden, true);
  });

  await t.test('moves the controls back under the picture when Move tags and annotations is turned off', async () => {
    const MOVE_KEY = 'monbooru-tweaks.detail-move-tags';
    // The media wrapper keeps the previews overlay class: previews stay on
    // and in the top corners while only the controls move.
    const STOCK = [
      'DIV.detail-media mtm-previews-overlay',
      'SECTION.detail-commentary',
      'DIV.tag-editor-section',
      'DIV#ptr-contrib-panel.ptr-contrib-panel',
      'DIV.plugin-line',
      'DIV#detail-danger-zone',
      'DIALOG#transfer-image-dialog',
      'DIALOG#annotation-dialog',
      'DIALOG#note-dialog',
      'SCRIPT'
    ];
    const gearButton = page.locator('.detail-topbar .mtm-settings-btn');
    // Measured once the panel is open below: the default cap with previews.
    let cap = 0;
    const waitHome = () => page.waitForFunction(() => {
      const main = document.querySelector('.detail-main');
      return !!(main && !document.querySelector('.mtm-detail-more') && !document.querySelector('.mtm-detail-relocated')
        && main.querySelector('.detail-commentary') && main.querySelector('#detail-danger-zone'));
    }, null, { timeout: 5000 });
    const waitMoved = () => page.waitForFunction((want) => {
      const body = document.querySelector('.detail-body');
      const media = document.querySelector('.detail-media');
      const more = document.querySelector('.mtm-detail-more');
      return !!(more && more.childElementCount > 0 && body && body.classList.contains('mtm-detail-relocated')
        && media && media.style.getPropertyValue('--mtm-media-max-h') === want + 'px');
    }, cap, { timeout: 5000 });
    const expectHome = (d, where) => {
      assert.equal(d.moreCount, 0, where + ': the right-column container is removed');
      assert.equal(d.media.bodyRelocated, false, where + ': the relocated body class is cleared');
      assert.deepEqual(d.mainChildren, STOCK, where + ': every control is back under the picture in its original order');
      assert.equal(d.mainCommentCount, 0, where + ': no markers are left behind in the main column');
      for (const key of ['commentary', 'tagEditor', 'ptrPanel', 'dangerZone']) {
        assert.equal(d.mainHas[key], true, where + ': ' + key + ' is back in the main column');
      }
      for (const key of ['commentary', 'noteButton', 'annotationButton', 'tagEditor', 'addForm', 'tagInput', 'imageTags', 'ptrPanel', 'dangerZone', 'placeDialog']) {
        assert.equal(d.inside[key], false, where + ': ' + key + ' is no longer in a right-column container');
      }
      assert.equal(d.folderRowCount, 1, where + ': the Folder row stays');
      assert.equal(d.tags.length, 2, where + ': the tags stay in place');
    };

    // The switch is in the gear panel, on by default, above the Picture margin.
    await gearButton.click();
    const open = await readDetail(page);
    assert.equal(open.gear.moveChecked, true, 'Move tags and annotations starts on');
    assert.equal(open.gear.moveTitle, 'Move tags and annotations');
    assert.equal(open.media.bodyRelocated, true, 'the controls start relocated');
    cap = parseFloat(open.media.inlineVar);
    assert.ok(cap > 0, 'the relocated picture is measured with the previews laid over it (' + cap + 'px)');

    // Turning the toggle off returns the controls to the main column.
    await page.click('.detail-topbar input[data-tweak="detailMoveTags"]');
    await waitHome();
    const home = await readDetail(page);
    expectHome(home, 'toggled off');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), MOVE_KEY), '0', 'turning the toggle off is saved under the shared fallback key');
    assert.equal(home.gear.moveChecked, false, 'the switch shows off');
    assert.equal(home.gear.expanded, 'true', 'the settings panel stays open');
    assert.equal(home.media.inlineVar, '', 'the measured picture cap is cleared');
    assert.equal(home.media.marginTopInline, '', 'the inline margin shift is cleared');
    assert.equal(home.media.marginBottom, '16px', 'Monbooru\'s own picture bottom margin is back');
    assert.equal(home.media.mainPadBottom, '16px', 'Monbooru\'s own main column padding is back');
    assert.ok(Math.abs(parseFloat(home.media.imgMaxHeight) - (470 - 2)) <= 0.5, 'the picture goes back to Monbooru\'s own height cap (' + home.media.imgMaxHeight + ')');
    assert.ok(Math.abs(home.media.imgRect.height - 470) <= 2.5, 'Monbooru\'s own 470px picture height is back (' + home.media.imgRect.height + 'px)');
    assert.ok(Math.abs(home.media.gapAbove - 28) <= 1, 'Monbooru\'s own spacing above the picture is unchanged (' + home.media.gapAbove.toFixed(1) + 'px)');
    const imgRatio = home.media.imgRect.height / home.media.imgRect.width;
    assert.ok(Math.abs(imgRatio - 2) <= 0.04, 'the restored picture keeps its aspect ratio (' + imgRatio.toFixed(3) + ')');

    // Turning it back on relocates the controls and measures the picture again.
    await page.click('.detail-topbar input[data-tweak="detailMoveTags"]');
    await waitMoved();
    const moved = await readDetail(page);
    assert.equal(moved.gear.moveChecked, true, 'the switch shows on again');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), MOVE_KEY), '1', 'turning the toggle on is saved too');
    assert.equal(moved.moreCount, 1);
    assert.equal(moved.media.bodyRelocated, true);
    assert.ok(moved.inside.commentary && moved.inside.tagEditor && moved.inside.ptrPanel && moved.inside.dangerZone, 'the controls are relocated again');
    assert.equal(moved.mainHas.commentary, false, 'the commentary leaves the main column again');
    assert.equal(moved.media.inlineVar, cap + 'px', 'the measured picture cap comes back');
    assert.equal(moved.media.marginTopInline, '', 'the default margin still needs no inline shift');
    await gearButton.click();
    assert.equal((await readDetail(page)).gear.expanded, 'false', 'the panel is closed again');

    // A page event from the popup or the gallery gear flips the toggle live.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMoveTags: false } })));
    await waitHome();
    expectHome(await readDetail(page), 'page event off');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMoveTags: true } })));
    await waitMoved();
    assert.equal((await readDetail(page)).inside.commentary, true, 'a page event turns the relocation back on');

    // A storage event for the fallback key is picked up as well.
    const storeMove = (value) => page.evaluate(({ key, value }) => {
      localStorage.setItem(key, value);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
    }, { key: MOVE_KEY, value });
    await storeMove('0');
    await waitHome();
    expectHome(await readDetail(page), 'storage event off');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), MOVE_KEY), '0');
    await storeMove('1');
    await waitMoved();
    assert.equal((await readDetail(page)).inside.commentary, true, 'a storage event turns the relocation back on');

    // A danger zone replaced while relocated has no marker of its own; it
    // still returns under the picture next to its neighbours.
    await page.evaluate(() => window.replaceDangerZone());
    await page.waitForFunction(() => {
      const zone = document.getElementById('detail-danger-zone');
      const more = document.querySelector('.mtm-detail-more');
      return !!(zone && more && zone.parentElement === more);
    }, null, { timeout: 5000 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMoveTags: false } })));
    await waitHome();
    expectHome(await readDetail(page), 'swapped danger zone off');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMoveTags: true } })));
    await waitMoved();
    assert.equal((await readDetail(page)).inside.dangerZone, true, 'the replaced danger zone moves to the right column again');

    // A saved off toggle is honoured when the image page loads: the controls
    // stay under the picture and the picture keeps Monbooru's own cap.
    await page.evaluate((key) => localStorage.setItem(key, '0'), MOVE_KEY);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => {
      const related = document.querySelector('.related-images');
      const tags = document.querySelectorAll('#image-tags .tag-item');
      const gear = document.querySelector('.detail-topbar-right > [data-monbooru-tweaks-settings]');
      const main = document.querySelector('.detail-main');
      return !!(related && tags.length === 2 && gear && main && main.querySelector('.detail-commentary') && main.querySelector('#detail-danger-zone') && !document.querySelector('.mtm-detail-more'));
    }, null, { timeout: 10000 });
    await page.waitForTimeout(200);
    const savedOff = await readDetail(page);
    expectHome(savedOff, 'reloaded with the toggle off');
    assert.equal(savedOff.media.inlineVar, '', 'a reload with the toggle off keeps Monbooru\'s own picture cap');
    assert.equal(savedOff.media.marginTopInline, '', 'a reload with the toggle off adds no inline margin');
    assert.ok(Math.abs(parseFloat(savedOff.media.imgMaxHeight) - (470 - 2)) <= 0.5, 'the reloaded off page uses Monbooru\'s own height cap (' + savedOff.media.imgMaxHeight + ')');
    assert.ok(Math.abs(savedOff.media.imgRect.height - 470) <= 2.5, 'the reloaded picture keeps Monbooru\'s own 470px height (' + savedOff.media.imgRect.height + 'px)');
    await gearButton.click();
    const savedGear = await readDetail(page);
    assert.equal(savedGear.gear.moveChecked, false, 'the gear panel shows Move tags and annotations off after the reload');
    assert.equal(savedGear.gear.inputValue, '28', 'the saved default margin is still shown');
    await gearButton.click();

    // Back to the default on state for the tests that follow.
    await page.evaluate((key) => localStorage.setItem(key, '1'), MOVE_KEY);
    await page.reload({ waitUntil: 'load' });
    await waitForDetail(page);
    const backOn = await readDetail(page);
    assert.equal(backOn.moreCount, 1, 'the relocation comes back with the toggle saved on');
    assert.equal(backOn.media.bodyRelocated, true);
    assert.equal(backOn.inside.commentary, true);
    assert.equal(backOn.media.inlineVar, cap + 'px', 'the measured picture cap is back on the reloaded page');
  });

  await t.test('shows the previous and next previews in the top corners over the picture', async () => {
    // Every image-page load fetches the walk and prefetches the default
    // window (the two non-video images after image 1: 3 and 4; 5 is a video).
    await until(() => fixture.requests.views.includes(3) && fixture.requests.views.includes(4), 'the default prefetch window');
    await page.waitForFunction(() => {
      const thumbs = Array.from(document.querySelectorAll('.mtm-detail-previews .mtm-preview-thumb'));
      return thumbs.length === 2 && thumbs.every((img) => img.complete && img.naturalWidth > 0);
    }, null, { timeout: 5000 });
    const m = await readDetail(page);
    const pv = m.previews;
    assert.equal(pv.count, 1, 'exactly one previews nav is added');
    assert.equal(pv.total, 1, 'the previews nav is not duplicated elsewhere');
    assert.equal(pv.inMedia, true, 'the previews live inside .detail-media');
    assert.equal(pv.isLast, true, 'the previews are the last child of .detail-media');
    assert.equal(pv.ariaLabel, 'Previous and next images');
    assert.equal(pv.sizeVar, '120px', 'the default preview size is 120px');
    assert.deepEqual(pv.order, ['prev', 'next'], 'Previous comes before Next');
    assert.equal(pv.mediaOverlay, true, 'the .detail-media wrapper is marked as the overlay parent');
    assert.equal(pv.mediaPosition, 'relative', 'the wrapper becomes the positioning context for the overlay');
    assert.equal(pv.computedPosition, 'absolute', 'the previews are laid over the picture, out of the flow');
    // Chromium reports flex-start as either flex-start or its newer alias flow-start.
    assert.ok(['flex-start', 'flow-start', 'start'].includes(pv.computedAlignItems), 'the previews align to their top edge (' + pv.computedAlignItems + ')');
    assert.ok(pv.navRect.top < pv.frameRect.bottom && pv.navRect.bottom > pv.frameRect.top, 'the previews overlap the picture instead of sitting under it');
    assert.ok(pv.navRect.bottom < pv.frameRect.bottom, 'the previews finish high over the picture (' + (pv.navRect.bottom - pv.frameRect.top).toFixed(1) + 'px into a ' + (pv.frameRect.bottom - pv.frameRect.top).toFixed(1) + 'px frame)');
    assert.ok(Math.abs(pv.prev.rect.top - (m.mediaRect.top + 10)) <= 1.5, 'the Previous preview starts 10px below the top of the picture area (' + (pv.prev.rect.top - m.mediaRect.top).toFixed(1) + 'px)');
    assert.ok(Math.abs(pv.next.rect.top - pv.prev.rect.top) <= 0.5, 'both previews share the same top edge (' + pv.prev.rect.top.toFixed(1) + ' / ' + pv.next.rect.top.toFixed(1) + 'px)');
    assert.ok(Math.abs(pv.prev.rect.left - (m.mediaRect.left + 12)) <= 1.5, 'the Previous preview sits 12px in from the left edge (' + (pv.prev.rect.left - m.mediaRect.left).toFixed(1) + 'px)');
    assert.ok(Math.abs(pv.next.rect.right - (m.mediaRect.right - 12)) <= 1.5, 'the Next preview sits 12px in from the right edge (' + (m.mediaRect.right - pv.next.rect.right).toFixed(1) + 'px)');
    assert.ok(pv.navRect.left >= m.mainRect.left - 0.5 && pv.navRect.right <= m.mainRect.right + 0.5, 'the previews stay inside the main column');
    assert.ok(Math.abs(m.media.gapBelow - m.media.gapAbove) <= 1.5, 'the picture keeps equal space above and below with the previews laid over it (' + m.media.gapAbove.toFixed(1) + ' / ' + m.media.gapBelow.toFixed(1) + ')');

    const prev = pv.prev;
    const next = pv.next;
    assert.equal(prev.tag, 'A', 'the page previews are links');
    assert.equal(next.tag, 'A');
    assert.equal(prev.href, '/images/2?back_q=cats', 'the Previous preview follows the toolbar\'s own Previous link');
    assert.equal(next.href, '/images/3?back_q=cats', 'the Next preview follows the toolbar\'s own Next link');
    assert.equal(prev.title, 'Previous image');
    assert.equal(next.title, 'Next image');
    assert.equal(prev.label, '\u2190 Previous');
    assert.equal(next.label, 'Next \u2192');
    assert.equal(prev.src, '/thumbnails/testgallery/2.jpg', 'the Previous preview uses the gallery\'s thumbnail for image 2');
    assert.equal(next.src, '/thumbnails/testgallery/3.jpg', 'the Next preview uses the gallery\'s thumbnail for image 3');
    assert.equal(prev.loaded, true, 'the Previous thumbnail has loaded');
    assert.equal(next.loaded, true, 'the Next thumbnail has loaded');
    assert.equal(prev.objectFit, 'contain', 'thumbnails are contained, never cropped');
    assert.equal(next.objectFit, 'contain');
    for (const [name, one] of [['Previous', prev], ['Next', next]]) {
      assert.ok(Math.abs(one.shotRect.width - 120) <= 0.5 && Math.abs(one.shotRect.height - 120) <= 0.5, 'the ' + name + ' thumbnail box is a 120px square (' + one.shotRect.width.toFixed(1) + ' x ' + one.shotRect.height.toFixed(1) + ')');
      assert.ok(Math.abs(one.rect.width - 120) <= 0.5, 'the ' + name + ' preview is 120px wide (' + one.rect.width.toFixed(1) + 'px)');
    }
    assert.ok(next.shotRect.left >= prev.shotRect.right + 8, 'the two previews are side by side with a gap (' + (next.shotRect.left - prev.shotRect.right).toFixed(1) + 'px)');
    assert.ok(fixture.requests.thumbs.includes(2) && fixture.requests.thumbs.includes(3), 'the browser fetched the 2.jpg and 3.jpg preview thumbnails');
  });

  await t.test('sizes the previews with the Preview size slider', async () => {
    const KEY = 'monbooru-tweaks.preview-size';
    const before = await readDetail(page);
    const capBefore = parseFloat(before.media.inlineVar);
    assert.equal(before.previews.sizeVar, '120px');
    await page.click('.detail-topbar .mtm-settings-btn');
    const opened = await readDetail(page);
    assert.equal(opened.gear.panelHidden, false, 'the gear opens the panel with the Preview size slider');
    const dragSize = (value) => page.evaluate((v) => {
      const input = document.querySelector('.detail-topbar input[data-preview-size]');
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const sendSize = (value) => page.evaluate((v) => {
      window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { previewSize: v } }));
    }, value);
    // The top-corner overlay thumbnails are drawn at the chosen size, capped
    // by the viewport (26vw / 24vh) so they fit over the picture on any screen.
    const waitSize = (size) => page.waitForFunction((want) => {
      const nav = document.querySelector('.mtm-detail-previews');
      const shot = nav ? nav.querySelector('.mtm-preview-shot') : null;
      const drawn = Math.min(want, innerWidth * 0.26, innerHeight * 0.24);
      return !!(nav && nav.style.getPropertyValue('--mtm-preview-size') === want + 'px'
        && shot && Math.abs(shot.getBoundingClientRect().width - drawn) <= 0.6);
    }, size, { timeout: 5000 });

    // Dragging the slider to 200px doubles the page thumbnails; since they
    // overlay the picture, the picture's own cap does not change.
    await dragSize(200);
    await waitSize(200);
    const sized = await readDetail(page);
    assert.equal(sized.previews.sizeVar, '200px', 'the previews nav takes the dragged size');
    assert.ok(Math.abs(sized.previews.prev.shotRect.width - 200) <= 0.5 && Math.abs(sized.previews.prev.shotRect.height - 200) <= 0.5, 'the Previous thumbnail box becomes a 200px square (' + sized.previews.prev.shotRect.width.toFixed(1) + ' x ' + sized.previews.prev.shotRect.height.toFixed(1) + ')');
    assert.ok(Math.abs(sized.previews.next.shotRect.width - 200) <= 0.5, 'the Next thumbnail box becomes a 200px square (' + sized.previews.next.shotRect.width.toFixed(1) + ')');
    assert.equal(sized.gear.previewSize.value, '200', 'the slider keeps the dragged value');
    assert.equal(sized.gear.previewSize.output, '200px', 'the Preview size readout follows the slider');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '200', 'the preview size is saved under its fallback key');
    const capSized = parseFloat(sized.media.inlineVar);
    assert.ok(Math.abs(capSized - capBefore) <= 1, 'the overlay previews do not change the picture cap as they grow (' + capBefore + 'px -> ' + capSized + 'px)');
    assert.ok(Math.abs(sized.media.gapBelow - sized.media.gapAbove) <= 1.5, 'the space above the picture and under it still match (' + sized.media.gapAbove.toFixed(1) + ' / ' + sized.media.gapBelow.toFixed(1) + ')');
    assert.ok(Math.abs(sized.previews.prev.rect.top - (sized.mediaRect.top + 10)) <= 1.5, 'the larger previews stay anchored to the top corner over the picture');

    // Values from elsewhere are clamped to 64-240px and do not rewrite the key.
    await sendSize(999);
    await waitSize(240);
    const high = await readDetail(page);
    assert.equal(high.gear.previewSize.value, '240', 'a value above 240px is clamped to 240px');
    assert.equal(high.gear.previewSize.output, '240px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '200', 'a clamped high value arriving from elsewhere does not rewrite the saved preview size');

    await sendSize(-5);
    await waitSize(64);
    const low = await readDetail(page);
    assert.equal(low.gear.previewSize.value, '64', 'a value below 64px is clamped to 64px');
    assert.equal(low.gear.previewSize.output, '64px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '200', 'a clamped low value arriving from elsewhere does not rewrite the saved preview size');
    assert.ok(Math.abs(low.previews.prev.shotRect.width - 64) <= 0.5, 'at 64px the top thumbnails shrink to 64px (' + low.previews.prev.shotRect.width.toFixed(1) + 'px)');
    assert.ok(Math.abs(parseFloat(low.media.inlineVar) - capBefore) <= 1, 'the smaller overlay previews leave the picture cap alone (' + low.media.inlineVar + ' vs ' + capBefore + 'px)');

    // Back to the 120px default: the picture regains exactly its old cap.
    await dragSize(120);
    await waitSize(120);
    const back = await readDetail(page);
    assert.equal(back.gear.previewSize.value, '120');
    assert.equal(back.gear.previewSize.output, '120px');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '120');
    assert.ok(Math.abs(parseFloat(back.media.inlineVar) - capBefore) <= 1, 'back at 120px the picture cap is what it was before (' + back.media.inlineVar + ' vs ' + capBefore + 'px)');
    assert.equal(back.previews.inMedia, true, 'the previews stay the overlay inside the media wrapper');
    assert.equal(back.previews.computedPosition, 'absolute', 'the previews stay laid over the picture');
    assert.equal(back.viewer.overlayCount, 0, 'no viewer overlay exists while the viewer is closed');
    await page.click('.detail-topbar .mtm-settings-btn');
    assert.equal((await readDetail(page)).gear.panelHidden, true, 'the gear closes the panel again');
    await page.evaluate((key) => localStorage.removeItem(key), KEY);
  });

  await t.test('turns the prev / next previews off and on from the gear and storage', async () => {
    const KEY = 'monbooru-tweaks.detail-previews';
    const on = await readDetail(page);
    const capOn = parseFloat(on.media.inlineVar);
    await page.click('.detail-topbar .mtm-settings-btn');
    await page.click('.detail-topbar input[data-tweak="detailPreviews"]');
    await page.waitForFunction(() => !document.querySelector('.mtm-detail-previews'), null, { timeout: 5000 });
    const off = await readDetail(page);
    assert.equal(off.previews.count, 0, 'switching Prev / next previews off removes the page previews');
    assert.equal(off.previews.total, 0);
    assert.equal(off.gear.previewsChecked, false, 'the switch shows off');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '0', 'the off state is saved under the fallback key');
    const capOff = parseFloat(off.media.inlineVar);
    assert.ok(Math.abs(capOff - capOn) <= 1, 'the previews overlay the picture, so turning them off leaves the picture cap alone (' + capOn + 'px -> ' + capOff + 'px)');
    assert.ok(Math.abs(off.media.gapBelow - off.media.gapAbove) <= 1.5, 'with previews off the picture has equal space above and below again (' + off.media.gapBelow.toFixed(1) + ' / ' + off.media.gapAbove.toFixed(1) + ')');

    await page.click('.detail-topbar input[data-tweak="detailPreviews"]');
    await page.waitForFunction(() => {
      const nav = document.querySelector('.mtm-detail-previews');
      return !!(nav && nav.querySelectorAll('.mtm-preview').length === 2);
    }, null, { timeout: 5000 });
    const again = await readDetail(page);
    assert.equal(again.gear.previewsChecked, true, 'the switch shows on again');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '1');
    assert.equal(again.media.inlineVar, capOn + 'px', 'the picture cap comes back when the previews return');
    assert.equal(again.previews.prev.src, '/thumbnails/testgallery/2.jpg');
    assert.equal(again.previews.next.src, '/thumbnails/testgallery/3.jpg');
    await page.click('.detail-topbar .mtm-settings-btn');
    assert.equal((await readDetail(page)).gear.panelHidden, true, 'the panel is closed for the live checks');

    // Live changes from the popup or the gear in another tab arrive as
    // monbooru-tweaks:changed events.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailPreviews: false } })));
    await page.waitForFunction(() => !document.querySelector('.mtm-detail-previews'), null, { timeout: 5000 });
    const eventOff = await readDetail(page);
    assert.equal(eventOff.media.inlineVar, capOff + 'px', 'a live off event leaves the picture at the same cap');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '1', 'a direct event leaves the saved fallback key alone');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailPreviews: true } })));
    await page.waitForFunction(() => !!document.querySelector('.mtm-detail-previews .mtm-preview'), null, { timeout: 5000 });
    assert.equal((await readDetail(page)).media.inlineVar, capOn + 'px', 'a live on event brings the previews back at the same cap');

    // Storage events (another tab writing the fallback key) work the same.
    const storePreviews = (value) => page.evaluate((value) => {
      if (value === null) localStorage.removeItem('monbooru-tweaks.detail-previews');
      else localStorage.setItem('monbooru-tweaks.detail-previews', value);
      try {
        window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.detail-previews', newValue: value }));
      } catch (e) {
        window.dispatchEvent(new Event('storage'));
      }
    }, value);
    await storePreviews('0');
    await page.waitForFunction(() => !document.querySelector('.mtm-detail-previews'), null, { timeout: 5000 });
    assert.equal(parseFloat((await readDetail(page)).media.inlineVar), capOff, 'a storage event with 0 removes the previews and keeps the picture cap');
    await storePreviews(null);
    await page.waitForFunction(() => !!document.querySelector('.mtm-detail-previews .mtm-preview'), null, { timeout: 5000 });
    const cleared = await readDetail(page);
    assert.equal(cleared.previews.count, 1, 'clearing the fallback key turns the previews back on');
    assert.equal(cleared.media.inlineVar, capOff + 'px', 'the picture cap stays the same when they return');
  });

  await t.test('draws the previews in the top corners without a top-corner switch', async () => {
    const PREVIEWS_KEY = 'monbooru-tweaks.detail-previews';
    const SIZE_KEY = 'monbooru-tweaks.preview-size';
    const LEGACY_KEY = 'monbooru-tweaks.previews-top';
    const before = await readDetail(page);
    const capOverlay = parseFloat(before.media.inlineVar);
    assert.equal(before.previews.count, 1, 'the page previews are shown');
    assert.equal(before.previews.mediaOverlay, true, 'the media wrapper is marked as the overlay parent from the start');
    assert.equal(before.previews.mediaPosition, 'relative', 'the wrapper is the positioning context for the overlay');
    assert.equal(before.previews.computedPosition, 'absolute', 'the previews are always out of the flow, laid over the picture');
    assert.ok(['flex-start', 'flow-start', 'start'].includes(before.previews.computedAlignItems), 'the previews always align to their top edge');
    assert.ok(before.previews.navRect.top < before.previews.frameRect.bottom && before.previews.navRect.bottom > before.previews.frameRect.top, 'the previews overlap the picture vertically');
    assert.ok(Math.abs(before.previews.prev.rect.top - (before.mediaRect.top + 10)) <= 1.5, 'the Previous preview sits 10px below the top of the picture area');
    assert.ok(Math.abs(before.previews.prev.rect.left - (before.mediaRect.left + 12)) <= 1.5, 'the Previous preview sits 12px in from the left edge');
    assert.ok(Math.abs(before.previews.next.rect.right - (before.mediaRect.right - 12)) <= 1.5, 'the Next preview sits 12px in from the right edge');
    assert.ok(Math.abs(before.media.gapBelow - before.media.gapAbove) <= 1.5, 'the full-height picture has equal space above and below (' + before.media.gapAbove.toFixed(1) + ' / ' + before.media.gapBelow.toFixed(1) + ')');
    assert.equal(before.previews.prev.tag, 'A', 'the overlay previews are still links');
    assert.equal(before.previews.next.tag, 'A');
    assert.equal(before.previews.prev.href, '/images/2?back_q=cats', 'the Previous link is unchanged');
    assert.equal(before.previews.next.href, '/images/3?back_q=cats', 'the Next link is unchanged');
    assert.equal(before.previews.prev.title, 'Previous image');
    assert.equal(before.previews.next.title, 'Next image');
    assert.equal(before.previews.prev.label, '\u2190 Previous', 'the Previous label is unchanged');
    assert.equal(before.previews.next.label, 'Next \u2192', 'the Next label is unchanged');
    assert.equal(before.previews.prev.src, '/thumbnails/testgallery/2.jpg');
    assert.equal(before.previews.next.src, '/thumbnails/testgallery/3.jpg');
    assert.deepEqual(before.previews.order, ['prev', 'next'], 'Previous still comes before Next');

    // There is no top-corner switch: the gear only has the five switches.
    await page.click('.detail-topbar .mtm-settings-btn');
    const opened = await readDetail(page);
    assert.equal(opened.gear.panelHidden, false, 'the gear opens the panel');
    assert.equal(opened.gear.previewsTopControls, 0, 'the panel has no Previews at the top switch');
    assert.equal(await page.locator('.detail-topbar input[data-tweak="previewsTop"]').count(), 0, 'the toolbar has no top-corner checkbox');
    assert.deepEqual(opened.gear.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the panel lists the five switches');

    // Preview size still works from the open panel, without changing the cap:
    // the overlay previews only grow over the picture.
    const dragSize = (value) => page.evaluate((v) => {
      const input = document.querySelector('.detail-topbar input[data-preview-size]');
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const waitSize = (size) => page.waitForFunction((want) => {
      const nav = document.querySelector('.mtm-detail-previews');
      const shot = nav ? nav.querySelector('.mtm-preview-shot') : null;
      return !!(nav && getComputedStyle(nav).position === 'absolute'
        && nav.style.getPropertyValue('--mtm-preview-size') === want + 'px'
        && shot && Math.abs(shot.getBoundingClientRect().width - want) <= 0.6);
    }, size, { timeout: 5000 });

    await dragSize(160);
    await waitSize(160);
    const bigger = await readDetail(page);
    const shot160 = bigger.previews.prev.shotRect;
    assert.equal(bigger.gear.panelHidden, false, 'the panel stays open while sizing the previews');
    assert.ok(Math.abs(shot160.width - 160) <= 0.5 && Math.abs(shot160.height - 160) <= 0.5, 'the overlay thumbnails follow the slider to 160px (' + shot160.width.toFixed(1) + ' x ' + shot160.height.toFixed(1) + ')');
    assert.ok(Math.abs(bigger.previews.next.shotRect.width - 160) <= 0.5, 'the Next thumbnail becomes 160px too');
    assert.equal(bigger.gear.previewSize.output, '160px', 'the Preview size readout follows the slider');
    assert.ok(Math.abs(parseFloat(bigger.media.inlineVar) - capOverlay) <= 1, 'the picture keeps its full-height cap while only the overlay previews grow (' + bigger.media.inlineVar + ' vs ' + capOverlay + 'px)');
    assert.ok(Math.abs(bigger.media.gapBelow - bigger.media.gapAbove) <= 1.5, 'the space above and below the picture stays equal at 160px (' + bigger.media.gapAbove.toFixed(1) + ' / ' + bigger.media.gapBelow.toFixed(1) + ')');
    assert.ok(Math.abs(bigger.previews.prev.rect.left - (bigger.mediaRect.left + 12)) <= 1.5, 'the larger Previous preview stays inset 12px from the left');
    assert.ok(Math.abs(bigger.previews.next.rect.right - (bigger.mediaRect.right - 12)) <= 1.5, 'the larger Next preview stays inset 12px from the right');
    assert.ok(Math.abs(bigger.previews.prev.rect.top - (bigger.mediaRect.top + 10)) <= 1.5, 'the larger previews still start 10px from the top');

    await dragSize(120);
    await waitSize(120);
    const backSize = await readDetail(page);
    assert.ok(Math.abs(backSize.previews.prev.shotRect.width - 120) <= 0.5, 'back at 120px the overlay thumbnails return to the default size');
    assert.ok(Math.abs(parseFloat(backSize.media.inlineVar) - capOverlay) <= 1, 'the picture cap is still the full-height cap (' + backSize.media.inlineVar + ')');

    // Turning Prev / next previews off removes the overlay and its marker;
    // turning it on again brings the top-corner overlay back at the same cap.
    await page.click('.detail-topbar input[data-tweak="detailPreviews"]');
    await page.waitForFunction(() => {
      const media = document.querySelector('.detail-media');
      return !document.querySelector('.mtm-detail-previews') && media && !media.classList.contains('mtm-previews-overlay');
    }, null, { timeout: 5000 });
    const none = await readDetail(page);
    assert.equal(none.previews.count, 0, 'switching Prev / next previews off removes the overlay nav');
    assert.equal(none.previews.total, 0, 'no previews nav is left anywhere');
    assert.equal(none.previews.mediaOverlay, false, 'the overlay marker is removed together with the nav');
    assert.equal(none.gear.previewsChecked, false, 'the Prev / next previews switch shows off');
    const capNone = parseFloat(none.media.inlineVar);
    assert.ok(Math.abs(capNone - capOverlay) <= 1, 'with the overlay previews off the picture keeps the same full-height cap (' + none.media.inlineVar + ' vs ' + capOverlay + 'px)');
    assert.ok(Math.abs(none.media.gapBelow - none.media.gapAbove) <= 1.5, 'the picture still has equal space above and below with previews off');

    await page.click('.detail-topbar input[data-tweak="detailPreviews"]');
    await page.waitForFunction(() => {
      const nav = document.querySelector('.mtm-detail-previews');
      const media = document.querySelector('.detail-media');
      return !!(nav && getComputedStyle(nav).position === 'absolute' && media && media.classList.contains('mtm-previews-overlay') && nav.querySelectorAll('.mtm-preview').length === 2);
    }, null, { timeout: 5000 });
    const restored = await readDetail(page);
    assert.equal(restored.gear.previewsChecked, true, 'the Prev / next previews switch shows on again');
    assert.equal(restored.previews.mediaOverlay, true, 'the overlay marker comes back with the previews');
    assert.equal(restored.previews.computedPosition, 'absolute', 'the restored previews are laid over the picture again');
    assert.ok(Math.abs(parseFloat(restored.media.inlineVar) - capOverlay) <= 1, 'returning with the overlay keeps the full-height cap (' + restored.media.inlineVar + ' vs ' + capOverlay + 'px)');
    assert.ok(Math.abs(restored.media.gapBelow - restored.media.gapAbove) <= 1.5, 'the spaces above and below the picture are still equal');
    assert.equal(restored.previews.prev.href, '/images/2?back_q=cats', 'the restored previews keep the Previous link');
    assert.equal(restored.previews.next.href, '/images/3?back_q=cats', 'the restored previews keep the Next link');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), LEGACY_KEY), null, 'no top-corner preference is written to storage');
    await page.keyboard.press('Escape');
    assert.equal((await readDetail(page)).gear.panelHidden, true, 'Escape closes the panel for the live checks');

    // A legacy top-corner key, or a live event for the removed toggle, does
    // nothing: the previews stay in the top corners either way.
    const storeLegacy = (value) => page.evaluate((value) => {
      if (value === null) localStorage.removeItem('monbooru-tweaks.previews-top');
      else localStorage.setItem('monbooru-tweaks.previews-top', value);
      try {
        window.dispatchEvent(new StorageEvent('storage', { key: 'monbooru-tweaks.previews-top', newValue: value }));
      } catch (e) {
        window.dispatchEvent(new Event('storage'));
      }
    }, value);
    await storeLegacy('0');
    await page.waitForTimeout(150);
    let legacy = await readDetail(page);
    assert.equal(legacy.previews.mediaOverlay, true, 'a legacy top-corner key set to 0 does not move the previews under the picture');
    assert.equal(legacy.previews.computedPosition, 'absolute', 'the previews stay laid over the picture after a legacy storage event');
    assert.ok(Math.abs(parseFloat(legacy.media.inlineVar) - capOverlay) <= 1, 'the picture keeps its full-height cap after a legacy storage event');
    await storeLegacy(null);
    await page.waitForTimeout(120);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { previewsTop: false } })));
    await page.waitForTimeout(150);
    legacy = await readDetail(page);
    assert.equal(legacy.previews.mediaOverlay, true, 'a live event for the removed top-corner toggle leaves the overlay in place');
    assert.equal(legacy.previews.computedPosition, 'absolute', 'the previews stay out of the flow after the removed event');
    assert.ok(Math.abs(parseFloat(legacy.media.inlineVar) - capOverlay) <= 1, 'the picture cap is unchanged by the removed event');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), LEGACY_KEY), null, 'the legacy key stays cleared');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), PREVIEWS_KEY), '1', 'the previews stayed saved as on after the off / on toggle');
    await page.evaluate((keys) => { for (const key of keys) localStorage.removeItem(key); }, [LEGACY_KEY, PREVIEWS_KEY, SIZE_KEY]);
  });

  await t.test('shows the previews over the full-screen viewer and prefetches ahead', async () => {
    const PREFETCH_KEY = 'monbooru-tweaks.prefetch-count';
    // Earlier subtests reloaded the image page several times, so the logs
    // hold one walk request and one default prefetch window per load. The
    // unique ids and request counts below are compared against snapshots.
    const uniqueViews = () => Array.from(new Set(fixture.requests.views)).sort((a, b) => a - b);
    // What the last image-page load asked for: the walk (one POST) and the
    // default two-image prefetch window.
    const walkCount = fixture.requests.slideshow.length;
    const walk = await until(() => fixture.requests.slideshow[walkCount - 1], 'the walk request');
    const walkAgain = fixture.requests.slideshow.filter((r) => r.params.q === 'cats' && r.params.start === '1' && r.params._csrf === 'test-csrf');
    assert.equal(walkAgain.length, walkCount, 'every walk request is for this search from image 1 with the CSRF token');
    assert.equal(walk.params.scope, 'search');
    assert.equal(walk.params.q, 'cats', 'the walk keeps the search query');
    assert.equal(walk.params.sort, 'newest');
    assert.equal(walk.params.order, 'desc');
    assert.equal(walk.params.seed, '');
    assert.equal(walk.params.next, '3');
    assert.equal(walk.params.start, '1', 'the walk starts at the image on the page');
    assert.equal(walk.params._csrf, 'test-csrf');
    assert.equal(walk.headers['x-csrf-token'], 'test-csrf', 'the walk request carries the CSRF token');
    assert.equal(walk.headers['x-test-gallery'], 'testgallery', 'the walk request carries the gallery header');
    assert.match(walk.headers['content-type'], /application\/x-www-form-urlencoded/);
    await until(() => uniqueViews().includes(4), 'the two default prefetched images');
    assert.deepEqual(uniqueViews(), [3, 4], 'at the default of 2 only the next two non-video images (3 and 4) are prefetched; video 5 is skipped');
    let viewCount = fixture.requests.views.length;

    // Clicking the picture opens Monbooru's full-screen viewer on image 1.
    await page.click('.detail-media .detail-img');
    await page.waitForFunction(() => {
      const dlg = document.getElementById('viewer-dialog');
      const overlay = dlg ? dlg.querySelector(':scope > .mtm-viewer-previews') : null;
      const pos = dlg ? dlg.querySelector('#viewer-position') : null;
      const thumbs = overlay ? Array.from(overlay.querySelectorAll('.mtm-preview-thumb')) : [];
      return !!(dlg && dlg.open && overlay && pos && pos.textContent === '2 / 6'
        && thumbs.length === 2 && thumbs.every((img) => img.complete && img.naturalWidth > 0));
    }, null, { timeout: 5000 });
    const open = await readDetail(page);
    assert.equal(open.viewer.open, true, 'the viewer dialog is open');
    assert.equal(open.viewer.position, '2 / 6', 'the viewer shows image 1, the second entry of the walk');
    assert.equal(open.viewer.openHref, '/images/1/file');
    assert.deepEqual(open.viewer.shows, [1]);
    assert.equal(open.viewer.overlayCount, 1, 'one previews overlay is added to the viewer dialog');
    assert.equal(open.viewer.inDialog, true, 'the overlay is a direct child of the viewer dialog');
    assert.equal(open.viewer.inStage, false, 'the overlay is outside the viewer stage so its clicks stay its own');
    assert.equal(open.viewer.isLast, true, 'the overlay is the dialog\'s last child');
    assert.deepEqual(open.viewer.order, ['prev', 'next'], 'Previous comes before Next');
    assert.equal(open.viewer.sizeVar, '120px', 'the overlay starts at the 120px preview size');
    assert.equal(open.viewer.top, '', 'the viewer overlay needs no inline top offset; the stylesheet places it');
    assert.equal(open.viewer.computedTop, '12px', 'the overlay sits 12px below the top of the viewer');
    assert.ok(['flex-start', 'flow-start', 'start'].includes(open.viewer.alignItems), 'the viewer previews align to the top edge (' + open.viewer.alignItems + ')');
    assert.equal(open.viewer.bottom, '', 'the overlay no longer sets an inline bottom offset above the viewer bar');
    assert.ok(Math.abs(open.viewer.overlayRect.top - (open.viewer.dialogRect.top + 12)) <= 1, 'the overlay starts near the top of the viewer dialog (' + open.viewer.overlayRect.top.toFixed(1) + 'px from the top)');
    assert.ok(open.viewer.overlayRect.top >= open.viewer.dialogRect.top - 0.5 && open.viewer.overlayRect.bottom <= open.viewer.barRect.top + 0.5, 'the overlay hangs from the top and ends above the viewer bar');
    assert.ok(open.viewer.overlayRect.left >= -0.5 && open.viewer.overlayRect.right <= 1440 + 0.5, 'the overlay stays inside the viewer');
    const vPrev = open.viewer.prev;
    const vNext = open.viewer.next;
    assert.equal(vPrev.tag, 'BUTTON', 'the viewer previews are buttons');
    assert.equal(vNext.tag, 'BUTTON');
    assert.equal(vPrev.type, 'button');
    assert.equal(vNext.type, 'button');
    assert.equal(vPrev.title, 'Previous image');
    assert.equal(vNext.title, 'Next image');
    assert.equal(vPrev.label, '\u2190 Previous');
    assert.equal(vNext.label, 'Next \u2192');
    assert.equal(vPrev.src, '/thumbnails/testgallery/2.jpg', 'the viewer\'s Previous preview is image 2, the entry before image 1 in the walk');
    assert.equal(vNext.src, '/thumbnails/testgallery/5.jpg', 'the viewer\'s Next preview is image 5, the entry after image 1 in the walk');
    assert.equal(vPrev.loaded, true, 'the viewer Previous thumbnail has loaded');
    assert.equal(vNext.loaded, true, 'the viewer Next thumbnail has loaded');
    assert.ok(Math.abs(vPrev.shotRect.width - 120) <= 0.5 && Math.abs(vPrev.shotRect.height - 120) <= 0.5, 'the viewer thumbnails are 120px squares (' + vPrev.shotRect.width.toFixed(1) + ' x ' + vPrev.shotRect.height.toFixed(1) + ')');
    assert.ok(vNext.shotRect.left >= vPrev.shotRect.right + 8, 'the viewer previews sit in opposite top corners (' + (vNext.shotRect.left - vPrev.shotRect.right).toFixed(1) + 'px apart)');
    assert.ok(vPrev.rect.left <= vNext.rect.left && vNext.rect.right <= 1440 + 0.5);
    assert.ok(Math.abs(vPrev.rect.left - (open.viewer.dialogRect.left + 12)) <= 1.5, 'the Previous preview sits in the top-left corner (' + vPrev.rect.left.toFixed(1) + 'px from the left)');
    assert.ok(Math.abs(vNext.rect.right - (open.viewer.dialogRect.right - 12)) <= 1.5, 'the Next preview sits in the top-right corner (' + (open.viewer.dialogRect.right - vNext.rect.right).toFixed(1) + 'px from the right)');
    assert.ok(Math.abs(vPrev.rect.top - (open.viewer.dialogRect.top + 12)) <= 1.5 && Math.abs(vNext.rect.top - vPrev.rect.top) <= 0.5, 'both previews start at the top edge (' + vPrev.rect.top.toFixed(1) + ' / ' + vNext.rect.top.toFixed(1) + 'px from the top)');
    assert.ok(vPrev.rect.bottom < open.viewer.barRect.top, 'the previews sit over the viewer stage, well above the bottom bar');
    assert.equal(fixture.requests.slideshow.length, walkCount + 1, 'opening the viewer adds only the viewer\'s own slideshow request, not another walk');
    assert.equal(fixture.requests.views.length, viewCount, 'opening the viewer fetches no extra prefetch image');

    // Clicking the Next preview presses the viewer's own Next button.
    await page.click('.mtm-viewer-previews [data-mtm-preview="next"]');
    await page.waitForFunction(() => {
      const dlg = document.getElementById('viewer-dialog');
      const pos = dlg ? dlg.querySelector('#viewer-position') : null;
      const overlay = dlg ? dlg.querySelector(':scope > .mtm-viewer-previews') : null;
      const prev = overlay ? overlay.querySelector('[data-mtm-preview="prev"] .mtm-preview-thumb') : null;
      const next = overlay ? overlay.querySelector('[data-mtm-preview="next"] .mtm-preview-thumb') : null;
      return !!(pos && pos.textContent === '3 / 6' && prev && prev.getAttribute('src') === '/thumbnails/testgallery/1.jpg'
        && next && next.getAttribute('src') === '/thumbnails/testgallery/3.jpg');
    }, null, { timeout: 5000 });
    const nextStep = await readDetail(page);
    assert.deepEqual(nextStep.viewer.actions, ['next'], 'the preview click went through the viewer\'s Next control');
    assert.equal(nextStep.viewer.open, true, 'the viewer stays open');
    assert.equal(nextStep.viewer.position, '3 / 6', 'the viewer stepped to image 5');
    assert.equal(nextStep.viewer.openHref, '/images/5/file');
    assert.deepEqual(nextStep.viewer.shows, [1, 5]);
    assert.equal(nextStep.viewer.prev.src, '/thumbnails/testgallery/1.jpg', 'after stepping, Previous shows image 1');
    assert.equal(nextStep.viewer.next.src, '/thumbnails/testgallery/3.jpg', 'after stepping, Next shows image 3');
    assert.equal(fixture.requests.views.length, viewCount, 'at image 5 the prefetch window (3 and 4) is unchanged, so nothing new is fetched');

    // With the viewer open, the preview size setting sizes the overlay too.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { previewSize: 160 } })));
    await page.waitForFunction(() => {
      const overlay = document.querySelector('#viewer-dialog > .mtm-viewer-previews');
      const shot = overlay ? overlay.querySelector('.mtm-preview-shot') : null;
      return !!(overlay && overlay.style.getPropertyValue('--mtm-preview-size') === '160px'
        && shot && Math.abs(shot.getBoundingClientRect().width - 160) <= 0.6);
    }, null, { timeout: 5000 });
    const resized = await readDetail(page);
    assert.ok(Math.abs(resized.viewer.prev.shotRect.width - 160) <= 0.5 && Math.abs(resized.viewer.next.shotRect.width - 160) <= 0.5, 'the viewer previews follow the 160px preview size (' + resized.viewer.prev.shotRect.width.toFixed(1) + 'px)');
    assert.ok(Math.abs(resized.viewer.overlayRect.top - (resized.viewer.dialogRect.top + 12)) <= 1, 'the larger viewer previews still hang from the top');
    assert.ok(resized.viewer.overlayRect.bottom <= resized.viewer.barRect.top + 0.5, 'the larger viewer previews still end above the viewer bar');

    // Step on to image 3: the prefetch window becomes 4 and 6, so only 6 is
    // fetched; 4 is already loaded and is not requested a second time.
    await page.click('.mtm-viewer-previews [data-mtm-preview="next"]');
    await page.waitForFunction(() => {
      const dlg = document.getElementById('viewer-dialog');
      const pos = dlg ? dlg.querySelector('#viewer-position') : null;
      const overlay = dlg ? dlg.querySelector(':scope > .mtm-viewer-previews') : null;
      const prev = overlay ? overlay.querySelector('[data-mtm-preview="prev"] .mtm-preview-thumb') : null;
      const next = overlay ? overlay.querySelector('[data-mtm-preview="next"] .mtm-preview-thumb') : null;
      return !!(pos && pos.textContent === '4 / 6' && prev && prev.getAttribute('src') === '/thumbnails/testgallery/5.jpg'
        && next && next.getAttribute('src') === '/thumbnails/testgallery/4.jpg');
    }, null, { timeout: 5000 });
    const third = await readDetail(page);
    assert.deepEqual(third.viewer.actions, ['next', 'next']);
    assert.equal(third.viewer.position, '4 / 6', 'the viewer stepped on to image 3');
    assert.equal(third.viewer.prev.src, '/thumbnails/testgallery/5.jpg', 'at image 3 Previous shows image 5');
    assert.equal(third.viewer.next.src, '/thumbnails/testgallery/4.jpg', 'at image 3 Next shows image 4');
    await until(() => fixture.requests.views.length > viewCount, 'the newly entering prefetched image 6');
    // Give a second, wrongly repeated request for 4 a chance to show up.
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.deepEqual(uniqueViews(), [3, 4, 6], 'image 6 enters the prefetch window (4, 6), which skips the video 5');
    assert.equal(fixture.requests.views.length, viewCount + 1, 'only image 6 is fetched; image 4 is reused and not requested again');
    assert.equal(fixture.requests.views[fixture.requests.views.length - 1], 6, 'the new request is for image 6');
    viewCount += 1;

    // The toggle also hides and shows the overlay while the viewer is open.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailPreviews: false } })));
    await page.waitForFunction(() => !document.querySelector('#viewer-dialog > .mtm-viewer-previews'), null, { timeout: 5000 });
    const hidden = await readDetail(page);
    assert.equal(hidden.viewer.overlayCount, 0, 'turning Prev / next previews off removes the viewer overlay');
    assert.equal(hidden.viewer.open, true, 'the viewer stays open');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailPreviews: true } })));
    await page.waitForFunction(() => {
      const overlay = document.querySelector('#viewer-dialog > .mtm-viewer-previews');
      return !!(overlay && overlay.querySelectorAll('.mtm-preview').length === 2);
    }, null, { timeout: 5000 });
    const shown = await readDetail(page);
    assert.equal(shown.viewer.overlayCount, 1, 'turning it on brings the viewer overlay back');
    assert.equal(shown.viewer.prev.src, '/thumbnails/testgallery/5.jpg');
    assert.equal(shown.viewer.next.src, '/thumbnails/testgallery/4.jpg');

    // With the previews toggle back on, the Prefetch slider sets the window:
    // 4 means the next four non-video images. At image 3 those are 4 and 6
    // (image 5 is a video), so the window does not grow here. Stepping back
    // to image 1 would ask for 3, 4 and 6 - all already loaded.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { previewSize: 120 } })));
    await page.waitForFunction(() => {
      const overlay = document.querySelector('#viewer-dialog > .mtm-viewer-previews');
      return !!(overlay && overlay.style.getPropertyValue('--mtm-preview-size') === '120px');
    }, null, { timeout: 5000 });

    // Closing the viewer removes the overlay and returns the prefetch window
    // to the image the page shows.
    await page.evaluate(() => document.getElementById('viewer-dialog').close());
    await page.waitForFunction(() => {
      const dlg = document.getElementById('viewer-dialog');
      return !!(dlg && !dlg.open && !dlg.querySelector('.mtm-viewer-previews'));
    }, null, { timeout: 5000 });
    const closed = await readDetail(page);
    assert.equal(closed.viewer.overlayCount, 0, 'closing the viewer removes the overlay');
    assert.equal(closed.viewer.open, false);
  });

  await t.test('prefetches as many upcoming images as the Prefetch slider asks for', async () => {
    const KEY = 'monbooru-tweaks.prefetch-count';
    const allViews = () => fixture.requests.views;
    const viewCount = () => allViews().length;

    // Image 2's page has a walk of its own: [7, 8, 5, 9, 10, 11, 12, 13, 14,
    // 15], starting at image 8 (the second entry) in another search, with 5
    // a video. None of 9-15 have been requested before, so every new fetch
    // shows up as a fresh request.
    const walked = fixture.requests.slideshow.length;
    await page.goto(fixture.url + 'images/2', { waitUntil: 'load' });
    await waitForDetail(page);
    const ownWalk = await until(() => fixture.requests.slideshow.slice(walked).find((r) => r.params.start === '8'), 'the walk of image 2');
    assert.equal(ownWalk.params.q, 'dogs', 'the image page walks its own search');
    assert.equal(ownWalk.params.sort, 'oldest');
    assert.equal(ownWalk.params.order, 'asc');
    assert.equal(ownWalk.params.next, '9');
    assert.equal(ownWalk.params._csrf, 'test-csrf');
    await until(() => allViews().includes(9) && allViews().includes(10), 'the default two-image prefetch window on image 2');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const before = viewCount();
    assert.deepEqual(allViews().slice(before - 2), [9, 10], 'the default of 2 prefetches 9 and 10, the next two non-video images after 8 (video 5 is skipped)');
    assert.equal(allViews().filter((id) => id === 11 || id === 12).length, 0, 'nothing beyond the two-image window is fetched');

    await page.click('.detail-topbar .mtm-settings-btn');
    const opened = await readDetail(page);
    assert.equal(opened.gear.prefetch.value, '2', 'the Prefetch slider starts at 2 images');
    assert.equal(opened.gear.prefetch.output, '2 images');
    assert.equal(opened.gear.prefetch.min, '0');
    assert.equal(opened.gear.prefetch.max, '10');
    const dragPrefetch = (value) => page.evaluate((v) => {
      const input = document.querySelector('.detail-topbar input[data-prefetch-count]');
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const sendPrefetch = (value) => page.evaluate((v) => {
      window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { prefetchCount: v } }));
    }, value);
    const waitReadout = (text) => page.waitForFunction((want) => {
      const panel = document.querySelector('.detail-topbar .mtm-settings-panel');
      const out = panel ? panel.querySelector('[data-prefetch-count-value]') : null;
      return !!(out && out.textContent === want);
    }, text, { timeout: 5000 });

    // A prefetch count of 4 asks for the next four non-video images after 8:
    // 9, 10, 11 and 12. 9 and 10 are reused from the old window, so only 11
    // and 12 are requested.
    await dragPrefetch(4);
    await waitReadout('4 images');
    const four = await readDetail(page);
    assert.equal(four.gear.prefetch.value, '4');
    assert.equal(four.gear.prefetch.output, '4 images', 'the readout is plural for more than one image');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '4', 'the prefetch count is saved under its fallback key');
    await until(() => viewCount() >= before + 2, 'the prefetch window to reach images 11 and 12');
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.deepEqual(allViews().slice(before), [11, 12], 'a prefetch count of 4 only fetches the two images that entered the window (11 and 12); 9 and 10 are reused');

    // 1 image: the readout is singular, and no new image enters the window.
    await dragPrefetch(1);
    await waitReadout('1 image');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const one = await readDetail(page);
    assert.equal(one.gear.prefetch.value, '1');
    assert.equal(one.gear.prefetch.output, '1 image', 'the readout is singular for one image');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '1');
    assert.equal(viewCount(), before + 2, 'shrinking the window fetches nothing new');

    // 0 turns prefetching off.
    await dragPrefetch(0);
    await waitReadout('Off');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const off = await readDetail(page);
    assert.equal(off.gear.prefetch.value, '0');
    assert.equal(off.gear.prefetch.output, 'Off', 'the readout says Off at 0');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '0');
    assert.equal(viewCount(), before + 2, 'with prefetch off nothing more is fetched');

    // Values from elsewhere are clamped to 0-10 and do not rewrite the key.
    // 99 clamps to 10: now that prefetch is on again, the next ten non-video
    // images after 8 are fetched - 9, 10, 11, 12, 13, 14 and 15 (the walk
    // ends there), skipping the video 5.
    await sendPrefetch(99);
    await waitReadout('10 images');
    await until(() => allViews().includes(15), 'the ten-image window to reach image 15');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const high = await readDetail(page);
    assert.equal(high.gear.prefetch.value, '10', 'a value above 10 is clamped to 10');
    assert.equal(high.gear.prefetch.output, '10 images');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '0', 'a clamped high value arriving from elsewhere does not rewrite the saved prefetch count');
    const turnedOn = allViews().slice(before + 2);
    assert.ok(turnedOn.every((id) => id >= 9 && id <= 15), 'turning prefetch back on only fetches images from the window after 8 (9 to 15): ' + JSON.stringify(turnedOn));
    assert.deepEqual(turnedOn.filter((id) => id > 12), [13, 14, 15], 'the three images that had never been fetched before (13, 14 and 15) are requested in walk order');
    assert.equal(allViews().filter((id) => id === 5).length, 0, 'the video 5 is never prefetched');
    const afterOn = viewCount();
    await sendPrefetch(-3);
    await waitReadout('Off');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const low = await readDetail(page);
    assert.equal(low.gear.prefetch.value, '0', 'a value below 0 is clamped to 0');
    assert.equal(low.gear.prefetch.output, 'Off');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '0', 'a clamped low value arriving from elsewhere does not rewrite the saved prefetch count');
    assert.equal(viewCount(), afterOn, 'turning prefetch off again stops fetching');

    // Back to the default 2: 9 and 10 are reused from the bigger window, so
    // nothing is fetched.
    await dragPrefetch(2);
    await waitReadout('2 images');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const back = await readDetail(page);
    assert.equal(back.gear.prefetch.value, '2');
    assert.equal(back.gear.prefetch.output, '2 images');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), '2');
    assert.equal(viewCount(), afterOn, 'returning to the default fetches nothing new');
    await page.click('.detail-topbar .mtm-settings-btn');
    assert.equal((await readDetail(page)).gear.panelHidden, true, 'the panel is closed again');
    await page.evaluate((key) => localStorage.removeItem(key), KEY);

    // Back to image 1 for the tests that follow.
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
  });

  await t.test('opens the folder when the Metadata folder link is clicked', async () => {
    // The Folder row is one of Tweaks' rows, so it starts switched off;
    // turn it on from the gear panel before clicking it.
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-gear'), null, { timeout: 5000 });
    await page.click('.mtm-meta-gear');
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="folder"]');
    await page.waitForFunction(() => {
      const row = document.querySelector('tr.mtm-detail-folder-row');
      return !!(row && !row.classList.contains('mtm-meta-hidden') && getComputedStyle(row).display !== 'none');
    }, null, { timeout: 5000 });
    await page.keyboard.press('Escape');
    await clearMetaPrefs(page);
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/' && url.searchParams.has('q')),
      page.click('.mtm-detail-folder-link')
    ]);
    await page.waitForSelector('#folder-query');
    assert.equal(await page.locator('#folder-query').textContent(), 'folder:"cats/2024 Summer"', 'the gallery opens with the exact folder query');
  });

  await t.test('shows the gallery root as / and links to the root folder search', async () => {
    await page.goto(fixture.url + 'images/root', { waitUntil: 'load' });
    await waitForDetail(page);
    const m = await readDetail(page);
    assert.ok(m.folderRow, 'root-level images still get a Folder row');
    assert.equal(m.folderRow.text, '/', 'the root folder is shown as /');
    assert.equal(m.folderRow.q, 'folder:', 'the root link uses the root folder search');
    assert.equal(m.folderRow.previousTh, 'Path');
    assert.equal(m.inside.commentary, true, 'controls are still moved for a root-level image');

    // If the rename / move dialog's folder attribute is updated in place,
    // the Folder row follows it and escapes quotes and backslashes like
    // Monbooru's own search.QuoteValue.
    await page.evaluate(() => {
      document.getElementById('place-image-dialog').setAttribute('data-current-folder', 'cats/Kittens "A"\\B');
    });
    await page.waitForFunction(() => {
      const link = document.querySelector('.mtm-detail-folder-link');
      return !!(link && link.textContent === 'cats/Kittens "A"\\B');
    }, null, { timeout: 5000 });
    const updated = await readDetail(page);
    assert.equal(updated.folderRowCount, 1, 'updating the folder does not add another Folder row');
    assert.equal(updated.folderRow.q, 'folder:"cats/Kittens \\"A\\"\\\\B"', 'quotes and backslashes in the folder are escaped in the query');
    assert.equal(updated.moreCount, 1, 'an in-place folder update does not disturb the relocated controls');
  });

  await t.test('lists every metadata row behind a gear and adds derived rows', async () => {
    await clearMetaPrefs(page);
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('tr[data-mtm-meta-derived="megapixels"]'), null, { timeout: 5000 });
    const m = await readDetail(page);
    assert.deepEqual(m.meta.labels, FIXTURE_CARD_LABELS, 'the card lists every field plus the derived rows in order');
    assert.deepEqual(m.meta.keys, FIXTURE_CARD_KEYS, 'each row gets a stable key');
    assert.equal(m.meta.derived['File URL'], fixture.url + 'images/1/file', 'File URL links to the original file derived from the Image ID');
    assert.deepEqual(m.meta.derivedLinks['File URL'], { href: fixture.url + 'images/1/file', target: '_blank', rel: 'noopener noreferrer' }, 'File URL is a safe link that opens in a new tab');
    assert.equal(m.meta.derived['File name'], 'pic.png', 'File name comes from Path');
    assert.equal(m.meta.derived['Orientation'], 'Landscape', 'Orientation comes from Resolution');
    assert.equal(m.meta.derived['Aspect ratio'], '1.50 : 1', 'Aspect ratio comes from Resolution');
    assert.equal(m.meta.derived['Megapixels'], '0.36 MP', 'Megapixels comes from Resolution');
    assert.equal(m.meta.rows.find((row) => row.label === 'File URL').derived, true, 'File URL is a derived row');
    // Stock Monbooru rows start on; every row Tweaks adds starts off.
    assert.deepEqual(m.meta.visibleLabels, FIXTURE_STOCK_LABELS, 'stock rows show by default and Tweaks rows start hidden');
    assert.equal(m.meta.rows.find((row) => row.label === 'Folder').hidden, true, 'the Folder row starts hidden like the other Tweaks rows');
    assert.equal(m.meta.rows.find((row) => row.label === 'File size').hidden, false, 'a stock row starts on');
    assert.equal(m.meta.ordered, false, 'no custom order is applied out of the box');
    assert.equal(m.meta.merged, false);
    assert.equal(m.meta.gearCount, 1, 'one gear is added to the Metadata card');
    assert.ok(m.meta.gear, 'the card has its own gear');
    assert.equal(m.meta.gear.inSummary, true, 'the gear lives in the card summary');
    assert.equal(m.meta.gear.isLastInSummary, true);
    // The gear must not change how Monbooru lays out the summary: its "▼ "
    // arrow is a ::before whose trailing space only survives in the stock
    // (non-flex) summary layout.
    assert.equal(m.meta.summaryDisplay, 'list-item', 'the summary keeps Monbooru\'s own marker layout so the arrow keeps its space');
    assert.equal(m.meta.gear.position, 'absolute', 'the gear is positioned inside the summary padding');
    assert.ok(parseFloat(m.meta.summaryPaddingRight) >= m.meta.gear.rect.width + 8, 'the summary keeps room for the gear beside the title (' + m.meta.summaryPaddingRight + ')');
    assert.ok(m.meta.gear.rect.right <= m.meta.summaryRect.right + 0.5 && m.meta.gear.rect.left >= m.meta.summaryRect.right - 1 - parseFloat(m.meta.summaryPaddingRight), 'the gear stays on the right side of the summary');
    assert.ok(m.meta.gear.rect.top >= m.meta.summaryRect.top - 0.5 && m.meta.gear.rect.bottom <= m.meta.summaryRect.bottom + 0.5, 'the gear sits inside the summary bar');
    assert.equal(m.meta.gear.label, 'Choose metadata fields');
    assert.equal(m.meta.gear.hasPopup, 'true');
    assert.equal(m.meta.gear.expanded, 'false');
    assert.equal(m.meta.gear.svg, true);
    assert.equal(m.meta.gear.controls, m.meta.menu.id, 'the gear points at its switch panel');
    // A reorder button sits beside the gear.
    assert.ok(m.meta.reorder, 'the card has a reorder button beside the gear');
    assert.equal(m.meta.reorderCount, 1, 'one reorder button is added');
    assert.equal(m.meta.reorder.inSummary, true, 'the reorder button lives in the summary too');
    assert.equal(m.meta.reorder.beforeGear, true, 'the reorder button sits just before the gear');
    assert.equal(m.meta.reorder.label, 'Reorder metadata fields');
    assert.equal(m.meta.reorder.title, 'Reorder metadata fields');
    assert.equal(m.meta.reorder.hasPopup, 'true');
    assert.equal(m.meta.reorder.expanded, 'false');
    assert.equal(m.meta.reorder.open, false);
    assert.equal(m.meta.reorder.controls, m.meta.menu.id, 'the reorder button points at the same panel');
    assert.equal(m.meta.reorder.svg, true);
    assert.equal(m.meta.reorder.position, 'absolute', 'the reorder button is positioned inside the summary padding');
    assert.ok(m.meta.reorder.rect.right <= m.meta.gear.rect.left + 0.5, 'the reorder button sits left of the gear');
    assert.ok(m.meta.gear.rect.left - m.meta.reorder.rect.right >= 1, 'a small gap separates the two buttons');
    assert.ok(m.meta.reorder.rect.left >= m.meta.summaryRect.left && m.meta.reorder.rect.right <= m.meta.summaryRect.right + 0.5, 'the reorder button stays inside the summary bar');
    assert.ok(m.meta.reorder.rect.top >= m.meta.summaryRect.top - 0.5 && m.meta.reorder.rect.bottom <= m.meta.summaryRect.bottom + 0.5, 'the reorder button sits vertically inside the summary bar');
    assert.ok(parseFloat(m.meta.summaryPaddingRight) >= m.meta.summaryRect.right - m.meta.reorder.rect.left - 0.5, 'the summary keeps room for both buttons beside the title (' + m.meta.summaryPaddingRight + ')');
    assert.equal(m.meta.menu.hidden, true, 'the panel starts closed');
    assert.equal(m.meta.menu.parentIsMetaCol, true, 'the panel lives in the right column, outside the clipping card');
    assert.equal(m.meta.menu.afterDetails, true, 'the panel follows the Metadata card');
    assert.equal(m.meta.menu.isLastInMetaCol, false, 'the relocated controls stay the last child of the right column');
    assert.equal(m.moreIsLast, true);
    assert.equal(m.meta.gearCount, 1, 'no duplicate gears');
    assert.equal(m.meta.menuCount, 1, 'no duplicate switch panels');

    await page.click('.mtm-meta-gear');
    const open = await readDetail(page);
    assert.equal(open.meta.detailsOpen, true, 'clicking the gear does not fold the Metadata card');
    assert.equal(open.meta.gear.expanded, 'true');
    assert.equal(open.meta.reorder.expanded, 'false', 'the reorder button stays closed while the switches are open');
    assert.equal(open.meta.menu.hidden, false);
    assert.equal(open.meta.menu.computedPosition, 'absolute');
    assert.equal(open.meta.menu.role, 'group');
    assert.equal(open.meta.menu.ariaLabel, 'Metadata fields');
    assert.equal(open.meta.menu.mode, 'fields');
    assert.equal(open.meta.menu.groupTitle, 'Show in card');
    assert.deepEqual(open.meta.menu.labels, FIXTURE_MENU_LABELS, 'stock rows come first, then the Tweaks rows in card order');
    assert.deepEqual(open.meta.menu.keys, FIXTURE_MENU_KEYS);
    assert.deepEqual(open.meta.menu.checked, FIXTURE_DEFAULT_CHECKED, 'stock rows default on and every Tweaks row defaults off');
    assert.equal(open.meta.menu.items.every((item) => item.role === 'switch' && item.type === 'checkbox'), true, 'each field has a switch');
    assert.equal(open.meta.menu.dividerCount, 1, 'one divider separates the stock rows from the Tweaks rows');
    assert.equal(open.meta.menu.divider.role, 'separator');
    assert.equal(open.meta.menu.divider.visible, true);
    assert.equal(open.meta.menu.divider.before, 'Sources', 'the divider comes after the last stock row');
    assert.equal(open.meta.menu.divider.after, 'File URL', 'the divider comes before the first Tweaks row');
    assert.ok(open.meta.menu.divider.height >= 0.5 && open.meta.menu.divider.height <= 2, 'the divider is a thin rule (' + open.meta.menu.divider.height + 'px)');
    assert.ok(open.meta.menu.rect.width > 220 && open.meta.menu.rect.width <= 248.5, 'the panel keeps the gear-panel width (' + open.meta.menu.rect.width.toFixed(1) + 'px)');
    assert.ok(open.meta.menu.rect.left >= open.metaRect.left - 0.5 && open.meta.menu.rect.right <= open.metaRect.right + 0.5, 'the panel stays inside the right column');
    assert.ok(open.meta.menu.rect.left >= -0.5 && open.meta.menu.rect.right <= open.viewportWidth + 0.5, 'the panel stays inside the viewport');
    assert.ok(open.meta.menu.rect.top >= open.meta.gear.rect.bottom, 'the panel opens below the gear');
    assert.ok(open.meta.menu.rect.bottom <= open.viewportHeight + 0.5, 'the panel fits inside the viewport height');
    assert.ok(open.meta.menu.rect.right <= open.meta.gear.rect.right + 0.5, 'the panel aligns with the gear and opens leftwards');
    assert.match(open.meta.menu.maxHeight, /^[0-9]+px$/, 'the panel height is capped by the script');
    assert.ok(open.meta.menu.scrollHeight <= open.meta.menu.clientHeight + 1, 'the desktop panel shows its whole list without scrolling');

    // Escape closes the panel and returns focus to the gear; the card stays open.
    await page.keyboard.press('Escape');
    const closed = await readDetail(page);
    assert.equal(closed.meta.menu.hidden, true, 'Escape closes the switch panel');
    assert.equal(closed.meta.gear.expanded, 'false');
    assert.equal(closed.meta.detailsOpen, true, 'the Metadata card stays open');
    assert.equal(closed.meta.focus, 'mtm-meta-gear', 'focus returns to the gear');
    assert.equal(closed.meta.menuCount, 1);
    // Clicking the gear again opens it; clicking outside closes it.
    await page.click('.mtm-meta-gear');
    assert.equal((await readDetail(page)).meta.menu.hidden, false);
    await page.click('.detail-media .detail-img');
    const outside = await readDetail(page);
    assert.equal(outside.meta.menu.hidden, true, 'a click outside closes the switch panel');
    assert.equal(outside.meta.detailsOpen, true);
  });

  await t.test('toggles metadata fields on and off and remembers the hidden ones', async () => {
    await clearMetaPrefs(page);
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-gear'), null, { timeout: 5000 });
    const readPrefs = () => page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    }, META_PREFS_KEY);
    assert.equal(await readPrefs(), null, 'a fresh profile stores nothing until a field is changed');
    assert.deepEqual((await readDetail(page)).meta.visibleLabels, FIXTURE_STOCK_LABELS, 'a fresh profile shows only the stock Monbooru rows');
    await page.click('.mtm-meta-gear');
    assert.equal((await readDetail(page)).meta.menu.hidden, false);
    assert.deepEqual((await readDetail(page)).meta.menu.checked, FIXTURE_DEFAULT_CHECKED, 'stock rows start on and Tweaks rows start off');

    // Switch File URL on: its row appears, the panel and card stay open.
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="file-url"]');
    await page.waitForFunction(() => {
      const row = document.querySelector('tr[data-mtm-meta-derived="file-url"]');
      return !!(row && !row.classList.contains('mtm-meta-hidden') && getComputedStyle(row).display !== 'none');
    }, null, { timeout: 5000 });
    const one = await readDetail(page);
    assert.equal(one.meta.menu.hidden, false, 'the panel stays open while toggling');
    assert.equal(one.meta.detailsOpen, true, 'the card stays open while toggling');
    assert.equal(one.meta.rows.find((row) => row.label === 'File URL').hidden, false);
    assert.equal(one.meta.menu.items.find((item) => item.key === 'file-url').checked, true);
    assert.deepEqual(one.meta.visibleLabels, ['Image ID', 'File URL', 'Path', 'Type', 'Resolution', 'File size', 'Sources'], 'switching File URL on shows only that extra row');
    assert.deepEqual(await readPrefs(), { hidden: ['aspect-ratio', 'file-name', 'folder', 'megapixels', 'orientation'], order: [] }, 'the remaining Tweaks rows stay saved as hidden');

    // Switch Folder on and File size and Sources off.
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="folder"]');
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="file-size"]');
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="sources"]');
    await page.waitForFunction(() => document.querySelector('input[data-mtm-meta-field="sources"]').checked === false, null, { timeout: 5000 });
    const several = await readDetail(page);
    assert.deepEqual(several.meta.visibleLabels, ['Image ID', 'File URL', 'Path', 'Folder', 'Type', 'Resolution'], 'each field toggles on its own');
    assert.equal(several.meta.rows.find((row) => row.label === 'File size').display, 'none', 'a hidden row takes no space');
    assert.equal(several.meta.derived['File name'], 'pic.png', 'File name still has its value while its switch is off');
    assert.equal(several.meta.menuCount, 1, 'toggling does not duplicate the panel');
    assert.deepEqual(await readPrefs(), { hidden: ['aspect-ratio', 'file-name', 'file-size', 'megapixels', 'orientation', 'sources'], order: [] }, 'the hidden list is saved sorted with the order unchanged');

    // Reload: the choices stick and the reopened panel shows them.
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-gear'), null, { timeout: 5000 });
    const reloaded = await readDetail(page);
    assert.deepEqual(reloaded.meta.visibleLabels, ['Image ID', 'File URL', 'Path', 'Folder', 'Type', 'Resolution'], 'field choices survive a reload');
    assert.equal(reloaded.meta.gear.expanded, 'false', 'the panel starts closed after a reload');
    await page.click('.mtm-meta-gear');
    const reopened = await readDetail(page);
    assert.deepEqual(reopened.meta.menu.checked, [true, true, true, true, false, false, true, true, false, false, false, false], 'the reopened panel shows which fields are on');

    // Switch everything on from the panel: nothing is hidden and the saved
    // list is empty (the order is kept as it was).
    for (const key of ['file-size', 'sources', 'file-name', 'orientation', 'aspect-ratio', 'megapixels']) {
      await page.click('.mtm-meta-panel input[data-mtm-meta-field="' + key + '"]');
    }
    await page.waitForFunction(() => document.querySelectorAll('.mtm-meta-panel input[data-mtm-meta-field]:not(:checked)').length === 0, null, { timeout: 5000 });
    const shown = await readDetail(page);
    assert.deepEqual(shown.meta.visibleLabels, shown.meta.labels, 'all fields are visible again');
    assert.equal(shown.meta.menu.checked.every(Boolean), true);
    assert.deepEqual(await readPrefs(), { hidden: [], order: [] }, 'showing every field stores an empty hidden list');
    await page.keyboard.press('Escape');
    const closed = await readDetail(page);
    assert.equal(closed.meta.menu.hidden, true);
    assert.equal(closed.meta.focus, 'mtm-meta-gear', 'focus returns to the gear');
    await clearMetaPrefs(page);
  });

  await t.test('follows hidden-field changes and row swaps from elsewhere', async () => {
    await clearMetaPrefs(page);
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-gear'), null, { timeout: 5000 });

    // A fresh profile shows the stock rows only.
    const fresh = await readDetail(page);
    assert.deepEqual(fresh.meta.visibleLabels, FIXTURE_STOCK_LABELS);
    assert.deepEqual(fresh.meta.menu.checked, FIXTURE_DEFAULT_CHECKED);

    // Preferences saved by another tab (localStorage fallback path) are a
    // complete choice, so only the rows on the hidden list are hidden.
    await page.evaluate((key) => {
      const value = JSON.stringify({ hidden: ['resolution', 'aspect-ratio', 'path'], order: [] });
      localStorage.setItem(key, value);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
    }, META_PREFS_KEY);
    await page.waitForFunction(() => document.querySelector('.mtm-meta-panel input[data-mtm-meta-field="resolution"]').checked === false, null, { timeout: 5000 });
    const external = await readDetail(page);
    assert.deepEqual(external.meta.labels.filter((label) => !external.meta.visibleLabels.includes(label)), ['Path', 'Resolution', 'Aspect ratio'], 'preferences from elsewhere hide exactly those fields');
    assert.equal(external.meta.rows.find((row) => row.label === 'Megapixels').hidden, false, 'a derived row not on the hidden list shows');
    assert.equal(external.meta.rows.find((row) => row.label === 'File URL').hidden, false, 'the other Tweaks rows follow the explicit list too');

    // A monbooru-tweaks:changed event carrying preferences applies them too.
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('monbooru-tweaks:changed', { detail: { detailMetaPrefs: { hidden: ['image-id'], order: [] } } }));
    });
    await page.waitForFunction(() => document.querySelector('.mtm-meta-panel input[data-mtm-meta-field="image-id"]').checked === false, null, { timeout: 5000 });
    const changed = await readDetail(page);
    assert.deepEqual(changed.meta.labels.filter((label) => !changed.meta.visibleLabels.includes(label)), ['Image ID']);

    // Clearing the stored preferences puts the stock-on / Tweaks-off
    // defaults back.
    await page.evaluate((key) => {
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }));
    }, META_PREFS_KEY);
    await page.waitForFunction(() => document.querySelector('.mtm-meta-panel input[data-mtm-meta-field="image-id"]').checked === true, null, { timeout: 5000 });
    const cleared = await readDetail(page);
    assert.deepEqual(cleared.meta.menu.checked, FIXTURE_DEFAULT_CHECKED, 'clearing the preferences restores the defaults');
    assert.deepEqual(cleared.meta.visibleLabels, FIXTURE_STOCK_LABELS);

    // An older release's hidden list arriving from another tab keeps its
    // rows hidden and leaves the newer Tweaks rows at their default.
    await page.evaluate(([legacyKey, value]) => {
      localStorage.setItem(legacyKey, value);
      window.dispatchEvent(new StorageEvent('storage', { key: legacyKey, newValue: value }));
    }, [META_LEGACY_KEY, '["resolution"]']);
    await page.waitForFunction(() => document.querySelector('.mtm-meta-panel input[data-mtm-meta-field="resolution"]').checked === false, null, { timeout: 5000 });
    const legacy = await readDetail(page);
    assert.deepEqual(legacy.meta.visibleLabels, ['Image ID', 'Path', 'Type', 'File size', 'Sources'], 'an old hidden list keeps its row hidden plus the Tweaks rows');
    assert.equal(legacy.meta.ordered, false);

    // Remove the legacy key and put the defaults back.
    await page.evaluate(([prefsKey, legacyKey]) => {
      localStorage.removeItem(prefsKey);
      localStorage.removeItem(legacyKey);
      window.dispatchEvent(new StorageEvent('storage', { key: prefsKey, newValue: null }));
    }, [META_PREFS_KEY, META_LEGACY_KEY]);
    await page.waitForFunction((want) => document.querySelector('.mtm-meta-panel input[data-mtm-meta-field="resolution"]').checked === true && document.querySelectorAll('.meta-table tr.mtm-meta-hidden').length === want, DEFAULT_HIDDEN_META.length, { timeout: 5000 });

    // A plugin row arriving later gets its own switch, on by default.
    await page.evaluate(() => {
      const tbody = document.querySelector('.detail-meta-content > table.meta-table tbody');
      const first = document.createElement('tr');
      first.id = 'injected-rating';
      first.innerHTML = '<th>Rating</th><td>safe</td>';
      tbody.appendChild(first);
    });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.mtm-meta-title')).some((el) => el.textContent === 'Rating'), null, { timeout: 5000 });
    const withPlugin = await readDetail(page);
    assert.equal(withPlugin.meta.detailsOpen, true, 'a plugin row does not fold the card');
    assert.equal(withPlugin.meta.menu.items.find((item) => item.title === 'Rating').checked, true, 'a new plugin row defaults on');
    assert.equal(withPlugin.meta.visibleLabels.includes('Rating'), true);
    assert.equal(withPlugin.meta.menuCount, 1, 'the panel is reused when rows change');

    // Hide the plugin row, then replace it with a fresh node (HTMX swap):
    // the new row is hidden straight away and stays hidden.
    if ((await readDetail(page)).meta.menu.hidden) await page.click('.mtm-meta-gear');
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="rating"]');
    await page.waitForFunction(() => {
      const row = document.getElementById('injected-rating');
      return !!(row && row.classList.contains('mtm-meta-hidden'));
    }, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), META_PREFS_KEY), {
      hidden: ['aspect-ratio', 'file-name', 'file-url', 'folder', 'megapixels', 'orientation', 'rating'],
      order: []
    }, 'hiding a plugin row adds it to the saved hidden list beside the defaults');
    await page.evaluate(() => {
      const row = document.getElementById('injected-rating');
      if (row) row.remove();
    });
    await page.waitForFunction(() => !Array.from(document.querySelectorAll('.mtm-meta-title')).some((el) => el.textContent === 'Rating'), null, { timeout: 5000 });
    const removed = await readDetail(page);
    assert.equal(removed.meta.menu.labels.includes('Rating'), false, 'the switch disappears with its row');
    assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).hidden.includes('rating'), META_PREFS_KEY), true, 'the saved choice stays for the row to return');
    await page.evaluate(() => {
      const tbody = document.querySelector('.detail-meta-content > table.meta-table tbody');
      const again = document.createElement('tr');
      again.id = 'injected-rating';
      again.innerHTML = '<th>Rating</th><td>safe</td>';
      tbody.appendChild(again);
    });
    await page.waitForFunction(() => {
      const row = document.getElementById('injected-rating');
      return !!(row && row.classList.contains('mtm-meta-hidden'));
    }, null, { timeout: 5000 });
    const returned = await readDetail(page);
    assert.equal(returned.meta.menu.items.find((item) => item.title === 'Rating').checked, false, 'the swapped-in row comes back hidden with its switch off');

    // Remove the plugin row and clear the saved choice for the tests below.
    await page.evaluate((key) => {
      const row = document.getElementById('injected-rating');
      if (row) row.remove();
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }));
    }, META_PREFS_KEY);
    await page.waitForFunction((want) => {
      const menu = document.querySelector('.mtm-meta-panel');
      return !!menu && !Array.from(menu.querySelectorAll('.mtm-meta-title')).some((el) => el.textContent === 'Rating') &&
        document.querySelectorAll('.meta-table tr.mtm-meta-hidden').length === want;
    }, DEFAULT_HIDDEN_META.length, { timeout: 5000 });

    // The derived rows follow Resolution when it changes or disappears.
    const swapResolution = (html) => page.evaluate((markup) => {
      const content = document.querySelector('.detail-meta-content > table.meta-table tbody');
      const current = Array.from(content.querySelectorAll('tr')).find((tr) => tr.querySelector(':scope > th') && tr.querySelector(':scope > th').textContent.trim() === 'Resolution');
      if (current) {
        if (markup === null) { current.remove(); return; }
        current.outerHTML = markup;
        return;
      }
      if (markup === null) return;
      const typeRow = Array.from(content.querySelectorAll('tr')).find((tr) => tr.querySelector(':scope > th') && tr.querySelector(':scope > th').textContent.trim() === 'Type');
      if (typeRow) typeRow.insertAdjacentHTML('afterend', markup);
    }, html);
    await swapResolution(null);
    await page.waitForFunction(() => !document.querySelector('tr[data-mtm-meta-derived="orientation"]') && !document.querySelector('tr[data-mtm-meta-derived="aspect-ratio"]') && !document.querySelector('tr[data-mtm-meta-derived="megapixels"]'), null, { timeout: 5000 });
    const noResolution = await readDetail(page);
    assert.equal(noResolution.meta.derived['Orientation'], undefined, 'Orientation goes away with Resolution');
    assert.equal(noResolution.meta.derived['Aspect ratio'], undefined, 'Aspect ratio goes away with Resolution');
    assert.equal(noResolution.meta.derived['Megapixels'], undefined, 'Megapixels goes away with Resolution');
    assert.equal(noResolution.meta.menu.labels.includes('Orientation'), false, 'its switch goes too');
    assert.equal(noResolution.meta.menu.labels.includes('Aspect ratio'), false, 'its switch goes too');
    assert.equal(noResolution.meta.menu.labels.includes('Megapixels'), false);
    assert.equal(noResolution.meta.derived['File name'], 'pic.png', 'File name is unaffected');
    assert.equal(noResolution.meta.derived['File URL'], fixture.url + 'images/1/file', 'File URL is unaffected');

    await swapResolution('<tr><th>Resolution</th><td>1920 &times; 1080</td></tr>');
    await page.waitForFunction(() => {
      const row = document.querySelector('tr[data-mtm-meta-derived="megapixels"]');
      return !!(row && row.textContent.includes('2.07 MP'));
    }, null, { timeout: 5000 });
    const hd = await readDetail(page);
    assert.equal(hd.meta.derived['Orientation'], 'Landscape', 'Orientation follows the new Resolution');
    assert.equal(hd.meta.derived['Aspect ratio'], '16 : 9', 'Aspect ratio follows the new Resolution and reduces to whole numbers');
    assert.equal(hd.meta.derived['Megapixels'], '2.07 MP', 'Megapixels follows the new Resolution');
    assert.deepEqual(hd.meta.labels.slice(hd.meta.labels.indexOf('Resolution'), hd.meta.labels.indexOf('Resolution') + 4), ['Resolution', 'Orientation', 'Aspect ratio', 'Megapixels'], 'the derived rows sit right under Resolution again');
    assert.equal(hd.meta.menu.labels.includes('Orientation') && hd.meta.menu.labels.includes('Aspect ratio') && hd.meta.menu.labels.includes('Megapixels'), true, 'the switches return with the rows');
    assert.equal(hd.meta.menu.items.find((item) => item.title === 'Orientation').checked, false, 'the re-added derived rows start hidden like the other Tweaks rows');

    // Tall and square pictures get their own Orientation while the numbers
    // keep coming from Resolution.
    const swapTo = async (markup, value) => {
      await swapResolution(markup);
      await page.waitForFunction((want) => {
        const row = document.querySelector('tr[data-mtm-meta-derived="orientation"]');
        return !!(row && row.textContent.includes(want));
      }, value, { timeout: 5000 });
      return readDetail(page);
    };
    const portrait = await swapTo('<tr><th>Resolution</th><td>800 &times; 1200</td></tr>', 'Portrait');
    assert.equal(portrait.meta.derived['Orientation'], 'Portrait', 'a tall picture is Portrait');
    assert.equal(portrait.meta.derived['Aspect ratio'], '2 : 3', 'a tall picture reduces to 2 : 3');
    assert.equal(portrait.meta.derived['Megapixels'], '0.96 MP');
    const square = await swapTo('<tr><th>Resolution</th><td>500 &times; 500</td></tr>', 'Square');
    assert.equal(square.meta.derived['Orientation'], 'Square', 'an equal-sided picture is Square');
    assert.equal(square.meta.derived['Aspect ratio'], '1 : 1', 'a square reduces to 1 : 1');
    assert.equal(square.meta.derived['Megapixels'], '0.25 MP');
    const odd = await swapTo('<tr><th>Resolution</th><td>1280 &times; 853</td></tr>', 'Landscape');
    assert.equal(odd.meta.derived['Aspect ratio'], '1.50 : 1', 'a size that does not reduce to small whole numbers keeps the decimal form');
    assert.equal(odd.meta.derived['Megapixels'], '1.09 MP');

    // File URL follows Image ID and goes away when Image ID is no longer a
    // plain number or disappears.
    const swapImageId = (html) => page.evaluate((markup) => {
      const tbody = document.querySelector('.detail-meta-content > table.meta-table tbody');
      const current = Array.from(tbody.querySelectorAll('tr')).find((tr) => tr.querySelector(':scope > th') && tr.querySelector(':scope > th').textContent.trim() === 'Image ID');
      if (!current) { if (markup !== null) tbody.insertAdjacentHTML('afterbegin', markup); return; }
      if (markup === null) { current.remove(); return; }
      current.outerHTML = markup;
    }, html);
    await swapImageId('<tr><th>Image ID</th><td>42</td></tr>');
    await page.waitForFunction((want) => {
      const row = document.querySelector('tr[data-mtm-meta-derived="file-url"]');
      const link = row ? row.querySelector('a') : null;
      return !!(link && link.getAttribute('href') === want);
    }, fixture.url + 'images/42/file', { timeout: 5000 });
    const renumbered = await readDetail(page);
    assert.equal(renumbered.meta.derived['File URL'], fixture.url + 'images/42/file', 'File URL follows the Image ID');
    assert.equal(renumbered.meta.derivedLinks['File URL'].href, fixture.url + 'images/42/file', 'the link target follows too');
    assert.equal(renumbered.meta.labels[0], 'Image ID', 'File URL stays directly under Image ID');
    assert.equal(renumbered.meta.labels[1], 'File URL');
    await swapImageId('<tr><th>Image ID</th><td>not-a-number</td></tr>');
    await page.waitForFunction(() => !document.querySelector('tr[data-mtm-meta-derived="file-url"]'), null, { timeout: 5000 });
    const oddId = await readDetail(page);
    assert.equal(oddId.meta.labels.includes('File URL'), false, 'a non-numeric Image ID gets no File URL');
    assert.equal(oddId.meta.menu.labels.includes('File URL'), false, 'its switch goes too');
    await swapImageId(null);
    await page.waitForFunction(() => !Array.from(document.querySelectorAll('.meta-table th')).some((th) => th.textContent.trim() === 'Image ID'), null, { timeout: 5000 });
    const noId = await readDetail(page);
    assert.equal(noId.meta.labels.includes('File URL'), false, 'File URL goes away with Image ID');
    assert.equal(noId.meta.derived['File name'], 'pic.png', 'the other derived rows stay');
    assert.equal(noId.meta.derived['Orientation'], 'Landscape');
    await clearMetaPrefs(page);
  });

  await t.test('carries an older hidden-field list into the new preferences on load', async () => {
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.evaluate(([prefsKey, legacyKey]) => {
      localStorage.removeItem(prefsKey);
      localStorage.setItem(legacyKey, JSON.stringify(['resolution']));
    }, [META_PREFS_KEY, META_LEGACY_KEY]);
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-gear'), null, { timeout: 5000 });
    const migrated = await readDetail(page);
    assert.deepEqual(migrated.meta.visibleLabels, ['Image ID', 'Path', 'Type', 'File size', 'Sources'], 'the old hidden row stays hidden, the Tweaks rows keep their default and stock rows stay on');
    assert.equal(migrated.meta.ordered, false);
    await page.click('.mtm-meta-gear');
    const panel = await readDetail(page);
    assert.deepEqual(panel.meta.menu.checked, [true, true, true, false, true, true, false, false, false, false, false, false], 'the switches show the migrated choices');
    // The first change saves the merged preferences under the new key.
    await page.click('.mtm-meta-panel input[data-mtm-meta-field="file-url"]');
    await page.waitForFunction((key) => {
      const raw = localStorage.getItem(key);
      return !!raw && JSON.parse(raw).hidden.indexOf('file-url') < 0;
    }, META_PREFS_KEY, { timeout: 5000 });
    assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), META_PREFS_KEY), {
      hidden: ['aspect-ratio', 'file-name', 'folder', 'megapixels', 'orientation', 'resolution'],
      order: []
    }, 'the migrated list is saved into the new preferences on the first change');
    await page.keyboard.press('Escape');

    // When both keys exist the new preferences win.
    await page.evaluate(([prefsKey, legacyKey]) => {
      localStorage.setItem(prefsKey, JSON.stringify({ hidden: [], order: [] }));
      localStorage.setItem(legacyKey, JSON.stringify(['image-id']));
    }, [META_PREFS_KEY, META_LEGACY_KEY]);
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-gear'), null, { timeout: 5000 });
    const both = await readDetail(page);
    assert.deepEqual(both.meta.visibleLabels, both.meta.labels, 'the new preferences take precedence over an old hidden list');
    assert.equal(both.meta.rows.some((row) => row.hidden), false);
    await clearMetaPrefs(page);
  });

  await t.test('reorders metadata fields from the reorder button beside the gear', async () => {
    await clearMetaPrefs(page);
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-reorder'), null, { timeout: 5000 });
    const readPrefs = () => page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    }, META_PREFS_KEY);

    // Opening the gear first and then the reorder button switches the same
    // popover into reorder mode instead of opening a second one.
    await page.click('.mtm-meta-gear');
    const fieldsOpen = await readDetail(page);
    assert.equal(fieldsOpen.meta.menu.hidden, false);
    assert.equal(fieldsOpen.meta.menu.mode, 'fields');
    await page.click('.mtm-meta-reorder');
    const orderOpen = await readDetail(page);
    assert.equal(orderOpen.meta.menuCount, 1, 'the same popover is reused');
    assert.equal(orderOpen.meta.menu.hidden, false);
    assert.equal(orderOpen.meta.menu.mode, 'order');
    assert.equal(orderOpen.meta.menu.groupTitle, 'Reorder fields');
    assert.equal(orderOpen.meta.gear.expanded, 'false', 'the gear is no longer marked open');
    assert.equal(orderOpen.meta.reorder.expanded, 'true');
    assert.equal(orderOpen.meta.reorder.open, true);
    assert.equal(orderOpen.meta.detailsOpen, true, 'clicking the reorder button does not fold the card');
    assert.deepEqual(orderOpen.meta.menu.orderKeys, FIXTURE_CARD_KEYS, 'the reorder list starts in the card order and includes hidden fields');
    assert.deepEqual(orderOpen.meta.menu.orderLabels, FIXTURE_CARD_LABELS);
    assert.equal(orderOpen.meta.menu.order.every((row) => row.draggable === 'true' && row.grip), true, 'every row has a grip and can be dragged');
    assert.deepEqual(orderOpen.meta.menu.order.map((row) => row.hidden), [false, true, false, true, true, false, false, true, true, true, false, false], 'hidden fields are listed (dimmed) too');
    assert.equal(orderOpen.meta.menu.order[0].upDisabled, true, 'the first row cannot move up');
    assert.equal(orderOpen.meta.menu.order[0].downDisabled, false);
    assert.equal(orderOpen.meta.menu.order[orderOpen.meta.menu.order.length - 1].downDisabled, true, 'the last row cannot move down');
    assert.equal(orderOpen.meta.menu.order[1].upLabel, 'Move File URL up');
    assert.equal(orderOpen.meta.menu.order[1].downLabel, 'Move File URL down');
    assert.equal(orderOpen.meta.menu.reset, null, 'Reset order only appears once an order is set');
    assert.ok(orderOpen.meta.menu.rect.left >= -0.5 && orderOpen.meta.menu.rect.right <= orderOpen.viewportWidth + 0.5, 'the reorder list stays inside the viewport');
    assert.ok(orderOpen.meta.menu.rect.bottom <= orderOpen.viewportHeight + 0.5, 'the reorder list fits inside the viewport height');
    assert.equal(orderOpen.meta.ordered, false);
    assert.equal(await readPrefs(), null, 'opening the reorder list does not save an order');

    // Move Image ID down one place with the arrow button.
    await page.click('.mtm-meta-order-row[data-mtm-meta-field="image-id"] button[data-mtm-meta-move="down"]');
    await page.waitForFunction(() => {
      const content = document.querySelector('.detail-meta-content');
      return !!(content && content.classList.contains('mtm-meta-ordered'));
    }, null, { timeout: 5000 });
    const moved = await readDetail(page);
    const expectedKeys = ['file-url', 'image-id', 'path', 'folder', 'file-name', 'type', 'resolution', 'orientation', 'aspect-ratio', 'megapixels', 'file-size', 'sources'];
    assert.deepEqual(moved.meta.menu.orderKeys, expectedKeys, 'the reorder list follows the new order');
    assert.deepEqual(moved.meta.labels, ['File URL', 'Image ID', 'Path', 'Folder', 'File name', 'Type', 'Resolution', 'Orientation', 'Aspect ratio', 'Megapixels', 'File size', 'Sources'], 'the card rows take the new order');
    assert.equal(moved.meta.ordered, true);
    assert.equal(moved.meta.merged, true, 'all rows are shown in one table');
    assert.deepEqual(moved.meta.visibleLabels, ['Image ID', 'Path', 'Type', 'Resolution', 'File size', 'Sources'], 'hidden fields stay hidden in the new order');
    assert.equal(moved.meta.menu.reset, 'Reset order', 'Reset order appears once an order is set');
    assert.deepEqual(await readPrefs(), { hidden: DEFAULT_HIDDEN_META, order: expectedKeys }, 'the order and hidden list are saved together');
    assert.equal(moved.meta.focus, 'image-id', 'focus stays on the moved row\'s button');

    // Escape closes the list and returns focus to the reorder button.
    await page.keyboard.press('Escape');
    const closed = await readDetail(page);
    assert.equal(closed.meta.menu.hidden, true);
    assert.equal(closed.meta.reorder.expanded, 'false');
    assert.equal(closed.meta.focus, 'mtm-meta-reorder', 'Escape returns focus to the reorder button');
    assert.equal(closed.meta.detailsOpen, true, 'the card stays open');

    // Reopen: the saved order is in the list. Clicking the gear switches the
    // open popover back to the switch list, which keeps its own grouping.
    await page.click('.mtm-meta-reorder');
    const reopened = await readDetail(page);
    assert.equal(reopened.meta.menu.mode, 'order');
    assert.deepEqual(reopened.meta.menu.orderKeys, expectedKeys, 'the reopened reorder list keeps the saved order');
    await page.click('.mtm-meta-gear');
    const back = await readDetail(page);
    assert.equal(back.meta.menu.hidden, false);
    assert.equal(back.meta.menu.mode, 'fields');
    assert.equal(back.meta.gear.expanded, 'true');
    assert.equal(back.meta.reorder.expanded, 'false');
    assert.deepEqual(back.meta.menu.labels, FIXTURE_MENU_LABELS, 'the switch list keeps the stock-then-Tweaks grouping regardless of the card order');
    assert.deepEqual(back.meta.menu.checked, FIXTURE_DEFAULT_CHECKED, 'the switches still reflect the hidden defaults');
    assert.equal(back.meta.menu.dividerCount, 1);
    await page.click('.mtm-meta-reorder');
    assert.equal((await readDetail(page)).meta.menu.mode, 'order');
    await page.click('.mtm-meta-reorder');
    const shut = await readDetail(page);
    assert.equal(shut.meta.menu.hidden, true, 'clicking the reorder button while its list is open closes it');
    assert.equal(shut.meta.reorder.expanded, 'false');
    assert.equal(shut.meta.detailsOpen, true);

    // Drag Sources above Image ID (dropping on the top half of the row).
    await page.click('.mtm-meta-reorder');
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-order-row[data-mtm-meta-field="sources"]'), null, { timeout: 5000 });
    await page.evaluate(() => {
      const menu = document.querySelector('.mtm-meta-panel');
      const dragRow = menu.querySelector('.mtm-meta-order-row[data-mtm-meta-field="sources"]');
      const targetRow = menu.querySelector('.mtm-meta-order-row[data-mtm-meta-field="image-id"]');
      const dt = new DataTransfer();
      const box = targetRow.getBoundingClientRect();
      const fire = (el, type, extra) => el.dispatchEvent(new DragEvent(type, Object.assign({ bubbles: true, cancelable: true, dataTransfer: dt }, extra || {})));
      fire(dragRow, 'dragstart');
      fire(targetRow, 'dragover', { clientY: box.top + 1 });
      fire(targetRow, 'drop', { clientY: box.top + 1 });
      fire(dragRow, 'dragend');
    });
    await page.waitForFunction(() => {
      const first = document.querySelector('.detail-meta-content .meta-table tr');
      const th = first ? first.querySelector(':scope > th') : null;
      return !!(th && th.textContent.trim() === 'File URL' && document.querySelector('.mtm-meta-ordered'));
    }, null, { timeout: 5000 });
    const dragged = await readDetail(page);
    assert.deepEqual(dragged.meta.menu.orderKeys.slice(0, 3), ['file-url', 'sources', 'image-id'], 'dropping Sources above Image ID moves it there');
    assert.equal(dragged.meta.labels[1], 'Sources', 'the card puts Sources above Image ID');
    assert.equal(dragged.meta.visibleLabels[0], 'Sources', 'Sources is now the first visible row');
    assert.equal(dragged.meta.ordered, true);
    assert.equal(dragged.meta.merged, true);

    // Reload: the saved order is applied straight away.
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    await page.waitForFunction(() => !!document.querySelector('.mtm-meta-reorder'), null, { timeout: 5000 });
    const reloaded = await readDetail(page);
    assert.equal(reloaded.meta.ordered, true, 'a saved order is applied on load');
    assert.equal(reloaded.meta.merged, true);
    assert.equal(reloaded.meta.labels[1], 'Sources');
    await page.click('.mtm-meta-reorder');
    const list = await readDetail(page);
    assert.deepEqual(list.meta.menu.orderKeys.slice(0, 3), ['file-url', 'sources', 'image-id']);
    assert.equal(list.meta.menu.reset, 'Reset order');

    // Reset order puts Monbooru's own order back and keeps the panel open.
    await page.click('.mtm-meta-reset');
    await page.waitForFunction(() => !document.querySelector('.detail-meta-content').classList.contains('mtm-meta-ordered'), null, { timeout: 5000 });
    const reset = await readDetail(page);
    assert.deepEqual(reset.meta.labels, FIXTURE_CARD_LABELS, 'Reset order restores the natural card order');
    assert.equal(reset.meta.ordered, false);
    assert.equal(reset.meta.merged, false);
    assert.deepEqual(reset.meta.menu.orderKeys, FIXTURE_CARD_KEYS, 'the reorder list is back in the natural order');
    assert.equal(reset.meta.menu.reset, null, 'Reset order disappears once the order is natural');
    assert.equal(reset.meta.menu.hidden, false, 'the panel stays open after Reset order');
    assert.deepEqual(await readPrefs(), { hidden: DEFAULT_HIDDEN_META, order: [] }, 'Reset order saves an empty order');
    await page.keyboard.press('Escape');
    assert.equal((await readDetail(page)).meta.focus, 'mtm-meta-reorder');
    await clearMetaPrefs(page);
  });

  await t.test('keeps the right-column stack inside a phone viewport', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(fixture.url + 'images/1', { waitUntil: 'load' });
    await waitForDetail(page);
    const m = await readDetail(page);
    assert.equal(m.moreInMetaCol, true);
    assert.equal(m.moreIsLast, true);
    assert.equal(m.relatedBeforeMore, true);
    assert.ok(m.moreRect.top >= m.relatedRect.bottom - 1, 'on a phone the moved controls still follow the similar-tags images');
    assert.ok(m.moreRect.left >= -0.5 && m.moreRect.right <= m.viewportWidth + 0.5, 'the moved controls stay inside the phone viewport');
    assert.ok(m.moreRect.width <= m.viewportWidth, 'the right column is full width on a phone');
    assert.ok(m.scrollWidth <= m.viewportWidth + 1, 'the detail page does not overflow horizontally');
    assert.equal(m.inside.addForm, true);
    assert.equal(m.inside.dangerZone, true);

    // The Tweaks gear is on the phone toolbar too, and its panel opens
    // leftwards inside the viewport without adding a horizontal scrollbar.
    assert.ok(m.gear, 'the phone detail toolbar has the Tweaks gear');
    assert.equal(m.gear.inTopbarRight, true, 'the phone gear lives in the toolbar right group');
    assert.equal(m.gear.isLastInRight, true, 'the phone gear is the last control in the toolbar right group');
    assert.ok(m.gear.buttonRect.left >= -0.5 && m.gear.buttonRect.right <= m.viewportWidth + 0.5, 'the phone gear stays inside the viewport');
    assert.ok(m.gear.buttonRect.right >= m.viewportWidth - 40, 'the phone gear sits at the right end of the toolbar (' + m.gear.buttonRect.right.toFixed(1) + 'px of ' + m.viewportWidth + 'px)');
    await page.click('.detail-topbar .mtm-settings-btn');
    const opened = await readDetail(page);
    assert.equal(opened.gear.expanded, 'true', 'the phone gear opens the panel');
    assert.ok(opened.gear.panelRect.width > 200, 'the phone panel keeps its width (' + opened.gear.panelRect.width.toFixed(1) + 'px)');
    assert.ok(opened.gear.panelRect.left >= -0.5, 'the open phone panel starts inside the viewport (' + opened.gear.panelRect.left.toFixed(1) + 'px)');
    assert.ok(opened.gear.panelRect.right <= opened.viewportWidth + 0.5, 'the open phone panel ends inside the viewport (' + opened.gear.panelRect.right.toFixed(1) + 'px)');
    assert.equal(opened.gear.inputValue, '28', 'the phone panel shows the saved margin');
    assert.deepEqual(opened.gear.rows, ['Masonry view', 'Autoplay GIFs and videos', 'Default sort', 'Move tags and annotations', 'Prev / next previews'], 'the phone panel has the same five switches');
    assert.ok(opened.scrollWidth <= opened.viewportWidth + 1, 'the open panel does not make the phone page scroll sideways (' + opened.scrollWidth + 'px)');
    // The grouped, hint-free panel fits a phone screen without scrolling.
    assert.ok(opened.gear.panelRect.bottom <= opened.viewportHeight + 0.5, 'the open phone panel ends inside the viewport height (' + opened.gear.panelRect.bottom.toFixed(1) + 'px of ' + opened.viewportHeight + 'px)');
    assert.match(opened.gear.panelScroll.maxHeight, /^[0-9]+px$/, 'the panel height is capped by the script');
    assert.ok(opened.gear.panelScroll.scrollHeight <= opened.gear.panelScroll.clientHeight + 1, 'the compact phone panel fits its full content without scrolling (' + opened.gear.panelScroll.scrollHeight + ' / ' + opened.gear.panelScroll.clientHeight + ')');
    assert.ok(opened.previews.count === 1 && opened.previews.inMedia, 'the phone page still shows the previews over the picture');
    assert.ok(opened.scrollWidth <= opened.viewportWidth + 1, 'the previews do not widen the phone page (' + opened.scrollWidth + 'px)');
    await page.click('.detail-topbar .mtm-settings-btn');

    // The Metadata card's own gear opens its field switches inside the phone
    // viewport too, flipping above the gear when little room is left below.
    await page.click('.mtm-meta-gear');
    const phoneMeta = await readDetail(page);
    assert.equal(phoneMeta.meta.menu.hidden, false, 'the metadata switch panel opens on the phone too');
    assert.equal(phoneMeta.meta.detailsOpen, true, 'opening it does not fold the Metadata card');
    assert.ok(phoneMeta.meta.menu.rect.left >= -0.5 && phoneMeta.meta.menu.rect.right <= phoneMeta.viewportWidth + 0.5, 'the metadata panel stays inside the phone viewport (' + phoneMeta.meta.menu.rect.left.toFixed(1) + '..' + phoneMeta.meta.menu.rect.right.toFixed(1) + ')');
    assert.ok(phoneMeta.meta.menu.rect.top >= -0.5 && phoneMeta.meta.menu.rect.bottom <= phoneMeta.viewportHeight + 0.5, 'the metadata panel stays inside the phone viewport height (' + phoneMeta.meta.menu.rect.top.toFixed(1) + '..' + phoneMeta.meta.menu.rect.bottom.toFixed(1) + ')');
    assert.match(phoneMeta.meta.menu.maxHeight, /^[0-9]+px$/, 'its height is capped to the phone viewport');
    assert.ok(phoneMeta.scrollWidth <= phoneMeta.viewportWidth + 1, 'the open metadata panel does not widen the page (' + phoneMeta.scrollWidth + 'px)');
    await page.keyboard.press('Escape');
    assert.equal((await readDetail(page)).meta.menu.hidden, true, 'Escape closes the metadata panel on the phone');
  });

  await t.test('reports no script errors during the detail-page run', async () => {
    assert.deepEqual(errors, []);
  });
});