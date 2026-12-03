import { Injectable } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { CollisionService } from '../../core/collision.service';
import { PlayerService } from '../../core/player.service';
import { NpcService } from '../../core/npc.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { LinkData } from '../../../models/linkData.model';
import { HousesDataService } from '../../core/houses-data.service';
import { LinkContentService } from './link-content.service';
import { AchievementService } from '../../../services/achievement.service';
import { Achievement } from '../../../models/achievement.model';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';

@Injectable({
  providedIn: 'root',
})
export class SceneLinkService extends Phaser.Scene {
  private background!: Phaser.GameObjects.Image;
  private player!: Phaser.Physics.Arcade.Sprite;
  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame();
  private linkData: LinkData | undefined;

  constructor(
    private collisionService: CollisionService,
    private playerService: PlayerService,
    private npcService: NpcService,
    private achievementService: AchievementService,
    private housesDataService: HousesDataService,
    private linkContentService: LinkContentService,
    private movementService: MovementService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService
  ) {
    super({ key: 'sceneLink' });
  }

  preload() {
    this.achievementService.mergeAchievementsAndSave({ link: true } as Achievement);

    this.load.image(
      this.theme.textureKey('link_background'),
      this.theme.assetUrl('assets/game/Link_House_Background.png')
    );

    //player
    this.load.atlas(
      this.theme.textureKey('linkDefault'),
      this.theme.assetUrl('assets/game/Links_Default.png'),
      'assets/game/Links_Default.json'
    );

    //npc
    this.load.atlas(
      this.theme.textureKey('LinkHouseNpc'),
      this.theme.assetUrl('assets/game/Link_House_npc.png'),
      'assets/game/Link_House_npc.json'
    );

    //load the collision between the background and the player
    this.load.json(
      'linkCollisionBackgroundData',
      'assets/game/Link_House_collision_Background.json'
    );

    //load an invisible sprite for the hitbox detection for the change of scene
    this.load.image('sceneTransitionSprite', 'assets/game/hitbox.png');

    // Load pictures use for the CV content
    this.linkData = this.housesDataService.getLinkData();
    if (this.linkData) {
      this.linkContentService.loadPicture(this, this.linkData);
    } else {
      console.log('error, cvData not load from file');
    }
  }

  create() {
    this.background = this.add.image(
      0,
      0,
      this.theme.textureKey('link_background')
    );
    this.background.setOrigin(0, 0); // Origin top left
    this.background.setScale(this.scaleOfTheGame);

    const initialPlayerX = 48 * this.scaleOfTheGame; // Set your desired initial X position
    const initialPlayerY = 105 * this.scaleOfTheGame; // Set your desired initial Y position

    this.player = this.playerService.createPlayer(
      this.player,
      this,
      this.scaleOfTheGame,
      initialPlayerX,
      initialPlayerY,
      'walkingTop/frame0001'
    );

    this.npcService.createNpc(
      this,
      this.scaleOfTheGame,
      25,
      68,
      this.theme.textureKey('LinkHouseNpc'),
      this.player,
      true,
      0.5
    );

    this.collisionService.createWorldCollisions(
      this,
      this.scaleOfTheGame,
      this.player,
      'linkCollisionBackgroundData'
    );

    this.movementService.initializeInput(this, this.player, this.scaleOfTheGame);

    this.collisionService.createSceneTransitionCollision(
      this,
      this.scaleOfTheGame,
      this.player,
      'sceneTransitionSprite',
      'sceneWorld',
      40,
      120,
      993,
      947
    );

    // Synchronize user's position and other players's position for websocket
    this.playerSyncService.syncPlayers(
      this,
      this.player,
      this.scaleOfTheGame,
      'sceneLink'
    );

    if (this.linkData) {
      this.linkContentService.displayContent(
        this,
        this.linkData,
        this.scaleOfTheGame
      );
    }
  }

  override update() {
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
  }
}
