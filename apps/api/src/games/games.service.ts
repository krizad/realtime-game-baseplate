import { Injectable } from '@nestjs/common';
import {
  RoomState,
  RoomStatus,
  UserState,
  GameType,
  PLAYER_COLORS,
  ANIMAL_EMOJIS,
} from '@repo/types';
import { v4 as uuidv4 } from 'uuid';
import { GameRegistry } from './core/game-registry';
import { GameAction, GameAdapter, GameContext } from './core/game-adapter';
import { PlayerSessionService } from './player-session.service';
import { PrivateStateService } from './private-state.service';
import { RoomTimerService } from './room-timer.service';

export type LeaveRoomResult =
  | { outcome: 'ROOM_CLOSED'; code: string }
  | { outcome: 'ROOM_EMPTIED'; code: string }
  | { outcome: 'PLAYER_LEFT'; room: RoomState }
  | { outcome: 'NOT_IN_ROOM' };

const RECONNECT_GRACE_TIMER = 'reconnect-grace';

@Injectable()
export class GamesService {
  private static readonly RECONNECT_GRACE_MS = 60_000;

  private rooms: Map<string, RoomState> = new Map();

  constructor(
    private readonly registry: GameRegistry,
    private readonly playerSessionService: PlayerSessionService,
    private readonly privateStateService: PrivateStateService,
    private readonly roomTimerService: RoomTimerService,
  ) {}

  // --- Lookups ---

  isRoomMember(code: string, socketId: string): boolean {
    const room = this.rooms.get(code);
    return !!room?.players.some((p) => p.socketId === socketId);
  }

  getRoom(code: string): RoomState | undefined {
    return this.rooms.get(code);
  }

  findRoomCodeBySocketId(socketId: string): string | null {
    for (const [code, room] of this.rooms.entries()) {
      if (room.players.some((p) => p.socketId === socketId)) return code;
    }
    return null;
  }

  getPrivateSocketData(code: string, socketId: string): Record<string, unknown> {
    return this.privateStateService.getSocketData(code, socketId);
  }

  getReconnectToken(code: string, socketId: string): string | null {
    const room = this.rooms.get(code);
    const player = room?.players.find((candidate) => candidate.socketId === socketId);
    if (!player) return null;
    return this.playerSessionService.takePendingToken(socketId);
  }

  getAdapter(gameType: GameType): GameAdapter {
    const adapter = this.registry.get(gameType);
    if (!adapter) throw new Error(`No GameAdapter registered for ${gameType}`);
    return adapter;
  }

  isRegistered(gameType: GameType): boolean {
    return this.registry.get(gameType) !== undefined;
  }

  // --- Room lifecycle ---

  createRoom(hostId: string, gameType: GameType): RoomState {
    let code: string;
    do {
      code = Math.random().toString(36).substring(2, 8).toUpperCase();
    } while (this.rooms.has(code));

    const room: RoomState = {
      id: uuidv4(),
      gameType,
      code,
      status: RoomStatus.LOBBY,
      roomHostId: hostId,
      players: [],
      createdAt: new Date(),
      config: {
        hostSelection: 'ROUND_ROBIN',
        timerMin: 5,
        language: 'th',
      },
    };

    const adapter = this.registry.get(gameType);
    if (adapter) {
      adapter.defaultConfig(room);
      adapter.initState(room);
    }

    this.rooms.set(code, room);
    return room;
  }

