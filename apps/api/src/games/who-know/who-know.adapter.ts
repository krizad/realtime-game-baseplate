import { Injectable } from '@nestjs/common';
import { RoomState, RoomStatus, Role, UserState, GameType } from '@repo/types';
import { PrivateStateService } from '../private-state.service';
import { GameAdapter, GameAction, GameContext, StartResult } from '../core/game-adapter';

const WK_ROLE = 'wkRole';
const WK_VOTE = 'wkVote';
const WK_SECRET_WORD = 'wkSecretWord';
const MAX_WORD_LENGTH = 60;

const VALID_ACTIONS = ['SET_WORD', 'STOP_TIMER', 'END_QUESTIONING', 'SUBMIT_VOTE', 'END_MATCH'];

@Injectable()
export class WhoKnowAdapter implements GameAdapter {
  readonly gameType = GameType.WHO_KNOW;

  constructor(private readonly privateState: PrivateStateService) {}

  defaultConfig(): void {
    // Uses core room config (hostSelection, timerMin).
  }

  initState(room: RoomState): void {
    this.clearRoles(room);
    room.votes = undefined;
    room.endTime = undefined;
    room.winner = undefined;
    room.hostPlayerId = undefined;
  }

  startGame(ctx: GameContext): StartResult | null {
    const { room, requesterId } = ctx;
    if (room.status !== RoomStatus.LOBBY && room.status !== RoomStatus.RESULT) return null;
    if (room.roomHostId !== requesterId) return null;

    const connected = room.players.filter((p) => p.connected !== false && !p.isViewer);
    if (connected.length < 4) return null;

    room.status = RoomStatus.WORD_SETTING;

    let hostPlayer: UserState;
    if (room.config.hostSelection === 'FIXED') {
      hostPlayer = connected.find((p) => p.socketId === room.roomHostId) || connected[0];
    } else if (room.config.hostSelection === 'RANDOM') {
      hostPlayer = connected[Math.floor(Math.random() * connected.length)];
    } else {
      let eligible = connected.filter((p) => !p.hasBeenHost);
      if (eligible.length === 0) {
        connected.forEach((p) => (p.hasBeenHost = false));
        eligible = connected;
      }
      hostPlayer = eligible[Math.floor(Math.random() * eligible.length)];
    }
    hostPlayer.hasBeenHost = true;

    const remaining = connected.filter((p) => p.socketId !== hostPlayer.socketId);
    const knowPlayer = remaining[Math.floor(Math.random() * remaining.length)];

    const roles: Record<string, Record<string, unknown>> = {};
    room.players.forEach((p) => {
      let role = Role.Unknow;
      if (p.socketId === hostPlayer.socketId) role = Role.Host;
      else if (p.socketId === knowPlayer.socketId) role = Role.Know;
      this.privateState.set(room.code, p.socketId, WK_ROLE, role);
      roles[p.socketId] = { role };
      delete p.role;
    });

    room.hostPlayerId = hostPlayer.socketId;
    return { room, roles };
  }

  handleAction(ctx: GameContext, action: GameAction): RoomState | null {
    const { room, requesterId } = ctx;
    if (!VALID_ACTIONS.includes(action.type)) return null;

    if (action.type === 'END_MATCH') return this.resetGame(ctx);

    if (action.type === 'SET_WORD') {
      const word = (action.payload as { word?: string })?.word ?? '';
      return this.setWord(room, word, requesterId);
    }
    if (action.type === 'STOP_TIMER') return this.stopTimer(room, requesterId);
    if (action.type === 'END_QUESTIONING') {
      return this.endQuestioning(
        room,
        requesterId,
        (action.payload as { timeout?: boolean })?.timeout,
      );
    }
    if (action.type === 'SUBMIT_VOTE') {
      const targetId = (action.payload as { targetId?: string })?.targetId ?? '';
      return this.submitVote(room, requesterId, targetId);
    }
    return null;
  }

  handleDisconnect(ctx: GameContext): RoomState | null {
    const { room } = ctx;
    if (room.status === RoomStatus.VOTING) {
      if (this.resolveVotes(room)) return room;
    }
    return null;
  }

  remapSocketIds(room: RoomState, oldSocketId: string, newSocketId: string): void {
    if (room.hostPlayerId === oldSocketId) room.hostPlayerId = newSocketId;
    if (room.votes) this.remapVotes(room.votes, oldSocketId, newSocketId);
    this.privateState.remapSocketId(room.code, oldSocketId, newSocketId);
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
    if (room.status !== RoomStatus.QUESTIONING || !room.endTime) return null;
    return { name: 'who-know', deadline: room.endTime };
  }

  handleServerTimer(ctx: GameContext): RoomState | null {
    const { room } = ctx;
    if (room.status !== RoomStatus.QUESTIONING) return null;
    room.status = RoomStatus.RESULT;
    room.winner = 'TIMEOUT';
    room.endTime = undefined;
    this.revealRoles(room);
    return room;
  }

  filterPrivateState(
    _room: RoomState,
    socketId: string,
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    const copy = { ...data };
    const role = copy[WK_ROLE];
    // Secret word is only visible to the Host and the Know player.
    if (role !== Role.Host && role !== Role.Know) delete copy[WK_SECRET_WORD];
    return copy;
  }

