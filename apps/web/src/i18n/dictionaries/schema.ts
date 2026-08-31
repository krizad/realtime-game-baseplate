import { GameType } from '@repo/types';

export interface GameUiKey {
  name: string;
  tagline: string;
  rules: string;
}

export interface Dictionary {
  games: Record<GameType, GameUiKey>;
  platform: {
    connecting: string;
    connected: string;
    displayName: string;
    enterNamePlaceholder: string;
    enterGame: string;
    createRoom: string;
    joinRoom: string;
    roomCodePlaceholder: string;
    publicLobbies: string;
    playersInRoom: string;
    host: string;
    leave: string;
    waitingRoom: string;
    startGame: string;
    startingGame: string;
    you: string;
    viewer: string;
    offline: string;
    copyLink: string;
    cancel: string;
    close: string;
    noGamesYet: string;
    hostSelection: string;
    roundRobin: string;
    random: string;
    timerMinutes: string;
    minutes: string;
    playAgain: string;
    connectedTo: string;
  };
  result: {
    winners: string;
    playAgain: string;
  };
  errors: {
    enterNameFirst: string;
    roomNotFound: string;
    roomClosed: string;
    invalidAction: string;
  };
  common: {
    yes: string;
    no: string;
    you: string;
  };
  whoFirst: {
    round: string;
    ready: string;
    go: string;
    press: string;
    pressed: string;
    penalty: string;
    roundWinner: string;
    nextRound: string;
    endGame: string;
    gameOver: string;
    waitingResult: string;
    hostStartsPrompt: string;
  };
}
