import { prisma } from '@/lib/prisma'
import { getNextPromotedClass } from '@/lib/marksheetUtils'

export function getAcademicSessionForDate(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = date.getMonth() // 0 = Jan, 3 = Apr
  const startYear = month >= 3 ? year : year - 1
  return `${startYear}-${String(startYear + 1).slice(-2)}`
}

export function getNextSession(session: string): string {
  const match = session.match(/^(\d{4})-(\d{2})$/)
  if (!match) return '2027-28'
  const start = parseInt(match[1], 10) + 1
  return `${start}-${String(start + 1).slice(-2)}`
}

export function getSessionCutoffDate(session: string): Date {
  const match = session.match(/^(\d{4})-(\d{2})$/)
  const startYear = match ? parseInt(match[1], 10) : 2026
  // 31st March of the closing year
  return new Date(Date.UTC(startYear + 1, 2, 31, 23, 59, 59))
}

function normalizeClassToken(name: string): string {
  const s = (name || '').trim().toLowerCase()
  if (/\bnurs[ae]ry\b/.test(s)) return 'nursery'
  if (/\bl\.?\s*k\.?\s*g\.?\b/.test(s)) return 'lkg'
  if (/\bu\.?\s*k\.?\s*g\.?\b/.test(s)) return 'ukg'
  const numMatch = s.match(/\b(1[0-2]|[1-9])(?:st|nd|rd|th)?\b/)
  if (numMatch) {
    // Preserve stream if present (e.g. "Class 11 Sci")
    const stream = /\bsci\b/i.test(s) ? ' sci' : /\bcom\b/i.test(s) ? ' com' : /\barts\b/i.test(s) ? ' arts' : ''
    return `class ${numMatch[1]}${stream}`
  }
  return s
}

function findTargetCourse(courses: any[], currentCourseName: string, promotedToClass?: string | null) {
  const activeCourses = courses.filter(c => c.isActive)

  if (promotedToClass && promotedToClass.trim()) {
    const targetToken = normalizeClassToken(promotedToClass)
    const exact = activeCourses.find(c => normalizeClassToken(c.name) === targetToken)
    if (exact) return exact
  }

  const nextName = getNextPromotedClass(currentCourseName)
  if (!nextName) return null
  const stream = /\bsci\b/i.test(currentCourseName)
    ? ' sci'
    : /\bcom\b/i.test(currentCourseName)
    ? ' com'
    : /\barts\b/i.test(currentCourseName)
    ? ' arts'
    : ''
  const nextToken = normalizeClassToken(`${nextName}${stream}`)
  return activeCourses.find(c => normalizeClassToken(c.name) === nextToken) || null
}

