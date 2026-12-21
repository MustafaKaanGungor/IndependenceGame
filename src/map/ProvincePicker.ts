import type { MapData, Polygon, ProvinceData, Rect } from './types';

interface Entry {
  province: ProvinceData;
  polygon: Polygon;
  box: Rect;
}

/** Finds which province contains a world point (bounding-box filter + point-in-polygon). */
export class ProvincePicker {
  private readonly entries: Entry[] = [];

  constructor(data: MapData) {
    for (const province of data.provinces) {
      for (const polygon of province.polygons) {
        const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (const [x, y] of polygon[0]) {
          if (x < box.minX) box.minX = x;
          if (x > box.maxX) box.maxX = x;
          if (y < box.minY) box.minY = y;
          if (y > box.maxY) box.maxY = y;
        }
        this.entries.push({ province, polygon, box });
      }
    }
  }

  pick(x: number, y: number): ProvinceData | null {
    for (const e of this.entries) {
      const b = e.box;
      if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
      if (pointInPolygon(x, y, e.polygon)) return e.province;
    }
    return null;
  }
}

function pointInRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInPolygon(x: number, y: number, poly: Polygon): boolean {
  if (!pointInRing(x, y, poly[0])) return false;
  for (let h = 1; h < poly.length; h++) if (pointInRing(x, y, poly[h])) return false;
  return true;
}
