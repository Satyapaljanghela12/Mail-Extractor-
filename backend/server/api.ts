import { visibleApplication, visibleEmail } from './recruitment'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rate from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import ui from '@fastify/swagger-ui'
import {
  ZodTypeProvider,
  validatorCompiler,
  serializerCompiler,
  jsonSchemaTransform,
} from 'fastify-type-provider-zod'
import { z } from 'zod'
import { HiringStage, Prisma, Status } from '@prisma/client'
import { timingSafeEqual } from 'node:crypto'
import pg from 'pg'
import { db, env, mailbox, log, hash } from './config'
import { profile } from './extract'
import { get } from './storage'
import { matches, skillTokens } from '../shared/skills'
type SkillSource = {
  submittedSkills: string | null
  candidate: { locked: string[]; skills: string | null }
}
const currentSkills = (a: SkillSource) =>
  a.candidate.locked.includes('skills') ? a.candidate.skills : a.submittedSkills
const conflict = 'Resume email already belongs to another candidate'
const contactFilter = { ...visibleEmail, flags: { has: conflict } }
const listInclude = {
  candidate: true,
  emails: { where: contactFilter, select: { extracted: true, flags: true } },
} satisfies Prisma.ApplicationInclude
function visible<
  T extends SkillSource & {
    candidate: { email: string | null }
    emails: { extracted: Prisma.JsonValue; flags: string[] }[]
  },
>(a: T) {
  const contacts = new Set<string>()
  if (!a.candidate.email && !a.candidate.locked.includes('email')) {
    for (const m of a.emails) {
      if (!m.flags.includes(conflict)) continue
      const parsed = z.object({ email: z.email() }).safeParse(m.extracted)
      if (parsed.success) contacts.add(parsed.data.email)
    }
  }

  const { submittedSkills, ...rest } = a
  const skills = currentSkills({ submittedSkills, candidate: rest.candidate })
  return {
    ...rest,
    submittedEmail: contacts.size === 1 ? [...contacts][0] : null,
    emails: a.emails.map(({ extracted, ...message }) => {
      void extracted
      return message
    }),
    candidate: {
      ...a.candidate,
      skills: skillTokens(skills).join(', ') || null,
      skillList: skillTokens(skills),
    },
  }
}

const base = '/api/v1'
const params = z.strictObject({ id: z.uuid() })
const paging = {
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(Status).optional(),
  q: z.string().trim().max(120).default(''),
}
const list = z.strictObject({
  ...paging,
  stage: z.enum(HiringStage).optional(),
  role: z.string().max(1000).optional(),
  criteria: z.string().trim().max(500).optional(),
  sort: z
    .enum([
      'name',
      'email',
      'role',
      'education',
      'passoutYear',
      'skills',
      'duration',
      'receivedAt',
      'status',
      'stage',
      'match',
    ])
    .optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
  today: z.enum(['1']).optional(),
})
const jobs = z.strictObject(paging)
const startOfDay = () => new Date(new Date().toISOString().slice(0, 10))
const fail = (statusCode: number, message: string) =>
  Object.assign(Error(message), { statusCode, expose: true })
