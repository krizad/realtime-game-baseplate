import { Injectable } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import {
  RoomState,
  RoomStatus,
  GameType,
  WhoAmIGameState,
  UserState,
  getRandomWords,
} from '@repo/types';
import { PrivateStateService } from '../private-state.service';
import { GameAdapter, GameAction, GameContext, StartResult } from '../core/game-adapter';

const WAI_MY_WORD = 'waiMyWord';
const WAI_VISIBLE_WORDS = 'waiVisibleWords';
const WAI_SUBMITTED = 'waiSubmittedWord';
const MAX_WORD_LENGTH = 60;
const GEMINI_TIMEOUT_MS = 15_000;

const VALID_ACTION_TYPES = [
  'SUBMIT_PLAYER_WORD',
  'HOST_SUBMIT_WORDS',
  'END_MATCH',
  'VOTE_GUESS',
  'END_TURN',
  'GUESS_WORD',
  'NEXT_TURN',
];

@Injectable()
export class WhoAmIAdapter implements GameAdapter {
  readonly gameType = GameType.WHO_AM_I;

  constructor(private readonly privateState: PrivateStateService) {}

  defaultConfig(room: RoomState): void {
    room.config.maxRounds ??= 3;
    room.config.wordMode ??= 'RANDOM';
  }

  initState(room: RoomState): void {
    this.clearRoomPrivateData(room);
    room.whoAmIState = undefined;
  }

  async startGame(ctx: GameContext): Promise<StartResult | null> {
    const { room, requesterId } = ctx;
    if (room.status !== RoomStatus.LOBBY) return null;
    if (room.roomHostId !== requesterId) return null;

    switch (room.config.wordMode) {
      case 'RANDOM':
        return this.startRandom(room);
      case 'AI_GENERATED':
        return this.startAi(room);
      case 'PLAYER_INPUT':
        return this.startPlayerInput(room);
      case 'HOST_INPUT':
        return this.startAwaitHostInput(room, requesterId);
      default:
        return null;
    }
  }

  handleAction(ctx: GameContext, action: GameAction): RoomState | null {
    const { room, requesterId } = ctx;
    if (!VALID_ACTION_TYPES.includes(action.type)) return null;

    if (action.type === 'END_MATCH') return this.resetGame(ctx);
    if (action.type === 'HOST_SUBMIT_WORDS') {
      return this.startHostInput(
        room,
        requesterId,
        (action.payload as { playerWords?: Record<string, string> })?.playerWords ?? {},
      );
    }
    if (action.type === 'SUBMIT_PLAYER_WORD') {
      const word = (action.payload as { word?: string })?.word ?? '';
      return this.submitPlayerWord(room, requesterId, word);
    }
    return this.handleGameAction(room, requesterId, action);
  }

  handleDisconnect(): RoomState | null {
    return null;
  }

  remapSocketIds(room: RoomState, oldSocketId: string, newSocketId: string): void {
    const state = room.whoAmIState;
    if (!state) return;
    if (state.currentTurn === oldSocketId) state.currentTurn = newSocketId;
    if (state.winner === oldSocketId) state.winner = newSocketId;
    if (state.votes[oldSocketId]) {
      state.votes[newSocketId] = state.votes[oldSocketId];
      delete state.votes[oldSocketId];
    }
    state.eliminatedPlayers = state.eliminatedPlayers.map((id) =>
      id === oldSocketId ? newSocketId : id,
    );
    state.finalGuessUsed = state.finalGuessUsed.map((id) =>
      id === oldSocketId ? newSocketId : id,
    );
    this.privateState.remapSocketId(room.code, oldSocketId, newSocketId);
    this.syncVisibleWords(room);
  }

  /** A player must never see their own card while playing. */
  filterPrivateState(
    _room: RoomState,
    _socketId: string,
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    const copy = { ...data };
    delete copy[WAI_MY_WORD];
    return copy;
  }

