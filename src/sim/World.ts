import type {
  Building,
  Character,
  CharacterDef,
  GameSpeed,
  GameTime,
  LogEntry,
  RecruitOffer,
  ResourceBag,
  WorldState,
} from '../core/types';
import { Rng } from '../core/rng';
import { bus, EV } from '../core/events';
import { BUILDINGS } from '../data/buildings';
import { RECRUIT_POOL } from '../data/recruits';
import { SIGNALS } from '../data/signals';
import {
  BASE_HOUSING,
  BASE_STORAGE,
  FOOD_PER_HOUR,
  HOURS_PER_REAL_SECOND,
  HUNGER_RATE,
  HUNGER_RECOVERY,
  NIGHT_HUNGER_MULT,
  SAVE_VERSION,
  STARTER_RESOURCES,
} from '../data/constants';
import { generateMap, getTerrain, isBuildable } from './mapGen';

let idSeq = 1;
function uid(prefix: string): string {
  return `${prefix}_${idSeq++}_${Math.floor(Math.random() * 1e6)}`;
}

function makeTime(totalHours: number): GameTime {
  const day = Math.floor(totalHours / 24) + 1;
  const hour = totalHours % 24;
  const dayPhase = hour / 24;
  const isNight = hour < 6 || hour >= 20;
  const isDusk = hour >= 18 && hour < 20;
  const isDawn = hour >= 5 && hour < 7;
  return { totalHours, day, hour, dayPhase, isNight, isDusk, isDawn };
}

/**
 * Client-side world simulation.
 * Separated from rendering — can tick headlessly for tests or background catch-up.
 */
export class World {
  state: WorldState;
  rng: Rng;
  speed: GameSpeed = 1;
  buildModeDefId: string | null = null;
  signalModeDefId: string | null = null;
  assignCharacterId: string | null = null;

  private usedRecruitIds = new Set<string>();
  private lastNightFlag = false;
  private lastDayFlag = true;
  private hourAccumulator = 0;

  constructor(seed = Date.now() % 1e9) {
    this.rng = new Rng(seed);
    this.state = this.createNewWorld(seed);
  }

  createNewWorld(seed: number): WorldState {
    this.rng.reseed(seed);
    idSeq = 1;
    this.usedRecruitIds.clear();
    this.hourAccumulator = 0;

    const { map, ruins } = generateMap(this.rng);
    // Start at dusk of day 1 — golden hour over ruins
    const startHours = 18.5;

    const player: Character = {
      id: uid('char'),
      name: 'You',
      skill: 'laborer',
      secondary: 'forager',
      traits: ['determined', 'scarred'],
      backstory: 'Last living soul of a fallen house. The outpost still remembers your name.',
      ambition: 'Raise a fire that never dies.',
      trauma: 'Everyone else is ash and memory.',
      color: '#e8c47a',
      x: map.outpostX,
      y: map.outpostY,
      hunger: 15,
      health: 100,
      loyalty: 100,
      ageYears: 28,
      assignedBuildingId: null,
      isPlayer: true,
      alive: true,
      daysServed: 0,
    };

    const state: WorldState = {
      version: SAVE_VERSION,
      seed,
      map,
      resources: { ...STARTER_RESOURCES },
      storageCap: BASE_STORAGE,
      characters: [player],
      buildings: [],
      signals: [],
      recruitOffers: [],
      ruins,
      time: makeTime(startHours),
      log: [],
      objectives: {
        firstNightSurvived: false,
        firstRecruit: false,
        hearthBuilt: false,
        productionRunning: false,
        population: 1,
      },
      housingCap: BASE_HOUSING,
      selectedCharacterId: player.id,
      selectedBuildingId: null,
      gameOver: false,
      gameOverReason: null,
      victoryTiny: false,
    };

    this.pushLog(
      state,
      'Dusk settles over the ruined outpost. You are alone. Food is scarce. Light a signal if you dare.',
      'story',
    );
    this.pushLog(state, 'Tip: Gather scraps from ruins. Build a Forage Camp. Raise a Smoke Column.', 'info');
    return state;
  }

