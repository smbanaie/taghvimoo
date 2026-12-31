// src/lib/tenants/invitations.ts
// Verified team invitation lifecycle supporting both Prisma DB and globalThis in-memory store.
// Replaces silent provisioning of unverified synthetic accounts with explicit
// PENDING -> ACCEPTED / DECLINED / REVOKED / EXPIRED invitations bound to normalized phone.

import crypto from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { canActorGrantRole, isBranchScopedMember } from '@/lib/auth/capabilities'
import { seedAvailabilityInMemory } from '@/lib/availability/store'
import { normalizeIranianPhone } from '@/lib/phone'
import { getBusinessById, requireBusinessRole } from './repository'
import { getTenantMemState } from './store'
import type {
  BusinessInvitationRecord,
  BusinessInvitationStatusValue,
  BusinessMemberRecord,
  BusinessMemberRoleValue,
} from './types'

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

function generateInviteToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(24).toString('base64url')
  return { rawToken, tokenHash: hashInviteToken(rawToken) }
}

function isExpired(inv: { status: string; expiresAt: Date }): boolean {
  return inv.status === 'PENDING' && inv.expiresAt.getTime() < Date.now()
}

export async function createBusinessInvitation(params: {
  businessId: string
  actorUserId: string
  phoneNumber: string
  displayName: string
  specialtyTitle?: string
  branchId?: string | null
  role: BusinessMemberRoleValue
  isBookable?: boolean
}): Promise<{
  invitation?: BusinessInvitationRecord
  inviteToken?: string
  error?: string
  status?: number
  isEscalationAttempt?: boolean
  actorRole?: BusinessMemberRoleValue
}> {
  const actor = await requireBusinessRole(params.businessId, params.actorUserId, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!actor) {
    return {
      error: 'دسترسی غیرمجاز برای دعوت اعضای تیم.',
      status: 403,
      isEscalationAttempt: true,
    }
  }

  const normalizedPhone = normalizeIranianPhone(params.phoneNumber)
  if (!/^\+989\d{9}$/.test(normalizedPhone)) {
    return {
      error: 'شماره همراه معتبر نیست (مثال: ۰۹۱۲۱۲۳۴۵۶۷).',
      status: 400,
    }
  }

  const effectiveBranchId =
    params.branchId?.trim() || (isBranchScopedMember(actor) ? actor.branchId : null)

  const grantCheck = canActorGrantRole({
    actor,
    targetRole: params.role,
    targetBranchId: effectiveBranchId,
  })
  if (!grantCheck.allowed) {
    return {
      error: grantCheck.reason || 'شما مجوز دعوت با این سطح دسترسی را ندارید.',
      status: 403,
      isEscalationAttempt: true,
      actorRole: actor.role,
    }
  }

  const { rawToken, tokenHash } = generateInviteToken()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS)

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const biz = state.businesses.get(params.businessId)
    if (!biz) return { error: 'کسب‌وکار یافت نشد.', status: 404 }

    const existingMember = Array.from(state.members.values()).find(
      (m) =>
        m.businessId === params.businessId &&
        m.isActive &&
        m.phoneNumber &&
        normalizeIranianPhone(m.phoneNumber) === normalizedPhone,
    )
    if (existingMember) {
      return {
        error: 'کاربر با این شماره هم‌اکنون عضو فعال کسب‌وکار است.',
        status: 409,
      }
    }

    const dupInvite = Array.from(state.invitations.values()).find(
      (inv) =>
        inv.businessId === params.businessId &&
        inv.phoneNumber === normalizedPhone &&
        inv.status === 'PENDING' &&
        !isExpired(inv),
    )
    if (dupInvite) {
      return {
        error: 'یک دعوت‌نامهٔ فعال برای این شماره وجود دارد. می‌توانید آن را مجدداً ارسال یا لغو کنید.',
        status: 409,
      }
    }

    const branch = effectiveBranchId ? state.branches.get(effectiveBranchId) ?? null : null
    const inv: BusinessInvitationRecord = {
      id: crypto.randomUUID(),
      businessId: params.businessId,
      businessName: biz.name,
      branchId: effectiveBranchId,
      branchName: branch?.name ?? null,
      phoneNumber: normalizedPhone,
      displayName: params.displayName.trim(),
      specialtyTitle: params.specialtyTitle?.trim() || '',
      role: params.role,
      isBookable: params.isBookable ?? params.role === 'STAFF',
      status: 'PENDING',
      invitedByMemberId: actor.id,
      invitedByName: actor.displayName,
      acceptedByUserId: null,
      expiresAt,
      acceptedAt: null,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    state.invitations.set(inv.id, inv)
    return { invitation: inv, inviteToken: rawToken, actorRole: actor.role }
  }

  const existingUser = await prisma.user.findUnique({
    where: { phoneNumber: normalizedPhone },
    select: { id: true },
  })
  if (existingUser) {
    const existingMember = await prisma.businessMember.findUnique({
      where: {
        businessId_userId: { businessId: params.businessId, userId: existingUser.id },
      },
      select: { isActive: true },
    })
    if (existingMember?.isActive) {
      return {
        error: 'کاربر با این شماره هم‌اکنون عضو فعال کسب‌وکار است.',
        status: 409,
      }
    }
  }

  const dupInvite = await prisma.businessInvitation.findFirst({
    where: {
      businessId: params.businessId,
      phoneNumber: normalizedPhone,
      status: 'PENDING',
      expiresAt: { gt: now },
    },
    select: { id: true },
  })
  if (dupInvite) {
    return {
      error: 'یک دعوت‌نامهٔ فعال برای این شماره وجود دارد. می‌توانید آن را مجدداً ارسال یا لغو کنید.',
      status: 409,
    }
  }

  const created = await prisma.businessInvitation.create({
    data: {
      businessId: params.businessId,
      branchId: effectiveBranchId,
      phoneNumber: normalizedPhone,
      displayName: params.displayName.trim(),
      specialtyTitle: params.specialtyTitle?.trim() || null,
      role: params.role,
      isBookable: params.isBookable ?? params.role === 'STAFF',
      tokenHash,
      status: 'PENDING',
      invitedByMemberId: actor.id.startsWith('implicit-owner-') ? null : actor.id,
      expiresAt,
    },
    include: {
      business: { select: { name: true } },
      branch: { select: { name: true } },
      invitedByMember: { select: { displayName: true } },
    },
  })

  return {
    inviteToken: rawToken,
    actorRole: actor.role,
    invitation: {
      id: created.id,
      businessId: created.businessId,
      businessName: created.business.name,
      branchId: created.branchId,
      branchName: created.branch?.name ?? null,
      phoneNumber: created.phoneNumber,
      displayName: created.displayName,
      specialtyTitle: created.specialtyTitle || '',
      role: created.role as BusinessMemberRoleValue,
      isBookable: created.isBookable,
      status: created.status as BusinessInvitationStatusValue,
      invitedByMemberId: created.invitedByMemberId,
      invitedByName: created.invitedByMember?.displayName ?? null,
      acceptedByUserId: created.acceptedByUserId,
      expiresAt: created.expiresAt,
      acceptedAt: created.acceptedAt,
      revokedAt: created.revokedAt,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    },
  }
}

