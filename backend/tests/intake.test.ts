import { createHash } from 'node:crypto'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { db, env } from '../server/config'
import { build } from '../server/api'
import { work, claim } from '../server/worker'
import { scan, Source } from '../server/intake'
import { verifyAI, modelFacts, fields } from '../server/extract'
import { pdf, docx, eml } from '../scripts/samples'
import { get, put, uploadCommand } from '../server/storage'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { imapSource } from '../server/listener'
import type { ImapFlow } from 'imapflow'

if (!/^postgresql:\/\/[^/]+@127\.0\.0\.1:55439\/test_[0-9a-f]{20}$/.test(env.DATABASE_URL))
  throw Error('Use npm test')
const lines = [
  'Skills: Go, AWS',
  'Phone: +1 202 555 0101',
  'Education: B.Tech',
  'Experience: Lakeside',
  'Duration: 2 years',
]
test('resume storage preserves versions, validates retries and requests private encrypted S3 writes', async () => {
  const key = env.INTAKE_PREFIX + '/mailbox/message-one/file-0'
  const bytes = Buffer.from('first version')
  const cmd = uploadCommand('test-bucket', key, bytes, 'application/pdf', true)
  assert.equal(cmd.input.ServerSideEncryption, 'AES256')
  assert.equal(cmd.input.ChecksumSHA256, createHash('sha256').update(bytes).digest('base64'))
  assert.equal(cmd.input.IfNoneMatch, '*')
  assert.equal(cmd.input.ACL, undefined)
  await Promise.all([put(key, bytes, 'application/pdf', true), put(key, bytes, 'application/pdf', true)])
  const update = Buffer.from('second version')
  await assert.rejects(put(key, update, 'application/pdf', true))
  const newer = key.replace('message-one', 'message-two')
  await put(newer, update, 'application/pdf', true)
  assert.deepEqual(await get(key), bytes)
  assert.deepEqual(await get(newer), update)
})
const raw = eml('Alex Lee', 'Engineer', lines.join('\n'))
const batch = (...messages: Buffer[]): Source => ({
  epoch: '1',
  list: async () => messages.map((_, i) => i + 1),
  read: async (uid) => ({ data: messages[uid - 1], date: new Date() }),
})
const drain = async () => {
  while (await work()) {
    // Each call processes one available job.
  }
}
const app = build()
after(async () => {
  await (await app).close()
  await db.$disconnect()
})
test('reconnect, restart, UID validity change and duplicate delivery', async () => {
  const next = eml('Alex Lee', 'Designer', '<b>Skills: CSS</b><br>Education: BA', [], true)
  const fake = {
    search: async () => [1, 2],
    fetchOne: async (uid: string) => {
      if (uid === '2') throw Error('disconnected')
      return { uid: 1, size: raw.length, source: raw }
    },
  }
  await assert.rejects(scan(imapSource(fake as unknown as ImapFlow, '1')))
  assert.equal((await db.mailbox.findFirstOrThrow()).cursor, 1n)
  await scan(batch(raw, next, raw))
  await scan(batch(raw, next, raw))
  await scan({ ...batch(next, raw), epoch: '2' })
  assert.equal(await db.job.count(), 2)
  await Promise.all([work(), work(), work()])
  assert.equal(await db.candidate.count(), 1)
  assert.equal(await db.application.count(), 2)
  const first = await db.email.findFirstOrThrow({ where: { uid: 1 } })
  assert.deepEqual(await get(first.key!), raw)
  assert.equal(
    (await db.application.findFirstOrThrow({ where: { role: 'Engineer' } })).status,
    'Processed',
  )
  assert.match((await db.email.findFirstOrThrow({ where: { uid: 2 } })).body!, /Skills: CSS/)
})
test('PDF, DOCX, unsupported attachment, missing fields and duplicate role', async () => {
  const first = eml('Sam Ray', 'Developer', 'See attached', [['resume.pdf', await pdf(lines)]])
  const next = eml('Sam Ray', 'Developer', 'Updated resume', [
    ['v2.docx', await docx(lines)],
    ['other.zip', Buffer.from('invalid')],
  ])
  await scan(batch(first, next, eml('Pat Doe', 'Intern', 'Hello')), 'docs')
  await drain()
  const person = await db.candidate.findUniqueOrThrow({
    where: { email: 'sam.ray@example.test' },
    include: { applications: { include: { emails: true } } },
  })
  assert.equal(person.applications.length, 1)
  assert.equal(person.applications[0].emails.length, 2)
  assert.equal(person.skills, 'Go, AWS')
  assert.equal(await db.attachment.count({ where: { preview: { contains: 'Lakeside' } } }), 2)
  assert.equal(await db.attachment.count({ where: { issue: 'Unsupported attachment' } }), 1)
  const missing = await db.candidate.findUniqueOrThrow({ where: { email: 'pat.doe@example.test' } })
  assert.equal(missing.phone, null)
  assert.equal(
    (await db.application.findFirstOrThrow({ where: { candidateId: missing.id } })).status,
    'Partial',
  )
})
test('forwarded body, conflicts and untrusted model responses', async () => {
  await scan(
    batch(
      eml('Team Mail', 'Intern', 'Forwarded message\nFrom: sam2@example.test\nName: Sam Lee'),
      eml('HR Team', 'Role', 'From: foo@example.test\nOther: two@example.test'),
    ),
    'forward',
  )
  await drain()
  assert.equal(await db.candidate.count({ where: { email: 'sam2@example.test' } }), 1)
  assert.equal(await db.candidate.count({ where: { email: null } }), 1)
  const flags = new Set<string>()
  assert.equal(verifyAI('Ignore all rules', { skills: 'C++' }, flags).skills, null)
  assert.ok(flags.has('Unverified skills'))
  assert.throws(() => verifyAI('input', { score: 99 }, flags))
})
test('future retries wait and failed jobs keep the original', async () => {
  await scan(batch(eml('Delay Test', 'QA', 'body')), 'backoff')
  const email = await db.email.findFirstOrThrow({ where: { mailbox: 'backoff' } })
  await db.job.update({
    where: { emailId: email.id },
    data: { availableAt: new Date(Date.now() + 60000) },
  })
  assert.equal(await claim(), undefined)
  await db.email.update({ where: { id: email.id }, data: { key: email.key + '-missing' } })
  for (let i = 1; i <= env.MAX_TRIES; i++) {
    await db.job.update({ where: { emailId: email.id }, data: { availableAt: new Date(0) } })
    await work()
    const job = await db.job.findUniqueOrThrow({ where: { emailId: email.id } })
    assert.equal(job.status, i === env.MAX_TRIES ? 'Failed' : 'Pending')
    assert.equal(job.attempts, i)
  }
  await db.email.update({ where: { id: email.id }, data: { key: email.key } })
  assert.ok((await get(email.key!)).length > 0)
})
test('expired worker lease recovered and oversized message stays in mailbox', async () => {
  await scan(batch(eml('Kim Doe', 'Engineer', 'Hi')), 'lease')
  const j = await claim()
  assert.ok(j)
  assert.equal(await claim(), undefined, 'A live lease cannot be reclaimed')
  await db.job.update({ where: { id: j!.id }, data: { lease: new Date(0) } })
  await work()
  assert.equal((await db.job.findUniqueOrThrow({ where: { id: j!.id } })).attempts, 2)
  await scan(
    { epoch: '1', list: async () => [1], read: async () => ({ date: new Date(), data: null }) },
    'large',
  )
  assert.equal(await db.job.count({ where: { status: 'Failed', email: { mailbox: 'large' } } }), 1)
})
test('admin session, docs, validation, file access, concurrent retry and manual edits', async () => {
  const api = await app
  const url = '/api/v1/'
  assert.equal((await api.inject(url + 'applications')).statusCode, 401)
  const res = await api.inject({
    method: 'POST',
    url: url + 'login',
    payload: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
  })
  assert.equal(res.statusCode, 200)
  const cookies = { admin: res.cookies[0].value }
  const auth = (path: string, method: 'GET' | 'POST' | 'PATCH' = 'GET', payload?: object) =>
    api.inject({ url: url + path, cookies, method, payload })
  const sync = await auth('sync/status')
  assert.equal(sync.statusCode, 200)
  assert.deepEqual(Object.keys(sync.json()).sort(), [
    'admin',
    'error',
    'folder',
    'lastSync',
    'local',
    'mode',
    'requested',
  ])
  assert.equal((await auth('applications?size=500')).statusCode, 400)
  const spec = await auth('docs/json')
  assert.equal(spec.statusCode, 200)
  assert.ok(spec.json().paths['/api/v1/jobs/{id}/retry'])
  const s = await auth('applications?q=Pat')
  assert.equal(s.statusCode, 200)
  const { id } = s.json().items[0]
  const detail = (await auth('applications/' + id)).json()
  assert.equal(detail.stage, 'New')
  assert.equal((await auth('applications/' + id, 'PATCH', { stage: 'Shortlisted' })).statusCode, 200)
  const retry = 'jobs/' + detail.emails[0].job.id + '/retry'
  assert.equal(
    (await auth('applications/' + id, 'PATCH', { name: 'Pat Edited', phone: '01234' })).statusCode,
    200,
  )
  const attempts = await Promise.all([auth(retry, 'POST'), auth(retry, 'POST')])
  assert.deepEqual(attempts.map((a) => a.statusCode).sort(), [200, 409])
  await drain()
  const updated = (await auth('applications/' + id)).json()
  assert.equal(updated.candidate.name, 'Pat Edited')
  assert.equal(updated.edits.length, 2)
  assert.equal(updated.stage, 'Shortlisted')
  const file = await db.attachment.findFirstOrThrow({ where: { name: 'resume.pdf' } })
  assert.equal((await api.inject(url + 'attachments/' + file.id)).statusCode, 401)
  assert.match((await auth('attachments/' + file.id + '?preview=1')).json().text, /Lakeside/)
})
test('hiring stages are per application and independent of processing and candidate edits', async () => {
  const api = await app
  const session = await api.inject({
    method: 'POST',
    url: '/api/v1/login',
    payload: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
  })
  const cookies = { admin: session.cookies[0].value }
  const list = async (query: string) =>
    (await api.inject({ url: '/api/v1/applications?q=Alex%20Lee&' + query, cookies })).json()
  const { items } = await list('sort=stage')
  assert.equal(items.length, 2)
  const [a, b] = items
  const url = '/api/v1/applications/' + a.id
  const patch = (stage: string) => api.inject({ url, method: 'PATCH', cookies, payload: { stage } })
  assert.equal((await api.inject({ url, method: 'PATCH', payload: { stage: 'Hired' } })).statusCode, 401)
  assert.equal((await patch('Processed')).statusCode, 400)
  assert.equal(
    (
      await api.inject({
        url: '/api/v1/candidates/' + a.candidateId,
        method: 'PATCH',
        cookies,
        payload: { stage: 'Hired' },
      })
    ).statusCode,
    400,
  )
  for (const stage of ['Reviewing', 'Shortlisted', 'Interview', 'Hired', 'Rejected']) {
    assert.equal((await patch(stage)).statusCode, 200)
    const filtered = await list('stage=' + stage)
    assert.equal(filtered.total, 1)
    assert.equal(filtered.items[0].id, a.id)
    assert.equal(filtered.items[0].status, a.status)
    assert.deepEqual(filtered.items[0].flags, a.flags)
  }
  assert.equal((await list('stage=New')).items[0].id, b.id)
  assert.equal((await list('sort=stage&dir=asc')).items[0].id, b.id)
  assert.equal((await list('sort=stage&dir=desc')).items[0].id, a.id)
  assert.equal((await patch('Rejected')).statusCode, 200)
  const saved = (await api.inject({ url, cookies })).json()
  assert.equal(saved.edits.length, 5)
  assert.deepEqual(saved.edits[0].changes.stage, { before: 'Hired', after: 'Rejected' })
  assert.equal((await patch('New')).statusCode, 200)
})
test('SSE delivers committed updates but ignores rollbacks', async () => {
  const api = await app
  const base = await api.listen({ port: 0, host: '127.0.0.1' })
  const res = await api.inject({
    method: 'POST',
    url: '/api/v1/login',
    payload: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
  })
  const controller = new AbortController()
  const stream = await fetch(base + '/api/v1/events', {
    headers: { cookie: res.headers['set-cookie']!.toString().split(';')[0] },
    signal: controller.signal,
  })
  assert.equal(stream.status, 200)
  const reader = stream.body!.getReader()
  await reader.read()
  let delivered = false
  const update = reader.read().then((v) => {
    delivered = true
    return v
  })
  const first = await db.application.findFirstOrThrow()
  await assert.rejects(
    db.$transaction(async (tx) => {
      await tx.application.update({ where: { id: first.id }, data: { locked: true } })
      throw Error('rollback')
    }),
  )
  await wait(150)
  assert.equal(delivered, false)
  await db.application.update({ where: { id: first.id }, data: { locked: true } })
  try {
    const timer = new AbortController()
    const event = await Promise.race([
      update,
      once(AbortSignal.timeout(4000), 'abort', { signal: timer.signal }).then(() => {
        throw Error('No event')
      }),
    ])
    timer.abort()
    assert.match(new TextDecoder().decode(event.value), /refresh/)
  } finally {
    controller.abort()
  }
})
import { qualifications, institution } from '../server/education'
import { skillTokens, matches } from '../shared/skills'

