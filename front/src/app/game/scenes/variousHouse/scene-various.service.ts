import { Injectable } from '@angular/core';
import { CollisionService } from '../../core/collision.service';
import { MovementService } from '../../core/movement.service';
import { PlayerService } from '../../core/player.service';
import { VariousContentService } from './various-content.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { VariousContentConfig } from '../../../models/various_Data.model';
import { HousesDataService } from '../../core/houses-data.service';
import { AchievementService } from '../../../services/achievement.service';
import { Achievement } from '../../../models/achievement.model';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';

@Injectable({
  providedIn: 'root',
})
export class SceneVariousService extends Phaser.Scene {
  private background!: Phaser.GameObjects.Image;
  private player!: Phaser.Physics.Arcade.Sprite;
  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame();
  private variousData: VariousContentConfig | undefined;

  constructor(
    private movementService: MovementService,
    private collisionService: CollisionService,
    private playerService: PlayerService,
    private variousContentService: VariousContentService,
    private achievementService: AchievementService,
    private housesDataService: HousesDataService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService
  ) {
    super({ key: 'sceneVarious' });
  }

  preload() {
    this.achievementService.mergeAchievementsAndSave({ achievementVarious: true } as Achievement);

    this.load.image(
      this.theme.textureKey('various_house_background'),
      this.theme.assetUrl('assets/game/various_house.png')
    );

    //load the collision between the background and the player
    this.load.json(
      'variousCollisionBackground',
      'assets/game/various_collision_background.json'
    );

    //load an invisible sprite for the hitbox detection for the change of scene
    this.load.image('sceneTransitionSprite', 'assets/game/hitbox.png');

    this.load.atlas(
      this.theme.textureKey('linkDefault'),
      this.theme.assetUrl('assets/game/Links_Default.png'),
      'assets/game/Links_Default.json'
    );

    // Load pictures use in the portfolio content
    this.variousData = this.housesDataService.getVariousData();
    if (this.variousData) {
      this.variousData.boxes.forEach((box) => {
        box.elements.forEach((element) => {
          if (element.type === 'image' && element.pictureUrl && element.key) {
            this.load.image(element.key, element.pictureUrl);
          }
        });
      });
    } else {
      console.log('error, variousData not load from file');
    }
  }

  create() {
    this.background = this.add.image(
      0,
      0,
      this.theme.textureKey('various_house_background')
    );
    this.background.setOrigin(0, 0); // Origin top left
    this.background.setScale(this.scaleOfTheGame);

    const initialPlayerX = 200 * this.scaleOfTheGame; // Set your desired initial X position
    const initialPlayerY = 250 * this.scaleOfTheGame; // Set your desired initial Y position

    this.player = this.playerService.createPlayer(
      this.player,
      this,
      this.scaleOfTheGame,
      initialPlayerX,
      initialPlayerY,
      'walkingTop/frame0001'
    );

    this.collisionService.createWorldCollisions(
      this,
      this.scaleOfTheGame,
      this.player,
      'variousCollisionBackground'
    );

    this.movementService.initializeInput(this, this.player, this.scaleOfTheGame);

    this.collisionService.createSceneTransitionCollision(
      this,
      this.scaleOfTheGame,
      this.player,
      'sceneTransitionSprite',
      'sceneWorld',
      192,
      266,
      961,
      947
    );

    // Synchronize user's position and other players's position for websocket
    this.playerSyncService.syncPlayers(
      this,
      this.player,
      this.scaleOfTheGame,
      'sceneVarious'
    );

    if (this.variousData) {
      this.variousContentService.createBox(
        this,
        this.scaleOfTheGame,
        this.variousData
      );
    } else {
      console.log('error, variousData not load from file');
    }
  }

  override update() {
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
  }
}
