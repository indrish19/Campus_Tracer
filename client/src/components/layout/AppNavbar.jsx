import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Search,
  Bell,
  Menu,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Settings,
  LogOut,
  ChevronDown,
  RefreshCw,
  Sun,
  Moon,
} from 'lucide-react'
import { useUiStore } from '../../state/uiStore'
import { useNotifications } from '../../hooks/useCampusData'
import { api } from '../../services/api'
import Badge from '../shared/Badge'
import BrandLogo from '../shared/BrandLogo'

export default function AppNavbar({
  session,
  onOpenMobileSidebar,
  onOpenPalette,
  onOpenPrivacy,
  onSignOut,
  notify,
}) {
  const navigate = useNavigate()
  const { sidebarCollapsed, toggleSidebar, theme, toggleTheme } = useUiStore()
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const notificationsQuery = useNotifications()

  const user = session?.user || {}
  const isStudent = user.role === 'student'
  const initials = user.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : isStudent
    ? 'ST'
    : 'AD'

  const unreadCount =
    notificationsQuery.data?.items?.filter((n) => !n.read)?.length || 0

  const handleSyncNow = async () => {
    if (syncing) return
    setSyncing(true)
    if (notify) notify('Initiating real-time GitHub synchronization...')

    try {
      if (isStudent) {
        await api.triggerSyncStudent(user._id || user.id)
      } else {
        await api.startSync()
      }
      if (notify) notify('Synchronization pipeline triggered. Processing in background.')
    } catch (err) {
      if (notify) notify(err.message || 'Synchronization request received.')
    } finally {
      setTimeout(() => setSyncing(false), 2000)
    }
  }

  return (
    <header className="sticky top-0 z-30 w-full h-16 px-4 md:px-6 lg:px-8 bg-surface/95 border-b border-border backdrop-blur-xl flex items-center justify-between select-none transition-all">
      {/* Left Area: Mobile Menu Toggle & Desktop Sidebar Collapse */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileSidebar}
          className="md:hidden p-2 text-text-muted hover:text-text hover:bg-surface-2 rounded-md transition-colors cursor-pointer"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          onClick={toggleSidebar}
          className="hidden md:flex p-1.5 text-text-muted hover:text-text hover:bg-surface-2 rounded-md transition-colors cursor-pointer"
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label="Toggle sidebar width"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>

        {/* Small Brand visible on mobile */}
        <Link
          to={isStudent ? '/student/home' : '/admin/dashboard'}
          className="md:hidden flex items-center gap-2 font-extrabold text-base font-sans tracking-tight text-text"
        >
          <BrandLogo className="w-6 h-6 shrink-0" />
          <span>
            <span className="text-text dark:text-white">Campus</span>{' '}
            <span className="text-accent">Tracer</span>
          </span>
        </Link>

        {/* Distinct Role Portal Badge */}
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-[0.1em] border shrink-0"
          style={{
            backgroundColor: 'var(--role-badge-bg)',
            color: 'var(--role-badge-text)',
            borderColor: 'var(--role-badge-border)',
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: 'var(--role-badge-text)' }}
          />
          <span>{user.role?.toUpperCase() || 'STUDENT'}</span>
        </span>
      </div>

      {/* Center Quick Search Trigger (Ctrl+K) */}
      <div className="flex-1 max-w-md mx-4 hidden sm:block">
        <button
          onClick={onOpenPalette}
          className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-[8px] bg-surface-2 hover:bg-surface-2/80 border border-border text-text-muted font-body text-body-sm transition-all cursor-pointer shadow-sm"
        >
          <div className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-text-muted" />
            <span className="truncate">
              {isStudent ? 'Search my repos, skills, badges...' : 'Quick Search students, repos, commits, PRs...'}
            </span>
          </div>
          <kbd className="px-1.5 py-0.5 rounded bg-surface text-[11px] font-mono text-text-muted border border-border shrink-0">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Right Controls: Sync Now, Theme Toggle, Data Passport, Notifications, User Menu */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Sync Now Action Button */}
        <button
          onClick={handleSyncNow}
          disabled={syncing}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border text-xs font-sans font-semibold transition-all ${
            syncing
              ? 'bg-accent/40 border-accent/40 text-white/70 cursor-wait'
              : 'bg-accent hover:bg-rose-700 border-accent text-white shadow-sm cursor-pointer active:scale-95'
          }`}
          title="Trigger immediate telemetry synchronization"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline">{syncing ? 'Syncing...' : 'Sync Now'}</span>
        </button>

        {/* Theme Toggle (Dark / Light) */}
        <button
          onClick={toggleTheme}
          className="p-2 text-text-muted hover:text-text rounded-md hover:bg-surface-2 transition-colors cursor-pointer"
          title={`Switch to ${theme === 'light' ? 'Cosmic Dark' : 'Light'} theme`}
          aria-label="Toggle color theme"
        >
          {theme === 'light' ? (
            <Moon className="w-4 h-4 text-amber-500" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400" />
          )}
        </button>

        {/* Privacy Data Passport Pill */}
        <button
          onClick={onOpenPrivacy}
          className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-2/80 border border-border text-text text-xs font-sans font-medium transition-colors cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Data passport</span>
        </button>

        {/* Mobile Search Button */}
        <button
          onClick={onOpenPalette}
          className="sm:hidden p-2 text-text-muted hover:text-text rounded-md hover:bg-surface-2 transition-colors cursor-pointer"
          aria-label="Search"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Notification Bell */}
        <div className="relative">
          <button
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="relative p-2 text-text-muted hover:text-text rounded-md hover:bg-surface-2 transition-colors cursor-pointer"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-accent animate-pulse" />
            )}
          </button>

          {/* Quick Notification Panel */}
          {notificationsOpen && (
            <div
              onMouseLeave={() => setNotificationsOpen(false)}
              className="absolute right-0 mt-2 w-80 rounded-[12px] bg-surface border border-border p-3 shadow-2xl backdrop-blur-2xl z-50 text-text font-sans"
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-border">
                <span className="font-bold text-xs uppercase tracking-wider text-text">
                  Notifications
                </span>
                <Link
                  to={isStudent ? '/student/notifications' : '/faculty/notifications'}
                  onClick={() => setNotificationsOpen(false)}
                  className="text-[11px] text-accent hover:underline"
                >
                  View all
                </Link>
              </div>

              <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
                {notificationsQuery.data?.items?.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="p-2 rounded-[6px] hover:bg-surface-2 text-xs transition-colors cursor-pointer"
                    onClick={() => {
                      setNotificationsOpen(false)
                      navigate(
                        isStudent
                          ? '/student/notifications'
                          : '/faculty/notifications'
                      )
                    }}
                  >
                    <div className="font-semibold text-text">{item.title}</div>
                    <div className="text-text-muted text-[11px] truncate">{item.detail}</div>
                  </div>
                ))}
                {(!notificationsQuery.data?.items ||
                  notificationsQuery.data.items.length === 0) && (
                  <div className="py-4 text-center text-xs text-text-muted">
                    No new notifications
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar & Dropdown Menu */}
        <div className="relative">
          <button
            onClick={() => setAccountMenuOpen(!accountMenuOpen)}
            className="flex items-center gap-2 p-1 rounded-full hover:bg-surface-2 transition-colors cursor-pointer focus:outline-none"
            aria-expanded={accountMenuOpen}
          >
            <div className="w-8 h-8 rounded-full bg-accent-soft border border-accent/40 flex items-center justify-center font-bold text-xs text-text shadow-sm">
              {initials}
            </div>
            <div className="hidden xl:flex flex-col text-left leading-tight">
              <span className="text-xs font-bold text-text truncate max-w-[110px]">
                {user.name || 'Campus User'}
              </span>
              <span className="text-[10px] text-text-muted uppercase tracking-[0.08em]">
                {user.role || 'Student'}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-text-muted hidden xl:block" />
          </button>

          {/* Account Menu Dropdown */}
          {accountMenuOpen && (
            <div
              onMouseLeave={() => setAccountMenuOpen(false)}
              className="absolute right-0 mt-2 w-56 rounded-[12px] bg-surface border border-border p-2 shadow-2xl backdrop-blur-2xl z-50 text-text font-sans flex flex-col gap-1 text-xs"
            >
              <div className="px-3 py-2 border-b border-border">
                <div className="font-bold text-text">{user.name || 'Campus User'}</div>
                <div className="text-text-muted text-[11px] truncate">{user.email || ''}</div>
                <div className="mt-1">
                  <Badge size="sm" variant="accent">
                    {user.role?.toUpperCase() || 'STUDENT'}
                  </Badge>
                </div>
              </div>

              <Link
                to={isStudent ? '/student/settings' : '/admin/settings'}
                onClick={() => setAccountMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 rounded-[6px] hover:bg-surface-2 text-text"
              >
                <Settings className="w-3.5 h-3.5 text-text-muted" />
                <span>{isStudent ? 'Profile & Settings' : 'Settings'}</span>
              </Link>

              <Link
                to={isStudent ? '/student/data-passport' : '/admin/settings?tab=audit'}
                onClick={() => setAccountMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-2 rounded-[6px] hover:bg-surface-2 text-text"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-text-muted" />
                <span>{isStudent ? 'Data Passport' : 'Audit Logs'}</span>
              </Link>

              <div className="border-t border-border my-1" />

              <button
                onClick={() => {
                  setAccountMenuOpen(false)
                  onSignOut()
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-[6px] hover:bg-rose-500/10 text-rose-400 hover:text-rose-300 transition-colors cursor-pointer w-full text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
