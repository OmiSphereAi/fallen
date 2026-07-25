import type { ResourceBag } from '../core/types';

export const SAVE_VERSION = 1;
export const TILE_SIZE = 16;
export const MAP_W = 48;
export const MAP_H = 36;

/** In-game hours per real second at 1× speed */
export const HOURS_PER_REAL_SECOND = 0.35;

/** Food eaten per person per hour */
export const FOOD_PER_HOUR = 0.045;

/** Hunger increases when unfed (0–100) */
export const HUNGER_RATE = 4.5;
export const HUNGER_RECOVERY = 12;

/** Night ambient hunger multiplier when no hearth */
export const NIGHT_HUNGER_MULT = 1.35;

export const BASE_STORAGE = 30;
export const BASE_HOUSING = 1;

export const STARTER_RESOURCES: ResourceBag = {
  food: 8,
  wood: 6,
  stone: 2,
  tools: 1,
};

export const SKILL_LABELS: Record<string, string> = {
  laborer: 'Laborer',
  forager: 'Forager',
  woodsman: 'Woodsman',
  scout: 'Scout',
  hunter: 'Hunter',
  carpenter: 'Carpenter',
  crafter: 'Crafter',
  stonemason: 'Stonemason',
  healer: 'Healer',
  scholar: 'Scholar',
  farmer: 'Farmer',
};

export const RESOURCE_LABELS: Record<string, string> = {
  food: 'Food',
  wood: 'Wood',
  stone: 'Stone',
  tools: 'Tools',
};
