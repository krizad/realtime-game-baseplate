import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { RoomState, RoomStatus, Role, SOCKET_EVENTS, AvailableRoom, GameType } from '@repo/types';

const STORAGE_KEYS = {
  roomCode: 'baseplate-roomCode',
  name: 'baseplate-name',
  reconnectToken: 'baseplate-reconnectToken',
} as const;

interface GameState {
  socket: Socket | null;
  connected: boolean;
  room: RoomState | null;
  myRole: Role | null;
  myName: string;
  playerId: string;
  isSpectator: boolean;
  privateState: Record<string, unknown>;
  availableRooms: AvailableRoom[];
  actionLoading: boolean;

  setName: (name: string) => void;
  connect: () => void;
  createRoom: (gameType: GameType) => void;
  joinRoom: (code: string) => void;
  spectateJoin: (code: string) => void;
  startGame: () => void;
  resetGame: () => void;
  updateConfig: (config: Partial<RoomState['config']>) => void;
  leaveRoom: () => void;
  /** Generic gameplay channel: emit { type, payload } over GAME_ACTION. */
  gameAction: (type: string, payload?: Record<string, unknown>) => void;
}

export const useGameStore = create<GameState>((set, get) => {
  const clearRoomSession = () =>
    set({
      room: null,
      myRole: null,
      privateState: {},
      isSpectator: false,
      playerId: '',
    });

  const emitGameAction = (event: string, payload: Record<string, unknown> = {}): boolean => {
    const { socket, room, actionLoading } = get();
    if (!socket || !room) return false;
    if (actionLoading) return false;
    set({ actionLoading: true });
    socket.emit(event, { code: room.code, ...payload });
    return true;
  };

  return {
    socket: null,
    connected: false,
    room: null,
    myRole: null,
    myName: '',
    playerId: '',
    isSpectator: false,
    privateState: {},
    availableRooms: [],
    actionLoading: false,

    setName: (name) => set({ myName: name }),

    connect: () => {
      if (get().socket) return;
      const apiUrl =
        process.env.NEXT_PUBLIC_API_URL ||
        (typeof window !== 'undefined'
          ? `${window.location.protocol}//${window.location.hostname}:3001`
          : 'http://localhost:3001');
      const socket = io(apiUrl);

      socket.on('connect', () => {
        set({ connected: true, socket });

        const savedCode = localStorage.getItem(STORAGE_KEYS.roomCode);
        const savedName = localStorage.getItem(STORAGE_KEYS.name);
        const reconnectToken = localStorage.getItem(STORAGE_KEYS.reconnectToken);
        if (savedCode && savedName) {
          set({ myName: savedName });
          socket.emit(SOCKET_EVENTS.JOIN_ROOM, {
            code: savedCode,
            name: savedName,
            ...(reconnectToken ? { reconnectToken } : {}),
          });
        }
        socket.emit(SOCKET_EVENTS.GET_AVAILABLE_ROOMS);
      });

      socket.on('disconnect', () => set({ connected: false }));

      socket.on(SOCKET_EVENTS.ROOM_STATE_UPDATED, (room: RoomState) => {
        const isMe = room.players.find((p) => p.socketId === socket.id || p.name === get().myName);
        if (!isMe && !get().isSpectator) return;

        set({
          room,
          actionLoading: false,
          myRole: room.status === RoomStatus.LOBBY ? null : get().myRole,
        });

        if (!get().isSpectator) {
          localStorage.setItem(STORAGE_KEYS.roomCode, room.code);
          localStorage.setItem(STORAGE_KEYS.name, get().myName);
        }
      });

      socket.on(SOCKET_EVENTS.ROLE_ASSIGNED, ({ role }: { role: Role }) => set({ myRole: role }));

      socket.on(
        SOCKET_EVENTS.PRIVATE_STATE_UPDATED,
        ({ data }: { data: Record<string, unknown> }) => set({ privateState: data ?? {} }),
      );

      socket.on(
        SOCKET_EVENTS.SESSION_ASSIGNED,
        ({
          code,
          reconnectToken,
          playerId,
        }: {
          code: string;
          reconnectToken: string;
          playerId: string;
        }) => {
          localStorage.setItem(STORAGE_KEYS.roomCode, code);
          localStorage.setItem(STORAGE_KEYS.reconnectToken, reconnectToken);
          set({ isSpectator: false, playerId });
        },
      );

      socket.on(SOCKET_EVENTS.ROOM_DELETED, () => {
        localStorage.removeItem(STORAGE_KEYS.roomCode);
        localStorage.removeItem(STORAGE_KEYS.reconnectToken);
        clearRoomSession();
      });

      socket.on(SOCKET_EVENTS.AVAILABLE_ROOMS_UPDATED, (rooms: AvailableRoom[]) =>
        set({ availableRooms: rooms }),
      );

      socket.on(SOCKET_EVENTS.ERROR, () => set({ actionLoading: false }));
    },

    createRoom: (gameType: GameType) => {
      const { socket, myName } = get();
      if (!myName) return;
      if (socket) socket.emit(SOCKET_EVENTS.CREATE_ROOM, { name: myName, gameType });
    },

    joinRoom: (code: string) => {
      const { socket, myName } = get();
      if (!myName || !socket) return;
      socket.emit(SOCKET_EVENTS.JOIN_ROOM, { code, name: myName });
    },

    spectateJoin: (code: string) => {
      const { socket, myName } = get();
      if (!socket || !myName) return;
      set({ isSpectator: true });
      socket.emit(SOCKET_EVENTS.SPECTATE_JOIN, { code: code.toUpperCase(), name: myName });
    },

    startGame: () => {
      if (emitGameAction(SOCKET_EVENTS.START_GAME)) set({ actionLoading: true });
    },

    resetGame: () => {
      if (emitGameAction(SOCKET_EVENTS.RESET_GAME)) set({ myRole: null });
    },

    updateConfig: (config) => {
      emitGameAction(SOCKET_EVENTS.UPDATE_CONFIG, { config });
    },

    leaveRoom: () => {
      const { socket } = get();
      if (socket) {
        socket.emit(SOCKET_EVENTS.LEAVE_ROOM);
        localStorage.removeItem(STORAGE_KEYS.roomCode);
        localStorage.removeItem(STORAGE_KEYS.reconnectToken);
        clearRoomSession();
      }
    },

    gameAction: (type, payload) => {
      if (emitGameAction(SOCKET_EVENTS.GAME_ACTION, { action: { type, payload } })) {
        set({ actionLoading: true });
      }
    },
  };
});

if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
  (window as unknown as Record<string, unknown>).__useGameStore = useGameStore;
}
