// Chromium check of the built frontend: run `pnpm build` first, then `pnpm e2e [screenshot dir]`.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url).pathname;
const fixture = join(root, "test/fixture.md");
const shots = process.argv[2] ?? mkdtempSync(join(tmpdir(), "mdpad-e2e-"));
const failures = [];
const check = (ok, what, value) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${value === undefined ? "" : `: ${JSON.stringify(value)}`}`);
  if (!ok) failures.push(what);
};

const port = await new Promise((r) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => r(port));
  });
});
const server = spawn(join(root, "node_modules/.bin/vite"), ["preview", "--port", String(port), "--strictPort"], {
  cwd: root,
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((r) => server.stdout.on("data", (d) => String(d).includes(String(port)) && r()));
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => d.accept());
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector(".cm-content");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  // The editor's EditorView, through CodeMirror's DOM back-reference (test-only).
  const tHelpers = `
      window.T = {
        view: () => document.querySelector(".cm-content").cmTile.root.view,
        ed: () => T.view().scrollDOM,
        pv: () => document.getElementById("mdpad-preview"),
        frames: (n = 2) => new Promise((r) => { const f = () => (--n ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); }),
        wait: (ms) => new Promise((r) => setTimeout(r, ms)),
        lineTop(l) {
          const v = T.view(), ed = v.scrollDOM;
          return v.lineBlockAt(v.state.doc.line(l + 1).from).top + v.documentTop - ed.getBoundingClientRect().top + ed.scrollTop;
        },
        max: (el) => el.scrollHeight - el.clientHeight,
        doc: () => T.view().state.doc.toString(),
      };`;
  await page.addScriptTag({ content: tHelpers });

  const theme = async (name) => {
    for (let i = 0; i < 3 && !(await page.getAttribute("#mdpad-toolbar button[aria-label^='Theme:']", "aria-label")).startsWith(`Theme: ${name}`); i++)
      await page.click("#mdpad-toolbar button[aria-label^='Theme:']");
  };
  const openFixture = async () => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Control+o")]);
    await chooser.setFiles(fixture);
    await page.waitForFunction(() => document.querySelectorAll(".mermaid svg").length === 2, null, { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector("#mdpad-content pre:not(:has(.sk))"), null, { timeout: 30000 });
    await page.evaluate(() => T.frames(3));
  };
  await page.click(".cm-content");
  await openFixture();

  // 1. Scroll sync, measured at every [data-line] element by test/page-checks.js (the WebView2 run uses it too)
  await page.addScriptTag({ path: join(root, "test/page-checks.js") });
  const mermaid = await page.evaluate(() => mermaidLabels());
  check(mermaid.length === 2 && mermaid.every((m) => m.ok), "every mermaid node, subgraph and participant has a visible label", mermaid);
  const syncErrors = [];
  const measure = async (label, opts) => {
    const s = await page.evaluate((o) => measureSync(o).then(summariseSync), opts);
    for (const [dir, r] of Object.entries(s)) {
      syncErrors.push([label, dir, r.max]);
      console.log(`     ${label} ${dir} worst: ${r.worst.join("  ")}`);
      check(r.n >= 100 && r.fails.length === 0, `${label} ${dir}: ${r.n} positions (${r.unreachable} past a scroll end), max |error| ${r.max}px, ${r.fails.length} over tolerance`, r.fails);
    }
  };
  const ends = () =>
    page.evaluate(async () => {
      const ed = T.ed(), pv = T.pv();
      const out = {};
      const both = () => [Math.round(ed.scrollTop), Math.round(pv.scrollTop), Math.round(T.max(ed)), Math.round(T.max(pv))];
      ed.dispatchEvent(new WheelEvent("wheel"));
      ed.scrollTop = 1e7;
      await T.frames(4);
      ed.scrollTop = 1e7;
      await T.frames(4);
      out.editorMax = both();
      ed.scrollTop = 0;
      await T.frames(4);
      out.editorTop = both();
      pv.dispatchEvent(new WheelEvent("wheel"));
      pv.scrollTop = 1e7;
      await T.frames(4);
      out.previewMax = both();
      pv.scrollTop = 0;
      await T.frames(4);
      out.previewTop = both();
      let events = 0;
      const count = () => events++;
      ed.dispatchEvent(new WheelEvent("wheel"));
      ed.scrollTop = T.lineTop(165);
      await T.wait(300);
      const a = [ed.scrollTop, pv.scrollTop];
      ed.addEventListener("scroll", count);
      pv.addEventListener("scroll", count);
      await T.wait(300);
      ed.removeEventListener("scroll", count);
      pv.removeEventListener("scroll", count);
      out.storm = { after300: a.map(Math.round), after600: [ed.scrollTop, pv.scrollTop].map(Math.round), eventsBetween: events };
      return out;
    });

  for (const width of [1280, 900]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => T.frames(4));
    await measure(`${width}px`);
    const r = await ends();
    const [eMaxE, eMaxP, edMax, pvMax] = r.editorMax;
    const [pMaxE, pMaxP] = r.previewMax;
    check(eMaxE >= edMax - 1 && eMaxP >= pvMax - 1, `${width}px editor at max -> preview at max`, r.editorMax);
    check(pMaxE >= edMax - 1 && pMaxP >= pvMax - 1, `${width}px preview at max -> editor at max`, r.previewMax);
    check(r.editorTop[0] === 0 && r.editorTop[1] === 0, `${width}px editor at 0 -> preview at 0`, r.editorTop);
    check(r.previewTop[0] === 0 && r.previewTop[1] === 0, `${width}px preview at 0 -> editor at 0`, r.previewTop);
    check(r.storm.eventsBetween === 0 && String(r.storm.after300) === String(r.storm.after600), `${width}px stable 300 ms after one scroll`, r.storm);
  }

  // Resizing re-aligns the panes by itself: 1280 -> 900 -> 1280 with no input in between.
  const aligned = () =>
    page.evaluate(() => {
      const el = document.querySelector('#mdpad-content [data-line="165"]');
      const ed = +(T.lineTop(165) - T.ed().scrollTop).toFixed(1);
      const pv = +(el.getBoundingClientRect().top - T.pv().getBoundingClientRect().top).toFixed(1);
      return { ed, pv, err: +(pv - ed).toFixed(1) };
    });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(async () => {
    T.ed().dispatchEvent(new WheelEvent("wheel"));
    for (let k = 0; k < 3; k++) {
      T.ed().scrollTop = T.lineTop(165) + 0.5;
      await T.frames(3);
    }
  });
  const resized = [["1280", await aligned()]];
  for (const width of [900, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => T.wait(300));
    resized.push([String(width), await aligned()]);
  }
  check(resized.every(([, r]) => Math.abs(r.err) <= 4.5), "after 1280 -> 900 -> 1280 the panes stay aligned with no input (p@165 offsets)", resized);
  await measure("1280px after 900px round trip", { fractions: [] });

  // Slow real wheel scrolling over the whole document: neither pane ever moves backwards.
  for (const who of ["editor", "preview"]) {
    const box = await page.evaluate((who) => {
      const r = (who === "editor" ? T.ed() : T.pv()).getBoundingClientRect();
      T.ed().scrollTop = 0;
      T.pv().scrollTop = 0;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, who);
    await page.mouse.move(box.x, box.y);
    await page.mouse.wheel(0, 1);
    await page.evaluate(() => T.frames(4));
    const steps = [];
    for (let i = 0; i < 3000; i++) {
      await page.mouse.wheel(0, 60);
      const s = await page.evaluate(async (who) => {
        await T.frames(2);
        const [d, f] = who === "editor" ? [T.ed(), T.pv()] : [T.pv(), T.ed()];
        return [d.scrollTop, f.scrollTop, d.scrollTop >= T.max(d) - 1];
      }, who);
      steps.push(s);
      if (s[2]) break;
    }
    const back = (k) => steps.slice(1).filter((s, i) => s[k] < steps[i][k] - 0.5).length;
    const jump = Math.max(...steps.slice(1).map((s, i) => s[1] - steps[i][1]));
    const r = { steps: steps.length, reachedEnd: steps.at(-1)[2], driverBackwards: back(0), followerBackwards: back(1), largestFollowerStep: Math.round(jump) };
    check(r.reachedEnd && r.driverBackwards === 0 && r.followerBackwards === 0, `slow wheel through the ${who}: both panes only move forward`, r);
  }

  // Typing: at the end the preview's last block stays visible; in the middle neither pane jumps.
  const original = await page.evaluate(() => T.doc());
  const restore = async () => {
    for (let i = 0; i < 30 && (await page.evaluate(() => T.doc())) !== original; i++) await page.keyboard.press("Control+z");
    return (await page.evaluate(() => T.doc())) === original;
  };
  await page.click(".cm-content");
  await page.keyboard.press("Control+End");
  const atEnd = [];
  for (const text of ["\n\nA paragraph typed at the end", " that keeps growing until it wraps across lines in the preview", "\n\n- and a list item"]) {
    await page.keyboard.type(text);
    atEnd.push(await page.evaluate(async () => {
      await T.frames(4);
      const last = document.getElementById("mdpad-content").lastElementChild.getBoundingClientRect();
      const pv = T.pv().getBoundingClientRect();
      return { lastTop: Math.round(last.top - pv.top), lastBottom: Math.round(last.bottom - pv.top), paneHeight: Math.round(pv.height) };
    }));
  }
  check(atEnd.every((r) => r.lastTop >= 0 && r.lastBottom <= r.paneHeight), "typing at the end keeps the preview's last block visible", atEnd);
  const endRestored = await restore();
  const mid = await page.evaluate(async () => {
    const v = T.view();
    T.ed().dispatchEvent(new WheelEvent("wheel"));
    for (let k = 0; k < 3; k++) {
      T.ed().scrollTop = T.lineTop(165) - 200;
      await T.frames(3);
    }
    v.dispatch({ selection: { anchor: v.state.doc.line(166).to } });
    v.focus();
    const el = document.querySelector('#mdpad-content [data-line="165"]');
    const b = v.lineBlockAt(v.state.doc.line(166).from);
    return { ed: T.ed().scrollTop, pv: T.pv().scrollTop, edH: b.bottom - b.top, pvH: el.getBoundingClientRect().height };
  });
  await page.keyboard.type(" Extra words typed in the middle of the document to make this paragraph wrap onto more lines.");
  const midAfter = await page.evaluate(async () => {
    await T.frames(4);
    const v = T.view();
    const el = document.querySelector('#mdpad-content [data-line="165"]');
    const b = v.lineBlockAt(v.state.doc.line(166).from);
    return { ed: T.ed().scrollTop, pv: T.pv().scrollTop, edH: b.bottom - b.top, pvH: el.getBoundingClientRect().height };
  });
  const shift = { editor: Math.round(midAfter.ed - mid.ed), editorBlockGrew: Math.round(midAfter.edH - mid.edH), preview: Math.round(midAfter.pv - mid.pv), previewBlockGrew: Math.round(midAfter.pvH - mid.pvH) };
  check(Math.abs(shift.editor) <= Math.abs(shift.editorBlockGrew) + 1 && Math.abs(shift.preview) <= Math.abs(shift.previewBlockGrew) + 1, "typing in the middle moves neither pane more than the edited block grew", shift);
  check(endRestored && (await restore()), "undo restores the fixture after the typing checks");
  await page.setViewportSize({ width: 1280, height: 800 });

  // 3. Rendering, TOC, views, PDF
  const render = await page.evaluate(() => ({
    mermaidSvgs: document.querySelectorAll("#mdpad-content .mermaid svg").length,
    shikiSpans: document.querySelectorAll("#mdpad-content pre code .sk").length,
    dataImage: document.querySelector("#mdpad-content img[src^='data:']")?.naturalWidth ?? 0,
    headings: [...document.querySelectorAll("#mdpad-content :is(h1,h2,h3,h4,h5,h6)")].map((h) => h.textContent),
  }));
  check(render.mermaidSvgs === 2, "both mermaid diagrams rendered an <svg>", render.mermaidSvgs);
  check(render.shikiSpans > 20, "code blocks carry highlighted spans", render.shikiSpans);
  check(render.dataImage > 0, "inline data: image loaded (naturalWidth)", render.dataImage);
  await page.keyboard.press("Control+Shift+O");
  await page.evaluate(() => T.frames(3));
  const tocTexts = await page.locator("#mdpad-toc button").allTextContents();
  check(JSON.stringify(tocTexts) === JSON.stringify(render.headings), `TOC lists all ${render.headings.length} headings`, tocTexts.length);
  for (const i of [5, 14, render.headings.length - 2]) {
    await page.locator("#mdpad-toc button").nth(i).click();
    await page.evaluate(() => T.frames(6));
    const r = await page.evaluate((i) => {
      const h = document.querySelectorAll("#mdpad-content :is(h1,h2,h3,h4,h5,h6)")[i];
      return {
        preview: +(h.getBoundingClientRect().top - T.pv().getBoundingClientRect().top).toFixed(1),
        editor: +(T.lineTop(+h.dataset.line) - T.ed().scrollTop).toFixed(1),
        active: document.querySelector("#mdpad-toc .active")?.textContent === h.textContent,
      };
    }, i);
    check(Math.abs(r.preview) <= 4 && Math.abs(r.editor) <= 4 && r.active, `TOC click "${render.headings[i]}" puts it at the top of both panes`, r);
  }
  await page.screenshot({ path: join(shots, "split-light.png") });
  await theme("Dark");
  await page.waitForFunction(() => document.querySelectorAll(".mermaid svg").length === 2);
  await page.evaluate(() => T.frames(4));
  await page.screenshot({ path: join(shots, "split-dark.png") });
  await theme("Auto");

  const widths = () => page.evaluate(() => ["editor", "preview"].map((i) => document.getElementById(`mdpad-${i}`).getBoundingClientRect().width > 0));
  const views = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Control+Backslash");
    views.push(String(await widths()));
  }
  check(String(views) === String(["false,true", "true,false", "true,true"]), "Ctrl+\\ cycles split -> preview -> editor -> split", views);
  await page.keyboard.press("Control+Backslash");
  await page.evaluate(() => T.frames(4));
  await page.screenshot({ path: join(shots, "preview-only.png") });
  await page.keyboard.press("Control+Backslash");

  const pdf = join(shots, "print.pdf");
  writeFileSync(pdf, await page.pdf({ format: "A4" }));
  const text = execFileSync("pdftotext", [pdf, "-"], { encoding: "utf8" });
  const status = await page.locator("#mdpad-status").innerText();
  check(
    text.includes("Section 4: overview") && text.includes("Numbered item 3 in section 2") && !text.includes("Ln ") && !text.includes(" words") && !text.includes("Characters:") && !text.includes("```"),
    "PDF (print media, editor-only view) has preview text and no app chrome or editor text",
    { chars: text.length, status },
  );
  await page.keyboard.press("Control+Backslash");

  // Code highlighting in both panes
  const fenceColours = () =>
    page.evaluate(async () => {
      const v = T.view();
      const doc = T.doc();
      const texts = (els) => els.flatMap((el) => {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const r = [];
        for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim()) r.push(n);
        return r;
      });
      const colour = (n) => getComputedStyle(n.parentElement).color;
      const out = {};
      for (const lang of ["js", "python", "rust", "json", "bash", "mermaid"]) {
        const at = doc.indexOf("```" + lang + "\n");
        const first = v.state.doc.lineAt(at).number + 1;
        const last = first + doc.slice(at).split("\n").slice(1).findIndex((l) => l.startsWith("```")) - 1;
        T.ed().scrollTop = T.lineTop(first - 2);
        await T.frames(4);
        await T.wait(80);
        const lines = [];
        for (let l = first; l <= last; l++) {
          const n = v.domAtPos(v.state.doc.line(l).from).node;
          lines.push((n.nodeType === 3 ? n.parentElement : n).closest(".cm-line"));
        }
        const nodes = texts(lines);
        const str = nodes.find((n) => n.textContent.includes("str"));
        const pre = document.querySelector(`#mdpad-content pre code.language-${lang}`);
        const pstr = pre && texts([pre]).find((n) => n.textContent.includes("str"));
        out[lang] = { editor: new Set(nodes.map(colour)).size, preview: pre ? new Set(texts([pre]).map(colour)).size : "diagram", str: str && colour(str), previewStr: pstr && colour(pstr) };
      }
      return out;
    });
  await page.keyboard.press("Control+n");
  await page.click(".cm-content");
  const samples = {
    js: 'const s = "str"; // note\nexport function add(a, b) { return a + b; }',
    python: 'def f(x):\n    return "str" + str(x)  # note',
    rust: 'fn main() {\n    let s = "str"; // note\n    println!("{}", s.len());\n}',
    json: '{ "name": "str", "count": 3, "ok": true }',
    bash: 'for f in *.md; do\n  echo "str $f" # note\ndone',
    mermaid: "graph TD\n  A[Start] -->|label| B(End)",
  };
  await page.keyboard.insertText(`# Code\n\n${Object.entries(samples).map(([l, c]) => "```" + l + "\n" + c + "\n```\n").join("\n")}\nThe end.\n`);
  await page.waitForFunction(() => document.querySelectorAll("#mdpad-content pre code .sk").length > 20 && document.querySelector(".mermaid svg"), null, { timeout: 30000 });
  const light = await fenceColours();
  check(Object.values(light).every((x) => x.editor >= 3), "editor fences js, python, rust, json, bash, mermaid show >= 3 colours", Object.fromEntries(Object.entries(light).map(([k, x]) => [k, x.editor])));
  check(["js", "python", "rust", "json", "bash"].every((l) => light[l].str && light[l].str === light[l].previewStr && light[l].preview >= 3), "a string token has the same colour in editor and preview", light);
  const jsPre = await page.evaluateHandle(() => document.querySelector("#mdpad-content pre code.language-js").parentElement);
  await page.evaluate(() => { const v = T.view(); const end = v.state.doc.length - 1; v.dispatch({ changes: { from: end, insert: " typed" } }); });
  await page.evaluate(() => T.frames(4));
  const kept = await page.evaluate((pre) => pre.isConnected && pre === document.querySelector("#mdpad-content pre code.language-js").parentElement, jsPre);
  await page.evaluate(() => { const v = T.view(); const end = v.state.doc.length - 7; v.dispatch({ changes: { from: end, to: end + 6 } }); });
  check(kept, "typing elsewhere keeps the highlighted preview block node", kept);
  await theme("Dark");
  await page.evaluate(() => T.frames(4));
  const darkColours = await fenceColours();
  await theme("Auto");
  check(darkColours.js.str !== light.js.str && darkColours.js.previewStr !== light.js.previewStr && darkColours.js.str === darkColours.js.previewStr, "theme switch recolours code without a reload", [light.js.str, darkColours.js.str, darkColours.js.previewStr]);
  await page.evaluate(() => { T.ed().scrollTop = 0; });
  await page.evaluate(() => T.frames(4));

  // Theme: auto follows the system live; the choice cycles and survives a reload
  const resolved = () => page.evaluate(() => [document.querySelector("#mdpad-toolbar button[aria-label^='Theme:']").getAttribute("aria-label"), document.documentElement.dataset.theme]);
  const themeSteps = [];
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => T.frames(2));
  themeSteps.push(["system light", ...(await resolved())]);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => T.frames(2));
  themeSteps.push(["system dark", ...(await resolved())]);
  for (const n of [1, 2, 3]) {
    await page.click("#mdpad-toolbar button[aria-label^='Theme:']");
    themeSteps.push([`click ${n}`, ...(await resolved())]);
  }
  await theme("Light");
  await page.reload();
  await page.waitForSelector(".cm-content");
  await page.addScriptTag({ content: tHelpers });
  themeSteps.push(["reload", ...(await resolved())]);
  await theme("Auto");
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => T.frames(2));
  themeSteps.push(["system light", ...(await resolved())]);
  check(
    JSON.stringify(themeSteps.map((s) => s.slice(1))) ===
      JSON.stringify([
        ["Theme: Auto (follows system)", "light"], ["Theme: Auto (follows system)", "dark"], ["Theme: Light", "light"], ["Theme: Dark", "dark"],
        ["Theme: Auto (follows system)", "dark"], ["Theme: Light", "light"], ["Theme: Auto (follows system)", "light"],
      ]),
    "theme: auto by default and follows the system live, cycles auto -> light -> dark, survives a reload",
    themeSteps,
  );

  // About
  const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  await page.click("#mdpad-toolbar button[aria-label='About mdpad (F1)']");
  const aboutOpen = await page.evaluate(() => ({ open: document.getElementById("mdpad-about").open, text: document.getElementById("mdpad-about").innerText }));
  await page.keyboard.press("Escape");
  await page.evaluate(() => T.frames(2));
  const aboutClosed = await page.evaluate(() => ({ open: document.getElementById("mdpad-about").open, focus: document.activeElement.classList.contains("cm-content") }));
  await page.keyboard.press("F1");
  const f1 = await page.evaluate(() => document.getElementById("mdpad-about").open);
  await page.mouse.click(5, 790);
  const backdrop = await page.evaluate(() => document.getElementById("mdpad-about").open);
  check(aboutOpen.open && aboutOpen.text.includes(`Version ${version}`) && !aboutClosed.open && aboutClosed.focus && f1 && !backdrop,
    `About opens from the button and F1, shows version ${version}, Escape and a backdrop click close it`, { ...aboutOpen, aboutClosed, f1, backdrop });

  // Table editing: shortcuts, Tab/Enter, the Table menu, undo
  await page.keyboard.press("Control+n");
  await page.click(".cm-content");
  const tableSteps = [];
  const tcaret = (p) => page.evaluate((p) => T.view().dispatch({ selection: { anchor: p } }), p);
  const typeKeys = async (seq) => {
    for (const k of seq) await (k === "Tab" ? page.keyboard.press(k) : page.keyboard.type(k));
  };
  const withCaret = () => page.evaluate(() => {
    const s = T.view().state.selection.main;
    const d = T.doc();
    return s.empty ? d.slice(0, s.from) + "‸" + d.slice(s.from) : d.slice(0, s.from) + "«" + d.slice(s.from, s.to) + "»" + d.slice(s.to);
  });
  const tableStep = async (what, want) => {
    const got = await withCaret();
    tableSteps.push([what, got]);
    check(got === want, `table: ${what}`, got);
  };
  await page.keyboard.press("Control+Shift+T");
  await tableStep("Ctrl+Shift+T inserts a table with Column 1 selected",
    "| «Column 1» | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |");
  await typeKeys(["Name", "Tab", "Age", "Tab", "City", "Tab", "Ann", "Tab", "30", "Tab", "Rome", "Tab", "Bob", "Tab", "41", "Tab", "Oslo"]);
  await tableStep("Tab fills the cells and aligns the columns",
    "| Name | Age | City |\n| ---- | --- | ---- |\n| Ann  | 30  | Rome |\n| Bob  | 41  | Oslo‸     |");
  await page.keyboard.press("Enter");
  await tableStep("Enter in the last row adds a row, same column",
    "| Name | Age | City |\n| ---- | --- | ---- |\n| Ann  | 30  | Rome |\n| Bob  | 41  | Oslo |\n|      |     | ‸     |");
  await page.keyboard.press("Enter");
  await tableStep("Enter on the empty last row leaves the table",
    "| Name | Age | City |\n| ---- | --- | ---- |\n| Ann  | 30  | Rome |\n| Bob  | 41  | Oslo |\n\n‸");
  const at30 = await page.evaluate(() => T.doc().indexOf("30") + 1);
  await tcaret(at30);
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Zip");
  await tableStep("Shift+Enter inserts a column right, header selected",
    "| Name | Age | Zip‸ | City |\n| ---- | --- | ------ | ---- |\n| Ann  | 30  |        | Rome |\n| Bob  | 41  |        | Oslo |\n\n");
  await page.keyboard.press("Alt+Shift+Backspace");
  await tableStep("Alt+Shift+Backspace deletes the column",
    "| Name | Age | ‸City |\n| ---- | --- | ---- |\n| Ann  | 30  | Rome |\n| Bob  | 41  | Oslo |\n\n");
  await tcaret(await page.evaluate(() => T.doc().indexOf("30") + 1));
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("29");
  await tableStep("Ctrl+Enter inserts a row below",
    "| Name | Age | City |\n| ---- | --- | ---- |\n| Ann  | 30  | Rome |\n|      | 29‸    |      |\n| Bob  | 41  | Oslo |\n\n");
  await page.keyboard.press("Alt+Backspace");
  await tableStep("Alt+Backspace deletes the row",
    "| Name | Age | City |\n| ---- | --- | ---- |\n| Ann  | 30  | Rome |\n| Bob  | ‸41  | Oslo |\n\n");
  const beforeAlign = await page.evaluate(() => T.doc());
  await page.click("#mdpad-toolbar button[aria-label='Table']");
  const menuShown = await page.evaluate(() => !document.querySelector(".mdpad-menu").hidden);
  await page.click(".mdpad-menu button[data-action='alignRight']");
  await tableStep("menu: Align right on the Age column",
    "| Name | Age | City |\n| ---- | --: | ---- |\n| Ann  |  30 | Rome |\n| Bob  |  ‸41 | Oslo |\n\n");
  const menuClosed = await page.evaluate(() => ({ hidden: document.querySelector(".mdpad-menu").hidden, focus: document.activeElement.classList.contains("cm-content") }));
  check(menuShown && menuClosed.hidden && menuClosed.focus, "menu opens under the button and closes with focus back in the editor", { menuShown, ...menuClosed });
  await page.keyboard.press("Control+z");
  check((await page.evaluate(() => T.doc())) === beforeAlign, "undo restores the table before the alignment", await page.evaluate(() => T.doc()));
  await tcaret(await page.evaluate(() => T.doc().length));
  await page.click("#mdpad-toolbar button[aria-label='Table']");
  const menuOutside = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".mdpad-menu button")].map((b) => [b.dataset.action, !b.disabled])));
  await page.keyboard.press("Escape");
  const escaped = await page.evaluate(() => ({ hidden: document.querySelector(".mdpad-menu").hidden, focus: document.activeElement.classList.contains("cm-content") }));
  check(Object.entries(menuOutside).every(([a, on]) => on === (a === "tableInsert")) && escaped.hidden && escaped.focus,
    "outside a table only Insert table is enabled; Escape closes the menu into the editor", { menuOutside, escaped });
  console.log(`table steps: ${JSON.stringify(tableSteps.map(([w]) => w))}`);

  // 2. Shortcuts, link paste, undo
  await page.keyboard.press("Control+n");
  await page.click(".cm-content");
  await page.keyboard.type("hello world");
  const doc = () => page.evaluate(() => T.doc());
  const caret = (from, to = from) => page.evaluate(([a, b]) => T.view().dispatch({ selection: { anchor: a, head: b } }), [from, to]);
  await caret(2);
  await page.keyboard.press("Control+b");
  const bolded = await doc();
  await page.keyboard.press("Control+z");
  check(bolded === "**hello** world" && (await doc()) === "hello world", "Ctrl+B on a word without selection, undo restores", [bolded, await doc()]);
  await caret(6, 11);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "https://example.com/x");
    document.querySelector(".cm-content").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const pasted = await doc();
  await page.keyboard.press("Control+z");
  check(pasted === "hello [world](https://example.com/x)" && (await doc()) === "hello world", "URL pasted onto a selection becomes a link, undo restores", [pasted, await doc()]);
  await caret(1);
  await page.keyboard.press("Control+k");
  const linked = await doc();
  const sel = await page.evaluate(() => { const s = T.view().state.selection.main; return T.doc().slice(s.from, s.to); });
  await page.keyboard.press("Control+z");
  check(linked === "[hello](url) world" && sel === "url" && (await doc()) === "hello world", "Ctrl+K links the word with url selected, undo restores", [linked, sel, await doc()]);

  const relDoc = "[rel](other.md) [pdf](docs/x.pdf) [gone](missing.png)\n";
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(relDoc);
  await page.evaluate(() => T.frames(4));
  const href0 = page.url();
  for (const a of await page.locator("#mdpad-content a").all()) await a.click();
  await page.waitForTimeout(300);
  const nav = { href: page.url(), pages: browser.contexts()[0].pages().length, editorIntact: (await doc()) === relDoc };
  check(nav.href === href0 && nav.pages === 1 && nav.editorIntact, "clicking relative links keeps location.href and the document", nav);

  await page.click(".cm-content");
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("![](C:/a b/c.png)\n\n![](C:\\a b\\c.png)\n\n![](/abs/x.png)\n\n![](rel/x.png)\n");
  await page.evaluate(() => T.frames(4));
  const srcs = await page.evaluate(() => [...document.querySelectorAll("#mdpad-content img")].map((i) => i.getAttribute("src")));
  const imgClick = await page.evaluate(async () => {
    const opened = [];
    const orig = window.open;
    window.open = (u) => opened.push(u);
    const imgs = [...document.querySelectorAll("#mdpad-content img")];
    imgs.forEach((i) => i.click());
    window.open = orig;
    return { titles: imgs.map((i) => i.title), cursor: getComputedStyle(imgs[0]).cursor, opened, href: location.href };
  });
  check(imgClick.titles[0] === "C:/a b/c.png" && imgClick.cursor === "pointer" && imgClick.opened.length === 0 && imgClick.href === href0,
    "images: title is the path, pointer cursor, a click on a local image does not navigate", imgClick);
  check(String(srcs) === String(["C:/a b/c.png", "C:/a b/c.png", "/abs/x.png", "rel/x.png"]), "absolute Windows, absolute and relative image paths keep a src", srcs);

  // Text drag with real mouse events
  await page.click(".cm-content");
  await page.keyboard.press("Control+a");
  const dragDoc = "alpha beta gamma\nline two\n";
  await page.keyboard.insertText(dragDoc);
  const xy = (p) => page.evaluate((p) => { const c = T.view().coordsAtPos(p); return { x: (c.left + c.right) / 2 + 1, y: (c.top + c.bottom) / 2 }; }, p);
  const dragState = () => page.evaluate(() => ({
    ghost: document.querySelector(".mdpad-ghost")?.textContent ?? null,
    cursor: getComputedStyle(document.querySelector(".cm-content")).cursor,
    toolbarCursor: getComputedStyle(document.querySelector("#mdpad-toolbar")).cursor,
    caret: !!document.querySelector(".cm-dropCaret"),
  }));
  const startDrag = async () => {
    await caret(6, 10);
    const a = await xy(7);
    await page.mouse.move(a.x, a.y);
    const hover = await dragState();
    await page.mouse.down();
    const b = await xy(22);
    await page.mouse.move(b.x, b.y, { steps: 5 });
    return hover;
  };
  const hover = await startDrag();
  const moving = await dragState();
  await page.keyboard.down("Control");
  const copying = await dragState();
  await page.keyboard.up("Control");
  const s7 = await xy(8);
  await page.mouse.move(s7.x, s7.y, { steps: 3 });
  const overSel = await dragState();
  await page.mouse.move(400, 15, { steps: 3 });
  const outside = await dragState();
  const t = await xy(22);
  await page.mouse.move(t.x, t.y, { steps: 3 });
  await page.mouse.up();
  const moved = await doc();
  const afterUp = await dragState();
  await page.keyboard.press("Control+z");
  const undone = await doc();
  await startDrag();
  await page.keyboard.down("Control");
  await page.mouse.up();
  await page.keyboard.up("Control");
  const copied = await doc();
  await page.keyboard.press("Control+z");
  await startDrag();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  const cancelled = { doc: await doc(), ...(await dragState()) };
  check(hover.cursor === "default", "pointer over a selection is the arrow", hover.cursor);
  check(moving.ghost === "beta" && moving.cursor === "move" && moving.caret, "dragging shows the ghost, move cursor and drop caret", moving);
  check(copying.cursor === "copy", "Ctrl while dragging shows the copy cursor", copying.cursor);
  check(overSel.cursor === "not-allowed" && outside.toolbarCursor === "not-allowed", "over the selection and outside the editor: not-allowed", [overSel.cursor, outside.toolbarCursor]);
  check(moved === "alpha  gamma\nline betatwo\n" && afterUp.ghost === null && !afterUp.caret && undone === dragDoc, "drop moves the text, ghost gone, undo restores", [moved, afterUp, undone]);
  check(copied === "alpha beta gamma\nline betatwo\n", "Ctrl-drop copies", copied);
  check(cancelled.doc === dragDoc && cancelled.ghost === null && cancelled.cursor !== "move", "Escape cancels the drag", cancelled);

  // Find and replace bar
  await page.click(".cm-content");
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("foo Foo foo bar\nfoo\n");
  await caret(0);
  await page.keyboard.press("Control+f");
  await page.keyboard.type("foo");
  const bar = () => page.evaluate(() => {
    const f = document.querySelector(".mdpad-find");
    const s = T.view().state.selection.main;
    return { count: f?.querySelector(".count").textContent, sel: [s.from, s.to], replaceShown: !!f && getComputedStyle(f.querySelector(".replace")).display !== "none" };
  });
  const typed = await bar();
  await page.keyboard.press("Enter");
  const next1 = await bar();
  await page.click(".mdpad-find [name=case]");
  const cased = await bar();
  await page.click(".mdpad-find [name=next]");
  const next2 = await bar();
  await page.click(".mdpad-find [name=prev]");
  const prev = await bar();
  check(typed.count === "? of 4" && next1.count === "1 of 4" && String(next1.sel) === "0,3", "Ctrl+F, typing counts matches, Enter selects the first", [typed, next1]);
  check(cased.count.endsWith("of 3") && String(next2.sel) === "8,11" && String(prev.sel) === "0,3", "match case toggles the count, next/previous move the selection", [cased, next2, prev]);
  await page.keyboard.press("Control+h");
  const repl = await bar();
  await page.keyboard.type("baz");
  await page.click(".mdpad-find [name=all]");
  const replaced = await doc();
  const sizes = await page.evaluate(() => [...document.querySelectorAll(".mdpad-find input, .mdpad-find button")].map((e) => e.getBoundingClientRect().height));
  await page.keyboard.press("Escape");
  const closed = await page.evaluate(() => ({ panel: !!document.querySelector(".mdpad-find"), focus: document.activeElement.classList.contains("cm-content") }));
  await page.keyboard.press("Control+z");
  check(repl.replaceShown && replaced === "baz Foo baz bar\nbaz\n" && (await doc()) === "foo Foo foo bar\nfoo\n", "Ctrl+H shows replace, replace all, undo restores", [repl, replaced, await doc()]);
  check(!closed.panel && closed.focus, "Escape closes the bar and focuses the editor", closed);
  check(new Set(sizes).size === 1, "find bar inputs and buttons have one height", sizes);

  // 4. Sanitising
  await page.click(".cm-content");
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText('<img src=x onerror="window.__xss=1">\n\n<script>window.__xss=1</script>\n\n[x](javascript:window.__xss=1)\n');
  await page.evaluate(() => T.frames(4));
  await page.locator("#mdpad-content a").first().click({ timeout: 1000 }).catch(() => {});
  await page.waitForTimeout(300);
  const xss = await page.evaluate(() => window.__xss);
  check(xss === undefined, "hostile HTML does not run (window.__xss undefined)", xss ?? "undefined");

  // Only whitelisted HTML survives; nothing in the preview can submit, embed or restyle.
  await page.click(".cm-content");
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(
    '<form action="https://example.com"><input type="submit" value="x"><button>y</button><select><option>z</option></select><textarea>t</textarea></form>\n\n' +
      '<iframe src="https://example.com"></iframe>\n\n<video src=x></video>\n\n' +
      '<a href="x" target="_blank" onclick="1" style="position:fixed" class="cm-content language-x">k</a>\n\n<div style="position:fixed;inset:0">cover</div>\n\n' +
      "<details><summary>s</summary>body</details>\n\n<kbd>Ctrl</kbd> <sub>2</sub> <img src=\"a.png\" width=\"100\">\n\n- [x] done\n\n" +
      "| l | r |\n| :-- | --: |\n| 1 | 2 |\n\n```js\nconst a = 1;\n```\n",
  );
  await page.evaluate(() => T.frames(4));
  const html = await page.evaluate(() => {
    const c = document.getElementById("mdpad-content");
    const n = (s) => c.querySelectorAll(s).length;
    // Code colours are the app's own spans, carrying nothing but Shiki's colour variables.
    const own = (e, a) => a === "style" && e.matches("pre code span.sk") && /^(--shiki-[\w-]+:[^;]+;?\s*)+$/.test(e.getAttribute("style"));
    const attrs = [...c.querySelectorAll("*")].flatMap((e) => [...e.attributes].filter((a) => !own(e, a.name)).map((a) => a.name)).filter((a) => a === "style" || a === "target" || a.startsWith("on"));
    return {
      banned: Object.fromEntries(["form", "input:not([type=checkbox])", "button", "select", "textarea", "iframe", "video"].map((s) => [s, n(s)])),
      badAttrs: attrs,
      linkClass: c.querySelector("a")?.className,
      kept: { details: n("details summary"), kbd: n("kbd"), sub: n("sub"), img100: n("img[width='100']"), checkbox: n("input[type=checkbox][disabled]"), alignedTh: n("th[align=left]") + n("td[align=right]"), code: n("pre code") },
      text: c.textContent.includes("cover") && c.textContent.includes("t"),
    };
  });
  check(
    Object.values(html.banned).every((v) => v === 0) && html.badAttrs.length === 0 && html.linkClass === "language-x" &&
      Object.values(html.kept).every((v) => v > 0) && html.text,
    "HTML whitelist: no controls, embeds, style/on*/target; details, kbd, sub, img, checkbox, aligned table, code kept",
    html,
  );
  // The editor caret is shown in the preview, and a collapsible holding it stays open.
  await page.click(".cm-content");
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("# Title\n\nalpha **bold** omega\n\n<details>\n<summary>More</summary>\n\ninside text\n\n</details>\n\n```js\nconst a = 1;\n```\n");
  const caretAt = async (needle, delta) => {
    await page.evaluate(([n, d]) => { const v = T.view(); v.dispatch({ selection: { anchor: T.doc().indexOf(n) + d } }); v.focus(); }, [needle, delta]);
    await page.evaluate(() => T.frames(4));
    return page.evaluate(() => {
      const c = document.getElementById("mdpad-caret").getBoundingClientRect();
      return { x: c.left + c.width / 2, y: c.top, h: c.height, hidden: document.getElementById("mdpad-caret").hidden, open: document.querySelector("#mdpad-content details").open };
    });
  };
  const charPos = (text, i) => page.evaluate(([t, n]) => {
    const w = document.createTreeWalker(document.getElementById("mdpad-content"), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const at = w.currentNode.data.indexOf(t);
      if (at < 0) continue;
      const r = document.createRange();
      r.setStart(w.currentNode, at + n); r.setEnd(w.currentNode, at + n + 1);
      const q = r.getBoundingClientRect();
      return [q.left, q.top];
    }
  }, [text, i]);
  const near = (c, p) => !c.hidden && Math.abs(c.x - p[0]) <= 1.5 && Math.abs(c.y - p[1]) <= 3 && c.h > 8;
  let c = await caretAt("omega", 2);
  check(near(c, await charPos("omega", 2)) && !c.open, "preview caret sits before the 'e' of omega; details closed", [c.x, c.y, await charPos("omega", 2)]);
  c = await caretAt("bold", 1);
  check(near(c, await charPos("bold", 1)), "preview caret inside bold text", [c.x, c.y, await charPos("bold", 1)]);
  c = await caretAt("const a", 2);
  check(near(c, await charPos("const", 2)), "preview caret inside a highlighted code block", [c.x, c.y, await charPos("const", 2)]);
  c = await caretAt("**bold", 1);
  check(!c.hidden && c.h > 8, "caret inside syntax falls back to its block", [c.x, c.y, c.h]);
  c = await caretAt("inside", 3);
  check(c.open && near(c, await charPos("inside", 3)), "caret inside a collapsible opens it and shows there", [c.open, c.x, c.y]);
  await page.keyboard.type("X");
  await page.evaluate(() => T.frames(4));
  check(await page.evaluate(() => document.querySelector("#mdpad-content details").open), "the collapsible stays open while typing in it");
  c = await caretAt("<summary>", 3);
  check(c.open && !c.hidden, "caret on the summary line keeps the collapsible open", c.open);
  await page.evaluate(() => (document.querySelector("#mdpad-content details").open = false));
  c = await caretAt("omega", 0);
  await page.keyboard.type("Y");
  await page.evaluate(() => T.frames(4));
  check(!(await page.evaluate(() => document.querySelector("#mdpad-content details").open)), "a collapsible closed by hand stays closed while typing elsewhere");
  await page.keyboard.press("Control+\\");
  await page.keyboard.press("Control+\\");
  await page.evaluate(() => T.frames(3));
  check(await page.evaluate(() => document.getElementById("mdpad-caret").hidden), "no preview caret in editor-only view");
  await page.keyboard.press("Control+\\");

  check(errors.length === 0, "no page errors", errors);
  console.log(`scroll sync max |error| px: ${JSON.stringify(syncErrors)}`);
  console.log(`screenshots: ${shots}`);
} finally {
  await browser.close();
  server.kill();
}
if (failures.length) {
  console.log(`${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("all checks passed");
