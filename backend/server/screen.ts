import { db, mailbox } from './config'
import { excluded, isApplication } from './recruitment'

// Limit maintenance to the configured mailbox. Never remove mail or source files.
async function screen() {
  const mode = process.argv[2] ?? '--preview'
  if (!['--apply', '--restore', '--preview'].includes(mode))
    throw Error('Use --preview, --apply or --restore')
  let cursor: string | undefined
  let count = 0
  for (;;) {
    const batch = await db.email.findMany({
      where: { mailbox, id: cursor ? { gt: cursor } : undefined },
      orderBy: { id: 'asc' },
      take: 25,
      select: {
        id: true,
        flags: true,
        subject: true,
        sender: true,
        body: true,
        files: { select: { name: true } },
        application: { select: { stage: true, edits: { take: 1, select: { id: true } } } },
      },
    })
    if (!batch.length) break
    for (const row of batch) {
      cursor = row.id
      const hidden = row.flags.includes(excluded)
      if (mode === '--restore') {
        if (!hidden) continue
        await db.email.update({
          where: { id: row.id },
          data: { flags: row.flags.filter((v) => v !== excluded) },
        })
      } else {
        if (
          hidden ||
          !row.application ||
          row.application.stage !== 'New' ||
          row.application.edits.length
        )
          continue
        if (
          isApplication(
            row.subject ?? '',
            row.body ?? '',
            row.files.map((f) => f.name),
            row.sender ?? '',
          )
        )
          continue
        if (mode === '--apply')
          await db.email.update({ where: { id: row.id }, data: { flags: { push: excluded } } })
      }
      count++
    }
  }
  console.log(mode, 'matching messages', count)
}
screen()
  .catch(() => {
    console.error('Mailbox screening failed')
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
