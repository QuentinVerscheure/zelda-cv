import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
    TestBed.resetTestingModule();
  });

  it('starts with the classic (light) theme, or the one kept in localStorage', () => {
    expect(TestBed.inject(ThemeService).theme()).toBe('light');

    localStorage.setItem('theme', 'dark');
    TestBed.resetTestingModule();
    expect(TestBed.inject(ThemeService).isDark()).toBe(true);
  });

  it('ignores an unknown stored value', () => {
    localStorage.setItem('theme', 'purple');
    expect(TestBed.inject(ThemeService).theme()).toBe('light');
  });

  it('toggles and keeps the choice in localStorage', () => {
    const service = TestBed.inject(ThemeService);

    service.toggle();
    expect(service.isDark()).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');

    service.toggle();
    expect(service.isDark()).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('marks <html> with the theme for the CSS', () => {
    const service = TestBed.inject(ThemeService);
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('light');

    service.set('dark');
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('gives the original texture key and image in light mode', () => {
    const service = TestBed.inject(ThemeService);

    expect(service.textureKey('worldBackground')).toBe('worldBackground');
    expect(service.assetUrl('assets/game/world.png')).toBe('assets/game/world.png');
  });

  it('gives a separate texture key and the _dark image in dark mode', () => {
    const service = TestBed.inject(ThemeService);
    service.set('dark');

    expect(service.textureKey('worldBackground')).toBe('worldBackground_dark');
    expect(service.assetUrl('assets/game/world.png')).toBe('assets/game/world_dark.png');
    expect(service.assetUrl('assets/game/Guest_Book_House_1.png')).toBe(
      'assets/game/Guest_Book_House_1_dark.png'
    );
  });
});
