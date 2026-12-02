// packages/api-client/src/client.ts
// Typed Fetch-based API client SDK for time-table.ir (React Native, Web, Server/Bots).
// Features automatic Bearer token injection and single-flight rotating refresh on 401.
import { TimeTableApiError } from './errors';
import {
  MemoryTokenStorage,
  SingleFlightTokenManager,
  type TokenStorage,
} from './token-manager';
import type {
  ApiUser,
  AuthTokens,
  AvailabilityRule,
  BookingPaymentMethod,
  BookingRecord,
  BranchRecord,
  BusinessReportResponse,
  BusinessRecord,
  ChatMessage,
  ChatThread,
  ClientDossierSummary,
  ClientNote,
  CouponRecord,
  CouponValidateResponse,
  CreateBookingRequest,
  CreateBookingResponse,
  CreateBusinessRequest,
  CreateBusinessResponse,
  CreateServiceRequest,
  CustomerMembership,
  FinanceSummaryResponse,
  InAppNotification,
  IntakeField,
  MarketplaceSearchParams,
  MembershipPlan,
  NotificationPreference,
  PublicBusinessCard,
  PublicHostDetailResponse,
  PublicSlotsResponse,
  ReferralSummary,
  RefreshTokenRequest,
  RefreshTokenResponse,
  SendOtpRequest,
  SendOtpResponse,
  ServiceRecord,
  StaffMember,
  VerifyOtpRequest,
  VerifyOtpResponse,
} from './types';

export interface TimeTableClientConfig {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  tokenStorage?: TokenStorage;
  clientType?: 'MOBILE' | 'WEB';
  deviceInfo?: string;
  onTokensUpdated?: (tokens: AuthTokens | null) => void;
  onAuthExpired?: (error: TimeTableApiError) => void;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  skipAuth?: boolean;
  skipAutoRefresh?: boolean;
}

