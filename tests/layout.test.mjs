import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const layout = require('../src/layout.js');

const near = (actual, expected, eps = 0.011) => {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
};

test('column count follows the native auto-fill grid at S, M and L', () => {
  // M (180px): 1000px gives five columns, like the unmodified gallery.
  assert.equal(layout.columnCount(1000, 180, 8), 5);
  assert.equal(layout.columnCount(1200, 180, 8), 6);
  // L (260px)
  assert.equal(layout.columnCount(1200, 260, 8), 4);
  // S (140px)
  assert.equal(layout.columnCount(1200, 140, 8), 8);
  // A narrow phone falls back to two native columns, not one giant card.
  assert.equal(layout.columnCount(390, 180, 8), 2);
  assert.equal(layout.columnCount(436, 180, 8), 3);
});

test('geometry divides the width evenly after gaps', () => {
  const geo = layout.geometry(1000, 180, 8);
  assert.equal(geo.columns, 5);
  near(geo.columnWidth, (1000 - 4 * 8) / 5);
});

test('cards fill the first row left to right, then the shortest column', () => {
  const heights = [200, 100, 150, 120, 80, 300];
  const result = layout.computeLayout({
    width: 500, columnGap: 8, rowGap: 8, thumbMax: 180,
    items: heights.map((height) => ({ kind: 'card', height }))
  });
  assert.equal(result.columns, 3);
  assert.deepEqual(result.placements.map((p) => p.column), [0, 1, 2, 1, 2, 0]);

  const tops = result.placements.map((p) => p.top);
  assert.deepEqual(tops, [0, 0, 0, 108, 158, 208]);
  near(result.height, 508); // the 300px card starts at 208 in the first column

  // No pair in the same column overlaps, and every card has real width.
  for (let a = 0; a < result.placements.length; a++) {
    const pa = result.placements[a];
    assert.ok(pa.width > 0);
    for (let b = a + 1; b < result.placements.length; b++) {
      const pb = result.placements[b];
      if (pa.column !== pb.column) continue;
      const overlap = pa.top < pb.top + pb.height && pb.top < pa.top + pa.height;
      assert.equal(overlap, false, `cards ${a} and ${b} overlap`);
    }
  }
});

test('equal-height cards stay in order across the row', () => {
  const result = layout.computeLayout({
    width: 500, columnGap: 8, rowGap: 8, thumbMax: 180,
    items: Array.from({ length: 5 }, () => ({ kind: 'card', height: 100 }))
  });
  assert.deepEqual(result.placements.map((p) => p.column), [0, 1, 2, 0, 1]);
  assert.deepEqual(result.placements.map((p) => p.top), [0, 0, 0, 108, 108]);
  near(result.height, 208);
});

test('a tall portrait beside a wide landscape keeps each own height', () => {
  const result = layout.computeLayout({
    width: 500, columnGap: 8, rowGap: 8, thumbMax: 180,
    items: [
      { kind: 'card', height: 270 }, // portrait 2:3 at 180px wide
      { kind: 'card', height: 45 },  // panoramic 4:1 at 180px wide
      { kind: 'card', height: 180 }  // square
    ]
  });
  assert.deepEqual(result.placements.map((p) => p.height), [270, 45, 180]);
  assert.equal(result.placements[1].column, 1);
  assert.equal(result.placements[1].top, 0);
  assert.equal(result.placements[2].column, 2);
  near(result.height, 270);
});

test('cluster headings span the grid and start a fresh masonry section', () => {
  const result = layout.computeLayout({
    width: 500, columnGap: 8, rowGap: 8, thumbMax: 180,
    items: [
      { kind: 'full', height: 30 },
      { kind: 'card', height: 100 },
      { kind: 'card', height: 200 },
      { kind: 'card', height: 50 },
      { kind: 'full', height: 24 },
      { kind: 'card', height: 70 }
    ]
  });
  const [head1, c1, c2, c3, head2, c4] = result.placements;

  assert.equal(head1.top, 0);
  near(head1.width, 500);
  assert.equal(c1.top, 38); // heading height + one gap
  assert.equal(c2.top, 38);
  assert.equal(c3.top, 38);

  // First section bottom is 238; header 2 comes one gap below it.
  near(head2.top, 246);
  assert.equal(head2.width, 500);
  // The last card starts below header 2, not beside it, at the top of a
  // fresh set of columns.
  near(c4.top, 278);
  assert.equal(c4.column, 0);
  near(result.height, 348);
});

test('full-width items alone and empty grids size sensibly', () => {
  const onlyFull = layout.computeLayout({
    width: 500, columnGap: 8, rowGap: 8, thumbMax: 180,
    items: [{ kind: 'full', height: 40 }, { kind: 'full', height: 60 }]
  });
  assert.equal(onlyFull.height, 108); // 40 + gap + 60
  assert.equal(onlyFull.placements[1].top, 48);

  const empty = layout.computeLayout({ width: 500, items: [] });
  assert.equal(empty.height, 0);
  assert.equal(empty.placements.length, 0);

  const zeroWidth = layout.computeLayout({ width: 0, items: [{ kind: 'card', height: 30 }] });
  assert.equal(zeroWidth.columns, 1);
  assert.equal(zeroWidth.height, 30);
});

test('degraded metrics fall back instead of producing NaN', () => {
  const result = layout.computeLayout({
    width: 600, thumbMax: NaN, columnGap: 8, rowGap: 8,
    items: [{ kind: 'card', height: NaN }, { kind: 'card', height: 50 }]
  });
  assert.equal(result.columns, 3);
  assert.equal(result.placements.every((p) => Number.isFinite(p.left) && Number.isFinite(p.top)), true);
  assert.equal(Number.isFinite(result.height), true);
});
