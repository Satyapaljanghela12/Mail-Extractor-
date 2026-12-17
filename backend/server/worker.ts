import { excluded, recruitmentMail } from './recruitment'
import { randomUUID } from 'node:crypto'
import { Job, Prisma } from '@prisma/client'
import { db, env, delay, log, hash } from './config'
import { extract } from './extract'
import { get } from './storage'

const leaseMs = 300000
export async function claim() {
  return db.$transaction(async (tx) => {
    const [old] = await tx.$queryRaw<
      Job[]
    >`SELECT * FROM "Job" WHERE NOT EXISTS (SELECT 1 FROM "Email" e WHERE e.id="Job"."emailId" AND ${excluded}=ANY(e.flags)) AND (("status"='Pending' AND "availableAt"<=now()) OR ("status"='Processing' AND lease<now())) ORDER BY "availableAt" LIMIT 1 FOR UPDATE SKIP LOCKED`
    if (!old) return
    if (old.cycle >= env.MAX_TRIES) {
      await tx.job.update({
        where: { id: old.id },
        data: {
          status: 'Failed',
          lease: null,
          token: null,
          errors: { create: { reason: 'Worker lease expired too many times' } },
        },
      })
      return
    }
    return tx.job.update({
      where: { id: old.id },
      data: {
        status: 'Processing',
        cycle: { increment: 1 },
        attempts: { increment: 1 },
        token: randomUUID(),
        lease: new Date(Date.now() + leaseMs),
        ...(old.status === 'Processing'
          ? { errors: { create: { reason: 'Worker lease expired' } } }
          : {}),
      },
      include: { email: true },
    })
  })
}
type Taken = NonNullable<Awaited<ReturnType<typeof claim>>>
function retryAt(job: Taken, minimumMs = 0) {
  return new Date(Date.now() + Math.max(minimumMs, Math.min(60000, 2000 * 2 ** job.cycle)))
}
async function commit(job: Taken, result: Awaited<ReturnType<typeof extract>>) {
  const { flags, p, meta, files } = result
  const mail = job.email
  const { role, ...candidate } = p
  const key = role?.trim().toLowerCase().replace(/\s+/g, ' ') || 'unknown-' + mail.id
  await db.$transaction(
    async (tx) => {
      const guard = await tx.job.updateMany({
        where: { id: job.id, token: job.token },
        data: { lease: null, token: null },
      })
      if (!guard.count) return
      if (p.email) await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${p.email},0))::text`
      let app = mail.applicationId
        ? await tx.application.findUniqueOrThrow({ where: { id: mail.applicationId } })
        : null
      let person = app
        ? await tx.candidate.findUniqueOrThrow({ where: { id: app.candidateId } })
        : p.email
          ? await tx.candidate.findUnique({ where: { email: p.email } })
          : null
      if (!person) person = await tx.candidate.create({ data: candidate })
      else {
        await tx.$queryRaw`SELECT id FROM "Candidate" WHERE id=${person.id} FOR UPDATE`
        person = await tx.candidate.findUniqueOrThrow({ where: { id: person.id } })
        if (candidate.email && !person.email && !person.locked.includes('email')) {
          const owner = await tx.candidate.findUnique({
            where: { email: candidate.email },
            select: { id: true },
          })
          if (owner) {
            candidate.email = null
            flags.push('Resume email already belongs to another candidate')
          }
        }
        const changes: Prisma.CandidateUpdateInput = {}
        for (const k of Object.keys(candidate) as (keyof typeof candidate)[]) {
          if (person.locked.includes(k) || !candidate[k]) continue
          if (!person[k]) changes[k] = candidate[k]
          else if (person[k]!.toLowerCase() !== candidate[k]!.toLowerCase())
            flags.push('Conflicting ' + k)
        }
        await tx.candidate.update({ where: { id: person.id }, data: changes })
      }
      if (!app)
        app = await tx.application.findUnique({
          where: { candidateId_roleKey: { candidateId: person.id, roleKey: key } },
        })
      if (app && !mail.applicationId) flags.push('Repeat application')
      const unique = [...new Set(flags)]
      const status = unique.length ? 'Partial' : 'Processed'
      if (!app)
        app = await tx.application.create({
          data: {
            candidateId: person.id,
            role,
            roleKey: key,
            submittedSkills: p.skills,
            receivedAt: mail.receivedAt,
            status,
            flags: unique,
          },
        })
      else {
        const older = await tx.email.findMany({
          where: { applicationId: app.id, id: { not: mail.id } },
          select: { flags: true, receivedAt: true, extracted: true },
        })
        const all = [...new Set([...older.flatMap((e) => e.flags), ...unique])]
        if (older.length && !all.includes('Repeat application')) all.push('Repeat application')
        await tx.application.update({
          where: { id: app.id },
          data: {
            flags: all,
            ...(p.skills &&
            !older.some(
              (e) =>
                e.receivedAt > mail.receivedAt && (e.extracted as { skills?: string } | null)?.skills,
            )
              ? { submittedSkills: p.skills }
              : {}),
            status: all.length ? 'Partial' : 'Processed',
            receivedAt: new Date(Math.min(+app.receivedAt, +mail.receivedAt)),
            ...(!app.locked && !app.role && role ? { role, roleKey: key } : {}),
          },
        })
      }
      await tx.email.update({
        where: { id: mail.id },
        data: { ...meta, applicationId: app.id, extracted: p, flags: unique },
      })
      for (const file of files)
        await tx.attachment.upsert({
          where: { key: file.key },
          create: { ...file, emailId: mail.id },
          update: file,
        })
      const retry = result.retry && job.cycle < env.MAX_TRIES
      await tx.job.update({
        where: { id: job.id },
        data: {
          status: retry ? 'Pending' : status,
          availableAt: retry ? retryAt(job, result.retryMs) : new Date(),
          ...(unique.length ? { errors: { create: { reason: unique.join(' · ') } } } : {}),
        },
      })
    },
    { timeout: 15000 },
  )
}
export async function work() {
  const job = await claim()
  if (!job) return false
  try {
    const source = await get(job.email.key!)
    if (hash(source) !== job.email.hash) throw Error()
    if (!(await recruitmentMail(source))) {
      await db.job.update({
        where: { id: job.id, token: job.token },
        data: {
          token: null,
          lease: null,
          status: 'Processed',
          email: { update: { flags: { push: excluded } } },
        },
      })
      return true
    }
    await commit(job, await extract(source, job.email.key!))
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : 'SOURCE_OR_PARSER'
    log('job_error', code)
    await db.job
      .update({
        where: { id: job.id, token: job.token },
        data: {
          token: null,
          lease: null,
          status: job.cycle < env.MAX_TRIES ? 'Pending' : 'Failed',
          availableAt: retryAt(job),
          errors: {
            create: {
              reason:
                'Could not read or commit this message (' +
                code +
                '). Check storage, format and database.',
            },
          },
        },
      })
      .catch(() => {})
  }
  return true
}
async function run() {
  for (;;) {
    try {
      if (!(await work())) await delay(1000)
    } catch {
      log('queue_unavailable')
      await delay(5000)
    }
  }
}
if (require.main === module) {
  for (let i = 0; i < env.WORKERS; i++) void run()
}
