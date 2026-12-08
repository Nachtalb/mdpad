import { test } from "node:test";
import assert from "node:assert/strict";
import { langId } from "../src/highlight.ts";

test("langId", () => {
  for (const [info, want] of [
    ["js", "javascript"],
    ["JavaScript", "javascript"],
    ["ts", "typescript"],
    ["py {.numberLines}", "python"],
    ["sh", "shellscript"],
    ["bash", "shellscript"],
    ["yml", "yaml"],
    ["md", "markdown"],
    ["rust", "rust"],
    ["json", "json"],
    ["mermaid", "mermaid"],
    ["", null],
    ["no-such-language", null],
    ["toString", null],
  ] as const)
    assert.equal(langId(info), want, info);
});
