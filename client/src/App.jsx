import { Suspense, lazy, useEffect, useState } from 'react'
import { Route, Routes, useLocation, Navigate } from 'react-router-dom'
import { api } from './services/api'
import AppLayout from './components/layout/AppLayout'
import './App.css'

const lazyNamed = (importer, name) =>
  lazy(() => importer().then((mod) => ({ default: mod[name] })))

const LandingPage = lazy(() => import('./components/pages/LandingPage'))
const LoginPage = lazy(() => import('./components/pages/LoginPage'))
const RegisterPage = lazy(() => import('./components/pages/RegisterPage'))
const loadAuthRecoveryPages = () => import('./components/pages/AuthRecoveryPages')
const ForgotPasswordPage = lazyNamed(loadAuthRecoveryPages, 'ForgotPasswordPage')
const ResetPasswordPage = lazyNamed(loadAuthRecoveryPages, 'ResetPasswordPage')
const PendingApprovalPage = lazyNamed(loadAuthRecoveryPages, 'PendingApprovalPage')
const RegisterStudentPage = lazy(() => import('./components/pages/RegisterStudentPage'))
const AdminStudentsPage = lazy(() => import('./components/pages/AdminStudentsPage'))
const AdminFacultyPage = lazy(() => import('./components/pages/AdminFacultyPage'))
const AdminAuditPage = lazy(() => import('./components/pages/AdminAuditPage'))
const loadAdminOpsPages = () => import('./components/pages/AdminOpsPages')
const AdminAlertsPage = lazyNamed(loadAdminOpsPages, 'AdminAlertsPage')
const AdminSyncManagerPage = lazyNamed(loadAdminOpsPages, 'AdminSyncManagerPage')
const AdminSettingsPage = lazyNamed(loadAdminOpsPages, 'AdminSettingsPage')
const loadStudentPortalPages = () => import('./components/pages/StudentPortalPages')
const StudentContributionsPage = lazyNamed(loadStudentPortalPages, 'StudentContributionsPage')
const StudentAchievementsPage = lazyNamed(loadStudentPortalPages, 'StudentAchievementsPage')
const StudentSettingsPage = lazyNamed(loadStudentPortalPages, 'StudentSettingsPage')
const StyleguidePage = lazy(() => import('./components/pages/StyleguidePage'))
const StudentDashboard = lazy(() => import('./components/pages/StudentDashboard'))
const FacultyDashboard = lazy(() => import('./components/pages/FacultyDashboard'))
const RepositoriesPage = lazy(() => import('./components/pages/RepositoriesPage'))
const RepositoryDetail = lazy(() => import('./components/pages/RepositoryDetailPage'))
const PullRequestsPage = lazy(() => import('./components/pages/PullRequestsPage'))
const IssuesPage = lazy(() => import('./components/pages/IssuesPage'))
const ContributorsPage = lazy(() => import('./components/pages/ContributorsPage'))
const RankingsPage = lazy(() => import('./components/pages/RankingsPage'))
const ActivityPage = lazy(() => import('./components/pages/ActivityPage'))
const AnalyticsPage = lazy(() => import('./components/pages/AnalyticsPage'))

const loadPhaseTenPages = () => import('./components/PhaseTenPages')
const CollaborationPage = lazyNamed(loadPhaseTenPages, 'CollaborationPage')
const FacultySkillsPage = lazyNamed(loadPhaseTenPages, 'FacultySkillsPage')
const InsightsPage = lazyNamed(loadPhaseTenPages, 'InsightsPage')
const ProjectTrackerPage = lazyNamed(loadPhaseTenPages, 'ProjectTrackerPage')
const RoadmapPage = lazyNamed(loadPhaseTenPages, 'RoadmapPage')
const WeeklyReportPage = lazyNamed(loadPhaseTenPages, 'WeeklyReportPage')

const loadInnerPages = () => import('./components/pages/InnerPages')
const CommitsPage = lazyNamed(loadInnerPages, 'CommitsPage')
const StudentDetail = lazyNamed(loadInnerPages, 'StudentDetail')
const ForbiddenPage = lazyNamed(loadInnerPages, 'ForbiddenPage')
const NotFoundPage = lazyNamed(loadInnerPages, 'NotFoundPage')

