/**
 * Marksheet helpers:
 * - Class Group mapping: PRE_PRIMARY (Nursery, LKG, UKG), PRIMARY (Class 1st–5th), MIDDLE (Class 6th–8th+)
 * - Auto calculation of totals, percentages, divisions, grades, and remarks
 * - Exact A4 Print/PDF HTML generator matching the 3 templates
 * - Real .docx Word document generator using `docx` + `file-saver`
 */

import { generateClassWiseRollNumber } from '@/lib/admitCardUtils'

export type MarksheetTemplateGroup = 'PRE_PRIMARY' | 'PRIMARY' | 'MIDDLE'

export interface AcademicSubjectMark {
  subject: string
  // PRE_PRIMARY: Written (75) + Oral (25) = 100
  qWritten?: number | ''
  qOral?: number | ''
  hyWritten?: number | ''
  hyOral?: number | ''
  aWritten?: number | ''
  aOral?: number | ''
  // PRIMARY / MIDDLE: Max Marks (100) + Obtained Marks
  qMax?: number
  qObtained?: number | ''
  hyMax?: number
  hyObtained?: number | ''
  aMax?: number
  aObtained?: number | ''
}

export interface CoScholasticGradeRow {
  subject: string
  qGrade: string
  hyGrade: string
  aGrade: string
}

export interface ExamTermSummary {
  result: string
  totalMax: number
  totalObtained: number
  percentage: number
  division: string
  grade: string
  rank: string
  remarks: string
}

export interface MarksheetSummaryData {
  quarterly: ExamTermSummary
  halfYearly: ExamTermSummary
  annual: ExamTermSummary
}

export function getMarksheetTemplateGroup(className: string): MarksheetTemplateGroup {
  const n = (className || '').trim().toLowerCase()
  if (/\bnurs[ae]ry\b|\bl\.?\s*k\.?\s*g\.?\b|\bu\.?\s*k\.?\s*g\.?\b|\bpre[\s-]*primary\b|\bkg\b/.test(n)) {
    return 'PRE_PRIMARY'
  }
  const numMatch = n.match(/\b(1[0-2]|[1-9])(?:st|nd|rd|th)?\b/)
  if (numMatch) {
    const num = parseInt(numMatch[1], 10)
    if (num >= 1 && num <= 5) return 'PRIMARY'
    return 'MIDDLE'
  }
  return 'PRIMARY'
}

export function getNextPromotedClass(className: string): string {
  const n = (className || '').trim().toLowerCase()
  if (/\bnurs[ae]ry\b/.test(n)) return 'LKG'
  if (/\bl\.?\s*k\.?\s*g\.?\b/.test(n)) return 'UKG'
  if (/\bu\.?\s*k\.?\s*g\.?\b/.test(n)) return '1st'
  const numMatch = n.match(/\b(1[0-2]|[1-9])(?:st|nd|rd|th)?\b/)
  if (numMatch) {
    const next = parseInt(numMatch[1], 10) + 1
    if (next === 2) return '2nd'
    if (next === 3) return '3rd'
    return `${next}th`
  }
  return ''
}

export function getDefaultAcademicSubjects(className: string, courseSubjects?: string[]): string[] {
  if (Array.isArray(courseSubjects) && courseSubjects.length > 0) {
    return courseSubjects.filter(Boolean)
  }
  const group = getMarksheetTemplateGroup(className)
  if (group === 'PRE_PRIMARY') {
    return ['English', 'Hindi', 'Maths', 'E.V.S.']
  }
  return ['ENGLISH', 'HINDI', 'MATHS', 'SCIENCE', 'SOCIAL ST.', 'SANSKRIT']
}

export function getDefaultCoScholasticSubjects(group: MarksheetTemplateGroup): string[] {
  if (group === 'PRE_PRIMARY') {
    return ['DRAWING', 'DANCE', 'MUSIC']
  }
  return ['COMPUTER', 'DRAWING', 'G.K.', 'MUSIC']
}

export function calculateGradeFromPercentage(pct: number): string {
  if (pct >= 90) return 'A+'
  if (pct >= 80) return 'A'
  if (pct >= 70) return 'B+'
  if (pct >= 60) return 'B'
  if (pct >= 50) return 'C+'
  if (pct >= 40) return 'C'
  if (pct >= 33) return 'D'
  return 'E'
}

