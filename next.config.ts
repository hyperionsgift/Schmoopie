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
