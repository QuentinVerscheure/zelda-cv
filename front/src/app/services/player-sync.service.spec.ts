import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { PlayerSyncService } from './player-sync.service';
import { WebsocketPlayerService } from './websocket-player.service';
import { PlayerService } from '../game/core/player.service';
import { PlayerPositionDTO } from '../models/dto/top-players.dto';

describe('PlayerSyncService', () => {
  const other = { uuid: 'other', x: 10, y: 20, scene: 'sceneWorld' } as PlayerPositionDTO;

  let topPlayers$: BehaviorSubject<PlayerPositionDTO[]>;
  let createOrUpdateOtherPlayer: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    topPlayers$ = new BehaviorSubject<PlayerPositionDTO[]>([]);
    // each call creates a new fake sprite, or returns the one it was given
    createOrUpdateOtherPlayer = vi.fn(
      (_scene, _scale, _dto, existing?) => existing ?? { destroy: vi.fn() }
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: WebsocketPlayerService,
          useValue: {
            getUuid: () => 'me',
            setPlayerRef: vi.fn(),
            connect: vi.fn(),
            startSending: vi.fn(),
            topPlayers$,
          },
        },
        { provide: PlayerService, useValue: { createOrUpdateOtherPlayer } },
      ],
    });
  });

  const sync = (service: PlayerSyncService) =>
    service.syncPlayers({} as Phaser.Scene, {} as Phaser.Physics.Arcade.Sprite, 1, 'sceneWorld');

  it('creates a sprite for another player, then moves that same sprite', () => {
    const service = TestBed.inject(PlayerSyncService);
    sync(service);

    topPlayers$.next([other]);
    const sprite = createOrUpdateOtherPlayer.mock.results[0].value;
    expect(createOrUpdateOtherPlayer.mock.calls[0][3]).toBeUndefined();

    topPlayers$.next([{ ...other, x: 30 }]);
    expect(createOrUpdateOtherPlayer.mock.calls[1][3]).toBe(sprite);
  });

  it('does not show the local player', () => {
    sync(TestBed.inject(PlayerSyncService));
    topPlayers$.next([{ ...other, uuid: 'me' }]);

    expect(createOrUpdateOtherPlayer).not.toHaveBeenCalled();
  });

  it('creates the other players again when the scene restarts (theme switch)', () => {
    const service = TestBed.inject(PlayerSyncService);
    sync(service);
    topPlayers$.next([other]);
    const oldSprite = createOrUpdateOtherPlayer.mock.results[0].value;

    // the restarted scene calls syncPlayers again: Phaser destroyed the old sprites with it
    createOrUpdateOtherPlayer.mockClear();
    sync(service);

    expect(oldSprite.destroy).toHaveBeenCalled();
    // BehaviorSubject replays the last positions: the player comes back at once, in a new sprite
    expect(createOrUpdateOtherPlayer).toHaveBeenCalledTimes(1);
    expect(createOrUpdateOtherPlayer.mock.calls[0][3]).toBeUndefined();
  });
});
