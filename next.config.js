/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    // La pestaña Ingeniería es una página estática con visor 3D (public/ingenieria)
    return [
      { source: '/ingenieria', destination: '/ingenieria/index.html' },
      { source: '/ingenieria/tn4d', destination: '/ingenieria/tn4d/index.html' },
    ]
  },
  images: {
    domains: ['images.unsplash.com'],
  },
}
module.exports = nextConfig
