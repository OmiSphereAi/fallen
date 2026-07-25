/** Lightweight typed event bus — keeps sim and UI loosely coupled. */

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<string, Set<Handler<unknown>>>();

  on<T>(event: string, handler: Handler<T>): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    const set = this.handlers.get(event)!;
    set.add(handler as Handler<unknown>);
    return () => set.delete(handler as Handler<unknown>);
  }

  emit<T>(event: string, payload: T): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const h of set) h(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}

export const bus = new EventBus();

export const EV = {
  LOG: 'log',
  RECRUIT_OFFER: 'recruit_offer',
  CHARACTER_DIED: 'character_died',
  BUILDING_COMPLETE: 'building_complete',
  NIGHT_FALLS: 'night_falls',
  DAY_BREAKS: 'day_breaks',
  GAME_OVER: 'game_over',
  SAVE_DONE: 'save_done',
  LOAD_DONE: 'load_done',
  UI_REFRESH: 'ui_refresh',
} as const;
