import { mkdir, writeFile, utimes, readFile } from 'node:fs/promises'
import { names, roles, eml, pdf, docx } from './samples'
import { scan } from '../server/intake'
import { env, db, provider } from '../server/config'
import { work } from '../server/worker'
async function seed() {
  if (
    env.MAIL_MODE !== 'local' ||
    env.STORAGE !== 'local' ||
    provider !== 'off' ||
    new URL(env.DATABASE_URL).hostname !== '127.0.0.1'
  )
    throw Error('Synthetic local configuration required')
  await mkdir('.local/inbox', { recursive: true })
  await mkdir('samples', { recursive: true })
  const dates = new Map<number, Date>()
  for (const [i, name] of names.entries()) {
    const [role, education, skills] = roles[i % 8]
    const lines = [
      'Name: ' + name,
      'Education: ' + education,
      'College: Example University',
      ...(i % 4 !== 2 ? ['Year of passing: ' + (2020 + (i % 6))] : []),
      'Skills: ' +
        (i === 8
          ? 'HTML, CSS'
          : i === 16
            ? 'React, JavaScript, TypeScript, Git, Next.js, HTML, CSS'
            : skills),
      'Experience: ' + (i % 8 === 4 ? 'Internship' : 'Software Studio'),
      'Duration: ' +
        ['3 years', '2 years', '1 year', '4 years', '6 months', '3 years', '5 years', '2 years'][i % 8],
      'https://portfolio.example.test/' + name.split(' ')[0],
      ...([2, 7, 14, 19].includes(i) ? [] : ['Phone: +1 202 555 01' + String(i).padStart(2, '0')]),
    ]
    const files: [string, Buffer][] = []
    if (i === 0 || i === 3) files.push(['Resume.pdf', await pdf(lines)])
    if (i === 1) files.push(['Resume.docx', await docx(lines)])
    const body = files.length
      ? 'Hello Foundryy,\n\nPlease find my resume attached.\n\nThank you,\n' + name
      : lines.join(i === 5 ? '<br>' : '\n')
    if (i === 7) files.push(['Notes.txt', Buffer.from('Synthetic sample')])
    const data = eml(name, role, body, files, i === 5)
    const date = new Date(Date.now() - i * 1800000 - Math.floor(i / 6) * 86400000)
    const path = '.local/inbox/' + (i + 1) + '.eml'
    dates.set(i + 1, date)
    try {
      await writeFile(path, data, { flag: 'wx' })
      await utimes(path, date, date)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
    if ([0, 1, 2, 5, 7].includes(i)) {
      await writeFile('samples/' + (i + 1) + '.eml', data)
      if (i < 2) await writeFile('samples/' + files[0][0], files[0][1])
    }
  }
  await scan({
    epoch: 'synthetic-1',
    list: async () => [...dates.keys()],
    read: async (uid) => ({
      date: dates.get(uid)!,
      data: await readFile('.local/inbox/' + uid + '.eml'),
    }),
  })
  while (await work()) {
    // Process queued demo messages until the queue is empty.
  }
  console.log(await db.job.groupBy({ by: ['status'], _count: true }))
}
seed().finally(() => db.$disconnect())
