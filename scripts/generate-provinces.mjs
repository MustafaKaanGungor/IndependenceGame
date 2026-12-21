// Generates public/data/map.json: provinces, outside countries, borders and coastline.
//
// Pipeline:
//   1. Natural Earth countries (world-atlas, 1:10m), simplified with shared borders kept
//      intact, clipped to the map box and projected (equirectangular, 1° latitude = 100 units).
//   2. Playable countries (scripts/countries.mjs) are merged into the playable land;
//      the other countries become named outside areas.
//   3. Playable land is cut along today's real province borders (Natural Earth admin-1,
//      data/ne_10m_admin_1.geojson). Each real province is split between the seeds in it
//      with a Voronoi diagram whose shared edges are bent into wavy lines; a real province
//      without a seed joins the nearest seed.
//   4. Country borders come straight from the shared arcs of the topology.
//
// Usage: npm run gen:provinces

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature, mesh } from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';
import { Delaunay } from 'd3-delaunay';
import polygonClipping from 'polygon-clipping';
import polylabel from 'polylabel';
import { PLAYABLE } from './province-seeds.mjs';
import { PLAYABLE_COUNTRIES, NEUTRAL_REGIONS, LABEL_OPTIONS, REAL_PROVINCE_COUNTRIES } from './countries.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- Projection ----------
const LON0 = 35;
const LAT0 = 37;
const K = 100; // map units per degree of latitude
const COS0 = Math.cos((LAT0 * Math.PI) / 180);
const project = (lon, lat) => [(lon - LON0) * COS0 * K, (lat - LAT0) * K];

// Data is generated for a larger box than the camera may ever show,
// so the artificial cut at the box edge stays off-screen.
const DATA_BOX = { lonMin: 15, lonMax: 54.5, latMin: 26.5, latMax: 48 };
// The area the camera is allowed to show.
const VIEW_BOX = { lonMin: 19.3, lonMax: 50.5, latMin: 29.6, latMax: 44.3 };

const SIMPLIFY_MIN_WEIGHT = 2e-6; // Visvalingam area threshold in degrees²
const MIN_POLYGON_AREA = 15; // map units² (~18 km²) — smaller islands are dropped
const MIN_BORDER_LENGTH = 0.5; // map units — shorter shared borders don't count as neighbours
const PALETTE_SIZE = 5;
// Wavy borders: each shared edge is bent by recursive midpoint displacement.
const WAVY_AMPLITUDE = 0.15; // max sideways offset as a fraction of the segment length, per level
const WAVY_MIN_SEGMENT = 3; // map units — stop subdividing below this length

// ---------- Geometry helpers ----------
const round = (v) => Math.round(v * 10) / 10;

function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(a / 2);
}

function polygonArea(poly) {
  return poly.reduce((s, ring, i) => s + (i === 0 ? 1 : -1) * ringArea(ring), 0);
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInPolygon(x, y, poly) {
  if (!pointInRing(x, y, poly[0])) return false;
  for (let h = 1; h < poly.length; h++) if (pointInRing(x, y, poly[h])) return false;
  return true;
}

function distToSegmentSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px;
  const cy = ay + t * dy - py;
  return cx * cx + cy * cy;
}

function distToPolygonSq(px, py, poly) {
  let best = Infinity;
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      best = Math.min(best, distToSegmentSq(px, py, ring[j][0], ring[j][1], ring[i][0], ring[i][1]));
    }
  }
  return best;
}

function closeRing(ring) {
  const r = ring.slice();
  if (r[0][0] !== r.at(-1)[0] || r[0][1] !== r.at(-1)[1]) r.push(r[0]);
  return r;
}

/** Drop tiny islands and holes. */
function dropSmall(polys) {
  const out = [];
  for (const [outer, ...holes] of polys) {
    if (ringArea(outer) < MIN_POLYGON_AREA) continue;
    out.push([outer, ...holes.filter((h) => ringArea(h) >= MIN_POLYGON_AREA)].map(closeRing));
  }
  return out;
}

