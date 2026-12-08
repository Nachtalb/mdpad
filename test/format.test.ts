import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOLD, CODE, ITALIC, STRIKE, alignColumn, codeBlock, deleteColumn, deleteRow, fenceEnter, insertColumn, insertRow, insertTable, link,
  moveColumn, moveRow, pasteLink, tableEnter, tableTab, tidy, toggleBlock, toggleInline, toggleTask,
  type Block, type Edit,
} from "../src/format.ts";

// "‸" marks a caret, "«…»" a selection, in both input and expected output.
function parse(s: string) {
  const c = s.indexOf("‸");
  if (c >= 0) return { doc: s.replace("‸", ""), from: c, to: c };
  const a = s.indexOf("«");
  const b = s.indexOf("»") - 1;
  return { doc: s.replace("«", "").replace("»", ""), from: a, to: b };
}
function show(doc: string, e: Edit | null) {
  if (!e) return null;
  const d = doc.slice(0, e.from) + e.insert + doc.slice(e.to);
  const [a, b] = [Math.min(e.anchor, e.head), Math.max(e.anchor, e.head)];
  return a === b ? d.slice(0, a) + "‸" + d.slice(a) : d.slice(0, a) + "«" + d.slice(a, b) + "»" + d.slice(b);
}
function check(name: string, fn: (doc: string, from: number, to: number) => Edit | null, cases: [string, string | null][]) {
  test(name, () => {
    for (const [input, want] of cases) {
      const { doc, from, to } = parse(input);
      const got = show(doc, fn(doc, from, to));
      assert.equal(got, want, `${name}: ${JSON.stringify(input)}\n  actual:   ${JSON.stringify(got)}\n  expected: ${JSON.stringify(want)}`);
    }
  });
}

const bold = (d: string, f: number, t: number) => toggleInline(d, f, t, BOLD);
const italic = (d: string, f: number, t: number) => toggleInline(d, f, t, ITALIC);

check("bold", bold, [
  ["a «word» b", "a **«word»** b"],
  ["a « word » b", "a  **«word»**  b"],
  ["a **«word»** b", "a «word» b"],
  ["a «**word**» b", "a «word» b"],
  ["a wo‸rd b", "a **wo‸rd** b"],
  ["a **wo‸rd** b", "a wo‸rd b"],
  ["a word‸, b", "a **word‸**, b"],
  ["(‸word)", "(**‸word**)"],
  ["a ‸ b", "a **‸** b"],
  ["a **‸** b", "a ‸ b"],
  ["‸", "**‸**"],
  ["a __wo‸rd__ b", "a wo‸rd b"],
  ["a ***«x»*** b", "a *«x»* b"],
  ["***x‸***", "*x‸*"],
]);

check("italic", italic, [
  ["«word»", "*«word»*"],
  ["*«word»*", "«word»"],
  ["«*word*»", "«word»"],
  ["wo‸rd", "*wo‸rd*"],
  ["*wo‸rd*", "wo‸rd"],
  ["_wo‸rd_", "wo‸rd"],
  ["**«x»**", "***«x»***"],
  ["**x‸**", "***x‸***"],
  ["***«x»***", "**«x»**"],
  ["‸", "*‸*"],
  ["*‸*", "‸"],
]);

check("strike", (d, f, t) => toggleInline(d, f, t, STRIKE), [
  ["«gone»", "~~«gone»~~"],
  ["~~go‸ne~~", "go‸ne"],
  ["‸", "~~‸~~"],
]);

check("code", (d, f, t) => toggleInline(d, f, t, CODE), [
  ["call «fn()» now", "call `«fn()»` now"],
  ["`«x»`", "«x»"],
  ["`x‸`", "x‸"],
  ["‸", "`‸`"],
  ["`‸`", "‸"],
]);

check("link", (d, f, t) => link(d, f, t), [
  ["see «docs» here", "see [docs](«url») here"],
  ["see « docs » here", "see  [docs](«url»)  here"],
  ["see do‸cs here", "see [docs](«url») here"],
  ["‸", "[](«url»)"],
  ["see [do‸cs](http://x.y) here", "see «docs» here"],
  ["[a](u) and [b‸](v)", "[a](u) and «b»"],
]);

check("image", (d, f, t) => link(d, f, t, true), [
  ["«cat»", "![cat](«url»)"],
  ["![c‸at](x.png)", "«cat»"],
]);

const paste = (text: string) => (d: string, f: number, t: number) => pasteLink(d, f, t, text);
check("paste url onto selection", paste("https://example.com/a?b=1"), [
  ["read «the docs» now", "read [the docs](https://example.com/a?b=1)‸ now"],
  ["read « docs »", "read  [docs](https://example.com/a?b=1)‸ "],
  ["read ‸ now", null],
  ["«https://old.example»", null],
  ["`co«de»`", null],
  ["```\n«code»\n```", null],
  ["```\nx\n```\n«after»", "```\nx\n```\n[after](https://example.com/a?b=1)‸"],
]);
check("paste mailto", paste("mailto:a@b.c"), [["«mail me»", "[mail me](mailto:a@b.c)‸"]]);
check("paste non-url", paste("just text"), [["«x»", null]]);
check("paste url with spaces", paste("https://a.b c"), [["«x»", null]]);

