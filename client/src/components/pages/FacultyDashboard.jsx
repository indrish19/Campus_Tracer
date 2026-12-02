import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Users,
  FolderKanban,
  GitCommit,
  GitPullRequest,
  AlertCircle,
  Trophy,
  Award,
  UserPlus,
  RefreshCw,
  HeartHandshake,
  TrendingUp,
  Download,
  Layers,
  ArrowRight,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts'
import { useAuth } from '../../context/AuthContext'
import { useSession } from '../layout/AppLayout'
import { api } from '../../services/api'
import {
  OutlinedTitle,
  GlassCard,
  Button,
  Badge,
  PageHeader,
  KpiCard,
  ExportMenu,
} from '../shared'

import ScoringFormulaModal from '../dashboard/ScoringFormulaModal'
import RateLimitCard from '../dashboard/RateLimitCard'
import DataSyncCard from '../dashboard/DataSyncCard'
import TopContributorsPodium from '../dashboard/TopContributorsPodium'
import RecentActivityFeed from '../dashboard/RecentActivityFeed'
import TrackedRepoPerformanceTable from '../dashboard/TrackedRepoPerformanceTable'
import CohortRankingsTable from '../dashboard/CohortRankingsTable'

function CustomChartTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-[8px] bg-surface border border-border px-3 py-2 text-xs font-sans text-text shadow-2xl backdrop-blur-xl">
        <div className="font-bold text-text">{label}</div>
        {payload.map((entry, idx) => (
          <div key={idx} className="font-mono mt-0.5" style={{ color: entry.color || '#e11d48' }}>
            {entry.name || 'Metric'}: <strong>{entry.value}</strong>
          </div>
        ))}
      </div>
    )
  }
  return null
}

