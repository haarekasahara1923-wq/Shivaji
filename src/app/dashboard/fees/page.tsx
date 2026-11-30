'use client'
import { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrency, formatDate } from '@/lib/utils'
import { downloadCSV, generateAndPrintPDF } from '@/lib/reportExport'
import { openReceiptsPrintWindow, PrintableReceiptItem, convertAmountToWords as convertToWords } from '@/lib/feeReceiptUtils'

interface Student {
    id: string
    fullName: string
    phone: string
    parentPhone: string
    courseName: string
    totalFee: number
    paidFee: number
    previousDueFee?: number
    status: string
    fatherName?: string
    studentId?: string
    scholarNo?: string
    address?: string
}

interface DepositModal {
    open: boolean
    fee: any | null
    amount: string
    date: string
    paymentMode: string
    processing: boolean
}

// ─── PDF Receipt Generator (Upper: Office Copy, Lower: Parent Copy) ───────────
function generateReceiptPDF(opts: {
    receipt: any
    student: Student
    tenant: any
    installmentLabel: string
    win?: Window | null
}) {
    const { receipt, student, tenant, installmentLabel, win } = opts
    openReceiptsPrintWindow([{ receipt, student, installmentLabel }], tenant, win)
}

// ─── Main Page Component ──────────────────────────────────────────────────────
export default function FeesPage() {
    const { token, tenant } = useAuth()
    const [students, setStudents] = useState<Student[]>([])
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState('outstanding')
    const [searchQuery, setSearchQuery] = useState('')
    const [toast, setToast] = useState('')

    // Installments Modal State
    const [selectedStudentForFees, setSelectedStudentForFees] = useState<Student | null>(null)
    const [studentFees, setStudentFees] = useState<any[]>([])
    const [feesLoading, setFeesLoading] = useState(false)
    const [paymentMode, setPaymentMode] = useState('CASH')

    // Bulk Till-Date Receipts Modal
    const todayStr = new Date().toLocaleDateString('en-CA') // YYYY-MM-DD
    const [bulkModalOpen, setBulkModalOpen] = useState(false)
    const [bulkFromDate, setBulkFromDate] = useState('')
    const [bulkTillDate, setBulkTillDate] = useState(todayStr)
    const [bulkReceipts, setBulkReceipts] = useState<any[]>([])
    const [bulkLoading, setBulkLoading] = useState(false)

    const fetchBulkReceipts = async (fromDate: string, tillDate: string) => {
        if (!token) return
        setBulkLoading(true)
        try {
            const params = new URLSearchParams({ order: 'asc' })
            if (fromDate) params.set('from', fromDate)
            if (tillDate) params.set('to', tillDate)
            const res = await fetch(`/api/payments?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } })
            const data = await res.json()
            if (data.success) setBulkReceipts(data.data || [])
        } catch (err) {
            console.error('Fetch bulk receipts error:', err)
        }
        setBulkLoading(false)
    }

    const openBulkReceiptsModal = () => {
        setBulkModalOpen(true)
        fetchBulkReceipts(bulkFromDate, bulkTillDate)
    }

    const handlePrintAllBulkReceipts = () => {
        const items: PrintableReceiptItem[] = bulkReceipts.map((p: any) => ({
            receipt: {
                id: p.id,
                receiptNo: p.receiptNo,
                amount: p.amount,
                mode: p.mode,
                notes: p.notes,
                createdAt: p.createdAt,
            },
            student: {
                fullName: p.student?.fullName || p.studentName || 'Student',
                scholarNo: p.student?.scholarNo,
                studentId: p.student?.studentId,
                fatherName: p.student?.fatherName,
                courseName: p.student?.course?.name || p.studentCourse || '—',
                phone: p.student?.phone,
                parentPhone: p.student?.parentPhone,
            },
            installmentLabel: p.fee?.notes || p.notes || 'School Tuition / Fee Deposit',
        }))
        openReceiptsPrintWindow(items, tenant)
    }

    // Deposit Modal
    const [depositModal, setDepositModal] = useState<DepositModal>({
        open: false,
        fee: null,
        amount: '',
        date: '',
        paymentMode: 'CASH',
        processing: false,
    })

    const fetchStudents = () => {
        fetch('/api/students', { headers: { Authorization: `Bearer ${token}` } })
            .then(r => r.json())
            .then(data => { if (data.success) setStudents(data.data); setLoading(false) })
    }

    useEffect(() => {
        if (!token) return
        fetchStudents()
    }, [token])

    const outstanding = students.filter(s => s.totalFee > s.paidFee).sort((a, b) => (b.totalFee - b.paidFee) - (a.totalFee - a.paidFee))
    const paid = students.filter(s => s.paidFee >= s.totalFee)
    const totalDue = outstanding.reduce((s, st) => s + (st.totalFee - st.paidFee), 0)
    const totalCollected = students.reduce((s, st) => s + st.paidFee, 0)

    const sendWhatsAppReminder = (student: Student) => {
        const due = formatCurrency(student.totalFee - student.paidFee)
        const msg = `Dear Parent, This is a gentle reminder that ${student.fullName}'s fee of ${due} is pending at our school. Please arrange payment at your earliest convenience. Thank you!`
        window.open(`https://wa.me/91${(student.parentPhone || student.phone).replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`, '_blank')
    }

    const openInstallments = async (student: Student) => {
        setSelectedStudentForFees(student)
        setFeesLoading(true)
        const res = await fetch(`/api/fees?studentId=${student.id}`, { headers: { Authorization: `Bearer ${token}` } })
        const data = await res.json()
        if (data.success) setStudentFees(data.data)
        setFeesLoading(false)
    }

    const openDepositModal = (fee: any) => {
        setDepositModal({
            open: true,
            fee,
            amount: fee.amount > 0 ? String(fee.amount) : '',
            date: '',   // NO default — user must choose
            paymentMode: paymentMode,
            processing: false,
        })
    }

    const handleDepositSubmit = async () => {
        const { fee, amount, date, paymentMode: mode } = depositModal
        if (!fee || !amount || parseFloat(amount) <= 0) { alert('Please enter a valid amount'); return }
        if (!date) { alert('Please select or enter the Date of Deposit'); return }

        // Pre-open window before async to bypass popup blockers
        const printWindow = window.open('', '_blank', 'width=960,height=680')
        if (printWindow) {
            printWindow.document.write('<div style="font-family:sans-serif;padding:40px;text-align:center;">Generating receipt, please wait...</div>')
        }

        setDepositModal(prev => ({ ...prev, processing: true }))
        try {
            const res = await fetch('/api/payments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    studentId: fee.studentId,
                    feeId: fee.id,
                    amount: parseFloat(amount),
                    mode,
                    date,
                    notes: `Fee Deposit – ${fee.notes || 'Installment'}`,
                })
            })
            const data = await res.json()
            if (data.success) {
                setToast('✅ Payment recorded! Generating receipt…')
                setTimeout(() => setToast(''), 4000)

                // Generate PDF receipt
                generateReceiptPDF({
                    receipt: { ...data.data, amount: parseFloat(amount) },
                    student: selectedStudentForFees!,
                    tenant,
                    installmentLabel: fee.notes || 'Fee Installment',
                    win: printWindow
                })

                // Refresh
                openInstallments(selectedStudentForFees!)
                fetchStudents()
                setDepositModal(prev => ({ ...prev, processing: false, open: false }))
            } else {
                alert(data.error || 'Payment failed')
                if (printWindow) printWindow.close()
                setDepositModal(prev => ({ ...prev, processing: false }))
            }
        } catch {
            alert('Network error. Please try again.')
            if (printWindow) printWindow.close()
            setDepositModal(prev => ({ ...prev, processing: false }))
        }
    }

    const filterList = (list: Student[]) => {
        if (!searchQuery.trim()) return list
        const q = searchQuery.toLowerCase().trim()
        return list.filter(s =>
            (s.scholarNo || '').toLowerCase().includes(q) ||
            (s.fullName || '').toLowerCase().includes(q) ||
            (s.studentId || '').toLowerCase().includes(q) ||
            (s.phone || '').includes(q)
        )
    }

    const getCurrentList = () => {
        const base = activeTab === 'outstanding' ? outstanding : activeTab === 'paid' ? paid : students
        return filterList(base)
    }

    const handleExportCSV = () => {
        const list = getCurrentList()
        const timestamp = new Date().toISOString().split('T')[0]
        const tabTitle = activeTab === 'outstanding' ? 'OUTSTANDING DUES' : activeTab === 'paid' ? 'PAID FEES' : 'ALL STUDENTS'
        const rows: (string | number)[][] = [
            [`${tenant?.name || 'SCHOOL'} - FEE REPORT (${tabTitle})`],
            ['Generated On', new Date().toLocaleString('en-IN')],
            ['Total Students In List', list.length],
            ['Total Outstanding Dues', formatCurrency(totalDue)],
            ['Total Collected', formatCurrency(totalCollected)],
            [],
            ['Scholar No.', 'Student Name', 'Phone', 'Parent Phone', 'Course', 'Prev Due (INR)', 'Total Fee (INR)', 'Paid Fee (INR)', 'Pending Due (INR)', 'Payment %', 'Status']
        ]
        list.forEach(s => {
            const pending = s.totalFee - s.paidFee
            const pct = s.totalFee > 0 ? Math.round((s.paidFee / s.totalFee) * 100) : 0
            rows.push([s.scholarNo || s.studentId || '-', s.fullName, s.phone || '-', s.parentPhone || '-', s.courseName || '-', s.previousDueFee || 0, s.totalFee, s.paidFee, Math.max(0, pending), `${pct}%`, s.status])
        })
        downloadCSV(`fees-${activeTab}-${timestamp}.csv`, rows)
    }

    const handleExportPDF = () => {
        const list = getCurrentList()
        const tabTitle = activeTab === 'outstanding' ? 'Outstanding Fees Report' : activeTab === 'paid' ? 'Paid Fees Report' : 'Student Fee Accounts Report'
        generateAndPrintPDF({
            title: tabTitle,
            subtitle: `Filter: ${activeTab.toUpperCase()} | Generated: ${new Date().toLocaleDateString('en-IN')}`,
            schoolName: tenant?.name || 'School',
            schoolAddress: tenant?.address || '',
            stats: [
                { label: 'Total Collected', value: formatCurrency(totalCollected), subtext: 'Received so far', color: '#10b981' },
                { label: 'Total Outstanding', value: formatCurrency(totalDue), subtext: 'Pending balance', color: '#f59e0b' },
                { label: 'Students with Dues', value: outstanding.length, subtext: 'Unpaid installments', color: '#ef4444' },
                { label: 'Fully Paid Students', value: paid.length, subtext: 'Completed payments', color: '#6366f1' },
            ],
            tables: [{
                title: `Fee Accounts (${list.length} Students)`,
                headers: ['Scholar No.', 'Student Name', 'Phone', 'Course', 'Prev Due', 'Total Fee', 'Paid', 'Pending Due', 'Payment %'],
                rows: list.map(s => {
                    const pending = s.totalFee - s.paidFee
                    const pct = s.totalFee > 0 ? Math.round((s.paidFee / s.totalFee) * 100) : 0
                    return [s.scholarNo || s.studentId || '-', s.fullName, s.parentPhone || s.phone || '-', s.courseName, formatCurrency(s.previousDueFee || 0), formatCurrency(s.totalFee), formatCurrency(s.paidFee), pending > 0 ? formatCurrency(pending) : '✅ Clear', `${pct}%`]
                })
            }]
        })
    }

    return (
        <div>
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1 className="page-title">💰 Fee Management</h1>
                    <p className="page-subtitle">Track and manage student fees</p>
                </div>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <button
                        onClick={openBulkReceiptsModal}
                        className="btn btn-primary"
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', padding: '9px 14px', background: 'linear-gradient(135deg, #6366f1, #4f46e5)' }}
                    >
                        <span>🧾</span> Print All Receipts (Till Date)
                    </button>
                    <button onClick={handleExportCSV} className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', padding: '9px 14px' }}>
                        <span>⬇️</span> Download CSV
                    </button>
                    <button onClick={handleExportPDF} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', padding: '9px 14px', background: 'linear-gradient(135deg, #1a5c38, #0f3d26)' }}>
                        <span>🖨️</span> Download PDF
                    </button>
                </div>
            </div>

            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
                {[
                    { label: 'Total Collected', value: formatCurrency(totalCollected), icon: '✅', color: '#10b981' },
                    { label: 'Total Outstanding', value: formatCurrency(totalDue), icon: '⚠️', color: '#f59e0b' },
                    { label: 'Students with Dues', value: outstanding.length, icon: '👥', color: '#ef4444' },
                    { label: 'Fully Paid Students', value: paid.length, icon: '🎉', color: '#6366f1' },
                ].map(c => (
                    <div key={c.label} style={{ padding: '20px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', borderLeft: `4px solid ${c.color}` }}>
                        <div style={{ fontSize: '28px', marginBottom: '8px' }}>{c.icon}</div>
                        <div style={{ fontSize: '22px', fontWeight: '800', color: c.color, marginBottom: '4px' }}>{c.value}</div>
                        <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{c.label}</div>
                    </div>
                ))}
            </div>

            {/* Tabs & Search */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginBottom: '16px' }}>
                <div className="tabs" style={{ marginBottom: 0 }}>
                    <button className={`tab ${activeTab === 'outstanding' ? 'active' : ''}`} onClick={() => setActiveTab('outstanding')}>⚠️ Outstanding ({outstanding.length})</button>
                    <button className={`tab ${activeTab === 'paid' ? 'active' : ''}`} onClick={() => setActiveTab('paid')}>✅ Paid ({paid.length})</button>
                    <button className={`tab ${activeTab === 'all' ? 'active' : ''}`} onClick={() => setActiveTab('all')}>👥 All Students ({students.length})</button>
                </div>

                {/* Instant Student Search Box */}
                <div style={{ position: 'relative', minWidth: '280px', flex: '1', maxWidth: '440px' }}>
                    <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '14px', color: 'var(--text-muted)' }}>🔍</span>
                    <input
                        type="text"
                        className="input"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="Search by Scholar No. or Student Name..."
                        style={{
                            paddingLeft: '36px',
                            paddingRight: searchQuery ? '32px' : '12px',
                            fontSize: '13px',
                            borderRadius: '10px',
                            height: '40px',
                            background: 'var(--surface)',
                        }}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                fontSize: '13px',
                                padding: '2px',
                            }}
                            title="Clear search"
                        >
                            ✕
                        </button>
                    )}
                </div>
            </div>

            {searchQuery && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                    Showing <strong>{getCurrentList().length}</strong> student(s) matching &quot;{searchQuery}&quot; (by Scholar No. or Name)
                </div>
            )}

            <div className="card" style={{ padding: 0 }}>
                <div className="table-container">
                    {loading ? (
                        <div style={{ padding: '40px', textAlign: 'center' }}><div className="spinner" style={{ margin: '0 auto' }} /></div>
                    ) : (
                        <table>
                            <thead>
                                <tr>
                                    <th style={{ width: '130px' }}>Scholar No.</th>
                                    <th>Student Name</th>
                                    <th>Course</th>
                                    <th>Total Fee</th>
                                    <th>Paid</th>
                                    <th>Pending</th>
                                    <th>Payment %</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {getCurrentList().length === 0 ? (
                                    <tr>
                                        <td colSpan={8} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                            {searchQuery
                                                ? `🔍 No students found matching "${searchQuery}" by Scholar No. or Student Name`
                                                : 'No students in this list.'}
                                        </td>
                                    </tr>
                                ) : (
                                    getCurrentList().map(s => {
                                        const pending = s.totalFee - s.paidFee
                                        const pct = s.totalFee > 0 ? Math.round((s.paidFee / s.totalFee) * 100) : 0
                                        return (
                                            <tr key={s.id}>
                                                <td>
                                                    <span style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '4px',
                                                        padding: '4px 8px',
                                                        background: s.scholarNo ? 'rgba(99,102,241,0.12)' : 'var(--surface-2)',
                                                        border: `1px solid ${s.scholarNo ? 'rgba(99,102,241,0.3)' : 'var(--border)'}`,
                                                        borderRadius: '6px',
                                                        fontSize: '12px',
                                                        fontWeight: '700',
                                                        color: s.scholarNo ? '#6366f1' : 'var(--text-muted)',
                                                        fontFamily: 'monospace',
                                                    }}>
                                                        {s.scholarNo ? `🏷️ ${s.scholarNo}` : (s.studentId ? `ID: ${s.studentId}` : '—')}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                        <div className="avatar" style={{ width: '32px', height: '32px', fontSize: '12px' }}>{s.fullName.charAt(0)}</div>
                                                        <div>
                                                            <div style={{ fontWeight: '600', fontSize: '14px' }}>
                                                                {s.scholarNo && (
                                                                    <span style={{ color: '#6366f1', fontWeight: '800', marginRight: '6px', fontSize: '12px' }}>
                                                                        [{s.scholarNo}]
                                                                    </span>
                                                                )}
                                                                {s.fullName}
                                                            </div>
                                                            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.phone}</div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{s.courseName}</td>
                                                <td style={{ fontWeight: '600', fontSize: '14px' }}>
                                                    <div>{formatCurrency(s.totalFee)}</div>
                                                    {s.previousDueFee && s.previousDueFee > 0 ? (
                                                        <div style={{ fontSize: '11px', color: '#f59e0b', fontWeight: '700', marginTop: '2px' }} title="Previous Year Due included">
                                                            Incl. Prev: {formatCurrency(s.previousDueFee)}
                                                        </div>
                                                    ) : null}
                                                </td>
                                                <td style={{ color: '#10b981', fontWeight: '700' }}>{formatCurrency(s.paidFee)}</td>
                                                <td style={{ color: pending > 0 ? '#ef4444' : '#10b981', fontWeight: '700' }}>
                                                    {pending > 0 ? formatCurrency(pending) : '✅ Clear'}
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                        <div className="progress-bar" style={{ flex: 1 }}>
                                                            <div className="progress-fill" style={{ width: `${pct}%`, background: pct >= 100 ? '#10b981' : pct > 50 ? '#f59e0b' : '#ef4444' }} />
                                                        </div>
                                                        <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)', minWidth: '32px' }}>{pct}%</span>
                                                    </div>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', gap: '6px' }}>
                                                        <button onClick={() => openInstallments(s)} className="btn btn-primary btn-sm" style={{ padding: '5px 10px', fontSize: '11px', fontWeight: '700' }}>
                                                            📜 Installments
                                                        </button>
                                                        {pending > 0 && (
                                                            <button onClick={() => sendWhatsAppReminder(s)} style={{ padding: '5px 10px', background: '#25d36615', border: '1px solid #25d36640', borderRadius: '6px', color: '#25d366', fontSize: '11px', cursor: 'pointer', fontWeight: '700' }}>
                                                                💬 Remind
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>

            {/* Toast */}
            {toast && (
                <div style={{ position: 'fixed', bottom: '24px', right: '24px', background: '#10b981', color: '#fff', padding: '12px 20px', borderRadius: '12px', fontWeight: '700', fontSize: '14px', zIndex: 9999, boxShadow: '0 8px 32px rgba(16,185,129,0.4)' }}>
                    {toast}
                </div>
            )}

            {/* ── Installments Modal ──────────────────────────────────────────── */}
            {selectedStudentForFees && (
                <div className="modal-overlay" onClick={() => setSelectedStudentForFees(null)}>
                    <div className="modal" style={{ maxWidth: '640px' }} onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h3 style={{ fontWeight: '700', fontSize: '18px' }}>📜 Fee Installments</h3>
                                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                    {selectedStudentForFees.scholarNo && (
                                        <span style={{ color: '#6366f1', fontWeight: '800', marginRight: '6px' }}>
                                            [Sch: {selectedStudentForFees.scholarNo}]
                                        </span>
                                    )}
                                    {selectedStudentForFees.fullName} • {selectedStudentForFees.courseName}
                                </p>
                            </div>
                            <button onClick={() => setSelectedStudentForFees(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer' }}>✕</button>
                        </div>
                        <div className="modal-body">
                            {feesLoading ? (
                                <div style={{ padding: '40px', textAlign: 'center' }}><div className="spinner" style={{ margin: '0 auto' }} /></div>
                            ) : studentFees.length === 0 ? (
                                <div style={{ padding: '40px', textAlign: 'center' }}>
                                    <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>No installments found! This usually happens for students added before installment tracking was enabled.</p>
                                    <button className="btn btn-primary" onClick={async () => {
                                        setFeesLoading(true)
                                        try {
                                            const res = await fetch('/api/fees/generate', {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                body: JSON.stringify({ studentId: selectedStudentForFees.id })
                                            })
                                            const data = await res.json()
                                            if (data.success) { setToast('Installments generated!'); openInstallments(selectedStudentForFees) }
                                            else { alert(data.error || 'Failed to generate'); setFeesLoading(false) }
                                        } catch { alert('Error'); setFeesLoading(false) }
                                    }}>
                                        ⚙️ Auto-Generate Installments
                                    </button>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                    {/* Summary bar */}
                                    <div style={{ padding: '14px 16px', background: 'var(--surface-2)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                        <div style={{ display: 'grid', gridTemplateColumns: selectedStudentForFees.previousDueFee && selectedStudentForFees.previousDueFee > 0 ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)', gap: '10px', textAlign: 'center' }}>
                                            {selectedStudentForFees.previousDueFee && selectedStudentForFees.previousDueFee > 0 ? (
                                                <>
                                                    <div style={{ padding: '8px', background: 'var(--surface)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '800' }}>Current Session</div>
                                                        <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--text-primary)' }}>{formatCurrency(Math.max(0, selectedStudentForFees.totalFee - (selectedStudentForFees.previousDueFee || 0)))}</div>
                                                    </div>
                                                    <div style={{ padding: '8px', background: 'rgba(245,158,11,0.08)', borderRadius: '8px', border: '1px solid rgba(245,158,11,0.25)' }}>
                                                        <div style={{ fontSize: '10px', color: '#f59e0b', textTransform: 'uppercase', fontWeight: '800' }}>Previous Due</div>
                                                        <div style={{ fontSize: '14px', fontWeight: '800', color: '#f59e0b' }}>{formatCurrency(selectedStudentForFees.previousDueFee)}</div>
                                                    </div>
                                                </>
                                            ) : (
                                                <div style={{ padding: '8px', background: 'var(--surface)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '800' }}>Total Fee</div>
                                                    <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--primary)' }}>{formatCurrency(selectedStudentForFees.totalFee)}</div>
                                                </div>
                                            )}
                                            <div style={{ padding: '8px', background: 'var(--surface)', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '800' }}>Paid So Far</div>
                                                <div style={{ fontSize: '14px', fontWeight: '800', color: '#10b981' }}>{formatCurrency(selectedStudentForFees.paidFee)}</div>
                                            </div>
                                            <div style={{ padding: '8px', background: 'rgba(239,68,68,0.08)', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.25)' }}>
                                                <div style={{ fontSize: '10px', color: '#ef4444', textTransform: 'uppercase', fontWeight: '800' }}>Remaining</div>
                                                <div style={{ fontSize: '14px', fontWeight: '800', color: '#ef4444' }}>{formatCurrency(Math.max(0, selectedStudentForFees.totalFee - selectedStudentForFees.paidFee))}</div>
                                            </div>
                                        </div>
                                        {selectedStudentForFees.previousDueFee && selectedStudentForFees.previousDueFee > 0 ? (
                                            <div style={{ marginTop: '10px', fontSize: '11px', color: '#f59e0b', background: 'rgba(245,158,11,0.1)', padding: '6px 12px', borderRadius: '6px', fontWeight: '600' }}>
                                                ⚠️ Previous session due fee of {formatCurrency(selectedStudentForFees.previousDueFee)} is merged into total payable balance ({formatCurrency(selectedStudentForFees.totalFee)}). Any installment deposit clears this overall balance.
                                            </div>
                                        ) : null}
                                        <div className="progress-bar" style={{ marginTop: '12px', height: '6px' }}>
                                            <div className="progress-fill" style={{ width: `${Math.min(100, (selectedStudentForFees.paidFee / (selectedStudentForFees.totalFee || 1)) * 100)}%`, background: 'var(--primary)' }} />
                                        </div>
                                    </div>

                                    {/* Installment list with Deposit buttons */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        {studentFees.map((fee: any, idx: number) => {
                                            const isPaid = fee.status === 'PAID'
                                            const isPartial = fee.status === 'PARTIAL'
                                            return (
                                                <div key={fee.id} style={{
                                                    display: 'flex', alignItems: 'center', gap: '12px',
                                                    padding: '14px 16px',
                                                    background: isPaid ? 'rgba(16,185,129,0.06)' : 'var(--surface)',
                                                    border: `1px solid ${isPaid ? '#10b98140' : isPartial ? '#f59e0b40' : 'var(--border)'}`,
                                                    borderRadius: '12px',
                                                }}>
                                                    <div style={{
                                                        width: '32px', height: '32px', borderRadius: '8px', flexShrink: 0,
                                                        background: isPaid ? '#10b981' : isPartial ? '#f59e0b' : 'var(--surface-2)',
                                                        color: (isPaid || isPartial) ? '#fff' : 'var(--text-muted)',
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        fontSize: '13px', fontWeight: '800'
                                                    }}>
                                                        {isPaid ? '✓' : idx + 1}
                                                    </div>
                                                    <div style={{ flex: 1 }}>
                                                        <div style={{ fontSize: '13px', fontWeight: '700' }}>{fee.notes || `Installment ${idx + 1}`}</div>
                                                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                            Due: {fee.dueDate ? new Date(fee.dueDate).toLocaleDateString('en-IN') : '—'}
                                                            {fee.paidDate && ` • Paid: ${new Date(fee.paidDate).toLocaleDateString('en-IN')}`}
                                                        </div>
                                                    </div>
                                                    <div style={{ textAlign: 'right', marginRight: '8px' }}>
                                                        <div style={{ fontSize: '15px', fontWeight: '800', color: isPaid ? '#10b981' : 'var(--text-primary)' }}>
                                                            {formatCurrency(fee.amount)}
                                                        </div>
                                                        <div style={{ fontSize: '10px', fontWeight: '700', color: isPaid ? '#10b981' : isPartial ? '#f59e0b' : '#ef4444', textTransform: 'uppercase' }}>
                                                            {fee.status}
                                                        </div>
                                                    </div>
                                                    {!isPaid ? (
                                                        <button
                                                            onClick={() => openDepositModal(fee)}
                                                            style={{
                                                                padding: '8px 14px', flexShrink: 0, whiteSpace: 'nowrap',
                                                                background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
                                                                color: '#fff', border: 'none', borderRadius: '8px',
                                                                fontSize: '12px', fontWeight: '700', cursor: 'pointer',
                                                                boxShadow: '0 2px 8px rgba(99,102,241,0.35)',
                                                            }}
                                                        >
                                                            💳 Deposit
                                                        </button>
                                                    ) : (
                                                        <div style={{ display: 'flex', gap: '8px' }}>
                                                            {fee.payments && fee.payments.length > 0 && (
                                                                <button
                                                                    onClick={() => {
                                                                        generateReceiptPDF({
                                                                            receipt: fee.payments[0],
                                                                            student: selectedStudentForFees!,
                                                                            tenant,
                                                                            installmentLabel: fee.notes || 'Fee Installment',
                                                                        })
                                                                    }}
                                                                    style={{ padding: '8px 14px', flexShrink: 0, background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                                                                >
                                                                    🧾 Receipt
                                                                </button>
                                                            )}
                                                            <div style={{ padding: '8px 14px', flexShrink: 0, background: 'rgba(16,185,129,0.1)', color: '#10b981', borderRadius: '8px', fontSize: '12px', fontWeight: '700' }}>
                                                                ✅ Cleared
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )
                                        })}
                                    </div>

                                    {/* Slot amount editor (legacy) */}
                                    <details style={{ marginTop: '4px' }}>
                                        <summary style={{ fontSize: '12px', color: 'var(--text-muted)', cursor: 'pointer', userSelect: 'none', padding: '4px' }}>
                                            ⚙️ Edit Slot Amounts (Advanced)
                                        </summary>
                                        <div style={{ marginTop: '12px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px', marginBottom: '10px' }}>
                                                <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-secondary)' }}>Payment Mode</div>
                                                <select className="input" style={{ width: 'auto', padding: '6px 12px', fontSize: '13px', borderRadius: '8px' }} value={paymentMode} onChange={e => setPaymentMode(e.target.value)}>
                                                    <option value="CASH">💵 Cash</option>
                                                    <option value="UPI">📱 UPI</option>
                                                    <option value="BANK_TRANSFER">🏦 Bank Transfer</option>
                                                    <option value="CHEQUE">💳 Cheque</option>
                                                    <option value="CARD">💳 Card</option>
                                                </select>
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
                                                {[0, 1, 2, 3, 4, 5].map(idx => {
                                                    const fee = studentFees[idx]
                                                    return (
                                                        <div key={idx} style={{ padding: '12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px' }}>
                                                            <div style={{ fontSize: '12px', fontWeight: '700', marginBottom: '8px', color: 'var(--text-secondary)' }}>Slot {idx + 1}</div>
                                                            <div style={{ position: 'relative' }}>
                                                                <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px', color: 'var(--text-muted)' }}>₹</span>
                                                                <input type="number" className="input" style={{ paddingLeft: '24px', fontWeight: '700' }} placeholder="0.00"
                                                                    defaultValue={fee?.amount || 0}
                                                                    onBlur={async (e) => {
                                                                        const val = parseFloat(e.target.value) || 0
                                                                        if (fee && val === fee.amount) return
                                                                        if (!fee) { alert('Please generate slots first!'); return }
                                                                        setFeesLoading(true)
                                                                        try {
                                                                            const res = await fetch('/api/fees', {
                                                                                method: 'PATCH',
                                                                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                                                body: JSON.stringify({ id: fee.id, amount: val, mode: paymentMode })
                                                                            })
                                                                            const data = await res.json()
                                                                            if (data.success) {
                                                                                const resStudents = await fetch('/api/students', { headers: { Authorization: `Bearer ${token}` } })
                                                                                const dataStudents = await resStudents.json()
                                                                                if (dataStudents.success) {
                                                                                    setStudents(dataStudents.data)
                                                                                    const updatedStu = dataStudents.data.find((s: any) => s.id === selectedStudentForFees.id)
                                                                                    if (updatedStu) setSelectedStudentForFees(updatedStu)
                                                                                }
                                                                                const resFees = await fetch(`/api/fees?studentId=${selectedStudentForFees.id}`, { headers: { Authorization: `Bearer ${token}` } })
                                                                                const dataFees = await resFees.json()
                                                                                if (dataFees.success) setStudentFees(dataFees.data)
                                                                                setToast(`Slot ${idx + 1} updated!`)
                                                                                setTimeout(() => setToast(''), 3000)
                                                                            }
                                                                        } catch { alert('Update failed') }
                                                                        setFeesLoading(false)
                                                                    }}
                                                                />
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '8px' }}>
                                                * Enter amount in any slot. Dashboard will update in real-time.
                                            </div>
                                        </div>
                                    </details>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ── Deposit Modal ───────────────────────────────────────────────── */}
            {depositModal.open && (
                <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={() => !depositModal.processing && setDepositModal(prev => ({ ...prev, open: false }))}>
                    <div className="modal" style={{ maxWidth: '440px' }} onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h3 style={{ fontWeight: '700', fontSize: '18px' }}>💳 Deposit Fee</h3>
                                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                    {selectedStudentForFees?.scholarNo && (
                                        <span style={{ color: '#6366f1', fontWeight: '800', marginRight: '6px' }}>
                                            [Sch: {selectedStudentForFees.scholarNo}]
                                        </span>
                                    )}
                                    {selectedStudentForFees?.fullName} — {depositModal.fee?.notes || 'Installment'}
                                </p>
                            </div>
                            <button onClick={() => !depositModal.processing && setDepositModal(prev => ({ ...prev, open: false }))} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer' }}>✕</button>
                        </div>
                        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                            {/* Student Preview */}
                            <div style={{ padding: '12px 16px', background: 'var(--surface-2)', borderRadius: '10px' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', fontSize: '13px' }}>
                                    <div>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', marginBottom: '2px' }}>Scholar No.</div>
                                        <div style={{ fontWeight: '800', color: '#6366f1' }}>{selectedStudentForFees?.scholarNo || '—'}</div>
                                    </div>
                                    <div>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', marginBottom: '2px' }}>Student Name</div>
                                        <div style={{ fontWeight: '700' }}>{selectedStudentForFees?.fullName}</div>
                                    </div>
                                    <div>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', marginBottom: '2px' }}>Course</div>
                                        <div style={{ fontWeight: '700' }}>{selectedStudentForFees?.courseName}</div>
                                    </div>
                                    <div>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', marginBottom: '2px' }}>Contact</div>
                                        <div style={{ fontWeight: '600' }}>{selectedStudentForFees?.parentPhone || selectedStudentForFees?.phone || '—'}</div>
                                    </div>
                                    <div>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', marginBottom: '2px' }}>Installment</div>
                                        <div style={{ fontWeight: '600' }}>{depositModal.fee?.notes || 'Fee Installment'}</div>
                                    </div>
                                </div>
                            </div>

                            {/* Amount */}
                            <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                                    Amount (₹) <span style={{ color: '#ef4444' }}>*</span>
                                </label>
                                <div style={{ position: 'relative' }}>
                                    <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '15px', fontWeight: '700', color: 'var(--text-muted)' }}>₹</span>
                                    <input
                                        type="number"
                                        className="input"
                                        style={{ paddingLeft: '30px', fontSize: '18px', fontWeight: '800' }}
                                        placeholder="0.00"
                                        value={depositModal.amount}
                                        onChange={e => setDepositModal(prev => ({ ...prev, amount: e.target.value }))}
                                        min="0" step="0.01"
                                    />
                                </div>
                                {depositModal.amount && parseFloat(depositModal.amount) > 0 && (
                                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', fontStyle: 'italic' }}>
                                        {convertToWords(parseFloat(depositModal.amount))}
                                    </div>
                                )}
                            </div>

                            {/* Date of Deposit — NO default value */}
                            <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                                    📅 Date of Deposit <span style={{ color: '#ef4444' }}>*</span>
                                    <span style={{ fontSize: '11px', fontWeight: '400', color: 'var(--text-muted)', marginLeft: '8px' }}>Select from calendar or type</span>
                                </label>
                                <input
                                    type="date"
                                    className="input"
                                    value={depositModal.date}
                                    onChange={e => setDepositModal(prev => ({ ...prev, date: e.target.value }))}
                                    max={new Date().toISOString().split('T')[0]}
                                    style={{ fontSize: '14px', fontWeight: '600' }}
                                />
                                <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                                    {[{ label: 'Today', days: 0 }, { label: 'Yesterday', days: -1 }].map(d => {
                                        const dt = new Date()
                                        dt.setDate(dt.getDate() + d.days)
                                        const val = dt.toISOString().split('T')[0]
                                        return (
                                            <button key={d.label} type="button"
                                                onClick={() => setDepositModal(prev => ({ ...prev, date: val }))}
                                                style={{
                                                    padding: '4px 12px', fontSize: '11px', fontWeight: '700', cursor: 'pointer',
                                                    border: `1px solid ${depositModal.date === val ? '#6366f1' : 'var(--border)'}`,
                                                    background: depositModal.date === val ? 'rgba(99,102,241,0.12)' : 'var(--surface-2)',
                                                    color: depositModal.date === val ? '#6366f1' : 'var(--text-muted)',
                                                    borderRadius: '6px',
                                                }}>
                                                {d.label}
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>

                            {/* Payment Mode */}
                            <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', marginBottom: '6px', color: 'var(--text-secondary)' }}>Payment Mode</label>
                                <select className="input" value={depositModal.paymentMode} onChange={e => setDepositModal(prev => ({ ...prev, paymentMode: e.target.value }))}>
                                    <option value="CASH">💵 Cash</option>
                                    <option value="UPI">📱 UPI</option>
                                    <option value="BANK_TRANSFER">🏦 Bank Transfer</option>
                                    <option value="CHEQUE">💳 Cheque</option>
                                    <option value="CARD">💳 Card</option>
                                    <option value="ONLINE">🌐 Online</option>
                                </select>
                            </div>

                            {/* Receipt note */}
                            <div style={{ padding: '10px 14px', background: 'rgba(99,102,241,0.07)', borderRadius: '8px', border: '1px solid rgba(99,102,241,0.18)', fontSize: '12px', color: '#4f46e5', fontWeight: '600' }}>
                                🧾 A branded PDF receipt will be auto-generated and printed on submission.
                            </div>

                            {/* Buttons */}
                            <div style={{ display: 'flex', gap: '10px', paddingTop: '4px' }}>
                                <button onClick={() => !depositModal.processing && setDepositModal(prev => ({ ...prev, open: false }))} className="btn btn-secondary" style={{ flex: 1 }} disabled={depositModal.processing}>
                                    Cancel
                                </button>
                                <button onClick={handleDepositSubmit} className="btn btn-primary"
                                    disabled={depositModal.processing || !depositModal.amount || !depositModal.date}
                                    style={{ flex: 2, background: 'linear-gradient(135deg,#6366f1,#4f46e5)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                                    {depositModal.processing
                                        ? <><div className="spinner" style={{ width: '16px', height: '16px', borderWidth: '2px', margin: 0 }} /> Processing…</>
                                        : <>💳 Deposit &amp; Generate Receipt</>}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══ BULK FEE RECEIPTS PRINT / PDF MODAL (TILL DATE) ═══ */}
            {bulkModalOpen && (
                <div className="modal-overlay" onClick={() => setBulkModalOpen(false)}>
                    <div className="modal-content" style={{ maxWidth: '820px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h2 style={{ fontSize: '18px', fontWeight: '800', margin: 0 }}>🧾 Print All Fee Receipts (Till Date)</h2>
                                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                    Each receipt prints one by one on A4: Upper Half = Office Copy, Lower Half = Parent Copy
                                </p>
                            </div>
                            <button className="close-btn" onClick={() => setBulkModalOpen(false)}>✕</button>
                        </div>

                        <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '14px', overflowY: 'auto' }}>
                            {/* Calendar Date Selection */}
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'end', background: 'var(--surface-2)', padding: '14px', borderRadius: '12px', border: '1px solid var(--border)' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                        From Date (Optional — blank = All)
                                    </label>
                                    <input
                                        type="date"
                                        className="input"
                                        value={bulkFromDate}
                                        max={bulkTillDate || todayStr}
                                        onChange={e => {
                                            setBulkFromDate(e.target.value)
                                            fetchBulkReceipts(e.target.value, bulkTillDate)
                                        }}
                                    />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                        Till Date (Calendar) *
                                    </label>
                                    <input
                                        type="date"
                                        className="input"
                                        value={bulkTillDate}
                                        max={todayStr}
                                        onChange={e => {
                                            setBulkTillDate(e.target.value)
                                            fetchBulkReceipts(bulkFromDate, e.target.value)
                                        }}
                                    />
                                </div>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    {bulkFromDate && (
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => {
                                                setBulkFromDate('')
                                                fetchBulkReceipts('', bulkTillDate)
                                            }}
                                        >
                                            All Till Date
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="btn btn-primary"
                                        disabled={bulkLoading || bulkReceipts.length === 0}
                                        onClick={handlePrintAllBulkReceipts}
                                        style={{ flex: 1, background: 'linear-gradient(135deg, #10b981, #059669)', fontWeight: '800' }}
                                    >
                                        🖨️ Download / Print All ({bulkReceipts.length})
                                    </button>
                                </div>
                            </div>

                            {/* Summary */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(99,102,241,0.08)', borderRadius: '10px', border: '1px solid rgba(99,102,241,0.2)', fontSize: '13px', fontWeight: '700' }}>
                                <span>📄 Receipts Found: <strong style={{ color: '#818cf8' }}>{bulkReceipts.length}</strong></span>
                                <span>💰 Total Amount: <strong style={{ color: '#10b981' }}>{formatCurrency(bulkReceipts.reduce((s, r) => s + Number(r.amount || 0), 0))}</strong></span>
                            </div>

                            {/* Preview Table */}
                            {bulkLoading ? (
                                <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading fee receipts...</div>
                            ) : bulkReceipts.length === 0 ? (
                                <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', border: '1px dashed var(--border)', borderRadius: '12px' }}>
                                    No fee receipts generated up to {bulkTillDate}.
                                </div>
                            ) : (
                                <div className="table-container" style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '10px' }}>
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Receipt No</th>
                                                <th>Date</th>
                                                <th>Student</th>
                                                <th>Class</th>
                                                <th>Mode</th>
                                                <th>Amount</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {bulkReceipts.map((r: any) => (
                                                <tr key={r.id}>
                                                    <td style={{ fontFamily: 'monospace', fontWeight: '700', color: '#818cf8' }}>{r.receiptNo || '—'}</td>
                                                    <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{formatDate(r.createdAt)}</td>
                                                    <td style={{ fontWeight: '600' }}>{r.student?.fullName || r.studentName}</td>
                                                    <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{r.student?.course?.name || r.studentCourse || '—'}</td>
                                                    <td style={{ fontSize: '12px' }}>{r.mode}</td>
                                                    <td style={{ fontWeight: '700', color: '#10b981' }}>{formatCurrency(r.amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
