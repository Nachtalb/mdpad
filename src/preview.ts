import DOMPurify from "dompurify";
import { localPath, render, type Heading } from "./md.ts";
import { imageUrl } from "./shell.ts";
import { langId, load, tokens } from "./highlight.ts";

let baseDir: string | null = null;
export const base = () => baseDir;
export const setBase = (filePath: string | null) =>
  (baseDir = filePath && /[\\/]/.test(filePath) ? filePath.replace(/[\\/][^\\/]*$/, "") : null);

// Modelled on GitHub's Markdown sanitiser: nothing that submits, embeds or restyles the app.
const PURIFY = {
  ALLOWED_TAGS: (
    "h1 h2 h3 h4 h5 h6 p br hr blockquote pre code kbd samp var tt span div a img picture source figure figcaption " +
    "strong b em i u s strike del ins mark small sub sup q cite abbr dfn time ruby rt rp bdo wbr ul ol li dl dt dd " +
    "table thead tbody tfoot tr th td caption colgroup col details summary input"
  ).split(" "),
  ALLOWED_ATTR: (
    "href src srcset alt title width height align valign colspan rowspan start reversed type checked disabled open " +
    "lang dir datetime cite class data-line data-line-end"
  ).split(" "),
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};
// Classes markdown-it, the task-list plugin and the mermaid placeholder emit; no app class can be borrowed.
const CLASS = /^(language-\S+|task-list-item|task-list-item-checkbox|contains-task-list|mermaid|line)$/;

const decoded = (s: string) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};
// An image's source as written, so a click can open the original and not the asset URL.
const sources = new WeakMap<Element, string>();

// Own instance: mermaid sanitises its labels with the shared one, where these hooks would strip its classes.
const purify = DOMPurify(window);
purify.addHook("uponSanitizeAttribute", (node, data) => {
  // Heading ids are anchors; they cannot clobber document properties.
  if (data.attrName === "id" && /^H[1-6]$/.test(node.nodeName)) data.forceKeepAttr = true;
  if (data.attrName === "class") data.attrValue = data.attrValue.split(/\s+/).filter((c) => CLASS.test(c)).join(" ");
  if (data.attrName === "type" && data.attrValue.toLowerCase() !== "checkbox") data.keepAttr = false;
  // A local path skips the URI check, which reads `C:/x.png` as an unknown scheme `c:`; it is
  // resolved below (forceKeepAttr keeps the attribute as it was, ignoring attrValue).
  if (node.nodeName === "IMG" && data.attrName === "src") {
    sources.set(node, data.attrValue);
    if (localPath(baseDir, data.attrValue)) data.forceKeepAttr = true;
  }
});
purify.addHook("afterSanitizeAttributes", (node) => {
  // The only input a document may hold is the task list's read-only checkbox.
  if (node.nodeName === "INPUT") {
    if (node.getAttribute("type") !== "checkbox") return node.remove();
    node.setAttribute("disabled", "");
  }
  const src = sources.get(node);
  const path = src && localPath(baseDir, src);
  if (path) node.setAttribute("src", imageUrl(path));
  if (src && node.hasAttribute("src")) {
    node.setAttribute("data-src", src);
    if (!node.getAttribute("title")) node.setAttribute("title", node.getAttribute("alt") || decoded(src));
  }
  const href = node.nodeName === "A" && node.getAttribute("href");
  if (href && !node.getAttribute("title")) node.setAttribute("title", href);
});

const svgs = new Map<string, string>();
const pending = new Set<string>();
let wanted = new Set<string>();
let queue = Promise.resolve();
let seq = 0;

function mermaids(root: HTMLElement, dark: boolean, done: () => void) {
  wanted = new Set();
  for (const d of root.querySelectorAll<HTMLElement>("div.mermaid")) {
    const src = d.textContent ?? "";
    const key = (dark ? "dark\n" : "light\n") + src;
    wanted.add(key);
    const svg = svgs.get(key);
    if (svg !== undefined) {
      d.innerHTML = svg;
      d.classList.add("done");
      continue;
    }
    if (pending.has(key)) continue;
    pending.add(key);
    queue = queue.then(async () => {
      if (wanted.has(key)) {
        const { default: m } = await import("mermaid");
        m.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "default", suppressErrorRendering: true });
        const id = `mermaid-${seq++}`;
        try {
          svgs.set(key, (await m.render(id, src)).svg);
        } catch (e) {
          const msg = String((e as Error)?.message ?? e).replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
          svgs.set(key, `<pre class="mermaid-error">${msg}</pre>`);
          document.getElementById(`d${id}`)?.remove();
        }
        done();
      }
      pending.delete(key);
    });
  }
}

