import { Injectable, NgZone } from '@angular/core';
import { MovementService } from '../../core/movement.service';
import { PlayerService } from '../../core/player.service';
import { ScaleOfTheGameService } from '../../core/scale-of-the-game.service';
import { LoadingScreenService } from '../../core/loading-screen.service';
import { PlayerSyncService } from '../../../services/player-sync.service';
import { ThemeService } from '../../../services/theme.service';
import { RealWorldTravelService } from '../../../services/real-world-travel.service';
import { RenderedTile, TileOverlay, WorldLabel } from './live/map-renderer';
import { MapTileService } from './live/map-tile.service';
import { BLOCK, latitudeOf, longitudeOf, TILE, worldX, worldY } from './live/world-grid';

/** Size of a collision cell, in map pixels. */
const CELL = 8;
const CELLS = TILE / CELL;
const TILES_PER_BLOCK = BLOCK / TILE;
/** Tiles are asked this far beyond the screen (map pixels), and freed when further than UNLOAD. */
const AHEAD = 640;
const UNLOAD = 1700;
/** Shop names are shown when the player is closer than this (map pixels). */
const LABEL_DISTANCE = 110;
/** A tile that could not be downloaded is asked again after this delay. */
const RETRY_MS = 20000;
/**
 * Positions are counted from a corner of a big square of the world grid (about 8 km): the numbers
 * stay small for the graphics card, and two visitors of the same square share the same origin, so
 * they see each other at the right place.
 */
const ORIGIN_STEP = 65536;
/** Place du Commerce, Nantes: where the boat arrives. */
const DEFAULT_START = { lat: 47.2133663, lon: -1.557954 };
const WAIT_TEXTURE = 'rwl_wait';
const ERROR_TEXTURE = 'rwl_error';

type TileState = 'wanted' | 'drawing' | 'ready' | 'error';

interface OverlaySprite {
  image: Phaser.GameObjects.Image;
  data: TileOverlay;
  /** world pixel of the top left corner of its tile */
  tileLeft: number;
  tileTop: number;
  key: string;
  frame: string;
}

/** A tile of the world around the player: waiting to be drawn, or on display. */
interface Tile {
  x: number;
  y: number;
  state: TileState;
  retryAt: number;
  /** hatched square shown while the tile is not there, and the wall that keeps the player out of it */
  placeholder?: Phaser.GameObjects.TileSprite;
  wall?: Phaser.GameObjects.Zone;
  wallCollider?: Phaser.Physics.Arcade.Collider;
  objects: Phaser.GameObjects.GameObject[];
  textures: string[];
  tilemap?: Phaser.Tilemaps.Tilemap;
  collider?: Phaser.Physics.Arcade.Collider;
  collision?: Uint8Array;
  overlays: OverlaySprite[];
  labels: WorldLabel[];
}

/**
 * The real world, reached with the boat of the island or the menu "Voyager"
 * (`game/realworld?lat=..&lon=..`), drawn by the browser as the player walks.
 * The world is cut into tiles of about 125 m. The tiles around the screen are asked to a Web
 * Worker, which downloads the raw OpenStreetMap data (from the server of the site, else from the
 * public services) and draws them. A tile that is not there yet is shown hatched and the player
 * cannot enter it: nobody walks in the void, and no building appears on top of the player.
 */
