import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, requireWriteAccess } from '@/app/api/middleware'
import { prisma } from '@/lib/prisma'
import { ensureAnnualRolloverIfDue, runSessionBackupAndRollover } from '@/lib/sessionRollover'

export const dynamic = 'force-dynamic'

// GET /api/session-backup — auto-checks April 1st rollover if due, then lists all session backups
export async function GET(req: NextRequest) {
  const { error, user } = requireAuth(req)
  if (error) return error

  try {
    const autoRollover = await ensureAnnualRolloverIfDue(user!.tenantId)

    const [tenant, backups] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: user!.tenantId },
        select: { currentSession: true, name: true },
      }),
      prisma.sessionBackup.findMany({
        where: { tenantId: user!.tenantId },
        orderBy: { session: 'desc' },
      }),
    ])

    return NextResponse.json({
      success: true,
      currentSession: tenant?.currentSession || '2026-27',
      autoRolledOver: Boolean(autoRollover && !autoRollover.alreadyRolledOver),
      data: backups,
    })
  } catch (err) {
    console.error('Fetch session backups error:', err)
    return NextResponse.json({ error: 'Failed to fetch session backups' }, { status: 500 })
  }
}

// POST /api/session-backup — create backup snapshot OR execute backup + classwise promotion to next session
export async function POST(req: NextRequest) {
  const { error, user } = requireWriteAccess(req)
  if (error) return error

  if (user!.role !== 'SUPER_ADMIN' && user!.role !== 'COACHING_ADMIN') {
    return NextResponse.json({ error: 'Only Super Admin can run Session Backup & Promotion' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { closingSession, promoteStudents = false } = body

    const tenant = await prisma.tenant.findUnique({
      where: { id: user!.tenantId },
      select: { currentSession: true },
    })

    const targetSession = closingSession || tenant?.currentSession || '2026-27'

    const result = await runSessionBackupAndRollover({
      tenantId: user!.tenantId,
      closingSession: targetSession,
      promoteStudents: Boolean(promoteStudents),
      userId: user!.userId,
    })

    return NextResponse.json({ success: true, ...result })
  } catch (err: any) {
    console.error('Run session backup error:', err)
    return NextResponse.json({ error: err.message || 'Failed to run session backup' }, { status: 500 })
  }
}
