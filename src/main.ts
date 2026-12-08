import "./style.css";
import DOMPurify from "dompurify";
import { actions, createEditor, run, type Action } from "./editor.ts";
import { render } from "./md.ts";

const $ = (id: string) => document.getElementById(id)!;
const content = $("content");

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

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    content.innerHTML = DOMPurify.sanitize(render(view.state.doc.toString()));
  });
}

const view = createEditor($("editor"), schedule);
schedule();
