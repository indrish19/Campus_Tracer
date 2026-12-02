import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  GitCommit,
  GitPullRequest,
  CircleDot,
  Flame,
  Search,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Code2,
  Calendar,
  X,
  ArrowUpDown,
  Filter,
  Award,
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

const SORT_OPTIONS = [
  { value: 'score-desc', label: 'Activity Score (Highest)', sortBy: 'score', sortOrder: 'desc' },
  { value: 'commits-desc', label: 'Commits (Most)', sortBy: 'commits', sortOrder: 'desc' },
  { value: 'prs-desc', label: 'Pull Requests (Most)', sortBy: 'prs', sortOrder: 'desc' },
  { value: 'issues-desc', label: 'Issues (Most)', sortBy: 'issues', sortOrder: 'desc' },
  { value: 'additions-desc', label: 'Code Additions (Most)', sortBy: 'additions', sortOrder: 'desc' },
  { value: 'name-asc', label: 'Name (A to Z)', sortBy: 'name', sortOrder: 'asc' },
]

export default function ContributorsPage({ role = 'student' }) {
  const { user } = useAuth()

  // Filters State
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [department, setDepartment] = useState('all')
  const [batch, setBatch] = useState('all')
  const [repositoryId, setRepositoryId] = useState('all')
  const [sortKey, setSortKey] = useState('score-desc')
  const [page, setPage] = useState(1)
  const [limit] = useState(15)

  // Data & Filter Choices State
  const [contributors, setContributors] = useState([])
  const [kpis, setKpis] = useState({
    totalContributors: 0,
    activeContributors: 0,
    totalCommits: 0,
    totalPullRequests: 0,
  })
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 15,
    totalCount: 0,
    totalPages: 1,
  })
  const [filterChoices, setFilterChoices] = useState({
    departments: [],
    batches: [],
    repositories: [],
  })

  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState(null)

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  // Load filter options once
  useEffect(() => {
    let isMounted = true
    api
      .getContributorFilters()
      .then((res) => {
        if (!isMounted) return
        setFilterChoices({
          departments: res?.departments || [],
          batches: res?.batches || [],
          repositories: res?.repositories || [],
        })
      })
      .catch((err) => {
        console.error('Failed to load contributor filters:', err)
      })
    return () => {
      isMounted = false
    }
  }, [])

  // Fetch contributors
  const fetchContributors = useCallback(
    async (showRefreshIndicator = false) => {
      if (showRefreshIndicator) setIsRefreshing(true)
      else setIsLoading(true)
      setError(null)

      try {
        const activeSort = SORT_OPTIONS.find((s) => s.value === sortKey) || SORT_OPTIONS[0]
        const params = {
          page,
          limit,
          search: debouncedSearch.trim() || undefined,
          department: department !== 'all' ? department : undefined,
          batch: batch !== 'all' ? batch : undefined,
          repositoryId: repositoryId !== 'all' ? repositoryId : undefined,
          sortBy: activeSort.sortBy,
          sortOrder: activeSort.sortOrder,
        }

        const data = await api.getContributors(params)
        setContributors(data?.contributors || data?.items || [])
        if (data?.kpis) {
          setKpis(data.kpis)
        }
        if (data?.pagination) {
          setPagination(data.pagination)
        }
      } catch (err) {
        console.error('Error fetching contributors:', err)
        setError(err.message || 'Unable to load contributors matrix.')
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [debouncedSearch, department, batch, repositoryId, sortKey, page, limit]
  )

  useEffect(() => {
    fetchContributors()
  }, [fetchContributors])

  const handleResetFilters = () => {
    setSearch('')
    setDebouncedSearch('')
    setDepartment('all')
    setBatch('all')
    setRepositoryId('all')
    setSortKey('score-desc')
    setPage(1)
  }

  const exportParams = useMemo(() => {
    const activeSort = SORT_OPTIONS.find((s) => s.value === sortKey) || SORT_OPTIONS[0]
    return {
      department: department !== 'all' ? department : undefined,
      batch: batch !== 'all' ? batch : undefined,
      repositoryId: repositoryId !== 'all' ? repositoryId : undefined,
      search: debouncedSearch.trim() || undefined,
      sortBy: activeSort.sortBy,
      sortOrder: activeSort.sortOrder,
    }
  }, [department, batch, repositoryId, debouncedSearch, sortKey])

  return (
    <div className="flex flex-col gap-6 select-none font-sans text-text pb-12">
      {/* Page Header */}
      <PageHeader
        eyebrow="COHORT REPOSITORIES"
        title="Contributors"
        description="Multi-metric comparison of all registered student developers across tracked projects."
        action={
          <div className="flex items-center gap-2">
            <ExportMenu
              label="Export Contributors"
              type="contributors"
              params={exportParams}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchContributors(true)}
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

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Contributors */}
        <GlassCard className="p-4 flex items-center gap-3.5 border border-border">
          <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <div className="text-caption uppercase tracking-wider text-text-muted font-mono">
              Total Contributors
            </div>
            <div className="text-xl sm:text-2xl font-black font-sans text-text tabular-nums">
              {kpis.totalContributors}
            </div>
          </div>
        </GlassCard>

        {/* Active Contributors */}
        <GlassCard className="p-4 flex items-center gap-3.5 border border-border">
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="text-caption uppercase tracking-wider text-text-muted font-mono">
              Active Developers
            </div>
            <div className="text-xl sm:text-2xl font-black font-sans text-text tabular-nums text-amber-300">
              {kpis.activeContributors}
            </div>
          </div>
        </GlassCard>

        {/* Total Commits */}
        <GlassCard className="p-4 flex items-center gap-3.5 border border-border">
          <div className="w-11 h-11 rounded-xl bg-[#c8102e]/20 border border-[#c8102e]/40 flex items-center justify-center shrink-0">
            <GitCommit className="w-5 h-5 text-[#ff4d6a]" />
          </div>
          <div>
            <div className="text-caption uppercase tracking-wider text-text-muted font-mono">
              Total Commits
            </div>
            <div className="text-xl sm:text-2xl font-black font-sans text-text tabular-nums">
              {kpis.totalCommits.toLocaleString()}
            </div>
          </div>
        </GlassCard>

        {/* Total Pull Requests */}
        <GlassCard className="p-4 flex items-center gap-3.5 border border-border">
          <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center shrink-0">
            <GitPullRequest className="w-5 h-5 text-purple-400" />
          </div>
          <div>
            <div className="text-caption uppercase tracking-wider text-text-muted font-mono">
              Pull Requests
            </div>
            <div className="text-xl sm:text-2xl font-black font-sans text-text tabular-nums text-purple-300">
              {kpis.totalPullRequests.toLocaleString()}
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Filter & Search Bar */}
      <GlassCard className="p-4 flex flex-col gap-3 border border-border">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by student name, roll number, or @username..."
              className="w-full h-10 pl-9 pr-8 rounded-[8px] bg-surface-2 border border-border text-text placeholder:text-text-muted text-xs focus:outline-none focus:border-[#ff4d6a] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Department Filter */}
          <div className="flex items-center gap-2">
            <select
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value)
                setPage(1)
              }}
              className="h-10 px-3 rounded-[8px] bg-surface-2 border border-border text-text text-xs focus:outline-none focus:border-[#ff4d6a] cursor-pointer"
            >
              <option value="all">All Departments</option>
              {filterChoices.departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            {/* Batch Filter */}
            <select
              value={batch}
              onChange={(e) => {
                setBatch(e.target.value)
                setPage(1)
              }}
              className="h-10 px-3 rounded-[8px] bg-surface-2 border border-border text-text text-xs focus:outline-none focus:border-[#ff4d6a] cursor-pointer"
            >
              <option value="all">All Batches</option>
              {filterChoices.batches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            {/* Repository Filter */}
            <select
              value={repositoryId}
              onChange={(e) => {
                setRepositoryId(e.target.value)
                setPage(1)
              }}
              className="h-10 px-3 rounded-[8px] bg-surface-2 border border-border text-text text-xs focus:outline-none focus:border-[#ff4d6a] cursor-pointer max-w-[180px] truncate"
            >
              <option value="all">All Repositories</option>
              {filterChoices.repositories.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name}
                </option>
              ))}
            </select>

            {/* Sort Dropdown */}
            <select
              value={sortKey}
              onChange={(e) => {
                setSortKey(e.target.value)
                setPage(1)
              }}
              className="h-10 px-3 rounded-[8px] bg-surface-2 border border-border text-text text-xs focus:outline-none focus:border-[#ff4d6a] cursor-pointer font-medium"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Active Filters Summary / Reset */}
        {(department !== 'all' ||
          batch !== 'all' ||
          repositoryId !== 'all' ||
          search.trim() !== '') && (
          <div className="flex items-center gap-2 pt-1 border-t border-border text-xs text-text-muted">
            <span>Active filters:</span>
            {department !== 'all' && (
              <Badge variant="neutral" className="text-[10px]">
                Dept: {department}
              </Badge>
            )}
            {batch !== 'all' && (
              <Badge variant="neutral" className="text-[10px]">
                Batch: {batch}
              </Badge>
            )}
            {repositoryId !== 'all' && (
              <Badge variant="neutral" className="text-[10px]">
                Repo: {filterChoices.repositories.find((r) => r._id === repositoryId)?.name || 'Filtered'}
              </Badge>
            )}
            {search.trim() && (
              <Badge variant="neutral" className="text-[10px]">
                Query: "{search}"
              </Badge>
            )}
            <button
              onClick={handleResetFilters}
              className="ml-auto text-xs text-[#ff4d6a] hover:underline cursor-pointer"
            >
              Reset All
            </button>
          </div>
        )}
      </GlassCard>

      {/* Matrix Table */}
      <GlassCard className="overflow-hidden border border-border">
        {isLoading ? (
          <div className="p-8 space-y-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-surface-2 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-10 text-center text-rose-300 space-y-3">
            <p className="font-semibold">{error}</p>
            <Button variant="secondary" size="sm" onClick={() => fetchContributors()}>
              Retry
            </Button>
          </div>
        ) : contributors.length === 0 ? (
          <div className="p-12 text-center text-text-muted space-y-3">
            <Users className="w-10 h-10 mx-auto text-text/30" />
            <p className="text-base font-semibold text-text">No contributors found</p>
            <p className="text-xs text-text-muted max-w-sm mx-auto">
              No registered students match the selected filter criteria. Try adjusting your search query or department filters.
            </p>
            <Button variant="secondary" size="sm" onClick={handleResetFilters}>
              Reset Filters
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2 border-b border-border text-text-muted uppercase tracking-wider font-mono text-[10px]">
                <tr>
                  <th className="py-3.5 px-4">Contributor</th>
                  <th className="py-3.5 px-4 text-center">Total Commits</th>
                  <th className="py-3.5 px-4 text-center">Pull Requests</th>
                  <th className="py-3.5 px-4 text-center">Issues</th>
                  <th className="py-3.5 px-4 text-center">Code Changes</th>
                  <th className="py-3.5 px-4 text-center">Activity Score</th>
                  <th className="py-3.5 px-4 text-center">Streak</th>
                  <th className="py-3.5 px-4">Primary Languages</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {contributors.map((c) => {
                  const avatarInitials =
                    (c.fullName || c.name || 'ST')
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .substring(0, 2)
                      .toUpperCase()

                  return (
                    <tr
                      key={c._id || c.id}
                      className="hover:bg-surface-2 transition-colors group"
                    >
                      {/* Contributor identity */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {c.avatarUrl ? (
                            <img
                              src={c.avatarUrl}
                              alt={c.fullName}
                              className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#c8102e]/40 border border-[#c8102e]/60 flex items-center justify-center text-xs font-bold text-white shrink-0">
                              {avatarInitials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-text group-hover:text-[#ff4d6a] transition-colors truncate max-w-[180px]">
                              {c.fullName || c.name}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              {c.githubUsername && (
                                <a
                                  href={`https://github.com/${c.githubUsername}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] font-mono text-text-muted hover:text-text flex items-center gap-0.5"
                                >
                                  @{c.githubUsername}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-surface-2 text-text-muted font-mono">
                                {c.department} · {c.batch}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Total Commits */}
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-[#c8102e]/20 border border-[#c8102e]/40 font-mono font-bold text-white tabular-nums">
                          {c.commits || 0}
                        </span>
                      </td>

                      {/* Pull Requests (merged / total) */}
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold tabular-nums">
                            {c.pullRequests?.merged ?? c.prsMerged ?? 0}m
                          </span>
                          <span className="text-text-muted">/</span>
                          <span className="text-text tabular-nums">
                            {c.pullRequests?.total ?? c.prsTotal ?? 0}
                          </span>
                        </div>
                      </td>

                      {/* Issues (closed / total) */}
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-bold tabular-nums">
                            {c.issues?.closed ?? c.issuesClosed ?? 0}c
                          </span>
                          <span className="text-text-muted">/</span>
                          <span className="text-text tabular-nums">
                            {c.issues?.total ?? c.issuesTotal ?? 0}
                          </span>
                        </div>
                      </td>

                      {/* Code additions / deletions */}
                      <td className="py-3 px-4 text-center">
                        <div className="flex flex-col items-center font-mono text-[11px]">
                          <span className="text-emerald-400 font-semibold tabular-nums">
                            +{(c.additions || 0).toLocaleString()}
                          </span>
                          <span className="text-rose-400 text-[10px] tabular-nums">
                            -{(c.deletions || 0).toLocaleString()}
                          </span>
                        </div>
                      </td>

                      {/* Activity Score */}
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/40 text-emerald-300 font-mono font-black text-xs shadow-sm tabular-nums">
                          {c.activityScore || 0}
                        </span>
                      </td>

                      {/* Active Days / Streak */}
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1 text-amber-400 font-mono font-bold text-xs">
                          <Flame className="w-3.5 h-3.5 fill-amber-400/20 text-amber-400" />
                          <span>{c.streak || c.activeDays || 0}d</span>
                        </div>
                      </td>

                      {/* Primary Languages */}
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1 max-w-[180px]">
                          {(c.primaryLanguages || []).length > 0 ? (
                            c.primaryLanguages.map((lang, lIdx) => {
                              const label =
                                typeof lang === 'string'
                                  ? lang
                                  : lang?.name || lang?.language || 'Unknown'
                              return (
                                <span
                                  key={lang?._id || label || lIdx}
                                  className="px-1.5 py-0.5 rounded bg-surface-2 border border-border text-[10px] text-text font-mono"
                                >
                                  {label}
                                </span>
                              )
                            })
                          ) : (
                            <span className="text-[10px] text-text/30 font-mono">—</span>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            to={`/commits?studentId=${c._id || c.id}`}
                            className="px-2.5 py-1 rounded-md bg-surface-2 hover:bg-surface-2 border border-border text-text font-medium text-[11px] transition-colors"
                            title="Filter commits by this contributor"
                          >
                            Commits
                          </Link>
                          {c.githubUsername && (
                            <a
                              href={`https://github.com/${c.githubUsername}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded-md bg-surface-2 hover:bg-surface-2 text-text-muted hover:text-text transition-colors"
                              title="Open GitHub Profile"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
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
              of <span className="font-bold text-text">{pagination.totalCount}</span> contributors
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