  reset(seed?: number): void {
    const s = seed ?? (Date.now() % 1e9);
    this.state = this.createNewWorld(s);
    this.speed = 1;
    this.buildModeDefId = null;
    this.signalModeDefId = null;
    this.assignCharacterId = null;
    bus.emit(EV.UI_REFRESH, null);
  }

  /** Serialize full world for save */
  toJSON(): WorldState {
    return structuredClone(this.state);
  }

  loadJSON(data: WorldState): void {
    if (!data || data.version == null) throw new Error('Invalid save data');
    this.state = structuredClone(data);
    this.rng.reseed(this.state.seed + Math.floor(this.state.time.totalHours * 1000));
    this.usedRecruitIds = new Set(
      this.state.characters.filter((c) => !c.isPlayer).map((c) => c.id.split('_')[0] ?? c.name),
    );
    // Track recruit def ids by name match
    for (const c of this.state.characters) {
      const def = RECRUIT_POOL.find((r) => r.name === c.name);
      if (def) this.usedRecruitIds.add(def.id);
    }
    this.buildModeDefId = null;
    this.signalModeDefId = null;
    this.assignCharacterId = null;
    this.hourAccumulator = 0;
    bus.emit(EV.LOAD_DONE, null);
    bus.emit(EV.UI_REFRESH, null);
  }

  // ─── Simulation tick ───────────────────────────────────────────

  /**
   * Advance simulation by real seconds, scaled by game speed.
   * Simulation is independent of frame rate.
   */
  tick(dtSeconds: number): void {
    if (this.state.gameOver || this.speed === 0) return;

    const hours = dtSeconds * HOURS_PER_REAL_SECOND * this.speed;
    this.hourAccumulator += hours;

    // Sub-step in ~0.1 hour chunks for stability
    const step = 0.1;
    while (this.hourAccumulator >= step) {
      this.simStep(step);
      this.hourAccumulator -= step;
    }
  }

  private simStep(hours: number): void {
    const s = this.state;
    const prevHour = s.time.hour;
    const totalHours = s.time.totalHours + hours;
    s.time = makeTime(totalHours);

    // Day / night transitions
    if (s.time.isNight && !this.lastNightFlag) {
      this.lastNightFlag = true;
      this.lastDayFlag = false;
      this.pushLog(s, 'Night falls. Hunger bites harder without a proper hearth.', 'warn');
      bus.emit(EV.NIGHT_FALLS, null);
    }
    if (!s.time.isNight && !this.lastDayFlag) {
      this.lastDayFlag = true;
      this.lastNightFlag = false;
      if (s.time.day > 1 && !s.objectives.firstNightSurvived) {
        s.objectives.firstNightSurvived = true;
        this.pushLog(s, 'You survived the first night. The ruins still stand.', 'good');
      }
      this.pushLog(s, `Dawn of day ${s.time.day}.`, 'info');
      bus.emit(EV.DAY_BREAKS, null);
      // Age days served
      for (const c of s.characters) {
        if (c.alive) c.daysServed += 1;
      }
    }

    this.tickSignals(hours);
    this.tickRecruitOffers(hours);
    this.tickConstruction(hours);
    this.tickProduction(hours);
    this.tickSurvival(hours);
    this.recomputeCaps();
    this.checkObjectives();
    this.checkGameOver();

    // Periodic UI refresh on hour boundaries
    if (Math.floor(prevHour) !== Math.floor(s.time.hour)) {
      bus.emit(EV.UI_REFRESH, null);
    }
  }

  private recomputeCaps(): void {
    const s = this.state;
    let storage = BASE_STORAGE;
    let housing = BASE_HOUSING;
    for (const b of s.buildings) {
      if (!b.complete) continue;
      const def = BUILDINGS[b.defId];
      if (!def) continue;
      storage += def.storage;
      housing += def.housing;
    }
    // Hearth counts as moral "home" but lean-tos provide housing
    s.storageCap = storage;
    s.housingCap = housing;
    s.objectives.population = s.characters.filter((c) => c.alive).length;
  }

