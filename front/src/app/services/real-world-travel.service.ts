import { Injectable, signal } from '@angular/core';

/** A named place of the real world map (square, park...), in map pixels. */
export interface RealWorldPlace {
  name: string;
  x: number;
  y: number;
}

/**
 * Link between the menu and the real world scene: the scene publishes the places of the district
 * it displays, the menu lists them and asks the scene to move the player there.
 */
@Injectable({
  providedIn: 'root',
})
export class RealWorldTravelService {
  /** Places the player can travel to; empty when the real world scene is not running. */
  readonly places = signal<RealWorldPlace[]>([]);
  private teleport?: (place: RealWorldPlace) => void;
  private locate?: (latitude: number, longitude: number) => RealWorldPlace | null;

  /** Called by the scene when it starts. */
  open(
    places: RealWorldPlace[],
    teleport: (place: RealWorldPlace) => void,
    locate: (latitude: number, longitude: number) => RealWorldPlace | null
  ) {
    this.teleport = teleport;
    this.locate = locate;
    this.places.set(places);
  }

  /** Called by the scene when it stops. */
  close() {
    this.teleport = undefined;
    this.locate = undefined;
    this.places.set([]);
  }

  goTo(place: RealWorldPlace) {
    this.teleport?.(place);
  }

  /**
   * Moves the player to real coordinates: 'closed' when the real world scene is not running,
   * 'outside' when the district on display does not cover them.
   */
  goToCoordinates(latitude: number, longitude: number): 'ok' | 'outside' | 'closed' {
    if (!this.locate) {
      return 'closed';
    }
    const place = this.locate(latitude, longitude);
    if (!place) {
      return 'outside';
    }
    this.goTo(place);
    return 'ok';
  }
}
