import { z } from 'zod'

export const RoleSchema = z.enum(['student', 'faculty', 'coordinator', 'admin'])

export const StudentSchema = z.object({
  id: z.string(),
  name: z.string(),
  username: z.string(),
  avatar: z.string().optional(),
  year: z.number().int(),
  section: z.string(),
  role: RoleSchema,
  activityDays: z.number().int(),
  projects: z.number().int(),
  skills: z.array(z.string()),
  lastSync: z.string(),
  supportReasons: z.array(z.string()).optional(),
}).passthrough()

export const StudentPageSchema = z.object({
  items: z.array(StudentSchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
})

export const ContributionDaySchema = z.object({
  date: z.string(),
  commits: z.number().nonnegative(),
  prs: z.number().nonnegative(),
  reviews: z.number().nonnegative(),
  issues: z.number().nonnegative(),
  total: z.number().nonnegative(),
  entries: z.array(z.object({
    id: z.string(),
    kind: z.enum(['commit', 'pull request', 'review', 'issue']),
    message: z.string(),
    repository: z.string(),
    hour: z.number().int().min(0).max(23).optional(),
    language: z.string().optional(),
  })).optional(),
})

export const ContributionsSchema = z.object({
  days: z.array(ContributionDaySchema),
})

export const CohortContributionsSchema = z.object({
  days: z.array(ContributionDaySchema),
  students: z.number().int(),
  aggregation: z.enum(['sum', 'average']),
})

export const RepositorySchema = z.object({
  id: z.string().optional(),
  _id: z.any().optional(),
  name: z.string(),
  fullName: z.string().optional(),
  description: z.string().nullable().optional(),
  language: z.string().optional(),
  primaryLanguage: z.string().optional(),
  visibility: z.string().optional(),
  selected: z.boolean().optional(),
  isTracking: z.boolean().optional(),
  stars: z.number().int().optional(),
  forks: z.number().int().optional(),
  openIssues: z.number().int().optional(),
  commitCount: z.number().int().optional(),
  prCount: z.number().int().optional(),
  contributorCount: z.number().int().optional(),
  updatedAt: z.any().optional(),
  lastSyncedAt: z.any().optional(),
  htmlUrl: z.string().optional(),
  health: z.number().int().optional(),
}).passthrough()

export const RepositoryPageSchema = z.object({
  items: z.array(RepositorySchema).optional(),
  repositories: z.array(RepositorySchema).optional(),
  page: z.number().int().optional(),
  limit: z.number().int().optional(),
  total: z.number().int().optional(),
  totalCount: z.number().int().optional(),
}).passthrough()

export const CommitSchema = z.object({
  id: z.string(),
  message: z.string(),
  repository: z.string(),
  branch: z.string(),
  date: z.string(),
  additions: z.number().int(),
  deletions: z.number().int(),
})

export const SkillSchema = z.object({
  name: z.string(),
  level: z.number(),
  state: z.enum(['detected', 'declared', 'verified']),
  evidence: z.array(z.string()),
})

export const MilestoneSchema = z.object({
  id: z.string(),
  title: z.string(),
  progress: z.number().int(),
  dueDate: z.string(),
  status: z.string(),
})

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  progress: z.number().int(),
  status: z.string(),
  milestones: z.array(MilestoneSchema),
  members: z.array(z.string()),
  repository: z.string(),
})

export const ProjectPageSchema = z.object({
  items: z.array(ProjectSchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
})

export const DashboardSchema = z.object({
  summary: z.object({
    activeDays: z.number().int().optional(),
    repositories: z.number().int().optional(),
    projects: z.number().int().optional(),
    syncStatus: z.string().optional(),
    lastSync: z.string().optional(),
    eligibleStudents: z.number().int().optional(),
    activeProjects: z.number().int().optional(),
    sharedRepositories: z.number().int().optional(),
    followUps: z.number().int().optional(),
    technologiesDetected: z.number().int().optional(),
  }).passthrough().optional(),
  department: z.any().optional(),
  trend: z.array(z.record(z.string(), z.union([z.string(), z.number()]))).optional(),
  commits: z.array(CommitSchema).optional(),
  repositories: z.array(RepositorySchema).optional(),
  skills: z.array(SkillSchema).optional(),
  projects: z.array(ProjectSchema).optional(),
  journey: z.array(z.object({
    id: z.string(),
    title: z.string(),
    note: z.string(),
    date: z.string(),
  })).optional(),
  kpis: z.any().optional(),
  rateLimit: z.any().optional(),
  syncTelemetry: z.any().optional(),
  scoring: z.any().optional(),
  recentActivity: z.any().optional(),
  rankings: z.any().optional(),
  trackedRepositories: z.any().optional(),
}).passthrough()

export const ActionResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
})

export const ReportSchema = z.object({
  period: z.string(),
  title: z.string(),
  insights: z.array(z.string()),
  deadlines: z.array(z.string()),
})

export const NotificationListSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    title: z.string(),
    detail: z.string(),
    kind: z.string(),
    date: z.string(),
    read: z.boolean(),
  })),
  unread: z.number().int(),
})

export const DataPassportSchema = z.object({
  collected: z.array(z.string()),
  visibility: z.array(z.object({ item: z.string(), audience: z.string() })),
  views: z.array(z.object({ viewer: z.string(), reason: z.string(), date: z.string() })),
})

export const EventListSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    title: z.string(),
    date: z.string(),
    detail: z.string(),
    participants: z.number().int(),
    optedIn: z.boolean(),
  })),
})

export const AuditListSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    action: z.string(),
    actor: z.string(),
    date: z.string(),
    detail: z.string(),
  })),
})

export const SyncStatusSchema = z.object({
  status: z.string(),
  lastSync: z.string(),
  queueDepth: z.number().int(),
  errors: z.array(z.string()),
})

export const SessionSchema = z.object({
  user: StudentSchema,
  demo: z.boolean(),
}).passthrough()

export const GoalSchema = z.object({ goal: z.string() })

export const schemas = {
  dashboard: DashboardSchema,
  students: StudentPageSchema,
  student: StudentSchema,
  contributions: ContributionsSchema,
  cohortContributions: CohortContributionsSchema,
  repositories: RepositoryPageSchema,
  projects: ProjectPageSchema,
  project: ProjectSchema,
  report: ReportSchema,
  notifications: NotificationListSchema,
  privacy: DataPassportSchema,
  events: EventListSchema,
  audit: AuditListSchema,
  sync: SyncStatusSchema,
  action: ActionResultSchema,
  session: SessionSchema,
  goal: GoalSchema,
}
