// src/lib/audit/types.ts

export type AuditEntityType =
  | 'BUSINESS'
  | 'BRANCH'
  | 'STAFF'
  | 'SERVICE'
  | 'INTAKE_FORM'
  | 'BOOKING'
  | 'RESCHEDULE_REQUEST'
  | 'COUPON'
  | 'MEMBERSHIP_PLAN'
  | 'PAYOUT'
  | 'CLIENT_NOTE'
  | 'CHAT_MESSAGE'
  | 'AVAILABILITY'
  | 'MEDIA'

export type AuditActionType =
  | 'BUSINESS_CREATED'
  | 'BUSINESS_UPDATED'
  | 'BRANCH_CREATED'
  | 'BRANCH_UPDATED'
  | 'STAFF_ADDED'
  | 'STAFF_UPDATED'
  | 'STAFF_AVAILABILITY_UPDATED'
  | 'SERVICE_CREATED'
  | 'SERVICE_UPDATED'
  | 'SERVICE_DELETED'
  | 'INTAKE_FIELDS_UPDATED'
  | 'BOOKING_APPROVED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'RESCHEDULE_APPROVED'
  | 'RESCHEDULE_DECLINED'
  | 'COUPON_CREATED'
  | 'COUPON_UPDATED'
  | 'MEMBERSHIP_PLAN_CREATED'
  | 'MEMBERSHIP_PLAN_UPDATED'
  | 'PAYOUT_REQUESTED'
  | 'NOTE_CREATED'
  | 'NOTE_UPDATED'
  | 'NOTE_DELETED'
  | 'CHAT_REPLY_SENT'
  | 'AVAILABILITY_UPDATED'
  | 'HEADER_UPLOADED'

export interface BusinessAuditLogRecord {
  id: string
  businessId: string
  actorUserId: string | null
  actorName: string | null
  actorPhone: string | null
  actorRole: string
  action: AuditActionType | string
  entityType: AuditEntityType | string
  entityId: string | null
  summaryFa: string
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: Date
}
