import 'dotenv/config'
import pg from 'pg'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
const url = new URL(process.env.DATABASE_URL)
if (url.host !== '127.0.0.1:55439' || url.pathname !== '/foundryy')
  throw Error('Run tests with the embedded local database only')
const client = new pg.Client({ connectionString: url.href })
await client.connect()
const name = 'test_' + randomBytes(10).toString('hex')
await client.query('CREATE DATABASE ' + name)
url.pathname = '/' + name
Object.assign(process.env, {
  DATABASE_URL: url.href,
  STORAGE: 'local',
  INTAKE_PREFIX: 'tests/' + name,
  AI_PROVIDER: 'off',
  GROQ_API_KEY: '',
  XAI_API_KEY: '',
  ROLE_SKILLS_JSON: JSON.stringify({ 'Frontend Test': 'React.js, HTML, CSS' }),
  BEDROCK_MODEL: '',
  MAIL_MODE: 'local',
  MAX_TRIES: '3',
})
const run = (...args) => {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit' })
  if (r.status !== 0) throw Error('Test command failed')
}
try {
  run('node_modules/prisma/build/index.js', 'migrate', 'deploy')
  run('--import', 'tsx', '--test', 'tests/intake.test.ts')
} finally {
  await client.query('DROP DATABASE ' + name + ' WITH (FORCE)')
  await client.end()
}
