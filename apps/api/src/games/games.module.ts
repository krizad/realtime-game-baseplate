import { Module } from '@nestjs/common';
import { GamesGateway } from './games.gateway';
import { GamesService } from './games.service';
import { GameRegistry } from './core/game-registry';
import { PrivateStateService } from './private-state.service';
import { PlayerSessionService } from './player-session.service';
import { RoomTimerService } from './room-timer.service';

@Module({
  providers: [
    GamesGateway,
    GamesService,
    GameRegistry,
    PrivateStateService,
    PlayerSessionService,
    RoomTimerService,
  ],
  exports: [GamesService, GameRegistry, RoomTimerService, PrivateStateService],
})
export class GamesModule {}
