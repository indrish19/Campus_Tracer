import React, { useState } from 'react'
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom'
import {
  GitBranch,
  Star,
  GitFork,
  Search,
  Filter,
  ArrowLeft,
  ArrowRight,
  GitCommit,
  Calendar,
  ShieldCheck,
  Check,
  Bell,
  CheckCircle2,
  Download,
  Users,
  Settings,
  CircleHelp,
  AlertCircle,
  Eye,
  ExternalLink,
} from 'lucide-react'
import {
  OutlinedTitle,
  GlassCard,
  Button,
  Badge,
  PageHeader,
  Toggle,
} from '../shared'
import { Input, Select } from '../shared/Input'
import { MiniContributionHeatmap } from '../ContributionActivity'
import {
  useRepositories,
  useStudents,
  useNotifications,
  useDashboard,
  useAudit,
  usePrivacy,
} from '../../hooks/useCampusData'
import { api } from '../../services/api'
import DedicatedCommitsPage from './CommitsPage'

/**
 * =========================================================================
 * 4. REPOSITORIES: Filter Chips, Glass Card Grid with Stars & Forks
 * =========================================================================
 */
export function RepositoriesPage({ notify }) {
  const repositoriesQuery = useRepositories({ page: 1, limit: 30 })
  const [search, setSearch] = useState('')
  const [languageFilter, setLanguageFilter] = useState('All')
  const [sortFilter, setSortFilter] = useState('pushed')

  const languageColors = {
    JavaScript: 'bg-[#fbbf24]',
    TypeScript: 'bg-[#3b82f6]',
    Python: 'bg-[#34d399]',
    HTML: 'bg-[#fb7185]',
    Go: 'bg-[#00add8]',
    CSS: 'bg-[#a855f7]',
  }

  if (repositoriesQuery.isPending) {
    return (
      <div className="flex flex-col gap-6 animate-pulse">
        <div className="h-20 rounded-xl bg-surface-2" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-surface-2" />
          ))}
        </div>
      </div>
    )
  }

  const items = repositoriesQuery.data?.items || []

  // Filter & Search logic
  const filteredItems = items
    .filter((repo) => {
      const matchSearch =
        repo.name.toLowerCase().includes(search.toLowerCase()) ||
        (repo.description && repo.description.toLowerCase().includes(search.toLowerCase()))
      const matchLang =
        languageFilter === 'All' || repo.language?.toLowerCase() === languageFilter.toLowerCase()
      return matchSearch && matchLang
    })
    .sort((a, b) => {
      if (sortFilter === 'stars') return (b.stars || 0) - (a.stars || 0)
      if (sortFilter === 'name') return a.name.localeCompare(b.name)
      return new Date(b.pushedAt || 0) - new Date(a.pushedAt || 0)
    })

  const languages = ['All', 'TypeScript', 'JavaScript', 'Python', 'HTML']

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="CODEBASES"
        title="Repositories"
        description="Select repositories to include in your campus telemetry and developer profile. Private repos remain unindexed."
      />

      {/* Filter and Search Controls */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search repositories…"
            className="w-full bg-surface-2 border border-border rounded-[8px] pl-10 pr-4 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-white"
          />
        </div>

        {/* Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] uppercase tracking-wider text-text-muted font-bold shrink-0">
            Language:
          </span>
          {languages.map((lang) => (
            <button
              key={lang}
              onClick={() => setLanguageFilter(lang)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                languageFilter === lang
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-surface-2 text-text border border-border hover:border-border/80'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      {/* Repository Card Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredItems.map((repo) => {
          const dotColor = languageColors[repo.language] || 'bg-accent'
          return (
            <GlassCard
              key={repo.id}
              hoverable
              className="p-5 flex flex-col justify-between gap-4 group"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <Link
                    to={`/student/repositories/${repo.id}`}
                    className="font-semibold text-lg text-text hover:text-[#ff4d6a] transition-colors line-clamp-1"
                  >
                    {repo.name}
                  </Link>
                  <Badge size="sm" variant={repo.visibility === 'public' ? 'neutral' : 'accent'}>
                    {repo.visibility || 'public'}
                  </Badge>
                </div>

                <p className="text-sm font-normal text-text/[0.78] line-clamp-2 leading-[1.6] mb-4">
                  {repo.description || 'No description provided for this campus repository.'}
                </p>
              </div>

              <div>
                {/* Stats & Language Row with Integrated Toggle */}
                <div className="flex items-center justify-between text-xs text-text-muted pt-3 border-t border-border">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1.5 font-medium text-text">
                      <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                      <span>{repo.language || 'Code'}</span>
                    </span>

                    <span className="flex items-center gap-1 font-mono text-[11px] text-text-muted">
                      <Star className="w-3.5 h-3.5 text-[#fbbf24]" />
                      <span>{repo.stars || 0}</span>
                    </span>

                    <span className="flex items-center gap-1 font-mono text-[11px] text-text-muted">
                      <GitFork className="w-3.5 h-3.5" />
                      <span>{repo.forks || 0}</span>
                    </span>
                  </div>

                  {/* Standardized 44x24px Toggle Switch with Aria Label */}
                  <Toggle
                    checked={repo.selected}
                    ariaLabel={`Include ${repo.name} in telemetry`}
                    onChange={async (checked) => {
                      const res = await api.updateRepositorySelection(repo.id, checked)
                      notify?.(res.message || 'Tracking updated.')
                      repositoriesQuery.refetch()
                    }}
                  />
                </div>
              </div>
            </GlassCard>
          )
        })}

        {filteredItems.length === 0 && (
          <div className="col-span-full py-16 text-center text-text-muted text-sm">
            No repositories matched your search query.
          </div>
        )}
      </div>
    </div>
  )
}

