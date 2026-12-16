import { ImapFlow } from 'imapflow'
import cron from 'node-cron'
import { readdir, mkdir, readFile, stat } from 'node:fs/promises'
import { env, mailbox, maxMail, log, db, delay } from './config'
import { scan, Source } from './intake'
const folder = '.local/inbox'
async function local(): Promise<Source> {
  await mkdir(folder, { recursive: true })
  return {
    epoch: 'synthetic-1',
    list: async () =>
      (await readdir(folder)).filter((f) => /^[1-9]\d{0,9}\.eml$/.test(f)).map((f) => parseInt(f)),
    read: async (uid) => {
      const path = folder + '/' + uid + '.eml'
      const info = await stat(path)
      return { data: info.size > maxMail ? null : await readFile(path), date: info.mtime }
    },
  }
}
export function imapSource(client: ImapFlow, epoch: string): Source {
  return {
    epoch,
    list: async (after) => {
      const ids = await client.search({ uid: after + 1 + ':*' }, { uid: true })
      if (!ids) throw Error('Search failed')
      return ids
    },
    read: async (uid) => {
      const meta = await client.fetchOne(String(uid), { size: true, internalDate: true }, { uid: true })
      if (!meta || meta.size == null) throw Error('Metadata unavailable')
      const date = meta.internalDate ? new Date(meta.internalDate) : new Date()
      if (meta.size > maxMail) return { data: null, date }
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true })
      if (!msg || !msg.source || msg.uid !== uid) throw Error('Message unavailable')
      return { data: msg.source, date }
    },
  }
}
export async function listen() {
  let due = true,
    backoff = 1000
  cron.schedule('*/10 * * * *', () => {
    due = true
  })
  for (;;) {
    let client: ImapFlow | undefined
    try {
      await db.mailbox.upsert({ where: { id: mailbox }, create: { id: mailbox, epoch: '' }, update: {} })
      let mode = 'Local',
        source: Source,
        closed = false
      if (env.MAIL_MODE === 'imap') {
        client = new ImapFlow({
          host: env.IMAP_HOST,
          port: env.IMAP_PORT,
          secure: true,
          auth: { user: env.IMAP_USER!, pass: env.IMAP_PASSWORD! },
          logger: false,
          maxLiteralSize: maxMail,
          maxResponseSize: maxMail + 1024 * 1024,
          maxIdleTime: 240000,
        })
        client.on('error', () => {
          closed = true
        })
        client.on('close', () => {
          closed = true
        })
        client.on('exists', () => {
          due = true
        })
        await client.connect()
        const box = await client.mailboxOpen(env.IMAP_FOLDER, { readOnly: true })
        mode = client.capabilities.has('IDLE') ? 'IDLE' : 'Polling'
        source = imapSource(client, box.uidValidity.toString())
      } else source = await local()
      due = true
      let heartbeat = 0
      while (!closed) {
        const state = await db.mailbox.findUniqueOrThrow({ where: { id: mailbox } })
        if (state.requested)
          await db.mailbox.update({ where: { id: mailbox }, data: { requested: false } })
        if (due || state.requested || (mode === 'Local' && Date.now() - heartbeat > 5000)) {
          due = false
          if (
            mode !== 'Local' ||
            state.mode !== mode ||
            state.requested ||
            !state.lastSync ||
            Date.now() - state.lastSync.getTime() > 550000 ||
            (await source.list(Number(state.cursor))).some((uid) => uid > Number(state.cursor))
          )
            await scan(source)
          backoff = 1000
        }
        if (Date.now() - heartbeat > 5000) {
          await db.mailbox.update({
            where: { id: mailbox },
            data: { mode, heartbeat: new Date(), error: null },
          })
          heartbeat = Date.now()
        }
        await delay(900)
      }
    } catch {
      log('listener_interrupted')
    } finally {
      client?.close()
    }
    await db.mailbox
      .updateMany({
        where: { id: mailbox },
        data: { mode: 'Offline', error: 'Connection or capture failed. Reconnecting.' },
      })
      .catch(() => {})
    await delay(backoff)
    backoff = Math.min(backoff * 2, 60000)
  }
}
if (process.argv[1]?.endsWith('listener.ts')) void listen()
