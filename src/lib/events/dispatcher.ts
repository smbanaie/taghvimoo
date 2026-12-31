// src/lib/events/dispatcher.ts
// Centralized Event Dispatcher & Broadcast Bus for time-table.ir.
// Implements a typed Publish/Subscribe dispatcher:
// 1. Every domain mutation invokes `dispatchDomainEvent` (or `eventDispatcher.dispatch`).
// 2. Registered Audit Log Subscriber captures the domain event and persists it into
//    the standardized BusinessAuditLog repository/table.
// 3. The dispatcher then broadcasts the standardized `DomainEventEnvelope` +
//    `BusinessAuditLogRecord` to all real-time subscribers (SSE streams, listeners).

import { recordBusinessAuditLog, extractRequestIp } from '@/lib/audit/repository'
import type {
  AuditActionType,
  AuditEntityType,
  BusinessAuditLogRecord,
} from '@/lib/audit/types'

export interface DispatchDomainEventInput {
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
}

export interface DomainEventEnvelope {
  eventId: string
  eventName: string
  entityType: string
  entityId: string | null
  businessId: string
  actorUserId: string | null
  actorName: string | null
  actorPhone: string | null
  actorRole: string
  summaryFa: string
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  occurredAt: string
}

export type DomainEventListener = (
  event: BusinessAuditLogRecord,
  envelope: DomainEventEnvelope,
) => void | Promise<void>

export type DomainEventPersistenceHandler = (
  input: DispatchDomainEventInput,
) => Promise<BusinessAuditLogRecord | null>

interface EventSubscriptionEntry {
  id: string
  eventFilter: string | null
  businessIdFilter: string | null
  listener: DomainEventListener
}

const globalForEventBus = globalThis as unknown as {
  __ttEventSubscriptions?: Map<string, EventSubscriptionEntry>
  __ttAuditPersistenceRegistered?: boolean
  __ttPersistenceHandlers?: Set<DomainEventPersistenceHandler>
}

function getSubscriptions(): Map<string, EventSubscriptionEntry> {
  if (!globalForEventBus.__ttEventSubscriptions) {
    globalForEventBus.__ttEventSubscriptions = new Map()
  }
  return globalForEventBus.__ttEventSubscriptions
}

function getPersistenceHandlers(): Set<DomainEventPersistenceHandler> {
  if (!globalForEventBus.__ttPersistenceHandlers) {
    globalForEventBus.__ttPersistenceHandlers = new Set()
  }
  return globalForEventBus.__ttPersistenceHandlers
}

function ensureDefaultEventSubscribers(): void {
  if (globalForEventBus.__ttAuditPersistenceRegistered) return
  globalForEventBus.__ttAuditPersistenceRegistered = true
  getPersistenceHandlers().add(async (input) => recordBusinessAuditLog(input))
}

export function toDomainEventEnvelope(record: BusinessAuditLogRecord): DomainEventEnvelope {
  return {
    eventId: record.id,
    eventName: record.action,
    entityType: record.entityType,
    entityId: record.entityId,
    businessId: record.businessId,
    actorUserId: record.actorUserId,
    actorName: record.actorName,
    actorPhone: record.actorPhone,
    actorRole: record.actorRole,
    summaryFa: record.summaryFa,
    metadata: record.metadata,
    ipAddress: record.ipAddress,
    occurredAt:
      record.createdAt instanceof Date
        ? record.createdAt.toISOString()
        : String(record.createdAt),
  }
}

export function subscribeToDomainEvents(
  listener: DomainEventListener,
  options?: { eventName?: string | null; businessId?: string | null },
): () => void {
  ensureDefaultEventSubscribers()
  const subs = getSubscriptions()
  const subId = crypto.randomUUID()
  subs.set(subId, {
    id: subId,
    eventFilter: options?.eventName?.trim() || null,
    businessIdFilter: options?.businessId?.trim() || null,
    listener,
  })
  return () => {
    subs.delete(subId)
  }
}

class CentralEventDispatcher {
  subscribe(
    listener: DomainEventListener,
    options?: { eventName?: string | null; businessId?: string | null },
  ): () => void {
    return subscribeToDomainEvents(listener, options)
  }

  on(eventName: string, listener: DomainEventListener): () => void {
    return subscribeToDomainEvents(listener, {
      eventName: eventName === '*' ? null : eventName,
    })
  }

  listenerCount(): number {
    return getSubscriptions().size
  }

  async broadcast(recorded: BusinessAuditLogRecord): Promise<void> {
    const envelope = toDomainEventEnvelope(recorded)
    const entries = Array.from(getSubscriptions().values())
    for (const entry of entries) {
      if (entry.businessIdFilter && entry.businessIdFilter !== recorded.businessId) continue
      if (entry.eventFilter && entry.eventFilter !== recorded.action) continue
      try {
        await entry.listener(recorded, envelope)
      } catch (err) {
        console.warn('[events] subscriber error:', err)
      }
    }
  }

  async dispatch(input: DispatchDomainEventInput): Promise<BusinessAuditLogRecord | null> {
    ensureDefaultEventSubscribers()
    let recorded: BusinessAuditLogRecord | null = null

    for (const handler of Array.from(getPersistenceHandlers())) {
      try {
        const result = await handler(input)
        if (result && !recorded) {
          recorded = result
        }
      } catch (err) {
        console.warn('[events] persistence subscriber error:', err)
      }
    }

    if (!recorded) return null
    await this.broadcast(recorded)
    return recorded
  }
}

export const eventDispatcher = new CentralEventDispatcher()

export async function dispatchDomainEvent(
  input: DispatchDomainEventInput,
): Promise<BusinessAuditLogRecord | null> {
  return eventDispatcher.dispatch(input)
}

export { extractRequestIp }
