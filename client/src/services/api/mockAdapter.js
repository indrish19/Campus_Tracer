const firstNames = ['Aarav', 'Aisha', 'Ananya', 'Arjun', 'Diya', 'Ishaan', 'Kavya', 'Mira', 'Neel', 'Rohan', 'Sara', 'Vihaan']
const lastNames = ['Kapoor', 'Mehta', 'Nair', 'Rao', 'Shah', 'Iyer', 'Das', 'Joshi', 'Menon', 'Patel']
const skillPool = ['React', 'TypeScript', 'Node.js', 'Python', 'MongoDB', 'Figma', 'Docker', 'PostgreSQL']
const now = new Date()
const isoDaysAgo = (days) => new Date(now.getTime() - days * 86_400_000).toISOString()
const dateKey = (date) => date.toISOString().slice(0, 10)

function contributionDays(studentId, from, to) {
  const end = to ? new Date(`${to}T00:00:00.000Z`) : new Date(`${dateKey(now)}T00:00:00.000Z`)
  const start = from ? new Date(`${from}T00:00:00.000Z`) : new Date(end.getTime() - 364 * 86_400_000)
  const seed = [...studentId].reduce((value, char) => value + char.charCodeAt(0), 0)
  const days = []
  for (let date = start; date <= end; date = new Date(date.getTime() + 86_400_000)) {
    const ordinal = Math.floor(date.getTime() / 86_400_000)
    const signal = (seed * 31 + ordinal * 17 + date.getUTCDay() * 7) % 19
    const future = date > new Date(`${dateKey(now)}T00:00:00.000Z`)
    const commits = !future && signal < 5 ? (seed + ordinal) % 4 + 1 : 0
    const prs = !future && signal === 7 ? 1 : 0
    const reviews = !future && (signal === 11 || signal === 12) ? 1 : 0
    const issues = !future && signal === 15 ? 1 : 0
    const repositoryNames = repositories.filter((repository) => repository.selected).map((repository) => repository.name)
    const repositoryLanguages = new Map(repositories.map((repository) => [repository.name, repository.language]))
    const counts = [['commit', commits], ['pull request', prs], ['review', reviews], ['issue', issues]]
    const entries = counts.flatMap(([kind, count]) => Array.from({ length: count }, (_, index) => ({
      id: `${studentId}-${ordinal}-${kind.replaceAll(' ', '-')}-${index}`,
      kind,
      message: kind === 'commit' ? ['Refine project work', 'Document implementation progress', 'Improve accessible interactions', 'Update project dependencies'][(ordinal + index) % 4] : `${kind[0].toUpperCase()}${kind.slice(1)} activity`,
      repository: repositoryNames[(ordinal + index) % repositoryNames.length] || 'Selected repository',
      hour: (seed + ordinal * 3 + index * 5) % 24,
      language: repositoryLanguages.get(repositoryNames[(ordinal + index) % repositoryNames.length]) || 'Other',
    })))
    days.push({ date: dateKey(date), commits, prs, reviews, issues, total: commits + prs + reviews + issues, entries })
  }
  return days
}

const students = Array.from({ length: 60 }, (_, index) => ({
  id: `student-${String(index + 1).padStart(3, '0')}`,
  name: `${firstNames[index % firstNames.length]} ${lastNames[Math.floor(index / 3) % lastNames.length]}`,
  username: `${firstNames[index % firstNames.length].toLowerCase()}dev${index + 1}`,
  avatar: '',
  year: (index % 4) + 1,
  section: ['A', 'B', 'C'][index % 3],
  role: 'student',
  activityDays: (index * 7) % 46,
  projects: (index % 4) + 1,
  skills: [skillPool[index % skillPool.length], skillPool[(index + 3) % skillPool.length]],
  lastSync: isoDaysAgo(index % 5),
  supportReasons: index % 9 === 0 ? ['No shared repositories', 'No activity synced in the last 3 weeks'] : [],
}))

const repositories = [
  { id: 'repo-1', name: 'campus-connect', description: 'A calmer way to find your people on campus.', language: 'TypeScript', visibility: 'public', selected: true, stars: 18, updatedAt: isoDaysAgo(1), health: 92 },
  { id: 'repo-2', name: 'study-garden', description: 'Small, focused study groups for busy weeks.', language: 'JavaScript', visibility: 'public', selected: true, stars: 12, updatedAt: isoDaysAgo(3), health: 76 },
  { id: 'repo-3', name: 'api-playground', description: 'Notes and examples from backend systems lab.', language: 'Python', visibility: 'public', selected: true, stars: 5, updatedAt: isoDaysAgo(6), health: 68 },
  { id: 'repo-4', name: 'design-system', description: 'Accessible components for student projects.', language: 'CSS', visibility: 'public', selected: false, stars: 9, updatedAt: isoDaysAgo(11), health: 84 },
  { id: 'repo-5', name: 'sensor-notes', description: 'Experiments with low-cost environmental sensors.', language: 'C++', visibility: 'private', selected: false, stars: 0, updatedAt: isoDaysAgo(20), health: 59 },
]

const skills = [
  { name: 'React', level: 0.88, state: 'verified', evidence: ['campus-connect · 14 components', 'Mentor verified · 12 Nov'] },
  { name: 'TypeScript', level: 0.76, state: 'detected', evidence: ['campus-connect · 82% typed files'] },
  { name: 'Node.js', level: 0.63, state: 'detected', evidence: ['campus-connect · API routes'] },
  { name: 'Accessibility', level: 0.51, state: 'declared', evidence: ['Declared by you · 08 Nov'] },
  { name: 'MongoDB', level: 0.42, state: 'detected', evidence: ['api-playground · schema examples'] },
  { name: 'CSS', level: 0.81, state: 'verified', evidence: ['study-garden · design system', 'Mentor verified · 02 Oct'] },
]

const projects = [
  {
    id: 'project-1', name: 'Campus Connect', description: 'A peer-led directory for finding study partners and campus groups.',
    progress: 68, status: 'In progress', members: ['You', 'Mira K.', 'Aarav S.'], repository: 'campus-connect',
    milestones: [
      { id: 'm1', title: 'User research', progress: 100, dueDate: '2026-10-28', status: 'Complete' },
      { id: 'm2', title: 'Core experience', progress: 78, dueDate: '2026-11-28', status: 'In progress' },
      { id: 'm3', title: 'Accessibility review', progress: 20, dueDate: '2026-12-12', status: 'Upcoming' },
    ],
  },
  {
    id: 'project-2', name: 'Study Garden', description: 'Lightweight planning tools that make room for rest days.',
    progress: 42, status: 'In progress', members: ['You', 'Neel P.'], repository: 'study-garden',
    milestones: [
      { id: 'm4', title: 'Project brief', progress: 100, dueDate: '2026-11-01', status: 'Complete' },
      { id: 'm5', title: 'Prototype', progress: 42, dueDate: '2026-12-03', status: 'In progress' },
    ],
  },
  {
    id: 'project-3', name: 'Sensor Notes', description: 'A practical field guide for low-cost environmental sensing.',
    progress: 24, status: 'Planning', members: ['You', 'Sara M.'], repository: 'sensor-notes',
    milestones: [{ id: 'm6', title: 'Prototype plan', progress: 24, dueDate: '2026-12-18', status: 'In progress' }],
  },
]

