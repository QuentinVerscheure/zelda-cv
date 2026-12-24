import { Injectable } from '@angular/core';
import { environment } from '../../../../../environments/environment';
import { RenderedTile } from './map-renderer';

/**
 * Asks the Web Worker (map.worker.ts) for the tiles of the real world, one at a time: the scene
 * decides which tile is the most urgent each time the worker is free.
 */
@Injectable({
  providedIn: 'root',
})
export class MapTileService {
  private worker?: Worker;
  private nextId = 1;
  private waiting = new Map<number, { resolve: (tile: RenderedTile) => void; reject: (error: Error) => void }>();

  get busy(): boolean {
    return this.waiting.size > 0;
  }

  /** Downloads the map data if needed, then draws the tile. Rejected when no service answered. */
  render(tileX: number, tileY: number): Promise<RenderedTile> {
    const worker = this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      worker.postMessage({ id, tileX, tileY, apiUrl: new URL(environment.apiUrl, window.location.href).href });
    });
  }

  /** Stops the worker and frees what it kept (called when the player leaves the real world). */
  stop() {
    this.worker?.terminate();
    this.worker = undefined;
    this.waiting.forEach(({ reject }) => reject(new Error('stopped')));
    this.waiting.clear();
  }

  private start(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./map.worker', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number; tile?: RenderedTile; error?: string }>) => {
        const request = this.waiting.get(data.id);
        this.waiting.delete(data.id);
        if (data.tile) {
          request?.resolve(data.tile);
        } else {
          request?.reject(new Error(data.error));
        }
      };
      this.worker.onerror = (event) => {
        this.waiting.forEach(({ reject }) => reject(new Error(event.message)));
        this.waiting.clear();
      };
    }
    return this.worker;
  }
}
