import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  GraduationCap,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  Compass,
  CheckCircle2,
  Circle,
} from 'lucide-react'
import CosmicBackground from '../shared/CosmicBackground'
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
    params.get('mode') === 'student' ||
    params.get('mode') === 'register' ||
    params.get('error')
      ? 'student'
      : 'staff'
  )
  const [studentView, setStudentView] = useState(() =>
    params.get('mode') === 'register' ? 'register' : 'login'
  )

  // Staff portal state
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // Student login state
  const [studentIdentifier, setStudentIdentifier] = useState('')
  const [studentPassword, setStudentPassword] = useState('')
  const [showStudentPassword, setShowStudentPassword] = useState(false)

  // Student register (claim) state
  const [regRollNo, setRegRollNo] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regConfirmPassword, setRegConfirmPassword] = useState('')
  const [showRegPassword, setShowRegPassword] = useState(false)
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false)

  // Shared UI status state
  const [loading, setLoading] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [errorCode, setErrorCode] = useState('')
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

  const clearErrors = () => {
    setError('')
    setErrorCode('')
    setFieldErrors({})
  }

  const switchStudentView = (targetView, prefillValue = '') => {
    clearErrors()
    if (targetView === 'register' && prefillValue) {
      const trimmed = prefillValue.trim()
      if (trimmed.includes('@')) {
        setRegEmail(trimmed.toLowerCase())
      } else if (trimmed) {
        setRegRollNo(trimmed.toUpperCase())
      }
    } else if (targetView === 'login' && prefillValue) {
      setStudentIdentifier(prefillValue.trim())
    }
    setStudentView(targetView)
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

  const completeStudentAuth = async (data) => {
    const token = data?.data?.token || data?.token
    if (typeof window !== 'undefined' && token) {
      localStorage.setItem('token', token)
    }
    const nextSession = await api.getSession()
    setSession(nextSession)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('campus-session-updated'))
    }
    const next = params.get('next')
    const target = next && next.startsWith('/student') ? next : '/student'
    navigate(target, { replace: true })
  }

  const submitStudentLogin = async (e) => {
    e.preventDefault()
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
          identifier: studentIdentifier.trim(),
          password: studentPassword,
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

      await completeStudentAuth(data)
    } catch (err) {
      setError(err.message || 'Unable to complete login. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const submitStudentRegister = async (e) => {
    e.preventDefault()
    clearErrors()
    setLoading(true)

    let response
    let data = {}
    try {
      response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          rollNo: regRollNo.trim().toUpperCase(),
          email: regEmail.trim().toLowerCase(),
          password: regPassword,
          confirmPassword: regConfirmPassword,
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
        setError(data.message || 'Unable to register account. Please try again.')
        return
      }

      await completeStudentAuth(data)
    } catch (err) {
      setError(err.message || 'Unable to complete registration. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const submitStaff = (e) => {
    e.preventDefault()
    clearErrors()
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

  const passwordChecks = [
    { label: '8+ characters', met: regPassword.length >= 8 },
    { label: 'Uppercase letter', met: /[A-Z]/.test(regPassword) },
    { label: 'Lowercase letter', met: /[a-z]/.test(regPassword) },
    { label: 'Number', met: /[0-9]/.test(regPassword) },
  ]

  const isStudentRegisterMode = mode === 'student' && studentView === 'register'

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
              <h1 className="font-heading text-2xl md:text-3xl font-extrabold text-white tracking-tight">
                {isStudentRegisterMode ? 'Register your account' : 'Sign in to Campus'}
              </h1>
              <p className="text-xs text-text-muted mt-1">
                {isStudentRegisterMode
                  ? 'Claim the account your department admin created for you.'
                  : 'Select your academic access role to proceed'}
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

            {/* Top Form Error Banner (for non-422 errors) */}
            {error && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex flex-col gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
                {mode === 'student' && errorCode === 'NOT_REGISTERED' && (
                  <button
                    type="button"
                    onClick={() => switchStudentView('register', studentIdentifier)}
                    className="self-start ml-6 text-xs font-bold text-white bg-accent hover:bg-rose-700 px-3 py-1 rounded-md transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                  >
                    Register now
                  </button>
                )}
                {mode === 'student' && errorCode === 'ALREADY_REGISTERED' && (
                  <button
                    type="button"
                    onClick={() => switchStudentView('login', regRollNo || regEmail)}
                    className="self-start ml-6 text-xs font-bold text-white bg-accent hover:bg-rose-700 px-3 py-1 rounded-md transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                  >
                    Go to login
                  </button>
                )}
              </div>
            )}

            {/* Tab 1: Admin / Faculty Portal Form (Unchanged) */}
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
            ) : studentView === 'login' ? (
              /* Tab 2A: Student Login Mode */
              <div className="flex flex-col gap-4">
                <form onSubmit={submitStudentLogin} className="flex flex-col gap-4" noValidate>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="student-identifier"
                      className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans"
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
                    <label
                      htmlFor="student-password"
                      className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans"
                    >
                      Password
                    </label>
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
                      window.location.href = `${API_URL}/auth/github`
                    }
                  }}
                  className="w-full py-3"
                  icon={GithubIcon}
                >
                  Continue with GitHub
                </Button>
              </div>
            ) : (
              /* Tab 2B: Student Register (Account Claim) Mode */
              <form onSubmit={submitStudentRegister} className="flex flex-col gap-4" noValidate>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-rollno"
                    className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans"
                  >
                    Roll number
                  </label>
                  <input
                    id="reg-rollno"
                    name="rollNo"
                    type="text"
                    placeholder="e.g. 24341A05C3"
                    value={regRollNo}
                    onChange={(e) => setRegRollNo(e.target.value.toUpperCase())}
                    aria-invalid={Boolean(fieldErrors.rollNo)}
                    aria-describedby={fieldErrors.rollNo ? 'reg-rollno-error' : undefined}
                    className={`w-full bg-surface-2 border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:outline-none focus:ring-2 ${
                      fieldErrors.rollNo
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
                        : 'border-border focus:border-accent focus:ring-accent/40'
                    }`}
                  />
                  {fieldErrors.rollNo && (
                    <p id="reg-rollno-error" className="text-xs text-rose-400">
                      {fieldErrors.rollNo[0]}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-email"
                    className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans"
                  >
                    College email
                  </label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="e.g. 24341a05c3@gmrit.edu.in"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value.toLowerCase())}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'reg-email-error' : undefined}
                    className={`w-full bg-surface-2 border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:outline-none focus:ring-2 ${
                      fieldErrors.email
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
                        : 'border-border focus:border-accent focus:ring-accent/40'
                    }`}
                  />
                  {fieldErrors.email && (
                    <p id="reg-email-error" className="text-xs text-rose-400">
                      {fieldErrors.email[0]}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-password"
                    className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans"
                  >
                    Create password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="reg-password"
                      name="password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Create a strong password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        fieldErrors.password
                          ? 'reg-password-error reg-password-checklist'
                          : 'reg-password-checklist'
                      }
                      className={`w-full bg-surface-2 border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:outline-none focus:ring-2 pr-10 ${
                        fieldErrors.password
                          ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
                          : 'border-border focus:border-accent focus:ring-accent/40'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="absolute right-3 text-text-muted hover:text-text p-1 rounded focus-visible:outline-2 focus-visible:outline-accent"
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                    >
                      {showRegPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p id="reg-password-error" className="text-xs text-rose-400">
                      {fieldErrors.password[0]}
                    </p>
                  )}

                  {/* Live Password Checklist */}
                  <ul
                    id="reg-password-checklist"
                    className="grid grid-cols-2 gap-1.5 mt-1 text-[11px]"
                    aria-live="polite"
                  >
                    {passwordChecks.map((rule) => (
                      <li
                        key={rule.label}
                        className={`flex items-center gap-1.5 ${
                          rule.met ? 'text-emerald-400 font-medium' : 'text-text-muted'
                        }`}
                      >
                        {rule.met ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 shrink-0 text-text-muted/60" />
                        )}
                        <span>{rule.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-confirm-password"
                    className="text-xs uppercase font-bold tracking-wider text-white/80 font-sans"
                  >
                    Confirm password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="reg-confirm-password"
                      name="confirmPassword"
                      type={showRegConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      aria-describedby={
                        fieldErrors.confirmPassword
                          ? 'reg-confirm-password-error'
                          : undefined
                      }
                      className={`w-full bg-surface-2 border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-sans transition-all duration-150 focus:outline-none focus:ring-2 pr-10 ${
                        fieldErrors.confirmPassword
                          ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
                          : 'border-border focus:border-accent focus:ring-accent/40'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                      className="absolute right-3 text-text-muted hover:text-text p-1 rounded focus-visible:outline-2 focus-visible:outline-accent"
                      aria-label={
                        showRegConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                    >
                      {showRegConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword && (
                    <p id="reg-confirm-password-error" className="text-xs text-rose-400">
                      {fieldErrors.confirmPassword[0]}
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
                  {loading ? 'Creating account...' : 'Create account'}
                </Button>

                <button
                  type="button"
                  onClick={() => switchStudentView('login')}
                  className="text-xs font-semibold text-text-muted hover:text-text text-center py-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent rounded"
                >
                  Back to login
                </button>
              </form>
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

          {/* Under form prompt */}
          <p className="text-center text-xs text-text-muted mt-5">
            {mode === 'student' && studentView === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => switchStudentView('register', studentIdentifier)}
                  className="text-accent hover:underline font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-accent rounded"
                >
                  Register
                </button>
                . Your department admin must have enrolled you first.
              </>
            ) : mode === 'student' && studentView === 'register' ? (
              <>
                Already claimed your account?{' '}
                <button
                  type="button"
                  onClick={() => switchStudentView('login', regRollNo || regEmail)}
                  className="text-accent hover:underline font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-accent rounded"
                >
                  Back to login
                </button>
                .
              </>
            ) : (
              'New student? Ask your department admin to enroll you.'
            )}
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
