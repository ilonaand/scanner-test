import type { ReactNode } from 'react';
import { defaultLocale } from '@/i18n/server';
import './globals.css';
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang={defaultLocale()}>
      <body>{children}</body>
    </html>
  );
}
