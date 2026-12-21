import type { CameraController } from './CameraController';
import type { MapData } from './types';
import { LABEL_CONFIG } from './mapConfig';

/** Matches the opacity transition of .province-label in style.css. */
const FADE_MS = 300;

interface Label {
  el: HTMLDivElement;
  x: number;
  y: number;
  /** Shown once this much space (px) is available around the label point. */
  needPx: number;
  /** Radius (map units) of free space around the label point; Infinity for sea labels. */
  radius: number;
  provinceId?: string;
  minRelativeZoom?: number;
  /** Always shown, at every zoom level. */
  important?: boolean;
  /** Wanted on the map at the current zoom (fading in or fully shown). */
  shown: boolean;
  /** Fading out; stays in the page until the fade ends. */
  fading: boolean;
}


/** HTML labels positioned over the WebGL map. */
export class MapLabels {
  private readonly labels: Label[] = [];
  private selectedId: string | null = null;

  constructor(
    private readonly container: HTMLElement,
    data: MapData,
    private readonly camera: CameraController,
  ) {
    const important = new Set(LABEL_CONFIG.importantProvinces);
    for (const p of data.provinces) {
      const isImportant = important.has(p.id);
      const el = this.makeEl(`label province-label${isImportant ? ' important' : ''}`, p.name);
      // Rough text width at 12px serif.
      const needPx = p.name.length * 6.6 + 6;
      const label: Label = {
        el,
        x: p.label[0],
        y: p.label[1],
        needPx,
        radius: p.labelRadius,
        provinceId: p.id,
        minRelativeZoom: LABEL_CONFIG.nameMinRelativeZoom,
        important: isImportant,
        shown: false,
        fading: false,
      };
      this.labels.push(label);
    }
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    for (const l of this.labels) l.el.classList.toggle('selected', l.provinceId !== undefined && l.provinceId === id);
    this.update();
  }

  update(): void {
    const zoom = this.camera.getZoom();
    const rel = this.camera.getRelativeZoom();
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const fadeIn: Label[] = [];
    for (const l of this.labels) {
      const fits = l.radius * 2 * zoom * 1.9 >= l.needPx;
      const zoomOk = l.minRelativeZoom === undefined || rel >= l.minRelativeZoom;
      const want = (fits && zoomOk) || !!l.important || l.provinceId === this.selectedId;
      const p = this.camera.worldToScreen(l.x, l.y);
      const onScreen = p.x >= -100 && p.y >= -40 && p.x <= w + 100 && p.y <= h + 40;

      if (want !== l.shown) {
        l.shown = want;
        if (want) {
          l.fading = false;
          // Off screen there is nothing to see fading: show it straight away.
          if (onScreen) fadeIn.push(l);
          else l.el.classList.add('shown');
        } else {
          l.el.classList.remove('shown');
          // Only a label already in the page can fade; take it out once the fade is over.
          l.fading = onScreen && l.el.style.display !== 'none';
          if (l.fading) setTimeout(() => this.onFadeEnd(l), FADE_MS + 50);
        }
      }

      const displayed = onScreen && (l.shown || l.fading);
      if (!displayed) {
        if (!onScreen) l.fading = false;
        if (l.el.style.display !== 'none') l.el.style.display = 'none';
        continue;
      }
      if (l.el.style.display !== '') l.el.style.display = '';
      l.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    if (fadeIn.length) {
      // Let the browser lay the labels out at opacity 0 first, so the fade runs.
      void this.container.offsetWidth;
      for (const l of fadeIn) l.el.classList.add('shown');
    }
  }

  /** The fade-out time is over: take the label out of the page. */
  private onFadeEnd(l: Label): void {
    if (l.shown || !l.fading) return;
    l.fading = false;
    l.el.style.display = 'none';
  }

  private makeEl(className: string, text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = className;
    el.textContent = text;
    this.container.appendChild(el);
    return el;
  }
}
