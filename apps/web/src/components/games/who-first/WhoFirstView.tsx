'use client';

import { useEffect, useState } from 'react';
import { RoomStatus } from '@repo/types';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';

export function WhoFirstView() {
  const { t } = useTranslate();
  const room = useGameStore((s) => s.room);
  const socketId = useGameStore((s) => s.socket)?.id ?? '';
  const gameAction = useGameStore((s) => s.gameAction);

  const state = room?.whoFirstState;
  const [remaining, setRemaining] = useState(0);

  const isHost = room?.roomHostId === socketId;
  const isPlayer = room?.players.some((p) => p.socketId === socketId && !p.isViewer) ?? false;
  const pressedSet = new Set((state?.presses ?? []).map((p) => p.socketId));
  const iPressed = pressedSet.has(socketId);
  const roundWinnerName = state?.roundWinnerId
    ? room?.players.find((p) => p.socketId === state.roundWinnerId)?.name
    : null;

  useEffect(() => {
    if (state?.phase !== 'COUNTDOWN' || !state.countdownEndTime) return;
    const tick = () =>
      setRemaining(Math.max(0, Math.ceil((state.countdownEndTime! - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [state?.phase, state?.countdownEndTime]);

  if (!room || !state) return null;

  const hostPlays = room.config.whoFirstHostPlays ?? false;
  const canPress = isPlayer && (!isHost || hostPlays) && state.phase === 'ACTIVE' && !iPressed;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-8 text-center">
      <p className="text-sm text-neutral-500">
        {t('whoFirst.round')} {state.currentRound}
        {state.maxRounds > 0 ? ` / ${state.maxRounds}` : ''}
      </p>

      {state.phase === 'COUNTDOWN' && <div className="mt-6 text-6xl font-black">{remaining}</div>}

      {state.phase === 'ACTIVE' && (
        <div className="mt-6 text-6xl font-black text-green-600">GO</div>
      )}

      {state.phase === 'ROUND_RESULT' && (
        <div className="mt-6">
          <p className="text-xl font-bold">{t('whoFirst.roundWinner')}</p>
          <p className="mt-1 text-3xl font-black">{roundWinnerName ?? '-'}</p>
          {iPressed &&
            pressedSet &&
            state.presses.some((p) => p.socketId === socketId && p.isPenalty) && (
              <p className="mt-2 text-sm text-red-500">{t('whoFirst.penalty')}</p>
            )}
        </div>
      )}

      {state.phase === 'FINISHED' && room.status === RoomStatus.RESULT && (
        <div className="mt-6 text-3xl font-black">{t('whoFirst.gameOver')}</div>
      )}

      <div className="mt-10 flex flex-col gap-3">
        {canPress && (
          <button
            onClick={() => gameAction('PRESS_BUTTON')}
            className="rounded-full bg-green-600 px-14 py-6 text-2xl font-black text-white transition hover:bg-green-700 active:scale-95"
          >
            {t('whoFirst.press')}
          </button>
        )}

        {state.phase === 'ACTIVE' && iPressed && (
          <p className="text-lg font-medium text-neutral-500">{t('whoFirst.pressed')}</p>
        )}

        {(state.phase === 'COUNTDOWN' || state.phase === 'ACTIVE') && !iPressed && (
          <p className="text-sm text-neutral-400">{t('whoFirst.ready')}</p>
        )}

        {isHost && state.phase === 'ROUND_RESULT' && (
          <div className="flex gap-3">
            <button
              onClick={() => gameAction('NEXT_ROUND')}
              className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
            >
              {t('whoFirst.nextRound')}
            </button>
            <button
              onClick={() => gameAction('END_GAME')}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-medium hover:bg-neutral-100"
            >
              {t('whoFirst.endGame')}
            </button>
          </div>
        )}

        {isHost && state.phase === 'ROUND_RESULT' && !state.presses.some((p) => !p.isPenalty) && (
          <p className="text-xs text-neutral-400">{t('whoFirst.hostStartsPrompt')}</p>
        )}
      </div>
    </div>
  );
}
