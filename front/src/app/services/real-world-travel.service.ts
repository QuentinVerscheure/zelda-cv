import { Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

/** A named place of the real world map (square, park...), in map pixels. */
export interface RealWorldPlace {
  name: string;
  x: number;
  y: number;
}

/** A district of the real world (assets/game/realworld/destinations.json). */
export interface RealWorldDestination {
  id: string;
  /** city the district belongs to: the menu groups the districts by city */
  city: string;
  name: string;
  /** minlat, minlon, maxlat, maxlon */
  bbox: [number, number, number, number];
  /** false while its images are not generated yet */
  available: boolean;
}

export interface RealWorldCoordinates {
  lat: number;
  lon: number;
}

const REAL_WORLD_URL = '/game/realworld';
const DESTINATIONS_URL = 'assets/game/realworld/destinations.json';

/**
 * Link between the menu and the real world scene: the menu lists the districts and the places of
 * the one on display, and asks the game to move the player there.
 */
@Injectable({
  providedIn: 'root',
})
export class RealWorldTravelService {
  /** Every district, generated or only announced. */
  readonly destinations = signal<RealWorldDestination[]>([]);
  /** Places of the district on display; empty when the real world scene is not running. */
  readonly places = signal<RealWorldPlace[]>([]);
  /** District on display, null outside the real world scene. */
  readonly district = signal<string | null>(null);

  private teleport?: (place: RealWorldPlace) => void;
  private locate?: (latitude: number, longitude: number) => RealWorldPlace | null;
  /** District reached with the boat of the island. */
  readonly defaultDistrict = 'nantes';

  constructor(private router: Router) {
    fetch(DESTINATIONS_URL)
      .then((response) => (response.ok ? response.json() : []))
      .then((destinations: RealWorldDestination[]) => this.destinations.set(destinations))
      .catch(() => this.destinations.set([]));
  }

  /** Called by the scene when it starts. */
  open(
    district: string,
    places: RealWorldPlace[],
    teleport: (place: RealWorldPlace) => void,
    locate: (latitude: number, longitude: number) => RealWorldPlace | null
  ) {
    this.teleport = teleport;
    this.locate = locate;
    this.district.set(district);
    this.places.set(places);
  }

  /** Called by the scene when it stops. */
  close() {
    this.teleport = undefined;
    this.locate = undefined;
    this.district.set(null);
    this.places.set([]);
  }

  goTo(place: RealWorldPlace) {
    this.teleport?.(place);
  }

  /** Starts the real world scene on a district (the scene follows the URL, see ChangeSceneService). */
  goToDistrict(district: string, coordinates?: RealWorldCoordinates) {
    this.router.navigate([REAL_WORLD_URL], { queryParams: { district, ...coordinates } });
  }

  /**
   * Called by the scene when it is entered without the menu (boat of the island): the URL then
   * names the district, so the links of the menu towards the island work again.
   */
  showDistrictInUrl(district: string) {
    if (!this.router.url.startsWith(REAL_WORLD_URL)) {
      this.router.navigate([REAL_WORLD_URL], { queryParams: { district } });
    }
  }

  /**
   * Moves the player to real coordinates, in the district on display or in another generated one.
   * 'outside' when no generated district covers them.
   */
  goToCoordinates(latitude: number, longitude: number): 'ok' | 'outside' {
    const here = this.locate?.(latitude, longitude);
    if (here) {
      this.goTo(here);
      return 'ok';
    }
    const destination = this.destinations().find(
      ({ available, bbox: [minLat, minLon, maxLat, maxLon] }) =>
        available && latitude >= minLat && latitude <= maxLat && longitude >= minLon && longitude <= maxLon
    );
    if (!destination) {
      return 'outside';
    }
    this.goToDistrict(destination.id, { lat: latitude, lon: longitude });
    return 'ok';
  }
}
