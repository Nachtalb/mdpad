import MarkdownIt from "markdown-it";
import taskLists from "markdown-it-task-lists";

export type Heading = { level: number; text: string; id: string; line: number };

const md = new MarkdownIt({ html: true, linkify: true }).use(taskLists);
const esc = md.utils.escapeHtml;

export const slug = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replace(/ /g, "-");

export function slugger() {
  const seen = new Map<string, number>();
  return (text: string) => {
    const base = slug(text);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
}

const inlineText = (t: { children: { type: string; content: string }[] | null }) =>
  (t.children ?? [])
    .filter((c) => c.type === "text" || c.type === "code_inline")
    .map((c) => c.content)
    .join("");

md.core.ruler.push("mdpad", (state) => {
  const id = slugger();
  const headings: Heading[] = [];
  const lines = state.src.split("\n");
  state.tokens.forEach((t, i) => {
    if (t.map && t.nesting !== -1) {
      // Trailing blank lines belong to the gap before the next block, not to this one's end.
      let end = t.map[1];
      while (end > t.map[0] + 1 && !lines[end - 1]?.trim()) end--;
      t.attrSet("data-line", String(t.map[0]));
      t.attrSet("data-line-end", String(end));
    }
    // The sanitiser drops style attributes, so column alignment travels as align.
    const align = /^text-align:(\w+)$/.exec(String(t.attrGet("style")));
    if (align) {
      t.attrs = t.attrs!.filter(([k]) => k !== "style");
      t.attrSet("align", align[1]);
    }
    if (t.type !== "heading_open") return;
    const text = inlineText(state.tokens[i + 1]);
    const h = { level: +t.tag[1], text, id: id(text), line: t.map![0] };
    t.attrSet("id", h.id);
    headings.push(h);
  });
  state.env.headings = headings;
});

md.renderer.rules.fence = (tokens, i, _o, _e, self) => {
  const t = tokens[i];
  const lang = t.info.trim().split(/\s+/)[0];
  if (lang === "mermaid") return `<div class="mermaid"${self.renderAttrs(t)}>${esc(t.content)}</div>\n`;
  // Plain here; the preview colours the block once its grammar is loaded.
  return `<pre${self.renderAttrs(t)}><code${lang ? ` class="language-${esc(lang)}"` : ""}>${esc(t.content)}</code></pre>\n`;
};

// Raw HTML keeps its own attributes; markers before and after carry its source lines.
md.renderer.rules.html_block = (tokens, i) => {
  const [a, b] = tokens[i].map!;
  return `<div class="line" data-line="${a}"></div>${tokens[i].content}<div class="line" data-line="${b}"></div>`;
};

// Absolute, `..`-free path of a local image (the asset scope rejects `..`); null for URLs.
export function localPath(dir: string | null, src: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src) && !/^[a-z]:[\\/]/i.test(src)) return null;
  let path = src;
  try {
    path = decodeURI(src);
  } catch {}
  if (!/^([\\/]|[a-z]:[\\/])/i.test(path)) {
    if (dir === null) return null;
    path = `${dir}/${path}`;
  }
  const out: string[] = [];
  for (const part of path.split(/[\\/]+/))
    if (part === "..") out.length > 1 && out.pop();
    else if (part !== ".") out.push(part);
  return out.join("/");
}

export const isMd = (name: string) => /\.(md|markdown|mdown|mkd|txt)$/i.test(name);

export type LinkTarget = { kind: "anchor" | "external" | "document" | "file" | "none"; target: string };

// What a click on a preview link does; dir is the open document's directory.
export function linkTarget(dir: string | null, href: string): LinkTarget {
  if (href.startsWith("#")) return { kind: "anchor", target: href.slice(1) };
  if (/^(https?:\/\/|mailto:)/i.test(href)) return { kind: "external", target: href };
  const path = localPath(dir, href.replace(/[?#].*$/, ""));
  if (!path) return { kind: "none", target: "" };
  return { kind: isMd(path) ? "document" : "file", target: path };
}

// Link destination for a dropped file: relative to the document when they share a root.
export function linkPath(docPath: string | null, target: string): string {
  const t = target.replace(/\\/g, "/").split("/");
  const d = docPath && /[\\/]/.test(docPath) ? docPath.replace(/\\/g, "/").split("/").slice(0, -1) : [];
  let i = 0;
  while (i < d.length && i < t.length - 1 && d[i] === t[i]) i++;
  const rel = i < 2 ? t : [...Array(d.length - i).fill(".."), ...t.slice(i)];
  return encodeURI(rel.join("/")).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));
}

// Markdown ends a link destination at a space and eats backslashes, so a pasted
// Windows or spaced path is rewritten to the <...> form. Line count stays the same.
export function lenientPaths(src: string): string {
  let fence = false;
  return src
    .split("\n")
    .map((line) => {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) fence = !fence;
      if (fence) return line;
      return line.replace(/(\]\()([^()<>"'\n]*[\\ ][^()<>"'\n]*)(\))/g, (m, a, dest: string, b) =>
        /^[a-z][a-z0-9+.-]+:/i.test(dest) || !dest.trim() ? m : `${a}<${dest.trim().replace(/\\/g, "/")}>${b}`,
      );
    })
    .join("\n");
}

// Characters: of the source, of the rendered text (no Markdown or HTML syntax), and of that without whitespace.
export function charCounts(doc: string, text: string): [number, number, number] {
  const len = (s: string) => [...s].length;
  const plain = text.replace(/\n{2,}/g, "\n").trim();
  return [len(doc), len(plain), len(plain.replace(/\s/g, ""))];
}

export function render(src: string): { html: string; headings: Heading[] } {
  const env = { headings: [] as Heading[] };
  return { html: md.render(lenientPaths(src), env), headings: env.headings };
}
