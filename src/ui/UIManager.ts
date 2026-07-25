import type { World } from '../sim/World';
import { BUILDINGS, BUILD_ORDER } from '../data/buildings';
import { SIGNALS, SIGNAL_ORDER } from '../data/signals';
import { RESOURCE_LABELS, SKILL_LABELS } from '../data/constants';
import { bus, EV } from '../core/events';
import { saveService } from '../save/SaveService';
import type { GameSpeed, ResourceBag } from '../core/types';

/**
 * DOM-based UI overlay (HUD). Keeps heavy UI out of Pixi for accessibility and ease.
 */
export class UIManager {
  private root: HTMLElement;
  private world: World;
  private unsubs: Array<() => void> = [];

  constructor(root: HTMLElement, world: World) {
    this.root = root;
    this.world = world;
  }

  mount(): void {
    this.root.innerHTML = '';
    this.root.className = 'ui-root';

    this.root.innerHTML = `
      <div class="top-bar">
        <div class="brand">
          <span class="brand-title">Fallen Realms</span>
          <span class="brand-sub">Phase 1 · Vertical Slice</span>
        </div>
        <div class="resources" id="resources"></div>
        <div class="time-block" id="time-block"></div>
        <div class="speed-controls" id="speed-controls"></div>
      </div>

      <div class="left-panel">
        <div class="panel" id="objectives-panel"></div>
        <div class="panel" id="people-panel"></div>
        <div class="panel" id="selection-panel"></div>
      </div>

      <div class="right-panel">
        <div class="panel" id="build-panel"></div>
        <div class="panel" id="signal-panel"></div>
        <div class="panel" id="recruit-panel"></div>
      </div>

      <div class="bottom-bar">
        <div class="log" id="log"></div>
        <div class="actions">
          <button type="button" id="btn-scavenge" title="G">Scavenge (G)</button>
          <button type="button" id="btn-save">Save</button>
          <button type="button" id="btn-load">Load</button>
          <button type="button" id="btn-export">Export JSON</button>
          <label class="file-btn">Import<input type="file" id="import-file" accept="application/json,.json" hidden /></label>
          <button type="button" id="btn-new">New Game</button>
        </div>
      </div>

      <div class="help-hint">
        WASD move · Click select/build/loot · MMB/RMB pan · Wheel zoom · Space pause · 1/2/3 speed
      </div>

      <div id="modal-host"></div>
    `;

    this.bindButtons();
    this.unsubs.push(bus.on(EV.UI_REFRESH, () => this.render()));
    this.unsubs.push(bus.on(EV.LOG, () => this.renderLog()));
    this.unsubs.push(bus.on(EV.RECRUIT_OFFER, () => this.render()));
    this.unsubs.push(bus.on(EV.GAME_OVER, () => this.renderGameOver()));
    this.render();
  }

  destroy(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.root.innerHTML = '';
  }