const commits = [
  { id: 'a28c741', message: 'Add accessible filter states to project search', repository: 'campus-connect', branch: 'feat/accessible-filters', date: isoDaysAgo(1), additions: 42, deletions: 8 },
  { id: '77be012', message: 'Refine weekly goal progress summary', repository: 'study-garden', branch: 'main', date: isoDaysAgo(2), additions: 26, deletions: 11 },
  { id: '14d9c03', message: 'Document API response examples', repository: 'api-playground', branch: 'docs/responses', date: isoDaysAgo(4), additions: 58, deletions: 3 },
  { id: '9c420af', message: 'Add keyboard focus to member cards', repository: 'campus-connect', branch: 'feat/keyboard-focus', date: isoDaysAgo(5), additions: 31, deletions: 4 },
  { id: 'e137db0', message: 'Update empty state illustration', repository: 'study-garden', branch: 'main', date: isoDaysAgo(7), additions: 19, deletions: 6 },
]

const events = [
  { id: 'e1', title: 'Accessible web sprint', date: '2026-12-05', detail: 'Build practical keyboard-first patterns together.', participants: 24, optedIn: true },
  { id: 'e2', title: 'Open source welcome hour', date: '2026-12-12', detail: 'Find a first contribution with peer support.', participants: 18, optedIn: false },
  { id: 'e3', title: 'Project showcase evening', date: '2026-12-19', detail: 'Share progress, questions, and works in progress.', participants: 31, optedIn: false },
]

let focusGoal = '3 active days'
let syncStatus = { status: 'Healthy', lastSync: isoDaysAgo(0), queueDepth: 3, errors: [] }

const journey = [
  { id: 'j1', title: 'First repository shared', note: 'You chose what to share. You can change this any time.', date: '2026-08-19' },
  { id: 'j2', title: 'First pull request', note: 'A small change made it into campus-connect.', date: '2026-09-04' },
  { id: 'j3', title: 'TypeScript detected', note: 'Your recent work includes typed components and API models.', date: '2026-10-12' },
  { id: 'j4', title: 'Milestone completed', note: 'User research is complete for Campus Connect.', date: '2026-10-28' },
  { id: 'j5', title: 'Mentor feedback received', note: '“Your keyboard flow is clear and easy to follow.”', date: '2026-11-12' },
]

const makeTrend = () => Array.from({ length: 26 }, (_, week) => ({
  week: `W${week + 1}`,
  date: isoDaysAgo((25 - week) * 7),
  activity: Math.round(2 + 5 * Math.abs(Math.sin(week * 0.72)) + (week % 4 === 1 ? 2 : 0)),
}))

const makeCohortCompare = (firstYear = 2, secondYear = 3) => [
  ['Technology adoption', 'React'],
  ['Technology adoption', 'Python'],
  ['Technology adoption', 'TypeScript'],
  ['Technology adoption', 'Node.js'],
  ['Projects with milestones', 'Active progress'],
].map(([group, technology], index) => ({
  group,
  technology,
  first: `Year ${firstYear}`,
  firstPercent: 35 + ((index * 17 + firstYear * 9) % 55),
  second: `Year ${secondYear}`,
  secondPercent: 35 + ((index * 17 + secondYear * 9) % 55),
}))

const paginate = (items, { page = 1, limit = 20 } = {}) => ({
  items: items.slice((page - 1) * limit, page * limit),
  page,
  limit,
  total: items.length,
})

const notifications = [
  { id: 'n1', title: 'Milestone due soon', detail: 'Core experience is due in 7 days.', kind: 'deadline', date: isoDaysAgo(-1), read: false },
  { id: 'n2', title: 'Mentor feedback', detail: 'A note was added to Accessibility review.', kind: 'feedback', date: isoDaysAgo(1), read: false },
  { id: 'n3', title: 'Repositories synced', detail: 'Your selected repositories were refreshed.', kind: 'sync', date: isoDaysAgo(2), read: true },
]