@Injectable({
  providedIn: 'root',
})
export class SceneRealWorldService extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private scaleOfTheGame: number = ScaleOfTheGameService.getScaleOfTheGame() * 0.375;
  private tiles = new Map<string, Tile>();
  private originX = 0;
  private originY = 0;
  private start = { x: 0, y: 0 };
  /** false until the tile of the arrival point is drawn: the player waits */
  private arrived = false;
  /** where the player stands, kept for a restart in place */
  private lastPosition?: { lat: number; lon: number };
  private lastTileCheck = 0;
  private lastFadeCheck = 0;
  private lastLabelCheck = 0;
  private labelTexts = new Map<WorldLabel, Phaser.GameObjects.Text>();
  private message!: {
    box: Phaser.GameObjects.Rectangle;
    title: Phaser.GameObjects.Text;
    detail: Phaser.GameObjects.Text;
    retry: Phaser.GameObjects.Text;
    shown: TileState | null;
  };

  constructor(
    private movementService: MovementService,
    private playerService: PlayerService,
    private playerSyncService: PlayerSyncService,
    private theme: ThemeService,
    private travel: RealWorldTravelService,
    private loadingScreen: LoadingScreenService,
    private mapTiles: MapTileService,
    private zone: NgZone
  ) {
    super({ key: 'sceneRealWorld' });
  }

  init(data?: { lat?: number; lon?: number; district?: string; x?: number }) {
    // arrival: the coordinates asked, else a known place named by its id (links of the first
    // version), else where the player stood when the scene restarts in place (change of theme),
    // else the default place (boat of the island)
    const known = this.travel.find(data?.district);
    const here = data?.x === undefined && !data?.district ? this.lastPosition : undefined;
    const given = Number.isFinite(data?.lat) && Number.isFinite(data?.lon);
    const lat = given ? (data?.lat as number) : (known?.lat ?? here?.lat ?? DEFAULT_START.lat);
    const lon = given ? (data?.lon as number) : (known?.lon ?? here?.lon ?? DEFAULT_START.lon);
    // (the projection has no poles: the far north and south are out of reach)
    this.start = { x: worldX(Math.max(-180, Math.min(180, lon))), y: worldY(Math.max(-84, Math.min(84, lat))) };
    this.originX = Math.floor(this.start.x / ORIGIN_STEP) * ORIGIN_STEP;
    this.originY = Math.floor(this.start.y / ORIGIN_STEP) * ORIGIN_STEP;
    this.tiles = new Map();
    this.labelTexts = new Map();
    this.arrived = false;
  }

  preload() {
    this.loadingScreen.show(this, 'Chargement du monde');
    if (!this.textures.exists(this.theme.textureKey('linkDefault'))) {
      this.load.atlas(
        this.theme.textureKey('linkDefault'),
        this.theme.assetUrl('assets/game/Links_Default.png'),
        'assets/game/Links_Default.json'
      );
    }
  }

  create() {
    const scale = this.scaleOfTheGame;
    this.cameras.main.setBackgroundColor(0x1c1c28);
    this.createPlaceholderTexture(WAIT_TEXTURE, [232, 188, 80]);
    this.createPlaceholderTexture(ERROR_TEXTURE, [216, 96, 96]);

    this.player = this.playerService.createPlayer(
      this.player,
      this,
      scale,
      (this.start.x - this.originX) * scale,
      (this.start.y - this.originY) * scale,
      'walkingDown/frame0001'
    );
    // until the map of the arrival point is drawn, the player does not exist for the visitor: it
    // is hidden and cannot move (a tap would else walk it through buildings that are not there yet)
    this.player.setVisible(false);
    (this.player.body as Phaser.Physics.Arcade.Body).moves = false;
    this.movementService.initializeInput(this, this.player, scale);
    // the real world is big: the player walks faster than on the island
    this.movementService.setSpeedFactor(1.4);

    this.createMessage();
    this.addAttribution('Données : OpenStreetMap et ses contributeurs');

    // the menu can send the player to any coordinates: the scene starts again there
    this.travel.open((lat, lon) => this.scene.restart({ lat, lon }));
    // entered with the boat: the URL names the real world, so the links of the menu to the island work
    this.zone.run(() => this.travel.showInUrl());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.arrived) {
        const { x, y } = this.position;
        this.lastPosition = { lat: latitudeOf(y), lon: longitudeOf(x) };
      }
      this.travel.close();
      this.tiles.forEach((tile) => this.unload(tile));
      this.tiles.clear();
      this.mapTiles.stop();
    });
    this.manageTiles(0);
  }

  // ---------------------------------------------------------------------------------------------
  // tiles around the player
  // ---------------------------------------------------------------------------------------------

  /** World pixel of the player. */
  private get position() {
    return { x: this.player.x / this.scaleOfTheGame + this.originX, y: this.player.y / this.scaleOfTheGame + this.originY };
  }

  /** Asks the tiles around the screen, frees the far ones, and gives the worker its next tile. */
  private manageTiles(time: number) {
    const { x, y } = this.position;
    const halfWidth = this.scale.width / this.scaleOfTheGame / 2;
    const halfHeight = this.scale.height / this.scaleOfTheGame / 2;
    const range = (reach: number) => ({
      x0: Math.floor((x - halfWidth - reach) / TILE),
      x1: Math.floor((x + halfWidth + reach) / TILE),
      y0: Math.floor((y - halfHeight - reach) / TILE),
      y1: Math.floor((y + halfHeight + reach) / TILE),
    });
    const near = range(AHEAD);
    for (let ty = near.y0; ty <= near.y1; ty++) {
      for (let tx = near.x0; tx <= near.x1; tx++) {
        if (!this.tiles.has(`${tx}/${ty}`)) {
          this.tiles.set(`${tx}/${ty}`, this.wait(tx, ty));
        }
      }
    }
    const far = range(UNLOAD);
    this.tiles.forEach((tile, key) => {
      // (a tile being drawn is kept: its result is on its way)
      if (tile.state !== 'drawing' && (tile.x < far.x0 || tile.x > far.x1 || tile.y < far.y0 || tile.y > far.y1)) {
        this.unload(tile);
        this.tiles.delete(key);
      }
      if (tile.state === 'error' && time >= tile.retryAt) {
        this.setState(tile, 'wanted');
      }
    });

    if (this.mapTiles.busy) {
      return;
    }
    // the worker draws one tile at a time: the nearest to the player first
    let next: Tile | null = null;
    let best = Infinity;
    this.tiles.forEach((tile) => {
      const distance = Math.hypot((tile.x + 0.5) * TILE - x, (tile.y + 0.5) * TILE - y);
      if (tile.state === 'wanted' && distance < best) {
        best = distance;
        next = tile;
      }
    });
    if (next) {
      this.draw(next);
    }
  }

  private draw(tile: Tile) {
    this.setState(tile, 'drawing');
    this.mapTiles
      .render(tile.x, tile.y)
      .then((drawn) => {
        if (this.tiles.get(`${tile.x}/${tile.y}`) === tile && this.scene.isActive()) {
          this.show(tile, drawn);
        }
      })
      .catch(() => {
        if (!this.scene.isActive()) {
          return;
        }
        // the map data comes by blocks of 4 x 4 tiles: the other tiles of the block would fail the
        // same way, they wait too instead of asking the map services again at once
        const blockOf = (other: Tile) => `${Math.floor(other.x / TILES_PER_BLOCK)}/${Math.floor(other.y / TILES_PER_BLOCK)}`;
        this.tiles.forEach((other) => {
          if (other === tile || (other.state === 'wanted' && blockOf(other) === blockOf(tile))) {
            other.retryAt = this.time.now + RETRY_MS;
            this.setState(other, 'error');
          }
        });
      });
  }

  private setState(tile: Tile, state: TileState) {
    tile.state = state;
    tile.placeholder?.setTexture(state === 'error' ? ERROR_TEXTURE : WAIT_TEXTURE);
  }

  /** A tile that is not drawn yet: a hatched square the player cannot enter. */
  private wait(tileX: number, tileY: number): Tile {
    const scale = this.scaleOfTheGame;
    const size = TILE * scale;
    const left = (tileX * TILE - this.originX) * scale;
    const top = (tileY * TILE - this.originY) * scale;
    const placeholder = this.add.tileSprite(left, top, size, size, WAIT_TEXTURE).setOrigin(0, 0).setDepth(1);
    placeholder.setTileScale(scale);
    const wall = this.add.zone(left + size / 2, top + size / 2, size, size);
    this.physics.add.existing(wall, true);
    const wallCollider = this.physics.add.collider(this.player, wall);
    return { x: tileX, y: tileY, state: 'wanted', retryAt: 0, placeholder, wall, wallCollider, objects: [], textures: [], overlays: [], labels: [] };
  }

  /** Displays a tile the worker has drawn, in place of its hatched square. */
  private show(tile: Tile, drawn: RenderedTile) {
    const scale = this.scaleOfTheGame;
    const left = (tile.x * TILE - this.originX) * scale;
    const top = (tile.y * TILE - this.originY) * scale;
    const prefix = `rwl_${tile.x}_${tile.y}_`;
    const texture = (name: string, width: number, height: number, pixels: Uint8ClampedArray) => {
      const key = prefix + name;
      if (this.textures.exists(key)) {
        this.textures.remove(key);
      }
      const canvas = this.textures.createCanvas(key, width, height) as Phaser.Textures.CanvasTexture;
      // a copy on a plain buffer: the type of ImageData does not accept every kind of buffer
      canvas.context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
      canvas.refresh();
      tile.textures.push(key);
      return canvas;
    };

    texture('ground', TILE, TILE, drawn.ground);
    // one screen pixel of overlap: while the camera moves, a thin line showed between two tiles
    const size = TILE * scale + 1;
    tile.objects.push(this.add.image(left, top, prefix + 'ground').setOrigin(0, 0).setDisplaySize(size, size).setDepth(0));

    // buildings in front of the player, then foliage and shelters above everything
    if (drawn.atlas) {
      const atlas = texture('over', drawn.atlas.width, drawn.atlas.height, drawn.atlas.pixels);
      drawn.overlays.forEach((over, index) => {
        const frame = `o${index}`;
        atlas.add(frame, 0, over.atlasX, over.atlasY, over.w, over.h);
        const image = this.add
          .image(left + over.x * scale, top + over.y * scale, prefix + 'over', frame)
          .setOrigin(0, 0)
          .setScale(scale)
          .setDepth(12);
        tile.objects.push(image);
        tile.overlays.push({ image, data: over, tileLeft: tile.x * TILE, tileTop: tile.y * TILE, key: prefix + 'over', frame });
      });
    }
    if (drawn.top) {
      texture('top', TILE, TILE, drawn.top);
      tile.objects.push(this.add.image(left, top, prefix + 'top').setOrigin(0, 0).setScale(scale).setDepth(14));
    }

    // one invisible tile per blocked cell (buildings, water, trees, benches...)
    const blankKey = `rw_blank_${CELL}`;
    if (!this.textures.exists(blankKey)) {
      this.textures.createCanvas(blankKey, CELL, CELL);
    }
    const rows: number[][] = [];
    for (let row = 0; row < CELLS; row++) {
      rows.push(Array.from(drawn.collision.subarray(row * CELLS, (row + 1) * CELLS), (cell) => (cell ? 0 : -1)));
    }
    tile.tilemap = this.make.tilemap({ data: rows, tileWidth: CELL, tileHeight: CELL });
    const tileset = tile.tilemap.addTilesetImage(blankKey, blankKey, CELL, CELL);
    const layer = tileset ? tile.tilemap.createLayer(0, tileset, left, top) : null;
    if (layer) {
      layer.setScale(scale).setVisible(false);
      layer.setCollision(0);
      tile.collider = this.physics.add.collider(this.player, layer);
    }
    tile.collision = drawn.collision;
    tile.labels = drawn.labels;

    this.removePlaceholder(tile);
    tile.state = 'ready';
    if (!this.arrived && tile.x === Math.floor(this.start.x / TILE) && tile.y === Math.floor(this.start.y / TILE)) {
      this.arrive();
    }
  }

  private removePlaceholder(tile: Tile) {
    tile.wallCollider?.destroy();
    tile.wall?.destroy();
    tile.placeholder?.destroy();
    tile.wallCollider = tile.wall = tile.placeholder = undefined;
  }

  private unload(tile: Tile) {
    this.removePlaceholder(tile);
    tile.collider?.destroy();
    tile.tilemap?.destroy();
    tile.objects.forEach((object) => object.destroy());
    tile.textures.forEach((key) => this.textures.exists(key) && this.textures.remove(key));
    tile.labels.forEach((label) => {
      this.labelTexts.get(label)?.destroy();
      this.labelTexts.delete(label);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // arrival
  // ---------------------------------------------------------------------------------------------

  /** True when a collision cell (world pixels / 8) is free on a tile on display. */
  private isFree(cellX: number, cellY: number): boolean {
    const tile = this.tiles.get(`${Math.floor(cellX / CELLS)}/${Math.floor(cellY / CELLS)}`);
    if (!tile?.collision) {
      return false;
    }
    const x = ((cellX % CELLS) + CELLS) % CELLS;
    const y = ((cellY % CELLS) + CELLS) % CELLS;
    return tile.collision[y * CELLS + x] === 0;
  }

  /** True when at least `wanted` free cells can be reached from this one: not a nook. */
  private hasRoom(cellX: number, cellY: number, wanted: number): boolean {
    const seen = new Set<string>([`${cellX}/${cellY}`]);
    const queue: [number, number][] = [[cellX, cellY]];
    while (queue.length && seen.size < wanted) {
      const [x, y] = queue.pop() as [number, number];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const key = `${x + dx}/${y + dy}`;
        if (!seen.has(key) && this.isFree(x + dx, y + dy)) {
          seen.add(key);
          queue.push([x + dx, y + dy]);
        }
      }
    }
    return seen.size >= wanted;
  }

  /** The tile of the arrival point is drawn: the player is put on the nearest free place of it. */
  private arrive() {
    const cellX = Math.floor(this.start.x / CELL);
    const cellY = Math.floor(this.start.y / CELL);
    const free = (x: number, y: number) => [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => this.isFree(x + dx, y + dy)));
    let found: [number, number] | null = null;
    for (let radius = 0; radius < CELLS && !found; radius++) {
      for (let dy = -radius; dy <= radius && !found; dy++) {
        for (let dx = -radius; dx <= radius && !found; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === radius && free(cellX + dx, cellY + dy) && this.hasRoom(cellX + dx, cellY + dy, 400)) {
            found = [cellX + dx, cellY + dy];
          }
        }
      }
    }
    const [x, y] = found ?? [cellX, cellY];
    const scale = this.scaleOfTheGame;
    (this.player.body as Phaser.Physics.Arcade.Body).reset(((x + 0.5) * CELL - this.originX) * scale, ((y + 0.5) * CELL - this.originY) * scale);
    (this.player.body as Phaser.Physics.Arcade.Body).moves = true;
    this.movementService.stopMovement(this.player);
    this.player.setVisible(true);
    this.arrived = true;
    // one multiplayer room per big square of the grid: its visitors share the same origin
    this.playerSyncService.syncPlayers(this, this.player, scale, `sceneRealWorld:${this.originX / ORIGIN_STEP}:${this.originY / ORIGIN_STEP}`);
  }

  // ---------------------------------------------------------------------------------------------
  // waiting: hatched tiles and message
  // ---------------------------------------------------------------------------------------------

  /** Square of 128 map pixels, clearly not the map: dark, hatched, with an hourglass. */
  private createPlaceholderTexture(key: string, [r, g, b]: [number, number, number]) {
    if (this.textures.exists(key)) {
      return;
    }
    const size = 128;
    const canvas = this.textures.createCanvas(key, size, size) as Phaser.Textures.CanvasTexture;
    const context = canvas.context;
    context.fillStyle = '#1c1c28';
    context.fillRect(0, 0, size, size);
    context.fillStyle = '#2c2e42';
    for (let y = 0; y < size; y++) {
      for (let x = (16 - (y % 16)) % 16; x < size; x += 16) {
        context.fillRect(x, y, 1, 1);
      }
    }
    context.fillStyle = '#3c3e58';
    context.fillRect(0, 0, size, 1);
    context.fillRect(0, 0, 1, size);
    const hourglass = ['kkkkkkkkk', 'kwwwwwwwk', '.kwwwwwk.', '..kwwwk..', '...kwk...', '..kw.wk..', '.kw.w.wk.', 'kwwwwwwwk', 'kkkkkkkkk'];
    hourglass.forEach((row, j) =>
      Array.from(row).forEach((letter, i) => {
        if (letter !== '.') {
          context.fillStyle = letter === 'k' ? '#787ca0' : `rgb(${r},${g},${b})`;
          context.fillRect(60 + i, 60 + j, 1, 1);
        }
      })
    );
    canvas.refresh();
  }

  private createMessage() {
    const width = Math.min(this.scale.width * 0.88, 460);
    const x = this.scale.width / 2;
    const style = { fontFamily: 'Pixelify_Sans', color: '#f0f0e8', align: 'center', wordWrap: { width: width - 24 } };
    const box = this.add.rectangle(x, 70, width, 10, 0x1c1c28, 0.92).setOrigin(0.5, 0).setStrokeStyle(2, 0xe8bc50);
    const title = this.add.text(x, 82, '', { ...style, fontSize: '22px' }).setOrigin(0.5, 0);
    const detail = this.add.text(x, 0, '', { ...style, fontSize: '14px', color: '#c8ccdc' }).setOrigin(0.5, 0);
    const retry = this.add
      .text(x, 0, 'Réessayer', { fontFamily: 'Pixelify_Sans', fontSize: '18px', color: '#1c1c28', backgroundColor: '#f0f0e8', padding: { x: 14, y: 6 } })
      .setOrigin(0.5, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.tiles.forEach((tile) => tile.state === 'error' && this.setState(tile, 'wanted')));
    [box, title, detail, retry].forEach((object) => object.setScrollFactor(0).setDepth(40).setVisible(false));
    this.message = { box, title, detail, retry, shown: null };
  }

  /**
   * Tells why the player cannot go on: the map of the tile ahead is still being drawn, or the map
   * services do not answer. Nothing is shown when the player is not against a missing tile.
   */
  private updateMessage() {
    let state: TileState | null = null;
    if (!this.arrived) {
      state = this.tiles.get(`${Math.floor(this.start.x / TILE)}/${Math.floor(this.start.y / TILE)}`)?.state ?? 'wanted';
    } else {
      const { x, y } = this.position;
      const reach = 22;
      for (const [dx, dy] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach]]) {
        const tile = this.tiles.get(`${Math.floor((x + dx) / TILE)}/${Math.floor((y + dy) / TILE)}`);
        if (tile && tile.state !== 'ready' && state !== 'error') {
          state = tile.state;
        }
      }
    }
    const shown = state === null ? null : state === 'error' ? 'error' : 'wanted';
    if (shown === this.message.shown) {
      return;
    }
    this.message.shown = shown;
    const { box, title, detail, retry } = this.message;
    [box, title].forEach((object) => object.setVisible(shown !== null));
    detail.setVisible(false);
    retry.setVisible(shown === 'error');
    if (shown === null) {
      return;
    }
    const failed = shown === 'error';
    title.setText(failed ? 'Carte indisponible' : 'Chargement de la carte...');
    detail.setText(failed ? 'Le service de cartes ne répond pas pour le moment.' : '');
    detail.setVisible(failed);
    detail.setY(title.y + title.height + 6);
    retry.setY(detail.y + detail.height + 10);
    box.setStrokeStyle(2, failed ? 0xd86060 : 0xe8bc50);
    box.setSize(box.width, (failed ? retry.y + retry.height : title.y + title.height) + 12 - box.y);
  }

  // ---------------------------------------------------------------------------------------------
  // what the scene shares with the districts made beforehand
  // ---------------------------------------------------------------------------------------------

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

  /** Names of the shops: written next to the player only, the nearest first and without overlap. */
  private showNearbyShopNames(time: number) {
    if (time - this.lastLabelCheck < 150) {
      return;
    }
    this.lastLabelCheck = time;
    const scale = this.scaleOfTheGame;
    const { x, y } = this.position;
    const near: { label: WorldLabel; distance: number }[] = [];
    this.tiles.forEach((tile) =>
      tile.labels.forEach((label) => {
        const distance = Math.hypot(label.x - x, label.y - y);
        if (distance < LABEL_DISTANCE) {
          near.push({ label, distance });
        }
      })
    );
    near.sort((a, b) => a.distance - b.distance);
    const shown: Phaser.Geom.Rectangle[] = [];
    const visible = new Set<WorldLabel>();
    for (const { label } of near) {
      let text = this.labelTexts.get(label);
      if (!text) {
        text = this.add
          .text((label.x - this.originX) * scale, (label.y - this.originY) * scale, label.name, {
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

  /** A building hides the street behind it: its pieces become see-through when the player stands under them. */
  private fadeBuildingsHidingPlayer(time: number) {
    if (time - this.lastFadeCheck < 80) {
      return;
    }
    this.lastFadeCheck = time;
    const { x: worldPx, y: worldPy } = this.position;
    this.tiles.forEach((tile) => {
      for (const overlay of tile.overlays) {
        const { data, image } = overlay;
        const x = worldPx - overlay.tileLeft;
        const y = worldPy - overlay.tileTop;
        let hidden = false;
        if (x >= data.x - 6 && x < data.x + data.w + 6 && y >= data.y - 8 && y < data.y + data.h + 8) {
          hidden = SceneRealWorldService.PROBES.some(([dx, dy]) => {
            const px = Math.floor(x + dx - data.x);
            const py = Math.floor(y + dy - data.y);
            return (
              px >= 0 && py >= 0 && px < data.w && py < data.h &&
              (this.textures.getPixelAlpha(px, py, overlay.key, overlay.frame) ?? 0) > 0
            );
          });
        }
        const target = hidden ? 0.3 : 1;
        if (image.alpha !== target) {
          const next = image.alpha + Math.sign(target - image.alpha) * 0.18;
          image.setAlpha(hidden ? Math.max(target, next) : Math.min(target, next));
        }
      }
    });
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
    if (this.arrived) {
      this.movementService.movePlayer(this.player, this.scaleOfTheGame, this);
      this.fadeBuildingsHidingPlayer(time);
      this.showNearbyShopNames(time);
    }
    if (time - this.lastTileCheck >= 200) {
      this.lastTileCheck = time;
      this.manageTiles(time);
    }
    this.updateMessage();
  }
}
