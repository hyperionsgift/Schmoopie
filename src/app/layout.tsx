import type { Metadata, Viewport } from 'next';
import { Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Toaster } from '@/components/ui/toaster';
import { ThemeProvider } from '@/context/theme-context';
import { GoogleAnalytics } from '@/components/shared/google-analytics';
import { CookieConsentBanner } from '@/components/shared/cookie-consent-banner';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0A0A12' },
    { media: '(prefers-color-scheme: light)', color: '#F9F5F0' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL('https://schmoopie.app'),
  title: {
    default: 'Schmoopie: Shared Moments — Private Journal & App for Couples',
    template: '%s | Schmoopie',
  },
  description:
    'Your private couples space to share daily moments, photo albums, date-night calendars, wine & dining journals, game night scoreboards, and private chat.',
  keywords: [
    'couples app',
    'shared journal for couples',
    'private couples feed',
    'couple photo albums',
    'date night calendar',
    'wine journal',
    'restaurant log',
    'gin rummy scoreboard',
  ],
  applicationName: 'Schmoopie',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://schmoopie.app',
    siteName: 'Schmoopie: Shared Moments',
    title: 'Schmoopie: Shared Moments — Private App for Couples',
    description:
      'Capture shared moments, photo albums, date-night plans, wines, restaurants, movie nights, and game night standings in one private space for two.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Schmoopie: Shared Moments',
    description:
      'Your private couples space for shared moments, photo albums, calendars, wine & dining logs, and game nights.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Schmoopie',
  },
  alternates: {
    canonical: 'https://schmoopie.app',
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Schmoopie: Shared Moments',
  url: 'https://schmoopie.app',
  applicationCategory: 'LifestyleApplication',
  operatingSystem: 'Web, Android, iOS',
  description:
    'A private couples app for shared moments, photo albums, date-night calendars, wine and dining logs, movie nights, game scoreboards, and private chat.',
  publisher: {
    '@type': 'Organization',
    name: 'The Arx Group LLC',
    url: 'https://arxgroup.co',
    email: 'info@arxgroup.co',
    telephone: '+1-414-455-4949',
  },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
};

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('schmoopie-theme');
    if (t !== 'neo-glass' && t !== 'candlelit' && t !== 'boutique') t = 'neo-glass';
    document.documentElement.setAttribute('data-theme', t);
    if (t === 'boutique') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'neo-glass');
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="neo-glass"
      className={`${plusJakarta.variable} ${fraunces.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="font-body antialiased">
        <GoogleAnalytics />
        <ThemeProvider>
          {children}
          <CookieConsentBanner />
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
