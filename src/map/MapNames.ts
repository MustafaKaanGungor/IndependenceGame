import type { CameraController } from './CameraController';
import type { CurvedLabel } from './curvedLabel';
import { project, type MapData, type Point } from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** SVG units per map unit (keeps font sizes well above browser minimums). */
const S = 10;

/**
 * Sea names. Sizes are font sizes in map units (1° latitude = 100 units).
 * Either a point (lon/lat, optional rotation in degrees, clockwise on screen),
 * or a curve (lon/lat points, in reading order) that the text follows and fills.
 */
type SeaName =
  | { name: string; size: number; lon: number; lat: number; angle?: number }
  | { name: string; size: number; path: [number, number][] };

const SEA_NAMES: SeaName[] = [
  { name: 'Karadeniz', lon: 34.5, lat: 43.0, size: 70 },
  { name: 'Akdeniz', lon: 29.5, lat: 33.85, size: 70 },
  {
    name: 'Hazar Denizi',
    size: 42,
    path: [[51.8, 38.2], [51.3, 39.5], [51.05, 40.8], [50.65, 42.0], [49.9, 43.2]],
  },
  { name: 'Basra Körfezi', lon: 50.0, lat: 28.5, size: 14, angle: 35 },
  { name: 'Marmara', lon: 28.1, lat: 40.73, size: 10 },
];

/**
 * Country and sea names, printed onto the map. Sizes are in map units, so the
 * names zoom together with the map like text on a paper map. Country names run
 * along a curve that follows the country's shape.
 */
export class MapNames {
  private readonly group: SVGGElement;
  private readonly defs: SVGDefsElement;
  /** Faction names, drawn above everything else; replaced when ownership changes. */
  private readonly factionGroup: SVGGElement;
  private factionPaths: SVGPathElement[] = [];
  private pathCount = 0;

  constructor(
    container: HTMLElement,
    data: MapData,
    private readonly camera: CameraController,
  ) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.classList.add('country-labels');
    this.defs = document.createElementNS(SVG_NS, 'defs');
    this.group = document.createElementNS(SVG_NS, 'g');
    this.factionGroup = document.createElementNS(SVG_NS, 'g');
    svg.append(this.defs, this.group);
    container.appendChild(svg);

    for (const region of data.neutralRegions) {
      if (region.label) this.addCurvedText(this.group, region.label.path, region.name, region.label.size, 'country-name');
    }

    for (const sea of SEA_NAMES) {
      if ('path' in sea) {
        const pts = sea.path.map(([lon, lat]) => project(data, lon, lat));
        this.addCurvedText(this.group, pts, sea.name, sea.size, 'sea-name');
        continue;
      }
      const [x, y] = project(data, sea.lon, sea.lat);
      const sx = x * S;
      const sy = -y * S;
      const text = document.createElementNS(SVG_NS, 'text');
      text.classList.add('sea-name');
      text.setAttribute('x', sx.toFixed(1));
      text.setAttribute('y', sy.toFixed(1));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'central');
      text.setAttribute('font-size', (sea.size * S).toFixed(1));
      text.setAttribute('letter-spacing', (sea.size * S * 0.35).toFixed(1));
      if (sea.angle) text.setAttribute('transform', `rotate(${sea.angle} ${sx.toFixed(1)} ${sy.toFixed(1)})`);
      text.textContent = sea.name.toLocaleUpperCase('tr');
      this.group.appendChild(text);
    }
    this.group.appendChild(this.factionGroup);
  }

  /** Replace the faction names (curves and sizes in map units). */
  setFactionNames(names: (CurvedLabel & { name: string })[]): void {
    this.factionGroup.replaceChildren();
    for (const path of this.factionPaths) path.remove();
    this.factionPaths = names.map((n) => this.addCurvedText(this.factionGroup, n.path, n.name, n.size, 'faction-name'));
  }

  /** Follow the camera; call when it moves. */
  update(): void {
    const zoom = this.camera.getZoom();
    const origin = this.camera.worldToScreen(0, 0);
    this.group.setAttribute('transform', `translate(${origin.x} ${origin.y}) scale(${zoom / S})`);
  }

  /**
   * Text along a smooth curve through `points` (map units). The font is `size`
   * (map units), shrunk if the name would not fit; letters are spread to fill the curve.
   */
  private addCurvedText(parent: SVGGElement, points: Point[], label: string, size: number, className: string): SVGPathElement {
    const id = `map-name-path-${this.pathCount++}`;
    const path = document.createElementNS(SVG_NS, 'path');
    path.id = id;
    path.setAttribute('d', smoothPath(points.map(([x, y]) => [x * S, -y * S])));
    this.defs.appendChild(path);

    const text = document.createElementNS(SVG_NS, 'text');
    text.classList.add(className);
    text.setAttribute('dominant-baseline', 'central');
    const textPath = document.createElementNS(SVG_NS, 'textPath');
    textPath.setAttribute('href', `#${id}`);
    textPath.setAttribute('startOffset', '50%');
    textPath.setAttribute('text-anchor', 'middle');
    const name = label.toLocaleUpperCase('tr');
    textPath.textContent = name;
    text.appendChild(textPath);
    parent.appendChild(text);

    const pathLength = path.getTotalLength();
    text.setAttribute('font-size', '100');
    const widthPerFont = text.getComputedTextLength() / 100;
    const font = Math.min(size * S, pathLength / widthPerFont);
    const chars = [...name].length;
    const free = pathLength - font * widthPerFont;
    const spacing = chars > 1 ? Math.min(Math.max(free / (chars - 1), 0), font * 0.9) : 0;
    text.setAttribute('font-size', font.toFixed(1));
    text.setAttribute('letter-spacing', spacing.toFixed(1));
    return path;
  }
}

/** Smooth SVG path through points (Catmull-Rom spline as cubic Béziers). */
function smoothPath(p: Point[]): string {
  if (p.length < 3) return 'M' + p.map(([x, y]) => `${x} ${y}`).join(' L');
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(i - 1, 0)];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[Math.min(i + 2, p.length - 1)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