  joinRoom(
    code: string,
    user: Omit<UserState, 'score' | 'roomId' | 'role'>,
    reconnectToken?: string,
  ): RoomState | null {
    const room = this.rooms.get(code);
    if (!room) return null;

    const playerId = reconnectToken
      ? this.playerSessionService.consume(code, reconnectToken)
      : undefined;
    const existingPlayer = playerId
      ? room.players.find((player) => player.id === playerId && player.name === user.name)
      : undefined;
    const duplicateName = room.players.some((player) => player.name === user.name);

    if (!existingPlayer && duplicateName) return null;

    if (existingPlayer) {
      const oldSocketId = existingPlayer.socketId;
      existingPlayer.socketId = user.socketId;
      existingPlayer.connected = true;
      this.roomTimerService.cancel(code, `${RECONNECT_GRACE_TIMER}:${existingPlayer.id}`);

      if (room.roomHostId === oldSocketId) {
        room.roomHostId = user.socketId;
      }

      const adapter = this.registry.get(room.gameType);
      adapter?.remapSocketIds(room, oldSocketId, user.socketId);
      this.privateStateService.remapSocketId(code, oldSocketId, user.socketId);
      this.playerSessionService.issue(code, existingPlayer.id, user.socketId);
    } else {
      const usedColors = new Set(room.players.map((p) => p.color));
      const availableColors = PLAYER_COLORS.filter((c) => !usedColors.has(c));
      const color =
        availableColors.length > 0
          ? availableColors[Math.floor(Math.random() * availableColors.length)]
          : PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];

      const usedAvatars = new Set(room.players.map((p) => p.avatar));
      const availableAvatars = ANIMAL_EMOJIS.filter((a) => !usedAvatars.has(a));
      const avatar =
        availableAvatars.length > 0
          ? availableAvatars[Math.floor(Math.random() * availableAvatars.length)]
          : ANIMAL_EMOJIS[Math.floor(Math.random() * ANIMAL_EMOJIS.length)];

      room.players.push({
        ...user,
        id: uuidv4(),
        score: 0,
        roomId: room.id,
        connected: true,
        color,
        avatar,
      });

      const newPlayer = room.players[room.players.length - 1];
      if (room.status !== RoomStatus.LOBBY) {
        newPlayer.isViewer = true;
      }
      this.playerSessionService.issue(code, newPlayer.id, user.socketId);
    }

