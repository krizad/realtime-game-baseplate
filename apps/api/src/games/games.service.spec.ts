import { Test, TestingModule } from '@nestjs/testing';
import { GameType, RoomState, RoomStatus } from '@repo/types';
import { GamesService } from './games.service';
import { GameRegistry } from './core/game-registry';
import { GameAdapter, GameContext, GameAction } from './core/game-adapter';
import { PlayerSessionService } from './player-session.service';
import { PrivateStateService } from './private-state.service';
import { RoomTimerService } from './room-timer.service';

const FAKE_STATE = { count: 0 };

class FakeGameAdapter implements GameAdapter {
  readonly gameType = GameType.WHO_FIRST;
  private started = 0;
  private actions: string[] = [];

  defaultConfig(room: RoomState): void {
    room.config.maxRounds = 3;
  }

  initState(room: RoomState): void {
    (room as RoomState & { fakeState?: unknown }).fakeState = { ...FAKE_STATE };
  }

  startGame(ctx: GameContext) {
    this.started += 1;
    ctx.room.status = RoomStatus.PLAYING;
    return { room: ctx.room };
  }

  handleAction(ctx: GameContext, action: GameAction) {
    this.actions.push(action.type);
    ctx.room.status = RoomStatus.PLAYING;
    return ctx.room;
  }

  handleDisconnect(_ctx: GameContext): null {
    return null;
  }

  remapSocketIds(_room: RoomState, _old: string, _new: string): void {
    // no-op
  }

  resetGame(ctx: GameContext) {
    this.started = 0;
    this.actions = [];
    ctx.room.status = RoomStatus.LOBBY;
    this.initState(ctx.room);
    return ctx.room;
  }

  get startedCount() {
    return this.started;
  }
  get handledActions() {
    return this.actions;
  }
}

describe('GamesService (generic platform)', () => {
  let service: GamesService;
  let registry: GameRegistry;
  const adapter = new FakeGameAdapter();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GamesService,
        GameRegistry,
        PlayerSessionService,
        PrivateStateService,
        RoomTimerService,
      ],
    }).compile();

    service = module.get(GamesService);
    registry = module.get(GameRegistry);
    registry.register(adapter);
  });

  it('isRegistered reflects adapters', () => {
    expect(service.isRegistered(GameType.WHO_FIRST)).toBe(true);
    expect(service.isRegistered(GameType.SABOTEUR)).toBe(false);
  });

  it('createRoom seeds config + state via the adapter', () => {
    const room = service.createRoom('host-socket', GameType.WHO_FIRST);
    expect(room.status).toBe(RoomStatus.LOBBY);
    expect(room.config.maxRounds).toBe(3);
    expect((room as RoomState & { fakeState?: unknown }).fakeState).toEqual(FAKE_STATE);
  });

  it('joinRoom adds a player with color/avatar/session token', () => {
    const room = service.createRoom('host-socket', GameType.WHO_FIRST);
    const updated = service.joinRoom(room.code, {
      id: 'p1',
      name: 'Alice',
      socketId: 'p1',
    });
    expect(updated?.players).toHaveLength(1);
    expect(updated?.players[0].name).toBe('Alice');
    expect(updated?.players[0].color).toBeDefined();
    expect(updated?.players[0].avatar).toBeDefined();
    expect(service.getReconnectToken(room.code, 'p1')).toBeTruthy();
  });

  it('rejects duplicate player names', () => {
    const room = service.createRoom('host-socket', GameType.WHO_FIRST);
    service.joinRoom(room.code, { id: 'p1', name: 'Alice', socketId: 'p1' });
    const dup = service.joinRoom(room.code, { id: 'p2', name: 'Alice', socketId: 'p2' });
    expect(dup).toBeNull();
  });

  it('startGame delegates to the adapter and records the result', async () => {
    const room = service.createRoom('host-socket', GameType.WHO_FIRST);
    service.joinRoom(room.code, { id: 'p1', name: 'Alice', socketId: 'p1' });
    const result = await service.startGame(room.code, 'p1');
    expect(result?.room.status).toBe(RoomStatus.PLAYING);
    expect(adapter.startedCount).toBe(1);
  });

  it('handleGameAction delegates to the adapter', () => {
    const room = service.createRoom('host-socket', GameType.WHO_FIRST);
    service.joinRoom(room.code, { id: 'p1', name: 'Alice', socketId: 'p1' });
    const updated = service.handleGameAction(room.code, 'p1', {
      code: room.code,
      type: 'PRES',
    } as GameAction);
    expect(adapter.handledActions).toContain('PRES');
    expect(updated?.status).toBe(RoomStatus.PLAYING);
  });

  it('resetGame returns the room to the lobby via the adapter', () => {
    const room = service.createRoom('host-socket', GameType.WHO_FIRST);
    service.joinRoom(room.code, { id: 'p1', name: 'Alice', socketId: 'p1' });
    service.startGame(room.code, 'p1');
    const updated = service.resetGame(room.code, 'p1');
    expect(updated?.status).toBe(RoomStatus.LOBBY);
    expect(adapter.startedCount).toBe(0);
  });
});