const loadFeaturePages = () => import('./components/pages/FeaturePages')
const JourneyPage = lazyNamed(loadFeaturePages, 'JourneyPage')
const SkillsPage = lazyNamed(loadFeaturePages, 'SkillsPage')
const StudentProjects = lazyNamed(loadFeaturePages, 'StudentProjects')
const ProjectDetail = lazyNamed(loadFeaturePages, 'ProjectDetail')
const FacultyProjects = lazyNamed(loadFeaturePages, 'FacultyProjects')
const FacultyProjectDetail = lazyNamed(loadFeaturePages, 'FacultyProjectDetail')
const PortfolioPage = lazyNamed(loadFeaturePages, 'PortfolioPage')
const PrivacyPage = lazyNamed(loadFeaturePages, 'PrivacyPage')
const ConnectGithub = lazyNamed(loadFeaturePages, 'ConnectGithub')
const PreferencesPage = lazyNamed(loadFeaturePages, 'PreferencesPage')
const NotificationsPage = lazyNamed(loadFeaturePages, 'NotificationsPage')
const SupportPage = lazyNamed(loadFeaturePages, 'SupportPage')
const CohortsPage = lazyNamed(loadFeaturePages, 'CohortsPage')
const ReportsPage = lazyNamed(loadFeaturePages, 'ReportsPage')
const ClubPage = lazyNamed(loadFeaturePages, 'ClubPage')

const PAGE_TITLES = {
  '/': 'Campus Tracer',
  '/login': 'Sign in · Campus Tracer',
  '/register': 'Create Account · Campus Tracer',
  '/forgot-password': 'Reset Password · Campus Tracer',
  '/reset-password': 'Choose New Password · Campus Tracer',
  '/pending-approval': 'Pending Approval · Campus Tracer',
  '/styleguide': 'Styleguide · Campus Tracer',
  '/403': 'Access Restricted · Campus Tracer',
  '/404': 'Page Not Found · Campus Tracer',
  '/student/home': 'My Dashboard · Campus Tracer',
  '/student/contributions': 'Contribution Graph · Campus Tracer',
  '/student/repositories': 'My Repositories · Campus Tracer',
  '/student/activity': 'My Activity · Campus Tracer',
  '/student/skills': 'My Skills · Campus Tracer',
  '/student/leaderboard': 'Leaderboard · Campus Tracer',
  '/student/rankings': 'Rankings · Campus Tracer',
  '/student/achievements': 'Achievements · Campus Tracer',
  '/student/settings': 'Profile & Settings · Campus Tracer',
  '/student/projects': 'Projects · Campus Tracer',
  '/student/project-tracker': 'Project Tracker · Campus Tracer',
  '/student/weekly-report': 'Weekly Report · Campus Tracer',
  '/student/data-passport': 'Data Passport · Campus Tracer',
  '/student/notifications': 'Notifications · Campus Tracer',
  '/student/commits': 'Commits · Campus Tracer',
  '/student/pull-requests': 'Pull Requests · Campus Tracer',
  '/student/issues': 'Issues · Campus Tracer',
  '/admin/dashboard': 'Dashboard · Campus Tracer',
  '/admin/students': 'Students · Campus Tracer',
  '/admin/students/new': 'Register Student · Campus Tracer',
  '/admin/repositories': 'Repositories · Campus Tracer',
  '/admin/commits': 'Commits · Campus Tracer',
  '/admin/pull-requests': 'Pull Requests · Campus Tracer',
  '/admin/issues': 'Issues · Campus Tracer',
  '/admin/rankings': 'Rankings · Campus Tracer',
  '/admin/analytics': 'Analytics · Campus Tracer',
  '/admin/reports': 'Reports · Campus Tracer',
  '/admin/alerts': 'Alerts · Campus Tracer',
  '/admin/sync': 'Sync Manager · Campus Tracer',
  '/admin/settings': 'Settings · Campus Tracer',
  '/admin/faculty': 'Faculty · Campus Tracer',
  '/admin/audit': 'Audit Log · Campus Tracer',
  '/faculty': 'Dashboard · Campus Tracer',
}