  private bindButtons(): void {
    this.root.querySelector('#btn-scavenge')?.addEventListener('click', () => {
      this.world.scavenge();
      this.render();
    });
    this.root.querySelector('#btn-save')?.addEventListener('click', async () => {
      await saveService.quickSave(this.world.toJSON());
      this.world.pushLog(this.world.state, 'Game saved (IndexedDB quicksave).', 'info');
      this.render();
    });
    this.root.querySelector('#btn-load')?.addEventListener('click', async () => {
      const data = await saveService.quickLoad();
      if (!data) {
        this.world.pushLog(this.world.state, 'No quicksave found.', 'warn');
        this.render();
        return;
      }
      this.world.loadJSON(data);
      this.world.pushLog(this.world.state, 'Game loaded.', 'good');
      this.render();
      bus.emit(EV.UI_REFRESH, null);
    });
    this.root.querySelector('#btn-export')?.addEventListener('click', () => {
      saveService.downloadJson(this.world.toJSON());
      this.world.pushLog(this.world.state, 'Save exported as JSON.', 'info');
      this.render();
    });
    this.root.querySelector('#import-file')?.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const data = await saveService.fromFile(file);
        this.world.loadJSON(data);
        this.world.pushLog(this.world.state, `Imported save: ${file.name}`, 'good');
        this.render();
      } catch {
        this.world.pushLog(this.world.state, 'Failed to import save.', 'bad');
        this.render();
      }
      input.value = '';
    });
    this.root.querySelector('#btn-new')?.addEventListener('click', () => {
      if (confirm('Start a new game? Unsaved progress will be lost.')) {
        this.world.reset();
        this.render();
      }
    });
  }

  render(): void {
    this.renderResources();
    this.renderTime();
    this.renderSpeed();
    this.renderObjectives();
    this.renderPeople();
    this.renderSelection();
    this.renderBuild();
    this.renderSignals();
    this.renderRecruits();
    this.renderLog();
    if (this.world.state.gameOver) this.renderGameOver();
    if (this.world.state.victoryTiny) this.renderVictoryBanner();
  }

  private renderResources(): void {
    const el = this.root.querySelector('#resources');
    if (!el) return;
    const r = this.world.state.resources;
    const cap = this.world.state.storageCap;
    el.innerHTML = (Object.keys(RESOURCE_LABELS) as (keyof ResourceBag)[])
      .map(
        (k) =>
          `<div class="res" title="${RESOURCE_LABELS[k]}">
            <span class="res-label">${RESOURCE_LABELS[k]}</span>
            <span class="res-val">${fmt(r[k])}</span>
          </div>`,
      )
      .join('') + `<div class="res muted"><span class="res-label">Store</span><span class="res-val">${fmt(r.food + r.wood + r.stone + r.tools)}/${cap}</span></div>`;
  }

  private renderTime(): void {
    const el = this.root.querySelector('#time-block');
    if (!el) return;
    const t = this.world.state.time;
    const phase = t.isNight ? 'Night' : t.isDusk ? 'Dusk' : t.isDawn ? 'Dawn' : 'Day';
    const h = Math.floor(t.hour);
    const m = Math.floor((t.hour % 1) * 60);
    el.innerHTML = `<span class="day">Day ${t.day}</span>
      <span class="clock">${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</span>
      <span class="phase phase-${phase.toLowerCase()}">${phase}</span>`;
  }

  private renderSpeed(): void {
    const el = this.root.querySelector('#speed-controls');
    if (!el) return;
    const speeds: GameSpeed[] = [0, 1, 2, 4];
    const labels: Record<number, string> = { 0: '❚❚', 1: '▶', 2: '▶▶', 4: '▶▶▶' };
    el.innerHTML = speeds
      .map(
        (sp) =>
          `<button type="button" class="speed-btn ${this.world.speed === sp ? 'active' : ''}" data-speed="${sp}">${labels[sp]}</button>`,
      )
      .join('');
    el.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sp = Number((btn as HTMLElement).dataset.speed) as GameSpeed;
        this.world.setSpeed(sp);
        this.render();
      });
    });
  }

  private renderObjectives(): void {
    const el = this.root.querySelector('#objectives-panel');
    if (!el) return;
    const o = this.world.state.objectives;
    const items = [
      ['Survive first night', o.firstNightSurvived],
      ['Recruit a specialist', o.firstRecruit],
      ['Build a Hearth', o.hearthBuilt],
      ['Run production', o.productionRunning],
      ['Population ≥ 3', o.population >= 3],
    ] as const;
    el.innerHTML = `<h3>Objectives</h3><ul class="obj-list">${items
      .map(
        ([label, done]) =>
          `<li class="${done ? 'done' : ''}">${done ? '✓' : '○'} ${label}</li>`,
      )
      .join('')}</ul>
      <div class="meta">Housing ${this.world.state.characters.filter((c) => c.alive).length}/${this.world.state.housingCap}</div>`;
  }

  private renderPeople(): void {
    const el = this.root.querySelector('#people-panel');
    if (!el) return;
    const chars = this.world.state.characters.filter((c) => c.alive);
    el.innerHTML = `<h3>People (${chars.length})</h3><ul class="people-list">${chars
      .map((c) => {
        const job = c.assignedBuildingId
          ? BUILDINGS[this.world.state.buildings.find((b) => b.id === c.assignedBuildingId)?.defId ?? '']?.label ?? 'Work'
          : 'Idle';
        return `<li class="person ${this.world.state.selectedCharacterId === c.id ? 'selected' : ''}" data-id="${c.id}">
          <span class="dot" style="background:${c.color}"></span>
          <span class="pname">${c.name}${c.isPlayer ? ' (You)' : ''}</span>
          <span class="pskill">${SKILL_LABELS[c.skill] ?? c.skill}</span>
          <span class="pjob">${job}</span>
          <span class="phunger" title="Hunger">🍖${Math.round(c.hunger)}</span>
        </li>`;
      })
      .join('')}</ul>`;

    el.querySelectorAll('.person').forEach((node) => {
      node.addEventListener('click', () => {
        const id = (node as HTMLElement).dataset.id!;
        this.world.state.selectedCharacterId = id;
        this.world.state.selectedBuildingId = null;
        this.render();
      });
    });
  }

  private renderSelection(): void {
    const el = this.root.querySelector('#selection-panel');
    if (!el) return;
    const s = this.world.state;
    const c = s.characters.find((ch) => ch.id === s.selectedCharacterId);
    const b = s.buildings.find((bld) => bld.id === s.selectedBuildingId);

    if (c) {
      el.innerHTML = `<h3>${c.name}</h3>
        <p class="story">${c.backstory}</p>
        <p><strong>Skill:</strong> ${SKILL_LABELS[c.skill]} / ${SKILL_LABELS[c.secondary]}</p>
        <p><strong>Traits:</strong> ${c.traits.join(', ')}</p>
        <p><strong>Ambition:</strong> <em>${c.ambition}</em></p>
        <p><strong>Health:</strong> ${Math.round(c.health)} · <strong>Hunger:</strong> ${Math.round(c.hunger)} · <strong>Days:</strong> ${c.daysServed}</p>
        <div class="btn-row">
          <button type="button" id="btn-assign">Assign to building…</button>
          <button type="button" id="btn-unassign">Set idle</button>
        </div>`;
      el.querySelector('#btn-assign')?.addEventListener('click', () => {
        this.world.assignCharacterId = c.id;
        this.world.buildModeDefId = null;
        this.world.pushLog(s, `Click a building to assign ${c.name}.`, 'info');
        this.render();
      });
      el.querySelector('#btn-unassign')?.addEventListener('click', () => {
        this.world.assignWorker(c.id, null);
        this.render();
      });
      return;
    }

    if (b) {
      const def = BUILDINGS[b.defId];
      el.innerHTML = `<h3>${def?.label ?? b.defId}</h3>
        <p class="story">${def?.description ?? ''}</p>
        <p><strong>Status:</strong> ${b.complete ? 'Complete' : `Building ${Math.round(b.progress * 100)}%`}</p>
        <p><strong>Workers:</strong> ${b.workerIds.length}/${b.maxWorkers}</p>
        ${def?.produces ? `<p><strong>Produces:</strong> ${def.produces} (${def.produceRate}/h base)</p>` : ''}
        ${def?.requiresSpecialist ? `<p class="warn">Requires: ${def.requiresSpecialist}</p>` : ''}`;
      return;
    }

    el.innerHTML = `<h3>Selection</h3><p class="muted">Click a person, building, or unlooted ruin on the map.</p>
      <p class="muted">Ruins glitter with scavenged goods. Click them to loot.</p>`;
  }

  private renderBuild(): void {
    const el = this.root.querySelector('#build-panel');
    if (!el) return;
    el.innerHTML = `<h3>Build</h3><div class="build-grid">${BUILD_ORDER.map((id) => {
      const def = BUILDINGS[id]!;
      const afford = this.world.canAfford(def.cost);
      const active = this.world.buildModeDefId === id;
      const cost = formatCost(def.cost);
      return `<button type="button" class="build-btn ${active ? 'active' : ''} ${afford ? '' : 'disabled'}" data-id="${id}" title="${def.description}">
        <span class="blabel">${def.label}</span>
        <span class="bcost">${cost}</span>
      </button>`;
    }).join('')}</div>
    ${this.world.buildModeDefId ? `<p class="hint">Click the map to place. <button type="button" id="cancel-build">Cancel</button></p>` : ''}`;

    el.querySelectorAll('.build-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!;
        if (!this.world.canAfford(BUILDINGS[id]!.cost)) return;
        this.world.buildModeDefId = this.world.buildModeDefId === id ? null : id;
        this.world.signalModeDefId = null;
        this.world.assignCharacterId = null;
        this.render();
      });
    });
    el.querySelector('#cancel-build')?.addEventListener('click', () => {
      this.world.buildModeDefId = null;
      this.render();
    });
  }

  private renderSignals(): void {
    const el = this.root.querySelector('#signal-panel');
    if (!el) return;
    const active = this.world.state.signals.find((sg) => !sg.resolved);
    el.innerHTML = `<h3>Signals</h3>
      ${active ? `<p class="hint">Active: ${SIGNALS[active.defId]?.label} (${active.hoursRemaining.toFixed(1)}h left)</p>` : ''}
      <div class="build-grid">${SIGNAL_ORDER.map((id) => {
        const def = SIGNALS[id]!;
        const afford = this.world.canAfford(def.cost);
        return `<button type="button" class="build-btn ${afford && !active ? '' : 'disabled'}" data-id="${id}" title="${def.description}">
          <span class="blabel">${def.label}</span>
          <span class="bcost">${formatCost(def.cost)}</span>
        </button>`;
      }).join('')}</div>
      <p class="muted">Signals attract named survivors — and sometimes raiders.</p>`;

    el.querySelectorAll('.build-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!;
        this.world.tryRaiseSignal(id);
        this.render();
      });
    });
  }

  private renderRecruits(): void {
    const el = this.root.querySelector('#recruit-panel');
    if (!el) return;
    const offers = this.world.state.recruitOffers;
    if (offers.length === 0) {
      el.innerHTML = `<h3>Arrivals</h3><p class="muted">No one at the gate. Raise a signal.</p>`;
      return;
    }
    el.innerHTML = `<h3>Arrivals</h3>${offers
      .map(
        (o) => `<div class="recruit-card">
        <div class="rname" style="border-left:3px solid ${o.character.color}">${o.character.name}</div>
        <div class="rskill">${SKILL_LABELS[o.character.skill]} · ${o.character.traits.join(', ')}</div>
        <p class="story">${o.character.backstory}</p>
        <p><em>"${o.character.ambition}"</em></p>
        <div class="btn-row">
          <button type="button" data-accept="${o.id}">Welcome</button>
          <button type="button" class="ghost" data-dismiss="${o.id}">Turn away</button>
        </div>
        <div class="muted">${o.hoursRemaining.toFixed(0)}h until they leave · Need free housing</div>
      </div>`,
      )
      .join('')}`;

    el.querySelectorAll('[data-accept]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.world.acceptRecruit((btn as HTMLElement).dataset.accept!);
        this.render();
      });
    });
    el.querySelectorAll('[data-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.world.dismissRecruit((btn as HTMLElement).dataset.dismiss!);
        this.render();
      });
    });
  }

  private renderLog(): void {
    const el = this.root.querySelector('#log');
    if (!el) return;
    el.innerHTML = this.world.state.log
      .slice(0, 12)
      .map((e) => `<div class="log-line kind-${e.kind}">${e.text}</div>`)
      .join('');
  }

  private renderGameOver(): void {
    const host = this.root.querySelector('#modal-host');
    if (!host || host.querySelector('.modal')) return;
    host.innerHTML = `<div class="modal">
      <div class="modal-card">
        <h2>Fallen</h2>
        <p>${this.world.state.gameOverReason ?? 'The outpost is lost.'}</p>
        <button type="button" id="modal-new">Begin again</button>
      </div>
    </div>`;
    host.querySelector('#modal-new')?.addEventListener('click', () => {
      this.world.reset();
      host.innerHTML = '';
      this.render();
    });
  }

  private renderVictoryBanner(): void {
    const host = this.root.querySelector('#modal-host');
    if (!host || host.querySelector('.victory-toast')) return;
    // Non-blocking toast
    const toast = document.createElement('div');
    toast.className = 'victory-toast';
    toast.textContent = '✦ Tiny settlement thrives — Phase 1 complete. Keep expanding.';
    host.appendChild(toast);
    setTimeout(() => toast.remove(), 8000);
  }
}

function fmt(n: number): string {
  return n >= 10 ? n.toFixed(0) : n.toFixed(1);
}

function formatCost(cost: Partial<ResourceBag>): string {
  return Object.entries(cost)
    .filter(([, v]) => v && v > 0)
    .map(([k, v]) => `${v} ${k}`)
    .join(' · ');
}
