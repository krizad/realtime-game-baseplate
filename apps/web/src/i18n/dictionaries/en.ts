import { GameType } from '@repo/types';
import type { Dictionary } from './schema';

export const en: Dictionary = {
  games: {
    [GameType.WHO_FIRST]: {
      name: 'Who First',
      tagline: 'A reaction race — press first, but not too early.',
      rules: 'Read the Who First rules',
    },
    [GameType.WHO_AM_I]: {
      name: 'Who Am I',
      tagline: 'Guess the secret word on your card.',
      rules: 'Read the Who Am I rules',
    },
    [GameType.WHO_KNOW]: {
      name: 'Who Know',
      tagline: 'A social deduction game of hidden knowledge.',
      rules: 'Read the Who Know rules',
    },
    [GameType.SABOTEUR]: {
      name: 'Saboteur',
      tagline: 'Dig for gold — trust no one.',
      rules: 'Read the Saboteur rules',
    },
  },
  platform: {
    connecting: 'Connecting…',
    connected: 'Connected',
    displayName: 'Display name',
    enterNamePlaceholder: 'Enter your name',
    enterGame: 'Enter game',
    createRoom: 'Create room',
    joinRoom: 'Join',
    roomCodePlaceholder: 'Room code',
    publicLobbies: 'Public lobbies',
    playersInRoom: 'players in room',
    host: 'Host',
    leave: 'Leave',
    waitingRoom: 'Waiting room',
    startGame: 'Start game',
    startingGame: 'Starting…',
    you: 'You',
    viewer: 'Viewer',
    offline: 'Offline',
    copyLink: 'Copy invite link',
    cancel: 'Cancel',
    close: 'Close',
    noGamesYet: 'No games registered yet.',
    hostSelection: 'Host selection',
    roundRobin: 'Round-robin',
    random: 'Random',
    timerMinutes: 'Timer (minutes)',
    minutes: 'min',
    playAgain: 'Play again',
    connectedTo: 'Connected to',
  },
  result: {
    winners: 'Winners',
    playAgain: 'Play again',
  },
  errors: {
    enterNameFirst: 'Please enter your name first',
    roomNotFound: 'Room not found or name already in use',
    roomClosed: 'The host left. Room closed.',
    invalidAction: 'Invalid action',
  },
  common: {
    yes: 'Yes',
    no: 'No',
    you: 'You',
  },
};
