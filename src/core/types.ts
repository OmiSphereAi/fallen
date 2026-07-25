/** Shared domain types for Fallen Realms simulation. */

export type ResourceId = 'food' | 'wood' | 'stone' | 'tools';

export type SkillId =
  | 'laborer'
  | 'forager'
  | 'woodsman'
  | 'scout'
  | 'hunter'
  | 'carpenter'
  | 'crafter'
  | 'stonemason'
  | 'healer'
  | 'scholar'
  | 'farmer';

export type BuildingCategory = 'core' | 'housing' | 'extract' | 'process' | 'storage';

export type TerrainType =
  | 'grass'
  | 'dirt'
  | 'forest'
  | 'rock'
  | 'water'
  | 'ruin'
  | 'path'
  | 'camp';

export type GameSpeed = 0 | 1 | 2 | 4;

export type UiMode =
  | 'select'
  | 'build'
  | 'assign'
  | 'signal'
  | 'recruit';

export interface ResourceBag {
  food: number;
  wood: number;
  stone: number;
  tools: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface CharacterDef {
  id: string;
  name: string;
  skill: SkillId;
  secondary: SkillId;
  traits: string[];
  backstory: string;
  ambition: string;
  trauma: string;
  color: string;
}

export interface BuildingDef {
  id: string;
  label: string;
  description: string;
  cost: Partial<ResourceBag>;
  requiresSpecialist?: SkillId | '';
  preferredSkills: SkillId[];
  housing: number;
  storage: number;
  produces: ResourceId | '';
  produceRate: number;
  consumeInput: Partial<ResourceBag>;
  color: string;
  size: number;
  category: BuildingCategory;
  buildSeconds: number;
}

export interface SignalDef {
  id: string;
  label: string;
  description: string;
  cost: Partial<ResourceBag>;
  biasSkills: SkillId[];
  recruitChance: number;
  threatChance: number;
  hoursActive: number;
  color: string;
}

export interface Character {
  id: string;
  name: string;
  skill: SkillId;
  secondary: SkillId;
  traits: string[];
  backstory: string;
  ambition: string;
  trauma: string;
  color: string;
  /** Tile position */
  x: number;
  y: number;
  hunger: number;
  health: number;
  loyalty: number;
  ageYears: number;
  assignedBuildingId: string | null;
  isPlayer: boolean;
  alive: boolean;
  daysServed: number;
}

export interface Building {
  id: string;
  defId: string;
  x: number;
  y: number;
  complete: boolean;
  progress: number;
  workerIds: string[];
  maxWorkers: number;
}

export interface ActiveSignal {
  id: string;
  defId: string;
  x: number;
  y: number;
  hoursRemaining: number;
  resolved: boolean;
}

export interface RecruitOffer {
  id: string;
  character: CharacterDef;
  fromSignalId: string;
  hoursRemaining: number;
}

export interface RuinSite {
  id: string;
  x: number;
  y: number;
  label: string;
  looted: boolean;
  loot: Partial<ResourceBag>;
}

export interface WorldMap {
  width: number;
  height: number;
  tiles: TerrainType[];
  outpostX: number;
  outpostY: number;
}

export interface GameTime {
  /** Absolute in-game hours since start */
  totalHours: number;
  day: number;
  hour: number;
  /** 0–1, 0 = midnight, 0.5 = noon */
  dayPhase: number;
  isNight: boolean;
  isDusk: boolean;
  isDawn: boolean;
}

export interface LogEntry {
  id: string;
  hour: number;
  text: string;
  kind: 'info' | 'warn' | 'good' | 'bad' | 'story';
}

export interface Objectives {
  firstNightSurvived: boolean;
  firstRecruit: boolean;
  hearthBuilt: boolean;
  productionRunning: boolean;
  population: number;
}

export interface WorldState {
  version: number;
  seed: number;
  map: WorldMap;
  resources: ResourceBag;
  storageCap: number;
  characters: Character[];
  buildings: Building[];
  signals: ActiveSignal[];
  recruitOffers: RecruitOffer[];
  ruins: RuinSite[];
  time: GameTime;
  log: LogEntry[];
  objectives: Objectives;
  housingCap: number;
  selectedCharacterId: string | null;
  selectedBuildingId: string | null;
  gameOver: boolean;
  gameOverReason: string | null;
  victoryTiny: boolean;
}

export interface SaveMeta {
  id: string;
  name: string;
  savedAt: string;
  day: number;
  population: number;
}
