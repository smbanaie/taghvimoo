// src/lib/tenants/types.ts
// Shared TypeScript interfaces for Phase P1 Multi-Tenant Businesses, Branches,
// Staff Members, Intake Form Fields, Reschedule Requests, and Marketplace Discovery.

export type HeaderTypeValue = 'CUSTOM' | 'PRESET'
export type BusinessStatusValue = 'ACTIVE' | 'SUSPENDED'
export type BusinessMemberRoleValue = 'OWNER' | 'ADMIN' | 'BRANCH_MANAGER' | 'STAFF'
export type ServiceKindValue = 'APPOINTMENT' | 'GROUP_CLASS' | 'GYM_PASS'
export type IntakeFieldTypeValue =
  | 'TEXT'
  | 'TEXTAREA'
  | 'NUMBER'
  | 'SELECT'
  | 'MULTI_SELECT'
  | 'CHECKBOX'

export interface BusinessRecord {
  id: string
  ownerId: string
  name: string
  slug: string
  categoryId: string
  description: string
  headerType: HeaderTypeValue
  headerImageUrl: string | null
  presetThemeId: string
  logoUrl: string | null
  isPublic: boolean
  status: BusinessStatusValue
  requiresApprovalDefault: boolean
  allowCashPayment: boolean
  allowOnlinePayment: boolean
  platformFeeRateBps: number
  platformFeeExpiresAt: Date | null
  platformFeeNote: string | null
  createdAt: Date
  updatedAt: Date
}

export interface BranchRecord {
  id: string
  businessId: string
  name: string
  city: string
  neighborhood: string
  address: string
  phone: string
  isDefault: boolean
  isActive: boolean
  createdAt: Date
}

export interface BusinessMemberRecord {
  id: string
  businessId: string
  branchId: string | null
  userId: string
  phoneNumber?: string
  role: BusinessMemberRoleValue
  displayName: string
  specialtyTitle: string
  bio: string
  avatarUrl: string | null
  isBookable: boolean
  isActive: boolean
  createdAt: Date
}

export interface IntakeFieldRecord {
  id: string
  serviceId: string
  key: string
  labelFa: string
  fieldType: IntakeFieldTypeValue
  options: string[]
  isRequired: boolean
  sortOrder: number
}

export interface RescheduleRequestRecord {
  id: string
  bookingId: string
  requestedByPhone?: string
  requestedByUserId?: string | null
  proposedStartTime: Date
  proposedEndTime: Date
  reason: string
  status: 'PENDING' | 'APPROVED' | 'DECLINED'
  createdAt: Date
}

export interface PublicBusinessCard {
  id: string
  name: string
  slug: string
  categoryId: string
  categoryNameFa: string
  description: string
  headerImageUrl: string | null
  presetThemeId: string
  cities: string[]
  branchCount: number
  staffCount: number
  serviceCount: number
  minPriceToman: number
  createdAt: string
}
