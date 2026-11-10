import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import './globals.css';

export const metadata: Metadata = {
  title: { default: fi.appName, template: `%s · ${fi.appName}` },
  description: 'Kotihoidon toiminnanohjaus (demo). Kaikki tiedot ovat keksittyjä.',
  // A demo with fictional data: keep it out of search engines anyway.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fi" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-slate-100 text-slate-900">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