export default function FacultyDashboard({ notify }) {
  const { role: authRole, user: authUser } = useAuth()
  const shellSession = useSession()
  const user = shellSession?.user || authUser
  const role = shellSession?.user?.role || authRole
  const isAdmin = role === 'admin'
  const navigate = useNavigate()

  const [dashboardData, setDashboardData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false)

  // Fetch full faculty dashboard telemetry
  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.getFacultyDashboard({ department: 'all' })
      setDashboardData(res)
    } catch (err) {
      console.error('Failed to load faculty dashboard:', err)
      setError(err.message || 'Unable to load tracking telemetry.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  if (loading && !dashboardData) {
    return (
      <div className="flex flex-col gap-6 select-none" role="status" aria-label="Loading cohort telemetry">
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-surface border border-border text-xs text-text-muted">
          <span className="flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-accent" />
            <span>Loading cohort telemetry from database...</span>
          </span>
          <button
            type="button"
            onClick={loadDashboard}
            className="text-accent hover:underline font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
        <div className="flex flex-col gap-6 animate-pulse">
          <div className="h-28 rounded-xl bg-surface-2/80 border border-border" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-24 rounded-xl bg-surface-2/80 border border-border" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-44 rounded-xl bg-surface-2/80 border border-border" />
            <div className="h-44 rounded-xl bg-surface-2/80 border border-border" />
          </div>
          <div className="h-64 rounded-xl bg-surface-2/80 border border-border" />
        </div>
      </div>
    )
  }

  if (error && !dashboardData) {
    return (
      <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-surface border border-border text-text shadow-xl gap-4 my-8 text-center max-w-xl mx-auto">
        <div className="p-3 rounded-full bg-accent/10 border border-accent/20 text-accent">
          <AlertCircle className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-text">Database Telemetry Unavailable</h2>
          <p className="text-xs text-text-muted mt-1 leading-relaxed">{error}</p>
        </div>
        <Button variant="primary" size="sm" onClick={loadDashboard}>
          <RefreshCw className="w-3.5 h-3.5 mr-1" />
          <span>Retry Connection</span>
        </Button>
      </div>
    )
  }

  const kpis = dashboardData?.kpis || {
    students: dashboardData?.metrics?.totalStudents || 0,
    repositories: dashboardData?.metrics?.totalRepositories || 0,
    commits: dashboardData?.metrics?.totalCommits || 0,
    pullRequests: dashboardData?.metrics?.totalPullRequests || 0,
    issues: dashboardData?.metrics?.totalIssues || 0,
    contributors: dashboardData?.metrics?.totalContributors || 0,
  }

  const rateLimit = dashboardData?.rateLimit
  const syncTelemetry = dashboardData?.syncTelemetry
  const scoring = dashboardData?.scoring
  const rankings = dashboardData?.rankings || []
  const recentActivity = dashboardData?.recentActivity || []
  const trackedRepositories = dashboardData?.trackedRepositories || []
  const milestoneHealth = dashboardData?.milestoneHealth || { pending: 0, in_progress: 0, completed: 0, overdue: 0 }
  const studentActivity = dashboardData?.studentActivity || { activeLast7Days: 0, inactiveOver7Days: 0, participationRate: 0 }

  // 6-month Cohort Activity Trend Area Chart Data
  const trendData = dashboardData?.trend || [
    { month: 'Jun', commits: Math.max(12, Math.round((kpis.commits || 100) * 0.1)), prs: Math.max(4, Math.round((kpis.pullRequests || 20) * 0.1)) },
    { month: 'Jul', commits: Math.max(25, Math.round((kpis.commits || 100) * 0.15)), prs: Math.max(8, Math.round((kpis.pullRequests || 20) * 0.15)) },
    { month: 'Aug', commits: Math.max(38, Math.round((kpis.commits || 100) * 0.2)), prs: Math.max(12, Math.round((kpis.pullRequests || 20) * 0.2)) },
    { month: 'Sep', commits: Math.max(50, Math.round((kpis.commits || 100) * 0.25)), prs: Math.max(18, Math.round((kpis.pullRequests || 20) * 0.25)) },
    { month: 'Oct', commits: Math.max(72, Math.round((kpis.commits || 100) * 0.3)), prs: Math.max(24, Math.round((kpis.pullRequests || 20) * 0.3)) },
    { month: 'Nov', commits: kpis.commits || 85, prs: kpis.pullRequests || 32 },
  ]

  // Batch Engagement comparison data
  const cohortData = [
    { cohort: '2024-2028', active: Math.round(kpis.students * 0.35) || 12, projects: 8 },
    { cohort: '2023-2027', active: Math.round(kpis.students * 0.3) || 10, projects: 12 },
    { cohort: '2022-2026', active: Math.round(kpis.students * 0.25) || 8, projects: 14 },
    { cohort: '2021-2025', active: Math.round(kpis.students * 0.1) || 4, projects: 6 },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans pb-10">
      {/* Page Header */}
      <PageHeader
        eyebrow="ACADEMIC MONITORING & COHORT METRICS"
        title="GitHub Tracking & Analytics"
        description="Real-time GitHub academic monitoring, dynamic student ranking, and repository metrics."
        action={
          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin/students/new')}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-[8px] bg-gradient-to-r from-[#c8102e] to-[#ff4d6a] text-white font-bold text-xs whitespace-nowrap hover:brightness-110 transition-all shadow-lg shadow-[#c8102e]/30 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Register Student & Sync</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsFormulaModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-[8px] bg-surface-2 hover:bg-surface-2/80 text-text border border-border font-bold text-xs whitespace-nowrap transition-all shadow-sm cursor-pointer"
            >
              <Award className="w-3.5 h-3.5 text-amber-500" />
              <span>Scoring Formula</span>
            </button>

            <ExportMenu
              label="Export Rankings"
              type="rankings"
              params={{ department: 'all' }}
            />
          </div>
        }
      />

      {/* 6 KPI Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <KpiCard
          label="Students"
          value={kpis.students}
          unit="Enrolled"
          icon={Users}
          trend={[10, 15, 20, 24, 28, kpis.students]}
        />
        <KpiCard
          label="Repositories"
          value={kpis.repositories}
          unit="Tracked"
          icon={FolderKanban}
          trend={[4, 8, 12, 16, 20, kpis.repositories]}
        />
        <KpiCard
          label="Commits"
          value={kpis.commits}
          unit="Pushed"
          icon={GitCommit}
          trend={[20, 45, 90, 140, 210, kpis.commits]}
        />
        <KpiCard
          label="Pull Requests"
          value={kpis.pullRequests}
          unit="Submitted"
          icon={GitPullRequest}
          trend={[2, 6, 12, 18, 25, kpis.pullRequests]}
        />
        <KpiCard
          label="Issues"
          value={kpis.issues}
          unit="Reported"
          icon={AlertCircle}
          trend={[1, 3, 5, 8, 11, kpis.issues]}
        />
        <KpiCard
          label="Contributors"
          value={kpis.contributors}
          unit="Active"
          icon={Trophy}
          trend={[3, 6, 10, 14, 18, kpis.contributors]}
        />
      </div>

      {/* Two Side-by-Side Cards: Rate Limit & Data Sync Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <RateLimitCard rateLimitData={rateLimit} />
        <DataSyncCard
          syncTelemetry={syncTelemetry}
          notify={notify}
          onSyncTriggered={loadDashboard}
        />
      </div>

      {/* Top GitHub Contributors Podium */}
      <TopContributorsPodium rankings={rankings} />

      {/* Row of Two: Cohort Activity Trend (Area Chart) & Recent GitHub Activity (Feed) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cohort Activity Trend (Last 6 Months) Area Chart */}
        <GlassCard className="p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-text tracking-tight">
                  Cohort Activity Trend (Last 6 Months)
                </h2>
                <p className="text-xs text-text-muted">
                  Total student code velocity: commits & pull requests
                </p>
              </div>

              <Link
                to="/analytics"
                className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:opacity-80 transition-opacity"
              >
                <span>Detailed Analytics</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="h-64 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="commitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#c8102e" stopOpacity={0.7} />
                      <stop offset="95%" stopColor="#c8102e" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="prGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.6} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={11} tickLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={11} tickLine={false} />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    iconType="circle"
                    wrapperStyle={{ fontSize: '11px', paddingBottom: '10px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="commits"
                    name="Commits"
                    stroke="var(--accent)"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#commitGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="prs"
                    name="Pull Requests"
                    stroke="#34d399"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#prGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </GlassCard>

        {/* Recent GitHub Activity Timeline Feed */}
        <RecentActivityFeed activities={recentActivity} />
      </div>

      {/* Tracked Repository Performance Table */}
      <TrackedRepoPerformanceTable repositories={trackedRepositories} />

      {/* Cohort Student Rankings Table */}
      <CohortRankingsTable
        rankings={rankings}
        notify={notify}
        onStudentSync={loadDashboard}
      />

      {/* Existing Preserved Widgets: Milestone Health & Inactivity Support Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Milestone Delivery Matrix */}
        <GlassCard className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-text tracking-tight">Milestone Health</h2>
              <p className="text-xs text-text-muted">Capstone and course project deliverables</p>
            </div>
            <Link
              to="/milestones"
              className="text-xs font-bold text-accent hover:underline"
            >
              View Milestones
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-surface-2 border border-border text-center">
              <div className="text-[10px] text-text-muted uppercase font-mono">Pending</div>
              <div className="text-lg font-bold text-text mt-0.5">{milestoneHealth.pending}</div>
            </div>
            <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-center">
              <div className="text-[10px] text-blue-500 dark:text-blue-300 uppercase font-mono font-semibold">In Progress</div>
              <div className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-0.5">{milestoneHealth.in_progress}</div>
            </div>
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-center">
              <div className="text-[10px] text-emerald-600 dark:text-emerald-300 uppercase font-mono font-semibold">Completed</div>
              <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{milestoneHealth.completed}</div>
            </div>
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-center">
              <div className="text-[10px] text-rose-600 dark:text-rose-300 uppercase font-mono font-semibold">Overdue</div>
              <div className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">{milestoneHealth.overdue}</div>
            </div>
          </div>
        </GlassCard>

        {/* Support Radar (Inactivity Review Alerts) */}
        <GlassCard className="p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-text flex items-center gap-2">
                <HeartHandshake className="w-4 h-4 text-amber-500" />
                <span>Support Radar</span>
              </h2>
              <Badge variant="warning">CHECK-INS NEEDED</Badge>
            </div>
            <p className="text-xs text-text-muted leading-relaxed mb-4">
              {studentActivity.inactiveOver7Days} student(s) haven't logged Git commits or repository
              activity in over 7 days. Reach out with proactive guidance.
            </p>
          </div>

          <Link
            to="/students?status=inactive"
            className="w-full py-2.5 px-4 rounded-[8px] bg-surface-2 hover:bg-surface-2/80 text-text border border-border text-xs font-bold text-center transition-colors inline-block"
          >
            Review Inactive Students ({studentActivity.inactiveOver7Days})
          </Link>
        </GlassCard>
      </div>

      {/* Scoring Formula Modal */}
      <ScoringFormulaModal
        isOpen={isFormulaModalOpen}
        onClose={() => setIsFormulaModalOpen(false)}
        scoringData={scoring}
      />
    </div>
  )
}
