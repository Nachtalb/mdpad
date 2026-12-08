export type Anchor = [editorY: number, previewY: number];

// Pairs past either pane's scroll range are unreachable: the line is cut where the first pane runs out,
// then goes straight to both maxima, so both panes reach top and bottom together.
export function buildAnchors(raw: Anchor[], editorMax: number, previewMax: number): Anchor[] {
  const pts: Anchor[] = raw.map(([e, p]) => [Math.max(e, 0), Math.max(p, 0)]);
  pts.push([0, 0]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Anchor[] = [];
  for (const a of pts) {
    const l = out[out.length - 1];
    if (!l || (a[0] >= l[0] && a[1] >= l[1] && (a[0] > l[0] || a[1] > l[1]))) out.push(a);
  }
  const i = out.findIndex(([e, p]) => e >= editorMax || p >= previewMax);
  if (i > 0) {
    const [[e0, p0], [e1, p1]] = [out[i - 1], out[i]];
    const t = Math.min(e1 > e0 ? (editorMax - e0) / (e1 - e0) : 1, p1 > p0 ? (previewMax - p0) / (p1 - p0) : 1);
    out.splice(i, Infinity, [e0 + t * (e1 - e0), p0 + t * (p1 - p0)]);
  } else if (i === 0) out.length = 1;
  const l = out[out.length - 1];
  if (l[0] !== editorMax || l[1] !== previewMax) out.push([editorMax, previewMax]);
  return out;
}

export function mapScroll(anchors: Anchor[], y: number, fromEditor: boolean): number {
  const [f, t] = fromEditor ? [0, 1] : [1, 0];
  const n = anchors.length;
  if (!n) return 0;
  if (y <= anchors[0][f]) return anchors[0][t];
  if (y >= anchors[n - 1][f]) return anchors[n - 1][t];
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (anchors[mid][f] <= y) lo = mid;
    else hi = mid - 1;
  }
  const a = anchors[lo];
  const b = anchors[lo + 1];
  return a[t] + ((y - a[f]) / (b[f] - a[f])) * (b[t] - a[t]);
}
