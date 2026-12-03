import React, { useState, useRef, useEffect } from 'react'
import { Download, FileSpreadsheet, FileCode, FileText, ChevronDown } from 'lucide-react'

export default function ExportMenu({
  label = 'Export',
  type = 'rankings',
  params = {},
  onExport,
  className = '',
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelectFormat = (format) => {
    setIsOpen(false)
    if (onExport) {
      onExport(format)
      return
    }

    const queryParams = new URLSearchParams()
    queryParams.set('type', type)
    queryParams.set('format', format)
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'all') {
        queryParams.set(k, String(v))
      }
    })

    const apiBase = (
      import.meta.env?.VITE_API_URL ||
      import.meta.env?.VITE_API_BASE_URL ||
      '/api'
    )
      .replace(/\/+$/, '')
      .replace(/\/api(\/v1)?$/, '')
    window.open(`${apiBase}/api/v1/export?${queryParams.toString()}`, '_blank')
  }

  return (
    <div className={`relative inline-block text-left ${className}`} ref={menuRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[8px] bg-transparent hover:bg-surface-2 border border-border text-text font-semibold text-xs whitespace-nowrap transition-all shadow-sm cursor-pointer disabled:opacity-50 select-none group"
      >
        <Download className="w-3.5 h-3.5 text-text-muted group-hover:text-accent transition-colors" />
        <span>{label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-text-muted group-hover:text-accent transition-transform duration-200 ${isOpen ? 'rotate-180' : ''
            }`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-52 rounded-[10px] bg-surface border border-border shadow-2xl backdrop-blur-xl z-50 py-1.5 animate-in fade-in zoom-in-95 duration-150">
          <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-text-muted border-b border-border">
            Export Dataset Format
          </div>

          <button
            type="button"
            onClick={() => handleSelectFormat('csv')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text hover:bg-surface-2 hover:text-accent transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <div>
              <div className="font-semibold text-text">CSV Spreadsheet</div>
              <div className="text-[10px] text-text-muted">Comma-separated (.csv)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFormat('xlsx')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text hover:bg-surface-2 hover:text-accent transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-blue-400" />
            <div>
              <div className="font-semibold text-text">Excel Workbook</div>
              <div className="text-[10px] text-text-muted">Microsoft Excel (.xlsx)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFormat('json')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text hover:bg-surface-2 hover:text-accent transition-colors cursor-pointer"
          >
            <FileCode className="w-4 h-4 text-amber-400" />
            <div>
              <div className="font-semibold text-text">JSON Data Dump</div>
              <div className="text-[10px] text-text-muted">Structured JSON (.json)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFormat('pdf')}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text hover:bg-surface-2 hover:text-accent transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-rose-400" />
            <div>
              <div className="font-semibold text-text">PDF Document</div>
              <div className="text-[10px] text-text-muted">Printable Report (.pdf)</div>
            </div>
          </button>
        </div>
      )}
    </div>
  )
}
