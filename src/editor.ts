import { minimalSetup } from "codemirror";
import { EditorView, keymap, dropCursor } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { indentOnInput, bracketMatching } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";

export function createEditor(parent: HTMLElement, onChange: () => void): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      extensions: [
        keymap.of([...closeBracketsKeymap, indentWithTab]),
        minimalSetup,
        dropCursor(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        EditorView.updateListener.of((u) => u.docChanged && onChange()),
      ],
    }),
  });
}
