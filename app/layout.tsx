import type { Metadata } from 'next';
import './globals.css';
import './board.css';

export const metadata: Metadata = { title: 'Perfilão', description: 'O jogo de descobrir pelo jeito próprio' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
