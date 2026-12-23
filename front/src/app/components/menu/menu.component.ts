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

  /** Real world map: moves the player to a latitude / longitude, when the district covers it. */
  travelToCoordinates() {
    const latitude = Number(this.latitude.trim().replace(',', '.'));
    const longitude = Number(this.longitude.trim().replace(',', '.'));
    if (!this.latitude.trim() || !this.longitude.trim() || Number.isNaN(latitude) || Number.isNaN(longitude)) {
      this.travelMessage = 'Saisissez une latitude et une longitude, par exemple 47.2133 et -1.5580.';
      return;
    }
    if (this.travel.goToCoordinates(latitude, longitude) === 'outside') {
      this.travelMessage =
        "Cette zone n'est pas encore disponible : seules les destinations de la liste le sont pour l'instant.";
      return;
    }
    this.travelMessage = '';
    this.closeMenuOnSmartphone();
  }

  /** Real world map: starts the district chosen in the menu. */
  travelToDistrict(district: string) {
    this.travelMessage = '';
    this.travel.goToDistrict(district);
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
