import { GameType, RoomState, RoomStatus, getCategories } from '@repo/types';
import { WhoAmIAdapter } from './who-am-i.adapter';
import { PrivateStateService } from '../private-state.service';
import { GameContext, GameAction } from '../core/game-adapter';

function makeRoom(hostId = 'host-1'): RoomState {
  return {
    id: 'room-id',
    gameType: GameType.WHO_AM_I,
    code: 'ABCDEF',
    status: RoomStatus.LOBBY,
    roomHostId: hostId,
    players: [
      { id: 'p1', name: 'Host', socketId: 'host-1', score: 0, roomId: 'room-id', connected: true },
      { id: 'p2', name: 'Alice', socketId: 'p2', score: 0, roomId: 'room-id', connected: true },
      { id: 'p3', name: 'Bob', socketId: 'p3', score: 0, roomId: 'room-id', connected: true },
    ],
    createdAt: new Date(),
    config: {
      hostSelection: 'ROUND_ROBIN',
      timerMin: 5,
      language: 'en',
      maxRounds: 3,
      wordMode: 'RANDOM',
      wordCategory: 'Animals',
    },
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

describe('WhoAmIAdapter', () => {
  const privateState = new PrivateStateService();
  const adapter = new WhoAmIAdapter(privateState);

  it('defaultConfig seeds maxRounds and RANDOM word mode', () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    expect(room.config.maxRounds).toBe(3);
    expect(room.config.wordMode).toBe('RANDOM');
  });

  it('exposes categories from the in-memory word bank', () => {
    const cats = getCategories('en');
    expect(cats.length).toBeGreaterThan(0);
    const animals = cats.find((c) => c.name === 'Animals');
    expect(animals?.count).toBeGreaterThanOrEqual(2);
  });

  it('startGame RANDOM deals a word to each player privately', async () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    const result = await adapter.startGame(ctx(room, 'host-1'));
    expect(result?.room.status).toBe(RoomStatus.PLAYING);
    expect(room.whoAmIState?.phase).toBe('ASKING');
    // each player has a private word
    for (const p of room.players) {
      expect(privateState.get(room.code, p.socketId, 'waiMyWord')).toBeTruthy();
    }
  });

  it('rejects starting when the host is not the requester', async () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    expect(await adapter.startGame(ctx(room, 'p2'))).toBeNull();
  });

  it('records a vote and handles a correct guess ending the game', async () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    await adapter.startGame(ctx(room, 'host-1'));
    const turn = room.whoAmIState!.currentTurn;

    // guessing player guesses the word, others vote YES → win
    adapter.handleAction(ctx(room, turn), action('GUESS_WORD', { guess: 'Elephant' }));
    expect(room.whoAmIState?.turnStatus).toBe('RESULT');

    for (const p of room.players) {
      if (p.socketId === turn) continue;
      adapter.handleAction(ctx(room, p.socketId), action('VOTE_GUESS', { vote: 'YES' }));
    }
    adapter.handleAction(ctx(room, turn), action('NEXT_TURN'));
    expect(room.status).toBe(RoomStatus.RESULT);
    expect(room.whoAmIState?.winner).toBe(turn);
  });

  it('remaps socket ids on reconnection', async () => {
    const room = makeRoom();
    adapter.defaultConfig(room);
    await adapter.startGame(ctx(room, 'host-1'));
    adapter.remapSocketIds(room, 'p2', 'new-p2');
    expect(privateState.get(room.code, 'new-p2', 'waiMyWord')).toBeTruthy();
  });
});
