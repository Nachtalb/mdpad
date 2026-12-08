import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/md.ts";

test("renders markdown", () => {
  assert.equal(render("# Hi").trim(), "<h1>Hi</h1>");
});
