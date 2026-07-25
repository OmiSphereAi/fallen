import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { World } from '../sim/World';
import { Camera } from './Camera';
import { TILE_SIZE } from '../data/constants';
import { BUILDINGS } from '../data/buildings';
import { SIGNALS } from '../data/signals';
import type { TerrainType } from '../core/types';

const TERRAIN_COLORS: Record<TerrainType, number> = {
  grass: 0x3d5c2e,
  dirt: 0x6b5344,
  forest: 0x2a4520,
  rock: 0x6a6662,
  water: 0x2a4a6a,
  ruin: 0x5a5048,
  path: 0x7a6a50,
  camp: 0x5a4a38,
};

/**
 * PixiJS world renderer — pure view layer over simulation state.
 */
export class Renderer {
  app: Application;
  camera: Camera;
  worldLayer = new Container();
  tileLayer = new Graphics();
  entityLayer = new Graphics();
  overlayLayer = new Graphics();
  labelLayer = new Container();

  private world: World;
  private mounted = false;
  private hoverTile: { x: number; y: number } | null = null;
  private labelStyle: TextStyle;

  constructor(world: World) {
    this.world = world;
    this.app = new Application();
    this.camera = new Camera(800, 600);
    this.labelStyle = new TextStyle({
      fontFamily: 'Georgia, serif',
      fontSize: 10,
      fill: '#f0e6d0',
      stroke: { color: '#1a1410', width: 3 },
    });
  }

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: host,
      background: '#1a1410',
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    host.appendChild(this.app.canvas);
    this.app.canvas.style.display = 'block';
    this.app.canvas.style.width = '100%';
    this.app.canvas.style.height = '100%';
    this.app.canvas.tabIndex = 0;

    this.worldLayer.addChild(this.tileLayer);
    this.worldLayer.addChild(this.entityLayer);
    this.worldLayer.addChild(this.overlayLayer);
    this.worldLayer.addChild(this.labelLayer);
    this.app.stage.addChild(this.worldLayer);

    this.camera.resize(this.app.screen.width, this.app.screen.height);
    const { outpostX, outpostY } = this.world.state.map;
    this.camera.centerOnTile(outpostX, outpostY);

