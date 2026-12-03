// src/lib/events/dispatcher.ts
// Central Domain Event Dispatcher for time-table.ir.
// Every significant platform/business mutation (fee waivers, new reservations,
// completed payments, service CRUD, availability time edits, header add/remove, etc.)
// flows through `dispatchDomainEvent`, persisting to BusinessAuditLog and notifying
// any in-process subscribers.

import { recordBusinessAuditLog, extractRequestIp } from '@/lib/audit/repository'
import type {
  AuditActionType,
  AuditEntityType,
  BusinessAuditLogRecord,
} from '@/lib/audit/types'

export interface DispatchDomainEventInput {
  businessId: string | null | undefined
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
}

export type DomainEventListener = (event: BusinessAuditLogRecord) => void | Promise<void>

const globalForEventBus = globalThis as unknown as {
  __ttDomainEventListeners?: Set<DomainEventListener>
}

function getListeners(): Set<DomainEventListener> {
  if (!globalForEventBus.__ttDomainEventListeners) {
    globalForEventBus.__ttDomainEventListeners = new Set()
  }
  return globalForEventBus.__ttDomainEventListeners
}

export function subscribeToDomainEvents(listener: DomainEventListener): () => void {
  const listeners = getListeners()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export async function dispatchDomainEvent(
  input: DispatchDomainEventInput,
): Promise<BusinessAuditLogRecord | null> {
  const recorded = await recordBusinessAuditLog(input)
  if (!recorded) return null

  const listeners = Array.from(getListeners())
  for (const listener of listeners) {
    try {
      await listener(recorded)
    } catch (err) {
      console.warn('[events] subscriber error:', err)
    }
  }

  return recorded
}

export { extractRequestIp }
