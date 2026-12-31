// src/lib/audit/types.ts

export type AuditEntityType =
  | 'BUSINESS'
  | 'BRANCH'
  | 'STAFF'
  | 'SERVICE'
  | 'INTAKE_FORM'
  | 'BOOKING'
  | 'RESCHEDULE_REQUEST'
  | 'PAYMENT'
  | 'COUPON'
  | 'MEMBERSHIP_PLAN'
  | 'PAYOUT'
  | 'CLIENT_NOTE'
  | 'CHAT_MESSAGE'
  | 'AVAILABILITY'
  | 'MEDIA'
  | 'INVITATION'

export type AuditActionType =
  | 'BUSINESS_CREATED'
  | 'BUSINESS_UPDATED'
  | 'BUSINESS_MODERATED'
  | 'PLATFORM_FEE_POLICY_UPDATED'
  | 'BRANCH_CREATED'
  | 'BRANCH_UPDATED'
  | 'STAFF_ADDED'
  | 'STAFF_UPDATED'
  | 'STAFF_ROLE_CHANGED'
  | 'STAFF_DEACTIVATED'
  | 'STAFF_REACTIVATED'
  | 'STAFF_AVAILABILITY_UPDATED'
  | 'OWNERSHIP_TRANSFERRED'
  | 'INVITATION_CREATED'
  | 'INVITATION_RESENT'
  | 'INVITATION_REVOKED'
  | 'INVITATION_ACCEPTED'
  | 'INVITATION_DECLINED'
  | 'SECURITY_ROLE_ESCALATION_DENIED'
  | 'SERVICE_CREATED'
  | 'SERVICE_UPDATED'
  | 'SERVICE_DELETED'
  | 'INTAKE_FIELDS_UPDATED'
  | 'RESERVATION_CREATED'
  | 'BOOKING_APPROVED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_APPROVED_TELEGRAM'
  | 'BOOKING_REJECTED_TELEGRAM'
  | 'RESCHEDULE_APPROVED'
  | 'RESCHEDULE_DECLINED'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_COMPLETED'
  | 'PAYMENT_FAILED'
  | 'COUPON_CREATED'
  | 'COUPON_UPDATED'
  | 'MEMBERSHIP_PLAN_CREATED'
  | 'MEMBERSHIP_PLAN_UPDATED'
  | 'PAYOUT_REQUESTED'
  | 'PAYOUT_APPROVED'
  | 'PAYOUT_REJECTED'
  | 'NOTE_CREATED'
  | 'NOTE_UPDATED'
  | 'NOTE_DELETED'
  | 'CHAT_REPLY_SENT'
  | 'AVAILABILITY_UPDATED'
  | 'HEADER_ADDED'
  | 'HEADER_REMOVED'
  | 'HEADER_UPLOADED'

export interface BusinessAuditLogRecord {
  id: string
  businessId: string
  businessName?: string | null
  branchId?: string | null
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
