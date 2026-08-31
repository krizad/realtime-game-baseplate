import { APP_VERSION } from '@repo/types';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <h1 className="text-3xl font-bold">Realtime Game Baseplate</h1>
      <p className="mt-3 text-sm text-neutral-500">
        Server-authoritative realtime multiplayer games — Next.js + NestJS + Socket.io
      </p>
      <span className="mt-6 rounded-full bg-neutral-200 px-3 py-1 text-xs font-medium">
        {APP_VERSION}
      </span>
    </main>
  );
}
