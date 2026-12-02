// packages/api-client/src/types.ts
// Shared TypeScript DTOs & request/response contracts matching time-table.ir REST APIs.

export type PlatformRole = 'USER' | 'SUPER_ADMIN';
export type BusinessMemberRole = 'OWNER' | 'ADMIN' | 'BRANCH_MANAGER' | 'STAFF';
export type ServiceKind = 'APPOINTMENT' | 'GROUP_CLASS' | 'GYM_PASS';
export type BookingPaymentMethod = 'ONLINE' | 'CASH' | 'MEMBERSHIP' | 'FREE';
export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type NotificationChannel = 'SMS' | 'PUSH' | 'TELEGRAM' | 'IN_APP' | 'EMAIL';
export type NotificationEventType =
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_REMINDER'
  | 'PAYMENT_SUCCEEDED'
  | 'CHAT_MESSAGE'
  | 'MEMBERSHIP_EXPIRING';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn?: number;
  refreshTokenExpiresAt?: string;
}

export interface ApiUser {
  id: string;
  phoneNumber: string;
  name?: string | null;
  phoneVerified: boolean;
  timezone: string;
  locale: string;
  platformRole: PlatformRole;
}

export interface SendOtpRequest {
  phoneNumber: string;
}

export interface SendOtpResponse {
  success: boolean;
  message: string;
  code?: string;
}

export interface VerifyOtpRequest {
  phoneNumber: string;
  code: string;
  clientType?: 'WEB' | 'MOBILE';
  issueTokens?: boolean;
  deviceInfo?: string;
  fcmToken?: string;
  referralCode?: string;
}

export interface VerifyOtpResponse {
  success: boolean;
  message: string;
  user: ApiUser;
  tokenType?: 'Bearer';
  accessToken?: string;
  accessTokenExpiresIn?: number;
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
  deviceInfo?: string;
  fcmToken?: string;
}

export interface RefreshTokenResponse {
  success: boolean;
  tokenType: 'Bearer';
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  user: ApiUser;
}

export interface MarketplaceSearchParams {
  q?: string;
  city?: string;
  category?: string;
  limit?: number;
}

export interface PublicBusinessCard {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryNameFa: string;
  description: string;
  headerImageUrl: string | null;
  presetThemeId: string;
  cities: string[];
  branchCount: number;
  staffCount: number;
  serviceCount: number;
  minPriceToman: number;
  createdAt: string;
}

