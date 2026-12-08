export type Edit = { from: number; to: number; insert: string; anchor: number; head: number };
type Mark = { ch: string; n: number; alt?: string; odd?: boolean };

export const BOLD: Mark = { ch: "*", n: 2, alt: "_" };
export const ITALIC: Mark = { ch: "*", n: 1, alt: "_", odd: true };
export const STRIKE: Mark = { ch: "~", n: 2 };
export const CODE: Mark = { ch: "`", n: 1 };

const ws = (c: string | undefined) => c !== undefined && /\s/.test(c);
const punct = (c: string | undefined) => c !== undefined && /[\p{P}\p{S}]/u.test(c);

function runL(doc: string, i: number, ch: string, lo = 0) {
  let k = 0;
  while (i - k - 1 >= lo && doc[i - k - 1] === ch) k++;
  return k;
}
function runR(doc: string, i: number, ch: string, hi = doc.length) {
  let k = 0;
  while (i + k < hi && doc[i + k] === ch) k++;
  return k;
}
// `*` runs of 1 and 3 are italic, 2 and 3 bold, so bold and italic nest.
function isWrapped(m: Mark, l: number, r: number) {
  const k = Math.min(l, r);
  return m.odd ? k % 2 === 1 : k >= m.n;
}
const chars = (m: Mark) => (m.alt ? [m.ch, m.alt] : [m.ch]);

// Non-whitespace run around pos, then its core without surrounding punctuation.
function wordAt(doc: string, pos: number) {
  let ws0 = pos;
  let we = pos;
  while (ws0 > 0 && !ws(doc[ws0 - 1])) ws0--;
  while (we < doc.length && !ws(doc[we])) we++;
  let s = ws0;
  let e = we;
  while (s < e && punct(doc[s])) s++;
  while (e > s && punct(doc[e - 1])) e--;
  return { ws: ws0, we, s, e };
}

export function toggleInline(doc: string, from: number, to: number, m: Mark): Edit {
  const n = m.n;
  if (from === to) {
    const w = wordAt(doc, from);
    if (w.s === w.e) {
      for (const c of chars(m)) {
        const pair = c.repeat(n);
        if (doc.slice(from - n, from) === pair && doc.slice(from, from + n) === pair)
          return { from: from - n, to: from + n, insert: "", anchor: from - n, head: from - n };
      }
      const pair = m.ch.repeat(n);
      return { from, to, insert: pair + pair, anchor: from + n, head: from + n };
    }
    const caret = Math.min(Math.max(from, w.s), w.e);
    for (const c of chars(m)) {
      if (isWrapped(m, runL(doc, w.s, c, w.ws), runR(doc, w.e, c, w.we))) {
        const core = doc.slice(w.s, w.e);
        return { from: w.s - n, to: w.e + n, insert: core, anchor: caret - n, head: caret - n };
      }
    }
    const pair = m.ch.repeat(n);
    const insert = pair + doc.slice(w.s, w.e) + pair;
    return { from: w.s, to: w.e, insert, anchor: caret + n, head: caret + n };
  }
  let s = from;
  let e = to;
  while (s < e && ws(doc[s])) s++;
  while (e > s && ws(doc[e - 1])) e--;
  if (s === e) [s, e] = [from, to];
  const text = doc.slice(s, e);
  for (const c of chars(m)) {
    const l = runR(text, 0, c);
    if (l < text.length && isWrapped(m, l, runL(text, text.length, c))) {
      const insert = text.slice(n, -n);
      return { from: s, to: e, insert, anchor: s, head: s + insert.length };
    }
  }
  for (const c of chars(m)) {
    if (isWrapped(m, runL(doc, s, c), runR(doc, e, c)))
      return { from: s - n, to: e + n, insert: text, anchor: s - n, head: e - n };
  }
  const pair = m.ch.repeat(n);
  return { from: s, to: e, insert: pair + text + pair, anchor: s + n, head: e + n };
}