    this.rooms.set(code, room);
    return room;
  }

  leaveRoom(clientId: string, explicitLeave: boolean = false): LeaveRoomResult {
    for (const [code, room] of this.rooms.entries()) {
      const playerIndex = room.players.findIndex((p) => p.socketId === clientId);
      if (playerIndex === -1) continue;

      const isHost = room.roomHostId === clientId;

      if (isHost && explicitLeave) {
        this.deleteRoomData(code);
        return { outcome: 'ROOM_CLOSED', code };
      }

      if (explicitLeave) {
        this.removePlayerFromRoom(code, room, playerIndex);
        const activePlayers = room.players.filter((p) => p.connected !== false).length;
        if (activePlayers === 0) {
          this.deleteRoomData(code);
          return { outcome: 'ROOM_EMPTIED', code };
        }
      } else {
        const dropped = room.players[playerIndex];
        dropped.connected = false;
        this.privateStateService.clearSocket(code, clientId);
        this.scheduleReconnectGrace(code, dropped.id);
        this.runDisconnectHooks(code, room, clientId);
      }

      if (isHost && !explicitLeave) {
        this.transferHost(room, clientId);
      }

      this.rooms.set(code, room);
      return { outcome: 'PLAYER_LEFT', room };
    }
    return { outcome: 'NOT_IN_ROOM' };
  }

  private removeExpiredPlayer(code: string, playerId: string): void {
    const room = this.rooms.get(code);
    if (!room) return;

    const playerIndex = room.players.findIndex((p) => p.id === playerId);
    if (playerIndex === -1 || room.players[playerIndex].connected !== false) return;

    const socketId = room.players[playerIndex].socketId;
    const wasHost = room.roomHostId === socketId;
    this.removePlayerFromRoom(code, room, playerIndex);

    if (wasHost) this.transferHost(room, socketId);

    if (!room.players.some((p) => p.connected !== false)) {
      this.deleteRoomData(code);
      return;
    }

    this.rooms.set(code, room);
  }

  private scheduleReconnectGrace(code: string, playerId: string): void {
    this.roomTimerService.schedule(
      code,
      `${RECONNECT_GRACE_TIMER}:${playerId}`,
      Date.now() + GamesService.RECONNECT_GRACE_MS,
      () => this.removeExpiredPlayer(code, playerId),
    );
  }

  private removePlayerFromRoom(code: string, room: RoomState, playerIndex: number): void {
    const [player] = room.players.splice(playerIndex, 1);
    this.playerSessionService.revokePlayer(code, player.id);
    this.privateStateService.clearSocket(code, player.socketId);
    this.runDisconnectHooks(code, room, player.socketId);
  }

  private runDisconnectHooks(code: string, room: RoomState, socketId: string): void {
    const adapter = this.registry.get(room.gameType);
    if (!adapter) return;
    const ctx = this.makeContext(room, socketId);
    adapter.handleDisconnect(ctx);
  }

  private transferHost(room: RoomState, formerHostSocketId: string): void {
    const candidates = room.players.filter(
      (p) => p.connected !== false && p.socketId !== formerHostSocketId,
    );
    const nextHost = candidates.find((p) => !p.isViewer) ?? candidates[0];
    if (!nextHost) return;
    room.roomHostId = nextHost.socketId;
  }

  private deleteRoomData(code: string): void {
    this.rooms.delete(code);
    this.roomTimerService.clearRoom(code);
    this.playerSessionService.clearRoom(code);
    this.privateStateService.clearRoom(code);
  }

  getAvailableRooms(): {
    code: string;
    gameType: GameType;
    hostName: string;
    playerCount: number;
  }[] {
    const availableRooms = [];
    for (const room of this.rooms.values()) {
      if (room.status === RoomStatus.LOBBY) {
        availableRooms.push({
          code: room.code,
          gameType: room.gameType,
          hostName: room.players.find((p) => p.socketId === room.roomHostId)?.name || 'Unknown',
          playerCount: room.players.length,
        });
      }
    }
    return availableRooms;
  }

  updateConfig(
    code: string,
    requesterId: string,
    config: Partial<RoomState['config']>,
  ): RoomState | null {
    const room = this.rooms.get(code);
    if (!room || room.status !== RoomStatus.LOBBY) return null;
    if (room.roomHostId !== requesterId) return null;

    const safeConfig = this.sanitizeRoomConfig(config);
    room.config = { ...room.config, ...safeConfig };
    this.rooms.set(code, room);
    return room;
  }

  private sanitizeRoomConfig(config: Partial<RoomState['config']>): Partial<RoomState['config']> {
    const result: Partial<RoomState['config']> = {};
    const isIntegerInRange = (value: unknown, min: number, max: number): value is number =>
      Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
    const copyEnum = <K extends keyof RoomState['config']>(key: K, allowed: readonly unknown[]) => {
      if (allowed.includes(config[key])) result[key] = config[key];
    };
    const copyBoolean = <K extends keyof RoomState['config']>(key: K) => {
      if (typeof config[key] === 'boolean') result[key] = config[key];
    };
    const copyInteger = <K extends keyof RoomState['config']>(key: K, min: number, max: number) => {
      if (isIntegerInRange(config[key], min, max)) result[key] = config[key];
    };

    // Core platform config
    copyEnum('hostSelection', ['ROUND_ROBIN', 'RANDOM', 'FIXED']);
    copyInteger('timerMin', 1, 60);
    copyEnum('language', ['en', 'th']);
    copyInteger('maxRounds', 1, 100);
    copyEnum('wordMode', ['HOST_INPUT', 'RANDOM', 'PLAYER_INPUT', 'AI_GENERATED']);
    if (typeof config.wordCategory === 'string' && config.wordCategory.length <= 100) {
      result.wordCategory = config.wordCategory;
    }
    // Who First config
    copyBoolean('whoFirstPenalty');
    copyBoolean('whoFirstHostPlays');
    copyInteger('whoFirstMinCountdownMs', 100, 60_000);
    copyInteger('whoFirstMaxCountdownMs', 100, 60_000);
    copyBoolean('whoFirstInfiniteRounds');
    copyBoolean('whoFirstShowCounter');
    copyInteger('whoFirstMaxRounds', 1, 100);
    // Saboteur config
    copyBoolean('saboteurTurnTimerEnabled');
    copyInteger('saboteurTurnTimerSeconds', 5, 300);
    copyBoolean('saboteurStoneEndsRound');

    return result;
  }

  // --- Helpers ---

  private isViewerClient(room: RoomState, socketId: string): boolean {
    return room.players.some((p) => p.socketId === socketId && p.isViewer === true);
  }

  private makeContext(room: RoomState, requesterId: string): GameContext {
    const player = room.players.find((p) => p.socketId === requesterId);
    return {
      room,
      requesterId,
      playerId: player?.id ?? null,
      isHost: room.roomHostId === requesterId,
      isViewer: this.isViewerClient(room, requesterId),
    };
  }

  private rejectViewer(code: string, clientId: string): boolean {
    const room = this.rooms.get(code);
    return !room || this.isViewerClient(room, clientId);
  }

  // --- Delegation to adapters ---

  async startGame(
    code: string,
    requesterId: string,
  ): Promise<{ room: RoomState; roles?: Record<string, Record<string, unknown>> } | null> {
    const room = this.rooms.get(code);
    if (!room) return null;

    const adapter = this.registry.get(room.gameType);
    if (!adapter) return null;

    const result = await adapter.startGame(this.makeContext(room, requesterId));
    if (!result) return null;

    this.clearViewerFlagsOnLobby(result.room);
    this.rooms.set(code, result.room);
    return result;
  }

  handleGameAction(code: string, requesterId: string, action: GameAction): RoomState | null {
    if (this.rejectViewer(code, requesterId)) return null;
    const room = this.rooms.get(code);
    if (!room) return null;

    const adapter = this.registry.get(room.gameType);
    if (!adapter) return null;

    if (adapter.validateAction && !adapter.validateAction(action)) return null;

    const updatedRoom = adapter.handleAction(this.makeContext(room, requesterId), action);
    if (updatedRoom) {
      this.clearViewerFlagsOnLobby(updatedRoom);
      this.rooms.set(code, updatedRoom);
    }
    return updatedRoom;
  }

  /** Triggered by a server-driven timer armed via `resolveTimer`. */
  handleServerTimer(code: string, timerName: string): RoomState | null {
    const room = this.rooms.get(code);
    if (!room) return null;

    const adapter = this.registry.get(room.gameType);
    if (!adapter?.handleServerTimer) return null;

    const updatedRoom = adapter.handleServerTimer(this.makeContext(room, ''), timerName);
    if (updatedRoom) {
      this.clearViewerFlagsOnLobby(updatedRoom);
      this.rooms.set(code, updatedRoom);
    }
    return updatedRoom;
  }

  resetGame(code: string, requesterId: string): RoomState | null {
    const room = this.rooms.get(code);
    if (!room) return null;

    const adapter = this.registry.get(room.gameType);
    if (!adapter) return null;

    const updatedRoom = adapter.resetGame(this.makeContext(room, requesterId));
    if (updatedRoom) {
      this.clearViewerFlagsOnLobby(updatedRoom);
      this.rooms.set(code, updatedRoom);
    }
    return updatedRoom;
  }

  /** Convenience for games that expose server timers (e.g. Who First countdown). */
  applyTimer(
    code: string,
    timerName: string,
    deadline: number,
    onFire: () => RoomState | null,
  ): void {
    this.roomTimerService.schedule(code, timerName, deadline, () => {
      const updatedRoom = onFire();
      if (updatedRoom) this.rooms.set(code, updatedRoom);
    });
  }

  clearViewerFlagsOnLobby(room: RoomState): void {
    if (room.status !== RoomStatus.LOBBY) return;
    for (const p of room.players) delete p.isViewer;
  }
}
