import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import CosmicBackground from '../shared/CosmicBackground'
import Button from '../shared/Button'
import GlassCard from '../shared/GlassCard'
import { GithubIcon } from '../layout/SocialIcons'
import { api } from '../../services/api'

const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  '/api'
).replace(/\/+$/, '')

const DRAFT_STORAGE_KEY = 'campus_self_register_draft_v2'

function passwordStrength(pw) {
  let score = 0
  if (pw.length >= 8) score++
  if (/[A-Z]/.test(pw)) score++
  if (/[a-z]/.test(pw)) score++
  if (/[0-9]/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++

  if (!pw) return { score: 0, label: 'Enter a password', color: 'bg-border' }
  if (score <= 2) return { score: 1, label: 'Weak', color: 'bg-rose-500' }
  if (score === 3) return { score: 2, label: 'Fair', color: 'bg-amber-400' }
  if (score === 4) return { score: 3, label: 'Strong', color: 'bg-emerald-400' }
  return { score: 4, label: 'Very Strong', color: 'bg-emerald-400' }
}

function normalizeStepParam(raw) {
  if (raw === 'github' || raw === '2') return 'github'
  if (raw === 'done' || raw === '3') return 'done'
  return 'account'
}

function isLikelyMobileBrowser() {
  if (typeof window === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || window.innerWidth < 640
}

function resolveExpectedOrigins() {
  const origins = new Set()
  if (typeof window !== 'undefined') origins.add(window.location.origin)
  try {
    if (API_URL.startsWith('http')) {
      origins.add(new URL(API_URL).origin)
    }
  } catch {
    // ignore malformed URL
  }
  return origins
}

function mapServerErrorMessage(code, rawMessage) {
  switch (code) {
    case 'ALREADY_LINKED':
      return 'This GitHub account is already linked to another student.'
    case 'ACCESS_DENIED':
    case 'oauth_denied':
      return 'You denied access on GitHub. Click Try again when ready.'
    case 'SESSION_EXPIRED':
      return 'Your 30-minute registration session expired. Click Start again to continue.'
    case 'GITHUB_UNREACHABLE':
    case 'GITHUB_RATE_LIMITED':
      return 'GitHub is unreachable or rate limited. Try again in a moment.'
    case 'CREATE_ACCOUNT_FIRST':
      return 'Create your account first before continuing with GitHub.'
    case 'OAUTH_UNCONFIGURED':
      return (
        rawMessage ||
        'GitHub OAuth credentials are not configured on this server yet.'
      )
    case 'STATE_INVALID_OR_REPLAYED':
      return 'OAuth state expired or was already used. Please click Try again.'
    default:
      return rawMessage || 'GitHub verification could not be completed. Please try again.'
  }
}

export default function RegisterPage({ session, setSession }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const step = normalizeStepParam(params.get('step'))
  const urlErrorCode = params.get('error') || params.get('oauthError') || ''

  const [authConfig, setAuthConfig] = useState({
    allowedEmailDomains: ['gmrit.edu.in', 'campus.edu'],
    requireApproval: false,
    departments: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'AIDS', 'CSBS'],
    batches: ['2024-2028', '2023-2027', '2022-2026', '2025-2029'],
    rollNumberExample: '24341A05C3',
  })

  const [statusLoading, setStatusLoading] = useState(true)
  const [pendingInfo, setPendingInfo] = useState(null)
  const [doneStudent, setDoneStudent] = useState(null)

  const [form, setForm] = useState(() => {
    try {
      const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        return {
          fullName: parsed.fullName || '',
          rollNo: parsed.rollNo || '',
          email: parsed.email || '',
          department: parsed.department || 'CSE',
          batch: parsed.batch || '2024-2028',
          password: '',
          confirmPassword: '',
        }
      }
    } catch {
      // ignore storage errors
    }
    return {
      fullName: '',
      rollNo: '',
      email: '',
      department: 'CSE',
      batch: '2024-2028',
      password: '',
      confirmPassword: '',
    }
  })

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [consentChecked, setConsentChecked] = useState(false)
  const [submittingStep1, setSubmittingStep1] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [bannerError, setBannerError] = useState(() =>
    urlErrorCode ? { code: urlErrorCode, message: mapServerErrorMessage(urlErrorCode) } : null
  )
  const [authorizingGithub, setAuthorizingGithub] = useState(false)

  const popupRef = useRef(null)
  const pollTimerRef = useRef(null)
  const timeoutTimerRef = useRef(null)

  const setUrlStep = useCallback(
    (nextStep, extra = {}) => {
      const next = new URLSearchParams()
      next.set('step', nextStep)
      Object.entries(extra).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') next.set(k, String(v))
      })
      setParams(next, { replace: true })
    },
    [setParams]
  )

  const cleanupPopupTimers = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
    if (timeoutTimerRef.current) {
      window.clearTimeout(timeoutTimerRef.current)
      timeoutTimerRef.current = null
    }
  }, [])

  // Redirect already logged-in users unless actively showing Step 3 "All set"
  useEffect(() => {
    if (session?.user && step !== 'done' && !doneStudent) {
      const dest =
        session.user.role === 'student'
          ? session.user.status === 'pending'
            ? '/pending-approval'
            : '/student/home'
          : '/admin/dashboard'
      navigate(dest, { replace: true })
    }
  }, [session, step, doneStudent, navigate])

  // Refresh-safe server status reconciliation on mount
  useEffect(() => {
    let active = true
    api.getAuthConfig()
      .then((cfg) => {
        if (active && cfg?.allowedEmailDomains) setAuthConfig(cfg)
      })
      .catch(() => {})

    api.getRegistrationStatus()
      .then((res) => {
        if (!active) return
        if (res?.state === 'registered' && step !== 'done') {
          navigate(res.redirectTo || '/student/home', { replace: true })
          return
        }
        if (res?.state === 'pending' && res?.registration) {
          setPendingInfo(res.registration)
          if (res.registration.consent) setConsentChecked(true)
          if (step === 'account' && !urlErrorCode) {
            setUrlStep('github')
          }
        } else if (res?.state === 'none') {
          setPendingInfo(null)
          if (step === 'github') {
            setBannerError({
              code: 'SESSION_EXPIRED',
              message: mapServerErrorMessage('SESSION_EXPIRED'),
            })
            setUrlStep('account', { error: 'SESSION_EXPIRED' })
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStatusLoading(false)
      })

    return () => {
      active = false
    }
  }, [navigate, setUrlStep, step, urlErrorCode])

  // Persist ONLY non-sensitive Step 1 fields in sessionStorage (never password!)
  useEffect(() => {
    try {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          fullName: form.fullName,
          rollNo: form.rollNo,
          email: form.email,
          department: form.department,
          batch: form.batch,
        })
      )
    } catch {
      // ignore storage quota errors
    }
  }, [form.fullName, form.rollNo, form.email, form.department, form.batch])

  // Popup postMessage listener for REGISTERED or REG_ERROR
  useEffect(() => {
    const allowedOrigins = resolveExpectedOrigins()
    const onMessage = async (event) => {
      if (!allowedOrigins.has(event.origin)) return
      const data = event.data
      if (!data || typeof data !== 'object') return

      if (data.type === 'REGISTERED') {
        cleanupPopupTimers()
        setAuthorizingGithub(false)
        setBannerError(null)
        try {
          sessionStorage.removeItem(DRAFT_STORAGE_KEY)
        } catch {
          // ignore
        }

        const studentSummary = data.student || {}
        setDoneStudent({
          name: studentSummary.name || pendingInfo?.fullName || form.fullName,
          username: studentSummary.username || '',
          avatarUrl: studentSummary.avatarUrl || '',
          pendingApproval: Boolean(data.pendingApproval || studentSummary.status === 'pending'),
          redirectTo: data.redirectTo || '/student/home?welcome=1',
        })

        try {
          const nextSession = await api.getSession()
          if (nextSession?.user) setSession?.(nextSession)
        } catch {
          // session cookie is set; redirect handles reload gracefully
        }

        setUrlStep('done')
      } else if (data.type === 'REG_ERROR' || data.type === 'GITHUB_OAUTH_ERROR') {
        cleanupPopupTimers()
        setAuthorizingGithub(false)
        const errCode = data.code || 'OAUTH_FAILED'
        setBannerError({
          code: errCode,
          message: mapServerErrorMessage(errCode, data.message),
        })
      }
    }

    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      cleanupPopupTimers()
    }
  }, [cleanupPopupTimers, form.fullName, pendingInfo?.fullName, setSession, setUrlStep])

  // Auto-redirect after Step 3 "All set" progress animation
  useEffect(() => {
    if (step !== 'done' || !doneStudent) return
    const timer = window.setTimeout(() => {
      const target = doneStudent.pendingApproval
        ? '/pending-approval'
        : doneStudent.redirectTo || '/student/home?welcome=1'
      navigate(target, { replace: true })
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [step, doneStudent, navigate])

  const strength = useMemo(() => passwordStrength(form.password), [form.password])

  const validateStep1Client = () => {
    const errors = {}
    if (!form.fullName.trim() || form.fullName.trim().length < 2) {
      errors.fullName = 'Enter your full name (at least 2 characters).'
    }
    const cleanRoll = form.rollNo.trim().toUpperCase()
    if (!/^([0-9]{2}[0-9A-Z]{8}|[0-9]{2}[A-Z]{2}[0-9]{3})$/i.test(cleanRoll)) {
      errors.rollNo = 'Enter a valid roll number (e.g. 24341A05C3, 24341A4231, or 24CS001).'
    }
    const cleanEmail = form.email.trim().toLowerCase()
    const domain = cleanEmail.split('@')[1] || ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = 'Enter a valid college email address.'
    } else if (
      authConfig.allowedEmailDomains?.length > 0 &&
      !authConfig.allowedEmailDomains.includes(domain)
    ) {
      errors.email = `Email must end with ${authConfig.allowedEmailDomains
        .map((d) => `@${d}`)
        .join(' or ')}.`
    }
    if (form.password.length < 8) {
      errors.password = 'Password must be at least 8 characters.'
    } else if (
      !/[A-Z]/.test(form.password) ||
      !/[a-z]/.test(form.password) ||
      !/[0-9]/.test(form.password)
    ) {
      errors.password = 'Include uppercase, lowercase, and numeric characters.'
    }
    if (form.confirmPassword !== form.password) {
      errors.confirmPassword = 'Passwords do not match.'
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleStep1Submit = async (e) => {
    e.preventDefault()
    setBannerError(null)
    if (!validateStep1Client()) return

    setSubmittingStep1(true)
    try {
      const res = await api.startRegistration({
        fullName: form.fullName.trim(),
        rollNo: form.rollNo.trim().toUpperCase(),
        email: form.email.trim().toLowerCase(),
        department: form.department,
        batch: form.batch,
        password: form.password,
        confirmPassword: form.confirmPassword,
      })

      setPendingInfo(
        res.registration || {
          id: res.registrationId,
          fullName: form.fullName.trim(),
          rollNo: form.rollNo.trim().toUpperCase(),
          email: form.email.trim().toLowerCase(),
          department: form.department,
          batch: form.batch,
        }
      )
      setFieldErrors({})
      setUrlStep('github')
    } catch (err) {
      const rawErrors = err?.errors || err?.cause?.errors
      const nextFieldErrors = {}
      if (Array.isArray(rawErrors)) {
        rawErrors.forEach((item) => {
          if (item?.field) nextFieldErrors[item.field] = item.message
        })
      } else if (rawErrors && typeof rawErrors === 'object') {
        Object.entries(rawErrors).forEach(([k, v]) => {
          nextFieldErrors[k] = Array.isArray(v) ? v[0] : String(v)
        })
      }
      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors(nextFieldErrors)
      } else {
        setBannerError({
          code: err?.code || 'START_FAILED',
          message: err?.message || 'Could not start registration. Please try again.',
        })
      }
    } finally {
      setSubmittingStep1(false)
    }
  }

  const handleVerifyWithGithub = () => {
    if (!consentChecked) return
    setBannerError(null)

    const startParams = new URLSearchParams({
      intent: 'register',
      consent: '1',
    })

    // Full-page redirect fallback for mobile browsers
    if (isLikelyMobileBrowser()) {
      startParams.set('delivery', 'redirect')
      window.location.href = `${API_URL}/auth/github/start?${startParams.toString()}`
      return
    }

    const width = 600
    const height = 700
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2))
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2))
    startParams.set('delivery', 'popup')

    const popup = window.open(
      `${API_URL}/auth/github/start?${startParams.toString()}`,
      'campus_github_oauth',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    )

    // Popup blocked fallback -> full-page redirect
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      startParams.set('delivery', 'redirect')
      window.location.href = `${API_URL}/auth/github/start?${startParams.toString()}`
      return
    }

    popupRef.current = popup
    setAuthorizingGithub(true)
    cleanupPopupTimers()

    pollTimerRef.current = window.setInterval(() => {
      if (popupRef.current && popupRef.current.closed) {
        cleanupPopupTimers()
        setAuthorizingGithub(false)
        setBannerError((prev) =>
          prev || {
            code: 'POPUP_CLOSED',
            message: 'GitHub window was closed before finishing. Click Try again to complete verification.',
          }
        )
      }
    }, 500)

    timeoutTimerRef.current = window.setTimeout(() => {
      cleanupPopupTimers()
      try {
        if (popupRef.current && !popupRef.current.closed) popupRef.current.close()
      } catch {
        // ignore
      }
      setAuthorizingGithub(false)
      setBannerError({
        code: 'TIMEOUT',
        message: 'GitHub verification timed out after 3 minutes. Please try again.',
      })
    }, 3 * 60 * 1000)
  }

  const handleStartAgain = () => {
    setBannerError(null)
    setFieldErrors({})
    setPendingInfo(null)
    setUrlStep('account')
  }

  const stepMeta = [
    { num: 1, key: 'account', title: 'Account' },
    { num: 2, key: 'github', title: 'Verify GitHub' },
    { num: 3, key: 'done', title: 'Confirm' },
  ]
  const activeStepNum = step === 'account' ? 1 : step === 'github' ? 2 : 3

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col justify-between overflow-x-hidden">
      <CosmicBackground variant="full" className="flex-1 flex flex-col justify-between p-4 sm:p-6">
        {/* Top Bar */}
        <div className="max-w-6xl w-full mx-auto py-2 flex items-center justify-between">
          <Link
            to="/login"
            className="flex items-center gap-2 text-sm text-text-muted hover:text-text transition-colors font-sans focus-visible:outline-2 focus-visible:outline-accent rounded px-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>

          <Link
            to="/"
            className="flex items-center gap-2 font-bold text-lg font-heading text-text"
          >
            <Compass className="w-5 h-5 text-accent" />
            <span>
              Campus Tracer<span className="text-accent">.</span>
            </span>
          </Link>
        </div>

        {/* Center Registration Card */}
        <div className="max-w-[540px] w-full mx-auto my-6">
          <GlassCard className="p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.65)] border-border">
            <div className="text-center mb-6">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-soft border border-accent/30 text-accent text-[11px] font-bold uppercase tracking-wider mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Student Self-Registration</span>
              </div>
              <h1 className="text-2xl font-bold font-heading text-text mb-1">
                Create your Campus account
              </h1>
              <p className="text-sm text-text-muted font-sans">
                {step === 'account'
                  ? 'Enter your institutional details and create a password.'
                  : step === 'github'
                  ? 'Confirm consent and verify your public GitHub ownership.'
                  : 'All set! Initializing your GitHub telemetry sync.'}
              </p>
            </div>

            {/* 3-Step Header: Account | Verify GitHub | Confirm */}
            <nav aria-label="Registration steps" className="mb-7">
              <ol className="grid grid-cols-3 gap-2">
                {stepMeta.map((s) => {
                  const isActive = activeStepNum === s.num
                  const isDone = activeStepNum > s.num
                  return (
                    <li key={s.key}>
                      <div
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold ${
                          isActive
                            ? 'bg-accent-soft border-accent text-text shadow-sm'
                            : isDone
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-surface-2/60 border-border text-text-muted'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                            isActive
                              ? 'bg-accent text-white'
                              : isDone
                              ? 'bg-emerald-500 text-white'
                              : 'bg-surface border border-border text-text-muted'
                          }`}
                        >
                          {isDone ? <Check className="w-3 h-3" /> : s.num}
                        </span>
                        <span className="truncate">{s.title}</span>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </nav>

            {/* Server Status / Error Banner */}
            {bannerError && (
              <div
                role="alert"
                aria-live="assertive"
                className="mb-5 p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{bannerError.message}</span>
                </div>
                {bannerError.code === 'SESSION_EXPIRED' ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleStartAgain}
                    className="shrink-0"
                  >
                    Start again
                  </Button>
                ) : step === 'github' ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={RefreshCw}
                    disabled={!consentChecked || authorizingGithub}
                    onClick={handleVerifyWithGithub}
                    className="shrink-0"
                  >
                    Try again
                  </Button>
                ) : null}
              </div>
            )}

            {statusLoading ? (
              <div className="py-12 flex flex-col items-center gap-3 text-xs text-text-muted">
                <Loader2 className="w-6 h-6 animate-spin text-accent" />
                <span>Restoring registration session...</span>
              </div>
            ) : step === 'account' ? (
              /* ==============================================================
                 STEP 1: ACCOUNT
                 ============================================================== */
              <form onSubmit={handleStep1Submit} className="flex flex-col gap-4" noValidate>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-fullname" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                    Full Name
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    autoComplete="name"
                    placeholder="e.g. Nithin Kumar"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                  />
                  {fieldErrors.fullName && <p className="text-xs text-rose-400">{fieldErrors.fullName}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-rollno" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                      Roll Number
                    </label>
                    <input
                      id="reg-rollno"
                      type="text"
                      placeholder="e.g. 24341A4231"
                      value={form.rollNo}
                      onChange={(e) => setForm({ ...form, rollNo: e.target.value.toUpperCase() })}
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                    />
                    {fieldErrors.rollNo && <p className="text-xs text-rose-400">{fieldErrors.rollNo}</p>}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-email" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                      College Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      placeholder={`roll@${authConfig.allowedEmailDomains?.[0] || 'gmrit.edu.in'}`}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value.toLowerCase() })}
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                    />
                    {fieldErrors.email && <p className="text-xs text-rose-400">{fieldErrors.email}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-dept" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                      Department
                    </label>
                    <select
                      id="reg-dept"
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text text-sm px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                    >
                      {authConfig.departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-batch" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                      Batch / Year
                    </label>
                    <select
                      id="reg-batch"
                      value={form.batch}
                      onChange={(e) => setForm({ ...form, batch: e.target.value })}
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text text-sm px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                    >
                      {authConfig.batches.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-password" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Min 8 chars, upper, lower & number"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 pr-10 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 text-text-muted hover:text-text p-1"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="mt-1">
                    <div className="grid grid-cols-4 gap-1.5 mb-1">
                      {[1, 2, 3, 4].map((idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 rounded-full transition-colors ${
                            strength.score >= idx ? strength.color : 'bg-border'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-text-muted">
                      <span>Strength: {strength.label}</span>
                      <span>8+ chars • A-Z • a-z • 0-9</span>
                    </div>
                  </div>
                  {fieldErrors.password && <p className="text-xs text-rose-400">{fieldErrors.password}</p>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-confirm" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                    Confirm Password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="reg-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                      className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 pr-10 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 text-text-muted hover:text-text p-1"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword && (
                    <p className="text-xs text-rose-400">{fieldErrors.confirmPassword}</p>
                  )}
                </div>

                <Button
                  variant="primary"
                  size="md"
                  type="submit"
                  loading={submittingStep1}
                  disabled={submittingStep1}
                  className="w-full py-3 mt-1"
                  iconRight={ArrowRight}
                >
                  {submittingStep1 ? 'Saving account details...' : 'Continue to Verify GitHub'}
                </Button>
              </form>
            ) : step === 'github' ? (
              /* ==============================================================
                 STEP 2: VERIFY GITHUB (Server-held PendingRegistration + Consent)
                 ============================================================== */
              <div className="flex flex-col gap-5">
                {pendingInfo && (
                  <div className="p-3.5 rounded-xl bg-surface-2/70 border border-border flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-text truncate">{pendingInfo.fullName}</div>
                      <div className="text-text-muted font-mono truncate mt-0.5">
                        {pendingInfo.rollNo} · {pendingInfo.department} · {pendingInfo.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUrlStep('account')}
                      className="text-accent hover:underline font-semibold shrink-0 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                )}

                <div className="p-4 rounded-xl bg-surface-2/50 border border-border space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#c8102e] text-white font-extrabold text-sm shadow-md shrink-0">
                      2
                    </span>
                    <div>
                      <h2 className="text-base font-bold font-heading text-text flex items-center gap-2">
                        <GithubIcon className="w-4 h-4" />
                        <span>Verify with GitHub</span>
                      </h2>
                      <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                        Sign in to GitHub to prove ownership cleanly via OAuth (read-only public scopes:{' '}
                        <code className="font-mono text-text">read:user</code>,{' '}
                        <code className="font-mono text-text">user:email</code>). No username typing needed.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Consent checkbox required BEFORE Verify button enables */}
                <label className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-2/60 border border-border cursor-pointer hover:border-accent/40 transition-colors">
                  <input
                    id="reg-consent-checkbox"
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#e11d48] rounded shrink-0 cursor-pointer"
                  />
                  <span className="text-xs text-text leading-relaxed">
                    I allow my department to view my public GitHub activity
                  </span>
                </label>

                {authConfig.requireApproval && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      Administrator approval is enabled. Once GitHub verifies, your account will enter pending review.
                    </span>
                  </div>
                )}

                <Button
                  variant="primary"
                  size="lg"
                  type="button"
                  disabled={!consentChecked || authorizingGithub}
                  loading={authorizingGithub}
                  icon={GithubIcon}
                  onClick={handleVerifyWithGithub}
                  className="w-full py-3.5 text-sm font-bold"
                >
                  {authorizingGithub ? 'Waiting for GitHub...' : 'Verify with GitHub'}
                </Button>

                {!consentChecked && (
                  <p className="text-[11px] text-center text-text-muted -mt-2">
                    Tick the consent box above to enable GitHub verification.
                  </p>
                )}

                <div className="flex items-center justify-between pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setUrlStep('account')}
                    icon={ArrowLeft}
                  >
                    Back to Account
                  </Button>
                </div>
              </div>
            ) : (
              /* ==============================================================
                 STEP 3: ALL SET / SYNCING PROGRESS
                 ============================================================== */
              <div className="py-6 flex flex-col items-center text-center gap-5" role="status" aria-live="polite">
                {doneStudent?.avatarUrl ? (
                  <img
                    src={doneStudent.avatarUrl}
                    alt={`${doneStudent.username || 'GitHub'} avatar`}
                    className="w-16 h-16 rounded-full border-2 border-emerald-400 object-cover shadow-lg"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                  </div>
                )}

                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 mb-1">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>All set! {doneStudent?.username ? `@${doneStudent.username} verified` : 'GitHub verified'}</span>
                  </div>
                  <h2 className="text-xl font-bold font-heading text-text">
                    {doneStudent?.pendingApproval
                      ? 'Account created — awaiting approval'
                      : 'Syncing your GitHub data...'}
                  </h2>
                  <p className="text-xs text-text-muted mt-1 max-w-sm">
                    {doneStudent?.pendingApproval
                      ? 'Your administrator will approve your account shortly.'
                      : 'Fetching your public repositories, commits, pull requests, issues, and language profile...'}
                  </p>
                </div>

                <div className="w-full max-w-xs h-1.5 rounded-full bg-surface-2 overflow-hidden">
                  <div className="h-full w-2/3 bg-emerald-400 animate-pulse rounded-full" />
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    navigate(
                      doneStudent?.pendingApproval
                        ? '/pending-approval'
                        : doneStudent?.redirectTo || '/student/home?welcome=1',
                      { replace: true }
                    )
                  }
                >
                  Open Dashboard Now
                </Button>
              </div>
            )}

            {/* Footer Link Inside Card */}
            <div className="border-t border-border pt-4 mt-6 text-center text-xs text-text-muted">
              Already have an account?{' '}
              <Link to="/login" className="text-accent hover:underline font-semibold">
                Sign in to Campus
              </Link>
            </div>
          </GlassCard>
        </div>

        <div className="w-full text-center py-4 text-text-muted text-xs font-sans">
          Protected by Campus Authentication & OAuth Ownership Verification.
        </div>
      </CosmicBackground>
    </div>
  )
}
