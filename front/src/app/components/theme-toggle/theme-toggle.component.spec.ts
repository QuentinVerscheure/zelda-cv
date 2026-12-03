import { TestBed } from '@angular/core/testing';
import { ThemeToggleComponent, pixelArtPath } from './theme-toggle.component';
import { ThemeService } from '../../services/theme.service';

describe('pixelArtPath', () => {
  it('draws one 1x1 square per # of the grid', () => {
    expect(pixelArtPath(['#.', '.#'])).toBe('M0 0h1v1h-1zM1 1h1v1h-1z');
    expect(pixelArtPath(['..'])).toBe('');
  });
});

describe('ThemeToggleComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  function render() {
    const fixture = TestBed.createComponent(ThemeToggleComponent);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    return { fixture, button };
  }

  it('is an accessible switch named "Mode sombre", off in the classic theme', () => {
    const { button } = render();

    expect(button.getAttribute('role')).toBe('switch');
    expect(button.textContent?.trim()).toBe('Mode sombre');
    expect(button.getAttribute('aria-checked')).toBe('false');
  });

  it('switches the theme on click and shows the moon', async () => {
    const { fixture, button } = render();
    const sunPath = fixture.componentInstance.sunPath;
    expect(button.querySelector('path')?.getAttribute('d')).toBe(sunPath);

    button.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(ThemeService).isDark()).toBe(true);
    expect(button.getAttribute('aria-checked')).toBe('true');
    expect(button.querySelector('path')?.getAttribute('d')).toBe(
      fixture.componentInstance.moonPath
    );
  });
});
