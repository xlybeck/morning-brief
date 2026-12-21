import type { Metadata, Viewport } from 'next';
import { Cormorant, Commissioner, Source_Code_Pro } from 'next/font/google';
import './globals.css';

const cormorant = Cormorant({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
  display: 'swap',
});

const commissioner = Commissioner({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-commissioner',
  display: 'swap',
});

const sourceCodePro = Source_Code_Pro({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-source-code-pro',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'The Morning Edition',
  description:
    'A calm personal morning front page combining local weather, daily tasks, schedule, electricity prices, markets, and curated dispatches.',
  appleWebApp: {
    capable: true,
    title: 'Morning Edition',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#121315',
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${cormorant.variable} ${commissioner.variable} ${sourceCodePro.variable}`}
    >
      <body className="bg-surface text-on-surface font-body antialiased selection:bg-primary selection:text-on-primary min-h-screen overflow-x-clip">
        {children}
      </body>
    </html>
  );
}
