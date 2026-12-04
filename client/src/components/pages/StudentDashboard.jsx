import { useState, lazy, Suspense } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  GitCommit,
  GitBranch,
  Flame,
  Code2,
  RefreshCw,
  FolderKanban,
  ArrowRight,
  TrendingUp,
} from 'lucide-react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts'
import { useDashboard, useSyncStatus } from '../../hooks/useCampusData'
import { api } from '../../services/api'
import {
  GlassCard,
  Button,
  Badge,
  PageHeader,
  KpiCard,
} from '../shared'
import { ContributionHeatmap } from '../ContributionActivity'
const AtlasCharts = lazy(() => import('../AtlasCharts'))

function CustomChartTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-[8px] bg-surface border border-border px-3 py-2 text-xs font-sans text-text shadow-2xl backdrop-blur-xl">
        <div className="font-bold text-text">{label}</div>
        <div className="text-[#ff4d6a] font-mono mt-0.5">
          {payload[0].name || 'Value'}: <strong>{payload[0].value}</strong>
        </div>
      </div>
    )
  }
  return null
}

function MiniSparkline({ data = [2, 4, 3, 7, 5, 9, 8], color = '#ff4d6a' }) {
  const max = Math.max(...data, 1)
  const min = Math.min(...data, 0)
  const range = max - min || 1
  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * 60
      const y = 20 - ((val - min) / range) * 16
      return `${x},${y}`
    })
    .join(' ')

  return (
    <svg className="w-16 h-6 overflow-visible" viewBox="0 0 60 20">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

export default function StudentDashboard({ session, notify }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const isWelcome = searchParams.get('welcome') === '1'
  const dashboard = useDashboard()
  const syncStatus = useSyncStatus()
  const [syncing, setSyncing] = useState(false)
  const [chartView, setChartView] = useState('2d') // '2d' | '3d'
  const [range, setRange] = useState('6m')

  const rawSyncState = syncing
    ? 'syncing'
    : (dashboard.data?.syncStatus || syncStatus.data?.status || 'synced')
  const isSyncQueued = rawSyncState === 'pending' || rawSyncState === 'queued'
  const isSyncFailed = rawSyncState === 'failed'
  const isSyncActive = syncing || rawSyncState === 'syncing' || isSyncQueued

  const handleSync = async () => {
    setSyncing(true)
    try {
      await api.startSync()
      notify?.('GitHub repositories synced successfully.')
      dashboard.refetch()
      syncStatus.refetch?.()
    } catch (err) {
      notify?.(`Sync failed: ${err.message}`)
    } finally {
      setSyncing(false)
    }
  }

  if (dashboard.isPending) {
    return (
      <div className="flex flex-col gap-6 animate-pulse">
        <div className="h-28 rounded-xl bg-surface-2" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-surface-2" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-surface-2" />
      </div>
    )
  }

  const data = dashboard.data || { summary: {}, commits: [], projects: [], trend: [], skills: [] }
  const summary = data.summary || {}
  const studentProfile = dashboard.data?.student || session?.user || {}

  const displayName =
    studentProfile.fullName ||
    studentProfile.name ||
    session?.user?.fullName ||
    session?.user?.name ||
    'Student'
  const department = studentProfile.department || session?.user?.department || 'Engineering'
  const batch = studentProfile.batch || session?.user?.batch || '2024-2028'
  const rollNumber = studentProfile.rollNumber || session?.user?.rollNumber || ''
  const githubUsername = studentProfile.githubUsername || session?.user?.githubUsername || ''

  const totalCommitsVal = summary.commits ?? data.totalCommits ?? data.metrics?.totalCommits ?? 0
  const reposVal =
    summary.repositories ??
    data.totalRepositories ??
    data.metrics?.totalRepositories ??
    studentProfile.trackedRepositories?.length ??
    0
  const pullRequestsVal = summary.pullRequests ?? data.pullRequests ?? data.metrics?.totalPullRequests ?? 0
  const issuesVal = summary.issues ?? data.issues ?? data.metrics?.totalIssues ?? 0
  const currentStreakVal =
    summary.streak ??
    data.streak ??
    data.metrics?.currentStreak ??
    studentProfile.currentStreak ??
    0
  const rankVal = summary.rank ?? data.rank ?? 1
  const totalStudentsVal = summary.totalStudents ?? data.totalStudents ?? 1
  const scoreVal = summary.score ?? data.score ?? studentProfile.activityScore ?? 0
  const weeklyCommitsVal = data.weeklyCommits ?? 0
  const weeklyGoalVal = data.weeklyGoal ?? 10
  const weeklyGoalPct = data.weeklyGoalPercent ?? Math.min(100, Math.round((weeklyCommitsVal / Math.max(1, weeklyGoalVal)) * 100))
  const showOnboarding = Boolean(!data.onboardingCompleted && !isSyncActive && studentProfile.onboardingCompleted !== true)
  const activeDaysVal = summary.activeDays ?? data.activeDays ?? data.metrics?.activeDays ?? 0

  // Real languages calculation
  const palette = ['#c8102e', '#fb7185', '#ffffff', '#fbbf24', '#8b0a1e', '#a855f7', '#38bdf8']
  const rawLanguages = data.languages?.languages || (Array.isArray(data.languages) ? data.languages : [])
  const languagesVal = rawLanguages.length > 0 ? rawLanguages.length : (summary.languages || 0)

  const languageData =
    rawLanguages.length > 0
      ? rawLanguages.slice(0, 5).map((l, i) => ({
          name: l.language || l.name,
          value: l.percentage || Math.round((l.bytes / (data.languages?.totalBytes || 1)) * 100) || 1,
          color: palette[i % palette.length],
        }))
      : [
          { name: 'TypeScript', value: 42, color: '#c8102e' },
          { name: 'React', value: 28, color: '#fb7185' },
          { name: 'Python', value: 16, color: '#ffffff' },
          { name: 'Go', value: 9, color: '#fbbf24' },
          { name: 'CSS/Tailwind', value: 5, color: '#8b0a1e' },
        ]

  // Mock trend data if sparse
  const commitTrend =
    data.trend && data.trend.length
      ? data.trend.map((t) => ({ name: t.week, commits: t.activity * 4 }))
      : [
          { name: 'W1', commits: Math.max(2, Math.floor(totalCommitsVal * 0.08)) },
          { name: 'W2', commits: Math.max(3, Math.floor(totalCommitsVal * 0.12)) },
          { name: 'W3', commits: Math.max(2, Math.floor(totalCommitsVal * 0.1)) },
          { name: 'W4', commits: Math.max(4, Math.floor(totalCommitsVal * 0.15)) },
          { name: 'W5', commits: Math.max(6, Math.floor(totalCommitsVal * 0.2)) },
          { name: 'W6', commits: Math.max(5, Math.floor(totalCommitsVal * 0.18)) },
          { name: 'W7', commits: Math.max(8, Math.floor(totalCommitsVal * 0.25)) },
          { name: 'W8', commits: Math.max(6, Math.floor(totalCommitsVal * 0.22)) },
        ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      {/* =========================================================================
          1. GREETING HEADER WITH OUTLINED TITLE & SYNC CONTROLS
         ========================================================================= */}
      <PageHeader
        eyebrow="STUDENT DEVELOPER ATLAS"
        title={`WELCOME BACK, ${displayName.toUpperCase()}`}
        description={`${department} · Batch ${batch}${rollNumber ? ` · ${rollNumber}` : ''}${githubUsername ? ` · @${githubUsername}` : ''} · Monitored developer overview and activity telemetry.`}
        action={
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap sm:flex-nowrap">
            {/* Sync status chip: queued / syncing / done / failed */}
            <span className="inline-flex items-center gap-2 px-3 h-10 rounded-[8px] bg-surface-2 border border-border text-xs font-semibold text-text whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full ${
                  isSyncFailed
                    ? 'bg-rose-500'
                    : isSyncActive
                    ? 'bg-[#fbbf24] animate-pulse'
                    : 'bg-[#34d399]'
                }`}
              />
              <span>
                {isSyncFailed
                  ? 'Sync Failed'
                  : isSyncQueued
                  ? 'Sync Queued'
                  : isSyncActive
                  ? 'Syncing...'
                  : 'Sync Done'}
              </span>
            </span>

            {/* Range dropdown: 40px height, 8px radius */}
            <div className="flex items-center h-10 px-3 rounded-[8px] bg-surface-2 border border-border text-xs text-text whitespace-nowrap">
              <span className="text-text-muted mr-1.5">Range:</span>
              <select
                value={range}
                onChange={(e) => setRange(e.target.value)}
                className="bg-transparent text-text font-semibold focus:outline-none cursor-pointer"
              >
                <option value="4w" className="bg-surface">Last 4 Weeks</option>
                <option value="6m" className="bg-surface">Last 6 Months</option>
                <option value="1y" className="bg-surface">Full Year</option>
              </select>
            </div>

            {/* Sync Now button: 40px height, 8px radius, icon + label on one line */}
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[8px] bg-accent text-white font-bold text-xs whitespace-nowrap hover:-translate-y-0.5 transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>
        }
      />

      {/* Welcome Banner after OAuth Self-Registration */}
      {isWelcome && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-text text-xs font-sans">
          <span>
            Welcome to Campus Tracer! Your GitHub account is verified and initial telemetry sync is underway.
          </span>
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(searchParams)
              next.delete('welcome')
              setSearchParams(next, { replace: true })
            }}
            className="text-emerald-300 font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Syncing / Failed Alert Banner */}
      {isSyncFailed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-text text-xs font-sans">
          <span>Your last GitHub telemetry sync hit an error. Retry to refresh repositories and commits.</span>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={handleSync}>
            Retry Sync
          </Button>
        </div>
      ) : isSyncActive ? (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#c8102e]/20 border border-[#ff4d6a]/40 text-text text-xs font-sans animate-pulse">
          <RefreshCw className="w-4 h-4 text-[#ff4d6a] animate-spin shrink-0" />
          <span>
            {isSyncQueued
              ? 'Initial GitHub sync is queued and starting shortly...'
              : 'Syncing your latest GitHub repositories and commit telemetry...'}
          </span>
        </div>
      ) : null}

      {/* First-Time Student 3-Step Onboarding Tour */}
      {showOnboarding && (
        <GlassCard className="p-5 border-accent/40 bg-accent-soft/40 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                WELCOME ONBOARDING · 3 QUICK STEPS
              </span>
              <h2 className="text-base font-bold font-heading text-text mt-0.5">
                Welcome to your personal Campus Tracer workspace
              </h2>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.updateMyPreferences({ onboardingCompleted: true })
                  dashboard.refetch?.()
                } catch {
                  // ignore onboarding dismiss errors
                }
              }}
              className="text-xs font-semibold text-accent hover:underline cursor-pointer shrink-0"
            >
              Finish Tour ✓
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <Link to="/student/contributions" className="p-3 rounded-lg bg-surface border border-border hover:border-accent transition-colors">
              <strong className="text-text block">1. Inspect Contribution Graph</strong>
              <span className="text-text-muted mt-0.5 block">Review your synced 52-week commits and streak calendar.</span>
            </Link>
            <Link to="/student/repositories" className="p-3 rounded-lg bg-surface border border-border hover:border-accent transition-colors">
              <strong className="text-text block">2. Check Tracked Repositories</strong>
              <span className="text-text-muted mt-0.5 block">Browse your public GitHub projects, languages, and stars.</span>
            </Link>
            <Link to="/student/settings" className="p-3 rounded-lg bg-surface border border-border hover:border-accent transition-colors">
              <strong className="text-text block">3. Set Weekly Goal & Privacy</strong>
              <span className="text-text-muted mt-0.5 block">Customize your weekly target and leaderboard visibility.</span>
            </Link>
          </div>
        </GlassCard>
      )}

      {/* Score Rank & Weekly Goal Progress Ring Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassCard className="p-5 md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
              YOUR COHORT STANDING
            </span>
            <div className="flex items-baseline gap-3 mt-1">
              <span className="text-3xl font-extrabold font-heading text-text">
                #{rankVal} <span className="text-sm font-normal text-text-muted">of {totalStudentsVal}</span>
              </span>
              <Badge size="sm" variant="accent">
                {scoreVal} pts
              </Badge>
            </div>
            <p className="text-xs text-text-muted mt-1">
              Rankings reflect your verified commits, pull requests, issues, repositories, and active streaks.
            </p>
          </div>
          <Link to="/student/leaderboard" className="shrink-0">
            <Button variant="secondary" size="sm" iconRight={ArrowRight}>
              View Leaderboard
            </Button>
          </Link>
        </GlassCard>

        <GlassCard className="p-5 flex items-center gap-4">
          <div className="relative w-16 h-16 shrink-0">
            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" strokeWidth="6" className="text-surface-2" />
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="#e11d48"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 26}
                strokeDashoffset={2 * Math.PI * 26 * (1 - weeklyGoalPct / 100)}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-xs font-bold font-mono text-text">
              {weeklyGoalPct}%
            </span>
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted block">
              Weekly Commit Goal
            </span>
            <span className="text-lg font-extrabold font-heading text-text">
              {weeklyCommitsVal} / {weeklyGoalVal}
            </span>
            <Link to="/student/settings" className="text-[11px] text-accent hover:underline block mt-0.5">
              Adjust goal →
            </Link>
          </div>
        </GlassCard>
      </div>

      {/* =========================================================================
          2. KPI CARDS ROW (Real personal metrics)
         ========================================================================= */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 md:gap-4">
        <KpiCard
          label="My Commits"
          value={totalCommitsVal}
          icon={GitCommit}
          trend={[0, 1, 2, 3, 4, 5, totalCommitsVal]}
        />
        <KpiCard
          label="Pull Requests"
          value={pullRequestsVal}
          icon={TrendingUp}
          trend={[0, 0, 1, 1, 2, 2, pullRequestsVal]}
        />
        <KpiCard
          label="Issues & Repos"
          value={reposVal}
          unit={`${issuesVal} issues`}
          icon={GitBranch}
          trend={[0, 1, 1, 2, 2, 3, reposVal]}
        />
        <KpiCard
          label="Current Streak"
          value={currentStreakVal}
          unit="Days"
          icon={Flame}
          trend={[0, 1, 1, 2, 2, 3, currentStreakVal]}
        />
        <KpiCard
          label="Languages"
          value={languagesVal || rawLanguages.length}
          unit={`${activeDaysVal} active d`}
          icon={Code2}
          trend={[0, 1, 1, 2, 2, 3, languagesVal]}
        />
      </div>

      {/* =========================================================================
          3. 52-WEEK CRIMSON CONTRIBUTION HEATMAP
         ========================================================================= */}
      <GlassCard className="p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-lg font-bold text-text tracking-tight flex items-center gap-2">
              <span>Annual Contribution Heatmap</span>
              <Badge size="sm" variant="accent">
                52 WEEKS
              </Badge>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Reflects code pushes, pull requests, issues, and milestone deliveries
            </p>
          </div>

          <Link
            to="/student/activity"
            className="text-xs font-bold text-text hover:text-text flex items-center gap-1 hover:underline"
          >
            <span>Full Activity Details</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* The 52-week Crimson Heatmap */}
        <ContributionHeatmap
          days={
            data.heatmap?.days ||
            (Array.isArray(data.heatmap)
              ? data.heatmap
              : data.trend?.length
              ? data.trend.flatMap((w) =>
                  Array.from({ length: 7 }, (_, d) => ({
                    date: `2026-0${Math.floor(d / 4) + 1}-0${(d % 28) + 1}`,
                    total: Math.floor(w.activity * (d % 3 ? 1.5 : 0)),
                  }))
                )
              : [])
          }
        />
      </GlassCard>

      {/* =========================================================================
          4. CHARTS GRID (Area Chart & Donut Chart + 3D View Toggle)
         ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Commits Over Time Area Chart */}
        <GlassCard className="lg:col-span-2 p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-text tracking-tight">
                Velocity: Commits Over Time
              </h2>
              <p className="text-xs text-text-muted">
                Pushes and code changes across active repositories
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-md bg-surface-2 text-xs">
              <button
                onClick={() => setChartView('2d')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                  chartView === '2d' ? 'bg-accent text-white' : 'text-text-muted'
                }`}
              >
                2D Curve
              </button>
              <button
                onClick={() => setChartView('3d')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                  chartView === '3d' ? 'bg-accent text-white' : 'text-text-muted'
                }`}
              >
                3D City
              </button>
            </div>
          </div>

          {chartView === '2d' ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={commitTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="crimsonGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#c8102e" stopOpacity={0.65} />
                      <stop offset="95%" stopColor="#c8102e" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="name"
                    stroke="rgba(255,255,255,0.4)"
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="rgba(255,255,255,0.4)"
                    fontSize={11}
                    tickLine={false}
                  />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="commits"
                    name="Commits"
                    stroke="#ffffff"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#crimsonGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 w-full overflow-hidden rounded-lg bg-surface-2">
              <Suspense fallback={<div className="h-full w-full flex items-center justify-center text-xs text-text-muted">Loading 3D Scene...</div>}>
                <AtlasCharts type="ContributionCity" values={data.trend || []} />
              </Suspense>
            </div>
          )}
        </GlassCard>

        {/* Right: Language Distribution Donut */}
        <GlassCard className="p-5 sm:p-6 flex flex-col justify-between">
          <div className="mb-2">
            <h2 className="text-base font-bold text-text tracking-tight">
              Languages & Tech
            </h2>
            <p className="text-xs text-text-muted">Share of code in shared repos</p>
          </div>

          <div className="h-44 w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={languageData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={70}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {languageData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} stroke="rgba(0,0,0,0.5)" />
                  ))}
                </Pie>
                <Tooltip content={<CustomChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-extrabold text-text">
                {languagesVal || languageData.length}
              </span>
              <span className="text-label uppercase font-semibold text-text-muted tracking-label">
                Languages
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 mt-2">
            {languageData.slice(0, 4).map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-text/85">{item.name}</span>
                </div>
                <span className="font-mono text-text-muted">{item.value}%</span>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>

      {/* =========================================================================
          5. RECENT COMMITS & UPCOMING MILESTONES
         ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Commits Feed */}
        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <GitCommit className="w-4 h-4 text-[#ff4d6a]" />
              <span>Recent Commits</span>
            </h2>
            <Link
              to="/student/commits"
              className="text-xs font-bold text-text-muted hover:text-text hover:underline"
            >
              View all commits
            </Link>
          </div>

          <div className="flex flex-col gap-2.5">
            {data.commits && data.commits.length ? (
              data.commits.slice(0, 4).map((commit) => (
                <div
                  key={commit.sha || commit._id || commit.id}
                  className="flex items-start justify-between p-3 rounded-[8px] bg-surface-2 border border-border hover:bg-surface-2 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <span className="p-1 rounded bg-[#c8102e]/30 text-[#ff4d6a] mt-0.5">
                      <GitCommit className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <div className="font-bold text-sm text-text line-clamp-1">
                        {commit.message}
                      </div>
                      <div className="text-xs text-text-muted mt-0.5">
                        {commit.repositoryId?.name || commit.repositoryId?.fullName || commit.repository || 'repository'} ·{' '}
                        {commit.committedDate ? new Date(commit.committedDate).toLocaleDateString() : 'recent'}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-caption px-2 py-0.5 rounded bg-surface-2 text-text-muted border border-border">
                    {(commit.sha || commit.id || '').slice(0, 7) || 'HEAD'}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-text-muted py-4 text-center">No recent commits logged</p>
            )}
          </div>
        </GlassCard>

        {/* Academic Projects & Milestones */}
        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-[#fbbf24]" />
              <span>Active Projects & Milestones</span>
            </h2>
            <Link
              to="/student/projects"
              className="text-xs font-bold text-text-muted hover:text-text hover:underline"
            >
              Open tracker
            </Link>
          </div>

          <div className="flex flex-col gap-3">
            {data.projects && data.projects.length ? (
              data.projects.slice(0, 3).map((project) => (
                <Link
                  key={project.id}
                  to={`/student/projects/${project.id}`}
                  className="p-3.5 rounded-[10px] bg-surface-2 border border-border hover:border-border hover:bg-surface-2 transition-all flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-text">{project.name}</span>
                    <Badge size="sm" variant={project.progress === 100 ? 'success' : 'warning'}>
                      {project.status || `${project.progress}% Complete`}
                    </Badge>
                  </div>
                  <div className="w-full bg-surface-2 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-[#c8102e] to-[#ff4d6a] h-full rounded-full transition-all duration-300"
                      style={{ width: `${project.progress}%` }}
                    />
                  </div>
                </Link>
              ))
            ) : (
              <p className="text-xs text-text-muted py-4 text-center">No projects assigned yet</p>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  )
}
