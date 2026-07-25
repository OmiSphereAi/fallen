import { World } from '../sim/World';
import { Renderer } from '../render/Renderer';
import { UIManager } from '../ui/UIManager';
import { bus, EV } from '../core/events';

/**
 * Top-level game orchestrator.
 * Simulation ticks independently; renderer draws at display rate.
 */
export class Game {
  world: World;
  renderer: Renderer;
  ui: UIManager;

  private running = false;
  private lastTs = 0;
  private raf = 0;
  private gameRoot: HTMLElement;

  constructor(gameRoot: HTMLElement, uiRoot: HTMLElement) {
    this.gameRoot = gameRoot;
    this.world = new World();
    this.renderer = new Renderer(this.world);
    this.ui = new UIManager(uiRoot, this.world);
  }

  async start(): Promise<void> {
    await this.renderer.init(this.gameRoot);
    this.ui.mount();

    bus.on(EV.UI_REFRESH, () => this.renderer.draw());
    bus.on(EV.LOAD_DONE, () => {
      this.renderer.centerOnOutpost();
      this.renderer.draw();
    });

    this.running = true;
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private loop = (ts: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.1, (ts - this.lastTs) / 1000);
    this.lastTs = ts;

    this.world.tick(dt);
    this.renderer.draw();

    this.raf = requestAnimationFrame(this.loop);
  };

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.ui.destroy();
    this.renderer.destroy();
  }
}
