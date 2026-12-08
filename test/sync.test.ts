import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAnchors, mapScroll, type Anchor } from "../src/sync.ts";

const near = (actual: number, expected: number, what: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${what}\n  actual:   ${actual}\n  expected: ${expected}`);

const anchors: Anchor[] = [[0, 0], [100, 300], [150, 320], [400, 1000], [500, 1100]];

test("mapScroll interpolates between neighbouring anchors", () => {
  near(mapScroll(anchors, 0, true), 0, "start");
  near(mapScroll(anchors, 50, true), 150, "mid first segment");
  near(mapScroll(anchors, 100, true), 300, "on anchor");
  near(mapScroll(anchors, 125, true), 310, "mid second segment");
  near(mapScroll(anchors, 275, true), 660, "mid third segment");
  near(mapScroll(anchors, 1050, false), 450, "preview to editor");
});

test("mapScroll clamps outside the anchors", () => {
  near(mapScroll(anchors, -20, true), 0, "below");
  near(mapScroll(anchors, 900, true), 1100, "above");
  near(mapScroll(anchors, 5000, false), 500, "above, inverse");
  near(mapScroll([], 10, true), 0, "empty");
});

test("mapScroll inverse round-trips", () => {
  for (let y = 0; y <= 500; y += 7) near(mapScroll(anchors, mapScroll(anchors, y, true), false), y, `editor ${y}`);
  for (let y = 0; y <= 1100; y += 13) near(mapScroll(anchors, mapScroll(anchors, y, false), true), y, `preview ${y}`);
});

test("buildAnchors sorts, adds ends, drops non-monotonic pairs", () => {
  const got = buildAnchors([[300, 900], [100, 200], [200, 150], [100, 200], [250, 950]], 1000, 2000);
  assert.deepEqual(got, [[0, 0], [100, 200], [250, 950], [1000, 2000]], JSON.stringify(got));
});

test("buildAnchors keeps the real slope until the first pane runs out of scroll range", () => {
  const ed = buildAnchors([[100, 100], [400, 700], [600, 1100], [700, 1600]], 500, 2000);
  assert.deepEqual(ed, [[0, 0], [100, 100], [400, 700], [500, 900], [500, 2000]], JSON.stringify(ed));
  near(mapScroll(ed, 450, true), 800, "real slope up to the editor's end");
  near(mapScroll(ed, 500, true), 2000, "editor max -> preview max");
  near(mapScroll(ed, 2000, false), 500, "preview max -> editor max");
  const pv = buildAnchors([[100, 100], [400, 700], [600, 1100]], 1000, 900);
  assert.deepEqual(pv, [[0, 0], [100, 100], [400, 700], [500, 900], [1000, 900]], JSON.stringify(pv));
  near(mapScroll(pv, 899, false), 499.5, "real slope up to the preview's end");
  near(mapScroll(pv, 800, true), 900, "editor past the cut keeps the preview at max");
  near(mapScroll(pv, 900, false), 1000, "preview max -> editor max");
  assert.deepEqual(buildAnchors([[10, 10]], 0, 0), [[0, 0]], "nothing to scroll");
});
