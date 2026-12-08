import "./style.css";
import { actions, createEditor, run, type Action } from "./editor.ts";
import { renderPreview } from "./preview.ts";
import { openExternal } from "./shell.ts";

const $ = (id: string) => document.getElementById(`mdpad-${id}`)!;
const content = $("content");
const preview = $("preview");
const editorPane = $("editor");

const tools: [Action, string, string][] = [
  ["bold", "Bold", "Ctrl+B"],
  ["italic", "Italic", "Ctrl+I"],
  ["strike", "Strikethrough", "Ctrl+Shift+X"],
  ["code", "Inline code", "Ctrl+E"],
  ["link", "Link", "Ctrl+K"],
  ["image", "Image", "Ctrl+Shift+I"],
  ["h1", "Heading 1", "Ctrl+1"],
  ["h2", "Heading 2", "Ctrl+2"],
  ["h3", "Heading 3", "Ctrl+3"],
  ["bullet", "Bullet list", "Ctrl+Shift+8"],
  ["ordered", "Numbered list", "Ctrl+Shift+7"],
  ["task", "Task list", "Ctrl+Shift+9"],
  ["quote", "Quote", "Ctrl+Shift+."],
  ["codeBlock", "Code block", "Ctrl+Shift+C"],
];
for (const [a, name, key] of tools) {
  const b = document.createElement("button");
  b.textContent = name;
  b.title = `${name} (${key})`;
  b.setAttribute("aria-label", b.title);
  b.onclick = () => {
    run(view, actions[a]);
    view.focus();
  };
  $("toolbar").append(b);
}

type Mode = "editor" | "split" | "preview";
const modes: Mode[] = ["editor", "split", "preview"];
const viewButtons = modes.map((m) => {
  const b = document.createElement("button");
  b.textContent = m;
  b.title = `${m[0].toUpperCase() + m.slice(1)} view (Ctrl+\\ cycles)`;
  b.setAttribute("aria-label", b.title);
  b.onclick = () => setMode(m);
  $("toolbar").append(b);
  return b;
});
let mode: Mode = "split";
function setMode(m: Mode) {
  mode = m;
  document.body.dataset.view = m;
  localStorage.setItem("mdpad.view", m);
  viewButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(modes[i] === m)));
  if (m === "preview") preview.focus({ preventScroll: true });
  else view.focus();
}

const main = $("main");
const setSplit = (pct: number) => {
  main.style.setProperty("--split", `${pct}%`);
  localStorage.setItem("mdpad.split", String(pct));
};
const divider = $("divider");
divider.addEventListener("pointerdown", (e) => {
  divider.setPointerCapture(e.pointerId);
  const move = (ev: PointerEvent) => {
    const r = editorPane.getBoundingClientRect();
    const w = r.width + preview.getBoundingClientRect().width;
    setSplit(Math.min(85, Math.max(15, ((ev.clientX - r.left) / w) * 100)));
  };
  divider.addEventListener("pointermove", move);
  divider.addEventListener("pointerup", () => divider.removeEventListener("pointermove", move), { once: true });
});
divider.addEventListener("dblclick", () => setSplit(50));

window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && (e.key === "\\" || e.code === "Backslash")) {
    e.preventDefault();
    setMode(modes[(modes.indexOf(mode) + 1) % 3]);
  }
});

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    renderPreview(content, view.state.doc.toString(), document.documentElement.dataset.theme === "dark", schedule);
  });
}

content.addEventListener("click", (e) => {
  const a = (e.target as Element).closest("a");
  const href = a?.getAttribute("href");
  if (!a || !href) return;
  e.preventDefault();
  if (!href.startsWith("#")) return openExternal(a.href);
  const t = content.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`);
  if (t) preview.scrollTop += t.getBoundingClientRect().top - preview.getBoundingClientRect().top;
});

const view = createEditor(editorPane, schedule);
setSplit(+(localStorage.getItem("mdpad.split") ?? 50));
setMode((localStorage.getItem("mdpad.view") as Mode) ?? "split");
schedule();
