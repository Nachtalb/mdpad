import { minimalSetup } from "codemirror";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, keymap, lineNumbers, runScopeHandlers, type KeyBinding, type Panel, type ViewUpdate } from "@codemirror/view";
import { EditorState, Prec, RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { indentOnInput, bracketMatching, HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import {
  SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search,
  searchKeymap, setSearchQuery,
} from "@codemirror/search";
import { icon, type IconName } from "./icons.ts";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { langId, load, tokens } from "./highlight.ts";
import {
  BOLD, CODE, ITALIC, STRIKE, alignColumn, codeBlock, deleteColumn, deleteRow, fenceEnter, inTable, insertColumn, insertRow,
  insertTable, link, moveColumn, moveRow, pasteLink, tableEnter, tableTab, toggleBlock, toggleInline, toggleTask,
  type Block, type Edit,
} from "./format.ts";

type Fn = (doc: string, from: number, to: number) => Edit | null;
const block = (k: Block): Fn => (d, f, t) => toggleBlock(d, f, t, k);

export const actions = {
  bold: ((d, f, t) => toggleInline(d, f, t, BOLD)) as Fn,
  italic: ((d, f, t) => toggleInline(d, f, t, ITALIC)) as Fn,
  strike: ((d, f, t) => toggleInline(d, f, t, STRIKE)) as Fn,
  code: ((d, f, t) => toggleInline(d, f, t, CODE)) as Fn,
  link: ((d, f, t) => link(d, f, t)) as Fn,
  image: ((d, f, t) => link(d, f, t, true)) as Fn,
  h1: block("h1"),
  h2: block("h2"),
  h3: block("h3"),
  h4: block("h4"),
  h5: block("h5"),
  h6: block("h6"),
  h0: block("h0"),
  bullet: block("bullet"),
  ordered: block("ordered"),
  task: block("task"),
  quote: block("quote"),
  codeBlock: codeBlock as Fn,
  check: ((d, f) => toggleTask(d, f)) as Fn,
  tab: ((d, f) => tableTab(d, f, false)) as Fn,
  untab: ((d, f) => tableTab(d, f, true)) as Fn,
  tableInsert: ((d, f) => insertTable(d, f)) as Fn,
  rowAbove: insertRow(false) as Fn,
  rowBelow: insertRow(true) as Fn,
  colLeft: insertColumn(false) as Fn,
  colRight: insertColumn(true) as Fn,
  rowUp: moveRow(false) as Fn,
  rowDown: moveRow(true) as Fn,
  colMoveLeft: moveColumn(false) as Fn,
  colMoveRight: moveColumn(true) as Fn,
  alignLeft: alignColumn("l") as Fn,
  alignCenter: alignColumn("c") as Fn,
  alignRight: alignColumn("r") as Fn,
  rowDelete: deleteRow as Fn,
  colDelete: deleteColumn as Fn,
};
export type Action = keyof typeof actions;

export function run(view: EditorView, fn: Fn): boolean {
  const { from, to } = view.state.selection.main;
  const e = fn(view.state.doc.toString(), from, to);
  if (!e) return false;
  view.dispatch({
    changes: { from: e.from, to: e.to, insert: e.insert },
    selection: { anchor: e.anchor, head: e.head },
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

// Table keys act only inside a table; elsewhere the key keeps its usual meaning.
export const tableShortcuts: Record<string, Action> = {
  "Mod-Enter": "rowBelow",
  "Shift-Enter": "colRight",
  "Alt-Shift-Backspace": "colDelete",
  "Alt-Backspace": "rowDelete",
  "Alt-ArrowUp": "rowUp",
  "Alt-ArrowDown": "rowDown",
  "Alt-ArrowLeft": "colMoveLeft",
  "Alt-ArrowRight": "colMoveRight",
  "Mod-Shift-t": "tableInsert",
};

export const shortcuts: Record<string, Action> = {
  "Mod-b": "bold",
  "Mod-i": "italic",
  "Mod-Shift-x": "strike",
  "Mod-e": "code",
  "Mod-k": "link",
  "Mod-Shift-i": "image",
  "Mod-1": "h1",
  "Mod-2": "h2",
  "Mod-3": "h3",
  "Mod-4": "h4",
  "Mod-5": "h5",
  "Mod-6": "h6",
  "Mod-0": "h0",
  "Mod-Shift-8": "bullet",
  "Mod-Shift-7": "ordered",
  "Mod-Shift-9": "task",
  "Mod-Shift-.": "quote",
  "Mod-Shift-c": "codeBlock",
  "Mod-Enter": "check",
  Tab: "tab",
  "Shift-Tab": "untab",
};

const formatKeys: KeyBinding[] = [
  // Inside a table the key is consumed even where the command does not apply (Alt+Up on the first row).
  ...Object.entries(tableShortcuts).map(([key, a]) => ({
    key,
    run: (v: EditorView) => run(v, actions[a]) || inTable(v.state.doc.toString(), v.state.selection.main.head),
  })),
  ...Object.entries(shortcuts).map(([key, a]) => ({ key, run: (v: EditorView) => run(v, actions[a]) })),
  {
    key: "Mod-h",
    run: (v) => {
      openSearchPanel(v);
      const p = v.dom.querySelector(".mdpad-find");
      if (p && !p.classList.contains("replacing")) p.querySelector<HTMLButtonElement>("[name=expand]")!.click();
      p?.querySelector<HTMLInputElement>("input[name=replace]")!.focus();
      return true;
    },
  },
];

const MAX_COUNT = 9999;
// VS Code-like find bar: toggles and actions are icon buttons styled like the toolbar's.
function findPanel(view: EditorView): Panel {
  const dom = document.createElement("div");
  dom.className = "mdpad-find";
  const btn = (name: string, ic: IconName, label: string, toggle = false) =>
    `<button type="button" name="${name}" title="${label}" aria-label="${label}"${toggle ? ' aria-pressed="false"' : ""}>${icon(ic)}</button>`;
  dom.innerHTML =
    `<div class="row">${btn("expand", "expand", "Toggle replace (Ctrl+H)")}` +
    `<input name="search" main-field="true" placeholder="Find" aria-label="Find" spellcheck="false">` +
    btn("case", "matchCase", "Match case (Alt+C)", true) + btn("word", "wholeWord", "Whole word (Alt+W)", true) +
    btn("re", "regexp", "Regular expression (Alt+R)", true) +
    `<span class="count"></span>${btn("prev", "findPrev", "Previous match (Shift+Enter)")}` +
    `${btn("next", "findNext", "Next match (Enter)")}${btn("close", "close", "Close (Escape)")}</div>` +
    `<div class="row replace"><input name="replace" placeholder="Replace" aria-label="Replace" spellcheck="false">` +
    `${btn("one", "replace", "Replace (Enter)")}${btn("all", "replaceAll", "Replace all (Ctrl+Enter)")}</div>`;
  const $ = <T extends Element>(s: string) => dom.querySelector<T>(s)!;
  const find = $<HTMLInputElement>("input[name=search]");
  const repl = $<HTMLInputElement>("input[name=replace]");
  const pressed = (n: string) => $(`[name=${n}]`).getAttribute("aria-pressed") === "true";
  const count = $<HTMLElement>(".count");
  const expand = $<HTMLButtonElement>("[name=expand]");

  const fill = (q: SearchQuery) => {
    if (find.value !== q.search) find.value = q.search;
    if (repl.value !== q.replace) repl.value = q.replace;
    for (const [n, on] of [["case", q.caseSensitive], ["word", q.wholeWord], ["re", q.regexp]] as const)
      $(`[name=${n}]`).setAttribute("aria-pressed", String(on));
  };
  const commit = () => {
    const q = new SearchQuery({
      search: find.value, replace: repl.value, caseSensitive: pressed("case"), wholeWord: pressed("word"), regexp: pressed("re"),
    });
    if (!q.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(q) });
  };
  const recount = () => {
    const q = getSearchQuery(view.state);
    const sel = view.state.selection.main;
    let n = 0;
    let at = 0;
    if (q.valid) {
      const it = q.getCursor(view.state);
      for (let r = it.next(); !r.done && n < MAX_COUNT; r = it.next()) {
        n++;
        if (r.value.from === sel.from && r.value.to === sel.to) at = n;
      }
    }
    const total = n >= MAX_COUNT ? `${MAX_COUNT}+` : String(n);
    count.textContent = n ? `${at || "?"} of ${total}` : "No results";
  };
  const setReplacing = (on: boolean) => {
    dom.classList.toggle("replacing", on);
    expand.innerHTML = icon(on ? "collapse" : "expand");
  };
  const close = () => {
    closeSearchPanel(view);
    view.focus();
  };
  const actions: Record<string, () => unknown> = {
    expand: () => setReplacing(!dom.classList.contains("replacing")),
    prev: () => findPrevious(view),
    next: () => findNext(view),
    close,
    one: () => replaceNext(view),
    all: () => replaceAll(view),
  };
  dom.addEventListener("mousedown", (e) => (e.target as Element).closest("button") && e.preventDefault());
  dom.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (!b) return;
    if (b.hasAttribute("aria-pressed")) {
      b.setAttribute("aria-pressed", String(!pressed(b.name)));
      commit();
    } else actions[b.name]?.();
  });
  dom.addEventListener("input", commit);
  dom.addEventListener("keydown", (e) => {
    const toggle = e.altKey && !e.ctrlKey && ({ c: "case", w: "word", r: "re" } as Record<string, string>)[e.key.toLowerCase()];
    if (toggle) $<HTMLButtonElement>(`[name=${toggle}]`).click();
    else if (e.key === "Escape") close();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
      setReplacing(true);
      repl.select();
    } else if (runScopeHandlers(view, e, "search-panel")) return;
    else if (e.key === "Enter" && e.target === repl) (e.ctrlKey || e.metaKey ? replaceAll : replaceNext)(view);
    else if (e.key === "Enter" && e.target === find) (e.shiftKey ? findPrevious : findNext)(view);
    else return;
    e.preventDefault();
  });
  fill(getSearchQuery(view.state));
  return {
    dom,
    top: true,
    mount() {
      setReplacing(dom.classList.contains("replacing"));
      recount();
      find.select();
    },
    update(u: ViewUpdate) {
      if (u.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))) fill(getSearchQuery(u.state));
      if (u.docChanged || u.selectionSet || u.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))) recount();
    },
  };
}

