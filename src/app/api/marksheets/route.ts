import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, requireWriteAccess } from '@/app/api/middleware'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

// GET /api/marksheets?courseId=...&session=...
export async function GET(req: NextRequest) {
  const { error, user } = requireAuth(req)
  if (error) return error

  try {
    const sp = new URL(req.url).searchParams
    const courseId = sp.get('courseId')
    const studentId = sp.get('studentId')
    const session = sp.get('session') || '2026-27'

    const where: any = { tenantId: user!.tenantId, session }
    if (courseId) where.courseId = courseId
    if (studentId) where.studentId = studentId

    const marksheets = await prisma.marksheet.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            scholarNo: true,
            studentId: true,
            fatherName: true,
            motherName: true,
            dob: true,
            gender: true,
            medium: true,
            samagraId: true,
            batch: { select: { name: true } },
          },
        },
        course: { select: { id: true, name: true, subjects: true } },
      },
      orderBy: { updatedAt: 'desc' },
    })

    return NextResponse.json({ success: true, data: marksheets })
  } catch (err) {
    console.error('Fetch marksheets error:', err)
    return NextResponse.json({ error: 'Failed to fetch marksheets' }, { status: 500 })
  }
}

// POST /api/marksheets — save / upsert a student's marksheet
export async function POST(req: NextRequest) {
  const { error, user } = requireWriteAccess(req)
  if (error) return error

  try {
    const body = await req.json()
    const {
      studentId,
      courseId,
      batchId,
      session = '2026-27',
      templateGroup,
      rollNo,
      marksheetDate,
      academicMarks,
      coScholasticGrades,
      summaryData,
      promotedToClass,
      reopenDate,
    } = body

    if (!studentId || !courseId || !templateGroup || !Array.isArray(academicMarks)) {
      return NextResponse.json({ error: 'Student, Class, Template Group, and Academic Marks are required' }, { status: 400 })
    }

    const marksheet = await prisma.marksheet.upsert({
      where: {
        tenantId_studentId_session: {
          tenantId: user!.tenantId,
          studentId,
          session,
        },
      },
      update: {
        courseId,
        batchId: batchId || null,
        templateGroup,
        rollNo: rollNo || null,
        marksheetDate: marksheetDate || '',
        academicMarks,
        coScholasticGrades: Array.isArray(coScholasticGrades) ? coScholasticGrades : [],
        summaryData: summaryData || {},
        promotedToClass: promotedToClass || '',
        reopenDate: reopenDate || '',
      },
      create: {
        tenantId: user!.tenantId,
        studentId,
        courseId,
        batchId: batchId || null,
        session,
        templateGroup,
        rollNo: rollNo || null,
        marksheetDate: marksheetDate || '',
        academicMarks,
        coScholasticGrades: Array.isArray(coScholasticGrades) ? coScholasticGrades : [],
        summaryData: summaryData || {},
        promotedToClass: promotedToClass || '',
        reopenDate: reopenDate || '',
      },
    })

    return NextResponse.json({ success: true, data: marksheet })
  } catch (err) {
    console.error('Save marksheet error:', err)
    return NextResponse.json({ error: 'Failed to save marksheet' }, { status: 500 })
  }
}

// PATCH /api/marksheets — publish / schedule publishDate / unpublish marksheets to Parent Portal
export async function PATCH(req: NextRequest) {
  const { error, user } = requireWriteAccess(req)
  if (error) return error

  try {
    const body = await req.json()
    const { action, marksheetIds, publishDate } = body

    if (!action || !Array.isArray(marksheetIds) || marksheetIds.length === 0) {
      return NextResponse.json({ error: 'action and marksheetIds are required' }, { status: 400 })
    }

    if (action === 'publish') {
      const resolvedDate = publishDate ? new Date(`${publishDate}T00:00:00.000+05:30`) : new Date()
      await prisma.marksheet.updateMany({
        where: {
          id: { in: marksheetIds },
          tenantId: user!.tenantId,
        },
        data: {
          isPublished: true,
          publishDate: resolvedDate,
          publishedAt: new Date(),
        },
      })
    } else if (action === 'unpublish') {
      await prisma.marksheet.updateMany({
        where: {
          id: { in: marksheetIds },
          tenantId: user!.tenantId,
        },
        data: {
          isPublished: false,
          publishDate: null,
        },
      })
    } else {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 })
    }

    return NextResponse.json({ success: true, message: 'Marksheets updated successfully' })
  } catch (err) {
    console.error('Publish marksheets error:', err)
    return NextResponse.json({ error: 'Failed to update marksheet publish status' }, { status: 500 })
  }
}