const LINK = /(!?)\[([^\]]*)\]\(([^()\s]*(?:\s+"[^"]*")?)\)/g;

export function link(doc: string, from: number, to: number, image = false): Edit {
  const ls = doc.lastIndexOf("\n", from - 1) + 1;
  const le = doc.indexOf("\n", from) < 0 ? doc.length : doc.indexOf("\n", from);
  for (const m of doc.slice(ls, le).matchAll(LINK)) {
    const a = ls + m.index;
    const b = a + m[0].length;
    if (from >= a && to <= b && from <= b && (m[1] === "!") === image)
      return { from: a, to: b, insert: m[2], anchor: a, head: a + m[2].length };
  }
  let s = from;
  let e = to;
  if (from === to) ({ s, e } = wordAt(doc, from));
  else {
    while (s < e && ws(doc[s])) s++;
    while (e > s && ws(doc[e - 1])) e--;
  }
  const head = (image ? "![" : "[") + doc.slice(s, e) + "](";
  const url = s + head.length;
  return { from: s, to: e, insert: head + "url)", anchor: url, head: url + 3 };
}

export const isUrl = (t: string) => /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(t) || /^mailto:\S+$/i.test(t);

function inCode(doc: string, pos: number) {
  let fence = false;
  for (const line of doc.slice(0, doc.lastIndexOf("\n", pos - 1) + 1).split("\n"))
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
  if (fence) return true;
  const ls = doc.lastIndexOf("\n", pos - 1) + 1;
  return (doc.slice(ls, pos).match(/`/g)?.length ?? 0) % 2 === 1;
}

export function pasteLink(doc: string, from: number, to: number, text: string): Edit | null {
  const url = text.trim();
  if (from === to || !isUrl(url) || isUrl(doc.slice(from, to).trim()) || inCode(doc, from)) return null;
  let s = from;
  let e = to;
  while (s < e && ws(doc[s])) s++;
  while (e > s && ws(doc[e - 1])) e--;
  const insert = `[${doc.slice(s, e)}](${url})`;
  return { from: s, to: e, insert, anchor: s + insert.length, head: s + insert.length };
}

export type Block = "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "h0" | "bullet" | "ordered" | "task" | "quote";
const PREFIX = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;

function kindOf(marker: string | undefined): Block | null {
  if (!marker) return null;
  if (marker.startsWith("#")) return `h${marker.trim().length}` as Block;
  if (marker.startsWith(">")) return "quote";
  if (/\[[ xX]\]/.test(marker)) return "task";
  return /^\d/.test(marker) ? "ordered" : "bullet";
}

function lineRange(doc: string, from: number, to: number) {
  const ls = doc.lastIndexOf("\n", from - 1) + 1;
  const end = to > from && doc[to - 1] === "\n" ? to - 1 : to;
  const i = doc.indexOf("\n", end);
  return { ls, le: i < 0 ? doc.length : i };
}

// Rewrites each touched line's prefix and maps the selection through the change.
function rewrite(doc: string, from: number, to: number, fn: (line: string, i: number) => [number, string]): Edit {
  const { ls, le } = lineRange(doc, from, to);
  const lines = doc.slice(ls, le).split("\n");
  const out: string[] = [];
  const map = (p: number) => {
    let off = ls;
    let shift = 0;
    for (let i = 0; i < lines.length; i++) {
      const [cut, pre] = fn(lines[i], i);
      if (p <= off + lines[i].length) {
        const col = p - off;
        return off + shift + (col < cut ? pre.length : col - cut + pre.length);
      }
      shift += pre.length - cut;
      off += lines[i].length + 1;
    }
    return p + shift;
  };
  lines.forEach((l, i) => {
    const [cut, pre] = fn(l, i);
    out.push(pre + l.slice(cut));
  });
  return { from: ls, to: le, insert: out.join("\n"), anchor: map(from), head: map(to) };
}

export function toggleBlock(doc: string, from: number, to: number, kind: Block): Edit {
  const { ls, le } = lineRange(doc, from, to);
  const lines = doc.slice(ls, le).split("\n");
  const skip = (l: string) => lines.length > 1 && l.trim() === "";
  const used = lines.filter((l) => !skip(l));
  const off = kind === "h0" || used.every((l) => kindOf(l.match(PREFIX)![2]) === kind);
  let n = 0;
  const numbers = lines.map((l) => (skip(l) ? 0 : ++n));
  return rewrite(doc, from, to, (l, i) => {
    const m = l.match(PREFIX)!;
    if (skip(l)) return [0, ""];
    const indent = m[1];
    const cut = m[0].length;
    if (kind === "h0") return kindOf(m[2])?.startsWith("h") ? [cut, indent] : [0, ""];
    if (off) return [cut, indent];
    const pre =
      kind === "bullet" ? "- "
      : kind === "ordered" ? `${numbers[i]}. `
      : kind === "task" ? "- [ ] "
      : kind === "quote" ? "> "
      : "#".repeat(+kind[1]) + " ";
    return [cut, indent + pre];
  });
}

export function toggleTask(doc: string, from: number): Edit | null {
  const { ls, le } = lineRange(doc, from, from);
  const m = doc.slice(ls, le).match(/^(\s*[-*+]\s+\[)([ xX])\]/);
  if (!m) return null;
  const at = ls + m[1].length;
  return { from: at, to: at + 1, insert: m[2] === " " ? "x" : " ", anchor: from, head: from };
}

export function codeBlock(doc: string, from: number, to: number): Edit {
  const lines = doc.split("\n");
  const lineOf = (p: number) => doc.slice(0, p).split("\n").length - 1;
  const a = lineOf(from);
  const b = lineOf(to > from && doc[to - 1] === "\n" ? to - 1 : to);
  let open = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s{0,3}(```|~~~)/.test(lines[i])) continue;
    if (open < 0) open = i;
    else {
      if (open <= a && b <= i) {
        const start = lines.slice(0, open).join("\n").length + (open ? 1 : 0);
        const inner = lines.slice(open + 1, i).join("\n");
        const end = start + lines.slice(open, i + 1).join("\n").length;
        const shift = lines[open].length + 1;
        const clamp = (p: number) => Math.min(Math.max(p - shift, start), start + inner.length);
        return { from: start, to: end, insert: inner, anchor: clamp(from), head: clamp(to) };
      }
      open = -1;
    }
  }
  const { ls, le } = lineRange(doc, from, to);
  return { from: ls, to: le, insert: "```\n" + doc.slice(ls, le) + "\n```", anchor: from + 4, head: to + 4 };
}

type Align = "" | "l" | "c" | "r";
type Table = { from: number; to: number; rows: string[][]; aligns: Align[]; r: number; c: number; off: number };
type Caret = { r: number; c: number; select?: boolean; off?: number };

// Cells of a table line with the offset of each cell's text; an escaped `\|` stays in its cell.
function cells(line: string) {
  const segs: [number, number][] = [];
  let s = 0;
  for (let i = 0; i <= line.length; i++)
    if (i === line.length || (line[i] === "|" && line[i - 1] !== "\\")) {
      segs.push([s, i]);
      s = i + 1;
    }
  if (line.trimStart().startsWith("|")) segs.shift();
  if (segs.length > 1 && !line.slice(...segs[segs.length - 1]).trim()) segs.pop();
  return segs.map(([a, b]) => {
    const raw = line.slice(a, b);
    return { text: raw.trim(), start: a + raw.length - raw.trimStart().length, end: b };
  });
}
const isSep = (l: string) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l);
const alignOf = (cell: string): Align =>
  cell.startsWith(":") ? (cell.length > 1 && cell.endsWith(":") ? "c" : "l") : cell.endsWith(":") ? "r" : "";

