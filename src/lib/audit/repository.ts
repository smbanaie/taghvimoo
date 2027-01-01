// src/lib/audit/repository.ts
// Persistent + in-memory repository for BusinessAuditLog.
// Records all Business Owner / Admin / Branch Manager / Staff actions scoped by businessId.

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  getBusinessById,
  getMemberRoleInBusiness,
  listAllBusinessesForSuperAdmin,
  requireBusinessRole,
} from '@/lib/tenants/repository'
import {
  GOVERNANCE_AUDIT_ACTIONS,
  GOVERNANCE_AUDIT_ENTITY_TYPES,
  canViewAuditEventForMember,
  isBranchScopedMember,
} from '@/lib/auth/capabilities'
import { getClientIp } from '@/lib/security/rate-limit'
import type { AuditActionType, AuditEntityType, BusinessAuditLogRecord } from './types'

const globalForAudit = globalThis as unknown as {
  __ttBusinessAuditLogs?: BusinessAuditLogRecord[]
}

function getAuditMemList(): BusinessAuditLogRecord[] {
  if (!globalForAudit.__ttBusinessAuditLogs) {
    globalForAudit.__ttBusinessAuditLogs = []
  }
  return globalForAudit.__ttBusinessAuditLogs
}

export function extractRequestIp(req?: Request | { headers: Headers } | null): string | null {
  if (!req) return null
  if (req instanceof Request) {
    const ip = getClientIp(req)
    return ip && ip !== 'unknown' ? ip.slice(0, 64) : null
  }
  const fakeReq = new Request('http://localhost/', { headers: req.headers })
  const ip = getClientIp(fakeReq)
  return ip && ip !== 'unknown' ? ip.slice(0, 64) : null
}

const SENSITIVE_META_KEY_RE = /secret|token|password|otp|answer/i

function sanitizeValue(v: unknown, depth: number): unknown {
  if (v === undefined || v === null) return v === undefined ? undefined : null
  if (typeof v === 'string') return v.slice(0, 300)
  if (typeof v === 'number' || typeof v === 'boolean') return v
  if (depth >= 3) return '[truncated]'
  if (Array.isArray(v)) {
    return v
      .slice(0, 20)
      .map((item) => sanitizeValue(item, depth + 1))
      .filter((item) => item !== undefined)
  }
  if (typeof v === 'object') {
    const nested: Record<string, unknown> = {}
    for (const [nk, nv] of Object.entries(v as Record<string, unknown>)) {
      if (nv === undefined || SENSITIVE_META_KEY_RE.test(nk)) continue
      const clean = sanitizeValue(nv, depth + 1)
      if (clean !== undefined) nested[nk] = clean
    }
    return nested
  }
  return undefined
}

export function sanitizeAuditMetadata(
  meta?: Record<string, unknown> | null,
): Record<string, unknown> | null {
  return sanitizeMetadata(meta)
}

function sanitizeMetadata(meta?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!meta) return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue
    // Never log secrets, tokens, passwords, or private intake payloads
    if (SENSITIVE_META_KEY_RE.test(k)) continue
    const clean = sanitizeValue(v, 0)
    if (clean !== undefined) out[k] = clean
  }
  return Object.keys(out).length > 0 ? out : null
}

export async function recordBusinessAuditLog(input: {
  businessId: string | null | undefined
  branchId?: string | null
  actorUserId?: string | null
  actorName?: string | null
  actorPhone?: string | null
  actorRole?: string
  action: AuditActionType | string
  entityType: AuditEntityType | string
  entityId?: string | null
  summaryFa: string
  metadata?: Record<string, unknown> | null
  ipAddress?: string | null
}): Promise<BusinessAuditLogRecord | null> {
  if (!input.businessId) return null

  try {
    let resolvedRole = input.actorRole || 'ADMIN'
    let resolvedName = input.actorName || null

    if (input.actorUserId && (!input.actorRole || !input.actorName)) {
      const member = await getMemberRoleInBusiness(input.businessId, input.actorUserId)
      if (member) {
        if (!input.actorRole) resolvedRole = member.role
        if (!resolvedName && member.displayName) resolvedName = member.displayName
      }
    }

    const cleanMeta = sanitizeMetadata(input.metadata)
    const summaryFa = input.summaryFa.trim().slice(0, 400)
    const resolvedBranchId =
      input.branchId?.trim() ||
      (typeof cleanMeta?.branchId === 'string' ? cleanMeta.branchId.trim() : null) ||
      null

    if (!(await isDatabaseReady())) {
      const row: BusinessAuditLogRecord = {
        id: crypto.randomUUID(),
        businessId: input.businessId,
        branchId: resolvedBranchId,
        actorUserId: input.actorUserId ?? null,
        actorName: resolvedName,
        actorPhone: input.actorPhone ?? null,
        actorRole: resolvedRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summaryFa,
        metadata: cleanMeta,
        ipAddress: input.ipAddress ?? null,
        createdAt: new Date(),
      }
      const list = getAuditMemList()
      list.unshift(row)
      if (list.length > 5000) list.length = 5000
      return row
    }

    const created = await prisma.businessAuditLog.create({
      data: {
        businessId: input.businessId,
        branchId: resolvedBranchId,
        actorUserId: input.actorUserId ?? null,
        actorName: resolvedName,
        actorPhone: input.actorPhone ?? null,
        actorRole: resolvedRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summaryFa,
        metadataJson: cleanMeta ? (cleanMeta as Prisma.InputJsonValue) : undefined,
        ipAddress: input.ipAddress ?? null,
      },
    })

    return {
      id: created.id,
      businessId: created.businessId,
      branchId: created.branchId,
      actorUserId: created.actorUserId,
      actorName: created.actorName,
      actorPhone: created.actorPhone,
      actorRole: created.actorRole,
      action: created.action,
      entityType: created.entityType,
      entityId: created.entityId,
      summaryFa: created.summaryFa,
      metadata:
        created.metadataJson && typeof created.metadataJson === 'object'
          ? (created.metadataJson as Record<string, unknown>)
          : null,
      ipAddress: created.ipAddress,
      createdAt: created.createdAt,
    }
  } catch (err) {
    console.warn('[audit] failed to record audit log:', err)
    return null
  }
}

