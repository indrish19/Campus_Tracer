import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Bell,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react'
import { api } from '../../services/api'
import { Button, GlassCard, PageHeader, Badge } from '../shared'
import AdminFacultyPage from './AdminFacultyPage'
import AdminAuditPage from './AdminAuditPage'

export function AdminAlertsPage({ notify }) {
  const [days, setDays] = useState(14)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [approvingId, setApprovingId] = useState('')

  const loadAlerts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.getAdminAlerts({ days })
      setData(res)
    } catch (err) {
      setError(err.message || 'Failed to load alerts.')
    } finally {
      setLoading(false)
    }
  }, [days])

  useEffect(() => {
    let active = true
    api.getAdminAlerts({ days })
      .then((res) => {
        if (!active) return
        setData(res)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setError(err.message || 'Failed to load alerts.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [days])

  const handleApprove = async (studentId, name) => {
    setApprovingId(studentId)
    try {
      await api.approveAdminStudent(studentId)
      notify?.(`Approved ${name} and triggered initial GitHub sync.`)
      await loadAlerts()
    } catch (err) {
      notify?.(err.message || 'Approval failed.')
    } finally {
      setApprovingId('')
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">
      <PageHeader
        eyebrow="COHORT MONITORING"
        title="Alerts & At-Risk Students"
        description="Track inactivity thresholds, pending student approvals, and synchronization failures."
        action={
          <div className="flex items-center gap-2">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              aria-label="Inactivity threshold days"
              className="bg-surface-2 border border-border rounded-lg px-3 py-2 text-xs text-text focus:outline-none focus:border-accent"
            >
              <option value={7}>Inactive &gt; 7 days</option>
              <option value={14}>Inactive &gt; 14 days</option>
              <option value={30}>Inactive &gt; 30 days</option>
            </select>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={loadAlerts}>
              Refresh
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 rounded-xl bg-surface-2" />
          ))}
        </div>
      ) : error ? (
        <GlassCard className="p-8 text-center flex flex-col items-center gap-3">
          <AlertTriangle className="w-8 h-8 text-rose-400" />
          <p className="text-sm text-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadAlerts}>
            Retry
          </Button>
        </GlassCard>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <GlassCard className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xs uppercase font-bold text-text-muted">Inactive (&gt;{days}d)</span>
                <div className="text-3xl font-extrabold font-heading text-text mt-1">
                  {data?.inactiveStudents?.length || 0}
                </div>
              </div>
              <Bell className="w-8 h-8 text-amber-400 opacity-80" />
            </GlassCard>

            <GlassCard className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xs uppercase font-bold text-text-muted">Pending Approvals</span>
                <div className="text-3xl font-extrabold font-heading text-text mt-1">
                  {data?.pendingApprovals?.length || 0}
                </div>
              </div>
              <Clock className="w-8 h-8 text-accent opacity-80" />
            </GlassCard>

            <GlassCard className="p-5 flex items-center justify-between">
              <div>
                <span className="text-xs uppercase font-bold text-text-muted">Failed Syncs</span>
                <div className="text-3xl font-extrabold font-heading text-text mt-1">
                  {data?.failedSyncs?.length || 0}
                </div>
              </div>
              <XCircle className="w-8 h-8 text-rose-400 opacity-80" />
            </GlassCard>
          </div>

          {data?.pendingApprovals?.length > 0 && (
            <GlassCard className="p-6">
              <h2 className="text-lg font-bold font-heading text-text mb-4">
                Pending Student Approvals
              </h2>
              <div className="divide-y divide-border">
                {data.pendingApprovals.map((st) => (
                  <div
                    key={st._id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-sm text-text">
                        {st.fullName || st.name}{' '}
                        <span className="font-mono text-xs text-accent">({st.rollNumber})</span>
                      </div>
                      <div className="text-xs text-text-muted">
                        @{st.githubUsername} · {st.department} · {st.batch} · {st.universityEmail}
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={approvingId === st._id}
                      onClick={() => handleApprove(st._id, st.fullName || st.name)}
                    >
                      Approve & Sync
                    </Button>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          <GlassCard className="p-6">
            <h2 className="text-lg font-bold font-heading text-text mb-4">
              At-Risk Inactive Students (No activity in last {days} days)
            </h2>
            {!data?.inactiveStudents?.length ? (
              <div className="py-8 text-center text-sm text-text-muted">
                All active students have recent contributions within the last {days} days.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-text-muted uppercase">
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Roll No</th>
                      <th className="py-2.5 px-3">Dept / Batch</th>
                      <th className="py-2.5 px-3">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.inactiveStudents.map((st) => (
                      <tr key={st.id || st._id} className="hover:bg-surface-2/50">
                        <td className="py-3 px-3 font-semibold text-text">{st.name}</td>
                        <td className="py-3 px-3 font-mono text-text-muted">{st.rollNumber}</td>
                        <td className="py-3 px-3 text-text-muted">
                          {st.department} · {st.batch}
                        </td>
                        <td className="py-3 px-3 text-amber-400">
                          {st.lastActiveAt ? new Date(st.lastActiveAt).toLocaleDateString() : 'Never'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>
        </>
      )}
    </div>
  )
}

export function AdminSyncManagerPage({ notify }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [syncingId, setSyncingId] = useState('')

  const loadSyncOverview = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.getAdminSyncOverview()
      setData(res)
    } catch (err) {
      setError(err.message || 'Failed to load sync overview.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.getAdminSyncOverview()
      .then((res) => {
        if (!active) return
        setData(res)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setError(err.message || 'Failed to load sync overview.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const handleRetryFailed = async () => {
    setRetrying(true)
    try {
      const res = await api.retryFailedAdminSyncs()
      notify?.(`Queued ${res?.retriedCount || 0} student sync(s) for retry.`)
      await loadSyncOverview()
    } catch (err) {
      notify?.(err.message || 'Retry failed.')
    } finally {
      setRetrying(false)
    }
  }

  const handleSyncStudent = async (id, name) => {
    setSyncingId(id)
    try {
      await api.triggerSyncStudent(id)
      notify?.(`Sync started for ${name}.`)
      await loadSyncOverview()
    } catch (err) {
      notify?.(err.message || 'Sync failed.')
    } finally {
      setSyncingId('')
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">
      <PageHeader
        eyebrow="TELEMETRY PIPELINE"
        title="Sync Manager & API Quota"
        description="Inspect per-student GitHub synchronization health, retry failed jobs, and monitor GitHub rate limits."
        action={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={loadSyncOverview}>
              Refresh
            </Button>
            <Button variant="primary" size="sm" loading={retrying} onClick={handleRetryFailed}>
              Retry Failed Syncs
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-surface-2" />
          ))}
        </div>
      ) : error ? (
        <GlassCard className="p-8 text-center flex flex-col items-center gap-3">
          <AlertTriangle className="w-8 h-8 text-rose-400" />
          <p className="text-sm text-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadSyncOverview}>
            Retry
          </Button>
        </GlassCard>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <GlassCard className="p-4 col-span-2 lg:col-span-1">
              <span className="text-[11px] uppercase font-bold text-text-muted">GitHub Quota</span>
              <div className="text-xl font-extrabold font-heading text-text mt-1">
                {data?.rateLimit?.remaining ?? 0} / {data?.rateLimit?.limit ?? 60}
              </div>
              <div className="text-[11px] text-emerald-400 mt-0.5">
                {data?.rateLimit?.badge || 'Active'}
              </div>
            </GlassCard>

            <GlassCard className="p-4">
              <span className="text-[11px] uppercase font-bold text-text-muted">Synced</span>
              <div className="text-2xl font-extrabold font-heading text-emerald-400 mt-1">
                {data?.statusCounts?.synced || 0}
              </div>
            </GlassCard>

            <GlassCard className="p-4">
              <span className="text-[11px] uppercase font-bold text-text-muted">In Progress</span>
              <div className="text-2xl font-extrabold font-heading text-amber-400 mt-1">
                {data?.statusCounts?.in_progress || 0}
              </div>
            </GlassCard>

            <GlassCard className="p-4">
              <span className="text-[11px] uppercase font-bold text-text-muted">Pending</span>
              <div className="text-2xl font-extrabold font-heading text-text mt-1">
                {data?.statusCounts?.pending || 0}
              </div>
            </GlassCard>

            <GlassCard className="p-4">
              <span className="text-[11px] uppercase font-bold text-text-muted">Failed</span>
              <div className="text-2xl font-extrabold font-heading text-rose-400 mt-1">
                {data?.statusCounts?.failed || 0}
              </div>
            </GlassCard>
          </div>

          <GlassCard className="p-6">
            <h2 className="text-lg font-bold font-heading text-text mb-4">
              Per-Student Sync Status
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-text-muted uppercase">
                    <th className="py-2.5 px-3">Student</th>
                    <th className="py-2.5 px-3">GitHub</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Last Synced</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(data?.students || []).map((st) => (
                    <tr key={st._id} className="hover:bg-surface-2/50">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-text">{st.fullName || st.name}</div>
                        <div className="font-mono text-[11px] text-text-muted">{st.rollNumber}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-text-muted">@{st.githubUsername}</td>
                      <td className="py-3 px-3">
                        <Badge
                          size="sm"
                          variant={
                            st.syncStatus === 'synced'
                              ? 'success'
                              : st.syncStatus === 'failed'
                              ? 'danger'
                              : 'warning'
                          }
                        >
                          {st.syncStatus || 'pending'}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-text-muted">
                        {st.lastSyncedAt ? new Date(st.lastSyncedAt).toLocaleString() : 'Not synced yet'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={syncingId === st._id}
                          onClick={() => handleSyncStudent(st._id, st.fullName || st.name)}
                        >
                          Sync Now
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </>
      )}
    </div>
  )
}

export function AdminSettingsPage({ notify }) {
  const [params, setParams] = useSearchParams()
  const activeTab = params.get('tab') || 'general'

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [domainsText, setDomainsText] = useState('gmrit.edu.in, campus.edu')
  const [requireApproval, setRequireApproval] = useState(false)
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(60)
  const [inactivityDays, setInactivityDays] = useState(14)
  const [weights, setWeights] = useState({
    commits: 30,
    pullRequests: 20,
    issues: 10,
    codeReviews: 15,
    repositories: 15,
    activeDays: 10,
  })

  useEffect(() => {
    let active = true
    api.getAdminSettings()
      .then((res) => {
        if (!active || !res) return
        if (Array.isArray(res.allowedEmailDomains)) {
          setDomainsText(res.allowedEmailDomains.join(', '))
        }
        setRequireApproval(Boolean(res.requireApproval))
        setSyncIntervalMinutes(res.syncConfiguration?.syncIntervalMinutes || 60)
        setInactivityDays(res.inactivityRule?.days || 14)
        if (res.scoringWeights) setWeights(res.scoringWeights)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.updateAdminSettings({
        allowedEmailDomains: domainsText,
        requireApproval,
        syncIntervalMinutes,
        inactivityDays,
        scoringWeights: weights,
      })
      notify?.('Platform settings saved successfully.')
    } catch (err) {
      notify?.(err.message || 'Failed to save settings.')
    } finally {
      setSaving(false)
    }
  }

  const tabs = [
    { id: 'general', label: 'Domains & Approval', icon: ShieldCheck },
    { id: 'weights', label: 'Scoring Weights', icon: Sliders },
    { id: 'team', label: 'Team & Faculty', icon: Users },
    { id: 'audit', label: 'Audit Log', icon: Activity },
  ]

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">
      <PageHeader
        eyebrow="ADMINISTRATION"
        title="Platform Settings"
        description="Configure allowed college email domains, approval policy, scoring formula weights, team members, and audit logs."
      />

      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const selected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setParams({ tab: tab.id })}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                selected
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-surface-2 text-text-muted hover:text-text border border-border'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {(activeTab === 'general' || activeTab === 'weights') && (
        <form onSubmit={handleSaveSettings}>
          <GlassCard className="p-6 flex flex-col gap-6 max-w-3xl">
            {loading ? (
              <div className="h-40 rounded-xl bg-surface-2 animate-pulse" />
            ) : activeTab === 'general' ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="allowed-domains" className="text-xs font-bold uppercase tracking-wider text-text-muted">
                    Allowed College Email Domains (comma-separated)
                  </label>
                  <input
                    id="allowed-domains"
                    type="text"
                    value={domainsText}
                    onChange={(e) => setDomainsText(e.target.value)}
                    placeholder="gmrit.edu.in, campus.edu"
                    className="w-full bg-surface-2 border border-border rounded-lg px-3.5 py-2.5 text-sm text-text focus:outline-none focus:border-accent"
                  />
                </div>

                <label className="flex items-start gap-3 p-4 rounded-xl bg-surface-2 border border-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#e11d48] rounded"
                  />
                  <div>
                    <div className="text-sm font-semibold text-text">
                      Require Administrator Approval for New Students
                    </div>
                    <div className="text-xs text-text-muted mt-0.5">
                      When enabled, self-registered students enter a pending state until approved in Students or Alerts.
                    </div>
                  </div>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sync-interval" className="text-xs font-bold uppercase tracking-wider text-text-muted">
                      Sync Interval (minutes)
                    </label>
                    <input
                      id="sync-interval"
                      type="number"
                      min={15}
                      max={1440}
                      value={syncIntervalMinutes}
                      onChange={(e) => setSyncIntervalMinutes(Number(e.target.value))}
                      className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-sm text-text focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="inactivity-days" className="text-xs font-bold uppercase tracking-wider text-text-muted">
                      Inactivity Alert Rule (days)
                    </label>
                    <input
                      id="inactivity-days"
                      type="number"
                      min={1}
                      max={180}
                      value={inactivityDays}
                      onChange={(e) => setInactivityDays(Number(e.target.value))}
                      className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-sm text-text focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <Sparkles className="w-4 h-4 text-accent" />
                  <span>Adjust the weights used to compute cohort rankings and developer scores.</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {Object.entries(weights).map(([key, val]) => (
                    <div key={key} className="p-3.5 rounded-xl bg-surface-2 border border-border">
                      <div className="flex items-center justify-between text-xs font-semibold text-text mb-2">
                        <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                        <span className="font-mono text-accent">{val}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={val}
                        onChange={(e) =>
                          setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                        }
                        className="w-full accent-[#e11d48] cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <Button variant="primary" type="submit" loading={saving}>
                {saving ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </GlassCard>
        </form>
      )}

      {activeTab === 'team' && <AdminFacultyPage notify={notify} />}
      {activeTab === 'audit' && <AdminAuditPage />}
    </div>
  )
}