export function calculateDivisionFromPercentage(pct: number, passed: boolean): string {
  if (!passed) return 'Fail'
  if (pct >= 60) return 'First'
  if (pct >= 45) return 'Second'
  if (pct >= 33) return 'Third'
  return 'Fail'
}

export function getAutoRemark(pct: number, passed: boolean): string {
  if (!passed) return 'Needs Hard Work & Improvement'
  if (pct >= 85) return 'Excellent Performance, Keep it up'
  if (pct >= 75) return 'Very Good Performance'
  if (pct >= 60) return 'Good, Can do better'
  if (pct >= 45) return 'Satisfactory, Can do much better'
  return 'Average Performance, Do work hard'
}

function numVal(v: number | '' | undefined): number {
  if (v === '' || v === undefined || v === null) return 0
  const n = Number(v)
  return isNaN(n) ? 0 : n
}

function hasAnyEntry(marks: AcademicSubjectMark[], keys: (keyof AcademicSubjectMark)[]): boolean {
  return marks.some(m => keys.some(k => m[k] !== '' && m[k] !== undefined && m[k] !== null))
}

export function computeMarksheetSummary(
  group: MarksheetTemplateGroup,
  academicMarks: AcademicSubjectMark[],
  existingRanks?: { q?: string; hy?: string; a?: string },
  existingRemarks?: { q?: string; hy?: string; a?: string }
): MarksheetSummaryData {
  const calcTerm = (term: 'q' | 'hy' | 'a', rankStr: string, customRemark: string): ExamTermSummary => {
    const keys: (keyof AcademicSubjectMark)[] =
      group === 'PRE_PRIMARY'
        ? [`${term}Written` as keyof AcademicSubjectMark, `${term}Oral` as keyof AcademicSubjectMark]
        : [`${term}Obtained` as keyof AcademicSubjectMark]

    const entered = hasAnyEntry(academicMarks, keys)
    if (!entered || academicMarks.length === 0) {
      return {
        result: '—',
        totalMax: 0,
        totalObtained: 0,
        percentage: 0,
        division: '—',
        grade: '—',
        rank: rankStr || '',
        remarks: customRemark || '',
      }
    }

    let totalMax = 0
    let totalObtained = 0
    let allPassed = true

    for (const row of academicMarks) {
      if (group === 'PRE_PRIMARY') {
        const w = numVal(row[`${term}Written` as keyof AcademicSubjectMark] as number | '')
        const o = numVal(row[`${term}Oral` as keyof AcademicSubjectMark] as number | '')
        const tot = w + o
        totalMax += 100
        totalObtained += tot
        if (tot < 33) allPassed = false
      } else {
        const max = numVal(row[`${term}Max` as keyof AcademicSubjectMark] as number) || 100
        const obt = numVal(row[`${term}Obtained` as keyof AcademicSubjectMark] as number | '')
        totalMax += max
        totalObtained += obt
        if (max > 0 && (obt / max) * 100 < 33) allPassed = false
      }
    }

    const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0
    const passed = allPassed && percentage >= 33
    const grade = calculateGradeFromPercentage(percentage)
    const division = calculateDivisionFromPercentage(percentage, passed)
    const remarks = customRemark || getAutoRemark(percentage, passed)

    return {
      result: passed ? 'Pass' : 'Fail',
      totalMax,
      totalObtained,
      percentage,
      division,
      grade,
      rank: rankStr || '',
      remarks,
    }
  }

  return {
    quarterly: calcTerm('q', existingRanks?.q || '', existingRemarks?.q || ''),
    halfYearly: calcTerm('hy', existingRanks?.hy || '', existingRemarks?.hy || ''),
    annual: calcTerm('a', existingRanks?.a || '', existingRemarks?.a || ''),
  }
}

export function getRowTotalAndGrade(
  group: MarksheetTemplateGroup,
  row: AcademicSubjectMark,
  term: 'q' | 'hy' | 'a'
): { max: number; obtained: number; grade: string; hasValue: boolean } {
  if (group === 'PRE_PRIMARY') {
    const w = row[`${term}Written` as keyof AcademicSubjectMark] as number | '' | undefined
    const o = row[`${term}Oral` as keyof AcademicSubjectMark] as number | '' | undefined
    const hasValue = (w !== '' && w !== undefined) || (o !== '' && o !== undefined)
    const obtained = numVal(w) + numVal(o)
    return {
      max: 100,
      obtained,
      grade: hasValue ? calculateGradeFromPercentage(obtained) : '',
      hasValue,
    }
  }
  const max = numVal(row[`${term}Max` as keyof AcademicSubjectMark] as number) || 100
  const obtRaw = row[`${term}Obtained` as keyof AcademicSubjectMark] as number | '' | undefined
  const hasValue = obtRaw !== '' && obtRaw !== undefined
  const obtained = numVal(obtRaw)
  const pct = max > 0 ? (obtained / max) * 100 : 0
  return {
    max,
    obtained,
    grade: hasValue ? calculateGradeFromPercentage(pct) : '',
    hasValue,
  }
}

