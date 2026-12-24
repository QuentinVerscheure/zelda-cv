import { Injectable, Injector } from '@angular/core';

import { LandingCoordinates } from '../../models/landingCoordinates.model';
import { Router, NavigationEnd } from '@angular/router';
import { distinctUntilChanged, filter, map } from 'rxjs';
import { PlayerService } from './player.service';
import { RealWorldTravelService } from '../../services/real-world-travel.service';

@Injectable({
  providedIn: 'root',
})
export class ChangeSceneService {
  private readonly urlToSceneMap: { [key: string]: string } = {
    cv: 'sceneCV',
    portfolio: 'scenePortfolio1',
    link: 'sceneLink',
    contact: 'sceneContact',
    guestbook: 'sceneGuestBook2',
    various: 'sceneVarious',
    credit: 'sceneCredit',
    world: 'sceneWorld',
    realworld: 'sceneRealWorld',
  };

  constructor(
    private router: Router,
    private playerService: PlayerService,
    private realWorldTravel: RealWorldTravelService
  ) {}

  /**
   * Restart the running scenes so they load their images again (e.g. after a theme change), with
   * the player put back where they stood. Phaser gives a restarted scene the data it was started
   * with (landing coordinates, portfolio page...), so only the player's position needs restoring.
   */
  restartActiveScenes(sceneManager: Phaser.Scenes.SceneManager): void {
    sceneManager.getScenes(true).forEach((scene: Phaser.Scene) => {
      const player = this.playerService.getLocalPlayer(scene);
      if (player?.active) {
        const { x, y } = player;
        const frame = player.frame.name;
        scene.events.once(Phaser.Scenes.Events.CREATE, () => {
          const restarted = this.playerService.getLocalPlayer(scene);
          restarted?.setFrame(frame);
          (restarted?.body as Phaser.Physics.Arcade.Body | undefined)?.reset(x, y);
        });
      }
      scene.scene.restart();
    });
  }

  // change scene from a transition collision box inside a scene and not url change because I need coordinate data to land the
  // player at the right position and I don't want to use url because user will try to offband the game (silly user :)
  changeSceneFromCollisionBox(
    scenePlugin: Phaser.Scenes.ScenePlugin,
    sceneToLoad: string = 'sceneWorld',
    data?: LandingCoordinates
  ): void {
    scenePlugin.start(sceneToLoad, data);
  }

  registerSceneRoutingListener(sceneManager: Phaser.Scenes.SceneManager): void {
    // a link to the real world opened directly (shared address): the game always starts on the
    // island, the scene of the address replaces it as soon as the game is ready
    if (this.router.url.startsWith('/game/realworld')) {
      sceneManager.game.events.once(Phaser.Core.Events.READY, () => this.changeScene(sceneManager));
    }
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        map((e) => e.urlAfterRedirects || e.url),
        filter((url) => url.startsWith('/game')),
        // the whole URL, not only the scene: the real world scene changes district with the query
        distinctUntilChanged()
      )
      .subscribe(() => {
        this.changeScene(sceneManager);
      });
  }

  changeScene(sceneManager: Phaser.Scenes.SceneManager): void {
    // extract the scene key from the URL (game/<scene>?...)
    const tree = this.router.parseUrl(this.router.url);
    const segments = tree.root.children['primary']?.segments.map((segment) => segment.path) ?? [];
    const sceneKey = segments.length > 1 ? segments[1] : 'world';
    let sceneToLoad = this.urlToSceneMap[sceneKey] || 'sceneWorld';

    // real world: the district and the arrival coordinates travel in the query
    let data: { district?: string; lat?: number; lon?: number } | undefined;
    if (sceneToLoad === 'sceneRealWorld') {
      const { district, lat, lon, live } = tree.queryParams;
      data = { district, lat: lat != null ? Number(lat) : undefined, lon: lon != null ? Number(lon) : undefined };
      if (live === '1') {
        // trial of the next version: the world is drawn by the browser as the player walks
        sceneToLoad = 'sceneRealWorldLive';
      }
      // the scene itself puts its district in the URL when it is entered with the boat: it is
      // already on display, restarting it would only make the screen flash
      const sameDistrict = this.realWorldTravel.district() === (district || this.realWorldTravel.defaultDistrict);
      if (sceneToLoad === 'sceneRealWorld' && sceneManager.isActive(sceneToLoad) && sameDistrict && data.lat === undefined) {
        return;
      }
    }

    // Stop all active scenes
    sceneManager.getScenes(true).forEach((scene: Phaser.Scene) => {
      const key = scene.sys.settings.key;
      sceneManager.stop(key);
    });
    sceneManager.start(sceneToLoad, data);
  }
}
