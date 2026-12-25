import type { NextConfig } from 'next';

// Cross-origin isolation lets the browser run the AI models on several CPU threads.
const isolation = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];
// A second wall behind React's escaping: the page loads its files, and sends its requests, only from and to its own address.
// Next puts small inline scripts and React inline styles in the page. The AI models need WebAssembly.
const dev = process.env.NODE_ENV === 'development';
const policy = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", `connect-src 'self' data: blob:${dev ? ' ws:' : ''}`, "worker-src 'self' blob:",
  "object-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
const safety = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Content-Security-Policy', value: policy },
];
// AI crawlers and site copiers that give their name get a short note in place of the page. Search engines and people are not affected.
const COPIERS = '.*(?:GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|Claude-Web|anthropic-ai|CCBot|PerplexityBot|Perplexity-User|Bytespider|Amazonbot|meta-externalagent|meta-externalfetcher|cohere-ai|cohere-training-data-crawler|Diffbot|ImagesiftBot|Omgilibot|Timpibot|YouBot|DuckAssistBot|AI2Bot|img2dataset|FirecrawlAgent|HTTrack|WebCopier|SiteSucker|Scrapy).*';
const forever = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  images: { unoptimized: true }, // no page uses next/image, so its public resizing address is closed
  async rewrites() {
    return { beforeFiles: [{ source: '/:path((?!robots\\.txt$|no-copy\\.txt$).*)', has: [{ type: 'header', key: 'user-agent', value: COPIERS }], destination: '/no-copy.txt' }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      { source: '/:path*', headers: [...isolation, ...safety] },
      { source: '/vendor/:path*', headers: forever },
      // A PDF is untrusted. The browser lets the worker that reads it run no other code and make no request.
      { source: '/vendor/:folder/pdf.worker.min.mjs', headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self'; frame-ancestors 'none'" }] },
      { source: '/models/:path*', headers: forever },
      { source: '/trained/:path*', headers: forever },
    ];
  },
};

export default config;