  private tickSurvival(hours: number): void {
    const s = this.state;
    const living = s.characters.filter((c) => c.alive);
    if (living.length === 0) return;

    const hasHearth = s.buildings.some((b) => b.complete && b.defId === 'hearth');
    const nightMult = s.time.isNight && !hasHearth ? NIGHT_HUNGER_MULT : 1;
    const foodNeed = living.length * FOOD_PER_HOUR * hours * nightMult;

    let foodAvailable = s.resources.food;
    const fedRatio = foodAvailable >= foodNeed ? 1 : foodAvailable / Math.max(foodNeed, 0.001);
    s.resources.food = Math.max(0, foodAvailable - foodNeed * fedRatio);

    for (const c of living) {
      if (fedRatio >= 0.95) {
        c.hunger = Math.max(0, c.hunger - HUNGER_RECOVERY * hours);
        if (c.health < 100 && c.hunger < 30) {
          c.health = Math.min(100, c.health + 2 * hours);
        }
      } else {
        const starve = HUNGER_RATE * hours * (1.2 - fedRatio) * nightMult;
        c.hunger = Math.min(100, c.hunger + starve);
        if (c.hunger > 70) {
          c.health -= (c.hunger - 70) * 0.15 * hours;
        }
        if (c.hunger > 90) {
          c.health -= 4 * hours;
        }
      }

      if (c.health <= 0) {
        c.alive = false;
        c.health = 0;
        this.pushLog(s, `${c.name} has died of starvation and exhaustion.`, 'bad');
        bus.emit(EV.CHARACTER_DIED, c);
        // Unassign
        for (const b of s.buildings) {
          b.workerIds = b.workerIds.filter((id) => id !== c.id);
        }
      }
    }
  }

  private tickProduction(hours: number): void {
    const s = this.state;
    let anyProduction = false;

    for (const b of s.buildings) {
      if (!b.complete) continue;
      const def = BUILDINGS[b.defId];
      if (!def || !def.produces || def.produceRate <= 0) continue;
      if (b.workerIds.length === 0) continue;

      // Skill bonus
      let skillMult = 0.55; // unskilled baseline if somehow assigned wrong
      for (const wid of b.workerIds) {
        const c = s.characters.find((ch) => ch.id === wid && ch.alive);
        if (!c) continue;
        if (def.preferredSkills.includes(c.skill)) skillMult = Math.max(skillMult, 1.25);
        else if (def.preferredSkills.includes(c.secondary)) skillMult = Math.max(skillMult, 1.0);
        else skillMult = Math.max(skillMult, 0.7);
      }

      // Specialist gate for workshop etc.
      if (def.requiresSpecialist) {
        const hasSpec = b.workerIds.some((wid) => {
          const c = s.characters.find((ch) => ch.id === wid && ch.alive);
          return c && (c.skill === def.requiresSpecialist || c.secondary === def.requiresSpecialist);
        });
        if (!hasSpec) continue;
      }

      // Terrain bonus
      let terrainMult = 1;
      const terrain = getTerrain(s.map, b.x, b.y);
      if (def.produces === 'wood' && terrain === 'forest') terrainMult = 1.3;
      if (def.produces === 'stone' && terrain === 'rock') terrainMult = 1.35;
      if (def.produces === 'food' && (terrain === 'grass' || terrain === 'dirt')) terrainMult = 1.1;

      // Night penalty for outdoor extract
      const nightMult = s.time.isNight && def.category === 'extract' ? 0.55 : 1;

      const workers = Math.min(b.workerIds.length, b.maxWorkers);
      let amount = def.produceRate * hours * skillMult * terrainMult * nightMult * workers;

      // Consume inputs
      if (def.consumeInput) {
        for (const [res, perHour] of Object.entries(def.consumeInput)) {
          const need = (perHour ?? 0) * hours * workers;
          const have = s.resources[res as keyof ResourceBag] ?? 0;
          if (have < need) {
            amount *= have / Math.max(need, 0.001);
            s.resources[res as keyof ResourceBag] = 0;
          } else {
            s.resources[res as keyof ResourceBag] = have - need;
          }
        }
      }

      const key = def.produces as keyof ResourceBag;
      const room = s.storageCap - this.totalStored();
      if (room <= 0) continue;
      const add = Math.min(amount, room);
      s.resources[key] = (s.resources[key] ?? 0) + add;
      if (add > 0) anyProduction = true;
    }

    if (anyProduction) s.objectives.productionRunning = true;

    // Soft cap / clamp
    this.clampResources();
  }

