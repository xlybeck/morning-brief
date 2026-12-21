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
  title: 'Morning Edition — Daily Front Page',
  description:
    'A calm, nocturnal editorial front page blending weather, 15-minute electricity spot prices, Flap Notes tasks, training, curated news wires, and Google Workspace.',
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#121315',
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
