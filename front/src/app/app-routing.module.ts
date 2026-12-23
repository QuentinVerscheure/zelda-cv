import { Routes } from '@angular/router';
import { CoreComponent } from './game/core/core.component';

export const routes: Routes = [
  { path: '', redirectTo: 'game/world', pathMatch: 'full' },
  { path: 'game/:scene', component: CoreComponent, data: { scene: 'sceneWorld' } },
  {
    // owner's page: anonymous usage statistics, read with a token
    path: 'stats',
    loadComponent: () =>
      import('./components/stats-page/stats-page.component').then((m) => m.StatsPageComponent),
  },
  { path: '**', redirectTo: 'game' },
];

export class AppRoutingModule {}