  private totalStored(): number {
    const r = this.state.resources;
    return r.food + r.wood + r.stone + r.tools;
  }

  private clampResources(): void {
    const s = this.state;
    // Prefer keeping food if over cap — simple proportional clamp
    let total = this.totalStored();
    if (total <= s.storageCap) return;
    const scale = s.storageCap / total;
    s.resources.food *= scale;
    s.resources.wood *= scale;
    s.resources.stone *= scale;
    s.resources.tools *= scale;
  }

  private tickConstruction(hours: number): void {
    const s = this.state;
    for (const b of s.buildings) {
      if (b.complete) continue;
      const def = BUILDINGS[b.defId];
      if (!def) continue;

      // Auto-progress if workers OR player nearby building alone
      let rate = 0.15; // passive trickle so solo player can finish
      for (const wid of b.workerIds) {
        const c = s.characters.find((ch) => ch.id === wid && ch.alive);
        if (!c) continue;
        rate += 0.35;
        if (c.skill === 'carpenter' || c.secondary === 'carpenter') rate += 0.2;
        if (c.skill === 'laborer' || c.secondary === 'laborer') rate += 0.1;
      }
      // Player always contributes a bit to incomplete builds near camp
      const player = s.characters.find((c) => c.isPlayer && c.alive);
      if (player && b.workerIds.length === 0) {
        rate += 0.4;
      }

      const need = def.buildSeconds;
      b.progress += (rate * hours * 3.6) / need; // scale to feel responsive
      if (b.progress >= 1) {
        b.progress = 1;
        b.complete = true;
        this.pushLog(s, `${def.label} completed.`, 'good');
        if (b.defId === 'hearth') {
          s.objectives.hearthBuilt = true;
          this.pushLog(s, 'The hearth is lit. The outpost feels like a home again.', 'story');
        }
        bus.emit(EV.BUILDING_COMPLETE, b);
        this.recomputeCaps();
      }
    }
  }

  private tickSignals(hours: number): void {
    const s = this.state;
    for (const sig of s.signals) {
      if (sig.resolved) continue;
      sig.hoursRemaining -= hours;
      if (sig.hoursRemaining > 0) continue;

      sig.resolved = true;
      const def = SIGNALS[sig.defId];
      if (!def) continue;

      // Threat: lose some food/wood
      if (this.rng.chance(def.threatChance)) {
        const loss = this.rng.int(1, 3);
        s.resources.food = Math.max(0, s.resources.food - loss);
        this.pushLog(
          s,
          `Raiders sniffed the ${def.label.toLowerCase()}. Lost ${loss} food. The dark has eyes.`,
          'bad',
        );
      }

      if (this.rng.chance(def.recruitChance)) {
        const offer = this.createRecruitOffer(sig.id, def.biasSkills);
        if (offer) {
          s.recruitOffers.push(offer);
          this.pushLog(
            s,
            `A figure approaches from the road: ${offer.character.name}, a ${offer.character.skill}.`,
            'story',
          );
          bus.emit(EV.RECRUIT_OFFER, offer);
        } else {
          this.pushLog(s, 'The signal fades. No one else is left on the road… for now.', 'info');
        }
      } else {
        this.pushLog(s, `The ${def.label.toLowerCase()} dies out. Only wind answers.`, 'info');
      }
    }
    // Prune old resolved
    s.signals = s.signals.filter((sg) => !sg.resolved || sg.hoursRemaining > -2);
  }

  private tickRecruitOffers(hours: number): void {
    const s = this.state;
    for (const o of s.recruitOffers) {
      o.hoursRemaining -= hours;
    }
    const expired = s.recruitOffers.filter((o) => o.hoursRemaining <= 0);
    for (const o of expired) {
      this.pushLog(s, `${o.character.name} moves on. The road does not wait.`, 'warn');
    }
    s.recruitOffers = s.recruitOffers.filter((o) => o.hoursRemaining > 0);
  }

