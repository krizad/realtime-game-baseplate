import { WhoAmIGameState } from './who-am-i';
import { WhoFirstState } from './who-first';
import { SaboteurState } from './saboteur';
import { WinningTeam, Role } from './who-know';

export const APP_VERSION = 'v0.1.0';

export enum RoomStatus {
  LOBBY = 'LOBBY',
  PLAYING = 'PLAYING',
  WORD_SETTING = 'WORD_SETTING',
  QUESTIONING = 'QUESTIONING',
  VOTING = 'VOTING',
  RESULT = 'RESULT',
}

export enum GameType {
  WHO_KNOW = 'WHO_KNOW',
  WHO_FIRST = 'WHO_FIRST',
  WHO_AM_I = 'WHO_AM_I',
  SABOTEUR = 'SABOTEUR',
}

// Socket Constants
export const SOCKET_EVENTS = {
  CREATE_ROOM: 'create_room',
  LEAVE_ROOM: 'leave_room',
  JOIN_ROOM: 'join_room',
  SESSION_ASSIGNED: 'session_assigned',
  ROOM_STATE_UPDATED: 'room_state_updated',
  PRIVATE_STATE_UPDATED: 'private_state_updated',
  ROOM_DELETED: 'room_deleted',
  START_GAME: 'start_game',
  ROLE_ASSIGNED: 'role_assigned',
  SET_WORD: 'set_word',
  WORD_SETTING_COMPLETED: 'word_setting_completed',
  END_QUESTIONING: 'end_questioning',
  STOP_TIMER: 'stop_timer',
  TIMER_UPDATE: 'timer_update',
  SUBMIT_VOTE: 'submit_vote',
  RESET_GAME: 'reset_game',
  UPDATE_CONFIG: 'update_config',
  GET_AVAILABLE_ROOMS: 'get_available_rooms',
  AVAILABLE_ROOMS_UPDATED: 'available_rooms_updated',
  ERROR: 'error',
  // Who Am I events (generic game_action pattern)
  WHO_AM_I_SUBMIT_WORDS: 'who_am_i_submit_words',
  WHO_AM_I_SUBMIT_PLAYER_WORD: 'who_am_i_submit_player_word',
  WHO_AM_I_GET_CATEGORIES: 'who_am_i_get_categories',
  WHO_AM_I_CATEGORIES_LIST: 'who_am_i_categories_list',
  GAME_ACTION: 'game_action',
  // Spectator events
  SPECTATE_JOIN: 'spectate_join',
  // Saboteur events
  SABOTEUR_PLACE_PATH: 'saboteur_place_path',
  SABOTEUR_PLAY_ACTION: 'saboteur_play_action',
  SABOTEUR_DISCARD: 'saboteur_discard',
  SABOTEUR_PICK_GOLD: 'saboteur_pick_gold',
  SABOTEUR_NEXT_ROUND: 'saboteur_next_round',
  SABOTEUR_RESET: 'saboteur_reset',
} as const;

export interface UserState {
  id: string;
  name: string;
  socketId: string;
  role?: Role;
  score: number;
  roomId: string;
  hasBeenHost?: boolean;
  connected?: boolean;
  /** True when the player joined after the game started: they watch but cannot play. */
  isViewer?: boolean;
  color?: string;
  avatar?: string;
}

export interface RoomConfig {
  hostSelection: 'ROUND_ROBIN' | 'RANDOM' | 'FIXED';
  timerMin: number;
  language?: 'en' | 'th';
  // Who Am I config
  maxRounds?: number;
  wordMode?: 'HOST_INPUT' | 'RANDOM' | 'PLAYER_INPUT' | 'AI_GENERATED';
  wordCategory?: string;
  // Who First config
  whoFirstPenalty?: boolean;
  whoFirstHostPlays?: boolean;
  whoFirstMinCountdownMs?: number;
  whoFirstMaxCountdownMs?: number;
  whoFirstInfiniteRounds?: boolean;
  whoFirstShowCounter?: boolean;
  whoFirstMaxRounds?: number;
  // Saboteur config
  saboteurTurnTimerEnabled?: boolean;
  saboteurTurnTimerSeconds?: number;
  /** Sudden-death variant: revealing a STONE goal immediately ends the round (saboteurs win). */
  saboteurStoneEndsRound?: boolean;
}

export interface RoomState {
  id: string;
  gameType: GameType;
  code: string;
  status: RoomStatus;
  roomHostId: string;
  players: UserState[];
  createdAt: Date;
  endTime?: number;
  votes?: Record<string, string>;
  winner?: WinningTeam;
  hostPlayerId?: string;
  config: RoomConfig;
  whoAmIState?: WhoAmIGameState;
  whoFirstState?: WhoFirstState;
  saboteurState?: SaboteurState;
}

export interface AvailableRoom {
  code: string;
  gameType: GameType;
  hostName: string;
  playerCount: number;
}
