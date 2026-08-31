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
    <div className="mx-auto w-full max-w-xl px-4 py-12">
      <header className="text-center">
        <div className="mx-auto h-1 w-16 rounded-full bg-gradient-to-r from-indigo-400 via-fuchsia-400 to-cyan-300" />
        <h1 className="mt-4 font-display text-4xl font-bold tracking-tight">
          <span className="gradient-text">Realtime Game Baseplate</span>
        </h1>
        <p className="mt-2 text-sm text-muted">
          {connected ? t('platform.connected') : t('platform.connecting')}
        </p>
      </header>

      <div className="card mt-8 p-5">
        <label className="label">{t('platform.displayName')}</label>
        <div className="mt-2 flex gap-2">
          <input
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onBlur={commitName}
            placeholder={t('platform.enterNamePlaceholder')}
            className="input"
          />
          <button onClick={commitName} className="btn-primary shrink-0">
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
              'card group p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-40',
              'hover:-translate-y-0.5 hover:border-fuchsia-400/40',
            )}
          >
            <div className="font-display text-base font-semibold">
              {t(`games.${gameType}.name`)}
            </div>
            <div className="mt-1 text-xs text-muted">{t(`games.${gameType}.tagline`)}</div>
            <div className="mt-3 text-xs font-medium text-indigo-300 opacity-0 transition group-hover:opacity-100">
              {t('platform.createRoom')} →
            </div>
          </button>
        ))}
      </div>

      <div className="card mt-6 flex gap-2 p-5">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={t('platform.roomCodePlaceholder')}
          className="input uppercase"
        />
        <button
          onClick={() => myName && code && joinRoom(code)}
          disabled={!connected || !myName || !code}
          className="btn-ghost shrink-0"
        >
          {t('platform.joinRoom')}
        </button>
      </div>
    </div>
  );
}