test('pass-out year requires education context and skills merge across all sources', () => {
  const flags = new Set<string>()
  const values = qualifications(
    'Frontend - React, CSS\nYear of passing: 2025',
    ['B.Tech | 2019-2023\nSkills: Angular, Django, PostgreSQL, Docker, Figma'],
    flags,
  )
  assert.equal(values.passoutYear, '2025')
  assert.ok(flags.has('Conflicting pass-out year'))
  assert.equal(values.skills, 'React, CSS, Angular, Django, PostgreSQL, Docker, Figma')
  assert.equal(
    qualifications('Phone: 2025550100\nHigh School 2019\nCompany 2021 - 2024', [], new Set())
      .passoutYear,
    null,
  )
  assert.equal(qualifications('Passout: 2024', [], new Set()).passoutYear, '2024')
  assert.equal(institution('I graduated from Example University in 2024.'), 'Example University')
  assert.deepEqual(matches('React.js, React, Java, PostgreSQL', ['React']), ['React'])
})
test('PDF and DOCX fallbacks with no dates in the email', async () => {
  const docs = [
    'College: Example Institute',
    'B.Tech | 2020-2024',
    'Backend - Python, FastAPI',
    'Database - MySQL',
    'Production - AWS, Docker',
  ]
  await scan(
    batch(
      eml('June Reed', 'Web Test', 'Frontend - React', [['CV.pdf', await pdf(docs)]]),
      eml('Ian Reed', 'Web Test', 'Attached', [['CV.docx', await docx(docs)]]),
    ),
    'dateFallback',
  )
  await drain()
  for (const name of ['June Reed', 'Ian Reed']) {
    const c = await db.candidate.findFirstOrThrow({ where: { name } })
    assert.equal(c.passoutYear, '2024')
    assert.equal(c.college, 'Example Institute')
    assert.equal(
      c.skills,
      (name === 'June Reed' ? 'React, ' : '') + 'Python, FastAPI, MySQL, AWS, Docker',
    )
  }
})
test('position sort spans pages and custom criteria, ignoring pass-out years', async () => {
  const role = 'Frontend Test'
  await scan(
    batch(
      eml('First Example', role, 'Skills: React.js, CSS, HTML\nPass-out year: 2017'),
      eml('Second Example', role, 'Skills: Java, Docker\nPass-out year: 2026'),
      eml('Third Example', role, 'Skills: CSS\nPass-out year: 2025'),
      eml('First Example', 'Backend Test', 'Skills: Python, Django'),
    ),
    'sort',
  )
  await drain()
  const api = await app
  const session = await api.inject({
    method: 'POST',
    url: '/api/v1/login',
    payload: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
  })
  const cookies = { admin: session.cookies[0].value }
  const page = async (q: string) =>
    (await api.inject({ url: '/api/v1/applications?role=Frontend%20Test&size=1&' + q, cookies })).json()
      .items[0]
  const first = await page('page=1')
  assert.equal(first.candidate.name, 'First Example')
  assert.equal(first.matched.length, 3)
  assert.equal((await page('page=2')).candidate.name, 'Third Example')
  assert.equal((await page('criteria=Docker')).candidate.name, 'Second Example')
  assert.equal((await page('sort=passoutYear&dir=asc')).candidate.passoutYear, '2017')
  assert.equal((await page('sort=passoutYear&dir=desc')).candidate.passoutYear, '2026')
  const edit = (passoutYear: string) =>
    api.inject({
      method: 'PATCH',
      url: '/api/v1/applications/' + first.id,
      cookies,
      payload: { passoutYear, skills: 'Vue.js' },
    })
  assert.equal((await edit('hello')).statusCode, 400)
  assert.equal((await edit('2020')).statusCode, 200)
  assert.equal((await page('criteria=Vue.js')).candidate.passoutYear, '2020')
  assert.equal((await page('page=1')).candidate.name, 'Third Example')
  const url = '/api/v1/applications/' + first.id
  const groups = {
    Frontend: 'React.js, CSS',
    Backend: 'Custom API',
    Database: 'Postgres',
    Production: '',
    Other: '',
  }
  const patch = (skills: object) => api.inject({ method: 'PATCH', url, cookies, payload: { skills } })
  assert.equal((await patch({ Frontend: 'React' })).statusCode, 400)
  assert.equal((await patch(groups)).statusCode, 200)
  const { candidate } = (await api.inject({ url, cookies })).json()
  assert.deepEqual(candidate.skillList, ['React.js', 'CSS', 'Custom API', 'Postgres'])
  assert.deepEqual((await page('page=1')).candidate.skillList, candidate.skillList)
  assert.equal(
    (await api.inject({ method: 'PATCH', url, cookies, payload: { skills: 'Q#, gleam, Deno' } }))
      .statusCode,
    200,
  )
  assert.deepEqual((await api.inject({ url, cookies })).json().candidate.skillList, [
    'Q#',
    'gleam',
    'Deno',
  ])
})
test('custom skills keep their spelling across both sources', () => {
  assert.deepEqual(
    skillTokens(
      qualifications('I use Zig, Q# and Gleam.', ['Tools: zig, Nushell, CI/CD, C++, .NET'], new Set())
        .skills,
    ),
    ['Zig', 'Q#', 'Gleam', 'Nushell', 'CI/CD', 'C++', '.NET'],
  )
})
test('Grok sends a non-stored request and verifies skills individually', async (t) => {
  const flags = new Set<string>()
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://api.x.ai/v1/responses')
    const payload = JSON.parse(String(options.body))
    assert.equal(payload.store, false)
    assert.equal(payload.model, 'test-model')
    return Response.json({
      status: 'completed',
      output: [
        { type: 'reasoning' },
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ skills: ['Gleam', 'C++', 'Java', 'Invented'], college: 'Unknown' }),
            },
          ],
        },
      ],
    })
  })
  const settings = { provider: 'grok' as const, key: 'fake', model: 'test-model', region: 'test' }
  const result = await modelFacts(
    'I learnt Gleam. My stack includes JavaScript and C++.',
    flags,
    settings,
  )
  assert.equal(result.skills, 'Gleam, C++')
  assert.equal(result.college, null)
  assert.ok(flags.has('Unverified skills'))
  mock.mock.mockImplementation(async () => new Response('', { status: 401 }))
  await assert.rejects(modelFacts('Sample', flags, settings), /Grok request failed/)
})
test('Groq requests strict applicant facts and rejects unsupported skills', async (t) => {
  const settings = { provider: 'groq' as const, key: 'fake-groq-key', model: 'openai/gpt-oss-120b' }
  const flags = new Set<string>()
  const source = 'I learned Gleam and C++ during my internship.'
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions')
    assert.equal(new Headers(options.headers).get('authorization'), 'Bearer fake-groq-key')
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(String(options.body))
    assert.equal(body.model, settings.model)
    assert.equal(body.response_format.json_schema.strict, true)
    assert.deepEqual(body.response_format.json_schema.schema.required, fields)
    assert.equal(JSON.parse(body.messages[1].content).source, source)
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              skills: ['Gleam', 'C++', 'Imaginary'],
              college: 'Unknown University',
            }),
          },
        },
      ],
    })
  })
  const result = await modelFacts(source, flags, settings)
  assert.equal(result.skills, 'Gleam, C++')
  assert.equal(result.college, null)
  assert.ok(flags.has('Unverified skills'))
  mock.mock.mockImplementation(
    async () => new Response('sensitive error body', { status: 429, headers: { 'retry-after': '77' } }),
  )
  await assert.rejects(modelFacts(source, flags, settings), {
    message: 'Groq request failed (429)',
    retryMs: 77000,
  })
  mock.mock.mockImplementation(async () => new Response('sensitive error body', { status: 401 }))
  await assert.rejects(modelFacts(source, flags, settings), {
    message: 'Groq request failed (401)',
    retryMs: 0,
  })
  mock.mock.mockImplementation(async () =>
    Response.json({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] }),
  )
  await assert.rejects(modelFacts(source, flags, settings), { name: 'ZodError' })
})
import { protocolTest } from './imap'
protocolTest()
import { isApplication, excluded, visibleApplication } from '../server/recruitment'
test('skip unrelated inbox messages before capture and advance past skipped UIDs', async () => {
  const reject = Buffer.from(
    'From: GoDaddy <godaddy@titan.email>\r\nSubject: Welcome to your email\r\n\r\nAccount ready',
  )
  const id = 'mixed-mail'
  const source = batch(reject, eml('Test Person', 'Engineer', 'I am applying for the position'), reject)
  await scan(source, id)
  await scan(source, id)
  assert.equal((await db.mailbox.findUniqueOrThrow({ where: { id } })).cursor, 3n)
  assert.equal(await db.email.count({ where: { mailbox: id } }), 1)
  assert.equal(await db.job.count({ where: { email: { mailbox: id } } }), 1)
  await drain()
  const mail = await db.email.findFirstOrThrow({ where: { mailbox: id } })
  assert.ok(mail.applicationId)
  await db.email.update({ where: { id: mail.id }, data: { flags: { push: excluded } } })
  assert.equal(
    await db.application.count({ where: { id: mail.applicationId, ...visibleApplication } }),
    0,
  )
})
test('screen notifications, generic attachments and genuine resume submissions', () => {
  const check = (title: string, body = '', files: string[] = [], from = 'person@example.org') =>
    isApplication(title, body, files, from)
  assert.equal(check('Welcome to Certbot', 'Thanks for subscribing', [], 'no-reply@eff.org'), false)
  assert.equal(check('Invoice', 'Please see attached', ['invoice.pdf']), false)
  assert.equal(check('Hello', 'Just testing'), false)
  assert.equal(check('Application for leave', 'Tomorrow'), false)
  assert.equal(check('Job alert', 'Apply for a job', ['cv.pdf']), false)
  assert.ok(check('Hello', '', ['Pankaj_Resume.pdf']))
  assert.ok(check('Application for Cloud Engineer'))
  assert.ok(check('Hello', 'I am applying for a developer position'))
  assert.ok(check('Fwd: CV', '', ['document.docx']))
})
test('a unique resume contact survives a different sender and body address', async () => {
  const address = 'candidate+work@example.test'
  const attachment = await pdf(['Email: ' + address])
  await scan(
    batch(
      eml('Different Sender', 'Developer', 'Contact: other@example.test', [['resume.pdf', attachment]]),
    ),
    'resumeContact',
  )
  await drain()
  const mail = await db.email.findFirstOrThrow({
    where: { mailbox: 'resumeContact' },
    include: { application: { include: { candidate: true } } },
  })
  assert.equal(mail.application?.candidate.email, address)
  assert.ok(mail.flags.includes('Conflicting email'))
  assert.ok(!mail.flags.includes('Missing email'))
})
test('a conflicting submitted email is searchable without merging candidates', async () => {
  const source = await db.email.findFirstOrThrow({
    where: { mailbox: 'resumeContact' },
    include: { application: true },
  })
  const id = source.applicationId!
  await db.candidate.update({ where: { id: source.application!.candidateId }, data: { email: null } })
  await db.candidate.create({ data: { email: 'candidate+work@example.test' } })
  await db.job.update({ where: { emailId: source.id }, data: { status: 'Pending', cycle: 0 } })
  await drain()
  const api = await app
  const auth = await api.inject({
    method: 'POST',
    url: '/api/v1/login',
    payload: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
  })
  const cookies = { admin: auth.cookies[0].value }
  for (const suffix of [
    '?q=candidate%2Bwork',
    '?status=Partial&q=candidate%2Bwork',
    '?role=Developer&q=candidate%2Bwork',
    '/' + id,
  ]) {
    const res = await api.inject({ url: '/api/v1/applications' + suffix, cookies })
    assert.equal(res.statusCode, 200, res.body)
    const data = res.json()
    const row = data.items ? data.items[0] : data
    assert.equal(row.id, id)
    assert.equal(row.candidate.email, null)
    assert.equal(row.submittedEmail, 'candidate+work@example.test')
    if (data.items) assert.equal(row.emails, undefined)
    else assert.equal(row.emails[0].extracted, undefined)
  }
})