export async function runSessionBackupAndRollover(opts: {
  tenantId: string
  closingSession: string
  promoteStudents: boolean
  userId?: string
}) {
  const { tenantId, closingSession, promoteStudents, userId } = opts

  const existingBackup = await prisma.sessionBackup.findUnique({
    where: { tenantId_session: { tenantId, session: closingSession } },
  })

  if (existingBackup && promoteStudents) {
    return { alreadyRolledOver: true, backup: existingBackup }
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true, currentSession: true },
  })
  if (!tenant) throw new Error('Tenant not found')

  const cutoffDate = getSessionCutoffDate(closingSession)

  const [courses, students, marksheets] = await Promise.all([
    prisma.course.findMany({
      where: { tenantId },
      include: { batches: { where: { isActive: true } } },
    }),
    prisma.student.findMany({
      where: { tenantId },
      include: {
        course: { select: { id: true, name: true, fees: true, subjects: true } },
        batch: { select: { id: true, name: true } },
        payments: {
          where: { createdAt: { lte: cutoffDate } },
          select: { id: true, receiptNo: true, amount: true, mode: true, createdAt: true },
        },
      },
      orderBy: [{ course: { name: 'asc' } }, { fullName: 'asc' }],
    }),
    prisma.marksheet.findMany({
      where: { tenantId, session: closingSession },
    }),
  ])

  const marksheetByStudent = new Map(marksheets.map(m => [m.studentId, m]))

  const backupStudents = students.map(s => {
    const ms = marksheetByStudent.get(s.id)
    const pendingFee = Math.max(0, (s.totalFee || 0) - (s.paidFee || 0))
    return {
      id: s.id,
      studentId: s.studentId,
      scholarNo: s.scholarNo,
      rfidUid: s.rfidUid,
      fullName: s.fullName,
      fatherName: s.fatherName,
      motherName: s.motherName,
      phone: s.phone,
      parentPhone: s.parentPhone,
      dob: s.dob,
      gender: s.gender,
      address: s.address,
      caste: s.caste,
      medium: s.medium,
      aadhaarNo: s.aadhaarNo,
      penId: s.penId,
      aparId: s.aparId,
      samagraId: s.samagraId,
      admissionDate: s.admissionDate,
      firstAdmissionClass: s.firstAdmissionClass,
      className: s.course?.name || '',
      sectionName: s.batch?.name || '',
      subjects: s.course?.subjects || [],
      totalFee: s.totalFee,
      paidFee: s.paidFee,
      pendingFee,
      previousDueFee: s.previousDueFee,
      status: s.status,
      tcGenerated: s.tcGenerated,
      marksheet: ms
        ? {
            rollNo: ms.rollNo,
            promotedToClass: ms.promotedToClass,
            summaryData: ms.summaryData,
            marksheetDate: ms.marksheetDate,
          }
        : null,
      paymentsCount: s.payments.length,
    }
  })

  let promotedCount = 0
  let passedOutCount = 0

  if (promoteStudents) {
    const nextSession = getNextSession(closingSession)
    const nextSessionStartMatch = nextSession.match(/^(\d{4})-/)
    const nextStartYear = nextSessionStartMatch ? parseInt(nextSessionStartMatch[1], 10) : 2027
    const aprilFirst = new Date(Date.UTC(nextStartYear, 3, 1, 12, 0, 0))

    for (const s of students) {
      if (s.status !== 'ACTIVE' || s.tcGenerated) continue

      const ms = marksheetByStudent.get(s.id)
      const targetCourse = findTargetCourse(courses, s.course?.name || '', ms?.promotedToClass)
      const previousDueFee = Math.max(0, (s.totalFee || 0) - (s.paidFee || 0))

      if (targetCourse) {
        let targetBatchId: string | null = targetCourse.batches?.[0]?.id || null
        if (!targetBatchId) {
          const createdBatch = await prisma.batch.create({
            data: {
              tenantId,
              courseId: targetCourse.id,
              name: `${targetCourse.name} – Section A`,
              isActive: true,
            },
          })
          targetBatchId = createdBatch.id
        }

        const newTotalFee = (targetCourse.fees || 0) + previousDueFee

        await prisma.student.update({
          where: { id: s.id },
          data: {
            courseId: targetCourse.id,
            batchId: targetBatchId,
            previousDueFee,
            totalFee: newTotalFee,
            paidFee: 0,
          },
        })

        // Create 6 fee installment slots for the new session starting 1st April
        const feeSlots = Array.from({ length: 6 }, (_, i) => {
          const dueDate = new Date(aprilFirst)
          dueDate.setMonth(dueDate.getMonth() + i)
          return {
            tenantId,
            studentId: s.id,
            amount: 0,
            dueDate,
            status: 'PENDING' as const,
            notes: `${nextSession} Installment ${i + 1}`,
          }
        })
        await prisma.fee.createMany({ data: feeSlots })
        promotedCount++
      } else {
        // Highest class completed — mark as PASSED
        await prisma.student.update({
          where: { id: s.id },
          data: { status: 'PASSED' },
        })
        passedOutCount++
      }
    }

    await prisma.tenant.update({
      where: { id: tenantId },
      data: { currentSession: nextSession },
    })
  }

  const backup = await prisma.sessionBackup.upsert({
    where: { tenantId_session: { tenantId, session: closingSession } },
    update: {
      cutoffDate,
      totalStudents: backupStudents.length,
      promotedCount: promoteStudents ? promotedCount : existingBackup?.promotedCount || 0,
      passedOutCount: promoteStudents ? passedOutCount : existingBackup?.passedOutCount || 0,
      backupData: {
        session: closingSession,
        cutoffDate: cutoffDate.toISOString(),
        tenantName: tenant.name,
        generatedAt: new Date().toISOString(),
        students: backupStudents,
      },
      createdBy: userId || null,
    },
    create: {
      tenantId,
      session: closingSession,
      cutoffDate,
      totalStudents: backupStudents.length,
      promotedCount,
      passedOutCount,
      backupData: {
        session: closingSession,
        cutoffDate: cutoffDate.toISOString(),
        tenantName: tenant.name,
        generatedAt: new Date().toISOString(),
        students: backupStudents,
      },
      createdBy: userId || null,
    },
  })

  return { alreadyRolledOver: false, backup, promotedCount, passedOutCount }
}

/**
 * Automatically runs the 1st April annual session rollover & backup if today's academic session
 * is ahead of tenant.currentSession (e.g., on/after 1st April 2027, 2028, ...).
 */
export async function ensureAnnualRolloverIfDue(tenantId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { currentSession: true },
  })
  if (!tenant) return null

  const activeSession = tenant.currentSession || '2026-27'
  const calendarSession = getAcademicSessionForDate(new Date())

  const activeStart = parseInt(activeSession.slice(0, 4), 10)
  const calStart = parseInt(calendarSession.slice(0, 4), 10)

  if (!isNaN(activeStart) && !isNaN(calStart) && calStart > activeStart) {
    return runSessionBackupAndRollover({
      tenantId,
      closingSession: activeSession,
      promoteStudents: true,
    })
  }
  return null
}
