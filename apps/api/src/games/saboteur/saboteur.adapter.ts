import { Injectable } from '@nestjs/common';
import {
  RoomState,
  RoomStatus,
  SaboteurPhase,
  SaboteurRole,
  SaboteurTool,
  SaboteurActionKind,
  SaboteurGoalContent,
  SaboteurCardDef,
  SaboteurBoardCell,
  SaboteurLogEntry,
  GameType,
  SABOTEUR_DRAW_CARDS,
  SABOTEUR_START_CARD,
  SABOTEUR_GOAL_CARD,
  SABOTEUR_GOLD_DECK,
  SABOTEUR_ROLE_TABLE,
  SABOTEUR_HAND_SIZE_TABLE,
  SABOTEUR_TOTAL_ROUNDS,
  SABOTEUR_START_POS,
  SABOTEUR_GOAL_POSITIONS,
  saboteurCellKey,
  saboteurSimulatePlacement,
} from '@repo/types';
import { PrivateStateService } from '../private-state.service';
import { GameAdapter, GameAction, GameContext, StartResult } from '../core/game-adapter';

const ROOM_KEY = '__room__';
const SB_ROLE = 'sbRole';
const SB_HAND = 'sbHand';
const SB_PEEKED = 'sbPeekedGoals';
const SB_ROOM_DECK = 'sbRoomDeck';
const SB_ROOM_GOLD_DECK = 'sbRoomGoldDeck';
const SB_ROOM_GOALS = 'sbRoomGoals';
const SB_ROOM_LEFTOVER_ROLE = 'sbRoomLeftoverRole';

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 10;

const VALID_ACTIONS = [
  'PLACE_PATH',
  'PLAY_ACTION',
  'DISCARD',
  'PICK_GOLD',
  'NEXT_ROUND',
  'END_MATCH',
];

interface HandCard {
  cardId: string;
}

@Injectable()
export class SaboteurAdapter implements GameAdapter {
  readonly gameType = GameType.SABOTEUR;

  constructor(private readonly privateState: PrivateStateService) {}

  defaultConfig(room: RoomState): void {
    room.config.saboteurTurnTimerEnabled ??= false;
    room.config.saboteurTurnTimerSeconds ??= 60;
    room.config.saboteurStoneEndsRound ??= false;
  }

  initState(room: RoomState): void {
    this.privateState.clearRoom(room.code);
    room.saboteurState = undefined;
  }

  startGame(ctx: GameContext): StartResult | null {
    const { room, requesterId } = ctx;
    if (room.status !== RoomStatus.LOBBY) return null;
    if (room.roomHostId !== requesterId) return null;
    const connected = this.connectedPlayerIds(room);
    if (connected.length < MIN_PLAYERS || connected.length > MAX_PLAYERS) return null;

    this.setGoldDeck(room, this.shuffle(SABOTEUR_GOLD_DECK));
    this.startRound(room, 1);
    room.status = RoomStatus.PLAYING;
    return { room };
  }

  handleAction(ctx: GameContext, action: GameAction): RoomState | null {
    const { room, requesterId } = ctx;
    if (!VALID_ACTIONS.includes(action.type)) return null;
    const p = (action.payload ?? {}) as Record<string, unknown>;

    switch (action.type) {
      case 'PLACE_PATH':
        return this.placePath(
          room,
          requesterId,
          p.cardIndex as number,
          p.x as number,
          p.y as number,
          (p.rotation as 0 | 180) === 180 ? 180 : 0,
        );
      case 'PLAY_ACTION':
        return this.playAction(room, requesterId, {
          cardIndex: p.cardIndex as number,
          targetPlayerId: p.targetPlayerId as string | undefined,
          repairTool: p.repairTool as SaboteurTool | undefined,
          goalIndex: p.goalIndex as number | undefined,
          targetX: p.targetX as number | undefined,
          targetY: p.targetY as number | undefined,
        });
      case 'DISCARD':
        return this.discard(room, requesterId, p.cardIndex as number);
      case 'PICK_GOLD':
        return this.pickGold(room, requesterId, p.poolIndex as number);
      case 'NEXT_ROUND':
        return this.nextRound(room, requesterId);
      case 'END_MATCH':
        return this.resetGame(ctx);
      default:
        return null;
    }
  }

