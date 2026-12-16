import type {
  Application,
  Candidate,
  Job,
  Email,
  ProcessingError,
  Attachment,
  Edit,
  Status,
} from '@prisma/client'
export type Person = Omit<Application, 'submittedSkills'> & { candidate: Candidate; matched?: string[] }
export type Task = Job & { errors: ProcessingError[]; email: Email & { retryable: boolean } }
export type Message = Email & { files: Attachment[]; job: Task }
export type Details = Person & {
  candidate: Candidate & { applications: Application[] }
  emails: Message[]
  edits: Edit[]
}
export type Stats = {
  total: number
  today: number
  review: number
  counts: Partial<Record<Status, number>>
  roles: string[]
}
export type Sync = {
  mode: string
  folder: string
  admin: string
  local: boolean
  lastSync?: string
  error?: string
  requested?: boolean
}
export const base = '/api/v1/'
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const r = await fetch(base + path, {
    method,
    cache: 'no-store',
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  })
  if (r.status === 401 && path !== 'login') window.dispatchEvent(new Event('signedout'))
  const json = await r.json().catch(() => null)
  if (!r.ok) throw Error(json?.error?.message || 'Unable to connect. Try again.')
  return json
}
export function date(value: Date | string, full = false) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
    ...(full ? { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } : {}),
  })
}
export const label = (s: string) => (s === 'Partial' ? 'Needs review' : s)
export const initials = (s: string | null) =>
  s
    ?.split(/\s+/)
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?'
export const err = (e: unknown) => (e instanceof Error ? e.message : 'Could not complete request')
