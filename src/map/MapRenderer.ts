import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BorderData, MapData, Polygon, ProvinceData } from './types';

/** Classical atlas colours. */
export const MAP_STYLE = {
  sea: '#b9cdcc',
  seaHalo: '#7f9fa3',
  neutralLand: '#d9d0bd',
  internalBorder: '#8b6d4c',
  frontierBorder: '#5b4630',
  countryBorderBand: '#9b4a32',
  coast: '#4b3b29',
  selection: '#a3321f',
};

// Render order: lower draws first. Everything is flat at z = 0.
const LAYER = { sea: 0, halo: 1, land: 2, provinces: 3, borders: 4, coast: 5, selection: 6 };

interface ProvinceVisual {
  data: ProvinceData;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
}

export class MapRenderer {
  readonly scene = new THREE.Scene();
  private readonly lineMaterials: LineMaterial[] = [];
  /** Coastal water bands: width follows the map scale, within pixel limits. */
  private readonly zoomScaledLines: { material: LineMaterial; mapUnits: number; minPx: number; maxPx: number }[] = [];
  private readonly provinces = new Map<string, ProvinceVisual>();
  private selectionOutline: LineSegments2 | null = null;
  /** Borders between provinces of different owners. */
  private frontierLines: LineSegments2[] = [];
  private hoveredId: string | null = null;
  private resolution: THREE.Vector2 | null = null;
  private selectedId: string | null = null;

  constructor(private readonly data: MapData) {
    this.buildSea();
    this.buildNeutralLand();
    this.buildProvinces();
    this.buildBorders();
    this.buildCoast();
  }

  /** Line widths are in pixels, so line materials need the viewport size. */
  setViewportSize(width: number, height: number): void {
    this.resolution = new THREE.Vector2(width, height);
    for (const m of this.lineMaterials) m.resolution.set(width, height);
  }

  /** Call when the camera zoom (pixels per map unit) changes. */
  setZoom(zoom: number): void {
    for (const l of this.zoomScaledLines) {
      l.material.linewidth = THREE.MathUtils.clamp(l.mapUnits * zoom, l.minPx, l.maxPx);
    }
  }

  /** Fill colour of a province (its owner's colour). */
  setProvinceColor(id: string, color: string): void {
    const v = this.provinces.get(id);
    if (!v) return;
    v.baseColor.set(color);
    this.refreshProvinceColor(id);
  }

  /** Draw a firmer line on the borders for which `isFrontier` is true (between factions). */
  setFrontiers(isFrontier: (border: BorderData) => boolean): void {
    for (const l of this.frontierLines) {
      this.scene.remove(l);
      l.geometry.dispose();
      l.material.dispose();
      this.lineMaterials.splice(this.lineMaterials.indexOf(l.material), 1);
    }
    const segs: number[] = [];
    for (const b of this.data.borders) {
      if (!isFrontier(b)) continue;
      for (const [x1, y1, x2, y2] of b.segments) segs.push(x1, y1, 0, x2, y2, 0);
    }
    // A plain thin line: the red band is only for the edge of the playable area.
    this.frontierLines = segs.length
      ? [this.makeLines(segs, { color: MAP_STYLE.frontierBorder, width: 1.8, opacity: 0.85, order: LAYER.borders })]
      : [];
    if (this.resolution) for (const l of this.frontierLines) l.material.resolution.copy(this.resolution);
  }

  setHovered(id: string | null): void {
    if (id === this.hoveredId) return;
    const prev = this.hoveredId;
    this.hoveredId = id;
    if (prev) this.refreshProvinceColor(prev);
    if (id) this.refreshProvinceColor(id);
  }

  setSelected(id: string | null): void {
    if (id === this.selectedId) return;
    const prev = this.selectedId;
    this.selectedId = id;
    if (prev) this.refreshProvinceColor(prev);
    if (id) this.refreshProvinceColor(id);

    if (this.selectionOutline) {
      this.scene.remove(this.selectionOutline);
      this.selectionOutline.geometry.dispose();
      this.selectionOutline = null;
    }
    const visual = id ? this.provinces.get(id) : undefined;
    if (visual) {
      this.selectionOutline = this.makeLines(polygonsToSegments(visual.data.polygons), {
        color: MAP_STYLE.selection,
        width: 3,
        order: LAYER.selection,
      });
    }
  }

  // ---------- Build ----------

  private buildSea(): void {
    const { data } = this.data;
    const pad = 2000;
    const geo = new THREE.PlaneGeometry(data.maxX - data.minX + pad, data.maxY - data.minY + pad);
    geo.translate((data.minX + data.maxX) / 2, (data.minY + data.maxY) / 2, 0);
    this.addFlatMesh(geo, MAP_STYLE.sea, LAYER.sea);
  }

