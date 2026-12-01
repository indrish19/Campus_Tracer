import React, { useState, useEffect, useCallback } from 'react'
import {
  Users,
  UserPlus,
  Search,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Trash2,
  AlertCircle,
  KeyRound,
  Mail,
  Building,
  Calendar,
  X,
  RefreshCw,
} from 'lucide-react'
import { api } from '../../services/api'
import { GlassCard, Button, Badge } from '../shared'

const DEPARTMENTS = [
  'CSE',
  'ECE',
  'EEE',
  'MECH',
  'CIVIL',
  'IT',
  'AIDS',
  'AIML',
  'CSBS',
  'Administration',
  'General',
]

export default function AdminFacultyPage({ notify }) {
  const [faculty, setFaculty] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)

  // Creation modal state
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [createLoading, setCreateLoading] = useState(false)
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    username: '',
    tempPassword: '',
    department: 'CSE',
  })
  const [createError, setCreateError] = useState('')

  // Delete modal state
  const [deletingMember, setDeletingMember] = useState(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const fetchFaculty = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.listFaculty({ search, page, limit: 12 })
      const data = res?.faculty || res?.data?.faculty || []
      const pagination = res?.pagination || res?.data?.pagination || {}
      setFaculty(data)
      setTotalPages(pagination.totalPages || 1)
      setTotalCount(pagination.totalCount || data.length)
    } catch (err) {
      setError(err.message || 'Failed to load faculty members.')
    } finally {
      setLoading(false)
    }
  }, [search, page])

  useEffect(() => {
    fetchFaculty()
  }, [fetchFaculty])

  const handleCreateSubmit = async (e) => {
    e.preventDefault()
    setCreateLoading(true)
    setCreateError('')

    try {
      await api.createFaculty(createForm)
      notify?.({
        type: 'success',
        message: `Faculty account for ${createForm.name} created successfully.`,
      })
      setCreateModalOpen(false)
      setCreateForm({
        name: '',
        email: '',
        username: '',
        tempPassword: '',
        department: 'CSE',
      })
      fetchFaculty()
    } catch (err) {
      setCreateError(err.message || 'Failed to create faculty member.')
    } finally {
      setCreateLoading(false)
    }
  }

  const handleToggleStatus = async (member) => {
    const nextIsActive = !member.isActive
    try {
      await api.updateFacultyStatus(member._id, nextIsActive)
      setFaculty((prev) =>
        prev.map((m) =>
          m._id === member._id ? { ...m, isActive: nextIsActive } : m
        )
      )
      notify?.({
        type: 'success',
        message: `${member.name} marked as ${nextIsActive ? 'Active' : 'Inactive'}.`,
      })
    } catch (err) {
      notify?.({
        type: 'error',
        message: err.message || 'Failed to update faculty status.',
      })
    }
  }

  const handleDeleteConfirm = async () => {
    if (!deletingMember) return
    setDeleteLoading(true)
    try {
      await api.deleteFaculty(deletingMember._id)
      setFaculty((prev) => prev.filter((m) => m._id !== deletingMember._id))
      setTotalCount((c) => Math.max(0, c - 1))
      notify?.({
        type: 'success',
        message: `${deletingMember.name} has been removed.`,
      })
      setDeletingMember(null)
    } catch (err) {
      notify?.({
        type: 'error',
        message: err.message || 'Failed to remove faculty member.',
      })
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans max-w-7xl mx-auto w-full pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase font-mono font-semibold tracking-wider text-[#ff4d6a]">
              FACULTY & MENTOR DIRECTORY
            </span>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-surface-2 text-text-muted border border-border">
              Admin Only
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-text tracking-tight mt-1">
            Department Faculty & Coordinators
          </h1>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Authorize and manage faculty accounts who oversee student developer cohorts and review progress.
          </p>
        </div>

        <Button
          variant="primary"
          icon={UserPlus}
          onClick={() => {
            setCreateError('')
            setCreateModalOpen(true)
          }}
          className="bg-gradient-to-r from-[#c8102e] to-[#a00c24] hover:from-[#d91436] hover:to-[#b00e28] shadow-[0_4px_16px_rgba(200,16,46,0.4)]"
        >
          Add Faculty Member
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <GlassCard className="p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search by name, username, email or department..."
            className="w-full bg-surface-2 border border-border rounded-lg pl-10 pr-4 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:border-[#ff4d6a] transition-colors"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-text-muted">
          <span>Total Staff: <strong className="text-text">{totalCount}</strong></span>
          <button
            onClick={fetchFaculty}
            className="p-1.5 rounded-md hover:bg-surface-2 text-text-muted hover:text-text transition-colors"
            title="Refresh faculty list"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </GlassCard>

      {/* Faculty Table / Grid */}
      {loading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 rounded-xl bg-surface-2 border border-border animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <GlassCard className="p-8 text-center text-[#fb7185] flex flex-col items-center justify-center gap-2">
          <AlertCircle className="w-6 h-6" />
          <p className="text-sm font-semibold">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchFaculty} className="mt-2">
            Retry
          </Button>
        </GlassCard>
      ) : faculty.length === 0 ? (
        <GlassCard className="p-12 text-center text-text-muted flex flex-col items-center justify-center gap-2">
          <Users className="w-8 h-8 text-text/30" />
          <p className="text-sm font-semibold">No faculty members found.</p>
          <p className="text-xs text-text-muted">Add your department coordinators to allow cohort supervision.</p>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden border-border">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2 border-b border-border text-text-muted uppercase font-mono tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Faculty Member</th>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Institutional Email</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Password</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {faculty.map((member) => (
                  <tr key={member._id} className="hover:bg-surface-2 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#c8102e]/60 to-[#8b0a1e] border border-border flex items-center justify-center text-white font-bold text-xs uppercase">
                          {member.name.charAt(0)}
                        </div>
                        <div>
                          <span className="font-bold text-text text-sm block">
                            {member.name}
                          </span>
                          <span className="text-[10px] text-text-muted font-mono">
                            ID: {member._id.slice(-6)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-text">
                      @{member.username}
                    </td>
                    <td className="py-3 px-4 text-text-muted font-mono">
                      {member.email}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-surface-2 text-text font-semibold text-[11px] border border-border">
                        {member.department || 'General'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          member.isActive
                            ? 'bg-[#34d399]/15 text-[#34d399] border-[#34d399]/30'
                            : 'bg-surface-2 text-text-muted border-border'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${member.isActive ? 'bg-[#34d399]' : 'bg-white/40'}`} />
                        {member.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {member.mustChangePassword ? (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#fbbf24]/15 text-[#fbbf24] border border-[#fbbf24]/30">
                          Pending First Login
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#34d399]/15 text-[#34d399] border border-[#34d399]/30">
                          Configured
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(member)}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold border border-border bg-surface-2 hover:bg-white/[0.1] text-text transition-colors"
                        >
                          {member.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMember(member)}
                          className="p-1 rounded text-text-muted hover:text-[#fb7185] hover:bg-[#fb7185]/10 transition-colors"
                          title="Remove faculty member"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {/* Creation Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface border border-border p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-[#c8102e]/40 border border-[#ff4d6a]/30">
                  <UserPlus className="w-4 h-4 text-[#ff4d6a]" />
                </span>
                <h3 className="font-extrabold text-text text-base">Add Faculty Member</h3>
              </div>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-text-muted hover:text-text p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4 mt-5">
              {createError && (
                <div className="p-3 rounded-lg bg-[#fb7185]/15 border border-[#fb7185]/30 text-[#fb7185] text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs uppercase font-bold text-text">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Prof. Alan Turing"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-xs text-text focus:outline-none focus:border-[#ff4d6a]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs uppercase font-bold text-text">Institutional Email</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. faculty@gmrit.edu.in"
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-xs text-text focus:outline-none focus:border-[#ff4d6a]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs uppercase font-bold text-text">Username</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. alan_turing"
                    value={createForm.username}
                    onChange={(e) => setCreateForm({ ...createForm, username: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
                    className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-xs text-text font-mono focus:outline-none focus:border-[#ff4d6a]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs uppercase font-bold text-text">Department</label>
                  <select
                    value={createForm.department}
                    onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                    className="bg-surface-2 border border-border rounded-lg px-3 py-2 text-xs text-text focus:outline-none focus:border-[#ff4d6a]"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs uppercase font-bold text-text">Temporary Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Min 8 characters"
                  value={createForm.tempPassword}
                  onChange={(e) => setCreateForm({ ...createForm, tempPassword: e.target.value })}
                  className="bg-surface-2 border border-border rounded-lg px-3.5 py-2 text-xs text-text focus:outline-none focus:border-[#ff4d6a]"
                />
                <span className="text-[11px] text-text-muted">
                  User will be prompted to change their password on first sign-in.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border mt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setCreateModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={createLoading}
                >
                  Create Faculty Account
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingMember && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-surface border border-[#fb7185]/30 p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4 text-[#fb7185]">
              <AlertCircle className="w-5 h-5" />
              <h3 className="font-bold text-base text-text">Remove Faculty Member</h3>
            </div>
            <p className="text-xs text-text-muted leading-relaxed mb-6">
              Are you sure you want to remove <strong className="text-text">{deletingMember.name}</strong> (@{deletingMember.username})? They will immediately lose access to student cohorts.
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDeletingMember(null)}
                disabled={deleteLoading}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleDeleteConfirm}
                loading={deleteLoading}
                className="bg-[#c8102e] hover:bg-[#e01436]"
              >
                Confirm Removal
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