  private createRecruitOffer(fromSignalId: string, biasSkills: string[]): RecruitOffer | null {
    const available = RECRUIT_POOL.filter((r) => !this.usedRecruitIds.has(r.id));
    if (available.length === 0) return null;

    const biased = available.filter((r) => biasSkills.includes(r.skill) || biasSkills.includes(r.secondary));
    const pool = biased.length > 0 && this.rng.chance(0.75) ? biased : available;
    const def = this.rng.pick(pool);

    return {
      id: uid('offer'),
      character: def,
      fromSignalId,
      hoursRemaining: 18,
    };
  }

  private checkObjectives(): void {
    const s = this.state;
    s.objectives.population = s.characters.filter((c) => c.alive).length;
    if (
      s.objectives.firstNightSurvived &&
      s.objectives.firstRecruit &&
      s.objectives.hearthBuilt &&
      s.objectives.productionRunning &&
      s.objectives.population >= 3 &&
      !s.victoryTiny
    ) {
      s.victoryTiny = true;
      this.pushLog(
        s,
        'A tiny settlement lives. Phase 1 complete — the long road of empire begins.',
        'good',
      );
    }
  }

  private checkGameOver(): void {
    const s = this.state;
    const player = s.characters.find((c) => c.isPlayer);
    if (player && !player.alive) {
      s.gameOver = true;
      s.gameOverReason = 'You have fallen. The outpost returns to silence.';
      this.speed = 0;
      bus.emit(EV.GAME_OVER, s.gameOverReason);
    }
  }

  // ─── Player actions ────────────────────────────────────────────

  canAfford(cost: Partial<ResourceBag>): boolean {
    const r = this.state.resources;
    for (const [k, v] of Object.entries(cost)) {
      if ((r[k as keyof ResourceBag] ?? 0) < (v ?? 0)) return false;
    }
    return true;
  }

  private pay(cost: Partial<ResourceBag>): void {
    for (const [k, v] of Object.entries(cost)) {
      const key = k as keyof ResourceBag;
      this.state.resources[key] = Math.max(0, this.state.resources[key] - (v ?? 0));
    }
  }

  tryPlaceBuilding(defId: string, tx: number, ty: number): boolean {
    const def = BUILDINGS[defId];
    if (!def) return false;
    const s = this.state;
    if (!isBuildable(s.map, tx, ty)) {
      this.pushLog(s, 'Cannot build there.', 'warn');
      return false;
    }
    if (s.buildings.some((b) => b.x === tx && b.y === ty)) {
      this.pushLog(s, 'Something already stands there.', 'warn');
      return false;
    }
    if (!this.canAfford(def.cost)) {
      this.pushLog(s, `Not enough resources for ${def.label}.`, 'warn');
      return false;
    }

    this.pay(def.cost);
    const building: Building = {
      id: uid('bld'),
      defId,
      x: tx,
      y: ty,
      complete: false,
      progress: 0,
      workerIds: [],
      maxWorkers: def.category === 'extract' || def.category === 'process' ? 2 : 1,
    };
    s.buildings.push(building);
    this.pushLog(s, `Began construction: ${def.label}.`, 'info');
    this.buildModeDefId = null;
    bus.emit(EV.UI_REFRESH, null);
    return true;
  }

  tryRaiseSignal(defId: string): boolean {
    const def = SIGNALS[defId];
    if (!def) return false;
    const s = this.state;
    if (s.signals.some((sg) => !sg.resolved)) {
      this.pushLog(s, 'A signal is already active.', 'warn');
      return false;
    }
    if (!this.canAfford(def.cost)) {
      this.pushLog(s, `Not enough resources for ${def.label}.`, 'warn');
      return false;
    }
    this.pay(def.cost);
    s.signals.push({
      id: uid('sig'),
      defId,
      x: s.map.outpostX,
      y: s.map.outpostY - 1,
      hoursRemaining: def.hoursActive,
      resolved: false,
    });
    this.pushLog(s, `Raised ${def.label}. The horizon may answer.`, 'story');
    this.signalModeDefId = null;
    bus.emit(EV.UI_REFRESH, null);
    return true;
  }

