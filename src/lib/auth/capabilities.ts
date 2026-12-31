// src/lib/auth/capabilities.ts
// Centralized Role-Based Access Control (RBAC) policy engine for time-table.ir.
// Single source of truth used by API routes, domain repositories, SSE streams,
// and dashboard navigation rendering.

import type { BusinessMemberRecord, BusinessMemberRoleValue } from '@/lib/tenants/types'

export type BusinessCapability =
  | 'dashboard.view'
  | 'booking.read'
  | 'booking.manage'
  | 'inbox.read'
  | 'inbox.reply'
  | 'client.read'
  | 'note.author_only'
  | 'note.team_read'
  | 'note.team_write'
  | 'service.read'
  | 'service.write'
  | 'branch.manage'
  | 'business.settings'
  | 'coupon.manage'
  | 'membership.manage'
  | 'finance.view_ledger'
  | 'finance.request_payout'
  | 'report.view'
  | 'activity.view_ops'
  | 'audit.view_admin'
  | 'staff.view'
  | 'staff.manage_ops'
  | 'staff.manage_managers'
  | 'staff.manage_admins'
  | 'business.transfer_ownership'

export const ALL_BUSINESS_ROLES: readonly BusinessMemberRoleValue[] = [
  'OWNER',
  'ADMIN',
  'BRANCH_MANAGER',
  'OPERATOR',
  'STAFF',
] as const

export const ROLE_RANK: Readonly<Record<BusinessMemberRoleValue, number>> = {
  OWNER: 5,
  ADMIN: 4,
  BRANCH_MANAGER: 3,
  OPERATOR: 2,
  STAFF: 1,
}

export const ROLE_LABELS_FA: Readonly<Record<BusinessMemberRoleValue, string>> = {
  OWNER: 'مالک',
  ADMIN: 'مدیر (ادمین)',
  BRANCH_MANAGER: 'مدیر شعبه',
  OPERATOR: 'اپراتور / پذیرش',
  STAFF: 'متخصص',
}

export function getRoleLabelFa(role: string): string {
  if (role in ROLE_LABELS_FA) {
    return ROLE_LABELS_FA[role as BusinessMemberRoleValue]
  }
  if (role === 'SUPER_ADMIN') return 'ادمین کل'
  return role
}

export const ROLE_CAPABILITIES: Readonly<
  Record<BusinessMemberRoleValue, readonly BusinessCapability[]>
> = {
  OWNER: [
    'dashboard.view',
    'booking.read',
    'booking.manage',
    'inbox.read',
    'inbox.reply',
    'client.read',
    'note.author_only',
    'note.team_read',
    'note.team_write',
    'service.read',
    'service.write',
    'branch.manage',
    'business.settings',
    'coupon.manage',
    'membership.manage',
    'finance.view_ledger',
    'finance.request_payout',
    'report.view',
    'activity.view_ops',
    'audit.view_admin',
    'staff.view',
    'staff.manage_ops',
    'staff.manage_managers',
    'staff.manage_admins',
    'business.transfer_ownership',
  ],
  ADMIN: [
    'dashboard.view',
    'booking.read',
    'booking.manage',
    'inbox.read',
    'inbox.reply',
    'client.read',
    'note.author_only',
    'note.team_read',
    'note.team_write',
    'service.read',
    'service.write',
    'branch.manage',
    'business.settings',
    'coupon.manage',
    'membership.manage',
    'finance.view_ledger',
    'finance.request_payout',
    'report.view',
    'activity.view_ops',
    'audit.view_admin',
    'staff.view',
    'staff.manage_ops',
    'staff.manage_managers',
  ],
  BRANCH_MANAGER: [
    'dashboard.view',
    'booking.read',
    'booking.manage',
    'inbox.read',
    'inbox.reply',
    'client.read',
    'note.author_only',
    'note.team_read',
    'note.team_write',
    'service.read',
    'service.write',
    'report.view',
    'activity.view_ops',
    'staff.view',
    'staff.manage_ops',
  ],
  OPERATOR: [
    'dashboard.view',
    'booking.read',
    'booking.manage',
    'inbox.read',
    'inbox.reply',
    'client.read',
    'note.team_read',
    'note.team_write',
    'service.read',
    'activity.view_ops',
  ],
  STAFF: [
    'dashboard.view',
    'booking.read',
    'booking.manage',
    'inbox.read',
    'inbox.reply',
    'client.read',
    'note.author_only',
    'note.team_read',
    'service.read',
  ],
}

