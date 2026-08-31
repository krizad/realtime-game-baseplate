'use client';

import { useMemo, useState } from 'react';
import { RoomStatus, getCategories, WordCategoryGroup } from '@repo/types';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';
import { useI18nStore } from '@/store/useI18nStore';
import { cn } from '@/lib/utils';

type WordMode = 'HOST_INPUT' | 'RANDOM' | 'PLAYER_INPUT' | 'AI_GENERATED';

const MODES: WordMode[] = ['RANDOM', 'PLAYER_INPUT', 'AI_GENERATED', 'HOST_INPUT'];

export function WhoAmIView() {
  const { t } = useTranslate();
  const { language } = useI18nStore();
  const room = useGameStore((s) => s.room);
  const socketId = useGameStore((s) => s.socket)?.id ?? '';
  const privateState = useGameStore((s) => s.privateState);
  const gameAction = useGameStore((s) => s.gameAction);
  const updateConfig = useGameStore((s) => s.updateConfig);
  const startGame = useGameStore((s) => s.startGame);
  const resetGame = useGameStore((s) => s.resetGame);

  const [wordInput, setWordInput] = useState('');
  const [guessInput, setGuessInput] = useState('');

  const categories = useMemo(() => getCategories(language as 'en' | 'th'), [language]);

  if (!room) return null;
  const state = room.whoAmIState;
  const isHost = room.roomHostId === socketId;
  const isPlayer = room.players.some((p) => p.socketId === socketId && !p.isViewer);
  const visibleWords = (privateState as Record<string, unknown>)['waiVisibleWords'] as
    Record<string, string> | undefined;

  // ---- Lobby config ----
  if (room.status === RoomStatus.LOBBY) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-6">
        <div className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-lg font-bold">{t('games.WHO_AM_I.name')}</h2>

          <div className="mt-4 grid gap-4">
            <div>
              <label className="text-xs font-medium text-neutral-500">
                {t('gameWhoAmI.wordMode')}
              </label>
              <div className="mt-1 flex flex-wrap gap-2">
                {MODES.map((m) => (
                  <button
                    key={m}
                    onClick={() => updateConfig({ wordMode: m })}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-sm',
                      room.config.wordMode === m
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-neutral-300 hover:border-neutral-400',
                    )}
                  >
                    {t(
                      `gameWhoAmI.mode${m === 'HOST_INPUT' ? 'Host' : m === 'RANDOM' ? 'Random' : m === 'PLAYER_INPUT' ? 'Player' : 'Ai'}`,
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-neutral-500">
                {t('gameWhoAmI.category')}
              </label>
              <select
                value={room.config.wordCategory ?? ''}
                onChange={(e) => updateConfig({ wordCategory: e.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                <option value="">—</option>
                {categories.map((c: WordCategoryGroup) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </select>
            </div>

            {isHost && (
              <button
                onClick={startGame}
                disabled={!room.config.wordCategory && room.config.wordMode === 'RANDOM'}
                className="rounded-lg bg-green-600 py-3 font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {t('platform.startGame')}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---- Result ----
  if (room.status === RoomStatus.RESULT) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-8 text-center">
        <h2 className="text-2xl font-black">{t('gameWhoAmI.gameOver')}</h2>
        <p className="mt-1 text-sm text-neutral-500">
          {state?.winner
            ? `${t('gameWhoAmI.winner')}: ${playerName(state.winner)}`
            : t('gameWhoAmI.noWinner')}
        </p>
        {state?.revealedWords && (
          <div className="mt-6 rounded-xl border border-neutral-200 bg-white p-4 text-left">
            <p className="text-sm font-medium">{t('gameWhoAmI.revealedWords')}</p>
            <ul className="mt-2 space-y-1">
              {Object.entries(state.revealedWords).map(([id, word]) => (
                <li key={id} className="flex justify-between text-sm">
                  <span>{playerName(id)}</span>
                  <span className="font-medium">{word}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {isHost && (
          <button
            onClick={resetGame}
            className="mt-6 rounded-lg bg-blue-600 px-6 py-2 font-medium text-white hover:bg-blue-700"
          >
            {t('gameWhoAmI.playAgain')}
          </button>
        )}
      </div>
    );
  }

  if (!state) return null;
  const isMyTurn = state.currentTurn === socketId;
  const isCollecting = state.phase === 'COLLECTING_WORDS';
  const submitted = (privateState as Record<string, unknown>)['waiSubmitted'] as
    boolean | undefined;

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <div className="flex items-center justify-between text-sm text-neutral-500">
        <span>
          {t('gameWhoAmI.round')} {state.currentRound}/{state.maxRounds}
        </span>
        <span>
          {t('gameWhoAmI.yourTurn')}: {isMyTurn ? t('common.you') : playerName(state.currentTurn)}
        </span>
      </div>

      {/* Visible other cards */}
      {visibleWords && Object.keys(visibleWords).length > 0 && (
        <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-xs font-medium text-neutral-500">{t('gameWhoAmI.revealedWords')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(visibleWords).map(([id, word]) => (
              <span key={id} className="rounded-lg bg-neutral-100 px-2 py-1 text-sm">
                {playerName(id)}: {word}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* My secret word is hidden during play — it is revealed in the results. */}

      <div className="mt-6 rounded-2xl border border-neutral-200 bg-white p-6">
        {isCollecting ? (
          <div>
            <p className="text-sm font-medium">{t('gameWhoAmI.submitYourWord')}</p>
            <div className="mt-2 flex gap-2">
              <input
                value={wordInput}
                onChange={(e) => setWordInput(e.target.value)}
                placeholder={t('gameWhoAmI.wordPlaceholder')}
                className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                onClick={() => {
                  if (wordInput.trim()) {
                    gameAction('SUBMIT_PLAYER_WORD', { word: wordInput.trim() });
                    setWordInput('');
                  }
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                {t('gameWhoAmI.submit')}
              </button>
            </div>
            {submitted && (
              <p className="mt-2 text-sm text-green-600">{t('gameWhoAmI.wordSubmitted')}</p>
            )}
            {!submitted && (
              <p className="mt-2 text-xs text-neutral-400">{t('gameWhoAmI.waitingForAll')}</p>
            )}
          </div>
        ) : state.phase === 'AWAITING_HOST_INPUT' ? (
          <p className="text-sm text-neutral-500">{t('gameWhoAmI.modeHost')}</p>
        ) : (
          <div>
            {state.turnStatus === 'VOTING' && (
              <div>
                <p className="text-sm">
                  {isMyTurn
                    ? t('gameWhoAmI.yourTurn')
                    : `${t('gameWhoAmI.yourTurn')}: ${playerName(state.currentTurn)}`}
                </p>
                {isMyTurn ? (
                  <div className="mt-4 flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input
                        value={guessInput}
                        onChange={(e) => setGuessInput(e.target.value)}
                        placeholder={t('gameWhoAmI.guessPlaceholder')}
                        className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                      />
                      <button
                        onClick={() => {
                          if (guessInput.trim()) {
                            gameAction('GUESS_WORD', { guess: guessInput.trim() });
                            setGuessInput('');
                          }
                        }}
                        className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
                      >
                        {t('gameWhoAmI.guess')}
                      </button>
                    </div>
                    <button
                      onClick={() => gameAction('END_TURN')}
                      className="rounded-lg border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-100"
                    >
                      {t('gameWhoAmI.endTurn')}
                    </button>
                  </div>
                ) : isPlayer ? (
                  <div className="mt-4">
                    <p className="text-sm">{t('gameWhoAmI.votePrompt')}</p>
                    <div className="mt-2 flex gap-2">
                      {(['YES', 'NO', 'MAYBE'] as const).map((v) => (
                        <button
                          key={v}
                          onClick={() => gameAction('VOTE_GUESS', { vote: v })}
                          className="rounded-lg border border-neutral-300 px-4 py-2 text-sm hover:border-blue-500"
                        >
                          {t(`common.${v === 'YES' ? 'yes' : v === 'NO' ? 'no' : 'MAYBE'}`)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-neutral-400">{t('gameWhoAmI.waitingGuess')}</p>
                )}
              </div>
            )}

            {state.turnStatus === 'RESULT' && (
              <div className="mt-4 text-center">
                <p className="text-sm font-medium">
                  {t('gameWhoAmI.isGuessCorrect')}{' '}
                  <span className="font-bold">{state.guessedWord}</span>
                </p>
                {isMyTurn && (
                  <button
                    onClick={() => gameAction('NEXT_TURN')}
                    className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    {t('gameWhoAmI.submit')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  function playerName(id: string): string {
    return room?.players.find((p) => p.socketId === id)?.name ?? id;
  }
}