let plain = false;
const pasteHandler = EditorView.domEventHandlers({
  keydown(e) {
    plain = (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "v";
  },
  paste(e, view) {
    const text = e.clipboardData?.getData("text/plain");
    if (plain || !text) return (plain = false);
    if (!run(view, (d, f, t) => pasteLink(d, f, t, text))) return false;
    e.preventDefault();
    return true;
  },
});

class DropCaret extends WidgetType {
  toDOM() {
    return Object.assign(document.createElement("span"), { className: "cm-dropCaret" });
  }
}
const dropAt = StateEffect.define<number | null>();
const dropMark = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    for (const e of tr.effects)
      if (e.is(dropAt)) return e.value === null ? Decoration.none : Decoration.set(Decoration.widget({ widget: new DropCaret() }).range(e.value));
    return v.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const dropCaret = (view: EditorView, pos: number | null) => view.dispatch({ effects: dropAt.of(pos) });

// Native text drag does not exist on Windows while the shell takes file drops, so the
// selection is dragged by hand: move by default, copy with Ctrl.
const inSelection = (view: EditorView, at: number | null) => {
  const sel = view.state.selection.main;
  return !sel.empty && at !== null && at >= sel.from && at < sel.to;
};
const textDrag = EditorView.domEventHandlers({
  mousemove(e, view) {
    if (e.buttons) return false;
    view.contentDOM.style.cursor = inSelection(view, view.posAtCoords({ x: e.clientX, y: e.clientY })) ? "default" : "";
    return false;
  },
  mousedown(e, view) {
    const sel = view.state.selection.main;
    const at = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (e.button !== 0 || e.detail > 1 || e.shiftKey || !inSelection(view, at)) return false;
    e.preventDefault();
    const text = view.state.sliceDoc(sel.from, sel.to);
    const line = text.split("\n")[0];
    const ghost = Object.assign(document.createElement("div"), {
      className: "mdpad-ghost",
      textContent: line.length > 40 || line !== text ? line.slice(0, 40) + "…" : line,
    });
    let pos: number | null = null;
    let x = e.clientX;
    let y = e.clientY;
    let copy = e.ctrlKey;
    let frame = 0;
    const body = document.body;
    const place = () => {
      const r = view.scrollDOM.getBoundingClientRect();
      const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      pos = inside ? view.posAtCoords({ x, y }, false) : null;
      const bad = pos === null || (pos >= sel.from && pos <= sel.to);
      body.dataset.drag = bad ? "none" : copy ? "copy" : "move";
      ghost.style.transform = `translate(${x + 14}px, ${y + 16}px)`;
      view.dispatch({ effects: dropAt.of(bad ? null : pos) });
    };
    // Scrolls while the pointer rests near the editor's top or bottom edge.
    const tick = () => {
      const r = view.scrollDOM.getBoundingClientRect();
      const d = y < r.top + 24 ? y - r.top - 24 : y > r.bottom - 24 ? y - r.bottom + 24 : 0;
      if (d && x >= r.left && x <= r.right) {
        view.scrollDOM.scrollTop += Math.max(-20, Math.min(20, d));
        place();
      }
      frame = requestAnimationFrame(tick);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      ghost.remove();
      delete body.dataset.drag;
      view.dispatch({ effects: dropAt.of(null) });
    };
    const move = (m: MouseEvent) => {
      [x, y, copy] = [m.clientX, m.clientY, m.ctrlKey];
      if (!ghost.isConnected) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 4) return;
        body.append(ghost);
        frame = requestAnimationFrame(tick);
      }
      place();
    };
    const key = (k: KeyboardEvent) => {
      if (k.key === "Escape") {
        k.preventDefault();
        k.stopPropagation();
        return end();
      }
      if (k.key === "Control" && ghost.isConnected) {
        copy = k.type === "keydown";
        place();
      }
    };
    const up = (u: MouseEvent) => {
      const dragged = ghost.isConnected;
      copy = u.ctrlKey;
      if (dragged) place();
      const target = body.dataset.drag === "none" ? null : pos;
      end();
      if (!dragged) return view.dispatch({ selection: { anchor: at! } });
      if (target === null) return;
      const start = copy || target < sel.from ? target : target - text.length;
      view.dispatch({
        changes: copy ? { from: target, insert: text } : [{ from: sel.from, to: sel.to }, { from: target, insert: text }],
        selection: { anchor: start, head: start + text.length },
        userEvent: "move.drop",
      });
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    return true;
  },
});