export function RepositoryDetail() {
  const { id } = useParams()
  const repositories = useRepositories()

  const repo = repositories.data?.items?.find((r) => r.id === id) || {
    name: 'campus-connect',
    description: 'Central computer science student engagement and developer portal.',
    language: 'TypeScript',
    visibility: 'public',
    health: 96,
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="REPOSITORY DETAILS"
        title={repo.name}
        description={repo.description}
        action={
          <Link to="/student/repositories">
            <Button variant="secondary" size="sm" icon={ArrowLeft}>
              Back to Repositories
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <GlassCard className="p-6 text-center">
          <span className="text-xs uppercase font-bold text-text-muted">Primary Language</span>
          <div className="text-2xl font-bold text-text my-2">{repo.language}</div>
          <Badge variant="success">PRODUCTION READY</Badge>
        </GlassCard>

        <GlassCard className="p-6 text-center">
          <span className="text-xs uppercase font-bold text-text-muted">Repository Health</span>
          <div className="text-4xl font-extrabold text-[#34d399] my-2 tabular-nums">
            {repo.health || 95}%
          </div>
          <span className="text-xs text-text-muted">Clean linting & build pass rate</span>
        </GlassCard>

        <GlassCard className="p-6 text-center">
          <span className="text-xs uppercase font-bold text-text-muted">Visibility Tier</span>
          <div className="text-2xl font-bold text-text my-2 capitalize">{repo.visibility}</div>
          <Badge variant="neutral">CAMPUS VERIFIED</Badge>
        </GlassCard>
      </div>

      <GlassCard className="p-6">
        <h2 className="text-lg font-semibold text-text mb-3">Language Composition</h2>
        <div className="w-full bg-surface-2 rounded-full h-2.5 overflow-hidden flex">
          <div className="bg-[#c8102e] h-full" style={{ width: '65%' }} title="TypeScript 65%" />
          <div className="bg-[#fb7185] h-full" style={{ width: '22%' }} title="React 22%" />
          <div className="bg-[#fbbf24] h-full" style={{ width: '13%' }} title="CSS 13%" />
        </div>
        <div className="flex items-center gap-6 text-xs text-text-muted mt-3">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#c8102e]" /> TypeScript (65%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#fb7185]" /> React (22%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#fbbf24]" /> CSS / Other (13%)
          </span>
        </div>
      </GlassCard>
    </div>
  )
}

/**
 * =========================================================================
 * 5. COMMITS: Timeline-style List with Pagination & Date Range Filter
 * =========================================================================
 */
export function CommitsPage(props) {
  return <DedicatedCommitsPage {...props} />
}

/**
 * =========================================================================
 * 11. STUDENT DIRECTORY & DETAIL
 * =========================================================================
 */
export function DirectoryPage() {
  const [params, setParams] = useSearchParams()
  const students = useStudents({
    q: params.get('q') || '',
    year: params.get('year') || '',
    section: params.get('section') || '',
    page: 1,
    limit: 20,
  })

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="FACULTY VIEW"
        title="Student Directory"
        description="Search and view enrolled student developers across assigned department batches."
      />

      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={params.get('q') || ''}
            onChange={(e) =>
              setParams((current) => {
                const n = new URLSearchParams(current)
                e.target.value ? n.set('q', e.target.value) : n.delete('q')
                return n
              })
            }
            placeholder="Search students by name, roll number, or GitHub..."
            className="w-full bg-surface-2 border border-border rounded-[8px] pl-10 pr-4 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none"
          />
        </div>

        <select
          value={params.get('year') || ''}
          onChange={(e) =>
            setParams((current) => {
              const n = new URLSearchParams(current)
              e.target.value ? n.set('year', e.target.value) : n.delete('year')
              return n
            })
          }
          className="bg-[#2a0309] border border-border text-xs text-text rounded-[8px] px-3 py-2 cursor-pointer"
        >
          <option value="">All Years</option>
          <option value="1">Year 1</option>
          <option value="2">Year 2</option>
          <option value="3">Year 3</option>
          <option value="4">Year 4</option>
        </select>
      </div>

      <GlassCard className="p-0 overflow-hidden">
        <table className="w-full text-left text-sm text-text font-sans">
          <thead className="bg-surface-2 text-[11px] uppercase tracking-wider text-text-muted border-b border-border font-bold">
            <tr>
              <th className="px-6 py-3.5">Student Developer</th>
              <th className="px-6 py-3.5">Batch / Year</th>
              <th className="px-6 py-3.5">Section</th>
              <th className="px-6 py-3.5">Active Days</th>
              <th className="px-6 py-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.08]">
            {students.data?.items?.map((s) => (
              <tr key={s.id} className="hover:bg-surface-2 transition-colors">
                <td className="px-6 py-4">
                  <div className="font-bold text-text">{s.name}</div>
                  <div className="text-xs text-text-muted font-mono">@{s.username || 'student'}</div>
                </td>
                <td className="px-6 py-4 text-text">Year {s.year || 3}</td>
                <td className="px-6 py-4 text-text">Sec {s.section || 'A'}</td>
                <td className="px-6 py-4">
                  <span className="font-bold text-[#34d399]">{s.activityDays || 34} days</span>
                </td>
                <td className="px-6 py-4 text-right">
                  <Link to={`/faculty/students/${s.id}`}>
                    <Button variant="secondary" size="sm">
                      Inspect
                    </Button>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlassCard>
    </div>
  )
}

export function StudentDetail() {
  const { id } = useParams()
  const students = useStudents()
  const student = students.data?.items?.find((s) => s.id === id) || {
    name: 'Aarav Mehta',
    username: 'aaravdev1',
    year: 3,
    section: 'A',
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="STUDENT DOSSIER"
        title={student.name}
        description={`Computer Science & Engineering · Year ${student.year} · Section ${student.section}`}
        action={
          <Link to="/faculty/students">
            <Button variant="secondary" size="sm" icon={ArrowLeft}>
              Back to Directory
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <GlassCard className="p-6 text-center">
          <div className="w-16 h-16 rounded-full bg-[#8b0a1e] border-2 border-border flex items-center justify-center font-bold text-xl text-text mx-auto mb-3 shadow-lg">
            {student.name.slice(0, 2).toUpperCase()}
          </div>
          <h2 className="font-bold text-base text-text">{student.name}</h2>
          <span className="text-xs text-[#ff4d6a] font-mono">@{student.username}</span>
        </GlassCard>

        <GlassCard className="p-6 md:col-span-2">
          <h3 className="font-bold text-sm text-text uppercase tracking-wider mb-3">
            Contribution Telemetry
          </h3>
          <MiniContributionHeatmap studentId={id} />
        </GlassCard>
      </div>
    </div>
  )
}

/**
 * =========================================================================
 * 12. 403 & 404 ERROR PAGES (Signature Outlined Box over CosmicBackground)
 * =========================================================================
 */
export function ForbiddenPage() {
  const navigate = useNavigate()
  const session = JSON.parse(localStorage.getItem('campus-session') || 'null')
  const home = session?.user?.role === 'student' ? '/student/home' : '/admin/dashboard'

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center p-6 text-center select-none font-sans">
      <div className="max-w-md flex flex-col items-center">
        <OutlinedTitle size="xl" className="mb-6">
          403
        </OutlinedTitle>
        <span className="section-eyebrow text-[#fb7185]">ACCESS RESTRICTED</span>
        <h1 className="text-2xl font-bold text-text mb-2">Role Not Authorized</h1>
        <p className="text-sm text-text-muted mb-8 leading-relaxed">
          This portal page is restricted to department coordinators and faculty mentors.
        </p>
        <Button variant="primary" size="md" onClick={() => navigate(home)}>
          Return to Dashboard
        </Button>
      </div>
    </div>
  )
}

export function NotFoundPage() {
  const navigate = useNavigate()

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center p-6 text-center select-none font-sans">
      <div className="max-w-md flex flex-col items-center">
        <OutlinedTitle size="xl" className="mb-6">
          404
        </OutlinedTitle>
        <span className="section-eyebrow text-[#ff4d6a]">PAGE NOT FOUND</span>
        <h1 className="text-2xl font-bold text-text mb-2">Lost in the Cosmos</h1>
        <p className="text-sm text-text-muted mb-8 leading-relaxed">
          The campus atlas page you are trying to reach doesn't exist or has moved.
        </p>
        <Button variant="primary" size="md" onClick={() => navigate('/')}>
          Back to Campus Home
        </Button>
      </div>
    </div>
  )
}
