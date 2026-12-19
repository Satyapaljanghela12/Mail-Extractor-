import { useEffect, useState, useRef } from 'react'
import { Tabs } from 'radix-ui'
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FileText,
  Globe,
  GraduationCap,
  Layers,
  Mail,
  PenLine,
  Phone,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { Button, Sheet } from '../components/ui'
import { api, date, err, initials, profileLabels as labels, type Details } from './data'
import { Activity, Source } from './profile-sources'
import styles from './profile.module.css'

type Key = keyof typeof labels

function webLink(value: string) {
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url
  } catch {
    // Leave incomplete addresses as plain text.
  }
}

function Links({ value }: { value: string }) {
  const links = value
    .split(/(?:,\s+|[\r\n]+|\s+(?=https?:\/\/))/i)
    .map((s) => s.trim())
    .filter(Boolean)
  return (
    <div className={styles.links} aria-label="Professional links">
      {links.map((raw, i) => {
        const url = webLink(raw)
        if (!url) return <span key={i}>{raw}</span>
        const host = url.hostname.replace(/^www\./, '')
        const title = host === 'github.com' ? 'GitHub' : host === 'linkedin.com' ? 'LinkedIn' : host
        return (
          <a key={i} href={url.href} target="_blank" rel="noopener noreferrer" title={url.href}>
            <Globe size={14} />
            <span>{title}</span>
            <ArrowUpRight size={13} />
          </a>
        )
      })}
    </div>
  )
}