const block = (k: Block) => (d: string, f: number, t: number) => toggleBlock(d, f, t, k);
check("heading", block("h2"), [
  ["Tit‸le", "## Tit‸le"],
  ["## Tit‸le", "Tit‸le"],
  ["# Tit‸le", "## Tit‸le"],
  ["- Tit‸le", "## Tit‸le"],
]);
check("heading remove", block("h0"), [["### Tit‸le", "Tit‸le"], ["Tit‸le", "Tit‸le"]]);
check("bullet", block("bullet"), [
  ["«a\nb»", "- «a\n- b»"],
  ["- «a\n- b»", "«a\nb»"],
  ["1. «a\n2. b»", "- «a\n- b»"],
  ["«a\n\nb»", "- «a\n\n- b»"],
  ["‸", "- ‸"],
  ["  in‸dent", "  - in‸dent"],
]);
check("ordered", block("ordered"), [
  ["«a\nb\nc»", "1. «a\n2. b\n3. c»"],
  ["- «a\n- b»", "1. «a\n2. b»"],
  ["1. «a\n2. b»", "«a\nb»"],
]);
check("task", block("task"), [
  ["«a\nb»", "- [ ] «a\n- [ ] b»"],
  ["- «a»", "- [ ] «a»"],
  ["- [x] «a»", "«a»"],
]);
check("quote", block("quote"), [
  ["«a\nb»", "> «a\n> b»"],
  ["> «a\n> b»", "«a\nb»"],
  ["# «a»", "> «a»"],
]);
check("task toggle", (d, f) => toggleTask(d, f), [
  ["- [ ] do‸ it", "- [x] do‸ it"],
  ["- [x] do‸ it", "- [ ] do‸ it"],
  ["no‸ task", null],
]);
check("code block", codeBlock, [
  ["«a\nb»", "```\n«a\nb»\n```"],
  ["‸", "```\n‸\n```"],
  ["x\n```\nco‸de\n```\ny", "x\nco‸de\ny"],
  ["```js\na\n```\n«b»", "```js\na\n```\n```\n«b»\n```"],
]);

const tab = (back: boolean) => (d: string, f: number) => tableTab(d, f, back);
check("table tab", tab(false), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |", "| a   | b   |\n| --- | --- |\n| 1   | «2»   |"],
  ["| a | bb‸bb |\n|-|-|\n| 1 | 2 |", "| a   | bbbb |\n| --- | ---- |\n| «1»   | 2    |"],
  ["| a | b |\n|:-|-:|\n| 1 | 2‸ |", "| a   |   b |\n| :-- | --: |\n| 1   |   2 |\n| ‸    |     |"],
  ["text‸", null],
  ["```\n| a | b |\n|---|---|\n| 1‸ | 2 |\n```", null],
  ["| a | b |\n|-‸--|---|\n| 1 | 2 |", "| a   | b   |\n| --- | --- |\n| «1»   | 2   |"],
  ["| a | b |\n|---|---‸|", "| a   | b   |\n| --- | --- |\n| ‸    |     |"],
]);
check("table shift-tab", tab(true), [
  ["| a | b |\n|---|-‸--|\n| 1 | 2 |", "| a   | «b»   |\n| --- | --- |\n| 1   | 2   |"],
  ["| a | b |\n|---|---|\n| 1 | 2‸ |", "| a   | b   |\n| --- | --- |\n| «1»   | 2   |"],
  ["| a | b |\n|---|---|\n| ‸1 | 2 |", "| a   | «b»   |\n| --- | --- |\n| 1   | 2   |"],
]);

