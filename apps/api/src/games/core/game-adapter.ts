import { RoomState, GameType } from '@repo/types';

/**
 * The contract every game must implement. The platform (GamesService +
 * GamesGateway) talks ONLY to this interface — it never knows about a
 * specific game. Add a game by registering a new adapter for a GameType.
 */
export interface GameContext {
  /** The room being mutated. Always mutated in place. */
  room: RoomState;
  /** socketId of the client that triggered the action. */
  requesterId: string;
  /** Resolved player.id for the requester (or null if not a player). */
  playerId: string | null;
  /** True if the requester is the current room host. */
  isHost: boolean;
  /** True if the requester joined mid-game (may watch, never act). */
  isViewer: boolean;
}

/** A generic gameplay action. Games use `type` as their own discriminator. */
export interface GameAction<T = unknown> {
  code: string;
  type: string;
  payload?: T;
}

/** The unwrapped action shape sent over the wire. */
export interface GameActionPayload {
  type: string;
  payload?: unknown;
}

export interface StartResult {
  room: RoomState;
  /** socketId -> private payload emitted via `role_assigned`. Optional. */
  roles?: Record<string, Record<string, unknown>>;
}

export interface GameAdapter {
  readonly gameType: GameType;

  /**
   * Called once per room to seed game-specific config defaults (e.g. turn
   * timers, round counts). Mutates `room.config` in place. Async allowed
   * because some defaults can be derived from AI or external data.
   */
  defaultConfig(room: RoomState): void | Promise<void>;

  /**
   * Called when a room is created AND when a game is reset. Mutates `room`
   * in place to initialise game-specific state (e.g. `room.<game>State`).
   */
  initState(room: RoomState): void;

  /** Begin the game. May be async (e.g. AI word generation). */
  startGame(ctx: GameContext): Promise<StartResult | null> | StartResult | null;

  /** Handle a generic gameplay action. Return the updated room or null to reject. */
  handleAction(ctx: GameContext, action: GameAction): RoomState | null;

  /** Reconcile state after a player dropped. Return an updated room to broadcast. */
  handleDisconnect(ctx: GameContext): RoomState | null;

  /** Remap socket references inside game state after a reconnection. */
  remapSocketIds(room: RoomState, oldSocketId: string, newSocketId: string): void;

  /**
   * Optional per-player privacy filter. The platform gathers a player's private
   * state and passes it here; return a filtered copy to withhold secret fields
   * (e.g. a player's own card). Returning nothing sends the data unmodified.
   */
  filterPrivateState?(
    room: RoomState,
    socketId: string,
    data: Record<string, unknown>,
  ): Record<string, unknown>;

  /** Reset to a fresh game. Return the updated room or null to reject. */
  resetGame(ctx: GameContext): RoomState | null;

  /**
   * Optional: the next server-driven deadline (countdown, turn timer, round
   * end) to arm after a state change. The gateway schedules it and calls
   * `handleServerTimer` when it fires.
   */
  resolveTimer?(room: RoomState): { name: string; deadline: number } | null;

  /** Optional: invoked when a server timer armed via `resolveTimer` fires. */
  handleServerTimer?(ctx: GameContext, timerName: string): RoomState | null;

  /** Optional server-authoritative payload validation for an incoming action. */
  validateAction?(action: GameAction): boolean;
}