  acceptRecruit(offerId: string): boolean {
    const s = this.state;
    const offer = s.recruitOffers.find((o) => o.id === offerId);
    if (!offer) return false;

    const living = s.characters.filter((c) => c.alive).length;
    if (living >= s.housingCap) {
      this.pushLog(s, 'No shelter. Build a Lean-to before welcoming another soul.', 'warn');
      return false;
    }

    // Soft skill gate: specialist buildings need matching skill later;
    // recruitment itself is open but housing-gated.
    const def = offer.character;
    this.usedRecruitIds.add(def.id);

    const c = this.spawnCharacter(def, s.map.outpostX + this.rng.int(-1, 1), s.map.outpostY + this.rng.int(-1, 1));
    s.characters.push(c);
    s.recruitOffers = s.recruitOffers.filter((o) => o.id !== offerId);
    s.objectives.firstRecruit = true;
    s.objectives.population = s.characters.filter((ch) => ch.alive).length;

    this.pushLog(
      s,
      `${c.name} joins the band. "${c.ambition}" They are a ${c.skill}.`,
      'good',
    );
    bus.emit(EV.UI_REFRESH, null);
    return true;
  }

  dismissRecruit(offerId: string): void {
    const s = this.state;
    const offer = s.recruitOffers.find((o) => o.id === offerId);
    if (!offer) return;
    s.recruitOffers = s.recruitOffers.filter((o) => o.id !== offerId);
    this.pushLog(s, `You turn ${offer.character.name} away. The road claims them.`, 'warn');
    bus.emit(EV.UI_REFRESH, null);
  }

  private spawnCharacter(def: CharacterDef, x: number, y: number): Character {
    return {
      id: uid(def.id),
      name: def.name,
      skill: def.skill,
      secondary: def.secondary,
      traits: [...def.traits],
      backstory: def.backstory,
      ambition: def.ambition,
      trauma: def.trauma,
      color: def.color,
      x,
      y,
      hunger: 20,
      health: 100,
      loyalty: 70,
      ageYears: 20 + this.rng.int(0, 25),
      assignedBuildingId: null,
      isPlayer: false,
      alive: true,
      daysServed: 0,
    };
  }

  assignWorker(characterId: string, buildingId: string | null): boolean {
    const s = this.state;
    const c = s.characters.find((ch) => ch.id === characterId && ch.alive);
    if (!c) return false;

    // Clear previous
    if (c.assignedBuildingId) {
      const prev = s.buildings.find((b) => b.id === c.assignedBuildingId);
      if (prev) prev.workerIds = prev.workerIds.filter((id) => id !== c.id);
      c.assignedBuildingId = null;
    }

    if (!buildingId) {
      this.pushLog(s, `${c.name} is idle.`, 'info');
      bus.emit(EV.UI_REFRESH, null);
      return true;
    }

    const b = s.buildings.find((bld) => bld.id === buildingId);
    if (!b) return false;
    if (b.workerIds.length >= b.maxWorkers) {
      this.pushLog(s, 'That workplace is full.', 'warn');
      return false;
    }

    const def = BUILDINGS[b.defId];
    if (def?.requiresSpecialist && b.complete) {
      const ok =
        c.skill === def.requiresSpecialist || c.secondary === def.requiresSpecialist;
      if (!ok && b.workerIds.length === 0) {
        this.pushLog(
          s,
          `${def.label} needs a ${def.requiresSpecialist}. ${c.name} can help build, but not run it alone.`,
          'warn',
        );
      }
    }

    b.workerIds.push(c.id);
    c.assignedBuildingId = b.id;
    // Move near workplace
    c.x = b.x;
    c.y = b.y + 1;
    this.pushLog(s, `${c.name} assigned to ${def?.label ?? 'building'}.`, 'info');
    this.assignCharacterId = null;
    bus.emit(EV.UI_REFRESH, null);
    return true;
  }

  lootRuin(ruinId: string): boolean {
    const s = this.state;
    const ruin = s.ruins.find((r) => r.id === ruinId);
    if (!ruin || ruin.looted) return false;

    // Must have someone "near" — for Phase 1, allow if selected or any living person
    ruin.looted = true;
    const gained: string[] = [];
    for (const [k, v] of Object.entries(ruin.loot)) {
      if (!v) continue;
      const key = k as keyof ResourceBag;
      s.resources[key] = (s.resources[key] ?? 0) + v;
      gained.push(`${v} ${k}`);
    }
    this.clampResources();
    this.pushLog(
      s,
      gained.length
        ? `Scavenged ${ruin.label}: ${gained.join(', ')}.`
        : `${ruin.label} is empty.`,
      gained.length ? 'good' : 'info',
    );
    bus.emit(EV.UI_REFRESH, null);
    return true;
  }

