'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { openMarksheetPrintWindow } from '@/lib/marksheetUtils'

export default function ParentMarksheetsPage() {
  const { token } = useAuth()
  const [marksheets, setMarksheets] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) return
    fetch('/api/my-marksheets', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        if (d.success) setMarksheets(d.data || [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [token])

  if (loading) {
    return (
      <div style={{ color: 'white', textAlign: 'center', padding: '40px' }}>
        <p style={{ color: '#94a3b8', fontSize: '14px' }}>Loading marksheets...</p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'linear-gradient(135deg, #1e293b, #0f172a)', padding: '16px', borderRadius: '14px', border: '1px solid #334155' }}>
        <Link href="/portal/parent" style={{ color: '#94a3b8', textDecoration: 'none', fontSize: '20px' }}>←</Link>
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: 'bold', color: 'white', margin: 0 }}>📜 Report Cards &amp; Marksheets</h2>
          <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0 0' }}>
            {marksheets.length} published marksheet{marksheets.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {marksheets.length === 0 ? (
        <div style={{ background: '#1e293b', padding: '40px 20px', borderRadius: '16px', textAlign: 'center', border: '1px dashed #334155' }}>
          <div style={{ fontSize: '48px', marginBottom: '12px' }}>📜</div>
          <div style={{ color: '#94a3b8', fontSize: '14px' }}>No marksheets published yet.</div>
          <div style={{ color: '#64748b', fontSize: '12px', marginTop: '6px' }}>
            Marksheets will appear here once released by the school on the scheduled date.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {marksheets.map((ms: any) => {
            const sum = ms.summaryData || {}
            const annual = sum.annual
            const hy = sum.halfYearly
            const q = sum.quarterly
            const activeTerm = (annual?.totalMax > 0 && annual) || (hy?.totalMax > 0 && hy) || (q?.totalMax > 0 && q)
            return (
              <div
                key={ms.id}
                style={{
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '16px',
                  padding: '18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: '800', color: 'white' }}>{ms.student?.fullName}</div>
                    <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                      {ms.course?.name}{ms.student?.batch?.name ? ` · ${ms.student.batch.name}` : ''} &nbsp;|&nbsp; Roll No: <strong style={{ color: '#fbbf24' }}>{ms.rollNo || '—'}</strong> &nbsp;|&nbsp; Session {ms.session}
                    </div>
                  </div>
                  <span style={{ fontSize: '11px', fontWeight: '700', color: '#10b981', background: 'rgba(16,185,129,0.15)', padding: '4px 10px', borderRadius: '20px' }}>
                    {activeTerm ? `${activeTerm.result} · ${activeTerm.percentage}% (${activeTerm.grade})` : 'Published'}
                  </span>
                </div>

                {/* Term Breakdown */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                  {[
                    { label: 'Quarterly', data: q },
                    { label: 'Half Yearly', data: hy },
                    { label: 'Annual', data: annual },
                  ].map(t => (
                    <div key={t.label} style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '10px', padding: '10px 12px' }}>
                      <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '700' }}>{t.label}</div>
                      {t.data && t.data.totalMax > 0 ? (
                        <div style={{ marginTop: '4px', fontSize: '13px', fontWeight: '800', color: 'white' }}>
                          {t.data.percentage}% · Grade {t.data.grade}
                          <div style={{ fontSize: '11px', color: '#10b981', fontWeight: '600' }}>
                            {t.data.totalObtained}/{t.data.totalMax} ({t.data.division})
                          </div>
                        </div>
                      ) : (
                        <div style={{ marginTop: '4px', fontSize: '12px', color: '#64748b' }}>—</div>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  onClick={() =>
                    openMarksheetPrintWindow({
                      tenant: ms.tenant,
                      student: ms.student,
                      courseName: ms.course?.name || '',
                      batchName: ms.student?.batch?.name || 'A',
                      session: ms.session,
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
                  style={{
                    background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                    color: 'white',
                    padding: '12px',
                    borderRadius: '12px',
                    border: 'none',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    fontSize: '14px',
                  }}
                >
                  <span>📥</span> Download / Print Marksheet PDF
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
