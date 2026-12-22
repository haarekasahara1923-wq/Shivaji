'use client'
import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import {
  AcademicSubjectMark,
  CoScholasticGradeRow,
  MarksheetTemplateGroup,
  getMarksheetTemplateGroup,
  getDefaultAcademicSubjects,
  getDefaultCoScholasticSubjects,
  getNextPromotedClass,
  computeMarksheetSummary,
  getRowTotalAndGrade,
  inferDefaultRollNo,
  formatShortDob,
  openMarksheetPrintWindow,
  downloadMarksheetDOCX,
} from '@/lib/marksheetUtils'

const GRADE_OPTIONS = ['', 'A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E']

const TEMPLATE_BADGES: Record<MarksheetTemplateGroup, { label: string; color: string; bg: string }> = {
  PRE_PRIMARY: { label: 'Pre-Primary Template (Nursery / LKG / UKG — Written 75 + Oral 25)', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
  PRIMARY: { label: 'Primary Template (Class 1st – 5th — Max 100 + Grade)', color: '#10b981', bg: 'rgba(16,185,129,0.15)' },
  MIDDLE: { label: 'Middle Template (Class 6th – 8th — Max 100 + Grade)', color: '#6366f1', bg: 'rgba(99,102,241,0.15)' },
}

export default function MarksheetsPage() {
  const { token, tenant } = useAuth()
  const [courses, setCourses] = useState<any[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [session, setSession] = useState('2026-27')
  const [students, setStudents] = useState<any[]>([])
  const [marksheets, setMarksheets] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState('')

  // Publish scheduling
  const [publishDate, setPublishDate] = useState(() => new Date().toLocaleDateString('en-CA'))
  const [selectedMsIds, setSelectedMsIds] = useState<string[]>([])
  const [publishing, setPublishing] = useState(false)

  // Active editor modal state
  const [editingStudent, setEditingStudent] = useState<any | null>(null)
  const [rollNo, setRollNo] = useState('')
  const [academicMarks, setAcademicMarks] = useState<AcademicSubjectMark[]>([])
  const [coScholasticGrades, setCoScholasticGrades] = useState<CoScholasticGradeRow[]>([])
  const [ranks, setRanks] = useState({ q: '', hy: '', a: '' })
  const [customRemarks, setCustomRemarks] = useState({ q: '', hy: '', a: '' })
  const [promotedToClass, setPromotedToClass] = useState('')
  const [reopenDate, setReopenDate] = useState('1st April')
  const [marksheetDate, setMarksheetDate] = useState(() => new Date().toLocaleDateString('en-CA'))
  const [saving, setSaving] = useState(false)

  const headers = { Authorization: `Bearer ${token}` }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 4000)
  }

  useEffect(() => {
    if (!token) return
    fetch('/api/courses', { headers })
      .then(r => r.json())
      .then(d => {
        if (d.success) setCourses(d.data || [])
      })
      .catch(console.error)
  }, [token])

  const loadClassData = async (courseId: string, sess: string) => {
    if (!token || !courseId) {
      setStudents([])
      setMarksheets([])
      return
    }
    setLoading(true)
    try {
      const [stuRes, msRes] = await Promise.all([
        fetch(`/api/students?courseId=${courseId}&status=ACTIVE`, { headers }).then(r => r.json()),
        fetch(`/api/marksheets?courseId=${courseId}&session=${encodeURIComponent(sess)}`, { headers }).then(r => r.json()),
      ])
      if (stuRes.success) {
        const activeList = (stuRes.data || [])
          .filter((s: any) => !s.tcGenerated && s.status === 'ACTIVE')
          .sort((a: any, b: any) => (a.fullName || '').localeCompare(b.fullName || ''))
        setStudents(activeList)
      }
      if (msRes.success) {
        const list = msRes.data || []
        setMarksheets(list)
        setSelectedMsIds(list.map((m: any) => m.id))
      }
    } catch (err) {
      console.error(err)
    }
    setLoading(false)
  }

  useEffect(() => {
    if (selectedCourseId) {
      loadClassData(selectedCourseId, session)
    }
  }, [selectedCourseId, session])

  const selectedCourse = useMemo(
    () => courses.find(c => c.id === selectedCourseId),
    [courses, selectedCourseId]
  )

  const templateGroup: MarksheetTemplateGroup = useMemo(
    () => getMarksheetTemplateGroup(selectedCourse?.name || ''),
    [selectedCourse]
  )

  const marksheetByStudent = useMemo(() => {
    const map: Record<string, any> = {}
    for (const m of marksheets) map[m.studentId] = m
    return map
  }, [marksheets])

  const filteredStudents = useMemo(() => {
    if (!search.trim()) return students
    const q = search.toLowerCase()
    return students.filter(
      s =>
        s.fullName?.toLowerCase().includes(q) ||
        s.scholarNo?.toLowerCase().includes(q) ||
        s.fatherName?.toLowerCase().includes(q)
    )
  }, [students, search])

  const openEditorForStudent = (stu: any, idxInClass: number) => {
    const existing = marksheetByStudent[stu.id]
    const className = selectedCourse?.name || ''
    const group = getMarksheetTemplateGroup(className)

    setEditingStudent(stu)
    setRollNo(existing?.rollNo || inferDefaultRollNo(className, idxInClass))

    if (existing && Array.isArray(existing.academicMarks) && existing.academicMarks.length > 0) {
      setAcademicMarks(existing.academicMarks)
    } else {
      const subjects = getDefaultAcademicSubjects(className, selectedCourse?.subjects)
      setAcademicMarks(
        subjects.map(sub =>
          group === 'PRE_PRIMARY'
            ? { subject: sub, qWritten: '', qOral: '', hyWritten: '', hyOral: '', aWritten: '', aOral: '' }
            : { subject: sub, qMax: 100, qObtained: '', hyMax: 100, hyObtained: '', aMax: 100, aObtained: '' }
        )
      )
    }

    if (existing && Array.isArray(existing.coScholasticGrades) && existing.coScholasticGrades.length > 0) {
      setCoScholasticGrades(existing.coScholasticGrades)
    } else {
      setCoScholasticGrades(
        getDefaultCoScholasticSubjects(group).map(sub => ({
          subject: sub,
          qGrade: '',
          hyGrade: '',
          aGrade: '',
        }))
      )
    }

    const sum = existing?.summaryData
    setRanks({
      q: sum?.quarterly?.rank || '',
      hy: sum?.halfYearly?.rank || '',
      a: sum?.annual?.rank || '',
    })
    setCustomRemarks({
      q: sum?.quarterly?.remarks || '',
      hy: sum?.halfYearly?.remarks || '',
      a: sum?.annual?.remarks || '',
    })
    setPromotedToClass(existing?.promotedToClass ?? getNextPromotedClass(className))
    setReopenDate(existing?.reopenDate || '1st April')
    setMarksheetDate(existing?.marksheetDate || new Date().toLocaleDateString('en-CA'))
  }

  const liveSummary = useMemo(
    () => computeMarksheetSummary(templateGroup, academicMarks, ranks, customRemarks),
    [templateGroup, academicMarks, ranks, customRemarks]
  )

  const updateAcademicField = (idx: number, key: keyof AcademicSubjectMark, rawVal: string) => {
    setAcademicMarks(prev => {
      const next = [...prev]
      if (key === 'subject') {
        next[idx] = { ...next[idx], subject: rawVal }
      } else {
        const val = rawVal === '' ? '' : Math.max(0, Number(rawVal))
        next[idx] = { ...next[idx], [key]: val }
      }
      return next
    })
  }

  const updateCoGrade = (idx: number, key: 'qGrade' | 'hyGrade' | 'aGrade', val: string) => {
    setCoScholasticGrades(prev => {
      const next = [...prev]
      next[idx] = { ...next[idx], [key]: val }
      return next
    })
  }

  const addSubjectRow = () => {
    setAcademicMarks(prev => [
      ...prev,
      templateGroup === 'PRE_PRIMARY'
        ? { subject: '', qWritten: '', qOral: '', hyWritten: '', hyOral: '', aWritten: '', aOral: '' }
        : { subject: '', qMax: 100, qObtained: '', hyMax: 100, hyObtained: '', aMax: 100, aObtained: '' },
    ])
  }

  const removeSubjectRow = (idx: number) => {
    setAcademicMarks(prev => prev.filter((_, i) => i !== idx))
  }

  const buildPrintPayload = () => ({
    tenant,
    student: editingStudent,
    courseName: selectedCourse?.name || '',
    batchName: editingStudent?.batchName || editingStudent?.batch?.name || 'A',
    session,
    templateGroup,
    rollNo,
    academicMarks,
    coScholasticGrades,
    summary: liveSummary,
    promotedToClass,
    reopenDate,
    marksheetDate,
  })

  const handleSaveMarksheet = async () => {
    if (!editingStudent || !selectedCourseId) return
    setSaving(true)
    try {
      const res = await fetch('/api/marksheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          studentId: editingStudent.id,
          courseId: selectedCourseId,
          batchId: editingStudent.batchId || null,
          session,
          templateGroup,
          rollNo,
          marksheetDate,
          academicMarks: academicMarks.filter(m => m.subject.trim() !== ''),
          coScholasticGrades,
          summaryData: liveSummary,
          promotedToClass,
          reopenDate,
        }),
      })
      const d = await res.json()
      if (d.success) {
        showToast(`✅ Marksheet saved for ${editingStudent.fullName}!`)
        loadClassData(selectedCourseId, session)
      } else {
        showToast('❌ ' + (d.error || 'Failed to save marksheet'))
      }
    } catch {
      showToast('❌ Network error while saving')
    }
    setSaving(false)
  }

  const handlePublishAction = async (action: 'publish' | 'unpublish', ids: string[]) => {
    if (ids.length === 0) {
      showToast('⚠️ No saved marksheets selected')
      return
    }
    setPublishing(true)
    try {
      const res = await fetch('/api/marksheets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action, marksheetIds: ids, publishDate }),
      })
      const d = await res.json()
      if (d.success) {
        showToast(
          action === 'publish'
            ? `🚀 ${ids.length} Marksheet(s) scheduled/published to Parent Portal for ${publishDate}!`
            : `⏸️ ${ids.length} Marksheet(s) unpublished.`
        )
        loadClassData(selectedCourseId, session)
      } else {
        showToast('❌ ' + (d.error || 'Failed to update'))
      }
    } catch {
      showToast('❌ Network error')
    }
    setPublishing(false)
  }

  const toggleMsSelect = (msId: string) => {
    setSelectedMsIds(prev => (prev.includes(msId) ? prev.filter(id => id !== msId) : [...prev, msId]))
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
            background: toast.startsWith('✅') || toast.startsWith('🚀') ? '#064e3b' : toast.startsWith('⚠️') ? '#78350f' : '#7f1d1d',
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

      {/* Header */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">📜 Marksheets & Report Cards</h1>
          <p className="page-subtitle">
            Class-wise templates (Pre-Primary, Primary, Middle) with auto calculation, PDF &amp; DOCX download, and Parent Portal publishing
          </p>
        </div>
      </div>

      {/* Class & Session Selector */}
      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          padding: '18px 20px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '14px',
          alignItems: 'end',
        }}
      >
        <div>
          <label className="label">Select Class *</label>
          <select
            className="input"
            value={selectedCourseId}
            onChange={e => setSelectedCourseId(e.target.value)}
          >
            <option value="">-- Choose Class --</option>
            {courses.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="label">Academic Session</label>
          <select className="input" value={session} onChange={e => setSession(e.target.value)}>
            <option value="2026-27">2026-27 (Present)</option>
            <option value="2027-28">2027-28</option>
            <option value="2025-26">2025-26</option>
          </select>
        </div>

        <div>
          <label className="label">Parent Portal Publish Date</label>
          <input
            type="date"
            className="input"
            value={publishDate}
            onChange={e => setPublishDate(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Search Student</label>
          <input
            className="input"
            placeholder="🔍 Name, Scholar No..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Selected Class Info + Bulk Publish Bar */}
      {selectedCourse && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            borderRadius: '14px',
            padding: '12px 16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '12px',
                fontWeight: '800',
                color: TEMPLATE_BADGES[templateGroup].color,
                background: TEMPLATE_BADGES[templateGroup].bg,
                padding: '5px 12px',
                borderRadius: '20px',
              }}
            >
              {TEMPLATE_BADGES[templateGroup].label}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>
              Saved: {marksheets.length} / {students.length} Students
            </span>
          </div>

          {marksheets.length > 0 && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={publishing || selectedMsIds.length === 0}
                onClick={() => handlePublishAction('publish', selectedMsIds)}
                className="btn btn-primary btn-sm"
                style={{ background: 'linear-gradient(135deg, #10b981, #059669)', fontWeight: '800' }}
              >
                🚀 Send to Parent Portal ({selectedMsIds.length})
              </button>
              <button
                type="button"
                disabled={publishing || selectedMsIds.length === 0}
                onClick={() => handlePublishAction('unpublish', selectedMsIds)}
                className="btn btn-secondary btn-sm"
              >
                ⏸️ Hold / Unpublish
              </button>
            </div>
          )}
        </div>
      )}

      {/* Students List */}
      {!selectedCourseId ? (
        <div style={{ background: 'var(--surface-2)', border: '1px dashed var(--border)', borderRadius: '16px', padding: '48px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: '42px', marginBottom: '10px' }}>📜</div>
          <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)' }}>Select a Class to Generate Marksheets</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '6px' }}>
            Pre-Primary (Nursery, LKG, UKG), Primary (1st–5th), and Middle (6th–8th) templates map automatically.
          </div>
        </div>
      ) : loading ? (
        <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading class students...</div>
      ) : filteredStudents.length === 0 ? (
        <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>No active students found in {selectedCourse?.name}.</div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>✓</th>
                  <th>Scholar No.</th>
                  <th>Student Name</th>
                  <th>Father&apos;s Name</th>
                  <th>Annual % / Grade</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((stu, idx) => {
                  const ms = marksheetByStudent[stu.id]
                  const annual = ms?.summaryData?.annual
                  return (
                    <tr key={stu.id}>
                      <td>
                        {ms ? (
                          <input
                            type="checkbox"
                            checked={selectedMsIds.includes(ms.id)}
                            onChange={() => toggleMsSelect(ms.id)}
                            style={{ width: '16px', height: '16px', accentColor: '#10b981', cursor: 'pointer' }}
                          />
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ fontFamily: 'monospace', fontWeight: '700', color: '#818cf8' }}>{stu.scholarNo || '—'}</td>
                      <td style={{ fontWeight: '700' }}>{stu.fullName}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{stu.fatherName || '—'}</td>
                      <td>
                        {annual && annual.totalMax > 0 ? (
                          <span style={{ fontWeight: '700', color: '#10b981' }}>
                            {annual.percentage}% ({annual.grade})
                          </span>
                        ) : ms ? (
                          <span style={{ fontSize: '12px', color: '#f59e0b' }}>Partial Saved</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>Not filled</span>
                        )}
                      </td>
                      <td>
                        {ms?.isPublished ? (
                          <span className="badge badge-green">
                            Published {ms.publishDate ? `(${new Date(ms.publishDate).toLocaleDateString('en-IN')})` : ''}
                          </span>
                        ) : ms ? (
                          <span className="badge badge-yellow">Saved Draft</span>
                        ) : (
                          <span className="badge badge-gray">Pending</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            onClick={() => openEditorForStudent(stu, idx)}
                            className="btn btn-primary btn-sm"
                          >
                            {ms ? '✏️ Edit Marksheet' : '➕ Fill Marksheet'}
                          </button>
                          {ms && (
                            <>
                              <button
                                onClick={() =>
                                  openMarksheetPrintWindow({
                                    tenant,
                                    student: stu,
                                    courseName: selectedCourse?.name || '',
                                    batchName: stu.batchName || stu.batch?.name || 'A',
                                    session,
                                    templateGroup: ms.templateGroup,
                                    rollNo: ms.rollNo || '',
                                    academicMarks: ms.academicMarks || [],
                                    coScholasticGrades: ms.coScholasticGrades || [],
                                    summary: ms.summaryData,
                                    promotedToClass: ms.promotedToClass || '',
                                    reopenDate: ms.reopenDate || '',
                                    marksheetDate: ms.marksheetDate || '',
                                  })
                                }
                                className="btn btn-secondary btn-sm"
                                title="Download / Print PDF"
                              >
                                🖨️ PDF
                              </button>
                              <button
                                onClick={() =>
                                  downloadMarksheetDOCX({
                                    tenant,
                                    student: stu,
                                    courseName: selectedCourse?.name || '',
                                    batchName: stu.batchName || stu.batch?.name || 'A',
                                    session,
                                    templateGroup: ms.templateGroup,
                                    rollNo: ms.rollNo || '',
                                    academicMarks: ms.academicMarks || [],
                                    coScholasticGrades: ms.coScholasticGrades || [],
                                    summary: ms.summaryData,
                                    promotedToClass: ms.promotedToClass || '',
                                    reopenDate: ms.reopenDate || '',
                                    marksheetDate: ms.marksheetDate || '',
                                  })
                                }
                                className="btn btn-secondary btn-sm"
                                title="Download Word DOCX"
                              >
                                📄 DOCX
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══ MARKSHEET EDITOR MODAL ═══ */}
      {editingStudent && (
        <div className="modal-overlay" onClick={() => setEditingStudent(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: '1080px', width: '96vw', maxHeight: '94vh', display: 'flex', flexDirection: 'column' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Top Bar */}
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: '800', margin: 0 }}>
                  📜 {editingStudent.fullName} — {selectedCourse?.name} ({session})
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {TEMPLATE_BADGES[templateGroup].label}
                </p>
              </div>
              <button className="close-btn" onClick={() => setEditingStudent(null)}>✕</button>
            </div>

            <div style={{ padding: '16px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* School Branding + Student Info Header */}
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {tenant?.logo && <img src={tenant.logo} alt="Logo" style={{ width: '44px', height: '44px', objectFit: 'contain', borderRadius: '8px' }} />}
                    <div>
                      <div style={{ fontWeight: '800', fontSize: '15px', color: '#f87171' }}>{tenant?.name || 'School'}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{tenant?.address}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <div>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>Roll No.</label>
                      <input className="input" value={rollNo} onChange={e => setRollNo(e.target.value)} style={{ width: '100px', padding: '6px 10px' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>Adm / Scholar No</label>
                      <div style={{ fontWeight: '700', fontSize: '13px', padding: '6px 8px' }}>{editingStudent.scholarNo || '—'}</div>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '12px' }}>
                  <div><span style={{ color: 'var(--text-muted)' }}>Father:</span> <strong>{editingStudent.fatherName || '—'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Mother:</span> <strong>{editingStudent.motherName || '—'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>DOB:</span> <strong>{formatShortDob(editingStudent.dob)}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Medium:</span> <strong>{editingStudent.medium || 'English'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Samagra ID:</span> <strong>{editingStudent.samagraId || '—'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Gender:</span> <strong>{editingStudent.gender}</strong></div>
                </div>
              </div>

              {/* Academic Marks Entry Table */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: '800', margin: 0 }}>📚 Subject-wise Marks (Quarterly, Half Yearly, Annual)</h3>
                  <button type="button" onClick={addSubjectRow} className="btn btn-secondary btn-sm">+ Add Subject</button>
                </div>

                <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: '10px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: 'var(--surface-2)' }}>
                        <th rowSpan={2} style={{ padding: '8px', textAlign: 'left', minWidth: '140px' }}>Subject</th>
                        <th colSpan={3} style={{ padding: '6px', textAlign: 'center', borderLeft: '1px solid var(--border)', color: '#f59e0b' }}>Quarterly Exam</th>
                        <th colSpan={3} style={{ padding: '6px', textAlign: 'center', borderLeft: '1px solid var(--border)', color: '#38bdf8' }}>Half Yearly Exam</th>
                        <th colSpan={3} style={{ padding: '6px', textAlign: 'center', borderLeft: '1px solid var(--border)', color: '#10b981' }}>Annual Exam</th>
                        <th rowSpan={2} style={{ width: '36px' }}></th>
                      </tr>
                      <tr style={{ background: 'var(--surface-2)', fontSize: '10px', color: 'var(--text-muted)' }}>
                        {templateGroup === 'PRE_PRIMARY' ? (
                          <>
                            <th style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>Written (75)</th>
                            <th style={{ padding: '4px' }}>Oral (25)</th>
                            <th style={{ padding: '4px' }}>Total</th>
                            <th style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>Written (75)</th>
                            <th style={{ padding: '4px' }}>Oral (25)</th>
                            <th style={{ padding: '4px' }}>Total</th>
                            <th style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>Written (75)</th>
                            <th style={{ padding: '4px' }}>Oral (25)</th>
                            <th style={{ padding: '4px' }}>Total</th>
                          </>
                        ) : (
                          <>
                            <th style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>Max</th>
                            <th style={{ padding: '4px' }}>Obtained</th>
                            <th style={{ padding: '4px' }}>Grade</th>
                            <th style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>Max</th>
                            <th style={{ padding: '4px' }}>Obtained</th>
                            <th style={{ padding: '4px' }}>Grade</th>
                            <th style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>Max</th>
                            <th style={{ padding: '4px' }}>Obtained</th>
                            <th style={{ padding: '4px' }}>Grade</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {academicMarks.map((row, idx) => {
                        const q = getRowTotalAndGrade(templateGroup, row, 'q')
                        const hy = getRowTotalAndGrade(templateGroup, row, 'hy')
                        const a = getRowTotalAndGrade(templateGroup, row, 'a')
                        return (
                          <tr key={idx} style={{ borderTop: '1px solid var(--border)' }}>
                            <td style={{ padding: '6px' }}>
                              <input
                                className="input"
                                value={row.subject}
                                onChange={e => updateAcademicField(idx, 'subject', e.target.value)}
                                style={{ padding: '6px 8px', fontSize: '12px', fontWeight: '700' }}
                              />
                            </td>

                            {templateGroup === 'PRE_PRIMARY' ? (
                              <>
                                <td style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>
                                  <input type="number" max={75} min={0} className="input" value={row.qWritten ?? ''} onChange={e => updateAcademicField(idx, 'qWritten', e.target.value)} style={{ width: '62px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ padding: '4px' }}>
                                  <input type="number" max={25} min={0} className="input" value={row.qOral ?? ''} onChange={e => updateAcademicField(idx, 'qOral', e.target.value)} style={{ width: '56px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: '800', color: '#f59e0b' }}>{q.hasValue ? q.obtained : '—'}</td>

                                <td style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>
                                  <input type="number" max={75} min={0} className="input" value={row.hyWritten ?? ''} onChange={e => updateAcademicField(idx, 'hyWritten', e.target.value)} style={{ width: '62px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ padding: '4px' }}>
                                  <input type="number" max={25} min={0} className="input" value={row.hyOral ?? ''} onChange={e => updateAcademicField(idx, 'hyOral', e.target.value)} style={{ width: '56px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: '800', color: '#38bdf8' }}>{hy.hasValue ? hy.obtained : '—'}</td>

                                <td style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>
                                  <input type="number" max={75} min={0} className="input" value={row.aWritten ?? ''} onChange={e => updateAcademicField(idx, 'aWritten', e.target.value)} style={{ width: '62px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ padding: '4px' }}>
                                  <input type="number" max={25} min={0} className="input" value={row.aOral ?? ''} onChange={e => updateAcademicField(idx, 'aOral', e.target.value)} style={{ width: '56px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: '800', color: '#10b981' }}>{a.hasValue ? a.obtained : '—'}</td>
                              </>
                            ) : (
                              <>
                                <td style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>
                                  <input type="number" min={1} className="input" value={row.qMax ?? 100} onChange={e => updateAcademicField(idx, 'qMax', e.target.value)} style={{ width: '56px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ padding: '4px' }}>
                                  <input type="number" min={0} className="input" value={row.qObtained ?? ''} onChange={e => updateAcademicField(idx, 'qObtained', e.target.value)} style={{ width: '62px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: '800', color: '#f59e0b' }}>{q.grade || '—'}</td>

                                <td style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>
                                  <input type="number" min={1} className="input" value={row.hyMax ?? 100} onChange={e => updateAcademicField(idx, 'hyMax', e.target.value)} style={{ width: '56px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ padding: '4px' }}>
                                  <input type="number" min={0} className="input" value={row.hyObtained ?? ''} onChange={e => updateAcademicField(idx, 'hyObtained', e.target.value)} style={{ width: '62px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: '800', color: '#38bdf8' }}>{hy.grade || '—'}</td>

                                <td style={{ padding: '4px', borderLeft: '1px solid var(--border)' }}>
                                  <input type="number" min={1} className="input" value={row.aMax ?? 100} onChange={e => updateAcademicField(idx, 'aMax', e.target.value)} style={{ width: '56px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ padding: '4px' }}>
                                  <input type="number" min={0} className="input" value={row.aObtained ?? ''} onChange={e => updateAcademicField(idx, 'aObtained', e.target.value)} style={{ width: '62px', padding: '5px', textAlign: 'center' }} />
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: '800', color: '#10b981' }}>{a.grade || '—'}</td>
                              </>
                            )}
                            <td style={{ textAlign: 'center' }}>
                              <button type="button" onClick={() => removeSubjectRow(idx)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>✕</button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Co-Scholastic Grades */}
              <div>
                <h3 style={{ fontSize: '14px', fontWeight: '800', marginBottom: '8px' }}>🎨 Co-Scholastic / Activity Grades</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  {coScholasticGrades.map((c, idx) => (
                    <div key={c.subject} style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px' }}>
                      <div style={{ fontWeight: '800', fontSize: '12px', marginBottom: '6px' }}>{c.subject}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
                        {(['qGrade', 'hyGrade', 'aGrade'] as const).map((gKey, gi) => (
                          <div key={gKey}>
                            <label style={{ fontSize: '9px', color: 'var(--text-muted)', display: 'block' }}>
                              {gi === 0 ? 'Quarterly' : gi === 1 ? 'Half Yr' : 'Annual'}
                            </label>
                            <select
                              className="input"
                              value={c[gKey]}
                              onChange={e => updateCoGrade(idx, gKey, e.target.value)}
                              style={{ padding: '4px', fontSize: '12px' }}
                            >
                              {GRADE_OPTIONS.map(opt => (
                                <option key={opt} value={opt}>{opt || '—'}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Auto-Calculated Result Summary + Editable Rank/Remarks */}
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', marginBottom: '10px' }}>📊 Auto-Calculated Result Summary</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                  {(
                    [
                      { key: 'quarterly', title: 'Quarterly Result', rKey: 'q' },
                      { key: 'halfYearly', title: 'Half Yearly Result', rKey: 'hy' },
                      { key: 'annual', title: 'Annual Result', rKey: 'a' },
                    ] as const
                  ).map(t => {
                    const s = liveSummary[t.key]
                    return (
                      <div key={t.key} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', padding: '12px', fontSize: '12px' }}>
                        <div style={{ fontWeight: '800', marginBottom: '8px', color: '#818cf8' }}>{t.title}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', marginBottom: '8px' }}>
                          <div>Total: <strong>{s.totalMax > 0 ? `${s.totalObtained}/${s.totalMax}` : '—'}</strong></div>
                          <div>Result: <strong style={{ color: s.result === 'Pass' ? '#10b981' : '#ef4444' }}>{s.result}</strong></div>
                          <div>%: <strong>{s.totalMax > 0 ? `${s.percentage}%` : '—'}</strong></div>
                          <div>Division: <strong>{s.division}</strong></div>
                          <div>Grade: <strong>{s.grade}</strong></div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <input
                            className="input"
                            placeholder="Rank (e.g. 1st)"
                            value={ranks[t.rKey]}
                            onChange={e => setRanks(prev => ({ ...prev, [t.rKey]: e.target.value }))}
                            style={{ padding: '6px 8px', fontSize: '12px' }}
                          />
                          <input
                            className="input"
                            placeholder={`Remarks (auto: ${s.remarks || '—'})`}
                            value={customRemarks[t.rKey]}
                            onChange={e => setCustomRemarks(prev => ({ ...prev, [t.rKey]: e.target.value }))}
                            style={{ padding: '6px 8px', fontSize: '12px' }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginTop: '12px' }}>
                  <div>
                    <label className="label">Date of Marksheet (Manual)</label>
                    <input type="date" className="input" value={marksheetDate} onChange={e => setMarksheetDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="label">Promoted to Class</label>
                    <input className="input" value={promotedToClass} onChange={e => setPromotedToClass(e.target.value)} placeholder="e.g. 3rd" />
                  </div>
                  <div>
                    <label className="label">School Will Reopen On</label>
                    <input className="input" value={reopenDate} onChange={e => setReopenDate(e.target.value)} placeholder="e.g. 1st April" />
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end', paddingTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => openMarksheetPrintWindow(buildPrintPayload())}
                  className="btn btn-secondary"
                >
                  🖨️ Download / Print PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadMarksheetDOCX(buildPrintPayload())}
                  className="btn btn-secondary"
                >
                  📄 Download DOCX
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveMarksheet}
                  className="btn btn-primary"
                  style={{ background: 'linear-gradient(135deg, #10b981, #059669)', fontWeight: '800' }}
                >
                  {saving ? 'Saving...' : '💾 Save Marksheet'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
