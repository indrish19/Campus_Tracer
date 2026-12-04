import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  GraduationCap,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  GitBranch,
  Star,
  ExternalLink,
  Plus,
  Trash2,
  RotateCw,
  Search,
  BookOpen,
  ArrowLeft,
  Sparkles,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import GlassCard from '../shared/GlassCard'
import Button from '../shared/Button'
import { Input } from '../shared/Input'
import Toggle from '../shared/Toggle'
import Badge from '../shared/Badge'
import { GithubIcon } from '../layout/SocialIcons'
import { api } from '../../services/api'

const DEPARTMENTS = [
  'CSE',
  'ECE',
  'EEE',
  'MECH',
  'CIVIL',
  'IT',
  'AIDS',
  'CSBS',
]

export default function RegisterStudentPage({ notify }) {
  const navigate = useNavigate()

  // Section 1: Academic Information
  const [rollNumber, setRollNumber] = useState('')
  const [fullName, setFullName] = useState('')
  const [universityEmail, setUniversityEmail] = useState('')
  const [department, setDepartment] = useState('CSE')
  const [batch, setBatch] = useState('2024-2028')

  // Section 2: GitHub Profile Integration
  const [githubUsername, setGithubUsername] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifiedProfile, setVerifiedProfile] = useState(null)
  const [verifyError, setVerifyError] = useState('')

  // Section 3: Repository Selection & Database Sync
  const [trackAllPublicRepos, setTrackAllPublicRepos] = useState(true)
  const [selectedRepos, setSelectedRepos] = useState([])
  const [customRepoInput, setCustomRepoInput] = useState('')
  const [customRepos, setCustomRepos] = useState([])
  const [syncOnRegister, setSyncOnRegister] = useState(true)

  // Form Submission & Sync Status
  const [submitting, setSubmitting] = useState(false)
  const [serverErrors, setServerErrors] = useState({})
  const [globalError, setGlobalError] = useState('')
  const [syncProgress, setSyncProgress] = useState(null)

  // Verify username proxy
  const handleVerifyGitHub = async (e) => {
    e?.preventDefault()
    setVerifyError('')
    setVerifiedProfile(null)
    setSelectedRepos([])

    const clean = githubUsername.trim().replace(/^@/, '')
    if (!clean) {
      setVerifyError('Please enter a GitHub username to verify.')
      return
    }

    setVerifying(true)
    try {
      const profile = await api.verifyGithubUser(clean)
      setVerifiedProfile(profile)
      setGithubUsername(profile.login)
      // Default all fetched repos to selected
      setSelectedRepos((profile.repos || []).map((r) => r.name))
      notify?.('GitHub profile verified successfully!')
    } catch (err) {
      setVerifyError(
        err.message?.includes('404') || err.message?.toLowerCase().includes('not found')
          ? `User '${clean}' does not exist on GitHub.`
          : err.message || 'Verification failed. Please check the username and retry.'
      )
    } finally {
      setVerifying(false)
    }
  }

  // Toggle selection of all fetched repos
  const handleToggleAllRepos = () => {
    if (!verifiedProfile?.repos) return
    if (selectedRepos.length === verifiedProfile.repos.length) {
      setSelectedRepos([])
    } else {
      setSelectedRepos(verifiedProfile.repos.map((r) => r.name))
    }
  }

  const handleToggleRepo = (repoName) => {
    setSelectedRepos((prev) =>
      prev.includes(repoName)
        ? prev.filter((name) => name !== repoName)
        : [...prev, repoName]
    )
  }

  // Add custom or course repository
  const handleAddCustomRepo = (e) => {
    e.preventDefault()
    let clean = customRepoInput.trim()
    if (!clean) return

    // Strip URL prefix if entered as https://github.com/org/repo
    clean = clean.replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '')

    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(clean)) {
      setServerErrors((prev) => ({
        ...prev,
        customRepo: "Enter a valid 'owner/repo' or GitHub repository URL",
      }))
      return
    }

    if (customRepos.includes(clean)) {
      setServerErrors((prev) => ({
        ...prev,
        customRepo: 'This repository is already in your tracked list',
      }))
      return
    }

    setCustomRepos((prev) => [...prev, clean])
    setCustomRepoInput('')
    setServerErrors((prev) => {
      const copy = { ...prev }
      delete copy.customRepo
      return copy
    })
  }

  const handleRemoveCustomRepo = (repo) => {
    setCustomRepos((prev) => prev.filter((r) => r !== repo))
  }

  // Register Student Submission
  const handleSubmit = async (e) => {
    e.preventDefault()
    setGlobalError('')
    setServerErrors({})

    if (!verifiedProfile) {
      setGlobalError('You must verify the student’s GitHub profile before registering.')
      return
    }

    const trackedRepositories = trackAllPublicRepos
      ? customRepos
      : [...new Set([...selectedRepos.map((r) => `${verifiedProfile.login}/${r}`), ...customRepos])]

    const payload = {
      rollNumber: rollNumber.trim().toUpperCase(),
      fullName: fullName.trim(),
      universityEmail: universityEmail.trim().toLowerCase(),
      department,
      batch: batch.trim(),
      githubUsername: verifiedProfile.login.toLowerCase(),
      trackAllPublicRepos,
      trackedRepositories,
      syncOnRegister,
    }

    setSubmitting(true)
    try {
      const response = await api.registerStudent(payload)
      notify?.(`Student ${payload.fullName} registered successfully!`)

      if (syncOnRegister) {
        setSyncProgress({
          studentName: payload.fullName,
          status: 'Sync job queued. Fetching repositories, commits, and activity...',
        })
        setTimeout(() => {
          navigate('/admin/students', { replace: true })
        }, 1800)
      } else {
        navigate('/admin/students', { replace: true })
      }
    } catch (err) {
      const rawErrors = err.cause?.errors || err.errors
      if (Array.isArray(rawErrors) && rawErrors.length > 0) {
        const fieldMap = {}
        rawErrors.forEach((e) => {
          const field = Array.isArray(e?.path) ? e.path[0] : e?.field
          if (field) fieldMap[field] = e.message || String(e)
        })
        setServerErrors(fieldMap)
        setGlobalError(err.message || Object.values(fieldMap).join(' · ') || 'Validation failed.')
      } else {
        setGlobalError(err.message || 'Failed to register student. Please check the entered data.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-8 font-sans selection:bg-[#c8102e] selection:text-white">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div>
          <Link
            to="/admin/students"
            className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text mb-2 transition-colors font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Student Directory
          </Link>
          <PageHeader
            title="Register Student"
            subtitle="Enroll a new student into the department matrix and initialize their GitHub sync pipeline."
          />
        </div>
        <Badge variant="outline" className="border-[#c8102e]/60 text-[#ff4d6a] bg-[#c8102e]/10 px-3 py-1 text-xs">
          ADMIN ONBOARDING
        </Badge>
      </div>

      {globalError && (
        <div className="p-4 rounded-xl bg-[#fb7185]/15 border border-[#fb7185]/30 text-[#fb7185] text-sm flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block">Registration Error</span>
            <span>{globalError}</span>
          </div>
        </div>
      )}

      {syncProgress && (
        <div className="p-4 rounded-xl bg-[#34d399]/15 border border-[#34d399]/30 text-[#34d399] text-sm flex items-center gap-3">
          <RotateCw className="w-5 h-5 shrink-0 animate-spin" />
          <div>
            <span className="font-bold block">Synchronizing Initial Telemetry</span>
            <span>{syncProgress.status}</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Card 1: Academic Information */}
        <GlassCard hoverable={false} className="p-6 md:p-8 border-border">
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-border">
            <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#c8102e] text-white font-extrabold text-sm shadow-md">
              1
            </span>
            <div>
              <h2 className="text-lg font-bold text-text tracking-tight flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-[#ff4d6a]" />
                Academic Information
              </h2>
              <p className="text-xs text-text-muted">
                Official institutional identity used to associate commits and generate student records.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Input
              label="Roll No / Student ID"
              placeholder="e.g. 24341A05C3"
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
              error={serverErrors.rollNumber}
              helperText="Must match institution roll number format (e.g. 24341A05C3 or 24CS001)"
              required
            />

            <Input
              label="Full Name"
              placeholder="e.g. Jane Doe"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={serverErrors.fullName}
              required
            />

            <div className="md:col-span-2">
              <Input
                label="University Email"
                type="email"
                placeholder="e.g. 24341a05c3@gmrit.edu.in"
                value={universityEmail}
                onChange={(e) => setUniversityEmail(e.target.value.toLowerCase())}
                error={serverErrors.universityEmail}
                helperText="Used for matching git commit author emails in tracked repositories."
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs uppercase font-bold tracking-wider text-text font-sans">
                Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full bg-surface-2 border border-white/[0.18] rounded-[8px] text-text text-sm px-3.5 py-2.5 font-sans focus:border-white focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept} className="bg-surface-2 text-text">
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Academic Batch"
              placeholder="e.g. 2024-2028"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              error={serverErrors.batch}
              helperText="Format: YYYY-YYYY"
              required
            />
          </div>
        </GlassCard>

        {/* Card 2: GitHub Profile Integration */}
        <GlassCard hoverable={false} className="p-6 md:p-8 border-border">
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-border">
            <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#c8102e] text-white font-extrabold text-sm shadow-md">
              2
            </span>
            <div>
              <h2 className="text-lg font-bold text-text tracking-tight flex items-center gap-2">
                <GithubIcon className="w-5 h-5 text-text" />
                GitHub Profile Integration
              </h2>
              <p className="text-xs text-text-muted">
                Server-side verification confirms the handle exists on GitHub before enrollment.
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
              <div className="flex-1">
                <Input
                  label="GitHub Username"
                  placeholder="e.g. torvalds or octocat"
                  value={githubUsername}
                  onChange={(e) => {
                    setGithubUsername(e.target.value)
                    setVerifiedProfile(null)
                  }}
                  icon={GithubIcon}
                  error={serverErrors.githubUsername || verifyError}
                  helperText="Enter the public handle without URL prefix."
                  required
                />
              </div>

              <Button
                variant="primary"
                type="button"
                onClick={handleVerifyGitHub}
                loading={verifying}
                className="py-2.5 px-5 sm:mb-1.5 shrink-0"
              >
                {verifying ? 'Verifying...' : 'Verify on GitHub'}
              </Button>
            </div>

            {/* Verified Profile Preview Card */}
            {verifiedProfile && (
              <div className="p-4 rounded-xl bg-surface-2 border border-[#34d399]/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src={verifiedProfile.avatarUrl || 'https://github.com/ghost.png'}
                    alt={verifiedProfile.login}
                    className="w-14 h-14 rounded-full border border-border object-cover shadow-md"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base text-text">
                        {verifiedProfile.name || verifiedProfile.login}
                      </span>
                      <span className="text-xs text-text-muted font-mono">
                        @{verifiedProfile.login}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[#34d399]/20 text-[#34d399] font-semibold border border-[#34d399]/30">
                        <CheckCircle2 className="w-3 h-3" /> Verified
                      </span>
                    </div>
                    {verifiedProfile.bio && (
                      <p className="text-xs text-text-muted mt-1 line-clamp-2 max-w-lg">
                        {verifiedProfile.bio}
                      </p>
                    )}
                    <span className="text-xs text-text-muted mt-1 block">
                      {verifiedProfile.publicRepos} public repositories on GitHub
                    </span>
                  </div>
                </div>

                <a
                  href={`https://github.com/${verifiedProfile.login}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[#ff4d6a] hover:underline flex items-center gap-1 self-start sm:self-center"
                >
                  View Profile <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        </GlassCard>

        {/* Card 3: Repository Selection & Database Sync */}
        <GlassCard hoverable={false} className="p-6 md:p-8 border-border">
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-border">
            <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#c8102e] text-white font-extrabold text-sm shadow-md">
              3
            </span>
            <div>
              <h2 className="text-lg font-bold text-text tracking-tight flex items-center gap-2">
                <GitBranch className="w-5 h-5 text-[#ff4d6a]" />
                Repository Selection & Database Sync
              </h2>
              <p className="text-xs text-text-muted">
                Choose repositories to index into the campus contribution analytics engine.
              </p>
            </div>
          </div>

          <div className="space-y-6">
            {/* Automatic Tracking Toggle */}
            <div className="p-4 rounded-xl bg-surface-2 border border-border flex items-center justify-between gap-4">
              <div>
                <span className="text-sm font-bold text-text block">
                  Track all public repositories automatically
                </span>
                <span className="text-xs text-text-muted block mt-0.5">
                  Automatically sync commits, pull requests, and stats across all public repos owned by this student.
                </span>
              </div>
              <Toggle
                checked={trackAllPublicRepos}
                onChange={setTrackAllPublicRepos}
                ariaLabel="Track all public repositories"
              />
            </div>

            {/* Checklist when automatic toggle is off */}
            {!trackAllPublicRepos && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase font-bold tracking-wider text-text">
                    Select Specific Public Repositories ({selectedRepos.length} selected)
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleAllRepos}
                    className="text-xs text-[#ff4d6a] hover:underline cursor-pointer"
                  >
                    {selectedRepos.length === (verifiedProfile?.repos?.length || 0)
                      ? 'Deselect All'
                      : 'Select All'}
                  </button>
                </div>

                {!verifiedProfile?.repos || verifiedProfile.repos.length === 0 ? (
                  <div className="p-4 rounded-lg bg-white/[0.02] border border-border text-center text-xs text-text-muted">
                    Verify a GitHub profile above to inspect and select specific repositories.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                    {verifiedProfile.repos.map((repo) => (
                      <label
                        key={repo.id}
                        className={`flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                          selectedRepos.includes(repo.name)
                            ? 'bg-surface-2 border-[#c8102e]/60'
                            : 'bg-white/[0.02] border-border hover:bg-surface-2'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedRepos.includes(repo.name)}
                          onChange={() => handleToggleRepo(repo.name)}
                          className="mt-1 rounded border-border text-[#c8102e] focus:ring-[#c8102e]"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-text truncate">
                              {repo.name}
                            </span>
                            <span className="text-[11px] px-1.5 py-0.2 rounded bg-surface-2 text-text-muted">
                              {repo.language}
                            </span>
                            <span className="flex items-center gap-0.5 text-xs text-text-muted ml-auto shrink-0">
                              <Star className="w-3 h-3 text-[#fbbf24]" />
                              {repo.stars}
                            </span>
                          </div>
                          {repo.description && (
                            <p className="text-xs text-text-muted truncate mt-0.5">
                              {repo.description}
                            </p>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Add Course or Specific Org Repository */}
            <div className="space-y-3 pt-2 border-t border-border">
              <label className="text-xs uppercase font-bold tracking-wider text-text block">
                Add Course or Specific Repository (org/repo or URL)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. campus-org/cs101-assignments or https://github.com/org/repo"
                  value={customRepoInput}
                  onChange={(e) => setCustomRepoInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddCustomRepo(e)
                    }
                  }}
                  className="flex-1 bg-surface-2 border border-white/[0.18] rounded-[8px] text-text placeholder:text-text-muted text-sm px-3.5 py-2 font-sans focus:border-white focus:outline-none"
                />
                <Button
                  variant="outline"
                  type="button"
                  onClick={handleAddCustomRepo}
                  className="shrink-0"
                  icon={Plus}
                >
                  Add Repo
                </Button>
              </div>
              {serverErrors.customRepo && (
                <span className="text-xs text-[#fb7185] block mt-1">
                  {serverErrors.customRepo}
                </span>
              )}

              {/* Added Repositories Chips */}
              {customRepos.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {customRepos.map((repo) => (
                    <span
                      key={repo}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#c8102e]/20 border border-[#c8102e]/40 text-white text-xs font-mono"
                    >
                      <GitBranch className="w-3.5 h-3.5 text-[#ff4d6a]" />
                      {repo}
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomRepo(repo)}
                        className="text-text-muted hover:text-text p-0.5"
                        aria-label={`Remove ${repo}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Immediate Sync Checkbox */}
            <div className="pt-2 border-t border-border">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncOnRegister}
                  onChange={(e) => setSyncOnRegister(e.target.checked)}
                  className="w-4 h-4 rounded border-border text-[#c8102e] focus:ring-[#c8102e]"
                />
                <span className="text-xs text-text">
                  Synchronize commits, pull requests and issues immediately after registration
                </span>
              </label>
            </div>
          </div>
        </GlassCard>

        {/* Action Footer */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
          <Button
            variant="outline"
            type="button"
            onClick={() => navigate('/faculty/students')}
            disabled={submitting}
          >
            Cancel
          </Button>

          <Button
            variant="primary"
            type="submit"
            loading={submitting}
            disabled={!verifiedProfile || submitting}
            icon={Sparkles}
            className="px-6 py-2.5 font-bold"
          >
            {submitting ? 'Registering...' : 'Register Student & Sync'}
          </Button>
        </div>
      </form>
    </div>
  )
}
