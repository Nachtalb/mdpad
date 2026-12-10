import "./style.css";
import { EditorView } from "@codemirror/view";
import { actions, createEditor, dropCaret, run, setDoc, type Action } from "./editor.ts";
import { icon, sprite, type IconName } from "./icons.ts";
import { charCounts, linkPath, linkTarget, type Heading } from "./md.ts";
import { base, locate, mermaidIdle, renderPreview, setBase, type Spot } from "./preview.ts";
import * as shell from "./shell.ts";
import { tidy } from "./format.ts";
import appIcon from "../src-tauri/icons/icon.svg?url";
import github from "./icons/octicon_mark_github_16.svg?raw";
import { buildAnchors, mapScroll, type Anchor } from "./sync.ts";

const $ = (id: string) => document.getElementById(`mdpad-${id}`)!;
const content = $("content");
const preview = $("preview");
const editorPane = $("editor");
const toc = $("toc");
const toolbar = $("toolbar");
document.body.insertAdjacentHTML("afterbegin", sprite());

// ---- files

let path: string | null = null;
let dirty = false;
let eol = "\n";
const fileName = () => path?.split(/[\\/]/).pop() ?? "Untitled";

function updateTitle() {
  shell.setTitle(`${fileName()}${dirty ? " •" : ""} - mdpad`);
  $("file").textContent = fileName();
  $("file").classList.toggle("dirty", dirty);
}

function load(doc: shell.Doc) {
  path = doc.path;
  eol = doc.text.includes("\r\n") ? "\r\n" : "\n";
  dirty = false;
  setBase(path);
  setDoc(view, doc.text);
  updateTitle();
  updateStatus();
  schedule();
  view.focus();
}

// An autosave (quiet) writes the tidied text but leaves the editor alone: trimming the space
// just typed would fight the typing.
async function saveDoc(as = false, quiet = false): Promise<boolean> {
  try {
    if (!quiet) view.dispatch({ changes: tidy(view.state.doc.toString()) });
    const saved = view.state.doc;
    const src = saved.toString();
    const text = (quiet ? tidy(src).reduceRight((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), src) : src).replace(/\n/g, eol);
    const target = await shell.saveFile(as ? null : path, text, fileName().replace(/\.[^.]*$/, "") + ".md");
    if (!target) return false;
    path = target;
    dirty = view.state.doc !== saved;
    setBase(path);
    updateTitle();
    if (dirty) autosaveSoon();
    return true;
  } catch (e) {
    if (quiet) setAutosave(false);
    await shell.fail(`${quiet ? "Autosave is now off. " : ""}Could not save ${fileName()}: ${e}`);
    return false;
  }
}

let autosave = localStorage.getItem("mdpad.autosave") !== "0";
let saveTimer = 0;
const canAutosave = () => autosave && !!path && shell.canAutosave;
// Typing does not restart the timer, so a file is written at most once per interval.
function autosaveSoon() {
  if (!canAutosave() || saveTimer) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = 0;
    if (canAutosave() && dirty) void saveDoc(false, true);
  }, 2000);
}
function setAutosave(on: boolean) {
  autosave = on;
  localStorage.setItem("mdpad.autosave", on ? "1" : "0");
  buttons.autosave.setAttribute("aria-pressed", String(on));
  if (dirty) autosaveSoon();
}

// A pasted image is stored in images/ beside the document and linked relatively.
async function pasteImage(file: File) {
  try {
    if (!path && !(await saveDoc(true))) return;
    const sep = path!.includes("\\") ? "\\" : "/";
    const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
    const ext = file.type.slice(6).replace("jpeg", "jpg").replace(/\+.*/, "");
    const name = `${fileName().replace(/\.[^.]*$/, "")}-${stamp}.${ext}`;
    const dir = path!.slice(0, path!.lastIndexOf(sep));
    await shell.writeImage([dir, "images", name].join(sep), new Uint8Array(await file.arrayBuffer()));
    const { from } = view.state.selection.main;
    view.dispatch({
      ...view.state.replaceSelection(`![](images/${encodeURI(name)})`),
      selection: { anchor: from + 2 },
      userEvent: "input.paste",
    });
  } catch (e) {
    await shell.fail(`Could not paste the image: ${e}`);
  }
}
editorPane.addEventListener(
  "paste",
  (e) => {
    const img = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
    if (!img || !shell.canWriteImages) return;
    e.preventDefault();
    e.stopPropagation();
    void pasteImage(img);
  },
  true,
);

