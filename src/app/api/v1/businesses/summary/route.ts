// src/app/api/v1/businesses/summary/route.ts
// Multi-business portfolio rollup counts strictly scoped to caller's active memberships.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSessionFromRequest } from '@/lib/auth/session'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { isBranchScopedMember } from '@/lib/auth/capabilities'
import { listAllBookingsInMemory } from '@/lib/bookings/store'
import { listBusinessesForUser } from '@/lib/tenants/repository'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const businesses = await listBusinessesForUser(session.id)
  if (businesses.length === 0) {
    return NextResponse.json({ summaries: [] })
  }

  const now = new Date()
  const dbReady = await isDatabaseReady()

  if (!dbReady) {
    const allBookings = listAllBookingsInMemory()
    const summaries = businesses.map((biz) => {
      const bizBookings = allBookings.filter((b) => {
        if (b.businessId !== biz.id) return false
        if (
          isBranchScopedMember({ role: biz.myRole, branchId: biz.myBranchId }) &&
          b.branchId &&
          b.branchId !== biz.myBranchId
        ) {
          return false
        }
        if (biz.myRole === 'STAFF' && b.staffMemberId && b.staffMemberId !== biz.myMemberId) {
          return false
        }
        return true
      })

      return {
        businessId: biz.id,
        name: biz.name,
        slug: biz.slug,
        myRole: biz.myRole,
        roleLabelFa: biz.roleLabelFa,
        myBranchName: biz.myBranchName,
        upcomingCount: bizBookings.filter((b) => b.status === 'confirmed' && b.startTime >= now).length,
        pendingApprovalCount: bizBookings.filter((b) => b.status === 'PENDING_APPROVAL').length,
        cancelledCount: bizBookings.filter(
          (b) => b.status === 'cancelled' || b.status === 'rejected',
        ).length,
        totalCount: bizBookings.length,
      }
    })
    return NextResponse.json({ summaries })
  }

  const summaries = await Promise.all(
    businesses.map(async (biz) => {
      const scopedBranch = isBranchScopedMember({
        role: biz.myRole,
        branchId: biz.myBranchId,
      })
        ? biz.myBranchId
        : null

      const baseWhere = {
        businessId: biz.id,
        ...(scopedBranch ? { branchId: scopedBranch } : {}),
        ...(biz.myRole === 'STAFF' && biz.myMemberId
          ? { staffMemberId: biz.myMemberId }
          : {}),
      }

      const [upcomingCount, pendingApprovalCount, cancelledCount, totalCount] =
        await Promise.all([
          prisma.booking.count({
            where: { ...baseWhere, status: 'confirmed', startTime: { gte: now } },
          }),
          prisma.booking.count({
            where: { ...baseWhere, status: 'PENDING_APPROVAL' },
          }),
          prisma.booking.count({
            where: { ...baseWhere, status: { in: ['cancelled', 'rejected'] } },
          }),
          prisma.booking.count({ where: baseWhere }),
        ])

      return {
        businessId: biz.id,
        name: biz.name,
        slug: biz.slug,
        myRole: biz.myRole,
        roleLabelFa: biz.roleLabelFa,
        myBranchName: biz.myBranchName,
        upcomingCount,
        pendingApprovalCount,
        cancelledCount,
        totalCount,
      }
    }),
  )

  return NextResponse.json({ summaries })
}
