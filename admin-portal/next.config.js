/** Next.js config for standalone Admin Portal */
const productionApiUrl = 'https://trocare-api.vercel.app';
const localApiUrl = 'http://localhost:8787';
const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL || process.env.API_URL;
const safeApiUrl =
  process.env.NODE_ENV === 'production' && configuredApiUrl && /localhost|127\.0\.0\.1/.test(configuredApiUrl)
    ? productionApiUrl
    : configuredApiUrl || (process.env.NODE_ENV === 'production' ? productionApiUrl : localApiUrl);

const apiOrigin = (() => {
  try {
    return new URL(safeApiUrl).origin;
  } catch {
    return productionApiUrl;
  }
})();

export default {
  env: {
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '',
    NEXT_PUBLIC_API_URL: safeApiUrl,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  async headers() {
    const isProd = process.env.NODE_ENV === 'production';
    const connectSources = [
      "'self'",
      apiOrigin,
      productionApiUrl,
      'https://*.supabase.co',
      ...(isProd ? [] : ['http://localhost:8787', 'http://127.0.0.1:8787', 'ws://localhost:3011']),
    ].join(' ');

    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https: blob:; font-src 'self' https://fonts.gstatic.com; connect-src ${connectSources}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none';`,
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
        ],
      },
    ];
  },
};
