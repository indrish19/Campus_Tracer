import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Loader2,
  Lock,
  RefreshCw,
  Users,
} from 'lucide-react'
import { Input } from './Input'
import Button from './Button'
import { GithubIcon } from '../layout/SocialIcons'
import { api } from '../../services/api'

const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  '/api'
).replace(/\/+$/, '')

export function normalizeGithubHandle(raw = '') {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^github\.com\//i, '')
    .replace(/^@+/, '')
    .split('/')[0]
    .replace(/\s+/g, '')
    .trim()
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
    // ignore invalid custom URL
  }
  return origins
}

function mapOAuthErrorMessage(code, rawMessage) {
  switch (code) {
    case 'USERNAME_MISMATCH':
      return rawMessage || 'The GitHub account you signed in with does not match the username you entered.'
    case 'ALREADY_LINKED':
    case 'github_already_linked':
      return 'This GitHub account is already linked to another student.'
    case 'ACCESS_DENIED':
    case 'oauth_denied':
      return 'You denied access on GitHub.'
    case 'GITHUB_RATE_LIMITED':
    case 'GITHUB_UNREACHABLE':
      return 'GitHub is unreachable or rate limited. Try again.'
    case 'OAUTH_UNCONFIGURED':
    case 'github_oauth_unconfigured':
      return (
        rawMessage ||
        'GitHub OAuth App credentials are not configured yet (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).'
      )
    case 'STATE_INVALID_OR_REPLAYED':
      return 'OAuth verification session expired or was already used. Please click Verify on GitHub again.'
    case 'REDIRECT_URI_MISMATCH':
      return 'GitHub OAuth callback URL mismatch. Check GITHUB_CALLBACK_URL and your GitHub OAuth App settings.'
    default:
      return rawMessage || 'GitHub verification failed. Please retry.'
  }
}

