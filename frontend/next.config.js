/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [{ source: '/multisource', destination: '/ai-summary', permanent: false }]
  },
  // Next 14 reads this only under `experimental` (it moved to the top level in Next 15)
  experimental: {
    outputFileTracingIncludes: {
      '/api/**': ['./public/data/**'],
    },
  },
}
module.exports = nextConfig