  resetGame(ctx: GameContext): RoomState | null {
    const { room, requesterId } = ctx;
    if (room.status !== RoomStatus.RESULT) return null;
    if (room.roomHostId !== requesterId) return null;
    room.status = RoomStatus.LOBBY;
    this.initState(room);
    return room;
  }

  // ─── start variants ────────────────────────────────────────────────

  private async startRandom(room: RoomState): Promise<StartResult | null> {
    if (room.players.length < 2) return null;
    const category = room.config.wordCategory;
    if (!category) return null;
    const lang = (room.config.language as 'en' | 'th') ?? 'th';
    const words = getRandomWords(category, lang, room.players.length).map((w) => w.word);
    if (words.length < room.players.length) return null;
    return this.dealWords(room, words);
  }

  private async startAi(room: RoomState): Promise<StartResult | null> {
    if (room.players.length < 2) return null;
    const lang = (room.config.language as 'en' | 'th') ?? 'th';
    const isThai = lang === 'th';
    const langLabel = isThai ? 'Thai' : 'English';
    const example = isThai
      ? '["หมูปิ้ง", "ช้าง", "นายกรัฐมนตรี"]'
      : '["Elephant", "Harry Potter", "Pizza"]';
    const category = room.config.wordCategory || (isThai ? 'สิ่งของรอบตัว' : 'Random things');

    let words: string[] = [];
    if (process.env.GEMINI_API_KEY) {
      words = await this.generateWithGemini(langLabel, category, room.players.length, example);
    }

    // Fall back to the in-memory word bank if AI is unavailable or short.
    if (words.length < room.players.length) {
      const dbWords = getRandomWords(category, lang, room.players.length).map((w) => w.word);
      if (dbWords.length < room.players.length) return null;
      words = dbWords;
    }
    return this.dealWords(room, words);
  }

