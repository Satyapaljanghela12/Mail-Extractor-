'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { useReactTable, getCoreRowModel, flexRender, type ColumnDef } from '@tanstack/react-table'
import {
  Users,
  Inbox,
  Activity,
  RefreshCw,
  Search,
  ChevronRight,
  ChevronLeft,
  ChevronsUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  Download,
  CheckCircle2,
  Clock3,
  CircleAlert,
  FileWarning,
  LogOut,
  Mail,
  Menu,
  X,
  RotateCcw,
  CalendarDays,
  Layers3,
  PanelLeft,
  ArrowRight,
  LockKeyhole,
  Eye,
  EyeOff,
  BriefcaseBusiness,
  SlidersHorizontal,
  GraduationCap,
} from 'lucide-react'
import {
  api,
  applicationStatuses,
  base,
  date,
  initials,
  label,
  err,
  type Person,
  type Task,
  type Stats,
  type Sync,
} from './data'
import { Profile } from './profile'
import { Button } from '../components/ui'

function Logo() {
  return (
    <div className="brand">
      <svg viewBox="0 0 36 36" width="34" aria-hidden>
        <rect width="36" height="36" rx="10" fill="#6855e5" />
        <path fill="#fff" d="M9 9h20l-4 5H9zM9 17h14l-4 5H9zM9 25h7l-7 6z" />
      </svg>
      Foundryy
    </div>
  )
}
function Login({ done }: { done: () => void }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [show, reveal] = useState(false)
  return (
    <main className="login">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          try {
            await api('login', 'POST', Object.fromEntries(new FormData(e.currentTarget)))
            done()
          } catch (e) {
            setError(err(e))
          } finally {
            setBusy(false)
          }
        }}
      >
        <Logo />
        <h1>Welcome back</h1>
        <p>Sign in to your recruitment workspace.</p>
        <label>
          Email address
          <input
            name="email"
            type="email"
            autoComplete="username"
            placeholder="you@company.com"
            required
          />
        </label>
        <label>
          Password
          <span className="relative block">
            <input
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              required
            />
            <Button
              type="button"
              size="icon"
              className="absolute top-1 right-1"
              variant="ghost"
              aria-label="Toggle password"
              onClick={() => reveal(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </Button>
          </span>
        </label>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy} className="w-full mt-6 h-11">
          {busy ? 'Signing in…' : 'Sign in'}
          <ArrowRight />
        </Button>
        <small>
          <LockKeyhole size={14} />
          Super Admin access
        </small>
      </form>
    </main>
  )
}
const nav = ['Applications', 'Needs review', 'Processing log']
const tableCols: ColumnDef<Person>[] = [
  {
    id: 'name',
    header: 'Candidate',
    cell: ({
      row: {
        original: { candidate: c, submittedEmail },
      },
    }) => (
      <div className="person">
        <span data-color={(c.name?.charCodeAt(1) || 0) % 6} className="avatar">
          {initials(c.name)}
        </span>
        <div>
          <strong>{c.name || 'Unknown applicant'}</strong>
          <small title={submittedEmail ? 'Submitted address pending review' : undefined}>
            {c.email || submittedEmail || 'Email unavailable'}
          </small>
        </div>
      </div>
    ),
  },
  {
    id: 'role',
    header: 'Applied position',
    cell: ({ row: { original: a } }) => (
      <>
        <span className="block truncate" title={a.role || undefined}>
          {a.role || '—'}
        </span>
        <small className="tablet-detail">
          {[a.candidate.education, a.candidate.duration].filter(Boolean).join(' · ')}
        </small>
        {a.candidate.passoutYear && (
          <span className="mobile-year" title="Pass-out year">
            <GraduationCap size={14} aria-hidden />
            <span className="sr-only">Pass-out year </span>
            {a.candidate.passoutYear}
          </span>
        )}
      </>
    ),
  },
  {
    id: 'education',
    header: 'Education',
    cell: ({ row }) => (
      <span title={row.original.candidate.education || undefined}>
        {row.original.candidate.education || '—'}
      </span>
    ),
  },
  {
    id: 'passoutYear',
    header: 'Pass-out year',
    cell: ({ row }) => row.original.candidate.passoutYear || <span className="unknown-year">—</span>,
  },
  {
    id: 'skills',
    header: 'Skills',
    cell: ({ row }) => {
      const skills = row.original.candidate.skillList
      return skills.length ? (
        <div className="skill-chips" title={skills.join(', ')}>
          <span className="chip">{skills[0]}</span>
          {skills.length > 1 && <span className="chip second-skill">{skills[1]}</span>}
          {skills.length > 2 && <span className="chip full-count">+{skills.length - 2}</span>}
          {skills.length > 1 && <span className="chip compact-count">+{skills.length - 1}</span>}
          <span className="skill-total">
            {skills.length} {skills.length === 1 ? 'skill' : 'skills'}
          </span>
        </div>
      ) : (
        '—'
      )
    },
  },
  { id: 'duration', header: 'Experience', cell: ({ row }) => row.original.candidate.duration || '—' },
  { id: 'receivedAt', header: 'Received', cell: ({ row }) => date(row.original.receivedAt) },
  { id: 'stage', header: 'Status' },
]
type ApplicationStatus = Person['stage']
type UpdateStatus = (id: string, status: ApplicationStatus) => Promise<void>

