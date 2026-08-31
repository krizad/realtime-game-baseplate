'use client';

import { useEffect } from 'react';
import { useGameStore } from '@/store/useGameStore';
import { HomeView } from '@/components/lobby/HomeView';
import { LobbyView } from '@/components/lobby/LobbyView';
import { GameView } from '@/components/games/GameView';

export default function Home() {
  const connect = useGameStore((s) => s.connect);
  const room = useGameStore((s) => s.room);

  useEffect(() => {
    connect();
  }, [connect]);

  if (room) {
    return (
      <main className="flex min-h-screen flex-col">
        <div className="mx-auto w-full max-w-3xl flex-1">
          <LobbyView />
          <GameView />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <HomeView />
    </main>
  );
}
