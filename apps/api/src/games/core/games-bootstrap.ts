import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { GameRegistry } from './game-registry';
import { GameAdapter } from './game-adapter';
import { WhoFirstAdapter } from '../who-first/who-first.adapter';
import { WhoAmIAdapter } from '../who-am-i/who-am-i.adapter';
import { WhoKnowAdapter } from '../who-know/who-know.adapter';
import { SaboteurAdapter } from '../saboteur/saboteur.adapter';

/**
 * Single place to register every game adapter. Add a new game by:
 *   1. implementing a GameAdapter for it,
 *   2. adding it to the `adapters` array below (and to GamesModule providers).
 */
@Injectable()
export class GamesBootstrap implements OnApplicationBootstrap {
  private readonly adapters: GameAdapter[];

  constructor(
    private readonly registry: GameRegistry,
    whoFirstAdapter: WhoFirstAdapter,
    whoAmIAdapter: WhoAmIAdapter,
    whoKnowAdapter: WhoKnowAdapter,
    saboteurAdapter: SaboteurAdapter,
  ) {
    // [REGISTER-GAMES] Add new GameAdapters here.
    this.adapters = [whoFirstAdapter, whoAmIAdapter, whoKnowAdapter, saboteurAdapter];
  }

  onApplicationBootstrap(): void {
    for (const adapter of this.adapters) {
      this.registry.register(adapter);
    }
  }
}