// Colours the code inside fences with the preview's highlighter, after each edit settles.
const recolour = StateEffect.define<null>();
const marks = new Map<string, Decoration>();
const mark = (style: string) => {
  let m = marks.get(style);
  if (!m) marks.set(style, (m = Decoration.mark({ class: "sk", attributes: { style } })));
  return m;
};
const fenceColours = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    timer = 0;
    view: EditorView;
    constructor(view: EditorView) {
      this.view = view;
      this.decorations = this.build();
    }
    update(u: ViewUpdate) {
      if (u.transactions.some((tr) => tr.effects.some((e) => e.is(recolour)))) this.decorations = this.build();
      else if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) {
        this.decorations = this.decorations.map(u.changes);
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.view.dispatch({ effects: recolour.of(null) }), 30);
      }
    }
    destroy() {
      clearTimeout(this.timer);
    }
    build() {
      const { state } = this.view;
      const b = new RangeSetBuilder<Decoration>();
      let last = -1;
      for (const { from, to } of this.view.visibleRanges)
        syntaxTree(state).iterate({
          from,
          to,
          enter: (n) => {
            if (n.name !== "FencedCode") return;
            const info = n.node.getChild("CodeInfo");
            const text = n.node.getChild("CodeText");
            const id = info && text && text.from > last && langId(state.sliceDoc(info.from, info.to));
            if (!id || state.doc.lineAt(text.to).number - state.doc.lineAt(text.from).number > 2000) return false;
            last = text.from;
            const lines = tokens(state.sliceDoc(text.from, text.to), id);
            if (!lines) {
              void load(id).then(() => this.view.dispatch({ effects: recolour.of(null) }));
              return false;
            }
            let pos = text.from;
            for (const line of lines) {
              for (const t of line) {
                if (t.style && t.content) b.add(pos, pos + t.content.length, mark(t.style));
                pos += t.content.length;
              }
              pos++;
            }
            return false;
          },
        });
      return b.finish();
    }
  },
  { decorations: (v) => v.decorations },
);

