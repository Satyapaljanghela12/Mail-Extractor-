import 'dotenv/config'
export default {
  poweredByHeader: false,
  serverExternalPackages: [],
  turbopack: { root: process.cwd() },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'http://127.0.0.1:' + (process.env.API_PORT || 4310) + '/api/:path*',
      },
    ]
  },
}
