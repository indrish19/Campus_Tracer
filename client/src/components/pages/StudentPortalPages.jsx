import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../services/api'
import { useStudentContributions } from '../../hooks/useCampusData'
import { ContributionHeatmap } from '../ContributionActivity'
import { Badge, Button, GlassCard, Modal, PageHeader } from '../shared'

export function StudentContributionsPage({ session, notify }) {
  const query = useStudentContributions(session?.user?.id)

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto pb-12">
      <PageHeader
        eyebrow="PERSONAL ACTIVITY"
        title="My Contribution Graph"
        description="Your daily and weekly GitHub commit & pull request activity across the year."
        action={
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            onClick={async () => {
              try {
                await api.triggerSyncStudent(session?.user?.id)
                notify?.('Sync started! Refreshing your contribution graph...')
                query.refetch?.()
              } catch (err) {
                notify?.(err.message || 'Sync triggered.')
              }
            }}
          >
            Re-sync Graph
          </Button>
        }
      />

      <GlassCard className="p-6">
        {query.isPending ? (
          <div className="h-52 rounded-xl bg-surface-2 animate-pulse" />
        ) : query.isError ? (
          <div className="py-8 text-center flex flex-col items-center gap-3">
            <AlertTriangle className="w-7 h-7 text-rose-400" />
            <p className="text-sm text-text">Could not load your contribution calendar.</p>
            <Button variant="secondary" size="sm" onClick={() => query.refetch?.()}>
              Retry
            </Button>
          </div>
        ) : (
          <ContributionHeatmap days={query.data?.days || []} />
        )}
      </GlassCard>
    </div>
  )
}

