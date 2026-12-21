import { fitCurvedLabel, type CurvedLabel } from '../map/curvedLabel';
import type { ProvincePicker } from '../map/ProvincePicker';
import type { MapData, ProvinceData } from '../map/types';
import type { Faction } from './factions';

export interface FactionName extends CurvedLabel {
  name: string;
}

/**
 * Curved names for factions, fitted into the largest connected block of
 * provinces each faction owns. Recompute when ownership changes.
 */
export function factionNames(
  data: MapData,
  picker: ProvincePicker,
  factions: Faction[],
  owners: Map<string, string>,
): FactionName[] {
  const byId = new Map(data.provinces.map((p) => [p.id, p]));
  const out: FactionName[] = [];
  for (const f of factions) {
    if (f.noLabel) continue;
    const block = largestBlock(data.provinces.filter((p) => owners.get(p.id) === f.id), byId, owners);
    if (!block.length) continue;
    const label = fitBlock(block, picker, f.name);
    if (label) out.push({ name: f.name, ...label });
  }
  return out;
}

/** The connected group of same-owner provinces with the largest area. */
function largestBlock(owned: ProvinceData[], byId: Map<string, ProvinceData>, owners: Map<string, string>): ProvinceData[] {
  const seen = new Set<string>();
  let best: ProvinceData[] = [];
  let bestArea = 0;
  for (const start of owned) {
    if (seen.has(start.id)) continue;
    const owner = owners.get(start.id);
    const block: ProvinceData[] = [];
    const stack = [start];
    seen.add(start.id);
    while (stack.length) {
      const p = stack.pop()!;
      block.push(p);
      for (const n of p.neighbors) {
        if (seen.has(n) || owners.get(n) !== owner) continue;
        seen.add(n);
        stack.push(byId.get(n)!);
      }
    }
    const area = block.reduce((a, p) => a + p.area, 0);
    if (area > bestArea) {
      best = block;
      bestArea = area;
    }
  }
  return best;
}

function fitBlock(block: ProvinceData[], picker: ProvincePicker, text: string) {
  const ids = new Set(block.map((p) => p.id));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of block) {
    for (const poly of p.polygons) {
      for (const [x, y] of poly[0]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const area = block.reduce((a, p) => a + p.area, 0);
  const step = Math.sqrt(area) / 45;
  const pts: [number, number][] = [];
  for (let y = minY + step / 2; y < maxY; y += step) {
    for (let x = minX + step / 2; x < maxX; x += step) {
      const p = picker.pick(x, y);
      if (p && ids.has(p.id)) pts.push([x, y]);
    }
  }
  return fitCurvedLabel(pts, step, text);
}
