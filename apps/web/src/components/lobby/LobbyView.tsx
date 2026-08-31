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
    <div className="mx-auto w-full max-w-xl px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">{t(`games.${room.gameType}.name`)}</h2>
          <p className="text-sm text-neutral-500">
            #{room.code} · {count} {t('platform.playersInRoom')}
          </p>
        </div>
        <button
          onClick={leaveRoom}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-100"
        >
          {t('platform.leave')}
        </button>
      </div>

      <ul className="mt-6 space-y-2">
        {room.players.map((p) => (
          <li
            key={p.id}
            className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-3"
          >
            <span className="text-xl">{p.avatar ?? '🙂'}</span>
            <span className="font-medium">{p.name}</span>
            {p.socketId === room.roomHostId && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                {t('platform.host')}
              </span>
            )}
            {p.socketId === socketId && (
              <span className="text-xs text-neutral-400">({t('platform.you')})</span>
            )}
          </li>
        ))}
      </ul>

      {room.status === RoomStatus.LOBBY && (
        <button
          onClick={isHost ? startGame : undefined}
          disabled={!isHost}
          className="mt-6 w-full rounded-lg bg-green-600 py-3 font-medium text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('platform.startGame')}
        </button>
      )}
    </div>
  );
}
