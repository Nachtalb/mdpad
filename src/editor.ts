import { minimalSetup } from "codemirror";
import { EditorView, keymap, dropCursor, type KeyBinding } from "@codemirror/view";
import { EditorState, type Extension } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { indentOnInput, bracketMatching } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { search, searchKeymap, openSearchPanel } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import {
  BOLD, CODE, ITALIC, STRIKE, codeBlock, link, pasteLink, tableTab, toggleBlock, toggleInline, toggleTask,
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

let extensions: Extension[] = [];

export function setDoc(view: EditorView, doc: string) {
  view.setState(EditorState.create({ doc, extensions }));
}

export function createEditor(parent: HTMLElement, onChange: () => void, onLayout: () => void): EditorView {
  extensions = [
    keymap.of([...formatKeys, ...closeBracketsKeymap, ...searchKeymap, indentWithTab]),
    pasteHandler,
    minimalSetup,
    dropCursor(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    search({ top: true }),
    EditorView.lineWrapping,
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) onChange();
      if (u.heightChanged || u.geometryChanged) onLayout();
    }),
  ];
  return new EditorView({ parent, state: EditorState.create({ extensions }) });
}
