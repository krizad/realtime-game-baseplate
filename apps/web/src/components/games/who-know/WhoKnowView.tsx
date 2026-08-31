'use client';

import { useState } from 'react';
import { RoomStatus, Role } from '@repo/types';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';

export function WhoKnowView() {
  const { t } = useTranslate();
  const room = useGameStore((s) => s.room);
  const socketId = useGameStore((s) => s.socket)?.id ?? '';
  const myRole = useGameStore((s) => s.myRole);
  const privateState = useGameStore((s) => s.privateState) as Record<string, unknown> & {
    wkSecretWord?: string;
  };
  const gameAction = useGameStore((s) => s.gameAction);
  const resetGame = useGameStore((s) => s.resetGame);

  const [wordInput, setWordInput] = useState('');
  const [voteTarget, setVoteTarget] = useState('');

  if (!room) return null;
  const isRoomHost = room.roomHostId === socketId;
  const secretWord = privateState.wkSecretWord;
  const isQuestioning = room.status === RoomStatus.QUESTIONING;
  const isVoting = room.status === RoomStatus.VOTING;
  const players = room.players.filter((p) => !p.isViewer);

  // ---- Result ----
  if (room.status === RoomStatus.RESULT) {
    const winnerLabel =
      room.winner === 'COMMONERS'
        ? t('gameWhoKnow.commonersWin')
        : room.winner === 'INSIDER'
          ? t('gameWhoKnow.insiderWins')
          : t('gameWhoKnow.timeout');
    const insider = players.find((p) => p.role === Role.Know);
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-8 text-center">
        <h2 className="text-2xl font-black">{winnerLabel}</h2>
        {secretWord && (
          <p className="mt-3 text-sm text-neutral-500">
            {t('gameWhoKnow.secretWordWas')}{' '}
            <span className="font-semibold">{secretWord}</span>
          </p>
        )}
        {insider && room.winner === 'COMMONERS' && (
          <p className="mt-1 text-sm text-neutral-500">
            {t('gameWhoKnow.insiderWas')} <span className="font-semibold">{insider.name}</span>
          </p>
        )}
        {isRoomHost && (
          <button
            onClick={resetGame}
            className="mt-6 rounded-lg bg-blue-600 px-6 py-2 font-medium text-white hover:bg-blue-700"
          >
            {t('gameWhoKnow.playAgain')}
          </button>
        )}
      </div>
    );
  }

  // ---- Word setting ----
  if (room.status === RoomStatus.WORD_SETTING) {
    const isHostRole = myRole === Role.Host;
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-8">
        <h2 className="text-lg font-bold">
          {isHostRole ? t('gameWhoKnow.setSecretWord') : t('gameWhoKnow.waitingWord')}
        </h2>
        {isHostRole ? (
          <div className="mt-4 flex gap-2">
            <input
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value)}
              placeholder={t('gameWhoKnow.secretWordPlaceholder')}
              className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
            <button
              onClick={() => {
                if (wordInput.trim()) {
                  gameAction('SET_WORD', { word: wordInput.trim() });
                  setWordInput('');
                }
              }}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
            >
              {t('gameWhoKnow.confirmWord')}
            </button>
          </div>
        ) : (
          <div className="mt-4 rounded-lg bg-neutral-100 p-4 text-sm text-neutral-500">
            {t('gameWhoKnow.waitingWord')}
          </div>
        )}
      </div>
    );
  }

  // ---- Questioning ----
  if (isQuestioning) {
    const roleHint =
      myRole === Role.Host
        ? t('gameWhoKnow.youAreHost')
        : myRole === Role.Know
          ? `${t('gameWhoKnow.youAreInsider')} · ${secretWord ?? ''}`
          : t('gameWhoKnow.youAreCommoner');
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-8 text-center">
        <h2 className="text-lg font-bold">{t('gameWhoKnow.questioning')}</h2>
        <p className="mt-2 text-sm text-neutral-500">{roleHint}</p>
        {isRoomHost && (
          <div className="mt-6 flex flex-col gap-2">
            {room.endTime && (
              <button
                onClick={() => gameAction('STOP_TIMER')}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-100"
              >
                {t('gameWhoKnow.stopTimer')}
              </button>
            )}
            <button
              onClick={() => gameAction('END_QUESTIONING')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t('gameWhoKnow.endQuestioning')}
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---- Voting ----
  if (isVoting) {
    const candidates = players.filter((p) => p.role !== Role.Host);
    const iVoted = privateState.wkVote !== undefined;
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-8">
        <h2 className="text-lg font-bold">{t('gameWhoKnow.voting')}</h2>
        {iVoted ? (
          <p className="mt-4 text-sm text-green-600">{t('gameWhoKnow.voteCast')}</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-neutral-500">{t('gameWhoKnow.voting')}</p>
            <ul className="mt-4 space-y-2">
              {candidates.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => {
                      gameAction('SUBMIT_VOTE', { targetId: p.socketId });
                      setVoteTarget(p.socketId);
                    }}
                    className="w-full rounded-lg border border-neutral-300 px-4 py-2 text-left hover:border-blue-500"
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {voteTarget && !iVoted && (
          <p className="mt-3 text-xs text-neutral-400">{t('gameWhoKnow.waitingVotes')}</p>
        )}
      </div>
    );
  }

  return null;
}
