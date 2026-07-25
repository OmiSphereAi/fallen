import type { SaveMeta, WorldState } from '../core/types';
import { bus, EV } from '../core/events';

const DB_NAME = 'fallen-realms';
const DB_VERSION = 1;
const STORE = 'saves';
const QUICKSAVE_ID = 'quicksave';

/**
 * Persistence via IndexedDB + optional JSON download/upload.
 * Fully client-side — works on GitHub Pages and Render Static Sites.
 */
export class SaveService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  async quickSave(state: WorldState): Promise<void> {
    await this.save(QUICKSAVE_ID, 'Quicksave', state);
  }

  async quickLoad(): Promise<WorldState | null> {
    return this.load(QUICKSAVE_ID);
  }

  async save(id: string, name: string, state: WorldState): Promise<void> {
    const db = await this.open();
    const record = {
      id,
      name,
      savedAt: new Date().toISOString(),
      day: state.time.day,
      population: state.characters.filter((c) => c.alive).length,
      state: structuredClone(state),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    bus.emit(EV.SAVE_DONE, { id, name });
  }

  async load(id: string): Promise<WorldState | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => {
        const row = req.result as { state: WorldState } | undefined;
        resolve(row?.state ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async list(): Promise<SaveMeta[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result ?? []) as Array<{
          id: string;
          name: string;
          savedAt: string;
          day: number;
          population: number;
        }>;
        resolve(
          rows.map((r) => ({
            id: r.id,
            name: r.name,
            savedAt: r.savedAt,
            day: r.day,
            population: r.population,
          })),
        );
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** Download world state as JSON file */
  downloadJson(state: WorldState, filename = 'fallen-realms-save.json'): void {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Load world state from a JSON File */
  async fromFile(file: File): Promise<WorldState> {
    const text = await file.text();
    const data = JSON.parse(text) as WorldState;
    if (data.version == null || !data.map) throw new Error('Not a valid Fallen Realms save');
    return data;
  }
}

export const saveService = new SaveService();
