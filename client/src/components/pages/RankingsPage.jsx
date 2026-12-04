import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Trophy,
  Medal,
  Crown,
  Flame,
  Search,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  GitCommit,
  GitPullRequest,
  CircleDot,
  Sparkles,
  ArrowUpRight,
  Filter,
  X,
  Calculator,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import {
  PageHeader,
  GlassCard,
  Badge,
  ExportMenu,
  Button,
} from '../shared'
import ScoringFormulaModal from './ScoringFormulaModal'

const TIME_WINDOWS = [
  { value: 'all', label: 'All Time' },
  { value: 'semester', label: 'This Semester (180d)' },
  { value: 'monthly', label: 'Monthly (30d)' },
  { value: 'weekly', label: 'Weekly (7d)' },
]

export default function RankingsPage({ role = 'student' }) {
  const { user } = useAuth()

  // State
  const [timeRange, setTimeRange] = useState('all')
  const [department, setDepartment] = useState('all')
  const [batch, setBatch] = useState('all')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [limit] = useState(20)

  // Data
  const [podium, setPodium] = useState([])
  const [rankings, setRankings] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    totalCount: 0,
    totalPages: 1,
  })
  const [filterChoices, setFilterChoices] = useState({
    departments: [],
    batches: [],
  })
  const [scoringData, setScoringData] = useState(null)
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false)
  const [myRanking, setMyRanking] = useState(null)
  const [totalRanked, setTotalRanked] = useState(0)
  const [showMyName, setShowMyName] = useState(user?.showOnLeaderboard !== false)
  const [togglingOptIn, setTogglingOptIn] = useState(false)
  const isStudent = role === 'student' || user?.role === 'student'

  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState(null)

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  // Fetch scoring formula
  useEffect(() => {
    api
      .getScoringFormula()
      .then((res) => {
        setScoringData(res)
      })
      .catch((err) => {
        console.error('Failed to load scoring formula:', err)
      })
  }, [])

  // Fetch rankings data
  const fetchRankings = useCallback(
    async (showRefreshIndicator = false) => {
      if (showRefreshIndicator) setIsRefreshing(true)
      else setIsLoading(true)
      setError(null)

      try {
        const params = {
          timeRange,
          department: department !== 'all' ? department : undefined,
          batch: batch !== 'all' ? batch : undefined,
          search: debouncedSearch.trim() || undefined,
          page,
          limit,
        }

        const data = await api.getRankings(params)
        setPodium(data?.podium || [])
        setRankings(data?.rankings || data?.items || [])
        setMyRanking(data?.myRanking || null)
        setTotalRanked(data?.totalRanked || data?.pagination?.totalCount || 0)
        if (data?.pagination) {
          setPagination(data.pagination)
        }
        if (data?.filters) {
          setFilterChoices({
            departments: data.filters.departments || [],
            batches: data.filters.batches || [],
          })
        }
      } catch (err) {
        console.error('Error fetching rankings:', err)
        setError(err.message || 'Unable to load cohort rankings.')
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [timeRange, department, batch, debouncedSearch, page, limit]
  )

  useEffect(() => {
    fetchRankings()
  }, [fetchRankings])

  const exportParams = useMemo(() => {
    return {
      timeRange,
      department: department !== 'all' ? department : undefined,
      batch: batch !== 'all' ? batch : undefined,
      search: debouncedSearch.trim() || undefined,
    }
  }, [timeRange, department, batch, debouncedSearch])

  const handleResetFilters = () => {
    setTimeRange('all')
    setDepartment('all')
    setBatch('all')
    setSearch('')
    setDebouncedSearch('')
    setPage(1)
  }

  // Safe podium access
  const gold = podium[0] || null
  const silver = podium[1] || null
  const bronze = podium[2] || null

  return (
    <div className="flex flex-col gap-6 select-none font-sans text-text pb-12">
      {/* Scoring Formula Modal */}
      <ScoringFormulaModal
        isOpen={isFormulaModalOpen}
        onClose={() => setIsFormulaModalOpen(false)}
        formulaData={scoringData}
      />

      {/* Page Header */}
      <PageHeader
        eyebrow="DEPARTMENT & COHORT RANKINGS"
        title={isStudent ? 'Leaderboard (Top 10 & Your Position)' : 'Student Rankings & Cohort Leaderboard'}
        description={
          isStudent
            ? 'View the anonymized top 10 contributors and your personal rank. Opt in to display your name.'
            : 'Transparent weighted developer scoring across commits, pull requests, issues, reviews, and active streaks.'
        }
        action={
          <div className="flex items-center gap-2 flex-wrap">
            {isStudent ? (
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-2 border border-border text-xs font-semibold text-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={showMyName}
                  disabled={togglingOptIn}
                  onChange={async (e) => {
                    const nextVal = e.target.checked
                    setShowMyName(nextVal)
                    setTogglingOptIn(true)
                    try {
                      await api.updateMyPreferences({ showOnLeaderboard: nextVal })
                      await fetchRankings(true)
                    } catch (_) {
                    } finally {
                      setTogglingOptIn(false)
                    }
                  }}
                  className="w-3.5 h-3.5 accent-[#e11d48]"
                />
                <span>Show my name publicly</span>
              </label>
            ) : (
              <>
                <Link to="/admin/settings?tab=weights">
                  <Button variant="secondary" size="sm">
                    Edit Weights
                  </Button>
                </Link>
                <ExportMenu
                  label="Export Rankings"
                  type="rankings"
                  params={exportParams}
                />
              </>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsFormulaModalOpen(true)}
              className="flex items-center gap-1.5 border-accent/40 bg-accent-soft text-text"
            >
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span>Scoring Formula</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchRankings(true)}
              disabled={isRefreshing || isLoading}
              className="flex items-center gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#ff4d6a]' : ''}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        }
      />

      {isStudent && myRanking && (
        <GlassCard className="p-4 border-accent/30 bg-accent-soft/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-accent" />
            <span className="text-text font-semibold">
              Your Position: <strong className="text-accent font-mono">#{myRanking.rank}</strong> of{' '}
              <strong>{totalRanked || myRanking.totalRanked || 1}</strong> students ({myRanking.activityScore} pts)
            </span>
          </div>
          <span className="text-text-muted">View-only student leaderboard</span>
        </GlassCard>
      )}

      {/* TOP 3 PODIUM */}
      {podium.length > 0 && (
        <GlassCard className="p-6 md:p-8 flex flex-col items-center border border-border relative overflow-hidden">
          <div className="text-caption font-semibold uppercase tracking-wider text-[#ff4d6a] mb-6 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#fbbf24]" />
            <span>
              {timeRange.toUpperCase()} TOP REPOSITORY CONTRIBUTORS
            </span>
          </div>

          <div className="w-full max-w-3xl flex items-end justify-center gap-3 sm:gap-6 pt-4 pb-2">
            {/* 2nd Place Silver (Left) */}
            {silver && (
              <div className="flex-1 flex flex-col items-center">
                <div className="relative mb-3 flex flex-col items-center text-center">
                  {silver.avatarUrl ? (
                    <img
                      src={silver.avatarUrl}
                      alt={silver.fullName}
                      className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-lg"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[#8b0a1e] border-2 border-white flex items-center justify-center font-bold text-base text-text shadow-lg">
                      {(silver.fullName || silver.name || 'S')
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)}
                    </div>
                  )}
                  <span className="mt-1 font-bold text-xs text-text line-clamp-1 max-w-[120px]">
                    {silver.fullName || silver.name}
                  </span>
                  <span className="text-[10px] text-text-muted font-mono">
                    @{silver.githubUsername || 'student'}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-surface-2 text-text-muted font-mono mt-0.5">
                    {silver.department}
                  </span>
                </div>

                <div
                  className={`w-full rounded-t-xl bg-gradient-to-t from-white/[0.06] to-white/[0.14] border-t-2 border-x border-border flex flex-col items-center justify-between p-3 ${silver.podiumHeight}`}
                >
                  <div className="w-7 h-7 rounded-full bg-surface-2 border border-white flex items-center justify-center text-xs font-extrabold text-text">
                    2
                  </div>
                  <div className="text-center">
                    <div className="text-xl font-extrabold text-text tabular-nums">
                      {silver.activityScore}
                    </div>
                    <div className="text-[10px] text-text-muted uppercase font-mono tracking-wider">
                      Silver
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 1st Place Gold Champion (Center - Tallest) */}
            {gold && (
              <div className="flex-1 flex flex-col items-center">
                <div className="relative mb-3 flex flex-col items-center text-center">
                  <Crown className="w-7 h-7 text-[#fbbf24] mb-1 animate-pulse" />
                  {gold.avatarUrl ? (
                    <img
                      src={gold.avatarUrl}
                      alt={gold.fullName}
                      className="w-18 h-18 rounded-full object-cover border-3 border-[#fbbf24] shadow-[0_0_25px_rgba(251,191,36,0.5)]"
                    />
                  ) : (
                    <div className="w-18 h-18 rounded-full bg-[#c8102e] border-3 border-[#fbbf24] flex items-center justify-center font-bold text-lg text-white shadow-[0_0_25px_rgba(251,191,36,0.5)]">
                      {(gold.fullName || gold.name || 'G')
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)}
                    </div>
                  )}
                  <span className="mt-1 font-bold text-sm text-text line-clamp-1 max-w-[140px]">
                    {gold.fullName || gold.name}
                  </span>
                  <span className="text-caption text-[#fbbf24] font-mono">
                    @{gold.githubUsername || 'champion'}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[#fbbf24]/20 border border-[#fbbf24]/40 text-[#fbbf24] font-mono font-bold mt-0.5">
                    {gold.department}
                  </span>
                </div>

                <div
                  className={`w-full rounded-t-xl bg-gradient-to-t from-[#c8102e]/30 to-[#c8102e]/60 border-t-3 border-x border-[#fbbf24] flex flex-col items-center justify-between p-3 shadow-[0_0_30px_rgba(200,16,46,0.4)] ${gold.podiumHeight}`}
                >
                  <div className="w-8 h-8 rounded-full bg-[#fbbf24] text-zinc-950 font-bold flex items-center justify-center text-sm font-black shadow-md">
                    1
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-black text-text tabular-nums">
                      {gold.activityScore}
                    </div>
                    <div className="text-[10px] text-[#fbbf24] uppercase font-bold tracking-wider">
                      Champion
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3rd Place Bronze (Right) */}
            {bronze && (
              <div className="flex-1 flex flex-col items-center">
                <div className="relative mb-3 flex flex-col items-center text-center">
                  {bronze.avatarUrl ? (
                    <img
                      src={bronze.avatarUrl}
                      alt={bronze.fullName}
                      className="w-14 h-14 rounded-full object-cover border-2 border-[#fb7185] shadow-lg"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[#650816] border-2 border-[#fb7185] flex items-center justify-center font-bold text-base text-text shadow-lg">
                      {(bronze.fullName || bronze.name || 'B')
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)}
                    </div>
                  )}
                  <span className="mt-1 font-bold text-xs text-text line-clamp-1 max-w-[120px]">
                    {bronze.fullName || bronze.name}
                  </span>
                  <span className="text-[10px] text-text-muted font-mono">
                    @{bronze.githubUsername || 'student'}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-surface-2 text-text-muted font-mono mt-0.5">
                    {bronze.department}
                  </span>
                </div>

                <div
                  className={`w-full rounded-t-xl bg-gradient-to-t from-white/[0.04] to-white/[0.1] border-t-2 border-x border-[#fb7185]/40 flex flex-col items-center justify-between p-3 ${bronze.podiumHeight}`}
                >
                  <div className="w-7 h-7 rounded-full bg-[#fb7185]/20 border border-[#fb7185] flex items-center justify-center text-xs font-extrabold text-[#fb7185]">
                    3
                  </div>
                  <div className="text-center">
                    <div className="text-xl font-extrabold text-text tabular-nums">
                      {bronze.activityScore}
                    </div>
                    <div className="text-[10px] text-[#fb7185] uppercase font-mono tracking-wider">
                      Bronze
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {/* Filter & Time Window Bar */}
      <GlassCard className="p-4 flex flex-col gap-3 border border-border">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Time Window Buttons */}
          <div className="flex items-center gap-1.5 p-1 rounded-lg bg-surface-2 border border-border overflow-x-auto">
            {TIME_WINDOWS.map((w) => (
              <button
                key={w.value}
                onClick={() => {
                  setTimeRange(w.value)
                  setPage(1)
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  timeRange === w.value
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-text-muted hover:text-text hover:bg-surface'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          {/* Search & Filters */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            {/* Search Box */}
            <div className="relative flex-1 sm:w-60">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student or @handle..."
                className="w-full h-9 pl-8 pr-7 rounded-[8px] bg-surface-2 border border-border text-text placeholder:text-text-muted text-xs focus:outline-none focus:border-accent"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Department */}
            <select
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value)
                setPage(1)
              }}
              className="h-9 px-2.5 rounded-[8px] bg-surface-2 border border-border text-text text-xs focus:outline-none focus:border-accent cursor-pointer"
            >
              <option value="all" className="bg-surface text-text">All Depts</option>
              {filterChoices.departments.map((d) => (
                <option key={d} value={d} className="bg-surface text-text">
                  {d}
                </option>
              ))}
            </select>

            {/* Batch */}
            <select
              value={batch}
              onChange={(e) => {
                setBatch(e.target.value)
                setPage(1)
              }}
              className="h-9 px-2.5 rounded-[8px] bg-surface-2 border border-border text-text text-xs focus:outline-none focus:border-accent cursor-pointer"
            >
              <option value="all" className="bg-surface text-text">All Batches</option>
              {filterChoices.batches.map((b) => (
                <option key={b} value={b} className="bg-surface text-text">
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>
      </GlassCard>

      {/* Rankings Table */}
      <GlassCard className="overflow-hidden border border-border bg-surface">
        {isLoading ? (
          <div className="p-8 space-y-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-surface-2 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-10 text-center text-rose-300 space-y-3">
            <p className="font-semibold">{error}</p>
            <Button variant="secondary" size="sm" onClick={() => fetchRankings()}>
              Retry
            </Button>
          </div>
        ) : rankings.length === 0 ? (
          <div className="p-12 text-center text-text-muted space-y-3">
            <Trophy className="w-10 h-10 mx-auto text-text-muted/50" />
            <p className="text-base font-semibold text-text">No ranked students found</p>
            <p className="text-xs text-text-muted max-w-sm mx-auto">
              No students match the selected department, batch, or search criteria.
            </p>
            <Button variant="secondary" size="sm" onClick={handleResetFilters}>
              Reset Filters
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2/70 border-b border-border text-text-muted uppercase tracking-wider font-mono text-[10px]">
                <tr>
                  <th className="py-3.5 px-4 w-16 text-center">Rank</th>
                  <th className="py-3.5 px-4">Student</th>
                  <th className="py-3.5 px-4">GitHub Handle</th>
                  <th className="py-3.5 px-4 text-center">Commits</th>
                  <th className="py-3.5 px-4 text-center">PRs</th>
                  <th className="py-3.5 px-4 text-center">Issues</th>
                  <th className="py-3.5 px-4 text-center">Code Changes</th>
                  <th className="py-3.5 px-4 text-center">Activity Score</th>
                  <th className="py-3.5 px-4 text-center">Tier</th>
                  <th className="py-3.5 px-4 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rankings.map((student) => {
                  const isTop1 = student.rank === 1
                  const isTop2 = student.rank === 2
                  const isTop3 = student.rank === 3
                  const avatarInitials = (student.fullName || student.name || 'ST')
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .substring(0, 2)
                    .toUpperCase()

                  return (
                    <tr
                      key={student._id || student.id}
                      className="hover:bg-surface-2 transition-colors group text-text"
                    >
                      {/* Rank Column */}
                      <td className="py-3 px-4 text-center">
                        {isTop1 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-400 text-zinc-950 font-black text-xs shadow-md">
                            #1
                          </span>
                        ) : isTop2 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-200 text-zinc-950 font-black text-xs shadow-md">
                            #2
                          </span>
                        ) : isTop3 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-700 text-text font-black text-xs shadow-md">
                            #3
                          </span>
                        ) : (
                          <span className="font-mono font-bold text-text-muted">
                            #{student.rank}
                          </span>
                        )}
                      </td>

                      {/* Student Identity */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {student.avatarUrl ? (
                            <img
                              src={student.avatarUrl}
                              alt={student.fullName}
                              className="w-8 h-8 rounded-full object-cover border border-border shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#c8102e]/40 border border-[#c8102e]/60 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                              {avatarInitials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-text group-hover:text-[#ff4d6a] transition-colors truncate max-w-[170px]">
                              {student.fullName || student.name}
                            </div>
                            <div className="text-[10px] text-text-muted font-mono">
                              {student.rollNumber || student.department} · {student.batch}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* GitHub Handle */}
                      <td className="py-3 px-4">
                        {student.githubUsername ? (
                          <a
                            href={`https://github.com/${student.githubUsername}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-text-muted hover:text-text transition-colors"
                          >
                            <span>@{student.githubUsername}</span>
                            <ExternalLink className="w-3 h-3 text-text-muted" />
                          </a>
                        ) : (
                          <span className="text-text/30 font-mono">—</span>
                        )}
                      </td>

                      {/* Commits */}
                      <td className="py-3 px-4 text-center font-mono font-bold text-text tabular-nums">
                        {student.commits || 0}
                      </td>

                      {/* Pull Requests */}
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <span className="text-purple-300 font-bold tabular-nums">
                            {student.pullRequests || 0}
                          </span>
                          {student.prsMerged > 0 && (
                            <span className="text-emerald-400 text-[10px]">
                              ({student.prsMerged}m)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Issues */}
                      <td className="py-3 px-4 text-center font-mono text-text tabular-nums">
                        {student.issues || 0}
                      </td>

                      {/* Code Changes */}
                      <td className="py-3 px-4 text-center">
                        <div className="flex flex-col items-center font-mono text-[11px]">
                          <span className="text-emerald-400 font-semibold tabular-nums">
                            +{(student.additions || 0).toLocaleString()}
                          </span>
                          <span className="text-rose-400 text-[10px] tabular-nums">
                            -{(student.deletions || 0).toLocaleString()}
                          </span>
                        </div>
                      </td>

                      {/* Activity Score */}
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/40 text-emerald-300 font-mono font-black text-xs shadow-sm tabular-nums">
                          {student.activityScore || 0}
                        </span>
                      </td>

                      {/* Tier Badge */}
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                            student.tier === 'Top 1%'
                              ? 'bg-[#fbbf24]/20 border border-[#fbbf24]/40 text-[#fbbf24]'
                              : student.tier === 'Top 5%'
                              ? 'bg-purple-500/20 border border-purple-500/40 text-purple-300'
                              : student.tier === 'Top 10%'
                              ? 'bg-blue-500/20 border border-blue-500/40 text-blue-300'
                              : 'bg-surface-2 text-text-muted'
                          }`}
                        >
                          {student.tier}
                        </span>
                      </td>

                      {/* Profile Link */}
                      <td className="py-3 px-4 text-right">
                        <Link
                          to={
                            role === 'student'
                              ? `/student/portfolio`
                              : `/faculty/students/${student._id || student.id}`
                          }
                          className="px-2.5 py-1 rounded-md bg-surface-2 hover:bg-surface-2 border border-border text-text font-medium text-[11px] transition-colors"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 bg-white/[0.02] border-t border-border text-xs text-text-muted">
            <div>
              Showing{' '}
              <span className="font-bold text-text">
                {(pagination.page - 1) * pagination.limit + 1}
              </span>{' '}
              to{' '}
              <span className="font-bold text-text">
                {Math.min(pagination.page * pagination.limit, pagination.totalCount)}
              </span>{' '}
              of <span className="font-bold text-text">{pagination.totalCount}</span> developers
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pagination.page <= 1 || isLoading}
                className="h-8 px-2.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Prev</span>
              </Button>
              <span className="font-mono text-text px-2">
                {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={pagination.page >= pagination.totalPages || isLoading}
                className="h-8 px-2.5"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  )
}