export const mockAdapter = {
  async getSession() {
    const stored = localStorage.getItem('campus-session')
    if (!stored) throw new Error('No active session')
    try {
      return JSON.parse(stored)
    } catch {
      localStorage.removeItem('campus-session')
      throw new Error('No active session')
    }
  },
  async startGithubLogin() {
    const session = { user: { ...students[0], role: 'student' }, demo: true }
    localStorage.setItem('campus-session', JSON.stringify(session))
    return { ok: true, message: 'Signed in as the demo student.' }
  },
  async facultyLogin({ username, email, password }) {
    const userKey = (username || email || '').trim().toLowerCase()
    if ((userKey === 'campus_admin' || userKey === 'admin') && password === 'CampusAdmin2k26') {
      const session = {
        user: { ...students[0], id: 'admin-1', name: 'Campus Administrator', username: 'campus_admin', role: 'admin', year: 0, section: 'Administration', activityDays: 0, projects: 0, skills: [] },
        demo: true,
      }
      localStorage.setItem('campus-session', JSON.stringify(session))
      return { ok: true, message: 'Signed in as Administrator.' }
    }
    if ((userKey === 'faculty@campus.edu' || userKey === 'faculty') && password === 'campus123') {
      const session = {
        user: { ...students[0], id: 'faculty-1', name: 'Dr. Kavita Rao', username: 'kavita.rao', role: 'faculty', year: 0, section: 'CSE', activityDays: 0, projects: 0, skills: [] },
        demo: true,
      }
      localStorage.setItem('campus-session', JSON.stringify(session))
      return { ok: true, message: 'Signed in as faculty.' }
    }
    return { ok: false, message: 'Invalid credentials' }
  },
  async changePassword({ newPassword }) {
    if (!newPassword || newPassword.length < 12) {
      return { ok: false, message: 'New password must be at least 12 characters long' }
    }
    return { ok: true, message: 'Password updated successfully' }
  },
  async signOut() {
    localStorage.removeItem('campus-session')
    return { ok: true, message: 'Signed out.' }
  },
  async startGithubSignIn() {
    return { ok: true, message: 'GitHub sign-in is ready in this demo.' }
  },
  async getFocusGoal() {
    return { goal: focusGoal }
  },
  async updateStudentProfile(profile) {
    Object.assign(students[0], {
      name: profile.name || students[0].name,
      year: Number(profile.year) || students[0].year,
      section: profile.section || students[0].section,
    })
    return { ...students[0] }
  },
  async verifyEligibility(method) {
    const methods = { 'faculty-approval': 'faculty approval', 'invite-code': 'invite code', 'college-email': 'college email' }
    return { ok: true, message: `Your eligibility request was sent for ${methods[method] || 'faculty approval'}.` }
  },
  async saveConsent(accepted) {
    return accepted
      ? { ok: true, message: 'Your consent choice has been saved.' }
      : { ok: false, message: 'Please confirm your consent choice before continuing.' }
  },
  async getDashboard(params = {}) {
    const filteredStudents = students.filter((student) =>
      (!params.year || student.year === Number(params.year))
      && (!params.section || student.section === params.section),
    )
    const firstYear = Number(params.firstYear) || 2
    const secondYear = Number(params.secondYear) || 3
    return {
      summary: {
        activeDays: 18,
        repositories: repositories.filter((repo) => repo.selected).length,
        projects: projects.length,
        syncStatus: 'Healthy',
        lastSync: isoDaysAgo(0),
        eligibleStudents: filteredStudents.length,
        activeProjects: params.year || params.section ? Math.max(1, Math.round(filteredStudents.length * 0.7)) : 42,
        sharedRepositories: params.year || params.section ? Math.max(1, Math.round(filteredStudents.length * 2.1)) : 128,
        followUps: filteredStudents.filter((student) => student.supportReasons.length > 0).length,
        technologiesDetected: skillPool.length + 10,
      },
      department: {
        technologyAdoption: [
          { name: 'React', count: 49, percent: 82 },
          { name: 'Python', count: 41, percent: 69 },
          { name: 'TypeScript', count: 34, percent: 57 },
          { name: 'Node.js', count: 26, percent: 43 },
          { name: 'PostgreSQL', count: 19, percent: 32 },
        ].map((technology) => ({
          ...technology,
          count: params.year || params.section
            ? Math.round(filteredStudents.length * technology.percent / 100)
            : technology.count,
        })),
        cohortCompare: makeCohortCompare(firstYear, secondYear),
        recentUpdates: [
          { id: 'update-1', title: 'Accessible filters reviewed', project: 'Campus Connect', cohort: 'Year 3 team', detail: 'Today · mentor note added' },
          { id: 'update-2', title: 'Prototype milestone updated', project: 'Study Garden', cohort: 'Year 2 team', detail: 'Yesterday · progress 42%' },
        ],
      },
      trend: makeTrend(),
      commits,
      repositories,
      skills,
      projects,
      journey,
    }
  },
  async getDepartmentAnalytics(params = {}) {
    return this.getDashboard(params)
  },
  async listStudents(params = {}) {
    const q = (params.q || '').toLowerCase()
    let filtered = students.filter((student) =>
      (!q || `${student.name} ${student.username}`.toLowerCase().includes(q))
      && (!params.year || student.year === Number(params.year))
      && (!params.section || student.section === params.section),
    )
    if (params.sort === 'activity') filtered = [...filtered].sort((a, b) => b.activityDays - a.activityDays)
    if (params.sort === 'name') filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name))
    return paginate(filtered, params)
  },
  async getStudent(id) {
    const student = students.find((item) => item.id === id)
    if (!student) throw new Error('That student profile is not available. Return to the directory and choose another student.')
    return student
  },
  async getStudentContributions(id, params = {}) {
    if (!students.some((student) => student.id === id)) throw new Error('That student profile is not available.')
    return { days: contributionDays(id, params.from, params.to) }
  },
  async getCohortContributions(params = {}) {
    const eligible = students.filter((student) =>
      (!params.year || student.year === Number(params.year))
      && (!params.section || student.section === params.section),
    )
    const aggregation = params.aggregation === 'average' ? 'average' : 'sum'
    const byDate = new Map()
    for (const student of eligible) {
      for (const day of contributionDays(student.id, params.from, params.to)) {
        const total = byDate.get(day.date) || { date: day.date, commits: 0, prs: 0, reviews: 0, issues: 0, total: 0 }
        total.commits += day.commits
        total.prs += day.prs
        total.reviews += day.reviews
        total.issues += day.issues
        total.total += day.total
        byDate.set(day.date, total)
      }
    }
    const days = [...byDate.values()].map((day) => aggregation === 'sum'
      ? day
      : Object.fromEntries(Object.entries(day).map(([key, value]) => [key, key === 'date' ? value : eligible.length ? Math.round((value / eligible.length) * 10) / 10 : 0])))
    return { days, students: eligible.length, aggregation }
  },
  async listRepositories(params = {}) {
    const q = (params.q || '').toLowerCase()
    return paginate(repositories.filter((repo) => !q || `${repo.name} ${repo.description}`.toLowerCase().includes(q)), params)
  },
  async updateRepositorySelection(id, selected) {
    const repo = repositories.find((item) => item.id === id)
    if (!repo) return { ok: false, message: 'Repository not found. Refresh the list and try again.' }
    if (repo.visibility === 'private' && selected) {
      return { ok: false, message: 'Private repository access is unavailable until your institution confirms its policy.' }
    }
    repo.selected = selected
    return { ok: true, message: `${repo.name} ${selected ? 'shared' : 'removed from sharing'}.` }
  },
  async selectRepositories(ids) {
    repositories.forEach((repo) => {
      repo.selected = repo.visibility === 'public' && ids.includes(repo.id)
    })
    return { ok: true, message: `${repositories.filter((repo) => repo.selected).length} public repositories selected.` }
  },
  async startSync() {
    syncStatus = { ...syncStatus, lastSync: isoDaysAgo(0) }
    return { ok: true, message: 'Your first sync is complete. Welcome to Campus Atlas.' }
  },
  async listProjects(params = {}) {
    return paginate(projects.filter((project) => !params.q || project.name.toLowerCase().includes(params.q.toLowerCase())), params)
  },
  async getReport(period = 'weekly') {
    return {
      period,
      title: period === 'monthly' ? 'Your November in review' : 'Your week in review',
      insights: ['You worked across 3 selected repositories.', 'React and TypeScript appeared in your recent work.', 'You completed one project milestone.'],
      deadlines: ['Core experience · 28 Nov', 'Prototype · 03 Dec'],
    }
  },
  async exportReport(options) {
    return { ok: true, message: `${options.period || 'Selected'} report generated and export access logged.` }
  },
  async saveFocusGoal(goal) {
    focusGoal = goal
    return { ok: true, message: `Your focus, “${focusGoal}”, has been saved.` }
  },
  async declareSkill(name) {
    const skill = skills.find((item) => item.name === name)
    if (skill?.state === 'detected') {
      skill.state = 'declared'
      return { ok: true, message: `${name} added to your declared skills.` }
    }
    return { ok: true, message: `${name} is already ${skill?.state || 'unavailable'}.` }
  },
  async requestSkillReview(name) {
    return { ok: true, message: `Your mentor has been asked to review ${name}.` }
  },
  async addMentorFeedback(projectId) {
    const project = projects.find((item) => item.id === projectId)
    return { ok: true, message: `Feedback request sent for ${project?.name || 'your project'}.` }
  },
  async sendCheckin(studentId) {
    const student = students.find((item) => item.id === studentId)
    if (!student) throw new Error('That student is no longer in the directory. Refresh and try again.')
    return { ok: true, message: `A check-in draft is ready for ${student.name}.` }
  },
  async updatePortfolio(settings) {
    return { ok: true, message: settings.public ? 'Your portfolio is now public.' : 'Your portfolio choices have been saved.' }
  },
  async updateProfileVisibility(visible) {
    return { ok: true, message: `Your profile is ${visible ? 'visible' : 'hidden'} in the student directory.` }
  },
  async getNotifications() {
    return { items: notifications, unread: notifications.filter((item) => !item.read).length }
  },
  async getPrivacy() {
    return {
      collected: ['GitHub username and avatar', 'Selected repository metadata', 'Commit summaries from selected repositories', 'Academic year and section'],
      visibility: [
        { item: 'Selected repository activity', audience: 'You and assigned mentors' },
        { item: 'Project milestones', audience: 'You, project team, assigned mentors' },
        { item: 'Portfolio items', audience: 'Public only when you enable sharing' },
      ],
      views: [
        { viewer: 'Dr. Kavita Rao', reason: 'Project mentor · Campus Connect', date: isoDaysAgo(1) },
        { viewer: 'Campus Insight service', reason: 'Scheduled repository sync', date: isoDaysAgo(2) },
      ],
    }
  },
  async getEvents() {
    return { items: events }
  },
  async updateEventParticipation(id, optedIn) {
    const event = events.find((item) => item.id === id)
    if (!event) return { ok: false, message: 'That event is no longer available.' }
    event.optedIn = optedIn
    event.participants = Math.max(0, event.participants + (optedIn ? 1 : -1))
    return { ok: true, message: optedIn ? `You joined ${event.title}.` : `You left ${event.title}.` }
  },
  async getAudit() {
    return {
      items: [
        { id: 'a1', action: 'Profile viewed', actor: 'Dr. Kavita Rao', date: isoDaysAgo(1), detail: 'Project mentor · Campus Connect' },
        { id: 'a2', action: 'Repository sync', actor: 'Campus Insight service', date: isoDaysAgo(2), detail: 'Selected repositories only' },
        { id: 'a3', action: 'Visibility changed', actor: 'You', date: isoDaysAgo(7), detail: 'Portfolio visibility set to private' },
      ]
    }
  },
  async getSyncStatus() {
    return syncStatus
  },
  async updateNotificationPreferences(preferences) {
    const enabled = Object.values(preferences).filter(Boolean).length
    return { ok: true, message: `${enabled} notification preferences saved.` }
  },
  async createDataRequest(message) {
    return { ok: true, message: `${message} has been recorded.` }
  },
  async verifyGithubUser(username) {
    if (username.toLowerCase() === 'notfound' || username.toLowerCase() === 'invalid_user_999') {
      throw new Error(`GitHub user '${username}' not found.`)
    }
    return {
      exists: true,
      login: username.toLowerCase(),
      id: '12345678',
      name: `${username.charAt(0).toUpperCase() + username.slice(1)} Student`,
      avatarUrl: 'https://avatars.githubusercontent.com/u/12345678?v=4',
      bio: 'Open-source enthusiast and computer science undergraduate.',
      publicRepos: 14,
      repos: [
        { name: 'algo-visualizer', fullName: `${username}/algo-visualizer`, description: 'Interactive algorithm visualizer in React', language: 'JavaScript', stars: 24, pushedAt: isoDaysAgo(2) },
        { name: 'campus-sync', fullName: `${username}/campus-sync`, description: 'Student sync automation tools', language: 'TypeScript', stars: 12, pushedAt: isoDaysAgo(4) },
        { name: 'portfolio-v2', fullName: `${username}/portfolio-v2`, description: 'Personal developer showcase', language: 'HTML', stars: 5, pushedAt: isoDaysAgo(10) },
        { name: 'data-structures-notes', fullName: `${username}/data-structures-notes`, description: 'CS lab coursework and solutions', language: 'C++', stars: 3, pushedAt: isoDaysAgo(15) },
      ],
    }
  },
  async registerStudent(studentData) {
    const newStudent = {
      id: `student-${students.length + 1}`,
      name: studentData.fullName,
      username: studentData.githubUsername,
      avatar: 'https://avatars.githubusercontent.com/u/12345678?v=4',
      year: 1,
      section: studentData.department || 'CSE',
      role: 'student',
      activityDays: 0,
      projects: 0,
      skills: ['Git', 'JavaScript'],
      lastSync: isoDaysAgo(0),
      supportReasons: [],
      ...studentData,
    }
    students.unshift(newStudent)
    return { ok: true, message: 'Student registered successfully', student: newStudent }
  },
  async importStudents(data) {
    return {
      dryRun: data.dryRun ?? true,
      summary: { totalRows: 2, validCount: 2, invalidCount: 0, dryRun: data.dryRun ?? true },
      results: [
        { row: 1, rollNumber: '24CS101', fullName: 'Demo Student 1', universityEmail: 's1@campus.edu', department: 'CSE', batch: '2024-2028', githubUsername: 'demo1', status: 'valid', errors: [] },
        { row: 2, rollNumber: '24CS102', fullName: 'Demo Student 2', universityEmail: 's2@campus.edu', department: 'CSE', batch: '2024-2028', githubUsername: 'demo2', status: 'valid', errors: [] },
      ],
      importedCount: data.dryRun ? 0 : 2,
    }
  },
  async listFaculty() {
    return {
      faculty: [
        { _id: 'f1', name: 'Prof. Alan Turing', username: 'alan_turing', email: 'turing@campus.edu', department: 'CSE', isActive: true, createdAt: isoDaysAgo(30) },
        { _id: 'f2', name: 'Prof. Ada Lovelace', username: 'ada_lovelace', email: 'ada@campus.edu', department: 'CSE', isActive: true, createdAt: isoDaysAgo(45) },
      ],
      pagination: { page: 1, limit: 20, totalCount: 2, totalPages: 1 },
    }
  },
  async createFaculty(data) {
    return { ok: true, _id: `fac-${Date.now()}`, ...data, isActive: true }
  },
  async updateFacultyStatus(id, isActive) {
    return { ok: true, id, isActive }
  },
  async deleteFaculty(id) {
    return { ok: true, message: 'Faculty member deleted' }
  },
  async getAuditLogs() {
    return {
      logs: [
        { _id: 'a1', action: 'STUDENT_REGISTERED', actorRole: 'admin', targetType: 'Student', targetId: '24CS001', createdAt: isoDaysAgo(1), ipAddress: '127.0.0.1' },
        { _id: 'a2', action: 'STAFF_LOGIN_SUCCESS', actorRole: 'admin', targetType: 'Staff', targetId: 'campus_admin', createdAt: isoDaysAgo(2), ipAddress: '127.0.0.1' },
      ],
      pagination: { page: 1, limit: 20, totalCount: 2, totalPages: 1 },
    }
  },
  async getAdminStudents(params) {
    let filtered = [...students]
    if (params?.search) {
      const q = params.search.toLowerCase()
      filtered = filtered.filter(
        (s) =>
          s.fullName?.toLowerCase().includes(q) ||
          s.name?.toLowerCase().includes(q) ||
          s.rollNumber?.toLowerCase().includes(q) ||
          s.githubUsername?.toLowerCase().includes(q) ||
          s.universityEmail?.toLowerCase().includes(q)
      )
    }
    if (params?.department && params.department !== 'all') {
      filtered = filtered.filter((s) => s.department === params.department || s.section === params.department)
    }
    if (params?.batch && params.batch !== 'all') {
      filtered = filtered.filter((s) => s.batch === params.batch)
    }
    return {
      students: filtered,
      items: filtered,
      pagination: { page: 1, limit: 20, totalCount: filtered.length, totalPages: 1 },
    }
  },
  async listAdminStudents(params) {
    return this.getAdminStudents(params)
  },
  async editAdminStudent(id, data) {
    return { ok: true, id, ...data }
  },
  async updateAdminStudent(id, data) {
    return this.editAdminStudent(id, data)
  },
  async updateStudentStatus(id, status) {
    return { ok: true, id, status }
  },
  async updateAdminStudentStatus(id, status) {
    return this.updateStudentStatus(id, status)
  },
  async getStudentSyncStatus(id) {
    return { status: 'synced', syncStatus: 'synced' }
  },
  async deleteAdminStudent(id) {
    return { ok: true, message: 'Student removed' }
  },
  async syncAdminStudent(id) {
    return { ok: true, id, syncStatus: 'in_progress' }
  },
  async getRateLimit() {
    return { limit: 5000, remaining: 4980, used: 20, resetAt: new Date(Date.now() + 3600000).toISOString(), resetsInMinutes: 60, isAuthenticated: true, badge: 'Authenticated (5,000/hr)' }
  },
  async triggerSyncStudent(id) {
    return { ok: true, studentId: id, status: 'dispatched' }
  },
  async triggerSyncRepository(id) {
    return { ok: true, repositoryId: id, status: 'dispatched' }
  },
  async triggerSyncCohort(data) {
    return { ok: true, ...data, status: 'dispatched' }
  },
  async getSyncLatest() {
    return { status: 'success', startedAt: new Date().toISOString(), counts: { commits: 15, prs: 2, issues: 1, reviews: 3, repos: 4 } }
  },
  async getSyncRuns() {
    return { runs: [], pagination: { total: 0, page: 1, limit: 15, totalPages: 1 } }
  },
  async quickSearch(q) {
    const query = (q || '').toLowerCase()
    return {
      query,
      totalMatches: 0,
      students: students.filter(s => s.name?.toLowerCase().includes(query)).map(s => ({
        id: s.id,
        title: s.name,
        subtitle: `@${s.githubUsername || 'student'}`,
        to: '/faculty/students',
        type: 'student'
      })),
      repositories: repositories.filter(r => r.name?.toLowerCase().includes(query)).map(r => ({
        id: r.id,
        title: r.name,
        subtitle: r.fullName || r.name,
        to: '/faculty/repositories',
        type: 'repository'
      })),
      commits: [],
      pullRequests: [],
      issues: []
    }
  },
  async getCommits(params) {
    let list = [
      {
        _id: 'c1',
        sha: '7f9a1c2',
        message: 'feat: add AES-256-GCM token encryption security service',
        authorLogin: 'ananya-sharma',
        authorName: 'Ananya Sharma',
        authorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
        studentId: {
          _id: 's1',
          fullName: 'Ananya Sharma',
          rollNumber: '24CS001',
          githubUsername: 'ananya-sharma',
          avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repositoryId: {
          _id: 'r1',
          name: 'github-insight-campus',
          fullName: 'campus/github-insight-campus',
          primaryLanguage: 'JavaScript',
        },
        repositoryName: 'github-insight-campus',
        branch: 'main',
        additions: 184,
        deletions: 12,
        committedDate: new Date(Date.now() - 3600000 * 4).toISOString(),
        url: 'https://github.com/campus/github-insight-campus/commit/7f9a1c2',
      },
      {
        _id: 'c2',
        sha: 'b2d9e4a',
        message: 'fix: Mongoose pre-save async promise compatibility in student schema',
        authorLogin: 'karan-patel',
        authorName: 'Karan Patel',
        authorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
        studentId: {
          _id: 's2',
          fullName: 'Karan Patel',
          rollNumber: '24CS002',
          githubUsername: 'karan-patel',
          avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repositoryId: {
          _id: 'r1',
          name: 'github-insight-campus',
          fullName: 'campus/github-insight-campus',
          primaryLanguage: 'JavaScript',
        },
        repositoryName: 'github-insight-campus',
        branch: 'main',
        additions: 42,
        deletions: 8,
        committedDate: new Date(Date.now() - 3600000 * 12).toISOString(),
        url: 'https://github.com/campus/github-insight-campus/commit/b2d9e4a',
      },
      {
        _id: 'c3',
        sha: 'c4e1a0b',
        message: 'feat: integrate BullMQ worker queues and background initialSync job',
        authorLogin: 'priya-nair',
        authorName: 'Priya Nair',
        authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
        studentId: {
          _id: 's3',
          fullName: 'Priya Nair',
          rollNumber: '24CS003',
          githubUsername: 'priya-nair',
          avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repositoryId: {
          _id: 'r2',
          name: 'campus-analytics',
          fullName: 'campus/campus-analytics',
          primaryLanguage: 'TypeScript',
        },
        repositoryName: 'campus-analytics',
        branch: 'feat/queues',
        additions: 240,
        deletions: 31,
        committedDate: new Date(Date.now() - 3600000 * 28).toISOString(),
        url: 'https://github.com/campus/campus-analytics/commit/c4e1a0b',
      },
    ]

    if (params?.search) {
      const q = params.search.toLowerCase()
      list = list.filter(
        (c) =>
          c.message.toLowerCase().includes(q) ||
          c.sha.toLowerCase().includes(q) ||
          c.authorLogin.toLowerCase().includes(q)
      )
    }

    if (params?.studentId && params.studentId !== 'all') {
      list = list.filter(
        (c) =>
          c.studentId?._id === params.studentId ||
          c.studentId?.githubUsername === params.studentId ||
          c.authorLogin === params.studentId
      )
    }

    if (params?.repositoryId && params.repositoryId !== 'all') {
      list = list.filter(
        (c) =>
          c.repositoryId?._id === params.repositoryId ||
          c.repositoryName === params.repositoryId ||
          c.repositoryId?.name === params.repositoryId
      )
    }

    return {
      commits: list,
      items: list,
      total: list.length,
      totalCount: list.length,
      pagination: {
        page: 1,
        limit: 20,
        totalCount: list.length,
        totalPages: 1,
      },
    }
  },
  async getCommitFilters() {
    return {
      students: students.map((s) => ({
        _id: s.id,
        fullName: s.name,
        githubUsername: s.username,
        avatarUrl: s.avatar,
        department: s.section,
      })),
      repositories: repositories.map((r) => ({
        _id: r.id,
        name: r.name,
        fullName: r.fullName,
        primaryLanguage: r.language,
      })),
    }
  },
  async getCommitById(id) {
    const commitsRes = await this.getCommits()
    return commitsRes.commits.find((c) => c._id === id || c.sha === id) || null
  },
  async getPullRequests(params) {
    let list = [
      {
        _id: 'pr-1',
        githubId: 'pr_101',
        number: 101,
        title: 'feat: add AES-256-GCM token encryption security service',
        body: 'Implements AES-256-GCM authenticated cipher encryption for student access tokens and session cookies.',
        authorLogin: 'ananya-sharma',
        state: 'closed',
        merged: true,
        status: 'merged',
        student: {
          _id: 's1',
          fullName: 'Ananya Sharma',
          rollNumber: '24CS001',
          githubUsername: 'ananya-sharma',
          avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repository: {
          _id: 'r1',
          name: 'github-insight-campus',
          fullName: 'campus/github-insight-campus',
          primaryLanguage: 'JavaScript',
        },
        reviewers: [
          {
            login: 'karan-patel',
            state: 'APPROVED',
            student: {
              _id: 's2',
              fullName: 'Karan Patel',
              githubUsername: 'karan-patel',
              avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
            },
          },
        ],
        additions: 184,
        deletions: 12,
        changedFiles: 4,
        commentsCount: 3,
        headBranch: 'feat/encryption',
        baseBranch: 'main',
        createdAt: new Date(Date.now() - 3600000 * 24 * 3).toISOString(),
        mergedAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
        url: 'https://github.com/campus/github-insight-campus/pull/101',
      },
      {
        _id: 'pr-2',
        githubId: 'pr_102',
        number: 102,
        title: 'fix: Mongoose pre-save async promise compatibility in student schema',
        body: 'Resolves unhandled rejection in Mongoose pre-save hooks for password hashing and status recalculation.',
        authorLogin: 'karan-patel',
        state: 'open',
        merged: false,
        status: 'open',
        student: {
          _id: 's2',
          fullName: 'Karan Patel',
          rollNumber: '24CS002',
          githubUsername: 'karan-patel',
          avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repository: {
          _id: 'r1',
          name: 'github-insight-campus',
          fullName: 'campus/github-insight-campus',
          primaryLanguage: 'JavaScript',
        },
        reviewers: [
          {
            login: 'ananya-sharma',
            state: 'CHANGES_REQUESTED',
            student: {
              _id: 's1',
              fullName: 'Ananya Sharma',
              githubUsername: 'ananya-sharma',
            },
          },
        ],
        additions: 42,
        deletions: 8,
        changedFiles: 2,
        commentsCount: 5,
        headBranch: 'fix/mongoose-hooks',
        baseBranch: 'main',
        createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
        mergedAt: null,
        url: 'https://github.com/campus/github-insight-campus/pull/102',
      },
      {
        _id: 'pr-3',
        githubId: 'pr_103',
        number: 103,
        title: 'refactor: deprecate legacy in-memory cache in favor of Redis adapter',
        body: 'Closed after team decision to use BullMQ singleton Redis client.',
        authorLogin: 'priya-nair',
        state: 'closed',
        merged: false,
        status: 'closed',
        student: {
          _id: 's3',
          fullName: 'Priya Nair',
          rollNumber: '24CS003',
          githubUsername: 'priya-nair',
          avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repository: {
          _id: 'r2',
          name: 'campus-analytics',
          fullName: 'campus/campus-analytics',
          primaryLanguage: 'TypeScript',
        },
        reviewers: [],
        additions: 95,
        deletions: 110,
        changedFiles: 5,
        commentsCount: 2,
        headBranch: 'refactor/cache',
        baseBranch: 'main',
        createdAt: new Date(Date.now() - 3600000 * 24 * 7).toISOString(),
        mergedAt: null,
        url: 'https://github.com/campus/campus-analytics/pull/103',
      },
    ]

    if (params?.search) {
      const q = params.search.toLowerCase()
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.authorLogin.toLowerCase().includes(q) ||
          String(p.number).includes(q)
      )
    }

    if (params?.status && params.status !== 'all') {
      list = list.filter((p) => p.status === params.status)
    }

    if (params?.repositoryId && params.repositoryId !== 'all') {
      list = list.filter(
        (p) =>
          p.repository?._id === params.repositoryId ||
          p.repository?.name === params.repositoryId ||
          p.repository?.fullName === params.repositoryId
      )
    }

    if (params?.studentId && params.studentId !== 'all') {
      list = list.filter(
        (p) =>
          p.student?._id === params.studentId ||
          p.student?.githubUsername === params.studentId ||
          p.authorLogin === params.studentId
      )
    }

    return {
      pullRequests: list,
      items: list,
      kpis: {
        total: list.length,
        open: list.filter((p) => p.status === 'open').length,
        merged: list.filter((p) => p.status === 'merged').length,
        closed: list.filter((p) => p.status === 'closed').length,
      },
      total: list.length,
      totalCount: list.length,
      pagination: {
        page: 1,
        limit: 15,
        totalCount: list.length,
        totalPages: 1,
      },
    }
  },
  async getPullRequestFilters() {
    return {
      students: students.map((s) => ({
        _id: s.id,
        fullName: s.name,
        githubUsername: s.username,
        avatarUrl: s.avatar,
        department: s.section,
      })),
      repositories: repositories.map((r) => ({
        _id: r.id,
        name: r.name,
        fullName: r.fullName,
        primaryLanguage: r.language,
      })),
    }
  },
  async getPullRequestById(id) {
    const res = await this.getPullRequests()
    return res.pullRequests.find((p) => p._id === id || String(p.number) === String(id)) || null
  },
  async getIssues(params) {
    let list = [
      {
        _id: 'iss-1',
        githubId: 'iss_55',
        number: 55,
        title: 'IMU drift during sharp turns and orientation instability',
        body: 'Investigate Kalman filter covariance matrices on the inertial measurement unit driver.',
        authorLogin: 'karan-patel',
        state: 'open',
        labels: ['bug', 'hardware', 'embedded'],
        commentsCount: 4,
        student: {
          _id: 's2',
          fullName: 'Karan Patel',
          rollNumber: '24CS002',
          githubUsername: 'karan-patel',
          avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repository: {
          _id: 'r1',
          name: 'github-insight-campus',
          fullName: 'campus/github-insight-campus',
          primaryLanguage: 'JavaScript',
        },
        createdAt: new Date(Date.now() - 3600000 * 24 * 4).toISOString(),
        closedAt: null,
        url: 'https://github.com/campus/github-insight-campus/issues/55',
      },
      {
        _id: 'iss-2',
        githubId: 'iss_56',
        number: 56,
        title: 'Security audit: verify rate limit snapshot redis eviction ttl',
        body: 'Completed verification that token buckets expire cleanly after 3600 seconds.',
        authorLogin: 'ananya-sharma',
        state: 'closed',
        labels: ['security', 'enhancement'],
        commentsCount: 6,
        student: {
          _id: 's1',
          fullName: 'Ananya Sharma',
          rollNumber: '24CS001',
          githubUsername: 'ananya-sharma',
          avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80',
          department: 'CSE',
        },
        repository: {
          _id: 'r1',
          name: 'github-insight-campus',
          fullName: 'campus/github-insight-campus',
          primaryLanguage: 'JavaScript',
        },
        createdAt: new Date(Date.now() - 3600000 * 24 * 10).toISOString(),
        closedAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
        url: 'https://github.com/campus/github-insight-campus/issues/56',
      },
    ]

    if (params?.search) {
      const q = params.search.toLowerCase()
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.authorLogin.toLowerCase().includes(q) ||
          String(i.number).includes(q)
      )
    }

    if (params?.state && params.state !== 'all') {
      list = list.filter((i) => i.state === params.state)
    }

    if (params?.repositoryId && params.repositoryId !== 'all') {
      list = list.filter(
        (i) =>
          i.repository?._id === params.repositoryId ||
          i.repository?.name === params.repositoryId ||
          i.repository?.fullName === params.repositoryId
      )
    }

    if (params?.studentId && params.studentId !== 'all') {
      list = list.filter(
        (i) =>
          i.student?._id === params.studentId ||
          i.student?.githubUsername === params.studentId ||
          i.authorLogin === params.studentId
      )
    }

    if (params?.label && params.label !== 'all') {
      list = list.filter((i) => i.labels?.includes(params.label))
    }

    return {
      issues: list,
      items: list,
      kpis: {
        total: list.length,
        open: list.filter((i) => i.state === 'open').length,
        closed: list.filter((i) => i.state === 'closed').length,
      },
      total: list.length,
      totalCount: list.length,
      pagination: {
        page: 1,
        limit: 15,
        totalCount: list.length,
        totalPages: 1,
      },
    }
  },
  async getIssueFilters() {
    return {
      students: students.map((s) => ({
        _id: s.id,
        fullName: s.name,
        githubUsername: s.username,
        avatarUrl: s.avatar,
        department: s.section,
      })),
      repositories: repositories.map((r) => ({
        _id: r.id,
        name: r.name,
        fullName: r.fullName,
        primaryLanguage: r.language,
      })),
      labels: ['bug', 'hardware', 'embedded', 'security', 'enhancement', 'documentation'],
    }
  },
  async getIssueById(id) {
    const res = await this.getIssues()
    return res.issues.find((i) => i._id === id || String(i.number) === String(id)) || null
  },
  async getContributors(params = {}) {
    let list = students.map((s, idx) => ({
      _id: s.id,
      id: s.id,
      fullName: s.name,
      name: s.name,
      githubUsername: s.username,
      rollNumber: `22CS${100 + idx}`,
      department: s.section === 'A' ? 'CSE' : 'ECE',
      batch: '2024-2028',
      section: s.section,
      avatarUrl: s.avatar,
      commits: s.commits || 42,
      totalCommits: s.commits || 42,
      pullRequests: { total: 8, merged: 6, open: 2 },
      prsTotal: 8,
      prsMerged: 6,
      issues: { total: 5, closed: 4, open: 1 },
      issuesTotal: 5,
      issuesClosed: 4,
      additions: 1240,
      deletions: 320,
      netChanges: 920,
      reviews: 3,
      repositories: 4,
      activeDays: s.activityDays || 18,
      streak: Math.min(s.streak || 5, 14),
      activityScore: s.score || 88,
      score: s.score || 88,
      primaryLanguages: ['JavaScript', 'Python', 'TypeScript'],
      syncStatus: 'synced',
    }))

    if (params?.search) {
      const q = params.search.toLowerCase()
      list = list.filter((c) => c.fullName.toLowerCase().includes(q) || c.githubUsername.toLowerCase().includes(q))
    }

    return {
      contributors: list,
      items: list,
      kpis: {
        totalContributors: list.length,
        activeContributors: list.length,
        totalCommits: list.reduce((acc, c) => acc + c.commits, 0),
        totalPullRequests: list.reduce((acc, c) => acc + c.prsTotal, 0),
        totalMergedPRs: list.reduce((acc, c) => acc + c.prsMerged, 0),
        totalIssues: list.reduce((acc, c) => acc + c.issuesTotal, 0),
        totalLinesAdded: list.reduce((acc, c) => acc + c.additions, 0),
        totalLinesDeleted: list.reduce((acc, c) => acc + c.deletions, 0),
      },
      pagination: {
        page: 1,
        limit: 15,
        totalCount: list.length,
        totalPages: 1,
      },
    }
  },
  async getContributorFilters() {
    return {
      departments: ['CSE', 'ECE', 'MECH', 'CIVIL'],
      batches: ['2022-2026', '2023-2027', '2024-2028'],
      repositories: repositories.map((r) => ({
        _id: r.id,
        name: r.name,
        fullName: r.fullName,
        primaryLanguage: r.language,
      })),
    }
  },
  async getContributorById(id) {
    const res = await this.getContributors()
    return res.contributors.find((c) => c._id === id || c.id === id) || null
  },
  async getRankings(params = {}) {
    const res = await this.getContributors(params)
    const sorted = [...res.contributors].sort((a, b) => b.activityScore - a.activityScore)
    const podium = sorted.slice(0, 3).map((p, idx) => ({
      ...p,
      podiumRank: idx === 1 ? 2 : idx === 2 ? 3 : 1,
      podiumBadge: idx === 0 ? 'GOLD' : idx === 1 ? 'SILVER' : 'BRONZE',
      podiumHeight: idx === 0 ? 'h-48 md:h-56' : idx === 1 ? 'h-40 md:h-48' : 'h-32 md:h-40',
      color:
        idx === 0
          ? 'border-[#fbbf24] shadow-[0_0_25px_rgba(251,191,36,0.4)]'
          : idx === 1
          ? 'border-white shadow-[0_0_15px_rgba(255,255,255,0.3)]'
          : 'border-[#fb7185] shadow-[0_0_15px_rgba(251,113,133,0.3)]',
      iconColor: idx === 0 ? 'text-[#fbbf24]' : idx === 1 ? 'text-white' : 'text-[#fb7185]',
    }))

    const rankings = sorted.map((s, idx) => ({
      ...s,
      rank: idx + 1,
      tier: idx === 0 ? 'Top 1%' : idx < 3 ? 'Top 5%' : 'Active',
    }))

    return {
      podium,
      rankings,
      items: rankings,
      scoringWeights: {
        commits: 30,
        pullRequests: 25,
        issues: 15,
        codeReviews: 15,
        repositories: 10,
        activeDays: 5,
      },
      pagination: {
        page: 1,
        limit: 20,
        totalCount: rankings.length,
        totalPages: 1,
      },
      filters: {
        department: params.department || 'all',
        batch: params.batch || 'all',
        timeRange: params.timeRange || 'all',
        departments: ['CSE', 'ECE', 'MECH', 'CIVIL'],
        batches: ['2022-2026', '2023-2027', '2024-2028'],
      },
    }
  },
  async getScoringFormula() {
    return {
      weights: {
        commits: 30,
        pullRequests: 25,
        issues: 15,
        codeReviews: 15,
        repositories: 10,
        activeDays: 5,
      },
      formula: 'Score = (Commits * 3) + (PRs * 5) + (MergedPRs * 5) + (Issues * 3) + (Reviews * 3) + (Repos * 2) + (ActiveDays * 1)',
      components: [
        { key: 'commits', label: 'Git Commits', weight: 30, multiplier: '3.0x' },
        { key: 'pullRequests', label: 'Pull Requests', weight: 25, multiplier: '5.0x + 5 merged bonus' },
        { key: 'issues', label: 'Issue Tracking', weight: 15, multiplier: '3.0x' },
        { key: 'codeReviews', label: 'Peer Code Reviews', weight: 15, multiplier: '3.0x' },
        { key: 'repositories', label: 'Tracked Repositories', weight: 10, multiplier: '2.0x' },
        { key: 'activeDays', label: 'Daily Consistency', weight: 5, multiplier: '1.0x' },
      ],
    }
  },
  async getActivityFeed(params = {}) {
    const list = [
      {
        _id: 'ev-1',
        type: 'commit',
        title: 'feat: implement real-time Redis queue telemetry',
        description: 'Pushed commit to main',
        refId: 'a1b2c3d',
        occurredAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
        student: { fullName: 'Aarav Mehta', githubUsername: 'aaravdev', department: 'CSE' },
        repository: { name: 'smart-campus-os', fullName: 'campus/smart-campus-os' },
        metadata: { additions: 140, deletions: 12, branch: 'main', sha: 'a1b2c3d4e5f6' },
      },
      {
        _id: 'ev-2',
        type: 'pull_request',
        title: 'Merge feature: ROS2 lidar sensor navigation fusion',
        description: 'Merged pull request',
        refId: '#42',
        occurredAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
        student: { fullName: 'Priya Iyer', githubUsername: 'priyaiyer', department: 'ECE' },
        repository: { name: 'autonomous-rover', fullName: 'campus/autonomous-rover' },
        metadata: { number: 42, state: 'merged', merged: true },
      },
      {
        _id: 'ev-3',
        type: 'issue',
        title: 'Closed: Fix memory corruption in sensor ringbuffer',
        description: 'Closed issue',
        refId: '#18',
        occurredAt: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
        student: { fullName: 'Rohan Sharma', githubUsername: 'rohansh', department: 'CSE' },
        repository: { name: 'smart-campus-os', fullName: 'campus/smart-campus-os' },
        metadata: { number: 18, state: 'closed' },
      },
    ]

    return {
      events: list,
      items: list,
      kpis: { totalEvents: 3, commitEvents: 1, prEvents: 1, issueEvents: 1, reviewEvents: 0 },
      pagination: { page: 1, limit: 20, totalCount: 3, totalPages: 1 },
    }
  },
  async getActivityFilters() {
    return {
      types: [
        { value: 'all', label: 'All Activity' },
        { value: 'commit', label: 'Git Commits' },
        { value: 'pull_request', label: 'Pull Requests' },
        { value: 'issue', label: 'Issues' },
        { value: 'review', label: 'Peer Reviews' },
      ],
      repositories: repositories.map((r) => ({ _id: r.id, name: r.name, fullName: r.fullName })),
      students: students.map((s) => ({ _id: s.id, fullName: s.name, githubUsername: s.username })),
    }
  },
  async getCohortVelocity() {
    return {
      range: '3m',
      summary: { totalCommits: 480, totalPullRequests: 92, totalIssues: 45 },
      timeline: [
        { date: '2026-09-01', commits: 24, pullRequests: 5, issues: 2 },
        { date: '2026-09-15', commits: 45, pullRequests: 8, issues: 4 },
        { date: '2026-10-01', commits: 68, pullRequests: 14, issues: 7 },
        { date: '2026-10-15', commits: 92, pullRequests: 18, issues: 9 },
        { date: '2026-11-01', commits: 120, pullRequests: 24, issues: 11 },
        { date: '2026-11-15', commits: 131, pullRequests: 23, issues: 12 },
      ],
    }
  },
  async getCohortLanguages() {
    return {
      totalRepositories: 28,
      languages: [
        { language: 'TypeScript', repositoryCount: 14, percentage: 50 },
        { language: 'Python', repositoryCount: 9, percentage: 32 },
        { language: 'JavaScript', repositoryCount: 8, percentage: 28 },
        { language: 'C++', repositoryCount: 4, percentage: 14 },
      ],
    }
  },
  async getPeakCodingHours() {
    return {
      peakHour: '4:00 PM',
      peakDay: 'Wednesday',
      timeOfDay: [
        { label: 'Morning (6 AM - 12 PM)', count: 85, percentage: 22 },
        { label: 'Afternoon (12 PM - 5 PM)', count: 165, percentage: 43 },
        { label: 'Evening (5 PM - 10 PM)', count: 95, percentage: 25 },
        { label: 'Night (10 PM - 6 AM)', count: 38, percentage: 10 },
      ],
      daysOfWeek: [
        { day: 'Sun', count: 20 },
        { day: 'Mon', count: 65 },
        { day: 'Tue', count: 82 },
        { day: 'Wed', count: 95 },
        { day: 'Thu', count: 88 },
        { day: 'Fri', count: 70 },
        { day: 'Sat', count: 32 },
      ],
    }
  },
  async getCollaborationMetrics() {
    return {
      peerReviewsCompleted: 48,
      avgPrTurnaroundHours: 14.2,
      crossRepoProjects: 8,
      activeCollaborators: 24,
    }
  },
  async getDepartmentComparison() {
    return {
      departments: [
        { department: 'CSE', students: 48, commits: 380, pullRequests: 74, activeRate: 92 },
        { department: 'ECE', students: 32, commits: 210, pullRequests: 42, activeRate: 85 },
        { department: 'MECH', students: 18, commits: 95, pullRequests: 18, activeRate: 70 },
      ],
    }
  },
  async createProject(project) {
    const savedProject = {
      ...project,
      id: `project-${projects.length + 1}`,
      progress: 0,
      status: 'Planning',
      milestones: [],
      members: ['You'],
      repository: 'Not linked',
    }
    projects.push(savedProject)
    return savedProject
  },
}
