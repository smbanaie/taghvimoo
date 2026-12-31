// src/app/api/v1/events/stream/route.ts
// Real-Time Server-Sent Events (SSE) endpoint backed by CentralEventDispatcher.
// Business Admins/Staff subscribe with ?businessId=<id> (enforcing requireBusinessRole).
// Super Admins can subscribe platform-wide with ?scope=admin (enforcing isSuperAdminSession).

import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest, isSuperAdminSession } from '@/lib/auth/session'
import {
  listAllEventsForSuperAdmin,
  listBusinessAuditLogs,
} from '@/lib/audit/repository'
import type { BusinessAuditLogRecord } from '@/lib/audit/types'
import {
  eventDispatcher,
  toDomainEventEnvelope,
} from '@/lib/events/dispatcher'
import { canViewAuditEventForMember } from '@/lib/auth/capabilities'
import { getBusinessById, requireBusinessRole } from '@/lib/tenants/repository'
import type { BusinessMemberRecord } from '@/lib/tenants/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const FALLBACK_POLL_INTERVAL_MS = 2500
const HEARTBEAT_INTERVAL_MS = 15000

function serializeEventLog(record: BusinessAuditLogRecord, businessName?: string | null) {
  return {
    id: record.id,
    businessId: record.businessId,
    businessName: record.businessName ?? businessName ?? null,
    actorUserId: record.actorUserId,
    actorName: record.actorName,
    actorPhone: record.actorPhone,
    actorRole: record.actorRole,
    action: record.action,
    entityType: record.entityType,
    entityId: record.entityId,
    summaryFa: record.summaryFa,
    metadata: record.metadata,
    ipAddress: record.ipAddress,
    createdAt:
      record.createdAt instanceof Date
        ? record.createdAt.toISOString()
        : String(record.createdAt),
  }
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json(
      { error: 'برای دریافت رویدادهای زنده باید وارد شوید.' },
      { status: 401 },
    )
  }

  const sp = req.nextUrl.searchParams
  const scope = sp.get('scope')?.trim() === 'admin' ? 'admin' : 'business'
  const businessId = sp.get('businessId')?.trim() || null
  const entityType = sp.get('entityType')?.trim() || null
  const action = sp.get('action')?.trim() || null

  let activeMember: BusinessMemberRecord | null = null

  if (scope === 'admin') {
    if (!isSuperAdminSession(session)) {
      return NextResponse.json(
        { error: 'این جریان رویداد فقط برای مدیر ارشد سامانه در دسترس است.' },
        { status: 403 },
      )
    }
  } else {
    if (!businessId) {
      return NextResponse.json(
        { error: 'شناسهٔ کسب‌وکار برای اتصال زنده الزامی است.' },
        { status: 400 },
      )
    }
    const member = await requireBusinessRole(businessId, session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
      'OPERATOR',
      'STAFF',
    ])
    if (!member) {
      return NextResponse.json(
        { error: 'دسترسی غیرمجاز به رویدادهای زندهٔ این کسب‌وکار.' },
        { status: 403 },
      )
    }
    activeMember = member
  }

  const encoder = new TextEncoder()
  const seenIds = new Set<string>()
  let cursor = new Date(Date.now() - 5000)

  const matchesFilter = (record: BusinessAuditLogRecord): boolean => {
    if (businessId && record.businessId !== businessId) return false
    if (entityType && record.entityType !== entityType) return false
    if (action && record.action !== action) return false
    if (scope !== 'admin' && activeMember && !canViewAuditEventForMember(activeMember, record)) {
      return false
    }
    return true
  }

  const recordSeen = (id: string): boolean => {
    if (seenIds.has(id)) return false
    seenIds.add(id)
    if (seenIds.size > 500) {
      const oldest = seenIds.values().next().value
      if (oldest) seenIds.delete(oldest)
    }
    return true
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false

      const send = (payload: unknown) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
        } catch {
          closed = true
        }
      }

      const emitRecord = async (record: BusinessAuditLogRecord) => {
        if (closed || !matchesFilter(record)) return
        if (!recordSeen(record.id)) return

        let bizName = record.businessName ?? null
        if (!bizName && scope === 'admin') {
          const b = await getBusinessById(record.businessId).catch(() => null)
          bizName = b?.name ?? null
        }

        const log = serializeEventLog(record, bizName)
        const envelope = toDomainEventEnvelope(record)
        send({ type: 'event', log, envelope })
      }

      send({
        type: 'ready',
        scope,
        businessId,
        connectedAt: new Date().toISOString(),
      })

      const unsubscribe = eventDispatcher.subscribe(
        (record) => {
          void emitRecord(record)
        },
        {
          businessId,
          eventName: action,
        },
      )

      const pollFallback = async () => {
        if (closed) return
        try {
          if (scope === 'admin') {
            const res = await listAllEventsForSuperAdmin({
              businessId,
              entityType,
              action,
              fromDate: cursor,
              limit: 40,
            })
            const ordered = [...res.events].reverse()
            for (const item of ordered) {
              if (item.createdAt > cursor) {
                cursor = item.createdAt
              }
              await emitRecord(item)
            }
          } else if (businessId) {
            const freshMember = await requireBusinessRole(businessId, session.id, [
              'OWNER',
              'ADMIN',
              'BRANCH_MANAGER',
              'OPERATOR',
              'STAFF',
            ])
            if (!freshMember) {
              send({
                type: 'revoked',
                businessId,
                reason: 'دسترسی شما به این کسب‌وکار لغو شده است.',
              })
              close()
              return
            }
            activeMember = freshMember

            const res = await listBusinessAuditLogs({
              businessId,
              userId: session.id,
              entityType,
              action,
              fromDate: cursor,
              limit: 40,
            })
            if (res.status === 403) {
              send({
                type: 'revoked',
                businessId,
                reason: 'دسترسی شما به رویدادهای این کسب‌وکار تغییر کرده است.',
              })
              close()
              return
            }
            const ordered = [...(res.logs ?? [])].reverse()
            for (const item of ordered) {
              if (item.createdAt > cursor) {
                cursor = item.createdAt
              }
              await emitRecord(item)
            }
          }
        } catch {
          // Keep stream alive; retry on next poll tick
        }
      }

      const pollTimer = setInterval(pollFallback, FALLBACK_POLL_INTERVAL_MS)
      const heartbeatTimer = setInterval(() => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(': ping\n\n'))
        } catch {
          closed = true
        }
      }, HEARTBEAT_INTERVAL_MS)

      const close = () => {
        if (closed) return
        closed = true
        unsubscribe()
        clearInterval(pollTimer)
        clearInterval(heartbeatTimer)
        try {
          controller.close()
        } catch {
          // already closed
        }
      }

      req.signal.addEventListener('abort', close)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
