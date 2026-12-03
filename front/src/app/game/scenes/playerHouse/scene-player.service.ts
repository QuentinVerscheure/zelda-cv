import { Injectable } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { CollisionService } from '../../core/collision.service';
import { PlayerService } from '../../core/player.service';
import { NpcService } from '../../core/npc.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { WebsocketPlayerService } from '../../../services/websocket-player.service';
import { PlayerPositionDTO } from '../../../models/dto/top-players.dto';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';

@Injectable({
  providedIn: 'root',
})
export class ScenePlayerService extends Phaser.Scene {
  private background!: Phaser.GameObjects.Image;
  private player!: Phaser.Physics.Arcade.Sprite;

  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame();

  constructor(
    private movementService: MovementService,
    private collisionService: CollisionService,
    private playerService: PlayerService,
    private npcService: NpcService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService
  ) {
    super({ key: 'scenePlayerHouse' });
  }

  preload() {
    this.load.image(
      this.theme.textureKey('Player_background'),
      this.theme.assetUrl('assets/game/Player_House_background.png')
    );
    this.load.atlas(
      this.theme.textureKey('linkDefault'),
      this.theme.assetUrl('assets/game/Links_Default.png'),
      'assets/game/Links_Default.json'
    );
    //load the collision between the background and the player
    this.load.json(
      'playerCollisionBackgroundData',
      'assets/game/player_house_collision_background.json'
    );

    //load an invisible sprite for the hitbox detection for the change of scene
    this.load.image('sceneTransitionSprite', 'assets/game/hitbox.png');

    this.load.atlas(
      this.theme.textureKey('youngMan'),
      this.theme.assetUrl('assets/game/young_man.png'),
      'assets/game/young_man.json'
    );

    this.load.text(
      'fontCSS',
      '/assets/fonts/Pixelify_Sans/PixelifySans-VariableFont_wght.ttf'
    );
  }

  create() {
    this.background = this.add.image(
      0,
      0,
      this.theme.textureKey('Player_background')
    );
    this.background.setOrigin(0, 0); // Origin top left
    this.background.setScale(this.scaleOfTheGame);

    const initialPlayerX = 209 * this.scaleOfTheGame; // Set your desired initial X position
    const initialPlayerY = 214 * this.scaleOfTheGame; // Set your desired initial Y position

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
      'playerCollisionBackgroundData'
    );

    this.movementService.initializeInput(this, this.player, this.scaleOfTheGame);

    this.collisionService.createSceneTransitionCollision(
      this,
      this.scaleOfTheGame,
      this.player,
      'sceneTransitionSprite',
      'sceneWorld',
      200,
      235,
      801,
      915
    );

    this.npcService.createNpc(
      this,
      this.scaleOfTheGame,
      170,
      165,
      this.theme.textureKey('youngMan'),
      this.player,
      false,
      0.5,
      'young_man_text'
    );

    // Synchronize user's position and other players's position for websocket
    this.playerSyncService.syncPlayers(
      this,
      this.player,
      this.scaleOfTheGame,
      'scenePlayerHouse'
    );
  }

  override update() {
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
  }
}
