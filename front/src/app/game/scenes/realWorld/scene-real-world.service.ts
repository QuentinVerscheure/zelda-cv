import { Injectable } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { CollisionService } from '../../core/collision.service';
import { PlayerService } from '../../core/player.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';
import { RealWorldMap, RealWorldOverlay } from '../../../models/real-world-map.model';

/** Folder of the generated map: images + map.json, made by tools/real-world (see its README). */
const MAP_URL = 'assets/game/realworld/nantes/';
const MAP_KEY = 'realWorldMap';
const KEY_PREFIX = 'rw_';
/** Where the player lands on the island when leaving the real world (on the quay, by the boat). */
const ISLAND_LANDING = { x: 1172, y: 966 };

/** Part of a building that is drawn in front of the player (it hides what is behind it). */
interface OverlaySprite {
  image: Phaser.GameObjects.Image;
  data: RealWorldOverlay;
  key: string;
}

/**
 * The real world, reached with the boat of the island: a district drawn from OpenStreetMap data
 * (real streets, buildings, trees, benches... nothing is placed that the map does not describe).
 * The images are generated beforehand, the scene only displays them:
 * - ground chunks under the player,
 * - "over" pieces (what a building hides behind it): faded when the player walks behind,
 * - "top" chunks (foliage, glass shelters), always above the player,
 * - a collision grid (cells of `map.tile` pixels, finer than the 16px tiles so alleys stay open).
 */
