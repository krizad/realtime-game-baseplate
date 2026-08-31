import { Injectable } from '@nestjs/common';
import { RoomState, RoomStatus, GameType, WhoFirstGameActionType } from '@repo/types';
import { GameAdapter, GameAction, GameContext, StartResult } from '../core/game-adapter';

const VALID_ACTIONS: WhoFirstGameActionType[] = [
  'START_COUNTDOWN',
  'PRESS_BUTTON',
  'NEXT_ROUND',
  'END_GAME',
];

@Injectable()
export class WhoFirstAdapter implements GameAdapter {
  readonly gameType = GameType.WHO_FIRST;

  defaultConfig(room: RoomState): void {
    room.config.whoFirstPenalty ??= true;
    room.config.whoFirstHostPlays ??= false;
    room.config.whoFirstMaxRounds ??= room.config.maxRounds ?? 5;
  }

  initState(room: RoomState): void {
    room.whoFirstState = {
      phase: 'LOBBY',
      presses: [],
      currentRound: 1,
      maxRounds: room.config.whoFirstInfiniteRounds
        ? 0
        : (room.config.whoFirstMaxRounds ?? room.config.maxRounds ?? 3),
    };
  }

  startGame(ctx: GameContext): StartResult | null {
    const { room, requesterId } = ctx;
    if (room.status !== RoomStatus.LOBBY) return null;
    if (room.roomHostId !== requesterId) return null;
    if (room.players.filter((p) => p.connected !== false).length < 2) return null;

    room.whoFirstState = {
      phase: 'COUNTDOWN',
      presses: [],
      currentRound: 1,
      maxRounds: this.rounds(room),
    };
    room.status = RoomStatus.PLAYING;
    this.startCountdown(room);
    return { room };
  }

  handleAction(ctx: GameContext, action: GameAction): RoomState | null {
    const { room, requesterId } = ctx;
    const state = room.whoFirstState;
    if (!state) return null;
    if (!VALID_ACTIONS.includes(action.type as WhoFirstGameActionType)) return null;

    const isHost = room.roomHostId === requesterId;
    const isPlayer = room.players.some((p) => p.socketId === requesterId && !p.isViewer);
    const penaltyEnabled = room.config.whoFirstPenalty ?? false;
    const hostPlays = room.config.whoFirstHostPlays ?? false;
    const canPlay = isPlayer && (!isHost || hostPlays);

    switch (action.type as WhoFirstGameActionType) {
      case 'START_COUNTDOWN':
        if (isHost && state.phase === 'ROUND_RESULT') this.startCountdown(room);
        else return null;
        break;

      case 'PRESS_BUTTON': {
        if (!canPlay) return null;
        if (state.presses.some((p) => p.socketId === requesterId)) return null;

        const pressTime = Date.now();
        if (state.phase === 'COUNTDOWN') {
          if (penaltyEnabled) {
            state.presses.push({
              socketId: requesterId,
              timestamp: pressTime,
              isPenalty: true,
            });
            const expected = this.expectedCount(room);
            if (state.presses.length >= expected && expected > 0) state.phase = 'ROUND_RESULT';
          }
        } else if (state.phase === 'ACTIVE') {
          state.presses.push({
            socketId: requesterId,
            timestamp: pressTime,
            reactionTimeMs: state.activeStartTime ? pressTime - state.activeStartTime : 0,
            isPenalty: false,
          });
          const expected = this.expectedCount(room);
          const active = state.presses.filter((p) => !p.isPenalty).length;
          const fouls = state.presses.filter((p) => p.isPenalty).length;
          if (active + fouls >= expected && expected > 0) {
            state.phase = 'ROUND_RESULT';
            this.resolveRoundWinner(room);
          }
        } else {
          return null;
        }
        break;
      }

      case 'NEXT_ROUND':
        if (isHost && state.phase === 'ROUND_RESULT') {
          if (state.maxRounds === 0 || state.currentRound < state.maxRounds) {
            state.currentRound++;
            this.startCountdown(room);
          } else {
            state.phase = 'FINISHED';
            room.status = RoomStatus.RESULT;
          }
        } else {
          return null;
        }
        break;

      case 'END_GAME':
        if (isHost) {
          state.phase = 'FINISHED';
          room.status = RoomStatus.RESULT;
        } else {
          return null;
        }
        break;

      default:
        return null;
    }

    return room;
  }

  handleDisconnect(): RoomState | null {
    return null;
  }

  remapSocketIds(room: RoomState, oldSocketId: string, newSocketId: string): void {
    const state = room.whoFirstState;
    if (!state) return;
    state.presses.forEach((press) => {
      if (press.socketId === oldSocketId) press.socketId = newSocketId;
    });
    if (state.roundWinnerId === oldSocketId) state.roundWinnerId = newSocketId;
  }

  resetGame(ctx: GameContext): RoomState | null {
    const { room, requesterId } = ctx;
    if (room.status !== RoomStatus.RESULT) return null;
    if (room.roomHostId !== requesterId) return null;

    room.status = RoomStatus.LOBBY;
    this.initState(room);
    return room;
  }

  resolveTimer(room: RoomState): { name: string; deadline: number } | null {
    const state = room.whoFirstState;
    if (state?.phase !== 'COUNTDOWN' || !state.countdownEndTime) return null;
    return { name: 'who-first', deadline: state.countdownEndTime };
  }

  handleServerTimer(ctx: GameContext): RoomState | null {
    const state = ctx.room.whoFirstState;
    if (!state || state.phase !== 'COUNTDOWN') return null;
    state.phase = 'ACTIVE';
    state.activeStartTime = Date.now();
    return ctx.room;
  }

  private rounds(room: RoomState): number {
    return room.config.whoFirstInfiniteRounds
      ? 0
      : (room.config.whoFirstMaxRounds ?? room.config.maxRounds ?? 3);
  }

  private startCountdown(room: RoomState): void {
    const state = room.whoFirstState;
    if (!state) return;
    state.phase = 'COUNTDOWN';
    state.presses = [];
    state.roundWinnerId = undefined;
    const min = room.config.whoFirstMinCountdownMs ?? 2000;
    const max = room.config.whoFirstMaxCountdownMs ?? 5000;
    state.countdownDurationMs = Math.floor(Math.random() * (max - min + 1) + min);
    state.countdownStartTime = Date.now();
    state.countdownEndTime = state.countdownStartTime + state.countdownDurationMs;
  }

  private expectedCount(room: RoomState): number {
    const hostPlays = room.config.whoFirstHostPlays ?? false;
    return (
      room.players.filter((p) => p.connected && !p.isViewer).length - (hostPlays ? 0 : 1)
    );
  }

  private resolveRoundWinner(room: RoomState): void {
    const state = room.whoFirstState;
    if (!state) return;
    const presses = state.presses
      .filter((p) => !p.isPenalty)
      .sort((a, b) => a.timestamp - b.timestamp);
    if (presses.length === 0) return;
    const winnerId = presses[0].socketId;
    state.roundWinnerId = winnerId;
    const winner = room.players.find((p) => p.socketId === winnerId);
    if (winner) winner.score += 1;
  }
}
