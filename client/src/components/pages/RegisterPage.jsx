import React, { useEffect, useMemo, useState } from 'react'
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
  FolderGit2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Users,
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

const DRAFT_STORAGE_KEY = 'campus_self_register_draft_v1'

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

export default function RegisterPage({ session, setSession }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [authConfig, setAuthConfig] = useState({
    allowedEmailDomains: ['gmrit.edu.in', 'campus.edu'],
    requireApproval: false,
    departments: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'AIDS', 'CSBS'],
    batches: ['2024-2028', '2023-2027', '2022-2026', '2025-2029'],
    rollNumberExample: '24341A05C3',
  })

  const [step, setStep] = useState(() => {
    const requestedStep = parseInt(params.get('step') || '1', 10)
    return [1, 2, 3].includes(requestedStep) ? requestedStep : 1
  })

  const [form, setForm] = useState(() => {
    try {
      const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY)
      if (saved) {
        return {
          fullName: '',
          rollNo: '',
          email: '',
          department: 'CSE',
          batch: '2024-2028',
          password: '',
          confirmPassword: '',
          ...JSON.parse(saved),
        }
      }
    } catch (_) {}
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
  const [consentAccepted, setConsentAccepted] = useState(false)

  const [githubProfile, setGithubProfile] = useState(null)
  const [githubChecking, setGithubChecking] = useState(false)
  const [githubError, setGithubError] = useState(() => {
    const oauthErr = params.get('oauthError')
    if (oauthErr === 'github_already_linked') {
      return 'This GitHub account is already linked to another registered student. Use a different GitHub account or sign in instead.'
    }
    if (oauthErr === 'github_oauth_unconfigured') {
      return 'GitHub OAuth App credentials are not configured yet on this server (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET are still placeholders). Add your GitHub OAuth App Client ID and Secret in Vercel Environment Variables (and server/.env locally) and redeploy.'
    }
    if (oauthErr === 'oauth_denied') {
      return 'GitHub authorization was cancelled. Click Connect GitHub Account to try again.'
    }
    if (oauthErr === 'oauth_failed') {
      return 'GitHub verification failed (check that your GitHub OAuth App Authorization callback URL matches this domain + /api/auth/github/callback).'
    }
    return ''
  })

  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [syncingProgress, setSyncingProgress] = useState(false)
  const [syncComplete, setSyncComplete] = useState(false)

  // Redirect already authenticated users (unless showing the live post-signup sync screen)
  useEffect(() => {
    if (session?.user && !syncingProgress) {
      navigate(session.user.role === 'student' ? '/student/home' : '/admin/dashboard', {
        replace: true,
      })
    }
  }, [session, syncingProgress, navigate])

  // Load live college registration config & GitHub verification status
  useEffect(() => {
    let active = true
    api.getAuthConfig().then((cfg) => {
      if (active && cfg?.allowedEmailDomains) {
        setAuthConfig(cfg)
      }
    }).catch(() => {})

    setGithubChecking(true)
    api.getGithubRegisterStatus()
      .then((res) => {
        if (!active) return
        if (res?.alreadyLinked) {
          setGithubError(
            'This GitHub account is already linked to another student. Please connect a different GitHub account.'
          )
          setGithubProfile(null)
        } else if (res?.verified && res?.github) {
          setGithubProfile(res.github)
          setGithubError('')
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setGithubChecking(false)
      })

    return () => {
      active = false
    }
  }, [])

  // Persist Step 1 non-empty fields cleanly across OAuth redirect (excluding passwords after refresh? Keep draft in sessionStorage temporarily during wizard)
  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form))
    } catch (_) {}
  }, [form])

  const strength = useMemo(() => passwordStrength(form.password), [form.password])

  const validateStep1 = () => {
    const errors = {}
    if (!form.fullName.trim() || form.fullName.trim().length < 2) {
      errors.fullName = ['Enter your full name (at least 2 characters).']
    }
    const cleanRoll = form.rollNo.trim().toUpperCase()
    if (!/^([0-9]{2}[0-9A-Z]{8}|[0-9]{2}[A-Z]{2}[0-9]{3})$/i.test(cleanRoll)) {
      errors.rollNo = [`Enter a valid roll number (e.g. ${authConfig.rollNumberExample || '24341A05C3'}).`]
    }
    const cleanEmail = form.email.trim().toLowerCase()
    const domain = cleanEmail.split('@')[1] || ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = ['Enter a valid college email address.']
    } else if (
      authConfig.allowedEmailDomains?.length > 0 &&
      !authConfig.allowedEmailDomains.includes(domain)
    ) {
      errors.email = [
        `Email must end with ${authConfig.allowedEmailDomains.map((d) => `@${d}`).join(' or ')}.`,
      ]
    }
    if (form.password.length < 8) {
      errors.password = ['Password must be at least 8 characters.']
    } else if (!/[A-Z]/.test(form.password) || !/[a-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
      errors.password = ['Include at least 1 uppercase letter, 1 lowercase letter, and 1 number.']
    }
    if (form.confirmPassword !== form.password) {
      errors.confirmPassword = ['Passwords do not match.']
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleNextFromStep1 = (e) => {
    e.preventDefault()
    setFormError('')
    if (validateStep1()) {
      setStep(2)
    }
  }

  const handleConnectGithub = () => {
    try {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form))
    } catch (_) {}
    window.location.href = `${API_URL}/auth/github?mode=register`
  }

  const handleSwitchGithub = async () => {
    setGithubChecking(true)
    setGithubError('')
    try {
      await api.clearGithubRegisterSession()
      setGithubProfile(null)
    } catch (_) {
    } finally {
      setGithubChecking(false)
    }
  }

  const handleCreateAccount = async (e) => {
    e.preventDefault()
    setFormError('')
    setFieldErrors({})

    if (!validateStep1()) {
      setStep(1)
      return
    }
    if (!githubProfile) {
      setGithubError('Please connect and verify your GitHub account first.')
      setStep(2)
      return
    }
    if (!consentAccepted) {
      setFieldErrors({
        consentAccepted: ['Please accept the department public GitHub tracking consent.'],
      })
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          rollNo: form.rollNo.trim().toUpperCase(),
          email: form.email.trim().toLowerCase(),
          department: form.department,
          batch: form.batch,
          password: form.password,
          confirmPassword: form.confirmPassword,
          consentAccepted: true,
        }),
      })
      const data = await res.json().catch(() => ({}))

      if (res.status === 422) {
        if (data.errors) {
          setFieldErrors(data.errors)
          if (data.errors.fullName || data.errors.rollNo || data.errors.email || data.errors.password || data.errors.confirmPassword) {
            setStep(1)
          }
        } else {
          setFormError(data.message || 'Please review your details and try again.')
        }
        return
      }

      if (!res.ok) {
        if (data.code === 'GITHUB_ALREADY_LINKED' || data.code === 'GITHUB_NOT_VERIFIED' || data.code === 'GITHUB_SESSION_EXPIRED') {
          setGithubError(data.message)
          setGithubProfile(null)
          setStep(2)
          return
        }
        setFormError(data.message || 'Registration failed. Please try again.')
        return
      }

      try {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY)
      } catch (_) {}

      if (data.pendingApproval) {
        navigate('/pending-approval', { replace: true })
        return
      }

      const token = data?.data?.token || data?.token
      if (token && typeof window !== 'undefined') {
        localStorage.setItem('token', token)
      }
      const nextSession = await api.getSession()
      setSession(nextSession)
      window.dispatchEvent(new Event('campus-session-updated'))

      // Show initial "Syncing your data..." progress state before landing on dashboard
      setSyncingProgress(true)
      const studentId = nextSession?.user?.id || data?.student?.id
      let attempts = 0
      const poll = async () => {
        attempts++
        try {
          const st = studentId ? await api.getStudentSyncStatus(studentId) : null
          if (st?.status === 'synced' || attempts >= 4) {
            setSyncComplete(true)
            setTimeout(() => {
              navigate('/student/home', { replace: true })
            }, 900)
            return
          }
        } catch (_) {}
        setTimeout(poll, 1200)
      }
      setTimeout(poll, 1000)
    } catch {
      setFormError('Unable to reach the server. Please check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const stepLabels = [
    { num: 1, title: 'Account' },
    { num: 2, title: 'Verify GitHub' },
    { num: 3, title: 'Confirm' },
  ]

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
              GitHub Insight<span className="text-accent">.</span>
            </span>
          </Link>
        </div>

        {/* Center Registration Wizard */}
        <div className="max-w-[560px] w-full mx-auto my-6">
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
                Verify your college identity and GitHub account in three quick steps.
              </p>
            </div>

            {/* 3-Step Indicator */}
            <nav aria-label="Registration progress" className="mb-7">
              <ol className="grid grid-cols-3 gap-2">
                {stepLabels.map((s) => {
                  const isActive = step === s.num
                  const isDone = step > s.num || (s.num === 2 && Boolean(githubProfile))
                  return (
                    <li key={s.num}>
                      <button
                        type="button"
                        onClick={() => {
                          if (s.num < step || (s.num === 2 && validateStep1())) {
                            setStep(s.num)
                          }
                        }}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-all text-xs font-semibold cursor-pointer ${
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
                          {isDone && !isActive ? <Check className="w-3 h-3" /> : s.num}
                        </span>
                        <span className="truncate">{s.title}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </nav>

            {syncingProgress ? (
              <div className="py-10 flex flex-col items-center text-center gap-4">
                <div className="w-14 h-14 rounded-full bg-accent-soft border border-accent/40 flex items-center justify-center">
                  {syncComplete ? (
                    <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                  ) : (
                    <Loader2 className="w-7 h-7 text-accent animate-spin" />
                  )}
                </div>
                <div>
                  <h2 className="text-lg font-bold font-heading text-text">
                    {syncComplete ? 'GitHub Telemetry Ready!' : 'Syncing your data...'}
                  </h2>
                  <p className="text-xs text-text-muted mt-1 max-w-sm">
                    {syncComplete
                      ? 'Your repositories, commits, and contribution heatmap are linked. Opening your dashboard...'
                      : 'We are fetching your public repositories, commits, pull requests, and language skills from GitHub.'}
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate('/student/home', { replace: true })}
                >
                  Continue to Dashboard
                </Button>
              </div>
            ) : (
              <>
                {formError && (
                  <div
                    role="alert"
                    className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* STEP 1: ACCOUNT */}
                {step === 1 && (
                  <form onSubmit={handleNextFromStep1} className="flex flex-col gap-4" noValidate>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="reg-fullname" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                        Full Name
                      </label>
                      <input
                        id="reg-fullname"
                        type="text"
                        autoComplete="name"
                        placeholder="e.g. Aarav Sharma"
                        value={form.fullName}
                        onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                        className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                      />
                      {fieldErrors.fullName && (
                        <p className="text-xs text-rose-400">{fieldErrors.fullName[0]}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="reg-rollno" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                          Roll Number
                        </label>
                        <input
                          id="reg-rollno"
                          type="text"
                          placeholder={`e.g. ${authConfig.rollNumberExample || '24341A05C3'}`}
                          value={form.rollNo}
                          onChange={(e) => setForm({ ...form, rollNo: e.target.value.toUpperCase() })}
                          className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent font-mono"
                        />
                        {fieldErrors.rollNo && (
                          <p className="text-xs text-rose-400">{fieldErrors.rollNo[0]}</p>
                        )}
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
                        {fieldErrors.email && (
                          <p className="text-xs text-rose-400">{fieldErrors.email[0]}</p>
                        )}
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

                      {/* Password Strength Meter */}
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
                      {fieldErrors.password && (
                        <p className="text-xs text-rose-400">{fieldErrors.password[0]}</p>
                      )}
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
                        <p className="text-xs text-rose-400">{fieldErrors.confirmPassword[0]}</p>
                      )}
                    </div>

                    <Button variant="primary" size="md" type="submit" className="w-full py-3 mt-1" iconRight={ArrowRight}>
                      Continue to Verify GitHub
                    </Button>
                  </form>
                )}

                {/* STEP 2: VERIFY GITHUB VIA OAUTH */}
                {step === 2 && (
                  <div className="flex flex-col gap-5">
                    <div className="p-4 rounded-xl bg-surface-2/70 border border-border">
                      <h2 className="text-sm font-bold font-heading text-text mb-1">
                        Prove GitHub Ownership via OAuth
                      </h2>
                      <p className="text-xs text-text-muted leading-relaxed">
                        Connect your GitHub account cleanly with read-only public scopes (<code className="text-text font-mono">read:user</code>, <code className="text-text font-mono">user:email</code>). We verify your numeric GitHub ID automatically and never access private repositories.
                      </p>
                    </div>

                    {githubError && (
                      <div
                        role="alert"
                        className="p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                        <span>{githubError}</span>
                      </div>
                    )}

                    {githubChecking ? (
                      <div className="p-6 rounded-xl border border-border bg-surface-2/40 flex items-center justify-center gap-3 text-xs text-text-muted">
                        <Loader2 className="w-4 h-4 animate-spin text-accent" />
                        <span>Checking verified GitHub session...</span>
                      </div>
                    ) : githubProfile ? (
                      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col gap-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={githubProfile.avatarUrl}
                              alt={`${githubProfile.username} avatar`}
                              className="w-12 h-12 rounded-full border border-emerald-400/50 object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-sm text-text truncate">
                                  {githubProfile.displayName || githubProfile.username}
                                </span>
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              </div>
                              <div className="text-xs text-emerald-300 font-mono truncate">
                                @{githubProfile.username} • ID #{githubProfile.githubId}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={handleSwitchGithub}
                            className="text-xs text-text-muted hover:text-text underline shrink-0 cursor-pointer"
                          >
                            Switch account
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-emerald-500/20 text-xs">
                          <div className="flex items-center gap-2 text-text">
                            <FolderGit2 className="w-4 h-4 text-emerald-400" />
                            <span>
                              <strong>{githubProfile.publicRepos}</strong> public repos
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-text">
                            <Users className="w-4 h-4 text-emerald-400" />
                            <span>
                              <strong>{githubProfile.followers}</strong> followers
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        size="lg"
                        type="button"
                        onClick={handleConnectGithub}
                        icon={GithubIcon}
                        className="w-full py-3.5"
                      >
                        Connect GitHub Account
                      </Button>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-2">
                      <Button
                        variant="ghost"
                        size="md"
                        type="button"
                        onClick={() => setStep(1)}
                        icon={ArrowLeft}
                      >
                        Back
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        type="button"
                        disabled={!githubProfile || Boolean(githubError)}
                        onClick={() => setStep(3)}
                        iconRight={ArrowRight}
                      >
                        Continue to Confirm
                      </Button>
                    </div>
                  </div>
                )}

                {/* STEP 3: SUMMARY & CONSENT */}
                {step === 3 && (
                  <form onSubmit={handleCreateAccount} className="flex flex-col gap-5">
                    <div className="p-4 rounded-xl bg-surface-2/70 border border-border flex flex-col gap-3 text-xs">
                      <div className="flex items-center justify-between pb-2 border-b border-border">
                        <span className="font-bold uppercase tracking-wider text-text-muted">
                          Registration Summary
                        </span>
                        <button
                          type="button"
                          onClick={() => setStep(1)}
                          className="text-accent hover:underline font-semibold cursor-pointer"
                        >
                          Edit details
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-y-2 gap-x-3">
                        <div>
                          <span className="text-text-muted block">Full Name</span>
                          <span className="font-semibold text-text">{form.fullName}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Roll Number</span>
                          <span className="font-mono font-semibold text-text">{form.rollNo}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-text-muted block">College Email</span>
                          <span className="font-semibold text-text">{form.email}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Department & Batch</span>
                          <span className="font-semibold text-text">
                            {form.department} · {form.batch}
                          </span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Verified GitHub</span>
                          <span className="font-mono font-semibold text-emerald-400">
                            @{githubProfile?.username}
                          </span>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-2/50 border border-border cursor-pointer hover:border-accent/40 transition-colors">
                      <input
                        type="checkbox"
                        checked={consentAccepted}
                        onChange={(e) => setConsentAccepted(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#e11d48] rounded shrink-0 cursor-pointer"
                      />
                      <span className="text-xs text-text leading-relaxed">
                        I allow my public GitHub activity (repositories, commits, pull requests, issues, and languages) to be tracked by my department for academic analytics.
                      </span>
                    </label>
                    {fieldErrors.consentAccepted && (
                      <p className="text-xs text-rose-400 -mt-3">{fieldErrors.consentAccepted[0]}</p>
                    )}

                    {authConfig.requireApproval && (
                      <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 shrink-0 text-amber-400" />
                        <span>
                          Admin approval is enabled for this cohort. Your account will be reviewed right after creation.
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <Button
                        variant="ghost"
                        size="md"
                        type="button"
                        onClick={() => setStep(2)}
                        icon={ArrowLeft}
                      >
                        Back
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        type="submit"
                        loading={submitting}
                        disabled={submitting || !consentAccepted}
                        className="flex-1 py-3"
                      >
                        {submitting ? 'Creating account...' : 'Create account'}
                      </Button>
                    </div>
                  </form>
                )}
              </>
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
