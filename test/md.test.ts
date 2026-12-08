import { test } from "node:test";
import assert from "node:assert/strict";
import { render, slug, slugger } from "../src/md.ts";

const eq = (actual: unknown, expected: unknown, what: string) =>
  assert.deepEqual(actual, expected, `${what}\n  actual:   ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);

test("slug", () => {
  eq(slug("Hello World"), "hello-world", "spaces");
  eq(slug("What's `new`? (v2.0)"), "whats-new-v20", "punctuation");
  eq(slug("Ünïcode Straße"), "ünïcode-straße", "unicode");
  eq(slug("snake_case and-dash"), "snake_case-and-dash", "underscore and dash");
  const s = slugger();
  eq([s("A"), s("A"), s("a"), s("B")], ["a", "a-1", "a-2", "b"], "dedupe");
});

test("headings", () => {
  const { html, headings } = render("# One\n\ntext\n\n## Two `code` **b**\n\n# One\n");
  eq(
    headings.map((h) => [h.level, h.text, h.id, h.line]),
    [[1, "One", "one", 0], [2, "Two code b", "two-code-b", 4], [1, "One", "one-1", 6]],
    "heading list",
  );
  assert.ok(html.includes('<h2 id="two-code-b">'), html);
});

test("fences", () => {
  const { html } = render("```js\nconst a = 1;\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n```\n<x>\n```");
  assert.ok(html.includes('class="hljs language-js"') && html.includes('<span class="hljs-keyword">const</span>'), html);
  assert.ok(html.includes('<div class="mermaid">graph TD; A--&gt;B\n</div>'), html);
  assert.ok(html.includes('<code class="hljs">&lt;x&gt;\n</code>'), html);
});

test("task lists", () => {
  assert.ok(render("- [x] done").html.includes('type="checkbox"'));
});
