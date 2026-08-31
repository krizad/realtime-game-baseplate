import { Injectable } from '@nestjs/common';
import { GameType } from '@repo/types';
import { GameAdapter } from './game-adapter';

/**
 * Holds one adapter per GameType. The platform resolves the adapter from this
 * registry instead of switch-casing over game types. Register a new game with
 * `registry.register(myGameAdapter)`.
 */
@Injectable()
export class GameRegistry {
  private readonly adapters = new Map<GameType, GameAdapter>();

  register(adapter: GameAdapter): void {
    if (!adapter.gameType) throw new Error('GameAdapter.gameType must be defined');
    if (this.adapters.has(adapter.gameType)) {
      throw new Error(`Duplicate GameAdapter for ${adapter.gameType}`);
    }
    this.adapters.set(adapter.gameType, adapter);
  }

  get(gameType: GameType): GameAdapter | undefined {
    return this.adapters.get(gameType);
  }

  size(): number {
    return this.adapters.size;
  }
}
