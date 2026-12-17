const onVercel = process.env.VERCEL === '1'
const endpoint = process.env.API_ORIGIN || (onVercel ? '' : 'http://127.0.0.1:4310')
const api = endpoint ? new URL(endpoint) : null
if (
  api &&
  (api.username ||
    api.password ||
    api.pathname !== '/' ||
    api.search ||
    api.hash ||
    !['http:', 'https:'].includes(api.protocol))
) {
  throw Error('API_ORIGIN must be an HTTP(S) origin without credentials or a path')
}
if (
  onVercel &&
  api &&
  (api.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname))
) {
  throw Error('Set API_ORIGIN to the public HTTPS origin of the Lightsail API')
}

export default {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_INTAKE_READY: api ? '1' : '0' },
  serverExternalPackages: [],
  turbopack: { root: process.cwd() },
  async rewrites() {
    if (!api) return []
    return [
      {
        source: '/api/:path*',
        destination: api.origin + '/api/:path*',
      },
    ]
  },
}