function resolvePageTitle(pathname) {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname]
  const segment = pathname.split('/').filter(Boolean).pop()
  if (!segment) return 'Campus Tracer'
  const label = segment
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
  return `${label} · Campus Tracer`
}

function Loading() {
  return (
    <div
      className="min-h-screen bg-bg text-text flex flex-col items-center justify-center gap-3"
      role="status"
      aria-label="Loading content"
    >
      <div className="flex items-center gap-2">
        <span className="w-3 h-3 rounded-full bg-accent animate-ping" />
        <span className="w-3 h-3 rounded-full bg-accent animate-pulse" />
        <span className="w-3 h-3 rounded-full bg-text animate-pulse" />
      </div>
      <span className="text-xs font-mono text-text-muted tracking-wider uppercase">Loading Campus Tracer...</span>
    </div>
  )
}

function GuardedShell({ session, setSession }) {
  const location = useLocation()
  const role = session?.user?.role || 'student'
  const path = location.pathname
  if (role === 'student' && session?.user?.status === 'pending') {
    return <Navigate to="/pending-approval" replace />
  }
  if (role === 'student' && (path.startsWith('/faculty') || path.startsWith('/admin'))) return <Navigate to="/403" replace />
  if (role !== 'student' && path.startsWith('/student')) return <Navigate to="/403" replace />
  const isStaff = role === 'admin' || role === 'faculty' || role === 'coordinator'
  if (!isStaff && (path.startsWith('/admin') || path.startsWith('/faculty'))) return <Navigate to="/403" replace />

  return (
    <AppLayout session={session} setSession={setSession}>
      {({ notify }) => (
        <Suspense fallback={<Loading />}>
          <Routes>
          {/* Student Routes */}
          <Route path="/student" element={<Navigate to="/student/home" replace />} />
          <Route path="/student/home" element={<StudentDashboard session={session} notify={notify} />} />
          <Route path="/student/contributions" element={<StudentContributionsPage session={session} notify={notify} />} />
          <Route path="/student/achievements" element={<StudentAchievementsPage session={session} notify={notify} />} />
          <Route path="/student/settings" element={<StudentSettingsPage session={session} setSession={setSession} notify={notify} />} />
          <Route path="/student/activity" element={<ActivityPage role="student" notify={notify} />} />
          <Route path="/student/journey" element={<JourneyPage />} />
          <Route path="/student/skills" element={<SkillsPage notify={notify} />} />
          <Route path="/student/repositories" element={<RepositoriesPage notify={notify} />} />
          <Route path="/student/repositories/:id" element={<RepositoryDetail />} />
          <Route path="/student/projects" element={<StudentProjects notify={notify} />} />
          <Route path="/student/project-tracker" element={<ProjectTrackerPage notify={notify} role={role} />} />
          <Route path="/student/projects/:id" element={<ProjectDetail notify={notify} />} />
          <Route path="/student/portfolio" element={<PortfolioPage notify={notify} />} />
          <Route path="/student/insights" element={<InsightsPage role="student" />} />
          <Route path="/student/analytics" element={<AnalyticsPage role="student" notify={notify} />} />
          <Route path="/student/roadmap" element={<RoadmapPage />} />
          <Route path="/student/weekly-report" element={<WeeklyReportPage notify={notify} role="student" />} />
          <Route path="/student/collaboration" element={<CollaborationPage role="student" />} />
          {(import.meta.env.VITE_FEATURE_LEADERBOARD === 'true' || import.meta.env.VITE_FEATURE_LEADERBOARD !== 'false') && (
            <>
              <Route path="/student/leaderboard" element={<RankingsPage role="student" notify={notify} />} />
              <Route path="/student/rankings" element={<RankingsPage role="student" notify={notify} />} />
            </>
          )}
          <Route path="/student/contributors" element={<ContributorsPage role="student" notify={notify} />} />
          <Route path="/student/data-passport" element={<PrivacyPage />} />
          <Route path="/student/connect-github" element={<ConnectGithub notify={notify} />} />
          <Route path="/student/preferences" element={<PreferencesPage notify={notify} />} />
          <Route path="/student/notifications" element={<NotificationsPage />} />
          <Route path="/student/commits" element={<CommitsPage />} />
          <Route path="/student/pull-requests" element={<PullRequestsPage role="student" notify={notify} />} />
          <Route path="/student/issues" element={<IssuesPage role="student" notify={notify} />} />

          {/* Faculty Routes */}
          <Route path="/faculty" element={<FacultyDashboard notify={notify} />} />
          <Route path="/faculty/activity" element={<ActivityPage role="faculty" notify={notify} />} />
          <Route path="/faculty/students" element={<AdminStudentsPage isReadOnly={true} notify={notify} />} />
          <Route path="/faculty/students/:id" element={<StudentDetail />} />
          <Route path="/faculty/projects" element={<FacultyProjects />} />
          <Route path="/faculty/project-tracker" element={<ProjectTrackerPage notify={notify} role={role} />} />
          <Route path="/faculty/projects/:id" element={<FacultyProjectDetail />} />
          <Route path="/faculty/support-radar" element={<SupportPage notify={notify} />} />
          <Route path="/faculty/cohorts" element={<CohortsPage />} />
          <Route path="/faculty/skills" element={<FacultySkillsPage />} />
          <Route path="/faculty/insights" element={<InsightsPage role="faculty" />} />
          <Route path="/faculty/weekly-report" element={<WeeklyReportPage notify={notify} role="faculty" />} />
          <Route path="/faculty/collaboration" element={<CollaborationPage role="faculty" />} />
          {(import.meta.env.VITE_FEATURE_LEADERBOARD === 'true' || import.meta.env.VITE_FEATURE_LEADERBOARD !== 'false') && (
            <>
              <Route path="/faculty/leaderboard" element={<RankingsPage role={role} notify={notify} />} />
              <Route path="/faculty/rankings" element={<RankingsPage role={role} notify={notify} />} />
            </>
          )}
          <Route path="/faculty/reports" element={<ReportsPage notify={notify} />} />
          <Route path="/faculty/club" element={<ClubPage notify={notify} />} />
          <Route path="/faculty/audit-log" element={<AdminAuditPage />} />
          <Route path="/faculty/preferences" element={<PreferencesPage notify={notify} />} />
          <Route path="/faculty/settings" element={<PreferencesPage notify={notify} />} />
          <Route path="/faculty/notifications" element={<NotificationsPage />} />
          <Route path="/faculty/repositories" element={<RepositoriesPage role="faculty" notify={notify} />} />
          <Route path="/faculty/repositories/:id" element={<RepositoryDetail role="faculty" notify={notify} />} />
          <Route path="/faculty/commits" element={<CommitsPage role="faculty" />} />
          <Route path="/faculty/pull-requests" element={<PullRequestsPage role="faculty" notify={notify} />} />
          <Route path="/faculty/issues" element={<IssuesPage role="faculty" notify={notify} />} />
          <Route path="/faculty/contributors" element={<ContributorsPage role="faculty" notify={notify} />} />
          <Route path="/faculty/analytics" element={<AnalyticsPage role="faculty" notify={notify} />} />

          {/* Unified Global Aliases */}
          <Route path="/repositories" element={<RepositoriesPage role={role} notify={notify} />} />
          <Route path="/repositories/:id" element={<RepositoryDetail role={role} notify={notify} />} />
          <Route path="/commits" element={<CommitsPage role={role} notify={notify} />} />
          <Route path="/pull-requests" element={<PullRequestsPage role={role} notify={notify} />} />
          <Route path="/issues" element={<IssuesPage role={role} notify={notify} />} />
          <Route path="/contributors" element={<ContributorsPage role={role} notify={notify} />} />
          <Route path="/rankings" element={<RankingsPage role={role} notify={notify} />} />
          <Route path="/leaderboard" element={<RankingsPage role={role} notify={notify} />} />
          <Route path="/activity" element={<ActivityPage role={role} notify={notify} />} />
          <Route path="/analytics" element={<AnalyticsPage role={role} notify={notify} />} />

          {/* Admin Routes */}
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/dashboard" element={<FacultyDashboard notify={notify} />} />
          <Route path="/admin/students/new" element={<RegisterStudentPage notify={notify} />} />
          <Route path="/admin/students/:id" element={<StudentDetail />} />
          <Route path="/admin/students" element={<AdminStudentsPage isReadOnly={role !== 'admin'} notify={notify} />} />
          <Route path="/admin/repositories" element={<RepositoriesPage role={role} notify={notify} />} />
          <Route path="/admin/repositories/:id" element={<RepositoryDetail role={role} notify={notify} />} />
          <Route path="/admin/commits" element={<CommitsPage role={role} />} />
          <Route path="/admin/pull-requests" element={<PullRequestsPage role={role} notify={notify} />} />
          <Route path="/admin/issues" element={<IssuesPage role={role} notify={notify} />} />
          <Route path="/admin/rankings" element={<RankingsPage role={role} notify={notify} />} />
          <Route path="/admin/analytics" element={<AnalyticsPage role={role} notify={notify} />} />
          <Route path="/admin/reports" element={<ReportsPage notify={notify} />} />
          <Route path="/admin/alerts" element={<AdminAlertsPage notify={notify} />} />
          <Route path="/admin/sync" element={<AdminSyncManagerPage notify={notify} />} />
          <Route path="/admin/settings" element={<AdminSettingsPage notify={notify} role={role} />} />
          <Route path="/admin/faculty" element={<AdminFacultyPage notify={notify} />} />
          <Route path="/admin/audit" element={<AdminAuditPage notify={notify} />} />

          {/* Fallbacks */}
          <Route path="/403" element={<ForbiddenPage />} />
          <Route path="/404" element={<NotFoundPage />} />
          <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      )}
    </AppLayout>
  )
}

