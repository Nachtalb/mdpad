# mdpad

A small Markdown editor: CodeMirror editor, live preview with scroll sync anchored on
paragraphs, headings, tables and other blocks, syntax highlighting in both panes, images,
Mermaid diagrams, a heading sidebar and print to PDF. Tauri 2 shell, Vite + TypeScript
frontend, Linux and Windows.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| New / Open / Save / Save as | Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Shift+S |
| Print / save as PDF | Ctrl+P |
| Cycle editor, split, preview | Ctrl+\ |
| Heading sidebar | Ctrl+Shift+O |
| Bold / italic / strikethrough / inline code | Ctrl+B / Ctrl+I / Ctrl+Shift+X / Ctrl+E |
| Link / image | Ctrl+K / Ctrl+Shift+I |
| Heading 1–6 / remove heading | Ctrl+1 … Ctrl+6 / Ctrl+0 |
| Bullet / numbered / task list | Ctrl+Shift+8 / Ctrl+Shift+7 / Ctrl+Shift+9 |
| Quote / code block | Ctrl+Shift+. / Ctrl+Shift+C |
| Toggle task checkbox (outside a table) | Ctrl+Enter |
| Move line up / down (outside a table) | Alt+Up / Alt+Down |
| Insert table | Ctrl+Shift+T |
| Next / previous table cell (re-aligns the table) | Tab / Shift+Tab |
| Same column in the next row (adds a row; on an empty last row leaves the table) | Enter |
| Insert table row below / column right | Ctrl+Enter / Shift+Enter |
| Delete table row / column | Alt+Backspace / Alt+Shift+Backspace |
| Move table row up / down, column left / right | Alt+Up / Alt+Down, Alt+Left / Alt+Right |
| Find / replace | Ctrl+F / Ctrl+H |
| Next / previous match | F3 / Shift+F3, Enter / Shift+Enter in the find field |
| Match case / whole word / regular expression (find bar) | Alt+C / Alt+W / Alt+R |
| Replace / replace all (replace field) | Enter / Ctrl+Enter |
| Paste without turning a URL into a link | Ctrl+Shift+V |
| Copy instead of move while dragging selected text | Ctrl |
| About | F1 |

Inline toggles work on the selection or, without one, on the word at the caret. Pasting a
URL onto selected text makes it a link. The Table button in the toolbar lists every table
command; the table keys only act with the caret in a table. Pasting an image stores it in
`images/` beside the document and links it.

## Build

Needs Node with pnpm, Rust and the Tauri CLI (`cargo install tauri-cli`).

```sh
pnpm install
pnpm test                       # unit tests
pnpm build && pnpm e2e          # Chromium end-to-end check (/usr/bin/chromium, pdftotext)
```

Linux (webkit2gtk-4.1):

```sh
cargo tauri build --no-bundle   # src-tauri/target/release/mdpad
```

Windows, cross-compiled from Linux with [llvm-mingw](https://github.com/mstorsjo/llvm-mingw)
on `PATH`:

```sh
rustup target add x86_64-pc-windows-gnu
pnpm build
cd src-tauri && cargo build --release --target x86_64-pc-windows-gnu
```

Ship `mdpad.exe` together with `WebView2Loader.dll` from
`src-tauri/target/x86_64-pc-windows-gnu/release/`.

Open a file from the command line with `mdpad notes.md`.

## License

MIT
