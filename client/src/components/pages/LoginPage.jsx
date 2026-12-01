import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  GraduationCap,
  Users,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  Compass,
  Lock,
  KeyRound,
} from 'lucide-react'
import CosmicBackground from '../shared/CosmicBackground'
import Button from '../shared/Button'
import GlassCard from '../shared/GlassCard'
import { Input } from '../shared/Input'
import { Modal } from '../shared/Modal'
import { GithubIcon } from '../layout/SocialIcons'
import { api } from '../../services/api'

export default function LoginPage({ session, setSession, sessionEnded }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState(() =>
    params.get('mode') === 'student' || params.get('error') ? 'student' : 'staff'
  )
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(() => {
    const err = params.get('error')
    if (err === 'not_registered') return "You're not registered yet. Contact your department admin."
    if (err === 'suspended') return 'Your student account is deactivated. Contact your administrator.'
    return ''
  })

  // Mandatory password change state for seeded admin or newly created faculty
  const [mustChangePasswordOpen, setMustChangePasswordOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changePasswordError, setChangePasswordError] = useState('')
  const [changePasswordLoading, setChangePasswordLoading] = useState(false)

  const isMock = import.meta.env.VITE_DATA_SOURCE !== 'http'
  const isDemoEnabled =
    import.meta.env.VITE_DEMO_MODE === 'true' &&
    import.meta.env.MODE !== 'production'

  // Redirect if already logged in and no password change is pending
  useEffect(() => {
    if (session?.user && !session.user.mustChangePassword) {
      navigate(session.user.role === 'student' ? '/student' : '/faculty', {
        replace: true,
      })
    } else if (session?.user?.mustChangePassword) {
      setMustChangePasswordOpen(true)
    }
  }, [session, navigate])

  const finishLogin = async (action) => {
    setLoading(true)
    setError('')
    try {
      const result = await action()
      if (!result.ok) throw new Error(result.message || 'Login failed')
      const nextSession = await api.getSession()
      setSession(nextSession)

      if (nextSession?.user?.mustChangePassword) {
        setMustChangePasswordOpen(true)
        return
      }

      const next = params.get('next')
      const allowedStudent = next?.startsWith('/student')
      const allowedFaculty = next?.startsWith('/faculty') || next?.startsWith('/admin')
      navigate(
        next &&
          ((nextSession?.user?.role === 'student' && allowedStudent) ||
            (nextSession?.user?.role !== 'student' && allowedFaculty))
          ? next
          : nextSession?.user?.role === 'student'
          ? '/student'
          : '/faculty',
        { replace: true }
      )
    } catch (err) {
      setError(err.message || 'Invalid credentials')
    } finally {
      setLoading(false)
    }
  }

  const submitStaff = (e) => {
    e.preventDefault()
    setError('')
    if (!username.trim()) return setError('Enter your username or college email.')
    if (!password) return setError('Enter your password.')

    finishLogin(() =>
      api.facultyLogin({
        username: username.trim(),
        email: username.trim(),
        password,
      })
    )
  }

  const handlePasswordChangeSubmit = async (e) => {
    e.preventDefault()
    setChangePasswordError('')

    if (!currentPassword) {
      return setChangePasswordError('Please enter your current temporary password.')
    }
    if (newPassword.length < 12) {
      return setChangePasswordError('New password must be at least 12 characters long.')
    }
    if (newPassword !== confirmPassword) {
      return setChangePasswordError('New passwords do not match.')
    }

    setChangePasswordLoading(true)
    try {
      const res = await api.changePassword({
        currentPassword,
        newPassword,
      })
      if (!res.ok) throw new Error(res.message || 'Failed to update password')

      setMustChangePasswordOpen(false)
      const refreshed = await api.getSession()
      setSession(refreshed)
      navigate('/faculty', { replace: true })
    } catch (err) {
      setChangePasswordError(err.message || 'Failed to update password')
    } finally {
      setChangePasswordLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen bg-bg text-text flex flex-col justify-between font-sans selection:bg-[#c8102e] selection:text-white">
      <CosmicBackground variant="full">
        {/* Top Minimal Brand Bar */}
        <div className="w-full max-w-7xl mx-auto px-6 py-6 flex items-center justify-between">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-extrabold text-2xl font-sans tracking-tight text-white hover:opacity-90"
          >
            <span className="p-1.5 rounded-lg bg-[#c8102e]/60 border border-white/20">
              <Compass className="w-5 h-5 text-white" />
            </span>
            <span>
              GitHub Insight<span className="text-[#ff4d6a]">.</span>
            </span>
          </Link>

          <Link
            to="/"
            className="text-xs uppercase font-bold tracking-wider text-white/70 hover:text-white"
          >
            Back to Home
          </Link>
        </div>

        {/* Centered Glass Card Form */}
        <div className="flex-1 flex flex-col items-center justify-center px-4 py-12 md:py-16">
          <GlassCard
            hoverable={false}
            className="w-full max-w-md p-8 md:p-10 bg-surface border-border shadow-2xl backdrop-blur-2xl text-text"
          >
            {sessionEnded && (
              <div className="mb-5 p-3 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs">
                Your session ended. Please sign in again.
              </div>
            )}

            <div className="text-center mb-7">
              <span className="section-eyebrow text-accent font-semibold">PORTAL ACCESS</span>
              <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
                Sign in to Campus
              </h1>
              <p className="text-xs text-text-muted mt-1">
                Select your academic access role to proceed
              </p>
            </div>

            {/* Role Switcher Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-surface-2 border border-border mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('staff')
                  setError('')
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold font-sans transition-all cursor-pointer ${
                  mode === 'staff'
                    ? 'bg-accent text-white shadow-md'
                    : 'text-text-muted hover:text-text hover:bg-surface'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin / Faculty Portal</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('student')
                  setError('')
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold font-sans transition-all cursor-pointer ${
                  mode === 'student'
                    ? 'bg-accent text-white shadow-md'
                    : 'text-text-muted hover:text-text hover:bg-surface'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span>Student Login</span>
              </button>
            </div>

            {/* Tab 1: Admin / Faculty Portal Form */}
            {mode === 'staff' ? (
              <form onSubmit={submitStaff} className="flex flex-col gap-4">
                <Input
                  label="Username or Institutional Email"
                  type="text"
                  placeholder="e.g. campus_admin or faculty@gmrit.edu.in"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans">
                      Password
                    </label>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 text-text-muted hover:text-text p-1"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="md"
                  type="submit"
                  loading={loading}
                  className="w-full mt-2 py-3"
                >
                  {loading ? 'Authenticating...' : 'Sign in to Staff Portal'}
                </Button>

                <p className="text-xs text-text-muted text-center mt-1">
                  Department administrators enroll students and manage telemetry; faculty mentors view cohorts.
                </p>
              </form>
            ) : (
              /* Tab 2: Student Login with GitHub */
              <div className="flex flex-col gap-5">
                <Button
                  variant="primary"
                  size="lg"
                  loading={loading}
                  onClick={() => {
                    if (isMock) {
                      finishLogin(() => api.startGithubLogin())
                    } else {
                      window.location.href = '/api/auth/github'
                    }
                  }}
                  className="w-full py-3.5"
                  icon={GithubIcon}
                >
                  Continue with GitHub
                </Button>

                <div className="p-4 rounded-[10px] bg-surface-2 border border-border flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-text-muted leading-relaxed">
                    Students already enrolled by their department admin claim their account via GitHub authentication. We only track public contributions from repositories assigned by your institution.
                  </p>
                </div>
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div className="mt-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Demo Accounts Quick-Login Helper - Only shown when DEMO_MODE=true, never in production */}
            {isDemoEnabled && (
              <div className="mt-6 pt-5 border-t border-border flex flex-col gap-2">
                <span className="font-body text-label uppercase tracking-label text-text-muted font-semibold text-center">
                  Demo Fast-Sign In (Demo Mode Active)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => finishLogin(() => api.startGithubLogin())}
                    className="py-1.5 px-2 rounded-md bg-surface-2 hover:bg-surface-2/80 border border-border text-xs text-text transition-colors font-medium cursor-pointer"
                  >
                    Student Demo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      finishLogin(() =>
                        api.facultyLogin({
                          username: 'faculty@campus.edu',
                          password: 'campus123',
                        })
                      )
                    }
                    className="py-1.5 px-2 rounded-md bg-surface-2 hover:bg-surface-2/80 border border-border text-xs text-text transition-colors font-medium cursor-pointer"
                  >
                    Faculty Demo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      finishLogin(() =>
                        api.facultyLogin({
                          username: 'campus_admin',
                          password: 'CampusAdmin#2026!Secured',
                        })
                      )
                    }
                    className="py-1.5 px-2 rounded-md bg-surface-2 hover:bg-surface-2/80 border border-border text-xs text-text transition-colors font-medium cursor-pointer"
                  >
                    Admin Demo
                  </button>
                </div>
              </div>
            )}
          </GlassCard>

          {/* Under form informational notice - Replacing public registration link */}
          <p className="text-center text-xs text-text-muted mt-5">
            New student? Ask your department admin to enroll you.
          </p>
        </div>

        {/* Footer */}
        <div className="w-full text-center py-6 text-text-muted text-xs font-sans">
          Protected by Campus Authentication & Data Privacy Policies.
        </div>
      </CosmicBackground>

      {/* Mandatory Change Password Modal */}
      <Modal
        isOpen={mustChangePasswordOpen}
        onClose={() => {}}
        title="Password Update Required"
        subtitle="Please configure a secure personal password to continue."
      >
        <form onSubmit={handlePasswordChangeSubmit} className="flex flex-col gap-4 text-text">
          <p className="text-xs text-text-muted">
            Your account was initialized with a temporary or default credential. For security compliance, set a strong 12+ character password.
          </p>

          <Input
            label="Current Temporary Password"
            type="password"
            placeholder="••••••••••••"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />

          <Input
            label="New Password (12+ characters)"
            type="password"
            placeholder="••••••••••••"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />

          <Input
            label="Confirm New Password"
            type="password"
            placeholder="••••••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />

          {changePasswordError && (
            <div className="p-2.5 rounded-lg bg-[#fb7185]/15 border border-[#fb7185]/30 text-[#fb7185] text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{changePasswordError}</span>
            </div>
          )}

          <Button
            variant="primary"
            size="md"
            type="submit"
            loading={changePasswordLoading}
            className="w-full mt-2"
          >
            Update Password & Access Portal
          </Button>
        </form>
      </Modal>
    </div>
  )
}