function parseTable(doc: string, pos: number): Table | null {
  const lines = doc.split("\n");
  const at = doc.slice(0, pos).split("\n").length - 1;
  // Pipes inside a code fence are code, not a table.
  const fences = lines.slice(0, at).filter((l) => /^\s{0,3}(```|~~~)/.test(l)).length;
  if (!lines[at].includes("|") || fences % 2) return null;
  let a = at;
  let b = at;
  while (a > 0 && lines[a - 1].includes("|") && lines[a - 1].trim()) a--;
  while (b + 1 < lines.length && lines[b + 1].includes("|") && lines[b + 1].trim()) b++;
  if (b - a < 1 || !isSep(lines[a + 1])) return null;
  const parsed = lines.slice(a, b + 1).map(cells);
  const cols = parsed[0].length;
  const rows = parsed.map((row) => Array.from({ length: cols }, (_, i) => row[i]?.text ?? ""));
  const from = lines.slice(0, a).join("\n").length + (a ? 1 : 0);
  const x = pos - (doc.lastIndexOf("\n", pos - 1) + 1);
  const line = parsed[at - a];
  let c = line.findIndex((cell) => x <= cell.end);
  if (c < 0) c = line.length - 1;
  c = Math.min(Math.max(c, 0), cols - 1);
  const cell = line[c];
  const off = cell ? Math.min(Math.max(x - cell.start, 0), cell.text.length) : 0;
  return { from, to: from + lines.slice(a, b + 1).join("\n").length, rows, aligns: rows[1].map(alignOf), r: at - a, c, off };
}

export const inTable = (doc: string, pos: number) => parseTable(doc, pos) !== null;

// Writes the table back with aligned columns; the caret lands in cell (r, c) of the new rows.
function formatTable(t: Table, rows: string[][], aligns: Align[], at: Caret, extra = ""): Edit {
  const cols = aligns.length;
  const w = Array.from({ length: cols }, (_, i) => Math.max(3, ...rows.map((row, j) => (j === 1 ? 3 : row[i].length))));
  const pad = (s: string, i: number) => {
    const n = w[i] - s.length;
    if (aligns[i] === "r") return " ".repeat(n) + s;
    if (aligns[i] === "c") return " ".repeat(n >> 1) + s + " ".repeat(n - (n >> 1));
    return s + " ".repeat(n);
  };
  const sep = (i: number) => {
    const a = aligns[i];
    return (a === "l" || a === "c" ? ":" : "") + "-".repeat(w[i] - (a === "c" ? 2 : a ? 1 : 0)) + (a === "r" || a === "c" ? ":" : "");
  };
  let caret = 0;
  let len = 0;
  let off = t.from;
  const out = rows.map((row, j) => {
    let s = "|";
    for (let i = 0; i < cols; i++) {
      const cell = j === 1 ? sep(i) : pad(row[i], i);
      if (j === at.r && i === at.c) {
        const text = j === 1 ? cell : row[i];
        const lead = j === 1 ? 0 : cell.indexOf(text) < 0 ? 0 : cell.length - cell.trimStart().length;
        caret = off + s.length + 1 + (text ? lead : 0);
        len = at.select ? text.length : 0;
        if (!at.select) caret += Math.min(at.off ?? 0, text.length);
      }
      s += " " + cell + " |";
    }
    off += s.length + 1;
    return s;
  });
  const insert = out.join("\n") + extra;
  return { from: t.from, to: t.to, insert, anchor: caret, head: caret + len };
}

const blank = (n: number) => Array<string>(n).fill("");

export function tableTab(doc: string, pos: number, back: boolean): Edit | null {
  const t = parseTable(doc, pos);
  if (!t) return null;
  const rows = t.rows.map((r) => [...r]);
  const cols = t.aligns.length;
  let { r, c } = t;
  // From the separator, act as if on the cell next to it: last header / first body cell.
  if (r === 1) [r, c] = back ? [2, 0] : [0, cols - 1];
  if (back) {
    if (--c < 0) [r, c] = [r - 1, cols - 1];
    if (r === 1) r = 0;
    if (r < 0) [r, c] = [0, 0];
  } else if (++c >= cols) {
    [r, c] = [r === 0 ? 2 : r + 1, 0];
    if (r >= rows.length) rows.push(blank(cols));
  }
  return formatTable(t, rows, t.aligns, { r, c, select: true });
}

const HEAD = ["Column 1", "Column 2", "Column 3"];

export function insertTable(doc: string, from: number): Edit {
  const ls = doc.lastIndexOf("\n", from - 1) + 1;
  const le = doc.indexOf("\n", from) < 0 ? doc.length : doc.indexOf("\n", from);
  const t = parseTable(doc, from);
  const empty = !t && !doc.slice(ls, le).trim();
  const at = empty ? ls : (t?.to ?? le);
  const to = empty ? le : at;
  const prev = ls ? doc.slice(doc.lastIndexOf("\n", ls - 2) + 1, ls - 1) : "";
  const before = !empty ? "\n\n" : prev.trim() ? "\n" : "";
  const after = doc.slice(to + 1).split("\n")[0].trim() && to < doc.length ? "\n" : "";
  const blankTable = { from: 0, to: 0, rows: [], aligns: [], r: 0, c: 0, off: 0 };
  const e = formatTable(blankTable, [HEAD, blank(3), blank(3), blank(3)], ["", "", ""], { r: 0, c: 0, select: true });
  const start = at + before.length;
  return { from: at, to, insert: before + e.insert + after, anchor: start + e.anchor, head: start + e.head };
}

type TableFn = (t: Table, rows: string[][], aligns: Align[]) => [string[][], Align[], Caret] | null;
const tableCmd = (fn: TableFn) => (doc: string, from: number): Edit | null => {
  const t = parseTable(doc, from);
  const res = t && fn(t, t.rows.map((r) => [...r]), [...t.aligns]);
  return res && formatTable(t!, res[0], res[1], res[2]);
};
const keep = (t: Table, r = t.r, c = t.c): Caret => ({ r, c, off: t.off });
const lastRow = (rows: string[][]) => rows.length - 1;

export const insertRow = (below: boolean) =>
  tableCmd((t, rows, aligns) => {
    if (!below && t.r < 2) return null;
    const at = below ? Math.max(t.r + 1, 2) : t.r;
    rows.splice(at, 0, blank(aligns.length));
    return [rows, aligns, { r: at, c: t.c }];
  });

export const insertColumn = (right: boolean) =>
  tableCmd((t, rows, aligns) => {
    const at = t.c + (right ? 1 : 0);
    rows.forEach((row, j) => row.splice(at, 0, j === 0 ? "Column" : j === 1 ? "---" : ""));
    aligns.splice(at, 0, "");
    return [rows, aligns, { r: 0, c: at, select: true }];
  });

export const deleteRow = tableCmd((t, rows, aligns) => {
  if (t.r < 2) return null;
  rows.splice(t.r, 1);
  return [rows, aligns, { r: Math.min(t.r, lastRow(rows)) < 2 ? 0 : Math.min(t.r, lastRow(rows)), c: t.c, off: 0 }];
});

export const deleteColumn = tableCmd((t, rows, aligns) => {
  if (aligns.length < 2) return null;
  rows.forEach((row) => row.splice(t.c, 1));
  aligns.splice(t.c, 1);
  return [rows, aligns, { r: t.r, c: Math.min(t.c, aligns.length - 1), off: 0 }];
});

export const alignColumn = (a: Exclude<Align, "">) =>
  tableCmd((t, rows, aligns) => {
    aligns[t.c] = aligns[t.c] === a ? "" : a;
    return [rows, aligns, keep(t)];
  });

export const moveRow = (down: boolean) =>
  tableCmd((t, rows, aligns) => {
    const to = t.r + (down ? 1 : -1);
    if (t.r < 2 || to < 2 || to > lastRow(rows)) return null;
    [rows[t.r], rows[to]] = [rows[to], rows[t.r]];
    return [rows, aligns, keep(t, to)];
  });

export const moveColumn = (right: boolean) =>
  tableCmd((t, rows, aligns) => {
    const to = t.c + (right ? 1 : -1);
    if (to < 0 || to >= aligns.length) return null;
    for (const row of [...rows, aligns]) [row[t.c], row[to]] = [row[to], row[t.c]];
    return [rows, aligns, keep(t, t.r, to)];
  });

// Enter goes down a column, adding a row at the end; on an empty last row it leaves the table.
export function tableEnter(doc: string, from: number, to: number): Edit | null {
  const t = from === to ? parseTable(doc, from) : null;
  if (!t) return null;
  const rows = t.rows.map((r) => [...r]);
  if (t.r >= 2 && t.r === lastRow(rows) && rows[t.r].every((c) => !c)) {
    rows.pop();
    const e = formatTable(t, rows, t.aligns, { r: 0, c: 0 }, "\n\n");
    return { ...e, anchor: e.from + e.insert.length, head: e.from + e.insert.length };
  }
  const r = t.r < 2 ? 2 : t.r + 1;
  if (r > lastRow(rows)) rows.push(blank(t.aligns.length));
  return formatTable(t, rows, t.aligns, { r, c: t.c, select: true });
}

// Applied on save: no trailing blanks on any line, exactly one newline at the end.
export function tidy(doc: string): { from: number; to: number; insert: string }[] {
  const end = doc.replace(/\s+$/, "").length;
  const out: { from: number; to: number; insert: string }[] = [];
  for (const m of doc.slice(0, end).matchAll(/[ \t]+$/gm)) out.push({ from: m.index, to: m.index + m[0].length, insert: "" });
  if (end && doc.slice(end) !== "\n") out.push({ from: end, to: doc.length, insert: "\n" });
  return out;
}

// Enter at the end of an opening fence that nothing closes yet adds the closing one.
export function fenceEnter(doc: string, from: number, to: number): Edit | null {
  if (from !== to) return null;
  const start = doc.lastIndexOf("\n", from - 1) + 1;
  const eol = doc.indexOf("\n", from);
  if (eol !== -1 && eol !== from) return null;
  if (eol === -1 && from !== doc.length) return null;
  const m = /^( {0,3})(`{3,}|~{3,})[^`]*$/.exec(doc.slice(start, from));
  if (!m) return null;
  const fences = (t: string) => t.match(/^ {0,3}(`{3,}|~{3,})/gm)?.length ?? 0;
  if (fences(doc.slice(0, start)) % 2 || fences(doc) % 2 === 0) return null;
  return { from, to, insert: `\n${m[1]}\n${m[1]}${m[2]}`, anchor: from + 1 + m[1].length, head: from + 1 + m[1].length };
}
