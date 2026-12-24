import { Injectable } from '@angular/core';
import { RealWorldMap } from '../../../../models/real-world-map.model';
import { RealWorldDestination } from '../../../../services/real-world-travel.service';
import { OsmData, RenderedDistrict, RenderOptions } from './district-renderer';

/** Raw OpenStreetMap data of the districts drawn in the browser (trial: one file per district). */
const RAW_DATA_URL = 'assets/game/realworld/live/';
const DESTINATIONS_URL = 'assets/game/realworld/destinations.json';
/** Side of the zone drawn on a phone, in metres: a whole district needs too much memory there. */
const PHONE_ZONE_METERS = 250;

/**
 * Draws a district in the browser from raw map data, instead of displaying images made beforehand.
 * Trial version, reached with `game/realworld?district=nantes&live=1`.
 */
@Injectable({
  providedIn: 'root',
})
export class LiveDistrictService {
  /** Downloads the raw data of a district and draws it in a Web Worker. */
  async render(district: string): Promise<RenderedDistrict> {
    const [destinations, response] = await Promise.all([
      fetch(DESTINATIONS_URL).then((list) => list.json() as Promise<RealWorldDestination[]>),
      fetch(`${RAW_DATA_URL}${district}.json`),
    ]);
    const bbox = destinations.find(({ id }) => id === district)?.bbox;
    if (!bbox || !response.ok) {
      throw new Error(`no raw data for ${district}`);
    }
    const osm: OsmData = await response.json();
    const options: RenderOptions = { bbox: this.isPhone() ? this.shrink(bbox, PHONE_ZONE_METERS) : bbox };
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./district.worker', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<{ district?: RenderedDistrict; error?: string }>) => {
        worker.terminate();
        if (data.district) {
          resolve(data.district);
        } else {
          reject(new Error(data.error));
        }
      };
      worker.onerror = (event) => {
        worker.terminate();
        reject(new Error(event.message));
      };
      worker.postMessage({ osm, options });
    });
  }

  /**
   * Gives the drawn district to Phaser: one texture per image, under the keys the scene uses for
   * the images made beforehand. Returns the keys, to free them when the scene stops.
   */
  addTextures(scene: Phaser.Scene, district: RenderedDistrict, keyPrefix: string): string[] {
    const add = (key: string, width: number, height: number, pixels: Uint8ClampedArray) => {
      const texture = scene.textures.createCanvas(key, width, height);
      if (!texture) {
        throw new Error(`texture ${key} not created`);
      }
      // a copy on a plain buffer: the type of ImageData does not accept every kind of buffer
      texture.context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
      texture.refresh();
      return texture;
    };
    const keys: string[] = [];
    [...district.ground, ...district.top].forEach((image) => {
      add(keyPrefix + image.key, image.width, image.height, image.pixels);
      keys.push(keyPrefix + image.key);
    });
    district.atlases.forEach((atlas, index) => {
      const texture = add(`${keyPrefix}over_${index}`, atlas.width, atlas.height, atlas.pixels);
      Object.entries(atlas.frames).forEach(([name, frame]) => texture.add(name, 0, frame.x, frame.y, frame.w, frame.h));
      keys.push(`${keyPrefix}over_${index}`);
    });
    return keys;
  }

  /** What the scene needs of the map once the images are textures. */
  mapOf(district: RenderedDistrict, name: string): RealWorldMap {
    return { ...district.map, name };
  }

  private isPhone(): boolean {
    return window.matchMedia('(pointer: coarse)').matches || window.innerHeight < 850;
  }

  /** Square of `meters` around the centre of a zone. */
  private shrink([minLat, minLon, maxLat, maxLon]: [number, number, number, number], meters: number): [number, number, number, number] {
    const lat = (minLat + maxLat) / 2;
    const lon = (minLon + maxLon) / 2;
    const halfLat = Math.min((maxLat - minLat) / 2, meters / 2 / 110540);
    const halfLon = Math.min((maxLon - minLon) / 2, meters / 2 / (111320 * Math.cos((lat * Math.PI) / 180)));
    return [lat - halfLat, lon - halfLon, lat + halfLat, lon + halfLon];
  }
}
