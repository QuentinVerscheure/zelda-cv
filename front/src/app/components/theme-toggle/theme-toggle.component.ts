import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeService } from '../../services/theme.service';

/** SVG path of a pixel-art drawing: one 1x1 square per '#'. */
export function pixelArtPath(rows: readonly string[]): string {
  return rows
    .flatMap((row, y) =>
      [...row].map((pixel, x) => (pixel === '#' ? `M${x} ${y}h1v1h-1z` : ''))
    )
    .join('');
}

const SUN = [
  '....#....',
  '.#.....#.',
  '...###...',
  '..#####..',
  '#.#####.#',
  '..#####..',
  '...###...',
  '.#.....#.',
  '....#....',
];

const MOON = [
  '...##....',
  '.###.....',
  '.##......',
  '###......',
  '###......',
  '####.....',
  '.####....',
  '.#######.',
  '...###...',
];

/**
 * Light / dark theme switch of the menu: a pixel-art slider, sun on the left (classic game),
 * moon on the right (night version). A real <button role="switch">, so it works with the
 * keyboard and screen readers announce "Mode sombre, on/off".
 */
@Component({
  selector: 'app-theme-toggle',
  templateUrl: './theme-toggle.component.html',
  styleUrls: ['./theme-toggle.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeToggleComponent {
  readonly theme = inject(ThemeService);

  readonly sunPath = pixelArtPath(SUN);
  readonly moonPath = pixelArtPath(MOON);
}