  private async generateWithGemini(
    langLabel: string,
    category: string,
    count: number,
    example: string,
  ): Promise<string[]> {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const prompt = `You are an expert game master generating words for the game "Who Am I".
Target Language: ${langLabel}
Category: "${category}"
Count: ${count} words

RULES:
1. Output MUST be strictly NOUNS or VERBS.
2. NEVER output a sentence or long phrase. Keep each item to 1-3 words MAXIMUM.
3. The words should be recognizable but creative.
4. Provide the output as a valid JSON array of strings.

GOOD EXAMPLES: ${example}
BAD EXAMPLES: ["A big animal with a trunk", "Running in the park"]

Output ONLY a JSON array containing exactly ${count} strings. No markdown.`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt,
          config: { responseMimeType: 'application/json', abortSignal: controller.signal },
        });
        const cleanText = (response.text ?? '')
          .replace(/```json/g, '')
          .replace(/```/g, '')
          .trim();
        const parsed = JSON.parse(cleanText) as unknown;
        if (Array.isArray(parsed)) {
          return [
            ...new Set(
              parsed
                .filter((w): w is string => typeof w === 'string')
                .map((w) => w.trim())
                .filter((w) => w && w.length <= MAX_WORD_LENGTH),
            ),
          ];
        }
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      console.error('WhoAmI AI generation failed:', error);
    }
    return [];
  }

  private startPlayerInput(room: RoomState): StartResult | null {
    if (room.players.length < 2) return null;
    room.status = RoomStatus.PLAYING;
    const gameState = this.createGameState(room, '', 'COLLECTING_WORDS');
    gameState.wordSubmissionCategory = room.config.wordCategory || '';
    room.whoAmIState = gameState;
    return { room };
  }

  private startAwaitHostInput(room: RoomState, requesterId: string): StartResult | null {
    if (room.players.length < 3) return null;
    const gamePlayers = room.players.filter((p) => p.socketId !== requesterId);
    if (gamePlayers.length < 2) return null;
    room.status = RoomStatus.PLAYING;
    room.whoAmIState = this.createGameState(room, '', 'AWAITING_HOST_INPUT');
    return { room };
  }

  private startHostInput(
    room: RoomState,
    requesterId: string,
    playerWords: Record<string, string>,
  ): RoomState | null {
    const state = room.whoAmIState;
    if (!state || state.phase !== 'AWAITING_HOST_INPUT') return null;
    if (room.roomHostId !== requesterId) return null;

    const gamePlayers = room.players.filter((p) => p.socketId !== requesterId);
    const trimmed: Record<string, string> = {};
    for (const p of gamePlayers) {
      const word = playerWords[p.socketId]?.trim();
      if (!word || word.length > MAX_WORD_LENGTH) return null;
      trimmed[p.socketId] = word;
    }
    for (const p of gamePlayers) this.setMyWord(room, p.socketId, trimmed[p.socketId]);

    const shuffled = this.shuffle(gamePlayers);
    room.whoAmIState = this.createGameState(room, shuffled[0].socketId, 'ASKING');
    this.syncVisibleWords(room);
    return room;
  }

  // ─── word dealing ──────────────────────────────────────────────────

  private dealWords(room: RoomState, words: string[]): StartResult {
    room.status = RoomStatus.PLAYING;
    const shuffled = this.shuffle(room.players);
    shuffled.forEach((p, idx) => this.setMyWord(room, p.socketId, words[idx]));
    room.whoAmIState = this.createGameState(room, shuffled[0].socketId, 'ASKING');
    this.syncVisibleWords(room);
    return { room };
  }

  private submitPlayerWord(room: RoomState, requesterId: string, word: string): RoomState | null {
    const gameState = room.whoAmIState;
    if (!gameState || gameState.phase !== 'COLLECTING_WORDS') return null;
    if (this.privateState.has(room.code, requesterId, WAI_SUBMITTED)) return null;

    const trimmed = word.trim();
    if (!trimmed || trimmed.length > MAX_WORD_LENGTH) return null;

    const existing = this.privateState.getRoomData<string>(room.code, WAI_SUBMITTED);
    for (const [sid, w] of existing.entries()) {
      if (sid !== requesterId && w.toLowerCase() === trimmed.toLowerCase()) return null;
    }
    this.privateState.set(room.code, requesterId, WAI_SUBMITTED, trimmed);
    if (!gameState.wordSubmittedIds.includes(requesterId)) {
      gameState.wordSubmittedIds.push(requesterId);
    }

    const connected = room.players.filter((p) => p.connected !== false && !p.isViewer);
    const allSubmitted = connected.every((p) =>
      this.privateState.has(room.code, p.socketId, WAI_SUBMITTED),
    );
    if (allSubmitted) this.assignShuffledWords(room, gameState);
    return room;
  }

  private assignShuffledWords(room: RoomState, gameState: WhoAmIGameState): void {
    const players = this.eligiblePlayers(room).filter((p) => p.connected !== false);
    const playerIds = players.map((p) => p.socketId);
    const words = playerIds.map((id) =>
      this.privateState.get<string>(room.code, id, WAI_SUBMITTED)!,
    );

    let shuffled: string[];
    let attempts = 0;
    do {
      shuffled = this.shuffle(words);
      attempts++;
      if (attempts > 100) {
        shuffled = [...words];
        shuffled.push(shuffled.shift()!);
        break;
      }
    } while (shuffled.some((w, i) => w === words[i]));

    playerIds.forEach((id, i) => this.setMyWord(room, id, shuffled[i]));
    gameState.phase = 'ASKING';
    gameState.wordSubmittedIds = [];
    gameState.currentTurn = this.shuffle(players)[0].socketId;
    this.syncVisibleWords(room);
  }

  // ─── game flow actions ─────────────────────────────────────────────

  private handleGameAction(
    room: RoomState,
    requesterId: string,
    action: GameAction,
  ): RoomState | null {
    if (room.status !== RoomStatus.PLAYING) return null;
    const gameState = room.whoAmIState;
    if (!gameState) return null;
    if (gameState.phase === 'COLLECTING_WORDS') return null;

    const vote = (action.payload as { vote?: string })?.vote;
    const guess = (action.payload as { guess?: string })?.guess;

    if (action.type === 'VOTE_GUESS' && vote && ['YES', 'NO', 'MAYBE'].includes(vote)) {
      if (gameState.currentTurn === requesterId) return null;
      if (gameState.turnStatus !== 'VOTING' && gameState.turnStatus !== 'RESULT') return null;
      if (!room.players.find((p) => p.socketId === requesterId && !p.isViewer)) return null;
      gameState.votes[requesterId] = vote as 'YES' | 'NO' | 'MAYBE';
      return room;
    }

    if (action.type === 'END_TURN') {
      if (gameState.currentTurn !== requesterId) return null;
      if (gameState.turnStatus !== 'VOTING') return null;
      if (gameState.phase === 'FINAL_GUESS') return null;

      const players = this.eligiblePlayers(room);
      const currentIndex = players.findIndex((p) => p.socketId === gameState.currentTurn);
      let nextIndex = (currentIndex + 1) % players.length;
      let checked = 0;
      while (
        gameState.eliminatedPlayers.includes(players[nextIndex].socketId) &&
        checked < players.length
      ) {
        nextIndex = (nextIndex + 1) % players.length;
        checked++;
      }
      if (nextIndex <= currentIndex) {
        gameState.currentRound += 1;
        if (gameState.currentRound > gameState.maxRounds) {
          this.enterFinalGuess(room, gameState);
          return room;
        }
      }
      gameState.currentTurn = players[nextIndex].socketId;
      gameState.currentGuess = null;
      gameState.turnStatus = 'VOTING';
      gameState.votes = {};
      return room;
    }

    if (action.type === 'GUESS_WORD') {
      if (gameState.currentTurn !== requesterId) return null;
      if (gameState.turnStatus !== 'VOTING') return null;
      if (typeof guess !== 'string' || !guess.trim()) return null;
      if (gameState.eliminatedPlayers.includes(requesterId)) return null;
      gameState.turnStatus = 'RESULT';
      gameState.guessResult = true;
      gameState.guessedWord = guess.trim();
      gameState.votes = {};
      return room;
    }

    if (action.type === 'NEXT_TURN') {
      if (gameState.turnStatus !== 'RESULT') return null;
      if (gameState.currentTurn !== requesterId && room.roomHostId !== requesterId) return null;

      const votes = Object.values(gameState.votes);
      const yes = votes.filter((v) => v === 'YES').length;
      const no = votes.filter((v) => v === 'NO').length;
      const correct = yes > no;

      if (gameState.guessResult && correct) {
        const active = room.players.find((p) => p.socketId === gameState.currentTurn);
        if (active) active.score += 1;
        this.finishGame(room, gameState, gameState.currentTurn);
      } else if (gameState.phase === 'FINAL_GUESS') {
        gameState.finalGuessUsed.push(gameState.currentTurn);
        const next = this.findNextPlayer(room, gameState, gameState.currentTurn);
        if (!next) this.finishGame(room, gameState, null);
        else this.resetTurn(gameState, next);
      } else {
        gameState.eliminatedPlayers.push(gameState.currentTurn);
        const activeCount = this.eligiblePlayers(room).filter(
          (p) => !gameState.eliminatedPlayers.includes(p.socketId),
        ).length;
        if (activeCount === 0) {
          this.finishGame(room, gameState, null);
          return room;
        }
        const next = this.findNextPlayer(room, gameState, gameState.currentTurn);
        if (!next) {
          this.finishGame(room, gameState, null);
        } else {
          const players = this.eligiblePlayers(room);
          if (
            players.findIndex((p) => p.socketId === next) <=
            players.findIndex((p) => p.socketId === gameState.currentTurn)
          ) {
            gameState.currentRound += 1;
            if (gameState.currentRound > gameState.maxRounds) {
              this.enterFinalGuess(room, gameState);
              return room;
            }
          }
          this.resetTurn(gameState, next);
        }
      }
      return room;
    }

    return null;
  }

  // ─── helpers ───────────────────────────────────────────────────────

  private createGameState(
    room: RoomState,
    currentTurn: string,
    phase: WhoAmIGameState['phase'],
  ): WhoAmIGameState {
    return {
      currentTurn,
      currentGuess: null,
      votes: {},
      turnStatus: 'VOTING',
      winner: null,
      currentRound: 1,
      maxRounds: room.config.maxRounds || 3,
      eliminatedPlayers: [],
      phase,
      finalGuessUsed: [],
      wordSubmittedIds: [],
    };
  }

  private eligiblePlayers(room: RoomState): UserState[] {
    const base =
      room.config?.wordMode === 'HOST_INPUT'
        ? room.players.filter((p) => p.socketId !== room.roomHostId)
        : room.players;
    return base.filter((p) => !p.isViewer);
  }

  private findNextPlayer(room: RoomState, s: WhoAmIGameState, after: string): string | null {
    const players = this.eligiblePlayers(room);
    const idx = players.findIndex((p) => p.socketId === after);
    const start = idx === -1 ? 0 : idx + 1;
    for (let i = 0; i < players.length; i++) {
      const p = players[(start + i) % players.length];
      if (s.eliminatedPlayers.includes(p.socketId)) continue;
      if (s.phase === 'FINAL_GUESS' && s.finalGuessUsed.includes(p.socketId)) continue;
      return p.socketId;
    }
    return null;
  }

  private enterFinalGuess(room: RoomState, s: WhoAmIGameState): void {
    const players = this.eligiblePlayers(room);
    s.phase = 'FINAL_GUESS';
    const first = this.findNextPlayer(room, s, players[players.length - 1].socketId);
    if (!first) this.finishGame(room, s, null);
    else this.resetTurn(s, first);
  }

  private resetTurn(s: WhoAmIGameState, next: string): void {
    s.currentTurn = next;
    s.currentGuess = null;
    s.turnStatus = 'VOTING';
    s.votes = {};
    s.guessResult = undefined;
    s.guessedWord = undefined;
  }

  private finishGame(room: RoomState, s: WhoAmIGameState, winner: string | null): void {
    s.winner = winner;
    room.status = RoomStatus.RESULT;
    const revealed: Record<string, string> = {};
    for (const p of room.players) {
      const word = this.privateState.get<string>(room.code, p.socketId, WAI_MY_WORD);
      if (word) revealed[p.socketId] = word;
    }
    s.revealedWords = revealed;
  }

  private setMyWord(room: RoomState, socketId: string, word: string): void {
    this.privateState.set(room.code, socketId, WAI_MY_WORD, word);
  }

  private syncVisibleWords(room: RoomState): void {
    const allWords: Record<string, string> = {};
    for (const p of room.players) {
      const word = this.privateState.get<string>(room.code, p.socketId, WAI_MY_WORD);
      if (word) allWords[p.socketId] = word;
    }
    for (const p of room.players) {
      const visible: Record<string, string> = {};
      for (const [socketId, word] of Object.entries(allWords)) {
        if (socketId !== p.socketId) visible[socketId] = word;
      }
      if (Object.keys(visible).length > 0) {
        this.privateState.set(room.code, p.socketId, WAI_VISIBLE_WORDS, visible);
      }
    }
  }

  private clearRoomPrivateData(room: RoomState): void {
    for (const p of room.players) {
      this.privateState.delete(room.code, p.socketId, WAI_MY_WORD);
      this.privateState.delete(room.code, p.socketId, WAI_VISIBLE_WORDS);
      this.privateState.delete(room.code, p.socketId, WAI_SUBMITTED);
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
