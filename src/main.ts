import * as THREE from 'three';
import './style.css';
import { loadMapData, unproject, type ProvinceData } from './map/types';
import { MapRenderer } from './map/MapRenderer';
import { CameraController } from './map/CameraController';
import { ProvincePicker } from './map/ProvincePicker';
import { MapLabels } from './map/MapLabels';
import { MapNames } from './map/MapNames';
import { FACTIONS, startingOwners } from './game/factions';
import { factionNames } from './game/factionNames';

async function main(): Promise<void> {
  const app = document.getElementById('app')!;
  const canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
  const labelLayer = document.getElementById('labels')!;
  const infoPanel = document.getElementById('info-panel')!;
  const hud = document.getElementById('hud')!;

  const data = await loadMapData(`${import.meta.env.BASE_URL}data/map.json`);
  const provincesById = new Map(data.provinces.map((p) => [p.id, p]));

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const map = new MapRenderer(data);
  // Extra room around the map so edge provinces can be brought to the middle of the
  // screen (and out from under the panels). Kept inside the generated data area.
  const PAN_MARGIN = 220; // map units (~2°)
  const panBounds = {
    minX: Math.max(data.view.minX - PAN_MARGIN, data.data.minX),
    minY: Math.max(data.view.minY - PAN_MARGIN, data.data.minY),
    maxX: Math.min(data.view.maxX + PAN_MARGIN, data.data.maxX),
    maxY: Math.min(data.view.maxY + PAN_MARGIN, data.data.maxY),
  };
  const controller = new CameraController(canvas, { bounds: panBounds, maxZoom: 12, keyPanSpeed: 900 });
  const picker = new ProvincePicker(data);
  const mapNames = new MapNames(labelLayer, data, controller);
  const labels = new MapLabels(labelLayer, data, controller);

  // ---------- Factions ----------
  const factionsById = new Map(FACTIONS.map((f) => [f.id, f]));
  const owners = startingOwners(data.provinces);
  function showOwnership(): void {
    for (const p of data.provinces) map.setProvinceColor(p.id, factionsById.get(owners.get(p.id)!)!.color);
    map.setFrontiers((b) => owners.get(b.a) !== owners.get(b.b));
    mapNames.setFactionNames(factionNames(data, picker, FACTIONS, owners));
  }
  showOwnership();

  let selected: ProvinceData | null = null;
  let hovered: ProvinceData | null = null;
  let mouse: { x: number; y: number } | null = null;

  function resize(): void {
    const w = app.clientWidth;
    const h = app.clientHeight;
    renderer.setSize(w, h, false);
    map.setViewportSize(w, h);
    controller.resize(w, h);
    map.setZoom(controller.getZoom());
    mapNames.update();
    labels.update();
  }
  window.addEventListener('resize', resize);
  resize();
  controller.resetView(false);

  // ---------- Selection & hover ----------

  function select(p: ProvinceData | null): void {
    selected = p;
    map.setSelected(p?.id ?? null);
    labels.setSelected(p?.id ?? null);
    renderInfoPanel();
  }

  function renderInfoPanel(): void {
    if (!selected) {
      infoPanel.hidden = true;
      return;
    }
    const p = selected;
    const neighbors = p.neighbors
      .map((id) => provincesById.get(id)!)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    infoPanel.hidden = false;
    infoPanel.innerHTML = `
      <header>
        <h2>${p.name}</h2>
        <button class="close" title="Close (Esc)">×</button>
      </header>
      <dl>
        <dt>Owner</dt><dd>${factionsById.get(owners.get(p.id)!)!.name}</dd>
        <dt>Area</dt><dd>${Math.round(p.area * 1.235).toLocaleString('en')} km² (approx.)</dd>
        <dt>Position</dt><dd>${p.seed[1].toFixed(2)}° N, ${p.seed[0].toFixed(2)}° E</dd>
      </dl>
      <h3>Neighbours (${neighbors.length})</h3>
      <ul class="neighbors">
        ${neighbors.length ? neighbors.map((n) => `<li><button data-id="${n.id}">${n.name}</button></li>`).join('') : '<li class="none">None by land</li>'}
      </ul>`;
    infoPanel.querySelector('.close')!.addEventListener('click', () => select(null));
    infoPanel.querySelectorAll<HTMLButtonElement>('.neighbors button').forEach((btn) =>
      btn.addEventListener('click', () => {
        const n = provincesById.get(btn.dataset.id!)!;
        select(n);
        controller.focusOn(n.label[0], n.label[1]);
      }),
    );
  }

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  canvas.addEventListener('pointerleave', () => (mouse = null));
  canvas.addEventListener('click', (e) => {
    if (controller.dragging) return;
    const r = canvas.getBoundingClientRect();
    const w = controller.screenToWorld(e.clientX - r.left, e.clientY - r.top);
    select(picker.pick(w.x, w.y));
  });
  canvas.addEventListener('dblclick', (e) => {
    const r = canvas.getBoundingClientRect();
    const w = controller.screenToWorld(e.clientX - r.left, e.clientY - r.top);
    controller.focusOn(w.x, w.y, controller.getZoom() * 2);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') select(null);
  });

  let lastHud = '';
  function updateHover(): void {
    let next: ProvinceData | null = null;
    let coords = '';
    if (mouse) {
      const w = controller.screenToWorld(mouse.x, mouse.y);
      if (!controller.dragging) next = picker.pick(w.x, w.y);
      const [lon, lat] = unproject(data, w.x, w.y);
      coords = `${lat.toFixed(2)}° N  ${lon.toFixed(2)}° E`;
    }
    if (next !== hovered) {
      hovered = next;
      map.setHovered(hovered?.id ?? null);
      canvas.style.cursor = hovered ? 'pointer' : '';
    }
    const html = `
      <div class="hud-line"><strong>${hovered ? hovered.name : '&nbsp;'}</strong></div>
      <div class="hud-line muted">${coords ? coords + ' · ' : ''}zoom ×${controller.getRelativeZoom().toFixed(1)} · ${data.provinces.length} provinces</div>
      <div class="hud-line muted">Drag / WASD to pan · Wheel / +− to zoom · Double-click to zoom in · Home to reset · Esc to deselect</div>`;
    if (html !== lastHud) hud.innerHTML = lastHud = html;
  }

  // ---------- Loop ----------

  document.getElementById('loading')?.remove();
  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (controller.update(dt)) {
      map.setZoom(controller.getZoom());
      mapNames.update();
      labels.update();
    }
    updateHover();
    renderer.render(map.scene, controller.camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = `Failed to load map: ${err instanceof Error ? err.message : String(err)}`;
});
