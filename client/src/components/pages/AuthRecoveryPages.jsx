import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react'
import CosmicBackground from '../shared/CosmicBackground'
import BrandLogo from '../shared/BrandLogo'
import GlassCard from '../shared/GlassCard'
import Button from '../shared/Button'
import { api } from '../../services/api'

export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [doneMessage, setDoneMessage] = useState('')
  const [devResetUrl, setDevResetUrl] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setDoneMessage('')
    if (!identifier.trim()) {
      setError('Enter your roll number, college email, or staff username.')
      return
    }
    setLoading(true)
    try {
      const res = await api.forgotPassword(identifier.trim())
      setDoneMessage(res?.message || 'Password reset instructions have been issued.')
      if (res?.devResetUrl) setDevResetUrl(res.devResetUrl)
    } catch (err) {
      setError(err.message || 'Unable to process password reset request.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <CosmicBackground variant="full" className="min-h-screen flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-6xl w-full mx-auto py-2 flex items-center justify-between">
        <Link to="/login" className="flex items-center gap-2 text-sm text-text-muted hover:text-text transition-colors">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Sign In</span>
        </Link>
        <div className="flex items-center gap-2 font-bold text-lg font-heading text-text">
          <BrandLogo className="w-6 h-6 shrink-0" />
          <span>
            <span className="text-text dark:text-white">Campus</span>{' '}
            <span className="text-accent">Tracer</span>
          </span>
        </div>
      </div>

      <div className="max-w-[440px] w-full mx-auto my-8">
        <GlassCard className="p-6 sm:p-8 border-border shadow-2xl">
          <div className="w-11 h-11 rounded-xl bg-accent-soft border border-accent/30 flex items-center justify-center mb-4">
            <KeyRound className="w-5 h-5 text-accent" />
          </div>
          <h1 className="text-2xl font-bold font-heading text-text mb-1">Reset your password</h1>
          <p className="text-sm text-text-muted mb-6">
            Enter your college email, roll number, or username and we will generate a reset link.
          </p>

          {error && (
            <div role="alert" className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {doneMessage ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex flex-col gap-3">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{doneMessage}</span>
              </div>
              {devResetUrl && (
                <a
                  href={devResetUrl}
                  className="text-accent hover:underline font-mono break-all"
                >
                  Open dev reset link →
                </a>
              )}
              <Link to="/login" className="text-text font-semibold hover:underline">
                Return to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="forgot-id" className="text-xs uppercase font-bold tracking-wider text-text-muted">
                  Email, Roll Number, or Username
                </label>
                <input
                  id="forgot-id"
                  type="text"
                  placeholder="e.g. 24341a05c3@gmrit.edu.in"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                />
              </div>
              <Button variant="primary" size="md" type="submit" loading={loading} className="w-full py-3">
                {loading ? 'Sending...' : 'Request Reset Link'}
              </Button>
            </form>
          )}
        </GlassCard>
      </div>
      <div />
    </CosmicBackground>
  )
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!token) {
      setError('Reset token is missing or invalid.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      await api.resetPassword({ token, password, confirmPassword })
      setSuccess(true)
      setTimeout(() => navigate('/login', { replace: true }), 1500)
    } catch (err) {
      setError(err.message || 'Could not reset password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <CosmicBackground variant="full" className="min-h-screen flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-6xl w-full mx-auto py-2 flex items-center justify-between">
        <Link to="/login" className="flex items-center gap-2 text-sm text-text-muted hover:text-text transition-colors">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Sign In</span>
        </Link>
        <div className="flex items-center gap-2 font-bold text-lg font-heading text-text">
          <BrandLogo className="w-6 h-6 shrink-0" />
          <span>
            <span className="text-text dark:text-white">Campus</span>{' '}
            <span className="text-accent">Tracer</span>
          </span>
        </div>
      </div>

      <div className="max-w-[440px] w-full mx-auto my-8">
        <GlassCard className="p-6 sm:p-8 border-border shadow-2xl">
          <h1 className="text-2xl font-bold font-heading text-text mb-1">Choose a new password</h1>
          <p className="text-sm text-text-muted mb-6">
            Minimum 8 characters with uppercase, lowercase, and a number (12+ chars for staff).
          </p>

          {error && (
            <div role="alert" className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {success ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Password updated! Redirecting you to Sign In...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="relative flex items-center">
                <input
                  type={showPw ? 'text' : 'password'}
                  placeholder="New password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 pr-10 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 text-text-muted hover:text-text p-1"
                  aria-label="Toggle password visibility"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <input
                type={showPw ? 'text' : 'password'}
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent"
              />
              <Button variant="primary" size="md" type="submit" loading={loading} className="w-full py-3">
                {loading ? 'Updating...' : 'Save New Password'}
              </Button>
            </form>
          )}
        </GlassCard>
      </div>
      <div />
    </CosmicBackground>
  )
}

export function PendingApprovalPage() {
  return (
    <CosmicBackground variant="full" className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-[460px] w-full">
        <GlassCard className="p-8 text-center border-border shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto mb-5">
            <Clock className="w-7 h-7 text-amber-400" />
          </div>
          <h1 className="text-2xl font-bold font-heading text-text mb-2">
            Awaiting Administrator Approval
          </h1>
          <p className="text-sm text-text-muted leading-relaxed mb-6">
            Your college identity and GitHub account have been verified cleanly. Your department administrator has enabled cohort approval—once approved, your GitHub dashboard will activate automatically.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/login">
              <Button variant="primary" size="md" className="w-full sm:w-auto">
                Return to Sign In
              </Button>
            </Link>
            <Link to="/">
              <Button variant="secondary" size="md" className="w-full sm:w-auto">
                Go to Home
              </Button>
            </Link>
          </div>
        </GlassCard>
      </div>
    </CosmicBackground>
  )
}
