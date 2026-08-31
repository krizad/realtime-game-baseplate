import { GameType, RoomState, RoomStatus } from '@repo/types';
import { WhoFirstAdapter } from './who-first.adapter';
import { GameContext } from '../core/game-adapter';

function makeRoom(hostId = 'host-1'): RoomState {
  return {
    id: 'room-id',
    gameType: GameType.WHO_FIRST,
    code: 'ABCDEF',
    status: RoomStatus.LOBBY,
    roomHostId: hostId,
    players: [
      { id: 'p1', name: 'Host', socketId: 'host-1', score: 0, roomId: 'room-id', connected: true },
      { id: 'p2', name: 'Alice', socketId: 'p2', score: 0, roomId: 'room-id', connected: true },
    ],
    createdAt: new Date(),
    config: { hostSelection: 'ROUND_ROBIN', timerMin: 5, language: 'en', whoFirstPenalty: true },
  };
}

function ctx(room: RoomState, requesterId: string): GameContext {
  return {
    room,
    requesterId,
    playerId: room.players.find((p) => p.socketId === requesterId)?.id ?? null,
    isHost: room.roomHostId === requesterId,
    isViewer: false,
  };
}

describe('WhoFirstAdapter', () => {
  const adapter = new WhoFirstAdapter();

  it('defaultConfig seeds sensible defaults', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    expect(room.config.whoFirstPenalty).toBe(true);
    expect(room.config.whoFirstHostPlays).toBe(false);
  });

  it('initState sets an empty lobby phase', () => {
    const room = makeRoom();
    adapter.initState(room);
    expect(room.whoFirstState?.phase).toBe('LOBBY');
    expect(room.whoFirstState?.maxRounds).toBeGreaterThan(0);
  });

  it('startGame requires a host to be the requester', () => {
    const room = makeRoom();
    adapter.initState(room);
    expect(adapter.startGame(ctx(room, 'someone-else'))).toBeNull();
    const result = adapter.startGame(ctx(room, 'host-1'));
    expect(result?.room.status).toBe(RoomStatus.PLAYING);
    expect(room.whoFirstState?.phase).toBe('COUNTDOWN');
  });

  it('server timer transitions COUNTDOWN -> ACTIVE', () => {
    const room = makeRoom();
    adapter.initState(room);
    adapter.startGame(ctx(room, 'host-1'));
    const timer = adapter.resolveTimer(room);
    expect(timer?.name).toBe('who-first');
    expect(timer?.deadline).toBeGreaterThan(Date.now());

    const updated = adapter.handleServerTimer(ctx(room, ''));
    expect(updated?.whoFirstState?.phase).toBe('ACTIVE');
    expect(adapter.resolveTimer(room)).toBeNull();
  });

  it('records the fastest ACTIVE press as the round winner', () => {
    const room = makeRoom();
    adapter.initState(room);
    adapter.startGame(ctx(room, 'host-1'));
    room.whoFirstState!.phase = 'ACTIVE';
    room.whoFirstState!.activeStartTime = Date.now() - 100;

    adapter.handleAction(ctx(room, 'p2'), { code: room.code, type: 'PRESS_BUTTON' });
    expect(room.whoFirstState?.roundWinnerId).toBe('p2');
    expect(room.players.find((p) => p.socketId === 'p2')?.score).toBe(1);
  });

  it('rejects PRESS_BUTTON before the countdown finishes when penalties are on', () => {
    const room = makeRoom();
    adapter.initState(room);
    adapter.startGame(ctx(room, 'host-1'));

    const updated = adapter.handleAction(ctx(room, 'p2'), {
      code: room.code,
      type: 'PRESS_BUTTON',
    });
    // early press counts as penalty and resolves the round
    expect(updated?.whoFirstState?.presses[0].isPenalty).toBe(true);
    expect(updated?.whoFirstState?.phase).toBe('ROUND_RESULT');
  });

  it('remaps press records on reconnection', () => {
    const room = makeRoom();
    adapter.initState(room);
    adapter.startGame(ctx(room, 'host-1'));
    room.whoFirstState!.phase = 'ACTIVE';
    adapter.handleAction(ctx(room, 'p2'), { code: room.code, type: 'PRESS_BUTTON' });
    expect(room.whoFirstState?.roundWinnerId).toBe('p2');

    adapter.remapSocketIds(room, 'p2', 'new-socket');
    expect(room.whoFirstState?.roundWinnerId).toBe('new-socket');
    expect(room.whoFirstState?.presses[0].socketId).toBe('new-socket');
  });
});