const fileSelect = { id: true, name: true, size: true, type: true, issue: true }
const emailSelect = {
  id: true,
  subject: true,
  sender: true,
  receivedAt: true,
  flags: true,
  files: { select: fileSelect },
  job: { include: { errors: { orderBy: { at: 'desc' as const } } } },
}
export async function build() {
  const app = Fastify({ bodyLimit: 32000, trustProxy: '127.0.0.1' }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  await app.register(cookie, { secret: env.SESSION_SECRET })
  await app.register(rate, { global: false })
  await app.register(swagger, {
    openapi: {
      info: { title: 'Foundryy Applicant Intake', version: '1.0.0' },
      components: { securitySchemes: { admin: { type: 'apiKey', in: 'cookie', name: 'admin' } } },
      security: [{ admin: [] }],
    },
    transform: jsonSchemaTransform,
  })
  app.setErrorHandler((err, req, res) => {
    const e = err as Error & { statusCode?: number; expose?: boolean; code?: string }
    const code = e.code === 'P2025' ? 404 : e.code === 'P2002' ? 409 : e.statusCode || 500
    if (code >= 500) log('api_error', e.code || 'internal')
    res.code(code).send({
      error: {
        code,
        message: e.expose
          ? e.message
          : code === 404
            ? 'Record not found'
            : code === 409
              ? 'Conflicting record'
              : code === 429
                ? 'Too many attempts'
                : code >= 500
                  ? 'Service unavailable'
                  : 'Invalid request',
      },
    })
  })
  app.addHook('onRequest', async (req, res) => {
    res.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff')
    if (
      !['GET', 'HEAD'].includes(req.method) &&
      req.headers.origin &&
      req.headers.origin !== env.APP_ORIGIN
    )
      throw fail(403, 'Origin refused')
    if (req.routeOptions.url === base + '/login') return
    const session = req.unsignCookie(req.cookies.admin || '')
    if (!session.valid || Number(session.value) <= Date.now()) throw fail(401, 'Sign in required')
  })
  await app.register(ui, { routePrefix: base + '/docs' })
  app.post(
    base + '/login',
    {
      config: { rateLimit: { max: 8, timeWindow: '1 minute' } },
      schema: {
        security: [],
        body: z.strictObject({ email: z.email(), password: z.string().max(512) }),
      },
    },
    async ({ body }, res) => {
      if (
        !timingSafeEqual(
          Buffer.from(hash(body.email + '\0' + body.password)),
          Buffer.from(hash(env.ADMIN_EMAIL + '\0' + env.ADMIN_PASSWORD)),
        )
      )
        throw fail(401, 'Incorrect email or password')
      res.setCookie('admin', String(Date.now() + 28800000), {
        httpOnly: true,
        sameSite: 'strict',
        secure: env.APP_ORIGIN.startsWith('https'),
        signed: true,
        path: '/',
        maxAge: 28800,
      })
      return { ok: true }
    },
  )
  app.post(base + '/logout', async (req, res) => {
    res.clearCookie('admin', { path: '/' })
    return { ok: true }
  })
  app.get(base + '/sync/status', async () => {
    const s = await db.mailbox.findUnique({ where: { id: mailbox } })
    return {
      mode: s?.heartbeat && +s.heartbeat > Date.now() - 90000 ? s.mode : 'Offline',
      local: env.MAIL_MODE === 'local',
      lastSync: s?.lastSync,
      error: s?.error,
      requested: s?.requested,
      folder: env.IMAP_FOLDER,
      admin: env.ADMIN_EMAIL,
    }
  })
  app.post(base + '/sync/trigger', async () => {
    await db.mailbox.update({ where: { id: mailbox }, data: { requested: true } })
    return { queued: true }
  })
  app.get(base + '/overview', async () => {
    const [total, today, review, counts, roles] = await Promise.all([
      db.application.count({ where: visibleApplication }),
      db.application.count({ where: { ...visibleApplication, receivedAt: { gte: startOfDay() } } }),
      db.application.count({ where: { ...visibleApplication, status: 'Partial' } }),
      db.job.groupBy({ where: { email: visibleEmail }, by: ['status'], _count: true }),
      db.application.findMany({
        distinct: ['role'],
        select: { role: true },
        where: { ...visibleApplication, role: { not: null } },
        orderBy: { role: 'asc' },
      }),
    ])
    return {
      total,
      today,
      review,
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      roles: roles.map((r) => r.role),
    }
  })
  app.get(
    base + '/applications',
    { schema: { querystring: list } },
    async ({
      query: { page, size, q, sort: requested, dir, status, stage, role, today, criteria: custom },
    }) => {
      if (!role && (requested === 'match' || custom)) throw fail(400, 'Select a position first')
      const sort = requested ?? (role ? 'match' : 'receivedAt')
      const criteria = role
        ? custom
          ? skillTokens(custom)
          : skillTokens(env.ROLE_SKILLS_JSON.get(role.toLowerCase()) ?? '')
        : []
      if (criteria.length > 30) throw fail(400, 'Use up to 30 skills')
      const describe = (a: Prisma.ApplicationGetPayload<{ include: typeof listInclude }>) => {
        const { emails, ...row } = visible(a)
        void emails
        return { ...row, matched: criteria.length ? matches(currentSkills(a), criteria) : undefined }
      }
      const where: Prisma.ApplicationWhereInput = {
        ...visibleApplication,
        status,
        stage,
        role,
        receivedAt: today ? { gte: startOfDay() } : undefined,
        ...(q
          ? {
              OR: [
                { role: { contains: q, mode: 'insensitive' } },
                {
                  candidate: { email: null, NOT: { locked: { has: 'email' } } },
                  emails: {
                    some: {
                      ...contactFilter,
                      extracted: { path: ['email'], string_contains: q, mode: 'insensitive' },
                    },
                  },
                },
                {
                  submittedSkills: { contains: q, mode: 'insensitive' },
                  candidate: { NOT: { locked: { has: 'skills' } } },
                },
                {
                  candidate: { locked: { has: 'skills' }, skills: { contains: q, mode: 'insensitive' } },
                },
                ...['name', 'email', 'passoutYear', 'college', 'education', 'phone', 'experience'].map(
                  (k) => ({ candidate: { [k]: { contains: q, mode: 'insensitive' } } }),
                ),
              ],
            }
          : {}),
      }
      if (sort === 'match' || sort === 'skills') {
        // Sort the complete filtered set before pagination. Only load full profiles for this page.
        return db.$transaction(
          async (tx) => {
            const fields = await tx.application.findMany({
              where,
              select: {
                id: true,
                submittedSkills: true,
                candidate: { select: { locked: true, skills: true } },
              },
              orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
            })
            const ordered = fields.map((a) => ({
              id: a.id,
              skills: currentSkills(a) || '',
              count: matches(currentSkills(a), criteria).length,
            }))
            ordered.sort(
              (a, b) =>
                (dir === 'asc' ? 1 : -1) *
                (sort === 'match' ? a.count - b.count : a.skills.localeCompare(b.skills)),
            )
            const ids = ordered.slice((page - 1) * size, page * size).map((a) => a.id)
            const rows = await tx.application.findMany({
              where: { id: { in: ids } },
              include: listInclude,
            })
            return {
              total: fields.length,
              criteria,
              items: rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(describe),
            }
          },
          { isolationLevel: 'RepeatableRead' },
        )
      }
      const orderBy: Prisma.ApplicationOrderByWithRelationInput =
        sort === 'passoutYear'
          ? { candidate: { passoutYear: { sort: dir, nulls: 'last' } } }
          : ['role', 'receivedAt', 'status', 'stage'].includes(sort)
            ? { [sort]: dir }
            : { candidate: { [sort]: dir } }
      const [total, items] = await db.$transaction([
        db.application.count({ where }),
        db.application.findMany({
          where,
          include: listInclude,
          orderBy: [
            orderBy,
            ...(sort === 'stage' || sort === 'passoutYear' ? [{ receivedAt: 'desc' as const }] : []),
            { id: 'asc' },
          ],
          skip: (page - 1) * size,
          take: size,
        }),
      ])
      return { items: items.map(describe), total, criteria }
    },
  )
  app.get(base + '/applications/:id', { schema: { params } }, async ({ params }) =>
    visible(
      await db.application.findUniqueOrThrow({
        where: { ...params, ...visibleApplication },
        include: {
          candidate: {
            include: { applications: { where: visibleApplication, select: { id: true, role: true } } },
          },
          emails: {
            where: visibleEmail,
            select: { ...emailSelect, extracted: true },
            orderBy: { receivedAt: 'desc' },
          },
          edits: { orderBy: { at: 'desc' } },
        },
      }),
    ),
  )
  // Flatten legacy dashboard submissions without assigning categories.
  const legacy = z
    .record(z.enum(['Frontend', 'Backend', 'Database', 'Production', 'Other']), z.string().max(1000))
    .transform((groups) => skillTokens(Object.values(groups).join(',')).join(', ') || null)
    .pipe(profile.shape.skills)
  const editable = profile.extend({ skills: z.union([profile.shape.skills, legacy]) })
  const updates = editable
    .partial()
    .extend({
      reviewed: z.boolean().optional(),
      stage: z.enum(HiringStage).optional(),
    })
    .refine((v) => Object.keys(v).length > 0)
  const personUpdates = editable
    .omit({ role: true })
    .partial()
    .refine((v) => Object.keys(v).length > 0)
  async function edit(id: string, isCandidate: boolean, data: z.infer<typeof updates>) {
    return db.$transaction(async (tx) => {
      const candidateId = isCandidate
        ? id
        : (await tx.application.findUniqueOrThrow({ where: { id, ...visibleApplication } })).candidateId
      await tx.$queryRaw`SELECT id FROM "Candidate" WHERE id=${candidateId} FOR UPDATE`
      const person = await tx.candidate.findUniqueOrThrow({ where: { id: candidateId } })
      const { role, reviewed, stage, ...values } = data
      if (values.email) values.email = values.email.toLowerCase()
      const keys = Object.keys(values) as (keyof typeof values)[]
      if (keys.length)
        await tx.candidate.update({
          where: { id: candidateId },
          data: { ...values, locked: [...new Set([...person.locked, ...keys])] },
        })
      const apps = await tx.application.findMany({
        where: keys.length || isCandidate ? { candidateId } : { id },
      })
      for (const a of apps) {
        const selected = !isCandidate && a.id === id
        const changes: Prisma.JsonObject = Object.fromEntries(
          keys.map((k) => [k, { before: person[k], after: values[k] ?? null }]),
        )
        if (selected && role !== undefined) changes.role = { before: a.role, after: role }
        if (selected && reviewed) changes.reviewed = true
        if (selected && stage && stage !== a.stage) changes.stage = { before: a.stage, after: stage }
        if (!Object.keys(changes).length) continue
        await tx.application.update({
          where: { id: a.id },
          data: {
            ...(selected && role !== undefined
              ? {
                  role,
                  locked: true,
                  roleKey: role?.toLowerCase().replace(/\s+/g, ' ') || 'manual-' + id,
                }
              : {}),
            stage: selected ? stage : undefined,
            ...(selected && reviewed ? { flags: [], status: 'Processed' } : {}),
            updatedAt: new Date(),
            edits: { create: { actor: env.ADMIN_EMAIL, changes } },
          },
        })
      }
      return { ok: true }
    })
  }
  app.patch(
    base + '/applications/:id',
    { schema: { params, body: updates } },
    async ({ params, body }) => edit(params.id, false, body),
  )
  app.patch(
    base + '/candidates/:id',
    { schema: { params, body: personUpdates } },
    async ({ params, body }) => edit(params.id, true, body),
  )
  app.get(
    base + '/emails/:id',
    { schema: { params, querystring: z.strictObject({ raw: z.enum(['1']).optional() }) } },
    async ({ params, query }, res) => {
      const e = await db.email.findUniqueOrThrow({
        where: { ...params, ...visibleEmail },
        select: {
          ...emailSelect,
          body: true,
          recipients: true,
          sentAt: true,
          extracted: true,
          key: true,
        },
      })
      if (!query.raw) return { ...e, key: undefined }
      if (!e.key) throw fail(404, 'Original retained only in mailbox')
      return res
        .header('Content-Disposition', 'attachment; filename="original.eml"')
        .type('application/octet-stream')
        .send(await get(e.key))
    },
  )
  app.get(
    base + '/attachments/:id',
    { schema: { params, querystring: z.strictObject({ preview: z.enum(['1']).optional() }) } },
    async ({ params, query }, res) => {
      const f = await db.attachment.findUniqueOrThrow({ where: { ...params, email: visibleEmail } })
      if (query.preview) return { text: f.preview, issue: f.issue }
      res
        .header('Content-Security-Policy', "default-src 'none'; sandbox")
        .header('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(f.name))
      return res.type('application/octet-stream').send(await get(f.key))
    },
  )
  app.get(
    base + '/jobs',
    { schema: { querystring: jobs } },
    async ({ query: { page, size, status, q } }) => {
      const where: Prisma.JobWhereInput = {
        AND: { email: visibleEmail },
        status,
        ...(q
          ? {
              email: {
                OR: [
                  { subject: { contains: q, mode: 'insensitive' } },
                  { sender: { contains: q, mode: 'insensitive' } },
                ],
              },
            }
          : {}),
      }
      const [total, items] = await db.$transaction([
        db.job.count({ where }),
        db.job.findMany({
          where,
          include: {
            email: {
              select: {
                id: true,
                subject: true,
                sender: true,
                applicationId: true,
                receivedAt: true,
                key: true,
              },
            },
            errors: { orderBy: { at: 'desc' } },
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take: size,
          skip: (page - 1) * size,
        }),
      ])
      return {
        total,
        items: items.map((j) => ({
          ...j,
          token: undefined,
          email: { ...j.email, key: undefined, retryable: !!j.email.key },
        })),
      }
    },
  )
  app.post(base + '/jobs/:id/retry', { schema: { params } }, async ({ params }) => {
    const result = await db.job.updateMany({
      where: {
        id: params.id,
        status: { in: ['Failed', 'Partial'] },
        email: { ...visibleEmail, key: { not: null } },
      },
      data: { status: 'Pending', cycle: 0, availableAt: new Date() },
    })
    if (!result.count) throw fail(409, 'Job cannot be retried')
    return { queued: true }
  })
  const streams = new Set<() => void>()
  let active = true
  let conn: pg.Client | undefined
  async function connect() {
    if (!active) return
    const c = (conn = new pg.Client({ connectionString: env.DATABASE_URL }))
    c.on('notification', () => streams.forEach((send) => send()))
    c.on('error', () => {
      void c.end()
    })
    c.once('end', () => {
      if (active) setTimeout(connect, 3000).unref()
    })
    try {
      await c.connect()
      await c.query('LISTEN intake_events')
      streams.forEach((send) => send())
    } catch {
      log('events_interrupted')
      void c.end()
    }
  }
  app.addHook('onReady', async () => {
    void connect()
  })
  app.addHook('onClose', async () => {
    active = false
    await conn?.end()
  })
  app.get(
    base + '/events',
    { schema: { description: 'Server-sent invalidations. Refetch on every connection.' } },
    async (req, res) => {
      res.hijack()
      const stream = res.raw
      stream.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        Connection: 'keep-alive',
      })
      const send = () => {
        stream.write('retry: 2500\ndata: refresh\n\n')
      }
      streams.add(send)
      send()
      const heartbeat = setInterval(() => stream.write(': keepalive\n\n'), 15000)
      const end = setTimeout(
        () => stream.end(),
        Math.max(1, Number(req.unsignCookie(req.cookies.admin!).value) - Date.now()),
      )
      stream.on('close', () => {
        clearInterval(heartbeat)
        clearTimeout(end)
        streams.delete(send)
      })
    },
  )
  return app
}
if (require.main === module)
  build()
    .then((a) => a.listen({ host: '127.0.0.1', port: env.API_PORT }))
    .then(() => log('api_ready'))
    .catch((e) => {
      log('api_start_failed', e.code)
      process.exitCode = 1
    })