// Clip a polyline against a polygon; returns the parts inside as polylines.
// Inside/outside is tracked by counting boundary crossings along the line.
function clipPolylineToPolygon(points, poly) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  // Only boundary edges near the line can cross it.
  const edges = [];
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const p = ring[j];
      const q = ring[i];
      if (Math.max(p[0], q[0]) < minX || Math.min(p[0], q[0]) > maxX) continue;
      if (Math.max(p[1], q[1]) < minY || Math.min(p[1], q[1]) > maxY) continue;
      edges.push([p, q]);
    }
  }
  let inside = pointInPolygon(points[0][0], points[0][1], poly);
  const out = [];
  let current = inside ? [points[0]] : null;
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s];
    const b = points[s + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const ts = [];
    for (const [p, q] of edges) {
      if (Math.max(p[0], q[0]) < Math.min(a[0], b[0]) || Math.min(p[0], q[0]) > Math.max(a[0], b[0])) continue;
      if (Math.max(p[1], q[1]) < Math.min(a[1], b[1]) || Math.min(p[1], q[1]) > Math.max(a[1], b[1])) continue;
      const ex = q[0] - p[0];
      const ey = q[1] - p[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / den;
      const u = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / den;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    for (const t of ts) {
      const pt = [a[0] + dx * t, a[1] + dy * t];
      if (inside) {
        current.push(pt);
        out.push(current);
        current = null;
      } else {
        current = [pt];
      }
      inside = !inside;
    }
    if (inside) current.push(b);
  }
  if (current && current.length > 1) out.push(current);
  return out;
}

// Deterministic random numbers, so the same edge always gets the same shape.
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pointKey = (p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;

/** Bend a straight edge into a natural-looking line with fixed end points. */
function wavyLine(a, b, rand) {
  const out = [a];
  const subdivide = (p, q) => {
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len = Math.hypot(dx, dy);
    if (len < WAVY_MIN_SEGMENT) {
      out.push(q);
      return;
    }
    const offset = (rand() * 2 - 1) * WAVY_AMPLITUDE * len;
    const m = [(p[0] + q[0]) / 2 - (dy / len) * offset, (p[1] + q[1]) / 2 + (dx / len) * offset];
    subdivide(p, m);
    subdivide(m, q);
  };
  subdivide(a, b);
  return out;
}

const segLength = (s) => Math.hypot(s[2] - s[0], s[3] - s[1]);
const samePoint = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;

function slug(name) {
  return name
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function bboxOf(polys) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polys) for (const [x, y] of poly[0]) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}
const bboxOverlap = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const bboxDistSq = (x, y, b) => {
  const dx = Math.max(b[0] - x, 0, x - b[2]);
  const dy = Math.max(b[1] - y, 0, y - b[3]);
  return dx * dx + dy * dy;
};

const roundPolys = (polys) => polys.map((poly) => poly.map((ring) => ring.map(([x, y]) => [round(x), round(y)])));

// ---------- 1. Countries ----------
console.time('countries');
const rawTopo = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/world-atlas/countries-10m.json'), 'utf8'));
const topo = simplify(presimplify(rawTopo), SIMPLIFY_MIN_WEIGHT);
const countries = feature(topo, topo.objects.countries).features.filter((f) => f.geometry);

const regionOf = new Map(); // Natural Earth name → region name ('' = playable)
for (const name of PLAYABLE_COUNTRIES) regionOf.set(name, '');
for (const [label, names] of Object.entries(NEUTRAL_REGIONS)) for (const n of names) regionOf.set(n, label);
const regionName = (f) => regionOf.get(f.properties.name) ?? f.properties.name;

const boxRing = [
  [DATA_BOX.lonMin, DATA_BOX.latMin], [DATA_BOX.lonMax, DATA_BOX.latMin],
  [DATA_BOX.lonMax, DATA_BOX.latMax], [DATA_BOX.lonMin, DATA_BOX.latMax], [DATA_BOX.lonMin, DATA_BOX.latMin],
];
const projectPolys = (polys) => polys.map((poly) => poly.map((ring) => ring.map(([lon, lat]) => project(lon, lat))));

const regionPieces = new Map(); // region name → projected polygons
for (const f of countries) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const near = polys.filter((poly) =>
    poly[0].some(([x, y]) => x >= DATA_BOX.lonMin - 5 && x <= DATA_BOX.lonMax + 5 && y >= DATA_BOX.latMin - 5 && y <= DATA_BOX.latMax + 5));
  if (!near.length) continue;
  const clipped = polygonClipping.intersection(near, [boxRing]);
  if (!clipped.length) continue;
  const name = regionName(f);
  if (!regionPieces.has(name)) regionPieces.set(name, []);
  regionPieces.get(name).push(...projectPolys(clipped));
}

