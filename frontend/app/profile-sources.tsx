import { useEffect, useState, useRef } from 'react'
import { Check, ChevronDown, Download, Eye, FileText, History, Mail, RotateCcw, X } from 'lucide-react'
import { Button } from '../components/ui'
import { api, base, date, err, label, profileLabels, type Message, type Details } from './data'
import styles from './profile.module.css'

type File = Message['files'][number]

const fieldNames: Record<string, string> = {
  ...profileLabels,
  stage: 'Hiring status',
  reviewed: 'Reviewed',
}

function fieldValue(value: unknown) {
  if (value == null || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function Fields({ data }: { data: unknown }) {
  if (!data || typeof data !== 'object') return <p>{fieldValue(data)}</p>
  return (
    <dl className={styles.facts}>
      {Object.entries(data).map(([key, value]) => (
        <div key={key}>
          <dt>{Object.hasOwn(fieldNames, key) ? fieldNames[key] : key}</dt>
          <dd>
            {value && typeof value === 'object' && 'before' in value && 'after' in value ? (
              <>
                <span>{fieldValue(value.before)}</span> → {fieldValue(value.after)}
              </>
            ) : (
              fieldValue(value)
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Preview({ file }: { file: File }) {
  const [text, setText] = useState<string>()
  const [error, setError] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    api<{ text: string }>('attachments/' + file.id + '?preview=1')
      .then((result) => {
        if (active) setText(result.text || 'No text available')
      })
      .catch((e) => {
        if (active) setError(err(e))
      })
    return () => {
      active = false
    }
  }, [file.id])
  useEffect(() => {
    if (text || error) panel.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [text, error])
  return (
    <div
      ref={panel}
      role="region"
      className={styles.preview}
      aria-label={'Resume preview for ' + file.name}
      tabIndex={0}
    >
      {error ? <p role="alert">{error}</p> : (text ?? 'Loading resume…')}
    </div>
  )
}

export function Source({
  message: m,
  selected,
  select,
  busy,
  retry,
}: {
  message: Message
  selected?: string
  select: (id?: string) => void
  busy: boolean
  retry: (id: string) => void
}) {
  const [email, setEmail] = useState<Message>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const j = m.job
  async function toggleEmail() {
    if (email) {
      setEmail(undefined)
      return
    }
    setLoading(true)
    setError('')
    try {
      setEmail(await api<Message>('emails/' + m.id))
    } catch (e) {
      setError(err(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className={styles.message}>
      <div className={styles.messageHeading}>
        <Mail size={18} />
        <div className="min-w-0">
          <h3>{m.subject || 'No subject'}</h3>
          <p>{m.sender || 'Unknown sender'}</p>
          <small>{date(m.receivedAt, true)}</small>
        </div>
      </div>
      <div className={styles.messageActions}>
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          aria-expanded={!!email}
          onClick={toggleEmail}
        >
          <Mail />
          {loading ? 'Loading…' : email ? 'Hide email' : 'View email'}
        </Button>
        <Button asChild variant="ghost" size="sm">
          <a href={base + 'emails/' + m.id + '?raw=1'} title="Download original email">
            <Download />
            EML
          </a>
        </Button>
        {['Partial', 'Failed'].includes(j.status) && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => retry(j.id)}>
            <RotateCcw />
            Retry
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {email && (
        <div className={styles.preview} role="region" aria-label="Original email" tabIndex={0}>
          <strong>To {email.recipients || 'unknown recipient'}</strong>
          <div className="my-3">{email.body || 'Empty message'}</div>
          <details>
            <summary>Extracted fields</summary>
            <Fields data={email.extracted} />
          </details>
        </div>
      )}
      {m.files.map((f) => {
        const expanded = selected === f.id
        return (
          <div key={f.id} className={styles.document}>
            <div className={styles.file}>
              <FileText size={21} />
              <div className="min-w-0 grow">
                <strong>{f.name}</strong>
                <small>
                  {Math.ceil(f.size / 1024)} KB {f.issue && ' · ' + f.issue}
                </small>
              </div>
              {!f.issue && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={expanded ? 'Close preview' : 'Preview resume'}
                  title={expanded ? 'Close preview' : 'Preview resume'}
                  aria-expanded={expanded}
                  onClick={() => select(expanded ? undefined : f.id)}
                >
                  {expanded ? <X /> : <Eye />}
                </Button>
              )}
              <Button variant="ghost" size="icon" asChild>
                <a
                  aria-label="Download attachment"
                  title={'Download ' + f.name}
                  href={base + 'attachments/' + f.id}
                >
                  <Download />
                </a>
              </Button>
            </div>
            {expanded && !f.issue && <Preview file={f} />}
          </div>
        )
      })}
    </section>
  )
}

export function Activity({ item }: { item: Details }) {
  const events = [
    ...item.emails.map(({ id, subject, job }) => ({
      id: 'job-' + id,
      at: job.updatedAt,
      icon: History,
      title: label(job.status),
      summary: job.attempts + ' processing attempt' + (job.attempts === 1 ? '' : 's'),
      content: (
        <>
          <p>{subject || 'No subject'}</p>
          {job.errors.map((e) => (
            <div className={styles.issue} key={e.id}>
              <small>{date(e.at, true)}</small>
              {e.reason}
            </div>
          ))}
        </>
      ),
    })),
    ...item.edits.map((change) => ({
      id: 'edit-' + change.id,
      at: change.at,
      icon: Check,
      title: 'Profile updated',
      summary: change.actor,
      content: <Fields data={change.changes} />,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return (
    <section className={styles.activity}>
      <h3>Processing &amp; edit history</h3>
      {!events.length && <p>No activity yet.</p>}
      {events.map(({ id, at, icon: Icon, title, summary, content }) => (
        <details key={id}>
          <summary>
            <Icon size={17} />
            <span>
              <strong>{title}</strong>
              <small>{summary}</small>
            </span>
            <time dateTime={at}>{date(at, true)}</time>
            <ChevronDown size={15} />
          </summary>
          <div>{content}</div>
        </details>
      ))}
    </section>
  )
}
