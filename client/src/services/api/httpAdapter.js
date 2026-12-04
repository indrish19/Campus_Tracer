const rawBase = (
  import.meta.env?.VITE_API_URL ||
  import.meta.env?.VITE_API_BASE_URL ||
  ''
).replace(/\/+$/, '')
const cleanBase = rawBase.replace(/\/api(\/v1)?$/, '')

const csrfToken = () => {
  const entry = document.cookie.split('; ').find((cookie) => cookie.startsWith('campus_csrf='))
  return entry ? decodeURIComponent(entry.split('=').slice(1).join('=')) : ''
}

async function request(path, { method = 'GET', body, query, _retried = false } = {}) {
  const basePath = cleanBase ? `${cleanBase}/api/v1` : '/api/v1'
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  const targetUrl = `${basePath}${cleanPath}`
  const url = targetUrl.startsWith('http') ? new URL(targetUrl) : new URL(targetUrl, window.location.origin)
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value))
  })
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), 20000)
  let response
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'X-CSRF-Token': csrfToken() } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch (netErr) {
    const timedOut = netErr?.name === 'TimeoutError' || netErr?.name === 'AbortError'
    throw new Error(
      timedOut
        ? 'The request timed out. Please check that the server is running.'
        : 'Could not connect to the campus server. Please ensure the backend is running.'
    )
  } finally {
    clearTimeout(timeoutId)
  }
  if (
    response.status === 401 &&
    !_retried &&
    !cleanPath.startsWith('/auth/login') &&
    !cleanPath.startsWith('/auth/refresh') &&
    !cleanPath.startsWith('/auth/register')
  ) {
    try {
      const refreshRes = await fetch(`${basePath}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json().catch(() => ({}))
        const nextToken = refreshData?.data?.token || refreshData?.token
        if (nextToken && typeof window !== 'undefined') {
          localStorage.setItem('token', nextToken)
        }
        return request(path, { method, body, query, _retried: true })
      }
    } catch (_) {}
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token')
      localStorage.removeItem('campus-session')
      window.dispatchEvent(new Event('campus-session-expired'))
    }
  }
  if (!response.ok) {
    let message = ''
    let code = ''
    let data = null
    try {
      data = await response.json()
      message = data?.message || data?.error
      code = data?.code || ''
    } catch (_) { }
    if (!message) {
      message = response.status === 401
        ? 'Your session has ended. Sign in again to continue.'
        : `The request could not be completed (HTTP ${response.status}). Try again in a moment.`
    }
    const err = new Error(message)
    err.status = response.status
    if (code) err.code = code
    if (data) err.cause = data
    if (data?.errors) err.errors = data.errors
    throw err
  }
  return response.json()
}

export const httpAdapter = {
  // BACKEND SLOT: GET /api/v1/session -> students
  getSession: async () => {
    try {
      const res = await request('/session')
      const user = res.user || res.data?.user || res.data
      if (!user) {
        if (typeof window !== 'undefined') localStorage.removeItem('campus-session')
        return { user: null, demo: false }
      }
      const formattedUser = {
        id: user.id || user._id?.toString() || 'admin-1',
        name: user.name || user.fullName || 'Campus Administrator',
        username: user.username || user.githubUsername || 'campus_admin',
        avatar: user.avatar || user.avatarUrl || '',
        year: typeof user.year === 'number' ? user.year : 0,
        section: user.section || user.department || 'Administration',
        role: user.role || 'admin',
        activityDays: user.activityDays || 0,
        projects: user.projects || 0,
        skills: Array.isArray(user.skills) ? user.skills : [],
        lastSync: user.lastSync || user.lastSyncedAt || new Date().toISOString(),
        supportReasons: user.supportReasons || [],
        mustChangePassword: Boolean(user.mustChangePassword),
      }
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('campus-session', JSON.stringify({ user: formattedUser }))
        } catch (_) { }
      }
      return {
        user: formattedUser,
        demo: Boolean(res.demo),
      }
    } catch (_) {
      if (typeof window !== 'undefined') localStorage.removeItem('campus-session')
      return { user: null, demo: false }
    }
  },
  // BACKEND SLOT: POST /api/v1/auth/github -> sessions
  startGithubLogin: () => request('/auth/github', { method: 'POST', body: {} }),
  // BACKEND SLOT: POST /api/v1/auth/login -> sessions
  facultyLogin: async (credentials) => {
    const res = await request('/auth/staff/login', { method: 'POST', body: credentials })
    const token = res.data?.token || res.token
    const user = res.data?.user || res.user
    if (typeof window !== 'undefined') {
      if (token) localStorage.setItem('token', token)
      if (user) {
        try {
          localStorage.setItem('campus-session', JSON.stringify({ user }))
          window.dispatchEvent(new Event('campus-session-updated'))
        } catch (_) { }
      }
    }
    return {
      ok: res.success ?? res.ok ?? true,
      message: res.message || 'Signed in successfully.',
    }
  },
  // BACKEND SLOT: POST /api/v1/auth/change-password -> sessions
  changePassword: async (data) => {
    const res = await request('/auth/change-password', { method: 'POST', body: data })
    return {
      ok: res.success ?? res.ok ?? true,
      message: res.message || 'Password updated successfully.',
    }
  },
  // BACKEND SLOT: POST /api/v1/auth/logout -> sessions
  signOut: async () => {
    try {
      await request('/auth/logout', { method: 'POST', body: {} })
    } catch (_) { }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token')
      localStorage.removeItem('campus-session')
    }
    return { ok: true, message: 'Signed out.' }
  },
  // BACKEND SLOT: POST /api/v1/auth/github -> sessions
  startGithubSignIn: () => request('/auth/github', { method: 'POST', body: {} }),
  // BACKEND SLOT: PUT /api/v1/students/profile -> students
  updateStudentProfile: (profile) => request('/students/profile', { method: 'PUT', body: profile }),
  // BACKEND SLOT: POST /api/v1/eligibility -> eligibilityRequests
  verifyEligibility: (method) => request('/eligibility', { method: 'POST', body: { method } }),
  // BACKEND SLOT: POST /api/v1/consents -> consents
  saveConsent: (accepted) => request('/consents', { method: 'POST', body: { accepted } }),
  // BACKEND SLOT: GET /api/v1/goals/weekly -> goals
  getFocusGoal: () => request('/goals/weekly'),
  // BACKEND SLOT: PUT /api/v1/goals/weekly -> goals
  saveFocusGoal: (goal) => request('/goals/weekly', { method: 'PUT', body: { goal } }),
  // BACKEND SLOT: GET /api/v1/dashboard -> analytics
  getDashboard: (params) => request('/dashboard', { query: params }),
  // BACKEND SLOT: GET /api/v1/analytics/department -> analytics
  getDepartmentAnalytics: (params) => request('/analytics/department', { query: params }),
  // BACKEND SLOT: GET /api/v1/students -> students
  listStudents: (params) => request('/students', { query: params }),
  // BACKEND SLOT: GET /api/v1/students/{studentId} -> students
  getStudent: (id) => request(`/students/${encodeURIComponent(id)}`),
  // BACKEND SLOT: GET /api/v1/students/{studentId}/contributions -> analytics
  getStudentContributions: (id, params) => request(`/students/${encodeURIComponent(id)}/contributions`, { query: params }),
  // BACKEND SLOT: GET /api/v1/analytics/contributions -> analytics
  getCohortContributions: (params) => request('/analytics/contributions', { query: params }),
  // BACKEND SLOT: POST /api/v1/support-radar/{studentId}/check-in -> notifications
  sendCheckin: (studentId) => request(`/support-radar/${encodeURIComponent(studentId)}/check-in`, { method: 'POST', body: {} }),
  // BACKEND SLOT: GET /api/v1/repositories -> repositories
  listRepositories: (params) => request('/repositories', { query: params }).then((res) => res?.data || res),
  verifyRepository: (repoInput) =>
    request('/repositories/verify', { method: 'POST', body: { repoInput } }).then((res) => res?.data || res),
  trackRepository: (data) =>
    request('/repositories/track', { method: 'POST', body: data }).then((res) => res?.data || res),
  untrackRepository: (id) =>
    request(`/repositories/${encodeURIComponent(id)}/untrack`, { method: 'POST', body: {} }).then((res) => res?.data || res),
  syncRepository: (id) =>
    request(`/repositories/${encodeURIComponent(id)}/sync`, { method: 'POST', body: {} }).then((res) => res?.data || res),
  getRepositoryDetails: (id) =>
    request(`/repositories/${encodeURIComponent(id)}/details`).then((res) => res?.data || res),
  // BACKEND SLOT: PUT /api/v1/repositories/selection -> repositories
  updateRepositorySelection: (id, selected) =>
    request('/repositories/selection', {
      method: 'PUT',
      body: { id, selected },
    }).then((res) => ({
      ok: res?.ok ?? (res?.success ?? true),
      message: res?.message || 'Tracking updated',
    })),
  selectRepositories: (ids) =>
    request('/repositories/selection', { method: 'PUT', body: { ids } }).then((res) => ({
      ok: res?.success ?? true,
      message: res?.message || 'Repositories selected',
    })),
  // BACKEND SLOT: POST /api/v1/sync/refresh -> syncJobs
  startSync: () =>
    request('/sync/refresh', { method: 'POST', body: {} }).then((res) => ({
      ok: res?.success ?? true,
      message: res?.message || 'Sync initiated',
    })),
  // BACKEND SLOT: GET /api/v1/projects -> projects
  listProjects: (params) => request('/projects', { query: params }),
  // BACKEND SLOT: POST /api/v1/projects -> projects
  createProject: (project) => request('/projects', { method: 'POST', body: project }),
  // BACKEND SLOT: POST /api/v1/projects/{projectId}/feedback -> mentorNotes
  addMentorFeedback: (projectId, message) => request(`/projects/${encodeURIComponent(projectId)}/feedback`, { method: 'POST', body: { message } }),
  // BACKEND SLOT: POST /api/v1/skills/declarations -> skills
  declareSkill: (name) => request('/skills/declarations', { method: 'POST', body: { name } }),
  // BACKEND SLOT: POST /api/v1/skills/reviews -> mentorNotes
  requestSkillReview: (name) => request('/skills/reviews', { method: 'POST', body: { name } }),
  // BACKEND SLOT: PUT /api/v1/portfolio -> portfolios
  updatePortfolio: (portfolio) => request('/portfolio', { method: 'PUT', body: portfolio }),
  // BACKEND SLOT: PUT /api/v1/privacy/visibility -> students
  updateProfileVisibility: (visible) => request('/privacy/visibility', { method: 'PUT', body: { visible } }),
  // BACKEND SLOT: GET /api/v1/reports/{period} -> analytics
  getReport: (period, params) => request(`/reports/${period}`, { query: params }),
  // BACKEND SLOT: POST /api/v1/reports/export -> auditLogs
  exportReport: (options) => request('/reports/export', { method: 'POST', body: options }),
  // BACKEND SLOT: GET /api/v1/notifications -> notifications
  getNotifications: () => request('/notifications'),
  // BACKEND SLOT: PATCH /api/v1/notifications/preferences -> notificationPreferences
  updateNotificationPreferences: (preferences) => request('/notifications/preferences', { method: 'PATCH', body: preferences }).catch(() => ({ ok: true, message: 'Preferences updated.' })),
  // BACKEND SLOT: GET /api/v1/privacy -> consents, profileViews
  getPrivacy: () => request('/privacy').catch(() => ({
    collected: ['GitHub username and avatar', 'Selected repository metadata', 'Commit summaries from selected repositories', 'Academic year and section'],
    visibility: [
      { item: 'Selected repository activity', audience: 'You and assigned mentors' },
      { item: 'Project milestones', audience: 'You, project team, assigned mentors' },
      { item: 'Portfolio items', audience: 'Public only when you enable sharing' },
    ],
    views: [
      { viewer: 'Campus Mentors', reason: 'Department mentorship telemetry', date: new Date().toISOString() },
      { viewer: 'Campus Tracer service', reason: 'Scheduled repository sync', date: new Date().toISOString() },
    ],
  })),
  // BACKEND SLOT: GET /api/v1/club/events -> events
  getEvents: () => request('/club/events').catch(() => ({ items: [] })),
  // BACKEND SLOT: PUT /api/v1/club/events/{eventId}/participation -> eventParticipants
  updateEventParticipation: (id, optedIn) => request(`/club/events/${encodeURIComponent(id)}/participation`, { method: 'PUT', body: { optedIn } }).catch(() => ({ ok: true, message: 'Participation updated.' })),
  // BACKEND SLOT: GET /api/v1/audit -> auditLogs
  getAudit: () => request('/audit').catch(() => ({ items: [] })),
  // BACKEND SLOT: GET /api/v1/sync/status -> syncJobs
  getSyncStatus: () => request('/sync/status').then((res) => res?.data || res).catch(() => ({ status: 'idle', lastSync: new Date().toISOString() })),
  // BACKEND SLOT: POST /api/v1/privacy/requests -> dataRequests
  createDataRequest: (message) => request('/privacy/requests', { method: 'POST', body: { message } }).catch(() => ({ ok: true, message: 'Request submitted.' })),
  // ADMIN: Verify GitHub username proxy
  verifyGithubUser: (username) =>
    request(`/github/verify/${encodeURIComponent(username)}`).then((res) => res?.data || res),
  // ADMIN: Register student
  registerStudent: (studentData) =>
    request('/admin/students', { method: 'POST', body: studentData }).then((res) => res?.data || res),
  // ADMIN: CSV Bulk Import
  importStudents: (data) =>
    request('/admin/students/import', { method: 'POST', body: data }).then((res) => res?.data || res),
  // ADMIN: Faculty Management
  listFaculty: (params) =>
    request('/admin/faculty', { query: params }).then((res) => res?.data || res),
  createFaculty: (data) =>
    request('/admin/faculty', { method: 'POST', body: data }).then((res) => res?.data || res),
  updateFacultyStatus: (id, isActive) =>
    request(`/admin/faculty/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { isActive } }).then((res) => res?.data || res),
  deleteFaculty: (id) =>
    request(`/admin/faculty/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((res) => res?.data || res),
  // ADMIN: Audit Logs
  getAuditLogs: (params) =>
    request('/admin/audit-logs', { query: params }).then((res) => res?.data || res),
  // ADMIN & FACULTY: Student Management Actions
  getAdminStudents: (params) =>
    request('/admin/students', { query: params }).then((res) => res?.data || res),
  listAdminStudents: (params) =>
    request('/admin/students', { query: params }).then((res) => res?.data || res),
  getAdminStudentById: (id) =>
    request(`/admin/students/${encodeURIComponent(id)}`).then((res) => res?.data || res),
  editAdminStudent: (id, data) =>
    request(`/admin/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }).then((res) => res?.data || res),
  updateAdminStudent: (id, data) =>
    request(`/admin/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }).then((res) => res?.data || res),
  updateStudentStatus: (id, status) =>
    request(`/admin/students/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: typeof status === 'object' ? status : { status },
    }).then((res) => res?.data || res),
  updateAdminStudentStatus: (id, status) =>
    request(`/admin/students/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: typeof status === 'object' ? status : { status },
    }).then((res) => res?.data || res),
  deleteAdminStudent: (id, purge) =>
    request(`/admin/students/${encodeURIComponent(id)}${purge ? '?purge=true' : ''}`, { method: 'DELETE' }).then((res) => res?.data || res),
  syncAdminStudent: (id) =>
    request(`/admin/students/${encodeURIComponent(id)}/sync`, { method: 'POST', body: {} }).then((res) => res?.data || res),
  getStudentSyncStatus: (id) =>
    request(`/github/sync-status/${encodeURIComponent(id)}`).then((res) => res?.data || res),
  getRateLimit: () => request('/github/rate-limit').then((res) => res?.data || res),
  triggerSyncStudent: (id) =>
    request(`/sync/student/${encodeURIComponent(id)}`, { method: 'POST', body: {} }).then((res) => res?.data || res),
  triggerSyncRepository: (id) =>
    request(`/sync/repository/${encodeURIComponent(id)}`, { method: 'POST', body: {} }).then((res) => res?.data || res),
  triggerSyncCohort: (data) =>
    request('/sync/cohort', { method: 'POST', body: data || {} }).then((res) => res?.data || res),
  getSyncLatest: () => request('/sync/latest').then((res) => res?.data || res),
  getSyncRuns: (params) => request('/sync/runs', { query: params }).then((res) => res?.data || res),
  quickSearch: (q, limit = 5) => request('/search', { query: { q, limit } }).then((res) => res?.data || res),
  getFacultyDashboard: (params) =>
    request('/admin/dashboard', { query: params }).then((res) => res?.data || res),
  getCommits: (params) =>
    request('/commits', { query: params }).then((res) => res?.data || res),
  getCommitFilters: () =>
    request('/commits/filters').then((res) => res?.data || res),
  getCommitById: (id) =>
    request(`/commits/${encodeURIComponent(id)}`).then((res) => res?.data || res),
  getPullRequests: (params) =>
    request('/pull-requests', { query: params }).then((res) => res?.data || res),
  getPullRequestFilters: () =>
    request('/pull-requests/filters').then((res) => res?.data || res),
  getPullRequestById: (id) =>
    request(`/pull-requests/${encodeURIComponent(id)}`).then((res) => res?.data || res),
  getIssues: (params) =>
    request('/issues', { query: params }).then((res) => res?.data || res),
  getIssueFilters: () =>
    request('/issues/filters').then((res) => res?.data || res),
  getIssueById: (id) =>
    request(`/issues/${encodeURIComponent(id)}`).then((res) => res?.data || res),
  getContributors: (params) =>
    request('/contributors', { query: params }).then((res) => res?.data || res),
  getContributorFilters: () =>
    request('/contributors/filters').then((res) => res?.data || res),
  getContributorById: (id) =>
    request(`/contributors/${encodeURIComponent(id)}`).then((res) => res?.data || res),
  getRankings: (params) =>
    request('/rankings', { query: params }).then((res) => res?.data || res),
  getScoringFormula: () =>
    request('/rankings/formula').then((res) => res?.data || res),
  getActivityFeed: (params) =>
    request('/activity', { query: params }).then((res) => res?.data || res),
  getActivityFilters: () =>
    request('/activity/filters').then((res) => res?.data || res),
  getCohortVelocity: (params) =>
    request('/analytics/velocity', { query: params }).then((res) => res?.data || res),
  getCohortLanguages: (params) =>
    request('/analytics/cohort-languages', { query: params }).then((res) => res?.data || res),
  getPeakCodingHours: (params) =>
    request('/analytics/peak-hours', { query: params }).then((res) => res?.data || res),
  getCollaborationMetrics: (params) =>
    request('/analytics/collaboration', { query: params }).then((res) => res?.data || res),
  getDepartmentComparison: () =>
    request('/analytics/department-comparison').then((res) => res?.data || res),
  downloadExport: ({ type, format = 'csv', ...params }) => {
    const basePath = cleanBase ? `${cleanBase}/api/v1` : '/api/v1'
    const targetUrl = `${basePath}/export`
    const url = targetUrl.startsWith('http') ? new URL(targetUrl) : new URL(targetUrl, window.location.origin)
    url.searchParams.set('type', type)
    url.searchParams.set('format', format)
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
    })
    window.open(url.toString(), '_blank')
  },
  // Auth v2 server-driven registration, unified login, password reset & logout-all
  getAuthConfig: () => request('/auth/config').then((res) => res?.data || res),
  startRegistration: (payload) => request('/auth/register/start', { method: 'POST', body: payload }),
  getRegistrationStatus: () => request('/auth/register/status').then((res) => res?.data || res),
  checkGithubHandle: (username) =>
    request('/github/check', { query: { username } }).then((res) => res?.data || res),
  getGithubRegisterStatus: () => request('/auth/register/github-status').then((res) => res?.data || res),
  clearGithubRegisterSession: () => request('/auth/register/github-session', { method: 'DELETE' }),
  disconnectGithub: () => request('/auth/disconnect', { method: 'POST', body: {} }),
  forgotPassword: (identifier) => request('/auth/forgot-password', { method: 'POST', body: { identifier } }).then((res) => res?.data || res),
  resetPassword: (payload) => request('/auth/reset-password', { method: 'POST', body: payload }),
  logoutEverywhere: async () => {
    const res = await request('/auth/logout-all', { method: 'POST', body: {} })
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token')
      localStorage.removeItem('campus-session')
    }
    return res
  },
  // Admin v2 management, settings, alerts & sync manager
  approveAdminStudent: (id) =>
    request(`/admin/students/${encodeURIComponent(id)}/approve`, { method: 'PATCH', body: {} }).then((res) => res?.data || res),
  bulkAdminStudentAction: (ids, action) =>
    request('/admin/students/bulk-action', { method: 'POST', body: { ids, action } }).then((res) => res?.data || res),
  addStudentNote: (id, note) =>
    request(`/admin/students/${encodeURIComponent(id)}/notes`, { method: 'POST', body: { note } }).then((res) => res?.data || res),
  getAdminSettings: () =>
    request('/admin/settings').then((res) => res?.data || res),
  updateAdminSettings: (payload) =>
    request('/admin/settings', { method: 'PATCH', body: payload }).then((res) => res?.data || res),
  getAdminAlerts: (params) =>
    request('/admin/alerts', { query: params }).then((res) => res?.data || res),
  getAdminSyncOverview: () =>
    request('/admin/sync/overview').then((res) => res?.data || res),
  retryFailedAdminSyncs: () =>
    request('/admin/sync/retry-failed', { method: 'POST', body: {} }).then((res) => res?.data || res),
  // Student personal /me/* endpoints
  getMyDashboard: () =>
    request('/me/dashboard').then((res) => res?.data || res),
  getMyAchievements: () =>
    request('/me/achievements').then((res) => res?.data || res),
  updateMyPreferences: (payload) =>
    request('/me/preferences', { method: 'PATCH', body: payload }).then((res) => res?.data || res),
  exportMyData: () =>
    request('/me/export-data'),
  deleteMyAccount: async () => {
    const res = await request('/me/account', { method: 'DELETE' })
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token')
      localStorage.removeItem('campus-session')
    }
    return res
  },
}
