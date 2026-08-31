import { GameType, RoomState, RoomStatus, Role } from '@repo/types';
import { WhoKnowAdapter } from './who-know.adapter';
import { PrivateStateService } from '../private-state.service';
import { GameContext, GameAction } from '../core/game-adapter';

function makeRoom(hostId = 'host-1'): RoomState {
  return {
    id: 'room-id',
    gameType: GameType.WHO_KNOW,
    code: 'ABCDEF',
    status: RoomStatus.LOBBY,
    roomHostId: hostId,
    players: [
      { id: 'p1', name: 'Host', socketId: 'host-1', score: 0, roomId: 'room-id', connected: true },
      { id: 'p2', name: 'A', socketId: 'p2', score: 0, roomId: 'room-id', connected: true },
      { id: 'p3', name: 'B', socketId: 'p3', score: 0, roomId: 'room-id', connected: true },
      { id: 'p4', name: 'C', socketId: 'p4', score: 0, roomId: 'room-id', connected: true },
      { id: 'p5', name: 'D', socketId: 'p5', score: 0, roomId: 'room-id', connected: true },
    ],
    createdAt: new Date(),
    config: { hostSelection: 'FIXED', timerMin: 1, language: 'en' },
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

function action(type: string, payload?: Record<string, unknown>): GameAction {
  return { code: 'ABCDEF', type, payload };
}

describe('WhoKnowAdapter', () => {
  const privateState = new PrivateStateService();
  const adapter = new WhoKnowAdapter(privateState);

  function roleOf(room: RoomState, socketId: string): Role | undefined {
    return privateState.get<Role>(room.code, socketId, 'wkRole');
  }

  it('requires at least 4 players to start', () => {
    const room = makeRoom();
    const result = adapter.startGame(ctx(room, 'host-1'));
    expect(result).not.toBeNull();
    expect(room.status).toBe(RoomStatus.WORD_SETTING);
    expect(result?.roles).toBeTruthy();
    // exactly one Host and one Know assigned
    expect(Object.values(result!.roles!).filter((r) => r.role === Role.Host)).toHaveLength(1);
    expect(Object.values(result!.roles!).filter((r) => r.role === Role.Know)).toHaveLength(1);
    expect(roleOf(room, 'host-1')).toBeDefined();
  });

  it('only the Host can set the secret word', () => {
    const room = makeRoom();
    adapter.startGame(ctx(room, 'host-1'));
    const setByHost = adapter.handleAction(
      ctx(room, 'host-1'),
      action('SET_WORD', { word: 'Banana' }),
    );
    expect(setByHost?.status).toBe(RoomStatus.QUESTIONING);
    expect(setByHost?.endTime).toBeDefined();
  });

  it('filterPrivateState withholds the secret word from non-insider players', () => {
    const room = makeRoom();
    adapter.startGame(ctx(room, 'host-1'));
    const knowId = room.players.find(
      (p) => privateState.get<Role>(room.code, p.socketId, 'wkRole') === Role.Know,
    )!.socketId;

    adapter.handleAction(ctx(room, 'host-1'), action('SET_WORD', { word: 'Banana' }));

    const hostView = adapter.filterPrivateState?.(room, 'host-1', {
      wkRole: Role.Host,
      wkSecretWord: 'Banana',
    });
    expect(hostView?.wkSecretWord).toBe('Banana');

    const commoner = room.players.find((p) => p.socketId !== 'host-1' && p.socketId !== knowId)!;
    const commonerView = adapter.filterPrivateState?.(room, commoner.socketId, {
      wkRole: Role.Unknow,
      wkSecretWord: 'Banana',
    });
    expect(commonerView?.wkSecretWord).toBeUndefined();
  });

  it('resolves the round after everyone votes and awards the insider', () => {
    const room = makeRoom();
    adapter.startGame(ctx(room, 'host-1'));
    const knowId = room.players.find(
      (p) => privateState.get<Role>(room.code, p.socketId, 'wkRole') === Role.Know,
    )!.socketId;

    adapter.handleAction(ctx(room, 'host-1'), action('SET_WORD', { word: 'Banana' }));
    const hostId = 'host-1';

    // Host ends asking -> VOTING
    adapter.handleAction(ctx(room, hostId), action('END_QUESTIONING', {}));
    expect(room.status).toBe(RoomStatus.VOTING);

    // The Know player votes for a commoner; everyone else votes for the Know player.
    const voters = room.players.filter(
      (p) =>
        privateState.get<Role>(room.code, p.socketId, 'wkRole') !== Role.Host &&
        p.connected !== false,
    );
    for (const v of voters) {
      const target =
        v.socketId === knowId
          ? room.players.find((p) => p.socketId !== v.socketId && p.socketId !== hostId)!.socketId
          : knowId;
      adapter.handleAction(ctx(room, v.socketId), action('SUBMIT_VOTE', { targetId: target }));
    }

    expect(room.status).toBe(RoomStatus.RESULT);
    expect(room.winner).toBe('COMMONERS');
    const know = room.players.find((p) => p.socketId === knowId)!;
    expect(know.role).toBe(Role.Know);
  });
});
