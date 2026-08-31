import { GameType, RoomState, RoomStatus, SaboteurPhase } from '@repo/types';
import { SaboteurAdapter } from './saboteur.adapter';
import { PrivateStateService } from '../private-state.service';
import { GameContext, GameAction } from '../core/game-adapter';

function makeRoom(hostId = 'host-1'): RoomState {
  return {
    id: 'room-id',
    gameType: GameType.SABOTEUR,
    code: 'ABCDEF',
    status: RoomStatus.LOBBY,
    roomHostId: hostId,
    players: ['host-1', 'p2', 'p3', 'p4'].map((sid, i) => ({
      id: `id-${i}`,
      name: `P${i}`,
      socketId: sid,
      score: 0,
      roomId: 'room-id',
      connected: true,
    })),
    createdAt: new Date(),
    config: { hostSelection: 'ROUND_ROBIN', timerMin: 5, language: 'en' },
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

describe('SaboteurAdapter', () => {
  const privateState = new PrivateStateService();
  const adapter = new SaboteurAdapter(privateState);

  it('defaultConfig seeds timer + stone options', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    expect(room.config.saboteurTurnTimerEnabled).toBe(false);
    expect(room.config.saboteurStoneEndsRound).toBe(false);
  });

  it('startGame requires at least 3 connected players', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    const result = adapter.startGame(ctx(room, 'host-1'));
    expect(result).not.toBeNull();
    expect(room.saboteurState?.currentPhase).toBe(SaboteurPhase.PLAYING);
    expect(Object.keys(room.saboteurState!.players)).toHaveLength(4);
    // each player got a hand
    for (const id of room.saboteurState!.turnOrder) {
      expect(room.saboteurState!.players[id]?.handSize).toBeGreaterThan(0);
    }
    // a mix of roles
    const roles = room.saboteurState!.turnOrder.map((id) =>
      privateState.get(room.code, id, 'sbRole'),
    );
    expect(roles).toContain('MINER');
    expect(roles).toContain('SABOTEUR');
  });

  it('discard advances the turn and draws a new card', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    adapter.startGame(ctx(room, 'host-1'));
    const active = room.saboteurState!.activePlayerId!;
    const beforeHand = room.saboteurState!.players[active].handSize;

    const updated = adapter.handleAction(ctx(room, active), action('DISCARD', { cardIndex: 0 }));
    expect(updated).not.toBeNull();
    expect(updated!.saboteurState!.activePlayerId).not.toBe(active);
    // drew a card so hand stays at handSize (discard -1 +1 draw)
    expect(updated!.saboteurState!.players[active].handSize).toBe(beforeHand);
  });

  it('rejects actions from a non-active player', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    adapter.startGame(ctx(room, 'host-1'));
    const active = room.saboteurState!.activePlayerId!;
    const other = room.saboteurState!.turnOrder.find((id) => id !== active)!;
    expect(adapter.handleAction(ctx(room, other), action('DISCARD', { cardIndex: 0 }))).toBeNull();
  });

  it('resetGame returns the room to the lobby and clears scores', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    adapter.startGame(ctx(room, 'host-1'));
    room.players[0].score = 10;
    const updated = adapter.resetGame(ctx(room, 'host-1'));
    expect(updated?.status).toBe(RoomStatus.LOBBY);
    expect(updated?.saboteurState).toBeUndefined();
    expect(updated?.players.every((p) => p.score === 0)).toBe(true);
  });
});