async function guard(): Promise<boolean> {
  if (!dirty) return true;
  if (canAutosave()) return saveDoc(false, true);
  const r = await shell.ask(`Save changes to ${fileName()}?`);
  return r === "discard" || (r === "save" && (await saveDoc()));
}

async function openDoc(doc?: shell.Doc | null) {
  try {
    if (!(await guard())) return;
    doc ??= await shell.openFile();
    if (doc) load(doc);
  } catch (e) {
    await shell.fail(`Could not open the file: ${e}`);
  }
}

const newDoc = async () => (await guard()) && load({ path: null, text: "" });

// ---- views

type Mode = "editor" | "split" | "preview";
const modes: Mode[] = ["editor", "split", "preview"];
let mode: Mode = "split";

function setMode(m: Mode) {
  mode = m;
  document.body.dataset.view = m;
  localStorage.setItem("mdpad.view", m);
  for (const x of modes) buttons[x].setAttribute("aria-pressed", String(x === m));
  for (const a of [...formatActions, "table"]) buttons[a].disabled = m === "preview";
  syncSoon();
  activeSoon();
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

function setToc(open: boolean) {
  document.body.classList.toggle("toc", open);
  localStorage.setItem("mdpad.toc", open ? "1" : "");
  buttons.toc.setAttribute("aria-pressed", String(open));
  activeSoon();
}

type Theme = "auto" | "light" | "dark";
const themes: Theme[] = ["auto", "light", "dark"];
const themeNames = { auto: "Auto (follows system)", light: "Light", dark: "Dark" };
const systemDark = matchMedia("(prefers-color-scheme: dark)");
let theme: Theme = "auto";

function setTheme(t: Theme) {
  theme = t;
  localStorage.setItem("mdpad.colorTheme", t);
  const dark = t === "dark" || (t === "auto" && systemDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const b = buttons.theme;
  b.innerHTML = icon(t);
  b.title = `Theme: ${themeNames[t]}`;
  b.setAttribute("aria-label", b.title);
  schedule();
}
systemDark.addEventListener("change", () => theme === "auto" && setTheme("auto"));

// ---- toolbar

type Tool = [id: string, label: string, key: string, run: () => unknown, icon?: IconName];
const formatActions: Action[] = [
  "bold", "italic", "strike", "code", "link", "image", "h1", "h2", "h3", "bullet", "ordered", "task", "quote", "codeBlock",
];
const formatLabels: Record<string, [string, string]> = {
  bold: ["Bold", "Ctrl+B"],
  italic: ["Italic", "Ctrl+I"],
  strike: ["Strikethrough", "Ctrl+Shift+X"],
  code: ["Inline code", "Ctrl+E"],
  link: ["Link", "Ctrl+K"],
  image: ["Image", "Ctrl+Shift+I"],
  h1: ["Heading 1", "Ctrl+1"],
  h2: ["Heading 2", "Ctrl+2"],
  h3: ["Heading 3", "Ctrl+3"],
  bullet: ["Bullet list", "Ctrl+Shift+8"],
  ordered: ["Numbered list", "Ctrl+Shift+7"],
  task: ["Task list", "Ctrl+Shift+9"],
  quote: ["Quote", "Ctrl+Shift+."],
  codeBlock: ["Code block", "Ctrl+Shift+C"],
};
const groups: Tool[][] = [
  [
    ["new", "New", "Ctrl+N", newDoc],
    ["open", "Open", "Ctrl+O", () => openDoc()],
    ["save", "Save", "Ctrl+S", () => saveDoc()],
    ["saveAs", "Save as", "Ctrl+Shift+S", () => saveDoc(true)],
    ["autosave", "Autosave", "", () => setAutosave(!autosave)],
  ],
  modes.map((m): Tool => [m, `${m[0].toUpperCase()}${m.slice(1)} view`, "Ctrl+\\", () => setMode(m)]),
  ...[formatActions.slice(0, 6), formatActions.slice(6, 9), formatActions.slice(9)].map((g) =>
    g.map((a): Tool => [
      a,
      ...formatLabels[a],
      () => {
        run(view, actions[a]);
        view.focus();
      },
    ]),
  ),
  [["table", "Table", "", () => toggleTableMenu()]],
  [
    ["toc", "Table of contents", "Ctrl+Shift+O", () => setToc(!document.body.classList.contains("toc"))],
    ["pdf", "Print / save as PDF", "Ctrl+P", () => printPdf()],
    ["theme", "Theme", "", () => setTheme(themes[(themes.indexOf(theme) + 1) % 3]), "auto"],
    ["about", "About mdpad", "F1", () => about.showModal()],
  ],
];
const buttons: Record<string, HTMLButtonElement> = {};
for (const group of groups) {
  const g = document.createElement("div");
  g.className = "group";
  if (group[0][0] === "editor") g.classList.add("segmented");
  for (const [id, label, key, fn, ic] of group) {
    const b = document.createElement("button");
    if (id === "table") b.setAttribute("aria-haspopup", "menu");
    b.innerHTML = icon(ic ?? (id as IconName));
    b.title = key ? `${label} (${key})` : label;
    b.setAttribute("aria-label", b.title);
    b.onclick = fn;
    g.append(b);
    buttons[id] = b;
  }
  toolbar.append(g);
}

// ---- table menu

const tableItems: ([Action, IconName, string, string] | null)[] = [
  ["tableInsert", "tableAdd", "Insert table", "Ctrl+Shift+T"],
  null,
  ["rowAbove", "rowAbove", "Insert row above", ""],
  ["rowBelow", "rowBelow", "Insert row below", "Ctrl+Enter"],
  ["colLeft", "colLeft", "Insert column left", ""],
  ["colRight", "colRight", "Insert column right", "Shift+Enter"],
  null,
  ["rowUp", "rowUp", "Move row up", "Alt+Up"],
  ["rowDown", "rowDown", "Move row down", "Alt+Down"],
  ["colMoveLeft", "colMoveLeft", "Move column left", "Alt+Left"],
  ["colMoveRight", "colMoveRight", "Move column right", "Alt+Right"],
  null,
  ["alignLeft", "alignLeft", "Align left", ""],
  ["alignCenter", "alignCenter", "Align centre", ""],
  ["alignRight", "alignRight", "Align right", ""],
  null,
  ["rowDelete", "rowDelete", "Delete row", "Alt+Backspace"],
  ["colDelete", "colDelete", "Delete column", "Alt+Shift+Backspace"],
];
const tableMenu = document.createElement("div");
tableMenu.className = "mdpad-menu";
tableMenu.setAttribute("role", "menu");
tableMenu.hidden = true;
tableMenu.innerHTML = tableItems
  .map((it) =>
    it
      ? `<button type="button" role="menuitem" data-action="${it[0]}">${icon(it[1])}<span>${it[2]}</span><kbd>${it[3]}</kbd></button>`
      : `<hr role="separator">`,
  )
  .join("");
document.body.append(tableMenu);
const menuItems = () => [...tableMenu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];

function closeTableMenu(focusEditor: boolean) {
  tableMenu.hidden = true;
  buttons.table.setAttribute("aria-expanded", "false");
  if (focusEditor) view.focus();
}
function toggleTableMenu() {
  if (!tableMenu.hidden) return closeTableMenu(true);
  const { from, to } = view.state.selection.main;
  const doc = view.state.doc.toString();
  for (const b of tableMenu.querySelectorAll<HTMLButtonElement>("button"))
    b.disabled = actions[b.dataset.action as Action](doc, from, to) === null;
  const r = buttons.table.getBoundingClientRect();
  tableMenu.style.left = `${r.left}px`;
  tableMenu.style.top = `${r.bottom + 2}px`;
  tableMenu.hidden = false;
  buttons.table.setAttribute("aria-expanded", "true");
  menuItems()[0]?.focus();
}
tableMenu.addEventListener("click", (e) => {
  const b = (e.target as Element).closest("button");
  if (!b || b.disabled) return;
  closeTableMenu(true);
  run(view, actions[b.dataset.action as Action]);
});
tableMenu.addEventListener("keydown", (e) => {
  const items = menuItems();
  const i = items.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === "Escape") closeTableMenu(true);
  else if (e.key === "ArrowDown") items[(i + 1) % items.length]?.focus();
  else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length]?.focus();
  else if (e.key === "Home") items[0]?.focus();
  else if (e.key === "End") items[items.length - 1]?.focus();
  else if (e.key === "Tab") closeTableMenu(true);
  else return;
  e.preventDefault();
});
document.addEventListener(
  "pointerdown",
  (e) => !tableMenu.hidden && !tableMenu.contains(e.target as Node) && !buttons.table.contains(e.target as Node) && closeTableMenu(false),
  true,
);