  selectAtTile(tx: number, ty: number): void {
    const s = this.state;

    if (this.buildModeDefId) {
      this.tryPlaceBuilding(this.buildModeDefId, tx, ty);
      return;
    }

    // Assign mode: click building
    if (this.assignCharacterId) {
      const b = s.buildings.find((bld) => bld.x === tx && bld.y === ty);
      if (b) {
        this.assignWorker(this.assignCharacterId, b.id);
        return;
      }
    }

    const char = s.characters.find((c) => c.alive && c.x === tx && c.y === ty);
    if (char) {
      s.selectedCharacterId = char.id;
      s.selectedBuildingId = null;
      bus.emit(EV.UI_REFRESH, null);
      return;
    }

    const bld = s.buildings.find((b) => b.x === tx && b.y === ty);
    if (bld) {
      s.selectedBuildingId = bld.id;
      s.selectedCharacterId = null;
      bus.emit(EV.UI_REFRESH, null);
      return;
    }

    const ruin = s.ruins.find((r) => r.x === tx && r.y === ty && !r.looted);
    if (ruin) {
      this.lootRuin(ruin.id);
      return;
    }

    s.selectedCharacterId = null;
    s.selectedBuildingId = null;
    bus.emit(EV.UI_REFRESH, null);
  }

  setSpeed(speed: GameSpeed): void {
    if (this.state.gameOver && speed !== 0) return;
    this.speed = speed;
    bus.emit(EV.UI_REFRESH, null);
  }

  pushLog(state: WorldState, text: string, kind: LogEntry['kind']): void {
    state.log.unshift({
      id: uid('log'),
      hour: state.time.totalHours,
      text,
      kind,
    });
    if (state.log.length > 80) state.log.length = 80;
    bus.emit(EV.LOG, state.log[0]);
  }

  /** Manual gather action for the player — scavenge nearby tile */
  scavenge(): void {
    const s = this.state;
    const player = s.characters.find((c) => c.isPlayer && c.alive);
    if (!player) return;

    const terrain = getTerrain(s.map, player.x, player.y);
    let msg = 'You find nothing of use.';
    if (terrain === 'forest') {
      s.resources.wood += 1;
      msg = 'You haul a branch of timber (+1 wood).';
    } else if (terrain === 'rock') {
      s.resources.stone += 1;
      msg = 'You pry loose a stone (+1 stone).';
    } else if (terrain === 'grass' || terrain === 'dirt' || terrain === 'path') {
      if (this.rng.chance(0.6)) {
        s.resources.food += 1;
        msg = 'Wild roots and berries (+1 food).';
      } else {
        msg = 'The ground is bare.';
      }
    } else if (terrain === 'ruin' || terrain === 'camp') {
      if (this.rng.chance(0.4)) {
        s.resources.wood += 1;
        msg = 'Scraps of timber from the ruin (+1 wood).';
      } else if (this.rng.chance(0.3)) {
        s.resources.food += 1;
        msg = 'A forgotten cache (+1 food).';
      }
    }
    this.clampResources();
    // Time cost
    this.simStep(0.4);
    this.pushLog(s, msg, msg.includes('+') ? 'good' : 'info');
    bus.emit(EV.UI_REFRESH, null);
  }

  movePlayer(dx: number, dy: number): void {
    const s = this.state;
    const player = s.characters.find((c) => c.isPlayer && c.alive);
    if (!player) return;
    const nx = player.x + dx;
    const ny = player.y + dy;
    const t = getTerrain(s.map, nx, ny);
    if (t === 'water') return;
    if (nx < 0 || ny < 0 || nx >= s.map.width || ny >= s.map.height) return;
    player.x = nx;
    player.y = ny;
    bus.emit(EV.UI_REFRESH, null);
  }
}
