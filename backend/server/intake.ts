import { recruitmentMail } from './recruitment'
import { db, env, hash, mailbox, maxMail } from './config'
import { put } from './storage'
export interface Source {
  epoch: string
  list: (after: number) => Promise<number[]>
  read: (uid: number) => Promise<{ data: Buffer | null; date: Date }>
}
export async function scan(source: Source, id = mailbox) {
  const epoch = source.epoch
  const state = await db.mailbox.upsert({ where: { id }, create: { id, epoch }, update: {} })
  const after = state.epoch === epoch ? Number(state.cursor) : 0
  if (state.epoch !== epoch) await db.mailbox.update({ where: { id }, data: { epoch, cursor: 0 } })
  const uids = (await source.list(after)).filter((n) => n > after).sort((a, b) => a - b)
  for (const uid of uids) {
    const { data, date } = await source.read(uid)
    if (data && data.length > maxMail) throw Error('Message exceeds limit')
    if (data && !(await recruitmentMail(data))) {
      await db.mailbox.updateMany({ where: { id, epoch, cursor: { lt: uid } }, data: { cursor: uid } })
      continue
    }
    const digest = data ? hash(data) : hash(id + '/' + epoch + '/' + uid)
    const key = data ? env.INTAKE_PREFIX + '/' + id + '/' + digest + '/original.eml' : null
    const unique = { mailbox_hash: { mailbox: id, hash: digest } }
    const existing = await db.email.findUnique({ where: unique, select: { id: true } })
    if (!existing && key && data) await put(key, data, 'message/rfc822')
    await db.$transaction(async (tx) => {
      if (!existing)
        await tx.email.upsert({
          where: unique,
          update: {},
          create: {
            mailbox: id,
            epoch,
            uid,
            hash: digest,
            key,
            receivedAt: date,
            job: {
              create: key
                ? {}
                : {
                    status: 'Failed',
                    errors: { create: { reason: 'Message over 25 MiB. Original retained in mailbox.' } },
                  },
            },
          },
        })
      await tx.mailbox.updateMany({ where: { id, epoch, cursor: { lt: uid } }, data: { cursor: uid } })
    })
  }
  await db.mailbox.update({
    where: { id },
    data: { lastSync: new Date(), heartbeat: new Date(), error: null },
  })
}