/**
 * Governance actions restricted strictly to OWNER / ADMIN (hidden from
 * BRANCH_MANAGER, OPERATOR, and STAFF in audit views and SSE streams).
 */
export const GOVERNANCE_AUDIT_ACTIONS = new Set<string>([
  'PLATFORM_FEE_POLICY_UPDATED',
  'BUSINESS_MODERATED',
  'PAYOUT_REQUESTED',
  'PAYOUT_APPROVED',
  'PAYOUT_REJECTED',
  'OWNERSHIP_TRANSFERRED',
  'STAFF_ROLE_CHANGED',
  'STAFF_DEACTIVATED',
  'STAFF_REACTIVATED',
  'SECURITY_ROLE_ESCALATION_DENIED',
  'INVITATION_CREATED',
  'INVITATION_RESENT',
  'INVITATION_REVOKED',
  'INVITATION_ACCEPTED',
  'INVITATION_DECLINED',
])

export const GOVERNANCE_AUDIT_ENTITY_TYPES = new Set<string>([
  'PAYOUT',
  'INVITATION',
])

export function getCapabilitiesForRole(role: BusinessMemberRoleValue): BusinessCapability[] {
  return [...(ROLE_CAPABILITIES[role] ?? [])]
}

export function hasCapability(
  role: BusinessMemberRoleValue | null | undefined,
  capability: BusinessCapability,
): boolean {
  if (!role) return false
  const list = ROLE_CAPABILITIES[role]
  return Boolean(list && list.includes(capability))
}

export function getGrantableRolesForActor(
  actorRole: BusinessMemberRoleValue | null | undefined,
): BusinessMemberRoleValue[] {
  if (!actorRole) return []
  switch (actorRole) {
    case 'OWNER':
      return ['ADMIN', 'BRANCH_MANAGER', 'OPERATOR', 'STAFF']
    case 'ADMIN':
      return ['BRANCH_MANAGER', 'OPERATOR', 'STAFF']
    case 'BRANCH_MANAGER':
      return ['OPERATOR', 'STAFF']
    default:
      return []
  }
}

export function isBranchScopedMember(
  member: Pick<BusinessMemberRecord, 'role' | 'branchId'>,
): boolean {
  if (member.role === 'OWNER' || member.role === 'ADMIN') return false
  if (member.role === 'BRANCH_MANAGER' || member.role === 'OPERATOR') return true
  return Boolean(member.branchId)
}

export function strictBranchMatch(
  member: Pick<BusinessMemberRecord, 'role' | 'branchId'>,
  targetBranchId: string | null | undefined,
): boolean {
  if (!isBranchScopedMember(member)) return true
  const actorBranch = member.branchId?.trim() || null
  const targetBranch = targetBranchId?.trim() || null
  if (!actorBranch || !targetBranch) return false
  return actorBranch === targetBranch
}

export function resolveEffectiveBranchScope(
  member: Pick<BusinessMemberRecord, 'role' | 'branchId'>,
  requestedBranchId?: string | null,
): { allowed: boolean; branchId: string | null } {
  const cleanRequested = requestedBranchId?.trim() || null
  if (!isBranchScopedMember(member)) {
    return { allowed: true, branchId: cleanRequested }
  }
  const actorBranch = member.branchId?.trim() || null
  if (!actorBranch) {
    return { allowed: false, branchId: null }
  }
  if (cleanRequested && cleanRequested !== actorBranch) {
    return { allowed: false, branchId: actorBranch }
  }
  return { allowed: true, branchId: actorBranch }
}

/**
 * Validates whether `actor` is allowed to invite/create a member with `targetRole`
 * and optional `targetBranchId`.
 */
