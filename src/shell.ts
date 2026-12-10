import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { message, open, save } from "@tauri-apps/plugin-dialog";
import { isMd } from "./md.ts";

export type Doc = { path: string | null; text: string };

const tauri = "__TAURI_INTERNALS__" in window;
const filters = [{ name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "txt"] }];

export const imageUrl = (path: string) => (tauri ? convertFileSrc(path) : path);

export function openExternal(url: string) {
  if (tauri) void invoke("open_url", { url });
  else window.open(url, "_blank", "noopener");
}

// Opens a local file with the system's default application; resolves false when it cannot.
export const openPath = (path: string): Promise<boolean> =>
  tauri ? invoke("open_path", { path }).then(() => true, () => false) : Promise.resolve(false);

export const readFile = (path: string): Promise<string> =>
  tauri ? invoke("read_file", { path }) : fetch(path).then((r) => r.text());

export const canWriteImages = tauri;
export const canAutosave = tauri;
export const writeImage = (path: string, data: Uint8Array): Promise<void> =>
  invoke("write_image", { path, data: Array.from(data) });

export const initialFile = (): Promise<string | null> => (tauri ? invoke("initial_file") : Promise.resolve(null));

export async function openFile(): Promise<Doc | null> {
  if (tauri) {
    const path = await open({ filters, multiple: false, directory: false });
    return path ? { path, text: await readFile(path) } : null;
  }
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".md,.markdown,.mdown,.mkd,.txt" });
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { path: f.name, text: await f.text() } : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// Resolves to the path written, or null when the user cancelled the dialog.
export async function saveFile(path: string | null, text: string, suggested: string): Promise<string | null> {
  if (!tauri) {
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([text], { type: "text/markdown" })),
      download: path ?? suggested,
    });
    a.click();
    URL.revokeObjectURL(a.href);
    return a.download;
  }
  const target = path ?? (await save({ filters, defaultPath: suggested }));
  if (!target) return null;
  await invoke("write_file", { path: target, text });
  return target;
}

export async function ask(msg: string): Promise<"save" | "discard" | "cancel"> {
  if (!tauri) return confirm(`${msg}\n\nDiscard the changes?`) ? "discard" : "cancel";
  const r = await message(msg, { title: "mdpad", kind: "warning", buttons: { yes: "Save", no: "Discard", cancel: "Cancel" } });
  return r === "Save" || r === "Yes" ? "save" : r === "Discard" || r === "No" ? "discard" : "cancel";
}

export async function fail(msg: string) {
  if (tauri) await message(msg, { title: "mdpad", kind: "error" });
  else alert(msg);
}

export function setTitle(title: string) {
  document.title = title;
  if (tauri) void getCurrentWindow().setTitle(title);
}

export const print = () => (tauri ? invoke("print") : Promise.resolve(window.print()));

export function onClose(dirty: () => boolean, guard: () => Promise<boolean>) {
  if (tauri)
    void getCurrentWindow().onCloseRequested(async (e) => {
      if (!(await guard())) e.preventDefault();
    });
  else window.addEventListener("beforeunload", (e) => dirty() && e.preventDefault());
}

export function onDrop(
  cb: (doc: Doc) => void,
  link: (paths: string[], x: number, y: number) => void,
  hover: (x: number, y: number) => void,
  leave: () => void,
) {
  if (tauri) {
    let opens = false;
    void getCurrentWebview().onDragDropEvent(async (e) => {
      const p = e.payload;
      if (p.type === "leave") return leave();
      if (p.type === "enter") opens = p.paths.length === 1 && isMd(p.paths[0]);
      // Positions are physical pixels relative to the webview.
      if (p.type !== "drop") return opens || hover(p.position.x / devicePixelRatio, p.position.y / devicePixelRatio);
      leave();
      const { paths, position } = p;
      const path = paths.length === 1 ? paths.find(isMd) : undefined;
      if (path) cb({ path, text: await readFile(path) });
      else if (paths.length) link(paths, position.x / devicePixelRatio, position.y / devicePixelRatio);
    });
    return;
  }
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", async (e) => {
    const f = [...(e.dataTransfer?.files ?? [])].find((f) => isMd(f.name));
    if (!f) return;
    e.preventDefault();
    cb({ path: f.name, text: await f.text() });
  });
}
