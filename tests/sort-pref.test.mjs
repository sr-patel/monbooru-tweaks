import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sort = require('../src/sort-pref.js');

const BASE = 'http://monbooru.test/';
const FILESIZE = { enabled: true, sort: 'filesize', order: 'desc' };
const FILESIZE_ASC = { enabled: true, sort: 'filesize', order: 'asc' };
const COLLECTION = { enabled: true, sort: 'order', order: 'asc' };
const NEWEST_ASC = { enabled: true, sort: 'newest', order: 'asc' };
const DEFAULT = { enabled: true, sort: 'newest', order: 'desc' };

test('normalizePrefs keeps only real choices and settles defaults', () => {
  assert.deepEqual(sort.normalizePrefs(null), { enabled: true, sort: 'newest', order: 'desc' });
  assert.deepEqual(sort.normalizePrefs(undefined), { enabled: true, sort: 'newest', order: 'desc' });
  assert.deepEqual(sort.normalizePrefs({}), { enabled: true, sort: 'newest', order: 'desc' });
  assert.deepEqual(sort.normalizePrefs({ enabled: true, sort: 'filesize', order: 'asc' }), { enabled: true, sort: 'filesize', order: 'asc' });
  assert.deepEqual(sort.normalizePrefs({ enabled: true, sort: 'order', order: 'desc' }), { enabled: true, sort: 'order', order: 'asc' });
  assert.deepEqual(sort.normalizePrefs({ enabled: true, sort: 'random', order: 'sideways' }), { enabled: true, sort: 'newest', order: 'desc' });
  assert.deepEqual(sort.normalizePrefs({ sort: 'id' }), { enabled: true, sort: 'newest', order: 'desc' });
  assert.deepEqual(sort.normalizePrefs({ sort: 'FILESIZE' }), { enabled: true, sort: 'newest', order: 'desc' });
});

test('normalizePrefs treats explicit off values as disabled', () => {
  for (const enabled of [false, 0, 'false']) {
    assert.equal(sort.normalizePrefs({ enabled, sort: 'filesize' }).enabled, false, String(enabled));
  }
  for (const enabled of [true, 1, 'true', undefined, null, '']) {
    assert.equal(sort.normalizePrefs({ enabled, sort: 'filesize' }).enabled, true, String(enabled));
  }
});

test('usualOrder matches Monbooru: collection order ascends, the rest descend', () => {
  assert.equal(sort.usualOrder('order'), 'asc');
  assert.equal(sort.usualOrder('newest'), 'desc');
  assert.equal(sort.usualOrder('filesize'), 'desc');
});

test('defaultTerm leaves out the usual direction, exactly like writeSortTerm', () => {
  assert.equal(sort.defaultTerm(DEFAULT), 'sort:newest');
  assert.equal(sort.defaultTerm(NEWEST_ASC), 'sort:newest:asc');
  assert.equal(sort.defaultTerm(FILESIZE), 'sort:filesize');
  assert.equal(sort.defaultTerm(FILESIZE_ASC), 'sort:filesize:asc');
  assert.equal(sort.defaultTerm(COLLECTION), 'sort:order');
  assert.equal(sort.defaultTerm({ sort: 'order', order: 'desc' }), 'sort:order');
});

test('isBuiltInDefault is true only for Date added, newest first', () => {
  assert.equal(sort.isBuiltInDefault(DEFAULT), true);
  assert.equal(sort.isBuiltInDefault(null), true);
  assert.equal(sort.isBuiltInDefault(NEWEST_ASC), false);
  assert.equal(sort.isBuiltInDefault(FILESIZE), false);
  assert.equal(sort.isBuiltInDefault(COLLECTION), false);
});

test('queryTerms splits on spaces and keeps quoted spans together', () => {
  assert.deepEqual(sort.queryTerms(''), []);
  assert.deepEqual(sort.queryTerms('  folder:foo\t tag:bar  '), ['folder:foo', 'tag:bar']);
  assert.deepEqual(sort.queryTerms('folder:"foo bar" sort:filesize'), ['folder:"foo bar"', 'sort:filesize']);
  assert.deepEqual(sort.queryTerms('tag:"say \\"hi\\" there" red'), ['tag:"say \\"hi\\" there"', 'red']);
  assert.deepEqual(sort.queryTerms('-"tag:red" blue'), ['-"tag:red"', 'blue']);
  assert.deepEqual(sort.queryTerms('folder:"unclosed rest'), ['folder:"unclosed rest']);
  assert.deepEqual(sort.queryTerms('a=b:c d'), ['a=b:c', 'd']);
});

