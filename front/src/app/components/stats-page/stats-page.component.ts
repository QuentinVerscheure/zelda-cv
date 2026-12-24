import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';

interface StatsReport {
  from: string;
  to: string;
  visits: number;
  uniqueVisitors: number;
  days: { day: string; visits: number; uniqueVisitors: number }[];
  categories: Record<string, { name: string; hits: number }[]>;
  /** blocks of the real world (about 500 m) asked the most to the server */
  mapBlocks?: { x: number; y: number; hits: number; state: 'stored' | 'waiting' | 'none'; latitude: number; longitude: number }[];
}

const MAP_BLOCK_STATES = {
  stored: 'En base',
  waiting: 'En attente de téléchargement',
  none: 'Hors base (service public)',
};

interface Section {
  title: string;
  hint: string;
  rows: { label: string; hits: number; percent: number }[];
}

/** Order, title and explanation of each category of counters. */
const SECTIONS: readonly { category: string; title: string; hint: string }[] = [
  { category: 'scene', title: 'Lieux visités', hint: 'Nombre de visites passées par chaque lieu.' },
  { category: 'action', title: 'Actions', hint: 'Nombre de visites pendant lesquelles l’action a été faite au moins une fois.' },
  { category: 'duration', title: 'Temps passé', hint: 'Visites restées au moins ce temps, page affichée à l’écran.' },
  { category: 'referrer', title: 'Provenance', hint: 'Site d’où vient le visiteur (nom de domaine seulement).' },
  { category: 'device', title: 'Appareil', hint: 'Écran tactile (mobile, tablette) ou ordinateur.' },
];

const LABELS: Record<string, string> = {
  sceneWorld: 'L’île',
  sceneRealWorld: 'Le monde réel (bateau)',
  scenePlayerHouse: 'Maison du joueur',
  sceneCV: 'Maison CV',
  scenePortfolio1: 'Maison portfolio',
  scenePortfolio2: 'Portfolio (détail d’un projet)',
  sceneLink: 'Maison des liens',
  sceneContact: 'Maison contact',
  sceneGuestBook1: 'Livre d’or (entrée)',
  sceneGuestBook2: 'Livre d’or (mur des messages)',
  sceneVarious: 'Maison divers',
  sceneCredit: 'Crédits',
  cvDownload: 'CV téléchargé dans la maison CV',
  cvDownloadMenu: 'CV téléchargé depuis le menu',
  linkClick: 'Clic sur un lien (maison des liens)',
  phoneContact: 'Message envoyé par le formulaire de contact',
  guestBookComment: 'Commentaire déposé dans le livre d’or',
  darkMode: 'Mode sombre activé',
  stayed_30s: 'Au moins 30 secondes',
  stayed_2min: 'Au moins 2 minutes',
  stayed_10min: 'Au moins 10 minutes',
  direct: 'Accès direct (adresse tapée, favori, lien sans origine)',
  mobile: 'Écran tactile',
  desktop: 'Ordinateur',
};

/**
 * Owner's page (/stats): reads the anonymous usage statistics from the backend. The token typed
 * here is the one configured on the server (STATS_TOKEN); it is kept on this device only.
 */
@Component({
  selector: 'app-stats-page',
  imports: [RouterLink],
  templateUrl: './stats-page.component.html',
  styleUrl: './stats-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsPageComponent {
  private static readonly STORAGE_KEY = 'statsToken';

  private readonly http = inject(HttpClient);

  readonly periods = [7, 30, 90, 365];
  readonly days = signal(30);
  readonly token = signal(StatsPageComponent.readToken());
  readonly report = signal<StatsReport | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  /** Tallest bar of the daily chart. */
  readonly busiestDay = computed(() => Math.max(1, ...(this.report()?.days ?? []).map((day) => day.visits)));

  readonly sections = computed<Section[]>(() => {
    const report = this.report();
    if (!report) {
      return [];
    }
    const visits = Math.max(1, report.visits);
    return SECTIONS.filter(({ category }) => report.categories[category]?.length).map(({ category, title, hint }) => ({
      title,
      hint,
      rows: report.categories[category].map(({ name, hits }) => ({
        label: LABELS[name] ?? name,
        hits,
        percent: Math.min(100, Math.round((hits / visits) * 100)),
      })),
    }));
  });

  /** Zones of the real world asked the most, with a link to see what is there. */
  readonly mapBlocks = computed(() =>
    (this.report()?.mapBlocks ?? []).map((block) => {
      const latitude = block.latitude.toFixed(4);
      const longitude = block.longitude.toFixed(4);
      return {
        key: `${block.x}/${block.y}`,
        latitude,
        longitude,
        hits: block.hits,
        state: MAP_BLOCK_STATES[block.state] ?? block.state,
        stored: block.state === 'stored',
        mapUrl: `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`,
      };
    })
  );

  constructor() {
    if (this.token()) {
      this.load();
    }
  }

  submit(event: Event, token: string): void {
    event.preventDefault();
    this.token.set(token.trim());
    this.load();
  }

  selectPeriod(days: number): void {
    this.days.set(days);
    this.load();
  }

  /** 2026-12-24 -> 24/12/2026 */
  frenchDate(isoDay: string): string {
    return isoDay.split('-').reverse().join('/');
  }

  forgetToken(): void {
    try {
      localStorage.removeItem(StatsPageComponent.STORAGE_KEY);
    } catch {
      // nothing was stored
    }
    this.token.set('');
    this.report.set(null);
    this.error.set('');
  }

  private load(): void {
    const token = this.token();
    if (!token) {
      this.error.set('Saisis le jeton des statistiques.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.http
      .get<StatsReport>(`${environment.apiUrl}/stats`, {
        params: { days: this.days() },
        headers: { 'X-Stats-Token': token },
      })
      .subscribe({
        next: (report) => {
          this.report.set(report);
          this.loading.set(false);
          try {
            localStorage.setItem(StatsPageComponent.STORAGE_KEY, token);
          } catch {
            // storage unavailable: the token will be asked again next time
          }
        },
        error: (response: HttpErrorResponse) => {
          this.report.set(null);
          this.loading.set(false);
          this.error.set(StatsPageComponent.explain(response.status));
        },
      });
  }

  private static explain(status: number): string {
    switch (status) {
      case 403:
        return 'Jeton refusé.';
      case 404:
        return 'La lecture des statistiques est désactivée : aucun jeton (STATS_TOKEN) n’est configuré sur le serveur.';
      case 429:
        return 'Trop d’essais, réessaie dans une heure.';
      default:
        return 'Le serveur ne répond pas, réessaie plus tard.';
    }
  }

  private static readToken(): string {
    try {
      return localStorage.getItem(StatsPageComponent.STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  }
}