// ---- about

const SOURCE = "https://github.com/Nachtalb/mdpad";
const about = document.createElement("dialog");
about.id = "mdpad-about";
about.innerHTML = `<div tabindex="-1" autofocus>
  <img src="${appIcon}" alt="" width="64" height="64">
  <h2>mdpad</h2>
  <p>Version ${__VERSION__}</p>
  <p class="meta">© Nachtalb · MIT License <a href="${SOURCE}" title="Source on GitHub" aria-label="Source on GitHub">${github}</a></p>
</div>`;
document.body.append(about);
about.addEventListener("click", (e) => {
  if (e.target === about) about.close();
  if ((e.target as Element).closest("a")) {
    e.preventDefault();
    shell.openExternal(SOURCE);
  }
});
// After the dialog's own focus restore, which would pick the toolbar button.
about.addEventListener("close", () => requestAnimationFrame(() => view.focus()));

window.addEventListener("keydown", (e) => {
  if (e.key === "F1") {
    e.preventDefault();
    if (!about.open) about.showModal();
    return;
  }
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "\\" || e.code === "Backslash") setMode(modes[(modes.indexOf(mode) + 1) % 3]);
  else if (e.shiftKey && k === "o") setToc(!document.body.classList.contains("toc"));
  else if (k === "n" && !e.shiftKey) void newDoc();
  else if (k === "o" && !e.shiftKey) void openDoc();
  else if (k === "s") void saveDoc(e.shiftKey);
  else if (k === "p" && !e.shiftKey) void printPdf();
  else return;
  e.preventDefault();
});

