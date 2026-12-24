import { Injectable, NgZone } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { PlayerService } from '../../core/player.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';
import { LoadingScreenService } from '../../core/loading-screen.service';
import { RealWorldLabel, RealWorldMap, RealWorldOverlay } from '../../../models/real-world-map.model';
import { RealWorldPlace, RealWorldTravelService } from '../../../services/real-world-travel.service';
import { LiveDistrictService } from './live/live-district.service';

/** Folder of the generated districts: one sub-folder each, made by tools/real-world (see its README). */
const DISTRICTS_URL = 'assets/game/realworld/';
/** Shop names are shown when the player is closer than this (map pixels). */
const LABEL_DISTANCE = 110;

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
  private map!: RealWorldMap;
  private labelTexts = new Map<RealWorldLabel, Phaser.GameObjects.Text>();
  private lastLabelCheck = 0;
  private district = '';
  /** keys of the textures of the district on display, removed when the scene stops */
  private districtTextures: string[] = [];
  /** trial: the district is drawn by the browser from raw map data (see LiveDistrictService) */
  private live = false;
  /** true while the district is being drawn: there is no player yet */
  private drawing = false;

  private get mapUrl() {
    return `${DISTRICTS_URL}${this.district}/`;
  }
  private get mapKey() {
    return `realWorldMap_${this.live ? 'live_' : ''}${this.district}`;
  }
  private get keyPrefix() {
    return `rw_${this.live ? 'live_' : ''}${this.district}_`;
  }

  constructor(
    private movementService: MovementService,
    private playerService: PlayerService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService,
    private travel: RealWorldTravelService,
    private zone: NgZone,
    private loadingScreen: LoadingScreenService,
    private liveDistrict: LiveDistrictService
  ) {
    super({ key: 'sceneRealWorld' });
  }

  /** Phaser calls it before preload(): the district decides which files are loaded. */
  init(data?: { district?: string; live?: boolean }) {
    this.district = data?.district || this.travel.defaultDistrict;
    this.live = !!data?.live;
    this.districtTextures = [];
  }

  preload() {
    this.loadingScreen.show(this, 'Chargement du quartier');
    // (already there when the scene restarts after drawing a district)
    if (!this.textures.exists(this.theme.textureKey('linkDefault'))) {
      this.load.atlas(
        this.theme.textureKey('linkDefault'),
        this.theme.assetUrl('assets/game/Links_Default.png'),
        'assets/game/Links_Default.json'
      );
    }

    if (this.live) {
      return; // nothing to download here: create() draws the district
    }
    // the list of images is in map.json: they are added to the loading queue once it is read
    if (this.cache.json.has(this.mapKey)) {
      this.loadMapImages(this.cache.json.get(this.mapKey));
    } else {
      this.load.once(`filecomplete-json-${this.mapKey}`, (_key: string, _type: string, map: RealWorldMap) =>
        this.loadMapImages(map)
      );
      this.load.json(this.mapKey, `${this.mapUrl}map.json`);
    }
  }

  private loadMapImages(map: RealWorldMap) {
    [...map.ground, ...map.top].forEach((chunk) => {
      this.districtTextures.push(this.keyPrefix + chunk.key);
      this.load.image(this.keyPrefix + chunk.key, `${this.mapUrl}${chunk.key}.png`);
    });
    for (let i = 0; i < map.overAtlases; i++) {
      this.districtTextures.push(`${this.keyPrefix}over_${i}`);
      this.load.atlas(`${this.keyPrefix}over_${i}`, `${this.mapUrl}over_${i}.png`, `${this.mapUrl}over_${i}.json`);
    }
  }

  /**
   * Trial: the browser draws the district from raw map data, then the scene restarts and finds
   * the map and its textures as if they had been downloaded.
   */
  private drawDistrict(data: object) {
    const message = this.add
      .text(this.scale.width / 2, this.scale.height / 2, 'Dessin de la carte...', {
        fontFamily: 'Pixelify_Sans',
        fontSize: '24px',
        color: '#f0f0e8',
        align: 'center',
        wordWrap: { width: this.scale.width * 0.8 },
      })
      .setOrigin(0.5);
    this.cameras.main.setBackgroundColor(0x1c1c28);
    const district = this.district;
    const started = performance.now();
    this.liveDistrict
      .render(district)
      .then((drawn) => {
        if (!this.scene.isActive() || this.district !== district || !this.live) {
          return; // the player left while the map was drawn
        }
        this.liveDistrict.addTextures(this, drawn, this.keyPrefix);
        const seconds = ((performance.now() - started) / 1000).toFixed(1);
        this.cache.json.add(this.mapKey, this.liveDistrict.mapOf(drawn, `dessiné par le navigateur en ${seconds} s`));
        this.scene.restart(data);
      })
      .catch((error) => {
        console.error(error);
        message.setText('Ce quartier ne peut pas être dessiné ici.\nLe menu permet de revenir sur l\'île.');
      });
  }

  create(data: { x?: number; y?: number; lat?: number; lon?: number }) {
    this.drawing = this.live && !this.cache.json.has(this.mapKey);
    if (this.drawing) {
      this.drawDistrict(data);
      return;
    }
    const map: RealWorldMap = this.cache.json.get(this.mapKey);
    if (this.live) {
      this.districtTextures = [...map.ground, ...map.top].map((chunk) => this.keyPrefix + chunk.key);
      for (let i = 0; i < map.overAtlases; i++) {
        this.districtTextures.push(`${this.keyPrefix}over_${i}`);
      }
    }
    this.map = map;
    this.labelTexts.clear();
    const scale = this.scaleOfTheGame;

    map.ground.forEach((chunk) => {
      const image = this.add
        .image(Math.floor(chunk.x * scale), Math.floor(chunk.y * scale), this.keyPrefix + chunk.key)
        .setOrigin(0, 0)
        .setScale(scale);
      // one screen pixel of overlap: with a fractional scale, a thin line showed between two chunks
      image.setDisplaySize(Math.ceil(image.displayWidth) + 1, Math.ceil(image.displayHeight) + 1);
    });

    this.player = this.playerService.createPlayer(
      this.player,
      this,
      scale,
      map.spawn.x * scale,
      map.spawn.y * scale,
      'walkingDown/frame0001'
    );
    this.physics.world.setBounds(0, 0, map.width * scale, map.height * scale);
    this.player.setCollideWorldBounds(true);
    this.cameras.main.setBounds(0, 0, map.width * scale, map.height * scale);

    this.createCollisions(map, scale);

    // buildings in front of the player, then foliage and shelters above everything
    this.overlays = map.over.map((over) => {
      const key = `${this.keyPrefix}over_${over.atlas}`;
      const image = this.add
        .image(over.x * scale, over.y * scale, key, over.frame)
        .setOrigin(0, 0)
        .setScale(scale)
        .setDepth(12);
      return { image, data: over, key };
    });
    map.top.forEach((chunk) =>
      this.add
        .image(chunk.x * scale, chunk.y * scale, this.keyPrefix + chunk.key)
        .setOrigin(0, 0)
        .setScale(scale)
        .setDepth(14)
    );

    this.movementService.initializeInput(this, this.player, scale);
    // the real world is big: the player walks faster than on the island
    this.movementService.setSpeedFactor(1.4);

    // the menu lists the places of the district (the way back to the island is in the menu too)
    this.travel.open(
      this.district,
      map.places,
      (place) => this.teleportTo(place),
      (latitude, longitude) => this.locate(latitude, longitude)
    );
    // Phaser runs outside Angular: the menu and the router are updated inside its zone
    this.zone.run(() => this.travel.showDistrictInUrl(this.district));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.travel.close();
      // a district is several big images: they are freed when the player leaves it
      this.districtTextures.forEach((key) => this.textures.exists(key) && this.textures.remove(key));
      if (this.live) {
        this.cache.json.remove(this.mapKey); // drawn again at the next visit
      }
    });

    // arrival at real coordinates asked from the menu
    const arrival = data?.lat != null && data?.lon != null ? this.locate(data.lat, data.lon) : null;
    if (arrival) {
      this.teleportTo(arrival);
    }

    this.addAttribution(this.live ? `${map.attribution} (${map.name})` : map.attribution);

    // one multiplayer room per district
    this.playerSyncService.syncPlayers(this, this.player, scale, `sceneRealWorld:${this.district}`);
  }

  /** One invisible tile per blocked cell of the grid (buildings, water, trees, benches...). */
  private createCollisions(map: RealWorldMap, scale: number) {
    const blankKey = `rw_blank_${map.tile}`;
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

  /**
   * Real coordinates to map pixels, with the projection of tools/real-world/render.py (flat
   * around the centre of the district); null when the district does not cover them.
   */
  private locate(latitude: number, longitude: number): RealWorldPlace | null {
    const { lat, lon, width, height, tile, metersPerTile } = this.map;
    const pixelsPerMeter = 16 / metersPerTile; // metersPerTile is given for the 16px drawing tiles
    const x = (longitude - lon) * Math.cos((lat * Math.PI) / 180) * 111320 * pixelsPerMeter + width / 2;
    const y = -(latitude - lat) * 110540 * pixelsPerMeter + height / 2;
    const margin = 2 * tile;
    if (x < margin || y < margin || x > width - margin || y > height - margin) {
      return null;
    }
    return { name: '', x, y };
  }

  /** Moves the player to a place of the menu, on the nearest free cell of the collision grid. */
  private teleportTo(place: RealWorldPlace) {
    const { tile, collision } = this.map;
    const free = (cx: number, cy: number) =>
      [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => collision[cy + dy]?.[cx + dx] === '0'));
    const cx0 = Math.floor(place.x / tile);
    const cy0 = Math.floor(place.y / tile);
    for (let radius = 0; radius < 60; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === radius && free(cx0 + dx, cy0 + dy)) {
            const x = (cx0 + dx + 0.5) * tile * this.scaleOfTheGame;
            const y = (cy0 + dy + 0.5) * tile * this.scaleOfTheGame;
            (this.player.body as Phaser.Physics.Arcade.Body).reset(x, y);
            this.movementService.stopMovement(this.player);
            return;
          }
        }
      }
    }
  }

  /**
   * Names of the shops: written in the game font next to the player only, the nearest first and
   * without overlap (drawn in the pixel art, they were unreadable once the map is zoomed out).
   */
  private showNearbyShopNames(time: number) {
    if (time - this.lastLabelCheck < 150) {
      return;
    }
    this.lastLabelCheck = time;
    const scale = this.scaleOfTheGame;
    const x = this.player.x / scale;
    const y = this.player.y / scale;
    const near = (this.map.labels ?? [])
      .map((label) => ({ label, distance: Math.hypot(label.x - x, label.y - y) }))
      .filter((item) => item.distance < LABEL_DISTANCE)
      .sort((a, b) => a.distance - b.distance);
    const shown: Phaser.Geom.Rectangle[] = [];
    const visible = new Set<RealWorldLabel>();
    for (const { label } of near) {
      let text = this.labelTexts.get(label);
      if (!text) {
        text = this.add
          .text(label.x * scale, label.y * scale, label.name, {
            fontFamily: 'Pixelify_Sans',
            fontSize: `${Math.max(12, Math.round(9 * scale))}px`,
            color: '#ffffff',
            backgroundColor: 'rgba(0,0,0,0.65)',
            padding: { x: 4, y: 2 },
          })
          .setOrigin(0.5, 1)
          .setDepth(25);
        this.labelTexts.set(label, text);
      }
      const bounds = text.getBounds();
      if (shown.length < 5 && !shown.some((other) => Phaser.Geom.Intersects.RectangleToRectangle(other, bounds))) {
        shown.push(bounds);
        visible.add(label);
      }
    }
    this.labelTexts.forEach((text, label) => text.setVisible(visible.has(label)));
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
    if (this.drawing) {
      return;
    }
    this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
    this.fadeBuildingsHidingPlayer(time);
    this.showNearbyShopNames(time);
  }
}