const highlight = HighlightStyle.define([
  { tag: t.heading1, fontSize: "1.6em", fontWeight: "700" },
  { tag: t.heading2, fontSize: "1.4em", fontWeight: "700" },
  { tag: t.heading3, fontSize: "1.2em", fontWeight: "700" },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: "700" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: [t.link, t.url], color: "var(--link)" },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator, t.labelName], color: "var(--muted)" },
  { tag: t.quote, color: "var(--muted)" },
  { tag: t.monospace, color: "var(--hl-string)" },
  { tag: t.comment, color: "var(--hl-comment)", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier, t.definitionKeyword], color: "var(--hl-keyword)" },
  { tag: [t.string, t.regexp, t.special(t.string)], color: "var(--hl-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--hl-number)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.className, t.typeName], color: "var(--hl-title)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--hl-attr)" },
  { tag: [t.tagName, t.angleBracket], color: "var(--hl-type)" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", color: "var(--fg)", backgroundColor: "var(--bg)" },
  ".cm-scroller": { fontFamily: "var(--mono)", lineHeight: "1.55" },
  ".cm-content": { padding: "16px 0 40vh", caretColor: "var(--fg)" },
  // Side padding sits on the lines: the selection is drawn from the line's text edge.
  ".cm-line": { padding: "0 24px 0 12px" },
  ".cm-gutters": { backgroundColor: "var(--bg)", color: "var(--muted)", border: "none", userSelect: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 4px 0 12px", fontSize: "0.85em" },
  ".cm-dropCaret": { borderLeft: "2px solid var(--link)", marginLeft: "-1px", marginRight: "-1px" },
  ".cm-cursor": { borderLeftColor: "var(--fg)" },
  // Fence colours come from the outer token mark, not the Markdown monospace style inside it.
  ".sk *": { color: "inherit" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "var(--sel)",
  },
  ".cm-panels": { backgroundColor: "var(--chrome)", color: "var(--fg)", borderColor: "var(--border)" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--sel)" },
  ".cm-searchMatch": { backgroundColor: "var(--match)" },
  ".cm-matchingBracket": { backgroundColor: "var(--sel)", outline: "none" },
});

let extensions: Extension[] = [];

export function setDoc(view: EditorView, doc: string) {
  view.setState(EditorState.create({ doc, extensions }));
}

export function createEditor(
  parent: HTMLElement,
  onChange: () => void,
  onLayout: () => void,
  onCursor: () => void,
): EditorView {
  extensions = [
    keymap.of([...formatKeys, ...closeBracketsKeymap, ...searchKeymap, indentWithTab]),
    // Above lang-markdown's own Enter binding, which is Prec.high.
    Prec.highest(keymap.of([{ key: "Enter", run: (v) => run(v, fenceEnter) || run(v, tableEnter) }])),
    pasteHandler,
    syntaxHighlighting(highlight),
    theme,
    minimalSetup,
    lineNumbers(),
    dropMark,
    textDrag,
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    search({ top: true, createPanel: findPanel }),
    EditorView.lineWrapping,
    markdown({ base: markdownLanguage }),
    fenceColours,
    EditorView.updateListener.of((u) => {
      if (u.docChanged) onChange();
      if (u.heightChanged || u.geometryChanged) onLayout();
      if (u.docChanged || u.selectionSet) onCursor();
    }),
  ];
  return new EditorView({ parent, state: EditorState.create({ extensions }) });
}