// ---- preview

let printing = false;
let plain = "";
function renderNow() {
  const dark = document.documentElement.dataset.theme === "dark" && !printing;
  const { headings, text } = renderPreview(content, view.state.doc.toString(), dark, schedule);
  plain = text;
  buildToc(headings);
  updateStatus();
  syncSoon();
}

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    renderNow();
  });
}

// Diagrams print in light colours, so render them light before the print dialog snapshots the page.
async function printPdf() {
  printing = true;
  renderNow();
  await mermaidIdle();
  renderNow();
  await shell.print();
}
window.addEventListener("afterprint", () => {
  printing = false;
  schedule();
});

content.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  const a = el.closest("a");
  const href = a ? a.getAttribute("href") : el.nodeName === "IMG" && el.dataset.src;
  if (!href) return;
  e.preventDefault();
  const { kind, target } = linkTarget(base(), href);
  if (kind === "external") shell.openExternal(target);
  else if (kind === "file") void shell.openPath(target);
  else if (kind === "document" && !a) void shell.openPath(target);
  else if (kind === "document")
    shell.readFile(target).then((text) => openDoc({ path: target, text }), () => {});
  else if (kind === "anchor") {
    const t = content.querySelector(`[id="${CSS.escape(decodeURIComponent(target))}"]`);
    if (t) preview.scrollTop += t.getBoundingClientRect().top - preview.getBoundingClientRect().top;
  }
});

// ---- scroll sync

let anchors: Anchor[] = [];
let driver: "editor" | "preview" = "editor";

