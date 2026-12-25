// Fichiers sans empreinte dans leur nom : gardés un jour, puis revalidés en arrière-plan
// (par défaut, le navigateur redemandait chaque texture à chaque visite).
const ASSET_CACHE = [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=2592000' }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      ...['/textures/:path*', '/models/:path*', '/data/:path*', '/milkyway.jpeg']
        .map((source) => ({ source, headers: ASSET_CACHE })),
      { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] },
    ];
  },
};

module.exports = nextConfig;
