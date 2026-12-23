import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';

import { StatsService } from './stats.service';

export type Theme = 'light' | 'dark';

/**
 * Light (classic) or dark theme of the site, chosen with the switch in the menu and kept in
 * localStorage. The dark theme swaps the game images for their `_dark.png` variants and sets
 * `data-theme` on <html> so the Angular UI can follow with CSS.
 *
 * The classic look is the default: the dark images are an artistic night version of the game,
 * not a contrast preference, so the OS `prefers-color-scheme` is not followed.
 */
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private static readonly STORAGE_KEY = 'theme';
  private static readonly DARK_SUFFIX = '_dark';

  private readonly document = inject(DOCUMENT);
  private readonly statsService = inject(StatsService);

  readonly theme = signal<Theme>(ThemeService.read());
  readonly isDark = computed(() => this.theme() === 'dark');

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      root.dataset['theme'] = this.theme();
      root.style.colorScheme = this.theme();
    });
  }

  toggle() {
    this.set(this.isDark() ? 'light' : 'dark');
  }

  set(theme: Theme) {
    this.theme.set(theme);
    if (theme === 'dark') {
      this.statsService.track('action', 'darkMode');
    }
    try {
      localStorage.setItem(ThemeService.STORAGE_KEY, theme);
    } catch {
      // storage unavailable (privacy settings): the theme just lasts until the page is reloaded
    }
  }

  /**
   * Phaser texture key for the current theme. Dark textures get their own key, so both versions
   * can sit in Phaser's global texture cache: switching theme never shows a stale image, and
   * switching back needs no download.
   */
  textureKey(key: string): string {
    return this.isDark() ? key + ThemeService.DARK_SUFFIX : key;
  }

  /**
   * URL of a game image for the current theme: `assets/game/world.png` becomes
   * `assets/game/world_dark.png` in dark mode. Only for images that have a `_dark` variant
   * (atlases keep their original .json: the frames are the same).
   */
  assetUrl(url: string): string {
    if (!this.isDark()) {
      return url;
    }
    const dot = url.lastIndexOf('.');
    return url.slice(0, dot) + ThemeService.DARK_SUFFIX + url.slice(dot);
  }

  private static read(): Theme {
    try {
      return localStorage.getItem(ThemeService.STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }
}
