import 'dotenv/config'
import { z } from 'zod'
import { PrismaClient } from '@prisma/client'
import { createHash } from 'node:crypto'
const port = z.coerce.number().int().min(1).max(65535)
export const env = z
  .object({
    DATABASE_URL: z.string().url(),
    ADMIN_EMAIL: z.email(),
    ADMIN_PASSWORD: z.string().min(12),
    SESSION_SECRET: z.string().min(32),
    APP_ORIGIN: z.url(),
    API_PORT: port,
    MAIL_MODE: z.enum(['imap', 'local']),
    IMAP_HOST: z.string().min(1),
    IMAP_PORT: port,
    IMAP_FOLDER: z.string().min(1),
    IMAP_USER: z.string().optional(),
    IMAP_PASSWORD: z.string().optional(),
    STORAGE: z.enum(['local', 's3']),
    S3_BUCKET: z.string().optional(),
    INTAKE_PREFIX: z.string().regex(/^[\w-]+(?:\/[\w-]+)*$/),
    AWS_REGION: z.string(),
    ROLE_SKILLS_JSON: z
      .string()
      .default('{}')
      .transform((value) => {
        const entries = z.record(z.string(), z.string()).parse(JSON.parse(value))
        return new Map(
          Object.entries(entries).map(([name, terms]) => [name.trim().toLowerCase(), terms]),
        )
      }),
    AI_PROVIDER: z.enum(['groq', 'grok', 'bedrock', 'off']).optional(),
    GROQ_API_KEY: z.string().trim().optional(),
    GROQ_MODEL: z.string().trim().default('openai/gpt-oss-120b'),
    XAI_API_KEY: z.string().trim().optional(),
    GROK_MODEL: z.string().trim().default('grok-4.6'),
    BEDROCK_MODEL: z.string().optional(),
    WORKERS: z.coerce.number().int().min(1).max(8),
    MAX_TRIES: z.coerce.number().int().min(1).max(10),
  })
  .parse(process.env)
if (env.MAIL_MODE === 'imap' && (!env.IMAP_USER || !env.IMAP_PASSWORD))
  throw Error('Mailbox credentials required')
if (env.STORAGE === 's3' && !env.S3_BUCKET) throw Error('Private bucket required')
if (Object.values(env).some((x) => String(x).includes('REPLACE_')))
  throw Error('Replace example credentials')
// Old deployments with only BEDROCK_MODEL retain their previous provider.
export const provider = env.AI_PROVIDER ?? (env.BEDROCK_MODEL ? 'bedrock' : 'off')
if (provider === 'groq' && (!env.GROQ_API_KEY || !env.GROQ_MODEL))
  throw Error('Groq requires GROQ_API_KEY and GROQ_MODEL')
if (provider === 'grok' && (!env.XAI_API_KEY || !env.GROK_MODEL))
  throw Error('Grok requires XAI_API_KEY and GROK_MODEL')
if (provider === 'bedrock' && !env.BEDROCK_MODEL) throw Error('Bedrock requires BEDROCK_MODEL')
export const db = new PrismaClient()
export const hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex')
export const mailbox = hash(
  JSON.stringify([env.MAIL_MODE, env.IMAP_HOST, env.IMAP_USER, env.IMAP_FOLDER]),
).slice(0, 24)
export const maxMail = 25 * 1024 * 1024
export const log = (event: string, code?: string) =>
  console.log(JSON.stringify({ time: new Date(), event, code }))
export const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
