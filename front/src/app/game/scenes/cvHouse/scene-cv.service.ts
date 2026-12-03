import { Injectable } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { CollisionService } from '../../core/collision.service';
import { CvContentService } from './cvContent.service';
import { PlayerService } from '../../core/player.service';
import { NpcService } from '../../core/npc.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { CvData } from '../../../models/cvData.model';
import { HousesDataService } from '../../core/houses-data.service';
import { Achievement } from '../../../models/achievement.model';
import { AchievementService } from '../../../services/achievement.service';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';

@Injectable({
  providedIn: 'root',
})
export class SceneCVService extends Phaser.Scene {
  private background!: Phaser.GameObjects.Image;
  private player!: Phaser.Physics.Arcade.Sprite;
  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame();
  private cvData: CvData | undefined;

  constructor(
    private movementService: MovementService,
    private collisionService: CollisionService,
    private cvContentService: CvContentService,
    private playerService: PlayerService,
    private npcService: NpcService,
    private housesDataService: HousesDataService,
    private achievementService: AchievementService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService
  ) {
    super({ key: 'sceneCV' });
  }

  preload() {
    this.achievementService.mergeAchievementsAndSave({ cv: true } as Achievement);

    this.load.image(
      this.theme.textureKey('cvBackground'),
      this.theme.assetUrl('assets/game/CV_house_background.png')
    );

    //load the collision between the background and the player
    this.load.json(
      'CVCollisionBackgroundData',
      'assets/game/CV_collision_background.json'
    );

    //load an invisible sprite for the hitbox detection for the changement of scene
    this.load.image('sceneTransitionSprite', 'assets/game/hitbox.png');

    this.load.atlas(
      this.theme.textureKey('library_woman'),
      this.theme.assetUrl('assets/game/library_woman.png'),
      'assets/game/library_woman.json'
    );

    this.load.atlas(
      this.theme.textureKey('linkDefault'),
      this.theme.assetUrl('assets/game/Links_Default.png'),
      'assets/game/Links_Default.json'
    );

    // Load pictures use for the CV content
    this.cvData = this.housesDataService.getCvData();
    if (this.cvData) {
      this.cvContentService.loadPicture(this, this.cvData);
    } else {
      console.log('error, cvData not load from file');
    }
  }

  create() {
    this.background = this.add.image(
      0,
      0,
      this.theme.textureKey('cvBackground')
    );
    this.background.setOrigin(0.115, 0.172); // Origin top left
    this.background.setScale(this.scaleOfTheGame);

    const initialPlayerX = 504 * this.scaleOfTheGame; // Set your desired initial X position
    const initialPlayerY = 470 * this.scaleOfTheGame; // Set your desired initial Y position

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
      'CVCollisionBackgroundData'
    );

    this.movementService.initializeInput(this, this.player, this.scaleOfTheGame);

    this.collisionService.createSceneTransitionCollision(
      this,
      this.scaleOfTheGame,
      this.player,
      'sceneTransitionSprite',
      'sceneWorld',
      496,
      505,
      1105,
      963
    );

    this.npcService.createNpc(
      this,
      this.scaleOfTheGame,
      729,
      413,
      this.theme.textureKey('library_woman'),
      this.player,
      true,
      0.25,
      'library_woman_text'
    );

    const downloadCVButton = this.add.rectangle(
      503 * this.scaleOfTheGame,
      24 * this.scaleOfTheGame,
      16 * this.scaleOfTheGame,
      16 * this.scaleOfTheGame,
      0x0000ff,
      0 //set 0.5 to seen the hitbox
    );

    //icon to dowload the CV
    downloadCVButton.setInteractive({ useHandCursor: true });
    downloadCVButton.on('pointerdown', () => {
      this.achievementService.mergeAchievementsAndSave({ cvDownload: true } as Achievement);
      const a = document.createElement('a');
      a.href = 'assets/docs/CV.pdf';
      a.download = 'Verscheure-Quentin-CV';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });

    if (this.cvData) {
      this.cvContentService.displayTexts(
        this,
        this.scaleOfTheGame,
        this.cvData
      );
    } else {
      console.log('error, cvData not load from file');
    }

    // Synchronize user's position and other players's position for websocket
    this.playerSyncService.syncPlayers(
      this,
      this.player,
      this.scaleOfTheGame,
      'sceneCV'
    );
  }

  override update() {
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
  }
}
