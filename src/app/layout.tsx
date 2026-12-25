import type { Metadata } from 'next';
import { Inter, Cairo, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/context/AppContext';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
});

const cairo = Cairo({
  variable: '--font-cairo',
  subsets: ['arabic', 'latin'],
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Subtitle Studio | Advanced AI Subtitle Translation & Localization Platform',
  description:
    'Context-aware AI subtitle translation platform for movies and TV series (.SRT), featuring full-file storyline analysis, persistent terminology glossaries, and specialized Arabic localization.',
};

const PREFS_BOOTSTRAP_SCRIPT = `(function(){try{var l=localStorage.getItem('subtitle_studio_ui_lang');var t=localStorage.getItem('subtitle_studio_theme');var lang=(l==='ar'||l==='en')?l:'en';var dark=t==='dark'||(t==='system'?window.matchMedia('(prefers-color-scheme: dark)').matches:t!=='light');var r=document.documentElement;r.lang=lang;r.dir=lang==='ar'?'rtl':'ltr';r.classList.toggle('dark',dark);r.classList.toggle('light',!dark);if(lang!=='en'){r.setAttribute('data-lang-hydrating','1');setTimeout(function(){r.removeAttribute('data-lang-hydrating');},1500);}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" dir="ltr" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className={`${inter.variable} ${cairo.variable} ${jetbrainsMono.variable} antialiased`}>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
