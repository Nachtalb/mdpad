export type Anchor = [editorY: number, previewY: number];

// Clamped to what each pane can scroll to, so both reach top and bottom together.
export function buildAnchors(raw: Anchor[], editorMax: number, previewMax: number): Anchor[] {
  const pts: Anchor[] = raw.map(([e, p]) => [Math.min(Math.max(e, 0), editorMax), Math.min(Math.max(p, 0), previewMax)]);
  pts.push([0, 0], [editorMax, previewMax]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Anchor[] = [];
  for (const a of pts) {
    const l = out[out.length - 1];
    if (!l || (a[0] >= l[0] && a[1] >= l[1] && (a[0] > l[0] || a[1] > l[1]))) out.push(a);
  }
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
