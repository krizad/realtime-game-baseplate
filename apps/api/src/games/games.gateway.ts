import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger, UseFilters } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { GamesService } from './games.service';
import { RoomTimerService } from './room-timer.service';
import { PrivateStateService } from './private-state.service';
import { WsExceptionFilter } from './ws-exception.filter';
import { GameAction, GameActionPayload } from './core/game-adapter';
import { SOCKET_EVENTS, RoomState, RoomStatus, GameType } from '@repo/types';

@UseFilters(WsExceptionFilter)
@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()) ?? '*',
  },
  // Tolerate flaky mobile networks: give clients up to ~80s of silence before
  // the server declares the connection dead.
  pingInterval: 20_000,
  pingTimeout: 60_000,
})
export class GamesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(GamesGateway.name);

  constructor(
    private readonly gamesService: GamesService,
    private readonly roomTimerService: RoomTimerService,
    private readonly privateStateService: PrivateStateService,
  ) {}

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    client.use(([event, payload], next) => {
      if (this.isValidPayload(event, payload)) return next();
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Invalid request payload' });
      next(new Error('Invalid request payload'));
    });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    const result = this.gamesService.leaveRoom(client.id, false);
    this.handleLeaveResult(client, result);
  }

  @SubscribeMessage(SOCKET_EVENTS.LEAVE_ROOM)
  handleLeaveRoom(@ConnectedSocket() client: Socket) {
    const result = this.gamesService.leaveRoom(client.id, true);
    this.handleLeaveResult(client, result);
    const roomCode =
      'room' in result ? result.room.code : 'code' in result ? result.code : undefined;
    if (roomCode) client.leave(roomCode);
    client.data.spectatingRoomCode = undefined;
  }

  private handleLeaveResult(
    client: Socket,
    result:
      | { outcome: 'ROOM_CLOSED'; code: string }
      | { outcome: 'ROOM_EMPTIED'; code: string }
      | { outcome: 'PLAYER_LEFT'; room: RoomState }
      | { outcome: 'NOT_IN_ROOM' },
  ): void {
    switch (result.outcome) {
      case 'ROOM_CLOSED':
        this.server.to(result.code).emit(SOCKET_EVENTS.ROOM_DELETED);
        break;
      case 'PLAYER_LEFT':
        this.broadcastRoomState(result.room);
        break;
      default:
        break;
    }
    this.server.emit(SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED, this.gamesService.getAvailableRooms());
  }

  @SubscribeMessage(SOCKET_EVENTS.GET_AVAILABLE_ROOMS)
  handleGetAvailableRooms(@ConnectedSocket() client: Socket) {
    client.emit(SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED, this.gamesService.getAvailableRooms());
  }

  @SubscribeMessage(SOCKET_EVENTS.CREATE_ROOM)
  handleCreateRoom(
    @MessageBody() data: { name: string; gameType?: GameType },
    @ConnectedSocket() client: Socket,
  ) {
    const gameType = (data.gameType ?? GameType.WHO_KNOW) as GameType;
    if (!this.gamesService.isRegistered(gameType)) {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Game not available' });
      return;
    }
    const room = this.gamesService.createRoom(client.id, gameType);
    const updatedRoom = this.gamesService.joinRoom(room.code, {
      id: client.id,
      name: data.name.trim(),
      socketId: client.id,
    });

    if (updatedRoom) {
      client.join(updatedRoom.code);
      this.emitSessionToken(client, updatedRoom.code);
      client.emit(SOCKET_EVENTS.ROOM_STATE_UPDATED, updatedRoom);
      this.server.emit(
        SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED,
        this.gamesService.getAvailableRooms(),
      );
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.JOIN_ROOM)
  handleJoinRoom(
    @MessageBody() data: { code: string; name: string; reconnectToken?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const room = this.gamesService.joinRoom(
      data.code.toUpperCase(),
      { id: client.id, name: data.name.trim(), socketId: client.id },
      data.reconnectToken,
    );

    if (room) {
      client.join(room.code);
      this.emitSessionToken(client, room.code);
      this.broadcastRoomState(room);
      this.server.emit(
        SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED,
        this.gamesService.getAvailableRooms(),
      );
      this.emitPlayerRole(client, room);
    } else {
      client.emit(SOCKET_EVENTS.ERROR, {
        message: 'Room not found or player name is already in use',
      });
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.START_GAME)
  async handleStartGame(@MessageBody() data: { code: string }, @ConnectedSocket() client: Socket) {
    const result = await this.gamesService.startGame(data.code, client.id);

    if (result) {
      this.broadcastRoomState(result.room);
      this.server.emit(
        SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED,
        this.gamesService.getAvailableRooms(),
      );
      this.emitPrivateRoles(result.room, result.roles);
    } else {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Cannot start game.' });
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.RESET_GAME)
  handleResetGame(@MessageBody() data: { code: string }, @ConnectedSocket() client: Socket) {
    const room = this.gamesService.resetGame(data.code, client.id);
    if (room) {
      this.broadcastRoomState(room);
      this.server.emit(
        SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED,
        this.gamesService.getAvailableRooms(),
      );
    } else {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Not authorized to reset game.' });
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.UPDATE_CONFIG)
  handleUpdateConfig(
    @MessageBody() data: { code: string; config: Partial<RoomState['config']> },
    @ConnectedSocket() client: Socket,
  ) {
    const room = this.gamesService.updateConfig(data.code, client.id, data.config);
    if (room) {
      this.broadcastRoomState(room);
    } else {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Not authorized to update config.' });
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.SPECTATE_JOIN)
  handleSpectateJoin(
    @MessageBody() data: { code: string; name: string },
    @ConnectedSocket() client: Socket,
  ) {
    const room = this.gamesService.getRoom(data.code.toUpperCase());
    if (!room) {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Room not found' });
      return;
    }
    client.join(room.code);
    client.data.spectatingRoomCode = room.code;
    client.emit(SOCKET_EVENTS.ROOM_STATE_UPDATED, room);
  }

  /** The single generic gameplay channel. Games dispatch on `action.type`. */
  @SubscribeMessage(SOCKET_EVENTS.GAME_ACTION)
  async handleGameAction(
    @MessageBody() data: { code: string; action: GameActionPayload },
    @ConnectedSocket() client: Socket,
  ) {
    if (!data?.action || typeof data.action !== 'object' || Array.isArray(data.action)) {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Invalid action' });
      return;
    }
    const action = data.action as GameAction;
    const room = this.gamesService.handleGameAction(data.code, client.id, {
      code: data.code,
      type: action.type,
      payload: action.payload as Record<string, unknown> | undefined,
    });
    if (room) {
      this.broadcastRoomState(room);
    } else {
      client.emit(SOCKET_EVENTS.ERROR, { message: 'Invalid action' });
    }
  }

  // --- Private helpers ---

  private broadcastRoomState(room: RoomState): void {
    this.server.to(room.code).emit(SOCKET_EVENTS.ROOM_STATE_UPDATED, room);
    this.emitPrivateStates(room);
    this.armNextTimer(room);
  }

  /** The gateway owns server timers: read the next deadline from the game and arm it. */
  private armNextTimer(room: RoomState): void {
    const adapter = this.gamesService.getAdapter(room.gameType);
    const timer = adapter.resolveTimer?.(room);
    if (!timer) {
      this.roomTimerService.cancel(room.code, 'server-timer');
      return;
    }
    this.roomTimerService.schedule(room.code, 'server-timer', timer.deadline, () => {
      const updated = this.gamesService.handleServerTimer(room.code, timer.name);
      if (updated) this.broadcastRoomState(updated);
    });
  }

  private emitPlayerRole(client: Socket, room: RoomState): void {
    const data = this.privateStateService.getSocketData(room.code, client.id);
    const role = data['role'];
    if (role && room.status !== RoomStatus.LOBBY) {
      client.emit(SOCKET_EVENTS.ROLE_ASSIGNED, { role });
    }
  }

  private emitPrivateRoles(
    room: RoomState,
    roles: Record<string, Record<string, unknown>> | undefined,
  ): void {
    if (!roles) return;
    for (const [socketId, payload] of Object.entries(roles)) {
      this.server.to(socketId).emit(SOCKET_EVENTS.ROLE_ASSIGNED, payload);
    }
  }

  private emitPrivateStates(room: RoomState): void {
    const adapter = this.gamesService.getAdapter(room.gameType);
    for (const player of room.players) {
      const data = this.privateStateService.getSocketData(room.code, player.socketId);
      const filtered = adapter.filterPrivateState?.(room, player.socketId, data) ?? data;
      this.server.to(player.socketId).emit(SOCKET_EVENTS.PRIVATE_STATE_UPDATED, {
        data: filtered,
      });
    }
  }

  private emitSessionToken(client: Socket, code: string): void {
    const reconnectToken = this.gamesService.getReconnectToken(code, client.id);
    const playerId = this.gamesService
      .getRoom(code)
      ?.players.find((player) => player.socketId === client.id)?.id;
    if (reconnectToken && playerId) {
      client.emit(SOCKET_EVENTS.SESSION_ASSIGNED, { code, reconnectToken, playerId });
    }
  }

  private isValidPayload(event: string, payload: unknown): boolean {
    if (event === SOCKET_EVENTS.LEAVE_ROOM || event === SOCKET_EVENTS.GET_AVAILABLE_ROOMS)
      return true;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;

    const data = payload as Record<string, unknown>;
    if (!this.hasSafeValues(data)) return false;
    if (event === SOCKET_EVENTS.CREATE_ROOM) {
      return (
        this.isValidName(data.name) &&
        (data.gameType === undefined || Object.values(GameType).includes(data.gameType as GameType))
      );
    }
    if (typeof data.code !== 'string' || !/^[a-z0-9]{6}$/i.test(data.code)) return false;
    if (event === SOCKET_EVENTS.JOIN_ROOM || event === SOCKET_EVENTS.SPECTATE_JOIN) {
      return (
        this.isValidName(data.name) &&
        (data.reconnectToken === undefined ||
          (typeof data.reconnectToken === 'string' && data.reconnectToken.length <= 100))
      );
    }
    if (event === SOCKET_EVENTS.UPDATE_CONFIG) {
      return !!data.config && typeof data.config === 'object' && !Array.isArray(data.config);
    }
    if (event === SOCKET_EVENTS.GAME_ACTION) {
      return (
        !!data.action &&
        typeof data.action === 'object' &&
        !Array.isArray(data.action) &&
        typeof (data.action as GameActionPayload).type === 'string'
      );
    }
    return true;
  }

  private isValidName(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 40;
  }

  private hasSafeValues(value: unknown, depth = 0): boolean {
    if (depth > 4) return false;
    if (typeof value === 'string') return value.length <= 500;
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value === 'boolean' || value === null || value === undefined) return true;
    if (Array.isArray(value)) {
      return value.length <= 100 && value.every((item) => this.hasSafeValues(item, depth + 1));
    }
    if (typeof value === 'object') {
      const entries = Object.entries(value);
      return (
        entries.length <= 50 &&
        entries.every(([key, item]) => key.length <= 100 && this.hasSafeValues(item, depth + 1))
      );
    }
    return false;
  }
}