export default function App() {
  const location = useLocation()
  const [session, setSession] = useState(undefined)
  const sessionEnded = new URLSearchParams(location.search).get('ended') === '1'

  useEffect(() => {
    document.title = resolvePageTitle(location.pathname)
  }, [location.pathname])

  useEffect(() => {
    let active = true
    const fallbackTimer = setTimeout(() => {
      if (active) setSession(null)
    }, 3500)

    api
      .getSession()
      .then((value) => {
        if (active) {
          clearTimeout(fallbackTimer)
          setSession(value)
        }
      })
      .catch(() => {
        if (active) {
          clearTimeout(fallbackTimer)
          setSession(null)
        }
      })

    return () => {
      active = false
      clearTimeout(fallbackTimer)
    }
  }, [])

  if (session === undefined) return <Loading />

  return (
    <Suspense fallback={<Loading />}>
      <Routes>
      <Route
        path="/"
        element={
          session?.user ? (
            <Navigate
              to={
                session.user.role === 'student'
                  ? session.user.status === 'pending'
                    ? '/pending-approval'
                    : '/student/home'
                  : '/admin/dashboard'
              }
              replace
            />
          ) : (
            <LandingPage />
          )
        }
      />
      <Route
        path="/login"
        element={
          session?.user ? (
            <Navigate
              to={
                session.user.role === 'student'
                  ? session.user.status === 'pending'
                    ? '/pending-approval'
                    : '/student/home'
                  : '/admin/dashboard'
              }
              replace
            />
          ) : (
            <LoginPage session={session} setSession={setSession} sessionEnded={sessionEnded} />
          )
        }
      />
      <Route
        path="/register"
        element={<RegisterPage session={session} setSession={setSession} />}
      />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/pending-approval"
        element={<PendingApprovalPage session={session} setSession={setSession} />}
      />
      <Route path="/styleguide" element={<StyleguidePage />} />
      <Route
        path="/dashboard"
        element={
          session?.user ? (
            <Navigate
              to={
                session.user.role === 'student'
                  ? session.user.status === 'pending'
                    ? '/pending-approval'
                    : '/student/home'
                  : '/admin/dashboard'
              }
              replace
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route
        path="*"
        element={
          session?.user ? (
            <GuardedShell session={session} setSession={setSession} />
          ) : (
            <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
          )
        }
      />
      </Routes>
    </Suspense>
  )
}
