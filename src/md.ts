import MarkdownIt from "markdown-it";
import taskLists from "markdown-it-task-lists";

const md = new MarkdownIt({ html: true, linkify: true }).use(taskLists);

export function render(src: string): string {
  return md.render(src);
}
