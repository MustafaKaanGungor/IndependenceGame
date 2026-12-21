import * as THREE from 'three';
import type { Rect } from './types';

export interface CameraControllerOptions {
  /** Area the camera may show (map units). */
  bounds: Rect;
  /** Maximum zoom in pixels per map unit. */
  maxZoom: number;
  /** Keyboard pan speed in screen pixels per second. */
  keyPanSpeed: number;
}

/**
 * 2D strategy-map camera: drag to pan, wheel to zoom towards the cursor,
 * WASD / arrow keys to pan, +/- to zoom. Movement is smoothed.
 */
export class CameraController {
  readonly camera: THREE.OrthographicCamera;
  /** True while the user is dragging the map (so a release is not a click). */
  dragging = false;

  private width = 1;
  private height = 1;
  private minZoom = 1;

  // Current and target state. Zoom = pixels per map unit.
  private center = new THREE.Vector2();
  private zoom = 1;
  private targetCenter = new THREE.Vector2();
  private targetZoom = 1;
  /** While zooming, keep this world point under this screen point. */
  private zoomAnchor: { world: THREE.Vector2; screen: THREE.Vector2 } | null = null;

  private pointerDown: { x: number; y: number; center: THREE.Vector2; button: number } | null = null;
  private velocity = new THREE.Vector2();
  private lastMove = { x: 0, y: 0, t: 0 };
  private readonly keys = new Set<string>();
  private changed = true;