export interface BusinessRecord {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  categoryId: string;
  description: string;
  headerType: 'CUSTOM' | 'PRESET';
  headerImageUrl: string | null;
  presetThemeId: string;
  logoUrl: string | null;
  isPublic: boolean;
  status: 'ACTIVE' | 'SUSPENDED';
  requiresApprovalDefault: boolean;
  allowCashPayment: boolean;
  allowOnlinePayment: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BranchRecord {
  id: string;
  businessId: string;
  name: string;
  city: string;
  neighborhood: string;
  address: string;
  phone: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface StaffMember {
  id: string;
  businessId: string;
  userId?: string | null;
  branchId?: string | null;
  displayName: string;
  phoneNumber?: string | null;
  role: BusinessMemberRole;
  specialty: string;
  bio: string;
  isBookable: boolean;
  isActive: boolean;
}

export interface IntakeField {
  id?: string;
  key: string;
  labelFa: string;
  fieldType: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'SELECT' | 'CHECKBOX';
  options?: string[];
  isRequired: boolean;
  sortOrder?: number;
}

export interface ServiceRecord {
  id: string;
  businessId?: string | null;
  branchId?: string | null;
  serviceKind: ServiceKind;
  title: string;
  titleFa: string;
  description?: string | null;
  duration: number;
  bufferBeforeMin?: number;
  bufferAfterMin?: number;
  capacity: number;
  priceToman: number;
  requiresApproval: boolean;
  allowCash: boolean;
  allowOnline: boolean;
  bookingMinLead: number;
  isActive: boolean;
  staffMemberIds?: string[];
  intakeFields?: IntakeField[];
}

export interface MembershipPlan {
  id: string;
  businessId: string;
  branchId: string | null;
  nameFa: string;
  descriptionFa: string;
  billingCycle: 'MONTHLY' | 'QUARTERLY' | 'SESSION_PACK';
  durationDays: number;
  sessionCredits: number | null;
  priceToman: number;
  isActive: boolean;
}

export interface CustomerMembership {
  id: string;
  businessId: string;
  planId: string;
  customerId: string | null;
  customerPhone: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'PENDING_PAYMENT';
  remainingCredits: number | null;
  startsAt: string;
  expiresAt: string;
  plan?: MembershipPlan;
}

export interface PublicHostDetailResponse {
  business: BusinessRecord & { categoryNameFa: string };
  branches: BranchRecord[];
  staff: StaffMember[];
  services: ServiceRecord[];
  membershipPlans: MembershipPlan[];
}

export interface SlotOption {
  startTimeIso: string;
  endTimeIso: string;
  labelFa: string;
  availableStaffIds: string[];
  remainingCapacity: number;
}

export interface PublicSlotsResponse {
  date: string;
  jalaliDateFa: string;
  slots: SlotOption[];
}

export interface CreateBusinessRequest {
  name: string;
  slug: string;
  categoryId: string;
  description?: string;
  isPublic?: boolean;
  headerType?: 'CUSTOM' | 'PRESET';
  headerImageUrl?: string | null;
  presetThemeId?: string;
  requiresApprovalDefault?: boolean;
  allowCashPayment?: boolean;
  allowOnlinePayment?: boolean;
  branchName?: string;
  city: string;
  neighborhood?: string;
  address?: string;
  branchPhone?: string;
}

export interface CreateBusinessResponse {
  success: boolean;
  business: BusinessRecord;
  branches: BranchRecord[];
  staff: StaffMember | null;
  staffMembers: StaffMember[];
}

export interface CreateServiceRequest {
  businessId?: string | null;
  branchId?: string | null;
  serviceKind?: ServiceKind;
  title: string;
  titleFa?: string;
  description?: string;
  duration: number;
  bufferBeforeMin?: number;
  bufferAfterMin?: number;
  capacity?: number;
  priceToman?: number;
  requiresApproval?: boolean;
  allowCash?: boolean;
  allowOnline?: boolean;
  bookingMinLead?: number;
  isActive?: boolean;
  staffMemberIds?: string[];
}

export interface AvailabilityRule {
  id: string;
  userId?: string;
  businessId?: string | null;
  branchId?: string | null;
  memberId?: string | null;
  weekday: number;
  startTime: string;
  endTime: string;
}

export interface BookingRecord {
  id: string;
  eventTypeId: string;
  businessId?: string | null;
  branchId?: string | null;
  staffMemberId?: string | null;
  attendeeName: string;
  attendeePhone: string;
  attendeeEmail?: string | null;
  notes?: string | null;
  startTime: string;
  endTime: string;
  jalaliDate?: string;
  status: 'confirmed' | 'pending_approval' | 'cancelled' | 'rejected' | 'PENDING_APPROVAL';
  paymentMethod?: BookingPaymentMethod;
  paymentStatus?: PaymentStatus;
  grossAmountToman?: number;
  discountAmountToman?: number;
  netAmountToman?: number;
  platformFeeToman?: number;
  couponCode?: string | null;
  customerMembershipId?: string | null;
}

export interface CreateBookingRequest {
  eventTypeId: string;
  attendeeName: string;
  attendeePhone: string;
  attendeeEmail?: string;
  notes?: string;
  startTime: string;
  staffMemberId?: string | null;
  branchId?: string | null;
  paymentMethod?: BookingPaymentMethod;
  couponCode?: string;
  customerMembershipId?: string;
  intakeAnswers?: Array<{ fieldId?: string; key: string; labelFa?: string; value: string }>;
}

export interface CreateBookingResponse {
  success: boolean;
  booking: BookingRecord;
  paymentUrl?: string | null;
  authority?: string | null;
}

export interface PricingBreakdown {
  grossAmountToman: number;
  discountAmountToman: number;
  netAmountToman: number;
  platformFeeToman: number;
  merchantNetToman: number;
}

export interface CouponRecord {
  id: string;
  businessId: string;
  code: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  maxUses: number | null;
  usedCount: number;
  minOrderToman: number;
  expiresAt: string | null;
  isActive: boolean;
}

export interface CouponValidateResponse {
  valid: boolean;
  coupon: Pick<CouponRecord, 'id' | 'code' | 'discountType' | 'discountValue'> | null;
  breakdown: PricingBreakdown;
}

export interface FinanceSummaryResponse {
  balanceToman: number;
  totalGrossOnlineToman: number;
  totalCashVolumeToman: number;
  totalPlatformFeeToman: number;
  totalCashFeeOwedToman: number;
  totalPaidOutToman: number;
  ledger: Array<{
    id: string;
    entryType: string;
    amountToman: number;
    descriptionFa: string;
    createdAt: string;
  }>;
  payouts: Array<{
    id: string;
    amountToman: number;
    shebaNumber: string;
    status: 'REQUESTED' | 'PAID' | 'REJECTED';
    createdAt: string;
  }>;
}

export interface ReferralSummary {
  referralCode: string;
  referredByUserId: string | null;
  stats: {
    totalReferred: number;
    grantedCount: number;
    pendingCount: number;
    totalBonusToman: number;
  };
  rewards: Array<{
    id: string;
    status: 'PENDING' | 'GRANTED';
    bonusToman: number;
    createdAt: string;
  }>;
}

export interface BusinessReportResponse {
  summary: {
    totalBookings: number;
    confirmedBookings: number;
    cancelledBookings: number;
    grossRevenueToman: number;
    netRevenueToman: number;
    platformFeeToman: number;
  };
  byStaff: Array<{ staffId: string; staffName: string; bookings: number; netRevenueToman: number }>;
  byService: Array<{ serviceId: string; titleFa: string; bookings: number; netRevenueToman: number }>;
  rows: Array<Record<string, unknown>>;
}

export interface ClientDossierSummary {
  clientKey: string;
  name: string;
  phone: string;
  bookingsCount: number;
  totalPaidToman: number;
  lastVisitIso: string | null;
  notesCount: number;
}

export interface ClientNote {
  id: string;
  businessId: string;
  clientKey: string;
  authorMemberId: string;
  authorName: string;
  title: string;
  content: string;
  visibility: 'AUTHOR_ONLY' | 'BUSINESS_STAFF';
  bookingId: string | null;
  colorTag: string | null;
  checklist: Array<{ id: string; text: string; done: boolean }>;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatThread {
  id: string;
  businessId: string;
  businessName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  bookingId: string | null;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderRole: 'CUSTOMER' | 'STAFF';
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface InAppNotification {
  id: string;
  eventType: NotificationEventType;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPreference {
  eventType: NotificationEventType;
  channels: NotificationChannel[];
}
