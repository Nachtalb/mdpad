<div align="center">

<img src="src-tauri/icons/icon.svg" alt="mdpad logo" width="128">

# mdpad

**A small Markdown editor with a live preview, for Windows and Linux.**

[![Licence: MIT](https://img.shields.io/github/license/Nachtalb/mdpad)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/Nachtalb/mdpad)](https://github.com/Nachtalb/mdpad/releases/latest)
[![Release](https://github.com/Nachtalb/mdpad/actions/workflows/release.yml/badge.svg)](https://github.com/Nachtalb/mdpad/actions/workflows/release.yml)
[![Downloads](https://img.shields.io/github/downloads/Nachtalb/mdpad/total)](https://github.com/Nachtalb/mdpad/releases)
[![Platforms: Windows, Linux](https://img.shields.io/badge/platforms-Windows%20%C2%B7%20Linux-0078D4)](#install)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8D8?logo=tauri&logoColor=white)](https://tauri.app/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![CodeMirror 6](https://img.shields.io/badge/CodeMirror-6-D30707)](https://codemirror.net/)
[![Shiki](https://img.shields.io/badge/highlighting-Shiki-F38020)](https://shiki.style/)

</div>

mdpad edits one Markdown file at a time: the source on the left, the rendered page on the right, both kept at the same
place while you scroll.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="mdpad in split view with the table of contents, a Mermaid diagram, a table and code">
</picture>

## Features

- **Views**: editor, split or preview, with a resizable split and a table of contents sidebar.
- **Live preview**: scroll sync anchored on headings, paragraphs, tables and other blocks, in both directions.
- **Formatting**: toolbar and shortcuts for bold, italic, strikethrough, code, headings, lists, task lists, quotes and
  code blocks. Inline toggles act on the selection or the word at the caret. Pasting a URL onto selected text makes a
  link.
- **Tables**: insert, move and delete rows and columns, set the alignment; Tab moves to the next cell and re-aligns the table.
- **Code**: Shiki syntax highlighting in fenced code blocks, in the editor and in the preview.
- **Mermaid** diagrams in the preview.
- **Images**: paste an image to store it in `images/` beside the document, or drop files to link them.
- **Autosave**, on by default: a changed file is written at most every two seconds. A new document is saved once by
  hand first. The toolbar button turns it off.
- **Find and replace** with match case, whole word and regular expressions.
- **Themes**: auto (follows the system), light and dark.
- **PDF** through the print dialog.
- **Safe HTML**: inline HTML is limited to a whitelist modelled on GitHub's; scripts are removed and links to programs
  are refused.

## Install

Download from the [latest release](https://github.com/Nachtalb/mdpad/releases/latest). Check files against
`SHA256SUMS` with `sha256sum -c SHA256SUMS --ignore-missing`.

**Windows** (x64; needs the WebView2 runtime, which the installer downloads if it is missing):

- `mdpad-<version>-windows-x64-setup.exe` installs mdpad for the current user with a Start menu entry and an uninstaller,
  and offers it under "Open with" for `.md` and `.markdown` files.
- `mdpad-<version>-windows-x64-portable.zip` needs no installation: unpack it and run `mdpad.exe`.

The Windows files are not code-signed, so SmartScreen warns on the first start. Choose "More info", then "Run anyway".

**Linux** (x86_64):

- `mdpad-<version>-linux-x86_64.AppImage`: `chmod +x` it and run it.
- `mdpad_<version>_amd64.deb` for Debian, Ubuntu and derivatives: `sudo apt install ./mdpad_<version>_amd64.deb`.
- `mdpad-<version>-linux-x86_64.tar.gz` holds the bare binary; it needs webkit2gtk-4.1 installed.

## Usage

Open a file from the toolbar, by dropping it on the window, or from the command line with `mdpad notes.md`.

| Action | Shortcut |
| --- | --- |
| New / Open / Save / Save as | Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Shift+S |
| Print / save as PDF | Ctrl+P |
| Cycle editor, split, preview | Ctrl+\ |
| Table of contents | Ctrl+Shift+O |
| Undo / redo | Ctrl+Z / Ctrl+Y or Ctrl+Shift+Z |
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

The Table button in the toolbar lists every table command; the table keys only act with the caret in a table.

## Build from source

Needs Node 26 with pnpm, Rust and the Tauri CLI (`cargo install tauri-cli`).

```sh
pnpm install
pnpm test                       # unit tests
pnpm build && pnpm e2e          # Chromium end-to-end check (/usr/bin/chromium, pdftotext)
```

Linux (webkit2gtk-4.1):

```sh
cargo tauri build               # .deb and AppImage in src-tauri/target/release/bundle/
cargo tauri build --no-bundle   # only src-tauri/target/release/mdpad
```

Windows, cross-compiled from Linux with [llvm-mingw](https://github.com/mstorsjo/llvm-mingw) on `PATH`:

```sh
rustup target add x86_64-pc-windows-gnu
pnpm build
cd src-tauri && cargo build --release --target x86_64-pc-windows-gnu
```

Ship `mdpad.exe` together with `WebView2Loader.dll` from `src-tauri/target/x86_64-pc-windows-gnu/release/`. The
release builds come from [the release workflow](.github/workflows/release.yml) on GitHub's Windows and Ubuntu runners;
pushing a `v*` tag that matches the version in `package.json`, `Cargo.toml` and `tauri.conf.json` publishes one.

## Licence

[MIT](LICENSE)

Built with [Tauri](https://tauri.app/), [CodeMirror](https://codemirror.net/),
[markdown-it](https://github.com/markdown-it/markdown-it), [Shiki](https://shiki.style/),
[Mermaid](https://mermaid.js.org/) and [DOMPurify](https://github.com/cure53/DOMPurify). Icons from
[Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) and
[Octicons](https://github.com/primer/octicons).
