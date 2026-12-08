import "./style.css";
import DOMPurify from "dompurify";
import { createEditor } from "./editor.ts";
import { render } from "./md.ts";

const $ = (id: string) => document.getElementById(id)!;
const content = $("content");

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
