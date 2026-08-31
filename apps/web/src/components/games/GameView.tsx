'use client';

import { RoomStatus, GameType } from '@repo/types';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';
import { WhoFirstView } from './who-first/WhoFirstView';
import { WhoAmIView } from './who-am-i/WhoAmIView';
import { WhoKnowView } from './who-know/WhoKnowView';
import { SaboteurView } from './saboteur/SaboteurView';

/**
 * Maps a running game (room.gameType) to its view component. Ported games
 * register a view here. Unported games fall back to a placeholder.
 */
function PlaceholderGame({ gameType }: { gameType: GameType }) {
  const { t } = useTranslate();
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="card p-8 text-center">
        <p className="text-sm text-muted">Game view coming soon</p>
        <p className="mt-1 font-display font-medium">{t(`games.${gameType}.name`)}</p>
      </div>
    </div>
  );
}

export function GameView() {
  const room = useGameStore((s) => s.room);
  if (!room) return null;

  // Overlay a lobby bar even mid-game is handled by LobbyView; here we render
  // the game-specific board when playing.
  if (room.status === RoomStatus.LOBBY) {
    return <div className="flex-1" />;
  }

  switch (room.gameType) {
    case GameType.WHO_FIRST:
      return (
        <div className="flex flex-1 flex-col">
          <WhoFirstView />
        </div>
      );
    case GameType.WHO_AM_I:
      return (
        <div className="flex flex-1 flex-col">
          <WhoAmIView />
        </div>
      );
    case GameType.WHO_KNOW:
      return (
        <div className="flex flex-1 flex-col">
          <WhoKnowView />
        </div>
      );
    case GameType.SABOTEUR:
      return (
        <div className="flex flex-1 flex-col">
          <SaboteurView />
        </div>
      );
    default:
      return (
        <div className="flex flex-1 flex-col">
          <PlaceholderGame gameType={room.gameType} />
        </div>
      );
  }
}
