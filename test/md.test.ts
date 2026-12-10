import { test } from "node:test";
import assert from "node:assert/strict";
import { charCounts, lenientPaths, linkPath, linkTarget, localPath, render, slug, slugger } from "../src/md.ts";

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
  assert.ok(html.includes('<code class="language-js">const a = 1;\n</code>'), html);
  assert.ok(html.includes('<div class="mermaid" data-line="4" data-line-end="7">graph TD; A--&gt;B\n</div>'), html);
  assert.ok(html.includes('<code>&lt;x&gt;\n</code>'), html);
});

test("table alignment as align attributes", () => {
  const { html } = render("| l | c | r | n |\n| :-- | :-: | --: | --- |\n| 1 | 2 | 3 | 4 |\n");
  for (const want of ['<th align="left">l</th>', '<th align="center">c</th>', '<td align="right">3</td>', "<td>4</td>"])
    assert.ok(html.includes(want), `missing ${want}\n${html}`);
  assert.ok(!html.includes("style="), html);
});

test("source lines on nested blocks; block ends exclude trailing blank lines", () => {
  const { html } = render("# H\n\n- a\n- b\n\n  para\n\n> q\n\n| x |\n|---|\n| 1 |\n\n```\nc\n```\n\n---\n\n<div>\nraw\n</div>\n");
  for (const want of [
    '<h1 data-line="0" data-line-end="1" id="h">',
    '<ul data-line="2" data-line-end="6">',
    '<li data-line="3" data-line-end="6">',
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

test("linkTarget", () => {
  for (const [dir, href, want] of [
    ["/d", "#sec-1", "anchor sec-1"],
    ["/d", "https://example.com/a?b#c", "external https://example.com/a?b#c"],
    [null, "mailto:a@b.c", "external mailto:a@b.c"],
    ["/d", "other.md", "document /d/other.md"],
    ["/d", "sub/Notes.MARKDOWN#top", "document /d/sub/Notes.MARKDOWN"],
    ["C:\\Users\\n\\doc", "../my%20file.pdf?x=1", "file C:/Users/n/my file.pdf"],
    ["/d", "C:/x/pic.png", "file C:/x/pic.png"],
    [null, "other.md", "none "],
    ["/d", "javascript:alert(1)", "none "],
    ["/d", "file:///etc/passwd", "none "],
    ["/d", "//host/x", "none "],
    ["/d", "ftp://x.org/a", "none "],
    ["/d", "img/a%20b.png", "file /d/img/a b.png"],
    ["C:\\doc", "C:/Users/n/One Drive/s 1.png", "file C:/Users/n/One Drive/s 1.png"],
    ["/d", "https://x.org/i.png", "external https://x.org/i.png"],
    ["/d", "data:image/png;base64,AA", "none "],
  ] as const) {
    const t = linkTarget(dir, href);
    eq(`${t.kind} ${t.target}`, want, `${dir} + ${href}`);
  }
});

test("linkPath", () => {
  for (const [doc, target, want] of [
    ["/home/a/doc/x.md", "/home/a/doc/img/p.png", "img/p.png"],
    ["/home/a/doc/x.md", "/home/a/pic (1).png", "../pic%20%281%29.png"],
    ["C:\\Users\\n\\doc\\x.md", "C:\\Users\\n\\Pictures\\a b.png", "../Pictures/a%20b.png"],
    ["C:\\Users\\n\\x.md", "D:\\media\\a.png", "D:/media/a.png"],
    ["/home/a/x.md", "/mnt/c/a.png", "/mnt/c/a.png"],
    [null, "/home/a/p.png", "/home/a/p.png"],
  ] as const) {
    eq(linkPath(doc, target), want, `${doc} -> ${target}`);
    eq(localPath(doc && doc.replace(/[\\/][^\\/]*$/, ""), want), target.replace(/\\/g, "/"), `round trip ${target}`);
  }
});

test("lenientPaths", () => {
  const win = "![test](C:\\Users\\me\\One Drive\\Screenshot 2026-12-08 160231.png)";
  eq(lenientPaths(win), "![test](<C:/Users/me/One Drive/Screenshot 2026-12-08 160231.png>)", "windows path");
  eq(/<img src="C:\/Users\/me\/One%20Drive\/Screenshot%202026-12-08%20160231.png" alt="test"/.test(render(win).html), true, render(win).html);
  eq(lenientPaths("[a](my file.pdf) and [b](x.md)"), "[a](<my file.pdf>) and [b](x.md)", "spaced relative path");
  for (const keep of [
    '[a](https://x.y/a b)',
    '[a](x.md "a title")',
    "[a](x.md 'a title')",
    "[a](<already here.md>)",
    "```\n![a](C:\\x y.png)\n```",
    "plain (a b) text",
  ]) eq(lenientPaths(keep), keep, keep);
});

test("charCounts", () => {
  eq(charCounts("", ""), [0, 0, 0], "empty");
  eq(charCounts("# Hi **you**\n", "Hi you\n"), [13, 6, 5], "syntax and trailing newline dropped");
  eq(charCounts("a\n\nb", "a\n\n\nb\n"), [4, 3, 2], "block gaps count once");
  eq(charCounts("👍 é", "👍 é"), [3, 3, 2], "code points, not UTF-16 units");
  const src = "- [link](https://x.y) and `code`\n\n<b>bold</b>";
  const div = render(src).html.replace(/<[^>]*>/g, "");
  eq(charCounts(src, div), [src.length, "link and code\nbold".length, "linkandcodebold".length], "rendered text");
});