function lineY(line: number, bottom = false) {
  const doc = view.state.doc;
  const b = view.lineBlockAt(doc.line(Math.min(Math.max(line, 0) + 1, doc.lines)).from);
  const off = view.documentTop - view.scrollDOM.getBoundingClientRect().top + view.scrollDOM.scrollTop;
  return (bottom ? b.bottom : b.top) + off;
}

function buildSync() {
  const ed = view.scrollDOM;
  anchors = [];
  if (mode !== "split") return;
  const pr = preview.getBoundingClientRect().top - preview.scrollTop;
  const raw: Anchor[] = [];
  for (const el of content.querySelectorAll<HTMLElement>("[data-line]")) {
    // offsetParent is set inside a closed <details> too.
    if (!el.checkVisibility()) continue;
    const r = el.getBoundingClientRect();
    const a = +el.dataset.line!;
    raw.push([lineY(a), r.top - pr]);
    // Also for one source line: it may soft-wrap to many editor lines. Raw-HTML markers have no end.
    if (el.dataset.lineEnd) raw.push([lineY(+el.dataset.lineEnd - 1, true), r.bottom - pr]);
  }
  anchors = buildAnchors(raw, ed.scrollHeight - ed.clientHeight, preview.scrollHeight - preview.clientHeight);
}

function follow() {
  if (!anchors.length) return;
  if (driver === "editor") preview.scrollTop = mapScroll(anchors, view.scrollDOM.scrollTop, true);
  else view.scrollDOM.scrollTop = mapScroll(anchors, preview.scrollTop, false);
}

// ---- the editor caret, shown in the preview

const caret = document.createElement("div");
caret.id = "mdpad-caret";
preview.append(caret);
let spot: { doc: unknown; head: number; at: Spot | null } | null = null;

function updateCaret() {
  const s = view.state;
  const head = s.selection.main.head;
  if (!spot || spot.doc !== s.doc || spot.head !== head || !spot.at?.el.isConnected)
    spot = { doc: s.doc, head, at: locate(content, s.doc.toString(), head, s.doc.lineAt(head).number - 1) };
  const at = mode === "editor" ? null : spot.at;
  caret.hidden = !at;
  if (!at) return;
  // The collapsible being edited stays open.
  for (let d = at.el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  let x = 0;
  let y = 0;
  let h = 0;
  if (at.node) {
    const range = document.createRange();
    for (const [a, b] of [[at.offset, at.offset], [at.offset, at.offset + 1], [at.offset - 1, at.offset]]) {
      if (a < 0 || b > at.node.length) continue;
      range.setStart(at.node, a);
      range.setEnd(at.node, b);
      const rects = range.getClientRects();
      const q = a < at.offset ? rects[rects.length - 1] : rects[0];
      if (!q?.height) continue;
      [x, y, h] = [a < at.offset ? q.right : q.left, q.top, q.height];
      break;
    }
  }
  if (!h) {
    const q = at.el.getBoundingClientRect();
    h = Math.min(q.height, parseFloat(getComputedStyle(at.el).lineHeight) || 20);
    [x, y] = [q.left, at.after ? q.bottom - h : q.top];
  }
  const p = preview.getBoundingClientRect();
  caret.style.left = `${x - p.left + preview.scrollLeft}px`;
  caret.style.top = `${y - p.top + preview.scrollTop}px`;
  caret.style.height = `${h}px`;
}

let caretQueued = false;
function caretSoon() {
  if (caretQueued) return;
  caretQueued = true;
  requestAnimationFrame(() => {
    caretQueued = false;
    updateCaret();
  });
}

let syncQueued = false;
function syncSoon() {
  if (syncQueued) return;
  syncQueued = true;
  requestAnimationFrame(() => {
    syncQueued = false;
    updateCaret();
    buildSync();
    follow();
  });
}

// ---- table of contents

let headings: Heading[] = [];
let tocKey = "";
function buildToc(hs: Heading[]) {
  headings = hs;
  const key = JSON.stringify(hs);
  if (key === tocKey) return;
  tocKey = key;
  toc.replaceChildren(
    ...hs.map((h, i) => {
      const b = document.createElement("button");
      b.textContent = h.text || "\u00a0";
      b.style.paddingLeft = `${(h.level - 1) * 12 + 10}px`;
      b.onclick = () => jump(i);
      return b;
    }),
  );
  activeSoon();
}

const headingEls = () => content.querySelectorAll<HTMLElement>(":is(h1,h2,h3,h4,h5,h6)[data-line]");

function jump(i: number) {
  const el = headingEls()[i];
  driver = "editor";
  if (el) preview.scrollTop += el.getBoundingClientRect().top - preview.getBoundingClientRect().top;
  const pos = view.state.doc.line(headings[i].line + 1).from;
  view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 0 }) });
}

