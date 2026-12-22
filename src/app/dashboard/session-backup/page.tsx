'use client'
import { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { downloadCSV, downloadExcel } from '@/lib/reportExport'

function getNextSess(s: string) {
  const m = s.match(/^(\d{4})-(\d{2})$/)
  if (!m) return '2027-28'
  const start = parseInt(m[1], 10) + 1
  return `${start}-${String(start + 1).slice(-2)}`
}

export default function SessionBackupPage() {
  const { token, tenant } = useAuth()
  const [currentSession, setCurrentSession] = useState('2026-27')
  const [backups, setBackups] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [toast, setToast] = useState('')

  const headers = { Authorization: `Bearer ${token}` }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 5000)
  }

  const fetchBackups = async () => {
    if (!token) return
    setLoading(true)
    try {
      const res = await fetch('/api/session-backup', { headers })
      const d = await res.json()
      if (d.success) {
        setCurrentSession(d.currentSession || '2026-27')
        setBackups(d.data || [])
        if (d.autoRolledOver) {
          showToast('🎉 Annual 1st April Session Backup & Class Promotion completed automatically!')
        }
      }
    } catch (err) {
      console.error(err)
    }
    setLoading(false)
  }

  useEffect(() => {
    fetchBackups()
  }, [token])

  const handleAction = async (promoteStudents: boolean) => {
    const nextSess = getNextSess(currentSession)
    if (promoteStudents) {
      const ok = confirm(
        `Are you sure you want to backup Session ${currentSession} (up to 31st March) AND promote all active students to Session ${nextSess}?\n\n` +
        `• Each student will be promoted to the class mentioned on their Marksheet (or next sequential class).\n` +
        `• New class subjects & fees will be mapped automatically.\n` +
        `• Unpaid dues will carry forward as Previous Due Fee.\n` +
        `• A permanent 31st March backup will be saved in Session Backup.`
      )
      if (!ok) return
    }

    setRunning(true)
    try {
      const res = await fetch('/api/session-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ closingSession: currentSession, promoteStudents }),
      })
      const d = await res.json()
      if (d.success) {
        if (d.alreadyRolledOver) {
          showToast(`ℹ️ Session ${currentSession} was already backed up and rolled over.`)
        } else if (promoteStudents) {
          showToast(`🚀 Session ${currentSession} backed up! ${d.promotedCount} promoted, ${d.passedOutCount} passed out → Now in ${nextSess}.`)
        } else {
          showToast(`✅ Session ${currentSession} backup snapshot saved!`)
        }
        fetchBackups()
      } else {
        showToast('❌ ' + (d.error || 'Operation failed'))
      }
    } catch {
      showToast('❌ Network error')
    }
    setRunning(false)
  }

  const downloadBackupCSV = (b: any) => {
    const students: any[] = b.backupData?.students || []
    const hdrs = [
      'Scholar No', 'RFID (UID)', 'Student Name', 'Father Name', 'Mother Name',
      'Class', 'Section', 'Subjects', 'Phone', 'Parent Phone', 'DOB',
      'Admission Date', 'Aadhaar No', 'PEN ID', 'Samagra ID',
      'Total Fee', 'Paid Fee', 'Pending Fee', 'Status', 'Promoted To',
    ]
    const rows = students.map(s => [
      s.scholarNo || '',
      s.rfidUid || '',
      s.fullName || '',
      s.fatherName || '',
      s.motherName || '',
      s.className || '',
      s.sectionName || '',
      Array.isArray(s.subjects) ? s.subjects.join(' | ') : '',
      s.phone || '',
      s.parentPhone || '',
      s.dob ? new Date(s.dob).toLocaleDateString('en-IN') : '',
      s.admissionDate ? new Date(s.admissionDate).toLocaleDateString('en-IN') : '',
      s.aadhaarNo || '',
      s.penId || '',
      s.samagraId || '',
      s.totalFee || 0,
      s.paidFee || 0,
      s.pendingFee || 0,
      s.status || '',
      s.marksheet?.promotedToClass || '',
    ])
    downloadCSV(`Session-Backup-${b.session}.csv`, [
      [`${tenant?.name || 'School'} — Session ${b.session} Backup (Up to 31st March)`],
      ['Total Students', students.length],
      [],
      hdrs,
      ...rows,
    ])
  }

  const downloadBackupExcel = (b: any) => {
    const students: any[] = b.backupData?.students || []
    const hdrs = [
      'Scholar No', 'RFID (UID)', 'Student Name', 'Father Name', 'Class', 'Section',
      'Phone', 'Total Fee', 'Paid Fee', 'Pending Fee', 'Status', 'Promoted To',
    ]
    const rows = students.map(s => [
      s.scholarNo || '', s.rfidUid || '', s.fullName || '', s.fatherName || '',
      s.className || '', s.sectionName || '', s.phone || '',
      s.totalFee || 0, s.paidFee || 0, s.pendingFee || 0,
      s.status || '', s.marksheet?.promotedToClass || '',
    ])
    downloadExcel(`Session-Backup-${b.session}.xls`, [
      {
        title: `${tenant?.name || 'School'} — Session ${b.session} Student Backup`,
        headerLines: [`Cutoff Date: 31st March`, `Total Students: ${students.length}`],
        headers: hdrs,
        rows,
      },
    ])
  }

  const downloadBackupJSON = (b: any) => {
    const blob = new Blob([JSON.stringify(b.backupData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Session-Backup-${b.session}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: toast.startsWith('❌') ? '#7f1d1d' : '#064e3b',
            color: 'white',
            padding: '12px 24px',
            borderRadius: '12px',
            zIndex: 99999,
            fontSize: '13px',
            fontWeight: '700',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          }}
        >
          {toast}
        </div>
      )}

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">💾 Session Backup &amp; Annual Promotion</h1>
          <p className="page-subtitle">
            Automatic 1st April session rollover, 31st March student data backup archive, and class-wise promotion with fee &amp; subject mapping
          </p>
        </div>
        <div style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.35)', padding: '8px 16px', borderRadius: '12px', fontSize: '13px', fontWeight: '800', color: '#10b981' }}>
          Present Session: {currentSession}
        </div>
      </div>

      {/* Control Panel */}
      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          padding: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div style={{ maxWidth: '620px' }}>
          <h2 style={{ fontSize: '16px', fontWeight: '800', margin: '0 0 6px 0' }}>
            Annual Cycle: 31st March Backup → 1st April Promotion ({currentSession} → {getNextSess(currentSession)})
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
            Every year on <strong>1st April</strong>, the system automatically snapshots all student data up to <strong>31st March</strong> and promotes students to the next class mentioned on their Marksheet (mapping new class subjects &amp; fees). You can also run or download a backup anytime below.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={running}
            onClick={() => handleAction(false)}
            className="btn btn-secondary"
          >
            📦 Create {currentSession} Backup Snapshot
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => handleAction(true)}
            className="btn btn-primary"
            style={{ background: 'linear-gradient(135deg, #6366f1, #4f46e5)', fontWeight: '800' }}
          >
            {running ? 'Processing...' : `🚀 Backup & Promote to ${getNextSess(currentSession)}`}
          </button>
        </div>
      </div>

      {/* Backups List */}
      {loading ? (
        <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading session backups...</div>
      ) : backups.length === 0 ? (
        <div style={{ background: 'var(--surface-2)', border: '1px dashed var(--border)', borderRadius: '16px', padding: '44px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: '42px', marginBottom: '10px' }}>💾</div>
          <div style={{ fontSize: '16px', fontWeight: '700' }}>No Session Backups Yet</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '6px' }}>
            Click &quot;Create {currentSession} Backup Snapshot&quot; above or wait for the automatic 1st April rollover.
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '14px' }}>
          {backups.map((b: any) => (
            <div
              key={b.id}
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: '16px',
                padding: '18px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '14px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '18px', fontWeight: '800', color: '#818cf8' }}>Session {b.session}</span>
                  <span className="badge badge-green">Cutoff: {new Date(b.cutoffDate).toLocaleDateString('en-IN')}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                  <span>👥 Total Students: <strong style={{ color: 'var(--text-primary)' }}>{b.totalStudents}</strong></span>
                  <span>🎓 Promoted: <strong style={{ color: '#10b981' }}>{b.promotedCount}</strong></span>
                  <span>🏅 Passed Out: <strong style={{ color: '#f59e0b' }}>{b.passedOutCount}</strong></span>
                  <span>🕒 Saved: {new Date(b.updatedAt).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button onClick={() => downloadBackupCSV(b)} className="btn btn-secondary btn-sm">⬇️ CSV</button>
                <button onClick={() => downloadBackupExcel(b)} className="btn btn-secondary btn-sm">📗 Excel</button>
                <button onClick={() => downloadBackupJSON(b)} className="btn btn-primary btn-sm">📦 JSON</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
