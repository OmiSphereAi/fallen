import { TILE_SIZE } from '../data/constants';

/** Top-down camera with pan + zoom for pixel strategy maps. */
export class Camera {
  x = 0;
  y = 0;
  zoom = 2.5;
  minZoom = 1.2;
  maxZoom = 5;

  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private viewW: number,
    private viewH: number,
  ) {}

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
  }

  centerOnTile(tx: number, ty: number): void {
    this.x = tx * TILE_SIZE + TILE_SIZE / 2 - this.viewW / (2 * this.zoom);
    this.y = ty * TILE_SIZE + TILE_SIZE / 2 - this.viewH / (2 * this.zoom);
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: sx / this.zoom + this.x,
      y: sy / this.zoom + this.y,
    };
  }

  screenToTile(sx: number, sy: number): { x: number; y: number } {
    const w = this.screenToWorld(sx, sy);
    return {
      x: Math.floor(w.x / TILE_SIZE),
      y: Math.floor(w.y / TILE_SIZE),
    };
  }

  onPointerDown(sx: number, sy: number, button: number): void {
    if (button === 1 || button === 2) {
      this.dragging = true;
      this.lastX = sx;
      this.lastY = sy;
    }
  }

  onPointerMove(sx: number, sy: number): void {
    if (!this.dragging) return;
    const dx = sx - this.lastX;
    const dy = sy - this.lastY;
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.lastX = sx;
    this.lastY = sy;
  }

  onPointerUp(): void {
    this.dragging = false;
  }

  onWheel(deltaY: number, sx: number, sy: number): void {
    const before = this.screenToWorld(sx, sy);
    const factor = deltaY > 0 ? 0.9 : 1.1;
    this.zoom = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom * factor));
    const after = this.screenToWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }

  panKeys(dx: number, dy: number, speed = 8): void {
    this.x += (dx * speed) / this.zoom;
    this.y += (dy * speed) / this.zoom;
  }
}
