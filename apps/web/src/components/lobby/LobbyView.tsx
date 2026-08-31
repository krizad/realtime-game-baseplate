'use client';

import { RoomStatus } from '@repo/types';
import { useGameStore } from '@/store/useGameStore';
import { useTranslate } from '@/hooks/useTranslate';

export function LobbyView() {
  const { t } = useTranslate();
  const room = useGameStore((s) => s.room);
  const socketId = useGameStore((s) => s.socket)?.id ?? '';
  const startGame = useGameStore((s) => s.startGame);
  const leaveRoom = useGameStore((s) => s.leaveRoom);

  if (!room) return null;
  const isHost = room.roomHostId === socketId;
  const count = room.players.length;

  return (
    <div className="card mx-auto w-full max-w-xl p-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-bold">
            <span className="gradient-text">{t(`games.${room.gameType}.name`)}</span>
          </h2>
          <p className="text-sm text-muted">
            #{room.code} · {count} {t('platform.playersInRoom')}
          </p>
        </div>
        <button onClick={leaveRoom} className="btn-ghost">
          {t('platform.leave')}
        </button>
      </div>

      <ul className="mt-6 space-y-2">
        {room.players.map((player) => (
          <li
            key={player.id}
            className="flex items-center gap-3 rounded-xl border border-border bg-white/[0.03] px-4 py-3"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-indigo-500/30 to-fuchsia-500/30 text-xl">
              {player.avatar ?? '🙂'}
            </span>
            <span className="font-medium">{player.name}</span>
            {player.socketId === room.roomHostId && (
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                {t('platform.host')}
              </span>
            )}
            {player.socketId === socketId && (
              <span className="text-xs text-muted">({t('platform.you')})</span>
            )}
          </li>
        ))}
      </ul>

      {room.status === RoomStatus.LOBBY && (
        <button
          onClick={isHost ? startGame : undefined}
          disabled={!isHost}
          className="btn-primary mt-6 w-full py-3"
        >
          {t('platform.startGame')}
        </button>
      )}
    </div>
  );
}