export async function listInvitationsForBusiness(
  businessId: string,
  actorUserId: string,
): Promise<{ invitations?: BusinessInvitationRecord[]; error?: string; status?: number }> {
  const actor = await requireBusinessRole(businessId, actorUserId, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!actor) {
    return { error: 'دسترسی غیرمجاز به فهرست دعوت‌نامه‌ها.', status: 403 }
  }

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const list = Array.from(state.invitations.values())
      .filter((inv) => {
        if (inv.businessId !== businessId) return false
        if (isBranchScopedMember(actor) && inv.branchId !== actor.branchId) return false
        return true
      })
      .map((inv) => ({
        ...inv,
        status: isExpired(inv) ? ('EXPIRED' as const) : inv.status,
      }))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    return { invitations: list }
  }

  const rows = await prisma.businessInvitation.findMany({
    where: {
      businessId,
      ...(isBranchScopedMember(actor) ? { branchId: actor.branchId } : {}),
    },
    include: {
      business: { select: { name: true } },
      branch: { select: { name: true } },
      invitedByMember: { select: { displayName: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return {
    invitations: rows.map((r) => ({
      id: r.id,
      businessId: r.businessId,
      businessName: r.business.name,
      branchId: r.branchId,
      branchName: r.branch?.name ?? null,
      phoneNumber: r.phoneNumber,
      displayName: r.displayName,
      specialtyTitle: r.specialtyTitle || '',
      role: r.role as BusinessMemberRoleValue,
      isBookable: r.isBookable,
      status: (isExpired(r) ? 'EXPIRED' : r.status) as BusinessInvitationStatusValue,
      invitedByMemberId: r.invitedByMemberId,
      invitedByName: r.invitedByMember?.displayName ?? null,
      acceptedByUserId: r.acceptedByUserId,
      expiresAt: r.expiresAt,
      acceptedAt: r.acceptedAt,
      revokedAt: r.revokedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
  }
}

export async function listMyPendingInvitations(
  userPhone: string,
): Promise<BusinessInvitationRecord[]> {
  const normalizedPhone = normalizeIranianPhone(userPhone)
  if (!normalizedPhone) return []
  const now = new Date()

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    return Array.from(state.invitations.values())
      .filter(
        (inv) =>
          inv.phoneNumber === normalizedPhone &&
          inv.status === 'PENDING' &&
          inv.expiresAt > now,
      )
      .map((inv) => ({
        ...inv,
        businessName: state.businesses.get(inv.businessId)?.name || inv.businessName,
        branchName: inv.branchId
          ? state.branches.get(inv.branchId)?.name ?? inv.branchName ?? null
          : null,
      }))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }

  const rows = await prisma.businessInvitation.findMany({
    where: {
      phoneNumber: normalizedPhone,
      status: 'PENDING',
      expiresAt: { gt: now },
    },
    include: {
      business: { select: { name: true } },
      branch: { select: { name: true } },
      invitedByMember: { select: { displayName: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  return rows.map((r) => ({
    id: r.id,
    businessId: r.businessId,
    businessName: r.business.name,
    branchId: r.branchId,
    branchName: r.branch?.name ?? null,
    phoneNumber: r.phoneNumber,
    displayName: r.displayName,
    specialtyTitle: r.specialtyTitle || '',
    role: r.role as BusinessMemberRoleValue,
    isBookable: r.isBookable,
    status: r.status as BusinessInvitationStatusValue,
    invitedByMemberId: r.invitedByMemberId,
    invitedByName: r.invitedByMember?.displayName ?? null,
    acceptedByUserId: r.acceptedByUserId,
    expiresAt: r.expiresAt,
    acceptedAt: r.acceptedAt,
    revokedAt: r.revokedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }))
}

export async function resendBusinessInvitation(params: {
  businessId: string
  inviteId: string
  actorUserId: string
}): Promise<{
  invitation?: BusinessInvitationRecord
  inviteToken?: string
  actorRole?: BusinessMemberRoleValue
  error?: string
  status?: number
}> {
  const actor = await requireBusinessRole(params.businessId, params.actorUserId, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!actor) return { error: 'دسترسی غیرمجاز.', status: 403 }

  const { rawToken, tokenHash } = generateInviteToken()
  const now = new Date()
  const nextExpiry = new Date(now.getTime() + INVITE_TTL_MS)

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const inv = state.invitations.get(params.inviteId)
    if (!inv || inv.businessId !== params.businessId) {
      return { error: 'دعوت‌نامه یافت نشد.', status: 404 }
    }
    if (isBranchScopedMember(actor) && inv.branchId !== actor.branchId) {
      return { error: 'دسترسی غیرمجاز به دعوت‌نامهٔ شعبهٔ دیگر.', status: 403 }
    }
    if (inv.status === 'ACCEPTED') {
      return { error: 'این دعوت‌نامه قبلاً پذیرفته شده است.', status: 409 }
    }
    const updated: BusinessInvitationRecord = {
      ...inv,
      status: 'PENDING',
      expiresAt: nextExpiry,
      revokedAt: null,
      updatedAt: now,
    }
    state.invitations.set(inv.id, updated)
    return { invitation: updated, inviteToken: rawToken, actorRole: actor.role }
  }

  const existing = await prisma.businessInvitation.findFirst({
    where: { id: params.inviteId, businessId: params.businessId },
  })
  if (!existing) return { error: 'دعوت‌نامه یافت نشد.', status: 404 }
  if (isBranchScopedMember(actor) && existing.branchId !== actor.branchId) {
    return { error: 'دسترسی غیرمجاز به دعوت‌نامهٔ شعبهٔ دیگر.', status: 403 }
  }
  if (existing.status === 'ACCEPTED') {
    return { error: 'این دعوت‌نامه قبلاً پذیرفته شده است.', status: 409 }
  }

  const updated = await prisma.businessInvitation.update({
    where: { id: existing.id },
    data: {
      tokenHash,
      status: 'PENDING',
      expiresAt: nextExpiry,
      revokedAt: null,
    },
    include: {
      business: { select: { name: true } },
      branch: { select: { name: true } },
      invitedByMember: { select: { displayName: true } },
    },
  })

  return {
    inviteToken: rawToken,
    actorRole: actor.role,
    invitation: {
      id: updated.id,
      businessId: updated.businessId,
      businessName: updated.business.name,
      branchId: updated.branchId,
      branchName: updated.branch?.name ?? null,
      phoneNumber: updated.phoneNumber,
      displayName: updated.displayName,
      specialtyTitle: updated.specialtyTitle || '',
      role: updated.role as BusinessMemberRoleValue,
      isBookable: updated.isBookable,
      status: updated.status as BusinessInvitationStatusValue,
      invitedByMemberId: updated.invitedByMemberId,
      invitedByName: updated.invitedByMember?.displayName ?? null,
      acceptedByUserId: updated.acceptedByUserId,
      expiresAt: updated.expiresAt,
      acceptedAt: updated.acceptedAt,
      revokedAt: updated.revokedAt,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    },
  }
}

export async function revokeBusinessInvitation(params: {
  businessId: string
  inviteId: string
  actorUserId: string
}): Promise<{
  invitation?: BusinessInvitationRecord
  actorRole?: BusinessMemberRoleValue
  error?: string
  status?: number
}> {
  const actor = await requireBusinessRole(params.businessId, params.actorUserId, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!actor) return { error: 'دسترسی غیرمجاز.', status: 403 }

  const now = new Date()

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const inv = state.invitations.get(params.inviteId)
    if (!inv || inv.businessId !== params.businessId) {
      return { error: 'دعوت‌نامه یافت نشد.', status: 404 }
    }
    if (isBranchScopedMember(actor) && inv.branchId !== actor.branchId) {
      return { error: 'دسترسی غیرمجاز به دعوت‌نامهٔ شعبهٔ دیگر.', status: 403 }
    }
    if (inv.status === 'ACCEPTED') {
      return { error: 'دعوت‌نامهٔ پذیرفته‌شده قابل لغو نیست.', status: 409 }
    }
    const updated: BusinessInvitationRecord = {
      ...inv,
      status: 'REVOKED',
      revokedAt: now,
      updatedAt: now,
    }
    state.invitations.set(inv.id, updated)
    return { invitation: updated, actorRole: actor.role }
  }

  const existing = await prisma.businessInvitation.findFirst({
    where: { id: params.inviteId, businessId: params.businessId },
  })
  if (!existing) return { error: 'دعوت‌نامه یافت نشد.', status: 404 }
  if (isBranchScopedMember(actor) && existing.branchId !== actor.branchId) {
    return { error: 'دسترسی غیرمجاز به دعوت‌نامهٔ شعبهٔ دیگر.', status: 403 }
  }
  if (existing.status === 'ACCEPTED') {
    return { error: 'دعوت‌نامهٔ پذیرفته‌شده قابل لغو نیست.', status: 409 }
  }

  const updated = await prisma.businessInvitation.update({
    where: { id: existing.id },
    data: { status: 'REVOKED', revokedAt: now },
    include: {
      business: { select: { name: true } },
      branch: { select: { name: true } },
      invitedByMember: { select: { displayName: true } },
    },
  })

  return {
    actorRole: actor.role,
    invitation: {
      id: updated.id,
      businessId: updated.businessId,
      businessName: updated.business.name,
      branchId: updated.branchId,
      branchName: updated.branch?.name ?? null,
      phoneNumber: updated.phoneNumber,
      displayName: updated.displayName,
      specialtyTitle: updated.specialtyTitle || '',
      role: updated.role as BusinessMemberRoleValue,
      isBookable: updated.isBookable,
      status: updated.status as BusinessInvitationStatusValue,
      invitedByMemberId: updated.invitedByMemberId,
      invitedByName: updated.invitedByMember?.displayName ?? null,
      acceptedByUserId: updated.acceptedByUserId,
      expiresAt: updated.expiresAt,
      acceptedAt: updated.acceptedAt,
      revokedAt: updated.revokedAt,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    },
  }
}

export async function respondToInvitation(params: {
  inviteId: string
  userId: string
  userPhone: string
  userName?: string
  decision: 'ACCEPT' | 'DECLINE'
}): Promise<{
  invitation?: BusinessInvitationRecord
  member?: BusinessMemberRecord
  error?: string
  status?: number
}> {
  const normalizedPhone = normalizeIranianPhone(params.userPhone)
  const now = new Date()

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const inv = state.invitations.get(params.inviteId)
    if (!inv) return { error: 'دعوت‌نامه یافت نشد.', status: 404 }
    if (inv.phoneNumber !== normalizedPhone) {
      return { error: 'این دعوت‌نامه برای شماره همراه شما صادر نشده است.', status: 403 }
    }
    if (inv.status !== 'PENDING') {
      return { error: 'این دعوت‌نامه دیگر فعال نیست.', status: 409 }
    }
    if (inv.expiresAt <= now) {
      state.invitations.set(inv.id, { ...inv, status: 'EXPIRED', updatedAt: now })
      return { error: 'مهلت این دعوت‌نامه به پایان رسیده است.', status: 410 }
    }

    if (params.decision === 'DECLINE') {
      const updated: BusinessInvitationRecord = {
        ...inv,
        status: 'DECLINED',
        updatedAt: now,
      }
      state.invitations.set(inv.id, updated)
      return { invitation: updated }
    }

    const existingMem = Array.from(state.members.values()).find(
      (m) => m.businessId === inv.businessId && m.userId === params.userId,
    )
    let member: BusinessMemberRecord
    if (existingMem) {
      member = {
        ...existingMem,
        branchId: inv.branchId,
        role: inv.role,
        displayName: inv.displayName || params.userName || existingMem.displayName,
        specialtyTitle: inv.specialtyTitle || existingMem.specialtyTitle,
        isBookable: inv.isBookable,
        isActive: true,
        deactivatedAt: null,
        deactivatedByMemberId: null,
      }
      state.members.set(existingMem.id, member)
    } else {
      member = {
        id: crypto.randomUUID(),
        businessId: inv.businessId,
        branchId: inv.branchId,
        userId: params.userId,
        phoneNumber: normalizedPhone,
        role: inv.role,
        displayName: params.userName || inv.displayName,
        specialtyTitle: inv.specialtyTitle,
        bio: '',
        avatarUrl: null,
        isBookable: inv.isBookable,
        isActive: true,
        createdAt: now,
      }
      state.members.set(member.id, member)
      if (member.isBookable) {
        for (let wd = 0; wd <= 5; wd++) {
          seedAvailabilityInMemory({
            id: crypto.randomUUID(),
            hostId: params.userId,
            businessId: inv.businessId,
            branchId: inv.branchId,
            memberId: member.id,
            weekday: wd,
            startTime: '09:00',
            endTime: '18:00',
            isActive: true,
          })
        }
      }
    }

    const biz = await getBusinessById(inv.businessId)
    const updated: BusinessInvitationRecord = {
      ...inv,
      businessName: biz?.name || inv.businessName,
      status: 'ACCEPTED',
      acceptedByUserId: params.userId,
      acceptedAt: now,
      updatedAt: now,
    }
    state.invitations.set(inv.id, updated)
    return { invitation: updated, member }
  }

  return prisma.$transaction(async (tx) => {
    const inv = await tx.businessInvitation.findUnique({
      where: { id: params.inviteId },
      include: { business: { select: { name: true } }, branch: { select: { name: true } } },
    })
    if (!inv) return { error: 'دعوت‌نامه یافت نشد.', status: 404 }
    if (inv.phoneNumber !== normalizedPhone) {
      return { error: 'این دعوت‌نامه برای شماره همراه شما صادر نشده است.', status: 403 }
    }
    if (inv.status !== 'PENDING') {
      return { error: 'این دعوت‌نامه دیگر فعال نیست.', status: 409 }
    }
    if (inv.expiresAt <= now) {
      await tx.businessInvitation.update({
        where: { id: inv.id },
        data: { status: 'EXPIRED' },
      })
      return { error: 'مهلت این دعوت‌نامه به پایان رسیده است.', status: 410 }
    }

    if (params.decision === 'DECLINE') {
      const declined = await tx.businessInvitation.update({
        where: { id: inv.id },
        data: { status: 'DECLINED' },
      })
      return {
        invitation: {
          id: declined.id,
          businessId: declined.businessId,
          businessName: inv.business.name,
          branchId: declined.branchId,
          branchName: inv.branch?.name ?? null,
          phoneNumber: declined.phoneNumber,
          displayName: declined.displayName,
          specialtyTitle: declined.specialtyTitle || '',
          role: declined.role as BusinessMemberRoleValue,
          isBookable: declined.isBookable,
          status: 'DECLINED' as const,
          invitedByMemberId: declined.invitedByMemberId,
          acceptedByUserId: declined.acceptedByUserId,
          expiresAt: declined.expiresAt,
          acceptedAt: declined.acceptedAt,
          revokedAt: declined.revokedAt,
          createdAt: declined.createdAt,
          updatedAt: declined.updatedAt,
        },
      }
    }

    const existingMember = await tx.businessMember.findUnique({
      where: { businessId_userId: { businessId: inv.businessId, userId: params.userId } },
    })

    const memberRow = existingMember
      ? await tx.businessMember.update({
          where: { id: existingMember.id },
          data: {
            branchId: inv.branchId,
            role: inv.role,
            displayName: inv.displayName || params.userName || existingMember.displayName,
            specialtyTitle: inv.specialtyTitle || existingMember.specialtyTitle,
            isBookable: inv.isBookable,
            isActive: true,
            deactivatedAt: null,
            deactivatedByMemberId: null,
          },
        })
      : await tx.businessMember.create({
          data: {
            businessId: inv.businessId,
            branchId: inv.branchId,
            userId: params.userId,
            role: inv.role,
            displayName: params.userName || inv.displayName,
            specialtyTitle: inv.specialtyTitle,
            isBookable: inv.isBookable,
            isActive: true,
          },
        })

    if (!existingMember && memberRow.isBookable) {
      await tx.availability.createMany({
        data: [0, 1, 2, 3, 4, 5].map((wd) => ({
          userId: params.userId,
          businessId: inv.businessId,
          branchId: inv.branchId,
          memberId: memberRow.id,
          weekday: wd,
          startTime: '09:00',
          endTime: '18:00',
          isActive: true,
        })),
      })
    }

    const accepted = await tx.businessInvitation.update({
      where: { id: inv.id },
      data: {
        status: 'ACCEPTED',
        acceptedByUserId: params.userId,
        acceptedAt: now,
      },
    })

    return {
      member: {
        id: memberRow.id,
        businessId: memberRow.businessId,
        branchId: memberRow.branchId,
        userId: memberRow.userId,
        phoneNumber: normalizedPhone,
        role: memberRow.role as BusinessMemberRoleValue,
        displayName: memberRow.displayName,
        specialtyTitle: memberRow.specialtyTitle || '',
        bio: memberRow.bio || '',
        avatarUrl: memberRow.avatarUrl,
        isBookable: memberRow.isBookable,
        isActive: memberRow.isActive,
        deactivatedAt: memberRow.deactivatedAt,
        deactivatedByMemberId: memberRow.deactivatedByMemberId,
        createdAt: memberRow.createdAt,
      },
      invitation: {
        id: accepted.id,
        businessId: accepted.businessId,
        businessName: inv.business.name,
        branchId: accepted.branchId,
        branchName: inv.branch?.name ?? null,
        phoneNumber: accepted.phoneNumber,
        displayName: accepted.displayName,
        specialtyTitle: accepted.specialtyTitle || '',
        role: accepted.role as BusinessMemberRoleValue,
        isBookable: accepted.isBookable,
        status: 'ACCEPTED' as const,
        invitedByMemberId: accepted.invitedByMemberId,
        acceptedByUserId: accepted.acceptedByUserId,
        expiresAt: accepted.expiresAt,
        acceptedAt: accepted.acceptedAt,
        revokedAt: accepted.revokedAt,
        createdAt: accepted.createdAt,
        updatedAt: accepted.updatedAt,
      },
    }
  })
}
