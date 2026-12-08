import { convertFileSrc } from "@tauri-apps/api/core";

const tauri = "__TAURI_INTERNALS__" in window;

export const imageUrl = (path: string) => (tauri ? convertFileSrc(path) : path);

export function openExternal(url: string) {
  // In the app the shell's navigation guard hands any non-app URL to the system browser.
  if (tauri) location.assign(url);
  else window.open(url, "_blank", "noopener");
}
