import { useEffect, useState } from 'react'
import { Check, Download, Eye, FileText, Mail, PenLine, RotateCcw, TriangleAlert } from 'lucide-react'
import { Button, Sheet } from '../components/ui'
import { Skills } from './skills'
import { grouped, categories } from '../shared/skills'
import { api, base, date, err, initials, label, type Message, type Details } from './data'
const labels = {
  name: 'Full name',
  role: 'Applied position',
  email: 'Email address',
  phone: 'Contact number',
  education: 'Education',
  college: 'College or university',
  passoutYear: 'College pass-out year',
  skills: 'Technical skills',
  experience: 'Work experience',
  duration: 'Experience duration',
  links: 'Professional links',
}
type Key = keyof typeof labels
function Source({ message: m, retry }: { message: Message; retry: (id: string) => void }) {
  const [email, setEmail] = useState<Message>()
  const [preview, setPreview] = useState<{ id: string; text: string }>()
  const [error, setError] = useState('')
  const j = m.job
  return (
    <section className="source">
      <h4>{m.subject || 'No subject'}</h4>
      <p>
        {m.sender} · {date(m.receivedAt, true)}
      </p>
      <div className="flex flex-wrap gap-2 my-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            email
              ? setEmail(undefined)
              : api<Message>('emails/' + m.id)
                  .then(setEmail)
                  .catch((e) => setError(err(e)))
          }
        >
          <Mail />
          {email ? 'Hide email' : 'View email'}
        </Button>
        <Button asChild variant="outline" size="sm">
          <a href={base + 'emails/' + m.id + '?raw=1'}>
            <Download />
            EML
          </a>
        </Button>
        {['Partial', 'Failed'].includes(j.status) && (
          <Button size="sm" variant="outline" onClick={() => retry(j.id)}>
            <RotateCcw />
            Retry
          </Button>
        )}
      </div>
      {email && (
        <div className="preview">
          To: {email.recipients}
          <br />
          {email.body || 'Empty message'}
          <details>
            <summary>Extracted fields</summary>
            {JSON.stringify(email.extracted, null, 2)}
          </details>
        </div>
      )}
      {m.files.map((f) => (
        <div key={f.id}>
          <div className="file">
            <FileText />
            <span className="grow">
              {f.name}
              <small>
                {Math.ceil(f.size / 1024)} KB {f.issue && ' · ' + f.issue}
              </small>
            </span>
            {!f.issue && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Preview resume"
                onClick={() =>
                  preview?.id === f.id
                    ? setPreview(undefined)
                    : api<{ text: string }>('attachments/' + f.id + '?preview=1')
                        .then((v) => setPreview({ id: f.id, text: v.text }))
                        .catch((e) => setError(err(e)))
                }
              >
                <Eye />
              </Button>
            )}
            <Button asChild variant="ghost" size="icon">
              <a aria-label="Download attachment" href={base + 'attachments/' + f.id}>
                <Download />
              </a>
            </Button>
          </div>
          {preview?.id === f.id && <div className="preview">{preview.text}</div>}
        </div>
      ))}
      <details>
        <summary>
          {label(j.status)} · {j.attempts} processing attempt{j.attempts === 1 ? '' : 's'}
        </summary>
        <p>Last update {date(j.updatedAt, true)}</p>
        {j.errors.map((e) => (
          <p key={e.id}>
            {date(e.at, true)} · {e.reason}
          </p>
        ))}
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
export function Profile({
  id,
  version,
  close,
  open,
  refresh,
}: {
  id: string
  version: number
  close: () => void
  open: (id: string) => void
  refresh: () => void
}) {
  const [item, set] = useState<Details>()
  const [editing, edit] = useState(false)
  const [error, setError] = useState('')
  const [busy, save] = useState(false)
  useEffect(() => {
    let active = true
    api<Details>('applications/' + id)
      .then((a) => {
        if (active) set(a)
      })
      .catch((e) => setError(err(e)))
    return () => {
      active = false
    }
  }, [id, version])
  async function update(data?: Record<string, unknown>, retry?: string) {
    save(true)
    setError('')
    try {
      await api(
        retry ? 'jobs/' + retry + '/retry' : 'applications/' + id,
        retry ? 'POST' : 'PATCH',
        data,
      )
      edit(false)
      refresh()
    } catch (e) {
      setError(err(e))
    } finally {
      save(false)
    }
  }
  const c = item?.candidate
  return (
    <Sheet title="Applicant profile" onClose={close}>
      <article>
        {error && <p role="alert">{error}</p>}
        {item && c ? (
          <>
            <div className="flex gap-4 items-center">
              <span className="avatar large">{initials(c.name)}</span>
              <div className="grow">
                <h2>{c.name || 'Unknown applicant'}</h2>
                <p>
                  {item.role || 'Position unknown'} · {date(item.receivedAt)}
                </p>
              </div>
              <span className={'badge ' + item.stage} title="Hiring status">
                {item.stage}
              </span>
            </div>
            {!!item.flags.length && (
              <div className="warning">
                <h4>
                  <TriangleAlert size={16} /> Needs review
                </h4>
                {item.flags.join(' · ')}
                <div>
                  <Button
                    disabled={busy}
                    size="sm"
                    variant="outline"
                    onClick={() => update({ reviewed: true })}
                  >
                    Mark as reviewed
                  </Button>
                </div>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const old = grouped(c.skills)
                const changed = categories.some(
                  (k) => String(form.get('group-' + k) || '').trim() !== old[k].join(', '),
                )
                if (changed)
                  form.set(
                    'skills',
                    categories
                      .flatMap((k) =>
                        String(form.get('group-' + k) || '')
                          .split(/[,;]+/)
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .map((s) => (grouped(s)[k].length ? s : k + ': ' + s)),
                      )
                      .join(', '),
                  )
                categories.forEach((k) => form.delete('group-' + k))
                const changes = Object.fromEntries(
                  [...form]
                    .map(([k, v]) => [k, String(v).trim() || null])
                    .filter(([k, v]) => v !== (k === 'role' ? item.role : c[k as keyof typeof c])),
                )
                if (Object.keys(changes).length) void update(changes)
                else edit(false)
              }}
            >
              <h3>
                Applicant details
                {!editing && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.preventDefault()
                      edit(true)
                    }}
                  >
                    <PenLine />
                    Edit
                  </Button>
                )}
              </h3>
              <div className="grid sm:grid-cols-2 gap-5">
                {(Object.keys(labels) as Key[]).map((k) => {
                  const v = k === 'role' ? item.role : c[k]
                  if (k === 'skills')
                    return (
                      <div key={k} className="field profile-skills">
                        {labels.skills}
                        {editing ? (
                          categories.map((g) => (
                            <label key={g}>
                              {g}
                              <input
                                name={'group-' + g}
                                defaultValue={grouped(v)[g].join(', ')}
                                placeholder="Comma-separated skills"
                              />
                            </label>
                          ))
                        ) : (
                          <Skills raw={v} />
                        )}
                      </div>
                    )
                  return (
                    <label key={k} className="field">
                      {labels[k]}
                      {editing ? (
                        <input
                          name={k}
                          type={k === 'email' ? 'email' : 'text'}
                          defaultValue={v || ''}
                          maxLength={k === 'passoutYear' ? 4 : 1000}
                          pattern={k === 'passoutYear' ? '(19[5-9][0-9]|20[0-9]{2})' : undefined}
                          inputMode={k === 'passoutYear' ? 'numeric' : undefined}
                        />
                      ) : (
                        <strong>{v || '—'}</strong>
                      )}
                    </label>
                  )
                })}
              </div>
              {editing && (
                <div className="flex gap-2 mt-4">
                  <Button disabled={busy}>
                    <Check />
                    Save changes
                  </Button>
                  <Button type="button" variant="outline" onClick={() => edit(false)}>
                    Cancel
                  </Button>
                </div>
              )}
            </form>
            {c.applications.length > 1 && (
              <>
                <h3>Other applications</h3>
                {c.applications
                  .filter((a) => a.id !== id)
                  .map((a) => (
                    <Button variant="outline" key={a.id} onClick={() => open(a.id)}>
                      {a.role || 'No role'}
                    </Button>
                  ))}
              </>
            )}
            <h3>Emails & resumes</h3>
            {item.emails.map((m) => (
              <Source key={m.id} message={m} retry={(id) => update(undefined, id)} />
            ))}
            {!!item.edits.length && (
              <>
                <h3>Admin history</h3>
                {item.edits.map((v) => (
                  <details key={v.id}>
                    <summary>
                      {date(v.at, true)} · {v.actor}
                    </summary>
                    <pre className="preview">{JSON.stringify(v.changes, null, 2)}</pre>
                  </details>
                ))}
              </>
            )}
          </>
        ) : (
          !error && 'Loading profile…'
        )}
      </article>
    </Sheet>
  )
}