function Skills({ skills }: { skills: string[] }) {
  const [expanded, expand] = useState(false)
  const limit = 8
  return (
    <section className={styles.block}>
      <h3>
        <Layers />
        Technical skills {skills.length > 0 && <small>{skills.length}</small>}
      </h3>
      {skills.length ? (
        <div className={styles.skills}>
          {(expanded ? skills : skills.slice(0, limit)).map((skill) => (
            <span key={skill}>{skill}</span>
          ))}
          {skills.length > limit && (
            <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded ? 'Show less' : '+' + (skills.length - limit) + ' more'}
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      ) : (
        <p>No skills provided</p>
      )}
    </section>
  )
}

function Review({ flags, busy, review }: { flags: string[]; busy: boolean; review: () => void }) {
  return (
    <details className={styles.review}>
      <summary>
        <TriangleAlert size={17} />
        <strong>Needs review</strong>
        <span>
          {flags.length} {flags.length === 1 ? 'issue' : 'issues'}
        </span>
        <ChevronDown size={16} />
      </summary>
      <ul>
        {flags.map((flag) => (
          <li key={flag}>{flag}</li>
        ))}
      </ul>
      <Button disabled={busy} size="sm" variant="outline" onClick={review}>
        <Check />
        Mark as reviewed
      </Button>
    </details>
  )
}

function Qualification({ text, detail }: { text: string | null; detail: string | null }) {
  const [title, ...rest] = text?.split(/\s+\|\s+/) ?? []
  if (detail && title && !text?.includes(detail)) rest.push(detail)
  return (
    <>
      <p className={styles.value}>{title || detail || '—'}</p>
      {!!rest.length && <p>{rest.join(' · ')}</p>}
    </>
  )
}

function Overview({ item, open }: { item: Details; open: (id: string) => void }) {
  const c = item.candidate
  const email = c.email || item.submittedEmail
  return (
    <>
      <section className={styles.contact} aria-label="Contact details">
        <div className={styles.contacts}>
          <div>
            <Mail size={16} />
            <div>
              <small>Email address</small>
              {email ? (
                <a href={'mailto:' + encodeURIComponent(email).replace('%40', '@')}>{email}</a>
              ) : (
                '—'
              )}
              {!c.email && item.submittedEmail && (
                <small className={styles.pending}>Submitted · Pending review</small>
              )}
            </div>
          </div>
          <div>
            <Phone size={16} />
            <div>
              <small>Contact number</small>
              {c.phone && /^[+\d().\s-]+$/.test(c.phone) ? (
                <a href={'tel:' + c.phone.replace(/[^\d+]/g, '')}>{c.phone}</a>
              ) : (
                c.phone || '—'
              )}
            </div>
          </div>
        </div>
        {c.links && <Links value={c.links} />}
      </section>
      <Skills skills={c.skillList} />
      <section className={styles.block}>
        <h3>
          <BriefcaseBusiness />
          Work experience
        </h3>
        <Qualification text={c.experience} detail={c.duration} />
      </section>
      <section className={styles.block}>
        <h3>
          <GraduationCap />
          Education
          {c.passoutYear && (
            <span className={styles.year}>
              Pass-out year <strong>{c.passoutYear}</strong>
            </span>
          )}
        </h3>
        <Qualification text={c.education} detail={c.college} />
      </section>
      {c.applications.length > 1 && (
        <section className={styles.block}>
          <h3>Other applications</h3>
          {c.applications
            .filter((a) => a.id !== item.id)
            .map((a) => (
              <button type="button" className={styles.other} key={a.id} onClick={() => open(a.id)}>
                {a.role || 'No role'}
                <ChevronRight size={16} />
              </button>
            ))}
        </section>
      )}
    </>
  )
}

function Editor({
  item,
  busy,
  cancel,
  save,
}: {
  item: Details
  busy: boolean
  cancel: () => void
  save: (changes: Record<string, unknown>) => void
}) {
  // Compare against the snapshot from when editing started, even across live refreshes.
  const [initial] = useState(item)
  const value = (key: Key) => (key === 'role' ? initial.role : initial.candidate[key])
  return (
    <form
      className={styles.editor}
      onSubmit={(event) => {
        event.preventDefault()
        const changes: Record<string, unknown> = {}
        for (const [k, v] of new FormData(event.currentTarget)) {
          const next = String(v).trim() || null
          if (next !== value(k as Key)) changes[k] = next
        }
        if (Object.keys(changes).length) save(changes)
        else cancel()
      }}
    >
      <div className={styles.fields}>
        {(Object.keys(labels) as Key[]).map((k) => {
          const multi = ['education', 'skills', 'experience', 'links'].includes(k)
          const props = {
            name: k,
            defaultValue: value(k) || '',
            maxLength: k === 'passoutYear' ? 4 : 1000,
          }
          return (
            <label key={k} className={multi ? styles.wide : undefined}>
              {labels[k]}
              {multi ? (
                <textarea
                  {...props}
                  rows={k === 'skills' ? 4 : 2}
                  placeholder={k === 'skills' ? 'Separate skills with commas' : undefined}
                />
              ) : (
                <input
                  {...props}
                  type={k === 'email' ? 'email' : k === 'phone' ? 'tel' : 'text'}
                  pattern={k === 'passoutYear' ? '(19[5-9][0-9]|20[0-9]{2})' : undefined}
                  inputMode={k === 'passoutYear' ? 'numeric' : undefined}
                />
              )}
              {k === 'email' && !value('email') && initial.submittedEmail && (
                <small>Submitted for review · {initial.submittedEmail}</small>
              )}
            </label>
          )
        })}
      </div>
      <div className={styles.save}>
        <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          <Check />
          {busy ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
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
  const [tab, setTab] = useState('overview')
  const [selected, select] = useState<string>()
  const scroll = useRef<HTMLDivElement>(null)
  function changeTab(next: string, fileId?: string) {
    select(fileId)
    setTab(next)
    scroll.current?.scrollTo(0, 0)
  }
  useEffect(() => {
    let active = true
    api<Details>('applications/' + id)
      .then((a) => {
        if (active) set(a)
      })
      .catch((e) => {
        if (active) setError(err(e))
      })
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
      if (editing) changeTab('overview')
      edit(false)
      refresh()
    } catch (e) {
      setError(err(e))
    } finally {
      save(false)
    }
  }

  const c = item?.candidate
  const files = item?.emails.flatMap((m) => m.files).filter((f) => !f.issue) ?? []
  const resume = files.find((f) => /resume|cv\b/i.test(f.name)) ?? files[0]
  const showingResume = !!resume && selected === resume.id
  return (
    <Sheet
      title={
        <>
          <UserRound size={18} />
          {editing ? 'Edit applicant' : 'Applicant profile'}
        </>
      }
      onClose={close}
      actions={
        item &&
        !editing && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setError('')
              edit(true)
            }}
          >
            <PenLine />
            Edit
          </Button>
        )
      }
    >
      {error && (
        <p role="alert" className="mx-5">
          {error}
        </p>
      )}
      {item && c ? (
        editing ? (
          <Editor
            item={item}
            busy={busy}
            cancel={() => {
              setError('')
              edit(false)
            }}
            save={update}
          />
        ) : (
          <Tabs.Root ref={scroll} value={tab} onValueChange={changeTab} className={styles.root}>
            <div className={styles.identity}>
              <span className={styles.monogram} aria-hidden="true">
                {initials(c.name)}
              </span>
              <div className={styles.identityText}>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h2>{c.name || 'Unknown applicant'}</h2>
                  <span className={'badge ' + item.stage} title="Hiring status">
                    {item.stage}
                  </span>
                </div>
                <p>{item.role || 'Position unknown'}</p>
                <small>
                  <CalendarDays size={13} />
                  Applied {date(item.receivedAt)}
                </small>
              </div>
              {resume && (
                <Button
                  size="sm"
                  className={styles.shortcut}
                  aria-expanded={showingResume}
                  onClick={() => changeTab('sources', showingResume ? undefined : resume.id)}
                >
                  {showingResume ? <EyeOff /> : <FileText />}
                  {showingResume ? 'Hide resume' : 'View resume'}
                </Button>
              )}
            </div>
            <Tabs.List aria-label="Applicant sections" className={styles.tabs}>
              <Tabs.Trigger value="overview">Overview</Tabs.Trigger>
              <Tabs.Trigger value="sources">
                Emails &amp; resumes <span>{item.emails.length}</span>
              </Tabs.Trigger>
              <Tabs.Trigger value="activity">Activity</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="overview" className={styles.panel}>
              {!!item.flags.length && (
                <Review flags={item.flags} busy={busy} review={() => update({ reviewed: true })} />
              )}
              <Overview item={item} open={open} />
            </Tabs.Content>
            <Tabs.Content value="sources" className={styles.panel}>
              {item.emails.map((m) => (
                <Source
                  key={m.id}
                  message={m}
                  selected={selected}
                  select={select}
                  busy={busy}
                  retry={(id) => update(undefined, id)}
                />
              ))}
              {!item.emails.length && <p>No emails available.</p>}
            </Tabs.Content>
            <Tabs.Content value="activity" className={styles.panel}>
              <Activity item={item} />
            </Tabs.Content>
          </Tabs.Root>
        )
      ) : (
        !error && (
          <p role="status" className="p-6">
            Loading profile…
          </p>
        )
      )}
    </Sheet>
  )
}