function buildQuery(
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  if (!query) return '';
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(query)) {
    if (val !== undefined && val !== null && val !== '') {
      sp.set(key, String(val));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export class TimeTableApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly tokenManager: SingleFlightTokenManager;
  private readonly clientType: 'MOBILE' | 'WEB';
  private readonly defaultDeviceInfo?: string;
  private readonly onTokensUpdated?: (tokens: AuthTokens | null) => void;
  private readonly onAuthExpired?: (error: TimeTableApiError) => void;

  constructor(config: TimeTableClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.tokenManager = new SingleFlightTokenManager(
      config.tokenStorage ?? new MemoryTokenStorage(),
    );
    this.clientType = config.clientType ?? 'MOBILE';
    this.defaultDeviceInfo = config.deviceInfo;
    this.onTokensUpdated = config.onTokensUpdated;
    this.onAuthExpired = config.onAuthExpired;
  }

  async getTokens(): Promise<AuthTokens | null> {
    return this.tokenManager.getTokens();
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    await this.tokenManager.setTokens(tokens);
    this.onTokensUpdated?.(tokens);
  }

  async clearTokens(): Promise<void> {
    await this.tokenManager.clearTokens();
    this.onTokensUpdated?.(null);
  }

  private async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const execute = async (overrideAccessToken?: string | null): Promise<Response> => {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'x-client-type': this.clientType.toLowerCase(),
        ...(opts.headers ?? {}),
      };

      if (opts.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      if (!opts.skipAuth) {
        const token =
          overrideAccessToken !== undefined
            ? overrideAccessToken
            : await this.tokenManager.getAccessToken();
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
      }

      const url = `${this.baseUrl}${path}${buildQuery(opts.query)}`;
      return this.fetchImpl(url, {
        method: opts.method ?? 'GET',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    };

    let res = await execute();

    if (res.status === 401 && !opts.skipAuth && !opts.skipAutoRefresh) {
      const existingTokens = await this.tokenManager.getTokens();
      if (existingTokens?.refreshToken) {
        try {
          const rotated = await this.tokenManager.refreshSingleFlight(async (refreshToken) => {
            const refreshed = await this.performRefreshCall({
              refreshToken,
              deviceInfo: this.defaultDeviceInfo,
            });
            return {
              accessToken: refreshed.accessToken,
              refreshToken: refreshed.refreshToken,
              accessTokenExpiresIn: refreshed.accessTokenExpiresIn,
              refreshTokenExpiresAt: refreshed.refreshTokenExpiresAt,
            };
          });

          if (rotated) {
            this.onTokensUpdated?.(rotated);
            res = await execute(rotated.accessToken);
          }
        } catch (refreshErr) {
          this.onTokensUpdated?.(null);
          if (refreshErr instanceof TimeTableApiError) {
            this.onAuthExpired?.(refreshErr);
            throw refreshErr;
          }
          const expiredError = new TimeTableApiError({
            message: 'نشست شما منقضی شده است.',
            status: 401,
          });
          this.onAuthExpired?.(expiredError);
          throw expiredError;
        }
      }
    }

    const text = await res.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }

    if (!res.ok) {
      const errObj =
        payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      throw new TimeTableApiError({
        message:
          typeof errObj.error === 'string'
            ? errObj.error
            : `API request failed (${res.status})`,
        status: res.status,
        code: typeof errObj.code === 'string' ? errObj.code : undefined,
        details: payload,
      });
    }

    return payload as T;
  }

  private async performRefreshCall(input: RefreshTokenRequest): Promise<RefreshTokenResponse> {
    return this.request<RefreshTokenResponse>('/api/v1/auth/refresh', {
      method: 'POST',
      body: input,
      skipAuth: true,
      skipAutoRefresh: true,
    });
  }

  // ---------------------------------------------------------------------------
  // 1. Authentication (OTP + Rotating Refresh Tokens)
  // ---------------------------------------------------------------------------
  public readonly auth = {
    sendOtp: (input: SendOtpRequest) =>
      this.request<SendOtpResponse>('/api/auth/send-otp', {
        method: 'POST',
        body: input,
        skipAuth: true,
        skipAutoRefresh: true,
      }),

    verifyOtp: async (input: VerifyOtpRequest): Promise<VerifyOtpResponse> => {
      const data = await this.request<VerifyOtpResponse>('/api/auth/verify-otp', {
        method: 'POST',
        body: {
          clientType: this.clientType,
          issueTokens: true,
          deviceInfo: this.defaultDeviceInfo,
          ...input,
        },
        skipAuth: true,
        skipAutoRefresh: true,
      });
      if (data.accessToken && data.refreshToken) {
        await this.setTokens({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          accessTokenExpiresIn: data.accessTokenExpiresIn,
          refreshTokenExpiresAt: data.refreshTokenExpiresAt,
        });
      }
      return data;
    },

    refresh: async (input?: Partial<RefreshTokenRequest>): Promise<RefreshTokenResponse> => {
      const stored = await this.tokenManager.getTokens();
      const refreshToken = input?.refreshToken ?? stored?.refreshToken ?? '';
      const data = await this.performRefreshCall({
        refreshToken,
        deviceInfo: input?.deviceInfo ?? this.defaultDeviceInfo,
        fcmToken: input?.fcmToken,
      });
      await this.setTokens({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        accessTokenExpiresIn: data.accessTokenExpiresIn,
        refreshTokenExpiresAt: data.refreshTokenExpiresAt,
      });
      return data;
    },

    me: () => this.request<{ user: ApiUser }>('/api/v1/auth/me'),

    logout: async (opts?: { revokeAll?: boolean }): Promise<{ success: boolean }> => {
      const tokens = await this.tokenManager.getTokens();
      try {
        return await this.request<{ success: boolean }>('/api/v1/auth/logout', {
          method: 'POST',
          body: {
            refreshToken: tokens?.refreshToken,
            revokeAll: opts?.revokeAll ?? false,
          },
          skipAutoRefresh: true,
        });
      } finally {
        await this.clearTokens();
      }
    },

    revokeAllSessions: async (): Promise<{ success: boolean; revokedCount?: number }> => {
      try {
        return await this.request<{ success: boolean; revokedCount?: number }>(
          '/api/v1/auth/refresh',
          {
            method: 'DELETE',
            body: { revokeAll: true },
          },
        );
      } finally {
        await this.clearTokens();
      }
    },
  };

  // ---------------------------------------------------------------------------
  // 2. Public Marketplace & Slots
  // ---------------------------------------------------------------------------
  public readonly marketplace = {
    search: (params?: MarketplaceSearchParams) =>
      this.request<{ businesses: PublicBusinessCard[] }>('/api/v1/marketplace/search', {
        query: params as Record<string, string | number | undefined>,
        skipAuth: true,
      }),

    getHostBySlug: (slug: string) =>
      this.request<PublicHostDetailResponse>(
        `/api/v1/public/hosts/${encodeURIComponent(slug)}`,
        { skipAuth: true },
      ),

    getPublicSlots: (params: {
      serviceId: string;
      date: string;
      staffMemberId?: string;
      branchId?: string;
    }) =>
      this.request<PublicSlotsResponse>('/api/v1/public/slots', {
        query: params,
        skipAuth: true,
      }),
  };

  // ---------------------------------------------------------------------------
  // 3. Businesses, Branches & Staff
  // ---------------------------------------------------------------------------
  public readonly businesses = {
    list: () =>
      this.request<{ businesses: Array<BusinessRecord & { myRole: string }> }>(
        '/api/v1/businesses',
      ),

    create: (input: CreateBusinessRequest) =>
      this.request<CreateBusinessResponse>('/api/v1/businesses', {
        method: 'POST',
        body: input,
      }),

    get: (id: string) =>
      this.request<{
        business: BusinessRecord;
        branches: BranchRecord[];
        staff: StaffMember[];
        myRole: string;
      }>(`/api/v1/businesses/${encodeURIComponent(id)}`),

    update: (id: string, patch: Partial<CreateBusinessRequest>) =>
      this.request<{ success: boolean; business: BusinessRecord }>(
        `/api/v1/businesses/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: patch },
      ),

    listBranches: (businessId: string) =>
      this.request<{ branches: BranchRecord[] }>(
        `/api/v1/businesses/${encodeURIComponent(businessId)}/branches`,
      ),

    createBranch: (
      businessId: string,
      input: { name: string; city: string; neighborhood?: string; address?: string; phone?: string },
    ) =>
      this.request<{ success: boolean; branch: BranchRecord }>(
        `/api/v1/businesses/${encodeURIComponent(businessId)}/branches`,
        { method: 'POST', body: input },
      ),

    listStaff: (businessId: string) =>
      this.request<{ staff: StaffMember[] }>(
        `/api/v1/businesses/${encodeURIComponent(businessId)}/staff`,
      ),

    createStaff: (
      businessId: string,
      input: {
        displayName: string;
        phoneNumber?: string;
        branchId?: string | null;
        role?: 'ADMIN' | 'BRANCH_MANAGER' | 'STAFF';
        specialty?: string;
        bio?: string;
      },
    ) =>
      this.request<{ success: boolean; staff: StaffMember }>(
        `/api/v1/businesses/${encodeURIComponent(businessId)}/staff`,
        { method: 'POST', body: input },
      ),
  };

  // ---------------------------------------------------------------------------
  // 4. Services, Intake Forms & Availability
  // ---------------------------------------------------------------------------
  public readonly services = {
    list: (businessId?: string) =>
      this.request<{ services: ServiceRecord[] }>('/api/v1/services', {
        query: businessId ? { businessId } : undefined,
      }),

    create: (input: CreateServiceRequest) =>
      this.request<{ success: boolean; service: ServiceRecord }>('/api/v1/services', {
        method: 'POST',
        body: input,
      }),

    update: (id: string, patch: Partial<CreateServiceRequest>) =>
      this.request<{ success: boolean; service: ServiceRecord }>(
        `/api/v1/services/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: patch },
      ),

    delete: (id: string) =>
      this.request<{ success: boolean }>(`/api/v1/services/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),

    getIntakeFields: (serviceId: string) =>
      this.request<{ fields: IntakeField[] }>(
        `/api/v1/services/${encodeURIComponent(serviceId)}/intake-fields`,
      ),

    saveIntakeFields: (serviceId: string, fields: IntakeField[]) =>
      this.request<{ success: boolean; fields: IntakeField[] }>(
        `/api/v1/services/${encodeURIComponent(serviceId)}/intake-fields`,
        { method: 'PUT', body: { fields } },
      ),
  };

  public readonly availability = {
    list: (businessId?: string) =>
      this.request<{ availability: AvailabilityRule[] }>('/api/availability', {
        query: businessId ? { businessId } : undefined,
      }),

    create: (input: {
      businessId?: string;
      branchId?: string;
      memberId?: string;
      weekday: number;
      startTime: string;
      endTime: string;
    }) =>
      this.request<{ success: boolean; availability: AvailabilityRule }>('/api/availability', {
        method: 'POST',
        body: input,
      }),

    delete: (id: string) =>
      this.request<{ success: boolean }>(`/api/availability/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  };

  // ---------------------------------------------------------------------------
  // 5. Bookings & Reschedule Requests
  // ---------------------------------------------------------------------------
  public readonly bookings = {
    list: (params?: { businessId?: string; status?: string }) =>
      this.request<{ bookings: BookingRecord[] }>('/api/bookings', {
        query: params,
      }),

    create: (input: CreateBookingRequest) =>
      this.request<CreateBookingResponse>('/api/bookings', {
        method: 'POST',
        body: input,
      }),

    updateStatus: (
      id: string,
      input: {
        action?: 'approve' | 'reject' | 'cancel' | 'reschedule';
        status?: 'cancelled' | 'confirmed' | 'rejected';
        rejectionReason?: string;
        startTime?: string;
        endTime?: string;
      },
    ) =>
      this.request<{ success: boolean; booking: BookingRecord }>(
        `/api/bookings/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: input },
      ),

    requestReschedule: (input: {
      bookingId: string;
      proposedStartTime: string;
      reason?: string;
    }) =>
      this.request<{ success: boolean; request: unknown }>('/api/v1/reschedule-requests', {
        method: 'POST',
        body: input,
        skipAuth: true,
      }),

    decideReschedule: (id: string, decision: 'APPROVE' | 'DECLINE') =>
      this.request<{ success: boolean; status: 'APPROVED' | 'DECLINED' }>(
        `/api/v1/reschedule-requests/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: { decision } },
      ),
  };

  // ---------------------------------------------------------------------------
  // 6. Payments, Coupons, Memberships, Finance, Referrals & Reports
  // ---------------------------------------------------------------------------
  public readonly payments = {
    initiate: (input: {
      businessId: string;
      bookingId?: string;
      customerMembershipId?: string;
      amountToman: number;
      description?: string;
    }) =>
      this.request<{
        success: boolean;
        paymentUrl: string;
        transaction: { id: string; authority: string; netAmountToman: number; platformFeeToman: number };
      }>('/api/v1/payments/initiate', { method: 'POST', body: input }),

    verify: (input: { authority: string; status?: string }) =>
      this.request<{
        verified: boolean;
        idempotentReplay: boolean;
        transaction: unknown;
        membership: CustomerMembership | null;
      }>('/api/v1/payments/verify', {
        method: 'POST',
        body: input,
        skipAuth: true,
      }),
  };

  public readonly coupons = {
    list: (businessId: string) =>
      this.request<{ coupons: CouponRecord[] }>('/api/v1/coupons', {
        query: { businessId },
      }),

    create: (input: {
      businessId: string;
      code: string;
      discountType: 'PERCENT' | 'FIXED';
      discountValue: number;
      maxUses?: number | null;
      minOrderToman?: number;
      expiresAt?: string | null;
    }) =>
      this.request<{ success: boolean; coupon: CouponRecord }>('/api/v1/coupons', {
        method: 'POST',
        body: input,
      }),

    toggle: (id: string, isActive: boolean) =>
      this.request<{ success: boolean; coupon: CouponRecord }>(
        `/api/v1/coupons/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: { isActive } },
      ),

    validate: (input: {
      businessId: string;
      code: string;
      grossAmountToman: number;
      customerPhone?: string;
    }) =>
      this.request<CouponValidateResponse>('/api/v1/coupons/validate', {
        method: 'POST',
        body: input,
      }),
  };

  public readonly memberships = {
    listPlans: (businessId: string) =>
      this.request<{ plans: MembershipPlan[] }>('/api/v1/memberships/plans', {
        query: { businessId },
      }),

    createPlan: (input: {
      businessId: string;
      branchId?: string | null;
      nameFa: string;
      descriptionFa?: string;
      billingCycle: 'MONTHLY' | 'QUARTERLY' | 'SESSION_PACK';
      durationDays: number;
      sessionCredits?: number | null;
      priceToman: number;
    }) =>
      this.request<{ success: boolean; plan: MembershipPlan }>('/api/v1/memberships/plans', {
        method: 'POST',
        body: input,
      }),

    listMyPasses: (businessId?: string) =>
      this.request<{ memberships: CustomerMembership[] }>('/api/v1/memberships/my', {
        query: businessId ? { businessId } : undefined,
      }),

    purchasePass: (input: {
      businessId: string;
      planId: string;
      paymentMethod: Extract<BookingPaymentMethod, 'ONLINE' | 'CASH'>;
      customerPhone?: string;
    }) =>
      this.request<{
        success: boolean;
        membership: CustomerMembership;
        paymentUrl?: string | null;
      }>('/api/v1/memberships/my', { method: 'POST', body: input }),
  };

  public readonly finance = {
    getSummary: (businessId: string) =>
      this.request<FinanceSummaryResponse>('/api/v1/finance', {
        query: { businessId },
      }),

    requestPayout: (input: { businessId: string; amountToman: number; shebaNumber: string }) =>
      this.request<{ success: boolean; payout: unknown }>('/api/v1/finance', {
        method: 'POST',
        body: input,
      }),
  };

  public readonly referrals = {
    getSummary: () => this.request<ReferralSummary>('/api/v1/referrals'),

    claimCode: (referralCode: string) =>
      this.request<{ success: boolean } & ReferralSummary>('/api/v1/referrals', {
        method: 'POST',
        body: { referralCode },
      }),
  };

  public readonly reports = {
    getBusinessReport: (params: {
      businessId: string;
      from?: string;
      to?: string;
      branchId?: string;
      staffMemberId?: string;
    }) =>
      this.request<BusinessReportResponse>('/api/v1/reports', {
        query: params,
      }),
  };

  // ---------------------------------------------------------------------------
  // 7. Client Dossiers, Private Notes, Chat Inbox & Notifications
  // ---------------------------------------------------------------------------
  public readonly clients = {
    list: (businessId: string, search?: string) =>
      this.request<{ clients: ClientDossierSummary[] }>('/api/v1/clients', {
        query: { businessId, search },
      }),

    getDossier: (businessId: string, clientKey: string) =>
      this.request<{
        client: ClientDossierSummary;
        bookings: BookingRecord[];
        notes: ClientNote[];
      }>(`/api/v1/clients/${encodeURIComponent(clientKey)}`, {
        query: { businessId },
      }),
  };

  public readonly notes = {
    list: (params: {
      businessId: string;
      clientKey?: string;
      visibility?: 'AUTHOR_ONLY' | 'BUSINESS_STAFF';
    }) =>
      this.request<{ notes: ClientNote[] }>('/api/v1/notes', {
        query: params,
      }),

    create: (input: {
      businessId: string;
      clientKey: string;
      title: string;
      content: string;
      visibility?: 'AUTHOR_ONLY' | 'BUSINESS_STAFF';
      bookingId?: string | null;
      colorTag?: string | null;
      checklist?: Array<{ id?: string; text: string; done?: boolean }>;
    }) =>
      this.request<{ success: boolean; note: ClientNote }>('/api/v1/notes', {
        method: 'POST',
        body: input,
      }),

    update: (id: string, patch: Partial<ClientNote>) =>
      this.request<{ success: boolean; note: ClientNote }>(
        `/api/v1/notes/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: patch },
      ),

    delete: (id: string, businessId: string) =>
      this.request<{ success: boolean }>(`/api/v1/notes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        query: { businessId },
      }),
  };

  public readonly chat = {
    listThreads: (params?: { businessId?: string; search?: string }) =>
      this.request<{ threads: ChatThread[] }>('/api/v1/chat/threads', {
        query: params,
      }),

    createThread: (input: { businessId: string; bookingId?: string | null; body?: string }) =>
      this.request<{ thread: ChatThread; messages: ChatMessage[] }>('/api/v1/chat/threads', {
        method: 'POST',
        body: input,
      }),

    getThread: (id: string) =>
      this.request<{ thread: ChatThread; messages: ChatMessage[] }>(
        `/api/v1/chat/threads/${encodeURIComponent(id)}`,
      ),

    sendMessage: (threadId: string, body: string) =>
      this.request<{ message: ChatMessage }>(
        `/api/v1/chat/threads/${encodeURIComponent(threadId)}/messages`,
        { method: 'POST', body: { body } },
      ),

    markRead: (threadId: string) =>
      this.request<{ success: boolean }>(
        `/api/v1/chat/threads/${encodeURIComponent(threadId)}/read`,
        { method: 'POST' },
      ),
  };

  public readonly notifications = {
    list: (params?: { limit?: number; unread?: boolean }) =>
      this.request<{ notifications: InAppNotification[]; unreadCount: number }>(
        '/api/v1/notifications',
        {
          query: {
            limit: params?.limit,
            unread: params?.unread ? '1' : undefined,
          },
        },
      ),

    markRead: (input: { id?: string; all?: boolean }) =>
      this.request<{ success: boolean }>('/api/v1/notifications/read', {
        method: 'POST',
        body: input,
      }),

    getPreferences: () =>
      this.request<{ preferences: NotificationPreference[] }>(
        '/api/v1/notifications/preferences',
      ),

    updatePreferences: (preferences: NotificationPreference[]) =>
      this.request<{ success: boolean; preferences: NotificationPreference[] }>(
        '/api/v1/notifications/preferences',
        { method: 'PUT', body: { preferences } },
      ),
  };
}

export function createTimeTableClient(config: TimeTableClientConfig): TimeTableApiClient {
  return new TimeTableApiClient(config);
}
