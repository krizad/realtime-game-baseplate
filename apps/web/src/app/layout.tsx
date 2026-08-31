import { Metadata } from 'next';
import { IBM_Plex_Sans_Thai, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { APP_VERSION } from '@repo/types';

const plex = IBM_Plex_Sans_Thai({
  subsets: ['latin', 'thai'],
  weight: ['100', '200', '300', '400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-plex',
});

const display = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-display',
});

export const metadata: Metadata = {
  title: 'Realtime Game Baseplate',
  description: 'Server-authoritative realtime multiplayer game platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plex.variable} ${display.variable}`}>
      <body className="antialiased min-h-screen font-sans">
        {children}
        <div className="pointer-events-none fixed bottom-3 right-3 z-50 rounded-full border border-border bg-white/5 px-3 py-1 text-[11px] font-medium text-muted backdrop-blur">
          {APP_VERSION}
        </div>
      </body>
    </html>
  );
}
