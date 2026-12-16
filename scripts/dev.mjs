import { createRequire } from 'node:module'

const { default: concurrently } = createRequire(new URL('../backend/package.json', import.meta.url))(
  'concurrently',
)
concurrently(['npm --prefix backend run dev', 'npm --prefix frontend run dev'], {
  killOthersOn: ['failure', 'success'],
}).result.catch(() => {
  process.exitCode = 1
})
