// Fits a gently curved, Hearts-of-Iron-style name into a shape: the text runs
// along the shape's long axis, bends with it and is sized to it.
// Used by the map generator (outside countries) and the game (faction names).

export type LabelPoint = [number, number];

export interface CurvedLabel {
  /** Points of the curve the text follows, in reading order (map units). */
  path: LabelPoint[];
  /** Font size in map units. */
  size: number;
}

/**
 * Fit a curved label.
 * @param pts  points spread evenly over the shape (a grid with spacing `step`)
 * @param step spacing of the grid (map units)
 */
export function fitCurvedLabel(pts: LabelPoint[], step: number, text: string): CurvedLabel | null {
  if (pts.length < 30) return null;

  // 1. Main axis of the shape (principal component).
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
    sxy += (x - mx) * (y - my);
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let ux = Math.cos(angle);
  let uy = Math.sin(angle);
  // Read left-to-right; near-vertical names read bottom-to-top.
  if (Math.abs(ux) >= 0.2 ? ux < 0 : uy < 0) {
    ux = -ux;
    uy = -uy;
  }
  const vx = -uy;
  const vy = ux;

  // 2. Slice the shape across the axis: centre and thickness of each slice.
  const ts = pts.map(([x, y]) => x * ux + y * uy);
  const ss = pts.map(([x, y]) => x * vx + y * vy);
  const tMin = Math.min(...ts);
  const tMax = Math.max(...ts);
  const BINS = 24;
  const binW = (tMax - tMin) / BINS;
  const bins = Array.from({ length: BINS }, () => ({ n: 0, sum: 0 }));
  ts.forEach((t, i) => {
    const b = Math.min(BINS - 1, Math.floor((t - tMin) / binW));
    bins[b].n++;
    bins[b].sum += ss[i];
  });
  const thick = bins.map((b) => (b.n * step * step) / binW); // slice area / slice width
  const maxThick = Math.max(...thick);
  // Longest run of slices that are reasonably thick.
  let best = [0, -1];
  let cur = 0;
  for (let i = 0; i < BINS; i++) {
    if (thick[i] >= 0.4 * maxThick) {
      if (i - cur > best[1] - best[0]) best = [cur, i];
    } else cur = i + 1;
  }
  const run: { t: number; s: number; w: number }[] = [];
  for (let i = best[0]; i <= best[1]; i++) run.push({ t: tMin + (i + 0.5) * binW, s: bins[i].sum / bins[i].n, w: thick[i] });
  if (run.length < 3) return null;

  // 3. Fit a parabola s(t) through the slice centres for a smooth bend.
  const t0 = (run[0].t + run[run.length - 1].t) / 2;
  const fit = fitQuadratic(run.map((r) => [r.t - t0, r.s]), run.map((r) => r.w));
  const span = (run[run.length - 1].t - run[0].t + binW) * 0.82;
  const avgThick = run.reduce((a, r) => a + r.w, 0) / run.length;

  // 4. Size the text: as big as the shape allows, letters spread along the path.
  const chars = [...text].length;
  const ADVANCE = 0.68; // average glyph advance per font size (uppercase, serif, with spacing)
  let size = Math.min(avgThick * 0.45, span / (chars * ADVANCE));
  const length = Math.min(span, size * chars * ADVANCE * 2.2); // don't spread letters too far apart
  size = Math.max(size, 4);

  const path: LabelPoint[] = [];
  const SAMPLES = 24;
  for (let i = 0; i <= SAMPLES; i++) {
    const t = -length / 2 + (length * i) / SAMPLES;
    const sv = fit(t);
    const tt = t + t0;
    path.push([tt * ux + sv * vx, tt * uy + sv * vy]);
  }
  return { path, size };
}

/** Weighted least-squares parabola y = a + b x + c x², with the bend kept gentle. */
function fitQuadratic(points: number[][], weights: number[]): (x: number) => number {
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const r = [0, 0, 0];
  points.forEach(([x, y], i) => {
    const w = weights[i];
    const v = [1, x, x * x];
    for (let a = 0; a < 3; a++) {
      r[a] += w * v[a] * y;
      for (let b = 0; b < 3; b++) m[a][b] += w * v[a] * v[b];
    }
  });
  const [a, b, c] = solve3(m, r);
  // Limit curvature relative to the label length.
  const halfLen = Math.max(...points.map(([x]) => Math.abs(x))) || 1;
  const maxC = 0.35 / halfLen;
  const cc = Math.max(-maxC, Math.min(maxC, c));
  return (x) => a + b * x + cc * x * x;
}

function solve3(m: number[][], r: number[]): number[] {
  const A = m.map((row, i) => [...row, r[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]];
    if (Math.abs(A[i][i]) < 1e-12) return [r[0] / (m[0][0] || 1), 0, 0];
    for (let k = 0; k < 3; k++) {
      if (k === i) continue;
      const f = A[k][i] / A[i][i];
      for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j];
    }
  }
  return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
}
