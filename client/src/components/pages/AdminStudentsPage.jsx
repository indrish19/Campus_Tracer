import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  UserPlus,
  Search,
  RefreshCw,
  Edit2,
  Trash2,
  Eye,
  CheckCircle2,
  AlertCircle,
  Clock,
  Flame,
  GitBranch,
  ShieldAlert,
  X,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Filter,
  Check,
  FileSpreadsheet,
  UploadCloud,
  Download,
} from 'lucide-react'
import { api } from '../../services/api'
import { GlassCard, Button, Badge } from '../shared'

const DEPARTMENTS = ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'AIDS', 'CSBS']
const BATCHES = ['2024-2028', '2023-2027', '2022-2026', '2021-2025']

export default function AdminStudentsPage({ isReadOnly = false, notify }) {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filtering & Pagination
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('all')
  const [batch, setBatch] = useState('all')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)

  // Real-time sync & cooldown state
  const [syncingIds, setSyncingIds] = useState({}) // { [studentId]: true }
  const [cooldowns, setCooldowns] = useState({}) // { [studentId]: secondsRemaining }
  const pollingIntervals = useRef({})

  // Modal dialog states
  const [viewingStudent, setViewingStudent] = useState(null)
  const [drawerDetail, setDrawerDetail] = useState(null)
  const [drawerLoading, setDrawerLoading] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [editingStudent, setEditingStudent] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [editSaving, setEditSaving] = useState(false)
  const [deletingStudent, setDeletingStudent] = useState(null)
  const [deletePurge, setDeletePurge] = useState(false)
  const [deleteProcessing, setDeleteProcessing] = useState(false)

  // CSV Bulk Import states
  const [csvModalOpen, setCsvModalOpen] = useState(false)
  const [csvContent, setCsvContent] = useState('')
  const [csvReport, setCsvReport] = useState(null)
  const [csvValidating, setCsvValidating] = useState(false)
  const [csvImporting, setCsvImporting] = useState(false)
  const [csvError, setCsvError] = useState('')

  // Countdown timers effect
  useEffect(() => {
    const timer = setInterval(() => {
      setCooldowns((prev) => {
        const next = { ...prev }
        let changed = false
        for (const id of Object.keys(next)) {
          if (next[id] > 0) {
            next[id] -= 1
            changed = true
          } else {
            delete next[id]
            changed = true
          }
        }
        return changed ? next : prev
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // Cleanup polling on unmount
  useEffect(() => {
    const intervals = pollingIntervals.current
    return () => {
      Object.values(intervals).forEach(clearInterval)
    }
  }, [])

  // Fetch students from backend/mock
  const fetchStudents = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const fetchFn = api.listAdminStudents || api.getAdminStudents
      if (!fetchFn) throw new Error('Student retrieval API not available.')
      const res = await fetchFn({
        search,
        department,
        batch,
        status,
        page,
        limit: 10,
      })

      const rawItems = res?.items || res?.students || []
      setStudents(rawItems)
      setTotalPages(res?.pagination?.totalPages || Math.ceil((res?.total || rawItems.length) / 10) || 1)
      setTotalCount(res?.total || res?.pagination?.totalCount || rawItems.length)
    } catch (err) {
      console.error('Failed to fetch students:', err)
      setError(err.message || 'Unable to load student roster.')
    } finally {
      setLoading(false)
    }
  }, [search, department, batch, status, page])

  useEffect(() => {
    fetchStudents()
  }, [fetchStudents])

  // Trigger manual sync with 5-minute cooldown enforcement
  const handleTriggerSync = async (student) => {
    const sId = student._id || student.id
    if (cooldowns[sId] > 0) {
      notify?.({
        type: 'warning',
        message: `Cooldown active. Please wait ${cooldowns[sId]}s before re-syncing.`,
      })
      return
    }

    setSyncingIds((prev) => ({ ...prev, [sId]: true }))
    // Set 5-minute cooldown (300 seconds)
    setCooldowns((prev) => ({ ...prev, [sId]: 300 }))

    // Optimistically set status
    setStudents((prev) =>
      prev.map((s) => ((s._id || s.id) === sId ? { ...s, syncStatus: 'in_progress' } : s))
    )

    try {
      await api.syncAdminStudent(sId)
      notify?.({
        type: 'success',
        message: `Sync job dispatched for @${student.githubUsername || student.username}`,
      })

      // Start live polling every 2.5s for this student
      if (pollingIntervals.current[sId]) {
        clearInterval(pollingIntervals.current[sId])
      }

      let pollAttempts = 0
      pollingIntervals.current[sId] = setInterval(async () => {
        pollAttempts++
        try {
          const statusRes = await api.getStudentSyncStatus(sId)
          const currentStatus = statusRes?.status || statusRes?.syncStatus

          if (currentStatus === 'synced' || currentStatus === 'failed' || pollAttempts > 20) {
            clearInterval(pollingIntervals.current[sId])
            delete pollingIntervals.current[sId]
            setSyncingIds((prev) => {
              const next = { ...prev }
              delete next[sId]
              return next
            })

            // Refresh student record
            setStudents((prev) =>
              prev.map((s) =>
                (s._id || s.id) === sId
                  ? {
                      ...s,
                      syncStatus: currentStatus,
                      lastSyncedAt: statusRes.lastSyncedAt || new Date().toISOString(),
                      publicRepoCount: statusRes.publicRepoCount ?? s.publicRepoCount,
                      totalContributions: statusRes.totalContributions ?? s.totalContributions,
                      activityScore: statusRes.activityScore ?? s.activityScore,
                    }
                  : s
              )
            )

            if (currentStatus === 'synced') {
              notify?.({
                type: 'success',
                message: `Synchronization complete for @${student.githubUsername || student.username}!`,
              })
            }
          }
        } catch (_) {
          // ignore transient poll error
        }
      }, 2500)
    } catch (err) {
      setSyncingIds((prev) => {
        const next = { ...prev }
        delete next[sId]
        return next
      })

      if (err.message && err.message.includes('cooldown')) {
        notify?.({
          type: 'warning',
          message: err.message,
        })
      } else {
        notify?.({
          type: 'error',
          message: err.message || 'Failed to trigger synchronization.',
        })
      }
    }
  }

  // Toggle active/inactive status
  const handleToggleStatus = async (student) => {
    const sId = student._id || student.id
    const currentActive = student.status === 'active' || student.isActive
    const nextStatus = currentActive ? 'inactive' : 'active'

    try {
      await api.updateAdminStudentStatus(sId, nextStatus)
      setStudents((prev) =>
        prev.map((s) =>
          (s._id || s.id) === sId
            ? { ...s, status: nextStatus, isActive: nextStatus === 'active' }
            : s
        )
      )
      notify?.({
        type: 'success',
        message: `Account for ${student.fullName || student.name} marked as ${nextStatus}.`,
      })
    } catch (err) {
      notify?.({
        type: 'error',
        message: err.message || 'Failed to update student status.',
      })
    }
  }

  // Bulk CSV Handlers
  const handleDownloadSampleCsv = () => {
    const sampleHeaders = 'rollNumber,fullName,universityEmail,department,batch,githubUsername'
    const sampleRows = [
      '2024CSE001,Aarav Sharma,aarav.sharma@campus.edu,CSE,2024-2028,aarav-sharma',
      '2024ECE042,Diya Patel,diya.patel@campus.edu,ECE,2024-2028,diyapatel',
      '2023AIDS015,Rohan Verma,rohan.verma@campus.edu,AIDS,2023-2027,rohan-v',
    ]
    const content = [sampleHeaders, ...sampleRows].join('\n')
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', 'sample_students_import.csv')
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleCsvFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      setCsvContent(event.target.result || '')
      setCsvReport(null)
      setCsvError('')
    }
    reader.readAsText(file)
  }

  const handleCsvDryRun = async () => {
    if (!csvContent.trim()) {
      setCsvError('Please provide CSV content or upload a CSV file.')
      return
    }
    setCsvValidating(true)
    setCsvError('')
    try {
      const res = await api.importStudents({ csvContent, dryRun: true })
      setCsvReport(res)
      if (res.validCount > 0) {
        notify?.({
          type: 'info',
          message: `Validation complete: ${res.validCount} valid row(s), ${res.errorCount} issue(s) detected.`,
        })
      }
    } catch (err) {
      setCsvError(err.message || 'CSV validation failed.')
    } finally {
      setCsvValidating(false)
    }
  }

  const handleCsvExecuteImport = async () => {
    if (!csvContent.trim()) return
    setCsvImporting(true)
    setCsvError('')
    try {
      const res = await api.importStudents({ csvContent, dryRun: false })
      setCsvReport(res)
      notify?.({
        type: 'success',
        message: `Successfully imported ${res.importedCount ?? res.validCount ?? 0} student developer(s)!`,
      })
      fetchStudents()
    } catch (err) {
      setCsvError(err.message || 'Failed to complete CSV import.')
    } finally {
      setCsvImporting(false)
    }
  }

  // Open Edit Modal
  const handleOpenEdit = (student) => {
    setEditingStudent(student)
    setEditForm({
      fullName: student.fullName || student.name || '',
      rollNumber: student.rollNumber || '',
      universityEmail: student.universityEmail || student.email || '',
      department: student.department || 'CSE',
      batch: student.batch || '2024-2028',
      trackAllPublicRepos: student.trackAllPublicRepos ?? true,
      status: student.status || (student.isActive ? 'active' : 'inactive'),
    })
  }

  // Save Edit
  const handleSaveEdit = async (e) => {
    e.preventDefault()
    setEditSaving(true)
    const sId = editingStudent._id || editingStudent.id

    try {
      const updated = await api.updateAdminStudent(sId, editForm)
      setStudents((prev) =>
        prev.map((s) => ((s._id || s.id) === sId ? { ...s, ...updated } : s))
      )
      setEditingStudent(null)
      notify?.({
        type: 'success',
        message: `Student details updated successfully.`,
      })
    } catch (err) {
      notify?.({
        type: 'error',
        message: err.message || 'Failed to update student.',
      })
    } finally {
      setEditSaving(false)
    }
  }

  // Delete Student
  const handleConfirmDelete = async () => {
    if (!deletingStudent) return
    setDeleteProcessing(true)
    const sId = deletingStudent._id || deletingStudent.id

    try {
      await api.deleteAdminStudent(sId, deletePurge)
      if (deletePurge) {
        setStudents((prev) => prev.filter((s) => (s._id || s.id) !== sId))
      } else {
        setStudents((prev) =>
          prev.map((s) =>
            (s._id || s.id) === sId
              ? { ...s, status: 'inactive', isActive: false }
              : s
          )
        )
      }
      setDeletingStudent(null)
      notify?.({
        type: 'success',
        message: deletePurge ? 'Student purged from campus records.' : 'Student deactivated.',
      })
    } catch (err) {
      notify?.({
        type: 'error',
        message: err.message || 'Failed to delete student.',
      })
    } finally {
      setDeleteProcessing(false)
    }
  }

  const openStudentDrawer = async (student) => {
    const sId = student._id || student.id
    setViewingStudent(student)
    setDrawerDetail(null)
    setDrawerLoading(true)
    try {
      const detail = await api.getAdminStudentById(sId)
      setDrawerDetail(detail)
    } catch (_) {
    } finally {
      setDrawerLoading(false)
    }
  }

  const handleAddNote = async (e) => {
    e.preventDefault()
    if (!viewingStudent || !noteText.trim()) return
    setSavingNote(true)
    try {
      const notes = await api.addStudentNote(viewingStudent._id || viewingStudent.id, noteText.trim())
      setDrawerDetail((prev) => (prev ? { ...prev, facultyNotes: notes } : prev))
      setNoteText('')
      notify?.({ type: 'success', message: 'Faculty note added.' })
    } catch (err) {
      notify?.({ type: 'error', message: err.message || 'Could not add note.' })
    } finally {
      setSavingNote(false)
    }
  }

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const res = await api.bulkAdminStudentAction(selectedIds, action)
      notify?.({ type: 'success', message: `Bulk ${action} affected ${res?.affected ?? selectedIds.length} student(s).` })
      setSelectedIds([])
      await fetchStudents()
    } catch (err) {
      notify?.({ type: 'error', message: err.message || 'Bulk action failed.' })
    } finally {
      setBulkBusy(false)
    }
  }

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const allSelected = students.length > 0 && students.every((s) => selectedIds.includes(s._id || s.id))
  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds([])
    else setSelectedIds(students.map((s) => s._id || s.id))
  }

  return (
    <div className="flex flex-col gap-6 select-none font-sans max-w-7xl mx-auto w-full pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase font-mono font-semibold tracking-wider text-[#ff4d6a]">
              {isReadOnly ? 'FACULTY ACADEMIC DIRECTORY' : 'ADMIN MANAGEMENT PORTAL'}
            </span>
            {isReadOnly && (
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-surface-2 text-text-muted border border-border">
                Read-Only
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-text tracking-tight mt-1">
            Enrolled Student Developers
          </h1>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            {isReadOnly
              ? 'View verified student profiles, GitHub activity telemetry, and cohort metrics.'
              : 'Register, configure, and synchronize student developers across departments and academic batches.'}
          </p>
        </div>

        {!isReadOnly && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="secondary"
              icon={Download}
              onClick={() =>
                api.downloadExport({
                  type: 'students',
                  format: 'csv',
                  department: department !== 'all' ? department : undefined,
                  batch: batch !== 'all' ? batch : undefined,
                  status: status !== 'all' ? status : undefined,
                  search: search.trim() || undefined,
                })
              }
            >
              Export CSV
            </Button>
            <Button
              variant="secondary"
              icon={UploadCloud}
              onClick={() => {
                setCsvModalOpen(true)
                setCsvReport(null)
                setCsvError('')
              }}
              className="border-border hover:border-border"
            >
              Import CSV
            </Button>
            <Link to="/admin/students/new">
              <Button
                variant="primary"
                icon={UserPlus}
                className="bg-gradient-to-r from-[#c8102e] to-[#a00c24] hover:from-[#d91436] hover:to-[#b00e28] shadow-[0_4px_16px_rgba(200,16,46,0.4)]"
              >
                Register Student
              </Button>
            </Link>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <GlassCard className="p-4 sm:p-5 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search by name, roll number, email, or GitHub username..."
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

        {/* Filters Group */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          {/* Department */}
          <select
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value)
              setPage(1)
            }}
            className="bg-surface-2 border border-border text-xs text-text rounded-lg px-3 py-2 focus:outline-none focus:border-[#ff4d6a] cursor-pointer"
          >
            <option value="all">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          {/* Batch */}
          <select
            value={batch}
            onChange={(e) => {
              setBatch(e.target.value)
              setPage(1)
            }}
            className="bg-surface-2 border border-border text-xs text-text rounded-lg px-3 py-2 focus:outline-none focus:border-[#ff4d6a] cursor-pointer"
          >
            <option value="all">All Batches</option>
            {BATCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          {/* Status */}
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
            className="bg-surface-2 border border-border text-xs text-text rounded-lg px-3 py-2 focus:outline-none focus:border-[#ff4d6a] cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="active">Active Only</option>
            <option value="pending">Pending Approval</option>
            <option value="suspended">Suspended</option>
            <option value="inactive">Inactive Only</option>
          </select>

          {/* Refresh Table Button */}
          <button
            onClick={fetchStudents}
            title="Refresh list"
            className="p-2 rounded-lg bg-surface-2 hover:bg-surface-2 border border-border text-text-muted hover:text-text transition-all cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </GlassCard>

      {/* Bulk Action Strip */}
      {!isReadOnly && selectedIds.length > 0 && (
        <GlassCard className="p-3.5 border-accent/40 bg-accent-soft/40 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-text">
            <strong>{selectedIds.length}</strong> student(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" disabled={bulkBusy} onClick={() => handleBulkAction('approve')}>
              Approve
            </Button>
            <Button variant="secondary" size="sm" disabled={bulkBusy} onClick={() => handleBulkAction('sync')}>
              Sync Selected
            </Button>
            <Button variant="secondary" size="sm" disabled={bulkBusy} onClick={() => handleBulkAction('reactivate')}>
              Reactivate
            </Button>
            <Button variant="danger" size="sm" disabled={bulkBusy} onClick={() => handleBulkAction('suspend')}>
              Suspend
            </Button>
            <Button variant="ghost" size="sm" disabled={bulkBusy} onClick={() => setSelectedIds([])}>
              Clear
            </Button>
          </div>
        </GlassCard>
      )}

      {/* Main Table */}
      <GlassCard className="p-0 overflow-hidden shadow-2xl border border-border">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-text font-sans">
            <thead className="bg-surface-2/70 text-[11px] uppercase tracking-wider text-text-muted border-b border-border font-bold">
              <tr>
                {!isReadOnly && (
                  <th className="pl-4 pr-2 py-4 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all students"
                      className="w-4 h-4 accent-[#e11d48] cursor-pointer"
                    />
                  </th>
                )}
                <th className="px-5 py-4">Student Developer</th>
                <th className="px-5 py-4">Department & Batch</th>
                <th className="px-5 py-4">GitHub Activity</th>
                <th className="px-5 py-4">Account Status</th>
                <th className="px-5 py-4">Sync Telemetry</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-white/[0.08]">
              {loading && students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center text-text-muted text-sm">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-[#ff4d6a]" />
                      <span>Loading student telemetry roster...</span>
                    </div>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-rose-400 text-sm">
                    <div className="flex items-center justify-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      <span>{error}</span>
                    </div>
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center text-text-muted text-sm">
                    No students match the selected filter criteria.
                  </td>
                </tr>
              ) : (
                students.map((student) => {
                  const sId = student._id || student.id
                  const isSyncing = syncingIds[sId] || student.syncStatus === 'in_progress'
                  const cooldownSec = cooldowns[sId] || 0
                  const isActive = student.status === 'active' || student.isActive

                  return (
                    <tr
                      key={sId}
                      onClick={() => openStudentDrawer(student)}
                      className="hover:bg-surface-2 transition-colors group cursor-pointer"
                    >
                      {!isReadOnly && (
                        <td className="pl-4 pr-2 py-4" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(sId)}
                            onChange={() => toggleSelectRow(sId)}
                            aria-label={`Select ${student.fullName || student.name}`}
                            className="w-4 h-4 accent-[#e11d48] cursor-pointer"
                          />
                        </td>
                      )}
                      {/* Student Info */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              student.avatarUrl ||
                              student.avatar ||
                              `https://avatars.githubusercontent.com/u/${student.githubId || 1000}?v=4`
                            }
                            alt=""
                            className="w-9 h-9 rounded-full border border-border object-cover bg-surface-2 shrink-0"
                            onError={(e) => {
                              e.target.src =
                                'https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png'
                            }}
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold text-text tracking-tight truncate">
                              {student.fullName || student.name || 'Unnamed Student'}
                            </span>
                            <div className="flex items-center gap-2 text-xs text-text-muted">
                              <span className="font-mono text-[#ff8095]">
                                {student.rollNumber || 'NO-ID'}
                              </span>
                              <span>·</span>
                              <a
                                href={`https://github.com/${student.githubUsername || student.username || 'octocat'}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-text-muted hover:text-text hover:underline flex items-center gap-1 font-mono"
                              >
                                @{student.githubUsername || student.username || 'unlinked'}
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Department & Batch */}
                      <td className="px-5 py-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="px-2 py-0.5 rounded bg-surface-2 text-text font-mono text-[11px] font-semibold border border-border">
                            {student.department || student.section || 'CSE'}
                          </span>
                          <span className="text-xs text-text-muted">
                            {student.batch || '2024-2028'}
                          </span>
                        </div>
                      </td>

                      {/* GitHub Activity */}
                      <td className="px-5 py-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-3 text-xs">
                            <span className="flex items-center gap-1 text-text" title="Public Repositories">
                              <GitBranch className="w-3.5 h-3.5 text-text-muted" />
                              <strong className="text-text">{student.publicRepoCount ?? 0}</strong> repos
                            </span>
                            <span className="flex items-center gap-1 text-[#34d399]" title="Total Contributions">
                              <Flame className="w-3.5 h-3.5 text-[#ff4d6a]" />
                              <strong>{student.totalContributions ?? student.activityDays ?? 0}</strong> contribs
                            </span>
                          </div>
                          {student.currentStreak > 0 && (
                            <span className="text-[11px] font-mono text-amber-400">
                              🔥 {student.currentStreak} day streak
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4">
                        {student.status === 'pending' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                            Pending
                          </span>
                        ) : isActive ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                            Suspended
                          </span>
                        )}
                      </td>

                      {/* Sync Telemetry */}
                      <td className="px-5 py-4">
                        <div className="flex flex-col gap-1">
                          {isSyncing ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              Syncing...
                            </span>
                          ) : student.syncStatus === 'synced' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Synced
                            </span>
                          ) : student.syncStatus === 'failed' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Failed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-yellow-500/15 text-yellow-300 border border-yellow-500/30">
                              <Clock className="w-3.5 h-3.5" />
                              Pending
                            </span>
                          )}

                          <span className="text-[11px] text-text/45">
                            {student.lastSyncedAt
                              ? new Date(student.lastSyncedAt).toLocaleDateString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : student.lastSync || 'Never synced'}
                          </span>
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Inspect / Profile Drawer */}
                          <button
                            onClick={() => openStudentDrawer(student)}
                            title="View full student profile"
                            className="p-1.5 rounded-lg bg-surface-2 hover:bg-surface-2 text-text-muted hover:text-text border border-border transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Privileged Admin Actions */}
                          {!isReadOnly && (
                            <>
                              {/* Re-sync Button with cooldown indicator */}
                              <button
                                onClick={() => handleTriggerSync(student)}
                                disabled={isSyncing || cooldownSec > 0}
                                title={
                                  cooldownSec > 0
                                    ? `Cooldown active (${cooldownSec}s remaining)`
                                    : 'Synchronize GitHub data now'
                                }
                                className={`p-1.5 rounded-lg border transition-all flex items-center gap-1 ${
                                  cooldownSec > 0
                                    ? 'bg-surface-2 text-text/30 border-border cursor-not-allowed'
                                    : 'bg-surface-2 hover:bg-[#c8102e]/30 text-text hover:text-white border-border hover:border-[#ff4d6a]'
                                }`}
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-[#ff4d6a]' : ''}`}
                                />
                                {cooldownSec > 0 && (
                                  <span className="font-mono text-[10px] text-amber-400">
                                    {cooldownSec}s
                                  </span>
                                )}
                              </button>

                              {/* Edit details */}
                              <button
                                onClick={() => handleOpenEdit(student)}
                                title="Edit student records"
                                className="p-1.5 rounded-lg bg-surface-2 hover:bg-surface-2 text-text-muted hover:text-text border border-border transition-colors"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              {/* Activate / Deactivate Toggle */}
                              <button
                                onClick={() => handleToggleStatus(student)}
                                title={isActive ? 'Deactivate student account' : 'Activate student account'}
                                className={`p-1.5 rounded-lg border transition-colors ${
                                  isActive
                                    ? 'bg-surface-2 hover:bg-amber-500/20 text-text-muted hover:text-amber-300 border-border'
                                    : 'bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete / Purge */}
                              <button
                                onClick={() => {
                                  setDeletingStudent(student)
                                  setDeletePurge(false)
                                }}
                                title="Delete or purge student"
                                className="p-1.5 rounded-lg bg-surface-2 hover:bg-rose-500/20 text-text-muted hover:text-rose-400 border border-border transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-4 bg-[#140206] border-t border-border text-xs text-text-muted">
          <div>
            Showing <strong className="text-text">{students.length}</strong> of{' '}
            <strong className="text-text">{totalCount}</strong> student developers
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={ChevronLeft}
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span className="font-mono text-text px-2">
              Page {page} of {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={ChevronRight}
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      </GlassCard>

      {/* ========================================================================= */}
      {/* FULL STUDENT PROFILE SLIDE-OVER DRAWER */}
      {/* ========================================================================= */}
      {viewingStudent && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="relative w-full max-w-2xl bg-surface border-l border-border shadow-2xl p-6 sm:p-8 flex flex-col gap-5 text-text h-full overflow-y-auto">
            {/* Drawer Header */}
            <div className="flex items-start justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-4">
                <img
                  src={viewingStudent.avatarUrl || viewingStudent.avatar || 'https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png'}
                  alt=""
                  className="w-14 h-14 rounded-full border-2 border-accent object-cover"
                />
                <div>
                  <h3 className="text-xl font-extrabold font-heading text-text">
                    {viewingStudent.fullName || viewingStudent.name}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-text-muted mt-0.5">
                    <span className="font-mono font-semibold text-accent">
                      {viewingStudent.rollNumber}
                    </span>
                    <span>·</span>
                    <a
                      href={`https://github.com/${viewingStudent.githubUsername || viewingStudent.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-text hover:underline flex items-center gap-1 font-mono"
                    >
                      @{viewingStudent.githubUsername || viewingStudent.username}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setViewingStudent(null)}
                aria-label="Close student profile drawer"
                className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {drawerLoading ? (
              <div className="flex flex-col gap-3 animate-pulse">
                <div className="h-24 rounded-xl bg-surface-2" />
                <div className="h-40 rounded-xl bg-surface-2" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-surface-2 border border-border">
                    <span className="text-[10px] uppercase font-bold text-text-muted block">Repos</span>
                    <span className="text-lg font-bold text-text">{drawerDetail?.counts?.repositories ?? viewingStudent.publicRepoCount ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-2 border border-border">
                    <span className="text-[10px] uppercase font-bold text-text-muted block">Commits</span>
                    <span className="text-lg font-bold text-text">{drawerDetail?.counts?.commits ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-2 border border-border">
                    <span className="text-[10px] uppercase font-bold text-text-muted block">PRs / Issues</span>
                    <span className="text-lg font-bold text-text">{drawerDetail?.counts?.pullRequests ?? 0} / {drawerDetail?.counts?.issues ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-2 border border-border">
                    <span className="text-[10px] uppercase font-bold text-text-muted block">Score</span>
                    <span className="text-lg font-bold text-accent">{viewingStudent.activityScore || drawerDetail?.scoreBreakdown?.total || 0} pts</span>
                  </div>
                </div>

                {/* Score Breakdown */}
                {drawerDetail?.scoreBreakdown && (
                  <div className="p-4 rounded-xl bg-surface-2 border border-border text-xs">
                    <div className="font-bold uppercase tracking-wider text-text-muted mb-2">Score Breakdown</div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                      {['commits', 'pullRequests', 'issues', 'codeReviews', 'repositories', 'activeDays'].map((k) => (
                        <div key={k} className="p-2 rounded bg-surface border border-border">
                          <div className="text-[10px] text-text-muted capitalize">{k}</div>
                          <div className="font-mono font-bold text-text mt-0.5">{drawerDetail.scoreBreakdown[k] || 0}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Languages & Repositories */}
                {drawerDetail?.repositories?.length > 0 && (
                  <div className="p-4 rounded-xl bg-surface-2 border border-border text-xs">
                    <div className="font-bold uppercase tracking-wider text-text-muted mb-2">
                      Synced Repositories ({drawerDetail.repositories.length})
                    </div>
                    <div className="flex flex-col gap-2 max-h-44 overflow-y-auto">
                      {drawerDetail.repositories.slice(0, 8).map((r) => (
                        <div key={r._id} className="flex items-center justify-between p-2 rounded bg-surface border border-border">
                          <span className="font-mono font-semibold text-text truncate">{r.fullName || r.name}</span>
                          <span className="text-text-muted shrink-0 ml-2">
                            {r.primaryLanguage || 'Code'} · ★ {r.stargazersCount || 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recent Commits */}
                {drawerDetail?.commits?.length > 0 && (
                  <div className="p-4 rounded-xl bg-surface-2 border border-border text-xs">
                    <div className="font-bold uppercase tracking-wider text-text-muted mb-2">
                      Recent Commits
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                      {drawerDetail.commits.slice(0, 6).map((c) => (
                        <div key={c._id} className="flex items-center justify-between gap-2 py-1 border-b border-border/50 last:border-0">
                          <span className="truncate text-text">{c.message}</span>
                          <span className="font-mono text-[10px] text-text-muted shrink-0">
                            {c.committedDate ? new Date(c.committedDate).toLocaleDateString() : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Faculty Notes */}
                <div className="p-4 rounded-xl bg-surface-2 border border-border text-xs flex flex-col gap-3">
                  <div className="font-bold uppercase tracking-wider text-text-muted">
                    Faculty Mentor Notes
                  </div>
                  <form onSubmit={handleAddNote} className="flex gap-2">
                    <input
                      type="text"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add mentorship note or observation..."
                      className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-xs text-text focus:outline-none focus:border-accent"
                    />
                    <Button variant="primary" size="sm" type="submit" loading={savingNote}>
                      Save Note
                    </Button>
                  </form>
                  <div className="flex flex-col gap-2 max-h-36 overflow-y-auto">
                    {(drawerDetail?.facultyNotes || []).map((n, idx) => (
                      <div key={idx} className="p-2.5 rounded bg-surface border border-border">
                        <div className="text-text">{n.note}</div>
                        <div className="text-[10px] text-text-muted mt-1">
                          {n.authorName || 'Faculty'} · {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                        </div>
                      </div>
                    ))}
                    {(!drawerDetail?.facultyNotes || drawerDetail.facultyNotes.length === 0) && (
                      <span className="text-text-muted">No faculty notes recorded yet.</span>
                    )}
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-border mt-auto">
              {!isReadOnly && viewingStudent.status === 'pending' ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={async () => {
                    await api.approveAdminStudent(viewingStudent._id || viewingStudent.id)
                    notify?.({ type: 'success', message: 'Student approved!' })
                    setViewingStudent(null)
                    fetchStudents()
                  }}
                >
                  Approve Student
                </Button>
              ) : (
                <div />
              )}
              <Button variant="secondary" size="sm" onClick={() => setViewingStudent(null)}>
                Close Profile
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* EDIT MODAL */}
      {/* ========================================================================= */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <form
            onSubmit={handleSaveEdit}
            className="relative w-full max-w-xl bg-[#1c0207] border border-border rounded-2xl shadow-2xl p-6 sm:p-8 flex flex-col gap-5 text-text max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-lg font-bold text-text">Edit Student Developer</h3>
                <p className="text-xs text-text-muted">
                  Update academic registration records and tracking parameters.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1 rounded-lg text-text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-4 text-xs">
              {/* Full Name */}
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-text">Full Name</label>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className="bg-surface-2 border border-border rounded-lg px-3 py-2 text-text focus:outline-none focus:border-[#ff4d6a]"
                />
              </div>

              {/* Roll Number & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-text">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={editForm.rollNumber}
                    onChange={(e) =>
                      setEditForm({ ...editForm, rollNumber: e.target.value.toUpperCase() })
                    }
                    className="bg-surface-2 border border-border rounded-lg px-3 py-2 font-mono text-text focus:outline-none focus:border-[#ff4d6a]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-text">University Email</label>
                  <input
                    type="email"
                    required
                    value={editForm.universityEmail}
                    onChange={(e) => setEditForm({ ...editForm, universityEmail: e.target.value })}
                    className="bg-surface-2 border border-border rounded-lg px-3 py-2 font-mono text-text focus:outline-none focus:border-[#ff4d6a]"
                  />
                </div>
              </div>

              {/* Department & Batch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-text">Department</label>
                  <select
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    className="bg-surface-2 border border-border rounded-lg px-3 py-2 text-text focus:outline-none focus:border-[#ff4d6a]"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-text">Academic Batch</label>
                  <select
                    value={editForm.batch}
                    onChange={(e) => setEditForm({ ...editForm, batch: e.target.value })}
                    className="bg-surface-2 border border-border rounded-lg px-3 py-2 text-text focus:outline-none focus:border-[#ff4d6a]"
                  >
                    {BATCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Track All Repos Toggle */}
              <label className="flex items-center gap-3 p-3 rounded-lg bg-surface-2 border border-border cursor-pointer hover:bg-surface-2 transition-colors mt-1">
                <input
                  type="checkbox"
                  checked={editForm.trackAllPublicRepos}
                  onChange={(e) =>
                    setEditForm({ ...editForm, trackAllPublicRepos: e.target.checked })
                  }
                  className="rounded border-border text-[#c8102e] focus:ring-0 w-4 h-4"
                />
                <span className="text-xs text-text">
                  Track all public repositories owned by this GitHub user automatically
                </span>
              </label>

              {/* Status */}
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-text">Account Status</label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={editForm.status === 'active'}
                      onChange={() => setEditForm({ ...editForm, status: 'active' })}
                    />
                    <span>Active</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={editForm.status === 'inactive'}
                      onChange={() => setEditForm({ ...editForm, status: 'inactive' })}
                    />
                    <span>Inactive</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <Button
                type="button"
                variant="secondary"
                disabled={editSaving}
                onClick={() => setEditingStudent(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={editSaving}
                className="bg-[#c8102e] hover:bg-[#a00c24]"
              >
                {editSaving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DELETE / PURGE CONFIRMATION MODAL */}
      {/* ========================================================================= */}
      {deletingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-md bg-[#1c0207] border border-rose-500/40 rounded-2xl shadow-2xl p-6 sm:p-7 flex flex-col gap-4 text-text">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-2.5 rounded-full bg-rose-500/20 border border-rose-500/30">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-text">Confirm Student Deletion</h3>
                <span className="text-xs text-text-muted">
                  {deletingStudent.fullName || deletingStudent.name} (
                  {deletingStudent.rollNumber})
                </span>
              </div>
            </div>

            <p className="text-xs text-text-muted leading-relaxed">
              Deactivating this student will revoke their dashboard access and exclude them from
              department analytics.
            </p>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 cursor-pointer">
              <input
                type="checkbox"
                checked={deletePurge}
                onChange={(e) => setDeletePurge(e.target.checked)}
                className="mt-0.5 text-rose-600 rounded"
              />
              <span className="text-[11px] text-rose-300">
                <strong>Purge all stored telemetry</strong> (Permanently delete all indexed commits,
                contributions, and repositories).
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-border">
              <Button
                variant="secondary"
                disabled={deleteProcessing}
                onClick={() => setDeletingStudent(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deleteProcessing}
                onClick={handleConfirmDelete}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {deleteProcessing ? 'Deleting...' : deletePurge ? 'Purge Permanently' : 'Deactivate'}
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* ========================================================================= */}
      {/* CSV BULK IMPORT MODAL */}
      {/* ========================================================================= */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-4xl bg-[#1c0207] border border-border rounded-2xl shadow-2xl p-6 sm:p-8 flex flex-col gap-6 text-text max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#c8102e]/20 border border-[#c8102e]/30 text-[#ff4d6a]">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-text">Bulk Import Student Developers</h3>
                  <p className="text-xs text-text-muted">
                    Upload or paste CSV with roll numbers, university emails, and GitHub usernames.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="p-1 rounded-lg text-text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Template & Guidelines */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-xl bg-surface-2 border border-border text-xs">
              <div className="text-text-muted">
                <span className="font-semibold text-text">Required Columns: </span>
                <code className="text-[#ff8095] font-mono">rollNumber, fullName, universityEmail, department, batch, githubUsername</code>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={Download}
                onClick={handleDownloadSampleCsv}
                className="shrink-0 text-xs"
              >
                Sample CSV Template
              </Button>
            </div>

            {/* Upload Area & Textarea */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <label className="flex-1 flex flex-col items-center justify-center p-5 border-2 border-dashed border-border hover:border-[#ff4d6a]/60 rounded-xl cursor-pointer bg-white/[0.02] hover:bg-surface-2 transition-colors text-center">
                  <UploadCloud className="w-7 h-7 text-[#ff4d6a] mb-2" />
                  <span className="text-xs font-semibold text-text">Choose a .csv file from your computer</span>
                  <span className="text-[11px] text-text-muted mt-0.5">Drag-and-drop or click to browse</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-text/75">Or Paste Raw CSV Data Directly:</label>
                <textarea
                  rows={5}
                  value={csvContent}
                  onChange={(e) => {
                    setCsvContent(e.target.value)
                    setCsvReport(null)
                    setCsvError('')
                  }}
                  placeholder="rollNumber,fullName,universityEmail,department,batch,githubUsername&#10;2024CSE001,Aarav Sharma,aarav.sharma@campus.edu,CSE,2024-2028,aarav-sharma"
                  className="w-full bg-surface-2 border border-border rounded-xl p-3 font-mono text-xs text-text placeholder-white/30 focus:outline-none focus:border-[#ff4d6a]"
                />
              </div>
            </div>

            {/* Error Message */}
            {csvError && (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{csvError}</span>
              </div>
            )}

            {/* Validation & Dry-Run Report Preview */}
            {csvReport && (
              <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-2 border border-border text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text text-sm">Dry-Run Validation Report</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-semibold font-mono">
                      {csvReport.validCount || 0} Ready to Import
                    </span>
                    {(csvReport.errorCount || 0) > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30 font-semibold font-mono">
                        {csvReport.errorCount} Invalid
                      </span>
                    )}
                  </div>
                </div>

                {/* Table of Rows */}
                {csvReport.results && csvReport.results.length > 0 && (
                  <div className="max-h-52 overflow-y-auto border border-border rounded-lg">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-surface-2 text-text-muted sticky top-0 uppercase tracking-wider font-mono">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Roll No</th>
                          <th className="py-2 px-3">Name</th>
                          <th className="py-2 px-3">Email</th>
                          <th className="py-2 px-3">Dept</th>
                          <th className="py-2 px-3">GitHub</th>
                          <th className="py-2 px-3">Status / Errors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono">
                        {csvReport.results.map((r, i) => (
                          <tr key={i} className={r.isValid ? 'hover:bg-white/[0.02]' : 'bg-rose-950/20'}>
                            <td className="py-2 px-3 text-text-muted">{r.rowNumber || i + 1}</td>
                            <td className="py-2 px-3 font-semibold text-text">{r.rollNumber || '—'}</td>
                            <td className="py-2 px-3 font-sans text-text">{r.fullName || '—'}</td>
                            <td className="py-2 px-3 text-text-muted">{r.universityEmail || '—'}</td>
                            <td className="py-2 px-3 text-text">{r.department || '—'}</td>
                            <td className="py-2 px-3 text-[#ff8095]">@{r.githubUsername || '—'}</td>
                            <td className="py-2 px-3">
                              {r.isValid ? (
                                <span className="inline-flex items-center gap-1 text-emerald-400 font-sans font-semibold">
                                  <Check className="w-3.5 h-3.5" /> Valid
                                </span>
                              ) : (
                                <span className="text-rose-400 font-sans" title={r.errors?.join(', ')}>
                                  {r.errors?.join(', ') || 'Invalid'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-border">
              <Button
                variant="secondary"
                disabled={csvValidating || csvImporting}
                onClick={() => setCsvModalOpen(false)}
              >
                Cancel
              </Button>

              <div className="flex items-center gap-3">
                <Button
                  variant="secondary"
                  disabled={csvValidating || csvImporting || !csvContent.trim()}
                  onClick={handleCsvDryRun}
                  className="border-border hover:border-border"
                >
                  {csvValidating ? 'Validating...' : 'Validate (Dry-Run)'}
                </Button>
                <Button
                  variant="primary"
                  disabled={
                    csvValidating ||
                    csvImporting ||
                    !csvContent.trim() ||
                    (csvReport && csvReport.validCount === 0)
                  }
                  onClick={handleCsvExecuteImport}
                  className="bg-gradient-to-r from-[#c8102e] to-[#a00c24] hover:from-[#d91436] hover:to-[#b00e28] shadow-[0_4px_16px_rgba(200,16,46,0.4)]"
                >
                  {csvImporting ? 'Importing...' : 'Commit Import'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
