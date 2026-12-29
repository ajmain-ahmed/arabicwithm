import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseHostname = supabaseUrl ? new URL(supabaseUrl).hostname : null
const isDev = process.env.NODE_ENV === "development"

const nextConfig: NextConfig = {
  // Isolate browser fixtures from the real catalogue's server caches.
  distDir: process.env.AWM_BROWSER_TEST === '1' ? '.next-browser' : '.next',
  devIndicators: process.env.AWM_BROWSER_TEST === '1' ? false : undefined,
  reactStrictMode: false,
  poweredByHeader: false,
  compress: true,
  serverExternalPackages: ['pdfkit'],
  outputFileTracingIncludes: { '/api/reviewer/export': ['./public/fonts/review/*.ttf'] },
  staticPageGenerationTimeout: 180,
  images: {
    /* Vercel currently rejects optimizer requests with 402. Catalogue and
       homepage assets are already compressed, so serve their bytes directly. */
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    /* Fewer generated widths: slots on the site are ~100-800px, so a short
       ladder cuts cold-optimizer encode work after each deploy. */
    deviceSizes: [640, 828, 1080, 1920],
    imageSizes: [96, 192, 384],
    /* next/image may only proxy our own image endpoints: the covers API
       (book covers carry a ?v= cache-buster) and static homepage artwork. */
    localPatterns: [
      { pathname: '/api/covers/**' },
      { pathname: '/homepage/**' },
    ],
    remotePatterns: [
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'ichef.bbci.co.uk' },
      { protocol: 'https', hostname: 's.france24.com' },
      { protocol: 'https', hostname: 'cnn-arabic-images.cnn.io' },
      { protocol: 'https', hostname: 'images.skynewsarabia.com' },
      { protocol: 'https', hostname: 'www.akhbarona.com' },
      ...(supabaseHostname ? [{ protocol: 'https' as const, hostname: supabaseHostname }] : []),
    ],
  },
  experimental: {
    serverActions: { bodySizeLimit: "51mb" },
    /* Catalogue content changes rarely (admin edits bust the server
       caches), so let browsers reuse recently visited dynamic pages
       instead of re-requesting them on every navigation. */
    staleTimes: {
      dynamic: 1800,
      static: 1800,
    },
    optimizePackageImports: [
      '@mui/material',
      '@mui/icons-material',
      '@dnd-kit/core',
      '@dnd-kit/sortable',
      'lucide-react',
    ],
  },
  async redirects() {
    // Resolve the Admin entry redirect before rendering the streamed router
    // tree, avoiding a hook-order crash during initial client navigation.
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'arabicwithm.com' }],
        destination: 'https://www.arabicwithm.com/:path*',
        permanent: true,
      },
      { source: '/admin', destination: '/admin/shows', permanent: false },
      { source: '/grammar/context/:path*', destination: '/grammar', permanent: true },
      { source: '/grammar/notes/:path*', destination: '/grammar', permanent: true },
    ]
  },
  async headers() {
    return [
      // Homepage HTML and the install manifest must not outlive a deployment.
      { source: '/', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/site.webmanifest', headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
      { source: '/startup-recovery.js', headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval' " : ''}https://www.googletagmanager.com https://www.youtube.com https://s.ytimg.com https://www.youtube.com/iframe_api https://challenges.cloudflare.com`,
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com",
              `img-src 'self' data: blob: https://www.googletagmanager.com https://*.google-analytics.com https://i.ytimg.com https://*.tiktokcdn.com https://*.cdninstagram.com https://*.fbcdn.net https://images.unsplash.com https://ichef.bbci.co.uk https://s.france24.com https://cnn-arabic-images.cnn.io https://images.skynewsarabia.com https://www.akhbarona.com${supabaseUrl ? ` ${supabaseUrl}` : ''}`,
              `connect-src 'self' ${supabaseUrl ?? "https://whbxgwucsoguqzpnpzjd.supabase.co"} https://challenges.cloudflare.com https://www.googletagmanager.com https://www.google.com https://*.google-analytics.com`,
              "media-src 'self' blob: https:",
              "frame-src https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://youtube-nocookie.com https://www.instagram.com https://instagram.com https://www.tiktok.com https://www.facebook.com https://web.facebook.com https://challenges.cloudflare.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join('; '),
          },
        ],
      },
      {
        source: '/:path*\\.(woff2?|ttf|otf|eot)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ]
  },
};

export default nextConfig;