export function StudentAchievementsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadBadges = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.getMyAchievements()
      setData(res)
    } catch (err) {
      setError(err.message || 'Failed to load achievements.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.getMyAchievements()
      .then((res) => {
        if (!active) return
        setData(res)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setError(err.message || 'Failed to load achievements.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto pb-12">
      <PageHeader
        eyebrow="MILESTONES & BADGES"
        title="My Achievements"
        description={
          data
            ? `Unlocked ${data.unlockedCount} of ${data.totalCount} campus developer badges.`
            : 'Unlock badges as you push commits, open pull requests, and build streaks.'
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-40 rounded-xl bg-surface-2" />
          ))}
        </div>
      ) : error ? (
        <GlassCard className="p-8 text-center flex flex-col items-center gap-3">
          <AlertTriangle className="w-8 h-8 text-rose-400" />
          <p className="text-sm text-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadBadges}>
            Retry
          </Button>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(data?.badges || []).map((badge) => {
            const pct = Math.min(100, Math.round((badge.progress / Math.max(1, badge.target)) * 100))
            return (
              <GlassCard
                key={badge.id}
                className={`p-5 flex flex-col justify-between gap-4 border ${
                  badge.unlocked
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-border opacity-85'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                        badge.unlocked
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                          : 'bg-surface-2 border-border text-text-muted'
                      }`}
                    >
                      {badge.unlocked ? <Award className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
                    </div>
                    <Badge size="sm" variant={badge.unlocked ? 'success' : 'neutral'}>
                      {badge.unlocked ? 'Unlocked' : badge.category}
                    </Badge>
                  </div>

                  <h2 className="font-heading font-bold text-sm text-text">{badge.title}</h2>
                  <p className="text-xs text-text-muted mt-1 leading-relaxed">
                    {badge.description}
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-mono text-text-muted mb-1">
                    <span>Progress</span>
                    <span>
                      {badge.progress}/{badge.target}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        badge.unlocked ? 'bg-emerald-400' : 'bg-accent'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </GlassCard>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function StudentSettingsPage({ session, setSession, notify }) {
  const navigate = useNavigate()
  const user = session?.user || {}

  const [showOnLeaderboard, setShowOnLeaderboard] = useState(user.showOnLeaderboard !== false)
  const [weeklyGoal, setWeeklyGoal] = useState(user.weeklyGoal || 10)
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [revokingGithub, setRevokingGithub] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [changingPw, setChangingPw] = useState(false)

  const [passport, setPassport] = useState(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    api.getPrivacy?.().then((res) => setPassport(res)).catch(() => {})
  }, [])

  const handleSavePrefs = async (e) => {
    e.preventDefault()
    setSavingPrefs(true)
    try {
      await api.updateMyPreferences({ showOnLeaderboard, weeklyGoal })
      notify?.('Privacy and weekly goal preferences saved.')
    } catch (err) {
      notify?.(err.message || 'Could not update preferences.')
    } finally {
      setSavingPrefs(false)
    }
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    setChangingPw(true)
    try {
      await api.changePassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      notify?.('Password updated! Please sign in again with your new password.')
      setSession(null)
      navigate('/login', { replace: true })
    } catch (err) {
      notify?.(err.message || 'Password update failed.')
    } finally {
      setChangingPw(false)
    }
  }

  const handleDownloadData = async () => {
    try {
      const dump = await api.exportMyData()
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `campus-data-${user.rollNo || 'student'}.json`
      a.click()
      URL.revokeObjectURL(url)
      notify?.('Downloaded your personal GitHub Insight data archive.')
    } catch (err) {
      notify?.(err.message || 'Export failed.')
    }
  }

  const handleDeleteAccount = async () => {
    setDeleting(true)
    try {
      await api.deleteMyAccount()
      setSession(null)
      navigate('/login?ended=1', { replace: true })
    } catch (err) {
      notify?.(err.message || 'Account deletion failed.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto pb-12">
      <PageHeader
        eyebrow="PROFILE & PRIVACY"
        title="Profile, Settings & Data Passport"
        description="Manage your GitHub verification, leaderboard visibility, security, and personal data controls."
      />

      {/* GitHub Connection Card */}
      <GlassCard className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {user.avatar && (
            <img src={user.avatar} alt="" className="w-12 h-12 rounded-full border border-accent object-cover" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold font-heading text-text">{user.name}</h2>
              {user.githubVerified !== false ? (
                <Badge size="sm" variant="success">
                  <CheckCircle2 className="w-3 h-3 inline mr-1" />
                  GitHub Verified
                </Badge>
              ) : (
                <Badge size="sm" variant="warning">
                  <AlertTriangle className="w-3 h-3 inline mr-1" />
                  Verification Revoked
                </Badge>
              )}
            </div>
            <div className="text-xs text-text-muted mt-0.5 font-mono">
              @{user.githubUsername || user.username} · {user.rollNo} · {user.email}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`https://github.com/${user.githubUsername || user.username}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-surface-2 border border-border text-text hover:bg-surface"
          >
            <span>GitHub Profile</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <Button
            variant="primary"
            size="sm"
            icon={RefreshCw}
            loading={syncing}
            onClick={async () => {
              setSyncing(true)
              try {
                await api.triggerSyncStudent(user.id)
                notify?.('GitHub re-sync triggered cleanly.')
              } catch (err) {
                notify?.(err.message || 'Sync error.')
              } finally {
                setSyncing(false)
              }
            }}
          >
            Re-sync Now
          </Button>
          {user.githubVerified !== false ? (
            <Button
              variant="secondary"
              size="sm"
              loading={revokingGithub}
              onClick={async () => {
                setRevokingGithub(true)
                try {
                  await api.disconnectGithub()
                  const updated = await api.getSession()
                  setSession?.(updated)
                  notify?.('GitHub OAuth token revoked. Click Re-verify on GitHub anytime to reconnect.')
                } catch (err) {
                  notify?.(err.message || 'Could not disconnect GitHub.')
                } finally {
                  setRevokingGithub(false)
                }
              }}
            >
              Disconnect GitHub
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const rawBase = (
                  import.meta.env.VITE_API_URL ||
                  import.meta.env.VITE_API_BASE_URL ||
                  '/api'
                ).replace(/\/+$/, '')
                window.location.href = `${rawBase}/auth/github/start?intent=login&delivery=redirect`
              }}
            >
              Re-verify on GitHub
            </Button>
          )}
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Privacy & Weekly Goal */}
        <GlassCard className="p-6">
          <h2 className="text-base font-bold font-heading text-text mb-4">
            Privacy & Weekly Goal
          </h2>
          <form onSubmit={handleSavePrefs} className="flex flex-col gap-4">
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-2 border border-border cursor-pointer">
              <input
                type="checkbox"
                checked={showOnLeaderboard}
                onChange={(e) => setShowOnLeaderboard(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#e11d48] rounded"
              />
              <div>
                <div className="text-sm font-semibold text-text">Show my name on Leaderboard</div>
                <div className="text-xs text-text-muted mt-0.5">
                  When turned off, your peers see an anonymous rank instead of your name and handle.
                </div>
              </div>
            </label>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="weekly-goal" className="text-xs font-bold uppercase tracking-wider text-text-muted">
                Weekly Commit Goal
              </label>
              <input
                id="weekly-goal"
                type="number"
                min={1}
                max={200}
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(Number(e.target.value))}
                className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-sm text-text focus:outline-none focus:border-accent"
              />
            </div>

            <Button variant="primary" size="sm" type="submit" loading={savingPrefs}>
              Save Preferences
            </Button>
          </form>
        </GlassCard>

        {/* Security & Password */}
        <GlassCard className="p-6 flex flex-col justify-between gap-4">
          <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
            <div className="flex items-center gap-2 mb-1">
              <KeyRound className="w-4 h-4 text-accent" />
              <h2 className="text-base font-bold font-heading text-text">Change Password</h2>
            </div>
            <input
              type="password"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-sm text-text focus:outline-none focus:border-accent"
            />
            <input
              type="password"
              placeholder="New password (8+ chars, upper/lower/number)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-sm text-text focus:outline-none focus:border-accent"
            />
            <Button variant="secondary" size="sm" type="submit" loading={changingPw}>
              Update Password
            </Button>
          </form>

          <div className="pt-3 border-t border-border">
            <Button
              variant="ghost"
              size="sm"
              icon={LogOut}
              onClick={async () => {
                await api.logoutEverywhere()
                setSession(null)
                navigate('/login?ended=1', { replace: true })
              }}
              className="text-rose-400 hover:text-rose-300 w-full justify-start"
            >
              Sign out from all devices
            </Button>
          </div>
        </GlassCard>
      </div>

      {/* Data Passport */}
      <GlassCard className="p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          <h2 className="text-base font-bold font-heading text-text">My Data Passport</h2>
        </div>
        <p className="text-xs text-text-muted leading-relaxed">
          Collected telemetry includes only your verified public GitHub repositories, commits, pull requests, issues, and language statistics. Access tokens are encrypted with AES-256-GCM.
          {passport?.dataCollected && (
            <span className="block mt-1 font-mono text-text">
              Tracked: {passport.dataCollected.commitsTracked || 0} commits · {passport.dataCollected.repositoriesSelected || 0} repos · {passport.dataCollected.dailyContributionRecords || 0} contribution days
            </span>
          )}
        </p>

        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" size="sm" icon={Download} onClick={handleDownloadData}>
            Download My Data (JSON)
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={Trash2}
            onClick={() => setDeleteConfirmOpen(true)}
          >
            Delete My Account & Data
          </Button>
        </div>
      </GlassCard>

      <Modal
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete Your Campus Account?"
        subtitle="This removes your synced telemetry and closes your student account."
      >
        <div className="flex flex-col gap-4 text-xs text-text-muted">
          <p>
            Are you sure? All your synced repositories, commits, contributions, and credentials will be removed from GitHub Insight Campus.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={deleting} onClick={handleDeleteAccount}>
              Confirm Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
