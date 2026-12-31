import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: [
    'firebase-admin',
    '@google-cloud/firestore',
    'jwks-rsa',
    'lru-memoizer',
  ],
  outputFileTracingIncludes: {
    '/api/account/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/auth/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/admin/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/places/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/notifications/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/couple/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/messages/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/dating/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
    '/api/analytics/**/*': [
      './node_modules/lru-memoizer/**/*',
      './node_modules/lru-cache/**/*',
      './node_modules/jwks-rsa/**/*',
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '12mb',
    },
  },
  async headers() {
    return [
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600',
          },
        ],
      },
      {
        source: '/.well-known/apple-app-site-association',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600',
          },
        ],
      },
    ];
  },
  async rewrites() {
    const authBackend =
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
      'schmoopie-shared-moments.firebaseapp.com';
    const upstreamOrigin =
      authBackend === 'schmoopie.app' || authBackend === 'www.schmoopie.app'
        ? 'https://schmoopie-shared-moments.firebaseapp.com'
        : `https://${authBackend}`;
    return [
      {
        source: '/__/auth/:path*',
        destination: `${upstreamOrigin}/__/auth/:path*`,
      },
      {
        source: '/__/firebase/init.json',
        destination: `${upstreamOrigin}/__/firebase/init.json`,
      },
    ];
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
