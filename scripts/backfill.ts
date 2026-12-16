import { db } from '../server/config'
import { institution, qualifications } from '../server/education'
import { parseText } from '../server/extract'
import type { Prisma } from '@prisma/client'

// Read stored plaintext only. Source files, jobs, checkpoints and field locks are unchanged.
async function backfill() {
  let cursor: string | undefined
  let count = 0
  for (;;) {
    const people = await db.candidate.findMany({
      where: cursor ? { id: { gt: cursor } } : {},
      take: 40,
      orderBy: { id: 'asc' },
      select: { id: true },
    })
    if (!people.length) break
    for (const { id } of people) {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Candidate" WHERE id=${id} FOR UPDATE`
        const c = await tx.candidate.findUniqueOrThrow({
          where: { id },
          include: {
            applications: {
              include: {
                emails: {
                  orderBy: { receivedAt: 'desc' },
                  select: {
                    id: true,
                    subject: true,
                    body: true,
                    flags: true,
                    extracted: true,
                    files: { orderBy: { key: 'asc' }, select: { preview: true } },
                  },
                },
              },
            },
          },
        })
        const updates: Prisma.CandidateUpdateInput = {}
        for (const app of c.applications) {
          let skills: string | null = null
          const warnings = new Set(app.flags)
          for (const mail of app.emails) {
            const docs = mail.files.flatMap((f) => (f.preview ? [f.preview] : []))
            const body = mail.body || ''
            const flags = new Set<string>()
            const result = qualifications(body, docs, flags, mail.subject || '')
            const college =
              parseText(body, new Set()).college ||
              institution(body) ||
              parseText(docs.join('\n'), new Set()).college ||
              institution(docs.join('\n'))
            if (college && !c.college && !c.locked.includes('college')) updates.college ??= college
            if (result.passoutYear && !c.locked.includes('passoutYear')) {
              if (c.passoutYear || updates.passoutYear) {
                if ((c.passoutYear || updates.passoutYear) !== result.passoutYear)
                  flags.add('Conflicting pass-out year')
              } else updates.passoutYear = result.passoutYear
            }
            skills ??= result.skills
            for (const flag of flags) if (!mail.flags.includes(flag)) warnings.add(flag)
            const prev = (mail.extracted || {}) as Prisma.JsonObject
            if (!('passoutYear' in prev))
              await tx.email.update({
                where: { id: mail.id },
                data: {
                  extracted: {
                    ...prev,
                    passoutYear: result.passoutYear,
                    skills: result.skills || prev.skills || null,
                    college: prev.college || college,
                  },
                  flags: [...new Set([...mail.flags, ...flags])],
                },
              })
          }
          if (skills && !c.locked.includes('skills') && !c.skills) updates.skills ??= skills
          if ((skills && app.submittedSkills !== skills) || warnings.size !== app.flags.length)
            await tx.application.update({
              where: { id: app.id },
              data: {
                submittedSkills: skills || app.submittedSkills,
                ...(warnings.size !== app.flags.length
                  ? { flags: [...warnings], status: 'Partial' }
                  : {}),
              },
            })
        }
        if (Object.keys(updates).length) await tx.candidate.update({ where: { id }, data: updates })
      })
      count++
      cursor = id
    }
  }
  console.log('Profiles inspected:', count)
}
backfill().finally(() => db.$disconnect())