check("table insertTable", (d, f) => insertTable(d, f), [
  ["‸", "| «Column 1» | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |"],
  ["para‸", "para\n\n| «Column 1» | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |"],
  ["para\n‸", "para\n\n| «Column 1» | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |"],
  ["para\n\n‸\nnext", "para\n\n| «Column 1» | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |\n\nnext"],
  ["pa‸ra\nnext", "para\n\n| «Column 1» | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |\n\nnext"],
]);
check("table rowBelow", insertRow(true), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n| ‸    |     |\n| 3   | 4   |"],
  ["| a‸ | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| ‸    |     |\n| 1   | 2   |\n| 3   | 4   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4‸ |", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n| 3   | 4   |\n|     | ‸    |"],
  ["text‸", null],
]);
check("table rowAbove", insertRow(false), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| ‸    |     |\n| 1   | 2   |\n| 3   | 4   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3‸ | 4 |", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n| ‸    |     |\n| 3   | 4   |"],
  ["| a‸ | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", null],
  ["| a | b |\n|---‸|---|\n| 1 | 2 |\n| 3 | 4 |", null],
]);
check("table colRight", insertColumn(true), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| a   | «Column» | b   |\n| --- | ------ | --- |\n| 1   |        | 2   |\n| 3   |        | 4   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4‸ |", "| a   | b   | «Column» |\n| --- | --- | ------ |\n| 1   | 2   |        |\n| 3   | 4   |        |"],
]);
check("table colLeft", insertColumn(false), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| «Column» | a   | b   |\n| ------ | --- | --- |\n|        | 1   | 2   |\n|        | 3   | 4   |"],
]);
check("table deleteRow", deleteRow, [
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3‸ | 4 |", "| a   | b   |\n| --- | --- |\n| ‸1   | 2   |"],
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| ‸3   | 4   |"],
  ["| a‸ | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", null],
  ["| a |\n|---|\n| 1‸ |", "| ‸a   |\n| --- |"],
]);
check("table deleteCol", deleteColumn, [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| b   |\n| --- |\n| ‸2   |\n| 4   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4‸ |", "| a   |\n| --- |\n| 1   |\n| ‸3   |"],
  ["| a |\n|---|\n| 1‸ |", null],
  ["x‸", null],
]);
check("table alignR", alignColumn("r"), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "|   a | b   |\n| --: | --- |\n|   1‸ | 2   |\n|   3 | 4   |"],
  ["| a | b |\n|--:|---|\n| 1‸ | 2 |", "| a   | b   |\n| --- | --- |\n| 1‸   | 2   |"],
]);
check("table alignC", alignColumn("c"), [
  ["| abcde | b |\n|---|---|\n| 1‸ | 2 |", "| abcde | b   |\n| :---: | --- |\n|   1‸   | 2   |"],
]);
check("table alignL", alignColumn("l"), [
  ["| a | b‸ |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", "| a   | b‸   |\n| --- | :-- |\n| 1   | 2   |\n| 3   | 4   |"],
]);
check("table moveRowUp", moveRow(false), [
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3‸ | 4 |", "| a   | b   |\n| --- | --- |\n| 3‸   | 4   |\n| 1   | 2   |"],
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", null],
  ["| a‸ | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", null],
]);
check("table moveRowDown", moveRow(true), [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| 3   | 4   |\n| 1‸   | 2   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3‸ | 4 |", null],
]);
check("table moveColRight", moveColumn(true), [
  ["| a | b |\n|:--|---|\n| 1‸ | 2 |", "| b   | a   |\n| --- | :-- |\n| 2   | 1‸   |"],
  ["| a | b |\n|---|---|\n| 1 | 2‸ |\n| 3 | 4 |", null],
]);
check("table moveColLeft", moveColumn(false), [
  ["| a | b |\n|---|---|\n| 1 | 2‸ |\n| 3 | 4 |", "| b   | a   |\n| --- | --- |\n| 2‸   | 1   |\n| 4   | 3   |"],
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", null],
]);
check("table enter", tableEnter, [
  ["| a | b |\n|---|---|\n| 1‸ | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n| «3»   | 4   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4‸ |", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n| 3   | 4   |\n|     | ‸    |"],
  ["| a‸ | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |", "| a   | b   |\n| --- | --- |\n| «1»   | 2   |\n| 3   | 4   |"],
  ["| a | b |\n|---|---|\n| 1 | 2 |\n|  ‸ |   |", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n\n‸"],
  ["| a | b |\n|---|---|\n|‸   |   |\nafter", "| a   | b   |\n| --- | --- |\n\n‸\nafter"],
  ["text‸", null],
]);

test("tidy", () => {
  const run = (d: string) => tidy(d).reduceRight((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), d);
  for (const [input, want] of [
    ["a  \nb\t \n\nc", "a\nb\n\nc\n"],
    ["a\n\n\n  \n", "a\n"],
    ["a\n", "a\n"],
    ["  a b  ", "  a b\n"],
    ["", ""],
    [" \n ", " \n "],
  ]) assert.equal(run(input), want, JSON.stringify(input));
  assert.deepEqual(tidy("a\nb\n"), []);
});

check("fence enter", fenceEnter, [
  ["```js‸", "```js\n‸\n```"],
  ["text\n\n~~~‸\nmore", "text\n\n~~~\n‸\n~~~\nmore"],
  ["  ```‸", "  ```\n  ‸\n  ```"],
  ["```\ncode\n```\n\n```py‸\n\n```\nx\n```", "```\ncode\n```\n\n```py\n‸\n```\n\n```\nx\n```"],
  ["```\ncode\n```‸", null],
  ["```js‸\ncode\n```", null],
  ["``‸", null],
  ["```‸js", null],
  ["a ```‸", null],
]);
