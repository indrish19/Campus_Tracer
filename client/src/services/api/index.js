import { schemas } from '../../../../shared/schemas.js'
import { httpAdapter } from './httpAdapter.js'
import { mockAdapter } from './mockAdapter.js'

export class ApiContractError extends Error {
  constructor(error) {
    super('The service returned information in an unexpected format. Please refresh and try again.')
    this.name = 'ApiContractError'
    this.cause = error
  }
}

const adapter = import.meta.env?.VITE_DATA_SOURCE === 'http' ? httpAdapter : mockAdapter

async function validated(method, schemaName, ...args) {
  const result = await adapter[method](...args)
  const parsed = schemas[schemaName].safeParse(result)
  if (!parsed.success) throw new ApiContractError(parsed.error)
  return parsed.data
}

export const api = {
  getSession: async () => {
    const result = await adapter.getSession()
    if (!result || !result.user) return { user: null, demo: false }
    const parsed = schemas.session.safeParse(result)
    if (!parsed.success) throw new ApiContractError(parsed.error)
    return parsed.data
  },
  startGithubLogin: () => validated('startGithubLogin', 'action'),
  facultyLogin: (credentials) => validated('facultyLogin', 'action', credentials),
  changePassword: (data) => validated('changePassword', 'action', data),
  signOut: () => validated('signOut', 'action'),
  startGithubSignIn: () => validated('startGithubSignIn', 'action'),
  updateStudentProfile: (profile) => validated('updateStudentProfile', 'student', profile),
  verifyEligibility: (method) => validated('verifyEligibility', 'action', method),
  saveConsent: (accepted) => validated('saveConsent', 'action', accepted),
  getFocusGoal: () => validated('getFocusGoal', 'goal'),
  saveFocusGoal: (goal) => validated('saveFocusGoal', 'action', goal),
  getDashboard: (params) => validated('getDashboard', 'dashboard', params),
  getDepartmentAnalytics: (params) => validated('getDepartmentAnalytics', 'dashboard', params),
  listStudents: (params) => validated('listStudents', 'students', params),
  getStudent: (id) => validated('getStudent', 'student', id),
  getStudentContributions: (id, params) => validated('getStudentContributions', 'contributions', id, params),
  getCohortContributions: (params) => validated('getCohortContributions', 'cohortContributions', params),
  sendCheckin: (studentId) => validated('sendCheckin', 'action', studentId),
  listRepositories: (params) => validated('listRepositories', 'repositories', params),
  updateRepositorySelection: (id, selected) => validated('updateRepositorySelection', 'action', id, selected),
  selectRepositories: (ids) => validated('selectRepositories', 'action', ids),
  startSync: () => validated('startSync', 'action'),
  listProjects: (params) => validated('listProjects', 'projects', params),
  createProject: async (project) => {
    const result = await adapter.createProject(project)
    const parsed = schemas.project.safeParse(result)
    if (!parsed.success) throw new ApiContractError(parsed.error)
    return parsed.data
  },
  addMentorFeedback: (projectId, message) => validated('addMentorFeedback', 'action', projectId, message),
  declareSkill: (name) => validated('declareSkill', 'action', name),
  requestSkillReview: (name) => validated('requestSkillReview', 'action', name),
  updatePortfolio: (portfolio) => validated('updatePortfolio', 'action', portfolio),
  updateProfileVisibility: (visible) => validated('updateProfileVisibility', 'action', visible),
  getReport: (period, params) => validated('getReport', 'report', period, params),
  exportReport: (options) => validated('exportReport', 'action', options),
  getNotifications: () => validated('getNotifications', 'notifications'),
  updateNotificationPreferences: (preferences) => validated('updateNotificationPreferences', 'action', preferences),
  getPrivacy: () => validated('getPrivacy', 'privacy'),
  getEvents: () => validated('getEvents', 'events'),
  updateEventParticipation: (id, optedIn) => validated('updateEventParticipation', 'action', id, optedIn),
  getAudit: () => validated('getAudit', 'audit'),
  getSyncStatus: () => validated('getSyncStatus', 'sync'),
  createDataRequest: (message) => validated('createDataRequest', 'action', message),
  verifyGithubUser: (username) => adapter.verifyGithubUser(username),
  registerStudent: (studentData) => adapter.registerStudent(studentData),
  importStudents: (data) => adapter.importStudents(data),
  listFaculty: (params) => adapter.listFaculty(params),
  createFaculty: (data) => adapter.createFaculty(data),
  updateFacultyStatus: (id, isActive) => adapter.updateFacultyStatus(id, isActive),
  deleteFaculty: (id) => adapter.deleteFaculty(id),
  getAuditLogs: (params) => adapter.getAuditLogs(params),
  getAdminStudents: (params) =>
    adapter.getAdminStudents ? adapter.getAdminStudents(params) : adapter.listAdminStudents(params),
  listAdminStudents: (params) =>
    adapter.listAdminStudents ? adapter.listAdminStudents(params) : adapter.getAdminStudents(params),
  getAdminStudentById: (id) => adapter.getAdminStudentById(id),
  editAdminStudent: (id, data) =>
    adapter.editAdminStudent ? adapter.editAdminStudent(id, data) : adapter.updateAdminStudent(id, data),
  updateAdminStudent: (id, data) =>
    adapter.updateAdminStudent ? adapter.updateAdminStudent(id, data) : adapter.editAdminStudent(id, data),
  updateStudentStatus: (id, status) =>
    adapter.updateStudentStatus ? adapter.updateStudentStatus(id, status) : adapter.updateAdminStudentStatus(id, status),
  updateAdminStudentStatus: (id, status) =>
    adapter.updateAdminStudentStatus ? adapter.updateAdminStudentStatus(id, status) : adapter.updateStudentStatus(id, status),
  deleteAdminStudent: (id, purge) => adapter.deleteAdminStudent(id, purge),
  syncAdminStudent: (id) => adapter.syncAdminStudent(id),
  getStudentSyncStatus: (id) =>
    adapter.getStudentSyncStatus ? adapter.getStudentSyncStatus(id) : adapter.getSyncStatus(id),
  getRateLimit: () => (adapter.getRateLimit ? adapter.getRateLimit() : Promise.resolve(null)),
  triggerSyncStudent: (id) => adapter.triggerSyncStudent(id),
  triggerSyncRepository: (id) => adapter.triggerSyncRepository(id),
  triggerSyncCohort: (data) => adapter.triggerSyncCohort(data),
  getSyncLatest: () => (adapter.getSyncLatest ? adapter.getSyncLatest() : Promise.resolve(null)),
  getSyncRuns: (params) => (adapter.getSyncRuns ? adapter.getSyncRuns(params) : Promise.resolve({ runs: [] })),
  quickSearch: (q, limit) => (adapter.quickSearch ? adapter.quickSearch(q, limit) : Promise.resolve({ totalMatches: 0 })),
  verifyRepository: (repoInput) => adapter.verifyRepository(repoInput),
  trackRepository: (data) => adapter.trackRepository(data),
  untrackRepository: (id) => adapter.untrackRepository(id),
  syncRepository: (id) => adapter.syncRepository(id),
  getRepositoryDetails: (id) => adapter.getRepositoryDetails(id),
  getFacultyDashboard: (params) =>
    adapter.getFacultyDashboard
      ? adapter.getFacultyDashboard(params)
      : adapter.getDashboard(params),
  getCommits: (params) =>
    adapter.getCommits ? adapter.getCommits(params) : Promise.resolve({ commits: [], items: [] }),
  getCommitFilters: () =>
    adapter.getCommitFilters ? adapter.getCommitFilters() : Promise.resolve({ students: [], repositories: [] }),
  getCommitById: (id) =>
    adapter.getCommitById ? adapter.getCommitById(id) : Promise.resolve(null),
  getPullRequests: (params) =>
    adapter.getPullRequests ? adapter.getPullRequests(params) : Promise.resolve({ pullRequests: [], items: [], kpis: {} }),
  getPullRequestFilters: () =>
    adapter.getPullRequestFilters ? adapter.getPullRequestFilters() : Promise.resolve({ students: [], repositories: [] }),
  getPullRequestById: (id) =>
    adapter.getPullRequestById ? adapter.getPullRequestById(id) : Promise.resolve(null),
  getIssues: (params) =>
    adapter.getIssues ? adapter.getIssues(params) : Promise.resolve({ issues: [], items: [], kpis: {} }),
  getIssueFilters: () =>
    adapter.getIssueFilters ? adapter.getIssueFilters() : Promise.resolve({ students: [], repositories: [], labels: [] }),
  getIssueById: (id) =>
    adapter.getIssueById ? adapter.getIssueById(id) : Promise.resolve(null),
  getContributors: (params) =>
    adapter.getContributors ? adapter.getContributors(params) : Promise.resolve({ contributors: [], items: [], kpis: {}, pagination: {} }),
  getContributorFilters: () =>
    adapter.getContributorFilters ? adapter.getContributorFilters() : Promise.resolve({ departments: [], batches: [], repositories: [] }),
  getContributorById: (id) =>
    adapter.getContributorById ? adapter.getContributorById(id) : Promise.resolve(null),
  getRankings: (params) =>
    adapter.getRankings ? adapter.getRankings(params) : Promise.resolve({ podium: [], rankings: [], items: [], pagination: {} }),
  getScoringFormula: () =>
    adapter.getScoringFormula ? adapter.getScoringFormula() : Promise.resolve({ weights: {}, formula: '', components: [] }),
  getActivityFeed: (params) =>
    adapter.getActivityFeed ? adapter.getActivityFeed(params) : Promise.resolve({ events: [], items: [], kpis: {}, pagination: {} }),
  getActivityFilters: () =>
    adapter.getActivityFilters ? adapter.getActivityFilters() : Promise.resolve({ types: [], repositories: [], students: [] }),
  getCohortVelocity: (params) =>
    adapter.getCohortVelocity ? adapter.getCohortVelocity(params) : Promise.resolve({ timeline: [], summary: {} }),
  getCohortLanguages: (params) =>
    adapter.getCohortLanguages ? adapter.getCohortLanguages(params) : Promise.resolve({ languages: [] }),
  getPeakCodingHours: (params) =>
    adapter.getPeakCodingHours ? adapter.getPeakCodingHours(params) : Promise.resolve({ timeOfDay: [], daysOfWeek: [] }),
  getCollaborationMetrics: (params) =>
    adapter.getCollaborationMetrics ? adapter.getCollaborationMetrics(params) : Promise.resolve({}),
  getDepartmentComparison: () =>
    adapter.getDepartmentComparison ? adapter.getDepartmentComparison() : Promise.resolve({ departments: [] }),
  downloadExport: (options) => {
    if (adapter.downloadExport) {
      adapter.downloadExport(options)
    }
  },
  getAuthConfig: () =>
    adapter.getAuthConfig
      ? adapter.getAuthConfig()
      : Promise.resolve({
          allowedEmailDomains: ['gmrit.edu.in', 'campus.edu'],
          requireApproval: false,
          departments: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'AIDS', 'CSBS'],
          batches: ['2024-2028', '2023-2027', '2022-2026', '2025-2029'],
          rollNumberExample: '24341A05C3',
        }),
  startRegistration: (payload) =>
    adapter.startRegistration ? adapter.startRegistration(payload) : Promise.resolve({ ok: true }),
  getRegistrationStatus: () =>
    adapter.getRegistrationStatus
      ? adapter.getRegistrationStatus()
      : Promise.resolve({ state: 'none' }),
  getGithubRegisterStatus: () =>
    adapter.getGithubRegisterStatus ? adapter.getGithubRegisterStatus() : Promise.resolve({ verified: false, github: null }),
  checkGithubHandle: (username) =>
    adapter.checkGithubHandle
      ? adapter.checkGithubHandle(username)
      : Promise.resolve({ exists: false, alreadyLinked: false }),
  clearGithubRegisterSession: () =>
    adapter.clearGithubRegisterSession ? adapter.clearGithubRegisterSession() : Promise.resolve({ ok: true }),
  disconnectGithub: () =>
    adapter.disconnectGithub ? adapter.disconnectGithub() : Promise.resolve({ ok: true }),
  forgotPassword: (identifier) =>
    adapter.forgotPassword ? adapter.forgotPassword(identifier) : Promise.resolve({ message: 'Reset instructions sent.' }),
  resetPassword: (payload) =>
    adapter.resetPassword ? adapter.resetPassword(payload) : Promise.resolve({ message: 'Password reset.' }),
  logoutEverywhere: () =>
    adapter.logoutEverywhere ? adapter.logoutEverywhere() : adapter.signOut(),
  approveAdminStudent: (id) =>
    adapter.approveAdminStudent ? adapter.approveAdminStudent(id) : Promise.resolve({}),
  bulkAdminStudentAction: (ids, action) =>
    adapter.bulkAdminStudentAction ? adapter.bulkAdminStudentAction(ids, action) : Promise.resolve({ affected: 0 }),
  addStudentNote: (id, note) =>
    adapter.addStudentNote ? adapter.addStudentNote(id, note) : Promise.resolve([]),
  getAdminSettings: () =>
    adapter.getAdminSettings ? adapter.getAdminSettings() : Promise.resolve({}),
  updateAdminSettings: (payload) =>
    adapter.updateAdminSettings ? adapter.updateAdminSettings(payload) : Promise.resolve({}),
  getAdminAlerts: (params) =>
    adapter.getAdminAlerts ? adapter.getAdminAlerts(params) : Promise.resolve({ inactiveStudents: [], failedSyncs: [], pendingApprovals: [] }),
  getAdminSyncOverview: () =>
    adapter.getAdminSyncOverview ? adapter.getAdminSyncOverview() : Promise.resolve({ rateLimit: null, statusCounts: {}, students: [], recentRuns: [] }),
  retryFailedAdminSyncs: () =>
    adapter.retryFailedAdminSyncs ? adapter.retryFailedAdminSyncs() : Promise.resolve({ retriedCount: 0 }),
  getMyDashboard: () =>
    adapter.getMyDashboard ? adapter.getMyDashboard() : adapter.getDashboard(),
  getMyAchievements: () =>
    adapter.getMyAchievements ? adapter.getMyAchievements() : Promise.resolve({ badges: [], unlockedCount: 0, totalCount: 0 }),
  updateMyPreferences: (payload) =>
    adapter.updateMyPreferences ? adapter.updateMyPreferences(payload) : Promise.resolve({}),
  exportMyData: () =>
    adapter.exportMyData ? adapter.exportMyData() : Promise.resolve({}),
  deleteMyAccount: () =>
    adapter.deleteMyAccount ? adapter.deleteMyAccount() : Promise.resolve({ ok: true }),
}

export default api
