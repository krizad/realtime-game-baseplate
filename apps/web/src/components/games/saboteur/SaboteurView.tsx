'use client';

import { useMemo, useState } from 'react';
import {
  SaboteurPhase,
  SaboteurRole,
  SaboteurActionKind,
  SABOTEUR_START_POS,
  SABOTEUR_GOAL_POSITIONS,
  SABOTEUR_BOARD_BOUNDS,
  saboteurCellKey,
  saboteurGetCardDef,
  saboteurValidPlacements,
} from '@repo/types';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';

interface HandCard {
  cardId: string;
}

export function SaboteurView() {
  const { t } = useTranslate();
  const room = useGameStore((s) => s.room);
  const socketId = useGameStore((s) => s.socket)?.id ?? '';
  const privateState = useGameStore((s) => s.privateState) as Record<string, unknown> & {
    sbRole?: SaboteurRole;
    sbHand?: HandCard[];
  };
  const gameAction = useGameStore((s) => s.gameAction);

  const [selCard, setSelCard] = useState<number | null>(null);
  const [selTarget, setSelTarget] = useState<string>('');
  const [selGoal, setSelGoal] = useState<number | null>(null);

  const state = room?.saboteurState;

  const validPlacements = useMemo(() => {
    if (!state || selCard === null) return [];
    const hand = (privateState.sbHand ?? []) as HandCard[];
    const cardId = hand[selCard]?.cardId;
    if (!cardId) return [];
    const def = saboteurGetCardDef(cardId);
    if (!def || def.kind !== 'PATH') return [];
    return saboteurValidPlacements(state.board, cardId);
  }, [state, selCard, privateState.sbHand]);

  if (!room || !state) return null;

  const isMyTurn = state.activePlayerId === socketId;
  const role = privateState.sbRole;
  const isHost = room.roomHostId === socketId;
  const hand = (privateState.sbHand ?? []) as HandCard[];

  const phase = state.currentPhase;

  // ---- Board cell renderer ----
  const renderBoard = () => {
    const cells = [];
    for (let y = 0; y <= SABOTEUR_BOARD_BOUNDS.maxY; y++) {
      for (let x = 0; x <= SABOTEUR_BOARD_BOUNDS.maxX; x++) {
        const key = saboteurCellKey(x, y);
        const cell = state.board[key];
        const isStart = x === SABOTEUR_START_POS.x && y === SABOTEUR_START_POS.y;
        const goalIndex = SABOTEUR_GOAL_POSITIONS.findIndex((g) => g.x === x && g.y === y);
        const isGoal = goalIndex !== -1;
        const isPlacement = validPlacements.some((p) => p.x === x && p.y === y);
        const revealed = isGoal ? state.revealedGoals[goalIndex] : null;

        let bg = 'bg-neutral-200';
        if (isStart) bg = 'bg-emerald-300';
        else if (isGoal)
          bg =
            revealed === 'GOLD'
              ? 'bg-yellow-300'
              : revealed === 'STONE'
                ? 'bg-stone-400'
                : 'bg-amber-100';
        else if (cell) bg = 'bg-neutral-400';
        if (isPlacement) bg = 'bg-blue-200 ring-2 ring-blue-400';

        cells.push(
          <button
            key={key}
            disabled={!isPlacement}
            onClick={() => {
              if (isPlacement && selCard !== null && isMyTurn) {
                gameAction('PLACE_PATH', {
                  cardIndex: selCard,
                  x,
                  y,
                  rotation: validPlacements.find((p) => p.x === x && p.y === y)?.rotation ?? 0,
                });
                setSelCard(null);
              }
            }}
            className={`aspect-square rounded border border-black/10 text-[10px] ${bg} ${isPlacement ? 'cursor-pointer' : ''}`}
            title={key}
          >
            {isStart
              ? 'S'
              : isGoal
                ? revealed === 'GOLD'
                  ? '💰'
                  : revealed === 'STONE'
                    ? '🪨'
                    : '?'
                : ''}
          </button>,
        );
      }
    }
    return cells;
  };

  // ---- Action panel for the selected card ----
  const selectedCard = selCard !== null ? hand[selCard]?.cardId : null;
  const selectedDef = selectedCard ? saboteurGetCardDef(selectedCard) : undefined;
  const actionKind = selectedDef?.action?.kind;
  const isMyAction = isMyTurn && selectedDef && selectedDef.kind === 'ACTION';
  const players = state.turnOrder;

  const renderResults = () => {
    if (phase === SaboteurPhase.GOLD_PICK && state.roundResult) {
      const result = state.roundResult;
      return (
        <div className="rounded-lg bg-yellow-50 p-4">
          <p className="font-semibold">{t('gameSaboteur.goldPick')}</p>
          <div className="mt-2 flex gap-2">
            {(result.goldPool ?? []).map((val, i) => (
              <button
                key={i}
                disabled={val < 0 || result.currentPickerId !== socketId}
                onClick={() => {
                  gameAction('PICK_GOLD', { poolIndex: i });
                }}
                className="rounded-lg bg-yellow-400 px-3 py-2 font-medium disabled:opacity-30"
              >
                {Math.abs(val)}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (
      (phase === SaboteurPhase.ROUND_END || phase === SaboteurPhase.GAME_OVER) &&
      state.roundResult
    ) {
      const winner =
        state.roundResult.winnerRole === 'SABOTEUR'
          ? t('gameSaboteur.saboteursWin')
          : t('gameSaboteur.minersWin');
      return (
        <div className="rounded-lg bg-neutral-100 p-4 text-center">
          <p className="text-lg font-bold">{winner}</p>
          {phase === SaboteurPhase.ROUND_END && isHost && (
            <button
              onClick={() => gameAction('NEXT_ROUND')}
              className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t('gameSaboteur.nextRound')}
            </button>
          )}
          {phase === SaboteurPhase.GAME_OVER && state.finalResults && (
            <ul className="mt-3 space-y-1 text-sm">
              {Object.entries(state.finalResults.scores).map(([id, score]) => (
                <li key={id} className="flex justify-between">
                  <span>{players.find((p) => p === id) ?? id}</span>
                  <span>{score}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <div className="flex items-center justify-between text-sm text-neutral-500">
        <span>
          {t('gameSaboteur.round')} {state.round}
        </span>
        <span>
          {t('gameSaboteur.stock')}: {state.stockCount}
        </span>
        <span>{isMyTurn ? t('gameSaboteur.yourTurn') : t('gameSaboteur.waitingTurn')}</span>
      </div>

      <div className="mt-3 rounded-xl border border-neutral-200 bg-white p-3">
        <div className="text-xs font-medium text-neutral-500">
          {role === SaboteurRole.SABOTEUR
            ? t('gameSaboteur.roleSaboteur')
            : t('gameSaboteur.roleMiner')}
        </div>
        <div className="mt-2 grid grid-cols-9 gap-1">{renderBoard()}</div>
      </div>

      {renderResults()}

      <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-4">
        <p className="text-sm font-medium">{t('gameSaboteur.yourHand')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {hand.map((card, i) => (
            <button
              key={i}
              onClick={() => setSelCard(selCard === i ? null : i)}
              className={
                selCard === i
                  ? 'rounded-lg border-2 border-blue-500 px-3 py-2 text-sm'
                  : 'rounded-lg border border-neutral-300 px-3 py-2 text-sm hover:border-blue-400'
              }
            >
              {card.cardId.replace(/^path-|^action-/, '')}
            </button>
          ))}
        </div>

        {selCard !== null && isMyTurn && (
          <div className="mt-3">
            {selectedDef?.kind === 'PATH' ? (
              <p className="text-xs text-neutral-500">{t('gameSaboteur.placeOnBoard')}</p>
            ) : isMyAction ? (
              <div className="space-y-2 text-sm">
                {(actionKind === SaboteurActionKind.BREAK ||
                  actionKind === SaboteurActionKind.REPAIR) && (
                  <>
                    <p className="text-xs text-neutral-500">{t('gameSaboteur.chooseTarget')}</p>
                    <div className="flex flex-wrap gap-2">
                      {players
                        .filter((id) => id !== socketId)
                        .map((id) => (
                          <button
                            key={id}
                            onClick={() => setSelTarget(selTarget === id ? '' : id)}
                            className={
                              selTarget === id
                                ? 'rounded-lg bg-blue-500 px-3 py-1.5 text-white'
                                : 'rounded-lg border border-neutral-300 px-3 py-1.5'
                            }
                          >
                            {players.find((p) => p === id) ?? id}
                          </button>
                        ))}
                    </div>
                    <button
                      disabled={!selTarget}
                      onClick={() => {
                        gameAction('PLAY_ACTION', {
                          cardIndex: selCard,
                          targetPlayerId: selTarget,
                        });
                        setSelCard(null);
                        setSelTarget('');
                      }}
                      className="rounded-lg bg-green-600 px-4 py-2 font-medium text-white disabled:opacity-50"
                    >
                      {actionKind === 'BREAK' ? '💔' : '🔧'}
                    </button>
                  </>
                )}
                {actionKind === SaboteurActionKind.MAP && (
                  <>
                    <p className="text-xs text-neutral-500">{t('gameSaboteur.chooseTarget')}</p>
                    <div className="flex gap-2">
                      {[0, 1, 2].map((g) => (
                        <button
                          key={g}
                          onClick={() => setSelGoal(selGoal === g ? null : g)}
                          className={
                            selGoal === g
                              ? 'rounded-lg bg-blue-500 px-3 py-1.5 text-white'
                              : 'rounded-lg border border-neutral-300 px-3 py-1.5'
                          }
                        >
                          {g + 1}
                        </button>
                      ))}
                    </div>
                    <button
                      disabled={selGoal === null}
                      onClick={() => {
                        gameAction('PLAY_ACTION', { cardIndex: selCard, goalIndex: selGoal! });
                        setSelCard(null);
                        setSelGoal(null);
                      }}
                      className="mt-2 rounded-lg bg-green-600 px-4 py-2 font-medium text-white disabled:opacity-50"
                    >
                      🗺️
                    </button>
                  </>
                )}
                {actionKind === SaboteurActionKind.ROCKFALL && (
                  <p className="text-xs text-neutral-500">
                    ROCKFALL: (target selection via board not wired) — discard instead
                  </p>
                )}
              </div>
            ) : null}

            <button
              onClick={() => {
                gameAction('DISCARD', { cardIndex: selCard });
                setSelCard(null);
              }}
              className="mt-2 rounded-lg border border-neutral-300 px-4 py-1.5 text-xs hover:bg-neutral-100"
            >
              {t('gameSaboteur.discard')}
            </button>
          </div>
        )}
      </div>

      {/* Log */}
      {state.log?.length > 0 && (
        <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-4 text-xs">
          <p className="text-sm font-medium">{t('gameSaboteur.log')}</p>
          <ul className="mt-2 space-y-1 text-neutral-500">
            {state.log.slice(-8).map((e) => (
              <li key={e.seq}>
                {players.find((p) => p === e.playerId) ?? e.playerId}: {e.kind}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