    this.bindInput(host);
    this.mounted = true;
    this.draw();
  }

  destroy(): void {
    this.mounted = false;
    this.app.destroy(true, { children: true });
  }

  private bindInput(host: HTMLElement): void {
    const canvas = this.app.canvas;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      canvas.focus();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this.camera.onPointerDown(sx, sy, e.button);

      if (e.button === 0) {
        const tile = this.camera.screenToTile(sx, sy);
        this.world.selectAtTile(tile.x, tile.y);
        this.draw();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this.camera.onPointerMove(sx, sy);
      this.hoverTile = this.camera.screenToTile(sx, sy);
      this.draw();
    });

    canvas.addEventListener('pointerup', () => this.camera.onPointerUp());
    canvas.addEventListener('pointerleave', () => {
      this.camera.onPointerUp();
      this.hoverTile = null;
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        this.camera.onWheel(e.deltaY, e.clientX - rect.left, e.clientY - rect.top);
        this.draw();
      },
      { passive: false },
    );

    window.addEventListener('resize', () => {
      this.camera.resize(this.app.screen.width, this.app.screen.height);
      this.draw();
    });

    // Keyboard
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'w' || key === 'arrowup') this.world.movePlayer(0, -1);
      if (key === 's' || key === 'arrowdown') this.world.movePlayer(0, 1);
      if (key === 'a' || key === 'arrowleft') this.world.movePlayer(-1, 0);
      if (key === 'd' || key === 'arrowright') this.world.movePlayer(1, 0);
      if (key === ' ') {
        e.preventDefault();
        this.world.setSpeed(this.world.speed === 0 ? 1 : 0);
      }
      if (key === 'g') this.world.scavenge();
      if (key === '1') this.world.setSpeed(1);
      if (key === '2') this.world.setSpeed(2);
      if (key === '3') this.world.setSpeed(4);
      // Camera pan with Q/E not used; use middle mouse
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'g'].includes(key)) {
        this.draw();
      }
    });

    // Keep host reference for potential future use
    void host;
  }

  /** Full redraw — fine for Phase 1 map sizes */
  draw(): void {
    if (!this.mounted) return;
    const s = this.world.state;
    const z = this.camera.zoom;

    this.worldLayer.scale.set(z);
    this.worldLayer.position.set(-this.camera.x * z, -this.camera.y * z);

    this.tileLayer.clear();
    this.entityLayer.clear();
    this.overlayLayer.clear();
    this.labelLayer.removeChildren();

    // Ambient lighting tint via overlay alpha based on time
    const night = s.time.isNight;
    const dusk = s.time.isDusk;

    // Tiles
    for (let y = 0; y < s.map.height; y++) {
      for (let x = 0; x < s.map.width; x++) {
        const t = s.map.tiles[y * s.map.width + x]!;
        let color = TERRAIN_COLORS[t];
        // Checker subtle variation
        if ((x + y) % 2 === 0 && t === 'grass') color = 0x456832;
        if ((x + y) % 2 === 0 && t === 'forest') color = 0x243c1c;

        this.tileLayer.rect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        this.tileLayer.fill(color);

        // Pixel edge
        this.tileLayer.rect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        this.tileLayer.stroke({ width: 0.5, color: 0x000000, alpha: 0.15 });
      }
    }

    // Ruins markers
    for (const ruin of s.ruins) {
      const px = ruin.x * TILE_SIZE;
      const py = ruin.y * TILE_SIZE;
      this.entityLayer.rect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      this.entityLayer.fill(ruin.looted ? 0x3a3530 : 0x8a7060);
      if (!ruin.looted) {
        this.entityLayer.poly([
          px + 8,
          py + 4,
          px + 12,
          py + 12,
          px + 4,
          py + 12,
        ]);
        this.entityLayer.fill(0xc4a060);
      }
    }

    // Buildings
    for (const b of s.buildings) {
      const def = BUILDINGS[b.defId];
      if (!def) continue;
      const px = b.x * TILE_SIZE;
      const py = b.y * TILE_SIZE;
      const color = parseColor(def.color);
      const size = Math.min(def.size, TILE_SIZE - 2);
      const ox = (TILE_SIZE - size) / 2;

      if (!b.complete) {
        this.entityLayer.rect(px + ox, py + ox, size, size);
        this.entityLayer.fill({ color, alpha: 0.35 });
        // Progress bar
        this.entityLayer.rect(px + 2, py + TILE_SIZE - 4, (TILE_SIZE - 4) * b.progress, 2);
        this.entityLayer.fill(0xd4a017);
      } else {
        this.entityLayer.rect(px + ox, py + ox, size, size);
        this.entityLayer.fill(color);
        this.entityLayer.rect(px + ox, py + ox, size, size);
        this.entityLayer.stroke({ width: 1, color: 0x1a1410, alpha: 0.6 });
        // Hearth glow
        if (b.defId === 'hearth') {
          this.entityLayer.circle(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 3);
          this.entityLayer.fill({ color: 0xffaa33, alpha: 0.9 });
        }
      }

      if (b.workerIds.length > 0) {
        this.entityLayer.circle(px + TILE_SIZE - 3, py + 3, 2);
        this.entityLayer.fill(0x88cc88);
      }
    }

    // Signals
    for (const sig of s.signals) {
      if (sig.resolved) continue;
      const def = SIGNALS[sig.defId];
      const px = sig.x * TILE_SIZE + TILE_SIZE / 2;
      const py = sig.y * TILE_SIZE + TILE_SIZE / 2;
      const pulse = 4 + Math.sin(performance.now() / 200) * 2;
      this.entityLayer.circle(px, py - 4, pulse);
      this.entityLayer.fill({ color: parseColor(def?.color ?? '#888'), alpha: 0.5 });
      this.entityLayer.circle(px, py - 8, 2);
      this.entityLayer.fill(0xcccccc);
    }

    // Characters
    for (const c of s.characters) {
      if (!c.alive) continue;
      const px = c.x * TILE_SIZE + TILE_SIZE / 2;
      const py = c.y * TILE_SIZE + TILE_SIZE / 2;
      const col = parseColor(c.color);

      if (c.isPlayer) {
        this.entityLayer.circle(px, py, 5);
        this.entityLayer.fill(col);
        this.entityLayer.circle(px, py, 5);
        this.entityLayer.stroke({ width: 1.5, color: 0xffe08a });
      } else {
        this.entityLayer.roundRect(px - 4, py - 4, 8, 8, 1);
        this.entityLayer.fill(col);
        this.entityLayer.roundRect(px - 4, py - 4, 8, 8, 1);
        this.entityLayer.stroke({ width: 1, color: 0x1a1410 });
      }

      // Hunger indicator
      if (c.hunger > 50) {
        this.entityLayer.circle(px + 5, py - 5, 2);
        this.entityLayer.fill(c.hunger > 80 ? 0xff3333 : 0xffaa33);
      }

      if (s.selectedCharacterId === c.id) {
        this.overlayLayer.circle(px, py, 8);
        this.overlayLayer.stroke({ width: 1.5, color: 0xffe08a, alpha: 0.9 });
      }
    }

    // Selected building
    if (s.selectedBuildingId) {
      const b = s.buildings.find((x) => x.id === s.selectedBuildingId);
      if (b) {
        this.overlayLayer.rect(b.x * TILE_SIZE, b.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        this.overlayLayer.stroke({ width: 1.5, color: 0x88ccff, alpha: 0.9 });
      }
    }

    // Hover + build ghost
    if (this.hoverTile) {
      const { x, y } = this.hoverTile;
      this.overlayLayer.rect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      this.overlayLayer.stroke({
        width: 1,
        color: this.world.buildModeDefId ? 0x88ff88 : 0xffffff,
        alpha: 0.45,
      });

      if (this.world.buildModeDefId) {
        const def = BUILDINGS[this.world.buildModeDefId];
        if (def) {
          this.overlayLayer.rect(x * TILE_SIZE + 2, y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          this.overlayLayer.fill({ color: parseColor(def.color), alpha: 0.4 });
        }
      }
    }

    // Night overlay
    if (night || dusk) {
      const alpha = night ? 0.35 : 0.15;
      this.overlayLayer.rect(0, 0, s.map.width * TILE_SIZE, s.map.height * TILE_SIZE);
      this.overlayLayer.fill({ color: 0x0a1020, alpha });
    }

    // Outpost label
    const label = new Text({
      text: 'Ruined Outpost',
      style: this.labelStyle,
    });
    label.x = s.map.outpostX * TILE_SIZE - 20;
    label.y = s.map.outpostY * TILE_SIZE - 14;
    this.labelLayer.addChild(label);
  }

  centerOnOutpost(): void {
    const { outpostX, outpostY } = this.world.state.map;
    this.camera.centerOnTile(outpostX, outpostY);
    this.draw();
  }
}

function parseColor(hex: string): number {
  const h = hex.replace('#', '');
  return parseInt(h.length === 6 ? h : '888888', 16);
}
