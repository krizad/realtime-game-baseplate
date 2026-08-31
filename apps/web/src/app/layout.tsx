import { Metadata } from 'next';
import './globals.css';
import { APP_VERSION } from '@repo/types';

export const metadata: Metadata = {
  title: 'Realtime Game Baseplate',
  description: 'Server-authoritative realtime multiplayer game platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">
        {children}
        <div className="fixed bottom-2 right-2 text-xs text-black/30 pointer-events-none z-50 font-medium">
          {APP_VERSION}
        </div>
      </body>
    </html>
  );
}
