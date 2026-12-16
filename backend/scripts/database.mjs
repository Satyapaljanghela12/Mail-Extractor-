import 'dotenv/config'
import EmbeddedPostgres from 'embedded-postgres'
import { existsSync, mkdirSync } from 'node:fs'
const url = new URL(process.env.DATABASE_URL)
if (url.host !== '127.0.0.1:55439' || url.pathname !== '/foundryy')
  throw Error('Local demo database only')
mkdirSync('.local', { recursive: true })
const pg = new EmbeddedPostgres({
  databaseDir: '.local/db',
  user: url.username,
  password: url.password,
  port: 55439,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--locale=C', '--encoding=UTF8'],
  postgresFlags: ['-h', '127.0.0.1', '-c', 'log_min_error_statement=panic'],
  persistent: true,
  onLog: () => {},
})
if (!existsSync('.local/db/PG_VERSION')) await pg.initialise()
await pg.start()
for (const name of ['foundryy', 'foundryy_test']) {
  try {
    await pg.createDatabase(name)
  } catch (e) {
    if (e.code !== '42P04') throw e
  }
}
console.log('Local PostgreSQL ready on 127.0.0.1:55439')
