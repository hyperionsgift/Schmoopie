import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy', '/terms', '/support', '/delete-account'],
        disallow: ['/dashboard', '/admin', '/api', '/link-account', '/mobile-google-auth'],
      },
    ],
    sitemap: 'https://schmoopie.app/sitemap.xml',
  };
}