  handleDisconnect(ctx: GameContext): RoomState | null {
    this.handlePlayerDisconnect(ctx.room, ctx.requesterId);
    return null;
  }

  remapSocketIds(room: RoomState, oldSocketId: string, newSocketId: string): void {
    const state = room.saboteurState;
    if (!state) return;
    if (state.players[oldSocketId]) {
      state.players[newSocketId] = { ...state.players[oldSocketId], id: newSocketId };
      delete state.players[oldSocketId];
    }
    if (state.activePlayerId === oldSocketId) state.activePlayerId = newSocketId;
    state.turnOrder = state.turnOrder.map((id) => (id === oldSocketId ? newSocketId : id));
    if (state.roundResult) {
      if (state.roundResult.currentPickerId === oldSocketId) {
        state.roundResult.currentPickerId = newSocketId;
      }
      if (state.roundResult.pickOrder) {
        state.roundResult.pickOrder = state.roundResult.pickOrder.map((id) =>
          id === oldSocketId ? newSocketId : id,
        );
      }
    }
    this.privateState.remapSocketId(room.code, oldSocketId, newSocketId);
  }

  resetGame(ctx: GameContext): RoomState | null {
    const { room, requesterId } = ctx;
    if (!room.saboteurState) return null;
    if (room.roomHostId !== requesterId) return null;
    room.status = RoomStatus.LOBBY;
    this.initState(room);
    room.players.forEach((p) => {
      p.score = 0;
    });
    return room;
  }

  resolveTimer(room: RoomState): { name: string; deadline: number } | null {
    const state = room.saboteurState;
    const enabled = room.config.saboteurTurnTimerEnabled;
    const seconds = room.config.saboteurTurnTimerSeconds ?? 60;
    if (
      !enabled ||
      !state ||
      state.currentPhase !== SaboteurPhase.PLAYING ||
      !state.activePlayerId
    ) {
      return null;
    }
    return { name: 'saboteur', deadline: Date.now() + seconds * 1000 };
  }

