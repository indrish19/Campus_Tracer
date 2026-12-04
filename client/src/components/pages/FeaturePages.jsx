import React, { useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import {
  FolderKanban,
  Check,
  CheckCircle2,
  Calendar,
  Clock,
  ArrowRight,
  ArrowLeft,
  Search,
  ShieldCheck,
  GitBranch,
  Bell,
  Download,
  Users,
  Settings,
  Sparkles,
  HeartHandshake,
  ExternalLink,
  Flame,
  Award,
  CircleHelp,
  Target,
} from 'lucide-react'
import {
  OutlinedTitle,
  GlassCard,
  Button,
  Badge,
  PageHeader,
  ProgressBar,
  Toggle,
} from '../shared'
import Modal, { Drawer } from '../shared/Modal'
import { Input, Select } from '../shared/Input'
import { useUiStore } from '../../state/uiStore'
import {
  useDashboard,
  useProjects,
  useStudents,
  useNotifications,
  useAudit,
  usePrivacy,
  useEvents,
} from '../../hooks/useCampusData'
import { api } from '../../services/api'

export { PageHeader }

/**
 * 1. GROWTH JOURNEY: Milestone Timeline
 */
export function JourneyPage() {
  const dashboard = useDashboard()
  const journey = dashboard.data?.journey || [
    { id: '1', date: '2026-09-01', title: 'Joined Campus Atlas', note: 'Configured GitHub authentication and initial repository indexing.' },
    { id: '2', date: '2026-10-15', title: 'First 50 Commits', note: 'Reached consistent commit frequency in team engineering projects.' },
    { id: '3', date: '2026-11-10', title: 'Fullstack Milestone', note: 'Deployed end-to-end telemetry dashboard with real-time analytics.' },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="GROWTH JOURNEY"
        title="Your Learning Story"
        description="Key engineering and learning milestones documented throughout your degree journey."
      />

      <GlassCard className="p-6 md:p-8">
        <div className="relative border-l-2 border-border ml-4 md:ml-6 pl-6 flex flex-col gap-8">
          {journey.map((item) => (
            <div key={item.id} className="relative group">
              <div className="absolute -left-[31px] top-1.5 w-3.5 h-3.5 rounded-full bg-[#c8102e] border-2 border-white shadow-[0_0_8px_#ff4d6a]" />
              <div className="p-5 rounded-[12px] bg-surface-2 border border-border hover:border-border hover:bg-surface-2 transition-all">
                <time className="text-[11px] font-mono text-[#ff4d6a] uppercase tracking-wider block mb-1">
                  {new Date(item.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                </time>
                <h3 className="font-bold text-base text-text mb-1">{item.title}</h3>
                <p className="text-xs text-text-muted leading-relaxed">{item.note}</p>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  )
}

/**
 * 2. SKILLS & EVIDENCE
 */
export function SkillsPage({ notify }) {
  const dashboard = useDashboard()
  const [selected, setSelected] = useState('React')
  const [dialog, setDialog] = useState(false)
  const [question, setQuestion] = useState('')

  const skills = dashboard.data?.skills || [
    { name: 'React', state: 'verified', level: 0.92 },
    { name: 'TypeScript', state: 'verified', level: 0.88 },
    { name: 'Node.js', state: 'in-progress', level: 0.74 },
    { name: 'Tailwind CSS', state: 'verified', level: 0.95 },
    { name: 'GraphQL', state: 'in-progress', level: 0.60 },
    { name: 'Docker', state: 'learning', level: 0.45 },
  ]

  const handleReviewRequest = async (e) => {
    e.preventDefault()
    try {
      await api.requestSkillReview(selected)
      notify?.(`Mentor review requested for ${selected}.`)
      setDialog(false)
      setQuestion('')
    } catch (_) {
      notify?.('Failed to submit review request.')
    }
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="SKILLS & EVIDENCE"
        title="Skills & Evidence"
        description="Verified technical capabilities detected from your repository codebases and faculty reviews."
        action={
          <Button variant="primary" size="sm" onClick={() => setDialog(true)}>
            Request Mentor Review
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <GlassCard className="p-6 md:col-span-1 flex flex-col gap-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-2">Detected Stack</h2>
          <div className="flex flex-col gap-2">
            {skills.map((skill) => (
              <button
                key={skill.name}
                type="button"
                onClick={() => setSelected(skill.name)}
                className={`flex items-center justify-between p-3 rounded-[8px] border transition-all text-left ${
                  selected === skill.name
                    ? 'bg-surface-2 border-white text-text'
                    : 'bg-surface-2 border-border text-text hover:bg-surface-2 hover:border-border'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-text">{skill.name}</div>
                  <Badge size="sm" variant={skill.state === 'verified' ? 'success' : 'neutral'} className="mt-1">
                    {skill.state}
                  </Badge>
                </div>
                <div className="text-sm font-extrabold font-mono text-[#34d399]">
                  {Math.round(skill.level * 100)}%
                </div>
              </button>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="p-6 md:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-border mb-4">
              <div>
                <span className="text-[11px] font-bold uppercase text-[#ff4d6a]">Selected Capability</span>
                <h3 className="text-lg font-semibold text-text mt-1">{selected}</h3>
              </div>
              <Badge variant="accent" size="md">EVIDENCE MAPPED</Badge>
            </div>

            <p className="text-sm font-normal text-text/[0.78] leading-[1.6] mb-6">
              Telemetry and commit changes across all public repositories are parsed to evaluate proficiency in {selected}.
              Mentor notes and pull request code reviews further contribute to your verification score.
            </p>

            <div className="p-4 rounded-[10px] bg-surface-2 border border-border mb-6">
              <span className="text-[11px] uppercase tracking-wider text-text-muted font-bold block mb-2">Evidence Sources</span>
              <ul className="text-xs text-text space-y-2">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#34d399]" />
                  <span>24 pull requests merged with {selected} components</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#34d399]" />
                  <span>Verified commit history in active department capstone project</span>
                </li>
              </ul>
            </div>
          </div>

          <Button variant="secondary" size="sm" onClick={() => setDialog(true)}>
            Ask for Mentor Review on {selected}
          </Button>
        </GlassCard>
      </div>

      <Modal open={dialog} onClose={() => setDialog(false)} title="Request Mentor Review">
        <form onSubmit={handleReviewRequest} className="space-y-4">
          <Input label="Target Skill" value={selected} readOnly />
          <div>
            <label className="block text-xs font-semibold text-text mb-1.5 uppercase tracking-wide">
              Question or Request Details
            </label>
            <textarea
              required
              rows={4}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Explain the specific architecture, algorithm, or codebase area you would like reviewed..."
              className="w-full bg-surface-2 border border-border rounded-[8px] px-3.5 py-2.5 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-3">
            <Button variant="secondary" size="sm" type="button" onClick={() => setDialog(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

/**
 * 3. PROJECTS & MILESTONES (Student View)
 */
export function StudentProjects({ notify }) {
  const projects = useProjects()
  const [createOpen, setCreateOpen] = useState(false)
  const [step, setStep] = useState(1)
  const [draft, setDraft] = useState({ name: '', description: '', members: '', repository: '', milestones: '' })
  const navigate = useNavigate()

  const submit = async (e) => {
    e.preventDefault()
    if (!draft.name.trim()) return
    const result = await api.createProject({ name: draft.name, description: draft.description })
    setCreateOpen(false)
    setStep(1)
    notify?.('Project created.')
    navigate(`/student/projects/${result.id}`)
  }

  const items = projects.data?.items || []

  // Summary strip statistics
  const totalCount = items.length
  const inProgressCount = items.filter((p) => p.progress > 0 && p.progress < 100).length
  const completedCount = items.filter((p) => p.progress === 100).length
  const nextDeadline = '30 Nov 2026'

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="PORTFOLIO MILESTONES"
        title="Projects & Milestones"
        description="Structured academic and capstone projects tracked through automated Git milestones."
        action={
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            Create Project
          </Button>
        }
      />

      {/* Summary Strip Above Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-text-muted font-semibold">Total Projects</span>
          <span className="text-2xl font-bold text-text tabular-nums">{totalCount}</span>
        </GlassCard>
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-[#ff4d6a] font-semibold">In Progress</span>
          <span className="text-2xl font-bold text-[#ff4d6a] tabular-nums">{inProgressCount}</span>
        </GlassCard>
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-[#34d399] font-semibold">Completed</span>
          <span className="text-2xl font-bold text-[#34d399] tabular-nums">{completedCount}</span>
        </GlassCard>
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-text-muted font-semibold">Next Deadline</span>
          <span className="text-lg font-bold text-text tracking-tight">{nextDeadline}</span>
        </GlassCard>
      </div>

      {/* Project Card Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map((project) => {
          const statusVariant =
            project.progress === 100
              ? 'completed'
              : project.progress > 0
              ? 'in-progress'
              : 'planning'
          const statusLabel =
            project.progress === 100
              ? 'Completed'
              : project.progress > 0
              ? 'In progress'
              : 'Planning'

          return (
            <GlassCard key={project.id} hoverable className="p-6 flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="w-8 h-8 rounded-lg bg-surface-2 flex items-center justify-center text-text">
                    <FolderKanban className="w-4 h-4 text-[#ff4d6a]" />
                  </span>
                  <Badge size="sm" variant={statusVariant}>
                    {statusLabel}
                  </Badge>
                </div>

                <Link
                  to={`/student/projects/${project.id}`}
                  className="font-semibold text-lg text-text hover:text-[#ff4d6a] transition-colors block mb-2"
                >
                  {project.name}
                </Link>
                <p className="text-sm font-normal text-text/[0.78] line-clamp-2 leading-[1.6] mb-4">
                  {project.description}
                </p>
              </div>

              <div>
                {/* Standardized Progress Bar with White Percentage */}
                <div className="pt-3 border-t border-border">
                  <ProgressBar progress={project.progress} label="Progress" />
                </div>

                {/* Footer Row: Milestone Count & Due Date */}
                <div className="flex items-center justify-between text-xs text-text/65 pt-3 border-t border-border mt-3">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Target className="w-3.5 h-3.5 text-[#ff4d6a]" />
                    <span>
                      {project.milestones
                        ? `${project.milestones.filter((m) => m.progress === 100).length} of ${project.milestones.length} milestones`
                        : '3 of 5 milestones'}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-text-muted" />
                    <span>
                      {project.dueDate
                        ? `Due ${new Date(project.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                        : 'Due Nov 30'}
                    </span>
                  </span>
                </div>
              </div>
            </GlassCard>
          )
        })}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={`Create Project (Step ${step} of 3)`}>
        <form onSubmit={submit} className="space-y-4">
          {step === 1 && (
            <>
              <Input
                label="Project Title"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. Distributed Task Scheduler"
              />
              <div>
                <label className="block text-xs font-semibold text-text mb-1.5 uppercase tracking-wide">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Outline the core objective and tech stack..."
                  className="w-full bg-surface-2 border border-border rounded-[8px] px-3.5 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-white resize-none"
                />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <Input
                label="Team Collaborators"
                value={draft.members}
                onChange={(e) => setDraft({ ...draft, members: e.target.value })}
                placeholder="Separate names with commas"
              />
              <Input
                label="Linked Repository"
                value={draft.repository}
                onChange={(e) => setDraft({ ...draft, repository: e.target.value })}
                placeholder="campus-tracer"
              />
            </>
          )}

          {step === 3 && (
            <div>
              <label className="block text-xs font-semibold text-text mb-1.5 uppercase tracking-wide">
                Initial Milestones (one per line)
              </label>
              <textarea
                rows={4}
                value={draft.milestones}
                onChange={(e) => setDraft({ ...draft, milestones: e.target.value })}
                placeholder="Setup Auth0 / OAuth integration&#10;Implement Redis BullMQ queues&#10;Deploy to production cluster"
                className="w-full bg-surface-2 border border-border rounded-[8px] px-3.5 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-white resize-none"
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-border">
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={() => (step === 1 ? setCreateOpen(false) : setStep(step - 1))}
            >
              {step === 1 ? 'Cancel' : 'Back'}
            </Button>
            {step < 3 ? (
              <Button variant="primary" size="sm" type="button" onClick={() => setStep(step + 1)}>
                Continue
              </Button>
            ) : (
              <Button variant="primary" size="sm" type="submit">
                Create Project
              </Button>
            )}
          </div>
        </form>
      </Modal>
    </div>
  )
}

/**
 * 4. PROJECT DETAIL (Student View)
 */
export function ProjectDetail({ notify }) {
  const { id } = useParams()
  const projects = useProjects()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [question, setQuestion] = useState('')

  const project = projects.data?.items?.find((p) => p.id === id) || {
    id: 'proj-1',
    name: 'Distributed Analytics Pipeline',
    description: 'High-throughput telemetry ingestion and real-time student activity aggregation.',
    progress: 78,
    status: 'On track',
    milestones: [
      { id: 'm1', title: 'Token encryption security pipeline', progress: 100, dueDate: '2026-10-01' },
      { id: 'm2', title: 'BullMQ sync queue with exponential backoff', progress: 100, dueDate: '2026-10-20' },
      { id: 'm3', title: '52-week contribution heatmap UI engine', progress: 60, dueDate: '2026-11-30' },
    ],
  }

  const submitFeedback = async (e) => {
    e.preventDefault()
    await api.addMentorFeedback(project.id, question)
    setFeedbackOpen(false)
    notify?.('Mentor feedback request submitted.')
    setQuestion('')
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="PROJECT PROGRESS"
        title={project.name}
        description={project.description}
        action={
          <div className="flex items-center gap-3">
            <Link to="/student/projects">
              <Button variant="secondary" size="sm" icon={ArrowLeft}>
                All Projects
              </Button>
            </Link>
            <Button variant="primary" size="sm" onClick={() => setFeedbackOpen(true)}>
              Ask for Feedback
            </Button>
          </div>
        }
      />

      <GlassCard className="p-6">
        <div className="mb-6">
          <ProgressBar progress={project.progress} label="Overall Progress" />
        </div>

        <h3 className="text-xs uppercase font-bold text-text-muted tracking-wider mb-3">Milestone Breakdown</h3>
        <div className="divide-y divide-border">
          {project.milestones.map((m) => (
            <div key={m.id} className="py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center ${
                    m.progress === 100 ? 'bg-[#34d399] text-zinc-950 font-bold' : 'bg-surface-2 text-text-muted'
                  }`}
                >
                  {m.progress === 100 && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <div>
                  <div className="font-bold text-xs text-text">{m.title}</div>
                  <div className="text-[11px] text-text-muted">
                    {m.dueDate ? `Target: ${new Date(m.dueDate).toLocaleDateString()}` : 'In progress'}
                  </div>
                </div>
              </div>

              <Badge
                size="sm"
                variant={m.progress === 100 ? 'completed' : m.progress > 0 ? 'in-progress' : 'planning'}
              >
                {m.progress === 100 ? 'Completed' : m.progress > 0 ? `${m.progress}% In progress` : 'Planning'}
              </Badge>
            </div>
          ))}
        </div>
      </GlassCard>

      <Modal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} title="Request Mentor Feedback">
        <form onSubmit={submitFeedback} className="space-y-4">
          <Input label="Target Project" value={project.name} readOnly />
          <div>
            <label className="block text-xs font-semibold text-text mb-1.5 uppercase tracking-wide">
              Question or Discussion Points
            </label>
            <textarea
              required
              rows={4}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask your assigned faculty mentor for architectural feedback or code review..."
              className="w-full bg-surface-2 border border-border rounded-[8px] px-3.5 py-2.5 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-white resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-3">
            <Button variant="secondary" size="sm" type="button" onClick={() => setFeedbackOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Send Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

/**
 * 5. FACULTY PROJECTS & DETAIL
 */
export function FacultyProjects() {
  const projects = useProjects()
  const items = projects.data?.items || []

  // Summary strip statistics
  const totalCount = items.length
  const inProgressCount = items.filter((p) => p.progress > 0 && p.progress < 100).length
  const completedCount = items.filter((p) => p.progress === 100).length
  const nextDeadline = '30 Nov 2026'

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="DEPARTMENT TRACKING"
        title="Department Projects"
        description="Monitor active capstone projects, milestone completion rates, and student deliverables across the department."
      />

      {/* Summary Strip Above Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-text-muted font-semibold">Total Projects</span>
          <span className="text-2xl font-bold text-text tabular-nums">{totalCount}</span>
        </GlassCard>
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-[#ff4d6a] font-semibold">In Progress</span>
          <span className="text-2xl font-bold text-[#ff4d6a] tabular-nums">{inProgressCount}</span>
        </GlassCard>
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-[#34d399] font-semibold">Completed</span>
          <span className="text-2xl font-bold text-[#34d399] tabular-nums">{completedCount}</span>
        </GlassCard>
        <GlassCard className="p-4 flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wider text-text-muted font-semibold">Next Deadline</span>
          <span className="text-lg font-bold text-text tracking-tight">{nextDeadline}</span>
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {items.map((project) => {
          const statusVariant =
            project.progress === 100
              ? 'completed'
              : project.progress > 0
              ? 'in-progress'
              : 'planning'
          const statusLabel =
            project.progress === 100
              ? 'Completed'
              : project.progress > 0
              ? 'In progress'
              : 'Planning'

          return (
            <GlassCard key={project.id} hoverable className="p-6 flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="w-8 h-8 rounded-lg bg-surface-2 flex items-center justify-center text-text">
                    <FolderKanban className="w-4 h-4 text-[#ff4d6a]" />
                  </span>
                  <Badge size="sm" variant={statusVariant}>
                    {statusLabel}
                  </Badge>
                </div>

                <Link
                  to={`/faculty/projects/${project.id}`}
                  className="font-semibold text-lg text-text hover:text-[#ff4d6a] transition-colors block mb-2"
                >
                  {project.name}
                </Link>
                <p className="text-sm font-normal text-text/[0.78] line-clamp-2 leading-[1.6] mb-4">
                  {project.description}
                </p>
              </div>

              <div>
                <div className="pt-3 border-t border-border">
                  <ProgressBar progress={project.progress} label="Milestone Completion" />
                </div>

                {/* Footer Row: Milestone Count & Due Date */}
                <div className="flex items-center justify-between text-xs text-text/65 pt-3 border-t border-border mt-3">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Target className="w-3.5 h-3.5 text-[#ff4d6a]" />
                    <span>
                      {project.milestones
                        ? `${project.milestones.filter((m) => m.progress === 100).length} of ${project.milestones.length} milestones`
                        : '3 of 5 milestones'}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-text-muted" />
                    <span>
                      {project.dueDate
                        ? `Due ${new Date(project.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                        : 'Due Nov 30'}
                    </span>
                  </span>
                </div>
              </div>
            </GlassCard>
          )
        })}
      </div>
    </div>
  )
}

export function FacultyProjectDetail() {
  const { id } = useParams()
  const projects = useProjects()
  const project = projects.data?.items?.find((p) => p.id === id) || {
    name: 'Campus Telemetry Ingestion',
    description: 'Autonomous sync pipelines and telemetry analytics for CSE department students.',
    progress: 85,
    milestones: [
      { id: 'm1', title: 'Data Pipeline Design', progress: 100 },
      { id: 'm2', title: 'Security & Auth Compliance', progress: 100 },
      { id: 'm3', title: 'Production Cluster Rollout', progress: 50 },
    ],
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="FACULTY AUDIT"
        title={project.name}
        description={project.description}
        action={
          <Link to="/faculty/projects">
            <Button variant="secondary" size="sm" icon={ArrowLeft}>
              Back to Projects
            </Button>
          </Link>
        }
      />

      <GlassCard className="p-6">
        <div className="mb-6">
          <ProgressBar progress={project.progress} label="Completion Progress" />
        </div>

        <h3 className="text-xs uppercase font-bold text-text-muted tracking-wider mb-3">Milestone Status</h3>
        <div className="divide-y divide-border">
          {project.milestones.map((m) => (
            <div key={m.id} className="py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center ${m.progress === 100 ? 'bg-[#34d399] text-zinc-950 font-bold' : 'bg-surface-2 text-text-muted'}`}>
                  {m.progress === 100 && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="font-bold text-xs text-text">{m.title}</span>
              </div>
              <Badge
                size="sm"
                variant={m.progress === 100 ? 'completed' : m.progress > 0 ? 'in-progress' : 'planning'}
              >
                {m.progress === 100 ? 'Verified' : `${m.progress}%`}
              </Badge>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  )
}

/**
 * 6. PORTFOLIO SHOWCASE
 */
export function PortfolioPage({ notify }) {
  const [publicPortfolio, setPublicPortfolio] = useState(false)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    await api.updatePortfolio({ public: publicPortfolio })
    setSaving(false)
    notify?.('Portfolio preferences updated successfully.')
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="CAREER READY"
        title="Portfolio Showcase"
        description="Curate verified repositories, skills, and milestone deliverables for external campus recruiters."
        action={
          <Button variant="primary" size="sm" onClick={save} disabled={saving}>
            {saving ? 'Saving...' : 'Save Portfolio'}
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <GlassCard className="p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-text mb-4">Included Telemetry</h2>
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-xs text-text cursor-pointer">
              <input type="checkbox" defaultChecked className="w-4 h-4 rounded accent-[#c8102e]" />
              <span>Public capstone projects and milestones</span>
            </label>
            <label className="flex items-center gap-3 text-xs text-text cursor-pointer">
              <input type="checkbox" defaultChecked className="w-4 h-4 rounded accent-[#c8102e]" />
              <span>Verified faculty skill ratings</span>
            </label>
            <label className="flex items-center gap-3 text-xs text-text cursor-pointer">
              <input
                type="checkbox"
                checked={publicPortfolio}
                onChange={(e) => setPublicPortfolio(e.target.checked)}
                className="w-4 h-4 rounded accent-[#c8102e]"
              />
              <span>Generate public shareable portfolio URL</span>
            </label>
          </div>
        </GlassCard>

        <GlassCard className="p-6 flex flex-col justify-between border-dashed border-border">
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-[11px] font-mono text-[#ff4d6a] uppercase">PREVIEW CARD</span>
              <Badge variant="accent">CAMPUS CERTIFIED</Badge>
            </div>
            <h3 className="text-xl font-bold text-text mb-1">Aarav Mehta</h3>
            <p className="text-xs text-text-muted mb-4">Computer Science & Engineering · Year 3</p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">TypeScript</Badge>
              <Badge variant="neutral">React</Badge>
              <Badge variant="neutral">Node.js</Badge>
              <Badge variant="neutral">Cloud Architecture</Badge>
            </div>
          </div>
          <div className="text-[11px] text-text-muted pt-4 border-t border-border mt-6">
            Shareable link: https://tracer.campus.edu/p/aaravdev1
          </div>
        </GlassCard>
      </div>
    </div>
  )
}

/**
 * 7. PRIVACY PAGE / DATA PASSPORT
 */
export function PrivacyPage() {
  const privacy = usePrivacy()
  const [visible, setVisible] = useState(true)

  const collected = privacy.data?.collected || [
    'Public GitHub commit counts & repository language breakdowns',
    'Timestamps of code pushes for activity heatmaps',
    'Milestone progress on declared department projects',
    'Zero storage of private code contents or private repos',
  ]

  const visibility = privacy.data?.visibility || [
    { item: 'Faculty Mentors', audience: 'Full progress, milestone & skill ratings' },
    { item: 'Department Coordinator', audience: 'Aggregated cohort trends & participation' },
    { item: 'Recruiters / Public', audience: 'Only what you explicitly publish in Showcase' },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="TRANSPARENCY FIRST"
        title="Your Data Passport"
        description="Campus Tracer operates on privacy-preserving principles. You control what is shared."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <GlassCard className="p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-text mb-4">Collected Telemetry</h2>
          <ul className="space-y-3">
            {collected.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs text-text">
                <Check className="w-4 h-4 text-[#34d399] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </GlassCard>

        <GlassCard className="p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-text mb-4">Access Permissions</h2>
          <div className="space-y-3 mb-6">
            {visibility.map((row, idx) => (
              <div key={idx} className="flex items-center justify-between py-2 border-b border-border text-xs">
                <span className="font-bold text-text">{row.item}</span>
                <span className="text-text-muted">{row.audience}</span>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-3 text-xs text-text cursor-pointer mb-4">
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
              className="w-4 h-4 rounded accent-[#c8102e]"
            />
            <span>Profile visible to assigned faculty mentors</span>
          </label>
          <Button variant="secondary" size="sm" onClick={() => api.updateProfileVisibility(visible)}>
            Save Privacy Choices
          </Button>
        </GlassCard>
      </div>
    </div>
  )
}

/**
 * 8. CONNECT GITHUB
 */
export function ConnectGithub({ notify }) {
  const [connected, setConnected] = useState(() => localStorage.getItem('campus-github-connected') === 'true')

  const connect = async () => {
    await api.startGithubLogin()
    localStorage.setItem('campus-github-connected', 'true')
    setConnected(true)
    notify?.('GitHub account connected.')
  }

  const disconnect = () => {
    localStorage.removeItem('campus-github-connected')
    setConnected(false)
    notify?.('GitHub account disconnected.')
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="OAUTH INTEGRATION"
        title={connected ? 'GitHub Connected' : 'Connect GitHub'}
        description="Link your GitHub profile to synchronize public commit history and showcase your coding journey."
      />

      <GlassCard className="p-8 max-w-xl">
        {connected ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#34d399]/20 flex items-center justify-center text-[#34d399]">
                <Check className="w-5 h-5 stroke-[2.5]" />
              </span>
              <div>
                <h3 className="font-bold text-text text-base">Active Connection</h3>
                <span className="text-xs text-text-muted">Connected as @aaravdev1</span>
              </div>
            </div>
            <p className="text-xs text-text-muted leading-relaxed">
              Automatic sync runs every 6 hours to fetch fresh commit timestamps and repository metadata.
            </p>
            <div className="pt-2">
              <Button variant="secondary" size="sm" onClick={disconnect}>
                Disconnect GitHub Account
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-text-muted leading-relaxed">
              Grant read-only access to your public repositories. We will never ask for write access or private code permissions.
            </p>
            <div>
              <Button variant="primary" size="md" onClick={connect}>
                Connect GitHub with OAuth
              </Button>
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  )
}

/**
 * 9. PREFERENCES
 */
export function PreferencesPage({ notify }) {
  const { theme, toggleTheme } = useUiStore()
  const [email, setEmail] = useState(true)

  const save = async () => {
    await api.updateNotificationPreferences({ email, deadline: true, feedback: true, sync: false })
    notify?.('Preferences saved successfully.')
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="ACCOUNT SETTINGS"
        title="Preferences"
        description="Configure application display preferences and telemetry notification channels."
      />

      <GlassCard className="p-6 max-w-xl flex flex-col gap-6">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div>
            <h3 className="font-bold text-sm text-text">Visual Mode</h3>
            <span className="text-xs text-text-muted">Theme: Red Cosmic ({theme})</span>
          </div>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            Toggle Mode
          </Button>
        </div>

        <div className="space-y-3">
          <h3 className="font-bold text-sm text-text">Email Notifications</h3>
          <label className="flex items-center gap-3 text-xs text-text cursor-pointer">
            <input
              type="checkbox"
              checked={email}
              onChange={(e) => setEmail(e.target.checked)}
              className="w-4 h-4 rounded accent-[#c8102e]"
            />
            <span>Receive weekly summary report via campus email</span>
          </label>
        </div>

        <div className="pt-2">
          <Button variant="primary" size="sm" onClick={save}>
            Save Preferences
          </Button>
        </div>
      </GlassCard>
    </div>
  )
}

/**
 * 10. NOTIFICATIONS PAGE
 */
export function NotificationsPage() {
  const query = useNotifications()
  const [read, setRead] = useState(false)
  const items = query.data?.items || [
    { id: '1', title: 'New Mentor Feedback', detail: 'Dr. Kavita Rao reviewed your milestone submission.', kind: 'feedback', read: false },
    { id: '2', title: 'Weekly Telemetry Ready', detail: 'Your 52-week activity chart has been synchronized.', kind: 'sync', read: true },
    { id: '3', title: 'Milestone Deadline', detail: 'Capstone Sprint 3 closes in 48 hours.', kind: 'milestone', read: false },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="COMMUNICATION"
        title="Notifications"
        description="Important alerts, faculty feedback requests, and system telemetry updates."
        action={
          <Button variant="secondary" size="sm" onClick={() => setRead(true)}>
            Mark All Read
          </Button>
        }
      />

      <GlassCard className="p-0 overflow-hidden divide-y divide-border">
        {items.map((item) => (
          <div
            key={item.id}
            className={`p-4 flex items-start justify-between gap-4 transition-colors ${
              !read && !item.read ? 'bg-surface-2' : 'hover:bg-surface-2'
            }`}
          >
            <div className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-text shrink-0 mt-0.5">
                <Bell className="w-4 h-4 text-[#ff4d6a]" />
              </span>
              <div>
                <div className="font-bold text-xs text-text">{item.title}</div>
                <div className="text-xs text-text-muted mt-0.5">{item.detail}</div>
              </div>
            </div>

            {!read && !item.read && (
              <span className="w-2.5 h-2.5 rounded-full bg-[#c8102e] shadow-[0_0_6px_#ff4d6a] shrink-0 mt-2" />
            )}
          </div>
        ))}
      </GlassCard>
    </div>
  )
}

/**
 * 11. FACULTY SUPPORT RADAR
 */
export function SupportPage({ notify }) {
  const students = useStudents({ page: 1, limit: 20 })
  const items = students.data?.items?.filter((s) => s.supportReasons && s.supportReasons.length) || [
    { id: 's1', name: 'Rohan Sharma', supportReasons: ['No commits in 14 days', 'Milestone overdue'] },
    { id: 's2', name: 'Sneha Patel', supportReasons: ['Low test coverage alert'] },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="PROACTIVE MENTORING"
        title="Support Radar"
        description="Early warning indicators for students who may benefit from faculty check-ins and project assistance."
      />

      <div className="space-y-4">
        {items.map((student) => (
          <GlassCard key={student.id} className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-base text-text">{student.name}</h3>
              <p className="text-xs text-[#fb7185] font-semibold mt-1">
                {student.supportReasons.join(' · ')}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await api.sendCheckin(student.id)
                notify?.(`Check-in message drafted for ${student.name}.`)
              }}
            >
              Send Check-In
            </Button>
          </GlassCard>
        ))}
      </div>
    </div>
  )
}

/**
 * 12. FACULTY COHORTS COMPARISON
 */
export function CohortsPage() {
  const dashboard = useDashboard()
  const cohorts = dashboard.data?.department?.cohortCompare || [
    { technology: 'TypeScript', firstPercent: 78, secondPercent: 62 },
    { technology: 'React / Next.js', firstPercent: 84, secondPercent: 70 },
    { technology: 'Python / ML', firstPercent: 65, secondPercent: 55 },
    { technology: 'Docker / CI-CD', firstPercent: 42, secondPercent: 30 },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="BATCH ANALYTICS"
        title="Cohort Compare"
        description="Aggregate skill adoption and technology distribution comparison between Year 2 and Year 3 cohorts."
      />

      <GlassCard className="p-0 overflow-hidden">
        <table className="w-full text-left text-sm text-text font-sans">
          <thead className="bg-surface-2 text-[11px] uppercase tracking-wider text-text-muted border-b border-border font-bold">
            <tr>
              <th className="px-6 py-4">Technology Track</th>
              <th className="px-6 py-4">Year 2 Adoption</th>
              <th className="px-6 py-4">Year 3 Adoption</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.08]">
            {cohorts.map((row, idx) => (
              <tr key={idx} className="hover:bg-surface-2">
                <td className="px-6 py-4 font-bold text-text">{row.technology}</td>
                <td className="px-6 py-4 text-[#fbbf24] font-mono font-bold">{row.firstPercent}%</td>
                <td className="px-6 py-4 text-[#34d399] font-mono font-bold">{row.secondPercent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlassCard>
    </div>
  )
}

/**
 * 13. REPORTS PAGE
 */
export function ReportsPage({ notify }) {
  const [period, setPeriod] = useState('weekly')
  const [exporting, setExporting] = useState(false)
  const report = useDashboard()

  const exportReport = async () => {
    setExporting(true)
    await api.exportReport({ period })
    setExporting(false)
    notify?.('Official CSE department PDF report generated.')
  }

  const summary = report.data?.summary || {
    eligibleStudents: 142,
    activeProjects: 38,
    technologiesDetected: 14,
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="DEPARTMENT EXPORTS"
        title="Department Reports"
        description="Generate official PDF summaries and accreditation audit exports for college stakeholders."
        action={
          <Button variant="primary" size="sm" disabled={exporting} onClick={exportReport} icon={Download}>
            {exporting ? 'Generating...' : 'Export PDF Report'}
          </Button>
        }
      />

      <GlassCard className="p-6 max-w-xl">
        <div className="flex items-center justify-between pb-4 border-b border-border mb-6">
          <h3 className="font-bold text-sm text-text">Period Range</h3>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="bg-[#2a0309] border border-border text-xs text-text rounded-[6px] px-3 py-1.5 focus:outline-none"
          >
            <option value="weekly">Weekly Cycle</option>
            <option value="monthly">Monthly Cycle</option>
          </select>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs py-2 border-b border-border">
            <span className="text-text-muted">Enrolled Students</span>
            <span className="font-bold font-mono text-text">{summary.eligibleStudents}</span>
          </div>
          <div className="flex items-center justify-between text-xs py-2 border-b border-border">
            <span className="text-text-muted">Active Capstone Projects</span>
            <span className="font-bold font-mono text-[#34d399]">{summary.activeProjects}</span>
          </div>
          <div className="flex items-center justify-between text-xs py-2">
            <span className="text-text-muted">Detected Technologies</span>
            <span className="font-bold font-mono text-[#fbbf24]">{summary.technologiesDetected}</span>
          </div>
        </div>
      </GlassCard>
    </div>
  )
}

/**
 * 14. CODING CLUB HUB
 */
export function ClubPage({ notify }) {
  const events = useEvents()
  const items = events.data?.items || [
    { id: 'e1', title: 'Open Source Hackathon 2026', detail: '48-hour collaborative build sprint for CSE undergraduates.', date: '2026-12-05', participants: 48, optedIn: true },
    { id: 'e2', title: 'Git & Linux Kernel Internals Workshop', detail: 'Hands-on session with upstream maintainers.', date: '2026-12-18', participants: 32, optedIn: false },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="COMMUNITY EVENTS"
        title="Coding Club Hub"
        description="Upcoming tech workshops, open-source hackathons, and student-led study groups."
        action={
          <Button variant="primary" size="sm" onClick={() => notify?.('Event submission draft opened.')}>
            Host Event
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {items.map((event) => (
          <GlassCard key={event.id} className="p-6 flex flex-col justify-between">
            <div>
              <time className="text-[11px] font-mono text-[#ff4d6a] uppercase tracking-wider block mb-2">
                {new Date(event.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
              </time>
              <h3 className="font-bold text-base text-text mb-1">{event.title}</h3>
              <p className="text-xs text-text-muted mb-4">{event.detail}</p>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-border">
              <span className="text-xs text-text-muted font-mono">{event.participants} registered</span>
              <Button
                variant={event.optedIn ? 'secondary' : 'primary'}
                size="sm"
                onClick={async () => {
                  await api.updateEventParticipation(event.id, !event.optedIn)
                  notify?.(event.optedIn ? 'Left event.' : 'Registered for event!')
                }}
              >
                {event.optedIn ? 'Leave Event' : 'Join Event'}
              </Button>
            </div>
          </GlassCard>
        ))}
      </div>
    </div>
  )
}

/**
 * 15. AUDIT LOG
 */
export function AuditPage() {
  const audit = useAudit()
  const items = audit.data?.items || [
    { id: 'a1', action: 'EXPORT_PDF_REPORT', actor: 'Dr. Kavita Rao', detail: 'Generated Weekly Accreditation Telemetry' },
    { id: 'a2', action: 'GITHUB_WEBHOOK_SYNC', actor: 'System Worker', detail: 'Refreshed 142 student commit intervals' },
    { id: 'a3', action: 'SKILL_EVALUATION', actor: 'Aarav Mehta', detail: 'Requested TypeScript review' },
  ]

  return (
    <div className="flex flex-col gap-6 select-none font-sans">
      <PageHeader
        eyebrow="SYSTEM INTEGRITY"
        title="Privacy Audit Log"
        description="Immutable system and faculty access logs ensuring compliance with campus student privacy guidelines."
      />

      <GlassCard className="p-0 overflow-hidden divide-y divide-border">
        {items.map((item) => (
          <div key={item.id} className="p-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-4 h-4 text-[#34d399]" />
              <div>
                <span className="font-bold text-text font-mono">{item.action}</span>
                <p className="text-text-muted text-[11px] mt-0.5">{item.detail}</p>
              </div>
            </div>
            <span className="text-text-muted text-[11px]">{item.actor}</span>
          </div>
        ))}
      </GlassCard>
    </div>
  )
}
