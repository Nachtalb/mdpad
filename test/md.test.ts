import { test } from "node:test";
import assert from "node:assert/strict";
import { localPath, render, slug, slugger } from "../src/md.ts";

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
  assert.ok(html.includes('<h2 data-line="4" data-line-end="5" id="two-code-b">'), html);
});

test("fences", () => {
  const { html } = render("```js\nconst a = 1;\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n```\n<x>\n```");
  assert.ok(html.includes('class="hljs language-js"') && html.includes('<span class="hljs-keyword">const</span>'), html);
  assert.ok(html.includes('<div class="mermaid" data-line="4" data-line-end="7">graph TD; A--&gt;B\n</div>'), html);
  assert.ok(html.includes('<code class="hljs">&lt;x&gt;\n</code>'), html);
});

test("source lines on nested blocks", () => {
  const { html } = render("# H\n\n- a\n- b\n\n  para\n\n> q\n\n| x |\n|---|\n| 1 |\n\n```\nc\n```\n\n---\n\n<div>\nraw\n</div>\n");
  for (const want of [
    '<h1 data-line="0" data-line-end="1" id="h">',
    '<ul data-line="2" data-line-end="7">',
    '<li data-line="3" data-line-end="7">',
    '<p data-line="5" data-line-end="6">',
    '<blockquote data-line="7" data-line-end="8">',
    '<table data-line="9" data-line-end="12">',
    '<tr data-line="11" data-line-end="12">',
    '<pre data-line="13" data-line-end="16">',
    '<hr data-line="17" data-line-end="18">',
    '<div class="line" data-line="19"></div><div>',
    '</div>\n<div class="line" data-line="22"></div>',
  ])
    assert.ok(html.includes(want), `missing ${want}\n${html}`);
});

test("task lists", () => {
  assert.ok(render("- [x] done").html.includes('type="checkbox"'));
});

test("local image paths", () => {
  const cases: [string | null, string, string | null][] = [
    ["/home/u/docs", "img/a.png", "/home/u/docs/img/a.png"],
    ["/home/u/docs", "./a%20b.png", "/home/u/docs/a b.png"],
    ["/home/u/docs", "../icons/a.png", "/home/u/icons/a.png"],
    ["/home/u/docs", "/abs/a.png", "/abs/a.png"],
    ["C:\\Users\\u\\docs", "..\\pics\\a.png", "C:/Users/u/pics/a.png"],
    ["C:\\Users\\u\\docs", "D:\\x.png", "D:/x.png"],
    ["/home/u", "https://x.org/a.png", null],
    ["/home/u", "data:image/png;base64,AA", null],
    [null, "a.png", null],
  ];
  for (const [dir, src, want] of cases) eq(localPath(dir, src), want, `${dir} + ${src}`);
});