@Injectable({
  providedIn: 'root',
})
export class SceneRealWorldService extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  // a bit smaller than the island (scale / 2): the map is drawn with more pixels per metre.
  // Proportional to the global scale so that the other players are at the same place on every
  // screen size
  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame() * 0.375;
  private overlays: OverlaySprite[] = [];
  private lastFadeCheck = 0;

  constructor(
    private movementService: MovementService,
    private collisionService: CollisionService,
    private playerService: PlayerService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService
  ) {
    super({ key: 'sceneRealWorld' });
  }

  preload() {
    this.load.atlas(
      this.theme.textureKey('linkDefault'),
      this.theme.assetUrl('assets/game/Links_Default.png'),
      'assets/game/Links_Default.json'
    );
    this.load.image('realWorldExit', 'assets/game/hitbox.png');

    // the list of images is in map.json: they are added to the loading queue once it is read
    this.load.once(`filecomplete-json-${MAP_KEY}`, (_key: string, _type: string, map: RealWorldMap) =>
      this.loadMapImages(map)
    );
    this.load.json(MAP_KEY, `${MAP_URL}map.json`);
  }

  private loadMapImages(map: RealWorldMap) {
    [...map.ground, ...map.top].forEach((chunk) =>
      this.load.image(KEY_PREFIX + chunk.key, `${MAP_URL}${chunk.key}.png`)
    );
    for (let i = 0; i < map.overAtlases; i++) {
      this.load.atlas(`${KEY_PREFIX}over_${i}`, `${MAP_URL}over_${i}.png`, `${MAP_URL}over_${i}.json`);
    }
  }

  create(data: { x: number; y: number }) {
    const map: RealWorldMap = this.cache.json.get(MAP_KEY);
    const scale = this.scaleOfTheGame;

    map.ground.forEach((chunk) =>
      this.add.image(chunk.x * scale, chunk.y * scale, KEY_PREFIX + chunk.key).setOrigin(0, 0).setScale(scale)
    );

    this.player = this.playerService.createPlayer(
      this.player,
      this,
      scale,
      (data?.x || map.spawn.x) * scale,
      (data?.y || map.spawn.y) * scale,
      'walkingDown/frame0001'
    );
    this.physics.world.setBounds(0, 0, map.width * scale, map.height * scale);
    this.player.setCollideWorldBounds(true);
    this.cameras.main.setBounds(0, 0, map.width * scale, map.height * scale);

    this.createCollisions(map, scale);

    // buildings in front of the player, then foliage and shelters above everything
    this.overlays = map.over.map((over) => {
      const key = `${KEY_PREFIX}over_${over.atlas}`;
      const image = this.add
        .image(over.x * scale, over.y * scale, key, over.frame)
        .setOrigin(0, 0)
        .setScale(scale)
        .setDepth(12);
      return { image, data: over, key };
    });
    map.top.forEach((chunk) =>
      this.add
        .image(chunk.x * scale, chunk.y * scale, KEY_PREFIX + chunk.key)
        .setOrigin(0, 0)
        .setScale(scale)
        .setDepth(14)
    );

    this.movementService.initializeInput(this, this.player, scale);
    // the real world is big: the player walks faster than on the island
    this.movementService.setSpeedFactor(1.4);

    // stone slab next to the arrival point: back to the island
    this.collisionService.createSceneTransitionCollision(
      this,
      scale,
      this.player,
      'realWorldExit',
      'sceneWorld',
      map.portal.x,
      map.portal.y,
      ISLAND_LANDING.x,
      ISLAND_LANDING.y
    );

    this.addAttribution(map.attribution);

    this.playerSyncService.syncPlayers(this, this.player, scale, 'sceneRealWorld');
  }

  /** One invisible tile per blocked cell of the grid (buildings, water, trees, benches...). */
  private createCollisions(map: RealWorldMap, scale: number) {
    const blankKey = `${KEY_PREFIX}blank`;
    if (!this.textures.exists(blankKey)) {
      this.textures.createCanvas(blankKey, map.tile, map.tile);
    }
    const cells = map.collision.map((row) => Array.from(row, (cell) => (cell === '1' ? 0 : -1)));
    const tilemap = this.make.tilemap({ data: cells, tileWidth: map.tile, tileHeight: map.tile });
    const tileset = tilemap.addTilesetImage(blankKey, blankKey, map.tile, map.tile);
    if (!tileset) {
      return;
    }
    const layer = tilemap.createLayer(0, tileset, 0, 0);
    if (!layer) {
      return;
    }
    layer.setScale(scale).setVisible(false);
    layer.setCollision(0);
    this.physics.add.collider(this.player, layer);
  }

  /** The data licence (ODbL) requires the credit to stay visible. */
  private addAttribution(text: string) {
    const size = Math.max(10, Math.round(4 * this.scaleOfTheGame));
    this.add
      .text(4, this.scale.height - 4, text, {
        fontFamily: 'Pixelify_Sans',
        fontSize: `${size}px`,
        color: '#ffffff',
        backgroundColor: 'rgba(0,0,0,0.55)',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0, 1)
      .setScrollFactor(0)
      .setDepth(30);
  }

  /**
   * A building hides the street behind it. When the player stands under one of these pieces, it
   * becomes see-through; it turns opaque again when the player leaves.
   */
  private fadeBuildingsHidingPlayer(time: number) {
    if (time - this.lastFadeCheck < 80) {
      return;
    }
    this.lastFadeCheck = time;
    const x = this.player.x / this.scaleOfTheGame;
    const y = this.player.y / this.scaleOfTheGame;
    for (const overlay of this.overlays) {
      const { data, image } = overlay;
      let hidden = false;
      if (x >= data.x - 6 && x < data.x + data.w + 6 && y >= data.y - 8 && y < data.y + data.h + 8) {
        hidden = SceneRealWorldService.PROBES.some(([dx, dy]) => {
          const px = Math.floor(x + dx - data.x);
          const py = Math.floor(y + dy - data.y);
          return (
            px >= 0 && py >= 0 && px < data.w && py < data.h &&
            (this.textures.getPixelAlpha(px, py, overlay.key, data.frame) ?? 0) > 0
          );
        });
      }
      const target = hidden ? 0.3 : 1;
      if (image.alpha !== target) {
        const next = image.alpha + Math.sign(target - image.alpha) * 0.18;
        image.setAlpha(hidden ? Math.max(target, next) : Math.min(target, next));
      }
    }
  }

  /** Points of the player sprite tested against the buildings: body centre, head, feet, sides. */
  private static readonly PROBES: [number, number][] = [
    [0, 0],
    [0, -6],
    [0, 6],
    [-5, 2],
    [5, 2],
  ];

  override update(time: number) {
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
    this.fadeBuildingsHidingPlayer(time);
  }
}