export function formatShortDob(d: string | Date | null | undefined): string {
  if (!d) return '—'
  const dt = new Date(d)
  if (isNaN(dt.getTime())) return '—'
  return `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`
}

export function inferDefaultRollNo(className: string, indexInClass: number): string {
  return generateClassWiseRollNumber(className, indexInClass + 1)
}

export interface MarksheetPrintPayload {
  tenant: any
  student: any
  courseName: string
  batchName?: string
  session: string
  templateGroup: MarksheetTemplateGroup
  rollNo: string
  academicMarks: AcademicSubjectMark[]
  coScholasticGrades: CoScholasticGradeRow[]
  summary: MarksheetSummaryData
  promotedToClass: string
  reopenDate: string
  marksheetDate?: string
}

export function generateMarksheetHTML(data: MarksheetPrintPayload): string {
  const {
    tenant,
    student,
    courseName,
    batchName,
    session,
    templateGroup,
    rollNo,
    academicMarks,
    coScholasticGrades,
    summary,
    promotedToClass,
    reopenDate,
    marksheetDate,
  } = data

  const schoolName = tenant?.name || 'School Name'
  const schoolAddress = tenant?.address || ''
  const schoolLogo = tenant?.logo || ''
  const directorSign = tenant?.directorSign || ''

  const sectionLabel = batchName
    ? batchName.replace(/^.*section\s*/i, '').replace(/^.*-\s*/, '').trim() || 'A'
    : 'A'

  const marksTableHtml =
    templateGroup === 'PRE_PRIMARY'
      ? `
      <table class="marks-tbl">
        <thead>
          <tr>
            <th rowspan="3" class="sub-col">Subject</th>
            <th colspan="3" class="exam-hdr">Quarterly Exam</th>
            <th colspan="3" class="exam-hdr">Half Yearly Exam</th>
            <th colspan="3" class="exam-hdr">Annual Exam</th>
          </tr>
          <tr>
            <th>Written</th><th>Oral</th><th>Total</th>
            <th>Written</th><th>Oral</th><th>Total</th>
            <th>Written</th><th>Oral</th><th>Total</th>
          </tr>
          <tr class="max-row">
            <th>75</th><th>25</th><th>100</th>
            <th>75</th><th>25</th><th>100</th>
            <th>75</th><th>25</th><th>100</th>
          </tr>
          <tr class="obt-banner">
            <th></th>
            <th colspan="3">Marks Obtained</th>
            <th colspan="3">Marks Obtained</th>
            <th colspan="3">Marks Obtained</th>
          </tr>
        </thead>
        <tbody>
          ${academicMarks
            .map((m) => {
              const q = getRowTotalAndGrade('PRE_PRIMARY', m, 'q')
              const hy = getRowTotalAndGrade('PRE_PRIMARY', m, 'hy')
              const a = getRowTotalAndGrade('PRE_PRIMARY', m, 'a')
              return `
              <tr>
                <td class="sub-name">${m.subject}</td>
                <td>${m.qWritten !== '' && m.qWritten !== undefined ? m.qWritten : ''}</td>
                <td>${m.qOral !== '' && m.qOral !== undefined ? m.qOral : ''}</td>
                <td class="tot-cell">${q.hasValue ? q.obtained : ''}</td>
                <td>${m.hyWritten !== '' && m.hyWritten !== undefined ? m.hyWritten : ''}</td>
                <td>${m.hyOral !== '' && m.hyOral !== undefined ? m.hyOral : ''}</td>
                <td class="tot-cell">${hy.hasValue ? hy.obtained : ''}</td>
                <td>${m.aWritten !== '' && m.aWritten !== undefined ? m.aWritten : ''}</td>
                <td>${m.aOral !== '' && m.aOral !== undefined ? m.aOral : ''}</td>
                <td class="tot-cell">${a.hasValue ? a.obtained : ''}</td>
              </tr>`
            })
            .join('')}
          <tr class="grand-row">
            <td class="sub-name">TOTAL</td>
            <td></td><td></td><td>${summary.quarterly.totalMax > 0 ? summary.quarterly.totalObtained : ''}</td>
            <td></td><td></td><td>${summary.halfYearly.totalMax > 0 ? summary.halfYearly.totalObtained : ''}</td>
            <td></td><td></td><td>${summary.annual.totalMax > 0 ? summary.annual.totalObtained : ''}</td>
          </tr>
          <tr class="grade-subhdr">
            <td></td>
            <td colspan="3">GRADE</td>
            <td colspan="3">GRADE</td>
            <td colspan="3">GRADE</td>
          </tr>
          ${coScholasticGrades
            .map(
              (c) => `
            <tr>
              <td class="sub-name">${c.subject}</td>
              <td></td><td></td><td class="tot-cell">${c.qGrade || ''}</td>
              <td></td><td></td><td class="tot-cell">${c.hyGrade || ''}</td>
              <td></td><td></td><td class="tot-cell">${c.aGrade || ''}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
      : `
      <table class="marks-tbl">
        <thead>
          <tr>
            <th rowspan="2" class="sub-col">SUBJECTS</th>
            <th colspan="3" class="exam-hdr">QUARTERLY EXAM</th>
            <th colspan="3" class="exam-hdr">HALF YEARLY EXAM</th>
            <th colspan="3" class="exam-hdr">ANNUAL EXAM</th>
          </tr>
          <tr class="sub-hdr-2">
            <th>MAX.<br/>Marks</th><th>Obtained<br/>Marks</th><th>GRADE</th>
            <th>MAX.<br/>Marks</th><th>Obtained<br/>Marks</th><th>GRADE</th>
            <th>MAX.<br/>Marks</th><th>Obtained<br/>Marks</th><th>GRADE</th>
          </tr>
        </thead>
        <tbody>
          ${academicMarks
            .map((m) => {
              const q = getRowTotalAndGrade(templateGroup, m, 'q')
              const hy = getRowTotalAndGrade(templateGroup, m, 'hy')
              const a = getRowTotalAndGrade(templateGroup, m, 'a')
              return `
              <tr>
                <td class="sub-name">${m.subject}</td>
                <td>${q.max}</td>
                <td class="tot-cell">${q.hasValue ? q.obtained : ''}</td>
                <td class="grade-cell">${q.grade}</td>
                <td>${hy.max}</td>
                <td class="tot-cell">${hy.hasValue ? hy.obtained : ''}</td>
                <td class="grade-cell">${hy.grade}</td>
                <td>${a.max}</td>
                <td class="tot-cell">${a.hasValue ? a.obtained : ''}</td>
                <td class="grade-cell">${a.grade}</td>
              </tr>`
            })
            .join('')}
          <tr class="grand-row">
            <td class="sub-name">GRAND TOTAL</td>
            <td>${academicMarks.reduce((s, m) => s + (Number(m.qMax) || 100), 0)}</td>
            <td>${summary.quarterly.totalMax > 0 ? summary.quarterly.totalObtained : ''}</td>
            <td></td>
            <td>${academicMarks.reduce((s, m) => s + (Number(m.hyMax) || 100), 0)}</td>
            <td>${summary.halfYearly.totalMax > 0 ? summary.halfYearly.totalObtained : ''}</td>
            <td></td>
            <td>${academicMarks.reduce((s, m) => s + (Number(m.aMax) || 100), 0)}</td>
            <td>${summary.annual.totalMax > 0 ? summary.annual.totalObtained : ''}</td>
            <td></td>
          </tr>
          <tr class="grade-subhdr">
            <td></td>
            <td colspan="3">GRADE</td>
            <td colspan="3">GRADE</td>
            <td colspan="3">GRADE</td>
          </tr>
          ${coScholasticGrades
            .map(
              (c) => `
            <tr>
              <td class="sub-name">${c.subject}</td>
              <td></td><td></td><td class="grade-cell">${c.qGrade || ''}</td>
              <td></td><td></td><td class="grade-cell">${c.hyGrade || ''}</td>
              <td></td><td></td><td class="grade-cell">${c.aGrade || ''}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Marksheet – ${student?.fullName || 'Student'}</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap');
*{box-sizing:border-box;margin:0;padding:0;}
body{font-family:'Inter',Arial,sans-serif;background:#e2e8f0;padding:16px;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.sheet{width:210mm;min-height:286mm;margin:0 auto;background:linear-gradient(180deg,#f8fafc 0%,#f1f5f9 100%);border:2px solid #1e293b;padding:14px 18px;position:relative;box-shadow:0 8px 30px rgba(0,0,0,0.15);display:flex;flex-direction:column;justify-content:space-between;}
.watermark{position:absolute;top:52%;left:50%;transform:translate(-50%,-50%);opacity:0.06;pointer-events:none;z-index:0;width:300px;height:300px;display:flex;align-items:center;justify-content:center;}
.watermark img{width:100%;height:100%;object-fit:contain;}
.content{position:relative;z-index:1;}
.header{display:flex;align-items:center;gap:14px;margin-bottom:6px;}
.logo-box{width:68px;height:68px;flex-shrink:0;display:flex;align-items:center;justify-content:center;}
.logo-box img{width:100%;height:100%;object-fit:contain;}
.school-head{flex:1;text-align:center;}
.school-name{font-size:24px;font-weight:900;color:#b91c1c;letter-spacing:0.6px;text-transform:uppercase;line-height:1.15;}
.school-addr{font-size:12px;font-weight:600;color:#1e293b;margin-top:2px;}
.session-line{text-align:center;font-size:15px;font-weight:800;color:#1e3a8a;text-decoration:underline;margin-top:4px;}
.ms-badge-wrap{text-align:center;margin:6px 0 8px;}
.ms-badge{display:inline-block;background:#334155;color:#fff;font-size:12px;font-weight:800;padding:3px 16px;border-radius:12px;letter-spacing:1.2px;}
.top-meta{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:6px;font-size:11px;font-weight:700;}
.meta-box{border:1.5px solid #334155;padding:3px 10px;background:#fff;min-width:74px;text-align:center;font-weight:800;margin-top:2px;}
.right-meta{display:flex;gap:12px;}
.info-grid{border:1.5px solid #334155;background:#fff;margin-bottom:10px;font-size:11.5px;}
.info-row{display:flex;border-bottom:1px solid #64748b;}
.info-row:last-child{border-bottom:none;}
.info-cell{padding:4px 8px;display:flex;gap:6px;align-items:center;border-right:1px solid #64748b;}
.info-cell:last-child{border-right:none;}
.info-lbl{font-weight:700;color:#334155;white-space:nowrap;}
.info-val{font-weight:700;color:#0f172a;}
.marks-tbl{width:100%;border-collapse:collapse;background:rgba(255,255,255,0.86);margin-bottom:12px;font-size:11.5px;}
.marks-tbl th,.marks-tbl td{border:1.5px solid #334155;padding:4px 6px;text-align:center;}
.marks-tbl thead th{background:#e2e8f0;color:#1e293b;font-weight:800;}
.marks-tbl .exam-hdr{color:#b91c1c;font-size:12px;letter-spacing:0.4px;}
.marks-tbl .sub-col{color:#b91c1c;font-size:14px;width:22%;}
.marks-tbl .obt-banner th{background:#f1f5f9;font-style:italic;font-weight:800;font-size:11px;}
.marks-tbl .sub-name{text-align:left;font-weight:800;color:#1e293b;padding-left:8px;}
.marks-tbl .tot-cell,.marks-tbl .grade-cell{font-weight:800;color:#0f172a;}
.marks-tbl .grand-row td{background:#f8fafc;font-weight:900;color:#b91c1c;}
.marks-tbl .grade-subhdr td{background:#dbeafe;font-weight:900;color:#1e293b;letter-spacing:0.8px;}
.summary-tbl{width:100%;border-collapse:collapse;background:rgba(255,255,255,0.9);margin-bottom:10px;font-size:11px;}
.summary-tbl th,.summary-tbl td{border:1.5px solid #334155;padding:4px 8px;text-align:center;}
.summary-tbl thead th{background:#e2e8f0;color:#b91c1c;font-weight:800;}
.summary-tbl .sum-lbl{text-align:left;font-weight:800;color:#b91c1c;width:20%;background:#f8fafc;}
.summary-tbl .sum-val{font-weight:700;color:#0f172a;}
.footer-zone{position:relative;z-index:1;margin-top:8px;}
.congrats{text-align:center;font-size:13px;font-weight:800;color:#1e293b;margin-bottom:6px;}
.promo-row{display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-bottom:18px;}
.sig-row{display:flex;justify-content:space-between;align-items:flex-end;padding:0 10px;}
.sig-box{text-align:center;min-width:170px;}
.sig-img-wrap{height:44px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:3px;}
.sig-img-wrap img{max-height:42px;max-width:150px;object-fit:contain;}
.sig-title{font-size:11px;font-weight:800;color:#b91c1c;text-transform:uppercase;}
.sig-sub{font-size:10px;font-weight:700;color:#1e3a8a;}
@media print{
  body{background:#fff;padding:0;}
  .sheet{width:100%;min-height:282mm;box-shadow:none;margin:0;}
  @page{size:A4 portrait;margin:6mm;}
}
</style>
</head>
<body>
<div class="sheet">
  ${schoolLogo ? `<div class="watermark"><img src="${schoolLogo}" alt=""/></div>` : ''}
  <div class="content">
    <div class="header">
      <div class="logo-box">
        ${schoolLogo ? `<img src="${schoolLogo}" alt="Logo"/>` : '<span style="font-size:40px;">🏫</span>'}
      </div>
      <div class="school-head">
        <div class="school-name">${schoolName}</div>
        ${schoolAddress ? `<div class="school-addr">${schoolAddress}</div>` : ''}
        <div class="session-line">Session-${session}</div>
      </div>
    </div>

    <div class="ms-badge-wrap"><span class="ms-badge">MARK-SHEET</span></div>

    <div class="top-meta">
      <div>
        <div>Roll No.</div>
        <div class="meta-box">${rollNo || '—'}</div>
      </div>
      <div class="right-meta">
        <div>
          <div style="text-align:center;">Class</div>
          <div class="meta-box">${courseName}</div>
        </div>
        <div>
          <div style="text-align:center;">Section</div>
          <div class="meta-box">${sectionLabel}</div>
        </div>
      </div>
    </div>

    <div class="info-grid">
      <div class="info-row">
        <div class="info-cell" style="flex:1;"><span class="info-lbl">Students Name:</span><span class="info-val">${student?.fullName || '—'}</span></div>
      </div>
      <div class="info-row">
        <div class="info-cell" style="flex:1;"><span class="info-lbl">Father's Name:</span><span class="info-val">${student?.fatherName || '—'}</span></div>
        <div class="info-cell" style="flex:1;"><span class="info-lbl">Mother's Name:</span><span class="info-val">${student?.motherName || '—'}</span></div>
      </div>
      <div class="info-row">
        <div class="info-cell" style="flex:1;"><span class="info-lbl">Medium:</span><span class="info-val">${student?.medium || 'English'}</span></div>
        <div class="info-cell" style="flex:1;"><span class="info-lbl">Samagra ID:</span><span class="info-val">${student?.samagraId || '—'}</span></div>
      </div>
      <div class="info-row">
        <div class="info-cell" style="flex:1.2;"><span class="info-lbl">Date of Birth:</span><span class="info-val">${formatShortDob(student?.dob)}</span></div>
        <div class="info-cell" style="flex:0.8;"><span class="info-lbl">Gender:</span><span class="info-val">${student?.gender === 'FEMALE' ? 'F' : student?.gender === 'MALE' ? 'M' : (student?.gender || '—')}</span></div>
        <div class="info-cell" style="flex:1;"><span class="info-lbl">Adm No:</span><span class="info-val">${student?.scholarNo || student?.studentId || '—'}</span></div>
      </div>
    </div>

    ${marksTableHtml}

    <table class="summary-tbl">
      <thead>
        <tr>
          <th class="sum-lbl"></th>
          <th>QUARTERLY RESULT</th>
          <th>HALF YEARLY RESULT</th>
          <th>ANNUAL RESULT</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="sum-lbl">RESULT</td>
          <td class="sum-val">${summary.quarterly.result}</td>
          <td class="sum-val">${summary.halfYearly.result}</td>
          <td class="sum-val">${summary.annual.result}</td>
        </tr>
        <tr>
          <td class="sum-lbl">PERCENTAGE</td>
          <td class="sum-val">${summary.quarterly.totalMax > 0 ? summary.quarterly.percentage + '%' : '—'}</td>
          <td class="sum-val">${summary.halfYearly.totalMax > 0 ? summary.halfYearly.percentage + '%' : '—'}</td>
          <td class="sum-val">${summary.annual.totalMax > 0 ? summary.annual.percentage + '%' : '—'}</td>
        </tr>
        <tr>
          <td class="sum-lbl">DIVISION</td>
          <td class="sum-val">${summary.quarterly.division}</td>
          <td class="sum-val">${summary.halfYearly.division}</td>
          <td class="sum-val">${summary.annual.division}</td>
        </tr>
        <tr>
          <td class="sum-lbl">GRADE</td>
          <td class="sum-val">${summary.quarterly.grade}</td>
          <td class="sum-val">${summary.halfYearly.grade}</td>
          <td class="sum-val">${summary.annual.grade}</td>
        </tr>
        <tr>
          <td class="sum-lbl">RANK</td>
          <td class="sum-val">${summary.quarterly.rank || ''}</td>
          <td class="sum-val">${summary.halfYearly.rank || ''}</td>
          <td class="sum-val">${summary.annual.rank || ''}</td>
        </tr>
        <tr>
          <td class="sum-lbl">REMARKS</td>
          <td class="sum-val" style="font-size:10px;">${summary.quarterly.remarks || ''}</td>
          <td class="sum-val" style="font-size:10px;">${summary.halfYearly.remarks || ''}</td>
          <td class="sum-val" style="font-size:10px;">${summary.annual.remarks || ''}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="footer-zone">
    <div class="congrats">Congratulation!</div>
    <div class="promo-row">
      <div>Promoted to class: <span style="text-decoration:underline;font-weight:800;">${promotedToClass || '________'}</span></div>
      <div>Date of Marksheet: <span style="text-decoration:underline;font-weight:800;">${marksheetDate ? formatShortDob(marksheetDate) : '________'}</span></div>
      <div>School Will Reopen on: <span style="text-decoration:underline;font-weight:800;">${reopenDate || '________'}</span></div>
    </div>
    <div class="sig-row">
      <div class="sig-box">
        <div class="sig-img-wrap"></div>
        <div class="sig-title">CLASS TEACHER</div>
      </div>
      <div class="sig-box">
        <div class="sig-img-wrap">
          ${directorSign ? `<img src="${directorSign}" alt="Principal Signature"/>` : ''}
        </div>
        <div class="sig-title">HEAD MASTER / PRINCIPAL</div>
        <div class="sig-sub">${schoolName}</div>
      </div>
    </div>
  </div>
</div>
<script>window.onload=function(){window.print()}</script>
</body>
</html>`
}

export function openMarksheetPrintWindow(data: MarksheetPrintPayload) {
  const html = generateMarksheetHTML(data)
  const win = window.open('', '_blank', 'width=950,height=800')
  if (!win) {
    alert('Please allow popups to download/print the Marksheet PDF.')
    return
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
}

export async function downloadMarksheetDOCX(data: MarksheetPrintPayload) {
  const { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, WidthType, AlignmentType } = await import('docx')

  const { tenant, student, courseName, batchName, session, templateGroup, rollNo, academicMarks, coScholasticGrades, summary, promotedToClass, reopenDate, marksheetDate } = data
  const schoolName = tenant?.name || 'School Name'
  const schoolAddress = tenant?.address || ''
  const sectionLabel = batchName ? batchName.replace(/^.*section\s*/i, '').replace(/^.*-\s*/, '').trim() || 'A' : 'A'

  const cell = (text: string, bold = false, align: any = AlignmentType.CENTER) =>
    new TableCell({
      children: [new Paragraph({ alignment: align, children: [new TextRun({ text: String(text ?? ''), bold, size: 18 })] })],
    })

  const headerRow =
    templateGroup === 'PRE_PRIMARY'
      ? new TableRow({
          children: [
            cell('Subject', true, AlignmentType.LEFT),
            cell('Q-Written', true), cell('Q-Oral', true), cell('Q-Total', true),
            cell('HY-Written', true), cell('HY-Oral', true), cell('HY-Total', true),
            cell('A-Written', true), cell('A-Oral', true), cell('A-Total', true),
          ],
        })
      : new TableRow({
          children: [
            cell('Subject', true, AlignmentType.LEFT),
            cell('Q Max', true), cell('Q Obt', true), cell('Q Grade', true),
            cell('HY Max', true), cell('HY Obt', true), cell('HY Grade', true),
            cell('A Max', true), cell('A Obt', true), cell('A Grade', true),
          ],
        })

  const subjectRows = academicMarks.map((m) => {
    const q = getRowTotalAndGrade(templateGroup, m, 'q')
    const hy = getRowTotalAndGrade(templateGroup, m, 'hy')
    const a = getRowTotalAndGrade(templateGroup, m, 'a')
    if (templateGroup === 'PRE_PRIMARY') {
      return new TableRow({
        children: [
          cell(m.subject, true, AlignmentType.LEFT),
          cell(String(m.qWritten ?? '')), cell(String(m.qOral ?? '')), cell(q.hasValue ? String(q.obtained) : '', true),
          cell(String(m.hyWritten ?? '')), cell(String(m.hyOral ?? '')), cell(hy.hasValue ? String(hy.obtained) : '', true),
          cell(String(m.aWritten ?? '')), cell(String(m.aOral ?? '')), cell(a.hasValue ? String(a.obtained) : '', true),
        ],
      })
    }
    return new TableRow({
      children: [
        cell(m.subject, true, AlignmentType.LEFT),
        cell(String(q.max)), cell(q.hasValue ? String(q.obtained) : '', true), cell(q.grade, true),
        cell(String(hy.max)), cell(hy.hasValue ? String(hy.obtained) : '', true), cell(hy.grade, true),
        cell(String(a.max)), cell(a.hasValue ? String(a.obtained) : '', true), cell(a.grade, true),
      ],
    })
  })

  const coRows = coScholasticGrades.map(
    (c) =>
      new TableRow({
        children: [
          cell(c.subject, true, AlignmentType.LEFT),
          cell(''), cell(''), cell(c.qGrade || '', true),
          cell(''), cell(''), cell(c.hyGrade || '', true),
          cell(''), cell(''), cell(c.aGrade || '', true),
        ],
      })
  )

  const summaryRows = [
    ['RESULT', summary.quarterly.result, summary.halfYearly.result, summary.annual.result],
    ['PERCENTAGE', summary.quarterly.totalMax > 0 ? `${summary.quarterly.percentage}%` : '—', summary.halfYearly.totalMax > 0 ? `${summary.halfYearly.percentage}%` : '—', summary.annual.totalMax > 0 ? `${summary.annual.percentage}%` : '—'],
    ['DIVISION', summary.quarterly.division, summary.halfYearly.division, summary.annual.division],
    ['GRADE', summary.quarterly.grade, summary.halfYearly.grade, summary.annual.grade],
    ['RANK', summary.quarterly.rank || '', summary.halfYearly.rank || '', summary.annual.rank || ''],
    ['REMARKS', summary.quarterly.remarks || '', summary.halfYearly.remarks || '', summary.annual.remarks || ''],
  ].map(([lbl, q, hy, a]) => new TableRow({ children: [cell(lbl, true, AlignmentType.LEFT), cell(q), cell(hy), cell(a)] }))

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: schoolName.toUpperCase(), bold: true, size: 32, color: 'B91C1C' })] }),
          ...(schoolAddress ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: schoolAddress, size: 20 })] })] : []),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Session-${session}  |  MARK-SHEET`, bold: true, size: 24, color: '1E3A8A' })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: `Roll No: ${rollNo}   |   Class: ${courseName} (${sectionLabel})   |   Adm No: ${student?.scholarNo || '—'}`, bold: true, size: 20 })] }),
          new Paragraph({ children: [new TextRun({ text: `Student: ${student?.fullName || '—'}   |   Father: ${student?.fatherName || '—'}   |   Mother: ${student?.motherName || '—'}`, size: 20 })] }),
          new Paragraph({ children: [new TextRun({ text: `DOB: ${formatShortDob(student?.dob)}   |   Medium: ${student?.medium || 'English'}   |   Samagra ID: ${student?.samagraId || '—'}`, size: 20 })] }),
          new Paragraph({ text: '' }),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...subjectRows, ...coRows] }),
          new Paragraph({ text: '' }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [cell('', true), cell('QUARTERLY RESULT', true), cell('HALF YEARLY RESULT', true), cell('ANNUAL RESULT', true)] }),
              ...summaryRows,
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Congratulation!', bold: true, size: 22 })] }),
          new Paragraph({ children: [new TextRun({ text: `Promoted to class: ${promotedToClass || '________'}    |    Date of Marksheet: ${marksheetDate ? formatShortDob(marksheetDate) : '________'}    |    School Will Reopen on: ${reopenDate || '________'}`, bold: true, size: 20 })] }),
        ],
      },
    ],
  })

  const blob = await Packer.toBlob(doc)
  const fileName = `Marksheet_${(student?.fullName || 'Student').replace(/\s+/g, '_')}_${courseName.replace(/\s+/g, '_')}.docx`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
