import { Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

/** A known place of the real world (assets/game/realworld/destinations.json). */
export interface RealWorldDestination {
  id: string;
  /** city the place belongs to: the menu groups the places by city */
  city: string;
  name: string;
  lat: number;
  lon: number;
}

const REAL_WORLD_URL = '/game/realworld';
const DESTINATIONS_URL = 'assets/game/realworld/destinations.json';

/**
 * Link between the menu and the real world scene: the menu lists the known places and asks the
 * game to move the player there, or to any coordinates.
 */
@Injectable({
  providedIn: 'root',
})
export class RealWorldTravelService {
  /** The known places, listed by the menu "Voyager". */
  readonly destinations = signal<RealWorldDestination[]>([]);

  /** Given by the real world scene while it runs: moves the player without leaving the scene. */
  private teleport?: (latitude: number, longitude: number) => void;

  constructor(private router: Router) {
    fetch(DESTINATIONS_URL)
      .then((response) => (response.ok ? response.json() : []))
      .then((destinations: RealWorldDestination[]) => this.destinations.set(destinations))
      .catch(() => this.destinations.set([]));
  }

  /** Called by the scene when it starts. */
  open(teleport: (latitude: number, longitude: number) => void) {
    this.teleport = teleport;
  }

  /** Called by the scene when it stops. */
  close() {
    this.teleport = undefined;
  }

  /** Coordinates of a known place, if its id exists. */
  find(id: string | undefined): RealWorldDestination | undefined {
    return this.destinations().find((destination) => destination.id === id);
  }

  /**
   * Moves the player to real coordinates: at once when the real world is on display, else by
   * starting its scene (which follows the URL, see ChangeSceneService).
   */
  goToCoordinates(lat: number, lon: number) {
    if (this.teleport) {
      this.teleport(lat, lon);
    } else {
      this.router.navigate([REAL_WORLD_URL], { queryParams: { lat, lon } });
    }
  }

  /**
   * Called by the scene when it is entered without the menu (boat of the island): the URL then
   * names the real world, so the links of the menu towards the island work again.
   */
  showInUrl() {
    if (!this.router.url.startsWith(REAL_WORLD_URL)) {
      this.router.navigate([REAL_WORLD_URL]);
    }
  }
}
