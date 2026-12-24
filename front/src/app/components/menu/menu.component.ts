import { Component, HostListener, OnInit, ChangeDetectionStrategy, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ConfigService } from '../../services/config.service';
import { AppConfig } from '../../models/config.model';
import { Achievement } from '../../models/achievement.model';
import { AchievementStorageService } from '../../services/achievement-storage.service';
import { BehaviorSubject } from 'rxjs';
import { RouterModule } from '@angular/router';
import { PseudoService } from '../../services/pseudo.service';
import { GameTextInputDirective } from '../../utils/game-text-input.directive';
import { COMMENT_RULES } from '../../game/scenes/guestBookHouse/comment-rules';
import { ThemeToggleComponent } from '../theme-toggle/theme-toggle.component';
import { StatsService } from '../../services/stats.service';
import { RealWorldDestination, RealWorldTravelService } from '../../services/real-world-travel.service';

/**
 * Latitude and longitude typed by the visitor, or null when they are not usable. Accepts a decimal
 * comma, and both numbers pasted together in the first field ("50.8467, 4.3525", as map sites give them).
 */
export function parseCoordinates(latitudeText: string, longitudeText: string): [number, number] | null {
  const number = (text: string) => (/^[-+]?\d+([.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : NaN);
  let latitude = number(latitudeText);
  let longitude = number(longitudeText);
  const pair = latitudeText.trim().match(/^([-+]?\d+(?:\.\d+)?)\s*[,; ]\s*([-+]?\d+(?:\.\d+)?)$/);
  if (!longitudeText.trim() && pair) {
    latitude = Number(pair[1]);
    longitude = Number(pair[2]);
  }
  const valid = Math.abs(latitude) <= 84 && Math.abs(longitude) <= 180;
  return valid ? [latitude, longitude] : null;
}

@Component({
    selector: 'app-menu',
    imports: [RouterModule, CommonModule, GameTextInputDirective, ThemeToggleComponent],
    templateUrl: './menu.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./menu.component.scss']
})
export class MenuComponent implements OnInit {
  menuOpen = true;
  currentSection: string = 'quests';
  isSmartphone: boolean = true;

  config: AppConfig | undefined;

  achievements$: BehaviorSubject<Achievement | null>;

  readonly pseudoMaxLength = COMMENT_RULES.PSEUDO_MAX_LENGTH;

  /** Real world map: the districts grouped by city, in the order of the list. */
  readonly cities = computed(() => {
    const cities: { name: string; places: RealWorldDestination[] }[] = [];
    for (const destination of this.travel.destinations()) {
      let city = cities.find(({ name }) => name === destination.city);
      if (!city) {
        city = { name: destination.city, places: [] };
        cities.push(city);
      }
      city.places.push(destination);
    }
    return cities;
  });
  /** city unfolded in the menu */
  openCity = '';
  latitude = '';
  longitude = '';
  travelMessage = '';

  constructor(
    private configService: ConfigService,
    private achievementStorageService: AchievementStorageService,
    readonly pseudoService: PseudoService,
    readonly statsService: StatsService,
    readonly travel: RealWorldTravelService
  ) {
    this.achievements$ = this.achievementStorageService.achievements$;
  }

  ngOnInit() {
    this.configService.config$.subscribe((config) => {
      this.config = config;
    });
    this.checkIfSmartphone();
    if (this.isSmartphone) {
      this.menuOpen = false;
    }
  }

  toggleMenu() {
    this.menuOpen = !this.menuOpen;
  }

  /** Real world map: moves the player to a latitude / longitude. */
  travelToCoordinates() {
    const coordinates = parseCoordinates(this.latitude, this.longitude);
    if (!coordinates) {
      this.travelMessage = 'Saisissez une latitude (entre -84 et 84) et une longitude, par exemple 50.8467 et 4.3525.';
      return;
    }
    const [latitude, longitude] = coordinates;
    this.travel.goToCoordinates(latitude, longitude);
    this.travelMessage = '';
    this.closeMenuOnSmartphone();
  }

  /** Real world map: moves the player to a known place of the list. */
  travelToPlace(place: RealWorldDestination) {
    this.travelMessage = '';
    this.travel.goToCoordinates(place.lat, place.lon);
    this.closeMenuOnSmartphone();
  }

  private closeMenuOnSmartphone() {
    if (this.isSmartphone) {
      this.menuOpen = false;
    }
  }

  /** Real world map: unfolds the places of a city (or folds them again). */
  toggleCity(city: string) {
    this.openCity = this.openCity === city ? '' : city;
  }

  /** No confirm button: every keystroke updates the pseudo (multiplayer label, guestbook form). */
  onPseudoInput(event: Event) {
    this.pseudoService.set((event.target as HTMLInputElement).value);
  }

  changeSection(section: string) {
    this.currentSection = section;
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: Event) {
    this.checkIfSmartphone();
  }

  checkIfSmartphone() {
    this.isSmartphone = window.innerHeight < 850;
  }
}