  handleServerTimer(ctx: GameContext): RoomState | null {
    const { room, requesterId } = ctx;
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.PLAYING) return null;
    if (state.activePlayerId !== requesterId) return null;
    return this.autoPass(room, requesterId);
  }

  // ---------- Private state accessors ----------

  private getRole(room: RoomState, socketId: string): SaboteurRole | undefined {
    return this.privateState.get<SaboteurRole>(room.code, socketId, SB_ROLE);
  }
  private setRole(room: RoomState, socketId: string, role: SaboteurRole): void {
    this.privateState.set(room.code, socketId, SB_ROLE, role);
  }
  private getHand(room: RoomState, socketId: string): HandCard[] {
    return this.privateState.get<HandCard[]>(room.code, socketId, SB_HAND) ?? [];
  }
  private setHand(room: RoomState, socketId: string, hand: HandCard[]): void {
    if (hand.length === 0) this.privateState.delete(room.code, socketId, SB_HAND);
    else this.privateState.set(room.code, socketId, SB_HAND, hand);
  }
  private getPeekedGoals(room: RoomState, socketId: string): Record<string, SaboteurGoalContent> {
    return (
      this.privateState.get<Record<string, SaboteurGoalContent>>(room.code, socketId, SB_PEEKED) ??
      {}
    );
  }
  private getDeck(room: RoomState): string[] {
    return this.privateState.get<string[]>(room.code, ROOM_KEY, SB_ROOM_DECK) ?? [];
  }
  private setDeck(room: RoomState, deck: string[]): void {
    this.privateState.set(room.code, ROOM_KEY, SB_ROOM_DECK, deck);
  }
  private getGoldDeck(room: RoomState): number[] {
    return this.privateState.get<number[]>(room.code, ROOM_KEY, SB_ROOM_GOLD_DECK) ?? [];
  }
  private setGoldDeck(room: RoomState, goldDeck: number[]): void {
    this.privateState.set(room.code, ROOM_KEY, SB_ROOM_GOLD_DECK, goldDeck);
  }
  private getGoalContents(room: RoomState): SaboteurGoalContent[] {
    return (
      this.privateState.get<SaboteurGoalContent[]>(room.code, ROOM_KEY, SB_ROOM_GOALS) ?? [
        'STONE',
        'STONE',
        'STONE',
      ]
    );
  }
  private setGoalContents(room: RoomState, contents: SaboteurGoalContent[]): void {
    this.privateState.set(room.code, ROOM_KEY, SB_ROOM_GOALS, contents);
  }

  // ---------- Round setup ----------

  private connectedPlayerIds(room: RoomState): string[] {
    return room.players.filter((p) => p.connected !== false && !p.isViewer).map((p) => p.socketId);
  }

  private buildDrawPile(): string[] {
    const pile: string[] = [];
    for (const def of SABOTEUR_DRAW_CARDS) {
      for (let i = 0; i < def.quantity; i++) pile.push(def.id);
    }
    return this.shuffle(pile);
  }

  private startRound(room: RoomState, roundNumber: number): void {
    const turnOrder = this.connectedPlayerIds(room);
    const handSize = SABOTEUR_HAND_SIZE_TABLE[turnOrder.length] ?? 4;

    const prevScores: Record<string, number> = {};
    for (const [id, p] of Object.entries(room.saboteurState?.players ?? {}))
      prevScores[id] = p.score;

    this.clearRoundPrivateData(room);
    this.assignRoles(room, turnOrder);

    const goldContents = this.shuffle(['GOLD', 'STONE', 'STONE'] as SaboteurGoalContent[]);
    this.setGoalContents(room, goldContents);

    const deck = this.buildDrawPile();
    this.setDeck(room, deck);
    if (this.getGoldDeck(room).length === 0)
      this.setGoldDeck(room, this.shuffle(SABOTEUR_GOLD_DECK));

    const starterIndex = (roundNumber - 1) % Math.max(turnOrder.length, 1);

    room.saboteurState = {
      currentPhase: SaboteurPhase.PLAYING,
      round: roundNumber,
      activePlayerId: turnOrder[starterIndex] ?? null,
      turnOrder,
      board: this.buildInitialBoard(),
      goalCells: SABOTEUR_GOAL_POSITIONS.map((g) => ({ x: g.x, y: g.y })),
      revealedGoals: [null, null, null],
      stockCount: deck.length,
      players: {},
      log: [],
      lastAction: null,
      roundResult: null,
      finalResults: null,
    };

    room.saboteurState.players = this.initPlayers(room, turnOrder, handSize, prevScores);
    for (const id of turnOrder) {
      for (let i = 0; i < handSize; i++) this.drawCard(room, id);
    }
    this.syncHandSizes(room);
  }

  private clearRoundPrivateData(room: RoomState): void {
    for (const p of room.players) {
      this.privateState.delete(room.code, p.socketId, SB_ROLE);
      this.privateState.delete(room.code, p.socketId, SB_HAND);
      this.privateState.delete(room.code, p.socketId, SB_PEEKED);
    }
    this.privateState.delete(room.code, ROOM_KEY, SB_ROOM_DECK);
    this.privateState.delete(room.code, ROOM_KEY, SB_ROOM_LEFTOVER_ROLE);
  }

  private assignRoles(room: RoomState, playerIds: string[]): void {
    const saboteurCount = SABOTEUR_ROLE_TABLE[playerIds.length] ?? Math.floor(playerIds.length / 3);
    const shuffled = this.shuffle(playerIds);
    const saboteurs = new Set(shuffled.slice(0, saboteurCount));

    const undealtCount = 11 - playerIds.length;
    const undealtSaboteurs = 4 - saboteurCount;
    const leftoverSaboteur = undealtCount > 0 && Math.random() < undealtSaboteurs / undealtCount;
    this.privateState.set(
      room.code,
      ROOM_KEY,
      SB_ROOM_LEFTOVER_ROLE,
      leftoverSaboteur ? SaboteurRole.SABOTEUR : SaboteurRole.MINER,
    );

    for (const id of playerIds) {
      this.setRole(room, id, saboteurs.has(id) ? SaboteurRole.SABOTEUR : SaboteurRole.MINER);
    }
  }

  private buildInitialBoard(): Record<string, SaboteurBoardCell> {
    const board: Record<string, SaboteurBoardCell> = {};
    board[saboteurCellKey(SABOTEUR_START_POS.x, SABOTEUR_START_POS.y)] = {
      cardId: SABOTEUR_START_CARD.id,
      rotation: 0,
    };
    for (const goal of SABOTEUR_GOAL_POSITIONS) {
      board[saboteurCellKey(goal.x, goal.y)] = { cardId: SABOTEUR_GOAL_CARD.id, rotation: 0 };
    }
    return board;
  }

  private initPlayers(
    room: RoomState,
    turnOrder: string[],
    handSize: number,
    prevScores: Record<string, number>,
  ): Record<string, { id: string; score: number; handSize: number; brokenTools: SaboteurTool[] }> {
    const players: Record<
      string,
      { id: string; score: number; handSize: number; brokenTools: SaboteurTool[] }
    > = {};
    for (const id of turnOrder) {
      players[id] = { id, score: prevScores[id] ?? 0, handSize, brokenTools: [] };
      this.setHand(room, id, []);
    }
    return players;
  }

  private drawCard(room: RoomState, socketId: string): void {
    const state = room.saboteurState!;
    const deck = this.getDeck(room);
    const card = deck.pop();
    this.setDeck(room, deck);
    state.stockCount = deck.length;
    if (!card) return;
    const hand = this.getHand(room, socketId);
    hand.push({ cardId: card });
    this.setHand(room, socketId, hand);
  }

  private syncHandSizes(room: RoomState): void {
    const state = room.saboteurState!;
    for (const [socketId, player] of Object.entries(state.players)) {
      player.handSize = this.getHand(room, socketId).length;
    }
  }

  private pushLog(room: RoomState, entry: Omit<SaboteurLogEntry, 'seq'>): void {
    const state = room.saboteurState!;
    state.log = [...(state.log ?? []), { ...entry, seq: (state.log?.length ?? 0) + 1 }].slice(-60);
  }

  private isMember(room: RoomState, socketId: string): boolean {
    return room.players.some((p) => p.socketId === socketId);
  }

  // ---------- Turn flow ----------

  private advanceTurn(room: RoomState): void {
    const state = room.saboteurState!;
    const order = state.turnOrder;
    if (order.length === 0) return;
    const activeIds = new Set(this.connectedPlayerIds(room));

    const canAct = (id: string): boolean => (state.players[id]?.handSize ?? 0) > 0;

    const idx = order.indexOf(state.activePlayerId ?? order[0]);
    let fallback: string | null = null;
    for (let step = 1; step <= order.length; step++) {
      const candidate = order[(idx + step) % order.length];
      if (!activeIds.has(candidate)) continue;
      if (canAct(candidate)) {
        state.activePlayerId = candidate;
        return;
      }
      if (fallback === null) fallback = candidate;
    }
    if (fallback) {
      state.activePlayerId = fallback;
      this.checkExhaustionEnd(room);
    }
  }

  private checkExhaustionEnd(room: RoomState): boolean {
    const state = room.saboteurState!;
    if (state.currentPhase !== SaboteurPhase.PLAYING) return false;
    const deckEmpty = this.getDeck(room).length === 0 && state.stockCount === 0;
    const handsEmpty = Object.values(state.players).every((p) => p.handSize === 0);
    if (!deckEmpty || !handsEmpty) return false;
    this.endRoundSaboteursWin(room);
    return true;
  }

  // ---------- Actions ----------

  private placePath(
    room: RoomState,
    playerId: string,
    cardIndex: number,
    x: number,
    y: number,
    rotation: 0 | 180,
  ): RoomState | null {
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.PLAYING) return null;
    if (state.activePlayerId !== playerId || !this.isMember(room, playerId)) return null;

    const hand = this.getHand(room, playerId);
    if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= hand.length) return null;
    const cardId = hand[cardIndex].cardId;
    const def = SABOTEUR_DRAW_CARDS.find((d) => d.id === cardId);
    if (!def || def.kind !== 'PATH') return null;
    const player = state.players[playerId];
    if (!player || player.brokenTools.length > 0) return null;

    const check = saboteurSimulatePlacement(state.board, x, y, cardId, rotation);
    if (!check.valid) return null;

    hand.splice(cardIndex, 1);
    this.setHand(room, playerId, hand);
    state.board[saboteurCellKey(x, y)] = { cardId, rotation };
    state.lastAction = { playerId, kind: 'PLACE', detail: `${cardId}@${x},${y}` };
    this.pushLog(room, { playerId, kind: 'PLACE', cardId, x, y, rotation });

    return this.afterPlayResolved(room, playerId, check.revealedGoalKeys);
  }

  private playAction(
    room: RoomState,
    playerId: string,
    payload: {
      cardIndex: number;
      targetPlayerId?: string;
      repairTool?: SaboteurTool;
      goalIndex?: number;
      targetX?: number;
      targetY?: number;
    },
  ): RoomState | null {
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.PLAYING) return null;
    if (state.activePlayerId !== playerId || !this.isMember(room, playerId)) return null;

    const hand = this.getHand(room, playerId);
    const { cardIndex } = payload;
    if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= hand.length) return null;
    const cardId = hand[cardIndex].cardId;
    const def = SABOTEUR_DRAW_CARDS.find((d) => d.id === cardId);
    if (!def || def.kind !== 'ACTION' || !def.action) return null;

    if (!this.applyAction(room, playerId, def, payload)) return null;

    hand.splice(cardIndex, 1);
    this.setHand(room, playerId, hand);
    this.drawCard(room, playerId);
    this.syncHandSizes(room);
    state.lastAction = { playerId, kind: 'ACTION', detail: cardId };
    this.pushActionLog(room, playerId, def, payload);

    if (this.checkExhaustionEnd(room)) return room;
    this.advanceTurn(room);
    return room;
  }

  private applyAction(
    room: RoomState,
    playerId: string,
    def: SaboteurCardDef,
    payload: {
      targetPlayerId?: string;
      repairTool?: SaboteurTool;
      goalIndex?: number;
      targetX?: number;
      targetY?: number;
    },
  ): boolean {
    const state = room.saboteurState!;
    const action = def.action!;
    switch (action.kind) {
      case SaboteurActionKind.BREAK: {
        const tool = action.tools![0];
        const target = payload.targetPlayerId ? state.players[payload.targetPlayerId] : undefined;
        if (!target || target.brokenTools.includes(tool)) return false;
        target.brokenTools.push(tool);
        return true;
      }
      case SaboteurActionKind.REPAIR: {
        const target = payload.targetPlayerId ? state.players[payload.targetPlayerId] : undefined;
        if (!target) return false;
        const eligible = action.tools!.filter((t) => target.brokenTools.includes(t));
        if (eligible.length === 0) return false;
        const chosen =
          payload.repairTool && eligible.includes(payload.repairTool)
            ? payload.repairTool
            : eligible[0];
        target.brokenTools = target.brokenTools.filter((t) => t !== chosen);
        return true;
      }
      case SaboteurActionKind.MAP: {
        const goalIndex = payload.goalIndex;
        if (!Number.isInteger(goalIndex) || goalIndex! < 0 || goalIndex! > 2) return false;
        const contents = this.getGoalContents(room);
        const peeked = this.getPeekedGoals(room, playerId);
        peeked[String(goalIndex)] = contents[goalIndex!] ?? 'STONE';
        this.privateState.set(room.code, playerId, SB_PEEKED, peeked);
        return true;
      }
      case SaboteurActionKind.ROCKFALL: {
        const { targetX, targetY } = payload;
        if (!Number.isInteger(targetX) || !Number.isInteger(targetY)) return false;
        const key = saboteurCellKey(targetX!, targetY!);
        const cell = state.board[key];
        if (
          !cell ||
          cell.cardId === SABOTEUR_START_CARD.id ||
          cell.cardId === SABOTEUR_GOAL_CARD.id
        ) {
          return false;
        }
        delete state.board[key];
        return true;
      }
      default:
        return false;
    }
  }

  private pushActionLog(
    room: RoomState,
    playerId: string,
    def: SaboteurCardDef,
    payload: {
      targetPlayerId?: string;
      repairTool?: SaboteurTool;
      goalIndex?: number;
      targetX?: number;
      targetY?: number;
    },
  ): void {
    const action = def.action!;
    if (action.kind === SaboteurActionKind.BREAK)
      this.pushLog(room, {
        playerId,
        kind: 'BREAK',
        tool: action.tools![0],
        targetId: payload.targetPlayerId,
      });
    else if (action.kind === SaboteurActionKind.REPAIR)
      this.pushLog(room, {
        playerId,
        kind: 'REPAIR',
        tool: payload.repairTool ?? action.tools![0],
        targetId: payload.targetPlayerId,
      });
    else if (action.kind === SaboteurActionKind.MAP)
      this.pushLog(room, { playerId, kind: 'MAP', goalIndex: payload.goalIndex });
    else if (action.kind === SaboteurActionKind.ROCKFALL)
      this.pushLog(room, { playerId, kind: 'ROCKFALL', x: payload.targetX, y: payload.targetY });
  }

  private discard(room: RoomState, playerId: string, cardIndex: number): RoomState | null {
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.PLAYING) return null;
    if (state.activePlayerId !== playerId || !this.isMember(room, playerId)) return null;

    const hand = this.getHand(room, playerId);
    if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= hand.length) return null;
    const removed = hand[cardIndex].cardId;
    hand.splice(cardIndex, 1);
    this.setHand(room, playerId, hand);
    this.drawCard(room, playerId);
    this.syncHandSizes(room);
    state.lastAction = { playerId, kind: 'DISCARD' };
    this.pushLog(room, { playerId, kind: 'DISCARD', cardId: removed });

    if (this.checkExhaustionEnd(room)) return room;
    this.advanceTurn(room);
    return room;
  }

  private autoPass(room: RoomState, playerId: string): RoomState | null {
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.PLAYING) return null;
    if (state.activePlayerId !== playerId) return null;
    state.lastAction = { playerId, kind: 'PASS' };
    this.pushLog(room, { playerId, kind: 'PASS' });
    this.advanceTurn(room);
    return room;
  }

  // ---------- Resolution ----------

  private afterPlayResolved(
    room: RoomState,
    playerId: string,
    revealedGoalKeys: string[],
  ): RoomState | null {
    const state = room.saboteurState!;
    this.drawCard(room, playerId);
    this.syncHandSizes(room);

    const contents = this.getGoalContents(room);
    const stoneEndsRound = room.config.saboteurStoneEndsRound === true;
    let goldGoalIndex: number | null = null;
    let revealedStone = false;
    for (const key of revealedGoalKeys) {
      const idx = state.goalCells.findIndex((g) => saboteurCellKey(g.x, g.y) === key);
      if (idx === -1) continue;
      if (state.revealedGoals[idx] === null) state.revealedGoals[idx] = contents[idx] ?? 'STONE';
      if (state.revealedGoals[idx] === 'GOLD') {
        goldGoalIndex = idx;
        break;
      }
      if (state.revealedGoals[idx] === 'STONE') revealedStone = true;
    }

    if (goldGoalIndex !== null) {
      this.beginGoldPick(room, playerId, goldGoalIndex);
      return room;
    }
    if (revealedStone && stoneEndsRound) {
      this.endRoundSaboteursWin(room);
      return room;
    }
    if (this.checkExhaustionEnd(room)) return room;
    this.advanceTurn(room);
    return room;
  }

  private beginGoldPick(room: RoomState, finderId: string, revealedGoalIndex: number): void {
    const state = room.saboteurState!;
    const miners = state.turnOrder.filter((id) => this.getRole(room, id) === SaboteurRole.MINER);

    const reverseOrder = [...state.turnOrder].reverse();
    const finderIdx = reverseOrder.indexOf(finderId);
    const pickOrder: string[] = [];
    for (let i = 0; i < reverseOrder.length; i++) {
      const id = reverseOrder[(finderIdx + i) % reverseOrder.length];
      if (miners.includes(id)) pickOrder.push(id);
    }

    const goldDeck = this.getGoldDeck(room);
    const goldPool: number[] = [];
    for (let i = 0; i < miners.length; i++) {
      const value = goldDeck.pop();
      if (value === undefined) break;
      goldPool.push(value);
    }
    this.setGoldDeck(room, goldDeck);

    state.currentPhase = SaboteurPhase.GOLD_PICK;
    state.roundResult = {
      winnerRole: SaboteurRole.MINER,
      revealedGoalIndex,
      goldPool,
      pickOrder,
      currentPickerId: pickOrder[0] ?? null,
      picks: {},
    };
    this.pushLog(room, { playerId: finderId, kind: 'MINERS_WIN', goalIndex: revealedGoalIndex });
  }

  private pickGold(room: RoomState, playerId: string, poolIndex: number): RoomState | null {
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.GOLD_PICK) return null;
    const result = state.roundResult;
    if (!result || result.currentPickerId !== playerId) return null;
    const pool = result.goldPool ?? [];
    if (!Number.isInteger(poolIndex) || poolIndex < 0 || poolIndex >= pool.length) return null;
    if (pool[poolIndex] < 0) return null;

    const value = pool[poolIndex];
    pool[poolIndex] = -value;
    result.picks = { ...(result.picks ?? {}), [playerId]: value };

    const player = state.players[playerId];
    if (player) player.score += value;
    this.pushLog(room, { playerId, kind: 'PICK_GOLD', value });

    const remaining = (result.pickOrder ?? []).filter((id) => result.picks![id] === undefined);
    result.currentPickerId = remaining[0] ?? null;
    if (!result.currentPickerId) this.finalizeRound(room);
    return room;
  }

  private endRoundSaboteursWin(room: RoomState): void {
    const state = room.saboteurState!;
    const saboteurs = state.turnOrder.filter(
      (id) => this.getRole(room, id) === SaboteurRole.SABOTEUR,
    );
    const bonus = saboteurs.length === 1 ? 4 : 3;

    state.currentPhase = SaboteurPhase.ROUND_END;
    state.roundResult = {
      winnerRole: SaboteurRole.SABOTEUR,
      revealedGoalIndex: null,
      saboteurBonus: bonus,
    };
    for (const id of saboteurs) {
      const player = state.players[id];
      if (player) player.score += bonus;
    }
    for (const id of saboteurs) this.pushLog(room, { playerId: id, kind: 'SABOTEURS_WIN' });
    this.finalizeRound(room);
  }

  private finalizeRound(room: RoomState): void {
    const state = room.saboteurState!;
    state.currentPhase = SaboteurPhase.ROUND_END;
    for (const [socketId, player] of Object.entries(state.players)) {
      player.role = this.getRole(room, socketId);
      const roomPlayer = room.players.find((rp) => rp.socketId === socketId);
      if (roomPlayer) roomPlayer.score = player.score;
    }
  }

  private nextRound(room: RoomState, requesterId: string): RoomState | null {
    const state = room.saboteurState;
    if (!state || state.currentPhase !== SaboteurPhase.ROUND_END) return null;
    if (room.roomHostId !== requesterId) return null;

    if (state.round >= SABOTEUR_TOTAL_ROUNDS) {
      const scores: Record<string, number> = {};
      let best = -Infinity;
      for (const [id, p] of Object.entries(state.players)) {
        scores[id] = p.score;
        if (p.score > best) best = p.score;
      }
      state.currentPhase = SaboteurPhase.GAME_OVER;
      state.finalResults = {
        scores,
        winnerIds: Object.keys(scores).filter((id) => scores[id] === best),
      };
      return room;
    }

    this.startRound(room, state.round + 1);
    return room;
  }

  private handlePlayerDisconnect(room: RoomState, socketId: string): void {
    const state = room.saboteurState;
    if (!state) return;
    if (state.currentPhase === SaboteurPhase.PLAYING && state.activePlayerId === socketId) {
      this.advanceTurn(room);
      return;
    }
    if (state.currentPhase === SaboteurPhase.GOLD_PICK) {
      const result = state.roundResult;
      if (result && result.currentPickerId === socketId) {
        result.pickOrder = (result.pickOrder ?? []).filter((id) => id !== socketId);
        const remaining = (result.pickOrder ?? []).filter((id) => result.picks?.[id] === undefined);
        result.currentPickerId = remaining[0] ?? null;
        if (!result.currentPickerId) this.finalizeRound(room);
      }
    }
  }

  private shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}
