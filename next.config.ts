import type { NextConfig } from 'next';

// Cross-origin isolation lets the browser run the AI models on several CPU threads.
const isolation = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];
const forever = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  async headers() {
    return [
      { source: '/:path*', headers: [...isolation, { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }] },
      { source: '/vendor/:path*', headers: forever },
      { source: '/models/:path*', headers: forever },
      { source: '/trained/:path*', headers: forever },
    ];
  },
};

export default config;
