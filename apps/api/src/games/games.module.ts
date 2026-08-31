import { Module } from '@nestjs/common';
import { GamesGateway } from './games.gateway';
import { GamesService } from './games.service';
import { GameRegistry } from './core/game-registry';
import { GamesBootstrap } from './core/games-bootstrap';
import { PrivateStateService } from './private-state.service';
import { PlayerSessionService } from './player-session.service';
import { RoomTimerService } from './room-timer.service';
import { WhoFirstAdapter } from './who-first/who-first.adapter';
import { WhoAmIAdapter } from './who-am-i/who-am-i.adapter';
import { WhoKnowAdapter } from './who-know/who-know.adapter';
import { SaboteurAdapter } from './saboteur/saboteur.adapter';

@Module({
  providers: [
    GamesGateway,
    GamesService,
    GameRegistry,
    GamesBootstrap,
    PrivateStateService,
    PlayerSessionService,
    RoomTimerService,
    WhoFirstAdapter,
    WhoAmIAdapter,
    WhoKnowAdapter,
    SaboteurAdapter,
  ],
  exports: [GamesService, GameRegistry, RoomTimerService, PrivateStateService],
})
export class GamesModule {}
