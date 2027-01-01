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
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL('https://schmoopie.app'),
  title: {
    default: 'Schmoopie — A Place for Couples (and Couples to Be)',
    template: '%s | Schmoopie',
  },
  description:
    'A private home for couples—share moments, photo albums, date-night calendars, wines, dining, and game nights. Flying solo? Log your favorite spots and opt into Find My Schmoopie to match by real taste.',
  keywords: [
    'couples app',
    'shared journal for couples',
    'private couples feed',
    'couple photo albums',
    'date night calendar',
    'find my schmoopie',
    'taste-based matching',
    'wine journal',
    'restaurant log',
    'gin rummy scoreboard',
  ],
  applicationName: 'Schmoopie',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://schmoopie.app',
    siteName: 'Schmoopie',
    title: 'Schmoopie — A Place for Couples (and Couples to Be)',
    description:
      'A private home for couples—share moments, photo albums, date-night calendars, wines, dining, and game nights. Flying solo? Log your favorite spots and opt into Find My Schmoopie to match by real taste.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Schmoopie — A Place for Couples (and Couples to Be)',
    description:
      'A private home for couples—share moments, photo albums, date-night calendars, wines, dining, and game nights. Flying solo? Opt into Find My Schmoopie to match by real taste.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Schmoopie',
  },
  itunes: {
    appId: '6853399677',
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
    'A private home for couples—share moments, photo albums, date-night calendars, wines, dining, and game nights. Flying solo? Log your favorite spots and opt into Find My Schmoopie to match by real taste.',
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