export default function GitHubProfileIntegration({
  badgeNumber = 2,
  typedUsername = '',
  onTypedUsernameChange,
  verifiedProfile,
  verificationToken,
  onVerified,
  onClearVerification,
  initialError = '',
  beforeRedirect,
  checkingInitialSession = false,
}) {
  const inputRef = useRef(null)
  const popupRef = useRef(null)
  const pollTimerRef = useRef(null)
  const timeoutTimerRef = useRef(null)
  const lastCheckedHandleRef = useRef('')

  const [checkState, setCheckState] = useState({ status: 'idle', message: '', profile: null })
  const [authorizing, setAuthorizing] = useState(false)
  const [oauthError, setOauthError] = useState(initialError)

  useEffect(() => {
    if (initialError) setOauthError(initialError)
  }, [initialError])

  const cleanupPopupWatchers = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
    if (timeoutTimerRef.current) {
      window.clearTimeout(timeoutTimerRef.current)
      timeoutTimerRef.current = null
    }
  }, [])

  // Handle postMessage from the OAuth popup callback HTML page
  useEffect(() => {
    const expectedOrigins = resolveExpectedOrigins()
    const handleMessage = (event) => {
      if (!expectedOrigins.has(event.origin)) return
      const data = event.data
      if (!data || typeof data !== 'object') return

      if (data.type === 'GITHUB_VERIFIED' && data.profile && data.token) {
        cleanupPopupWatchers()
        setAuthorizing(false)
        setOauthError('')
        setCheckState({ status: 'found', message: 'Handle found', profile: data.profile })
        onTypedUsernameChange?.(data.profile.login || data.profile.username || '')
        onVerified?.({ profile: data.profile, token: data.token })
      } else if (data.type === 'GITHUB_OAUTH_ERROR') {
        cleanupPopupWatchers()
        setAuthorizing(false)
        setOauthError(mapOAuthErrorMessage(data.code, data.message))
      }
    }

    window.addEventListener('message', handleMessage)
    return () => {
      window.removeEventListener('message', handleMessage)
      cleanupPopupWatchers()
    }
  }, [cleanupPopupWatchers, onTypedUsernameChange, onVerified])

  const runHandleCheck = useCallback(async (rawVal) => {
    const clean = normalizeGithubHandle(rawVal)
    if (!clean) {
      setCheckState({ status: 'idle', message: '', profile: null })
      return { ok: true, clean: '' }
    }

    if (clean !== rawVal) {
      onTypedUsernameChange?.(clean)
    }

    if (lastCheckedHandleRef.current === clean.toLowerCase() && checkState.status === 'found') {
      return { ok: true, clean, alreadyLinked: Boolean(checkState.profile?.alreadyLinked) }
    }

    setCheckState({ status: 'checking', message: 'Checking...', profile: null })
    setOauthError('')
    try {
      const res = await api.checkGithubHandle(clean)
      lastCheckedHandleRef.current = clean.toLowerCase()
      if (!res?.exists) {
        setCheckState({
          status: 'not_found',
          message: 'Handle not found',
          profile: null,
        })
        return { ok: false, clean, reason: 'not_found' }
      }
      if (res.alreadyLinked) {
        setCheckState({
          status: 'already_linked',
          message: 'Already linked to another student',
          profile: res,
        })
        return { ok: false, clean, reason: 'already_linked' }
      }
      setCheckState({
        status: 'found',
        message: 'Handle found',
        profile: res,
      })
      return { ok: true, clean, profile: res }
    } catch (err) {
      setCheckState({
        status: 'error',
        message: err?.message || 'GitHub is unreachable or rate limited. Try again.',
        profile: null,
      })
      return { ok: false, clean, reason: 'error', message: err?.message }
    }
  }, [checkState.profile?.alreadyLinked, checkState.status, onTypedUsernameChange])

  const handleStartOAuth = async () => {
    setOauthError('')
    const clean = normalizeGithubHandle(typedUsername)
    if (clean !== typedUsername) {
      onTypedUsernameChange?.(clean)
    }

    // If student typed a handle, check existence & availability first
    if (clean) {
      const checkRes = await runHandleCheck(clean)
      if (!checkRes.ok) {
        if (checkRes.reason === 'already_linked') {
          setOauthError('This GitHub account is already linked to another student.')
        }
        return
      }
    }

    const baseParams = new URLSearchParams({
      intent: 'register',
      ...(clean ? { username: clean } : {}),
    })

    // Save safe non-password draft before any OAuth navigation
    beforeRedirect?.(clean)

    // On mobile browsers, fall back directly to full-page redirect
    if (isLikelyMobileBrowser()) {
      baseParams.set('delivery', 'redirect')
      window.location.href = `${API_URL}/auth/github/start?${baseParams.toString()}`
      return
    }

    // Centered 600x700 OAuth popup
    const width = 600
    const height = 700
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2))
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2))

    baseParams.set('delivery', 'popup')
    const popupUrl = `${API_URL}/auth/github/start?${baseParams.toString()}`
    const popup = window.open(
      popupUrl,
      'github_oauth_verify',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    )

    // Fallback to full-page redirect if popup blocked
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      baseParams.set('delivery', 'redirect')
      window.location.href = `${API_URL}/auth/github/start?${baseParams.toString()}`
      return
    }

    popupRef.current = popup
    setAuthorizing(true)

    cleanupPopupWatchers()

    // Watch for manual popup close
    pollTimerRef.current = window.setInterval(() => {
      if (popupRef.current && popupRef.current.closed) {
        cleanupPopupWatchers()
        setAuthorizing(false)
        setOauthError((prev) =>
          prev || 'Verification popup was closed before completion. Click Verify on GitHub to retry.'
        )
      }
    }, 500)

    // 3-minute timeout
    timeoutTimerRef.current = window.setTimeout(() => {
      cleanupPopupWatchers()
      try {
        if (popupRef.current && !popupRef.current.closed) popupRef.current.close()
      } catch {
        // ignore close errors
      }
      setAuthorizing(false)
      setOauthError('GitHub verification timed out after 3 minutes. Please retry.')
    }, 3 * 60 * 1000)
  }

  const handleUseDifferentAccount = async () => {
    setOauthError('')
    setCheckState({ status: 'idle', message: '', profile: null })
    lastCheckedHandleRef.current = ''
    await onClearVerification?.()
    setTimeout(() => {
      inputRef.current?.focus()
    }, 50)
  }

  const isVerified = Boolean(verifiedProfile && (verificationToken || verifiedProfile.githubId))
  const displayHandle = verifiedProfile?.login || verifiedProfile?.username || typedUsername

  return (
    <div className="rounded-xl bg-surface-2/60 border border-border p-5 sm:p-6 space-y-5">
      {/* Header matching Admin Register Form design */}
      <div className="flex items-start gap-3 pb-4 border-b border-border">
        <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#c8102e] text-white font-extrabold text-sm shadow-md shrink-0 mt-0.5">
          {badgeNumber}
        </span>
        <div>
          <h2 className="text-base sm:text-lg font-bold text-text tracking-tight flex items-center gap-2 font-heading">
            <GithubIcon className="w-5 h-5 text-text shrink-0" />
            <span>GitHub Profile Integration</span>
          </h2>
          <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
            Verify that this GitHub account belongs to you. We read only your public activity.
          </p>
        </div>
      </div>

      {checkingInitialSession ? (
        <div
          role="status"
          aria-live="polite"
          className="p-5 rounded-xl border border-border bg-surface/60 flex items-center justify-center gap-3 text-xs text-text-muted"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span>Loading verified GitHub profile...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Input Row + Red "Verify on GitHub" button */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1 relative">
              <Input
                ref={inputRef}
                id="student-reg-github-username"
                label="GitHub Username"
                placeholder="e.g. torvalds or octocat"
                value={isVerified ? displayHandle : typedUsername}
                readOnly={isVerified}
                disabled={authorizing}
                onChange={(e) => {
                  if (isVerified) return
                  const raw = e.target.value
                  lastCheckedHandleRef.current = ''
                  setOauthError('')
                  setCheckState({ status: 'idle', message: '', profile: null })
                  onTypedUsernameChange?.(raw)
                }}
                onBlur={() => {
                  if (!isVerified && typedUsername.trim()) {
                    runHandleCheck(typedUsername)
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isVerified) {
                    e.preventDefault()
                    handleStartOAuth()
                  }
                }}
                icon={GithubIcon}
                error={
                  checkState.status === 'not_found'
                    ? 'Handle not found on GitHub.'
                    : checkState.status === 'already_linked'
                    ? 'Already linked to another student.'
                    : checkState.status === 'error'
                    ? checkState.message
                    : ''
                }
                helperText="Enter your public handle without URL prefix."
                className={isVerified ? 'pr-10 border-emerald-500/50 bg-emerald-500/5 cursor-not-allowed' : ''}
              />
              {isVerified && (
                <Lock
                  aria-label="Verified handle locked"
                  className="w-4 h-4 text-emerald-400 absolute right-3.5 top-[34px] pointer-events-none"
                />
              )}
            </div>

            {!isVerified && (
              <Button
                variant="primary"
                type="button"
                onClick={handleStartOAuth}
                loading={authorizing || checkState.status === 'checking'}
                disabled={authorizing || checkState.status === 'already_linked'}
                className="py-2.5 px-5 sm:mb-5 shrink-0"
              >
                {authorizing
                  ? 'Waiting for GitHub...'
                  : checkState.status === 'checking'
                  ? 'Checking...'
                  : 'Verify on GitHub'}
              </Button>
            )}
          </div>

          {/* Inline Live Check Status (aria-live) */}
          {!isVerified && checkState.status !== 'idle' && (
            <div
              role="status"
              aria-live="polite"
              className={`text-xs flex items-center gap-2 px-3 py-2 rounded-lg border ${
                checkState.status === 'checking'
                  ? 'bg-surface/80 border-border text-text-muted'
                  : checkState.status === 'found'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {checkState.status === 'checking' && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
              {checkState.status === 'found' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
              {(checkState.status === 'not_found' ||
                checkState.status === 'already_linked' ||
                checkState.status === 'error') && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {checkState.message}
                {checkState.status === 'found' && checkState.profile?.name
                  ? ` — ${checkState.profile.name} (${checkState.profile.publicRepos} public repos)`
                  : ''}
              </span>
            </div>
          )}

          {/* OAuth / Verification Error Alert with Retry button */}
          {oauthError && (
            <div
              role="alert"
              aria-live="assertive"
              className="p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{oauthError}</span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                onClick={handleStartOAuth}
                className="shrink-0"
              >
                Retry
              </Button>
            </div>
          )}

          {/* Verified Profile Preview Card */}
          {isVerified && (
            <div
              role="status"
              aria-live="polite"
              className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex flex-col gap-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={verifiedProfile.avatarUrl || 'https://github.com/ghost.png'}
                    alt={`${displayHandle} avatar`}
                    className="w-12 h-12 rounded-full border border-emerald-400/60 object-cover shrink-0 shadow"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-text truncate">
                        {verifiedProfile.name || verifiedProfile.displayName || displayHandle}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" /> Verified
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-emerald-300/90 font-mono truncate mt-0.5">
                      <span>@{displayHandle}</span>
                      <a
                        href={verifiedProfile.profileUrl || `https://github.com/${displayHandle}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-accent hover:underline font-sans"
                      >
                        Profile <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleUseDifferentAccount}
                  className="text-xs font-semibold text-text-muted hover:text-text underline self-start sm:self-center shrink-0 cursor-pointer"
                >
                  Use a different account
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-emerald-500/20 text-xs text-text">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>{verifiedProfile.publicRepos ?? 0}</strong> public repos
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>{verifiedProfile.followers ?? 0}</strong> followers
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Joined{' '}
                    <strong>
                      {verifiedProfile.createdAt
                        ? new Date(verifiedProfile.createdAt).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                          })
                        : 'Verified'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
