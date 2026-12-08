// Runs inside the app page, in the Chromium e2e and in the WebView2 build over CDP.

// Drives each pane to every [data-line] element, and to fractions through tall leaf blocks,
// and returns where the other pane landed.
window.measureSync = async ({ fractions = [0.25, 0.5, 0.75], tall = 60, only = null } = {}) => {
  const view = document.querySelector(".cm-content").cmTile.root.view;
  const ed = view.scrollDOM;
  const pv = document.getElementById("mdpad-preview");
  const content = document.getElementById("mdpad-content");
  const frames = (n) => new Promise((r) => { const f = () => (--n ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); });
  const max = (el) => el.scrollHeight - el.clientHeight;
  const block = (l) => view.lineBlockAt(view.state.doc.line(Math.min(l + 1, view.state.doc.lines)).from);
  const off = () => view.documentTop - ed.getBoundingClientRect().top + ed.scrollTop;
  const edY = (t, f) => {
    const top = block(t.line).top;
    return top + f * (block(t.end - 1).bottom - top) + off();
  };
  const pvY = (t, f) => {
    const r = t.el.getBoundingClientRect();
    return r.top + f * r.height - pv.getBoundingClientRect().top + pv.scrollTop;
  };
  const targets = [];
  for (const el of content.querySelectorAll("[data-line]")) {
    if (!el.checkVisibility()) continue;
    const line = +el.dataset.line;
    const t = { el, line, end: Math.max(+(el.dataset.lineEnd ?? line + 1), line + 1), tag: el.tagName.toLowerCase() };
    if (only && !only.includes(line)) continue;
    targets.push(t);
    const leaf = !el.querySelector("[data-line]");
    t.fs = [0];
    if (leaf && Math.min(edY(t, 1) - edY(t, 0), el.getBoundingClientRect().height) >= tall) t.fs.push(...fractions);
  }
  const rows = [];
  for (const dir of ["e2p", "p2e"]) {
    for (const t of targets) {
      for (const f of t.fs) {
        const [drv, fol, want, got] = dir === "e2p" ? [ed, pv, edY, pvY] : [pv, ed, pvY, edY];
        // Half a pixel into the block, so after rounding to the scroll grid its row is the first one shown.
        const at = () => {
          const span = want(t, 1) - want(t, 0);
          return span < 1 ? f : f + 0.5 / span;
        };
        drv.dispatchEvent(new WheelEvent("wheel"));
        // The driver scrolls like a user arriving there; CodeMirror may re-measure lines on the way.
        for (let k = 0; k < 6; k++) {
          drv.scrollTop = want(t, at());
          await frames(3);
          if (Math.abs(drv.scrollTop - want(t, at())) < 1) break;
        }
        await frames(2);
        const target = got(t, at());
        const reachable = Math.abs(drv.scrollTop - want(t, at())) < 1 && target >= 0 && target <= max(fol) + 0.5;
        // Follower px per driver px inside the block: one driver pixel of scroll rounding moves the follower this much.
        const slope = Math.max(1, (got(t, 1) - got(t, 0)) / Math.max(1, want(t, 1) - want(t, 0)));
        rows.push({ dir, line: t.line, tag: t.tag, f, err: +(fol.scrollTop - target).toFixed(1), slope: +slope.toFixed(1), reachable });
      }
    }
  }
  return rows;
};

// 4 px is under a sixth of an editor line; scroll offsets snap to whole pixels, so half a driver
// pixel of rounding moves the follower by half the block's slope.
const tolerance = (r) => 4 + 0.5 * r.slope;

window.summariseSync = (rows) =>
  Object.fromEntries(
    ["e2p", "p2e"].map((dir) => {
      const rs = rows.filter((r) => r.dir === dir && r.reachable).sort((a, b) => Math.abs(b.err) - Math.abs(a.err));
      const fails = rs.filter((r) => Math.abs(r.err) > tolerance(r));
      const fmt = (r) => `${r.tag}@${r.line}${r.f ? `+${r.f}` : ""}:${r.err}${r.slope > 1 ? `/s${r.slope}` : ""}`;
      return [dir, {
        n: rs.length,
        unreachable: rows.filter((r) => r.dir === dir && !r.reachable).length,
        max: Math.abs(rs[0]?.err ?? 0),
        fails: fails.map(fmt),
        worst: rs.slice(0, 10).map(fmt),
      }];
    }),
  );

// Every flowchart node and subgraph, and every sequence participant, has a visible, non-empty label.
window.mermaidLabels = () => {
  const view = document.querySelector(".cm-content").cmTile.root.view;
  const srcs = [...view.state.doc.toString().matchAll(/^```mermaid\n([\s\S]*?)^```/gm)].map((m) => m[1]);
  const svgs = [...document.querySelectorAll("#mdpad-content .mermaid svg")];
  const shown = (els) => els.filter((e) => e.textContent.trim() && e.getBoundingClientRect().width > 0).map((e) => e.textContent.trim());
  return srcs.map((src, i) => {
    const svg = svgs[i];
    const lines = src.split("\n").map((l) => l.trim());
    if (lines[0].startsWith("sequenceDiagram")) {
      const want = lines.filter((l) => l.startsWith("participant ")).map((l) => l.replace(/^participant \S+ as /, "").replace(/^participant /, ""));
      const got = svg ? shown([...svg.querySelectorAll("text.actor")]) : [];
      return { kind: "sequence", want, got, ok: want.every((w) => got.filter((g) => g === w).length >= 1) };
    }
    const ids = new Set();
    for (const l of lines.slice(1)) {
      if (!l || /^(end|subgraph|direction|classDef|class|style|click)\b/.test(l)) continue;
      const bare = l.replace(/\[[^\]]*\]|\{[^}]*\}|\([^)]*\)|\|[^|]*\|/g, "").replace(/--\s[^>]*?-->/g, "-->");
      for (const m of bare.matchAll(/[A-Za-z_]\w*/g)) ids.add(m[0]);
    }
    const subgraphs = lines.filter((l) => /^subgraph\b/.test(l)).length;
    const nodes = svg ? shown([...svg.querySelectorAll("g.node .nodeLabel")]) : [];
    const clusters = svg ? shown([...svg.querySelectorAll("g.cluster")]) : [];
    return { kind: "flowchart", nodes: ids.size, labels: nodes, subgraphs, clusters, ok: nodes.length === ids.size && clusters.length === subgraphs };
  });
};
