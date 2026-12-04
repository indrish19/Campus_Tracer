import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  GraduationCap,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react'
import CosmicBackground from '../shared/CosmicBackground'
import BrandLogo from '../shared/BrandLogo'
import Button from '../shared/Button'
import GlassCard from '../shared/GlassCard'
import { Input } from '../shared/Input'
import { Modal } from '../shared/Modal'
import { GithubIcon } from '../layout/SocialIcons'
import { api } from '../../services/api'

const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  '/api'
).replace(/\/+$/, '')

export default function LoginPage({ session, setSession, sessionEnded }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState(() =>
    params.get('mode') === 'staff' || params.get('mode') === 'admin'
      ? 'staff'
      : 'student'
  )

  // Staff portal state (UI hint only - server determines actual role)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // Student login state (UI hint only - server determines actual role)
  const [studentIdentifier, setStudentIdentifier] = useState('')
  const [studentPassword, setStudentPassword] = useState('')
  const [showStudentPassword, setShowStudentPassword] = useState(false)

  // Shared UI status state
  const [loading, setLoading] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [errorCode, setErrorCode] = useState('')
  const [error, setError] = useState(() => {
    const err = params.get('error')
    if (err === 'CREATE_ACCOUNT_FIRST') {
      return 'Create your account first before signing in with GitHub.'
    }
    if (err === 'OAUTH_UNCONFIGURED' || err === 'github_oauth_unconfigured') {
      return 'GitHub OAuth is not configured yet (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET missing or placeholder).'
    }
    if (err === 'ACCESS_DENIED' || err === 'oauth_denied') {
      return 'You denied access on GitHub. Click Continue with GitHub to try again.'
    }
    if (err === 'STATE_INVALID_OR_REPLAYED') {
      return 'OAuth login session expired or already used. Please try again.'
    }
    if (err === 'GITHUB_RATE_LIMITED' || err === 'GITHUB_UNREACHABLE') {
      return 'GitHub is unreachable or rate limited. Try again.'
    }
    if (err === 'REDIRECT_URI_MISMATCH') {
      return 'GitHub OAuth callback URL mismatch. Contact administrator.'
    }
    if (err === 'OAUTH_FAILED' || err === 'oauth_failed') {
      return 'GitHub sign-in failed. Please verify the OAuth callback URL and try again.'
    }
    if (err === 'SUSPENDED' || err === 'suspended') {
      return 'Your student account is suspended. Contact your administrator.'
    }
    return ''
  })
  const sessionExpired = params.get('expired') === '1'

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
      navigate(session.user.role === 'student' ? '/student/home' : '/admin/dashboard', {
        replace: true,
      })
    } else if (session?.user?.mustChangePassword) {
      setMustChangePasswordOpen(true)
    }
  }, [session, navigate])

  const clearErrors = () => {
    setError('')
    setErrorCode('')
    setFieldErrors({})
  }

  const finishLogin = async (action) => {
    setLoading(true)
    clearErrors()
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
          ? '/student/home'
          : '/admin/dashboard',
        { replace: true }
      )
    } catch (err) {
      setError(err.message || 'Invalid credentials')
    } finally {
      setLoading(false)
    }
  }

  const completeServerAuth = async (data) => {
    const token = data?.data?.token || data?.token
    if (typeof window !== 'undefined' && token) {
      localStorage.setItem('token', token)
    }
    const nextSession = await api.getSession()
    setSession(nextSession)
    if (typeof window !== 'undefined') {
      if (data?.portalMismatch) {
        const resolvedRole = (data.role || nextSession?.user?.role || 'student').toLowerCase()
        const roleLabel = resolvedRole === 'student' ? 'Student' : resolvedRole === 'admin' ? 'Admin' : 'Faculty'
        sessionStorage.setItem('campus_login_toast', `Signed in as ${roleLabel}`)
      }
      window.dispatchEvent(new Event('campus-session-updated'))
    }

    if (nextSession?.user?.mustChangePassword) {
      setMustChangePasswordOpen(true)
      return
    }

    const resolvedRole = data?.role || nextSession?.user?.role || 'student'
    const defaultTarget = resolvedRole === 'student' ? '/student/home' : '/admin/dashboard'
    const next = params.get('next')
    const canUseNext =
      next &&
      ((resolvedRole === 'student' && next.startsWith('/student')) ||
        (resolvedRole !== 'student' && (next.startsWith('/admin') || next.startsWith('/faculty'))))
    navigate(canUseNext ? next : defaultTarget, { replace: true })
  }

  const submitUnifiedLogin = async (identifierValue, passwordValue, hintMode) => {
    clearErrors()
    setLoading(true)

    let response
    let data = {}
    try {
      response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          identifier: identifierValue.trim(),
          password: passwordValue,
          portalHint: hintMode,
        }),
      })
      data = await response.json().catch(() => ({}))
    } catch {
      setError("Can't reach the server. Check your connection and try again.")
      setLoading(false)
      return
    }

    try {
      if (response.status === 422) {
        if (data.errors && Object.keys(data.errors).length > 0) {
          setFieldErrors(data.errors)
        } else {
          setError(data.message || 'Please check your input and try again.')
        }
        return
      }

      if (!response.ok) {
        setErrorCode(data.code || '')
        setError(data.message || 'Unable to log in. Please try again.')
        return
      }

      await completeServerAuth(data)
    } catch (err) {
      setError(err.message || 'Unable to complete login. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const submitStudentLogin = async (e) => {
    e.preventDefault()
    await submitUnifiedLogin(studentIdentifier, studentPassword, 'student')
  }

  const submitStaff = async (e) => {
    e.preventDefault()
    if (isMock) {
      finishLogin(() =>
        api.facultyLogin({
          username: username.trim(),
          email: username.trim(),
          password,
        })
      )
      return
    }
    await submitUnifiedLogin(username, password, 'staff')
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
      navigate('/admin/dashboard', { replace: true })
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
            <BrandLogo className="w-7 h-7 shrink-0" />
            <span>
              Campus <span className="text-[#ff4d6a]">Tracer</span>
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
            {(sessionEnded || sessionExpired) && (
              <div className="mb-5 p-3 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs">
                {sessionExpired
                  ? 'Your session expired for security. Please sign in again.'
                  : 'Your session ended. Please sign in again.'}
              </div>
            )}

            <div className="text-center mb-7">
              <div className="flex justify-center mb-3">
                <BrandLogo className="w-11 h-11" />
              </div>
              <span className="section-eyebrow text-accent font-semibold">PORTAL ACCESS</span>
              <h1 className="font-heading text-2xl md:text-3xl font-extrabold text-text tracking-tight">
                Sign in to Campus Tracer
              </h1>
              <p className="text-xs text-text-muted mt-1">
                Sign in with your account — the server automatically routes your role
              </p>
            </div>

            {/* Role Switcher Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-surface-2 border border-border mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('staff')
                  clearErrors()
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold font-sans transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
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
                  clearErrors()
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold font-sans transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
                  mode === 'student'
                    ? 'bg-accent text-white shadow-md'
                    : 'text-text-muted hover:text-text hover:bg-surface'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span>Student Login</span>
              </button>
            </div>

            {/* Top Form Error Banner */}
            {error && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex flex-col gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
                {errorCode === 'PENDING_APPROVAL' && (
                  <Link
                    to="/pending-approval"
                    className="self-start ml-6 text-xs font-bold text-white bg-accent hover:bg-rose-700 px-3 py-1 rounded-md transition-colors"
                  >
                    View approval status
                  </Link>
                )}
                {(errorCode === 'NOT_REGISTERED' || errorCode === 'GITHUB_UNVERIFIED') && (
                  <Link
                    to="/register"
                    className="self-start ml-6 text-xs font-bold text-white bg-accent hover:bg-rose-700 px-3 py-1 rounded-md transition-colors"
                  >
                    Create / Verify Account
                  </Link>
                )}
              </div>
            )}

            {/* Tab 1: Admin / Faculty UI Hint Form */}
            {mode === 'staff' ? (
              <form onSubmit={submitStaff} className="flex flex-col gap-4" noValidate>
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
                    <label className="text-xs uppercase font-bold tracking-wider text-text-muted font-sans">
                      Password
                    </label>
                    <Link to="/forgot-password" className="text-xs text-accent hover:underline font-medium">
                      Forgot password?
                    </Link>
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
                  disabled={loading}
                  className="w-full mt-2 py-3"
                >
                  {loading ? 'Authenticating...' : 'Sign in to Portal'}
                </Button>
              </form>
            ) : (
              /* Tab 2: Student Login Form */
              <div className="flex flex-col gap-4">
                <form onSubmit={submitStudentLogin} className="flex flex-col gap-4" noValidate>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="student-identifier"
                      className="text-xs uppercase font-bold tracking-wider text-text-muted font-sans"
                    >
                      Roll number or email
                    </label>
                    <input
                      id="student-identifier"
                      name="identifier"
                      type="text"
                      autoComplete="username"
                      placeholder="e.g. 24341A05C3 or 24341a05c3@gmrit.edu.in"
                      value={studentIdentifier}
                      onChange={(e) => setStudentIdentifier(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.identifier)}
                      aria-describedby={
                        fieldErrors.identifier ? 'student-identifier-error' : undefined
                      }
                      className={`w-full bg-surface-2 border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:outline-none focus:ring-2 ${
                        fieldErrors.identifier
                          ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
                          : 'border-border focus:border-accent focus:ring-accent/40'
                      }`}
                    />
                    {fieldErrors.identifier && (
                      <p id="student-identifier-error" className="text-xs text-rose-400">
                        {fieldErrors.identifier[0]}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="student-password"
                        className="text-xs uppercase font-bold tracking-wider text-text-muted font-sans"
                      >
                        Password
                      </label>
                      <Link to="/forgot-password" className="text-xs text-accent hover:underline font-medium">
                        Forgot password?
                      </Link>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        id="student-password"
                        name="password"
                        type={showStudentPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        value={studentPassword}
                        onChange={(e) => setStudentPassword(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={
                          fieldErrors.password ? 'student-password-error' : undefined
                        }
                        className={`w-full bg-surface-2 border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:outline-none focus:ring-2 pr-10 ${
                          fieldErrors.password
                            ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
                            : 'border-border focus:border-accent focus:ring-accent/40'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowStudentPassword(!showStudentPassword)}
                        className="absolute right-3 text-text-muted hover:text-text p-1 rounded focus-visible:outline-2 focus-visible:outline-accent"
                        aria-label={showStudentPassword ? 'Hide password' : 'Show password'}
                      >
                        {showStudentPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <p id="student-password-error" className="text-xs text-rose-400">
                        {fieldErrors.password[0]}
                      </p>
                    )}
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    type="submit"
                    loading={loading}
                    disabled={loading}
                    className="w-full mt-1 py-3"
                  >
                    {loading ? 'Logging in...' : 'Log in'}
                  </Button>
                </form>

                {/* Divider */}
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-border" />
                  <span className="shrink mx-3 text-xs uppercase tracking-wider text-text-muted">
                    or
                  </span>
                  <div className="flex-grow border-t border-border" />
                </div>

                <Button
                  variant="secondary"
                  size="lg"
                  loading={loading}
                  disabled={loading}
                  onClick={() => {
                    if (isMock) {
                      finishLogin(() => api.startGithubLogin())
                    } else {
                      window.location.href = `${API_URL}/auth/github/start?intent=login&delivery=redirect`
                    }
                  }}
                  className="w-full py-3"
                  icon={GithubIcon}
                >
                  Continue with GitHub
                </Button>
              </div>
            )}

            {/* Self-Registration Link INSIDE Card */}
            <div className="mt-6 pt-4 border-t border-border text-center text-xs text-text-muted">
              New student?{' '}
              <Link
                to="/register"
                className="text-accent hover:underline font-semibold focus-visible:outline-2 focus-visible:outline-accent rounded"
              >
                Create your account & verify GitHub →
              </Link>
            </div>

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
                          password: 'CampusAdmin2k26',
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