export async function listBusinessAuditLogs(params: {
  businessId: string
  userId: string
  entityType?: string | null
  action?: string | null
  q?: string | null
  fromDate?: Date | null
  toDate?: Date | null
  limit?: number
}): Promise<{
  logs?: BusinessAuditLogRecord[]
  totalCount?: number
  myRole?: string
  error?: string
  status?: number
}> {
  const member = await requireBusinessRole(params.businessId, params.userId, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
    'OPERATOR',
    'STAFF',
  ])
  if (!member) {
    return { error: 'دسترسی غیرمجاز به گزارش فعالیت‌های کسب‌وکار.', status: 403 }
  }

  const limit = Math.min(Math.max(params.limit ?? 100, 1), 300)
  const searchLower = params.q?.trim().toLowerCase() || ''

  if (!(await isDatabaseReady())) {
    const filtered = getAuditMemList().filter((item) => {
      if (item.businessId !== params.businessId) return false
      if (!canViewAuditEventForMember(member, item)) return false
      if (params.entityType && item.entityType !== params.entityType) return false
      if (params.action && item.action !== params.action) return false
      if (params.fromDate && item.createdAt < params.fromDate) return false
      if (params.toDate && item.createdAt > params.toDate) return false
      if (searchLower) {
        const hay = [
          item.summaryFa,
          item.actorName || '',
          item.actorPhone || '',
          item.action,
          item.entityType,
          item.entityId || '',
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(searchLower)) return false
      }
      return true
    })

    return {
      logs: filtered.slice(0, limit),
      totalCount: filtered.length,
      myRole: member.role,
    }
  }

  const govActions = Array.from(GOVERNANCE_AUDIT_ACTIONS)
  const govEntities = Array.from(GOVERNANCE_AUDIT_ENTITY_TYPES)
  const andFilters: Prisma.BusinessAuditLogWhereInput[] = []

  if (member.role === 'STAFF') {
    andFilters.push({ actorUserId: member.userId })
    andFilters.push({ action: { notIn: govActions } })
    andFilters.push({ entityType: { notIn: govEntities } })
  } else if (isBranchScopedMember(member)) {
    const actorBranch = member.branchId?.trim() || null
    const branchOrOwn: Prisma.BusinessAuditLogWhereInput[] = []
    if (actorBranch) {
      branchOrOwn.push({
        AND: [
          { branchId: actorBranch },
          { action: { notIn: govActions } },
          { entityType: { notIn: govEntities } },
        ],
      })
    }
    branchOrOwn.push({
      AND: [
        { actorUserId: member.userId },
        { branchId: null },
        { action: { notIn: govActions } },
        { entityType: { notIn: govEntities } },
      ],
    })
    if (member.role === 'BRANCH_MANAGER') {
      branchOrOwn.push({
        AND: [{ entityType: 'INVITATION' }, { actorUserId: member.userId }],
      })
    }
    andFilters.push({ OR: branchOrOwn })
  }

  const where: Prisma.BusinessAuditLogWhereInput = {
    businessId: params.businessId,
    ...(params.entityType ? { entityType: params.entityType } : {}),
    ...(params.action ? { action: params.action } : {}),
    ...(params.fromDate || params.toDate
      ? {
          createdAt: {
            ...(params.fromDate ? { gte: params.fromDate } : {}),
            ...(params.toDate ? { lte: params.toDate } : {}),
          },
        }
      : {}),
    ...(searchLower
      ? {
          OR: [
            { summaryFa: { contains: searchLower, mode: 'insensitive' } },
            { actorName: { contains: searchLower, mode: 'insensitive' } },
            { actorPhone: { contains: searchLower } },
            { action: { contains: searchLower, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(andFilters.length > 0 ? { AND: andFilters } : {}),
  }

  const [rows, totalCount] = await Promise.all([
    prisma.businessAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.businessAuditLog.count({ where }),
  ])

  const mapped = rows.map((r) => ({
    id: r.id,
    businessId: r.businessId,
    branchId: r.branchId,
    actorUserId: r.actorUserId,
    actorName: r.actorName,
    actorPhone: r.actorPhone,
    actorRole: r.actorRole,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    summaryFa: r.summaryFa,
    metadata:
      r.metadataJson && typeof r.metadataJson === 'object'
        ? (r.metadataJson as Record<string, unknown>)
        : null,
    ipAddress: r.ipAddress,
    createdAt: r.createdAt,
  }))

  return {
    logs: mapped,
    totalCount,
    myRole: member.role,
  }
}

export async function listAllEventsForSuperAdmin(params: {
  businessId?: string | null
  entityType?: string | null
  action?: string | null
  q?: string | null
  fromDate?: Date | null
  toDate?: Date | null
  limit?: number
}): Promise<{
  events: BusinessAuditLogRecord[]
  totalCount: number
}> {
  const limit = Math.min(Math.max(params.limit ?? 150, 1), 300)
  const searchLower = params.q?.trim().toLowerCase() || ''

  if (!(await isDatabaseReady())) {
    const allBiz = await listAllBusinessesForSuperAdmin()
    const bizNameMap = new Map(allBiz.map((b) => [b.id, b.name]))

    const filtered = getAuditMemList().filter((item) => {
      if (params.businessId && item.businessId !== params.businessId) return false
      if (params.entityType && item.entityType !== params.entityType) return false
      if (params.action && item.action !== params.action) return false
      if (params.fromDate && item.createdAt < params.fromDate) return false
      if (params.toDate && item.createdAt > params.toDate) return false
      if (searchLower) {
        const bName = bizNameMap.get(item.businessId) || ''
        const hay = [
          bName,
          item.businessId,
          item.summaryFa,
          item.actorName || '',
          item.actorPhone || '',
          item.action,
          item.entityType,
          item.entityId || '',
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(searchLower)) return false
      }
      return true
    })

    return {
      events: filtered.slice(0, limit).map((item) => ({
        ...item,
        businessName: bizNameMap.get(item.businessId) || item.businessId,
      })),
      totalCount: filtered.length,
    }
  }

  const where: Prisma.BusinessAuditLogWhereInput = {
    ...(params.businessId ? { businessId: params.businessId } : {}),
    ...(params.entityType ? { entityType: params.entityType } : {}),
    ...(params.action ? { action: params.action } : {}),
    ...(params.fromDate || params.toDate
      ? {
          createdAt: {
            ...(params.fromDate ? { gte: params.fromDate } : {}),
            ...(params.toDate ? { lte: params.toDate } : {}),
          },
        }
      : {}),
    ...(searchLower
      ? {
          OR: [
            { summaryFa: { contains: searchLower, mode: 'insensitive' } },
            { actorName: { contains: searchLower, mode: 'insensitive' } },
            { actorPhone: { contains: searchLower } },
            { action: { contains: searchLower, mode: 'insensitive' } },
            { businessId: { contains: searchLower } },
          ],
        }
      : {}),
  }

  const [rows, totalCount] = await Promise.all([
    prisma.businessAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { business: { select: { name: true } } },
    }),
    prisma.businessAuditLog.count({ where }),
  ])

  const fallbackBizNames = new Map<string, string>()
  for (const row of rows) {
    if (!row.business?.name && !fallbackBizNames.has(row.businessId)) {
      const b = await getBusinessById(row.businessId)
      if (b) fallbackBizNames.set(row.businessId, b.name)
    }
  }

  return {
    events: rows.map((r) => ({
      id: r.id,
      businessId: r.businessId,
      businessName: r.business?.name || fallbackBizNames.get(r.businessId) || r.businessId,
      actorUserId: r.actorUserId,
      actorName: r.actorName,
      actorPhone: r.actorPhone,
      actorRole: r.actorRole,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      summaryFa: r.summaryFa,
      metadata:
        r.metadataJson && typeof r.metadataJson === 'object'
          ? (r.metadataJson as Record<string, unknown>)
          : null,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt,
    })),
    totalCount,
  }
}