export function canActorGrantRole(params: {
  actor: Pick<BusinessMemberRecord, 'role' | 'branchId'>
  targetRole: BusinessMemberRoleValue
  targetBranchId?: string | null
}): { allowed: boolean; reason?: string } {
  const grantable = getGrantableRolesForActor(params.actor.role)
  if (!grantable.includes(params.targetRole)) {
    return {
      allowed: false,
      reason:
        params.targetRole === 'OWNER'
          ? 'تخصیص نقش مالک فقط از طریق فرآیند انتقال مالکیت مجاز است.'
          : 'شما مجوز تخصیص این سطح دسترسی را ندارید.',
    }
  }

  const cleanTargetBranch = params.targetBranchId?.trim() || null

  if (
    (params.targetRole === 'BRANCH_MANAGER' || params.targetRole === 'OPERATOR') &&
    !cleanTargetBranch
  ) {
    return {
      allowed: false,
      reason: 'برای تخصیص نقش مدیر شعبه یا اپراتور، انتخاب شعبهٔ مشخص الزامی است.',
    }
  }

  if (isBranchScopedMember(params.actor)) {
    if (!params.actor.branchId?.trim()) {
      return {
        allowed: false,
        reason: 'حساب مدیریتی شما به هیچ شعبه‌ای متصل نیست و مجاز به افزودن عضو نمی‌باشد.',
      }
    }
    if (!strictBranchMatch(params.actor, cleanTargetBranch)) {
      return {
        allowed: false,
        reason: 'مدیر شعبه فقط می‌تواند اعضا را در شعبهٔ تحت مدیریت خود اضافه کند.',
      }
    }
  }

  return { allowed: true }
}

/**
 * Validates whether `actor` may edit, change role, reassign branch, or deactivate `target`.
 * Enforces strict privilege ceilings, peer-admin protection, and branch scoping.
 */
export function canActorManageMember(params: {
  actor: Pick<BusinessMemberRecord, 'id' | 'userId' | 'role' | 'branchId'>
  target: Pick<BusinessMemberRecord, 'id' | 'userId' | 'role' | 'branchId' | 'isActive'>
  nextRole?: BusinessMemberRoleValue
  nextBranchId?: string | null
  nextIsActive?: boolean
}): { allowed: boolean; reason?: string; isEscalationAttempt?: boolean } {
  const { actor, target, nextRole, nextBranchId, nextIsActive } = params
  const actorRank = ROLE_RANK[actor.role]
  const targetRank = ROLE_RANK[target.role]

  // Only OWNER, ADMIN, BRANCH_MANAGER can manage members at all
  if (actorRank < ROLE_RANK.BRANCH_MANAGER) {
    return {
      allowed: false,
      reason: 'شما مجوز مدیریت اعضای تیم را ندارید.',
      isEscalationAttempt: true,
    }
  }

  // Cannot assign OWNER via standard patch (must use dedicated transfer-ownership)
  if (nextRole === 'OWNER' && target.role !== 'OWNER') {
    return {
      allowed: false,
      reason: 'تخصیص نقش مالک فقط از طریق فرآیند انتقال مالکیت امکان‌پذیر است.',
      isEscalationAttempt: true,
    }
  }

  // Self-edit constraints
  const isSelf = actor.id === target.id || actor.userId === target.userId
  if (isSelf) {
    if (nextRole && ROLE_RANK[nextRole] > actorRank) {
      return {
        allowed: false,
        reason: 'ارتقای سطح دسترسی خود مجاز نیست.',
        isEscalationAttempt: true,
      }
    }
    if (nextIsActive === false && target.role === 'OWNER') {
      return {
        allowed: false,
        reason: 'غیرفعال‌سازی مالک باید توسط مالک دیگر یا پس از انتقال مالکیت انجام شود.',
      }
    }
    // Owners/admins may update their own profile fields; branch managers may not move branch
    if (isBranchScopedMember(actor) && nextBranchId !== undefined && nextBranchId !== actor.branchId) {
      return {
        allowed: false,
        reason: 'تغییر شعبهٔ تحت مدیریت خود مجاز نیست.',
        isEscalationAttempt: true,
      }
    }
    return { allowed: true }
  }

  // Non-owners cannot modify an OWNER
  if (target.role === 'OWNER' && actor.role !== 'OWNER') {
    return {
      allowed: false,
      reason: 'ویرایش یا غیرفعال‌سازی مالک کسب‌وکار فقط توسط مالک مجاز است.',
      isEscalationAttempt: true,
    }
  }

  // Peer-admin protection: ADMIN cannot edit/demote/deactivate another ADMIN
  if (actor.role === 'ADMIN' && target.role === 'ADMIN') {
    return {
      allowed: false,
      reason: 'تغییر نقش یا وضعیت یک مدیر هم‌سطح فقط توسط مالک کسب‌وکار مجاز است.',
      isEscalationAttempt: true,
    }
  }

  // Branch manager strict rank & branch ceiling
  if (actor.role === 'BRANCH_MANAGER') {
    if (targetRank >= ROLE_RANK.BRANCH_MANAGER) {
      return {
        allowed: false,
        reason: 'مدیر شعبه فقط می‌تواند اپراتورها و متخصصان را مدیریت کند.',
        isEscalationAttempt: true,
      }
    }
    if (!strictBranchMatch(actor, target.branchId)) {
      return {
        allowed: false,
        reason: 'شما فقط مجاز به مدیریت اعضای شعبهٔ خود هستید.',
        isEscalationAttempt: true,
      }
    }
    if (nextBranchId !== undefined && !strictBranchMatch(actor, nextBranchId)) {
      return {
        allowed: false,
        reason: 'انتقال عضو به شعبهٔ دیگر خارج از محدودهٔ مجوز شماست.',
        isEscalationAttempt: true,
      }
    }
  }

  // Validate target role ceiling if role is changing
  if (nextRole && nextRole !== target.role) {
    const grantCheck = canActorGrantRole({
      actor,
      targetRole: nextRole,
      targetBranchId: nextBranchId !== undefined ? nextBranchId : target.branchId,
    })
    if (!grantCheck.allowed) {
      return {
        allowed: false,
        reason: grantCheck.reason,
        isEscalationAttempt: true,
      }
    }
  }

  return { allowed: true }
}

