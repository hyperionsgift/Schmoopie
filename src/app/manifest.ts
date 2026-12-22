import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Schmoopie: Shared Moments',
    short_name: 'Schmoopie',
    description:
      'Your private couples space for shared moments, photo albums, date-night calendars, wine & dining logs, game nights, and private chat.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#0A0A12',
    theme_color: '#8B5CF6',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/apple-icon.svg',
        sizes: '180x180',
        type: 'image/svg+xml',
      },
    ],
    share_target: {
      action: '/dashboard',
      method: 'GET',
      params: {
        title: 'shareTitle',
        text: 'shareText',
        url: 'shareUrl',
      },
    },
  };
}