  constructor(
    private readonly element: HTMLElement,
    private readonly opts: CameraControllerOptions,
  ) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
    this.camera.position.z = 5;
    this.attachEvents();
  }

  /** Call when the viewport size changes. */
  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const b = this.opts.bounds;
    // "Cover": at the furthest zoom the view never shows outside the bounds.
    this.minZoom = Math.max(width / (b.maxX - b.minX), height / (b.maxY - b.minY));
    this.camera.left = -width / 2;
    this.camera.right = width / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.zoom = this.clampZoom(this.zoom);
    this.targetZoom = this.clampZoom(this.targetZoom);
    this.clampCenter(this.center, this.zoom);
    this.clampCenter(this.targetCenter, this.targetZoom);
    this.changed = true;
    this.apply();
  }

  /** Show the whole map area. */
  resetView(animate = true): void {
    const b = this.opts.bounds;
    this.targetCenter.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    this.targetZoom = this.minZoom;
    this.zoomAnchor = null;
    if (!animate) {
      this.center.copy(this.targetCenter);
      this.zoom = this.targetZoom;
    }
    this.changed = true;
  }

  /** Smoothly centre the view on a world point. */
  focusOn(x: number, y: number, zoom?: number): void {
    this.zoomAnchor = null;
    if (zoom !== undefined) this.targetZoom = this.clampZoom(zoom);
    this.targetCenter.set(x, y);
    this.clampCenter(this.targetCenter, this.targetZoom);
  }

  /** Furthest zoom-out level (pixels per map unit). */
  getMinZoom(): number {
    return this.minZoom;
  }

  getZoom(): number {
    return this.zoom;
  }

  /** Zoom relative to the furthest zoom level (1 = fully zoomed out). */
  getRelativeZoom(): number {
    return this.zoom / this.minZoom;
  }

  /** Screen pixel (relative to the element) → world coordinates. */
  screenToWorld(sx: number, sy: number, out = new THREE.Vector2()): THREE.Vector2 {
    return out.set(this.center.x + (sx - this.width / 2) / this.zoom, this.center.y - (sy - this.height / 2) / this.zoom);
  }

  /** World coordinates → screen pixel (relative to the element). */
  worldToScreen(x: number, y: number, out = new THREE.Vector2()): THREE.Vector2 {
    return out.set((x - this.center.x) * this.zoom + this.width / 2, (this.center.y - y) * this.zoom + this.height / 2);
  }

  /**
   * Advance smoothing. Returns true if the camera moved this frame
   * (so labels etc. need updating).
   */
  update(dt: number): boolean {
    this.applyKeyboard(dt);

    if (!this.dragging && this.velocity.lengthSq() > 1e-4) {
      // Inertia after a drag.
      this.targetCenter.addScaledVector(this.velocity, dt);
      this.velocity.multiplyScalar(Math.exp(-dt * 6));
      this.clampCenter(this.targetCenter, this.targetZoom);
    }

    const k = 1 - Math.exp(-dt * 14);
    const prevZoom = this.zoom;
    const prevX = this.center.x;
    const prevY = this.center.y;

    // Interpolate zoom in log space so it feels even at every level.
    this.zoom = Math.exp(THREE.MathUtils.lerp(Math.log(this.zoom), Math.log(this.targetZoom), k));
    if (Math.abs(this.zoom - this.targetZoom) / this.targetZoom < 1e-4) this.zoom = this.targetZoom;

    if (this.zoomAnchor) {
      const { world, screen } = this.zoomAnchor;
      this.center.set(
        world.x - (screen.x - this.width / 2) / this.zoom,
        world.y + (screen.y - this.height / 2) / this.zoom,
      );
      this.clampCenter(this.center, this.zoom);
      if (this.zoom === this.targetZoom) {
        this.targetCenter.copy(this.center);
        this.zoomAnchor = null;
      }
    } else if (!this.dragging) {
      this.center.lerp(this.targetCenter, k);
      if (this.center.distanceToSquared(this.targetCenter) < 1e-6) this.center.copy(this.targetCenter);
    }

    const moved = this.changed || this.zoom !== prevZoom || this.center.x !== prevX || this.center.y !== prevY;
    this.changed = false;
    if (moved) this.apply();
    return moved;
  }

  // ---------- Internals ----------

  private apply(): void {
    this.camera.position.set(this.center.x, this.center.y, 5);
    this.camera.zoom = this.zoom;
    this.camera.updateProjectionMatrix();
  }

  private clampZoom(z: number): number {
    return THREE.MathUtils.clamp(z, this.minZoom, this.opts.maxZoom);
  }

  private clampCenter(c: THREE.Vector2, zoom: number): void {
    const b = this.opts.bounds;
    const halfW = this.width / 2 / zoom;
    const halfH = this.height / 2 / zoom;
    c.x = b.maxX - b.minX <= halfW * 2 ? (b.minX + b.maxX) / 2 : THREE.MathUtils.clamp(c.x, b.minX + halfW, b.maxX - halfW);
    c.y = b.maxY - b.minY <= halfH * 2 ? (b.minY + b.maxY) / 2 : THREE.MathUtils.clamp(c.y, b.minY + halfH, b.maxY - halfH);
  }

  private zoomAt(factor: number, sx: number, sy: number): void {
    const newZoom = this.clampZoom(this.targetZoom * factor);
    if (newZoom === this.targetZoom) return;
    // Anchor on the point currently under the cursor.
    const world = this.screenToWorld(sx, sy);
    this.zoomAnchor = { world, screen: new THREE.Vector2(sx, sy) };
    this.targetZoom = newZoom;
    this.velocity.set(0, 0);
  }

  private applyKeyboard(dt: number): void {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy -= 1;
    if (dx || dy) {
      const len = Math.hypot(dx, dy);
      const step = (this.opts.keyPanSpeed * dt) / this.targetZoom;
      this.zoomAnchor = null;
      this.targetCenter.x += (dx / len) * step;
      this.targetCenter.y += (dy / len) * step;
      this.clampCenter(this.targetCenter, this.targetZoom);
    }
    const zoomKeys = (this.keys.has('Equal') || this.keys.has('NumpadAdd') ? 1 : 0) -
      (this.keys.has('Minus') || this.keys.has('NumpadSubtract') ? 1 : 0);
    if (zoomKeys) this.zoomAt(Math.exp(zoomKeys * dt * 2.5), this.width / 2, this.height / 2);
  }

  private localPos(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.element.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private attachEvents(): void {
    const el = this.element;

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const { x, y } = this.localPos(e);
      // Normalise line/page delta modes to pixels.
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.height : 1);
      this.zoomAt(Math.exp(-delta * 0.0018), x, y);
    }, { passive: false });

    el.addEventListener('pointerdown', (e) => {
      const { x, y } = this.localPos(e);
      this.pointerDown = { x, y, center: this.center.clone(), button: e.button };
      this.velocity.set(0, 0);
      this.lastMove = { x, y, t: performance.now() };
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.pointerDown) return;
      const { x, y } = this.localPos(e);
      const dx = x - this.pointerDown.x;
      const dy = y - this.pointerDown.y;
      if (!this.dragging && Math.hypot(dx, dy) > 4) {
        this.dragging = true;
        this.zoomAnchor = null;
        this.targetZoom = this.zoom;
        el.classList.add('dragging');
      }
      if (!this.dragging) return;
      this.center.set(this.pointerDown.center.x - dx / this.zoom, this.pointerDown.center.y + dy / this.zoom);
      this.clampCenter(this.center, this.zoom);
      this.targetCenter.copy(this.center);

      const now = performance.now();
      const dt = (now - this.lastMove.t) / 1000;
      if (dt > 0) {
        const vx = (-(x - this.lastMove.x) / this.zoom) / dt;
        const vy = ((y - this.lastMove.y) / this.zoom) / dt;
        this.velocity.lerp(new THREE.Vector2(vx, vy), 0.5);
      }
      this.lastMove = { x, y, t: now };
      this.changed = true;
    });

    const end = (e: PointerEvent) => {
      if (!this.pointerDown) return;
      // No inertia if the pointer stopped before release.
      if (performance.now() - this.lastMove.t > 80) this.velocity.set(0, 0);
      this.pointerDown = null;
      el.classList.remove('dragging');
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      // Let the click handler see `dragging` before it resets.
      setTimeout(() => (this.dragging = false), 0);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Home') this.resetView();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
}
