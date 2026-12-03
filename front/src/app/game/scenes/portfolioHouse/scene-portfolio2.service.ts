import { Injectable } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { CollisionService } from '../../core/collision.service';
import { PlayerService } from '../../core/player.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { HousesDataService } from '../../core/houses-data.service';
import {
  MoreElements,
  portfolio2Data,
} from '../../../models/portfolioData.model';
import { PortfolioContentService } from './portfolio-content.service';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';

@Injectable({
  providedIn: 'root',
})
export class ScenePortfolio2Service extends Phaser.Scene {
  private background!: Phaser.GameObjects.Image;
  private player!: Phaser.Physics.Arcade.Sprite;
  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame();
  private moreElement: MoreElements[] | undefined;

  constructor(
    private movementService: MovementService,
    private collisionService: CollisionService,
    private playerService: PlayerService,
    private housesDataService: HousesDataService,
    private portfolioContentService: PortfolioContentService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService
  ) {
    super({ key: 'scenePortfolio2' });
  }

  preload() {
    this.load.image(
      this.theme.textureKey('portfolioBackground'),
      this.theme.assetUrl('assets/game/port_folio_house_background2.png')
    );
    this.load.atlas(
      this.theme.textureKey('linkDefault'),
      this.theme.assetUrl('assets/game/Links_Default.png'),
      'assets/game/Links_Default.json'
    );
    //load the collision between the background and the player
    this.load.json(
      'portFolioCollisionBackgroundData',
      'assets/game/port_folio_house_background2.json'
    );

    //load an invisible sprite for the hitbox detection for the change of scene
    this.load.image('sceneTransitionSprite', 'assets/game/hitbox.png');
  }

  create(data: portfolio2Data) {
    this.background = this.add.image(
      0,
      0,
      this.theme.textureKey('portfolioBackground')
    );
    this.background.setOrigin(0, 0); // Origin top left
    this.background.setScale(this.scaleOfTheGame);

    const initialPlayerX = 88 * this.scaleOfTheGame;
    const initialPlayerY = 104 * this.scaleOfTheGame;
    const firstAnimationFrame = 'walkingDown/frame0001';

    this.player = this.playerService.createPlayer(
      this.player,
      this,
      this.scaleOfTheGame,
      initialPlayerX,
      initialPlayerY,
      firstAnimationFrame
    );

    this.collisionService.createWorldCollisions(
      this,
      this.scaleOfTheGame,
      this.player,
      'portFolioCollisionBackgroundData'
    );

    this.movementService.initializeInput(this, this.player, this.scaleOfTheGame);

    this.collisionService.createSceneTransitionCollision(
      this,
      this.scaleOfTheGame,
      this.player,
      'sceneTransitionSprite',
      'scenePortfolio1',
      80,
      73,
      data?.portfolio1Information.x || 249 * this.scaleOfTheGame, //return to the door the player use in portfolio1 to access portfolio2 else return to main door
      data?.portfolio1Information.y || 910 * this.scaleOfTheGame,
      data?.portfolio1Information.firstAnimationFrame
    );

    this.moreElement =
      this.housesDataService.getPortfolioData()?.portfolio[
        data.portfolio2Number
      ].more;

    // Load pictures use in the portfolio content in create() because preload() can't access parameter (data: portfolio2Data)
    if (this.moreElement) {
      this.portfolioContentService.loadPicturePortfolio2(
        this,
        this.moreElement
      );
      this.load.start();
      this.load.once('complete', () => {
        if (this.moreElement) {
          this.portfolioContentService.displayPortfolio2(
            this,
            this.moreElement
          );
        }
      });
    } else {
      console.log('error, portfolioData not load from file');
    }

    // Synchronize user's position and other players's position for websocket
    this.playerSyncService.syncPlayers(
      this,
      this.player,
      this.scaleOfTheGame,
      'scenePortfolio2'
    );
  }

  override update() {
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
  }
}
