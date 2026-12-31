// src/app/api/v1/invitations/mine/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getRoleLabelFa } from '@/lib/auth/capabilities'
import { listMyPendingInvitations } from '@/lib/tenants/invitations'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const invitations = await listMyPendingInvitations(session.phoneNumber)
  return NextResponse.json({
    invitations: invitations.map((inv) => ({
      ...inv,
      roleLabelFa: getRoleLabelFa(inv.role),
    })),
  })
}
