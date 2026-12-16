import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
const secret = () => randomBytes(32).toString('hex')
fs.mkdirSync('.local', { recursive: true })
if (!fs.existsSync('.env')) {
  fs.writeFileSync(
    '.env',
    fs
      .readFileSync('.env.example', 'utf8')
      .replace('REPLACE_DB', secret())
      .replace('REPLACE_ADMIN', secret().slice(0, 20))
      .replace('REPLACE_SESSION', secret()),
    { flag: 'wx', mode: 0o600 },
  )
  console.log('Created .env with local secrets. See ADMIN_EMAIL and ADMIN_PASSWORD for sign-in.')
}