test('queryHasSortTerm finds real sort and order terms only', () => {
  for (const q of [
    'sort:filesize', 'sort:newest:asc', 'SORT:NEWEST:DESC', 'sort:order', 'sort:random',
    'sort:similarity', 'sort:id', 'order:newest', 'order:filesize', 'sort:filesize_asc',
    'folder:foo sort:filesize:asc', 'data:plugin.key', 'sort:data:plugin.key'
  ]) {
    assert.equal(sort.queryHasSortTerm(q), true, q);
  }
  for (const q of [
    '', 'folder:foo', 'order:foo', 'sort:foo', 'sort:filesize:up', 'sort:', 'sort',
    'folder:foo sort:filesize-later', 'foo:"sort:filesize"', 'sort:"filesize"',
    '-sort:filesize', '- sort:filesize', 'not sort:filesize', 'order:"newest"'
  ]) {
    assert.equal(sort.queryHasSortTerm(q), false, q);
  }
});

test('negation covers only the next term', () => {
  assert.equal(sort.queryHasSortTerm('- folder:gore sort:filesize'), true);
  assert.equal(sort.queryHasSortTerm('- foo sort:filesize'), true);
  assert.equal(sort.queryHasSortTerm('not folder:gore sort:filesize'), true);
  assert.equal(sort.queryHasSortTerm('foo -- not sort:filesize'), false);
});

test('queryHasOwnSort recognises similar: and collection: searches, negated ones are plain tags', () => {
  for (const q of ['similar:3', 'collection:7', 'folder:foo similar:42', 'collection:"my set"', 'similar:1 sort:newest', 'SORT:newest']) {
    assert.equal(sort.queryHasOwnSort(q), true, q);
  }
  for (const q of ['', 'folder:foo', '-collection:7', '-similar:3', '- collection:7', 'not similar:3', 'foo:"collection:7"', 'collection:', 'order:foo']) {
    assert.equal(sort.queryHasOwnSort(q), false, q);
  }
});

test('hasExplicitSort reads sort and order parameters and the q term', () => {
  assert.equal(sort.hasExplicitSort('?sort=newest'), true);
  assert.equal(sort.hasExplicitSort('order=asc'), true);
  assert.equal(sort.hasExplicitSort('?q=folder%3Afoo+sort%3Afilesize'), true);
  assert.equal(sort.hasExplicitSort('?sort='), false);
  assert.equal(sort.hasExplicitSort('?sort=++'), false);
  assert.equal(sort.hasExplicitSort('?q=folder%3Afoo+order%3Afoo'), false);
  assert.equal(sort.hasExplicitSort('?q=similar%3A3'), false);
  assert.equal(sort.hasExplicitSort(new URLSearchParams('sort=filesize')), true);
  assert.equal(sort.hasExplicitSort(new URLSearchParams('q=x')), false);
  assert.equal(sort.hasExplicitSort(null), false);
});

test('isGalleryPath accepts only the site root', () => {
  assert.equal(sort.isGalleryPath('/'), true);
  assert.equal(sort.isGalleryPath(''), true);
  assert.equal(sort.isGalleryPath(null), true);
  for (const p of ['/images/3', '/tags', '/index.html', '//', '/gallery', '/monbooru/']) {
    assert.equal(sort.isGalleryPath(p), false, p);
  }
});

function rewritten(href, prefs, base = BASE) {
  return sort.rewriteUrl(href, prefs, base);
}

function qOf(target) {
  return new URL(target, BASE).searchParams.get('q');
}

test('rewriteUrl adds the sort term to the root and to filtered galleries', () => {
  assert.equal(rewritten('/', FILESIZE), '/?q=sort%3Afilesize');
  assert.equal(qOf(rewritten('/', FILESIZE)), 'sort:filesize');
  assert.equal(qOf(rewritten('/?q=folder%3Afoo', FILESIZE)), 'folder:foo sort:filesize');
  assert.equal(qOf(rewritten('/?q=folder%3Afoo+tag%3Ared', FILESIZE_ASC)), 'folder:foo tag:red sort:filesize:asc');
  assert.equal(qOf(rewritten('/?q=folder%3Afoo', COLLECTION)), 'folder:foo sort:order');
  assert.equal(qOf(rewritten('/?q=folder%3Afoo', NEWEST_ASC)), 'folder:foo sort:newest:asc');
  assert.equal(qOf(rewritten('/?q=%20%20', FILESIZE)), 'sort:filesize');
  assert.equal(qOf(rewritten('/?q=folder%3Afoo%20%20', FILESIZE)), 'folder:foo sort:filesize');
});

test('rewriteUrl keeps unrelated parameters and the hash', () => {
  const target = rewritten('/?q=folder%3Afoo&page=3&seed=99#top', FILESIZE);
  const url = new URL(target, BASE);
  assert.equal(url.pathname, '/');
  assert.equal(url.hash, '#top');
  assert.equal(url.searchParams.get('q'), 'folder:foo sort:filesize');
  assert.equal(url.searchParams.get('page'), '3');
  assert.equal(url.searchParams.get('seed'), '99');
});

