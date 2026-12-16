export const categories = ['Frontend', 'Backend', 'Database', 'Production', 'Other'] as const
export type Category = (typeof categories)[number]
export type SkillGroups = Record<Category, string[]>
const terms: Record<Category, string[]> = {
  Frontend: [
    'React|React.js|ReactJS',
    'Next.js|NextJS',
    'Vue|Vue.js|VueJS',
    'Angular|AngularJS',
    'Svelte',
    'HTML|HTML5',
    'CSS|CSS3',
    'JavaScript|JS',
    'TypeScript|TS',
    'Tailwind CSS|Tailwind',
    'Redux',
    'Bootstrap',
    'Sass',
    'React Native',
    'Flutter',
    'jQuery',
    'Vite',
    'Nuxt.js|Nuxt',
    'Material UI|MUI',
    'Webflow',
    'Webpack',
  ],
  Backend: [
    'Node.js|NodeJS|Node',
    'Express|Express.js|ExpressJS',
    'NestJS|Nest.js',
    'Fastify',
    'Python',
    'Django',
    'Flask',
    'FastAPI',
    'Java',
    'Spring Boot|SpringBoot',
    'Kotlin',
    'C#',
    'C++',
    '.NET|ASP.NET',
    'PHP',
    'Laravel',
    'Ruby on Rails|Rails',
    'Ruby',
    'Go|Golang',
    'Rust',
    'REST API|REST APIs|RESTful APIs|REST',
    'GraphQL',
    'Microservices',
    'Kafka',
    'Socket.io',
    'gRPC',
    'Prisma',
    'Firebase Functions',
  ],
  Database: [
    'SQL',
    'MySQL',
    'PostgreSQL|Postgres',
    'MongoDB|Mongo DB',
    'SQLite',
    'Redis',
    'Oracle',
    'SQL Server|MSSQL',
    'DynamoDB',
    'Firebase',
    'Supabase',
    'MariaDB',
    'Cassandra',
    'Elasticsearch',
    'Firestore',
    'Snowflake',
    'BigQuery',
  ],
  Production: [
    'Docker',
    'Kubernetes|K8s',
    'AWS|Amazon Web Services',
    'Azure',
    'GCP|Google Cloud Platform|Google Cloud',
    'Linux',
    'Nginx',
    'PM2',
    'CI/CD|CI CD',
    'Jenkins',
    'GitHub Actions',
    'Terraform',
    'Ansible',
    'Vercel',
    'Netlify',
    'Git',
    'GitHub',
    'Grafana',
    'Prometheus',
    'Cloudflare',
    'EC2',
    'Amazon S3|S3',
    'DevOps',
    'Deployment',
    'Helm',
  ],
  Other: [
    'Figma',
    'UI/UX|UX/UI',
    'Sketch',
    'Adobe XD',
    'Illustrator',
    'Photoshop',
    'Prototyping',
    'User research',
    'Wireframing',
    'Product design',
    'SEO',
    'Analytics',
    'Content',
    'Social media',
    'Google Analytics',
    'Tableau',
    'Power BI|PowerBI',
    'Excel',
    'Pandas',
    'NumPy',
    'Data visualization',
    'Statistics',
    'Machine learning|ML',
    'Deep learning',
    'TensorFlow',
    'PyTorch',
    'NLP',
    'Jira',
    'Postman',
    'Selenium',
    'Jest',
    'Playwright',
    'Testing',
    'Swift',
    'Android',
    'iOS',
  ],
}
const byAlias = new Map<string, { title: string; category: Category }>()
for (const category of categories) {
  for (const term of terms[category]) {
    const [title, ...others] = term.split('|')
    for (const t of [title, ...others]) byAlias.set(t.toLowerCase(), { title, category })
  }
}
const aliases = [...byAlias.keys()]
  .sort((a, b) => b.length - a.length)
  .map((s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&'))
const skillPattern = new RegExp('(?<![\\w#+@])(?:' + aliases.join('|') + ')(?![\\w#+])', 'gi')
export function mentions(s: string, prose = false) {
  const found: string[] = []
  for (const m of s.matchAll(skillPattern)) {
    const raw = m[0],
      lower = raw.toLowerCase()
    if (
      prose &&
      [
        'go',
        'rest',
        'express',
        'node',
        'content',
        'analytics',
        'testing',
        'deployment',
        'statistics',
        'oracle',
        'excel',
        'sketch',
        'ml',
        'ts',
        'next',
        'swift',
      ].includes(lower)
    )
      continue
    if (
      prose &&
      /(?:\bno\b|\bwithout\b|\bnot\b|\bnever\b|\blacking\b)[^,.;\n]{0,45}$/i.test(
        s.slice(Math.max(0, m.index - 55), m.index),
      )
    )
      continue
    found.push(byAlias.get(lower)!.title)
  }
  return [...new Set(found)]
}
export const normalizeSkill = (s: string) => byAlias.get(s.trim().toLowerCase())?.title ?? s.trim()
export function skillTokens(raw: string | null) {
  const result = new Map<string, string>()
  for (const token of (raw || '').split(/[,;\n|•]+/)) {
    const s = token
      .trim()
      .replace(/^(?:front[- ]?end|back[- ]?end|databases?|production|other)\s*[:-]\s*/i, '')
    if (!s) continue
    const v = normalizeSkill(s)
    result.set(v.toLowerCase(), v)
  }
  return [...result.values()]
}
export function grouped(raw: string | null): SkillGroups {
  const out: SkillGroups = { Frontend: [], Backend: [], Database: [], Production: [], Other: [] }
  for (const part of (raw || '').split(/[,;\n|•]+/)) {
    const label = part.trim().match(/^(frontend|backend|database|production|other)\s*[:-]\s*/i)
    const forced = label && categories.find((g) => g.toLowerCase() === label[1].toLowerCase())
    for (const skill of skillTokens(part)) {
      const group = forced || byAlias.get(skill.toLowerCase())?.category || 'Other'
      if (!out[group].some((s) => s.toLowerCase() === skill.toLowerCase())) out[group].push(skill)
    }
  }
  return out
}
export function criteriaFor(role: string): string[] {
  const templates: [RegExp, string][] = [
    [/full[ -]?stack|mern|mean\b/i, 'React, TypeScript, Node.js, REST API, SQL, MongoDB, Git, Docker'],
    [
      /front[ -]?end|react developer|web developer/i,
      'React, TypeScript, JavaScript, HTML, CSS, Next.js, Git',
    ],
    [
      /back[ -]?end|server[ -]?side|api developer/i,
      'Node.js, Express, REST API, SQL, PostgreSQL, Docker, Git',
    ],
    [
      /devops|cloud|site reliability|platform engineer/i,
      'AWS, Linux, Docker, Kubernetes, CI/CD, Terraform, Git',
    ],
    [/data analyst|business analyst/i, 'SQL, Excel, Python, Tableau, Power BI, Statistics'],
    [
      /machine learning|data scien|\bai\b/i,
      'Python, SQL, Pandas, NumPy, Machine learning, TensorFlow, PyTorch',
    ],
    [/design|ux\b|ui\b/i, 'Figma, UI/UX, Prototyping, Wireframing, Sketch, Adobe XD, User research'],
    [/market|seo|content/i, 'SEO, Analytics, Content, Social media, Google Analytics'],
    [/mobile|android|iOS/i, 'Flutter, React Native, Android, iOS, Kotlin, Swift'],
    [/qa\b|test/i, 'Testing, Playwright, Selenium, Postman, Jest'],
    [/software|developer|engineer/i, 'Git, SQL, REST API, Testing'],
  ]
  const detected = mentions(role)
  const base = templates.find(([re]) => re.test(role))?.[1] || ''
  return skillTokens([...detected, base].join(','))
}
export function matches(raw: string | null, criteria: string[]) {
  const list = new Set([...skillTokens(raw), ...mentions(raw || '')].map((x) => x.toLowerCase()))
  return criteria.filter((x) => list.has(normalizeSkill(x).toLowerCase()))
}
