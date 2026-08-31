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
  gameWhoAmI: {
    yourWord: string;
    round: string;
    wordMode: string;
    modeRandom: string;
    modePlayer: string;
    modeAi: string;
    modeHost: string;
    category: string;
    categoriesLoading: string;
    rounds: string;
    submitYourWord: string;
    wordPlaceholder: string;
    submit: string;
    wordSubmitted: string;
    waitingForAll: string;
    yourTurn: string;
    waitingVotes: string;
    endTurn: string;
    guessPlaceholder: string;
    guess: string;
    votePrompt: string;
    voteCast: string;
    youAreEliminated: string;
    waitingGuess: string;
    gameOver: string;
    noWinner: string;
    winner: string;
    revealedWords: string;
    playAgain: string;
    isGuessCorrect: string;
    correct: string;
    incorrect: string;
  };
  gameWhoKnow: {
    setSecretWord: string;
    secretWordPlaceholder: string;
    confirmWord: string;
    waitingWord: string;
    questioning: string;
    stopTimer: string;
    endQuestioning: string;
    voting: string;
    voteFor: string;
    voteCast: string;
    waitingVotes: string;
    insiderWins: string;
    commonersWin: string;
    timeout: string;
    secretWordWas: string;
    insiderWas: string;
    playAgain: string;
    youAreHost: string;
    youAreInsider: string;
    youAreCommoner: string;
    hostSetup: string;
  };
  gameSaboteur: {
    round: string;
    yourTurn: string;
    waitingTurn: string;
    yourRole: string;
    roleMiner: string;
    roleSaboteur: string;
    yourHand: string;
    discard: string;
    chooseTarget: string;
    placeOnBoard: string;
    goldPick: string;
    pickGold: string;
    minersWin: string;
    saboteursWin: string;
    nextRound: string;
    gameOver: string;
    scores: string;
    log: string;
    stock: string;
  };
}
