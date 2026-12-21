export type Point = [number, number];
export type Ring = Point[];
/** First ring is the outer boundary, the rest are holes. */
export type Polygon = Ring[];

export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ProvinceData {
  id: string;
  name: string;
  seed: [number, number];
  /** Today's country the province's seed lies in (Natural Earth code, e.g. 'TUR'); null if unknown. */
  country: string | null;
  area: number;
  label: Point;
  labelRadius: number;
  neighbors: string[];
  polygons: Polygon[];
}

export type Segment = [number, number, number, number];

/** Border between two neighbouring provinces. */
export interface BorderData {
  a: string;
  b: string;
  segments: Segment[];
}

/** A named country outside the playable area. */
export interface NeutralRegionData {
  name: string;
  /** Curved name: path (map units) and font size that fits the shape; null if too little is on the map. */
  label: { path: Point[]; size: number } | null;
  polygons: Polygon[];
}

export interface MapData {
  meta: {
    projection: { lon0: number; lat0: number; unitsPerDegree: number; cosLat0: number };
  };
  view: Rect;
  data: Rect;
  coast: Polygon[];
  neutralRegions: NeutralRegionData[];
  /** Borders between countries of different regions (playable/outside). */
  countryBorders: Segment[];
  provinces: ProvinceData[];
  borders: BorderData[];
}

export async function loadMapData(url: string): Promise<MapData> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json();
}

/** Longitude/latitude → map units. */
export function project(data: MapData, lon: number, lat: number): Point {
  const p = data.meta.projection;
  return [(lon - p.lon0) * p.cosLat0 * p.unitsPerDegree, (lat - p.lat0) * p.unitsPerDegree];
}

/** Map units → longitude/latitude. */
export function unproject(data: MapData, x: number, y: number): [number, number] {
  const p = data.meta.projection;
  return [x / (p.cosLat0 * p.unitsPerDegree) + p.lon0, y / p.unitsPerDegree + p.lat0];
}