const regions = new Map(); // region name → merged, cleaned polygons
for (const [name, pieces] of regionPieces) {
  const merged = dropSmall(polygonClipping.union(...pieces.map((p) => [p])));
  if (merged.length) regions.set(name, merged);
}
const playableLand = regions.get('');
const landmasses = polygonClipping.union(...[...regions.values()].flat().map((p) => [p])).map((poly) => poly.map(closeRing));
console.timeEnd('countries');
console.log(`playable land pieces: ${playableLand.length}, outside areas: ${regions.size - 1}`);

// Country borders: arcs shared by two countries of different regions.
const countryBorderLines = mesh(topo, topo.objects.countries, (a, b) => {
  if (a === b) return false;
  const ra = regionOf.get(a.properties?.name) ?? a.properties?.name;
  const rb = regionOf.get(b.properties?.name) ?? b.properties?.name;
  return ra !== rb;
});
const countryBorders = [];
for (const line of countryBorderLines.coordinates) {
  for (const part of clipPolylineToPolygon(line, [boxRing])) {
    const pts = part.map(([lon, lat]) => project(lon, lat));
    for (let i = 0; i < pts.length - 1; i++) countryBorders.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]].map(round));
  }
}

// ---------- 2. Real provinces cut the playable land into pieces ----------
console.time('real provinces');
const MIN_REAL_PIECE_AREA = 20; // map units² — smaller bits join a neighbouring piece
const admin1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ne_10m_admin_1.geojson'), 'utf8'))
  .features.filter((f) => f.geometry && REAL_PROVINCE_COUNTRIES.includes(f.properties.adm0_a3))
  .map((f) => {
    const polys = projectPolys(f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
    return { name: f.properties.name, polys, bbox: bboxOf(polys) };
  });

// Snap to a fine grid first: the clipping library is unreliable with nearly-equal points.
const snap = (v) => Math.round(v * 100) / 100;
const snapPoly = (poly) => poly.map((ring) => closeRing(ring
  .map(([x, y]) => [snap(x), snap(y)])
  .filter((pt, i, r) => i === 0 || pt[0] !== r[i - 1][0] || pt[1] !== r[i - 1][1])));
for (const u of admin1) u.polys = u.polys.map(snapPoly).filter((poly) => poly[0].length >= 4);

// Subtract polygons one at a time, skipping any the clipping library chokes on.
function safeDifference(subject, clips) {
  try {
    return polygonClipping.difference(subject, ...clips);
  } catch {
    let rest = subject;
    for (const c of clips) {
      try { rest = polygonClipping.difference(rest, c); } catch { /* leave this one out */ }
    }
    return rest;
  }
}

// Join polygons, adding them one at a time if the clipping library chokes on all at once.
function safeUnion(subject, others) {
  try {
    return polygonClipping.union(subject, ...others);
  } catch {
    let all = subject;
    for (const o of others) {
      try { all = polygonClipping.union(all, o); } catch { /* leave this one out */ }
    }
    return all;
  }
}

const pieces = []; // { poly, unit } — unit: index into admin1, -1 if none
for (const rawLand of playableLand) {
  const land = snapPoly(rawLand);
  const landBox = bboxOf([land]);
  const kept = [];
  admin1.forEach((u, ui) => {
    if (!bboxOverlap(landBox, u.bbox)) return;
    for (const poly of polygonClipping.intersection([land], u.polys)) {
      if (polygonArea(poly) >= MIN_REAL_PIECE_AREA) kept.push({ poly: poly.map(closeRing), unit: ui, bbox: bboxOf([poly]) });
    }
  });
  if (!kept.length) {
    pieces.push({ poly: land, unit: -1 });
    continue;
  }
  // Land the real provinces miss (the two datasets' coastlines differ slightly)
  // joins the nearest piece.
  const extra = kept.map(() => []);
  for (const bit of safeDifference([land], kept.map((k) => [k.poly]))) {
    if (polygonArea(bit) < 0.01) continue;
    const [x, y] = polylabel(bit, 0.1);
    let best = Infinity;
    let owner = 0;
    kept.forEach((k, i) => {
      if (bboxDistSq(x, y, k.bbox) >= best) return;
      const d = distToPolygonSq(x, y, k.poly);
      if (d < best) { best = d; owner = i; }
    });
    extra[owner].push(bit);
  }
  kept.forEach((k, i) => {
    const merged = extra[i].length ? safeUnion([k.poly], extra[i].map((bit) => [bit])) : [k.poly];
    for (const poly of merged) pieces.push({ poly: poly.map(closeRing), unit: k.unit });
  });
}
console.timeEnd('real provinces');
console.log(`real provinces: ${admin1.length}, land pieces: ${pieces.length}`);

// ---------- 2b. Seeds → pieces ----------
const seeds = PLAYABLE.map(([name, lon, lat]) => ({ name, lon, lat, pos: project(lon, lat) }));
{
  const ids = new Map();
  for (const s of seeds) {
    const id = slug(s.name);
    if (ids.has(id)) throw new Error(`Duplicate province id "${id}" ("${ids.get(id)}" and "${s.name}")`);
    ids.set(id, s.name);
  }
}

const groups = pieces.map(() => []);
for (let i = 0; i < seeds.length; i++) {
  const [x, y] = seeds[i].pos;
  let g = pieces.findIndex((piece) => pointInPolygon(x, y, piece.poly));
  if (g === -1) {
    // Seed falls outside playable land after simplification: use the nearest piece.
    let best = Infinity;
    pieces.forEach((piece, k) => {
      const d = distToPolygonSq(x, y, piece.poly);
      if (d < best) { best = d; g = k; }
    });
    const dist = Math.sqrt(best);
    if (dist > 30) console.warn(`  WARNING: "${seeds[i].name}" is ${dist.toFixed(0)} units from playable land — check its coordinates`);
    else console.log(`  snapped "${seeds[i].name}" to nearest playable land (${dist.toFixed(1)} units)`);
  }
  groups[g].push(i);
}

// ---------- 3. Province polygons & borders ----------
console.time('voronoi');
const cellPolys = seeds.map(() => []); // per seed: list of polygons
const borders = []; // { a, b, segs }
const p = project(DATA_BOX.lonMin - 2, DATA_BOX.latMin - 2);
const q = project(DATA_BOX.lonMax + 2, DATA_BOX.latMax + 2);
const bounds = [p[0], p[1], q[0], q[1]];

// Every final cell, for finding who owns a point.
const cellList = []; // { piece, seed, poly, bbox }
const addCell = (piece, seed, poly) => {
  cellPolys[seed].push(poly);
  cellList.push({ piece, seed, poly, bbox: bboxOf([poly]) });
};
// Seeds in each real province, so a seedless part of one joins a seed of the same province.
const seedsOfUnit = new Map();
pieces.forEach((piece, g) => {
  if (piece.unit === -1) return;
  if (!seedsOfUnit.has(piece.unit)) seedsOfUnit.set(piece.unit, []);
  seedsOfUnit.get(piece.unit).push(...groups[g]);
});

pieces.forEach(({ poly: land, unit }, g) => {
  const members = groups[g];
  if (members.length === 0) {
    // A piece without a seed: give it to the nearest seed of the same real
    // province, or else the nearest seed.
    const [cx, cy] = polylabel(land, 1);
    const sameUnit = seedsOfUnit.get(unit) ?? [];
    const candidates = sameUnit.length ? sameUnit : seeds.map((_, i) => i);
    let best = Infinity;
    let owner = candidates[0];
    for (const i of candidates) {
      const d = (seeds[i].pos[0] - cx) ** 2 + (seeds[i].pos[1] - cy) ** 2;
      if (d < best) { best = d; owner = i; }
    }
    addCell(g, owner, land);
    return;
  }
  if (members.length === 1) {
    addCell(g, members[0], land);
    return;
  }
  const pts = members.map((i) => seeds[i].pos);
  if (pts.length === 2) {
    // Two points alone are degenerate for Delaunay: add two far-away helper points on
    // the bisector so the split line between the real seeds is computed correctly.
    const [a, b] = pts;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    pts.push([mx + nx * 20000, my + ny * 20000], [mx - nx * 20000, my - ny * 20000]);
  }
  // Cells are cut to the piece's own box, so edge lengths (and the waves sized to
  // them) stay in proportion to the piece.
  const box = bboxOf([land]);
  const voronoi = Delaunay.from(pts).voronoi([box[0] - 5, box[1] - 5, box[2] + 5, box[3] + 5]);
  const cells = members.map((_, k) => voronoi.cellPolygon(k));

  // Find the edges each pair of neighbouring cells share.
  const sharedKeys = new Set();
  const pairs = []; // { ka, kb, edges: [[v0, v1], ...] }
  const edgeKey = (v0, v1) => {
    const k0 = pointKey(v0);
    const k1 = pointKey(v1);
    return k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
  };
  members.forEach((_, ka) => {
    for (const kb of voronoi.neighbors(ka)) {
      if (kb <= ka || kb >= members.length || !cells[ka] || !cells[kb]) continue;
      const ca = cells[ka];
      const cb = cells[kb];
      const edges = [];
      for (let v = 0; v < ca.length - 1; v++) {
        const v0 = ca[v];
        const v1 = ca[v + 1];
        if (cb.some((w) => samePoint(w, v0)) && cb.some((w) => samePoint(w, v1))) {
          edges.push([v0, v1]);
          sharedKeys.add(edgeKey(v0, v1));
        }
      }
      if (edges.length) pairs.push({ ka, kb, edges });
    }
  });

  // One wavy line per shared edge, used (reversed if needed) by both cells.
  const wavyCache = new Map();
  const edgeLine = (v0, v1) => {
    const key = edgeKey(v0, v1);
    if (!sharedKeys.has(key)) return [v0, v1];
    const forward = pointKey(v0) < pointKey(v1);
    let line = wavyCache.get(key);
    if (!line) {
      const [a, b] = forward ? [v0, v1] : [v1, v0];
      line = wavyLine(a, b, mulberry32(hashString(key)));
      wavyCache.set(key, line);
    }
    return forward ? line : [...line].reverse();
  };

  members.forEach((seedIdx, k) => {
    const cell = cells[k];
    if (!cell) return;
    const ring = [];
    for (let v = 0; v < cell.length - 1; v++) ring.push(...edgeLine(cell[v], cell[v + 1]).slice(0, -1));
    ring.push(ring[0]);
    let parts;
    try {
      parts = polygonClipping.intersection(land, [ring]);
    } catch (err) {
      console.warn(`  wavy cell failed for "${seeds[seedIdx].name}", using straight edges (${err.message})`);
      parts = polygonClipping.intersection(land, [cell]);
    }
    for (const poly of parts) addCell(g, seedIdx, poly.map(closeRing));
  });

  // Borders: the same wavy lines, clipped to land.
  for (const { ka, kb, edges } of pairs) {
    const segs = [];
    for (const [v0, v1] of edges) {
      for (const part of clipPolylineToPolygon(edgeLine(v0, v1), land)) {
        for (let i = 0; i < part.length - 1; i++) segs.push([part[i][0], part[i][1], part[i + 1][0], part[i + 1][1]]);
      }
    }
    if (segs.length) borders.push({ a: members[ka], b: members[kb], segs });
  }
});

// Borders along real province borders: walk each piece's outline and look up which
// cell lies just to each side of every segment.
const GRID = 40;
const grid = new Map();
for (const c of cellList) {
  for (let gx = Math.floor(c.bbox[0] / GRID); gx <= Math.floor(c.bbox[2] / GRID); gx++) {
    for (let gy = Math.floor(c.bbox[1] / GRID); gy <= Math.floor(c.bbox[3] / GRID); gy++) {
      const key = `${gx},${gy}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(c);
    }
  }
}
const cellAt = (x, y) => {
  for (const c of grid.get(`${Math.floor(x / GRID)},${Math.floor(y / GRID)}`) ?? []) {
    if (x < c.bbox[0] || x > c.bbox[2] || y < c.bbox[1] || y > c.bbox[3]) continue;
    if (pointInPolygon(x, y, c.poly)) return c;
  }
  return null;
};
pieces.forEach((piece, g) => {
  const byPair = new Map();
  for (const ring of piece.poly) {
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i];
      const b = ring[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-9) continue;
      const nx = (-(b[1] - a[1]) / len) * 0.05;
      const ny = ((b[0] - a[0]) / len) * 0.05;
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      const c1 = cellAt(mx + nx, my + ny);
      const c2 = cellAt(mx - nx, my - ny);
      if (!c1 || !c2) continue; // coast
      const inner = c1.piece === g ? c1 : c2.piece === g ? c2 : null;
      const outer = inner === c1 ? c2 : c1;
      // Each shared outline is drawn once, from the piece with the lower index.
      if (!inner || outer.piece <= g || inner.seed === outer.seed) continue;
      const key = `${inner.seed}|${outer.seed}`;
      if (!byPair.has(key)) byPair.set(key, { a: inner.seed, b: outer.seed, segs: [] });
      byPair.get(key).segs.push([a[0], a[1], b[0], b[1]]);
    }
  }
  borders.push(...byPair.values());
});
console.timeEnd('voronoi');

// ---------- 4. Assemble output ----------
const provinceIndex = new Map(); // seed index → province index
const provinces = [];
seeds.forEach((s, i) => {
  let polys = cellPolys[i].filter((poly) => polygonArea(poly) >= 1);
  if (polys.length > 1) {
    // Join the pieces of a province (several real provinces, or a real province and its slivers).
    try {
      polys = polygonClipping.union(...polys.map((poly) => [poly])).map((poly) => poly.map(closeRing));
    } catch (err) {
      console.warn(`  could not join the pieces of "${s.name}" (${err.message})`);
    }
  }
  if (!polys.length) {
    console.warn(`  WARNING: "${s.name}" has no land and was skipped`);
    return;
  }
  const largest = polys.reduce((m, poly) => (polygonArea(poly) > polygonArea(m) ? poly : m));
  const label = polylabel(largest, 0.5);
  provinceIndex.set(i, provinces.length);
  provinces.push({
    id: slug(s.name),
    name: s.name,
    seed: [s.lon, s.lat],
    area: Math.round(polys.reduce((sum, poly) => sum + polygonArea(poly), 0)),
    label: [round(label[0]), round(label[1])],
    labelRadius: round(label.distance),
    neighbors: [],
    colorIndex: 0,
    polygons: roundPolys(polys),
  });
});

const borderByPair = new Map();
for (const { a, b, segs } of borders) {
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  if (!borderByPair.has(key)) borderByPair.set(key, { a, b, segs: [] });
  borderByPair.get(key).segs.push(...segs);
}
const borderOut = [];
for (const { a, b, segs } of borderByPair.values()) {
  const pa = provinceIndex.get(a);
  const pb = provinceIndex.get(b);
  if (pa === undefined || pb === undefined) continue;
  const length = segs.reduce((sum, s) => sum + segLength(s), 0);
  if (length < MIN_BORDER_LENGTH) continue;
  provinces[pa].neighbors.push(provinces[pb].id);
  provinces[pb].neighbors.push(provinces[pa].id);
  borderOut.push({ a: provinces[pa].id, b: provinces[pb].id, segments: segs.map((s) => s.map(round)) });
}

// Outside areas get a curved name that follows the shape of their visible part
// (Hearts of Iron style): the text runs along the country's long axis, bends with
// it, and is sized to the country.
const viewMin = project(VIEW_BOX.lonMin, VIEW_BOX.latMin);
const viewMax = project(VIEW_BOX.lonMax, VIEW_BOX.latMax);
// By default a name is fitted into the visible map area plus a small margin;
// scripts/countries.mjs (LABEL_OPTIONS) can narrow or move that area per country.
const DEFAULT_LABEL_BOX = {
  lonMin: VIEW_BOX.lonMin - 1.25, lonMax: VIEW_BOX.lonMax + 1.25,
  latMin: VIEW_BOX.latMin - 1, latMax: VIEW_BOX.latMax + 1,
};
const neutralRegions = [];
for (const [name, polys] of regions) {
  if (name === '') continue;
  const opts = LABEL_OPTIONS[name] ?? {};
  const b = { ...DEFAULT_LABEL_BOX, ...(opts.box ?? {}) };
  const ring = [[b.lonMin, b.latMin], [b.lonMax, b.latMin], [b.lonMax, b.latMax], [b.lonMin, b.latMax], [b.lonMin, b.latMin]]
    .map(([lon, lat]) => project(lon, lat));
  const visible = polygonClipping.intersection(polys, [ring]);
  let label = null;
  if (visible.length) {
    const largest = visible.reduce((m, poly) => (polygonArea(poly) > polygonArea(m) ? poly : m));
    if (polygonArea(largest) > 400) label = curvedLabel(largest, name);
    if (label && opts.sizeScale) label.size = round(label.size * opts.sizeScale);
  }
  neutralRegions.push({ name, label, polygons: roundPolys(polys) });
}

/**
 * Fit a gently curved text path through a polygon.
 * Returns { path: [[x,y],...], size } (font size in map units) or null.
 */
function curvedLabel(poly, text) {
  // 1. Sample points inside the polygon on a grid.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly[0]) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const step = Math.sqrt(polygonArea(poly)) / 45;
  const pts = [];
  for (let y = minY + step / 2; y < maxY; y += step) {
    for (let x = minX + step / 2; x < maxX; x += step) if (pointInPolygon(x, y, poly)) pts.push([x, y]);
  }
  if (pts.length < 30) return null;

  // 2. Main axis of the shape (principal component).
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my);
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let ux = Math.cos(angle), uy = Math.sin(angle);
  // Read left-to-right; near-vertical names read bottom-to-top.
  if (Math.abs(ux) >= 0.2 ? ux < 0 : uy < 0) { ux = -ux; uy = -uy; }
  const vx = -uy, vy = ux;

  // 3. Slice the shape across the axis: centre and thickness of each slice.
  const ts = pts.map(([x, y]) => x * ux + y * uy);
  const ss = pts.map(([x, y]) => x * vx + y * vy);
  const tMin = Math.min(...ts), tMax = Math.max(...ts);
  const BINS = 24;
  const binW = (tMax - tMin) / BINS;
  const bins = Array.from({ length: BINS }, () => ({ n: 0, sum: 0 }));
  ts.forEach((t, i) => {
    const b = Math.min(BINS - 1, Math.floor((t - tMin) / binW));
    bins[b].n++;
    bins[b].sum += ss[i];
  });
  const thick = bins.map((b) => b.n * step * step / binW); // slice area / slice width
  const maxThick = Math.max(...thick);
  // Longest run of slices that are reasonably thick.
  let best = [0, -1], cur = 0;
  for (let i = 0; i < BINS; i++) {
    if (thick[i] >= 0.4 * maxThick) {
      if (i - cur > best[1] - best[0]) best = [cur, i];
    } else cur = i + 1;
  }
  const run = [];
  for (let i = best[0]; i <= best[1]; i++) run.push({ t: tMin + (i + 0.5) * binW, s: bins[i].sum / bins[i].n, w: thick[i] });
  if (run.length < 3) return null;

  // 4. Fit a parabola s(t) through the slice centres for a smooth bend.
  const t0 = (run[0].t + run.at(-1).t) / 2;
  const fit = fitQuadratic(run.map((r) => [r.t - t0, r.s]), run.map((r) => r.w));
  const span = (run.at(-1).t - run[0].t + binW) * 0.82;
  const avgThick = run.reduce((a, r) => a + r.w, 0) / run.length;

  // 5. Size the text: as big as the shape allows, letters spread along the path.
  const chars = [...text].length;
  const ADVANCE = 0.68; // average glyph advance per font size (uppercase, serif, with spacing)
  let size = Math.min(avgThick * 0.45, span / (chars * ADVANCE));
  let length = Math.min(span, size * chars * ADVANCE * 2.2); // don't spread letters too far apart
  size = Math.max(size, 4);

  const path = [];
  const SAMPLES = 24;
  for (let i = 0; i <= SAMPLES; i++) {
    const t = -length / 2 + (length * i) / SAMPLES;
    const sv = fit(t);
    const tt = t + t0;
    path.push([round(tt * ux + sv * vx), round(tt * uy + sv * vy)]);
  }
  return { path, size: round(size) };
}

/** Weighted least-squares parabola through [x, y] points; returns x → y. */
function fitQuadratic(points, weights) {
  // Normal equations for y = a + b x + c x²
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
  // Keep the bend gentle: limit curvature relative to the label length.
  const halfLen = Math.max(...points.map(([x]) => Math.abs(x))) || 1;
  const maxC = 0.35 / halfLen;
  const cc = Math.max(-maxC, Math.min(maxC, c));
  return (x) => a + b * x + cc * x * x;
}

function solve3(m, r) {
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

// DSatur colouring so neighbouring provinces get different tints:
// always colour the province with the most differently-coloured neighbours next.
const usage = new Array(PALETTE_SIZE).fill(0);
const colored = new Map(); // id → colour
let conflicts = 0;
while (colored.size < provinces.length) {
  let best = null;
  let bestSat = -1;
  for (const pr of provinces) {
    if (colored.has(pr.id)) continue;
    const sat = new Set(pr.neighbors.filter((n) => colored.has(n)).map((n) => colored.get(n))).size;
    if (sat > bestSat || (sat === bestSat && pr.neighbors.length > best.neighbors.length)) {
      best = pr;
      bestSat = sat;
    }
  }
  const taken = new Set(best.neighbors.filter((n) => colored.has(n)).map((n) => colored.get(n)));
  const allowed = [...Array(PALETTE_SIZE).keys()].filter((c) => !taken.has(c));
  if (!allowed.length) conflicts++;
  const pick = (allowed.length ? allowed : [...Array(PALETTE_SIZE).keys()]).sort((x, y) => usage[x] - usage[y])[0];
  colored.set(best.id, pick);
  best.colorIndex = pick;
  usage[pick]++;
}
if (conflicts) console.warn(`  colouring: ${conflicts} province(s) share a colour with a neighbour`);

const dataMin = project(DATA_BOX.lonMin, DATA_BOX.latMin);
const dataMax = project(DATA_BOX.lonMax, DATA_BOX.latMax);

const out = {
  meta: {
    generated: new Date().toISOString(),
    source: 'Natural Earth 1:10m countries via world-atlas (public domain); modern borders',
    projection: { type: 'equirectangular', lon0: LON0, lat0: LAT0, unitsPerDegree: K, cosLat0: COS0 },
    paletteSize: PALETTE_SIZE,
  },
  view: { minX: round(viewMin[0]), minY: round(viewMin[1]), maxX: round(viewMax[0]), maxY: round(viewMax[1]) },
  data: { minX: round(dataMin[0]), minY: round(dataMin[1]), maxX: round(dataMax[0]), maxY: round(dataMax[1]) },
  coast: roundPolys(landmasses),
  neutralRegions,
  countryBorders,
  provinces,
  borders: borderOut,
};

const outPath = path.join(ROOT, 'public/data/map.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out));

const isolated = provinces.filter((pr) => pr.neighbors.length === 0).map((pr) => pr.name);
console.log(`provinces: ${provinces.length}, province borders: ${borderOut.length}, country border segments: ${countryBorders.length}`);
if (isolated.length) console.log(`provinces without land neighbours: ${isolated.join(', ')}`);
console.log(`wrote ${path.relative(ROOT, outPath)} (${(fs.statSync(outPath).size / 1024).toFixed(0)} KB)`);
