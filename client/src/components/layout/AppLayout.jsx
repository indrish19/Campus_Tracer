import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ShieldCheck } from 'lucide-react'
import AppNavbar from './AppNavbar'
import AppSidebar, { MobileTabBar } from './AppSidebar'
import QuickSearchModal from './QuickSearchModal'
import CosmicBackground from '../shared/CosmicBackground'
import { Drawer } from '../shared/Modal'
import Toast from '../shared/Toast'
import ErrorBoundary from '../shared/ErrorBoundary'
import { api } from '../../services/api'
import { useUiStore } from '../../state/uiStore'

export const NotifyContext = React.createContext((msg) => {})
export const useNotify = () => React.useContext(NotifyContext)
export const SessionContext = React.createContext(null)
export const useSession = () => React.useContext(SessionContext)

export default function AppLayout({ session, setSession, children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const notifyTimerRef = useRef(null)
  const { theme } = useUiStore()

  const role = session?.user?.role || 'student'
  const isStudent = role === 'student'

  const notify = useCallback((msg) => {
    setToastMessage(msg)
    if (notifyTimerRef.current) window.clearTimeout(notifyTimerRef.current)
    notifyTimerRef.current = window.setTimeout(() => setToastMessage(''), 3500)
  }, [])

  // Show post-login role toast (if redirected across tabs) and handle session expiry
  useEffect(() => {
    let tid
    try {
      const pendingToast = sessionStorage.getItem('campus_login_toast')
      if (pendingToast) {
        sessionStorage.removeItem('campus_login_toast')
        tid = window.setTimeout(() => {
          notify(pendingToast)
        }, 0)
      }
    } catch {
      // ignore sessionStorage access errors
    }

    const onExpired = () => {
      setSession(null)
      navigate('/login?expired=1', { replace: true })
    }
    window.addEventListener('campus-session-expired', onExpired)
    return () => {
      if (tid) window.clearTimeout(tid)
      window.removeEventListener('campus-session-expired', onExpired)
    }
  }, [navigate, setSession, notify])

  // Global Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false)
        setPrivacyOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleSignOut = async () => {
    try {
      await api.signOut()
    } catch {
      // ignore sign-out transport errors
    }
    setSession(null)
    navigate('/login')
  }

  // Quick navigation pages for Command Palette
  const searchablePages = isStudent
    ? [
        { label: 'My Dashboard', to: '/student/home' },
        { label: 'Contribution Graph', to: '/student/contributions' },
        { label: 'My Repositories', to: '/student/repositories' },
        { label: 'My Activity', to: '/student/activity' },
        { label: 'My Skills', to: '/student/skills' },
        { label: 'Leaderboard', to: '/student/leaderboard' },
        { label: 'Achievements', to: '/student/achievements' },
        { label: 'Profile & Settings', to: '/student/settings' },
        { label: 'Data Passport', to: '/student/data-passport' },
      ]
    : [
        { label: 'Admin Dashboard', to: '/admin/dashboard' },
        { label: 'Students Directory', to: '/admin/students' },
        { label: 'Repositories', to: '/admin/repositories' },
        { label: 'Commits', to: '/admin/commits' },
        { label: 'Pull Requests', to: '/admin/pull-requests' },
        { label: 'Issues', to: '/admin/issues' },
        { label: 'Rankings & Weights', to: '/admin/rankings' },
        { label: 'Cohort Analytics', to: '/admin/analytics' },
        { label: 'Reports', to: '/admin/reports' },
        { label: 'Inactivity Alerts', to: '/admin/alerts' },
        { label: 'Sync Manager', to: '/admin/sync' },
        { label: 'Admin Settings', to: '/admin/settings' },
      ]

  void searchablePages
  return (
    <div
      data-theme={theme}
      data-role={role}
      className="relative min-h-screen bg-bg text-text flex flex-col font-sans overflow-x-hidden"
    >
      {/* Skip to Main Content Link for Keyboard Accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-white focus:text-[#c8102e] focus:rounded-[6px] focus:font-bold focus:shadow-2xl focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to main content
      </a>

      {/* Fixed Dim Cosmic Background for Inner Pages */}
      <CosmicBackground variant="dim" />

      <div className="relative z-10 flex min-h-screen w-full">
        {/* Role-aware Sidebar */}
        <AppSidebar
          session={session}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSignOut={handleSignOut}
        />

        {/* Right Main Area */}
        <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-8">
          {/* Top Glass Navbar */}
          <AppNavbar
            session={session}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenPrivacy={() => setPrivacyOpen(true)}
            onSignOut={handleSignOut}
            notify={notify}
          />

          {/* Page Content with Staggered Entrance Transition */}
          <main
            id="main-content"
            tabIndex="-1"
            className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 focus:outline-none"
          >
            <ErrorBoundary>
              <AnimatePresence mode="wait">
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full"
                >
                  <SessionContext.Provider value={session}>
                    <NotifyContext.Provider value={notify}>
                      {typeof children === 'function'
                        ? children({ notify })
                        : React.Children.map(children, (child) => {
                            if (React.isValidElement(child)) {
                              return React.cloneElement(child, { notify })
                            }
                            return child
                          })}
                    </NotifyContext.Provider>
                  </SessionContext.Provider>
                </motion.div>
              </AnimatePresence>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <MobileTabBar role={role} />

      {/* Global Quick Search Command Palette (Ctrl+K) */}
      <QuickSearchModal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        role={role}
      />

      {/* Data Passport Drawer */}
      <Drawer
        isOpen={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        title="Who can see my data"
        subtitle="Role-based visibility & privacy overview"
      >
        <div className="flex flex-col gap-4 text-sm font-sans text-text-muted">
          <p>
            Your student profile strictly isolates your GitHub metrics. Repositories
            are included only when explicitly selected by you.
          </p>

          <div className="flex flex-col gap-2.5 p-3.5 rounded-[10px] bg-surface-2/80 border border-border-subtle">
            <div className="flex items-center gap-2 text-text font-semibold text-xs uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-[#34d399]" />
              <span>Assigned Mentors</span>
            </div>
            <p className="text-xs text-text-muted">
              Can view your profile, milestone deliverables, and selected projects.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 p-3.5 rounded-[10px] bg-surface-2/80 border border-border-subtle">
            <div className="flex items-center gap-2 text-text font-semibold text-xs uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-[#fbbf24]" />
              <span>Department Coordinators</span>
            </div>
            <p className="text-xs text-text-muted">
              Can view aggregate batch trends, attendance rates, and weekly reports.
            </p>
          </div>

          <Link
            to={isStudent ? '/student/settings' : '/admin/settings'}
            onClick={() => setPrivacyOpen(false)}
            className="mt-2 inline-flex items-center justify-center font-bold text-xs py-2.5 px-4 rounded-[6px] border border-border-strong hover:bg-accent hover:text-white hover:border-accent transition-colors text-text"
          >
            Review Full Data Passport
          </Link>
        </div>
      </Drawer>

      {/* Global Toast */}
      {toastMessage && (
        <Toast
          message={toastMessage}
          onClose={() => setToastMessage('')}
        />
      )}
    </div>
  )
}