export const mermaidIdle = () => queue;

const escape = (t: string) => t.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

// Colours a code block when its grammar is loaded; otherwise loads it and asks for a re-render.
function highlight(code: HTMLElement, done: () => void) {
  const id = langId(code.className.replace(/^language-/, ""));
  if (!id) return;
  const t = tokens(code.textContent ?? "", id);
  if (!t) return void load(id).then(done);
  code.innerHTML = t.map((line) => line.map((k) => `<span class="sk" style="${k.style}">${escape(k.content)}</span>`).join("")).join("\n");
}

export function renderPreview(root: HTMLElement, src: string, dark: boolean, done: () => void): { headings: Heading[]; text: string } {
  const { html, headings } = render(src);
  const next = document.createElement("div");
  next.innerHTML = purify.sanitize(html, PURIFY);
  const text = next.textContent ?? "";
  // Unchanged code blocks keep their node, so they neither re-tokenise nor flicker.
  const key = (pre: HTMLElement) => `${pre.firstElementChild?.className}\n${pre.textContent}`;
  const old = new Map<string, HTMLElement[]>();
  for (const pre of root.querySelectorAll<HTMLElement>("pre:has(.sk)"))
    old.set(key(pre), [...(old.get(key(pre)) ?? []), pre]);
  for (const pre of next.querySelectorAll<HTMLElement>("pre")) {
    const keep = old.get(key(pre))?.shift();
    const code = pre.querySelector<HTMLElement>("code[class^=language-]");
    if (!keep) {
      if (code) highlight(code, done);
      continue;
    }
    for (const a of ["data-line", "data-line-end"]) keep.setAttribute(a, pre.getAttribute(a) ?? "");
    pre.replaceWith(keep);
  }
  const open = [...root.querySelectorAll("details")].map((d) => d.open);
  root.replaceChildren(...next.childNodes);
  root.querySelectorAll("details").forEach((d, i) => (d.open ||= open[i] ?? false));
  mermaids(root, dark, done);
  return { headings, text };
}

const MARK = "\uE000";
const tpl = document.createElement("template");

export type Spot = { el: HTMLElement; node?: Text; offset: number; after: boolean };

// Where the editor caret is in the preview. Exact when rendering the source with a marker at the
// caret leaves its block's text unchanged (the caret is in text, not in syntax); else the line's block.
export function locate(root: HTMLElement, src: string, pos: number, line: number): Spot | null {
  const live = root.querySelectorAll<HTMLElement>("[data-line]");
  if (src.length < 300_000 && !src.includes(MARK)) {
    tpl.innerHTML = render(src.slice(0, pos) + MARK + src.slice(pos)).html;
    const walk = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
    let mark: Text | null = null;
    while (!mark && walk.nextNode()) if ((walk.currentNode as Text).data.includes(MARK)) mark = walk.currentNode as Text;
    const t = mark?.parentElement?.closest<HTMLElement>("[data-line]");
    const el = t && live[[...tpl.content.querySelectorAll("[data-line]")].indexOf(t)];
    if (t && el && el.tagName === t.tagName && el.dataset.line === t.dataset.line && el.textContent === t.textContent!.replace(MARK, "")) {
      const before = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
      let offset = mark!.data.indexOf(MARK);
      while (before.nextNode() !== mark) offset += (before.currentNode as Text).length;
      const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const node = texts.currentNode as Text;
        if (offset <= node.length) return { el, node, offset, after: false };
        offset -= node.length;
      }
    }
  }
  let el: HTMLElement | undefined;
  for (const e of live) if (+e.dataset.line! <= line) el = e;
  el ??= live[0];
  if (!el) return null;
  // A raw-HTML marker stands for the element after it.
  if (!el.dataset.lineEnd && el.nextElementSibling instanceof HTMLElement) el = el.nextElementSibling;
  return { el, offset: 0, after: !!el.dataset.lineEnd && line >= +el.dataset.lineEnd };
}