  // ─── helpers ───────────────────────────────────────────────────────

  private getRole(room: RoomState, socketId: string): Role | undefined {
    return this.privateState.get<Role>(room.code, socketId, WK_ROLE);
  }

  private clearRoles(room: RoomState): void {
    for (const p of room.players) {
      this.privateState.delete(room.code, p.socketId, WK_ROLE);
      this.privateState.delete(room.code, p.socketId, WK_SECRET_WORD);
      this.privateState.delete(room.code, p.socketId, WK_VOTE);
    }
  }

  private revealRoles(room: RoomState): void {
    for (const p of room.players) {
      const role = this.getRole(room, p.socketId);
      if (role) p.role = role;
    }
  }

  private setWord(room: RoomState, word: string, requesterId: string): RoomState | null {
    if (room.status !== RoomStatus.WORD_SETTING) return null;
    if (this.getRole(room, requesterId) !== Role.Host) return null;

    const trimmed = word.trim();
    if (!trimmed || trimmed.length > MAX_WORD_LENGTH) return null;

    room.status = RoomStatus.QUESTIONING;
    const timeMs = (room.config.timerMin || 5) * 60 * 1000;
    room.endTime = Date.now() + timeMs;

    // Store the secret word privately for the Host + Know player only.
    for (const p of room.players) {
      const role = this.getRole(room, p.socketId);
      if (role === Role.Host || role === Role.Know) {
        this.privateState.set(room.code, p.socketId, WK_SECRET_WORD, trimmed);
      }
    }
    return room;
  }

  private stopTimer(room: RoomState, requesterId: string): RoomState | null {
    if (room.status !== RoomStatus.QUESTIONING) return null;
    if (this.getRole(room, requesterId) !== Role.Host) return null;
    room.endTime = undefined;
    return room;
  }

  private endQuestioning(
    room: RoomState,
    requesterId: string,
    timeout?: boolean,
  ): RoomState | null {
    if (room.status !== RoomStatus.QUESTIONING) return null;
    if (this.getRole(room, requesterId) !== Role.Host) return null;

    if (timeout) {
      room.status = RoomStatus.RESULT;
      room.winner = 'TIMEOUT';
      this.revealRoles(room);
    } else {
      room.status = RoomStatus.VOTING;
      room.votes = {};
    }
    room.endTime = undefined;
    return room;
  }

  private submitVote(room: RoomState, voterId: string, targetId: string): RoomState | null {
    if (room.status !== RoomStatus.VOTING) return null;
    const voter = room.players.find((p) => p.socketId === voterId);
    if (!voter || voter.connected === false || voter.isViewer) return null;
    if (this.getRole(room, voterId) === Role.Host) return null;
    if (this.privateState.has(room.code, voterId, WK_VOTE)) return null;

    const target = room.players.find((p) => p.socketId === targetId);
    if (!target || target.connected === false || target.isViewer) return null;
    if (targetId === voterId) return null;
    if (this.getRole(room, targetId) === Role.Host) return null;

    this.privateState.set(room.code, voterId, WK_VOTE, targetId);
    this.resolveVotes(room);
    return room;
  }

  private resolveVotes(room: RoomState): boolean {
    if (room.status !== RoomStatus.VOTING) return false;
    const votes = this.privateState.getRoomData<string>(room.code, WK_VOTE);
    const playingCount = room.players.filter(
      (p) => !p.isViewer && this.getRole(room, p.socketId) !== Role.Host && p.connected !== false,
    ).length;
    const votesCast = votes.size;
    if (playingCount === 0 || (votesCast >= playingCount && playingCount > 0)) {
      room.status = RoomStatus.RESULT;

      const counts: Record<string, number> = {};
      for (const targetId of votes.values()) counts[targetId] = (counts[targetId] || 0) + 1;

      let max = 0;
      let suspected: string[] = [];
      Object.entries(counts).forEach(([id, c]) => {
        if (c > max) {
          max = c;
          suspected = [id];
        } else if (c === max) suspected.push(id);
      });

      const insider = room.players.find((p) => this.getRole(room, p.socketId) === Role.Know);
      const caught = insider && suspected.includes(insider.socketId);

      if (caught) {
        room.winner = 'COMMONERS';
        room.players.forEach((p) => {
          if (p.isViewer) return;
          const role = this.getRole(room, p.socketId);
          if (role !== Role.Know && role !== Role.Host) p.score += 1;
        });
      } else {
        room.winner = 'INSIDER';
        if (insider) insider.score += 2;
      }

      room.votes = {};
      for (const [voterId, targetId] of votes.entries()) room.votes[voterId] = targetId;
      this.revealRoles(room);
      return true;
    }
    return false;
  }

  private remapVotes(
    votes: Record<string, string>,
    oldSocketId: string,
    newSocketId: string,
  ): void {
    if (votes[oldSocketId]) {
      votes[newSocketId] = votes[oldSocketId];
      delete votes[oldSocketId];
    }
    Object.entries(votes).forEach(([voterId, targetId]) => {
      if (targetId === oldSocketId) votes[voterId] = newSocketId;
    });
  }
}
