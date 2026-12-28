/** Next.js config for Web Admin */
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
  poweredByHeader: false,
  compress: true,
  experimental: {
    optimizePackageImports: ['lucide-react', '@tanstack/react-query'],
  },
  env: {
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '1003393001588-t88qmf226231d6bhf08rld90bnt2719a.apps.googleusercontent.com',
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
    const isHttpsDeploy =
      isProd && (Boolean(process.env.VERCEL) || Boolean(process.env.RENDER) || process.env.ENABLE_HTTPS_CSP === 'true');
    const connectSources = [
      "'self'",
      apiOrigin,
      productionApiUrl,
      'https://accounts.google.com',
      'https://oauth2.googleapis.com',
      'https://*.supabase.co',
      'https://img.vietqr.io',
      'https://provinces.open-api.vn',
      ...(isProd ? [] : ['http://localhost:8787', 'http://127.0.0.1:8787', 'ws://localhost:3001']),
    ].join(' ');

    return [
      {
        source: '/brand/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/icons/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"} https://accounts.google.com https://apis.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; img-src 'self' data: https: blob:; font-src 'self' data:; worker-src 'self'; connect-src ${connectSources}; frame-src 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none';${isHttpsDeploy ? ' upgrade-insecure-requests;' : ''}`,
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
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          {
            key: 'X-Permitted-Cross-Domain-Policies',
            value: 'none',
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
  async redirects() {
    return [
      { source: '/thanh-toan', destination: '/#payment', permanent: true },
      { source: '/payment', destination: '/#payment', permanent: true },
      { source: '/ai', destination: '/#ai', permanent: true },
      { source: '/tinh-nang', destination: '/#features', permanent: true },
      { source: '/features', destination: '/#features', permanent: true },
      { source: '/quy-trinh', destination: '/#workflow', permanent: true },
      { source: '/workflow', destination: '/#workflow', permanent: true },
      { source: '/settings', destination: '/owner/settings', permanent: true },
      { source: '/tenants', destination: '/owner/tenants', permanent: true },
      { source: '/feedback', destination: '/owner/feedback', permanent: true },
      { source: '/profile', destination: '/owner/profile', permanent: true },
      { source: '/dashboard', destination: '/owner/dashboard', permanent: true },
      { source: '/owner/rooms', destination: '/rooms', permanent: true },
      { source: '/owner/contracts', destination: '/contracts', permanent: true },
      { source: '/owner/invoices', destination: '/invoices', permanent: true },
      { source: '/owner/deposits', destination: '/deposits', permanent: true },
      { source: '/owner/payments', destination: '/payments', permanent: true },
      { source: '/owner/facilities', destination: '/facilities', permanent: true },
    ];
  },
};
