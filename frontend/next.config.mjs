const apiOrigin = new URL(process.env.API_ORIGIN || 'http://127.0.0.1:4310').origin

export default {
  poweredByHeader: false,
  serverExternalPackages: [],
  turbopack: { root: process.cwd() },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: apiOrigin + '/api/:path*',
      },
    ]
  },
}
