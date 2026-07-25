import type { RuinSite, TerrainType, WorldMap } from '../core/types';
import { MAP_H, MAP_W } from '../data/constants';
import type { Rng } from '../core/rng';

function idx(x: number, y: number, w: number): number {
  return y * w + x;
}

/**
 * Generate a small explorable map: ruined outpost at center-ish,
 * forests, rock patches, water edge, ruin loot sites.
 */
export function generateMap(rng: Rng): { map: WorldMap; ruins: RuinSite[] } {
  const w = MAP_W;
  const h = MAP_H;
  const tiles: TerrainType[] = new Array(w * h).fill('grass');

  const outpostX = Math.floor(w / 2);
  const outpostY = Math.floor(h / 2) + 1;

  // Base dirt around outpost
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - outpostX, y - outpostY);
      if (d < 3) tiles[idx(x, y, w)] = 'camp';
      else if (d < 5) tiles[idx(x, y, w)] = 'dirt';
      else if (d < 7 && rng.chance(0.35)) tiles[idx(x, y, w)] = 'dirt';
    }
  }

  // Forest blobs
  for (let i = 0; i < 14; i++) {
    const cx = rng.int(2, w - 3);
    const cy = rng.int(2, h - 3);
    if (Math.hypot(cx - outpostX, cy - outpostY) < 6) continue;
    const r = rng.int(2, 5);
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (Math.hypot(x - cx, y - cy) <= r + rng.next() * 0.8) {
          if (tiles[idx(x, y, w)] === 'grass') tiles[idx(x, y, w)] = 'forest';
        }
      }
    }
  }

  // Rock patches
  for (let i = 0; i < 8; i++) {
    const cx = rng.int(2, w - 3);
    const cy = rng.int(2, h - 3);
    if (Math.hypot(cx - outpostX, cy - outpostY) < 5) continue;
    const r = rng.int(1, 3);
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (Math.hypot(x - cx, y - cy) <= r) {
          const t = tiles[idx(x, y, w)];
          if (t === 'grass' || t === 'forest') tiles[idx(x, y, w)] = 'rock';
        }
      }
    }
  }

  // Water along bottom edge
  for (let x = 0; x < w; x++) {
    for (let y = h - 3; y < h; y++) {
      if (rng.chance(0.7 + (y - (h - 3)) * 0.15)) {
        tiles[idx(x, y, w)] = 'water';
      }
    }
  }

  // Paths from outpost
  const pathTargets = [
    { x: outpostX - 10, y: outpostY - 6 },
    { x: outpostX + 12, y: outpostY - 4 },
    { x: outpostX + 4, y: outpostY + 10 },
  ];
  for (const t of pathTargets) {
    carvePath(tiles, w, h, outpostX, outpostY, t.x, t.y, rng);
  }

  // Ruins
  const ruins: RuinSite[] = [];
  const ruinSpots = [
    { x: outpostX - 9, y: outpostY - 7, label: 'Collapsed Watchtower' },
    { x: outpostX + 11, y: outpostY - 5, label: 'Burned Storehouse' },
    { x: outpostX + 6, y: outpostY + 9, label: 'Old Chapel Steps' },
    { x: outpostX - 6, y: outpostY + 5, label: 'Crumbled Gate' },
  ];

  let ri = 0;
  for (const spot of ruinSpots) {
    const x = Math.max(1, Math.min(w - 2, spot.x + rng.int(-1, 1)));
    const y = Math.max(1, Math.min(h - 2, spot.y + rng.int(-1, 1)));
    tiles[idx(x, y, w)] = 'ruin';
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx > 0 && ny > 0 && nx < w && ny < h) {
        const t = tiles[idx(nx, ny, w)];
        if (t === 'grass' || t === 'dirt') tiles[idx(nx, ny, w)] = 'ruin';
      }
    }
    ruins.push({
      id: `ruin_${ri++}`,
      x,
      y,
      label: spot.label,
      looted: false,
      loot: {
        food: rng.int(0, 3),
        wood: rng.int(1, 4),
        stone: rng.int(0, 3),
        tools: rng.chance(0.4) ? 1 : 0,
      },
    });
  }

  // Ensure outpost tiles
  tiles[idx(outpostX, outpostY, w)] = 'camp';

  return {
    map: { width: w, height: h, tiles, outpostX, outpostY },
    ruins,
  };
}

function carvePath(
  tiles: TerrainType[],
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rng: Rng,
): void {
  let x = x0;
  let y = y0;
  let guard = 0;
  while ((x !== x1 || y !== y1) && guard++ < 200) {
    const i = idx(x, y, w);
    if (tiles[i] !== 'water' && tiles[i] !== 'camp') {
      tiles[i] = 'path';
    }
    if (rng.chance(0.55) && x !== x1) x += Math.sign(x1 - x);
    else if (y !== y1) y += Math.sign(y1 - y);
    else x += Math.sign(x1 - x);
    x = Math.max(0, Math.min(w - 1, x));
    y = Math.max(0, Math.min(h - 1, y));
  }
}

export function getTerrain(map: WorldMap, x: number, y: number): TerrainType {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return 'water';
  return map.tiles[y * map.width + x]!;
}

export function isBuildable(map: WorldMap, x: number, y: number): boolean {
  const t = getTerrain(map, x, y);
  return t === 'grass' || t === 'dirt' || t === 'path' || t === 'camp' || t === 'ruin';
}
