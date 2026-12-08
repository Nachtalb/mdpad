import { minimalSetup } from "codemirror";
import { Decoration, EditorView, WidgetType, keymap, lineNumbers, type KeyBinding } from "@codemirror/view";
import { EditorState, Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { indentOnInput, bracketMatching, HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { search, searchKeymap, openSearchPanel } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import {
  BOLD, CODE, ITALIC, STRIKE, codeBlock, fenceEnter, link, pasteLink, tableTab, toggleBlock, toggleInline, toggleTask,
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
  ...Object.entries(shortcuts).map(([key, a]) => ({ key, run: (v: EditorView) => run(v, actions[a]) })),
  {
    key: "Mod-h",
    run: (v) => {
      openSearchPanel(v);
      v.dom.querySelector<HTMLInputElement>("input[name=replace]")?.focus();
      return true;
    },
  },
];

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

// Native text drag does not exist on Windows while the shell takes file drops, so the
// selection is dragged by hand: move by default, copy with Ctrl.
const textDrag = EditorView.domEventHandlers({
  mousedown(e, view) {
    const sel = view.state.selection.main;
    const at = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (e.button !== 0 || e.detail > 1 || e.shiftKey || sel.empty || at === null || at < sel.from || at >= sel.to) return false;
    e.preventDefault();
    let pos: number | null = null;
    const move = (m: MouseEvent) => {
      if (pos === null && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
      pos = view.posAtCoords({ x: m.clientX, y: m.clientY }, false);
      view.dispatch({ effects: dropAt.of(pos) });
    };
    const up = (u: MouseEvent) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (pos === null) return view.dispatch({ selection: { anchor: at } });
      const effects = dropAt.of(null);
      if (pos >= sel.from && pos <= sel.to) return view.dispatch({ effects });
      const text = view.state.sliceDoc(sel.from, sel.to);
      const start = u.ctrlKey || pos < sel.from ? pos : pos - text.length;
      view.dispatch({
        changes: u.ctrlKey ? { from: pos, insert: text } : [{ from: sel.from, to: sel.to }, { from: pos, insert: text }],
        selection: { anchor: start, head: start + text.length },
        effects,
        userEvent: "move.drop",
      });
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return true;
  },
});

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
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "var(--sel)",
  },
  ".cm-panels": { backgroundColor: "var(--chrome)", color: "var(--fg)", borderColor: "var(--border)" },
  ".cm-panel.cm-search": { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", padding: "6px 34px 6px 12px", font: "13px system-ui, sans-serif" },
  ".cm-panel.cm-search br": { flexBasis: "100%", height: "0" },
  ".cm-panel.cm-search label": { display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "inherit", color: "var(--muted)" },
  ".cm-panel.cm-search input[type=checkbox]": { margin: "0", accentColor: "var(--link)" },
  ".cm-panel.cm-search .cm-textfield": {
    margin: "0", padding: "4px 8px", width: "200px", font: "inherit", color: "var(--fg)",
    backgroundColor: "var(--bg)", border: "1px solid var(--border)", borderRadius: "6px", outline: "none",
  },
  ".cm-panel.cm-search .cm-textfield:focus": { borderColor: "var(--link)" },
  ".cm-panel.cm-search .cm-button": {
    margin: "0", padding: "4px 10px", font: "inherit", color: "var(--fg)", cursor: "pointer",
    backgroundColor: "var(--bg)", backgroundImage: "none", border: "1px solid var(--border)", borderRadius: "6px",
  },
  ".cm-panel.cm-search .cm-button:hover": { backgroundColor: "var(--hover)" },
  ".cm-panel.cm-search .cm-button:active": { backgroundColor: "var(--pressed)", backgroundImage: "none" },
  ".cm-panel.cm-search button[name=close]": {
    top: "6px", right: "8px", width: "24px", height: "24px", padding: "0", fontSize: "18px", lineHeight: "1",
    color: "var(--muted)", cursor: "pointer", borderRadius: "6px",
  },
  ".cm-panel.cm-search button[name=close]:hover": { backgroundColor: "var(--hover)", color: "var(--fg)" },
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
    Prec.highest(keymap.of([{ key: "Enter", run: (v) => run(v, fenceEnter) }])),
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
    search({ top: true }),
    EditorView.lineWrapping,
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) onChange();
      if (u.heightChanged || u.geometryChanged) onLayout();
      if (u.docChanged || u.selectionSet) onCursor();
    }),
  ];
  return new EditorView({ parent, state: EditorState.create({ extensions }) });
}
