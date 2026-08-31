'use client';

import { useState } from 'react';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';
import { SUPPORTED_GAME_TYPES } from '@/i18n/dictionaries';
import { cn } from '@/lib/utils';

export function HomeView() {
  const { t } = useTranslate();
  const connected = useGameStore((s) => s.connected);
  const myName = useGameStore((s) => s.myName);
  const setName = useGameStore((s) => s.setName);
  const createRoom = useGameStore((s) => s.createRoom);
  const joinRoom = useGameStore((s) => s.joinRoom);

  const [nameInput, setNameInput] = useState('');
  const [code, setCode] = useState('');

  const commitName = () => {
    const name = nameInput.trim();
    if (name) setName(name);
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10">
      <h1 className="text-center text-3xl font-bold">Realtime Game Baseplate</h1>
      <p className="mt-2 text-center text-sm text-neutral-500">
        {connected ? t('platform.connected') : t('platform.connecting')}
      </p>

      <div className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
        <label className="text-sm font-medium">{t('platform.displayName')}</label>
        <div className="mt-2 flex gap-2">
          <input
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onBlur={commitName}
            placeholder={t('platform.enterNamePlaceholder')}
            className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
          <button
            onClick={commitName}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {t('platform.enterGame')}
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {SUPPORTED_GAME_TYPES.map((gameType) => (
          <button
            key={gameType}
            disabled={!connected || !myName}
            onClick={() => createRoom(gameType)}
            className={cn(
              'rounded-xl border p-4 text-left transition',
              'disabled:cursor-not-allowed disabled:opacity-50',
              'hover:border-blue-400 hover:shadow-md',
            )}
          >
            <div className="text-base font-semibold">{t(`games.${gameType}.name`)}</div>
            <div className="mt-1 text-xs text-neutral-500">{t(`games.${gameType}.tagline`)}</div>
          </button>
        ))}
      </div>

      <div className="mt-6 flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={t('platform.roomCodePlaceholder')}
          className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm uppercase outline-none focus:border-blue-500"
        />
        <button
          onClick={() => myName && code && joinRoom(code)}
          disabled={!connected || !myName || !code}
          className="rounded-lg bg-neutral-800 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-900 disabled:opacity-50"
        >
          {t('platform.joinRoom')}
        </button>
      </div>
    </div>
  );
}