  private buildNeutralLand(): void {
    const geos = this.data.neutralRegions.flatMap((r) => r.polygons.map(polygonToGeometry));
    if (geos.length) this.addFlatMesh(mergeGeometries(geos), MAP_STYLE.neutralLand, LAYER.land);
  }

  private buildProvinces(): void {
    for (const p of this.data.provinces) {
      const geometry = mergeGeometries(p.polygons.map(polygonToGeometry));
      // Set by the owner's colour (setProvinceColor).
      const baseColor = new THREE.Color(MAP_STYLE.neutralLand);
      const mesh = this.addFlatMesh(geometry, baseColor, LAYER.provinces);
      mesh.userData.provinceId = p.id;
      this.provinces.set(p.id, { data: p, mesh, material: mesh.material as THREE.MeshBasicMaterial, baseColor });
    }
  }

  private buildBorders(): void {
    const internal: number[] = [];
    for (const b of this.data.borders) {
      for (const [x1, y1, x2, y2] of b.segments) internal.push(x1, y1, 0, x2, y2, 0);
    }
    const countries: number[] = [];
    for (const [x1, y1, x2, y2] of this.data.countryBorders) countries.push(x1, y1, 0, x2, y2, 0);
    this.makeLines(internal, { color: MAP_STYLE.internalBorder, width: 1, opacity: 0.75, order: LAYER.borders });
    // Edge of the playable area: a soft wide band under a firm line, like an old atlas.
    this.makeLines(countries, { color: MAP_STYLE.countryBorderBand, width: 6, opacity: 0.25, order: LAYER.borders });
    this.makeLines(countries, { color: MAP_STYLE.frontierBorder, width: 1.8, opacity: 0.9, order: LAYER.borders });
  }

  private buildCoast(): void {
    const segs = polygonsToSegments(this.data.coast);
    // Classical "water lining": soft wide strokes under the land, visible only on the sea side.
    // Widths are in map units (they shrink when zooming out), capped in pixels when zoomed in.
    const wide = this.makeLines(segs, { color: MAP_STYLE.seaHalo, width: 1, opacity: 0.1, order: LAYER.halo });
    const narrow = this.makeLines(segs, { color: MAP_STYLE.seaHalo, width: 1, opacity: 0.18, order: LAYER.halo });
    this.zoomScaledLines.push(
      { material: wide.material, mapUnits: 7, minPx: 1, maxPx: 16 },
      { material: narrow.material, mapUnits: 3, minPx: 1, maxPx: 7 },
    );
    this.makeLines(segs, { color: MAP_STYLE.coast, width: 1.4, opacity: 0.95, order: LAYER.coast });
  }

  // ---------- Helpers ----------

  private refreshProvinceColor(id: string): void {
    const v = this.provinces.get(id);
    if (!v) return;
    const c = v.baseColor.clone();
    if (id === this.selectedId) c.lerp(new THREE.Color(MAP_STYLE.selection), 0.22);
    else if (id === this.hoveredId) c.lerp(new THREE.Color('#ffffff'), 0.35);
    v.material.color.copy(c);
  }

  private addFlatMesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, order: number): THREE.Mesh {
    const material = new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return mesh;
  }

  private makeLines(
    positions: number[],
    opts: { color: string; width: number; opacity?: number; order: number },
  ): LineSegments2 {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(positions);
    const material = new LineMaterial({
      color: new THREE.Color(opts.color).getHex(),
      linewidth: opts.width,
      worldUnits: false,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      depthTest: false,
      depthWrite: false,
    });
    this.lineMaterials.push(material);
    const lines = new LineSegments2(geometry, material);
    lines.renderOrder = opts.order;
    lines.frustumCulled = false;
    this.scene.add(lines);
    return lines;
  }
}

function polygonToGeometry(poly: Polygon): THREE.BufferGeometry {
  const [outer, ...holes] = poly;
  const shape = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const geo = new THREE.ShapeGeometry(shape);
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  return geo;
}

/** Ring outlines as flat [x1,y1,z1,x2,y2,z2,...] segment pairs. */
function polygonsToSegments(polys: Polygon[]): number[] {
  const out: number[] = [];
  for (const poly of polys) {
    for (const ring of poly) {
      for (let i = 0; i < ring.length - 1; i++) {
        out.push(ring[i][0], ring[i][1], 0, ring[i + 1][0], ring[i + 1][1], 0);
      }
    }
  }
  return out;
}
