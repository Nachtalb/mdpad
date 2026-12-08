import DOMPurify from "dompurify";
import { render, type Heading } from "./md.ts";
import { imageUrl } from "./shell.ts";

let baseDir: string | null = null;
export const setBase = (filePath: string | null) =>
  (baseDir = filePath && /[\\/]/.test(filePath) ? filePath.replace(/[\\/][^\\/]*$/, "") : null);

function resolve(src: string) {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src) && !/^[a-z]:[\\/]/i.test(src)) return src;
  let path = src;
  try {
    path = decodeURI(src);
  } catch {}
  if (/^([\\/]|[a-z]:[\\/])/i.test(path)) return imageUrl(path);
  return baseDir === null ? src : imageUrl(`${baseDir}/${path.replace(/^\.\//, "")}`);
}

DOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
  // Heading ids are anchors; they cannot clobber document properties.
  if (data.attrName === "id" && /^H[1-6]$/.test(node.nodeName)) data.forceKeepAttr = true;
});
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  const src = node.nodeName === "IMG" && node.getAttribute("src");
  if (src) node.setAttribute("src", resolve(src));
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

export function renderPreview(root: HTMLElement, src: string, dark: boolean, done: () => void): Heading[] {
  const { html, headings } = render(src);
  root.innerHTML = DOMPurify.sanitize(html, { FORBID_TAGS: ["style"] });
  mermaids(root, dark, done);
  return headings;
}
