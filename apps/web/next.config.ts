import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Next 16.4 defaults for new apps. Every signed-in page is dynamic: it reads the session
  // behind a <Suspense> boundary (see app/(supervisor)/loading.tsx) and fetches per request.
  cacheComponents: true,
  partialPrefetching: true,

  // Small self-contained server for the Docker image (see Dockerfile).
  output: 'standalone',
  // Monorepo: trace files from the repository root, not from apps/web.
  outputFileTracingRoot: path.join(__dirname, '..', '..'),
  // packages/shared ships TypeScript source.
  transpilePackages: ['@kotiohjaus/shared'],

  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
