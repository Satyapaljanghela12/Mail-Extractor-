// Only the JSON fields used by the dashboard. Dates arrive as ISO strings.
export const applicationStatuses = [
  'New',
  'Reviewing',
  'Shortlisted',
  'Interview',
  'Hired',
  'Rejected',
] as const
type Status = 'Pending' | 'Processing' | 'Processed' | 'Partial' | 'Failed'
type Candidate = {
  name: string | null
  email: string | null
  phone: string | null
  education: string | null
  college: string | null
  passoutYear: string | null
  skills: string | null
  experience: string | null
  duration: string | null
  links: string | null
  skillList: string[]
}
export const profileLabels = {
  name: 'Full name',
  role: 'Applied position',
  email: 'Email address',
  phone: 'Contact number',
  education: 'Education',
  college: 'College or university',
  passoutYear: 'Pass-out year',
  skills: 'Technical skills',
  experience: 'Work experience',
  duration: 'Experience duration',
  links: 'Professional links',
}
type Application = { id: string; role: string | null }
export type Person = Application & {
  candidate: Candidate
  submittedEmail?: string | null
  receivedAt: string
  status: Status
  stage: (typeof applicationStatuses)[number]
  matched?: string[]
}
type Job = {
  id: string
  status: Status
  updatedAt: string
  attempts: number
  errors: { id: string; at: string; reason: string }[]
}
type Email = { id: string; subject: string | null; sender: string | null; receivedAt: string }
export type Task = Job & {
  email: Email & { applicationId: string | null; retryable: boolean }
}
export type Message = Email & {
  files: { id: string; name: string; size: number; type: string; issue: string | null }[]
  job: Job
  recipients?: string | null
  body?: string | null
  extracted?: unknown
}
export type Details = Person & {
  candidate: Candidate & { applications: Application[] }
  flags: string[]
  emails: Message[]
  edits: { id: string; actor: string; at: string; changes: unknown }[]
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