/**
 * Navigation route capability mapping for dashboard sidebar and deep-link guards.
 */
export const ROUTE_REQUIRED_CAPABILITY: Readonly<Record<string, BusinessCapability>> = {
  '/dashboard/businesses': 'business.settings',
  '/dashboard/branches': 'branch.manage',
  '/dashboard/staff': 'staff.view',
  '/dashboard/event-types': 'service.write',
  '/dashboard/bookings': 'booking.read',
  '/dashboard/inbox': 'inbox.read',
  '/dashboard/audit-logs': 'audit.view_admin',
  '/dashboard/activity-logs': 'activity.view_ops',
  '/dashboard/clients': 'client.read',
  '/dashboard/notes': 'note.team_read',
  '/dashboard/memberships': 'membership.manage',
  '/dashboard/coupons': 'coupon.manage',
  '/dashboard/finance': 'finance.view_ledger',
  '/dashboard/reports': 'report.view',
}

export function canAccessDashboardRoute(
  pathname: string,
  role: BusinessMemberRoleValue | null | undefined,
  options?: { hasAnyBusiness?: boolean },
): boolean {
  // Personal/global routes always accessible
  if (
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/profile') ||
    pathname.startsWith('/dashboard/referrals') ||
    pathname.startsWith('/dashboard/availability') ||
    pathname.startsWith('/settings/')
  ) {
    return true
  }

  // Allow users with zero businesses to open businesses page to set up or browse
  if (!options?.hasAnyBusiness && pathname === '/dashboard/businesses') {
    return true
  }

  for (const [route, cap] of Object.entries(ROUTE_REQUIRED_CAPABILITY)) {
    if (pathname === route || pathname.startsWith(`${route}/`)) {
      return hasCapability(role, cap)
    }
  }

  return true
}

export function getDefaultHomeForRole(role: BusinessMemberRoleValue | null | undefined): string {
  switch (role) {
    case 'OWNER':
    case 'ADMIN':
      return '/dashboard'
    case 'BRANCH_MANAGER':
      return '/dashboard/bookings'
    case 'OPERATOR':
      return '/dashboard/bookings'
    case 'STAFF':
      return '/dashboard/bookings'
    default:
      return '/dashboard'
  }
}

export function canViewAuditEventForMember(
  member: Pick<BusinessMemberRecord, 'role' | 'userId' | 'branchId'>,
  event: {
    action: string
    entityType: string
    actorUserId: string | null
    branchId?: string | null
    metadata?: Record<string, unknown> | null
  },
): boolean {
  if (hasCapability(member.role, 'audit.view_admin')) return true
  if (
    member.role === 'BRANCH_MANAGER' &&
    event.entityType === 'INVITATION' &&
    event.actorUserId === member.userId
  ) {
    return true
  }
  if (
    GOVERNANCE_AUDIT_ACTIONS.has(event.action) ||
    GOVERNANCE_AUDIT_ENTITY_TYPES.has(event.entityType)
  ) {
    return false
  }
  if (member.role === 'STAFF') {
    return event.actorUserId === member.userId
  }
  // BRANCH_MANAGER & OPERATOR see operational events scoped strictly to their branch
  if (!hasCapability(member.role, 'activity.view_ops')) return false
  const eventBranchId =
    event.branchId ??
    (typeof event.metadata?.branchId === 'string' ? event.metadata.branchId : null)
  if (event.actorUserId === member.userId && !eventBranchId) return true
  return strictBranchMatch(member, eventBranchId)
}