function StatusSelect({ item, update }: { item: Person; update: UpdateStatus }) {
  const [pending, setPending] = useState<ApplicationStatus>()
  const status = pending ?? item.stage
  return (
    <span className={'status-select ' + status} onClick={(e) => e.stopPropagation()}>
      <select
        aria-label={'Status for ' + (item.candidate.name || item.candidate.email || 'applicant')}
        value={status}
        disabled={!!pending}
        aria-busy={!!pending}
        onChange={async (e) => {
          const next = e.target.value as ApplicationStatus
          setPending(next)
          try {
            await update(item.id, next)
          } finally {
            setPending(undefined)
          }
        }}
      >
        {applicationStatuses.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <ChevronDown size={13} aria-hidden />
    </span>
  )
}
function Badge({ status }: { status: string }) {
  return <span className={'badge ' + status}>{label(status)}</span>
}
function Applications({
  items,
  sort,
  dir,
  order,
  open,
  updateStatus,
}: {
  items: Person[]
  sort: string
  dir: string
  order: (s: string) => void
  open: (s: string) => void
  updateStatus: UpdateStatus
}) {
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack v8 owns this table's memoization.
  const table = useReactTable({
    data: items,
    columns: tableCols,
    getRowId: (item) => item.id,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
  })
  return (
    <table className="applicants">
      <thead>
        {table.getHeaderGroups().map((g) => (
          <tr key={g.id}>
            {g.headers.map((h) => (
              <th
                key={h.id}
                data-column={h.id}
                aria-sort={sort === h.id ? (dir === 'desc' ? 'descending' : 'ascending') : undefined}
              >
                <button onClick={() => order(h.id)}>
                  {String(h.column.columnDef.header)}
                  {sort === h.id ? dir === 'desc' ? <ArrowDown /> : <ArrowUp /> : <ChevronsUpDown />}
                </button>
              </th>
            ))}
            <th />
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((r) => (
          <tr key={r.id} onClick={() => open(r.original.id)}>
            {r.getVisibleCells().map((c) => (
              <td key={c.id} data-column={c.column.id}>
                {c.column.id === 'stage' ? (
                  <StatusSelect item={r.original} update={updateStatus} />
                ) : (
                  flexRender(c.column.columnDef.cell, c.getContext())
                )}
              </td>
            ))}
            <td>
              <button aria-label={'View ' + r.original.candidate.name}>
                <ChevronRight size={16} />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function Tasks({
  items,
  retry,
  open,
}: {
  items: Task[]
  retry: (id: string) => void
  open: (id: string) => void
}) {
  return (
    <table className="jobs">
      <thead>
        <tr>
          {['Message', 'Status', 'Attempts', 'Last update', 'Latest issue', 'Actions'].map((s) => (
            <th key={s}>{s}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((t) => (
          <tr key={t.id}>
            <td>
              <strong>{t.email.subject || 'Unparsed message'}</strong>
              <small>{t.email.sender || 'Sender unavailable'}</small>
            </td>
            <td>
              <Badge status={t.status} />
            </td>
            <td>{t.attempts}</td>
            <td>{date(t.updatedAt, true)}</td>
            <td>{t.errors[0]?.reason || '—'}</td>
            <td>
              <div className="flex gap-1">
                {t.email.applicationId && (
                  <Button variant="outline" size="sm" onClick={() => open(t.email.applicationId!)}>
                    View
                  </Button>
                )}
                {t.email.retryable && (
                  <Button asChild size="icon" variant="ghost">
                    <a href={base + 'emails/' + t.email.id + '?raw=1'} title="Download original email">
                      <Download />
                    </a>
                  </Button>
                )}
                {t.email.retryable && ['Failed', 'Partial'].includes(t.status) && (
                  <Button variant="outline" size="sm" onClick={() => retry(t.id)}>
                    <RotateCcw />
                    Retry
                  </Button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function csv(rows: Person[]) {
  const values = [
    [
      'Name',
      'Email',
      'Role',
      'Education',
      'College',
      'Pass-out year',
      'Skills',
      'Matched skills',
      'Experience',
      'Received (UTC)',
      'Status',
      'Processing status',
    ],
    ...rows.map((a) => [
      a.candidate.name,
      a.candidate.email,
      a.role,
      a.candidate.education,
      a.candidate.college,
      a.candidate.passoutYear,
      a.candidate.skillList.join(', '),
      a.matched?.join(', '),
      a.candidate.duration,
      date(a.receivedAt),
      a.stage,
      a.status,
    ]),
  ]
  const text = values
    .map((r) =>
      r.map((x) => '"' + (x || '').replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""') + '"').join(','),
    )
    .join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  link.download = 'applications.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
const defaults = {
  tab: 0,
  q: '',
  page: 1,
  size: 10,
  sort: 'receivedAt',
  dir: 'desc',
  role: '',
  status: '',
  today: false,
}
export default function Page() {
  if (process.env.NEXT_PUBLIC_INTAKE_READY === '0')
    return (
      <main className="login">
        <div className="bg-white p-8 rounded-xl shadow-sm">
          <Logo />
          <h1>Recruitment dashboard</h1>
          <p>Sign-in is unavailable while the server is being configured.</p>
        </div>
      </main>
    )
  return <Dashboard />
}

function Dashboard() {
  const [session, auth] = useState<boolean | null>(null)
  const [sync, setSync] = useState<Sync>()
  const [stats, setStats] = useState<Stats>()
  const [live, setLive] = useState(false)
  const [error, setError] = useState('')
  const [version, bump] = useState(0)
  const refresh = useCallback(() => bump((n) => n + 1), [])
  const [f, set] = useState(defaults)
  const [result, setRows] = useState<{ items: (Task | Person)[]; total: number; tab: number }>()
  const [profile, open] = useState('')
  const [menu, toggle] = useState(false)
  const [compact, collapse] = useState(false)
  const [exporting, download] = useState(false)
  const jobs = f.tab === 2
  const change = (diff: Partial<typeof defaults>) => set((prev) => ({ ...prev, page: 1, ...diff }))
  const go = (tab: number, status = '', today = false) => {
    set({ ...defaults, tab, status, today })
    toggle(false)
  }
  const query = useMemo(() => {
    const p = new URLSearchParams({ page: String(f.page), size: String(f.size), q: f.q })
    if (f.tab === 1) p.set('status', 'Partial')
    if (f.status) p.set(jobs ? 'status' : 'stage', f.status)
    if (!jobs) {
      p.set('sort', f.sort)
      p.set('dir', f.dir)
      if (f.role) p.set('role', f.role)
      if (f.today) p.set('today', '1')
    }
    return p.toString()
  }, [f, jobs])
  useEffect(() => {
    function clear() {
      auth(false)
      open('')
      setRows(undefined)
      setStats(undefined)
      setSync(undefined)
    }
    window.addEventListener('signedout', clear)
    api<Sync>('sync/status')
      .then((s) => {
        setSync(s)
        auth(true)
      })
      .catch(() => auth(false))
    return () => window.removeEventListener('signedout', clear)
  }, [])
  useEffect(() => {
    if (!session) return
    const stream = new EventSource(base + 'events')
    stream.onopen = () => setLive(true)
    stream.onerror = () => {
      setLive(false)
      refresh()
    }
    stream.onmessage = refresh
    const t = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      stream.close()
      clearInterval(t)
      window.removeEventListener('focus', refresh)
    }
  }, [session, refresh])
  useEffect(() => {
    if (!session) return
    let active = true
    const timer = setTimeout(
      () =>
        Promise.all([
          api<Sync>('sync/status'),
          api<Stats>('overview'),
          api<{ items: (Task | Person)[]; total: number }>((jobs ? 'jobs?' : 'applications?') + query),
        ])
          .then(([sync, stats, rows]) => {
            if (!active) return
            setSync(sync)
            setStats(stats)
            if (!rows.items.length && f.page > 1)
              set((prev) => ({ ...prev, page: Math.max(1, Math.ceil(rows.total / prev.size)) }))
            setRows({ ...rows, tab: f.tab })
            setError('')
          })
          .catch((e) => {
            if (active) setError(err(e))
          }),
      140,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, jobs, version, session, f.tab, f.page])
  async function action(path: string) {
    try {
      await api(path, 'POST')
      refresh()
    } catch (e) {
      setError(err(e))
    }
  }
  const updateStatus: UpdateStatus = async (id, stage) => {
    try {
      await api('applications/' + id, 'PATCH', { stage })
      setRows((rows) =>
        !rows || rows.tab === 2
          ? rows
          : { ...rows, items: rows.items.map((r) => (r.id === id ? { ...r, stage } : r)) },
      )
      refresh()
    } catch (e) {
      setError('Could not update status. ' + err(e))
    }
  }
  if (session === null)
    return (
      <main className="login">
        <Logo />
      </main>
    )
  if (!session)
    return (
      <Login
        done={() => {
          setError('')
          auth(true)
        }}
      />
    )
  const total = result?.total || 0,
    pages = Math.max(1, Math.ceil(total / f.size))
  const counts = stats?.counts || {}
  const metrics = [
    { title: 'Total applications', value: stats?.total, icon: Users, click: () => go(0) },
    { title: 'Received today', value: stats?.today, icon: CalendarDays, click: () => go(0, '', true) },
    {
      title: 'Processed emails',
      value: counts.Processed,
      icon: CheckCircle2,
      click: () => go(2, 'Processed'),
    },
    { title: 'Needs review', value: stats?.review, icon: Clock3, click: () => go(1) },
    {
      title: 'Failed extractions',
      value: counts.Failed,
      icon: CircleAlert,
      click: () => go(2, 'Failed'),
    },
  ]
  const online = sync && sync.mode !== 'Offline'
  return (
    <div className={'workspace ' + (compact ? 'compact ' : '') + (menu ? 'menu' : '')}>
      {menu && <button className="scrim" aria-label="Close menu" onClick={() => toggle(false)} />}
      <aside>
        <Logo />
        <small className="navlabel">Workspace</small>
        <nav>
          {[Inbox, FileWarning, Activity].map((Icon, i) => (
            <button key={i} className={f.tab === i ? 'active' : ''} onClick={() => go(i)}>
              <Icon />
              {nav[i]}
              {i === 1 && !!stats?.review && <span>{stats.review}</span>}
            </button>
          ))}
        </nav>
        <section className="health">
          <h4>
            <Mail size={17} />
            Mailbox
          </h4>
          <p>
            <i className={online ? 'green' : 'red'} />
            {online ? (sync.local ? 'Local inbox' : 'Connected · ' + sync.mode) : 'Offline'}
          </p>
          <small>{sync?.local ? 'Synthetic data' : sync?.folder}</small>
          <small>
            {sync?.lastSync
              ? 'Last sync · ' +
                new Date(sync.lastSync).toLocaleTimeString('en-US', {
                  hour: 'numeric',
                  minute: '2-digit',
                })
              : 'Awaiting sync'}
          </small>
        </section>
        <div className="account">
          <span className="avatar">SA</span>
          <div>
            <strong>Super Admin</strong>
            <small>{sync?.admin}</small>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            onClick={async () => {
              await action('logout')
              window.dispatchEvent(new Event('signedout'))
            }}
          >
            <LogOut />
          </Button>
        </div>
      </aside>
      <div className="main">
        <header className="bar">
          <Button
            variant="ghost"
            size="icon"
            className="desktop"
            aria-label="Toggle navigation"
            onClick={() => collapse(!compact)}
          >
            <PanelLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="mobile"
            aria-label="Menu"
            onClick={() => toggle(true)}
          >
            <Menu />
          </Button>
          <span className="crumb">
            <Layers3 size={16} /> Recruitment <ChevronRight size={14} />
          </span>
          <b>{nav[f.tab]}</b>
          <span className="grow" />
          <span className="live">
            <i className={live ? 'green' : 'red'} />
            {live ? 'Live' : 'Reconnecting'}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => action('sync/trigger')}
            disabled={sync?.requested}
          >
            <RefreshCw className={sync?.requested ? 'animate-spin' : ''} />
            {sync?.requested ? 'Syncing…' : 'Sync now'}
          </Button>
        </header>
        <main className="content">
          <div className="heading">
            <div>
              <h1>{nav[f.tab]}</h1>
              <p>
                {
                  [
                    'Manage applicant profiles from your recruitment inbox.',
                    'Check missing details, conflicting fields and repeat applications.',
                    'Track extraction jobs and retry messages that need attention.',
                  ][f.tab]
                }
              </p>
            </div>
            {!jobs && (
              <Button
                disabled={!total || exporting}
                onClick={async () => {
                  download(true)
                  try {
                    const rows: Person[] = []
                    const p = new URLSearchParams(query)
                    p.set('size', '100')
                    for (let i = 1; i <= Math.ceil(total / 100); i++) {
                      p.set('page', String(i))
                      rows.push(...(await api<{ items: Person[] }>('applications?' + p)).items)
                    }
                    csv(rows)
                  } catch (e) {
                    setError(err(e))
                  } finally {
                    download(false)
                  }
                }}
              >
                <Download />
                {exporting ? 'Exporting…' : 'Export CSV'}
              </Button>
            )}
          </div>
          {(error || sync?.error) && <p role="alert">{error || sync?.error}</p>}
          <div className="metrics">
            {metrics.map(({ title, value, icon: Icon, click }) => (
              <button key={title} onClick={click}>
                <span>
                  <Icon />
                </span>
                <div>
                  {title}
                  <strong>{stats ? value || 0 : '—'}</strong>
                </div>
              </button>
            ))}
          </div>
          {jobs && (
            <div className="mb-5 text-sm flex gap-4 flex-wrap">
              {['Pending', 'Processing', 'Processed', 'Partial', 'Failed'].map((s) => (
                <button key={s} onClick={() => change({ status: s })}>
                  {s} · {counts[s as keyof typeof counts] || 0}
                </button>
              ))}
            </div>
          )}
          <section className="panel">
            <div className="tools">
              <label className="search">
                <Search />
                <input
                  type="search"
                  aria-label="Search"
                  maxLength={120}
                  placeholder={jobs ? 'Search email or sender…' : 'Search name, email, skills…'}
                  value={f.q}
                  onChange={(e) => change({ q: e.target.value })}
                />
              </label>
              <span className="grow" />
              {!jobs && (
                <label className="select">
                  <BriefcaseBusiness />
                  <select
                    aria-label="Position"
                    value={f.role}
                    onChange={(e) =>
                      change({
                        role: e.target.value,
                        sort: e.target.value ? 'match' : 'receivedAt',
                        dir: 'desc',
                      })
                    }
                  >
                    <option value="">All positions</option>
                    {stats?.roles.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              {f.tab !== 1 && (
                <label className="select">
                  <SlidersHorizontal />
                  <select
                    aria-label="Status"
                    value={f.status}
                    onChange={(e) => change({ status: e.target.value })}
                  >
                    <option value="">All statuses</option>
                    {(jobs
                      ? ['Pending', 'Processing', 'Processed', 'Partial', 'Failed']
                      : applicationStatuses
                    ).map((s) => (
                      <option key={s} value={s}>
                        {label(s)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              {f.today && (
                <Button variant="outline" onClick={() => change({ today: false })}>
                  Today
                  <X />
                </Button>
              )}
            </div>
            {!jobs && (
              <label className="phone-sort">
                Sort by{' '}
                <select value={f.sort} onChange={(e) => change({ sort: e.target.value })}>
                  {!!f.role && <option value="match">Skill matches</option>}
                  {tableCols.map((c) => (
                    <option key={c.id} value={c.id}>
                      {String(c.header)}
                    </option>
                  ))}
                </select>
                <button
                  aria-label="Reverse order"
                  onClick={() => change({ dir: f.dir === 'desc' ? 'asc' : 'desc' })}
                >
                  {f.dir === 'asc' ? <ArrowUp /> : <ArrowDown />}
                </button>
              </label>
            )}
            <div className="tablewrap">
              {result?.tab !== f.tab ? (
                <p>Loading…</p>
              ) : !result.items.length ? (
                <div className="empty">
                  <Inbox />
                  <h3>No {jobs ? 'messages' : 'applications'} found</h3>
                  <Button variant="outline" onClick={() => go(0)}>
                    All applications
                  </Button>
                </div>
              ) : jobs ? (
                <Tasks
                  items={result.items as Task[]}
                  open={open}
                  retry={(id) => action('jobs/' + id + '/retry')}
                />
              ) : (
                <Applications
                  items={result.items as Person[]}
                  open={open}
                  updateStatus={updateStatus}
                  sort={f.sort}
                  dir={f.dir}
                  order={(sort) =>
                    change({ sort, dir: f.sort === sort && f.dir === 'asc' ? 'desc' : 'asc' })
                  }
                />
              )}
            </div>
            <footer>
              <span>
                Showing {total ? (f.page - 1) * f.size + 1 : 0}–{Math.min(f.page * f.size, total)} of{' '}
                {total}
              </span>
              <span className="grow" />
              <select
                aria-label="Rows per page"
                value={f.size}
                onChange={(e) => change({ size: +e.target.value })}
              >
                {[10, 25, 50].map((n) => (
                  <option key={n} value={n}>
                    {n} rows
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous"
                disabled={f.page <= 1}
                onClick={() => change({ page: f.page - 1 })}
              >
                <ChevronLeft />
              </Button>
              {f.page} / {pages}
              <Button
                variant="outline"
                size="icon"
                aria-label="Next"
                disabled={f.page >= pages}
                onClick={() => change({ page: f.page + 1 })}
              >
                <ChevronRight />
              </Button>
            </footer>
          </section>
        </main>
      </div>
      {profile && (
        <Profile
          key={profile}
          id={profile}
          version={version}
          close={() => open('')}
          open={open}
          refresh={refresh}
        />
      )}
    </div>
  )
}