let activeQueued = false;
function activeSoon() {
  if (activeQueued) return;
  activeQueued = true;
  requestAnimationFrame(() => {
    activeQueued = false;
    let active = -1;
    if (mode === "editor") {
      const y = view.scrollDOM.scrollTop + 4;
      headings.forEach((h, i) => lineY(h.line) <= y && (active = i));
    } else {
      const y = preview.getBoundingClientRect().top + 4;
      headingEls().forEach((el, i) => el.getBoundingClientRect().top <= y && (active = i));
    }
    toc.querySelector(".active")?.classList.remove("active");
    const b = toc.children[active];
    b?.classList.add("active");
    b?.scrollIntoView({ block: "nearest" });
  });
}

// ---- status bar

function updateStatus() {
  const s = view.state;
  const head = s.selection.main.head;
  const line = s.doc.lineAt(head);
  $("pos").textContent = `Ln ${line.number}, Col ${head - line.from + 1}`;
  const doc = s.doc.toString();
  const words = doc.match(/\S+/g)?.length ?? 0;
  $("words").textContent = `${words} ${words === 1 ? "word" : "words"}`;
  $("chars").textContent = `Characters: ${charCounts(doc, plain).join(" / ")}`;
}

// ---- start

const view = createEditor(
  editorPane,
  () => {
    if (!dirty) {
      dirty = true;
      updateTitle();
    }
    autosaveSoon();
    schedule();
  },
  syncSoon,
  () => {
    updateStatus();
    caretSoon();
  },
);
for (const [el, who] of [[view.scrollDOM, "editor"], [preview, "preview"]] as const) {
  for (const ev of ["wheel", "pointerdown", "keydown", "touchstart"])
    el.addEventListener(ev, () => (driver = who), { capture: true, passive: true });
  // Only the driving pane's scroll moves the other one, so the follower never drives back.
  el.addEventListener(
    "scroll",
    () => {
      if (driver === who) follow();
      activeSoon();
    },
    { passive: true },
  );
}
content.addEventListener("load", syncSoon, true);
new ResizeObserver(syncSoon).observe(content);
new ResizeObserver(syncSoon).observe(view.contentDOM);

const savedTheme = localStorage.getItem("mdpad.colorTheme") as Theme;
setTheme(themes.includes(savedTheme) ? savedTheme : "auto");
setSplit(+(localStorage.getItem("mdpad.split") ?? 50));
setMode((localStorage.getItem("mdpad.view") as Mode) ?? "split");
setToc(localStorage.getItem("mdpad.toc") === "1");
setAutosave(autosave);
updateTitle();
updateStatus();
schedule();
shell.onClose(() => dirty, guard);
shell.onDrop(
  (doc) => void openDoc(doc),
  (paths, x, y) => {
    const at = view.posAtCoords({ x, y }) ?? view.state.selection.main.head;
    const text = paths
      .map((p) => {
        const name = p.split(/[\\/]/).pop()!;
        const img = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(name);
        return `${img ? "!" : ""}[${img ? "" : name}](${linkPath(path, p)})`;
      })
      .join("\n");
    view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at, head: at + text.length }, scrollIntoView: true, userEvent: "input.drop" });
    view.focus();
  },
  (x, y) => dropCaret(view, view.posAtCoords({ x, y })),
  () => dropCaret(view, null),
);
shell
  .initialFile()
  .then(async (p) => p && load({ path: p, text: await shell.readFile(p) }))
  .catch((e) => shell.fail(`Could not open the file: ${e}`));
