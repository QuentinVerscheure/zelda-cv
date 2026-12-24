import {
  Component,
  OnInit,
  OnDestroy,
  OnChanges,
  SimpleChanges,
  ChangeDetectionStrategy,
  effect,
  inject,
} from '@angular/core';
import * as Phaser from 'phaser';
import { HousesDataService } from './houses-data.service';
import { ConfigService } from '../../services/config.service';
import { AchievementService } from '../../services/achievement.service';
import { ChangeSceneService } from './change-scene.service';
import { ThemeService } from '../../services/theme.service';
import { StatsService } from '../../services/stats.service';
import { SceneContactService } from '../scenes/contactHouse/scene-contact.service';
import { SceneCreditService } from '../scenes/creditHouse/scene-credit.service';
import { SceneCVService } from '../scenes/cvHouse/scene-cv.service';
import { SceneGuestBookService1 } from '../scenes/guestBookHouse/scene-guest-book1.service';
import { SceneGuestBookService2 } from '../scenes/guestBookHouse/scene-guest-book2.service';
import { SceneLinkService } from '../scenes/linkHouse/scene-link.service';
import { ScenePlayerService } from '../scenes/playerHouse/scene-player.service';
import { ScenePortfolioService } from '../scenes/portfolioHouse/scene-portfolio.service';
import { ScenePortfolio2Service } from '../scenes/portfolioHouse/scene-portfolio2.service';
import { SceneVariousService } from '../scenes/variousHouse/scene-various.service';
import { SceneWorldService } from '../scenes/world/scene-world.service';
import { SceneRealWorldService } from '../scenes/realWorld/scene-real-world.service';
import { SceneRealWorldLiveService } from '../scenes/realWorld/scene-real-world-live.service';

@Component({
  selector: 'app-game',
  standalone: true,
  templateUrl: './core.component.html',
  styleUrls: ['./core.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  providers: [],
})
export class CoreComponent implements OnInit, OnDestroy {
  private phaserGame!: Phaser.Game;
  private readonly themeService = inject(ThemeService);
  private readonly statsService = inject(StatsService);
  // theme the scenes were loaded with: a switch in the menu restarts them with the other images
  private loadedTheme = this.themeService.theme();

  private readonly reloadScenesOnThemeChange = effect(() => {
    const theme = this.themeService.theme();
    if (theme === this.loadedTheme) {
      return;
    }
    this.loadedTheme = theme;
    if (this.phaserGame) {
      this.changeSceneService.restartActiveScenes(this.phaserGame.scene);
    }
  });

  constructor(
    private housesDataService: HousesDataService,
    private configService: ConfigService,
    private achievementService: AchievementService,
    private changeSceneService: ChangeSceneService,
    private sceneWorld: SceneWorldService,
    private sceneContact: SceneContactService,
    private sceneCV: SceneCVService,
    private sceneGuestBook1: SceneGuestBookService1,
    private sceneGuestBook2: SceneGuestBookService2,
    private scenePlayerHouse: ScenePlayerService,
    private sceneLink: SceneLinkService,
    private sceneVarious: SceneVariousService,
    private sceneCreditService: SceneCreditService,
    private scenePortfolioService: ScenePortfolioService,
    private scenePortfolio2Service: ScenePortfolio2Service,
    private sceneRealWorld: SceneRealWorldService,
    private sceneRealWorldLive: SceneRealWorldLiveService
  ) {}

  ngOnInit(): void {
    // Initialyze achievements when the game starts
    this.achievementService.singletonInitializeAchievements();

    this.configService.config$.subscribe((config) => {
      //subscribe to the config.json file to know if debug mode=true

      const width = window.innerWidth;
      const height = window.innerHeight;

      let Gameconfig: Phaser.Types.Core.GameConfig = {
        type: Phaser.AUTO,
        width: width,
        height: height,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
        },
        scene: [
          this.sceneWorld, //1st scene will be load at the start of the game
          this.scenePlayerHouse,
          this.sceneContact,
          this.sceneCV,
          this.sceneGuestBook1,
          this.sceneGuestBook2,
          this.sceneLink,
          this.sceneVarious,
          this.sceneCreditService,
          this.scenePortfolioService,
          this.scenePortfolio2Service,
          this.sceneRealWorld,
          this.sceneRealWorldLive,
        ],
        pixelArt: true, // (if not, blur pixel)
        physics: {
          default: 'arcade',
          arcade: {
            debug: config?.debugMode,
          },
        },
      };

      //preload config file for avoiding bug with asynchonus data with the preload() and create() working way of phaser.
      this.housesDataService.loadHousesData();

      this.phaserGame = new Phaser.Game(Gameconfig);

      this.changeSceneService.registerSceneRoutingListener(
        this.phaserGame.scene
      );

      this.statsService.startVisit();
      this.trackVisitedScenes();
    });
  }

  /**
   * Anonymous statistics: counts each scene (island, houses) the visit goes through, whatever
   * started it (door, menu link, URL). Scenes only exist once Phaser has booted.
   */
  private trackVisitedScenes(): void {
    const watchScenes = () => {
      this.phaserGame.scene.scenes.forEach((scene) => {
        const key = scene.sys.settings.key;
        scene.events.on(Phaser.Scenes.Events.START, () => this.statsService.track('scene', key));
        if (scene.sys.settings.active) {
          // the first scene started before we could listen
          this.statsService.track('scene', key);
        }
      });
    };
    if (this.phaserGame.scene.isBooted) {
      watchScenes();
    } else {
      this.phaserGame.events.once(Phaser.Core.Events.READY, watchScenes);
    }
  }

  ngOnDestroy(): void {
    console.log('CoreComponent destroyed');
    if (this.phaserGame) {
      try {
        this.phaserGame.destroy(true);
      } catch (err) {
        console.error('Error destroying Phaser game', err);
      }
    }
  }
}
