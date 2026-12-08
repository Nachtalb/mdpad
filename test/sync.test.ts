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

test("buildAnchors clamps to the scroll ranges so both panes end together", () => {
  const got = buildAnchors([[100, 100], [450, 900], [480, 1500], [700, 1600]], 500, 1000);
  assert.deepEqual(got, [[0, 0], [100, 100], [450, 900], [480, 1000], [500, 1000]], JSON.stringify(got));
  near(mapScroll(got, 500, true), 1000, "editor max -> preview max");
  near(mapScroll(got, 1000, false), 500, "preview max -> editor max");
  near(mapScroll(got, 490, true), 1000, "past last reachable anchor stays at max");
});
