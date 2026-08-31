import { GameType } from '@repo/types';
import type { Dictionary } from './schema';
import { en } from './en';
import { th } from './th';

export type Language = 'en' | 'th';

export const dictionaries: Record<Language, Dictionary> = { en, th };

export const SUPPORTED_GAME_TYPES: GameType[] = [
  // Registered game adapters. Add a game here (and in the api GameAdapter
  // registry) to make it selectable on the home screen.
  GameType.WHO_FIRST,
  GameType.WHO_AM_I,
  GameType.WHO_KNOW,
  GameType.SABOTEUR,
];