test('rewriteUrl removes empty sort and order parameters it is replacing', () => {
  const url = new URL(rewritten('/?q=folder%3Afoo&sort=&order=', FILESIZE), BASE);
  assert.equal(url.searchParams.has('sort'), false);
  assert.equal(url.searchParams.has('order'), false);
  assert.equal(url.searchParams.get('q'), 'folder:foo sort:filesize');
});

test('rewriteUrl accepts relative hrefs against the current gallery address', () => {
  const target = sort.rewriteUrl('?q=folder%3Afoo', FILESIZE, BASE + '?q=tag%3Ared');
  assert.equal(target, '/?q=folder%3Afoo+sort%3Afilesize');
  assert.equal(sort.rewriteUrl(BASE + '?q=folder%3Afoo', FILESIZE, BASE), '/?q=folder%3Afoo+sort%3Afilesize');
});

test('explicit sort parameters and terms always win', () => {
  for (const href of [
    '/?sort=filesize', '/?order=asc', '/?q=folder%3Afoo&sort=newest', '/?q=folder%3Afoo&order=desc',
    '/?q=sort%3Anewest', '/?q=folder%3Afoo+sort%3Anewest', '/?q=folder%3Afoo+sort%3Afilesize%3Aasc',
    '/?q=order%3Anewest', '/?q=folder%3Afoo+order%3Aorder', '/?q=sort%3Adata%3Aplugin.key',
    '/?q=sort%3Anewest+similar%3A3', '/?q=collection%3A7+sort%3Anewest'
  ]) {
    assert.equal(rewritten(href, FILESIZE), null, href);
  }
});

test('similar: and collection: searches keep their own ordering', () => {
  for (const href of ['/?q=similar%3A3', '/?q=folder%3Afoo+similar%3A42', '/?q=collection%3A7', '/?q=tag%3Ared+collection%3Amy-set']) {
    assert.equal(rewritten(href, FILESIZE), null, href);
  }
});

test('negated, quoted and ordinary order: tags do not count as an explicit sort', () => {
  const cases = [
    ['/?q=-collection%3A7', '-collection:7 sort:filesize'],
    ['/?q=-sort%3Afilesize', '-sort:filesize sort:filesize'],
    ['/?q=-+collection%3A7', '- collection:7 sort:filesize'],
    ['/?q=not+similar%3A3', 'not similar:3 sort:filesize'],
    ['/?q=foo%3A%22collection%3A7%22', 'foo:"collection:7" sort:filesize'],
    ['/?q=order%3Afoo', 'order:foo sort:filesize']
  ];
  for (const [href, q] of cases) {
    const target = rewritten(href, FILESIZE);
    assert.ok(target, href);
    const url = new URL(target, BASE);
    assert.equal(url.searchParams.get('q'), q, href);
    assert.equal(url.searchParams.has('sort'), false, href);
    assert.equal(url.searchParams.has('order'), false, href);
  }
});

test('the built-in default, a disabled add-on, and other pages are left alone', () => {
  for (const prefs of [DEFAULT, { enabled: false, sort: 'filesize', order: 'desc' }, { enabled: false, sort: 'order' }]) {
    assert.equal(rewritten('/', prefs), null, JSON.stringify(prefs));
    assert.equal(rewritten('/?q=folder%3Afoo', prefs), null, JSON.stringify(prefs));
  }
  for (const href of ['/images/3', '/tags', '/index.html', '/gallery', '/monbooru/', 'http://elsewhere.test/?q=folder%3Afoo']) {
    assert.equal(rewritten(href, FILESIZE), null, href);
  }
  assert.equal(rewritten('?q=folder%3Afoo', FILESIZE, 'http://monbooru.test/monbooru/'), null);
});

test('rewriteUrl survives malformed input', () => {
  assert.equal(sort.rewriteUrl('http://[bad', FILESIZE, BASE), null);
  assert.equal(sort.rewriteUrl('', FILESIZE, 'not a url'), null);
  assert.equal(sort.rewriteUrl(null, FILESIZE, BASE), null);
});

test('the rewritten URL never needs rewriting again', () => {
  const prefsList = [FILESIZE, FILESIZE_ASC, COLLECTION, NEWEST_ASC];
  const hrefs = ['/', '/?q=folder%3Afoo', '/?q=folder%3Afoo&page=2', '/?q=order%3Afoo', '/?q=-collection%3A7'];
  for (const prefs of prefsList) {
    for (const href of hrefs) {
      const once = rewritten(href, prefs);
      assert.ok(once, href + ' ' + JSON.stringify(prefs));
      assert.equal(rewritten(once, prefs), null, once + ' ' + JSON.stringify(prefs));
    }
  }
});
