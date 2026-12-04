import { NavLink, Link } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  GitBranch,
  GitCommit,
  GitPullRequest,
  CircleDot,
  Award,
  Trophy,
  Activity,
  BarChart3,
  Sliders,
  Target,
  Network,
  FileText,
  Bell,
  Settings,
  LogOut,
  Compass,
  X,
} from 'lucide-react'
import { useUiStore } from '../../state/uiStore'

export default function AppSidebar({ session, mobileOpen, onCloseMobile, onSignOut }) {
  const { sidebarCollapsed } = useUiStore()
  const role = session?.user?.role || 'student'
  const isStudent = role === 'student'
  const homePath = isStudent ? '/student/home' : '/admin/dashboard'

  // Admin / Faculty Cohort Monitoring Navigation (Part 3)
  const adminNavItems = [
    { label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard, end: true },
    { label: 'Students', to: '/admin/students', icon: Users },
    { label: 'Repositories', to: '/admin/repositories', icon: GitBranch },
    { label: 'Commits', to: '/admin/commits', icon: GitCommit },
    { label: 'Pull Requests', to: '/admin/pull-requests', icon: GitPullRequest },
    { label: 'Issues', to: '/admin/issues', icon: CircleDot },
    { label: 'Rankings', to: '/admin/rankings', icon: Trophy },
    { label: 'Analytics', to: '/admin/analytics', icon: BarChart3 },
    { label: 'Reports', to: '/admin/reports', icon: FileText },
    { label: 'Alerts', to: '/admin/alerts', icon: Bell },
    { label: 'Sync Manager', to: '/admin/sync', icon: Activity },
    { label: 'Settings', to: '/admin/settings', icon: Sliders },
  ]

  // Student Personal Navigation (Part 4: Simple, personal, strictly max 7 sidebar items)
  const studentNavItems = [
    { label: 'My Dashboard', to: '/student/home', icon: LayoutDashboard, end: true },
    { label: 'Contribution Graph', to: '/student/contributions', icon: Target },
    { label: 'My Repositories', to: '/student/repositories', icon: GitBranch },
    { label: 'My Activity', to: '/student/activity', icon: Activity },
    { label: 'My Skills', to: '/student/skills', icon: Network },
    { label: 'Leaderboard', to: '/student/leaderboard', icon: Trophy },
    { label: 'Achievements', to: '/student/achievements', icon: Award },
  ]

  const navItems = isStudent ? studentNavItems : adminNavItems

  const sidebarContent = (
    <div className="flex flex-col h-full select-none font-sans text-text overflow-hidden">
      {/* Top Section: Brand & Navigation Menu Label */}
      <div className="shrink-0">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <Link
            to={homePath}
            onClick={onCloseMobile}
            className="flex items-center gap-2.5 font-bold font-sans text-xl tracking-tight text-text hover:opacity-90 min-w-0"
          >
            <span className="p-1.5 rounded-lg bg-accent-soft border border-accent/30 shrink-0">
              <Compass className="w-5 h-5 text-accent" />
            </span>
            {!sidebarCollapsed && (
              <span className="truncate whitespace-nowrap">
                GitHub Insight<span className="text-accent">.</span>
              </span>
            )}
          </Link>

          {mobileOpen && (
            <button
              onClick={onCloseMobile}
              className="md:hidden text-text-muted hover:text-text p-1 rounded-md cursor-pointer shrink-0"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Section Label: NAVIGATION MENU */}
        {!sidebarCollapsed && (
          <div className="px-5 pt-3.5 pb-1.5">
            <span className="font-body text-[11px] font-bold tracking-[0.1em] text-text-muted block uppercase">
              Navigation Menu
            </span>
          </div>
        )}
      </div>

      {/* Navigation List */}
      <nav className="px-3 py-1 flex flex-col gap-0.5 overflow-y-auto flex-1 min-h-0 custom-scrollbar">
        {navItems.map((item, idx) => {
          const Icon = item.icon
          return (
            <NavLink
              key={`${item.to}-${idx}`}
              to={item.to}
              end={item.end}
              onClick={onCloseMobile}
              title={sidebarCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                } py-2 rounded-[8px] font-body text-body-sm transition-all duration-150 ${
                  isActive
                    ? 'bg-accent-soft text-accent font-semibold border-l-[3px] border-accent shadow-sm'
                    : 'text-text-muted font-medium hover:text-text hover:bg-surface-2'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      isActive ? 'text-accent' : 'text-text-muted group-hover:text-text'
                    }`}
                  />
                  {!sidebarCollapsed && (
                    <span className="truncate tracking-normal whitespace-nowrap flex-1">
                      {item.label}
                    </span>
                  )}
                  {!sidebarCollapsed && item.badge && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent-soft text-accent border border-accent/30 tracking-wider uppercase shrink-0">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Pinned Sidebar Footer: Academic Edition v1.0 Card + Preferences + Sign Out */}
      <div className="p-3.5 border-t border-border flex flex-col gap-1.5 bg-surface-2/40 shrink-0">
        {!sidebarCollapsed ? (
          <div className="p-2.5 mb-1 rounded-[10px] bg-surface-2 border border-border">
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className="text-[11px] font-semibold text-text">Academic Edition</span>
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-accent-soft text-accent border border-accent/30">
                v1.0
              </span>
            </div>
            <div className="text-[10px] text-text-muted font-medium">GitHub Insight Campus</div>
          </div>
        ) : (
          <div className="flex justify-center mb-1" title="Academic Edition v1.0 • GitHub Insight Campus">
            <span className="text-[9px] font-mono font-bold px-1 py-0.5 rounded bg-accent-soft text-accent border border-accent/30">
              v1.0
            </span>
          </div>
        )}

        <NavLink
          to={isStudent ? '/student/settings' : '/admin/settings'}
          onClick={onCloseMobile}
          title={sidebarCollapsed ? (isStudent ? 'Profile & Settings' : 'Settings') : undefined}
          className={`flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
          } py-1.5 rounded-[8px] font-body text-xs font-medium text-text-muted hover:text-text hover:bg-surface-2 transition-colors`}
        >
          <Settings className="w-3.5 h-3.5 shrink-0" />
          {!sidebarCollapsed && <span className="whitespace-nowrap">{isStudent ? 'Profile & Settings' : 'Settings'}</span>}
        </NavLink>

        <button
          onClick={onSignOut}
          title={sidebarCollapsed ? 'Sign Out' : undefined}
          className={`flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
          } py-1.5 rounded-[8px] font-body text-xs font-medium text-rose-400 hover:text-white hover:bg-rose-500/20 transition-colors cursor-pointer w-full text-left`}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!sidebarCollapsed && <span className="whitespace-nowrap">Sign Out</span>}
        </button>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop Persistent Glass Sidebar (260px expanded, 72px collapsed) */}
      <aside
        className={`hidden md:block sticky top-0 h-screen bg-surface border-r border-border backdrop-blur-2xl z-20 transition-all duration-200 shrink-0 overflow-hidden ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Slide-out Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-bg/80 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative w-[260px] max-w-[85vw] h-full bg-surface border-r border-border z-10 shadow-2xl backdrop-blur-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  )
}

export function MobileTabBar({ role }) {
  const isStudent = role === 'student'
  const studentTabs = [
    { label: 'Home', to: '/student/home', icon: LayoutDashboard },
    { label: 'Graph', to: '/student/contributions', icon: Target },
    { label: 'Repos', to: '/student/repositories', icon: GitBranch },
    { label: 'Activity', to: '/student/activity', icon: Activity },
    { label: 'Badges', to: '/student/achievements', icon: Award },
  ]
  const tabs = isStudent
    ? studentTabs
    : [
        { label: 'Home', to: '/admin/dashboard', icon: LayoutDashboard },
        { label: 'Students', to: '/admin/students', icon: Users },
        { label: 'Analytics', to: '/admin/analytics', icon: BarChart3 },
        { label: 'Alerts', to: '/admin/alerts', icon: Bell },
        { label: 'Sync', to: '/admin/sync', icon: Activity },
      ]

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-surface/95 border-t border-border backdrop-blur-2xl px-2 flex items-center justify-around select-none">
      {tabs.map((tab) => {
        const Icon = tab.icon
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.to === '/student/home' || tab.to === '/admin/dashboard'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 py-1 px-2.5 rounded-lg text-caption font-body font-medium transition-colors ${
                isActive ? 'text-text font-bold' : 'text-text-muted hover:text-text'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <div
                  className={`p-1 rounded-md transition-colors ${
                    isActive ? 'bg-accent text-white shadow-[0_0_10px_var(--accent)]' : ''
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span>{tab.label}</span>
              </>
            )}
          </NavLink>
        )
      })}
    </nav>
  )
}
